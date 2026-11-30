/**
 * MCP（Model Context Protocol）客户端 —— Streamable HTTP 传输
 *
 * 为什么要在前端手写一份：znt-server 没有任何 REST 接口能拿到 MCP 工具清单
 * （TOOLS 只在内存），必须走协议握手 initialize → notifications/initialized → tools/list。
 *
 * 实测约定（fastmcp 3.2.4）：
 *   · 必需头 `Accept: application/json, text/event-stream`，缺 text/event-stream 直接 406
 *   · 会话 ID 在 initialize 的响应头 `mcp-session-id`（小写），后续请求原样回传
 *   · tools/list 之前必须发 notifications/initialized，否则报 "before initialization" 或永久挂起
 *   · 响应体可能是 application/json，也可能是 SSE 单帧，两路都要能解析
 *
 * 会话只存内存（serverId → {id,url,ts}），url 变化即作废：
 * 服务端重启后旧 session 会变「鬼魂」，持久化只会带来迷惑报错。
 */
import { readSse } from './provider'
import { normalizeMcpUrl, MCP_PROXY_PREFIX } from '@/utils/mcpStore'

export { normalizeMcpUrl }

export const MCP_PROTOCOL_VERSION = '2025-06-18'
export const MCP_CLIENT_INFO = { name: 'fusion-query-system', version: '1.0.0' }

/** 单次请求超时（ms）。fastmcp 漏发通知时会永久挂起，必须有兜底 */
export const MCP_TIMEOUT = 15000

const sessions = new Map()
let rpcSeq = 0

function nextRpcId() {
  rpcSeq += 1
  return rpcSeq
}

/** 当前生效的会话；url 变了就当作没有 */
function getSession(server) {
  const hit = sessions.get(String(server?.id))
  if (!hit) return ''
  const url = normalizeMcpUrl(server?.url)
  if (hit.url !== url) {
    sessions.delete(String(server?.id))
    return ''
  }
  return hit.id
}

export function dropSession(serverId) {
  sessions.delete(String(serverId))
}

/** 从错误信息判断是否为「会话失效」，决定是否重建握手 */
function isSessionError(status, message) {
  if (status === 404) return true
  if (status === 400 && /session/i.test(message)) return true
  return /missing session id|session not found|unknown session|before initialization/i.test(message)
}

/**
 * 把外部 signal 与超时合成一个 signal。
 * 不直接用 AbortSignal.any，避免旧内核浏览器不支持。
 */
function withTimeout(signal, timeout = MCP_TIMEOUT) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(new DOMException('请求超时', 'TimeoutError')), timeout)
  const onAbort = () => ctrl.abort(signal?.reason || new DOMException('已取消', 'AbortError'))
  if (signal) {
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  return { signal: ctrl.signal, dispose: () => clearTimeout(timer) }
}

/** 按 content-type 分流解析：JSON 直读；SSE 取第一个带 result/error 的帧 */
export async function parseMcpBody(resp) {
  const type = String(resp.headers.get('content-type') || '').toLowerCase()
  if (resp.status === 202 || resp.status === 204) return null
  if (type.includes('text/event-stream')) {
    let hit = null
    const got = await readSse(resp, (obj) => {
      if (hit) return
      if (obj && (obj.result !== undefined || obj.error !== undefined || obj.method)) hit = obj
    })
    if (hit) return hit
    if (!got) return null
    throw new Error('响应流中没有 JSON-RPC 载荷')
  }
  const text = await resp.text()
  if (!text.trim()) return null
  try {
    return JSON.parse(text)
  } catch (e) {
    // 网关返回 HTML 错误页时给出可行动的文案，而不是裸 SyntaxError
    throw new Error(`响应不是合法 JSON（HTTP ${resp.status}）：${text.slice(0, 120)}`)
  }
}

/**
 * JSON-RPC 单次请求。
 * @param {object} server  MCP 服务配置（含 id/url/headers）
 * @param {string} method  协议方法名
 * @param {object} params  入参
 * @param {{signal?:AbortSignal, notify?:boolean, sessionId?:string, timeout?:number}} options
 *        notify=true 时不发 id（通知类），接受 200/202 空体
 * @returns {Promise<{result:any, error?:{code,message}, status:number, sessionId:string, raw:any}>}
 */
