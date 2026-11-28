<template>
  <div class="report-page">
    <!-- Header -->
    <header class="report-header glass">
      <div class="header-left">
        <button class="btn btn-secondary back-btn" @click="goBack">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          返回查询
        </button>
        <h1 class="report-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          AI 情报分析报告
        </h1>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" @click="exportPdf">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          导出PDF
        </button>
        <button class="btn btn-secondary" @click="printReport">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 6 2 18 2 18 9" />
            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <rect x="6" y="14" width="12" height="8" />
          </svg>
          打印
        </button>
      </div>
    </header>

    <!-- Main Content -->
    <div class="report-content">
      <!-- Sidebar - Table of Contents -->
      <aside class="report-sidebar glass">
        <h2 class="sidebar-title">目录</h2>
        <nav class="toc">
          <a
            v-for="(section, i) in tocItems"
            :key="i"
            :href="`#section-${i}`"
            class="toc-item"
            :class="{ active: activeSection === i }"
            @click.prevent="scrollToSection(i)"
          >
            <span class="toc-number">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="toc-text">{{ section }}</span>
          </a>
        </nav>

        <div class="sidebar-stats">
          <div class="stat-item">
            <span class="stat-label">数据来源</span>
            <span class="stat-value">{{ selectedCards.length }} 个模块</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">生成时间</span>
            <span class="stat-value font-mono">{{ generateTime }}</span>
          </div>
        </div>
      </aside>

      <!-- Report Body -->
      <main class="report-body">
        <!-- Loading State -->
        <div v-if="generating" class="generating-overlay">
          <div class="generating-content">
            <div class="generating-animation">
              <svg width="80" height="80" viewBox="0 0 80 80">
                <circle cx="40" cy="40" r="35" fill="none" stroke="rgba(0, 212, 255, 0.1)" stroke-width="4" />
                <circle
                  cx="40" cy="40" r="35"
                  fill="none"
                  stroke="url(#progressGradient)"
                  stroke-width="4"
                  stroke-linecap="round"
                  :stroke-dasharray="220"
                  :stroke-dashoffset="220 - (220 * progress / 100)"
                  transform="rotate(-90 40 40)"
                />
                <defs>
                  <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="var(--primary)" />
                    <stop offset="100%" stop-color="var(--secondary)" />
                  </linearGradient>
                </defs>
              </svg>
              <span class="progress-text font-mono">{{ Math.round(progress) }}%</span>
            </div>
            <p class="generating-text">{{ currentStep }}</p>
            <p class="generating-hint">正在生成分析报告，请稍候...</p>
          </div>
        </div>

        <!-- Report Content -->
        <div v-else class="report-document">
          <div class="report-meta">
            <div class="meta-badge">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              机密
            </div>
            <div class="meta-info">
              <span>生成时间：{{ generateTime }}</span>
              <span>报告编号：{{ reportId }}</span>
            </div>
          </div>

          <div class="report-markdown" v-html="renderedContent"></div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { mockApi } from '@/data/mockData'

const router = useRouter()

// State
const generating = ref(true)
const progress = ref(0)
const currentStep = ref('初始化分析引擎...')
const reportContent = ref('')
const selectedCards = ref([])
const activeSection = ref(0)

// Computed
const generateTime = computed(() => {
  return new Date().toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
})

const reportId = computed(() => {
  return 'RPT-' + Date.now().toString(36).toUpperCase()
})

const tocItems = computed(() => {
  const items = ['基础信息概览']
  const sections = ['户籍信息', '住宿信息', '人员关系分析', '出入境信息', '人员轨迹', '伴随分析', '落脚点分析', '快递分析', '车辆轨迹']
  selectedCards.value.forEach(card => {
    const idx = sections.indexOf(card)
    if (idx >= 0) {
      items.push(`2.${idx + 1} ${card}`)
    }
  })
  items.push('综合研判', '建议措施', '附件')
  return items
})

const renderedContent = computed(() => {
  if (!reportContent.value) return ''
  return markdownToHtml(reportContent.value)
})

