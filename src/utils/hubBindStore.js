/**
 * 中枢业务智能体的「Dify 绑定扩展」存储层 —— 后端 agent-server 真源（agent-binds 快照），IndexedDB 仅作回落缓存
 *
 * 为什么需要它：
 *   中枢「智能体管理」下发的业务智能体在本系统里是只读的（名称 / 提示词 / 标签都由中枢维护），
 *   而中枢自己的 AgentDialog 保存时会把 agent_info.config 整个覆盖成
 *   { chatUrl, requiredSkills, optionalSkills, concurrencyLimit }，
 *   既没有 Dify 入口，也会抹掉任何写在 config 里的 dify 键。
 *   所以业务智能体要接 Dify，只能在拉取后合并一层绑定覆盖（关联扩展），不回写中枢；
 *   扩展数据按用户存 agent-server（chat_agent_bind 表），跨设备生效，IndexedDB 兜底。
 *
 * 数据形态：{ [中枢智能体ID]: Bind }
 *   Bind = { mode: 'model' | 'inline', difyModelId, apiBaseUrl, apiKey, appType, updatedAt }
 *   mode 为空 / 记录不存在 = 不覆盖，完全沿用中枢下发的原值。
 *
 * ⚠️ 严禁调用 idbClear()，会连带清空会话 / 消息 / 模型 / 智能体。
 */
import { reactive } from 'vue'
import { idbGet, idbSet } from './idb'
import { CHAT_KEYS } from './chatStore'
import { APP_TYPES } from '@/api/agent'
import { requestGetAgentBinds, requestSaveAgentBinds } from '@/api/agentExt'

const str = (v, d = '') => (v === undefined || v === null ? d : String(v))

/**
 * 「结果整理」默认规则：工作流常返回原始 JSON，直接铺到聊天里没法看。
 * 用户可在绑定弹窗里改这段提示词，留空即用这份默认值。
 */
export const DEFAULT_SUMMARY_PROMPT = `你是情报分析助手。下面是一条工作流返回的原始结果（可能是 JSON 或大段文本），请按以下规则整理后输出：
1. 先用一句话给出结论；
2. 再按「基本信息 / 关联线索 / 时间地点 / 风险提示」分点列出关键字段，没有的项不要写；
3. 保留原始编号、数值与时间，不要编造、改写或推测事实；
4. 核心数据（编号、数值、时间、风险等级等）用 **加粗** 标注，关键结论或高风险项用 ==高亮== 标注（导出 Word 报告时会呈现为红色加粗）；
5. 除以上两种标记外保持中文纯文本，不要输出 JSON、字段名或代码块。`

/** 结果整理配置：{ enabled, modelId, prompt }；未启用返回 null */
function normalizePostProcess(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!raw.enabled) return null
  return {
    enabled: true,
    modelId: str(raw.modelId).trim(),
    prompt: str(raw.prompt).trim() || DEFAULT_SUMMARY_PROMPT
  }
}

export const bindState = reactive({
  /** 是否已从 IndexedDB 读入，避免未加载时把空表当成「无绑定」覆盖写回 */
  loaded: false,
  /** 中枢智能体 ID → 绑定记录 */
  map: {}
})

/** 单条绑定的规范化：非法值一律丢弃；只配了「结果整理」、没配 Dify 的记录同样保留 */
export function normalizeBind(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const m = str(raw.mode).trim().toLowerCase()
  const mode = (m === 'model' || m === 'inline') ? m : ''
  const postProcess = normalizePostProcess(raw.postProcess)
  if (!mode && !postProcess) return null
  const appType = str(raw.appType).trim().toLowerCase()
  return {
    mode,
    difyModelId: mode === 'model' ? str(raw.difyModelId).trim() : '',
    apiBaseUrl: mode === 'inline' ? str(raw.apiBaseUrl).trim().replace(/\/+$/, '') : '',
    apiKey: mode === 'inline' ? str(raw.apiKey).trim() : '',
    appType: APP_TYPES.includes(appType) ? appType : 'chat',
    postProcess,
    updatedAt: Number(raw.updatedAt) || Date.now()
  }
}

