<template>
  <div class="results-page">

    <!-- 顶部关键词 Banner -->
    <div class="keyword-bar">
      <div class="kw-inner">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <span class="kw-value">{{ keyword || '—' }}</span>
        <div class="kw-divider"></div>
        <span class="kw-stat"><strong>{{ results.length }}</strong> 个数据模块</span>
        <span class="kw-stat"><strong>{{ totalFields }}</strong> 条数据字段</span>
        <span v-if="dataBadge" class="kw-badge" :class="{ demo: isDemo }" v-text="dataBadge"></span>
        <div class="kw-actions">
          <button class="kw-btn" @click="exportPDF">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            导出PDF
          </button>
          <button class="kw-btn primary" @click="aiAnalysis">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/>
              <path d="M12 8v4m0 4h.01"/>
            </svg>
            AI分析
          </button>
        </div>
      </div>
    </div>

    <!-- 主体：左侧时间轴 + 右侧卡片 -->
    <div class="results-body">
      <!-- 左侧时间轴导航 -->
      <nav class="timeline-nav" aria-label="模块导航">
        <div class="tn-title">模块导航</div>
        <div class="tn-track">
          <div
            v-for="(card, idx) in results"
            :key="card.title"
            class="tn-item"
            :class="{ active: activeModule === card.title, abnormal: getAbnormalCount(card.data) > 0 }"
            :style="{ '--tl-color': cardColors[idx % cardColors.length].primary }"
            :title="card.title"
            @click="scrollToModule(card.title)"
          >
            <div class="tn-dot"></div>
            <div class="tn-line" v-if="idx < results.length - 1"></div>
            <span class="tn-label">{{ card.title }}</span>
          </div>
        </div>
      </nav>

      <!-- 数据模块列表（竖直折叠卡片） -->
      <div class="cards-list">
        <div
          v-for="(card, idx) in results"
          :key="card.title"
          :ref="el => { if (el) moduleRefs[card.title] = el }"
          :data-module="card.title"
          class="module-card panel"
          :style="{ '--card-color': cardColors[idx % cardColors.length] }"
      >
        <!-- 模块头部：图标 + 标题 + 统计 + 操作 -->
        <div class="module-header" @click="toggleCard(card.title)">
          <div class="module-icon-wrap">
            <div class="module-icon" v-html="moduleIcon(card.icon)"></div>
          </div>
          <div class="module-info">
            <div class="module-title">{{ card.title }}</div>
            <div class="module-meta">
              <span class="module-badge">{{ Object.keys(card.data).length }} 个字段</span>
              <span v-if="getAbnormalCount(card.data) > 0" class="module-abnormal-badge">
                {{ getAbnormalCount(card.data) }} 条异常
              </span>
            </div>
          </div>
          <div class="module-arrow">
            <svg
              class="arrow-icon"
              :class="{ open: expandedCard.has(card.title) }"
              width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            >
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>
        </div>

        <!-- 展开内容 -->
        <div v-if="expandedCard.has(card.title)" class="module-body">
          <!-- 数据字段表格 -->
          <div class="fields-table">
            <div class="ft-thead">
              <div class="ft-th">字段名称</div>
              <div class="ft-th">字段值</div>
            </div>
            <div
              v-for="([key, val], ri) in Object.entries(card.data)"
              :key="key"
              class="ft-row"
              :class="{ alt: ri % 2 === 1 }"
            >
              <div class="ft-key">{{ key }}</div>
              <div class="ft-val" :class="{ abnormal: isAbnormal(val) }">
                <span v-if="isAbnormal(val)" class="abnormal-dot"></span>
                {{ val }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>

    <!-- AI分析弹窗 -->
    <Teleport to="body">
      <div v-if="showAiModal" class="ai-modal-overlay" @click.self="showAiModal = false">
        <div class="ai-modal panel">
          <div class="ai-modal-header">
            <div class="ai-modal-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/>
                <path d="M12 8v4m0 4h.01"/>
              </svg>
              AI智能分析报告
            </div>
            <button class="ai-close" @click="showAiModal = false">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
          <div class="ai-modal-body">
            <div class="ai-report">
              <h3>📊 数据概览</h3>
              <p>关键词 <strong>{{ keyword }}</strong> 共检索到 <strong>{{ results.length }}</strong> 个数据模块，合计 <strong>{{ totalFields }}</strong> 个字段。</p>
              <h3>⚠️ 异常预警</h3>
              <p>共发现 <strong>{{ totalAbnormal }}</strong> 条异常数据，请重点关注以下模块：</p>
              <ul>
                <li v-for="card in abnormalCards" :key="card.title">
                  <strong>{{ card.title }}</strong>：{{ getAbnormalCount(card.data) }} 条异常
                </li>
                <li v-if="totalAbnormal === 0">暂无明显异常数据</li>
              </ul>
              <h3>🔍 分析建议</h3>
              <p>建议对异常数据项进行人工复核，结合业务场景进一步排查可疑行为。</p>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { moduleIcon } from '@/constants/modules'

const props = defineProps({
  resultData: { type: Object, default: () => ({}) },
  tabLabel: { type: String, default: '' },
  resultTabs: { type: Array, default: () => [] },
  activeTabId: { type: String, default: '' },
  switchTab: { type: Function, default: () => {} },
  closeTab: { type: Function, default: () => {} }
})

const results = computed(() => props.resultData.results || [])
const keyword = computed(() => props.resultData.keyword || '')
const sources = computed(() => props.resultData.sources || [])

/** 数据来源标注：绑定 Dify 工作流成功 → 工作流名；未绑定或失败回落 → 演示数据 */
const isDemo = computed(() => props.resultData.demo === true)
const dataBadge = computed(() => {
  if (isDemo.value) return '演示数据'
  const name = String(props.resultData.workflow || '').trim()
  return name ? `Dify · ${name}` : ''
})

const expandedCard = computed(() => {
  const collapsed = collapsedCards.value
  return new Set(results.value.map(c => c.title).filter(t => !collapsed.has(t)))
})
const collapsedCards = ref(new Set())
const showAiModal = ref(false)

function toggleCard(title) {
  const s = new Set(collapsedCards.value)
  s.has(title) ? s.delete(title) : s.add(title)
  collapsedCards.value = s
}

const cardColors = [
  { primary: '#00D4FF', bg: 'rgba(0,212,255,0.08)', border: 'rgba(0,212,255,0.2)' },
  { primary: '#00FF88', bg: 'rgba(0,255,136,0.08)', border: 'rgba(0,255,136,0.2)' },
  { primary: '#FF6B35', bg: 'rgba(255,107,53,0.08)', border: 'rgba(255,107,53,0.2)' },
  { primary: '#A78BFA', bg: 'rgba(167,139,250,0.08)', border: 'rgba(167,139,250,0.2)' },
  { primary: '#F59E0B', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)' },
  { primary: '#34D399', bg: 'rgba(52,211,153,0.08)', border: 'rgba(52,211,153,0.2)' },
  { primary: '#F472B6', bg: 'rgba(244,114,182,0.08)', border: 'rgba(244,114,182,0.2)' },
  { primary: '#60A5FA', bg: 'rgba(96,165,250,0.08)', border: 'rgba(96,165,250,0.2)' },
  { primary: '#FB923C', bg: 'rgba(251,146,60,0.08)', border: 'rgba(251,146,60,0.2)' },
]

const totalFields = computed(() =>
  results.value.reduce((sum, c) => sum + Object.keys(c.data || {}).length, 0))

const abnormalCards = computed(() =>
  results.value.filter(c => getAbnormalCount(c.data) > 0))

const totalAbnormal = computed(() =>
  results.value.reduce((sum, c) => sum + getAbnormalCount(c.data), 0))

function getAbnormalCount(data) {
  return Object.values(data || {}).filter(v => isAbnormal(v)).length
}


function aiAnalysis() {
  showAiModal.value = true
}

function exportPDF() {
  window.print()
}

function isAbnormal(v) {
  return ['异常', '关注', '需', '频繁', '可疑', '陌生', '违规'].some(w => String(v).includes(w))
}

// 时间轴导航
const moduleRefs = ref({})
const activeModule = ref(null)
let observer = null

function scrollToModule(title) {
  const el = moduleRefs.value[title]
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY
  const offset = 80 // keyword-bar height + buffer
  window.scrollTo({ top: top - offset, behavior: 'smooth' })
}

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          activeModule.value = entry.target.dataset.module
        }
      })
    },
    { rootMargin: '-80px 0px -60% 0px', threshold: 0 }
  )
  // 延迟观察，等卡片渲染完毕
  setTimeout(() => {
    Object.values(moduleRefs.value).forEach(el => {
      if (el) observer.observe(el)
    })
  }, 100)
})

