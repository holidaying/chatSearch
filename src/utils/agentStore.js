/**
 * 通用智能体的本地存储层（IndexedDB）
 *
 * 范式与 utils/modelStore.js 完全一致：
 *   · 单 key 存整张列表（chat:agents），写操作返回新数组，由 composable 负责落库
 *   · normalizeXxx 非法返回 null；validateXxx 返回错误文案，空串代表通过
 *   · ⚠️ 严禁调用 idbClear()，会连带清空会话 / 消息 / 模型
 *
 * ── 数据模型：一份列表推导四种状态 ──────────────────────────
 * 不做软删、不维护第二份「已删除出厂项」表，四态全部由 FACTORY_IDS 与本列表的差集推导：
 *   出厂未改 = id ∈ FACTORY_IDS 且内容与出厂定义一致
 *   出厂已改 = id ∈ FACTORY_IDS 且 dirty
 *   出厂被删 = id ∈ FACTORY_IDS 且不在列表中（可「恢复默认」找回）
 *   本地自建 = id ∉ FACTORY_IDS
 * 这样「恢复默认」只是把某条记录替换/补回出厂定义，逻辑最短。
 * ──────────────────────────────────────────────────────────
 */
import { idbGet, idbSet, idbDel } from './idb'
import { CHAT_KEYS, newId } from './chatStore'
import { requestGetAgentConfigs, requestSaveAgentConfigs } from '@/api/agentExt'
import { APP_TYPES, FACTORY_IDS, factoryAgents, normalizeAgent, resolveIcon } from '@/api/agent'

const str = (v, d = '') => (v === undefined || v === null ? d : String(v))

/** 参与「是否与出厂一致」比较的字段（排除 order / 派生字段） */
function canonical(agent) {
  const rt = agent.runtime || {}
  return JSON.stringify({
    n: str(agent.name),
    d: str(agent.description),
    i: str(agent.icon),
    c: str(agent.category),
    t: (agent.tags || []).map(String),
    p: str(agent.systemPrompt),
    q: (agent.presetQuestions || []).map(String),
    v: [!!agent.capabilities?.thinking, !!agent.capabilities?.vision, !!agent.enabled],
    // Dify 接入方式（引用的模型条目 / 内联地址与密钥）同样属于「改过出厂定义」
    m: str(agent.difyModelId),
    r: [str(rt.kind), str(rt.apiBaseUrl), str(rt.apiKey), str(rt.appType)].join('|')
  })
}

const factoryMap = () => {
  const m = new Map()
  factoryAgents().forEach((a) => m.set(String(a.id), a))
  return m
}

/**
 * 规范化一条本地智能体
 * source 固定为 'builtin'：本地存储的都属「通用智能体」分组，不与中枢下发混淆；
 * builtin / dirty 一律由出厂 ID 清单推导，不信存储里的历史值。
 */
export function normalizeLocalAgent(raw) {
  const base = normalizeAgent(raw, { category: '通用' })
  if (!base) return null
  const factory = FACTORY_IDS.includes(base.id) ? factoryMap().get(base.id) : null
  return {
    ...base,
    icon: resolveIcon(base.icon),
    source: 'builtin',
    builtin: !!factory,
    editable: true,
    dirty: factory ? canonical(base) !== canonical(factory) : false,
    order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 100
  }
}

/** 出厂列表（带派生字段），首启动种子与「恢复默认」都取这份 */
export function factoryList() {
  return factoryAgents().map((a) => normalizeLocalAgent(a)).filter(Boolean)
}

/** 已被删除的出厂智能体 ID */
export function removedFactoryIds(list) {
  const ids = new Set((Array.isArray(list) ? list : []).map((a) => String(a.id)))
  return FACTORY_IDS.filter((id) => !ids.has(id))
}

/** 列表里最大的 order + 1，新智能体排到末尾 */
export function nextAgentOrder(list) {
  const orders = (Array.isArray(list) ? list : []).map((a) => Number(a.order)).filter(Number.isFinite)
  return orders.length ? Math.max(...orders) + 1 : 1
}

// ============ 读写 ============

let cache = null
let pending = null

/**
 * 读取智能体列表 —— 后端 agent-server 为真源（agent-configs 快照），IndexedDB 仅作回落缓存：
 *   ① 后端有快照（agents 非 null）→ 用后端
 *   ② 后端未存过（null）→ 读 IndexedDB 迁移上送；都没有 → 出厂种子播种
 *   ③ 后端请求失败 → 回落 IndexedDB，行为与旧版本地模式一致
 * ⚠️ 首启动判定必须区分「未存过(null)」与「用户删空([])」——
 *    否则用户把出厂项删空后，下次进来又会被重新塞回来，删除等于没生效。
 */
