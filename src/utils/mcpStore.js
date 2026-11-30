/**
 * MCP 服务配置的本地存储层（IndexedDB）+ 纯函数 CRUD
 *
 * 范式与 utils/agentStore.js 一致：
 *   · 单 key 存整张列表（mcp:servers），写操作返回新数组，由 composable 负责落库
 *   · normalizeXxx 非法返回 null；validateXxx 返回错误文案，空串代表通过
 *   · ⚠️ 严禁调用 idbClear()，会连带清空会话 / 消息 / 模型 / 智能体
 *
 * 与业界通用 `mcpServers` JSON 格式双向兼容：
 *   { "mcpServers": { "dify_tools": { "url": "...", "headers": { "Authorization": "Bearer x" } } } }
 * 导出只写标准字段（url / headers），本系统私有字段（adminToken / allowInChat 等）不参与导出，
 * 以保证文件能直接粘贴进其他 MCP 客户端。
 */
import { idbGet, idbSet } from './idb'
import { newId } from './chatStore'
import { maskKey } from './modelStore'

export const MCP_KEYS = { servers: 'mcp:servers' }

/** 经过 vite dev proxy 访问本机 znt-server 的默认地址（生产由 nginx 反代同名前缀） */
export const MCP_PROXY_PREFIX = '/mcp-api'

/** 敏感头：导出默认脱敏，列表展示也走脱敏 */
const SENSITIVE_HEADER_RE = /^(authorization|proxy-authorization|x-api-key|api-?key|token|.*-token|secret|.*-secret)$/i

const str = (v, d = '') => (v === undefined || v === null ? d : String(v))

// ============ 地址规范化 ============

/**
 * 规范化 MCP 端点：路径最后一段没有扩展名时补尾斜杠。
 * 根因：fastmcp 挂载在 /mcp，访问 `/mcp`（无尾斜杠）会 307 跳到 `/mcp/`，
 * 浏览器跟随 307 时可能丢掉自定义头，表现为「地址没问题却报未初始化」。
 */
export function normalizeMcpUrl(url) {
  const raw = str(url).trim()
  if (!raw) return ''
  // 先摘掉 ?query / #hash，否则补斜杠会把斜杠插到查询串前面
  const qi = raw.search(/[?#]/)
  const path = qi >= 0 ? raw.slice(0, qi) : raw
  const tail = qi >= 0 ? raw.slice(qi) : ''
  // 绝对地址拆成「协议+主机」与「路径」两段，只有路径段参与补斜杠判断
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)(.*)$/i.exec(path)
  const base = m ? m[1] : ''
  const seg = m ? m[2] : path
  if (!seg || seg === '/' || seg.endsWith('/')) return raw
  return /\/[^/.]+$/.test(seg) ? `${base}${seg}/${tail}` : raw
}

// ============ 附加请求头 ============

/** 「每行一条 k: v 或 k=v」→ 对象；取最先出现的分隔符，兼容两种写法 */
export function parseHeaderLines(text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim()
    if (!s || s.startsWith('#')) continue
    const ci = s.indexOf(':')
    const ei = s.indexOf('=')
    let i = -1
    if (ci >= 0 && ei >= 0) i = Math.min(ci, ei)
    else if (ci >= 0) i = ci
    else i = ei
    if (i <= 0) continue
    const k = s.slice(0, i).trim()
    const v = s.slice(i + 1).trim()
    if (k) out[k] = v
  }
  return out
}

/** 对象 → 多行文本（表单回显） */
export function serializeHeaders(headers) {
  if (!headers || typeof headers !== 'object') return ''
  return Object.entries(headers)
    .filter(([k]) => str(k).trim())
    .map(([k, v]) => `${k}: ${str(v)}`)
    .join('\n')
}

/** Bearer sk-xxx → Bearer sk-a****xyz：只脱敏凭证部分，保留认证方案前缀 */
export function maskHeaderValue(value) {
  const s = str(value)
  if (!s) return ''
  const m = /^(\s*(?:Bearer|Basic|Token|ApiKey|APIKey)\s+)(.*)$/i.exec(s)
  if (m) return `${m[1]}${maskKey(m[2])}`
  return maskKey(s)
}

/** 含 `****` 视为脱敏残值，导回会污染真实配置，必须丢弃 */
export function isMaskedValue(value) {
  return str(value).includes('****')
}

/** 逐个敏感头脱敏，返回新对象（导出用） */
export function maskHeaders(headers) {
  const src = headers && typeof headers === 'object' ? headers : {}
  const out = {}
  for (const [k, v] of Object.entries(src)) out[k] = SENSITIVE_HEADER_RE.test(k) ? maskHeaderValue(v) : str(v)
  return out
}

// ============ 实体规范化 ============