onUnmounted(() => {
  observer && observer.disconnect()
})
</script>

<style scoped>
/* ── 页面（fixed 浮层，覆盖搜索内容；导航栏 z-index 更高，故从其下方起始） ── */
.results-page {
  position: fixed;
  inset: var(--nav-h, 56px) 0 0 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  background: var(--background);
  overflow-y: auto;
}

/* ── 关键词 Banner ─────────────────────── */
.keyword-bar {
  background: rgba(6, 9, 18, 0.98);
  border-bottom: 1px solid rgba(0, 212, 255, 0.15);
  padding: 14px 40px;
  flex-shrink: 0;
}
.kw-inner {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  color: var(--primary);
}
.kw-value {
  font-size: 20px;
  font-weight: 800;
  color: var(--text-primary);
  letter-spacing: 1px;
}
.kw-divider { width: 1px; height: 22px; background: rgba(0,212,255,0.2); }
.kw-stat { font-size: 13px; color: var(--text-secondary); }
.kw-stat strong { color: var(--primary); font-size: 16px; font-weight: 700; margin-right: 3px; }
.kw-badge {
  padding: 2px 10px; border-radius: 999px; font-size: 11.5px; white-space: nowrap;
  color: #c4a1ff; background: rgba(150, 90, 255, 0.14); border: 1px solid rgba(150, 90, 255, 0.36);
}
.kw-badge.demo { color: #FFD166; background: rgba(255, 209, 102, 0.1); border-color: rgba(255, 209, 102, 0.34); }
.kw-actions { margin-left: auto; display: flex; gap: 10px; }
.kw-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border-radius: 10px;
  border: 1.5px solid rgba(0,212,255,0.3);
  background: rgba(0,212,255,0.08);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
}
.kw-btn:hover { border-color: var(--primary); color: var(--primary); background: rgba(0,212,255,0.15); }
.kw-btn.primary {
  background: linear-gradient(135deg, var(--primary), #00c8d4);
  border-color: var(--primary);
  color: #020c12;
  box-shadow: 0 4px 16px rgba(0,212,255,0.3);
}
.kw-btn.primary:hover { background: linear-gradient(135deg, var(--secondary), var(--primary)); box-shadow: 0 6px 24px rgba(0,212,255,0.45); transform: translateY(-1px); }

/* ── 模块列表（竖直） ─────────────────── */
.cards-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px 40px 60px 24px;
  flex: 1;
  min-width: 0;
}