// Markdown to HTML converter (simple)
const markdownToHtml = (md) => {
  let html = md
    // Headers
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 id="section-$&">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Code
    .replace(/`(.+?)`/g, '<code>$1</code>')
    // Tables
    .replace(/\|(.+)\|/g, (match) => {
      const cells = match.split('|').filter(c => c.trim())
      if (cells.every(c => c.trim().match(/^-+$/))) {
        return ''
      }
      const isHeader = !html.includes('</table>') || html.split('</table>').length - 1 < 1
      const tag = isHeader ? 'th' : 'td'
      return `<tr>${cells.map(c => `<${tag}>${c.trim()}</${tag}>`).join('')}</tr>`
    })
    // Blockquotes
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    // Lists
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    // Paragraphs
    .replace(/\n\n/g, '</p><p>')

  // Wrap tables
  html = html.replace(/(<tr>.*<\/tr>)+/gs, '<table>$&</table>')
  // Wrap lists
  html = html.replace(/(<li>.*<\/li>)+/g, '<ul>$&</ul>')
  // Wrap paragraphs
  html = '<p>' + html + '</p>'
  // Clean up
  html = html.replace(/<p><\/p>/g, '')
  html = html.replace(/<p>(<h[1-3]>)/g, '$1')
  html = html.replace(/(<\/h[1-3]>)<\/p>/g, '$1')
  html = html.replace(/<p>(<table>)/g, '$1')
  html = html.replace(/(<\/table>)<\/p>/g, '$1')
  html = html.replace(/<p>(<ul>)/g, '$1')
  html = html.replace(/(<\/ul>)<\/p>/g, '$1')
  html = html.replace(/<p>(<blockquote>)/g, '$1')
  html = html.replace(/(<\/blockquote>)<\/p>/g, '$1')

  return html
}

// Generate report
const generateReport = async () => {
  const steps = [
    '初始化分析引擎...',
    '加载数据模块...',
    '构建关系图谱...',
    '分析行为模式...',
    '生成研判结论...',
    '整理报告内容...',
    '完成'
  ]

  for (let i = 0; i < steps.length; i++) {
    currentStep.value = steps[i]
    progress.value = (i / (steps.length - 1)) * 100

    if (i < steps.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 400))
    }
  }

  try {
    const result = await mockApi.generateReport(selectedCards.value)
    reportContent.value = result.content
  } catch (error) {
    console.error('Failed to generate report:', error)
    reportContent.value = '# 生成失败\n\n请返回重新生成报告。'
  }

  generating.value = false
}

// Navigation
const goBack = () => {
  router.push('/query')
}

const scrollToSection = (index) => {
  activeSection.value = index
  const element = document.getElementById(`section-${index}`)
  if (element) {
    element.scrollIntoView({ behavior: 'smooth' })
  }
}

const exportPdf = () => {
  alert('PDF导出功能需要后端支持')
}

const printReport = () => {
  window.print()
}

onMounted(() => {
  const savedData = localStorage.getItem('reportData')
  if (savedData) {
    selectedCards.value = JSON.parse(savedData)
  }

  // Start generating after a short delay
  setTimeout(generateReport, 500)
})
</script>

<style scoped>
.report-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--background);
}

.report-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.2);
  position: sticky;
  top: 0;
  z-index: 100;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 20px;
}

.back-btn {
  padding: 8px 16px;
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.report-title {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 18px;
  font-weight: 600;
  color: var(--primary);
}

.header-actions {
  display: flex;
  gap: 12px;
}

.header-actions .btn {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  padding: 8px 16px;
}

/* Main Content */
.report-content {
  flex: 1;
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 24px;
  padding: 24px;
}

/* Sidebar */
.report-sidebar {
  height: fit-content;
  position: sticky;
  top: 88px;
  padding: 20px;
}

.sidebar-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--primary);
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.1);
}

.toc {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.toc-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  text-decoration: none;
  color: var(--text-secondary);
  font-size: 13px;
  transition: all 0.3s;
}

.toc-item:hover {
  background: rgba(0, 212, 255, 0.05);
  color: var(--primary);
}

.toc-item.active {
  background: rgba(0, 212, 255, 0.1);
  color: var(--primary);
}

.toc-number {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  color: var(--text-muted);
  min-width: 24px;
}

