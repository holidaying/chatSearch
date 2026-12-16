/**
 * 聊天助手状态门面（模块级单例）
 *
 * 项目未使用 Pinia，这里用「模块作用域的 reactive 单例 + 导出门面函数」实现跨组件共享，
 * 视图只调用门面方法，不直接触碰 IndexedDB 与 API 层。
 *
 * 数据源分流（settings.dataMode）：
 *   统一走后端 agent-server（/agent-api/chat/*），IndexedDB 仅作为接口异常时的本地缓存回落，
 *   历史数据经「迁移本地会话」一次性导入后端。
 *
 * 流式约定：
 *   发送后立即插入一条 status:'streaming' 的 assistant 占位消息，
 *   onReasoning / onDelta 只改内存对象（正文以纯文本渲染，避免逐 token 跑 markdown），
 *   结束（done / aborted / error）后再整体落库。
 */
import { reactive, computed, ref } from 'vue'
import {
  loadSessions as idbLoadSessions,
  saveSessions as idbSaveSessions,
  loadMessages as idbLoadMessages,
  saveMessages as idbSaveMessages,
  clearMessages as idbClearMessages,
  removeSessionBucket,
  loadSettings,
  saveSettings,
  createSessionRecord,
  createMessageRecord,
  deriveTitle,
  derivePreview,
  DEFAULT_SETTINGS
} from '@/utils/chatStore'
import {
  requestListSessions,
  requestCreateSession,
  requestUpdateSession,
  requestDeleteSession,
  requestImportSessions,
  requestListMessages,
  requestSaveMessages,
  DEFAULT_CHAT_API_URL
} from '@/api/chat'
import {
  findAgent,
  registerAgents,
  resolveAgentRuntime,
  requestCreateAgentSession,
  requestHubAgents,
  requestListAgents,
  DEFAULT_HUB_API_URL
} from '@/api/agent'
import { callProvider, toOpenAITools } from '@/api/provider'
import { callTool } from '@/api/mcp'
import { useMcpStore } from './useMcpStore'
import { isDifyProvider } from '@/utils/modelStore'
import { bindOf, ensureBindsLoaded, postProcessOf } from '@/utils/hubBindStore'
import { ensureTemplatesLoaded, templateForAgent } from '@/utils/reportTemplateStore'
import { getHubToken } from '@/api/hub'
import { callDifyAgent, difyUserForAgent, setDifyAccessTokenProvider, fetchAppInputForm, runtimeToCfg, DIFY_CHAT_INPUTS } from '@/api/dify'
import { useModelStore } from './useModelStore'
import { useAgentStore } from './useAgentStore'
import { pendingVars, openVarsDialog, closeVarsDialog } from './useAgentVars'
import { buildRulesMemoryBlock, initRulesMemory } from './useRulesMemory'
import { renderPrompt } from '@/utils/promptVars'
import { groupSessionsByTime } from '@/utils/timeGroup'

/** 送给模型的历史消息条数上限（含本轮 user） */
const CONTEXT_LIMIT = 20

/** 一轮回答里最多允许几轮工具调用，防止模型反复调用工具停不下来 */
const MCP_MAX_ROUNDS = 4
/** 连续工具失败达到该次数就熔断，把错误交还给用户而不是继续烧 token */
const MCP_MAX_FAIL_STREAK = 2
/** 工具结果回喂给模型的最大字符数，超长截断（完整结果仍展示在气泡里） */
const MCP_RESULT_LIMIT = 4000

const { ensureServers: ensureMcpServers, chatTools } = useMcpStore()

/**
 * 用户在输入框通过 / 显式选定、待随下一条消息强制调用的 MCP 工具。
 * 选中态跨组件共享（输入框显示 chip，发送链路读取并消费），发送后清空。
 * 结构：{ serverId, serverName, tool:{name,description,inputSchema}, server }
 */
const selectedMcpTool = ref(null)
export function setSelectedMcpTool(entry) { selectedMcpTool.value = entry || null }
export function clearSelectedMcpTool() { selectedMcpTool.value = null }

/** 从字段的 default / enum / description 推断一个可用默认值（用于补齐必填的「类型选择器」类字段） */
function defaultForProp(prop) {
  if (!prop || typeof prop !== 'object') return undefined
  if (prop.default !== undefined) return prop.default
  if (Array.isArray(prop.enum) && prop.enum.length) return prop.enum[0]
  const desc = String(prop.description || '')
  if (!desc) return undefined
  // 去掉「查询类型：只能从」这类前导词与「中选择」这类尾缀
  let s = desc.replace(/^.*?(只能从|取值为|取值|可选(?:值)?|选项(?:为|是)?|包括|类型[:：]?)\s*/, '')
  s = s.replace(/\s*(中选择|中选取|选择|选取|之一|等(?:[。，]|$)).*$/, '')
  const parts = s.split(/\s*[/、,，|；;]\s*/).map((x) => x.trim()).filter(Boolean)
  if (parts.length >= 2) {
    // 优先「关键词/通用」类兜底值，否则取第一个
    const generic = parts.find((p) => /关键词|关键字|keyword|通用|全部|姓名|name|key/i.test(p))
    return generic || parts[0]
  }
  // 形如「查询类型: 身份证」的单值描述
  if (parts.length === 1) {
    const v = parts[0]
    if (v && v.length <= 24 && !/[。，.！？!?]/.test(v)) return v
  }
  return undefined
}

/**
 * 把用户输入的自由文本映射成 tool 入参（启发式）：
 * 1) 唯一必填的文本类字段 → 文本直接填它；
 * 2) 否则选「最像内容」的字段（query/content/keyword…），刻意避开 *Type 这类「类型选择器」；
 * 3) 其余必填字段若能从 schema 的 default/enum/description 推断出默认值，一并补齐，避免 Pydantic missing 报错。
 */
function textToToolArgs(inputSchema, text) {
  const props = (inputSchema && inputSchema.properties && typeof inputSchema.properties === 'object')
    ? inputSchema.properties : {}
  const keys = Object.keys(props)
  if (!keys.length) return {}
  const required = Array.isArray(inputSchema.required)
    ? inputSchema.required.filter((k) => props[k]) : []
  // 字符串 / 数值 / 未声明类型 / anyOf[string,int,number] 都算「可放文本」的字段
  const isTextable = (k) => {
    const p = props[k]
    if (!p) return false
    if (!p.type || p.type === 'string' || p.type === 'integer' || p.type === 'number') return true
    if (Array.isArray(p.anyOf)) return p.anyOf.some((s) => s && (s.type === 'string' || s.type === 'integer' || s.type === 'number'))
    return false
  }
  const reqText = required.filter(isTextable)
  // 1) 唯一必填文本字段
  if (reqText.length === 1) return { [reqText[0]]: text }
  // 2) 选目标字段：避开类型选择器，偏好内容语义名
  const TYPE_HINT = /type|kind|category|mode|类别|类型|分类/i
  const PREF = ['content', 'query', 'keyword', 'question', 'prompt', 'message', 'input', 'text', 'search', 'q', 'name', 'url', 'city', 'number', 'card']
  const score = (k) => {
    if (TYPE_HINT.test(k)) return -100
    const kl = k.toLowerCase()
    let s = 0
    PREF.forEach((p, i) => { if (kl.includes(p)) s += (PREF.length - i) })
    return s
  }
  const pool = reqText.length ? reqText : keys.filter(isTextable)
  const target = [...pool].sort((a, b) => score(b) - score(a))[0] || keys[0]
  const args = { [target]: text }
  // 3) 补齐其余必填字段的默认值
  for (const k of required) {
    if (k === target || args[k] !== undefined) continue
    const def = defaultForProp(props[k])
    if (def !== undefined) args[k] = def
  }
  return args
}