/* ── 模块卡片 ─────────────────────────── */
.module-card {
  border-left: 4px solid var(--card-color, var(--primary));
  overflow: hidden;
  transition: all 0.25s;
}
.module-card:hover { box-shadow: 0 8px 32px rgba(0,0,0,0.4), 0 0 24px rgba(0,212,255,0.08); }

/* ── 模块头部 ─────────────────────────── */
.module-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 24px;
  cursor: pointer;
  background: rgba(0,212,255,0.03);
  transition: background 0.2s;
  user-select: none;
}
.module-header:hover { background: rgba(0,212,255,0.07); }
.module-icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: rgba(0,212,255,0.08);
  border: 1.5px solid rgba(0,212,255,0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--card-color, var(--primary));
  flex-shrink: 0;
  box-shadow: 0 0 16px rgba(0,212,255,0.1);
}
.module-icon { display: flex; align-items: center; justify-content: center; }
.module-info { flex: 1; min-width: 0; }
.module-title {
  font-size: 17px;
  font-weight: 800;
  color: var(--text-primary);
  letter-spacing: 0.5px;
  margin-bottom: 5px;
}
.module-meta { display: flex; align-items: center; gap: 10px; }
.module-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0,212,255,0.1);
  border: 1px solid rgba(0,212,255,0.2);
  color: var(--card-color, var(--primary));
}
.module-abnormal-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(255,107,53,0.1);
  border: 1px solid rgba(255,107,53,0.25);
  color: #FF6B35;
}
.module-arrow { flex-shrink: 0; color: var(--text-secondary); }
.arrow-icon { transition: transform 0.25s ease; }
.arrow-icon.open { transform: rotate(180deg); color: var(--card-color, var(--primary)); }

/* ── 模块内容 ─────────────────────────── */
.module-body {
  border-top: 1px solid rgba(0,212,255,0.08);
  animation: slideDown 0.2s ease-out;
}
@keyframes slideDown { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }

