/**
 * 聊天助手状态门面（模块级单例）
 *
 * 项目未使用 Pinia，这里用「模块作用域的 reactive 单例 + 导出门面函数」实现跨组件共享，
 * 视图只调用门面方法，不直接触碰 IndexedDB 与 API 层。
 *
 * 数据源分流（settings.dataMode）：
 *   local  → utils/chatStore.js（IndexedDB 模拟入库，测试环境默认）
 *   remote → api/chat.js 的 requestXxx（后端就绪后填写 chatApiUrl 即可切换）
 *
 * 流式约定：
 *   发送后立即插入一条 status:'streaming' 的 assistant 占位消息，
 *   onReasoning / onDelta 只改内存对象（正文以纯文本渲染，避免逐 token 跑 markdown），
 *   结束（done / aborted / error）后再整体落库。
 */
import { reactive, computed } from 'vue'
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
  requestListMessages,
  requestChatCompletion,
  streamChatCompletion,
  mockListSessions,
  mockListMessages,
  mockStreamReply,
  DEFAULT_CHAT_API_URL
} from '@/api/chat'
import {
  findAgent,
  registerAgents,
  requestCreateAgentSession,
  requestHubAgents,
  requestListAgents,
  DEFAULT_HUB_API_URL
} from '@/api/agent'
import { callProvider, toOpenAITools } from '@/api/provider'
import { callTool } from '@/api/mcp'
import { useMcpStore } from './useMcpStore'
import { isDifyProvider } from '@/utils/modelStore'
import { callDifyAgent } from '@/api/dify'
import { useModelStore } from './useModelStore'
import { useAgentStore } from './useAgentStore'
import { pendingVars, openVarsDialog, closeVarsDialog } from './useAgentVars'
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

// ============ 派生 ============

const activeSession = computed(() => state.sessions.find((s) => s.id === state.activeId) || null)
const activeAgent = computed(() => (activeSession.value?.agentId ? findAgent(activeSession.value.agentId) : null))
const groupedSessions = computed(() => groupSessionsByTime(state.sessions, Date.now()))
const isRemote = computed(() => state.settings.dataMode === 'remote')
const chatApiUrl = computed(() => state.settings.chatApiUrl || DEFAULT_CHAT_API_URL)

// ---- 模型配置（与 AppHeader 的「设置模型」面板共享同一份单例）----
const { currentModel, usableModels, setActiveModel, ensureModels, modelState } = useModelStore()

// ---- 通用智能体（与智能体页的「管理智能体」面板共享同一份单例）----
const { agentState, ensureLocalAgents, onAgentListChanged } = useAgentStore()

/** 聊天框下拉的选中值：以模型单例为唯一真源，避免停用/删除后与 settings 镜像不一致 */
const activeModelId = computed(() => modelState.activeId)

/** 聊天框的模型候选：内置模式 + 全部已启用的自定义模型 */
const modelChoices = computed(() => [
  {
    value: '',
    label: state.settings.dataMode === 'remote' ? '后端网关默认模型' : '本地演示模型'
  },
  ...usableModels.value.map((m) => ({
    value: m.id,
    label: `${m.name}${m.apiKey ? '' : '（未填密钥）'}`,
    provider: m.provider,
    ready: !!m.apiKey
  }))
])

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
      const [settings] = await Promise.all([loadSettings(), ensureModels(), ensureLocalAgents()])
      state.settings = settings
      let sessions = await idbLoadSessions()
      // 首次进入本地模式：灌入演示会话，便于直接观察「按时间分组」效果
      if (!sessions.length && state.settings.dataMode !== 'remote') {
        sessions = mockListSessions()
        await idbSaveSessions(sessions)
        await Promise.all(sessions.slice(0, 2).map((s) => idbSaveMessages(s.id, mockListMessages(s.id))))
        const seeded = await idbLoadSessions()
        sessions = seeded.length ? seeded : sessions
      }
      state.sessions = sessions
      if (!state.activeId || !sessions.some((s) => s.id === state.activeId)) {
        state.activeId = sessions[0]?.id || ''
      }
      if (state.activeId) await refreshMessages(state.activeId)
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

// ============ 设置 ============

export async function updateSettings(patch) {
  state.settings = await saveSettings(patch)
  return state.settings
}

/** 切换数据源模式；切到 remote 会尝试真实拉取，失败则回退并提示 */
export async function switchDataMode(dataMode, extra = {}) {
  const next = await updateSettings({ dataMode, ...extra })
  await reloadSessions()
  return next
}

/** 切换聊天框使用的模型；'' = 回到内置演示 / 后端网关默认模型 */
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
      } else {
        state.sessions = res.sessions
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
  // 避免每次进页面都打一次中枢 listPage（它会触发远程同步，响应偏慢）
  if (!force && state.agents.length) return state.agents
  await ensureLocalAgents(force)
  remoteExtras = await loadRemoteExtras()
  hubAgentsCache = await loadHubAgents()
  composeAgents()
  return state.agents
}

// 远程增量与中枢业务智能体的缓存，仅在 ensureAgents 时刷新；
// 本地列表变化（增删改）由 useAgentStore 广播后重新拼装，无需重新请求网络。
let remoteExtras = []
let hubAgentsCache = []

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
  const res = await requestHubAgents({ apiUrl: state.settings.hubApiUrl || DEFAULT_HUB_API_URL })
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
  if (pendingVars(agent, session).length) openVarsDialog({ sessionId: session.id, agent, session })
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
    .map((m) => ({ role: m.role, content: m.content, images: m.images }))
  const agent = activeAgent.value
  const raw = agent?.systemPrompt ? String(agent.systemPrompt) : ''
  if (!raw) return history
  const { text } = renderPrompt(raw, activeSession.value?.agentVariables || {})
  return [{ role: 'system', content: text }, ...history]
}

