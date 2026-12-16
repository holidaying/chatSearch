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

    <!-- 模块菜单：聊天助手 / 智能体 / 场景管理（悬停展开子项）/ MCP 服务 -->
    <nav v-if="showModules" class="module-menu" aria-label="模块导航">
      <template v-for="m in modules" :key="m.id">
        <div
          v-if="m.children"
          class="module-drop"
          @mouseenter="openDrop(m.id)"
          @mouseleave="closeDropSoon"
        >
          <button class="module-btn" :class="{ active: isActive(m), on: dropOpen === m.id }" @click="toggleDrop(m.id)">
            <span class="module-icon" v-html="m.icon"></span>
            <span class="module-label">{{ m.label }}</span>
            <svg class="module-caret" :class="{ on: dropOpen === m.id }" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <Transition name="dd">
            <div v-if="dropOpen === m.id" class="module-panel" role="menu">
              <button
                v-for="c in m.children"
                :key="c.id"
                class="module-sub"
                :class="{ active: c.id === active }"
                type="button"
                role="menuitem"
                @click="goChild(c)"
              >
                <span class="module-icon" v-html="c.icon"></span>
                <span class="module-label">{{ c.label }}</span>
              </button>
            </div>
          </Transition>
        </div>
        <button v-else class="module-btn" :class="{ active: isActive(m) }" @click="go(m)">
          <span class="module-icon" v-html="m.icon"></span>
          <span class="module-label">{{ m.label }}</span>
        </button>
      </template>
    </nav>

    <!-- 页面自定义导航（如查询结果 Tab 栏） -->
    <slot name="tabs" />

    <!-- 右侧：用户菜单（鼠标移入或点击展开配置项） + 退出 -->
    <div class="navbar-right">
      <div class="user-menu" ref="menuRoot" @mouseenter="hoverIn" @mouseleave="hoverOut">
        <button class="user-info" type="button" :class="{ on: menuOpen }" @click="toggleMenu">
          <span class="user-avatar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </span>
          <span class="username">{{ currentUser }}</span>
          <svg class="caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <Transition name="dd">
          <div v-if="menuOpen" class="dropdown" role="menu">
            <button class="dd-item" type="button" :class="{ on: themeOpen }" @click="themeOpen = !themeOpen">
              <span class="dd-ico">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="5" />
                  <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                </svg>
              </span>
              <span class="dd-label">主题</span>
              <span class="dd-badge ghost">{{ themeModeLabel }}</span>
              <svg class="dd-arrow" :class="{ on: themeOpen }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 6 15 12 9 18" />
              </svg>
            </button>

            <div v-if="themeOpen" class="dd-panel theme-panel">
              <button
                v-for="opt in THEME_OPTIONS"
                :key="opt.value"
                class="theme-opt"
                type="button"
                :class="{ on: themeMode === opt.value }"
                @click="applyThemeMode(opt.value)"
              >
                <span class="theme-opt-check">{{ themeMode === opt.value ? '✓' : '' }}</span>
                <span>{{ opt.label }}</span>
                <span class="theme-opt-sub">{{ opt.sub }}</span>
              </button>
            </div>

            <button class="dd-item" type="button" title="配置可调用的大模型" @click="openModelManager">
              <span class="dd-ico">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </span>
              <span class="dd-label">设置大模型</span>
              <span v-if="modelCount" class="dd-badge">{{ modelCount }}</span>
            </button>

            <button class="dd-item" type="button" :class="{ on: apiOpen }" @click="toggleApi">
              <span class="dd-ico">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 3v6" /><path d="M15 3v6" />
                  <path d="M6 9h12v3a6 6 0 0 1-6 6 6 6 0 0 1-6-6V9z" />
                  <path d="M12 18v3" />
                </svg>
              </span>
              <span class="dd-label">配置设置</span>
              <svg class="dd-arrow" :class="{ on: apiOpen }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 6 15 12 9 18" />
              </svg>
            </button>

            <div v-if="apiOpen" class="dd-panel">
              <ApiSettingsPanel :settings="state.settings" show-cancel @save="onSaveSettings" @cancel="apiOpen = false" />
            </div>

            <button class="dd-item" type="button" title="配置全局规则与记忆，注入每次对话" @click="openRulesMemory">
              <span class="dd-ico">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </span>
              <span class="dd-label">规则和记忆</span>
              <span v-if="memoryCount" class="dd-badge">{{ memoryCount }}</span>
            </button>
          </div>
        </Transition>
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

    <ModelManager
      :open="modelsOpen"
      @close="modelsOpen = false"
      @change="refreshModelCount"
      @toast="flash"
    />

    <RulesMemoryDialog
      :open="rulesOpen"
      @close="rulesOpen = false"
      @toast="flash"
    />
  </header>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ModelManager from './ModelManager.vue'