export async function loadAgents(force = false) {
  if (!force && cache) return cache
  if (!force && pending) return pending
  pending = (async () => {
    try {
      const res = await requestGetAgentConfigs()
      if (res.ok && Array.isArray(res.agents)) {
        cache = res.agents.map(normalizeLocalAgent).filter(Boolean)
        await persistLocal(cache)
        return cache
      }
      // 后端未存过（null）：IndexedDB 有历史数据则迁移上送，否则出厂种子播种
      const saved = await idbGet(CHAT_KEYS.agents)
      const list = Array.isArray(saved)
        ? saved.map(normalizeLocalAgent).filter(Boolean)
        : factoryList()
      cache = list
      if (res.ok) await requestSaveAgentConfigs(list).catch(() => {})
      if (!Array.isArray(saved)) await persistLocal(list)
      return cache
    } catch (e) {
      console.warn('[agentStore] 读取智能体失败（后端不可用，回落本地）:', e)
      try {
        const saved = await idbGet(CHAT_KEYS.agents)
        cache = Array.isArray(saved) ? saved.map(normalizeLocalAgent).filter(Boolean) : factoryList()
      } catch (e2) {
        cache = factoryList()
      }
      return cache
    } finally {
      pending = null
    }
  })()
  return pending
}

export async function saveAgents(list) {
  const arr = (Array.isArray(list) ? list : []).map(normalizeLocalAgent).filter(Boolean)
  cache = arr
  await persistLocal(arr)
  const res = await requestSaveAgentConfigs(arr).catch(() => ({ ok: false }))
  if (!res.ok) console.warn('[agentStore] 智能体快照上送失败（本地已保存）:', res.error)
  return arr
}

/** IndexedDB 回落缓存写入（失败不阻塞主流程） */
async function persistLocal(list) {
  try {
    await idbSet(CHAT_KEYS.agents, list)
  } catch (e) {
    console.warn('[agentStore] 本地缓存写入失败:', e)
  }
}

/** 恢复出厂：清掉本地缓存并重新播种（后端快照随 saveAgents 全量覆盖） */
export async function resetAgents() {
  await idbDel(CHAT_KEYS.agents)
  cache = null
  return factoryList()
}

// ============ 增删改查（纯函数，返回新数组） ============

export function createAgent(list, form) {
  const agent = normalizeLocalAgent({
    ...form,
    id: form.id || newId('agent'),
    source: 'builtin',
    order: Number.isFinite(Number(form.order)) ? Number(form.order) : nextAgentOrder(list)
  })
  if (!agent) return { list, agent: null }
  return { list: [...(Array.isArray(list) ? list : []), agent], agent }
}

/** 编辑：忽略 patch.id，避免表单把主键改掉导致与 FACTORY_IDS 失联 */
export function updateAgent(list, id, patch) {
  const key = String(id)
  let hit = null
  const next = (Array.isArray(list) ? list : []).map((a) => {
    if (String(a.id) !== key) return a
    hit = normalizeLocalAgent({ ...a, ...patch, id: a.id })
    return hit
  })
  return { list: next, agent: hit }
}

export function dropAgent(list, id) {
  const key = String(id)
  return (Array.isArray(list) ? list : []).filter((a) => String(a.id) !== key)
}

/** 恢复单个出厂智能体（被删则补回，被改则覆盖） */
export function restoreFactoryOne(list, id) {
  const key = String(id)
  const factory = factoryMap().get(key)
  if (!factory) return { list, agent: null, error: '该智能体不是出厂项，无法恢复默认' }
  const back = normalizeLocalAgent(factory)
  const exists = (Array.isArray(list) ? list : []).some((a) => String(a.id) === key)
  const next = exists
    ? list.map((a) => (String(a.id) === key ? back : a))
    : [...(Array.isArray(list) ? list : []), back].sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
  return { list: next, agent: back, error: '' }
}

/** 全部恢复默认：出厂项一律重置为原始定义，本地自建的保留 */
export function restoreAllFactory(list) {
  const keep = (Array.isArray(list) ? list : []).filter((a) => !FACTORY_IDS.includes(String(a.id)))
  const back = factoryList()
  return [...back, ...keep].sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
}

// ============ 表单校验 ============