function normalizeTools(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((t) => {
      const name = str(t?.name).trim()
      if (!name) return null
      return {
        name,
        description: str(t?.description),
        inputSchema: t?.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : {}
      }
    })
    .filter(Boolean)
}

function normalizeProbe(raw) {
  const p = raw && typeof raw === 'object' ? raw : {}
  return {
    ok: !!p.ok,
    latencyMs: Number.isFinite(Number(p.latencyMs)) ? Number(p.latencyMs) : 0,
    serverInfo: str(p.serverInfo),
    error: str(p.error),
    at: Number.isFinite(Number(p.at)) ? Number(p.at) : 0
  }
}

/** 注入的默认工具入参（如 agent_access_token），只保留标量，避免存进不可克隆对象 */
function normalizeInject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!str(k).trim()) continue
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) out[str(k).trim()] = v
  }
  return out
}

/**
 * 规范化一条 MCP 服务配置；name / url 缺失或非法返回 null（整条丢弃）
 * @returns {object|null}
 */
export function normalizeServer(raw) {
  const s = raw && typeof raw === 'object' ? raw : null
  if (!s) return null
  const name = str(s.name).trim()
  const url = normalizeMcpUrl(s.url)
  if (!name || !url) return null
  const headers = s.headers && typeof s.headers === 'object' && !Array.isArray(s.headers)
    ? Object.fromEntries(Object.entries(s.headers).map(([k, v]) => [str(k).trim(), str(v)]).filter(([k]) => k))
    : {}
  return {
    id: str(s.id) || newId('mcp'),
    name,
    url,
    headers,
    headersText: str(s.headersText) || serializeHeaders(headers),
    adminToken: str(s.adminToken).trim(),
    enabled: s.enabled !== false,
    builtin: !!s.builtin,
    allowInChat: !!s.allowInChat,
    injectDefaults: normalizeInject(s.injectDefaults),
    tools: normalizeTools(s.tools),
    toolCount: Number.isFinite(Number(s.toolCount)) ? Number(s.toolCount) : normalizeTools(s.tools).length,
    toolsFetchedAt: Number.isFinite(Number(s.toolsFetchedAt)) ? Number(s.toolsFetchedAt) : 0,
    toolsError: str(s.toolsError),
    probe: normalizeProbe(s.probe),
    createdAt: Number.isFinite(Number(s.createdAt)) ? Number(s.createdAt) : 0,
    updatedAt: Number.isFinite(Number(s.updatedAt)) ? Number(s.updatedAt) : 0
  }
}

/** 首次进入的内置示例：直接指向 dev proxy，配好代理即可拉通工具清单 */
export function defaultServers() {
  return [
    normalizeServer({
      id: 'mcp_builtin_znt',
      name: 'znt-server',
      url: `${MCP_PROXY_PREFIX}/mcp/`,
      headersText: '',
      builtin: true,
      enabled: true
    })
  ].filter(Boolean)
}

// ============ 读写 ============

let cache = null
let pending = null

/**
 * ⚠️ 首启动判定必须用 !Array.isArray(saved)，不能用 !saved.length ——
 *    否则用户删空后下次进来又会被重新塞回内置示例。
 */
export async function loadServers(force = false) {
  if (!force && cache) return cache
  if (!force && pending) return pending
  pending = (async () => {
    try {
      const saved = await idbGet(MCP_KEYS.servers)
      const list = Array.isArray(saved) ? saved.map(normalizeServer).filter(Boolean) : defaultServers()
      cache = list
      if (!Array.isArray(saved)) await saveServers(list)
      return cache
    } catch (e) {
      console.warn('[mcpStore] 读取 MCP 配置失败:', e)
      cache = defaultServers()
      return cache
    } finally {
      pending = null
    }
  })()
  return pending
}

export async function saveServers(list) {
  const arr = (Array.isArray(list) ? list : []).map(normalizeServer).filter(Boolean)
  cache = arr
  const ok = await idbSet(MCP_KEYS.servers, arr)
  return ok ? arr : cache
}

// ============ 增删改查（纯函数，返回新数组） ============

export function createServer(list, form) {
  const server = normalizeServer({ ...form, id: form?.id || newId('mcp'), builtin: false })
  if (!server) return { list, server: null }
  const now = Date.now()
  server.createdAt = now
  server.updatedAt = now
  return { list: [...(Array.isArray(list) ? list : []), server], server }
}

/** 编辑：忽略 patch.id；url 变化时清掉工具缓存与探测结果，避免展示上一台服务的清单 */
export function updateServer(list, id, patch) {
  const key = String(id)
  let hit = null
  const next = (Array.isArray(list) ? list : []).map((s) => {
    if (String(s.id) !== key) return s
    const merged = normalizeServer({ ...s, ...patch, id: s.id, builtin: s.builtin })
    if (!merged) return s
    if (merged.url !== s.url) {
      merged.tools = []
      merged.toolCount = 0
      merged.toolsFetchedAt = 0
      merged.toolsError = ''
      merged.probe = normalizeProbe(null)
    }
    merged.createdAt = s.createdAt || Date.now()
    merged.updatedAt = Date.now()
    hit = merged
    return merged
  })
  return { list: next, server: hit }
}