export async function rpc(server, method, params = {}, options = {}) {
  const { signal, notify = false, timeout = MCP_TIMEOUT } = options
  const url = normalizeMcpUrl(server?.url)
  if (!url) throw new Error('MCP 服务地址为空')
  const sessionId = options.sessionId !== undefined ? options.sessionId : getSession(server)
  const headers = {
    'Content-Type': 'application/json',
    // 缺 text/event-stream 会被 fastmcp 直接 406
    Accept: 'application/json, text/event-stream',
    ...(server.headers && typeof server.headers === 'object' ? server.headers : {})
  }
  if (sessionId) headers['mcp-session-id'] = sessionId

  const body = { jsonrpc: '2.0', method, params }
  if (!notify) body.id = nextRpcId()

  const { signal: merged, dispose } = withTimeout(signal, timeout)
  let resp
  try {
    resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: merged })
  } finally {
    dispose()
  }

  const newSession = resp.headers.get('mcp-session-id') || ''
  const payload = await parseMcpBody(resp).catch((e) => {
    throw new Error(`${e?.message || e}`)
  })
  if (!resp.ok) {
    const msg = (payload && payload.error && payload.error.message) || `HTTP ${resp.status} ${resp.statusText || ''}`.trim()
    const err = new Error(String(msg).slice(0, 300))
    err.status = resp.status
    err.payload = payload
    throw err
  }
  if (payload && payload.error) {
    const err = new Error(str(payload.error.message) || `协议错误 ${payload.error.code}`)
    err.code = payload.error.code
    err.status = resp.status
    err.payload = payload
    throw err
  }
  return { result: payload && payload.result !== undefined ? payload.result : null, error: payload?.error, status: resp.status, sessionId: newSession, raw: payload }
}

function str(v) {
  return v === undefined || v === null ? '' : String(v)
}

/** initialize：握手并登记会话 */
export async function initialize(server, options = {}) {
  const url = normalizeMcpUrl(server?.url)
  const { result, sessionId } = await rpc(
    server,
    'initialize',
    { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: MCP_CLIENT_INFO },
    { ...options, sessionId: '' }
  )
  const sid = sessionId || str(result?.sessionId)
  if (!sid) throw new Error('服务端未在响应头返回 mcp-session-id，可能不是 Streamable HTTP 传输')
  sessions.set(String(server.id), { id: sid, url, ts: Date.now() })
  return {
    sessionId: sid,
    serverInfo: result?.serverInfo ? `${str(result.serverInfo.name)}${result.serverInfo.version ? ` ${result.serverInfo.version}` : ''}` : '',
    capabilities: result?.capabilities || {},
    protocolVersion: str(result?.protocolVersion)
  }
}

/** 必须发，否则 fastmcp 的 tools/list 会报错或挂住；通知无 id，接受 200/202 空体 */
export async function notifyInitialized(server, options = {}) {
  const sessionId = getSession(server)
  return rpc(server, 'notifications/initialized', {}, { ...options, notify: true, sessionId })
}

// 并发单飞：同一服务同时点两次「拉取」只握手一次
const pendingInit = new Map()

export async function ensureReady(server, { force = false, signal } = {}) {
  const key = String(server?.id)
  if (!force && getSession(server) && readySet.has(key)) return
  if (pendingInit.has(key)) return pendingInit.get(key)
  const p = (async () => {
    await initialize(server, { signal })
    await notifyInitialized(server, { signal })
    readySet.add(key)
  })()
    .finally(() => pendingInit.delete(key))
  pendingInit.set(key, p)
  return p
}

const readySet = new Set()

/**
 * 拉取工具清单。
 * 会话失效（404 / 400 含 session / Missing session ID）→ 删缓存并重建握手，只重试一次。
 * @returns {Promise<{ok:boolean, tools:object[], error:string, elapsed:number}>}
 */
