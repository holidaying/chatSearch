/**
 * MCP 服务状态门面（模块级单例）
 *
 * 与 useAgentStore / useModelStore 同一范式：项目未引入 Pinia，
 * 用「模块作用域 reactive 单例 + 门面函数」跨组件共享；视图不直接触碰 IndexedDB 与 api 层。
 *
 * 消费方：
 *   views/MCPView.vue + components/McpManager.vue → 配置增删改查 / 导入导出
 *   components/McpToolsDrawer.vue → 工具清单、手动调用
 *   composables/useChatStore.js → P4 会话内调用工具
 */
import { reactive, computed } from 'vue'
import {
  loadServers,
  saveServers,
  createServer,
  updateServer as patchServer,
  dropServer,
  applyTools as applyToolsTo,
  applyProbe as applyProbeTo,
  validateServer,
  formToPatch,
  serverToForm,
  toExportJson,
  fromImportJson,
  listEnabled,
  collectChatTools
} from '@/utils/mcpStore'
import { probeServer, fetchTools as fetchMcpTools, callTool as callMcpTool } from '@/api/mcp'

const state = reactive({
  loaded: false,
  loading: false,
  saving: false,
  error: '',
  /** MCP 服务配置列表 */
  list: [],
  /** 进行中的异步操作：serverId → 'probe' | 'tools' | 'call' */
  busy: {}
})

let loadPromise = null
const listeners = new Set()

export function useMcpStore() {
  return {
    mcpState: state,
    enabledServers,
    chatTools,
    ensureServers,
    addServer,
    editServer,
    removeServer,
    toggleEnabled,
    toggleInChat,
    importServers,
    exportText,
    probe,
    refreshTools,
    callTool,
    findServer,
    serverToForm,
    formToPatch,
    onMcpListChanged
  }
}

// ============ 订阅 ============

/** 订阅列表变化，返回取消函数 */
export function onMcpListChanged(fn) {
  if (typeof fn !== 'function') return () => {}
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify() {
  listeners.forEach((fn) => {
    try {
      fn(state.list)
    } catch (e) {
      console.warn('[useMcpStore] 列表变更回调异常:', e)
    }
  })
}

// ============ 派生 ============

const enabledServers = computed(() => listEnabled(state.list))
const chatTools = computed(() => collectChatTools(state.list))

function findServer(id) {
  if (!id) return null
  return state.list.find((s) => String(s.id) === String(id)) || null
}

function setBusy(id, kind) {
  const key = String(id)
  if (!kind) delete state.busy[key]
  else state.busy[key] = kind
}

function isBusy(id, kind) {
  const hit = state.busy[String(id)]
  return hit === kind || (kind === 'tools' && hit === 'call')
}

// ============ 读写 ============

/** 幂等加载：多处 await 同一次过程 */
export function ensureServers(force = false) {
  if (force) loadPromise = null
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    state.loading = true
    state.error = ''
    try {
      state.list = await loadServers(force)
      notify()
    } catch (e) {
      console.warn('[useMcpStore] MCP 配置加载失败:', e)
      state.error = `MCP 配置加载失败：${e?.message || e}`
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
    state.list = await saveServers(state.list)
  } finally {
    state.saving = false
  }
  notify()
}

// ============ 增删改查 ============

/** 新增，返回 {ok, server?, error?} */
export async function addServer(seed) {
  const patch = formToPatch(seed || {})
  const err = validateServer(patch)
  if (err) return { ok: false, error: err }
  if (state.list.some((s) => s.name === patch.name)) {
    return { ok: false, error: `已存在同名服务「${patch.name}」，它在导出文件里就是 mcpServers 的键` }
  }
  const { list, server } = createServer(state.list, patch)
  if (!server) return { ok: false, error: '服务名称与地址都不能为空' }
  state.list = list
  await persist()
  return { ok: true, server }
}

/** 编辑，忽略传入的 id 覆盖 */
export async function editServer(id, seed) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  const patch = formToPatch({ ...serverToForm(cur), ...(seed || {}) })
  const err = validateServer(patch)
  if (err) return { ok: false, error: err }
  if (state.list.some((s) => String(s.id) !== String(id) && s.name === patch.name)) {
    return { ok: false, error: `已存在同名服务「${patch.name}」` }
  }
  const { list, server } = patchServer(state.list, id, patch)
  if (!server) return { ok: false, error: '服务信息不完整' }
  state.list = list
  await persist()
  return { ok: true, server }
}

export async function removeServer(id) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  state.list = dropServer(state.list, id)
  delete state.busy[String(id)]
  await persist()
  return { ok: true, name: cur.name }
}

export async function toggleEnabled(id) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  const { list } = patchServer(state.list, id, { enabled: cur.enabled === false })
  state.list = list
  await persist()
  return { ok: true, enabled: list.find((s) => String(s.id) === String(id))?.enabled !== false }
}

/** 是否允许模型在会话中自主调用该服务的工具（P4b，默认关闭） */
export async function toggleInChat(id) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  const { list } = patchServer(state.list, id, { allowInChat: !cur.allowInChat })
  state.list = list
  await persist()
  return { ok: true, allowInChat: !!list.find((s) => String(s.id) === String(id))?.allowInChat }
}

// ============ 导入导出 ============

/** @returns {string} mcpServers 格式的 JSON 文本 */
export function exportText({ includeSecret = false } = {}) {
  return toExportJson(state.list, { includeSecret })
}

/**
 * @param {object} parsed 已 JSON.parse 的文件内容
 * @param {string} conflict 'rename' | 'overwrite' | 'skip'
 */
export async function importServers(parsed, { conflict = 'rename' } = {}) {
  const res = fromImportJson(parsed, { existing: state.list, conflict })
  if (res.error && !res.servers.length) return { ok: false, error: res.error, skipped: res.skipped, renamed: res.renamed }
  state.list = res.merged
  await persist()
  return { ok: true, imported: res.servers.length, skipped: res.skipped, renamed: res.renamed }
}

// ============ 连通性与工具清单 ============

/** 健康探测，结果写回记录并落库 */
export async function probe(id) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  if (isBusy(id, 'probe')) return { ok: false, error: '正在探测中' }
  setBusy(id, 'probe')
  try {
    const res = await probeServer(cur)
    const { list } = applyProbeTo(state.list, id, { ...res, at: Date.now() })
    state.list = list
    await persist()
    return { ok: res.ok, error: res.error, latencyMs: res.latencyMs, serverInfo: res.serverInfo }
  } finally {
    setBusy(id, '')
  }
}

/** 拉取工具清单，成功/失败都回写缓存 */
export async function refreshTools(id, { force = false, signal } = {}) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  if (isBusy(id, 'tools')) return { ok: false, error: '正在拉取工具清单' }
  setBusy(id, 'tools')
  try {
    const res = await fetchMcpTools(cur, { force, signal })
    const { list } = applyToolsTo(state.list, id, res.tools, res.ok ? '' : res.error)
    state.list = list
    // 拉取失败也落库 toolsError，便于刷新后仍能看到上次的问题
    await persist()
    return { ok: res.ok, count: res.tools.length, error: res.error, elapsed: res.elapsed }
  } finally {
    setBusy(id, '')
  }
}

/** 手动调用工具（P4a） */
export async function callTool(id, toolName, args = {}, { signal } = {}) {
  const cur = findServer(id)
  if (!cur) return { ok: false, error: '服务不存在' }
  setBusy(id, 'call')
  try {
    return await callMcpTool(cur, toolName, args, { signal, inject: cur.injectDefaults })
  } finally {
    setBusy(id, '')
  }
}

export { state }
export default useMcpStore
