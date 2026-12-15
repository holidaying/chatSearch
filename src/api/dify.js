/**
 * Dify 平台适配层（浏览器直连 /v1）
 *
 * 覆盖两类应用：
 *   对话型（Chat / Agent / Completion） → POST {baseUrl}/chat-messages
 *   工作流型（Workflow）                → POST {baseUrl}/workflows/run
 *                                        GET  {baseUrl}/workflows/tasks/{task_id}
 *
 * 约定（与 utils/modelStore.js 一致）：
 *   cfg.baseUrl 必须已含 /v1，本文件不做自动补全，避免双重拼接。
 *   鉴权头统一 Authorization: Bearer app-xxxx。
 *
 * 统一出口（对齐规划文档 D2，字段与 api/provider.js 保持兼容）：
 *   { ok, content, reasoning, images, outputs, references,
 *     conversationId, workflowRunId, status, elapsed, aborted, error, url, provider }
 *
 * ⚠️ 依赖方向：provider.js → dify.js（单向）。本文件严禁 import provider.js，否则会形成循环依赖。
 */
import { PROVIDERS, completionUrl, difyApiBase, parseHeaders, isDifyProvider } from '@/utils/modelStore'
import { DATA_MODULES } from '@/constants/modules'
import { mockData } from '@/data/mockData'
import { extractArray } from './archive'

/** 必需事件之外的帧一律「有则用、无则忽略」（Dify 0.6/0.8 行为差异） */
const REQUIRED_EVENTS = ['message', 'message_end', 'workflow_finished', 'error']

// ============ 并发控制 ============

/** Dify 默认并发低（队列 ≤20），前端做简单信号量，避免把工作流实例打爆 */
const MAX_CONCURRENCY = 2
const MAX_QUEUE = 20
let running = 0
const waiters = []

function withDifySlot(task) {
  if (waiters.length >= MAX_QUEUE) {
    return Promise.resolve({
      ok: false, content: '', reasoning: '', images: [], outputs: null, references: [],
      conversationId: '', workflowRunId: '', status: '', elapsed: 0, aborted: false,
      error: `Dify 请求排队已满（${MAX_QUEUE}），请稍后再试`, url: '', provider: 'dify'
    })
  }
  return new Promise((resolve) => {
    waiters.push(() => {
      running += 1
      task().then(resolve).finally(() => {
        running -= 1
        const next = waiters.shift()
        if (next) next()
      })
    })
    if (running < MAX_CONCURRENCY) {
      const run = waiters.shift()
      if (run) run()
    }
  })
}

// ============ 公共工具 ============

/**
 * Dify 侧的用户标识（用于会话隔离、审计与限流）。
 * 不传参数时行为不变：首次生成 `znt-xxx` 后固化在 localStorage，与规划文档 P2-1 约定一致。
 *
 * Dify 只用 appKey 鉴权，user 位由调用方决定粒度。传入智能体标识 / 登录账号时拼成
 * `agentToken:userId`，让同一个 Dify 应用在「不同智能体 × 不同用户」下天然隔离会话；
 * 某一段为空就只保留有值的那段，两段都拿不到才降级回匿名串。
 */
