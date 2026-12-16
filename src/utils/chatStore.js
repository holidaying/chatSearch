/**
 * 聊天数据的 IndexedDB 读写层（测试环境「入库」实现）
 *
 * 复用 utils/idb.js 的单一 kv store，仅通过 key 前缀做命名空间隔离，
 * 因此不需要升级库版本，也不影响「一人一档」已有缓存。
 *
 * ⚠️ 本文件严禁调用 idbClear() —— 那会连带清空 archive 模块的全部缓存。
 *
 * key 规划：
 *   chat:sessions          → Session[]      会话头有序列表（左栏唯一数据源）
 *   chat:msgs:<sessionId>  → Message[]      该会话的消息桶
 *   chat:settings          → Settings       数据源模式 / API 地址 / 默认开关 / 当前模型
 *   chat:models            → ModelConfig[]  自定义模型配置（见 utils/modelStore.js）
 *   chat:agents            → Agent[]        通用智能体配置（见 utils/agentStore.js）
 */
import { idbGet, idbSet, idbDel, idbKeys } from './idb'

export const CHAT_KEY_PREFIX = 'chat:'
export const CHAT_KEYS = {
  sessions: 'chat:sessions',
  settings: 'chat:settings',
  models: 'chat:models',
  /** 预置模型模板的播种版本号，用于给存量用户增量补入新增预置（不重复加用户已删的） */
  modelsSeed: 'chat:models:seed',
  /** 通用智能体（本系统维护，可增删改查），见 utils/agentStore.js */
  agents: 'chat:agents',
  /**
   * 中枢业务智能体的本地 Dify 绑定覆盖表，见 utils/hubBindStore.js。
   * 中枢下发的是公共定义，本地只补「这条业务智能体走哪个 Dify 应用」，不回写中枢。
   */
  hubBinds: 'chat:hubBinds',
  /** 场景管理的「报告模板」，见 utils/reportTemplateStore.js */
  reportTemplates: 'chat:reportTemplates',
  msgs: (sessionId) => `chat:msgs:${sessionId}`
}

export const DEFAULT_SETTINGS = {
  thinkingDefault: true,
  model: 'local-demo',
  /** 当前选中的自定义模型 ID（须为已启用的模型；加载时为空会自动回落到第一个可用模型） */
  modelId: '',
  /** 融合查询绑定的 Dify 工作流模型 ID；空串 = 不启用（走演示数据） */
  difyQueryWorkflowId: '',
  /** MCP 工具调用时自动注入的 agent_access_token；空串 = 不注入（由服务端 injectDefaults 兜底） */
  mcpAgentAccessToken: '',
  /**
   * 语音输入识别路线：browser = 浏览器 Web Speech API（流式出字，需浏览器可达厂商云端）；
   * backend = 内网录音转写（MediaRecorder → agent-server /asr → 内网 whisper 服务）。
   * 浏览器模式下识别服务不可达时会当次自动降级到后端识别并提示，但不改变用户的显式选择。
   */
  voiceAsrMode: 'browser'
}

let idSeq = 0

/** 生成稳定可读的本地 ID（后端就绪后由服务端返回真实 ID 覆盖） */
export function newId(prefix = 'id') {
  idSeq += 1
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

// ============ 会话头 ============

export async function loadSessions() {
  const list = await idbGet(CHAT_KEYS.sessions)
  return Array.isArray(list) ? list : []
}

export async function saveSessions(list) {
  const arr = Array.isArray(list) ? list : []
  // 落库统一按更新时间降序，读取即可直接渲染
  const sorted = [...arr].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
  return idbSet(CHAT_KEYS.sessions, sorted)
}

export async function findSession(sessionId) {
  const list = await loadSessions()
  return list.find((s) => s.id === sessionId) || null
}

// ============ 消息桶 ============

export async function loadMessages(sessionId) {
  if (!sessionId) return []
  const list = await idbGet(CHAT_KEYS.msgs(sessionId))
  return Array.isArray(list) ? list : []
}

export async function saveMessages(sessionId, messages) {
  if (!sessionId) return false
  return idbSet(CHAT_KEYS.msgs(sessionId), Array.isArray(messages) ? messages : [])
}

export async function clearMessages(sessionId) {
  if (!sessionId) return false
  return idbDel(CHAT_KEYS.msgs(sessionId))
}

/** 删除会话：同时清掉会话头与消息桶 */
export async function removeSessionBucket(sessionId) {
  if (!sessionId) return false
  await idbDel(CHAT_KEYS.msgs(sessionId))
  const list = await loadSessions()
  return saveSessions(list.filter((s) => s.id !== sessionId))
}

/** 列出所有消息桶 key（仅用于导出全部 / 孤儿清理，不在主渲染路径调用） */
export async function listMessageBuckets() {
  const keys = await idbKeys()
  return keys.filter((k) => typeof k === 'string' && k.startsWith('chat:msgs:'))
}

/** 清理没有对应会话头的孤儿消息桶 */
export async function gcOrphanBuckets() {
  const [sessions, buckets] = await Promise.all([loadSessions(), listMessageBuckets()])
  const alive = new Set(sessions.map((s) => `chat:msgs:${s.id}`))
  const orphans = buckets.filter((k) => !alive.has(k))
  await Promise.all(orphans.map((k) => idbDel(k)))
  return orphans.length
}

// ============ 设置 ============

export async function loadSettings() {
  const saved = await idbGet(CHAT_KEYS.settings)
  const merged = { ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) }
  // 数据源已固定为后端，剔除历史遗留的本地/远程切换与接口地址字段
  delete merged.dataMode
  delete merged.chatApiUrl
  delete merged.agentApiUrl
  delete merged.hubApiUrl
  return merged
}