.toc-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-stats {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid rgba(0, 212, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stat-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-label {
  font-size: 11px;
  color: var(--text-muted);
}

.stat-value {
  font-size: 13px;
  color: var(--text-primary);
}

/* Report Body */
.report-body {
  position: relative;
}

.generating-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 14, 26, 0.95);
  border-radius: 16px;
  z-index: 10;
}

.generating-content {
  text-align: center;
}

.generating-animation {
  position: relative;
  width: 80px;
  height: 80px;
  margin: 0 auto 24px;
}

.generating-animation svg {
  animation: rotate 2s linear infinite;
}

@keyframes rotate {
  100% {
    transform: rotate(360deg);
    transform-origin: center;
  }
}

.progress-text {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 600;
  color: var(--primary);
}

.generating-text {
  font-size: 16px;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.generating-hint {
  font-size: 13px;
  color: var(--text-muted);
}

/* Report Document */
.report-document {
  background: var(--card-bg);
  border: 1px solid rgba(0, 212, 255, 0.2);
  border-radius: 16px;
  padding: 48px;
  min-height: 800px;
}

.report-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 40px;
  padding-bottom: 24px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.1);
}

.meta-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background: rgba(255, 107, 53, 0.1);
  border: 1px solid rgba(255, 107, 53, 0.3);
  border-radius: 20px;
  color: var(--accent);
  font-size: 12px;
  font-weight: 500;
}

.meta-info {
  display: flex;
  gap: 24px;
  font-size: 12px;
  color: var(--text-muted);
}

/* Markdown Styles */
.report-markdown {
  color: var(--text-primary);
  line-height: 1.8;
}

.report-markdown :deep(h1) {
  font-size: 24px;
  font-weight: 700;
  color: var(--primary);
  margin: 32px 0 20px;
  padding-bottom: 12px;
  border-bottom: 2px solid rgba(0, 212, 255, 0.2);
}

.report-markdown :deep(h2) {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 28px 0 16px;
  padding-left: 12px;
  border-left: 3px solid var(--primary);
}

.report-markdown :deep(h3) {
  font-size: 15px;
  font-weight: 600;
  color: var(--secondary);
  margin: 20px 0 12px;
}

.report-markdown :deep(p) {
  margin: 12px 0;
  color: var(--text-secondary);
}

.report-markdown :deep(strong) {
  color: var(--text-primary);
  font-weight: 600;
}

.report-markdown :deep(code) {
  font-family: 'JetBrains Mono', monospace;
  background: rgba(0, 212, 255, 0.1);
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 13px;
  color: var(--primary);
}

.report-markdown :deep(blockquote) {
  margin: 20px 0;
  padding: 16px 20px;
  background: rgba(0, 212, 255, 0.05);
  border-left: 4px solid var(--primary);
  border-radius: 0 8px 8px 0;
  color: var(--text-secondary);
  font-style: italic;
}

.report-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0;
  font-size: 13px;
}

.report-markdown :deep(th),
.report-markdown :deep(td) {
  padding: 12px 16px;
  text-align: left;
  border: 1px solid rgba(0, 212, 255, 0.1);
}

.report-markdown :deep(th) {
  background: rgba(0, 212, 255, 0.1);
  color: var(--primary);
  font-weight: 600;
}

.report-markdown :deep(td) {
  color: var(--text-secondary);
}

.report-markdown :deep(tr:hover td) {
  background: rgba(0, 212, 255, 0.03);
}

.report-markdown :deep(ul) {
  margin: 12px 0;
  padding-left: 24px;
  list-style: none;
}

.report-markdown :deep(li) {
  position: relative;
  padding: 6px 0;
  color: var(--text-secondary);
}

.report-markdown :deep(li)::before {
  content: '';
  position: absolute;
  left: -16px;
  top: 14px;
  width: 6px;
  height: 6px;
  background: var(--primary);
  border-radius: 50%;
}

/* Print Styles */
@media print {
  .report-header,
  .report-sidebar {
    display: none;
  }

  .report-content {
    grid-template-columns: 1fr;
  }

  .report-document {
    border: none;
    padding: 0;
  }
}

/* Responsive */
@media (max-width: 900px) {
  .report-content {
    grid-template-columns: 1fr;
  }

  .report-sidebar {
    position: relative;
    top: 0;
  }

  .report-meta {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
}
</style>