export function difyUser(agentToken = '', userId = '') {
  const parts = [String(agentToken || '').trim(), String(userId || '').trim()].filter(Boolean)
  if (parts.length) return parts.join(':')
  const KEY = 'dify_user'
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved
    const uid = `znt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(KEY, uid)
    return uid
  } catch (e) {
    return `znt-${Math.random().toString(36).slice(2, 10)}`
  }
}

/** 登录账号：本系统登录成功后写入 localStorage.username（见 views/LoginView.vue） */
function loginUserName() {
  try { return String(localStorage.getItem('username') || '').trim() } catch (e) { return '' }
}

/**
 * 业务智能体场景下的 user 位：优先中枢的 agentToken，拿不到就用本地智能体 ID，
 * 再拼上当前登录账号。中枢未下发 agentToken 时不影响会话隔离粒度。
 */
export function difyUserForAgent(agent) {
  if (!agent) return difyUser()
  return difyUser(String(agent.agentToken || agent.id || ''), loginUserName())
}

const emptyResult = (extra = {}) => ({
  ok: false,
  content: '', reasoning: '', images: [],
  outputs: null, references: [],
  conversationId: '', workflowRunId: '', status: '',
  elapsed: 0, aborted: false,
  error: '', url: '', provider: 'dify',
  ...extra
})

/**
 * 错误归一化：区分「无 HTTP 状态码的网络/跨域异常」与真实 HTTP 错误。
 * Dify 容器自身的 Nginx 若未对 /v1/** 开 CORS，表现就是 TypeError: Failed to fetch，
 * 这里必须给出可操作的提示，否则现场只会看到一句「请求失败」。
 */
export function mapDifyError(resp, text = '') {
  if (!resp) {
    const msg = String(text || '')
    if (/aborted|abort/i.test(msg)) return '请求已取消'
    if (/failed to fetch|networkerror|load failed|cors/i.test(msg)) {
      return '无法访问 Dify 服务：疑似跨域（CORS）未放行、地址不可达或密钥被网关拦截。' +
        '请确认 Dify 网关已对 /v1/** 开放跨域并能正确响应 OPTIONS 预检。'
    }
    return msg || '未知错误'
  }
  let detail = String(text || '').slice(0, 300)
  try {
    const j = JSON.parse(text)
    detail = j?.message || j?.error?.message || j?.code || detail
  } catch (e) { /* 保留原始文本 */ }
  // 工作流型应用把输入变量声明为必填，缺哪个 Dify 就回「xxx is required in input form」
  const requiredHit = /([A-Za-z_]\w*)\s+is required in input form/i.exec(detail)
  const hint = resp.status === 400
    ? (/agent_access_token/i.test(detail)
      ? '（应用把 agent_access_token 声明为必填输入，本次请求没带上：请到「数据源设置」填写 agent_access_token，或在会话顶部「提示词变量」里填）'
      : requiredHit
        ? `（Dify 应用要求填写输入变量 ${requiredHit[1]}：点会话顶部的「提示词变量」补上后再发送）`
        : '（参数错误：检查 inputs 变量名与 API 类型）')
    : (resp.status === 401 || resp.status === 403) ? '（API Key 无效或未授权）'
      : resp.status === 404 ? '（接口不存在：baseUrl 是否已含 /v1、应用类型是否选错）'
        : resp.status === 429 ? '（触发限流，稍后重试）'
          : resp.status >= 500 ? '（Dify 服务端异常）' : ''
  return `HTTP ${resp.status}${hint}：${detail}`
}

/**
 * 部分 Dify 应用（工作流 / 对话流）会把 agent_access_token 声明为必填输入变量，不带就直接 400。
 * 令牌统一存在「数据源设置」里（与 MCP 工具共用同一份），由设置层注入取值函数，
 * api 层不直接依赖存储，保持无副作用。
 */
let accessTokenProvider = () => ''
export function setDifyAccessTokenProvider(fn) {
  accessTokenProvider = typeof fn === 'function' ? fn : () => ''
}

/** 请求前补齐 agent_access_token：显式传了（含会话「提示词变量」）就不覆盖 */
function withAccessToken(inputs) {
  const merged = { ...(inputs || {}) }
  const cur = merged.agent_access_token
  if (cur !== undefined && cur !== null && cur !== '') return merged
  const token = accessTokenProvider()
  if (token) merged.agent_access_token = token
  return merged
}

/**
 * 这些名字是「本轮问题」的常见写法，工作流里通常就是用户这句话的内容。
 * 命中的输入变量不进「提示词变量」弹窗，发送时直接用聊天文本填，免得每条消息都手打一遍。
 */
export const DIFY_CHAT_INPUTS = ['query', 'q', 'question', 'input', 'text', 'content', 'keyword']

/**
 * 读取应用声明的输入变量（GET /parameters 的 user_input_form）。
 *
 * 工作流 / 对话流常把 idCard、query 之类声明成必填，请求里少了就 400
 * 「xxx is required in input form」。进入会话时先把清单取回来，交给「提示词变量」弹窗渲染、
 * 发送前做闸门，用户填过一次就随会话保存。
 *
 * 结果按「地址 + 密钥」缓存在内存里，密钥不变就不重复探测；密钥换了自然换 key。
 */
const inputFormCache = new Map()

/** user_input_form → 统一的 { name, label, required, type, options } */
function normalizeInputForm(form) {
  const out = []
  ;(Array.isArray(form) ? form : []).forEach((item) => {
    if (!item || typeof item !== 'object') return
    const kind = Object.keys(item)[0]
    const d = (item[kind] && typeof item[kind] === 'object') ? item[kind] : {}
    const name = String(d.variable || '').trim()
    if (!name) return
    out.push({
      name,
      label: String(d.label || '').trim() || name,
      required: !!d.required,
      type: kind === 'paragraph' ? 'textarea'
        : kind === 'select' ? 'select'
          : kind === 'number' ? 'number'
            : kind === 'file' ? 'file' : 'text',
      options: Array.isArray(d.options) ? d.options : []
    })
  })
  return out
}

/**
 * @param {{baseUrl:string, apiKey:string}} cfg
 * @param {{force?:boolean}} opts force=true 时忽略缓存重新探测（改了 Dify 应用后手动刷新用）
 * @returns {Promise<Array>} 探测失败返回空数组，不抛异常
 */
export async function fetchAppInputForm(cfg, { force = false } = {}) {
  const base = String((cfg && cfg.baseUrl) || '').replace(/\/+$/, '')
  const apiKey = String((cfg && cfg.apiKey) || '')
  if (!base || !apiKey) return []
  const cacheKey = `${base}|${apiKey}`
  if (!force && inputFormCache.has(cacheKey)) return inputFormCache.get(cacheKey)
  try {
    const resp = await fetch(`${base}/parameters`, { headers: { Authorization: `Bearer ${apiKey}` } })
    if (!resp.ok) return []
    const json = await resp.json()
    const specs = normalizeInputForm(json && json.user_input_form)
    inputFormCache.set(cacheKey, specs)
    return specs
  } catch (e) {
    return []
  }
}

function difyHeaders(cfg) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey || ''}`,
    ...parseHeaders(cfg.headers)
  }
}