function parseToolArgs(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

/**
 * 把用户在「数据源设置」里配置的 agent_access_token 注入到 MCP 工具参数里。
 * 仅当配置非空且参数尚未显式提供该字段时才注入，不覆盖模型/用户传的显式值。
 * 同时作用于「/ 显式选工具」和「模型自主 function-calling」两条调用链路。
 */
function applyMcpAccessToken(args) {
  const token = state && state.settings && state.settings.mcpAgentAccessToken
  if (!token || !args || typeof args !== 'object') return args
  const cur = args.agent_access_token
  if (cur === undefined || cur === null || cur === '') {
    args.agent_access_token = token
  }
  return args
}

/** 校验参数是否覆盖了 schema 的全部必填字段（空串/空值视为缺失） */
function hasAllRequired(inputSchema, args) {
  const required = Array.isArray(inputSchema?.required) ? inputSchema.required : []
  if (!required.length) return true
  return required.every((k) => {
    const v = args && args[k]
    if (v === undefined || v === null) return false
    if (typeof v === 'string' && !v.trim()) return false
    return true
  })
}

// ============ 工具入参校验（工具条强制调用前的拦截依据） ============

/** 从 inputSchema 提取参数摘要（必填在前），供输入框提示与拦截文案使用 */
export function toolParamsSummary(inputSchema, { requiredOnly = false } = {}) {
  const props = inputSchema && inputSchema.properties && typeof inputSchema.properties === 'object'
    ? inputSchema.properties : {}
  const required = Array.isArray(inputSchema?.required) ? inputSchema.required : []
  const keys = Object.keys(props)
    .filter((k) => (required.includes(k) ? true : !requiredOnly))
    .sort((a, b) => (required.includes(b) ? 1 : 0) - (required.includes(a) ? 1 : 0))
  return keys.map((k) => {
    const p = props[k] || {}
    let type = p.type
    if (!type && Array.isArray(p.anyOf)) type = p.anyOf.map((s) => s && s.type).filter(Boolean).join('/')
    if (!type) type = '任意'
    return {
      name: k,
      type,
      required: required.includes(k),
      desc: String(p.description || '').trim(),
      enum: Array.isArray(p.enum) && p.enum.length ? p.enum : null
    }
  })
}

/** 把字符串形态的参数值尽量转换成 schema 声明的类型（启发式绑定常产出字符串） */
function coerceArgValue(prop, v) {
  if (v === null || v === undefined) return v
  const t = prop && prop.type
  if (t === 'number' || t === 'integer') {
    if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v)
    return v
  }
  if (t === 'boolean' && typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (['true', '是', 'yes', '1'].includes(s)) return true
    if (['false', '否', 'no', '0'].includes(s)) return false
  }
  return v
}

function coerceArgsToSchema(inputSchema, args) {
  const props = inputSchema && inputSchema.properties && typeof inputSchema.properties === 'object'
    ? inputSchema.properties : {}
  Object.keys(args || {}).forEach((k) => {
    if (props[k]) args[k] = coerceArgValue(props[k], args[k])
  })
  return args
}

/**
 * 校验参数是否满足工具 inputSchema：必填齐全 + 类型正确 + 枚举合法。
 * 返回问题清单（空数组 = 通过）；不满足时调用方拦截本次工具调用并提示用户。
 */
export function validateToolArgs(inputSchema, args) {
  const issues = []
  if (!inputSchema || typeof inputSchema !== 'object') return issues
  const props = inputSchema.properties && typeof inputSchema.properties === 'object' ? inputSchema.properties : {}
  const required = Array.isArray(inputSchema.required) ? inputSchema.required : []
  const a = args && typeof args === 'object' ? args : {}
  for (const k of required) {
    const v = a[k]
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
      const p = props[k] || {}
      const desc = String(p.description || '').trim()
      issues.push(`缺少必填参数「${k}」${p.type ? `（${p.type}）` : ''}${desc ? `：${desc}` : ''}`)
    }
  }
  for (const k of Object.keys(a)) {
    const p = props[k]
    if (!p) continue // schema 未声明的字段不拦，交由服务端兜底
    const v = a[k]
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(p.enum) && p.enum.length && !p.enum.map(String).includes(String(v))) {
      issues.push(`参数「${k}」取值须为 ${p.enum.join(' / ')}，当前为「${v}」`)
      continue
    }
    const t = p.type
    if (t === 'number' || t === 'integer') {
      if (typeof v !== 'number' || Number.isNaN(v) || (t === 'integer' && !Number.isInteger(v))) {
        issues.push(`参数「${k}」须为${t === 'integer' ? '整数' : '数值'}，当前为「${v}」`)
      }
    } else if (t === 'boolean') {
      if (typeof v !== 'boolean') issues.push(`参数「${k}」须为布尔值（true/false），当前为「${v}」`)
    } else if (t === 'string' && typeof v !== 'string') {
      issues.push(`参数「${k}」须为字符串，当前为「${v}」`)
    }
  }
  return issues
}

/** 拼一条「必填参数怎么填」的用户提示文案 */
function requiredFormatHint(inputSchema) {
  const list = toolParamsSummary(inputSchema, { requiredOnly: true })
  if (!list.length) return '该工具无必填参数'
  return list
    .map((p) => `${p.name}（${p.type}${p.enum ? `：${p.enum.join('/')}` : ''}${p.desc ? `，${p.desc}` : ''}）`)
    .join('；')
}

/** 从模型返回文本里抠出第一个 JSON 对象（兼容 ```json 代码块包裹与前后说明文字） */
function extractJsonObject(text) {
  const s = String(text || '')
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fence ? fence[1] : s
  const start = body.indexOf('{')
  if (start < 0) return null
  let depth = 0, inStr = false, esc = false
  for (let i = start; i < body.length; i++) {
    const ch = body[i]
    if (esc) { esc = false; continue }
    if (ch === '\\') { esc = true; continue }
    if (ch === '"') { inStr = !inStr; continue }
    if (inStr) continue
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        try { return JSON.parse(body.slice(start, i + 1)) } catch (e) { return null }
      }
    }
  }
  return null
}

/** 把 agent_access_token 从 schema 里剔除，避免让模型去猜它的值（由客户端统一注入） */
function stripTokenFromSchema(inputSchema) {
  if (!inputSchema || typeof inputSchema !== 'object') return inputSchema
  const props = inputSchema.properties && typeof inputSchema.properties === 'object'
    ? { ...inputSchema.properties } : inputSchema.properties
  if (props && props.agent_access_token) delete props.agent_access_token
  const required = Array.isArray(inputSchema.required)
    ? inputSchema.required.filter((k) => k !== 'agent_access_token') : inputSchema.required
  return { ...inputSchema, properties: props, required }
}

/** 工具返回的错误是否属于「参数校验失败」，是的话值得让模型重绑参数再试一次 */
function isArgValidationError(msg) {
  return /missing_argument|missing required|validation error|field required|unexpected keyword|extra fields?|invalid.*argument|参数.*(缺失|错误|无效)|缺少.*参数/i.test(String(msg || ''))
}

/**
 * 让大模型根据工具 inputSchema + 用户文本生成参数 JSON。
 * 纯 schema 驱动：任何新增 MCP 工具都能自动适配，无需逐工具写兼容代码。
 * 解析失败或模型不可用时返回 null，调用方回落启发式结果。
 */
async function llmBindToolArgs({ cfg, inputSchema, text, signal }) {
  if (!cfg || !cfg.baseUrl || !cfg.apiKey) return null
  try {
    const schemaJson = JSON.stringify(stripTokenFromSchema(inputSchema) || { type: 'object', properties: {} })
    const messages = [
      {
        role: 'system',
        content: '你是一个工具参数提取器。根据给定的 JSON Schema 与用户输入，生成调用该工具所需的参数对象。'
          + '要求：只输出一个 JSON 对象，不要输出 markdown 代码块标记、不要任何解释文字；'
          + '用户输入无法直接满足的必填字段，按字段描述给出合理默认值，不得省略必填字段；'
          + '只能使用 schema 中定义的字段名。'
      },
      { role: 'user', content: `工具参数 Schema:\n${schemaJson}\n\n用户输入:\n${text}` }
    ]
    const res = await callProvider({ cfg, messages, thinking: false, stream: false, signal })
    if (!res.ok) return null
    const obj = extractJsonObject(res.content || res.reasoning || '')
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null
  } catch (e) {
    return null
  }
}

/**
 * 本轮可用的 MCP 工具：仅 OpenAI 兼容直连模型开放 function-calling，
 * 中枢/Dify 走的是各自的会话协议，不接受 tools 字段。
 */
