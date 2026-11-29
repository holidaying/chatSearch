/**
 * 通用智能体状态门面（模块级单例）
 *
 * 与 useModelStore 同一范式：项目未引入 Pinia，用「模块作用域 reactive 单例 + 门面函数」。
 * 消费方：
 *   AgentView.vue 的「管理智能体」面板 → 增删改查 / 恢复默认
 *   useChatStore → 把本地列表并入聊天框的智能体候选
 *
 * 列表变化通过 onAgentListChanged 广播，useChatStore 订阅后重建 state.agents 并
 * 刷新 registerAgents 注册表，这样改完提示词、删掉智能体都能立刻反映到会话与输入框。
 */
import { reactive } from 'vue'
import {
  loadAgents,
  saveAgents,
  validateAgent,
  formToPatch,
  agentToForm,
  createAgent,
  updateAgent as patchAgent,
  dropAgent,
  restoreFactoryOne,
  restoreAllFactory,
  removedFactoryIds,
  resetAgents
} from '@/utils/agentStore'

const state = reactive({
  loaded: false,
  loading: false,
  saving: false,
  error: '',
  /** 通用智能体（可增删改查），不含中枢下发的业务智能体 */
  list: []
})

let loadPromise = null
const listeners = new Set()

export function useAgentStore() {
  return {
    agentState: state,
    ensureLocalAgents,
    addAgent,
    editAgent,
    removeAgent,
    restoreAgent,
    restoreAllFactoryAgents,
    findLocalAgent,
    listRemovedFactory,
    agentToForm,
    formToPatch,
    onAgentListChanged
  }
}

// ============ 订阅 ============

/** 订阅列表变化，返回取消函数 */
export function onAgentListChanged(fn) {
  if (typeof fn !== 'function') return () => {}
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify() {
  listeners.forEach((fn) => {
    try {
      fn(state.list)
    } catch (e) {
      console.warn('[useAgentStore] 列表变更回调异常:', e)
    }
  })
}

// ============ 读写 ============

/** 幂等加载：多处 await 同一次过程 */
export function ensureLocalAgents(force = false) {
  if (force) loadPromise = null
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    state.loading = true
    state.error = ''
    try {
      state.list = await loadAgents(force)
      notify()
    } catch (e) {
      console.warn('[useAgentStore] 智能体加载失败:', e)
      state.error = `智能体加载失败：${e?.message || e}`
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
    state.list = await saveAgents(state.list)
  } finally {
    state.saving = false
  }
  notify()
}

function findLocalAgent(id) {
  if (!id) return null
  return state.list.find((a) => String(a.id) === String(id)) || null
}

/** 已被删除的出厂智能体（供「恢复默认」提示） */
function listRemovedFactory() {
  return removedFactoryIds(state.list)
}

/** 新增，返回 {ok, agent?, error?} */
export async function addAgent(seed) {
  const patch = formToPatch(seed || {})
  const err = validateAgent(patch)
  if (err) return { ok: false, error: err }
  if (state.list.some((a) => a.name === patch.name)) {
    return { ok: false, error: `已存在同名智能体「${patch.name}」` }
  }
  const { list, agent } = createAgent(state.list, patch)
  if (!agent) return { ok: false, error: '智能体信息不完整' }
  state.list = list
  await persist()
  return { ok: true, agent }
}

/** 编辑，忽略传入的 id 覆盖 */
export async function editAgent(id, seed) {
  const patch = formToPatch(seed || {})
  const cur = findLocalAgent(id)
  if (!cur) return { ok: false, error: '智能体不存在' }
  const err = validateAgent({ ...patch, name: patch.name || cur.name })
  if (err) return { ok: false, error: err }
  if (state.list.some((a) => String(a.id) !== String(id) && a.name === patch.name)) {
    return { ok: false, error: `已存在同名智能体「${patch.name}」` }
  }
  const { list, agent } = patchAgent(state.list, id, patch)
  if (!agent) return { ok: false, error: '智能体信息不完整' }
  state.list = list
  await persist()
  return { ok: true, agent }
}

/** 删除（出厂项删除后可通过「恢复默认」找回） */
export async function removeAgent(id) {
  const cur = findLocalAgent(id)
  if (!cur) return { ok: false, error: '智能体不存在' }
  state.list = dropAgent(state.list, id)
  await persist()
  return { ok: true, builtin: !!cur.builtin }
}

/** 恢复单个出厂智能体 */
export async function restoreAgent(id) {
  const { list, agent, error } = restoreFactoryOne(state.list, id)
  if (!agent) return { ok: false, error }
  state.list = list
  await persist()
  return { ok: true, agent }
}

/** 全部恢复默认：出厂项重置，本地自建保留 */
export async function restoreAllFactoryAgents() {
  state.list = restoreAllFactory(state.list)
  await persist()
  return { ok: true, list: state.list }
}

/** 彻底清空本地改动并重新播种 */
export async function resetToFactory() {
  state.list = await resetAgents()
  notify()
  return { ok: true, list: state.list }
}

export { state }
export default useAgentStore
