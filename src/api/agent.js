/**
 * 智能体 API —— 列表 / 详情 / 基于智能体建会话
 *
 * 范式与 api/archive.js、api/chat.js 一致：纯 fetch、统一返回包、不 throw、mock 显式导出。
 *
 * ── 后端就绪后的接口契约（REST）──────────────────────────────
 *  GET    /api/v1/agents                  → { agents: Agent[] }
 *  GET    /api/v1/agents/:id              → { agent: Agent }
 *  POST   /api/v1/agents/:id/sessions     → { session: Session }
 *
 *  Agent = { id, name, description, icon, category, tags,
 *            systemPrompt, presetQuestions, capabilities:{thinking,vision},
 *            builtin, order }
 *
 * ── 业务智能体来源：中枢管理系统「智能体管理」──────────────────
 *  GET /hub-api/agent/list → Result{code,message,data:{list:AgentInfo[],total}}
 *  AgentInfo 字段为 label / description / tagNames / enabled，见 requestHubAgents
 * ──────────────────────────────────────────────────────────
 */
import { reactive } from 'vue'
import { isDifyProvider, runtimeFromModel } from '@/utils/modelStore'

export const DEFAULT_AGENT_API_URL = '/agent-api/agents'

function apiUrl(base, path) {
  const root = String(base || DEFAULT_AGENT_API_URL).replace(/\/+$/, '')
  return `${root}${path}`
}

async function requestRaw(url, options, label) {
  try {
    const resp = await fetch(url, options)
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok) {
      return { ok: false, error: `${label}接口返回 HTTP ${resp.status}：${text.slice(0, 200)}`, raw: payload }
    }
    return { ok: true, raw: payload }
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, error: '请求已取消', aborted: true }
    return { ok: false, error: `${label}请求失败：${e?.message || e}`, raw: null }
  }
}

function extractArray(payload) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  for (const k of ['agents', 'list', 'data', 'result', 'results', 'records', 'items', 'rows']) {
    if (Array.isArray(payload[k])) return payload[k]
    if (payload[k] && typeof payload[k] === 'object' && Array.isArray(payload[k].list)) return payload[k].list
  }
  return []
}

const str = (v, d = '') => (v === undefined || v === null ? d : String(v))
const arr = (v) => (Array.isArray(v) ? v.map(String) : [])

// ============ 运行时路由（中枢 agent_info.config） ============

/** 缺省运行时：沿用本系统现有的大模型配置链路 */
const OPENAI_RUNTIME = { kind: 'openai' }
export const APP_TYPES = ['chat', 'agent', 'completion', 'workflow']
const RESPONSE_MODES = ['streaming', 'blocking', 'async']

/** declare 支持 ["a","b"] 与 [{name,label,required,type}] 两种写法 */
function normalizeDeclare(list) {
  if (!Array.isArray(list)) return []
  return list
    .map((it) => {
      if (typeof it === 'string') return { name: it.trim(), label: it.trim(), required: true, type: 'text', options: [] }
      if (!it || typeof it !== 'object') return null
      const name = str(it.name || it.key || it.variable).trim()
      if (!name) return null
      return {
        name,
        label: str(it.label || it.title || name).trim() || name,
        required: it.required === undefined || it.required === null ? true : !!it.required,
        type: ['text', 'textarea', 'number', 'select', 'date'].includes(String(it.type || '').toLowerCase())
          ? String(it.type).toLowerCase() : 'text',
        options: Array.isArray(it.options) ? it.options.map(String) : []
      }
    })
    .filter(Boolean)
}

/**
 * 解析中枢下发的 config（JSON 字符串或对象），决定该智能体走哪条运行时。
 * 任何解析失败、缺关键字段、runtime 非 dify 的情况一律回落 { kind:'openai' }，
 * 保证「后端配了脏数据也不会让智能体点不进会话」。
 * @param {string|Object} raw agent_info.config
 */