async function resolveChatTools(cfg) {
  if (!cfg || cfg.provider === 'dify' || isDifyProvider(cfg.provider)) return { specs: [], index: new Map() }
  await ensureMcpServers()
  const entries = chatTools.value || []
  if (!entries.length) return { specs: [], index: new Map() }
  const { tools, index } = toOpenAITools(entries)
  return { specs: tools, index }
}

/**
 * 执行模型发起的工具调用，产出 tool 消息与气泡展示记录。
 * 记录先以 pending 推入 sink（气泡立刻显示「调用中」），返回后再就地更新字段。
 * @param {{calls:Array, index:Map, signal?:AbortSignal, failStreak?:number, sink:Array}} params
 * @returns {Promise<{toolMessages:Array, failStreak:number}>}
 */
async function runToolCalls({ calls, index, signal, failStreak = 0, sink }) {
  const toolMessages = []
  let streak = failStreak
  for (const call of calls) {
    // 部分网关不回传 tool_call_id，补一个本地 id，保证 assistant.tool_calls 与 tool 消息能对上
    if (!call.id) call.id = `call_${Math.random().toString(36).slice(2, 10)}`
    if (!call.type) call.type = 'function'
    const hit = index.get(call.function?.name)
    const args = parseToolArgs(call.function?.arguments)
    applyMcpAccessToken(args)
    const record = {
      id: call.id || '',
      serverName: hit?.serverName || '',
      name: hit?.toolName || call.function?.name || '',
      args,
      ok: false,
      elapsed: 0,
      text: '',
      pending: true
    }
    sink.push(record)
    const finish = (text, ok) => {
      record.pending = false
      record.ok = ok
      record.text = text
      if (ok) streak = 0
      else streak += 1
      toolMessages.push({
        role: 'tool',
        tool_call_id: call.id || '',
        content: ok
          ? (String(text || '').slice(0, MCP_RESULT_LIMIT) || '（工具无文本输出）')
          : `工具调用失败：${String(text || '').slice(0, 600)}`
      })
    }
    if (signal?.aborted) {
      finish('工具调用已取消', false)
      break
    }
    if (!hit?.server) {
      finish('未找到该工具所属的 MCP 服务', false)
      continue
    }
    const res = await callTool(hit.server, hit.toolName, args, {
      signal,
      inject: hit.server.injectDefaults || {}
    })
    record.elapsed = res.elapsed || 0
    finish(res.ok ? (res.text || '（工具无文本输出）') : (res.error || '调用失败'), !!res.ok)
  }
  return { toolMessages, failStreak: streak }
}

const state = reactive({
  ready: false,
  loading: false,
  saving: false,
  error: '',
  sessions: [],
  activeId: '',
  messages: [],
  messagesLoading: false,
  hasMore: false,
  sending: false,
  streamingId: '',
  // 智能体候选（输入框「智能体」按钮与「/」快捷选择共用，按需加载并缓存）
  agents: [],
  /** 业务智能体拉取失败的原因；通用智能体（本地维护）不受影响 */
  agentsError: '',
  // 与持久化默认值同源，避免新增字段（如 difyQueryWorkflowId）在未触发 initChat 的页面缺项
  settings: { ...DEFAULT_SETTINGS }
})

let abortCtrl = null
let initPromise = null
/** 工作流「每次运行确认入参」：被闸门按住的那条消息，以及「本次已确认」标记 */
let pendingWorkflowSend = null
let confirmVarsForNextSend = false

/** 取消被按住的那条消息（弹窗点「稍后填写」或从变量角标手动打开时调用） */
export function cancelPendingWorkflowSend() {
  pendingWorkflowSend = null
}

// Dify 应用若把 agent_access_token 声明为必填输入，统一用「数据源设置」里那一份补齐
setDifyAccessTokenProvider(() => (state.settings && state.settings.mcpAgentAccessToken) || '')

// ============ 派生 ============

const activeSession = computed(() => state.sessions.find((s) => s.id === state.activeId) || null)
const activeAgent = computed(() => (activeSession.value?.agentId ? findAgent(activeSession.value.agentId) : null))
const groupedSessions = computed(() => groupSessionsByTime(state.sessions, Date.now()))
/** 数据源固定为后端；接口异常时各链路自行回落本地缓存 */
const isRemote = computed(() => true)
const chatApiUrl = computed(() => state.settings.chatApiUrl || DEFAULT_CHAT_API_URL)

// ---- 模型配置（与 AppHeader 的「设置模型」面板共享同一份单例）----
const { currentModel, usableModels, setActiveModel, ensureModels, modelState } = useModelStore()

// ---- 通用智能体（与智能体页的「管理智能体」面板共享同一份单例）----
const { agentState, ensureLocalAgents, onAgentListChanged } = useAgentStore()

/** 聊天框下拉的选中值：以模型单例为唯一真源，避免停用/删除后与 settings 镜像不一致 */
const activeModelId = computed(() => modelState.activeId)

/** 聊天框的模型候选：全部已启用的自定义模型（openai 兼容统一经 agent-server 网关转发） */
const modelChoices = computed(() => usableModels.value.map((m) => ({
  value: m.id,
  label: `${m.name}${m.apiKey ? '' : '（未填密钥）'}`,
  provider: m.provider,
  ready: !!m.apiKey
})))

/** 选中自定义模型后即直连第三方，不再走 local/remote 分支 */
const directModel = computed(() => currentModel.value)

// ============ 初始化 ============

/** 幂等：多处 await 同一个初始化过程 */
export function initChat() {
  if (initPromise) return initPromise
  initPromise = (async () => {
    state.loading = true
    state.error = ''
    try {
      const [settings] = await Promise.all([loadSettings(), ensureModels(), ensureLocalAgents(), ensureBindsLoaded(), ensureTemplatesLoaded()])
      state.settings = settings
      // 本地 IndexedDB 仅作接口异常时的回落缓存，不再灌演示会话（演示数据已无意义）
      let sessions = await idbLoadSessions()
      state.sessions = sessions
      if (!state.activeId || !sessions.some((s) => s.id === state.activeId)) {
        state.activeId = sessions[0]?.id || ''
      }
      if (state.activeId) await refreshMessages(state.activeId)
      // 个性化偏好（主题/界面设置）：登录后拉取当前用户后端配置并应用（后端为真源）
      await ensureUserPrefs()
    } catch (e) {
      console.warn('[useChatStore] 初始化失败:', e)
      state.error = `初始化失败：${e?.message || e}`
    } finally {
      state.loading = false
      state.ready = true
    }
  })()
  return initPromise
}

/**
 * 用户个性化偏好同步（与主题共用 chat_user_pref 一行 JSON）：
 *   - 远端有 chatSettings → 覆盖本地 settings（默认值兜底合并）并回写 IndexedDB
 *   - 远端没有 → 把当前本地 settings 上报入库（首次「存进去」）
 * 主题部分由 theme.js 的 applyRemoteUserPrefs 内部处理；失败静默不阻塞初始化。
 */
async function ensureUserPrefs() {
  try {
    const { applyRemoteUserPrefs } = await import('@/utils/theme')
    const prefs = await applyRemoteUserPrefs()
    // 规则与记忆复用同一份 prefs 快照（远端为真源），失败静默不影响主流程
    await initRulesMemory(prefs)
    const remoteSettings = prefs && prefs.chatSettings && typeof prefs.chatSettings === 'object' ? prefs.chatSettings : null
    if (remoteSettings) {
      const merged = { ...loadDefaultSettings(), ...remoteSettings }
      state.settings = merged
      await saveSettings(merged) // 回写本地缓存，保证下次冷启动即时生效
    } else if (state.settings && Object.keys(state.settings).length) {
      const { requestSaveUserPrefs, hasAuthForPrefs } = await import('@/api/userPrefs')
      const { getThemeMode } = await import('@/utils/theme')
      if (hasAuthForPrefs()) {
        await requestSaveUserPrefs({ themeMode: getThemeMode(), chatSettings: state.settings })
      }
    }
  } catch (e) {
    console.warn('[useChatStore] 个性化偏好同步失败(不阻塞):', e)
  }
}

