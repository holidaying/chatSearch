<template>
  <header class="navbar">
    <div class="navbar-left">
      <!-- Logo -->
      <div class="logo-small">
        <svg width="36" height="36" viewBox="0 0 60 60" fill="none">
          <circle cx="30" cy="30" r="28" stroke="url(#navLogoGrad3)" stroke-width="2.5" />
          <circle cx="30" cy="30" r="10" fill="var(--primary)" />
          <circle cx="30" cy="12" r="5" fill="var(--secondary)" />
          <circle cx="46" cy="38" r="5" fill="var(--secondary)" />
          <circle cx="14" cy="38" r="5" fill="var(--secondary)" />
          <defs>
            <linearGradient id="navLogoGrad3" x1="0" y1="0" x2="60" y2="60">
              <stop offset="0%" stop-color="var(--primary)" />
              <stop offset="100%" stop-color="var(--secondary)" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      <!-- 品牌标题（由页面决定是否展示） -->
      <slot name="brand" />
    </div>

    <!-- 模块菜单：融合查询 / 一人一档（结果页可隐藏，只留主页与结果标签） -->
    <nav v-if="showModules" class="module-menu" aria-label="模块导航">
      <button
        v-for="m in modules"
        :key="m.id"
        class="module-btn"
        :class="{ active: m.id === active }"
        @click="go(m)"
      >
        <span class="module-icon" v-html="m.icon"></span>
        <span class="module-label">{{ m.label }}</span>
      </button>
    </nav>

    <!-- 页面自定义导航（如查询结果 Tab 栏） -->
    <slot name="tabs" />

    <!-- 右侧：用户信息 + 退出 -->
    <div class="navbar-right">
      <div class="user-info">
        <div class="user-avatar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
          </svg>
        </div>
        <span class="username">{{ currentUser }}</span>
      </div>
      <button class="logout-btn" @click="handleLogout">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
        退出
      </button>
    </div>
  </header>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

defineProps({
  active: { type: String, default: 'query' },
  // 是否展示模块菜单；结果页传 false，仅保留「主页 + 结果标签」
  showModules: { type: Boolean, default: true }
})

const router = useRouter()
const currentUser = ref(localStorage.getItem('username') || 'Admin')

const modules = [
  {
    id: 'query',
    label: '融合查询',
    path: '/query',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
  },
  {
    id: 'archive',
    label: '人员轨迹',
    path: '/archive',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16"/><path d="M3 21h18"/><path d="M9 7h6"/><path d="M9 11h6"/></svg>'
  }
]

function go(m) {
  if (m.id === 'query' && router.currentRoute.value.path === '/query') return
  router.push(m.path)
}

function handleLogout() {
  localStorage.removeItem('isLoggedIn')
  localStorage.removeItem('username')
  router.push('/login')
}
</script>

<style scoped>
/* ── 统一导航栏 ─────────────────────── */
.navbar {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 24px;
  background: rgba(6, 9, 18, 0.98);
  border-bottom: 1px solid rgba(0, 212, 255, 0.2);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
  position: sticky;
  top: 0;
  z-index: 300;
  min-height: 56px;
}
.navbar-left {
  display: flex;
  align-items: center;
  gap: 20px;
  min-width: 0;
  overflow: hidden;
}
.logo-small { display: flex; align-items: center; flex-shrink: 0; }
.navbar-right { display: flex; align-items: center; gap: 20px; flex-shrink: 0; margin-left: auto; }
.user-info { display: flex; align-items: center; gap: 10px; }
.user-avatar { width: 36px; height: 36px; border-radius: 50%; background: rgba(0, 212, 255, 0.12); border: 1px solid rgba(0, 212, 255, 0.3); display: flex; align-items: center; justify-content: center; color: var(--primary); }
.username { font-size: 14px; color: var(--text-primary); font-weight: 500; }
.logout-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 9px 20px;
  border-radius: 10px;
  border: 1px solid rgba(0, 212, 255, 0.25);
  background: transparent;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.25s;
  font-family: inherit;
}
.logout-btn:hover { background: rgba(255, 107, 53, 0.12); border-color: #FF6B35; color: #FF6B35; }

/* ── 模块菜单 ───────────────────────── */
.module-menu {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: 8px;
  padding: 3px;
  border-radius: 12px;
  background: rgba(0, 212, 255, 0.05);
  border: 1px solid rgba(0, 212, 255, 0.14);
}
.module-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 20px;
  border-radius: 9px;
  border: 1.5px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 1px;
  cursor: pointer;
  transition: all 0.25s;
  font-family: inherit;
  white-space: nowrap;
}
.module-btn:hover {
  color: var(--primary);
  background: rgba(0, 212, 255, 0.08);
}
.module-btn.active {
  border-color: var(--primary);
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.22), rgba(0, 255, 136, 0.12));
  color: var(--primary);
  box-shadow: 0 0 16px rgba(0, 212, 255, 0.25);
}
.module-icon { display: flex; align-items: center; justify-content: center; }
.module-label { line-height: 1; }
</style>