/* ── 字段表格 ─────────────────────────── */
.fields-table { width: 100%; }
.ft-thead {
  display: flex;
  padding: 8px 24px;
  background: rgba(0,212,255,0.04);
  border-bottom: 1px solid rgba(0,212,255,0.08);
}
.ft-th {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-secondary);
  letter-spacing: 1.5px;
  text-transform: uppercase;
}
.ft-th:first-child { width: 180px; flex-shrink: 0; }
.ft-row {
  display: flex;
  padding: 10px 24px;
  border-bottom: 1px solid rgba(0,212,255,0.04);
  transition: background 0.15s;
}
.ft-row:hover { background: rgba(0,212,255,0.04); }
.ft-row.alt { background: rgba(0,212,255,0.02); }
.ft-key {
  width: 180px;
  flex-shrink: 0;
  font-size: 13px;
  color: var(--text-secondary);
  font-weight: 600;
  padding-right: 16px;
}
.ft-val {
  flex: 1;
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  word-break: break-all;
}
.ft-val.abnormal { color: #FF6B35; font-weight: 700; }
.abnormal-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #FF6B35;
  flex-shrink: 0;
  box-shadow: 0 0 6px rgba(255,107,53,0.5);
}

/* ── AI弹窗 ─────────────────────────── */
.ai-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.7);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(6px);
  animation: fadeIn 0.2s ease;
}
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.ai-modal {
  width: 560px;
  max-width: 90vw;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  animation: scaleIn 0.25s ease;
}
@keyframes scaleIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: none; } }
.ai-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid rgba(0,212,255,0.15);
}
.ai-modal-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 800;
  color: var(--text-primary);
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
.ai-close {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(0,212,255,0.15);
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}
.ai-close:hover { background: rgba(255,107,53,0.15); border-color: rgba(255,107,53,0.3); color: #FF6B35; }
.ai-modal-body { overflow-y: auto; flex: 1; }
.ai-report { padding: 24px; font-size: 14px; line-height: 1.8; color: var(--text-secondary); }
.ai-report h3 { font-size: 15px; font-weight: 700; color: var(--text-primary); margin: 20px 0 8px; }
.ai-report h3:first-child { margin-top: 0; }
.ai-report strong { color: var(--primary); font-weight: 700; }
.ai-report ul { padding-left: 20px; margin: 8px 0; }
.ai-report li { margin-bottom: 6px; }

/* ── 主体布局：左侧时间轴 + 右侧卡片 ─────── */
.results-body {
  display: flex;
  align-items: flex-start;
  flex: 1;
}

/* ── 左侧时间轴导航 ─────────────────────── */
.timeline-nav {
  width: 200px;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  align-self: flex-start;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  padding: 20px 0 20px 20px;
  /* 隐藏滚动条但保留功能 */
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.timeline-nav::-webkit-scrollbar { display: none; }

.tn-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 2px;
  text-transform: uppercase;
  color: var(--text-secondary);
  opacity: 0.5;
  margin-bottom: 14px;
  padding-left: 8px;
}

.tn-track {
  position: relative;
}

.tn-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 0;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.2s;
}
.tn-item:hover .tn-dot {
  transform: scale(1.4);
  box-shadow: 0 0 8px var(--tl-color, var(--primary));
}
.tn-item:hover .tn-label {
  color: var(--tl-color, var(--primary));
}
.tn-item.active .tn-dot {
  transform: scale(1.5);
  background: var(--tl-color, var(--primary));
  box-shadow: 0 0 12px var(--tl-color, var(--primary));
}
.tn-item.active .tn-label {
  color: var(--tl-color, var(--primary));
  font-weight: 700;
}
.tn-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--tl-color, var(--primary));
  border-radius: 2px;
  opacity: 0.6;
}

.tn-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgba(255,255,255,0.2);
  border: 1.5px solid var(--tl-color, var(--primary));
  flex-shrink: 0;
  transition: all 0.25s;
}
.tn-item.abnormal .tn-dot {
  border-color: #FF6B35;
}
.tn-item.active.abnormal .tn-dot {
  background: #FF6B35;
  box-shadow: 0 0 12px rgba(255,107,53,0.6);
}

.tn-line {
  position: absolute;
  left: calc(8px + 4px - 1px); /* dot center - 1px */
  top: 28px;
  width: 1px;
  height: calc(100% - 20px);
  background: rgba(255,255,255,0.06);
  z-index: 0;
}

.tn-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 160px;
  transition: color 0.2s;
  line-height: 1;
}
</style>
