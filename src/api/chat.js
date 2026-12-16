/**
 * 聊天助手 API —— 会话 / 消息 / 对话补全（含流式）
 *
 * 严格对齐 api/archive.js 的既有范式：
 *   1. 纯 fetch，不引入 axios；不依赖 import.meta.env
 *   2. DEFAULT_CHAT_API_URL 常量，调用方可传 apiUrl 覆盖
 *      （视图侧沿用 localStorage.getItem('chat_api_url') || DEFAULT_CHAT_API_URL）
 *   3. 统一返回包 { ok, ..., raw, error?, mock? }，任何异常都不 throw
 *   4. mock 作为独立导出的显式降级实现
 *
 * ── 后端就绪后的接口契约（REST）──────────────────────────────
 *  GET    /agent-api/chat/sessions                     → { sessions: Session[] }
 *  POST   /agent-api/chat/sessions                     → { session: Session }
 *  PATCH  /agent-api/chat/sessions/:id                 → { session: Session }
 *  DELETE /agent-api/chat/sessions/:id                 → { ok: true }
 *  GET    /agent-api/chat/sessions/:id/messages        → { messages: Message[], hasMore }
 *             ?page=1&pageSize=50&before=<ts>
 *  POST   /agent-api/chat/sessions/:id/messages        → { messages: Message[] }
 *  POST   /agent-api/chat/sessions/import              → { imported: { sessions, messages } }
 *             本地 IndexedDB → 远程一次性迁移，幂等
 *  POST   /agent-api/chat/completions                  → OpenAI 兼容
 *             body: { session_id, messages, model, thinking, stream }
 *             stream=false → { choices:[{ message:{ role, content, reasoning_content } }] }
 *             stream=true  → SSE，帧内 choices[0].delta.{ content | reasoning_content }
 * ──────────────────────────────────────────────────────────
 */

export const DEFAULT_CHAT_API_URL = '/agent-api/chat'
export const DEFAULT_API_ROOT = '/agent-api'

/** agent-server 鉴权头：复用 dashboard 登录写入的 Admin-Token（与 agent.js 的 hubAuthHeaders 同一口径） */
export function authHeaders() {
  let token = ''
  try { token = localStorage.getItem('Admin-Token') || '' } catch (e) { token = '' }
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// ============ 模型配置（按用户落盘，IndexedDB 仅作回落缓存）============

/** GET /model-configs → { ok, configs } */
export async function requestGetModelConfigs({ signal } = {}) {
  const res = await requestRaw(`${DEFAULT_API_ROOT}/model-configs`, { method: 'GET', signal }, '模型配置')
  if (!res.ok) return res
  const raw = res.raw || {}
  return { ok: true, configs: Array.isArray(raw.configs) ? raw.configs : [], raw }
}

/** PUT /model-configs（全量覆盖）→ { ok, count } */
export async function requestSaveModelConfigs({ configs, signal } = {}) {
  const resp = await fetch(`${DEFAULT_API_ROOT}/model-configs`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ configs: Array.isArray(configs) ? configs : [] }),
    signal
  })
  const text = await resp.text()
  let payload = null
  try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
  if (!resp.ok) {
    return { ok: false, error: `模型配置保存返回 HTTP ${resp.status}：${String(text || '').slice(0, 200)}`, raw: payload }
  }
  return { ok: true, raw: payload }
}

/** 拼接接口地址：允许调用方传入完整 URL 或相对路径 */
function apiUrl(base, path) {
  const root = String(base || DEFAULT_CHAT_API_URL).replace(/\/+$/, '')
  return `${root}${path}`
}

/** 接口未就绪时，GET 常被前端路由兜底成 200 + index.html，需识别为失败 */
function notJsonError(text, url, status) {
  const head = String(text || '').slice(0, 400).replace(/^\s+/, '')
  if (/^<(?:!doctype|html|\?xml)/i.test(head)) {
    return `接口未返回 JSON（可能被前端路由兜底为页面）：${url} → HTTP ${status}`
  }
  return ''
}

/** 统一包装请求异常，保证永不 throw */
async function postJson(url, body, signal) {
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
      signal
    })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok) {
      return { ok: false, error: `${url} 接口返回 HTTP ${resp.status}：${text.slice(0, 200)}`, raw: payload }
    }
    if (payload === null) {
      const htmlErr = notJsonError(text, url, resp.status)
      if (htmlErr) return { ok: false, error: htmlErr, raw: null }
    }
    return { ok: true, raw: payload }
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, error: '请求已取消', aborted: true }
    return { ok: false, error: `请求失败：${e?.message || e}`, raw: null }
  }
}