/** 默认设置兜底（远端 chatSettings 缺字段时补全） */
function loadDefaultSettings() {
  try { return { ...DEFAULT_SETTINGS } } catch (e) { return {} }
}

// ============ 设置 ============

export async function updateSettings(patch) {
  state.settings = await saveSettings(patch)
  return state.settings
}

/**
 * 本地 IndexedDB 数据一次性迁移到后端（幂等，可重复调用）
 * 读取全部本地会话与消息桶（过滤首启演示数据 sess_demo_*），按原 ID 导入后端后刷新远程列表。
 * @returns {Promise<{ok:boolean, imported?:{sessions:number,messages:number}, error?:string}>}
 */
export async function migrateLocalToRemote() {
  const sessions = (await idbLoadSessions()).filter((s) => !/^sess_demo_/.test(String(s?.id || '')))
  if (!sessions.length) {
    return { ok: false, error: '本地没有可导入的会话（演示数据不计入）' }
  }
  const payload = []
  for (const s of sessions) {
    payload.push({ ...s, messages: await idbLoadMessages(s.id) })
  }
  const res = await requestImportSessions({ apiUrl: chatApiUrl.value, sessions: payload })
  if (!res.ok) return { ok: false, error: res.error }
  await reloadSessions()
  return { ok: true, imported: res.imported }
}

/** 切换聊天框使用的模型（下拉候选即已保存的全部启用模型） */
export async function chooseModel(modelId) {
  const next = await setActiveModel(modelId)
  state.settings = { ...state.settings, modelId: next }
  return next
}

// ============ 会话 ============

async function persistSessions() {
  state.saving = true
  try {
    await idbSaveSessions(state.sessions)
  } finally {
    state.saving = false
  }
}

/**
 * 本轮新增消息 + 会话头默认同步后端：
 *   - 只上传本轮产生的消息（seenIds 之外），历史消息由「迁移」接口负责；
 *   - 会话在后端不存在时由后端按 session 元信息自动占位创建（本地兜底会话也能续上）；
 *   - 同步会话标题（首轮发送会把「新会话」改成按内容派生的标题）；
 *   - 失败只写 state.error 不阻塞：本地 IndexedDB 已落，下一轮会继续同步。
 */
async function syncTurnToRemote(sessionId, bucket, seenIds) {
  if (!isRemote.value || !sessionId) return
  const fresh = bucket.filter((m) => !seenIds.has(m.id))
  if (!fresh.length) return
  const session = state.sessions.find((s) => s.id === sessionId)
  try {
    const res = await requestSaveMessages({
      apiUrl: chatApiUrl.value,
      sessionId,
      messages: fresh,
      session: session ? { title: session.title, agentId: session.agentId, model: session.model, createdAt: session.createdAt } : null
    })
    if (!res.ok) {
      state.error = `消息同步后端失败：${res.error}`
      return
    }
    if (session) {
      const patch = await requestUpdateSession({ apiUrl: chatApiUrl.value, sessionId, payload: { title: session.title } })
      if (!patch.ok) state.error = patch.error
    }
  } catch (e) {
    state.error = `消息同步后端失败：${e?.message || e}`
  }
}

function touchSession(session, preview) {
  if (!session) return
  session.updatedAt = Date.now()
  session.messageCount = state.messages.length
  if (preview !== undefined) session.lastPreview = preview
  state.sessions.sort((a, b) => (a.pinned === b.pinned ? b.updatedAt - a.updatedAt : a.pinned ? -1 : 1))
}

/** 重新拉取会话列表 */
export async function reloadSessions() {
  state.loading = true
  state.error = ''
  try {
    if (isRemote.value) {
      const res = await requestListSessions({ apiUrl: chatApiUrl.value })
      if (!res.ok) {
        state.error = res.error
        state.sessions = await idbLoadSessions()
      } else if (res.sessions.length) {
        state.sessions = res.sessions
      } else {
        // 后端返回空（落库开关关闭 / 全新数据库）：保留本地 IndexedDB 会话，
        // 否则本地列表会被空数组覆盖，出现「先显示又突然消失」的闪烁
        state.sessions = await idbLoadSessions()
      }
    } else {
      state.sessions = await idbLoadSessions()
    }
    if (!state.activeId || !state.sessions.some((s) => s.id === state.activeId)) {
      state.activeId = state.sessions[0]?.id || ''
      await refreshMessages(state.activeId)
    }
  } finally {
    state.loading = false
  }
}

/** 新建会话（agentId 传入时与智能体页联动） */
export async function createSession({ title = '', agentId = null } = {}) {
  stopStreaming()
  let session = null
  if (isRemote.value) {
    const res = await requestCreateSession({ apiUrl: chatApiUrl.value, title, agentId, model: state.settings.model })
    if (res.ok) {
      session = res.session
    } else {
      state.error = res.error
      session = createSessionRecord({ title: title || '新会话', agentId, model: state.settings.model })
    }
  } else {
    session = createSessionRecord({ title: title || '新会话', agentId, model: state.settings.model })
  }
  if (!title && agentId) {
    const agent = findAgent(agentId)
    if (agent) session.title = `${agent.name} · 新会话`
  }
  state.sessions.unshift(session)
  await persistSessions()
  await selectSession(session.id)
  return session
}

/** 选中会话并加载消息 */
export async function selectSession(sessionId) {
  if (!sessionId || state.sending) return
  state.activeId = sessionId
  await refreshMessages(sessionId)
}

async function refreshMessages(sessionId) {
  if (!sessionId) {
    state.messages = []
    state.hasMore = false
    return
  }
  state.messagesLoading = true
  try {
    if (isRemote.value) {
      const res = await requestListMessages({ apiUrl: chatApiUrl.value, sessionId, pageSize: CONTEXT_LIMIT * 2 })
      if (res.ok && res.messages.length) {
        state.messages = res.messages
        state.hasMore = !!res.hasMore
        return
      }
      if (res.error) state.error = res.error
    }
    const local = await idbLoadMessages(sessionId)
    // 只读真实入库内容；演示数据已在 initChat 时落库，
    // 此处不可回落 mock，否则新建的空会话会被塞入示例消息
    state.messages = local
    state.hasMore = false
  } finally {
    state.messagesLoading = false
  }
}

/** 上拉加载更早消息 */
export async function loadMoreMessages() {
  if (!state.activeId || !state.hasMore) return
  const oldest = state.messages[0]?.createdAt || Date.now()
  const res = await requestListMessages({
    apiUrl: chatApiUrl.value, sessionId: state.activeId, page: 2, before: oldest
  })
  if (res.ok) {
    const exist = new Set(state.messages.map((m) => m.id))
    state.messages = [...res.messages.filter((m) => !exist.has(m.id)), ...state.messages]
    state.hasMore = !!res.hasMore
  } else {
    state.error = res.error
    state.hasMore = false
  }
}

/** 重命名 */
export async function renameSession(sessionId, title) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return false
  const name = String(title || '').trim() || session.title
  session.title = name.slice(0, 40)
  if (isRemote.value) {
    const res = await requestUpdateSession({ apiUrl: chatApiUrl.value, sessionId, payload: { title: session.title } })
    if (!res.ok) state.error = res.error
  }
  await persistSessions()
  return true
}

/** 置顶 / 取消置顶 */
export async function togglePin(sessionId) {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return false
  session.pinned = !session.pinned
  if (isRemote.value) {
    const res = await requestUpdateSession({ apiUrl: chatApiUrl.value, sessionId, payload: { pinned: session.pinned } })
    if (!res.ok) state.error = res.error
  }
  await persistSessions()
  return true
}

/** 删除会话（连带消息桶） */
export async function deleteSession(sessionId) {
  if (!sessionId) return false
  stopStreaming()
  if (isRemote.value) {
    const res = await requestDeleteSession({ apiUrl: chatApiUrl.value, sessionId })
    if (!res.ok) state.error = res.error
  }
  await removeSessionBucket(sessionId)
  state.sessions = state.sessions.filter((s) => s.id !== sessionId)
  await persistSessions()
  if (state.activeId === sessionId) {
    state.activeId = state.sessions[0]?.id || ''
    await refreshMessages(state.activeId)
  }
  return true
}