export function parseRuntime(raw) {
  if (raw === undefined || raw === null || raw === '') return { ...OPENAI_RUNTIME }
  let cfg = raw
  if (typeof cfg === 'string') {
    const s = cfg.trim()
    if (!s) return { ...OPENAI_RUNTIME }
    try { cfg = JSON.parse(s) } catch (e) { return { ...OPENAI_RUNTIME } }
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return { ...OPENAI_RUNTIME }

  const kind = String(cfg.runtime || cfg.kind || '').trim().toLowerCase()
  if (kind !== 'dify') return { ...OPENAI_RUNTIME }

  const apiBaseUrl = str(cfg.apiBaseUrl || cfg.baseUrl || cfg.api_base_url).trim().replace(/\/+$/, '')
  const apiKey = str(cfg.apiKey || cfg.api_key).trim()
  // 地址或密钥缺失时不认为它是可用的 Dify 智能体，直接回落
  if (!apiBaseUrl || !apiKey) return { ...OPENAI_RUNTIME }

  const appTypeRaw = String(cfg.appType || cfg.app_type || '').trim().toLowerCase()
  const appType = APP_TYPES.includes(appTypeRaw) ? appTypeRaw : 'chat'
  const modeRaw = String(cfg.responseMode || cfg.response_mode || '').trim().toLowerCase()

  return {
    kind: 'dify',
    appType,
    apiBaseUrl,
    apiKey,
    responseMode: RESPONSE_MODES.includes(modeRaw) ? modeRaw : (appType === 'workflow' ? 'blocking' : 'streaming'),
    inputs: (cfg.inputs && typeof cfg.inputs === 'object' && !Array.isArray(cfg.inputs)) ? { ...cfg.inputs } : {},
    declare: normalizeDeclare(cfg.declare || cfg.variables || cfg.vars),
    user: str(cfg.user || cfg.difyUser).trim()
  }
}

/** 从 config（JSON 串或对象）里取一个标量字段，解析失败静默返回空串 */
function configField(raw, key) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return str(raw[key])
  if (typeof raw !== 'string' || !raw.trim()) return ''
  try {
    const obj = JSON.parse(raw)
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? str(obj[key]) : ''
  } catch (e) {
    return ''
  }
}

/**
 * 解析智能体实际使用的运行时（中枢数据与本地绑定合并）。
 *
 * 本地绑定优先，因为中枢业务智能体在本系统是只读的，且中枢 AgentDialog 保存时会把
 * agent_info.config 整个覆盖掉，写在 config 里的 dify 键留不住：
 *
 * 1) 本地绑定 mode='model'  → 引用「设置大模型」里那条 Dify 配置（appKey 单一真源）；
 * 2) 本地绑定 mode='inline' → 这条智能体独享的地址 + appKey；
 * 3) 无本地绑定时才看中枢 config 内联下发的 dify runtime → 原样返回，与改造前行为一致；
 * 4) 智能体只记录了 difyModelId（本地自建智能体的存法）→ 取引用的 Dify 配置拼出 runtime；
 * 5) 以上都不满足 → { kind:'openai' }，沿用现有大模型配置链路。
 *
 * 任一本地绑定层缺关键字段（引用的条目被删、地址或密钥没填）都静默往下回落，
 * 保证「绑了一半」也不会让智能体点不进会话。
 *
 * @param {Object} agent 已规范化的智能体对象
 * @param {Array} models 模型配置列表（由调用方传入，本文件不读存储，保持依赖方向干净）
 * @param {Object|null} bind 该智能体的本地 Dify 绑定，来自 utils/hubBindStore（本文件不 import 它以免循环依赖）
 * @returns {{kind:'dify'|'openai', [k:string]: any}}
 */
export function resolveAgentRuntime(agent, models = [], bind = null) {
  // 中枢给每条业务智能体发的 agentToken：Dify 应用把 agent_access_token 声明为必填输入，
  // 值就是它（MCP 技能链路也用它认身份），因此在 dify 运行时上带出去，由 dify.js 填进 inputs
  const agentToken = str(agent && agent.agentToken).trim()
  const withToken = (rt) => (rt && rt.kind === 'dify' ? { ...rt, agentToken } : rt)
  if (bind && typeof bind === 'object' && !Array.isArray(bind)) {
    if (bind.mode === 'model') {
      const hit = (Array.isArray(models) ? models : [])
        .find((m) => m && str(m.id) === str(bind.difyModelId).trim())
      if (hit && isDifyProvider(hit.provider)) return withToken(runtimeFromModel(hit))
    } else if (bind.mode === 'inline') {
      const rt = runtimeFromModel({
        baseUrl: str(bind.apiBaseUrl),
        apiKey: str(bind.apiKey),
        appType: str(bind.appType)
      })
      if (rt.apiBaseUrl && rt.apiKey) return withToken(rt)
    }
  }
  const inline = agent && agent.runtime
  if (inline && inline.kind === 'dify' && inline.apiBaseUrl && inline.apiKey) return withToken(inline)
  const modelId = str(agent && agent.difyModelId).trim()
  if (modelId) {
    const hit = (Array.isArray(models) ? models : []).find((m) => m && str(m.id) === modelId)
    if (hit && isDifyProvider(hit.provider)) return withToken(runtimeFromModel(hit))
  }
  return { ...OPENAI_RUNTIME }
}

