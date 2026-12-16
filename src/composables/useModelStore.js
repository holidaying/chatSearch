/**
 * 模型配置状态门面（模块级单例）
 *
 * 项目未使用 Pinia，沿用「模块作用域 reactive 单例 + 门面函数」的既有约定。
 * 被两处消费：
 *   AppHeader.vue 的「设置模型」面板 → 增删改查 / 测试连通
 *   useChatStore + ChatComposer     → 聊天框内选择模型并直连调用
 */
import { reactive, computed } from 'vue'
import { loadModels, saveModels, normalizeModel, validateModel } from '@/utils/modelStore'
import { loadSettings, saveSettings } from '@/utils/chatStore'
import { probeProvider } from '@/api/provider'

const state = reactive({
  loaded: false,
  loading: false,
  saving: false,
  error: '',
  list: [],
  /** 当前选用的模型 ID（下拉候选即全部已启用模型） */
  activeId: '',
  /** id → {ok, preview, error, elapsed}，用于「测试」按钮的行内反馈 */
  probes: {}
})

let loadPromise = null

export function useModelStore() {
  return {
    modelState: state,
    ensureModels,
    addModel,
    updateModel,
    removeModel,
    toggleModel,
    probeModel,
    setActiveModel,
    usableModels,
    currentModel,
    findModel,
    activeModel
  }
}

// ============ 派生 ============

/** 可在聊天框选择的模型（已启用；未填密钥的排在后面并标注） */
const usableModels = computed(() => state.list.filter((m) => m.enabled))

function findModel(id) {
  if (!id) return null
  return state.list.find((m) => m.id === id) || null
}

/** 当前生效的模型配置；未选或已停用则返回 null（回落到本地演示 / 后端网关） */
function activeModel(modelId) {
  const m = findModel(modelId)
  return m && m.enabled ? m : null
}

const currentModel = computed(() => activeModel(state.activeId))

// ============ 读写 ============

/** 幂等加载：多处 await 同一次过程 */
export function ensureModels() {
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    state.loading = true
    state.error = ''
    try {
      const [list, settings] = await Promise.all([loadModels(), loadSettings()])
      state.list = list
      // 恢复上次选用的模型；settings.modelId 指向已删除/停用的模型时回落到第一个可用模型
      const saved = String(settings.modelId || '')
      const fallback = list.find((m) => m.enabled && m.apiKey) || list.find((m) => m.enabled) || null
      if (saved && list.some((m) => m.id === saved && m.enabled)) {
        state.activeId = saved
      } else {
        state.activeId = fallback ? fallback.id : ''
        if (state.activeId) {
          try { await saveSettings({ modelId: state.activeId }) } catch (e) { /* 持久化失败不影响使用 */ }
        }
      }
    } catch (e) {
      console.warn('[useModelStore] 模型配置加载失败:', e)
      state.error = `模型配置加载失败：${e?.message || e}`
    } finally {
      state.loaded = true
      state.loading = false
    }
  })()
  return loadPromise
}

async function persist() {
  state.saving = true
  try {
    state.list = await saveModels(state.list)
  } finally {
    state.saving = false
  }
}

/** 新增，返回 {ok, model?, error?} */
export async function addModel(seed) {
  const model = normalizeModel({ ...seed, id: undefined, createdAt: Date.now(), updatedAt: Date.now() })
  const err = model ? validateModel(model) : '模型配置不完整'
  if (err) return { ok: false, error: err }
  if (state.list.some((m) => m.name === model.name)) {
    return { ok: false, error: `已存在同名模型「${model.name}」` }
  }
  state.list.push(model)
  await persist()
  return { ok: true, model }
}

/** 按 id 局部更新 */
export async function updateModel(id, patch) {
  const idx = state.list.findIndex((m) => m.id === id)
  if (idx === -1) return { ok: false, error: '模型不存在' }
  const next = normalizeModel({ ...state.list[idx], ...patch, id, updatedAt: Date.now() }, { id })
  const err = next ? validateModel(next) : '模型配置不完整'
  if (err) return { ok: false, error: err }
  if (state.list.some((m, i) => i !== idx && m.name === next.name)) {
    return { ok: false, error: `已存在同名模型「${next.name}」` }
  }
  state.list.splice(idx, 1, next)
  await persist()
  return { ok: true, model: next }
}

export async function removeModel(id) {
  const idx = state.list.findIndex((m) => m.id === id)
  if (idx === -1) return false
  state.list.splice(idx, 1)
  delete state.probes[id]
  if (state.activeId === id) await setActiveModel('')
  await persist()
  return true
}

export async function toggleModel(id, enabled) {
  const res = await updateModel(id, { enabled: enabled === undefined ? !findModel(id)?.enabled : !!enabled })
  // 被停用的模型若正被选用，回落到第一个可用模型（下拉不再有「默认网关」占位项）
  if (res.ok && !res.model.enabled && state.activeId === id) {
    const fallback = state.list.find((m) => m.enabled && m.id !== id)
    await setActiveModel(fallback ? fallback.id : '')
  }
  return res
}

/** 选择当前使用的模型（须为已启用的模型 ID） */
export async function setActiveModel(id) {
  state.activeId = id && findModel(id) && findModel(id).enabled ? id : ''
  try {
    await saveSettings({ modelId: state.activeId })
  } catch (e) {
    console.warn('[useModelStore] 模型选择持久化失败:', e)
  }
  return state.activeId
}

/** 连通性测试，结果写进 state.probes[id] 供面板展示 */
export async function probeModel(id) {
  const cfg = findModel(id)
  if (!cfg) return { ok: false, error: '模型不存在' }
  if (!cfg.apiKey) {
    state.probes[id] = { ok: false, error: '请先填写 API Key' }
    return state.probes[id]
  }
  state.probes[id] = { ok: false, pending: true }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  try {
    const res = await probeProvider({ cfg, signal: ctrl.signal })
    state.probes[id] = {
      ok: res.ok,
      preview: res.preview,
      error: res.error,
      elapsed: res.elapsed
    }
  } finally {
    clearTimeout(timer)
  }
  return state.probes[id]
}

export { state }
export default useModelStore