/** 清空当前会话消息（保留会话头） */
export async function clearSessionMessages(sessionId = state.activeId) {
  if (!sessionId) return false
  stopStreaming()
  await idbClearMessages(sessionId)
  state.messages = []
  const session = state.sessions.find((s) => s.id === sessionId)
  if (session) {
    session.messageCount = 0
    session.lastPreview = ''
    await persistSessions()
  }
  return true
}

/**
 * 加载智能体候选列表（输入框「智能体」按钮 / 「/」快捷选择用）
 *
 * 三路合并，优先级 本地 > 远程 > 中枢：
 *   通用智能体 —— 本地 IndexedDB 维护（可增删改查），首启种子为出厂定义；
 *   远程增量   —— 远程模式下配置了 agentApiUrl 时，本地没有的同 ID 智能体作为补充，
 *                 标记 editable:false 且**不落本地库**，避免把服务端数据当成用户编辑；
 *   业务智能体 —— 中枢「智能体管理」下发，失败只记 agentsError。
 * ⚠️ 不可再用「远程为空就回退出厂定义」的写法：那会把用户删掉 / 改过的智能体悄悄还原。
 * 结果缓存，重复调用不请求（中枢 listPage 每次会触发远程同步，响应偏慢）。
 */
export async function ensureAgents(force = false) {
  // 已加载且非强制刷新时直接复用：本地增删改由 onAgentListChanged 同步重建，
  // 避免每次进页面都打一次中枢 listPage（它会触发远程同步，响应偏慢）。
  // 必须叠加 networkLayerLoaded：initChat 只拼装本地通用智能体，若只看
  // state.agents.length，先进 /chat 再进 /agent 会永久短路，业务智能体分组为空。
  if (!force && networkLayerLoaded && state.agents.length) return state.agents
  await ensureLocalAgents(force)
  remoteExtras = await loadRemoteExtras()
  hubAgentsCache = await loadHubAgents()
  networkLayerLoaded = true
  composeAgents()
  return state.agents
}

// 远程增量与中枢业务智能体的缓存，仅在 ensureAgents 时刷新；
// 本地列表变化（增删改）由 useAgentStore 广播后重新拼装，无需重新请求网络。
let remoteExtras = []
let hubAgentsCache = []
// 远程 + 中枢两层是否真正请求过（与 state.agents 是否非空无关）
let networkLayerLoaded = false

/** 本地通用智能体（editable）+ 远程增量 + 中枢业务智能体 */
function composeAgents() {
  const local = agentState.list.map((a) => ({ ...a, source: 'builtin' }))
  state.agents = [...local, ...remoteExtras, ...hubAgentsCache]
  registerAgents(state.agents)
}

// 管理面板改完立刻生效：重建候选列表并刷新 findAgent 注册表
onAgentListChanged(() => composeAgents())

/** 远程智能体接口里本地没有的部分；失败或本地模式返回空数组 */
async function loadRemoteExtras() {
  if (!(isRemote.value && state.settings.agentApiUrl)) return []
  const res = await requestListAgents({ apiUrl: state.settings.agentApiUrl })
  if (!res.ok) {
    state.error = res.error
    return []
  }
  const known = new Set(agentState.list.map((a) => String(a.id)))
  return res.agents
    .filter((a) => a && a.id && !known.has(String(a.id)))
    .map((a) => ({ ...a, source: a.source || 'builtin', editable: false }))
}

/** 拉取中枢业务智能体；任何失败只写 agentsError 并返回空数组 */
async function loadHubAgents() {
  state.agentsError = ''
  const apiUrl = state.settings.hubApiUrl || DEFAULT_HUB_API_URL
  // 登录态统一来自登录页的 dashboard 账号，这里不再用写死账号静默重登：
  // 没有 token 或 token 过期时直接提示用户重新登录。
  if (!getHubToken()) {
    state.agentsError = '未获取到登录凭证，请重新登录'
    return []
  }
  let res = await requestHubAgents({ apiUrl })
  // token 过期同样报 401/未登录，提示重新登录（不再静默换号）
  if (!res.ok && /(401|未登录|登录已过期)/.test(String(res.error || ''))) {
    state.agentsError = '登录已过期，请退出后重新登录'
    return []
  }
  if (!res.ok) {
    state.agentsError = `业务智能体加载失败：${briefError(res.error)}`
    return []
  }
  if (!res.agents.length) state.agentsError = '中枢「智能体管理」暂无可用的业务智能体'
  return res.agents
}

/** 中枢异常信息常夹带 HTML 错误页，面板里只保留一行可读文案 */
function briefError(msg) {
  const plain = String(msg || '未知错误').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return plain.length > 80 ? `${plain.slice(0, 80)}…` : plain
}

/**
 * 打开某个智能体的会话（智能体页「开始对话」入口 / 输入框切换智能体）
 * 已存在该智能体的会话则直接复用，否则新建并注入 agentId。
 * 中枢业务智能体没有「按智能体建会话」接口，一律在本地建会话。
 * 提示词含 {{变量}} 且尚未填全时，顺带打开变量填写弹窗（不 await，由 ChatView 渲染）。
 */
export async function openAgentSession(agentId) {
  if (!agentId) return null
  // 确保本地智能体已就绪，否则 findAgent 只能回退出厂定义，拿不到用户改过的提示词
  await ensureLocalAgents()
  // 每次进入某个智能体的会话都重新探测一次入参：Dify 应用改过变量（增删/改名）后，
  // 内存缓存还是旧的，会表现为「明明改了两个变量，弹窗只有一个」
  await syncDifyInputSpecs(findAgent(agentId), true)
  const exist = state.sessions.find((s) => s.agentId === agentId)
  if (exist) {
    await selectSession(exist.id)
    maybePromptVars(findAgent(agentId), exist)
    return exist
  }
  const agent = findAgent(agentId)
  const title = agent ? `${agent.name} · 新会话` : ''
  if (isRemote.value && agent?.source !== 'hub') {
    const res = await requestCreateAgentSession({
      apiUrl: state.settings.agentApiUrl, agentId, title
    })
    if (res.ok) {
      state.sessions.unshift(res.session)
      await persistSessions()
      await selectSession(res.session.id)
      maybePromptVars(agent, res.session)
      return res.session
    }
    state.error = res.error
  }
  const session = await createSession({ agentId, title })
  maybePromptVars(agent, session)
  return session
}

/** 有待填变量才弹窗；用户没填全时发送前有闸门兜底 */
function maybePromptVars(agent, session) {
  if (!agent || !session) return
  // 工作流：入参属于「每次运行」，发送前会再确认一遍，进会话时就不打扰了
  const rt = resolveAgentRuntime(agent, modelState.list, bindOf(String(agent.id ?? '')))
  if (rt.kind === 'dify' && rt.appType === 'workflow') return
  if (pendingVars(agent, session).length) openVarsDialog({ sessionId: session.id, agent, session })
}

/**
 * 把 Dify 应用声明的输入变量同步到智能体对象上（agent.difyInputs），
 * 供「提示词变量」弹窗渲染与发送前闸门使用。
 * 工作流常把 idCard / query 声明为必填，不传就 400「xxx is required in input form」；
 * 探测失败静默返回，不影响非 Dify 智能体与其它链路。
 *
 * @param {Object} agent 智能体
 * @param {boolean} force true 时忽略内存缓存重新探测（Dify 应用改过入参后用）
 */
async function syncDifyInputSpecs(agent, force = false) {
  if (!agent) return []
  const rt = resolveAgentRuntime(agent, modelState.list, bindOf(String(agent.id ?? '')))
  if (rt.kind !== 'dify') {
    if (Array.isArray(agent.difyInputs) && agent.difyInputs.length) agent.difyInputs = []
    return []
  }
  agent.difyInputs = await fetchAppInputForm(runtimeToCfg(rt), { force })
  return agent.difyInputs
}

/**
 * Dify 请求的 inputs：会话里在「提示词变量」弹窗填的值。
 * 对话型应用（chat/agent/completion）的 query 就是本轮问题，允许用聊天文本自动补；
 * 工作流则一律以弹窗填写为准 —— 它的入参是数据契约，拿聊天文本顶替会对不上要求。
 */