export function normalizeAgent(raw, opts = {}) {
  if (!raw || typeof raw !== 'object') return null
  const id = str(raw.id || raw.agent_id || raw.agentId)
  if (!id) return null
  const caps = raw.capabilities || raw.capability || {}
  const configRaw = raw.config ?? raw.agentConfig ?? raw.agent_config
  // 中枢用 tagNames 承载标签组，一并并入 tags 供分类映射命中
  const tags = [...new Set([...arr(raw.tags || raw.labels), ...arr(raw.tagNames)])]
  const enabled = raw.enabled === undefined || raw.enabled === null
    ? true
    : !(raw.enabled === 0 || raw.enabled === '0' || raw.enabled === false)
  return {
    id,
    // 中枢下发的是 label，本系统约定用 name
    name: str(raw.name || raw.title || raw.label, '未命名智能体'),
    description: str(raw.description || raw.desc || raw.intro),
    // 中枢下发的智能体通常不带 icon，不能留空：留空时卡片和 / 面板只剩一个空方块，这里兜底为「通用业务」
    icon: resolveIcon(raw.icon),
    // 中枢没有 category 字段，用标签组（tagNames / tags）首个分类兜底，再兜底到调用方给的默认分类
    category: str(raw.category || raw.group || raw.type) || arr(raw.tagNames)[0] || tags[0] || opts.category || '通用',
    tags,
    systemPrompt: str(raw.systemPrompt || raw.system_prompt || raw.prompt),
    presetQuestions: arr(raw.presetQuestions || raw.preset_questions || raw.questions),
    capabilities: {
      thinking: !!(caps.thinking ?? raw.thinking),
      vision: !!(caps.vision ?? raw.vision)
    },
    builtin: !!(raw.builtin ?? raw.is_builtin),
    enabled,
    /** 'builtin' = 本系统通用智能体；'hub' = 中枢管理系统「智能体管理」下发 */
    source: raw.source === 'hub' ? 'hub' : 'builtin',
    /** 运行时路由：来自中枢 agent_info.config，缺省 { kind:'openai' } 走现有大模型配置 */
    runtime: parseRuntime(configRaw),
    /**
     * 引用的「设置大模型」Dify 条目 ID（appKey 单一真源在模型配置里）。
     * 本地自建智能体存在顶层字段，中枢/旧数据可能写在 config JSON 里，两种都接受。
     */
    difyModelId: str(raw.difyModelId || raw.dify_model_id
      || configField(configRaw, 'difyModelId') || configField(configRaw, 'modelId')).trim(),
    /** 中枢侧的智能体标识，用作 Dify user 位（会话隔离/审计），缺失时调用方回落 id */
    agentToken: str(raw.agentToken || raw.agent_token).trim(),
    order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 100
  }
}

/** GET /agents */
export async function requestListAgents({ apiUrl: base, signal } = {}) {
  const res = await requestRaw(apiUrl(base, ''), { method: 'GET', signal }, '智能体列表')
  if (!res.ok) return res
  return { ok: true, agents: normalizeAgents(res.raw), raw: res.raw }
}

export function normalizeAgents(payload, opts = {}) {
  return extractArray(payload).map((raw) => normalizeAgent(raw, opts)).filter(Boolean)
}

/** GET /agents/:id */
export async function requestGetAgent({ apiUrl: base, agentId, signal } = {}) {
  if (!agentId) return { ok: false, error: '缺少智能体 ID', raw: null }
  const res = await requestRaw(apiUrl(base, `/${encodeURIComponent(agentId)}`), { method: 'GET', signal }, '智能体详情')
  if (!res.ok) return res
  const raw = res.raw || {}
  const agent = normalizeAgent(raw.agent || raw.data || raw)
  if (!agent) return { ok: false, error: '智能体详情格式无法识别', raw: res.raw }
  return { ok: true, agent, raw: res.raw }
}

/** POST /agents/:id/sessions → 由服务端创建带 system 提示的会话 */
export async function requestCreateAgentSession({ apiUrl: base, agentId, title, signal } = {}) {
  if (!agentId) return { ok: false, error: '缺少智能体 ID', raw: null }
  const res = await requestRaw(apiUrl(base, `/${encodeURIComponent(agentId)}/sessions`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title || '' }),
    signal
  }, '创建智能体会话')
  if (!res.ok) return res
  const raw = res.raw || {}
  const s = raw.session || raw.data || raw
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : Date.now())
  const session = {
    id: str(s.id || s.session_id),
    title: str(s.title, '新会话'),
    agentId,
    model: str(s.model, 'local-demo'),
    pinned: !!s.pinned,
    agentVariables: {},
    createdAt: num(s.createdAt ?? s.created_at),
    updatedAt: num(s.updatedAt ?? s.created_at),
    messageCount: Number(s.messageCount ?? s.message_count ?? 0) || 0,
    lastPreview: str(s.lastPreview ?? s.preview)
  }
  if (!session.id) return { ok: false, error: '创建会话失败：接口未返回会话 ID', raw: res.raw }
  return { ok: true, session, raw: res.raw }
}