/** SSE 帧解析：event 取 `event:` 行，缺省回落载荷自身的 event/type 字段 */
async function readDifySse(resp, onEvent) {
  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buf = ''
  let got = false
  const flush = (chunk) => {
    let event = ''
    for (const line of chunk.split('\n')) {
      const l = line.trim()
      if (!l) continue
      if (l.startsWith('event:')) { event = l.slice(6).trim(); continue }
      if (!l.startsWith('data:')) continue
      const payload = l.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      let obj = null
      try { obj = JSON.parse(payload) } catch (e) { continue }
      if (!obj) continue
      if (event === 'ping' || obj.event === 'ping') continue
      got = true
      onEvent(obj, event || String(obj.event || obj.type || ''))
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      flush(buf.slice(0, i))
      buf = buf.slice(i + 2)
    }
  }
  if (buf.trim()) flush(buf)
  return got
}

// ============ 对话型应用 /chat-messages ============

/**
 * @param {{cfg:Object, query:string, inputs?:Object, conversationId?:string, user?:string,
 *          stream?:boolean, signal?:AbortSignal,
 *          onDelta?:Function, onReasoning?:Function, onEvent?:Function}} params
 */
export async function runChat({ cfg, query, inputs = {}, conversationId = '', user, stream = true, signal, onDelta, onReasoning, onEvent }) {
  const started = Date.now()
  const provider = 'dify-chat'
  if (!cfg || !isDifyProvider(cfg.provider)) return emptyResult({ error: 'Dify 配置缺失', provider })
  if (!cfg.baseUrl) return emptyResult({ error: 'Dify 接口地址为空', provider })
  if (!cfg.apiKey) return emptyResult({ error: 'Dify API Key 为空', provider })

  const url = completionUrl({ ...cfg, provider })
  const body = {
    inputs: withAccessToken({ ...(cfg.inputs && typeof cfg.inputs === 'object' ? cfg.inputs : {}), ...(inputs || {}) }),
    query: String(query || ''),
    conversation_id: conversationId || '',
    user: user || cfg.difyUser || difyUser(),
    response_mode: stream ? 'streaming' : 'blocking',
    auto_generate_name: true
  }
  if (!body.query && !Object.keys(body.inputs).length) {
    return emptyResult({ error: 'Dify 对话请求内容为空', url, provider })
  }

  return withDifySlot(async () => {
    const acc = { content: '', reasoning: '' }
    let cid = ''
    let messageId = ''
    let status = ''
    let errorMsg = ''
    let sawRequired = false
    try {
      const resp = await fetch(url, { method: 'POST', headers: difyHeaders(cfg), body: JSON.stringify(body), signal })
      if (!resp.ok) {
        return emptyResult({ error: mapDifyError(resp, await resp.text().catch(() => '')), elapsed: Date.now() - started, url, provider })
      }
      const ctype = resp.headers.get('content-type') || ''
      const isSse = stream && (ctype.includes('event-stream') || !!resp.body)

      const handle = (obj, event) => {
        if (REQUIRED_EVENTS.includes(event)) sawRequired = true
        onEvent?.(obj, event)
        if (event === 'message' || event === 'agent_message') {
          const piece = String(obj.answer || '')
          if (piece) {
            acc.content += piece
            onDelta?.(piece, acc.content)
          }
          if (obj.conversation_id) cid = obj.conversation_id
          if (obj.id) messageId = obj.id
        } else if (event === 'agent_thought') {
          const piece = String(obj.thought || '')
          if (piece) {
            acc.reasoning += piece
            onReasoning?.(piece, acc.reasoning)
          }
        } else if (event === 'message_end') {
          if (obj.conversation_id) cid = obj.conversation_id
          const usage = obj.metadata?.usage
          if (usage?.elapsed_time) status = 'succeeded'
          else status = 'succeeded'
        } else if (event === 'error') {
          errorMsg = String(obj.message || obj.code || 'Dify 返回错误帧')
        }
      }

      if (isSse) {
        const framed = await readDifySse(resp, handle)
        if (!framed) {
          const obj = await resp.clone().json().catch(() => null)
          if (obj?.answer) handle(obj, 'message')
          if (obj?.conversation_id) cid = obj.conversation_id
        }
      } else {
        const obj = await resp.json().catch(() => null)
        if (obj && typeof obj === 'object') {
          handle(obj, 'message')
          if (obj.conversation_id) cid = obj.conversation_id
          status = 'succeeded'
          sawRequired = true
        }
      }
    } catch (e) {
      const aborted = e?.name === 'AbortError'
      return {
        ...emptyResult({
          content: acc.content, reasoning: acc.reasoning,
          aborted, conversationId: cid, messageId,
          error: aborted ? '请求已取消' : mapDifyError(null, String(e?.message || e)),
          elapsed: Date.now() - started, url, provider
        }),
        // 中断时保留已收到的半截内容（与 OpenAI 分支行为一致）
        ok: false
      }
    }

    if (errorMsg) {
      return emptyResult({ content: acc.content, reasoning: acc.reasoning, error: errorMsg, conversationId: cid, elapsed: Date.now() - started, url, provider })
    }
    if (!acc.content && !acc.reasoning) {
      return emptyResult({
        conversationId: cid,
        error: sawRequired ? 'Dify 未返回任何回答内容' : `${url} 返回了空响应（可能不是流式接口或应用类型不匹配）`,
        elapsed: Date.now() - started, url, provider
      })
    }
    return {
      ...emptyResult({
        ok: true, content: acc.content, reasoning: acc.reasoning,
        conversationId: cid, messageId, status: status || 'succeeded',
        elapsed: Date.now() - started, url, provider
      })
    }
  })
}