export const AGENT_LIMITS = { name: 20, description: 120, preset: 5, tags: 8 }

/**
 * @returns {string} 错误文案，空串代表通过
 */
export function validateAgent(form) {
  const name = str(form?.name).trim()
  if (!name) return '请填写智能体名称'
  if (name.length > AGENT_LIMITS.name) return `名称不能超过 ${AGENT_LIMITS.name} 个字`
  const prompt = str(form?.systemPrompt).trim()
  if (!prompt) return '请填写提示词（System Prompt），它是大模型的行为约束'
  if (prompt.length < 10) return '提示词太短，建议写清楚角色、输出格式与约束'
  if (str(form?.description).trim().length > AGENT_LIMITS.description)
    return `简介不能超过 ${AGENT_LIMITS.description} 个字`
  const preset = (Array.isArray(form?.presetQuestions) ? form.presetQuestions : []).filter((q) => str(q).trim())
  if (preset.length > AGENT_LIMITS.preset) return `预设问题最多 ${AGENT_LIMITS.preset} 条`
  const tags = (Array.isArray(form?.tags) ? form.tags : []).filter((t) => str(t).trim())
  if (tags.length > AGENT_LIMITS.tags) return `标签最多 ${AGENT_LIMITS.tags} 个`
  return ''
}

/** 表单 → 实体补丁（把文本框里的逗号串 / 多行串切成数组） */
export function formToPatch(form) {
  const toArr = (v, sep) => (Array.isArray(v)
    ? v.map((x) => str(x).trim()).filter(Boolean)
    : str(v).split(sep).map((x) => x.trim()).filter(Boolean))
  // Dify 接入三态：
  //   model  → 只记 difyModelId，appKey 的真源留在「设置大模型」那条条目里（单一真源）
  //   inline → 写进 config，走中枢 agent_info.config 同一条解析与持久化路径
  //   其它   → 两个字段都清空，回落到「设置大模型」里当前选中的模型
  const difyMode = str(form.difyMode)
  const inlineBase = str(form.difyBaseUrl).trim().replace(/\/+$/, '')
  const inlineKey = str(form.difyAppKey).trim()
  const inlineAppType = str(form.difyAppType).trim().toLowerCase()
  return {
    name: str(form.name).trim(),
    description: str(form.description).trim(),
    category: str(form.category).trim() || '通用',
    icon: resolveIcon(form.icon),
    tags: [...new Set(toArr(form.tags, /[,，]/))].slice(0, AGENT_LIMITS.tags),
    systemPrompt: str(form.systemPrompt).trim(),
    presetQuestions: toArr(form.presetQuestions, /\n/).slice(0, AGENT_LIMITS.preset),
    capabilities: {
      thinking: !!form.capabilities?.thinking,
      vision: !!form.capabilities?.vision
    },
    enabled: form.enabled !== false,
    difyModelId: difyMode === 'model' ? str(form.difyModelId).trim() : '',
    config: difyMode === 'inline' && inlineBase && inlineKey
      ? {
        kind: 'dify',
        appType: APP_TYPES.includes(inlineAppType) ? inlineAppType : 'chat',
        apiBaseUrl: inlineBase,
        apiKey: inlineKey,
        inputs: {},
        declare: []
      }
      : ''
  }
}

/** 实体 → 表单初值（icon 存的是 svg，回填时保留原文，下拉框按 svg 反查键名） */
export function agentToForm(agent) {
  const a = agent || {}
  const rt = a.runtime && a.runtime.kind === 'dify' ? a.runtime : null
  return {
    id: str(a.id),
    name: str(a.name),
    description: str(a.description),
    category: str(a.category, '通用'),
    icon: str(a.icon),
    tags: (a.tags || []).join('，'),
    systemPrompt: str(a.systemPrompt),
    presetQuestions: (a.presetQuestions || []).join('\n'),
    capabilities: { thinking: !!a.capabilities?.thinking, vision: !!a.capabilities?.vision },
    enabled: a.enabled !== false,
    // Dify 接入：内联 runtime 优先于引用（与 resolveAgentRuntime 的优先级一致）
    difyMode: rt ? 'inline' : (str(a.difyModelId).trim() ? 'model' : ''),
    difyModelId: str(a.difyModelId),
    difyBaseUrl: rt ? str(rt.apiBaseUrl) : '',
    difyAppKey: rt ? str(rt.apiKey) : '',
    difyAppType: rt ? str(rt.appType, 'chat') : 'chat'
  }
}