async function requestRaw(url, options, label) {
  try {
    const resp = await fetch(url, {
      ...options,
      headers: { ...authHeaders(), ...(options.headers || {}) }
    })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok) {
      return { ok: false, error: `${url} ${label}接口返回 HTTP ${resp.status}：${text.slice(0, 200)}`, raw: payload }
    }
    if (payload === null) {
      const htmlErr = notJsonError(text, url, resp.status)
      if (htmlErr) return { ok: false, error: htmlErr, raw: null }
    }
    return { ok: true, raw: payload }
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, error: '请求已取消', aborted: true }
    return { ok: false, error: `${label}请求失败：${e?.message || e}`, raw: null }
  }
}

/**
 * 从各种可能的响应结构中取出数组
 * 兼容：裸数组 / {data|list|result|results|records|items|rows} / OpenAI {choices}
 */
function extractArray(payload) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  const keys = ['sessions', 'messages', 'list', 'data', 'result', 'results', 'records', 'items', 'rows']
  for (const k of keys) {
    if (Array.isArray(payload[k])) return payload[k]
    if (payload[k] && typeof payload[k] === 'object' && Array.isArray(payload[k].list)) return payload[k].list
  }
  if (Array.isArray(payload.choices)) {
    return payload.choices
      .map((c) => c.message || c.delta)
      .filter(Boolean)
  }
  return []
}

/** 取出对象型实体（兼容 {session:{...}} / {data:{...}} / 裸对象） */
function extractObject(payload, key) {
  if (!payload || typeof payload !== 'object') return null
  if (payload[key] && typeof payload[key] === 'object') return payload[key]
  if (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)) return payload.data
  if (!Array.isArray(payload) && (payload.id || payload.title || payload.role)) return payload
  return null
}

// ============ 归一化 ============

const SESSION_FIELDS = ['id', 'title', 'agentId', 'model', 'pinned', 'agentVariables', 'createdAt', 'updatedAt', 'messageCount', 'lastPreview']

export function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
  return {
    id: String(raw.id ?? raw.session_id ?? raw.sessionId ?? ''),
    title: String(raw.title ?? raw.name ?? '未命名会话'),
    agentId: raw.agentId ?? raw.agent_id ?? null,
    model: String(raw.model ?? 'local-demo'),
    pinned: !!raw.pinned,
    // 智能体提示词 {{变量}} 的填写值，随会话一起回传
    agentVariables: (raw.agentVariables ?? raw.agent_variables) && typeof (raw.agentVariables ?? raw.agent_variables) === 'object'
      ? { ...(raw.agentVariables ?? raw.agent_variables) }
      : {},
    createdAt: num(raw.createdAt ?? raw.created_at ?? raw.create_time),
    updatedAt: num(raw.updatedAt ?? raw.updated_at ?? raw.update_time ?? raw.createdAt ?? raw.created_at),
    messageCount: num(raw.messageCount ?? raw.message_count ?? raw.msgCount, 0),
    lastPreview: String(raw.lastPreview ?? raw.last_preview ?? raw.preview ?? '')
  }
}

export function normalizeMessage(raw) {
  if (!raw || typeof raw !== 'object') return null
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
  const images = Array.isArray(raw.images)
    ? raw.images
        .map((it) => (typeof it === 'string' ? { url: it, name: '', size: 0, type: '' } : {
          url: String(it.url || ''), name: String(it.name || ''), size: num(it.size), type: String(it.type || '')
        }))
        .filter((it) => it.url)
    : []
  return {
    id: String(raw.id ?? raw.message_id ?? raw.messageId ?? ''),
    sessionId: String(raw.sessionId ?? raw.session_id ?? ''),
    role: String(raw.role || 'assistant'),
    content: String(raw.content ?? raw.text ?? ''),
    reasoning: String(raw.reasoning ?? raw.reasoning_content ?? raw.thinking ?? ''),
    images,
    status: String(raw.status || 'done'),
    createdAt: num(raw.createdAt ?? raw.created_at ?? raw.create_time),
    durationMs: raw.durationMs ?? raw.duration_ms ?? null,
    model: String(raw.model ?? ''),
    error: String(raw.error ?? '')
  }
}

export function normalizeSessions(payload) {
  return extractArray(payload).map(normalizeSession).filter((s) => s && s.id)
}

