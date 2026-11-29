<template>
  <div class="set" ref="root">
    <button class="btn" type="button" title="数据源设置" @click="toggle">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1v.2a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.8-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.4 15H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.2a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1z" />
      </svg>
      <span class="dot" :class="settings.dataMode"></span>
    </button>

    <Transition name="pop">
      <div v-if="open" class="panel">
        <ApiSettingsPanel :settings="settings" @save="onSave" />
      </div>
    </Transition>
  </div>
</template>

<script setup>
/**
 * 聊天页的数据源齿轮入口：只负责按钮、弹层定位与外部点击关闭，
 * 字段与探测/保存逻辑复用 ApiSettingsPanel（与导航栏用户菜单同一份实现）。
 */
import { onMounted, onUnmounted, ref } from 'vue'
import ApiSettingsPanel from '@/components/ApiSettingsPanel.vue'

defineProps({
  settings: { type: Object, required: true }
})
const emit = defineEmits(['save'])

const root = ref(null)
const open = ref(false)

function toggle() {
  open.value = !open.value
}

function onSave(patch) {
  emit('save', patch)
  open.value = false
}

function onDocClick(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false
}
onMounted(() => document.addEventListener('click', onDocClick, true))
onUnmounted(() => document.removeEventListener('click', onDocClick, true))
</script>

<style scoped>
.set { position: relative; }
.btn {
  display: inline-flex; align-items: center; gap: 7px;
  width: 32px; height: 32px; justify-content: center; border-radius: 9px; cursor: pointer;
  background: rgba(0, 212, 255, 0.07); border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); transition: all 0.22s;
}
.btn:hover { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.14); }
.dot { width: 6px; height: 6px; border-radius: 50%; background: var(--secondary); }
.dot.remote { background: var(--accent); }

.panel {
  position: absolute; top: calc(100% + 10px); right: 0; z-index: 80;
  width: 320px; padding: 14px; border-radius: 12px;
  /* 祖先 .panel 为 overflow:hidden，限制高度并内部滚动，避免小屏时按钮被裁掉 */
  max-height: calc(100vh - 150px); overflow-y: auto;
  background: rgba(8, 14, 26, 0.985); border: 1px solid rgba(0, 212, 255, 0.26);
  box-shadow: 0 16px 46px rgba(0, 0, 0, 0.62);
}
.pop-enter-active, .pop-leave-active { transition: all 0.18s ease; transform-origin: top right; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(0.95) translateY(-4px); }
</style>
