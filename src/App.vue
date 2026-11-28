<template>
  <router-view />
  <ToastHost />
</template>

<script setup>
import ToastHost from '@/components/ui/ToastHost.vue'
</script>

<style>
/* 全局 CSS 变量 */
:root {
  --primary: #00D4FF;
  --secondary: #00FF88;
  --accent: #FF6B35;
  --background: #0a0e1a;
  --text-primary: #E8F4FD;
  --text-secondary: #7AA2C4;
  --text-muted: #3d5470;
}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { height: 100%; }
body {
  font-family: 'Noto Sans SC', 'PingFang SC', sans-serif;
  background: var(--background);
  color: var(--text-primary);
  -webkit-font-smoothing: antialiased;
}
.app { min-height: 100vh; }
</style>