import ApiSettingsPanel from './ApiSettingsPanel.vue'
import RulesMemoryDialog from './RulesMemoryDialog.vue'
import { useModelStore } from '@/composables/useModelStore'
import { useChatStore } from '@/composables/useChatStore'
import { rulesMemory } from '@/composables/useRulesMemory'
import { useToast } from '@/composables/useToast'
import { getThemeMode, setThemeMode } from '@/utils/theme'
import { hubLogout } from '@/api/hub'

const props = defineProps({
  active: { type: String, default: 'chat' },
  // 是否展示模块菜单；结果页传 false，仅保留「主页 + 结果标签」
  showModules: { type: Boolean, default: true }
})

const router = useRouter()
const currentUser = ref(localStorage.getItem('username') || 'Admin')

const { modelState, ensureModels } = useModelStore()
const { state, updateSettings } = useChatStore()
const { show: showToast } = useToast()
const modelsOpen = ref(false)
const rulesOpen = ref(false)

const modelCount = computed(() => modelState.list.filter((m) => m.enabled).length)
const memoryCount = computed(() => rulesMemory.memories.filter((m) => m.enabled !== false).length)

/* ── 用户下拉菜单：鼠标移入展开，点击固定，外部点击 / Esc 收起 ── */
const menuRoot = ref(null)
const menuOpen = ref(false)
// 点击展开后固定住，避免鼠标移出就丢失正在编辑的接口配置
const menuPinned = ref(false)
const apiOpen = ref(false)
let hoverTimer = null

function hoverIn() {
  clearTimeout(hoverTimer)
  themeMode.value = getThemeMode()
  menuOpen.value = true
}

function hoverOut() {
  if (menuPinned.value) return
  hoverTimer = setTimeout(() => { menuOpen.value = false }, 220)
}

function toggleMenu() {
  if (menuOpen.value && menuPinned.value) {
    closeMenu()
    return
  }
  menuOpen.value = true
  menuPinned.value = true
}

function closeMenu() {
  clearTimeout(hoverTimer)
  menuPinned.value = false
  apiOpen.value = false
  themeOpen.value = false
  menuOpen.value = false
}

// ---- 主题切换（亮色 / 暗色 / 跟随系统），见 utils/theme.js ----
const THEME_OPTIONS = [
  { value: 'light', label: '亮色', sub: '浅色界面' },
  { value: 'dark', label: '暗色', sub: '深色界面' },
  { value: 'system', label: '跟随系统', sub: '随操作系统的外观设置' }
]
const themeOpen = ref(false)
const themeMode = ref(getThemeMode())
const themeModeLabel = computed(() => {
  const hit = THEME_OPTIONS.find((o) => o.value === themeMode.value)
  return hit ? hit.label : '暗色'
})

function applyThemeMode(mode) {
  setThemeMode(mode)
  themeMode.value = mode
}

function toggleApi() {
  apiOpen.value = !apiOpen.value
  if (apiOpen.value) {
    menuOpen.value = true
    menuPinned.value = true
  }
}

function onDocClick(e) {
  // 正在编辑接口配置时，点击空白处不收起，避免还没保存就丢失面板
  if (apiOpen.value) return
  if (menuOpen.value && menuRoot.value && !menuRoot.value.contains(e.target)) closeMenu()
  // 场景管理下拉：点空白处收起
  if (dropOpen.value && !e.target.closest?.('.module-drop')) dropOpen.value = ''
}

function onKeydown(e) {
  if (e.key === 'Escape' && menuOpen.value) closeMenu()
}

onMounted(() => {
  ensureModels()
  document.addEventListener('click', onDocClick, true)
  document.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  clearTimeout(hoverTimer)
  document.removeEventListener('click', onDocClick, true)
  document.removeEventListener('keydown', onKeydown)
})

async function onSaveSettings(patch) {
  await updateSettings(patch)
  flash('接口设置已保存并生效')
  closeMenu()
}