function buildDifyInputs(session, content, isWorkflow = false) {
  const inputs = { ...(session?.agentVariables || {}) }
  if (isWorkflow) return inputs
  const specs = activeAgent.value?.difyInputs
  if (!Array.isArray(specs) || !specs.length) return inputs
  specs.forEach((s) => {
    if (!s || !DIFY_CHAT_INPUTS.includes(s.name)) return
    const cur = inputs[s.name]
    if (cur === undefined || cur === null || cur === '') inputs[s.name] = content
  })
  return inputs
}

/**
 * 该智能体当前生效的「结果整理」规则。
 * 优先级：智能体自己的绑定配置（含自定义规则）> 场景管理「报告模板」里关联的模板。
 * 返回 { enabled, modelId, prompt } 或 null。
 */
function resolveSummaryRule(agentId) {
  const own = postProcessOf(agentId)
  if (own && own.enabled) return own
  const tpl = templateForAgent(agentId)
  if (tpl) return { enabled: true, modelId: tpl.modelId || '', prompt: tpl.prompt }
  return null
}

/**
 * 工作流「结果整理」：把 Dify 返回的原始内容交给指定模型按规则重写成可读结论。
 * 整理失败（没选模型、模型报错、被中止）时返回空串，调用方回落原始内容，绝不吞结果。
 */
async function summarizeDifyOutput({ post, raw, draft, signal }) {
  if (!post || !post.enabled) return { ok: false, reason: '未启用结果整理' }
  // 模板可能不指定模型：回落到第一个可用的非 Dify 模型（Dify 配置本身是业务智能体，不能拿来整理）
  const pick = post.modelId
    ? modelState.list.find((m) => String(m.id) === String(post.modelId))
    : (modelState.list || []).find((m) => m.enabled !== false && !isDifyProvider(m.provider))
  if (!pick) return { ok: false, reason: post.modelId ? '指定的整理模型已被删除' : '没有可用的整理模型（请到「设置大模型」配置一条非 Dify 的模型）' }
  const cfg = pick
  const res = await callProvider({
    cfg,
    messages: [
      { role: 'system', content: post.prompt },
      { role: 'user', content: String(raw).slice(0, 12000) }
    ],
    stream: true,
    signal,
    onDelta: (_chunk, full) => { draft.content = full }
  })
  if (!res.ok) return { ok: false, reason: res.error || `${cfg.name} 调用失败` }
  const text = String(res.content || '')
  if (!text.trim()) return { ok: false, reason: `${cfg.name} 返回空内容` }
  return { ok: true, text }
}

/**
 * 保存提示词变量填写结果到会话头
 * @param {string} sessionId
 * @param {Record<string,string>} values
 */
export async function saveAgentVars(sessionId, values = {}) {
  const session = state.sessions.find((s) => s.id === sessionId) || null
  if (!session) {
    closeVarsDialog()
    return { ok: false, error: '会话不存在' }
  }
  const clean = {}
  Object.keys(values || {}).forEach((k) => {
    const name = String(k).trim()
    const val = String(values[k] ?? '').trim()
    if (name && val) clean[name] = val
  })
  session.agentVariables = clean
  if (isRemote.value) {
    const res = await requestUpdateSession({
      apiUrl: chatApiUrl.value, sessionId, payload: { agentVariables: clean }
    })
    if (!res.ok) state.error = res.error
  }
  await persistSessions()
  closeVarsDialog()
  // 工作流：入参确认完，直接把刚才被按住的那条消息发出去，不用再点一次发送
  if (pendingWorkflowSend) {
    const next = pendingWorkflowSend
    pendingWorkflowSend = null
    confirmVarsForNextSend = true
    sendMessage(next)
  }
  return { ok: true }
}

// ============ 对话 ============

/** 组装送给模型的上下文：智能体提示词里的 {{变量}} 用本会话填写值替换 */
function buildContext() {
  // role='tool'（MCP 手动调用结果）一并带上：provider 适配层会把它折叠成 user 轮次，
  // 模型因此能读到工具输出，而不只是界面上看得到。
  const history = state.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant' || m.role === 'tool') && m.status !== 'streaming' && (m.content || m.images?.length))
    .slice(-CONTEXT_LIMIT)
    .map((m) => ({
      role: m.role, content: m.content, images: m.images,
      toolName: m.tool?.toolName || m.toolName,
      tool_call_id: m.tool_call_id
    }))
  // 全局规则与记忆（设置 → 规则和记忆）：拼到系统提示词尾部，始终生效
  const rmBlock = buildRulesMemoryBlock()
  const agent = activeAgent.value
  const raw = agent?.systemPrompt ? String(agent.systemPrompt) : ''
  if (!raw && !rmBlock) return history
  const { text } = renderPrompt(raw, activeSession.value?.agentVariables || {})
  const system = [text, rmBlock].filter(Boolean).join('\n\n')
  return [{ role: 'system', content: system }, ...history]
}

/**
 * 发送一条消息
 * @param {{text:string, images?:Array, thinking?:boolean}} payload
 */