export function dropServer(list, id) {
  const key = String(id)
  return (Array.isArray(list) ? list : []).filter((s) => String(s.id) !== key)
}

/** 只替换缓存的工具清单字段（拉取成功后回写） */
export function applyTools(list, id, tools, error = '') {
  const key = String(id)
  const arr = normalizeTools(tools)
  let hit = null
  const next = (Array.isArray(list) ? list : []).map((s) => {
    if (String(s.id) !== key) return s
    hit = { ...s, tools: arr, toolCount: arr.length, toolsFetchedAt: Date.now(), toolsError: str(error) }
    return hit
  })
  return { list: next, server: hit }
}

export function applyProbe(list, id, probe) {
  const key = String(id)
  let hit = null
  const next = (Array.isArray(list) ? list : []).map((s) => {
    if (String(s.id) !== key) return s
    hit = { ...s, probe: normalizeProbe(probe) }
    return hit
  })
  return { list: next, server: hit }
}

// ============ 表单校验与转换 ============

export const MCP_LIMITS = { name: 40, url: 500, headers: 2000 }

/** @returns {string} 错误文案，空串代表通过 */
export function validateServer(form) {
  const name = str(form?.name).trim()
  if (!name) return '请填写服务名称（导出时作为 mcpServers 的键）'
  if (name.length > MCP_LIMITS.name) return `名称不能超过 ${MCP_LIMITS.name} 个字符`
  if (/\s/.test(name)) return '服务名称不能包含空格'
  const url = str(form?.url).trim()
  if (!url) return '请填写 MCP 服务地址'
  if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) {
    return '地址需以 http(s):// 开头；本机服务建议填 /mcp-api/mcp/（走 dev 代理）'
  }
  if (url.length > MCP_LIMITS.url) return `地址不能超过 ${MCP_LIMITS.url} 个字符`
  const headersText = str(form?.headersText)
  if (headersText.length > MCP_LIMITS.headers) return `请求头不能超过 ${MCP_LIMITS.headers} 个字符`
  // 每行必须能解析出键值，否则用户以为填了但实际没生效
  const bad = headersText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !/[:=]/.test(l))
  if (bad.length) return `请求头格式应为「每行一条 Key: Value」，无法解析：${bad[0].slice(0, 40)}`
  const inject = str(form?.injectDefaultsText)
  if (inject.trim() && Object.keys(parseHeaderLines(inject)).length === 0) {
    return '默认工具入参格式应为「每行一条 key: value」'
  }
  return ''
}

/** 表单 → 实体补丁 */
export function formToPatch(form) {
  const headersText = str(form?.headersText)
  return {
    name: str(form?.name).trim(),
    url: str(form?.url).trim(),
    headers: parseHeaderLines(headersText),
    headersText,
    adminToken: str(form?.adminToken).trim(),
    enabled: form?.enabled !== false,
    allowInChat: !!form?.allowInChat,
    injectDefaults: parseHeaderLines(str(form?.injectDefaultsText)),
    // 工具缓存由「拉取」维护，表单提交不得覆盖
    tools: form?.tools,
    toolCount: form?.toolCount,
    toolsFetchedAt: form?.toolsFetchedAt,
    toolsError: str(form?.toolsError)
  }
}

/** 实体 → 表单初值 */
export function serverToForm(server) {
  const s = server || {}
  return {
    id: str(s.id),
    name: str(s.name),
    url: str(s.url),
    headersText: str(s.headersText) || serializeHeaders(s.headers),
    adminToken: str(s.adminToken),
    enabled: s.enabled !== false,
    allowInChat: !!s.allowInChat,
    injectDefaultsText: serializeHeaders(s.injectDefaults),
    tools: s.tools,
    toolCount: s.toolCount,
    toolsFetchedAt: s.toolsFetchedAt,
    toolsError: s.toolsError
  }
}

// ============ mcpServers 双向映射 ============

/**
 * 列表 → 标准 mcpServers JSON 文本
 * @param {boolean} includeSecret true = 明文输出敏感头；false = 脱敏（默认）
 */
export function toExportJson(list, { includeSecret = false } = {}) {
  const servers = {}
  for (const s of (Array.isArray(list) ? list : []).map(normalizeServer).filter(Boolean)) {
    if (Object.prototype.hasOwnProperty.call(servers, s.name)) continue
    servers[s.name] = {
      url: s.url,
      headers: includeSecret ? { ...s.headers } : maskHeaders(s.headers)
    }
  }
  return `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`
}