export function normalizeMessages(payload) {
  return extractArray(payload).map(normalizeMessage).filter((m) => m && (m.content || m.reasoning || m.images.length || m.role))
}

// ============ 会话 CRUD ============

/** GET /sessions */
export async function requestListSessions({ apiUrl: base, signal } = {}) {
  const res = await requestRaw(apiUrl(base, '/sessions'), { method: 'GET', signal }, '会话列表')
  if (!res.ok) return res
  return { ok: true, sessions: normalizeSessions(res.raw), raw: res.raw }
}

/** POST /sessions  body: { title?, agentId? } */
export async function requestCreateSession({ apiUrl: base, title, agentId, model, signal } = {}) {
  const res = await postJson(apiUrl(base, '/sessions'), { title: title || '', agent_id: agentId ?? null, model: model || '' }, signal)
  if (!res.ok) return res
  const session = normalizeSession(extractObject(res.raw, 'session'))
  if (!session || !session.id) return { ok: false, error: '创建会话失败：接口未返回会话 ID', raw: res.raw }
  return { ok: true, session, raw: res.raw }
}

/** PATCH /sessions/:id  body: { title?, pinned? } */
export async function requestUpdateSession({ apiUrl: base, sessionId, payload, signal } = {}) {
  if (!sessionId) return { ok: false, error: '缺少会话 ID', raw: null }
  const res = await requestRaw(apiUrl(base, `/sessions/${encodeURIComponent(sessionId)}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: payload?.title, pinned: payload?.pinned }),
    signal
  }, '更新会话')
  if (!res.ok) return res
  const session = normalizeSession(extractObject(res.raw, 'session'))
  return { ok: true, session, raw: res.raw }
}

/** DELETE /sessions/:id */
export async function requestDeleteSession({ apiUrl: base, sessionId, signal } = {}) {
  if (!sessionId) return { ok: false, error: '缺少会话 ID', raw: null }
  const res = await requestRaw(apiUrl(base, `/sessions/${encodeURIComponent(sessionId)}`), { method: 'DELETE', signal }, '删除会话')
  if (!res.ok) return res
  return { ok: true, raw: res.raw }
}

/**
 * POST /sessions/import  本地 IndexedDB 数据一次性迁移（幂等，按原 ID 去重）
 * body: { sessions: [ { ...Session, messages: Message[] } ] } → { imported: { sessions, messages } }
 */
export async function requestImportSessions({ apiUrl: base, sessions, signal } = {}) {
  const res = await postJson(apiUrl(base, '/sessions/import'), { sessions: Array.isArray(sessions) ? sessions : [] }, signal)
  if (!res.ok) return res
  const raw = res.raw || {}
  const imported = raw.imported && typeof raw.imported === 'object' ? raw.imported : { sessions: 0, messages: 0 }
  return { ok: true, imported, raw }
}

// ============ 消息 ============

/** GET /sessions/:id/messages?page&pageSize&before */
export async function requestListMessages({ apiUrl: base, sessionId, page = 1, pageSize = 50, before, signal } = {}) {
  if (!sessionId) return { ok: false, messages: [], error: '缺少会话 ID', raw: null }
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (before) params.set('before', String(before))
  const res = await requestRaw(
    apiUrl(base, `/sessions/${encodeURIComponent(sessionId)}/messages?${params.toString()}`),
    { method: 'GET', signal }, '消息列表')
  if (!res.ok) return { ok: false, messages: [], ...res }
  const raw = res.raw || {}
  return {
    ok: true,
    messages: normalizeMessages(raw),
    hasMore: raw.hasMore ?? raw.has_more ?? (normalizeMessages(raw).length >= pageSize),
    raw: res.raw
  }
}

/**
 * POST /sessions/:id/messages  body: { messages, session? }
 * 会话不存在时后端按 session 元信息自动占位创建（会话默认落后端的兜底路径）。
 */
export async function requestSaveMessages({ apiUrl: base, sessionId, messages, session, signal } = {}) {
  if (!sessionId) return { ok: false, error: '缺少会话 ID', raw: null }
  const body = (Array.isArray(messages) ? messages : []).map((m) => ({
    role: m.role,
    content: m.content,
    reasoning_content: m.reasoning,
    images: m.images,
    created_at: m.createdAt,
    duration_ms: m.durationMs,
    status: m.status,
    model: m.model,
    error: m.error,
    tool: m.tool,
    tool_calls: m.toolCalls
  }))
  const payload = { messages: body }
  if (session) {
    payload.session = {
      title: session.title || '',
      agentId: session.agentId ?? null,
      model: session.model || '',
      createdAt: session.createdAt
    }
  }
  const res = await postJson(apiUrl(base, `/sessions/${encodeURIComponent(sessionId)}/messages`), payload, signal)
  if (!res.ok) return res
  return { ok: true, messages: normalizeMessages(res.raw), raw: res.raw }
}

// ============ 对话补全（非流式）============

function buildCompletionBody({ sessionId, messages, model, thinking, stream }) {
  return {
    session_id: sessionId || '',
    model: model || 'local-demo',
    thinking: !!thinking,
    stream: !!stream,
    messages: (Array.isArray(messages) ? messages : []).map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.images && m.images.length ? { images: m.images.map((i) => i.url) } : {})
    }))
  }
}

/** POST /completions（stream:false）→ { ok, message, raw } */
export async function requestChatCompletion({ apiUrl: base, sessionId, messages, model, thinking, signal } = {}) {
  const res = await postJson(apiUrl(base, '/completions'), buildCompletionBody({ sessionId, messages, model, thinking, stream: false }), signal)
  if (!res.ok) return res
  const raw = res.raw || {}
  const choice = Array.isArray(raw.choices) ? raw.choices[0] : null
  const msg = choice?.message || choice?.delta || raw.message || {}
  const images = Array.isArray(msg.images) ? msg.images : []
  return {
    ok: true,
    message: normalizeMessage({
      role: 'assistant',
      content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? ''),
      reasoning: msg.reasoning_content ?? msg.reasoning ?? '',
      images: images.map((u) => (typeof u === 'string' ? { url: u } : u)),
      status: 'done',
      model: raw.model || model || 'local-demo'
    }),
    raw
  }
}

// ============ 对话补全（流式 SSE）============

/**
 * POST /completions（stream:true），解析 Server-Sent Events
 *
 * 兼容三类字段来源：
 *   - OpenAI:        choices[0].delta.content
 *   - 思考模式扩展:  choices[0].delta.reasoning_content（DeepSeek / OpenRouter 事实标准）
 *   - 自定义协议:    帧内 type: 'reasoning' | 'answer' | 'image'
 *
 * @param {string}   apiUrl      接口地址
 * @param {Array}    messages    上下文消息
 * @param {boolean}  thinking    是否开启思考模式
 * @param {AbortSignal} signal   中断信号（停止生成）
 * @param {Function} onDelta     (chunk, full) => void  正文增量
 * @param {Function} onReasoning (chunk, full) => void  推理增量
 * @param {Function} onDone      (meta) => void         正常结束
 * @param {Function} onError     (err) => void          出错（不 throw）
 * @returns {Promise<{ok:boolean, message?:object, raw?:any, error?:string, aborted?:boolean}>}
 */
export async function streamChatCompletion({
  apiUrl: base, sessionId, messages, model, thinking, signal,
  onDelta, onReasoning, onDone, onError
} = {}) {
  const url = apiUrl(base, '/completions')
  const body = buildCompletionBody({ sessionId, messages, model, thinking, stream: true })
  const acc = { content: '', reasoning: '', images: [] }
  let finishReason = ''

  const applyFrame = (frame) => {
    let evt = ''
    const dataLines = []
    frame.split('\n').forEach((line) => {
      const l = line.trim()
      if (!l || l.startsWith(':')) return
      if (l.startsWith('event:')) evt = l.slice(6).trim()
      else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim())
    })
    if (!dataLines.length) return
    const data = dataLines.join('\n')
    if (data === '[DONE]') return
    let json = null
    try { json = JSON.parse(data) } catch (e) { return }

    // 自定义事件优先
    const type = json.type || (evt === 'reasoning' ? 'reasoning' : evt === 'image' ? 'image' : '')
    if (type === 'image') {
      const u = json.url || json.image || ''
      if (u) { acc.images.push({ url: String(u), name: json.name || '', size: 0, type: '' }); return }
    }
    const choice = Array.isArray(json.choices) ? json.choices[0] : null
    const delta = choice?.delta || choice?.message || {}
    const rPiece = type === 'reasoning' ? (json.content ?? delta.reasoning_content ?? delta.reasoning ?? '')
      : (delta.reasoning_content ?? delta.reasoning ?? '')
    const aPiece = type === 'answer' ? (json.content ?? delta.content ?? '') : (delta.content ?? '')

    if (rPiece) {
      acc.reasoning += rPiece
      onReasoning?.(rPiece, acc.reasoning)
    }
    if (aPiece) {
      acc.content += aPiece
      onDelta?.(aPiece, acc.content)
    }
    if (choice?.finish_reason) finishReason = choice.finish_reason
    if (json.error) onError?.(typeof json.error === 'string' ? json.error : json.error.message || '模型返回错误')
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal
    })
    if (!resp.ok) {
      const text = await resp.text().catch(() => '')
      const error = `${url} 接口返回 HTTP ${resp.status}：${text.slice(0, 200)}`
      onError?.(error)
      return { ok: false, error, raw: null }
    }
    if (!resp.body || typeof resp.body.getReader !== 'function') {
      // 环境不支持 ReadableStream：退化为一次性 JSON
      const json = await resp.json().catch(() => null)
      const msg = json?.choices?.[0]?.message
      const content = typeof msg?.content === 'string' ? msg.content : ''
      if (content) onDelta?.(content, content)
      acc.content = content
      acc.reasoning = msg?.reasoning_content || ''
      if (acc.reasoning) onReasoning?.(acc.reasoning, acc.reasoning)
    } else {
      const reader = resp.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let buf = ''
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
        let idx
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          applyFrame(buf.slice(0, idx))
          buf = buf.slice(idx + 2)
        }
      }
      if (buf.trim()) applyFrame(buf)
    }
    const message = normalizeMessage({
      role: 'assistant', content: acc.content, reasoning: acc.reasoning,
      images: acc.images, status: 'done', model: model || 'local-demo'
    })
    onDone?.({ durationMs: null, finishReason, message })
    return { ok: true, message, raw: { finishReason } }
  } catch (e) {
    if (e?.name === 'AbortError') {
      const message = normalizeMessage({
        role: 'assistant', content: acc.content, reasoning: acc.reasoning,
        images: acc.images, status: 'aborted', model: model || 'local-demo'
      })
      return { ok: false, aborted: true, error: '请求已取消', message, raw: null }
    }
    const error = `流式请求失败：${e?.message || e}`
    onError?.(error)
    return { ok: false, error, raw: null }
  }
}

// ============ 测试环境 mock（显式降级，由视图/facade 主动调用）============

export function mockSessionSeed(index, offsetMs) {
  const now = Date.now()
  return normalizeSession({
    id: `sess_demo_${index}`,
    title: [
      '松江区人口热力分析思路', '身份证批量核查怎么用', '轨迹同行关系解释',
      '周报自动生成模板', '出入境数据字段说明'
    ][index % 5],
    createdAt: now - offsetMs,
    updatedAt: now - offsetMs,
    messageCount: 2 + (index % 4),
    lastPreview: '好的，我按「查询条件 → 数据来源 → 输出形式」三步给你梳理。',
    model: 'local-demo',
    pinned: index === 0
  })
}

/** 生成演示用会话列表（按 updatedAt 降序） */
export function mockListSessions() {
  const D = 86400000
  const offsets = [2 * 3600e3, 5 * 3600e3, D + 3600e3, 3 * D, 12 * D, 45 * D]
  return offsets.map((o, i) => mockSessionSeed(i, o)).sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 生成演示用历史消息 */
export function mockListMessages(sessionId) {
  const t = Date.now() - 3600e3
  return [
    normalizeMessage({
      id: 'm1', sessionId, role: 'user',
      content: '帮我用表格对比一下「同行分析」和「同住分析」的口径差异',
      createdAt: t
    }),
    normalizeMessage({
      id: 'm2', sessionId, role: 'assistant',
      reasoning: '用户需要口径对比。先确定两个维度的数据来源：同行依赖卡口/铁路民航同行程，同住依赖住宿登记同房间。再明确时间窗与最小次数阈值，最后给出结论差异。',
      content: `两者都是**关系推断**，但证据链完全不同：

| 维度 | 数据来源 | 判定条件 | 置信度 |
|---|---|---|---|
| 同行 | 卡口抓拍、铁路/民航同行程 | 同班次或同时间段同区域 ≥ 3 次 | 高 |
| 同住 | 旅馆业住宿登记 | 同一酒店同一房间同一晚 ≥ 2 次 | 很高 |

关键差异在于：

1. **同住**是强证据，但覆盖不到长租/亲友借住场景；
2. **同行**覆盖广，容易因同车次通勤产生误报，需要配合频次阈值过滤。

排查建议：

\`\`\`text
先跑同住（强关系，直接出结论）
  └─ 命中不足时再跑同行（弱关系，需人工研判）
\`\`\`

需要我按某个具体时间段帮你出一版筛查条件吗？`,
      createdAt: t + 8000, status: 'done', durationMs: 2340, model: 'local-demo'
    })
  ]
}

