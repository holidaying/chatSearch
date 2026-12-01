/**
 * 中枢（znt-dashboard）登录态
 *
 * chatSearch 自身的登录是 mock 的，账号与中枢不互通，不产生中枢 token；而业务智能体
 * / 技能管理都要带 `Authorization: Bearer <Admin-Token>` 访问中枢接口。这里在登录时
 * 用固定的中枢账号换取 token 并落到 localStorage 的 Admin-Token 键上，
 * 与 agent.js 的 hubAuthHeaders() / skill.js 保持同一读取口径。
 *
 * 中枢接口约定（AuthController.login）：
 *   POST {hub}/auth/login   body { username: Base64, password: Base64 }
 *   返回 Result<LoginResponse>：{ code, message, data: { token, expiration } }
 *   账号/密码错误时 HTTP 200 + code 401
 * dev 走 vite 代理 /hub-api → {hubHost}/api，无 CORS 问题。
 */
import { DEFAULT_HUB_API_URL } from './agent'

const TOKEN_KEY = 'Admin-Token'
const HINT_KEY = 'hub-login-hint'

/**
 * 登录中枢用的固定账号（内网演示环境的中枢管理员）。
 * 传参调用 hubLogin(u, p) 可以覆盖；改密码只需要改这两行。
 * ⚠️ 明文写在源码里只适用于内网演示，正式环境应改为后端代理或让用户自行填写。
 */
export const HUB_DEFAULT_USERNAME = 'admin'
export const HUB_DEFAULT_PASSWORD = 'Hfxx@123456'

function toBase64(value) {
  const bytes = new TextEncoder().encode(String(value ?? ''))
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin)
}

export function getHubToken() {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch (e) { return '' }
}

export function setHubToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch (e) { /* 隐私模式下忽略 */ }
}

/**
 * 中枢登录失败原因（不阻塞 chatSearch 自身登录，供技能 / 智能体页面提示用）。
 */
export function setHubLoginHint(msg) {
  try {
    if (msg) sessionStorage.setItem(HINT_KEY, String(msg))
    else sessionStorage.removeItem(HINT_KEY)
  } catch (e) { /* ignore */ }
}

export function getHubLoginHint() {
  try { return sessionStorage.getItem(HINT_KEY) || '' } catch (e) { return '' }
}

/**
 * 换取中枢 token。缺省用 HUB_DEFAULT_USERNAME / HUB_DEFAULT_PASSWORD，
 * 也可显式传账号密码覆盖（例如中枢换账号时）。
 * 返回 { ok, token, error }，不抛异常。
 */
export async function hubLogin(username, password, { apiUrl: base, signal } = {}) {
  const user = String(username || HUB_DEFAULT_USERNAME)
  const pass = String(password || HUB_DEFAULT_PASSWORD)
  const root = String(base || DEFAULT_HUB_API_URL).replace(/\/+$/, '')
  const fail = (error) => {
    setHubLoginHint(error)
    return { ok: false, error }
  }
  let resp
  try {
    resp = await fetch(`${root}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: toBase64(user), password: toBase64(pass) }),
      signal
    })
  } catch (e) {
    if (e?.name === 'AbortError') return fail('登录请求已取消')
    return fail(`无法连接中枢服务：${e?.message || e}`)
  }

  const text = await resp.text()
  let payload = null
  try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }

  if (!resp.ok) return fail(`中枢登录接口返回 HTTP ${resp.status}`)
  const code = payload && typeof payload === 'object' ? Number(payload.code ?? 0) : 0
  const token = payload?.data?.token || payload?.token || ''
  if (code !== 0 && code !== 200) return fail(payload?.message || `中枢登录失败（code=${code}）`)
  if (!token) return fail('中枢未返回 token')
  setHubToken(token)
  setHubLoginHint('')
  return { ok: true, token, expiration: payload?.data?.expiration }
}

/** 退出时通知中枢作废 token 并清理本地登录态。 */
export async function hubLogout({ apiUrl: base } = {}) {
  const root = String(base || DEFAULT_HUB_API_URL).replace(/\/+$/, '')
  const token = getHubToken()
  setHubToken('')
  setHubLoginHint('')
  if (!token) return { ok: true }
  try {
    await fetch(`${root}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    })
  } catch (e) { /* 本地已清理，远端失败可忽略 */ }
  return { ok: true }
}
