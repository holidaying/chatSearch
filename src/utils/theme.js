/**
 * 主题切换（亮色 / 暗色 / 跟随系统）
 *
 * 实现方式：CSS 变量双主题（styles/global.css 中 :root 为暗色，
 * :root[data-theme='light'] 覆盖为亮色），本模块只负责：
 *   1. 把用户选择持久化到 localStorage（跨设备不要求同步，主题属本地偏好）
 *   2. 按选择给 <html> 设置 data-theme：dark → 'dark'；light → 'light'；
 *      system → 跟随 matchMedia('(prefers-color-scheme: dark)') 实时切换
 *   3. 「跟随系统」下监听系统主题变化事件，系统切换时页面立即跟随
 */

import { requestGetUserPrefs, requestSaveUserPrefs, hasAuthForPrefs } from '@/api/userPrefs'

const KEY = 'app_theme_mode' // 'light' | 'dark' | 'system'

const listeners = new Set()

export function getThemeMode() {
  try { return localStorage.getItem(KEY) || 'dark' } catch (e) { return 'dark' }
}

/** 系统当前是否为深色 */
export function systemPrefersDark() {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches } catch (e) { return true }
}

/** 计算当前应生效的实际主题（'light' | 'dark'） */
export function resolveTheme(mode) {
  return mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode
}

function applyTheme(mode) {
  const actual = resolveTheme(mode)
  try { document.documentElement.dataset.theme = actual } catch (e) { /* SSR 等极端环境忽略 */ }
  return actual
}

/**
 * 初始化：应用已保存的主题并挂系统变化监听。
 * 在 main.js 启动时调用一次（早于首帧渲染，避免闪暗/闪亮）。
 */
export function initTheme() {
  const mode = getThemeMode()
  applyTheme(mode)
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (getThemeMode() === 'system') {
        const actual = applyTheme('system')
        listeners.forEach((fn) => { try { fn(actual) } catch (e) { /* 忽略回调异常 */ } })
      }
    }
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange)
  } catch (e) { /* 老浏览器无 matchMedia 监听能力时退化为仅初始化生效 */ }
}

/**
 * 设置主题模式并立即生效；已登录时异步同步到后端个性化偏好（失败静默，不影响本地生效）。
 * @param {'light'|'dark'|'system'} mode
 * @returns 实际生效主题 'light' | 'dark'（供 UI 显示结果）
 */
export function setThemeMode(mode) {
  if (!['light', 'dark', 'system'].includes(mode)) mode = 'dark'
  try { localStorage.setItem(KEY, mode) } catch (e) { /* 隐私模式下持久化失败不影响本次生效 */ }
  const actual = applyTheme(mode)
  listeners.forEach((fn) => { try { fn(actual) } catch (e) { /* 忽略回调异常 */ } })
  syncThemeToRemote(mode)
  return actual
}

/** 主题变更上报后端个性化偏好（与 chatSettings 合并保存；防抖 600ms 避免连点） */
let remoteSyncTimer = null
export function syncThemeToRemote(mode) {
  if (!hasAuthForPrefs()) return
  clearTimeout(remoteSyncTimer)
  remoteSyncTimer = setTimeout(async () => {
    try {
      const res = await requestGetUserPrefs()
      const prefs = (res && res.ok && res.prefs) || {}
      if (prefs.themeMode === mode) return // 已一致不写库
      await requestSaveUserPrefs({ ...prefs, themeMode: mode })
    } catch (e) { /* 偏好同步失败静默 */ }
  }, 600)
}

/**
 * 登录后拉取当前用户的个性化偏好并应用：
 *   - 远端有 themeMode → 覆盖本地并应用（后端为真源）
 *   - 远端没有（新用户/首次）→ 把当前本地主题上报入库（把偏好「存进去」）
 * 返回远端 prefs 整包（供 chatSettings 等其它消费方复用），无网络/未登录返回 null。
 */
export async function applyRemoteUserPrefs() {
  if (!hasAuthForPrefs()) return null
  try {
    const res = await requestGetUserPrefs()
    if (!res || !res.ok) return null
    const prefs = res.prefs || {}
    if (prefs.themeMode && ['light', 'dark', 'system'].includes(prefs.themeMode)) {
      const local = getThemeMode()
      try { localStorage.setItem(KEY, prefs.themeMode) } catch (e) { /* 忽略 */ }
      applyTheme(prefs.themeMode)
      if (local !== prefs.themeMode) {
        listeners.forEach((fn) => { try { fn(resolveTheme(prefs.themeMode)) } catch (e) { /* 忽略 */ } })
      }
    } else {
      // 远端还没有主题偏好：把本地当前选择上报，完成「首次存入」
      syncThemeToRemote(getThemeMode())
    }
    return prefs
  } catch (e) {
    return null
  }
}

/** 订阅主题变化（实际生效主题切换时回调），返回取消订阅函数 */
export function onThemeChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