// ============ 工作流 /workflows/run ============
/**
 * 上传文件到 Dify（工作流的 file 变量用它引用）
 * POST {base}/files/upload  multipart/form-data: file + user
 * 返回 { ok, id, name, size, error }
 */
export async function uploadDifyFile({ cfg, file, user }) {
  const provider = cfg?.provider || 'dify-workflow'
  if (!cfg?.baseUrl || !cfg?.apiKey) {
    return { ok: false, error: 'Dify 配置缺少地址或密钥' }
  }
  if (!file) return { ok: false, error: '没有可上传的文件' }
  const url = `${String(cfg.baseUrl).replace(/\/+$/, '')}/files/upload`
  const form = new FormData()
  form.append('file', file, file.name || 'roster.csv')
  form.append('user', user || cfg.difyUser || difyUser())

  try {
    const resp = await withTimeout(fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form
    }), MCP_TIMEOUT * 2)
    const body = await resp.json().catch(() => null)
    if (!resp.ok) {
      return { ok: false, error: `文件上传失败 HTTP ${resp.status}${body?.message ? `：${body.message}` : ''}`, url }
    }
    const id = String(body?.id || '')
    if (!id) return { ok: false, error: '文件上传成功但未返回文件 ID', url }
    return {
      ok: true,
      id,
      name: String(body?.name || file.name || ''),
      size: Number(body?.size) || file.size || 0,
      url
    }
  } catch (e) {
    return { ok: false, error: e?.message || String(e), url }
  }
}

