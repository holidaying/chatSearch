/**
 * 报告模板存储层（IndexedDB：chat:reportTemplates）
 *
 * 用途：Dify 工作流 / 智能体返回的原始结果往往是一坨 JSON 或长文本，
 * 需要按固定口径重写成「日报 / 研判报告 / 要素清单」等格式。
 * 这里的模板就是一份可复用的「整理规则」：一条模板可以关联多条业务智能体，
 * 智能体上没有单独配置整理规则时，就套用它。
 *
 * 数据形态：[Template]
 *   Template = { id, name, prompt, modelId, agentIds, enabled, updatedAt }
 *   modelId 为空 = 不指定模型，留给智能体自己的绑定 / 首个可用非 Dify 模型兜底。
 */
import { reactive } from 'vue'
import { idbGet, idbSet } from './idb'
import { CHAT_KEYS } from './chatStore'
import { DEFAULT_SUMMARY_PROMPT } from './hubBindStore'

const str = (v, d = '') => (v === undefined || v === null ? d : String(v))

export const templateState = reactive({
  /** 是否已从 IndexedDB 读入 */
  loaded: false,
  list: []
})

function newId() {
  return `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
}

/** 单条模板规范化：名称必填，规则留空用默认整理规则 */
function normalizeTemplate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const name = str(raw.name).trim()
  if (!name) return null
  const agentIds = Array.isArray(raw.agentIds)
    ? [...new Set(raw.agentIds.map((x) => str(x).trim()).filter(Boolean))]
    : []
  return {
    id: str(raw.id).trim() || newId(),
    name,
    desc: str(raw.desc).trim(),
    prompt: str(raw.prompt).trim() || DEFAULT_SUMMARY_PROMPT,
    modelId: str(raw.modelId).trim(),
    agentIds,
    enabled: raw.enabled !== false,
    updatedAt: Number(raw.updatedAt) || Date.now()
  }
}

async function persist() {
  await idbSet(CHAT_KEYS.reportTemplates, templateState.list.map((t) => ({ ...t })))
}

let boot = null

/** 惰性引导：首次调用读一次库，之后复用同一 Promise */
export function ensureTemplatesLoaded() {
  if (!boot) {
    boot = (async () => {
      const saved = await idbGet(CHAT_KEYS.reportTemplates)
      const list = Array.isArray(saved) ? saved.map(normalizeTemplate).filter(Boolean) : []
      templateState.list.splice(0, templateState.list.length, ...list)
      templateState.loaded = true
    })().catch(() => { templateState.loaded = true })
  }
  return boot
}

export function templateOf(id) {
  const key = str(id).trim()
  return key ? templateState.list.find((t) => t.id === key) || null : null
}

/** 该智能体关联的模板（按绑定顺序取第一条启用的） */
export function templateForAgent(agentId) {
  const key = str(agentId).trim()
  if (!key) return null
  return templateState.list.find((t) => t.enabled && t.agentIds.includes(key)) || null
}

export async function createTemplate(patch = {}) {
  await ensureTemplatesLoaded()
  const t = normalizeTemplate({ ...patch, id: newId(), updatedAt: Date.now() })
  if (!t) return { ok: false, error: '模板名称不能为空' }
  templateState.list.unshift(t)
  await persist()
  return { ok: true, template: t }
}

export async function updateTemplate(id, patch = {}) {
  await ensureTemplatesLoaded()
  const idx = templateState.list.findIndex((t) => t.id === id)
  if (idx < 0) return { ok: false, error: '模板不存在' }
  const t = normalizeTemplate({ ...templateState.list[idx], ...patch, id, updatedAt: Date.now() })
  if (!t) return { ok: false, error: '模板名称不能为空' }
  templateState.list.splice(idx, 1, t)
  await persist()
  return { ok: true, template: t }
}

export async function removeTemplate(id) {
  await ensureTemplatesLoaded()
  const idx = templateState.list.findIndex((t) => t.id === id)
  if (idx < 0) return { ok: false, error: '模板不存在' }
  const [gone] = templateState.list.splice(idx, 1)
  await persist()
  return { ok: true, template: gone }
}

/** 智能体侧的反查：某条智能体是否被模板引用（用于卡片角标 / 绑定弹窗提示） */
export function templateNameOfAgent(agentId) {
  const t = templateForAgent(agentId)
  return t ? t.name : ''
}