export async function fetchTools(server, { force = false, signal } = {}) {
  const started = Date.now()
  try {
    await ensureReady(server, { force, signal })
    let res
    try {
      res = await rpc(server, 'tools/list', {}, { signal })
    } catch (e) {
      if (!isSessionError(e.status, str(e.message))) throw e
      dropSession(server.id)
      readySet.delete(String(server?.id))
      await ensureReady(server, { force: true, signal })
      res = await rpc(server, 'tools/list', {}, { signal })
    }
    const tools = Array.isArray(res?.result?.tools) ? res.result.tools : []
    return {
      ok: true,
      tools: tools.map((t) => ({
        name: str(t.name),
        description: str(t.description),
        inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : {}
      })).filter((t) => t.name),
      error: '',
      elapsed: Date.now() - started
    }
  } catch (e) {
    if (e?.name === 'AbortError' || e?.name === 'TimeoutError') {
      return { ok: false, tools: [], error: `拉取超时（>${Math.round(MCP_TIMEOUT / 1000)}s）：服务端未关闭连接，请确认地址带尾斜杠且服务在运行`, elapsed: Date.now() - started }
    }
    return { ok: false, tools: [], error: friendlyMcpError(e, server?.url), elapsed: Date.now() - started }
  }
}

/**
 * 调用工具。
 * @returns {Promise<{ok:boolean, text:string, content:array, isError:boolean, structured:any, elapsed:number, error:string}>}
 */
export async function callTool(server, name, args = {}, { signal, inject = {} } = {}) {
  const started = Date.now()
  const arguments_ = { ...(inject && typeof inject === 'object' ? inject : {}), ...(args && typeof args === 'object' ? args : {}) }
  try {
    await ensureReady(server, { signal })
    let res
    try {
      res = await rpc(server, 'tools/call', { name, arguments: arguments_ }, { signal })
    } catch (e) {
      if (!isSessionError(e.status, str(e.message))) throw e
      dropSession(server.id)
      readySet.delete(String(server?.id))
      await ensureReady(server, { force: true, signal })
      res = await rpc(server, 'tools/call', { name, arguments: arguments_ }, { signal })
    }
    const result = res?.result || {}
    const blocks = Array.isArray(result.content) ? result.content : []
    const text = blocks
      .map((b) => {
        if (!b || typeof b !== 'object') return str(b)
        if (b.type === 'text') return str(b.text)
        if (b.type === 'image') return `[图片 ${str(b.mimeType || b.mime_type || '')}]`
        if (b.type === 'audio') return `[音频 ${str(b.mimeType || b.mime_type || '')}]`
        if (b.type === 'resource') return str(b?.resource?.text) || `[资源 ${str(b?.resource?.uri)}]`
        return str(b.text || b.json || '')
      })
      .filter(Boolean)
      .join('\n')
    return {
      ok: !result.isError,
      text,
      content: blocks,
      isError: !!result.isError,
      structured: result.structuredContent ?? result.structured_content ?? null,
      error: result.isError ? (text || '工具执行失败') : '',
      elapsed: Date.now() - started
    }
  } catch (e) {
    if (e?.name === 'AbortError' || e?.name === 'TimeoutError') {
      return { ok: false, text: '', content: [], isError: true, structured: null, error: `调用超时（>${Math.round(MCP_TIMEOUT / 1000)}s）`, elapsed: Date.now() - started }
    }
    return { ok: false, text: '', content: [], isError: true, structured: null, error: friendlyMcpError(e, server?.url), elapsed: Date.now() - started }
  }
}

/** 连通性探测：只做握手，不发 tools/list */
export async function probeServer(server, { signal } = {}) {
  const started = Date.now()
  try {
    const info = await initialize(server, { signal })
    dropSession(server.id)
    readySet.delete(String(server?.id))
    return { ok: true, latencyMs: Date.now() - started, serverInfo: info.serverInfo, protocolVersion: info.protocolVersion, error: '' }
  } catch (e) {
    dropSession(server.id)
    readySet.delete(String(server?.id))
    return { ok: false, latencyMs: Date.now() - started, serverInfo: '', error: friendlyMcpError(e, server?.url) }
  }
}

// ============ znt-server 管理端（skills 注册文件） ============

