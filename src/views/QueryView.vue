<template>
  <div class="query-page">

    <!-- 统一导航栏 -->
    <AppHeader active="query" :show-modules="!isResultView">
      <!-- 无结果 tab 时：显示系统标题 -->
      <template #brand>
        <div v-if="!resultTabs.length" class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">智能体融合查询系统</h1>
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
              数据来源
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
              <div class="filter-section-title">数据源</div>
              <div v-if="skillsLoading" class="source-status">技能数据加载中…</div>
              <div v-else-if="skillsError" class="source-status source-error">{{ skillsError }}</div>
              <div v-else-if="!sourceList.length" class="source-status">暂无可用技能</div>
              <div v-else class="filter-tags-grid">
                <button
                  v-for="src in filteredSources"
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
import { DATA_MODULES } from '@/constants/modules'
import { runWorkflow, mapWorkflowToResults } from '@/api/dify'
import { loadSettings } from '@/utils/chatStore'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { useChatStore } from '@/composables/useChatStore'
import { requestHubSkills } from '@/api/skill'

const emit = defineEmits(['search-done'])

const searchInputRef = ref(null)
const searchKeyword = ref('')
const searching = ref(false)
const searchActive = ref(false)  // true: 有内容时 | false: 空输入时
const selectedLevel = ref('all')

const props = defineProps({
  resultTabs: { type: Array, default: () => [] },
  activeTabId: { type: String, default: '' },
  switchTab: { type: Function, default: () => {} },
  closeTab: { type: Function, default: () => {} }
})
const selectedSources = ref([])
const filterExpanded = ref(false)

// 结果视图激活时（activeTabId 指向某个结果 tab）隐藏模块菜单，
// 只保留「主页 + 结果标签」；点回主页后菜单自动恢复
const isResultView = computed(() =>
  props.resultTabs.some(t => t.id === props.activeTabId)
)