/**
 * 运行工作流
 * @param {{cfg:Object, inputs?:Object, mode?:'blocking'|'streaming'|'async', user?:string,
 *          signal?:AbortSignal, onEvent?:Function, onProgress?:Function}} params
 */
export async function runWorkflow({ cfg, inputs = {}, mode, user, signal, onEvent, onProgress }) {
  const started = Date.now()
  const provider = 'dify-workflow'
  if (!cfg || !isDifyProvider(cfg.provider)) return emptyResult({ error: 'Dify 配置缺失', provider })
  if (!cfg.baseUrl) return emptyResult({ error: 'Dify 接口地址为空', provider })
  if (!cfg.apiKey) return emptyResult({ error: 'Dify API Key 为空', provider })

  const runMode = String(mode || cfg.responseMode || 'blocking').toLowerCase()
  const url = completionUrl({ ...cfg, provider: 'dify-workflow' })
  const body = {
    inputs: withAccessToken({ ...(cfg.inputs && typeof cfg.inputs === 'object' ? cfg.inputs : {}), ...(inputs || {}) }),
    response_mode: runMode === 'async' ? 'async' : (runMode === 'streaming' ? 'streaming' : 'blocking'),
    user: user || cfg.difyUser || difyUser()
  }

  return withDifySlot(async () => {
    const acc = { content: '', reasoning: '' }
    let outputs = null
    let taskId = ''
    let runId = ''
    let status = ''
    let errorMsg = ''
    let nodeTotal = 0
    let nodeDone = 0

    const handle = (obj, event) => {
      onEvent?.(obj, event)
      const d = obj?.data || obj
      if (event === 'workflow_started') {
        runId = String(d?.workflow_run_id || d?.id || runId || '')
      } else if (event === 'node_started') {
        nodeTotal += 1
        onProgress?.({ phase: 'node', title: String(d?.title || ''), total: nodeTotal, done: nodeDone })
      } else if (event === 'workflow_node_finished' || event === 'node_finished') {
        nodeDone += 1
        onProgress?.({ phase: 'node', title: String(d?.title || ''), total: nodeTotal, done: nodeDone })
      } else if (event === 'workflow_finished') {
        status = String(d?.status || obj?.status || '')
        const parsedOut = parseJsonish(d?.outputs)
        if (parsedOut && typeof parsedOut === 'object') outputs = parsedOut
        runId = String(d?.id || d?.workflow_run_id || runId || '')
        if (status !== 'succeeded') {
          errorMsg = String(d?.error || `工作流执行状态为 ${status || '未知'}`)
        }
      } else if (event === 'error') {
        errorMsg = String(obj.message || obj.code || 'Dify 工作流返回错误帧')
      }
    }

    try {
      const resp = await fetch(url, { method: 'POST', headers: difyHeaders(cfg), body: JSON.stringify(body), signal })
      if (!resp.ok) {
        return emptyResult({ error: mapDifyError(resp, await resp.text().catch(() => '')), elapsed: Date.now() - started, url, provider })
      }
      const ctype = resp.headers.get('content-type') || ''

      if (runMode === 'async') {
        const obj = await resp.json().catch(() => null)
        // /workflows/tasks/{task_id} 查询的是异步 task_id，不是 workflow_run.id
        taskId = String(obj?.task_id || obj?.workflow_run?.id || obj?.workflow_run_id || '')
        if (!taskId) {
          return emptyResult({ error: `${url} 异步任务未返回 task_id`, elapsed: Date.now() - started, url, provider })
        }
        return {
          ...emptyResult({
            ok: true, workflowRunId: String(obj?.workflow_run?.id || taskId), taskId, status: 'queued',
            elapsed: Date.now() - started, url, provider
          }),
          async: true
        }
      }

      if (runMode === 'streaming' || ctype.includes('event-stream')) {
        await readDifySse(resp, handle)
      } else {
        const obj = await resp.json().catch(() => null)
        const d = obj?.data || obj
        status = String(d?.status || obj?.status || '')
        const parsedBlock = parseJsonish(d?.outputs)
        if (parsedBlock && typeof parsedBlock === 'object') outputs = parsedBlock
        runId = String(d?.id || obj?.workflow_run_id || '')
        if (status && status !== 'succeeded') {
          errorMsg = String(d?.error || `工作流执行状态为 ${status}`)
        }
        if (!outputs && obj?.answer) acc.content = String(obj.answer)
      }
    } catch (e) {
      const aborted = e?.name === 'AbortError'
      return emptyResult({
        content: acc.content, reasoning: acc.reasoning, aborted,
        workflowRunId: taskId || runId,
        error: aborted ? '请求已取消' : mapDifyError(null, String(e?.message || e)),
        elapsed: Date.now() - started, url, provider
      })
    }

    if (errorMsg) {
      return emptyResult({ outputs, workflowRunId: runId, status: status || 'failed', error: errorMsg, elapsed: Date.now() - started, url, provider })
    }
    if (!outputs && !acc.content) {
      return emptyResult({ workflowRunId: runId, status, error: `${url} 未返回工作流输出（outputs 为空）`, elapsed: Date.now() - started, url, provider })
    }
    return {
      ...emptyResult({
        ok: true, content: acc.content || outputsToText(outputs), reasoning: acc.reasoning,
        outputs, workflowRunId: runId, status: status || 'succeeded',
        elapsed: Date.now() - started, url, provider
      })
    }
  })
}