/** 思考模式的演示推理文本 */
const MOCK_REASONING = `先拆解用户问题的核心诉求：想要的是可落地的操作步骤，不是概念解释。
第一步确认涉及的数据源与权限范围；第二步确定输出形式（表格 / 清单 / 报告）；第三步补充边界情况，比如空结果和权限不足的提示。
另外考虑到这是查询类系统，应当优先给出可以直接复制使用的条件组合，最后再附一句可选的深入方向。`

/** 生成演示回复（markdown 富文本，覆盖标题/表格/代码/列表/引用/链接） */
export function mockChatReply({ thinking = true, question = '' } = {}) {
  const q = String(question || '').slice(0, 40)
  const content = `已收到你的问题：**${q || '（空）'}**。下面按「条件 → 数据源 → 输出」三步给出可落地方案。

### 1. 查询条件

- 时间范围：建议先取近 **30 天**，命中不足再放宽到 90 天
- 人员主键：姓名 + 身份证双字段更稳，避免重名
- 可选过滤：区域、场所类型、同行最小次数阈值

### 2. 数据源对应关系

| 需求 | 数据源 | 延迟 |
|---|---|---|
| 实时轨迹 | 卡口抓拍 | < 1min |
| 住宿记录 | 旅馆业系统 | 约 5min |
| 交通出行 | 铁路/民航 | 批次同步 |

### 3. 接口调用示例

\`\`\`js
const res = await requestChatCompletion({
  apiUrl: '/agent-api/chat',
  messages,
  thinking: true,
  signal: controller.signal
})
if (!res.ok) console.warn(res.error)   // 统一返回包，不会 throw
\`\`\`

> 提示：当前为**本地测试环境**，数据写入浏览器 IndexedDB。后端就绪后在「设置」里把数据源切到「远程接口」并填写地址即可，页面无需改动。

需要我继续展开第 2 步的字段映射吗？`

  return normalizeMessage({
    role: 'assistant',
    content,
    reasoning: thinking ? MOCK_REASONING : '',
    images: [],
    status: 'done',
    model: 'local-demo'
  })
}

