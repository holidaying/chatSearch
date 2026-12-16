/**
 * 警情核查任务 API —— 任务 CRUD + 结果文件上传/下载直链（agent-server）
 *
 * 契约：
 *   GET    /alarm-check/tasks              → { tasks: [...] }        列表（不含大字段）
 *   POST   /alarm-check/tasks              → { task }                新建 { name, config }
 *   PATCH  /alarm-check/tasks/:id          → { task }                更新（改名/改配置/回写进度状态）
 *   DELETE /alarm-check/tasks/:id          → { ok: true }            删除
 *   PUT    /alarm-check/tasks/:id/result   → { ok, resultUrl }       执行完成上传结果（base64 + 结果行 JSON）
 *   GET    /alarm-check/tasks/:id/result   → Excel 字节流            下载直链（支持 ?token= 免头鉴权）
 *
 * 执行在浏览器内完成（MCP 拉警情 → Dify 分片核查），本模块只负责任务元数据与结果文件存取。
 * 全部请求失败均返回 { ok:false, error }，不 throw，不影响页面主流程。
 */

import { DEFAULT_API_ROOT, authHeaders } from './chat'

function buildUrl(path, params) {
  const url = new URL(`${DEFAULT_API_ROOT}${path}`, window.location.origin)
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))
  return url.toString()
}

async function req(method, path, { body, signal } = {}) {
  try {
    const resp = await fetch(buildUrl(path), {
      method,
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal
    })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok) {
      return { ok: false, error: `警情核查任务接口返回 HTTP ${resp.status}：${String(text || '').slice(0, 200)}`, raw: payload }
    }
    return { ok: true, raw: payload }
  } catch (e) {
    return { ok: false, error: e?.message || String(e), raw: null }
  }
}

/** GET 任务列表 → { ok, tasks } */
export async function requestListAlarmTasks({ signal } = {}) {
  const res = await req('GET', '/alarm-check/tasks', { signal })
  if (!res.ok) return res
  const tasks = res.raw && Array.isArray(res.raw.tasks) ? res.raw.tasks : []
  return { ok: true, tasks }
}

/** GET 任务详情（含结果行 JSON）→ { ok, task } */
export async function requestGetAlarmTask({ taskId, signal } = {}) {
  if (!taskId) return { ok: false, error: '缺少任务 ID' }
  const res = await req('GET', `/alarm-check/tasks/${encodeURIComponent(taskId)}`, { signal })
  if (!res.ok) return res
  return { ok: true, task: (res.raw && res.raw.task) || null }
}

/** POST 新建任务 { name, config } → { ok, task } */
export async function requestCreateAlarmTask({ name, config, signal } = {}) {
  const res = await req('POST', '/alarm-check/tasks', { body: { name, config }, signal })
  if (!res.ok) return res
  return { ok: true, task: (res.raw && res.raw.task) || null }
}

/** PATCH 更新任务 → { ok, task }；fields 仅传需要改的字段 */
export async function requestUpdateAlarmTask({ taskId, fields, signal } = {}) {
  if (!taskId) return { ok: false, error: '缺少任务 ID' }
  const res = await req('PATCH', `/alarm-check/tasks/${encodeURIComponent(taskId)}`, { body: fields, signal })
  if (!res.ok) return res
  return { ok: true, task: (res.raw && res.raw.task) || null }
}

/** DELETE 删除任务 → { ok } */
export async function requestDeleteAlarmTask({ taskId, signal } = {}) {
  if (!taskId) return { ok: false, error: '缺少任务 ID' }
  const res = await req('DELETE', `/alarm-check/tasks/${encodeURIComponent(taskId)}`, { signal })
  return res.ok ? { ok: true } : res
}

/**
 * PUT 上传执行结果 → { ok, resultUrl }
 * @param {{ taskId, fileName, dataBase64, illegalCount?, resultRows? }} args
 */
export async function requestUploadAlarmResult({ taskId, fileName, dataBase64, illegalCount, resultRows, signal } = {}) {
  if (!taskId) return { ok: false, error: '缺少任务 ID' }
  const res = await req('PUT', `/alarm-check/tasks/${encodeURIComponent(taskId)}/result`, {
    body: { fileName, dataBase64, illegalCount, resultRows },
    signal
  })
  if (!res.ok) return res
  return { ok: true, resultUrl: (res.raw && res.raw.resultUrl) || '' }
}

/** 结果下载直链：带 token 免请求头（供 <a href> 直接打开；仅当前登录用户有效） */
export function alarmTaskResultUrl(task) {
  if (!task || !task.hasResult) return ''
  let token = ''
  try { token = localStorage.getItem('Admin-Token') || '' } catch (e) { token = '' }
  const url = new URL(buildUrl(`/alarm-check/tasks/${encodeURIComponent(task.id)}/result`), window.location.origin)
  if (token) url.searchParams.set('token', token)
  return url.toString()
}
