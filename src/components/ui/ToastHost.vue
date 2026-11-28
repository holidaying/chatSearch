<template>
  <Teleport to="body">
    <!-- 底部胶囊提示（复刻原 ArchiveView toast 视觉） -->
    <Transition name="toast">
      <div v-if="toast.text && toast.position === 'bottom'" class="toast-bar" :class="toast.type">{{ toast.text }}</div>
    </Transition>
    <!-- 导航栏下方右上角提示（复刻原 AppHeader toast 视觉） -->
    <Transition name="h-toast">
      <div v-if="toast.text && toast.position === 'header'" class="header-toast">{{ toast.text }}</div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { useToast } from '@/composables/useToast'

const { toast } = useToast()
</script>

<style scoped>
.toast-bar {
  position: fixed;
  bottom: 30px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3000;
  padding: 11px 24px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  background: rgba(8, 14, 26, 0.96);
  border: 1px solid rgba(0, 212, 255, 0.3);
  color: var(--text-primary);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  pointer-events: none;
}
.toast-bar.success { border-color: rgba(0, 255, 136, 0.45); color: var(--secondary); }
.toast-bar.error { border-color: rgba(255, 71, 87, 0.5); color: #FF4757; }
.toast-enter-active, .toast-leave-active { transition: all 0.28s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, 12px); }

.header-toast {
  position: fixed; top: 66px; right: 22px; z-index: 2400;
  padding: 9px 15px; border-radius: 10px; max-width: 380px;
  font-size: 13px; color: var(--text-primary);
  background: rgba(9, 14, 28, 0.96); border: 1px solid rgba(0, 212, 255, 0.36);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.6);
}
.h-toast-enter-active, .h-toast-leave-active { transition: all 0.24s ease; }
.h-toast-enter-from, .h-toast-leave-to { opacity: 0; transform: translateY(-8px); }
</style>