/**
 * Dify 的 outputs 既可能是对象，也可能是被字符串化的 JSON（取决于版本与网关），
 * 这里做宽松解析：非 JSON 文本原样返回。
 */
function parseJsonish(value) {
  if (typeof value !== 'string') return value
  const s = value.trim()
  if (!s || (!s.startsWith('{') && !s.startsWith('['))) return value
  try {
    return JSON.parse(s)
  } catch (e) {
    return value
  }
}

/**
 * 轮询异步工作流任务（GET /workflows/tasks/{task_id}）。
 * 复用调用方的 AbortSignal，中断即返回 status:'stopped'。
 */
export async function pollWorkflowTask({ cfg, taskId, signal, timeoutMs = 120000, intervalMs = 2000, onProgress }) {
  const started = Date.now()
  const provider = 'dify-workflow'
  if (!cfg?.apiKey) return emptyResult({ error: 'Dify API Key 为空', provider })
  if (!taskId) return emptyResult({ error: '缺少 workflow 任务 ID', provider })

  const base = difyApiBase(cfg)
  const url = `${base}/workflows/tasks/${encodeURIComponent(taskId)}`
  const sleep = (ms) => new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    if (signal) {
      const onAbort = () => { clearTimeout(t); resolve() }
      if (signal.aborted) { clearTimeout(t); resolve(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
  })

  let last = null
  for (;;) {
    if (signal?.aborted) {
      return emptyResult({ aborted: true, workflowRunId: taskId, status: 'stopped', error: '请求已取消', elapsed: Date.now() - started, url, provider })
    }
    try {
      const resp = await fetch(url, { method: 'GET', headers: difyHeaders(cfg), signal })
      if (!resp.ok) {
        return emptyResult({ error: mapDifyError(resp, await resp.text().catch(() => '')), workflowRunId: taskId, elapsed: Date.now() - started, url, provider })
      }
      last = await resp.json().catch(() => null)
    } catch (e) {
      if (e?.name === 'AbortError') {
        return emptyResult({ aborted: true, workflowRunId: taskId, status: 'stopped', error: '请求已取消', elapsed: Date.now() - started, url, provider })
      }
      return emptyResult({ error: mapDifyError(null, String(e?.message || e)), workflowRunId: taskId, elapsed: Date.now() - started, url, provider })
    }
    const data = last?.data || last || {}
    const status = String(data.status || last?.status || '')
    const steps = Array.isArray(data.steps) ? data.steps : []
    const doneSteps = steps.filter((s) => s?.status === 'succeeded' || s?.status === 'failed').length
    onProgress?.({ phase: 'poll', total: steps.length || 0, done: doneSteps, title: String(data.title || '') })

    if (status === 'succeeded') {
      // 异步任务查询里 outputs 可能是对象，也可能是 JSON 字符串（与 blocking 分支同样做兼容）
      const raw = data.outputs !== undefined ? data.outputs : last?.outputs
      const parsed = parseJsonish(raw)
      const outputs = parsed && typeof parsed === 'object' ? parsed : null
      if (!outputs) return emptyResult({ workflowRunId: taskId, status, error: '任务已完成但未返回 outputs（请检查工作流结束节点的输出变量）', elapsed: Date.now() - started, url, provider })
      return {
        ...emptyResult({
          ok: true, content: outputsToText(outputs), outputs,
          workflowRunId: String(data.id || taskId), status,
          elapsed: Date.now() - started, url, provider
        })
      }
    }
    if (status === 'failed' || status === 'stopped') {
      return emptyResult({
        workflowRunId: taskId, status, aborted: status === 'stopped',
        error: String(data.error || `工作流任务状态为 ${status}`),
        elapsed: Date.now() - started, url, provider
      })
    }
    if (Date.now() - started > timeoutMs) {
      return emptyResult({
        workflowRunId: taskId, status: status || 'running',
        error: `工作流执行超时（>${Math.round(timeoutMs / 1000)}s），任务仍在后台运行`,
        elapsed: Date.now() - started, url, provider
      })
    }
    await sleep(intervalMs)
  }
}

// ============ 面向聊天的统一入口（供 provider.js 委派） ============

/** 从聊天消息数组中取最后一条 user 文本 */
function lastUserText(messages) {
  const list = Array.isArray(messages) ? messages : []
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]
    if (m?.role === 'user' && m.content) return String(m.content)
  }
  return ''
}