function openModelManager() {
  closeMenu()
  modelsOpen.value = true
}

function openRulesMemory() {
  closeMenu()
  rulesOpen.value = true
}

function refreshModelCount() {
  // 列表为响应式单例，增删改后计数自动更新；此处只需保证已加载
  ensureModels()
}

// 模型面板的操作提示：交由全局 ToastHost 以原右上角样式呈现
function flash(msg) {
  showToast(msg, 'info', 'header')
}

const modules = [
  {
    id: 'chat',
    label: '聊天助手',
    path: '/chat',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>'
  },
  {
    id: 'agent',
    label: '智能体',
    path: '/agent',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="7" width="16" height="12" rx="2"/><path d="M12 7V4"/><circle cx="9" cy="12.5" r="1"/><circle cx="15" cy="12.5" r="1"/><path d="M9.5 16h5"/><path d="M2 12v3"/><path d="M22 12v3"/></svg>'
  },
  {
    // 场景管理：鼠标移入展开查询类场景，避免顶层堆太多同级入口
    id: 'scene',
    label: '场景管理',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    children: [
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
      },
      {
        id: 'templates',
        label: '报告模板',
        path: '/templates',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/></svg>'
      },
      {
        id: 'alarm-check',
        label: '警情核查',
        path: '/alarm-check',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M9 22h.01"/><path d="M15 22h.01"/></svg>'
      }
    ]
  },
  /* 技能管理模块已屏蔽（需要恢复时取消注释）
  {
    id: 'skill',
    label: '技能管理',
    path: '/skill',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 5.3 5.6.6-4.2 3.9 1.2 5.6L12 14.8 7 21.4l1.2-5.6L4 11.9l5.6-.6z"/></svg>'
  },
  */
  {
    id: 'mcp',
    label: 'MCP 服务',
    path: '/mcp',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>'
  }
]

/* ── 场景管理下拉：鼠标移入展开，移出略延时收起，点击也可切换（触屏 / 键盘） ── */
const dropOpen = ref('')
let dropTimer = null

function openDrop(id) {
  clearTimeout(dropTimer)
  dropOpen.value = id
}

function closeDropSoon() {
  clearTimeout(dropTimer)
  dropTimer = setTimeout(() => { dropOpen.value = '' }, 160)
}

function toggleDrop(id) {
  clearTimeout(dropTimer)
  dropOpen.value = dropOpen.value === id ? '' : id
}

/** 父项高亮：当前路由属于它的任一子项 */
function isActive(m) {
  if (m.id === props.active) return true
  return Array.isArray(m.children) && m.children.some((c) => c.id === props.active)
}

function goChild(c) {
  dropOpen.value = ''
  if (router.currentRoute.value.path === c.path) return
  router.push(c.path)
}

function go(m) {
  if (m.path && router.currentRoute.value.path === m.path) return
  router.push(m.path)
}

function handleLogout() {
  localStorage.removeItem('isLoggedIn')
  localStorage.removeItem('username')
  hubLogout()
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
  background: var(--navbar-bg);
  border-bottom: 1px solid var(--tint-border);
  box-shadow: var(--shadow-md);
  position: sticky;
  top: 0;
  z-index: 300;
  min-height: var(--nav-h, 56px);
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
.user-menu { position: relative; }
.user-info {
  display: flex; align-items: center; gap: 10px;
  padding: 4px 8px 4px 4px; border-radius: 999px; cursor: pointer;
  background: transparent; border: 1px solid transparent;
  font-family: inherit; transition: all 0.22s;
}
.user-info:hover, .user-info.on { border-color: var(--primary); background: var(--hover-bg); }
.user-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--hover-bg); border: 1px solid var(--tint-border); display: flex; align-items: center; justify-content: center; color: var(--primary); }
.username { font-size: 14px; color: var(--text-primary); font-weight: 500; }
.caret { color: var(--text-muted); transition: transform 0.22s; }
.user-info.on .caret { transform: rotate(180deg); color: var(--primary); }
.logout-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 9px 20px;
  border-radius: 10px;
  border: 1px solid var(--tint-border);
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
  background: var(--tint-bg);
  border: 1px solid var(--tint-border);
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
  background: var(--hover-bg);
}
.module-btn.active {
  border-color: var(--primary);
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.22), rgba(0, 255, 136, 0.12));
  color: var(--primary);
  box-shadow: 0 0 16px rgba(0, 212, 255, 0.25);
}
.module-icon { display: flex; align-items: center; justify-content: center; }
.module-label { line-height: 1; }