const platformLevels = [
  { id: 'all', name: '全部平台', desc: '展示全部技能', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>' },
  { id: 'ministry', name: '部级平台', desc: '全国数据汇聚', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>' },
  { id: 'province', name: '省级平台', desc: '省级数据整合', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>' },
  { id: 'city', name: '市级平台', desc: '市级数据接入', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' }
]

const SOURCE_TAG_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>'

/** 数据源标签：取自 dashboard 中枢的技能列表，按平台级别（技能 category）过滤 */
const sourceList = ref([])
const skillsLoading = ref(false)
const skillsError = ref('')

// 平台级别 → 技能 category（1部里 2省级 3市级 4本级，本级历史数据默认归入市级）
const LEVEL_CATEGORY = { ministry: 1, province: 2, city: 3 }

const filteredSources = computed(() => {
  const cat = LEVEL_CATEGORY[selectedLevel.value]
  if (!cat) return sourceList.value
  return sourceList.value.filter(s => s.category === cat || s.category === 4)
})

async function loadSources() {
  const { state } = useChatStore()
  const hubBase = state.settings?.hubApiUrl || '/hub-api'
  skillsLoading.value = true
  skillsError.value = ''
  const res = await requestHubSkills({ apiUrl: hubBase, pageSize: 100 })
  if (res.ok) {
    sourceList.value = res.skills.map(s => ({
      id: s.skillId || String(s.id),
      name: s.name,
      category: s.category,
      icon: SOURCE_TAG_ICON
    }))
    // 默认选中当前平台级别下的全部技能
    selectedSources.value = filteredSources.value.map(s => s.id)
  } else {
    skillsError.value = res.error || '技能列表获取失败'
    sourceList.value = []
    selectedSources.value = []
  }
  skillsLoading.value = false
}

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
  selectedLevel.value = item.level || 'all'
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
function toggleSource(id) {
  const idx = selectedSources.value.indexOf(id)
  idx === -1 ? selectedSources.value.push(id) : selectedSources.value.splice(idx, 1)
}
function resetFilters() {
  searchKeyword.value = ''
  selectedLevel.value = 'all'
  selectedSources.value = filteredSources.value.map(s => s.id)
}

// 查询
const { findModel } = useModelStore()

/** blocking 模式下 Dify 侧较慢时前端兜底中断（Nginx 通常 60s 超时） */
const DIFY_QUERY_TIMEOUT = 25000

/**
 * 解析「数据源设置」里绑定的 Dify 融合查询工作流。
 * 未绑定 / 配置不全（停用、缺密钥、类型不符）一律返回 null，由调用方回落演示数据。
 */
async function resolveQueryWorkflow() {
  try {
    await ensureModels()
    const settings = await loadSettings()
    const id = String(settings.difyQueryWorkflowId || localStorage.getItem('dify_query_workflow_id') || '')
    if (!id) return null
    const m = findModel(id)
    if (!m || !m.enabled || m.provider !== 'dify-workflow' || !m.apiKey || !m.baseUrl) return null
    return m
  } catch (e) {
    console.warn('[QueryView] 读取 Dify 工作流配置失败:', e)
    return null
  }
}

/** 检索条件 → Dify 工作流入参（只送非空变量，避免必填校验把空串判为未填） */
function buildWorkflowInputs(keyword) {
  const inputs = { query: keyword, keyword, level: selectedLevel.value }
  if (/^\d{17}[\dXx]$/.test(keyword)) inputs.idcard = keyword
  else if (/^1\d{10}$/.test(keyword)) inputs.phone = keyword
  else inputs.name = keyword
  if (selectedSources.value.length) inputs.sources = selectedSources.value.join(',')
  return inputs
}

const handleSearch = async () => {
  if (!searchKeyword.value) return
  searching.value = true
  const keyword = searchKeyword.value.trim()
  let results = null
  let workflowName = ''

  const wf = await resolveQueryWorkflow()
  if (wf) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), DIFY_QUERY_TIMEOUT)
    try {
      const r = await runWorkflow({
        cfg: wf,
        inputs: buildWorkflowInputs(keyword),
        mode: 'blocking',
        signal: ctrl.signal
      })
      if (r.ok && r.outputs) {
        results = mapWorkflowToResults(r.outputs)
        workflowName = wf.name
      } else {
        console.warn('[QueryView] Dify 融合查询工作流未成功，回落演示数据：', r.error)
      }
    } catch (e) {
      console.warn('[QueryView] Dify 融合查询工作流异常，回落演示数据：', e)
    } finally {
      clearTimeout(timer)
    }
  }

  try {
    if (!results) {
      const result = await mockApi.query(keyword)
      await new Promise(r => setTimeout(r, 100))
      const isDataset2 = result.data.datasetId === 2
      results = DATA_MODULES.map((m) => ({
        title: m.title,
        icon: m.icon,
        data: (isDataset2 ? mockData[`${m.key}2`] : mockData[m.key]).data
      }))
    }
    addHistory(results.length)

    // 通知父组件（TabLayout）创建新 Tab
    emit('search-done', {
      keyword,
      results,
      sources: [...selectedSources.value],
      demo: !workflowName,
      workflow: workflowName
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

// 切换平台级别：数据源随之过滤，并重新默认全选
watch(selectedLevel, () => {
  selectedSources.value = filteredSources.value.map(s => s.id)
})

onMounted(() => {
  searchInputRef.value?.focus()
  loadSources()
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

/* 品牌标题样式统一在 styles/global.css，此处不再重复定义 */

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
  background: var(--hover-bg);
  color: var(--text-secondary);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  font-family: inherit;
  flex-shrink: 0;
}
.nav-tab:hover {
  border-color: var(--primary);
  color: var(--primary);
  background: var(--hover-bg);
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
  background: var(--hover-bg); border: none;
  color: var(--text-secondary); cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: all 0.15s; flex-shrink: 0;
  padding: 0;
}
.nav-tab-close:hover { background: rgba(255, 107, 53, 0.2); color: #FF6B35; }

/* ── 主体 ─────────────────────────────── */
.content-wrapper { flex: 1; display: flex; flex-direction: column; gap: 20px; padding: 24px 40px 40px; max-width: 1440px; width: 100%; margin: 0 auto; box-sizing: border-box; position: relative; z-index: 1; background: var(--card-bg); }

/* ── 搜索区 ─────────────────────────── */
.hero-search {
  position: relative; text-align: center; padding: 40px 32px 32px;
  background: var(--card-bg); border: 2px solid var(--tint-border);
  border-radius: 20px; backdrop-filter: blur(16px); overflow: hidden;
  box-shadow: 0 0 0 1px rgba(0,212,255,0.08) inset, 0 8px 40px rgba(0,0,0,0.5), 0 0 60px rgba(0,212,255,0.12);
}
.hero-glow { position: absolute; top: -80px; left: 50%; transform: translateX(-50%); width: 700px; height: 240px; background: radial-gradient(ellipse, rgba(0,212,255,0.18) 0%, rgba(0,255,136,0.05) 40%, transparent 70%); pointer-events: none; }
.hero-label { font-size: 16px; font-weight: 800; background: linear-gradient(90deg, var(--primary), var(--secondary)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; letter-spacing: 6px; text-transform: uppercase; margin-bottom: 24px; filter: drop-shadow(0 0 10px rgba(0,212,255,0.3)); }
.hero-search-bar { display: flex; align-items: center; max-width: 820px; margin: 0 auto; background: var(--hover-bg); border: 2px solid var(--tint-border); border-radius: 999px; padding: 6px 6px 6px 26px; gap: 12px; transition: border-color 0.3s, box-shadow 0.3s; }
.hero-search-bar.highlight { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary), 0 0 12px rgba(0,212,255,0.2); }
.search-icon { color: var(--primary); display: flex; align-items: center; flex-shrink: 0; transition: filter 0.3s, color 0.3s; }
.hero-search-bar.highlight .search-icon { color: var(--primary); filter: drop-shadow(0 0 4px var(--primary)); }
.hero-input { flex: 1; background: transparent; border: none; outline: none; color: var(--text-primary); font-size: 18px; font-weight: 500; font-family: inherit; caret-color: var(--primary); transition: text-shadow 0.3s; }
.hero-input::placeholder { color: var(--text-secondary); font-weight: 400; }
.hero-input:focus { text-shadow: 0 0 20px rgba(0,212,255,0.3); }
.hero-btn { height: 52px; padding: 0 32px; background: linear-gradient(135deg, #00d4ff, #00c8d4); border: none; border-radius: 999px; color: var(--btn-primary-text); font-size: 17px; font-weight: 800; cursor: pointer; transition: all 0.3s; flex-shrink: 0; font-family: inherit; letter-spacing: 2px; box-shadow: 0 4px 16px rgba(0,212,255,0.35); }
.hero-btn:hover:not(:disabled) { background: linear-gradient(135deg, #00e8ff, #00c8d4); box-shadow: 0 6px 24px rgba(0,212,255,0.5); transform: translateY(-1px); }
.hero-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hero-search-bar.highlight .hero-btn {
  background: linear-gradient(135deg, #00d4ff, #00c8e0);
  color: var(--btn-primary-text);
  box-shadow: 0 4px 16px rgba(0,212,255,0.4);
}
.hero-search-bar.highlight .hero-btn:hover {
  background: linear-gradient(135deg, #00e8ff, #00d4ff);
  box-shadow: 0 6px 24px rgba(0,212,255,0.55);
}
.hero-search-bar.highlight .mini-spinner { border-color: rgba(6,20,26,0.3) rgba(6,20,26,0.3) rgba(6,20,26,0.3) #020c12; }
.search-tags { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; flex-wrap: wrap; }
.tag-label { font-size: 13px; color: var(--text-secondary); font-weight: 500; }
.hot-tag { padding: 5px 16px; border-radius: 999px; border: 1px solid var(--tint-border); background: var(--hover-bg); color: var(--text-secondary); font-size: 13px; cursor: pointer; transition: all 0.25s; font-family: inherit; font-weight: 500; }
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
.panel { background: var(--card-bg); border: 1px solid var(--tint-border); border-radius: 16px; backdrop-filter: blur(16px); box-shadow: 0 4px 24px rgba(0,0,0,0.4); overflow: hidden; }
.panel-header { display: flex; align-items: center; justify-content: space-between; padding: 18px 22px 16px; border-bottom: 1px solid var(--tint-border); }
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
  background: var(--hover-bg);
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
.history-item { padding: 14px 16px; border-radius: 12px; border: 1px solid var(--tint-border); background: var(--tint-bg); cursor: pointer; transition: all 0.25s; }
.history-item:hover { border-color: rgba(0,212,255,0.35); background: var(--hover-bg); transform: translateX(3px); box-shadow: 0 4px 16px rgba(0,0,0,0.2); }
.history-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.history-kw { display: flex; align-items: center; gap: 6px; font-size: 14px; color: var(--text-primary); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.history-del { background: transparent; border: none; color: var(--text-secondary); cursor: pointer; padding: 3px; border-radius: 4px; transition: all 0.2s; display: flex; align-items: center; flex-shrink: 0; }
.history-del:hover { color: #FF6B35; background: rgba(255,107,53,0.12); }
.history-meta { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-secondary); }
.meta-tag { padding: 2px 8px; border-radius: 4px; background: var(--hover-bg); color: var(--primary); font-size: 11px; font-weight: 600; }
.meta-sep { color: var(--text-muted); }

/* ── 筛选面板 ─────────────────────────── */
.filter-panel .panel-header { cursor: default; }
.filter-panel .panel-header.clickable { cursor: pointer; }
.filter-panel .panel-header.clickable:hover { background: var(--tint-bg); }
.header-right { display: flex; align-items: center; gap: 12px; }
.inline-tip { font-size: 13px; color: var(--text-secondary); }
.arrow-icon { color: var(--text-secondary); transition: transform 0.25s ease; flex-shrink: 0; }
.arrow-icon.rotated { transform: rotate(180deg); color: var(--primary); }
.filter-body { animation: slideDown 0.25s ease-out; }
@keyframes slideDown { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
.filter-section { padding: 18px 22px; }
.filter-section-title { font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 2px; text-transform: uppercase; margin-bottom: 14px; }
.filter-divider { height: 1px; background: var(--hover-bg); margin: 0 22px; }
.level-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.level-card { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 10px; border-radius: 14px; border: 1.5px solid rgba(0,212,255,0.15); background: var(--hover-bg); cursor: pointer; transition: all 0.3s; color: var(--text-secondary); text-align: center; }
.level-card:hover { border-color: var(--primary); background: var(--hover-bg); transform: translateY(-3px); box-shadow: 0 6px 24px rgba(0,0,0,0.3), 0 0 20px rgba(0,212,255,0.12); }
.level-card.active { border-color: var(--primary); background: var(--hover-bg); box-shadow: 0 0 24px rgba(0,212,255,0.2), inset 0 0 20px rgba(0,212,255,0.06); color: var(--primary); }
.level-icon { display: flex; align-items: center; justify-content: center; }
.level-name { font-size: 15px; font-weight: 700; }
.level-desc { font-size: 11px; opacity: 0.75; }
.filter-tags-grid { display: flex; flex-wrap: wrap; gap: 10px; }
.source-status { font-size: 13px; color: var(--text-secondary); padding: 6px 0; }
.source-status.source-error { color: #FF6B35; }
.filter-tag { display: inline-flex; align-items: center; gap: 7px; padding: 8px 16px; border-radius: 999px; border: 1.5px solid rgba(0,212,255,0.2); background: var(--hover-bg); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.filter-tag:hover { border-color: var(--primary); color: var(--primary); background: var(--hover-bg); }
.filter-tag.active { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); font-weight: 700; box-shadow: 0 0 12px rgba(0,212,255,0.15); }
.source-tag { font-size: 13px; padding: 7px 14px; }
.filter-footer { display: flex; align-items: center; justify-content: flex-end; padding: 14px 20px 16px; border-top: 1px solid var(--tint-border); }
.filter-tip { font-size: 13px; color: var(--text-secondary); }


.report-btn { display: flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 12px; background: linear-gradient(135deg, var(--primary), #00c8d4); border: none; color: var(--btn-primary-text); font-size: 14px; font-weight: 800; cursor: pointer; transition: all 0.25s; font-family: inherit; white-space: nowrap; box-shadow: 0 4px 16px rgba(0,212,255,0.35); }
.report-btn:hover { background: linear-gradient(135deg, var(--secondary), var(--primary)); box-shadow: 0 6px 24px rgba(0,212,255,0.45); transform: translateY(-2px); }

/* ── 分类 Tab ─────────────────────────── */
.tab-bar { display: flex; gap: 8px; flex-wrap: wrap; }
.tab-btn { display: inline-flex; align-items: center; gap: 7px; padding: 9px 18px; border-radius: 999px; border: 1.5px solid rgba(0,212,255,0.2); background: var(--hover-bg); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.tab-btn:hover { border-color: var(--primary); color: var(--primary); background: var(--hover-bg); }
.tab-btn.active { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); font-weight: 700; box-shadow: 0 0 16px rgba(0,212,255,0.15); }
.tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: rgba(0,212,255,0.1); color: var(--primary); font-size: 11px; font-weight: 700; }

/* ── 详情面板 ─────────────────────────── */
.detail-panel { overflow: hidden; }
.detail-header { display: flex; align-items: center; justify-content: space-between; padding: 16px 22px; border-bottom: 1px solid var(--tint-border); }
.detail-title { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; color: var(--text-primary); }
.detail-icon { width: 34px; height: 34px; border-radius: 10px; background: rgba(0,212,255,0.1); border: 1px solid var(--tint-border); display: flex; align-items: center; justify-content: center; color: var(--primary); }
.detail-meta { display: flex; gap: 8px; }
.meta-chip { display: inline-flex; align-items: center; gap: 5px; padding: 5px 14px; border-radius: 999px; background: rgba(0,255,136,0.08); border: 1px solid rgba(0,255,136,0.2); color: var(--secondary); font-size: 13px; font-weight: 500; }
.detail-content { padding: 18px 22px; overflow: auto; max-height: 400px; }
.data-table { width: 100%; }
.table-head { display: flex; padding: 9px 16px; background: var(--tint-bg); border-radius: 8px; margin-bottom: 6px; }
.th { font-size: 12px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; text-transform: uppercase; }
.table-row { display: flex; padding: 11px 16px; border-radius: 8px; transition: background 0.15s; }
.table-row:hover { background: var(--tint-bg); }
.table-row.alt { background: var(--tint-bg); }
.td { font-size: 14px; color: var(--text-secondary); line-height: 1.5; }
.td-key { display: flex; align-items: flex-start; gap: 7px; font-size: 13px; color: var(--text-secondary); font-weight: 500; flex-shrink: 0; width: 220px; }
.td-key svg { color: var(--primary); flex-shrink: 0; margin-top: 2px; }
.td-value { color: var(--text-primary); font-weight: 500; word-break: break-all; flex: 1; }
.abnormal-tag { color: #FF6B35; font-weight: 700; background: rgba(255,107,53,0.1); padding: 2px 8px; border-radius: 4px; border: 1px solid rgba(255,107,53,0.25); }

/* ── 概览 ─────────────────────────────── */
.overview-title { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; margin-bottom: 12px; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.mini-card { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 12px; background: var(--card-bg); border: 1px solid var(--tint-border); cursor: pointer; transition: all 0.25s; }
.mini-card:hover { border-color: var(--primary); background: var(--hover-bg); transform: translateY(-2px); box-shadow: 0 4px 16px rgba(0,0,0,0.3); }
.mini-card.active { border-color: var(--primary); background: rgba(0,212,255,0.1); }
.mini-icon { width: 36px; height: 36px; border-radius: 10px; background: rgba(0,212,255,0.1); border: 1px solid var(--tint-border); display: flex; align-items: center; justify-content: center; color: var(--primary); flex-shrink: 0; }
.mini-info { flex: 1; min-width: 0; }
.mini-title { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.mini-count { font-size: 12px; color: var(--text-secondary); margin-top: 3px; }
.mini-arrow { color: var(--text-muted); }

/* ── 空状态 ───────────────────────────── */
.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; padding: 80px 24px; text-align: center; }
.empty-visual { width: 140px; height: 140px; border-radius: 50%; background: var(--hover-bg); border: 1px solid var(--tint-border); display: flex; align-items: center; justify-content: center; color: var(--primary); opacity: 0.5; animation: breathe 3s ease-in-out infinite; box-shadow: 0 0 40px rgba(0,212,255,0.1); }
@keyframes breathe { 0%, 100% { transform: scale(1); opacity: 0.5; } 50% { transform: scale(1.06); opacity: 0.7; } }
.empty-title { font-size: 26px; font-weight: 800; color: var(--text-primary); }
.empty-desc { font-size: 15px; color: var(--text-secondary); max-width: 520px; line-height: 1.7; }
.empty-sources { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
.source-badge { display: inline-flex; align-items: center; gap: 6px; padding: 6px 16px; border-radius: 999px; background: var(--hover-bg); border: 1px solid var(--tint-border); color: var(--text-secondary); font-size: 13px; font-weight: 500; }

/* ── 通用 ─────────────────────────────── */
.flex-center { display: inline-flex; align-items: center; justify-content: center; }
.mini-spinner { width: 14px; height: 14px; border: 2px solid rgba(227,244,253,0.3); border-top-color: var(--btn-primary-text, #e3f4fd); border-radius: 50%; animation: spin 0.7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 20px; border-radius: 10px; border: 1px solid var(--tint-border); background: var(--hover-bg); color: var(--text-secondary); font-size: 14px; font-weight: 500; cursor: pointer; transition: all 0.25s; font-family: inherit; }
.btn:hover { background: rgba(0,212,255,0.15); border-color: var(--primary); color: var(--primary); }
.btn-secondary { background: transparent; }
</style>