/**
 * 打字机式流式 mock —— 与 streamChatCompletion 回调签名保持一致
 * 两阶段：先吐 reasoning，再吐 answer
 * @returns {Promise<{ok:boolean, message:object, aborted?:boolean}>}
 */
export async function mockStreamReply({
  question = '', thinking = true, signal,
  onDelta, onReasoning, onDone, onError,
  chunkSize = 3, interval = 26
} = {}) {
  const startedAt = Date.now()
  const reply = mockChatReply({ thinking, question })
  const acc = { content: '', reasoning: '' }
  const aborted = () => !!signal?.aborted

  const emit = async (text, sink, store) => {
    let i = 0
    while (i < text.length) {
      if (aborted()) return false
      const piece = text.slice(i, i + chunkSize)
      i += chunkSize
      store.push(piece)
      sink?.(piece, store.join(''))
      await new Promise((r) => setTimeout(r, interval))
    }
    return true
  }

  try {
    if (thinking && reply.reasoning) {
      const ok = await emit(reply.reasoning, onReasoning, (acc._r = acc._r || []))
      if (!ok) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      acc.reasoning = reply.reasoning
    }
    const ok = await emit(reply.content, onDelta, (acc._a = acc._a || []))
    if (!ok) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    acc.content = reply.content

    const message = { ...reply, status: 'done', durationMs: Date.now() - startedAt, createdAt: startedAt }
    onDone?.({ durationMs: message.durationMs, finishReason: 'stop', message })
    return { ok: true, message, mock: true }
  } catch (e) {
    if (e?.name === 'AbortError') {
      const partial = {
        ...reply,
        content: acc._a ? acc._a.join('') : '',
        reasoning: acc._r ? acc._r.join('') : '',
        status: 'aborted',
        durationMs: Date.now() - startedAt,
        createdAt: startedAt
      }
      return { ok: false, aborted: true, error: '请求已取消', message: partial, mock: true }
    }
    const error = `mock 流式失败：${e?.message || e}`
    onError?.(error)
    return { ok: false, error, raw: null }
  }
}
