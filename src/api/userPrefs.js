/**
 * 用户个性化偏好 API —— 主题 / 界面设置按登录账号入库（agent-server）
 *
 * 契约：
 *   GET  /agent-api/user-prefs  → { prefs: {...} }   无记录 → { prefs: {} }
 *   PUT  /agent-api/user-prefs  → { ok: true }       body 任意 JSON 整包快照
 *
 * prefs 当前字段（前端定义，服务端透明存取）：
 *   themeMode    'light' | 'dark' | 'system'
 *   chatSettings 聊天界面设置（DEFAULT_SETTINGS 整包）
 *
 * 全部请求失败均返回 { ok:false, error }，不 throw，不影响主流程。
 */

import { DEFAULT_API_ROOT, authHeaders } from './chat.js'

/** GET /user-prefs → { ok, prefs } */
export async function requestGetUserPrefs({ signal } = {}) {
  try {
    const resp = await fetch(`${DEFAULT_API_ROOT}/user-prefs`, { method: 'GET', signal, headers: { ...authHeaders() } })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok) return { ok: false, error: `读取偏好返回 HTTP ${resp.status}`, raw: payload }
    return { ok: true, prefs: (payload && typeof payload.prefs === 'object' && payload.prefs) || {} }
  } catch (e) {
    return { ok: false, error: e?.message || String(e) }
  }
}

/** PUT /user-prefs（整包覆盖）→ { ok } */
export async function requestSaveUserPrefs(prefs, { signal } = {}) {
  try {
    const resp = await fetch(`${DEFAULT_API_ROOT}/user-prefs`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(prefs && typeof prefs === 'object' ? prefs : {}),
      signal
    })
    if (!resp.ok) return { ok: false, error: `保存偏好返回 HTTP ${resp.status}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e?.message || String(e) }
  }
}

/** 已登录（有 Admin-Token）才同步偏好；未登录时静默跳过 */
export function hasAuthForPrefs() {
  try { return !!localStorage.getItem('Admin-Token') } catch (e) { return false }
}