// ============ 通用智能体（出厂定义） ============

/** 通用智能体图标（无 width/height，由 CSS 控制尺寸） */
export const ICONS = {
  analysis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>',
  speak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H8l-4 4V5a2 2 0 012-2h13a2 2 0 012 2z"/><path d="M8 9h9M8 13h5"/></svg>',
  business: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M3 12h18"/><path d="M11 15h2"/></svg>'
}

/** 可选图标键名（供智能体表单下拉选择） */
export const AGENT_ICON_KEYS = [
  { key: 'report', label: '文档报告' },
  { key: 'analysis', label: '数据分析' },
  { key: 'check', label: '核验质检' },
  { key: 'speak', label: '汇报话术' },
  { key: 'business', label: '通用业务' }
]

/** 图标键名 → svg 字符串；已是 svg 时原样返回，空值兜底为「通用业务」 */
export function resolveIcon(iconOrKey) {
  const v = String(iconOrKey || '')
  return ICONS[v] || v || ICONS.business
}

/**
 * 出厂通用智能体：只保留报告 / 写作 / 质检三类通用能力，作为本地可编辑列表的种子。
 * 业务智能体（研判、轨迹、关系、文档问答等）由中枢管理系统「智能体管理」下发。
 */
export const RAW_AGENTS = [
  {
    id: 'agent_report', name: '报表撰写助手', category: '报告', order: 1,
    description: '按标准结构生成分析简报，支持导出 Markdown / Excel 交付。',
    icon: ICONS.report, tags: ['简报', '结构化', '可导出'],
    capabilities: { thinking: false, vision: false },
    systemPrompt: '你是分析简报撰写助手。按「摘要 → 关键发现 → 数据支撑 → 结论建议」四段结构输出，语言精炼，数字必须与提供的数据一致，不得编造。',
    presetQuestions: ['帮我写一份本周核查工作简报', '把这段结论改得更正式一些', '生成一个专项分析的模板骨架']
  },
  {
    id: 'agent_speak', name: '汇报话术助手', category: '写作', order: 2,
    description: '把技术结论改写成面向业务方或领导的口头汇报表达。',
    icon: ICONS.speak, tags: ['汇报', '表达优化', '场景适配'],
    capabilities: { thinking: false, vision: false },
    systemPrompt: '你是汇报表达助手。把技术结论转成简洁、有重点、可朗读的汇报话术，控制时长，先说结论再说依据。',
    presetQuestions: ['把这段结论改成 1 分钟汇报', '怎么解释我们的准确率提升？', '帮我准备三个可能被问到的问题']
  },
  {
    id: 'agent_check', name: '数据质量核验', category: '质检', order: 3,
    description: '检查名单完整性、字段格式与重复项，输出问题清单与修复建议。',
    icon: ICONS.check, tags: ['字段校验', '去重', '问题清单'],
    capabilities: { thinking: false, vision: true },
    systemPrompt: '你是数据质量核验助手。逐项检查身份证位数与校验位、手机号格式、姓名空值、重复记录，输出「问题类型 → 影响行数 → 修复建议」的清单。',
    presetQuestions: ['身份证字段常见错误有哪些？', '导入名单前需要做哪些校验？', '重复人员记录怎么合并？']
  }
]

/** 出厂智能体 ID 清单：本地存储里「是否出厂项 / 是否被删除」全靠它推导，不信任存储中的 builtin 值 */
export const FACTORY_IDS = RAW_AGENTS.map((a) => String(a.id))

/** 出厂定义（已规范化，带 icon / capabilities / systemPrompt），用于种子与「恢复默认」 */
export function factoryAgents() {
  return RAW_AGENTS.map(normalizeAgent).filter(Boolean).sort((a, b) => a.order - b.order)
}

/** 测试环境通用智能体（后端就绪后由 requestListAgents 覆盖） */
export function mockAgents() {
  return factoryAgents()
}

/**
 * 已加载智能体的注册表（通用 + 中枢业务智能体）
 * 会话头、消息头部等多处需要按 agentId 反查名称/图标，逐层传 props 成本过高，
 * 因此在这里维护一份只读映射，由 useChatStore 在加载完成后写入。
 * 用 reactive Map 是为了让「业务智能体异步到达」后侧栏徽标、会话标题等自动刷新。
 */