/**
 * 标准 mcpServers 对象 → 本系统记录
 * @param {object} raw     已 JSON.parse 的对象（也接受直接传 mcpServers 内层映射）
 * @param {object} options existing 现有列表（用于重名策略）、conflict: 'rename'|'overwrite'|'skip'
 * @returns {{servers:object[], merged:object[], skipped:Array<{name,reason}>, renamed:Array<{from,to}>, error:string}}
 */
export function fromImportJson(raw, { existing = [], conflict = 'rename' } = {}) {
  const root = raw && typeof raw === 'object' ? raw : null
  if (!root) return { servers: [], merged: [], skipped: [], renamed: [], error: '文件内容不是合法的 JSON 对象' }
  const map = root.mcpServers && typeof root.mcpServers === 'object' && !Array.isArray(root.mcpServers)
    ? root.mcpServers
    : root
  const names = Object.keys(map)
  if (!names.length) return { servers: [], merged: [], skipped: [], renamed: [], error: '未找到 mcpServers 配置项' }

  const skipped = []
  const renamed = []
  const now = Date.now()
  const base = (Array.isArray(existing) ? existing : []).map(normalizeServer).filter(Boolean)
  const byName = new Map(base.map((s) => [s.name, s]))
  const imported = []

  for (const name of names) {
    const item = map[name]
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped.push({ name, reason: '配置项不是对象' })
      continue
    }
    // 决策 5：浏览器无法拉起本地进程，stdio 型（command/args）一律跳过
    if (!str(item.url).trim() && (item.command || item.args)) {
      skipped.push({ name, reason: '本系统只支持 remote（url + headers）型服务，stdio 本地进程无法在浏览器中运行' })
      continue
    }
    const url = normalizeMcpUrl(item.url)
    if (!url) {
      skipped.push({ name, reason: '缺少 url 字段' })
      continue
    }
    const headers = {}
    const dropped = []
    const srcHeaders = item.headers && typeof item.headers === 'object' && !Array.isArray(item.headers) ? item.headers : {}
    for (const [k, v] of Object.entries(srcHeaders)) {
      const key = str(k).trim()
      if (!key) continue
      const value = str(v)
      if (isMaskedValue(value)) {
        dropped.push(key)
        continue
      }
      headers[key] = value
    }
    if (dropped.length) {
      skipped.push({ name, reason: `已丢弃脱敏残值请求头（含 ****）：${dropped.join('、')}，请导入后重新填写` })
    }
    const same = byName.get(str(name).trim())
    let finalName = str(name).trim()
    if (same) {
      if (conflict === 'skip') {
        skipped.push({ name: finalName, reason: '已存在同名服务，按策略跳过' })
        continue
      }
      if (conflict === 'overwrite') {
        // 保留原 id 与已缓存的工具清单，其余字段替换
        const merged = normalizeServer({
          ...same,
          url,
          headers,
          headersText: serializeHeaders(headers),
          builtin: false
        })
        if (merged) {
          merged.updatedAt = now
          imported.push(merged)
        }
        continue
      }
      // 默认 rename：加后缀避免静默覆盖用户已有配置
      let i = 1
      let cand = `${finalName}（导入）`
      while (byName.has(cand) || imported.some((s) => s.name === cand)) {
        i += 1
        cand = `${finalName}（导入${i}）`
      }
      renamed.push({ from: finalName, to: cand })
      finalName = cand
    }
    const server = normalizeServer({
      id: newId('mcp'),
      name: finalName,
      url,
      headers,
      headersText: serializeHeaders(headers),
      builtin: false,
      enabled: true
    })
    if (!server) {
      skipped.push({ name, reason: '名称或地址不合法' })
      continue
    }
    server.createdAt = now
    server.updatedAt = now
    imported.push(server)
  }

  // overwrite 命中的记录要落回原位置，其余追加到末尾
  let merged = base
  for (const s of imported) {
    const at = merged.findIndex((x) => x.id === s.id)
    merged = at >= 0 ? merged.map((x, i) => (i === at ? s : x)) : [...merged, s]
  }
  const error = imported.length ? '' : '没有可导入的服务配置'
  return { servers: imported, merged, skipped, renamed, error }
}

/** 启用中的服务（供聊天侧栏与工具面板筛选） */
export function listEnabled(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && s.enabled !== false)
}

/** 允许在会话中自主调用的工具（P4b 注入 messages 前的来源） */
export function collectChatTools(list) {
  const out = []
  for (const s of listEnabled(list)) {
    if (!s.allowInChat) continue
    for (const t of s.tools || []) {
      out.push({ serverId: s.id, serverName: s.name, tool: t, server: s })
    }
  }
  return out
}
