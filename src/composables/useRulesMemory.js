/**
 * 全局规则与记忆（参考 Trae 的 Rules & Memory 体系）
 *
 * 数据结构（存 chat_user_pref 一行 JSON 快照的 rulesMemory 字段，后端透明存取）：
 *   {
 *     rulesEnabled: true,          // 全局规则总开关
 *     rulesText: '',               // 全局规则正文（始终注入系统提示词）
 *     memoryEnabled: true,         // 全局记忆总开关
 *     memories: [                  // 记忆条目，逐条可启停
 *       { id: 'mem_xxx', text: '...', enabled: true, createdAt: 1700000000000 }
 *     ]
 *   }
 *
 * 同步策略（与 theme.js / chatSettings 一致）：
 *   - 本地 localStorage 即时缓存，冷启动即时生效
 *   - 登录后远端为真源：远端有 rulesMemory → 覆盖本地；远端没有 → 本地当前值上报建档
 *   - 保存时先 GET 最新 prefs 整包再合并 PUT，避免覆盖 themeMode / chatSettings 等并发字段
 *   - 编辑侧调用 saveRulesMemory() 触发防抖上报，失败静默不阻塞交互
 */

import { reactive } from 'vue'
import { requestGetUserPrefs, requestSaveUserPrefs, hasAuthForPrefs } from '@/api/userPrefs'

const LS_KEY = 'znt_rules_memory_v1'

export const rulesMemory = reactive({
  loaded: false,
  rulesEnabled: true,
  rulesText: '',
  memoryEnabled: true,
  memories: []
})

function genId() {
  return `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

/** 清洗远端/本地数据为合法形状，异常字段回默认值 */
function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const memories = Array.isArray(src.memories)
    ? src.memories
        .filter((m) => m && typeof m.text === 'string' && m.text.trim())
        .map((m) => ({
          id: typeof m.id === 'string' && m.id ? m.id : genId(),
          text: String(m.text).slice(0, 2000),
          enabled: m.enabled !== false,
          createdAt: Number(m.createdAt) || Date.now()
        }))
    : []
  return {
    rulesEnabled: src.rulesEnabled !== false,
    rulesText: typeof src.rulesText === 'string' ? src.rulesText.slice(0, 8000) : '',
    memoryEnabled: src.memoryEnabled !== false,
    memories
  }
}

function snapshot() {
  const { rulesEnabled, rulesText, memoryEnabled, memories } = rulesMemory
  return { rulesEnabled, rulesText, memoryEnabled, memories }
}

function saveLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(snapshot())) } catch (e) { /* 隐私模式忽略 */ }
}

/**
 * 初始化：先落本地缓存保证冷启动可用，再用远端偏好覆盖（远端为真源）。
 * @param {object|null} remotePrefs 已拉取的 prefs 整包（useChatStore 初始化时传入，避免重复请求）
 */
export async function initRulesMemory(remotePrefs = null) {
  try {
    const cached = localStorage.getItem(LS_KEY)
    if (cached) Object.assign(rulesMemory, normalize(JSON.parse(cached)))
  } catch (e) { /* 本地缓存损坏忽略，用默认值 */ }
  rulesMemory.loaded = true

  let prefs = remotePrefs
  if (!prefs && hasAuthForPrefs()) {
    const res = await requestGetUserPrefs()
    prefs = res && res.ok ? res.prefs : null
  }
  if (prefs && prefs.rulesMemory && typeof prefs.rulesMemory === 'object') {
    Object.assign(rulesMemory, normalize(prefs.rulesMemory))
    saveLocal()
  }
}

/** 编辑后调用：写本地缓存 + 防抖上报远端（整包合并，不覆盖其它偏好字段） */
let remoteTimer = null
export function saveRulesMemory() {
  saveLocal()
  if (!hasAuthForPrefs()) return
  clearTimeout(remoteTimer)
  remoteTimer = setTimeout(async () => {
    try {
      const res = await requestGetUserPrefs()
      const prefs = res && res.ok ? res.prefs : {}
      await requestSaveUserPrefs({ ...prefs, rulesMemory: snapshot() })
    } catch (e) {
      console.warn('[useRulesMemory] 规则与记忆上报失败:', e)
    }
  }, 600)
}

/** 追加一条记忆，返回条目 id */
export function addMemory(text) {
  const t = String(text || '').trim()
  if (!t) return null
  const item = { id: genId(), text: t.slice(0, 2000), enabled: true, createdAt: Date.now() }
  rulesMemory.memories.push(item)
  saveRulesMemory()
  return item.id
}

export function removeMemory(id) {
  const i = rulesMemory.memories.findIndex((m) => m.id === id)
  if (i >= 0) {
    rulesMemory.memories.splice(i, 1)
    saveRulesMemory()
  }
}

/**
 * 生成注入系统提示词的「规则 + 记忆」文本块，无内容返回空串。
 * 仅作用于 openai 兼容运行时（Dify 应用提示词在 Dify 侧维护，不注入）。
 *
 * 措辞刻意用强约束句式：规则块拼在智能体较长提示词的尾部，
 * 轻量模型（flash 档）对尾部附加指令遵循度低，必须显式声明优先级并要求逐条自检。
 */
export function buildRulesMemoryBlock() {
  if (!rulesMemory.loaded) return ''
  const parts = []
  if (rulesMemory.rulesEnabled && rulesMemory.rulesText.trim()) {
    parts.push(
      '# 用户全局规则（最高优先级，必须逐条遵守）\n'
      + rulesMemory.rulesText.trim()
      + '\n\n以上规则由用户全局设定，优先级高于智能体默认提示词与历史惯例；'
      + '生成最终回答前必须逐条自检，凡涉及输出格式/结构的规则（如末行标注来源）必须严格执行，不得省略。'
    )
  }
  if (rulesMemory.memoryEnabled) {
    const mems = rulesMemory.memories.filter((m) => m.enabled !== false && m.text.trim())
    if (mems.length) {
      parts.push(
        '# 用户全局记忆（既定事实与偏好，与当前问题相关时必须采用）\n'
        + mems.map((m) => `- ${m.text.trim()}`).join('\n')
      )
    }
  }
  return parts.join('\n\n')
}