/**
 * 由 MCP 地址推导管理端根地址：/mcp-api/mcp/ → /mcp-api/admin；
 * 绝对地址则取 origin + /admin（大概率被 CORS 拦，错误文案会指向代理）。
 */
export function deriveAdminBase(url) {
  const raw = str(url).trim()
  if (!raw) return ''
  if (raw.startsWith('/')) {
    // 必须匹配「路径段」的 /mcp，否则 /mcp-api 自身会被当成 /mcp 而丢掉代理前缀
    const m = /\/mcp(\/|$)/.exec(raw)
    const prefix = m ? raw.slice(0, m.index) : ''
    return `${prefix || MCP_PROXY_PREFIX}/admin`
  }
  try {
    const u = new URL(raw)
    return `${u.origin}/admin`
  } catch (e) {
    return ''
  }
}

async function adminGet(server, path, signal) {
  const base = deriveAdminBase(server?.url)
  if (!base) throw new Error('无法从 MCP 地址推导管理端地址')
  const headers = { Accept: 'application/json' }
  const token = str(server?.adminToken)
  const auth = token || str((server?.headers || {}).Authorization)
  if (auth) headers.Authorization = /^Bearer /i.test(auth) ? auth : `Bearer ${auth}`
  const { signal: merged, dispose } = withTimeout(signal, MCP_TIMEOUT)
  try {
    const resp = await fetch(`${base}${path}`, { method: 'GET', headers, signal: merged })
    let data = null
    try {
      data = await resp.json()
    } catch (e) {
      data = null
    }
    if (!resp.ok) {
      const detail = (data && (data.detail || data.message)) || `HTTP ${resp.status}`
      const err = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
      err.status = resp.status
      throw err
    }
    // 后端统一包 {code,data,msg}，取 data
    if (data && typeof data === 'object' && 'code' in data) {
      if (Number(data.code) !== 0 && Number(data.code) !== 200) throw new Error(str(data.msg) || `接口返回 code=${data.code}`)
      return data.data
    }
    return data
  } finally {
    dispose()
  }
}

/** GET /admin/skills → { 技能名: meta.json 内容 } */
export function fetchAdminSkills(server, { signal } = {}) {
  return adminGet(server, '/skills', signal)
}

/** GET /admin/skills/{name}/files → 含 meta.json / mcp_tool.py / bot.js 原文 */
export function fetchSkillFiles(server, scriptName, { signal } = {}) {
  return adminGet(server, `/skills/${encodeURIComponent(scriptName)}/files`, signal)
}

// ============ 错误归一化 ============

/**
 * 把 fetch / 协议的原始报错翻译成「下一步该做什么」。
 * 最常见的是 CORS 与代理未生效。
 */
export function friendlyMcpError(e, url) {
  const raw = str(e?.message) || str(e)
  if (e?.name === 'TypeError' || /failed to fetch|networkerror|load failed|err_failed|network request failed/i.test(raw)) {
    return `无法连接 ${url || 'MCP 地址'}：多半是浏览器跨域被拦（服务端未开 CORS）。本机服务请改用 dev 代理地址，例如 ${normalizeMcpUrl('/mcp-api/mcp/')}（需已在 vite.config.js 配置 /mcp-api → http://localhost:8000）`
  }
  if (/401|unauthorized/i.test(raw)) return `未授权（401）：管理接口需要正确的 adminToken，MCP 握手本身不校验 Bearer`
  if (/403|forbidden/i.test(raw)) return `禁止访问（403）：检查 token 权限或来源地址白名单`
  if (/404/i.test(raw)) return `端点不存在（404）：确认地址形如 ${normalizeMcpUrl('/mcp-api/mcp/')}，且服务端已挂载 /mcp`
  if (/406/i.test(raw)) return `406：请求头 Accept 必须同时包含 application/json 与 text/event-stream（本客户端已内置，若仍报错说明中间层改写了 Accept）`
  if (/not initialized|before initialization/i.test(raw)) return `服务端提示未初始化：握手流程被中断，请重新点击「拉取工具」重建会话`
  return raw.slice(0, 300) || '未知错误'
}