/**
 * 发送一条消息
 * @param {{text:string, images?:Array, thinking?:boolean}} payload
 */
export async function sendMessage({ text = '', images = [], thinking = state.settings.thinkingDefault } = {}) {
  const content = String(text).trim()
  if (state.sending) return { ok: false, error: '正在生成中，请先停止' }
  if (!content && !images.length) return { ok: false, error: '消息为空' }

  state.error = ''
  const sessionId = state.activeId || (await createSession({})).id
  if (!state.activeId) await selectSession(sessionId)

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

  const userMsg = createMessageRecord({
    sessionId, role: 'user', content, images, status: 'done'
  })
  state.messages.push(userMsg)
  const session = state.sessions.find((s) => s.id === sessionId)
  if (session) {
    if (session.title === '新会话' || session.title.endsWith('· 新会话')) {
      session.title = session.agentId && session.title.endsWith('· 新会话')
        ? `${findAgent(session.agentId)?.name || '智能体'} · ${deriveTitle(content)}`
        : deriveTitle(content)
    }
  }

  // 已选用自定义模型 → 记录真实模型名，否则沿用设置里的内置标识
  const cfg = currentModel.value
  // 中枢 config 指定了 Dify 应用的智能体：完全绕开「设置模型」，用下发的地址与密钥
  const difyAgent = activeAgent.value?.runtime?.kind === 'dify' ? activeAgent.value.runtime : null
  const modelTag = difyAgent
    ? `Dify · ${difyAgent.appType === 'workflow' ? '工作流' : '智能体'}`
    : cfg ? `${cfg.name} · ${cfg.model}` : state.settings.model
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
  // Dify 应用的 system 提示词、变量与上下文都在 Dify 侧配置/维护（靠 conversation_id 续聊），
  // 前端再拼一份 messages 既无效也会与 Dify 侧重复，因此只送本轮用户输入。
  const useDify = !!difyAgent || (!!cfg && isDifyProvider(cfg.provider))
  const context = useDify
    ? [{ role: 'user', content, images }]
    : buildContext()

  /** 流式回调：只改内存，不做持久化 */
  const onReasoning = (_chunk, full) => { draft.reasoning = full }
  // 多轮工具调用时，前一轮的正文要保留，新一轮的增量接在其后
  let carried = ''
  const onDelta = (_chunk, full) => { draft.content = carried + full }

  try {
    if (difyAgent) {
      // 中枢指定的 Dify 智能体 / 工作流：提示词、模型与上下文均在 Dify 应用侧维护，
      // 失败时直接呈现错误气泡，绝不回落演示数据（否则现场会把演示内容当成真实结论）。
      const res = await callDifyAgent({
        runtime: difyAgent,
        query: content || '请分析以下图片',
        inputs: { ...(session?.agentVariables || {}) },
        conversationId: session?.difyConversationId || '',
        signal, onDelta, onReasoning
      })
      // 多轮依赖 conversation_id，首轮返回后写回会话头，后续追问自动续接
      if (res.conversationId && session && session.difyConversationId !== res.conversationId) {
        session.difyConversationId = res.conversationId
      }
      if (res.aborted) draft.status = 'aborted'
      else if (!res.ok) {
        draft.status = 'error'
        draft.error = res.error || 'Dify 智能体调用失败'
        state.error = draft.error
      } else if (res.images?.length) {
        draft.images = res.images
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
    } else if (isRemote.value) {
      const res = await streamChatCompletion({
        apiUrl: chatApiUrl.value, sessionId, messages: context,
        model: state.settings.model, thinking, signal, onDelta, onReasoning
      })
      if (!res.ok && !res.aborted) {
        // 流式不可用时退化为一次性补全
        const once = await requestChatCompletion({
          apiUrl: chatApiUrl.value, sessionId, messages: context,
          model: state.settings.model, thinking, signal
        })
        if (once.ok) {
          draft.content = once.message.content
          draft.reasoning = once.message.reasoning
          draft.images = once.message.images
        } else {
          draft.status = 'error'
          draft.error = once.error || res.error
          state.error = draft.error
        }
      } else if (res.aborted) {
        draft.status = 'aborted'
      }
    } else {
      const res = await mockStreamReply({
        question: content, thinking, signal, onDelta, onReasoning
      })
      if (res.aborted) draft.status = 'aborted'
      else if (!res.ok) {
        draft.status = 'error'
        draft.error = res.error
        state.error = res.error
      }
    }
  } catch (e) {
    draft.status = 'error'
    draft.error = e?.message || String(e)
    state.error = draft.error
    console.warn('[useChatStore] 生成失败:', e)
  } finally {
    if (draft.status === 'streaming') draft.status = draft.content ? 'done' : 'error'
    draft.durationMs = Date.now() - startedAt
    draft.createdAt = draft.createdAt || startedAt
    state.sending = false
    state.streamingId = ''
    abortCtrl = null
    const preview = derivePreview(draft) || derivePreview(userMsg)
    touchSession(state.sessions.find((s) => s.id === sessionId), preview)
    await persistSessions()
    await idbSaveMessages(sessionId, bucket)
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
    switchDataMode,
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
    openAgentSession
  }
}

export default useChatStore