export async function sendMessage({ text = '', images = [], thinking = state.settings.thinkingDefault } = {}) {
  let content = String(text).trim()
  if (state.sending) return { ok: false, error: '正在生成中，请先停止' }
  if (!content && !images.length) return { ok: false, error: '消息为空' }

  state.error = ''
  const sessionId = state.activeId || (await createSession({})).id
  if (!state.activeId) await selectSession(sessionId)

  // 智能体实际走的运行时：本地 Dify 绑定 → 中枢 config 内联 Dify → 引用「设置大模型」的
  // Dify 条目 → 回落 openai。中枢业务智能体的绑定只存在本地覆盖表，不回写中枢。
  // 命中 Dify 时完全绕开「设置模型」，用引用条目/内联下发的地址与密钥。
  // 提前到变量闸门之前：工作流要按运行时决定是否「每次运行都确认一遍入参」
  const cfg = currentModel.value
  const agentRuntime = resolveAgentRuntime(
    activeAgent.value,
    modelState.list,
    bindOf(String(activeAgent.value?.id ?? ''))
  )
  const difyAgent = agentRuntime.kind === 'dify' ? agentRuntime : null
  const difyWorkflow = !!difyAgent && difyAgent.appType === 'workflow'
  // Dify：system/变量/上下文都在服务端维护，前端只送本轮输入（工具结果需拼进 content）
  const useDify = !!difyAgent || (!!cfg && isDifyProvider(cfg.provider))
  const modelTag = difyAgent
    ? `Dify · ${difyWorkflow ? '工作流' : '智能体'}`
    : cfg ? `${cfg.name} · ${cfg.model}` : state.settings.model

  // 进入发送前先同步 Dify 应用的输入变量清单（读缓存，命中时不发请求），
  // 否则工作流的必填变量（idCard 等）闸门看不到，会一路打到 Dify 才 400
  await syncDifyInputSpecs(activeAgent.value)

  // 变量闸门：智能体提示词里的 {{变量}} 没填全就不发起请求，
  // 否则大模型会收到带原始占位符的提示词，报告格式直接跑偏。
  const gateSession = state.sessions.find((s) => s.id === sessionId)
  const missing = pendingVars(activeAgent.value, gateSession)
  if (missing.length) {
    openVarsDialog({ sessionId, agent: activeAgent.value, session: gateSession })
    const tip = `请先填写提示词变量：${missing.join('、')}`
    state.error = tip
    // needsVars：让视图侧把输入框草稿还给用户，别让人白打一遍字
    return { ok: false, error: tip, needsVars: true }
  }

  // 工作流的入参是「每次运行」的输入，不是会话常量：填过一次不代表下次还用同样的值。
  // 因此每次发送前弹一次（预填上次的值），确认后由 saveAgentVars 接着把这条发出去。
  if (difyWorkflow && !confirmVarsForNextSend) {
    pendingWorkflowSend = { text, images, thinking }
    openVarsDialog({ sessionId, agent: activeAgent.value, session: gateSession })
    state.error = ''
    return { ok: false, error: '', needsVars: true, quiet: true }
  }
  confirmVarsForNextSend = false

  const userMsg = createMessageRecord({
    sessionId, role: 'user', content, images, status: 'done'
  })
  // 记录发送前已有的消息 ID：结束后只把本轮新增的消息同步后端
  const seenIds = new Set(state.messages.map((m) => m.id))
  state.messages.push(userMsg)
  const session = state.sessions.find((s) => s.id === sessionId)
  if (session) {
    if (session.title === '新会话' || session.title.endsWith('· 新会话')) {
      session.title = session.agentId && session.title.endsWith('· 新会话')
        ? `${findAgent(session.agentId)?.name || '智能体'} · ${deriveTitle(content)}`
        : deriveTitle(content)
    }
  }

  const draftSeed = createMessageRecord({
    sessionId, role: 'assistant', content: '', reasoning: '', status: 'streaming',
    model: modelTag
  })
  state.messages.push(draftSeed)
  // 必须取回响应式代理再改写：直接改 push 进去的原始对象不会触发视图更新
  const draft = state.messages[state.messages.length - 1]
  // 锁定本次会话的消息桶引用：用户在流式途中切会话时，
  // state.messages 会被整体替换，落库必须写回原来那个桶
  const bucket = state.messages
  state.streamingId = draft.id
  state.sending = true

  abortCtrl = new AbortController()
  const signal = abortCtrl.signal
  const startedAt = Date.now()

  // 用户通过 / 显式选定的 MCP 工具：先强制调用，把结果交给模型。
  // 非 Dify 路径推一条 role='tool' 气泡（buildContext 会带入上下文）；
  // Dify 不接收前端上下文，因此把结果直接拼进本轮 content。
  const forced = selectedMcpTool.value
  let skipModel = false
  if (forced) {
    const toolName = forced.tool?.name || '工具'
    draft.content = `🔧 正在解析「${toolName}」所需参数…`
    try {
      const schema = forced.tool?.inputSchema
      // 顺序（用户要求）：先让大模型按 schema 解析出准确参数 → 再调 MCP 取数 → 最后送模型推理总结。
      // 无可用模型或解析失败时，回落启发式映射，保证不阻塞。
      let args = null
      if (!useDify) {
        const bound = await llmBindToolArgs({ cfg, inputSchema: schema, text: content, signal })
        if (bound) args = bound
      }
      if (!args) args = textToToolArgs(schema, content)
      coerceArgsToSchema(schema, args)
      applyMcpAccessToken(args)
      // 入参校验拦截：必填缺失 / 类型不符 / 枚举非法时绝不发起调用，提示用户按格式补充
      const issues = validateToolArgs(schema, args)
      if (issues.length) {
        draft.status = 'error'
        draft.error = `工具「${toolName}」入参不满足要求，已拦截本次查询：${issues.join('；')}。请按格式补充后重新发送。必填参数：${requiredFormatHint(schema)}`
        state.error = draft.error
        skipModel = true
      } else {
        draft.content = `🔧 正在调用工具「${toolName}」…`
        let res = await callTool(forced.server, toolName, args, {
          signal, inject: forced.server?.injectDefaults || {}
        })
        // 参数校验类错误 → 让模型重绑一次再试（自愈，新增工具无需逐工具适配）
        if (!res.ok && isArgValidationError(res.error) && !useDify) {
          const bound = await llmBindToolArgs({ cfg, inputSchema: schema, text: content, signal })
          if (bound) {
            args = bound
            coerceArgsToSchema(schema, args)
            applyMcpAccessToken(args)
            res = await callTool(forced.server, toolName, args, { signal, inject: forced.server?.injectDefaults || {} })
          }
        }
        if (signal.aborted) throw new Error('已中止')
        if (!res.ok) {
          draft.status = 'error'
          draft.error = `工具「${toolName}」调用失败：${res.error || '未知错误'}`
          state.error = draft.error
          skipModel = true
        } else {
          const toolText = String(res.text || '').slice(0, MCP_RESULT_LIMIT) || '（工具无文本输出）'
          if (useDify) {
            content = `${content}\n\n[工具 ${toolName} 返回]\n${toolText}`
          } else {
            const toolMsg = createMessageRecord({
              sessionId, role: 'tool', content: toolText, status: 'done',
              model: `MCP · ${forced.serverName || ''}`,
              tool: { serverName: forced.serverName, toolName, args, elapsed: res.elapsed || 0 }
            })
            // 工具结果气泡必须排在助手回答之前：插到 draft 前面，而不是追加到末尾
            const di = bucket.indexOf(draft)
            if (di >= 0) bucket.splice(di, 0, toolMsg)
            else bucket.push(toolMsg)
          }
        }
      }
    } catch (e) {
      if (!signal.aborted) {
        draft.status = 'error'
        draft.error = `工具「${toolName}」调用异常：${e?.message || e}`
        state.error = draft.error
      }
      skipModel = true
    }
    draft.content = '' // 清空占位文案，准备承接模型输出（失败时仅展示 error）
  }

  // Dify 应用的 system 提示词、变量与上下文都在 Dify 侧配置/维护（靠 conversation_id 续聊），
  // 前端再拼一份 messages 既无效也会与 Dify 侧重复，因此只送本轮用户输入。
  const context = useDify
    ? [{ role: 'user', content, images }]
    : buildContext()

  /** 流式回调：只改内存，不做持久化 */
  const onReasoning = (_chunk, full) => { draft.reasoning = full }
  // 多轮工具调用时，前一轮的正文要保留，新一轮的增量接在其后
  let carried = ''
  const onDelta = (_chunk, full) => { draft.content = carried + full }

  try {
    if (skipModel) {
      // 强制工具调用已失败：草稿已标红，不再请求模型
    } else if (difyAgent) {
      // 中枢指定的 Dify 智能体 / 工作流：提示词、模型与上下文均在 Dify 应用侧维护，
      // 失败时直接呈现错误气泡，绝不回落演示数据（否则现场会把演示内容当成真实结论）。
      // 业务智能体按「单轮」调用：不把本会话的 conversation_id 传给 Dify，
      // 否则 Dify 侧会带着前几轮历史继续生成，输出和在「调试与预览」里单条试的结果不一致。
      const singleTurn = activeAgent.value?.source === 'hub'
      const res = await callDifyAgent({
        runtime: difyAgent,
        query: content || '请分析以下图片',
        inputs: buildDifyInputs(session, content, difyWorkflow),
        // 工作流协议没有 conversation_id，传了也不会生效，明确不给
        conversationId: difyWorkflow || singleTurn ? '' : (session?.difyConversationId || ''),
        // user 位带上「智能体 + 登录账号」，让同一 Dify 应用在不同智能体/用户下隔离会话
        user: difyUserForAgent(activeAgent.value),
        signal, onDelta, onReasoning
      })
      // 多轮依赖 conversation_id，首轮返回后写回会话头，后续追问自动续接（单轮智能体不记）
      if (!singleTurn && res.conversationId && session && session.difyConversationId !== res.conversationId) {
        session.difyConversationId = res.conversationId
      }
      if (res.aborted) draft.status = 'aborted'
      else if (!res.ok) {
        // 入参清单是懒探测的，Dify 应用改过变量后可能已过期。
        // 命中「xxx is required in input form」就强制重探一次，并把弹窗重新打开让人补齐。
        if (/is required in input form/i.test(String(res.error || ''))) {
          await syncDifyInputSpecs(activeAgent.value, true)
          openVarsDialog({ sessionId, agent: activeAgent.value, session })
        }
        draft.status = 'error'
        draft.error = res.error || 'Dify 智能体调用失败'
        state.error = draft.error
      } else {
        // 工作流 / completion 型没有流式增量，结果只在 res.content 里（工作流取 outputs 首个可读字段），
        // 不在这里回填的话正文一直是空的，最后会显示成「生成失败」
        if (!draft.content && res.content) draft.content = res.content
        if (!draft.reasoning && res.reasoning) draft.reasoning = res.reasoning
        if (res.images?.length) draft.images = res.images
        // 结果整理：工作流常返回原始 JSON，交给指定模型按规则重写后再显示。
        // 规则优先级：智能体自己的「结果整理」> 场景管理里关联的报告模板
        const post = resolveSummaryRule(activeAgent.value?.id)
        if (post && res.content) {
          const rawText = String(res.content)
          draft.content = '正在按规则整理结果…'
          const r = await summarizeDifyOutput({ post, raw: rawText, draft, signal })
          // 整理没生效时把原因明写在正文里，避免「明明配了模板却像没整理」
          draft.content = r.ok ? r.text : `${rawText}\n\n---\n（结果整理未生效：${r.reason}）`
        }
      }
    } else if (cfg && !cfg.apiKey) {
      // 缺密钥直接短路，避免无意义的跨域请求
      draft.status = 'error'
      draft.error = `「${cfg.name}」尚未填写 API Key，请在右上角头像菜单的「设置大模型」中补全后再发送。`
      state.error = draft.error
    } else if (cfg) {
      // 直连用户配置的模型端点（OpenAI 兼容 / Anthropic / Dify，Dify 由 provider.js 委派 dify.js）
      // OpenAI 兼容分支可携带 MCP 工具，模型自主发起 function-calling（服务需在 MCP 页打开「允许会话调用」）
      const { specs, index } = await resolveChatTools(cfg)
      let ctx = context
      let rounds = 0
      let failStreak = 0
      if (!Array.isArray(draft.toolCalls)) draft.toolCalls = []
      for (;;) {
        const res = await callProvider({
          cfg, messages: ctx, thinking, signal, onDelta, onReasoning,
          conversationId: useDify ? (session?.difyConversationId || '') : undefined,
          sessionId,
          tools: specs.length ? specs : undefined
        })
        // Dify 多轮依赖 conversation_id，首轮返回后写回会话头，后续追问自动续接
        if (useDify && res.conversationId && session && session.difyConversationId !== res.conversationId) {
          session.difyConversationId = res.conversationId
        }
        if (res.aborted) {
          draft.status = 'aborted'
          break
        }
        if (!res.ok) {
          draft.status = 'error'
          draft.error = res.error
          state.error = res.error
          break
        }
        if (res.images?.length) draft.images = res.images
        const calls = (res.toolCalls || []).filter((c) => c?.function?.name)
        // 模型没有再要工具，本轮即为最终回答
        if (!calls.length) break
        if (rounds >= MCP_MAX_ROUNDS) {
          draft.status = 'error'
          draft.error = `已达工具调用轮次上限（${MCP_MAX_ROUNDS} 轮），请缩小问题范围后重试。`
          state.error = draft.error
          break
        }
        rounds += 1
        const ran = await runToolCalls({ calls, index, signal, failStreak, sink: draft.toolCalls })
        failStreak = ran.failStreak
        // 连续失败熔断，避免把 token 烧在同一个坏工具上
        if (failStreak >= MCP_MAX_FAIL_STREAK) {
          draft.status = 'error'
          draft.error = `工具连续调用失败 ${failStreak} 次，已停止：${ran.toolMessages.slice(-1)[0]?.content || ''}`
          state.error = draft.error
          break
        }
        if (signal.aborted) {
          draft.status = 'aborted'
          break
        }
        // 把工具结果拼回上下文，下一轮的增量接在已有正文之后
        carried = draft.content ? `${draft.content}\n\n` : ''
        ctx = [
          ...ctx,
          { role: 'assistant', content: res.content || '', tool_calls: calls },
          ...ran.toolMessages
        ]
      }
    } else {
      // 没有任何可用模型（已启用列表为空，或选中项被删/停用后回落失败）：
      // 明确报错指引，不再走「后端默认补全」死路径
      draft.status = 'error'
      draft.error = '没有可用的模型，请在右上角头像菜单的「设置大模型」中添加并启用后再发送。'
      state.error = draft.error
    }
  } catch (e) {
    draft.status = 'error'
    draft.error = e?.message || String(e)
    state.error = draft.error
    console.warn('[useChatStore] 生成失败:', e)
  } finally {
    clearSelectedMcpTool() // 消费完成，无论成败都清空本次选中
    if (draft.status === 'streaming') {
      if (draft.content) draft.status = 'done'
      else {
        // 不带原因的空失败最难排查，至少给出下一步动作
        draft.status = 'error'
        draft.error = draft.error || '未收到任何回复内容：Dify 应用可能执行失败或输出为空，可点「重试」或在 Dify 侧查看运行日志'
      }
    }
    draft.durationMs = Date.now() - startedAt
    draft.createdAt = draft.createdAt || startedAt
    state.sending = false
    state.streamingId = ''
    abortCtrl = null
    const preview = derivePreview(draft) || derivePreview(userMsg)
    touchSession(state.sessions.find((s) => s.id === sessionId), preview)
    await persistSessions()
    await idbSaveMessages(sessionId, bucket)
    // 会话与消息默认同步后端（失败仅提示，本地已落）
    await syncTurnToRemote(sessionId, bucket, seenIds)
  }

  return { ok: draft.status === 'done', message: draft, error: draft.error }
}

