<template>
  <div class="query-page">

    <!-- 统一导航栏 -->
    <AppHeader active="query" :show-modules="!isResultView">
      <!-- 无结果 tab 时：显示系统标题 -->
      <template #brand>
        <div v-if="!resultTabs.length" class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">智能体融合查询系统</h1>
          <p class="navbar-sub">Intelligent Fusion Query Platform</p>
        </div>
      </template>

      <!-- 有结果 tab 时：显示标签栏 -->
      <template #tabs>
        <nav v-if="resultTabs.length" class="nav-tabs" aria-label="模块导航">
          <!-- 主页 Tab -->
          <button class="nav-tab" :class="{ active: activeTabId === 'tab-query' }" @click="switchTab('tab-query')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
            <span>主页</span>
          </button>
          <!-- 结果 Tabs -->
          <!-- 外层用 div + role=button，避免 <button> 嵌套 <button> 的非法结构 -->
          <div
            v-for="tab in resultTabs"
            :key="tab.id"
            class="nav-tab"
            :class="{ active: activeTabId === tab.id }"
            role="button"
            tabindex="0"
            @click="switchTab(tab.id)"
            @keydown.enter.prevent="switchTab(tab.id)"
            @keydown.space.prevent="switchTab(tab.id)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <span class="nav-tab-label">{{ tab.label }}</span>
            <span class="nav-tab-count">{{ tab.count }}模块</span>
            <button class="nav-tab-close" :aria-label="`关闭 ${tab.label}`" @click.stop="closeTab(tab.id)">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </nav>
      </template>
    </AppHeader>

    <!-- 主体 -->
    <div class="content-wrapper">

      <!-- 搜索区域 -->
      <div class="hero-search">
        <div class="hero-glow"></div>
        <div class="hero-label">多源融合 · 智能检索 · 一键溯源</div>
        <div class="hero-search-bar" :class="{ highlight: searchActive }">
          <div class="search-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <input
            ref="searchInputRef"
            v-model="searchKeyword"
            class="hero-input"
            placeholder="输入身份证号 / 手机号 / 姓名进行融合检索"
            @keyup.enter="handleSearch"
          />
          <button class="hero-btn" :disabled="!searchKeyword || searching" @click="handleSearch">
            <span v-if="!searching">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:middle; margin-right:6px">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              搜索
            </span>
            <span v-else class="flex-center">
              <span class="mini-spinner"></span>
              查询中…
            </span>
          </button>
        </div>
        <div class="search-tags">
          <span class="tag-label">热门查询：</span>
          <button class="hot-tag" @click="searchKeyword='140102198801011234'; handleSearch()">140102198801011234</button>
          <button class="hot-tag" @click="searchKeyword='13800138001'; handleSearch()">13800138001</button>
          <button class="hot-tag" @click="searchKeyword='李明'; handleSearch()">李明</button>
        </div>
      </div>

      <!-- 主體：高级筛选 + 历史查询（纵向堆叠） -->
      <div class="main-area">

        <!-- 高级筛选 -->
        <div class="panel filter-panel">
          <div class="panel-header clickable" @click="filterExpanded = !filterExpanded">
            <div class="panel-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
              </svg>
              高级筛选
            </div>
            <div class="header-right">
              <span class="filter-tip inline-tip">已选 {{ selectedSources.length }} 个数据源</span>
              <svg
                class="arrow-icon"
                :class="{ rotated: filterExpanded }"
                width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
              >
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>
          </div>

          <div v-show="filterExpanded" class="filter-body">
            <div class="filter-section">
              <div class="filter-section-title">平台级别</div>
              <div class="level-cards">
                <button
                  v-for="level in platformLevels"
                  :key="level.id"
                  class="level-card"
                  :class="{ active: selectedLevel === level.id }"
                  @click="selectedLevel = level.id"
                >
                  <span class="level-icon" v-html="level.icon"></span>
                  <span class="level-name">{{ level.name }}</span>
                  <span class="level-desc">{{ level.desc }}</span>
                </button>
              </div>
            </div>
            <div class="filter-divider"></div>
            <div class="filter-section">
              <div class="filter-section-title">业务分类</div>
              <div class="filter-tags-grid">
                <button
                  v-for="cat in businessCategories"
                  :key="cat.id"
                  class="filter-tag"
                  :class="{ active: selectedCategories.includes(cat.id) }"
                  @click="toggleCategory(cat.id)"
                >
                  <span v-html="cat.icon"></span>
                  {{ cat.name }}
                </button>
              </div>
            </div>
            <div class="filter-divider"></div>
            <div class="filter-section">
              <div class="filter-section-title">数据源</div>
              <div class="filter-tags-grid">
                <button
                  v-for="src in sourceList"
                  :key="src.id"
                  class="filter-tag source-tag"
                  :class="{ active: selectedSources.includes(src.id) }"
                  @click="toggleSource(src.id)"
                >
                  <span v-html="src.icon"></span>
                  {{ src.name }}
                </button>
              </div>
            </div>
            <div class="filter-footer">
              <button class="clear-btn" @click="resetFilters">重置条件</button>
            </div>
          </div>
        </div>

        <!-- 历史查询 -->
        <div class="panel history-panel">
          <div class="panel-header">
            <div class="panel-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
              历史查询
              <span v-if="history.length" class="panel-count">{{ history.length }}</span>
            </div>
            <button v-if="history.length" class="clear-btn" @click="clearHistory">清空</button>
          </div>
          <div v-if="!history.length" class="history-empty">
            <div class="history-empty-icon">
              <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            </div>
            <div class="history-empty-title">暂无查询记录</div>
            <div class="history-empty-desc">输入身份证号、手机号或姓名开始融合检索<br/>查询记录将自动保存在此处</div>
          </div>
          <div v-else class="history-list">
            <div
              v-for="(item, idx) in history"
              :key="idx"
              class="history-item"
              @click="restoreHistory(item)"
            >
              <div class="history-top">
                <div class="history-kw">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                  {{ item.keyword }}
                </div>
                <button class="history-del" @click.stop="delHistory(idx)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>
              <div class="history-meta">
                <span class="meta-tag">{{ getLevelName(item.level) }}</span>
                <span class="meta-sep">·</span>
                <span>{{ item.count }} 条结果</span>
                <span class="meta-sep">·</span>
                <span>{{ item.time }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { mockData, mockApi } from '@/data/mockData'

const emit = defineEmits(['search-done'])

const searchInputRef = ref(null)
const searchKeyword = ref('')
const searching = ref(false)
const searchActive = ref(false)  // true: 有内容时 | false: 空输入时
const selectedLevel = ref('province')

const props = defineProps({
  resultTabs: { type: Array, default: () => [] },
  activeTabId: { type: String, default: '' },
  switchTab: { type: Function, default: () => {} },
  closeTab: { type: Function, default: () => {} }
})
const selectedCategories = ref([])
const selectedSources = ref(['cloud', 'video', 'city_eye', 'zhisou', 'train', 'immigration'])
const filterExpanded = ref(false)

// 结果视图激活时（activeTabId 指向某个结果 tab）隐藏模块菜单，
// 只保留「主页 + 结果标签」；点回主页后菜单自动恢复
const isResultView = computed(() =>
  props.resultTabs.some(t => t.id === props.activeTabId)
)

const icons = {
  house: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
  hotel: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/><path d="M9 18v.01"/></svg>',
  network: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><line x1="12" y1="8" x2="5" y2="16"/><line x1="12" y1="8" x2="19" y2="16"/></svg>',
  passport: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><circle cx="12" cy="10" r="3"/><line x1="8" y1="16" x2="8" y2="16.01"/><line x1="16" y1="16" x2="16" y2="16.01"/></svg>',
  route: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>',
  group: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  package: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  car: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/></svg>'
}
function getIcon(icon) { return icons[icon] || icons.house }

const platformLevels = [
  { id: 'ministry', name: '部级平台', desc: '全国数据汇聚', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>' },
  { id: 'province', name: '省级平台', desc: '省级数据整合', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>' },
  { id: 'city', name: '市级平台', desc: '市级数据接入', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' }
]

const businessCategories = [
  { id: 'person', name: '人员核查', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>' },
  { id: 'track', name: '轨迹追踪', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>' },
  { id: 'image', name: '图像检索', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>' },
  { id: 'analysis', name: '综合分析', icon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>' }
]

const sourceList = [
  { id: 'cloud', name: '云搜', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>' },
  { id: 'video', name: '视综', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>' },
  { id: 'city_eye', name: '城市之眼', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>' },
  { id: 'zhisou', name: '智搜', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' },
  { id: 'train', name: '火车', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="14" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="M8 19l-2 3"/><path d="M18 22l-2-3"/></svg>' },
  { id: 'immigration', name: '出入境', icon: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>' }
]

// 历史记录
const history = ref(loadHistory())
function loadHistory() {
  try { return JSON.parse(localStorage.getItem('fusion_history') || '[]') } catch { return [] }
}
function saveHistory(list) {
  localStorage.setItem('fusion_history', JSON.stringify(list))
}
function addHistory(count) {
  const item = {
    keyword: searchKeyword.value,
    level: selectedLevel.value,
    count,
    time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  }
  const list = history.value.filter(h => h.keyword !== item.keyword || h.level !== item.level)
  list.unshift(item)
  if (list.length > 20) list.length = 20
  history.value = list
  saveHistory(list)
}
function restoreHistory(item) {
  searchKeyword.value = item.keyword || ''
  selectedLevel.value = item.level || 'province'
  handleSearch()
}
function delHistory(idx) {
  history.value.splice(idx, 1); saveHistory(history.value)
}
function clearHistory() {
  history.value = []; saveHistory([])
}
function getLevelName(id) {
  return platformLevels.find(l => l.id === id)?.name || id
}

// 筛选
function toggleCategory(id) {
  const idx = selectedCategories.value.indexOf(id)
  idx === -1 ? selectedCategories.value.push(id) : selectedCategories.value.splice(idx, 1)
}
function toggleSource(id) {
  const idx = selectedSources.value.indexOf(id)
  idx === -1 ? selectedSources.value.push(id) : selectedSources.value.splice(idx, 1)
}
function resetFilters() {
  searchKeyword.value = ''
  selectedLevel.value = 'province'
  selectedCategories.value = []
  selectedSources.value = ['cloud', 'video', 'city_eye', 'zhisou', 'train', 'immigration']
}

// 查询
const handleSearch = async () => {
  if (!searchKeyword.value) return
  searching.value = true
  try {
    const result = await mockApi.query(searchKeyword.value)
    await new Promise(r => setTimeout(r, 100))
    const isDataset2 = result.data.datasetId === 2
    const results = [
      { title: '户籍信息', icon: 'house', data: isDataset2 ? mockData.household2.data : mockData.household.data },
      { title: '住宿信息', icon: 'hotel', data: isDataset2 ? mockData.accommodation2.data : mockData.accommodation.data },
      { title: '人员关系分析', icon: 'network', data: isDataset2 ? mockData.relations2.data : mockData.relations.data },
      { title: '出入境信息', icon: 'passport', data: isDataset2 ? mockData.border2.data : mockData.border.data },
      { title: '人员轨迹', icon: 'route', data: isDataset2 ? mockData.trajectory2.data : mockData.trajectory.data },
      { title: '伴随分析', icon: 'group', data: isDataset2 ? mockData.companion2.data : mockData.companion.data },
      { title: '落脚点分析', icon: 'pin', data: isDataset2 ? mockData.settlement2.data : mockData.settlement.data },
      { title: '快递分析', icon: 'package', data: isDataset2 ? mockData.express2.data : mockData.express.data },
      { title: '车辆轨迹', icon: 'car', data: isDataset2 ? mockData.vehicle2.data : mockData.vehicle.data }
    ]
    addHistory(results.length)

    // 通知父组件（TabLayout）创建新 Tab
    emit('search-done', {
      keyword: searchKeyword.value,
      results,
      sources: [...selectedSources.value]
    })
  } catch (e) {
    console.error('Search failed:', e)
  } finally {
    searching.value = false
  }
}

// 退出登录与用户信息由 AppHeader 统一处理
// 监听输入内容变化：空 → 不高亮，有内容 → 高亮
watch(searchKeyword, (val) => {
  searchActive.value = val.trim() !== ''
})

onMounted(() => {
  searchInputRef.value?.focus()
})
</script>

<style scoped>
/* ── 页面 ─────────────────────────────── */
.query-page {
  min-height: 100vh; display: flex; flex-direction: column;
  background:
    radial-gradient(ellipse 90% 60% at 50% -5%, rgba(0, 212, 255, 0.12) 0%, transparent 65%),
    radial-gradient(ellipse 70% 50% at 85% 85%, rgba(0, 255, 136, 0.06) 0%, transparent 60%),
    radial-gradient(ellipse 50% 40% at 15% 60%, rgba(0, 212, 255, 0.05) 0%, transparent 55%),
    var(--background);
  position: relative;
}
.query-page::before {
  content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 0;
  background-image: linear-gradient(rgba(0,212,255,0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0,212,255,0.04) 1px, transparent 1px);
  background-size: 40px 40px;
}

/* ── 品牌标题（AppHeader #brand 插槽内） ── */
.navbar-title-area {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.navbar-title { font-size: 18px; font-weight: 800; letter-spacing: 2px; background: linear-gradient(135deg, var(--primary), var(--secondary)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; white-space: nowrap; }
.navbar-sub { font-size: 11px; color: var(--text-secondary); letter-spacing: 1px; white-space: nowrap; }

/* ── 导航 Tab 栏 ───────────────────── */
.nav-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  flex: 1;
  min-width: 0;
}
.nav-tabs::-webkit-scrollbar { display: none; }
.nav-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  border: 1.5px solid rgba(0, 212, 255, 0.15);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-secondary);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  font-family: inherit;
  flex-shrink: 0;
}
.nav-tab:hover {
  border-color: rgba(0, 212, 255, 0.4);
  color: var(--primary);
  background: rgba(0, 212, 255, 0.07);
}
.nav-tab.active {
  border-color: var(--primary);
  background: rgba(0, 212, 255, 0.15);
  color: var(--primary);
  font-weight: 700;
  box-shadow: 0 0 12px rgba(0, 212, 255, 0.15);
}
.nav-tab-label {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nav-tab-count {
  font-size: 11px;
  opacity: 0.7;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(0, 212, 255, 0.1);
}
.nav-tab-close {
  width: 16px; height: 16px; border-radius: 50%;
  background: rgba(255, 255, 255, 0.06); border: none;
  color: var(--text-secondary); cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: all 0.15s; flex-shrink: 0;
  padding: 0;
}
.nav-tab-close:hover { background: rgba(255, 107, 53, 0.2); color: #FF6B35; }

/* ── 主体 ─────────────────────────────── */
.content-wrapper { flex: 1; display: flex; flex-direction: column; gap: 20px; padding: 24px 40px 40px; max-width: 1440px; width: 100%; margin: 0 auto; box-sizing: border-box; position: relative; z-index: 1; background: rgba(10,13,25,0.98); }

/* ── 搜索区 ─────────────────────────── */
.hero-search {
  position: relative; text-align: center; padding: 40px 32px 32px;
  background: rgba(6, 9, 20, 0.92); border: 2px solid rgba(0, 212, 255, 0.4);
  border-radius: 20px; backdrop-filter: blur(16px); overflow: hidden;
  box-shadow: 0 0 0 1px rgba(0,212,255,0.08) inset, 0 8px 40px rgba(0,0,0,0.5), 0 0 60px rgba(0,212,255,0.12);
}
.hero-glow { position: absolute; top: -80px; left: 50%; transform: translateX(-50%); width: 700px; height: 240px; background: radial-gradient(ellipse, rgba(0,212,255,0.18) 0%, rgba(0,255,136,0.05) 40%, transparent 70%); pointer-events: none; }
.hero-label { font-size: 16px; font-weight: 800; background: linear-gradient(90deg, var(--primary), var(--secondary)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; letter-spacing: 6px; text-transform: uppercase; margin-bottom: 24px; filter: drop-shadow(0 0 10px rgba(0,212,255,0.3)); }
.hero-search-bar { display: flex; align-items: center; max-width: 820px; margin: 0 auto; background: rgba(255,255,255,0.05); border: 2px solid rgba(0,212,255,0.45); border-radius: 999px; padding: 6px 6px 6px 26px; gap: 12px; transition: border-color 0.3s, box-shadow 0.3s; }
.hero-search-bar.highlight { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary), 0 0 12px rgba(0,212,255,0.2); }
.search-icon { color: var(--primary); display: flex; align-items: center; flex-shrink: 0; transition: filter 0.3s, color 0.3s; }
.hero-search-bar.highlight .search-icon { color: var(--primary); filter: drop-shadow(0 0 4px var(--primary)); }
.hero-input { flex: 1; background: transparent; border: none; outline: none; color: var(--text-primary); font-size: 18px; font-weight: 500; font-family: inherit; caret-color: var(--primary); transition: text-shadow 0.3s; }
.hero-input::placeholder { color: var(--text-secondary); font-weight: 400; }
.hero-input:focus { text-shadow: 0 0 20px rgba(0,212,255,0.3); }
.hero-btn { height: 52px; padding: 0 32px; background: linear-gradient(135deg, #00d4ff, #00c8d4); border: none; border-radius: 999px; color: #020c12; font-size: 17px; font-weight: 800; cursor: pointer; transition: all 0.3s; flex-shrink: 0; font-family: inherit; letter-spacing: 2px; box-shadow: 0 4px 16px rgba(0,212,255,0.35); }
.hero-btn:hover:not(:disabled) { background: linear-gradient(135deg, #00e8ff, #00c8d4); box-shadow: 0 6px 24px rgba(0,212,255,0.5); transform: translateY(-1px); }
.hero-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hero-search-bar.highlight .hero-btn {
  background: linear-gradient(135deg, #00d4ff, #00c8e0);
  color: #020c12;
  box-shadow: 0 4px 16px rgba(0,212,255,0.4);
}
.hero-search-bar.highlight .hero-btn:hover {
  background: linear-gradient(135deg, #00e8ff, #00d4ff);
  box-shadow: 0 6px 24px rgba(0,212,255,0.55);
}
.hero-search-bar.highlight .mini-spinner { border-color: rgba(6,20,26,0.3) rgba(6,20,26,0.3) rgba(6,20,26,0.3) #020c12; }
.search-tags { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; flex-wrap: wrap; }
.tag-label { font-size: 13px; color: var(--text-secondary); font-weight: 500; }
.hot-tag { padding: 5px 16px; border-radius: 999px; border: 1px solid rgba(0,212,255,0.3); background: rgba(0,212,255,0.06); color: var(--text-secondary); font-size: 13px; cursor: pointer; transition: all 0.25s; font-family: inherit; font-weight: 500; }
.hot-tag:hover { border-color: var(--primary); color: var(--primary); background: rgba(0,212,255,0.15); box-shadow: 0 0 12px rgba(0,212,255,0.2); }

/* ── 中部 ─────────────────────────────── */
.main-area {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 50px;
  flex:1
}
.history-panel {
  flex-shrink: 0;
  width: 100%;
  flex:1
}

/* ── 通用面板 ─────────────────────────── */
.panel { background: rgba(8,11,22,0.85); border: 1px solid rgba(0,212,255,0.18); border-radius: 16px; backdrop-filter: blur(16px); box-shadow: 0 4px 24px rgba(0,0,0,0.4); overflow: hidden; }
.panel-header { display: flex; align-items: center; justify-content: space-between; padding: 18px 22px 16px; border-bottom: 1px solid rgba(0,212,255,0.1); }
.panel-title { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; color: var(--primary); }
.panel-count { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0 7px; border-radius: 999px; background: rgba(0,212,255,0.18); color: var(--primary); font-size: 12px; font-weight: 700; }
.clear-btn { background: transparent; border: none; color: var(--text-secondary); font-size: 13px; cursor: pointer; transition: all 0.2s; padding: 4px 10px; border-radius: 6px; }
.clear-btn:hover { color: #FF6B35; background: rgba(255,107,53,0.12); }

/* ── 历史面板 ─────────────────────────── */
.history-list { overflow-y: auto; max-height: 53vh; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
.history-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 40px 24px;
  text-align: center;
}
.history-empty-icon {
  width: 80px;
  height: 80px;
  border-radius: 20px;
  background: rgba(0,212,255,0.07);
  border: 1.5px solid rgba(0,212,255,0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--primary);
  box-shadow: 0 0 30px rgba(0,212,255,0.1) inset;
  animation: pulse 3s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { box-shadow: 0 0 20px rgba(0,212,255,0.08) inset; }
  50% { box-shadow: 0 0 40px rgba(0,212,255,0.18) inset; }
}
.history-empty-title {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 1px;
}
.history-empty-desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.8;
}
.history-item { padding: 14px 16px; border-radius: 12px; border: 1px solid rgba(0,212,255,0.08); background: rgba(0,212,255,0.03); cursor: pointer; transition: all 0.25s; }
.history-item:hover { border-color: rgba(0,212,255,0.35); background: rgba(0,212,255,0.08); transform: translateX(3px); box-shadow: 0 4px 16px rgba(0,0,0,0.2); }
.history-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.history-kw { display: flex; align-items: center; gap: 6px; font-size: 14px; color: var(--text-primary); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.history-del { background: transparent; border: none; color: var(--text-secondary); cursor: pointer; padding: 3px; border-radius: 4px; transition: all 0.2s; display: flex; align-items: center; flex-shrink: 0; }
.history-del:hover { color: #FF6B35; background: rgba(255,107,53,0.12); }
.history-meta { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-secondary); }
.meta-tag { padding: 2px 8px; border-radius: 4px; background: rgba(0,212,255,0.12); color: var(--primary); font-size: 11px; font-weight: 600; }
.meta-sep { color: var(--text-muted); }

/* ── 筛选面板 ─────────────────────────── */
.filter-panel .panel-header { cursor: default; }
.filter-panel .panel-header.clickable { cursor: pointer; }
.filter-panel .panel-header.clickable:hover { background: rgba(0,212,255,0.04); }
.header-right { display: flex; align-items: center; gap: 12px; }
.inline-tip { font-size: 13px; color: var(--text-secondary); }
.arrow-icon { color: var(--text-secondary); transition: transform 0.25s ease; flex-shrink: 0; }
.arrow-icon.rotated { transform: rotate(180deg); color: var(--primary); }
.filter-body { animation: slideDown 0.25s ease-out; }
@keyframes slideDown { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
.filter-section { padding: 18px 22px; }
.filter-section-title { font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 2px; text-transform: uppercase; margin-bottom: 14px; }
.filter-divider { height: 1px; background: rgba(0,212,255,0.08); margin: 0 22px; }
.level-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.level-card { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 10px; border-radius: 14px; border: 1.5px solid rgba(0,212,255,0.15); background: rgba(255,255,255,0.03); cursor: pointer; transition: all 0.3s; color: var(--text-secondary); text-align: center; }
.level-card:hover { border-color: rgba(0,212,255,0.5); background: rgba(0,212,255,0.07); transform: translateY(-3px); box-shadow: 0 6px 24px rgba(0,0,0,0.3), 0 0 20px rgba(0,212,255,0.12); }
.level-card.active { border-color: var(--primary); background: rgba(0,212,255,0.12); box-shadow: 0 0 24px rgba(0,212,255,0.2), inset 0 0 20px rgba(0,212,255,0.06); color: var(--primary); }
.level-icon { display: flex; align-items: center; justify-content: center; }
.level-name { font-size: 15px; font-weight: 700; }
.level-desc { font-size: 11px; opacity: 0.75; }
.filter-tags-grid { display: flex; flex-wrap: wrap; gap: 10px; }
.filter-tag { display: inline-flex; align-items: center; gap: 7px; padding: 8px 16px; border-radius: 999px; border: 1.5px solid rgba(0,212,255,0.2); background: rgba(255,255,255,0.03); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.filter-tag:hover { border-color: rgba(0,212,255,0.5); color: var(--primary); background: rgba(0,212,255,0.08); }
.filter-tag.active { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); font-weight: 700; box-shadow: 0 0 12px rgba(0,212,255,0.15); }
.source-tag { font-size: 13px; padding: 7px 14px; }
.filter-footer { display: flex; align-items: center; justify-content: flex-end; padding: 14px 20px 16px; border-top: 1px solid rgba(0,212,255,0.08); }
.filter-tip { font-size: 13px; color: var(--text-secondary); }


.report-btn { display: flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 12px; background: linear-gradient(135deg, var(--primary), #00c8d4); border: none; color: #020c12; font-size: 14px; font-weight: 800; cursor: pointer; transition: all 0.25s; font-family: inherit; white-space: nowrap; box-shadow: 0 4px 16px rgba(0,212,255,0.35); }
.report-btn:hover { background: linear-gradient(135deg, var(--secondary), var(--primary)); box-shadow: 0 6px 24px rgba(0,212,255,0.45); transform: translateY(-2px); }

/* ── 分类 Tab ─────────────────────────── */
.tab-bar { display: flex; gap: 8px; flex-wrap: wrap; }
.tab-btn { display: inline-flex; align-items: center; gap: 7px; padding: 9px 18px; border-radius: 999px; border: 1.5px solid rgba(0,212,255,0.2); background: rgba(255,255,255,0.03); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.tab-btn:hover { border-color: rgba(0,212,255,0.5); color: var(--primary); background: rgba(0,212,255,0.06); }
.tab-btn.active { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); font-weight: 700; box-shadow: 0 0 16px rgba(0,212,255,0.15); }
.tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: rgba(0,212,255,0.1); color: var(--primary); font-size: 11px; font-weight: 700; }

/* ── 详情面板 ─────────────────────────── */
.detail-panel { overflow: hidden; }
.detail-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 22px; border-bottom: 1px solid rgba(0,212,255,0.1); }
.detail-title { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; color: var(--text-primary); }
.detail-icon { width: 34px; height: 34px; border-radius: 10px; background: rgba(0,212,255,0.1); border: 1px solid rgba(0,212,255,0.2); display: flex; align-items: center; justify-content: center; color: var(--primary); }
.detail-meta { display: flex; gap: 8px; }
.meta-chip { display: inline-flex; align-items: center; gap: 5px; padding: 5px 14px; border-radius: 999px; background: rgba(0,255,136,0.08); border: 1px solid rgba(0,255,136,0.2); color: var(--secondary); font-size: 13px; font-weight: 500; }
.detail-content { padding: 18px 22px; overflow: auto; max-height: 400px; }
.data-table { width: 100%; }
.table-head { display: flex; padding: 9px 16px; background: rgba(0,212,255,0.05); border-radius: 8px; margin-bottom: 6px; }
.th { font-size: 12px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; text-transform: uppercase; }
.table-row { display: flex; padding: 11px 16px; border-radius: 8px; transition: background 0.15s; }
.table-row:hover { background: rgba(0,212,255,0.04); }
.table-row.alt { background: rgba(0,212,255,0.02); }
.td { font-size: 14px; color: var(--text-secondary); line-height: 1.5; }
.td-key { display: flex; align-items: flex-start; gap: 7px; font-size: 13px; color: var(--text-secondary); font-weight: 500; flex-shrink: 0; width: 220px; }
.td-key svg { color: var(--primary); flex-shrink: 0; margin-top: 2px; }
.td-value { color: var(--text-primary); font-weight: 500; word-break: break-all; flex: 1; }
.abnormal-tag { color: #FF6B35; font-weight: 700; background: rgba(255,107,53,0.1); padding: 2px 8px; border-radius: 4px; border: 1px solid rgba(255,107,53,0.25); }

/* ── 概览 ─────────────────────────────── */
.overview-title { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; margin-bottom: 12px; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.mini-card { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 12px; background: rgba(8,11,22,0.7); border: 1px solid rgba(0,212,255,0.1); cursor: pointer; transition: all 0.25s; }
.mini-card:hover { border-color: rgba(0,212,255,0.4); background: rgba(0,212,255,0.06); transform: translateY(-2px); box-shadow: 0 4px 16px rgba(0,0,0,0.3); }
.mini-card.active { border-color: var(--primary); background: rgba(0,212,255,0.1); }
.mini-icon { width: 36px; height: 36px; border-radius: 10px; background: rgba(0,212,255,0.1); border: 1px solid rgba(0,212,255,0.2); display: flex; align-items: center; justify-content: center; color: var(--primary); flex-shrink: 0; }
.mini-info { flex: 1; min-width: 0; }
.mini-title { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.mini-count { font-size: 12px; color: var(--text-secondary); margin-top: 3px; }
.mini-arrow { color: var(--text-muted); }

/* ── 空状态 ───────────────────────────── */
.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; padding: 80px 24px; text-align: center; }
.empty-visual { width: 140px; height: 140px; border-radius: 50%; background: rgba(0,212,255,0.06); border: 1px solid rgba(0,212,255,0.15); display: flex; align-items: center; justify-content: center; color: var(--primary); opacity: 0.5; animation: breathe 3s ease-in-out infinite; box-shadow: 0 0 40px rgba(0,212,255,0.1); }
@keyframes breathe { 0%, 100% { transform: scale(1); opacity: 0.5; } 50% { transform: scale(1.06); opacity: 0.7; } }
.empty-title { font-size: 26px; font-weight: 800; color: var(--text-primary); }
.empty-desc { font-size: 15px; color: var(--text-secondary); max-width: 520px; line-height: 1.7; }
.empty-sources { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
.source-badge { display: inline-flex; align-items: center; gap: 6px; padding: 6px 16px; border-radius: 999px; background: rgba(0,212,255,0.08); border: 1px solid rgba(0,212,255,0.2); color: var(--text-secondary); font-size: 13px; font-weight: 500; }

/* ── 通用 ─────────────────────────────── */
.flex-center { display: inline-flex; align-items: center; justify-content: center; }
.mini-spinner { width: 14px; height: 14px; border: 2px solid rgba(6,20,26,0.3); border-top-color: #06141a; border-radius: 50%; animation: spin 0.7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 20px; border-radius: 10px; border: 1px solid rgba(0,212,255,0.25); background: rgba(0,212,255,0.08); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.btn:hover { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); }
.btn-secondary { background: transparent; }
</style>
