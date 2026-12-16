/**
 * 智能体扩展数据接口 —— 通用智能体快照 / 业务智能体 Dify 绑定扩展
 *
 * 与 api/chat.js 的 model-configs 同一口径：
 *   后端为真源（受 agent-server 的 chat.persistence.enabled 开关控制），
 *   前端 IndexedDB 仅作回落缓存；开关关闭时后端返回 null 快照，前端走本地。
 *
 *   GET/PUT /agent-api/agent-configs  → { agents: [...] | null } / { ok, count }
 *   GET/PUT /agent-api/agent-binds    → { binds: {...} | null }  / { ok, count }
 */
import { authHeaders } from './chat'

const ROOT = '/agent-api'

async function getSnapshot(path) {
  try {
    const resp = await fetch(`${ROOT}/${path}`, { method: 'GET', headers: authHeaders() })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok || !payload) return { ok: false, error: `HTTP ${resp.status}`, raw: payload }
    return { ok: true, raw: payload }
  } catch (e) {
    return { ok: false, error: String(e?.message || e) }
  }
}

async function putSnapshot(path, field, payload) {
  try {
    const resp = await fetch(`${ROOT}/${path}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ [field]: payload })
    })
    const text = await resp.text()
    let body = null
    try { body = text ? JSON.parse(text) : null } catch (e) { body = null }
    if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}：${String(text || '').slice(0, 200)}` }
    return { ok: true, raw: body }
  } catch (e) {
    return { ok: false, error: String(e?.message || e) }
  }
}

/** 通用智能体快照：res.agents 为 null = 后端未存过（或落盘关闭） */
export async function requestGetAgentConfigs() {
  const res = await getSnapshot('agent-configs')
  if (!res.ok) return res
  const agents = res.raw.agents
  return { ok: true, agents: Array.isArray(agents) ? agents : null, raw: res.raw }
}

export async function requestSaveAgentConfigs(list) {
  return putSnapshot('agent-configs', 'agents', Array.isArray(list) ? list : [])
}

/** 业务智能体 Dify 绑定扩展：res.binds 为 null = 后端未存过（或落盘关闭） */
export async function requestGetAgentBinds() {
  const res = await getSnapshot('agent-binds')
  if (!res.ok) return res
  const binds = res.raw.binds
  return { ok: true, binds: binds && typeof binds === 'object' && !Array.isArray(binds) ? binds : null, raw: res.raw }
}

export async function requestSaveAgentBinds(map) {
  return putSnapshot('agent-binds', 'binds', map && typeof map === 'object' ? map : {})
}

/**
 * 语音转写（内网录音路线）：POST /agent-api/asr/transcribe（multipart audio）
 * → { ok, text } 或 { ok:false, error }
 */
export async function requestAsrTranscribe(blob) {
  try {
    const fd = new FormData()
    const ext = /mp4/.test(blob.type) ? 'mp4' : 'webm'
    fd.append('audio', blob, `voice.${ext}`)
    const resp = await fetch(`${ROOT}/asr/transcribe`, { method: 'POST', headers: authHeaders(), body: fd })
    const text = await resp.text()
    let payload = null
    try { payload = text ? JSON.parse(text) : null } catch (e) { payload = null }
    if (!resp.ok || !payload) return { ok: false, error: `HTTP ${resp.status}：${String(text || '').slice(0, 200)}` }
    if (!payload.ok) return { ok: false, error: payload.error || '语音识别失败' }
    return { ok: true, text: String(payload.text || '') }
  } catch (e) {
    return { ok: false, error: `语音识别请求失败：${e?.message || e}` }
  }
}