/** 停止生成（保留已产出的半截内容并落库） */
export function stopStreaming() {
  if (abortCtrl) {
    abortCtrl.abort()
    abortCtrl = null
  }
  if (state.streamingId) {
    const draft = state.messages.find((m) => m.id === state.streamingId)
    if (draft && draft.status === 'streaming') draft.status = 'aborted'
    state.streamingId = ''
    state.sending = false
  }
}

/** 重新生成最后一条 assistant 回复 */
export async function regenerateLast({ thinking = state.settings.thinkingDefault } = {}) {
  if (state.sending) return { ok: false, error: '正在生成中' }
  let lastUserIdx = -1
  for (let i = state.messages.length - 1; i >= 0; i--) {
    if (state.messages[i].role === 'user') { lastUserIdx = i; break }
  }
  if (lastUserIdx === -1) return { ok: false, error: '没有可重答的用户消息' }
  const lastUser = state.messages[lastUserIdx]
  state.messages = state.messages.slice(0, lastUserIdx)
  return sendMessage({ text: lastUser.content, images: lastUser.images, thinking })
}

/**
 * 插入一条 MCP 工具调用结果（P4a 手动调用）。
 * 生成过程中不插入：此时 bucket 已被 sendMessage 锁定，插入会让落库顺序错乱。
 * @param {{serverName:string, toolName:string, args?:Object, text:string, elapsed?:number}} payload
 */
export async function addToolMessage({ serverName = '', toolName = '', args = {}, text = '', elapsed = 0 } = {}) {
  const content = String(text || '').trim()
  if (state.sending) return { ok: false, error: '正在生成回答，请先停止后再插入工具结果' }
  if (!content) return { ok: false, error: '工具没有返回可插入的文本内容' }
  const sessionId = state.activeId || (await createSession({})).id
  if (!state.activeId) await selectSession(sessionId)
  const msg = createMessageRecord({
    sessionId,
    role: 'tool',
    content,
    status: 'done',
    model: `MCP · ${serverName}`,
    tool: { serverName, toolName, args: args && typeof args === 'object' ? args : {}, elapsed: Number(elapsed) || 0 }
  })
  state.messages.push(msg)
  const session = state.sessions.find((s) => s.id === sessionId)
  touchSession(session, `[工具 ${toolName}] ${derivePreview(msg)}`)
  await persistSessions()
  await idbSaveMessages(sessionId, state.messages)
  return { ok: true, message: msg }
}

export { state }

/**
 * 供组件按需使用的门面。
 * 单例：任意组件调用 useChatStore() 拿到的都是同一份 state。
 */
export function useChatStore() {
  return {
    state,
    activeSession,
    activeAgent,
    groupedSessions,
    isRemote,
    chatApiUrl,
    modelChoices,
    activeModelId,
    directModel,
    chooseModel,
    initChat,
    updateSettings,
    migrateLocalToRemote,
    reloadSessions,
    createSession,
    selectSession,
    renameSession,
    togglePin,
    deleteSession,
    clearSessionMessages,
    loadMoreMessages,
    ensureAgents,
    saveAgentVars,
    sendMessage,
    stopStreaming,
    regenerateLast,
    addToolMessage,
    selectedMcpTool,
    setSelectedMcpTool,
    clearSelectedMcpTool,
    toolParamsSummary,
    openAgentSession
  }
}

export default useChatStore