/* ── 场景管理下拉 ───────────────────── */
.module-drop { position: relative; }
.module-caret { color: currentColor; opacity: 0.7; transition: transform 0.22s; }
.module-caret.on { transform: rotate(180deg); }
.module-panel {
  position: absolute; top: calc(100% + 10px); left: 0; z-index: 320;
  min-width: 168px; padding: 6px; border-radius: 12px;
  background: var(--card-bg); border: 1px solid var(--tint-border);
  box-shadow: 0 16px 46px rgba(0, 0, 0, 0.62);
}
/* 悬停间隙过渡：面板与按钮之间留 10px 也不会误收起 */
.module-panel::before { content: ''; position: absolute; top: -10px; left: 0; right: 0; height: 10px; }
.module-sub {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 9px 12px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: var(--text-secondary);
  font-size: 13.5px; font-weight: 500; font-family: inherit;
  cursor: pointer; transition: all 0.2s; white-space: nowrap;
}
.module-sub:hover { color: var(--primary); background: rgba(0, 212, 255, 0.1); }
.module-sub.active {
  color: var(--primary); border-color: rgba(0, 212, 255, 0.45);
  background: rgba(0, 212, 255, 0.14);
}

/* ── 用户下拉菜单：配置入口默认隐藏，移入 / 点击后展示 ── */
.dropdown {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 320;
  width: 336px; padding: 6px; border-radius: 12px;
  background: var(--card-bg); border: 1px solid var(--tint-border);
  box-shadow: 0 16px 46px rgba(0, 0, 0, 0.62);
}
.dd-item {
  display: flex; align-items: center; gap: 9px; width: 100%;
  padding: 9px 10px; border-radius: 9px; cursor: pointer; text-align: left;
  background: transparent; border: 1px solid transparent;
  color: var(--text-secondary); font-family: inherit; font-size: 13px; transition: all 0.18s;
}
.dd-item:hover { color: var(--primary); background: var(--hover-bg); border-color: rgba(0, 212, 255, 0.22); }
.dd-item.on { color: var(--primary); background: var(--hover-bg); border-color: var(--primary); }
.dd-ico { display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; color: var(--primary); flex-shrink: 0; }
.dd-ico :deep(svg) { width: 16px; height: 16px; }
.dd-label { flex: 1; min-width: 0; }
.dd-badge {
  min-width: 18px; padding: 0 5px; border-radius: 5px; text-align: center;
  font-size: 11px; color: var(--secondary); background: rgba(0, 255, 136, 0.14);
  border: 1px solid rgba(0, 255, 136, 0.3);
}
.dd-arrow { color: var(--text-muted); transition: transform 0.2s; flex-shrink: 0; }
.dd-arrow.on { transform: rotate(90deg); color: var(--primary); }
.dd-panel {
  margin-top: 6px; padding: 12px; border-radius: 10px;
  background: var(--card-bg); border: 1px solid var(--tint-border);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.18);
  max-height: calc(100vh - 140px); overflow-y: auto;
}
/* 主题切换面板（亮色 / 暗色 / 跟随系统） */
.theme-panel { padding: 6px; }
.theme-opt {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 10px; border: none; border-radius: 8px; cursor: pointer;
  background: transparent; color: var(--text-primary);
  font-size: 13px; text-align: left; transition: background 0.15s;
}
.theme-opt:hover { background: var(--hover-bg); }
.theme-opt.on { background: var(--tint-bg); color: var(--primary); }
.theme-opt-check { width: 16px; flex-shrink: 0; text-align: center; color: var(--primary); font-weight: 700; }
.theme-opt-sub { margin-left: auto; font-size: 11px; color: var(--text-muted); }
/* 主题菜单项右侧的当前模式徽标（弱化态） */
.dd-badge.ghost {
  color: var(--text-muted); background: transparent;
  border: 1px solid var(--tint-border);
}
.dd-enter-active, .dd-leave-active { transition: all 0.18s ease; transform-origin: top right; }
.dd-enter-from, .dd-leave-to { opacity: 0; transform: scale(0.96) translateY(-4px); }
</style>
