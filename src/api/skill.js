/**
 * 中枢技能列表（只读）
 *
 * 数据来源：znt-dashboard-server `GET /api/skill/list`
 * dev 走 vite 代理：/hub-api/skill/list → {hub}/api/skill/list
 * 鉴权与业务智能体一致，复用 localStorage 的 Admin-Token。
 */
import { DEFAULT_HUB_API_URL } from './agent'
import { getHubLoginHint, getHubToken } from './hub'

const STATUS_META = {
  0: { label: '待发布', tone: 'gray' },
  1: { label: '已发布', tone: 'green' },
  2: { label: '审核中', tone: 'amber' }
}

function hubAuthHeaders() {
  let token = ''
  try { token = localStorage.getItem('Admin-Token') || '' } catch (e) { token = '' }
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function extractList(payload) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  if (Array.isArray(payload.list)) return payload.list
  if (payload.data && Array.isArray(payload.data.list)) return payload.data.list
  if (Array.isArray(payload.data)) return payload.data
  return []
}

function extractTotal(payload) {
  if (!payload || typeof payload !== 'object') return 0
  const n = Number(payload.total ?? (payload.data && payload.data.total) ?? 0)
  return Number.isFinite(n) ? n : 0
}

function fmtTime(v) {
  if (!v) return ''
  const s = String(v)
  return s.replace('T', ' ').slice(0, 16)
}

function normalizeSkill(raw) {
  const tags = Array.isArray(raw.tagNames) && raw.tagNames.length ? raw.tagNames : (Array.isArray(raw.tags) ? raw.tags : [])
  const status = Number(raw.status)
  const meta = STATUS_META[status] || { label: `状态 ${raw.status ?? '未知'}`, tone: 'gray' }
  return {
    id: raw.id ?? raw.skillId ?? raw.name,
    skillId: String(raw.skillId || raw.name || ''),
    name: String(raw.name || raw.skillId || '未命名技能'),
    description: String(raw.description || '').trim(),
    version: String(raw.version || ''),
    status,
    statusLabel: meta.label,
    statusTone: meta.tone,
    category: Number(raw.category ?? 0),
    tags: tags.map(String),
    ownerName: String(raw.ownerName || raw.createBy || ''),
    publishTime: fmtTime(raw.publishTime),
    updateTime: fmtTime(raw.updateTime)
  }
}

/**
 * 拉取中枢技能列表。返回 { ok, skills, total, error }，不抛异常。
 */
export async function requestHubSkills({ apiUrl: base, keyword = '', pageSize = 100, signal } = {}) {
  const root = String(base || DEFAULT_HUB_API_URL).replace(/\/+$/, '')
  const query = `?keyword=${encodeURIComponent(keyword)}&pageNum=1&pageSize=${Number(pageSize) || 100}`
  let resp
  try {
    resp = await fetch(`${root}/skill/list${query}`, { method: 'GET', headers: hubAuthHeaders(), signal })
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, error: '请求已取消', aborted: true }
    return { ok: false, error: `技能列表请求失败：${e?.message || e}` }
  }
  const text = await resp.text()
  let payload = null
  try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }

  if (resp.status === 401 || resp.status === 403) {
    const hint = getHubLoginHint()
    const tail = getHubToken()
      ? (resp.status === 403 ? '当前中枢账号没有技能管理权限' : '中枢登录态已失效，请重新登录')
      : (hint ? `中枢登录未成功：${hint}` : '浏览器中没有中枢登录态，请重新登录')
    return { ok: false, error: `读取技能列表被拒（HTTP ${resp.status}）：${tail}` }
  }
  if (!resp.ok) {
    return { ok: false, error: `技能列表接口返回 HTTP ${resp.status}：${text.slice(0, 200)}` }
  }
  if (payload && typeof payload === 'object' && 'code' in payload && payload.code !== 0 && payload.code !== 200) {
    return { ok: false, error: `中枢返回：${payload.message || '未知错误'}` }
  }
  const rows = extractList(payload)
  return {
    ok: true,
    skills: rows.map(normalizeSkill),
    total: extractTotal(payload) || rows.length,
    raw: payload
  }
}

export { STATUS_META }
