/**
 * 全局轻提示单例（模块级 reactive，与 useModelStore 同款写法，不依赖 pinia）
 * 统一收敛原先 ArchiveView.showToast 与 AppHeader.flash 两套实现，
 * 由挂载在 App.vue 的 ToastHost 负责渲染。
 */
import { reactive } from 'vue'

// position: 'bottom' 页面底部胶囊（原轨迹页样式）| 'header' 导航栏下方右上角（原 AppHeader 样式）
const state = reactive({ text: '', type: 'info', position: 'bottom' })

// 自动消失时长沿用两处原实现的节奏
const DURATIONS = { bottom: 3200, header: 3000 }

let timer = null

function hide() {
  state.text = ''
}

/**
 * 显示轻提示
 * @param {string} msg 提示文案
 * @param {'info'|'success'|'error'} type 类型（bottom 样式用于着色）
 * @param {'bottom'|'header'} position 展示位置样式
 */
function show(msg, type = 'info', position = 'bottom') {
  state.text = String(msg || '')
  state.type = type
  state.position = position
  clearTimeout(timer)
  timer = setTimeout(hide, DURATIONS[position] || DURATIONS.bottom)
}

export function useToast() {
  return { toast: state, show, hide }
}