/** 读取全部绑定（幂等）：后端快照优先，未存过(null)时读 IndexedDB 迁移上送，请求失败回落本地 */
export async function loadBinds() {
  if (bindState.loaded) return bindState.map
  let map = null
  let backendFailed = false
  const res = await requestGetAgentBinds().catch(() => ({ ok: false }))
  if (res.ok && res.binds) {
    map = {}
    Object.keys(res.binds).forEach((id) => {
      const b = normalizeBind(res.binds[id])
      if (b && String(id).trim()) map[String(id).trim()] = b
    })
  } else {
    // 后端未存过(null) / 请求失败：回落 IndexedDB；后端可用且本地有数据时迁移上送
    if (!res.ok) backendFailed = true
    const saved = await idbGet(CHAT_KEYS.hubBinds)
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      map = {}
      Object.keys(saved).forEach((id) => {
        const b = normalizeBind(saved[id])
        if (b && String(id).trim()) map[String(id).trim()] = b
      })
      if (res.ok && Object.keys(map).length) {
        await requestSaveAgentBinds(map).catch(() => {})
      }
    } else if (res.ok) {
      map = {}
    }
  }
  if (map !== null || !backendFailed) {
    Object.keys(bindState.map).forEach((k) => delete bindState.map[k])
    Object.assign(bindState.map, map || {})
  }
  bindState.loaded = true
  await persist()
  return bindState.map
}

let boot = null

/**
 * 惰性引导：首次调用时读一次库，之后复用同一个 Promise。
 * 加载完成前按「无本地绑定」处理（即完全沿用中枢下发），落库后 bindState.map 是响应式的，
 * 角标与运行时解析会自动跟上。之所以放在调用点而不是模块顶层，是为了不在 import 阶段
 * 就打开 IndexedDB（/query 等页面未必会触发 initChat）。
 */
export function ensureBindsLoaded() {
  if (!boot) boot = loadBinds().catch(() => { bindState.loaded = true })
  return boot
}

let saving = null

function persist() {
  // 同一轮内的多次写入合并成一次落库；后端快照 + IndexedDB 回落缓存双写（缓存失败不阻塞）
  if (saving) return saving
  saving = Promise.resolve().then(async () => {
    saving = null
    const snapshot = { ...bindState.map }
    await idbSet(CHAT_KEYS.hubBinds, snapshot).catch(() => {})
    const res = await requestSaveAgentBinds(snapshot).catch((e) => ({ ok: false, error: String(e?.message || e) }))
    if (!res.ok) console.warn('[hubBindStore] 绑定扩展上送失败（本地已保存）:', res.error)
  })
  return saving
}

/** 取某条中枢智能体的本地绑定，无绑定返回 null */
export function bindOf(agentId) {
  const id = str(agentId).trim()
  return id ? bindState.map[id] || null : null
}

/**
 * 写入 / 覆盖绑定。patch 里 mode 非法或关键字段缺失时视为「清除绑定」，
 * 让调用方不必自己区分新增与取消。
 */
export function setBind(agentId, patch) {
  const id = str(agentId).trim()
  if (!id) return { ok: false, error: '缺少智能体 ID' }
  const b = normalizeBind({ ...(bindState.map[id] || {}), ...patch, updatedAt: Date.now() })
  if (!b) {
    if (bindState.map[id]) delete bindState.map[id]
    persist()
    return { ok: true, bind: null }
  }
  bindState.map[id] = b
  persist()
  return { ok: true, bind: b }
}

/** 删除绑定，恢复为「完全沿用中枢下发」 */
export function removeBind(agentId) {
  const id = str(agentId).trim()
  if (!id) return false
  const had = !!bindState.map[id]
  if (had) delete bindState.map[id]
  persist()
  return had
}

/** 该中枢智能体是否已被本地绑定为 Dify 运行时（用于卡片角标） */
export function isBound(agentId) {
  const b = bindOf(agentId)
  if (!b) return false
  return b.mode === 'inline' ? !!(b.apiBaseUrl && b.apiKey) : (b.mode === 'model' ? !!b.difyModelId : false)
}

/** 该智能体的「结果整理」配置（工作流返回后按规则重写），未配置返回 null */
export function postProcessOf(agentId) {
  const b = bindOf(agentId)
  return (b && b.postProcess) || null
}