export async function saveSettings(patch) {
  const cur = await loadSettings()
  const next = { ...cur, ...(patch && typeof patch === 'object' ? patch : {}) }
  const ok = await idbSet(CHAT_KEYS.settings, next)
  // 与 archive 的 archive_api_url 保持同一心智，便于跨页面读取
  try {
    // Dify 融合查询工作流绑定：允许解绑（写空串），查询页跨页面读取
    if (next.difyQueryWorkflowId !== undefined) {
      localStorage.setItem('dify_query_workflow_id', next.difyQueryWorkflowId || '')
    }
    // 人员轨迹的 Dify 工作流只以 localStorage.dify_archive_workflow_id 为准，
    // 由轨迹页配置面板写入，避免与这里的 settings 快照互相覆盖。
  } catch (e) {
    console.warn('[chatStore] 写入 localStorage 失败:', e)
  }
  // 个性化偏好入库（按登录用户，跨设备跟随账号）：与 themeMode 合成一包 PUT；失败仅告警不打断主流程
  try {
    import('@/api/userPrefs').then(async ({ requestSaveUserPrefs, hasAuthForPrefs }) => {
      if (!hasAuthForPrefs()) return
      const { getThemeMode } = await import('@/utils/theme')
      const res = await requestSaveUserPrefs({ themeMode: getThemeMode(), chatSettings: next })
      if (!res.ok) console.warn('[chatStore] 个性化偏好入库失败:', res.error)
    }).catch((e) => { console.warn('[chatStore] 个性化偏好入库异常:', e) })
  } catch (e) {
    console.warn('[chatStore] 个性化偏好入库异常:', e)
  }
  return ok ? next : cur
}

// ============ 实体工厂 ============

/**
 * 新建会话头
 * @param {{title?:string, agentId?:string|null, model?:string, pinned?:boolean,
 *          agentVariables?:Record<string,string>}} seed
 */
export function createSessionRecord(seed = {}) {
  const now = Date.now()
  return {
    id: seed.id || newId('sess'),
    title: seed.title || '新会话',
    agentId: seed.agentId ?? null,
    model: seed.model || DEFAULT_SETTINGS.model,
    pinned: !!seed.pinned,
    /** 智能体提示词 {{变量}} 的填写结果，随会话保存，切回会话时无需重填 */
    agentVariables: seed.agentVariables && typeof seed.agentVariables === 'object' ? { ...seed.agentVariables } : {},
    /** Dify 会话 ID（多轮上下文由 Dify 侧维护），空串 = 尚未建立会话 */
    difyConversationId: seed.difyConversationId || '',
    /** Dify user 标识，会话内保持稳定，便于 Dify 侧审计与限流 */
    difyUser: seed.difyUser || '',
    createdAt: seed.createdAt || now,
    updatedAt: seed.updatedAt || now,
    messageCount: seed.messageCount || 0,
    lastPreview: seed.lastPreview || ''
  }
}

/**
 * 新建消息
 * @param {{sessionId:string, role:string, content?:string}} seed
 */
export function createMessageRecord(seed = {}) {
  return {
    id: seed.id || newId('msg'),
    sessionId: seed.sessionId,
    role: seed.role || 'user',
    content: seed.content || '',
    reasoning: seed.reasoning || '',
    images: Array.isArray(seed.images) ? seed.images : [],
    status: seed.status || 'done',
    createdAt: seed.createdAt || Date.now(),
    durationMs: seed.durationMs ?? null,
    model: seed.model || '',
    error: seed.error || '',
    /** role='tool' 时的来源信息：{serverName, toolName, args, elapsed} */
    tool: seed.tool && typeof seed.tool === 'object' ? seed.tool : null,
    /** 模型自主调用 MCP 工具的记录：[{id,serverName,name,args,ok,elapsed,text}] */
    toolCalls: Array.isArray(seed.toolCalls) ? seed.toolCalls : null
  }
}

/** 从首条用户消息自动生成会话标题 */
export function deriveTitle(text) {
  const s = String(text || '').replace(/[#*`>_\-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s) return '新会话'
  return s.length > 20 ? s.slice(0, 20) + '…' : s
}

/** 消息 → 列表摘要 */
export function derivePreview(message) {
  if (!message) return ''
  const imgs = Array.isArray(message.images) ? message.images.length : 0
  const text = String(message.content || '').replace(/\s+/g, ' ').trim()
  if (text) return text.slice(0, 40)
  return imgs ? `[${imgs} 张图片]` : ''
}