/**
 * provider.js 的委派入口：按 provider 分派到对话 / 工作流。
 * system 提示词不在此下发 —— Dify 的 system 由应用侧配置（规划文档 P2-2）。
 */
export async function callDifyChat({ cfg, messages, stream = true, signal, onDelta, onReasoning, conversationId, inputs }) {
  const provider = cfg?.provider
  if (provider === 'dify-workflow' || cfg?.appType === 'workflow') {
    const r = await runWorkflow({
      cfg,
      inputs: { query: lastUserText(messages), ...(inputs || {}) },
      mode: stream ? 'streaming' : 'blocking',
      signal
    })
    return r.async
      ? pollAfterAsync({ cfg, taskId: r.taskId, signal, onProgress: () => {} })
      : r
  }
  return runChat({
    cfg,
    query: lastUserText(messages),
    inputs,
    conversationId,
    stream,
    signal,
    onDelta,
    onReasoning
  })
}

/** 连通性测试等短任务：异步模式直接轮询到底 */
async function pollAfterAsync({ cfg, taskId, signal }) {
  const r = await pollWorkflowTask({ cfg, taskId, signal, timeoutMs: 30000, intervalMs: 1500 })
  return r
}

// ============ 业务智能体运行时（中枢 agent_info.config 下发） ============

/**
 * 中枢 config 解析结果 → 本层需要的 cfg 形状（不经过「设置模型」，直接构造）。
 * 见 api/agent.js parseRuntime()。
 */
export function runtimeToCfg(runtime = {}) {
  const appType = runtime.appType || 'chat'
  return {
    provider: appType === 'workflow' ? 'dify-workflow' : 'dify-chat',
    name: 'Dify 智能体',
    baseUrl: runtime.apiBaseUrl || '',
    apiKey: runtime.apiKey || '',
    appType,
    responseMode: runtime.responseMode || (appType === 'workflow' ? 'blocking' : 'streaming'),
    difyUser: runtime.user || '',
    inputs: runtime.inputs || {},
    headers: ''
  }
}

/**
 * 业务智能体统一入口：chat/agent/completion 走 /chat-messages，workflow 走 /workflows/run。
 * 提示词里的 {{变量}} 与中枢 declare 的变量都作为 inputs 下发（Dify 侧自有 Prompt 变量语法）。
 */
export async function callDifyAgent({ runtime, query, inputs = {}, conversationId = '', user = '', signal, onDelta, onReasoning, onProgress }) {
  const cfg = runtimeToCfg(runtime)
  const merged = { ...(cfg.inputs || {}), ...(inputs || {}) }
  // 业务智能体的 agentToken 就是 Dify 应用声明的必填输入 agent_access_token；
  // 显式填过（会话「提示词变量」）则以人填的为准
  const token = String((runtime && runtime.agentToken) || '').trim()
  if (token) {
    const cur = merged.agent_access_token
    if (cur === undefined || cur === null || cur === '') merged.agent_access_token = token
  }
  if (cfg.provider === 'dify-workflow') {
    const mode = cfg.responseMode === 'streaming' ? 'streaming' : (cfg.responseMode === 'async' ? 'async' : 'blocking')
    // 工作流是一次性运行，协议上没有 conversation_id，会话延续只能靠 user + inputs。
    // 工作流入参由用户在弹窗里逐项填写（query 也是其中一项，不再拿聊天文本顶替），
    // 只有在用户没填 query 且应用确实需要时才用本轮文本兜底。
    const wfInputs = { ...merged }
    const curQuery = wfInputs.query
    if (curQuery === undefined || curQuery === null || curQuery === '') wfInputs.query = query
    const r = await runWorkflow({ cfg, inputs: wfInputs, user, mode, signal, onProgress })
    if (r.async) return pollWorkflowTask({ cfg, taskId: r.taskId, signal, onProgress })
    return r
  }
  return runChat({
    cfg,
    query,
    inputs: merged,
    conversationId,
    user,
    // completion 型应用不支持流式；其余按配置，默认流式
    stream: cfg.responseMode === 'streaming' && cfg.appType !== 'completion',
    signal, onDelta, onReasoning
  })
}