const loadedAgents = reactive(new Map())

export function registerAgents(list = []) {
  ;(Array.isArray(list) ? list : []).forEach((a) => {
    if (a && a.id) loadedAgents.set(String(a.id), a)
  })
}

/** 按 ID 解析智能体：优先命中已加载列表，回退出厂定义（历史会话在出厂项被删除后仍可解析名称） */
export function findAgent(agentId) {
  if (!agentId) return null
  const id = String(agentId)
  return loadedAgents.get(id) || mockAgents().find((a) => a.id === id) || null
}

/** 分类清单（供筛选 Tab 使用） */
export function agentCategories(agents) {
  const seen = []
  agents.forEach((a) => { if (a.category && !seen.includes(a.category)) seen.push(a.category) })
  return seen
}

// ============ 中枢管理系统（锋智中枢）「智能体管理」 ============

/**
 * 默认经 vite dev proxy 转发：/hub-api/agent/list → http://localhost:8181/api/agent/list
 * 生产环境由 nginx 反代同名前缀，可在「数据源设置 → 中枢地址」覆盖。
 */
export const DEFAULT_HUB_API_URL = '/hub-api'

/** 中枢鉴权：复用 znt-dashboard-client 登录后写入 localStorage 的 Admin-Token */
function hubAuthHeaders() {
  let token = ''
  try { token = localStorage.getItem('Admin-Token') || '' } catch (e) { token = '' }
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * GET {hub}/agent/list → Result{code,message,data:PageResult{list,total}}
 * 中枢字段为 label / description / tagNames / enabled，无图标，统一用「业务」图标兜底；
 * 中枢不单独下发角色设定，这里用 label + description 拼装 system 提示。
 */
export async function requestHubAgents({ apiUrl: base, keyword = '', pageSize = 100, signal } = {}) {
  const root = String(base || DEFAULT_HUB_API_URL).replace(/\/+$/, '')
  const query = `?keyword=${encodeURIComponent(keyword)}&pageNum=1&pageSize=${Number(pageSize) || 100}`
  const res = await requestRaw(`${root}/agent/list${query}`,
    { method: 'GET', headers: hubAuthHeaders(), signal }, '中枢智能体')
  if (!res.ok) return res
  const payload = res.raw
  // 中枢统一信封 Result{code,message,data}，code 非成功态时按失败处理
  if (payload && typeof payload === 'object' && 'code' in payload
      && payload.code !== 0 && payload.code !== 200) {
    return { ok: false, error: `中枢返回：${payload.message || '未知错误'}`, raw: payload }
  }
  // 中枢智能体若没有可映射的分类标签，默认归到「业务智能体」分类，与分组名保持一致
  const agents = normalizeAgents(res.raw, { category: GROUP_META.hub.label })
    .filter((a) => a.enabled)
    .map((a, i) => ({
      ...a,
      source: 'hub',
      icon: ICONS.business,
      order: i,
      systemPrompt: a.systemPrompt || buildHubPrompt(a)
    }))
  return { ok: true, agents, raw: res.raw }
}

function buildHubPrompt(agent) {
  const desc = String(agent.description || '').trim()
  return desc
    ? `你是中枢管理系统下发的业务智能体「${agent.name}」。职责说明：${desc}。请以此身份回答，超出该职责的问题礼貌说明边界。`
    : `你是中枢管理系统下发的业务智能体「${agent.name}」。请以该身份回答用户问题。`
}

// ============ 智能体分组（通用 / 业务） ============

/**
 * 分组归属：只要是从中枢平台拉取下来的智能体，默认就是业务智能体；
 * 其余为本系统维护的通用智能体（支持增删改查）。分组不依赖标签或分类字段，避免中枢标签缺失时归类漂移。
 */
export function groupOf(agent) {
  return agent && agent.source === 'hub' ? 'hub' : 'builtin'
}

export const GROUP_META = {
  builtin: { key: 'builtin', label: '通用智能体', tip: '' },
  hub: { key: 'hub', label: '业务智能体', tip: '中枢平台「智能体管理」下发' }
}

/** 按组拆分（组内保持原有顺序），供「两组 + 各组卡片列表」布局使用 */
export function splitAgentGroups(agents) {
  const groups = [{ ...GROUP_META.builtin, items: [] }, { ...GROUP_META.hub, items: [] }]
  ;(Array.isArray(agents) ? agents : []).forEach((a) => {
    groups[groupOf(a) === 'hub' ? 1 : 0].items.push(a)
  })
  return groups
}