// ============ 出参映射 ============

/** 把 workflow outputs 里第一个可读字符串作为文本回复（工作流型智能体本质是一问一答） */
export function outputsToText(outputs) {
  if (!outputs || typeof outputs !== 'object') return ''
  const preferred = ['text', 'answer', 'result', 'output', 'report', 'content', 'summary', 'message']
  const keys = Object.keys(outputs)
  const ordered = [...preferred.filter((k) => keys.includes(k)), ...keys]
  for (const k of ordered) {
    const v = outputs[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
    if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  }
  return ''
}

/** 值 → 字符串，保证 ResultsView 的 Object.entries() 渲染不炸 */
function toCell(v) {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined && x !== '').map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join('、')
  if (typeof v === 'object') {
    if (typeof v.text === 'string') return v.text
    if (typeof v.value === 'string' || typeof v.value === 'number') return String(v.value)
    if (v.url) return String(v.url)
    return JSON.stringify(v)
  }
  return String(v)
}

function flattenData(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  Object.entries(raw).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return
    out[k] = toCell(v)
  })
  return out
}

/**
 * 融合查询出参 → 页面渲染结构 [{title, icon, data}]
 * 兼容三种形态：
 *   1) { results: [{key,title,icon,data}] }
 *   2) { household:{...}, accommodation:{...} }（裸模块字典）
 *   3) results 直接是数组
 * 未命中的模块用 mockData 补位，保证 9 卡片布局不塌；
 * title / icon 一律以 DATA_MODULES 为准，避免 Dify 侧改文案导致不一致。
 */
export function mapWorkflowToResults(outputs) {
  const src = outputs && typeof outputs === 'object' ? outputs : {}
  const rawList = Array.isArray(src)
    ? src
    : (Array.isArray(src.results) ? src.results : (Array.isArray(src.data) ? src.data : null))

  const byKey = new Map()
  const extras = []

  if (rawList) {
    rawList.forEach((item) => {
      if (!item || typeof item !== 'object') return
      const key = String(item.key || item.module || '').trim()
      const data = flattenData(item.data || (key ? null : item))
      if (key) { byKey.set(key, { title: String(item.title || ''), icon: String(item.icon || ''), data }); return }
      if (Object.keys(data).length) extras.push({ title: String(item.title || '补充信息'), icon: '', data })
    })
  } else {
    // 裸模块字典形态
    Object.entries(src).forEach(([key, val]) => {
      if (!val || typeof val !== 'object') return
      const data = flattenData(Array.isArray(val) ? { 查询结果: val } : val)
      if (Object.keys(data).length) byKey.set(key, { title: '', icon: '', data })
    })
  }

  const knownKeys = new Set(DATA_MODULES.map((m) => m.key))
  const results = DATA_MODULES.map((m) => {
    const hit = byKey.get(m.key)
    if (hit && hit.data && Object.keys(hit.data).length) {
      return { title: m.title, icon: m.icon, data: hit.data }
    }
    const fallback = mockData[m.key]?.data
    return { title: m.title, icon: m.icon, data: fallback || { 查询结果: '未命中' } }
  })

  extras.filter((e) => !knownKeys.has(e.title)).forEach((e) => results.push(e))
  return results
}

/** 轨迹出参 → extractArray 兼容的数组（供 archive.js normalizeRecords 复用） */
export function workflowRecords(outputs) {
  if (!outputs || typeof outputs !== 'object') return []
  return extractArray(outputs.records || outputs.data || outputs.result || outputs)
}

export { PROVIDERS }
