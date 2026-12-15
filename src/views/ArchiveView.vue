<template>
  <div class="archive-page">

    <AppHeader active="archive">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">人员轨迹</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">

      <!-- ── 上传区 ───────────────────────────── -->
      <section class="panel upload-panel">
        <div class="panel-header">
          <div class="panel-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="17 8 12 3 7 8"/>
              <line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
            人员名单上传
            <span class="panel-count">{{ roster.rows.length ? roster.rows.length + ' 条' : '未上传' }}</span>
          </div>
          <div class="header-right">
            <span class="upload-tip">人员名单批量信息，支持 csv、xls、xlsx</span>
          </div>
        </div>

        <div class="upload-body">
          <RosterDropZone
            :file-name="roster.fileName"
            :row-count="roster.rows.length"
            :size="roster.size"
            @file="onRosterFile"
          />
          <div class="config-side">
            <DifyWorkflowPanel
              v-model="difyWorkflowId"
              v-model:file-var="fileVar"
              v-model:extra-inputs="extraInputs"
              v-model:template-cols="templateCols"
            />
            <CacheConfigPanel
              v-model="cacheEnabled"
              :cache-info="cacheInfo"
              @clear="clearCache"
            />
          </div>
        </div>

        <!-- 解析结果预览 -->
        <RosterPreview
          v-if="roster.rows.length"
          :roster="roster"
          :detected-keys="detectedKeys"
        />

        <!-- 错误提示 -->
        <div v-if="parseError" class="inline-error">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {{ parseError }}
        </div>
      </section>

      <!-- ── 提取区 ───────────────────────────── -->
      <section class="panel extract-panel">
        <div class="panel-header">
          <div class="panel-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/>
              <path d="M12 8v4m0 4h.01"/>
            </svg>
            大模型分析提取
            <span v-if="records.length" class="panel-count">{{ records.length }} 条轨迹</span>
          </div>
          <div class="header-right">
            <!-- 有关联工作流才走真实提取，否则给出明确提示 -->
            <span v-if="!useRealApi" class="extract-hint">未关联 Dify 工作流</span>
            <button class="extract-btn" :disabled="extracting" @click="runExtract">
              <span v-if="!extracting" class="flex-center">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/>
                  <path d="M12 8v4m0 4h.01"/>
                </svg>
                {{ useRealApi ? '开始提取轨迹' : '载入模拟轨迹' }}
              </span>
              <span v-else class="flex-center">
                <span class="mini-spinner dark"></span>
                提取中 {{ extractProgress }}%
              </span>
            </button>
          </div>
        </div>

        <div class="extract-body">
          <!-- 空态 / 提取中 / 失败独占态 -->
          <ExtractStates
            v-if="extractMode !== 'list'"
            :mode="extractMode"
            :title="emptyTitle"
            :desc="extractMode === 'error' ? extractError : emptyDesc"
            :progress="extractProgress"
            :processed="processedCount"
            :total="roster.rows.length"
            @retry="runExtract"
            @use-mock="runMockExtract({ reason: '已改用本地模拟轨迹数据' })"
          />

          <!-- 轨迹列表 -->
          <div v-else class="tracks-wrap">
            <!-- 已有结果时的增量失败提示 -->
            <div v-if="extractError" class="inline-error in-list">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              本次提取失败（下方为上次成功结果）：{{ extractError }}
              <button class="inline-retry" @click="runExtract">重试</button>
            </div>

            <TracksToolbar
              v-model:filter-region="filterRegion"
              v-model:filter-person="filterPerson"
              v-model:keyword="keyword"
              :region-options="regionOptions"
              :person-options="personOptions"
              :shown="filteredRecords.length"
              :total="records.length"
              @export-xlsx="doExportXlsx(filteredRecords)"
              @export-csv="doExportCsv(filteredRecords)"
              @export-zip="doExportZip(filteredRecords)"
            />

            <!-- 表格 -->
            <TracksTable :rows="filteredRecords" :photo-state="photoState" @open="openPhoto" @mark="markPhoto" />

            <!-- 大模型整批研判 -->
            <section class="analysis">
              <header class="an-head">
                <h3 class="an-title">大模型研判</h3>
                <span v-if="analyzeModel" class="an-model">{{ analyzeModel.name }}</span>
                <span v-else class="an-model bad">未配置可用大模型</span>
                <span class="an-gap"></span>
                <button v-if="analyzing" class="an-btn" type="button" @click="stopAnalyze">停止</button>
                <button v-else class="an-btn primary" type="button" :disabled="!records.length" @click="runAnalyze">
                  整批研判
                </button>
              </header>
              <p v-if="analysisError" class="an-err">{{ analysisError }}</p>
              <pre v-if="analysis" class="an-body">{{ analysis }}</pre>
              <p v-else-if="!analysisError" class="an-empty">
                基于当前 {{ records.length }} 条轨迹，输出整体结论、人员活动特征与待核查线索
              </p>
            </section>
          </div>
        </div>
      </section>

    </div>

    <!-- 图片灯箱 -->
    <Teleport to="body">
      <div v-if="previewRecord" class="lightbox" @click.self="previewRecord = null">
        <button class="lightbox-close" @click="previewRecord = null">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
        <div class="lightbox-inner">
          <img
            :src="previewRecord.photo || PLACEHOLDER_IMG"
            class="lightbox-img"
            :class="{ placeholder: !previewRecord.photo || photoState(previewRecord) === 'failed' }"
            alt="轨迹照片"
            @error="e => { e.target.src = PLACEHOLDER_IMG }"
          />
          <div class="lightbox-meta">
            <div class="lm-row"><span>时间</span><b>{{ previewRecord.time || '—' }}</b></div>
            <div class="lm-row"><span>地点</span><b>{{ previewRecord.location || '—' }}</b></div>
            <div class="lm-row"><span>区域</span><b>{{ previewRecord.region || '—' }}</b></div>
            <div class="lm-row"><span>人员</span><b>{{ previewRecord.person || '—' }}</b></div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { PLACEHOLDER_IMG } from '@/utils/excel'
import { useArchiveRoster } from '@/composables/useArchiveRoster'
import { useMatchTest } from '@/composables/useMatchTest'
import { useArchiveExtract } from '@/composables/useArchiveExtract'
import RosterDropZone from '@/components/archive/RosterDropZone.vue'
import DifyWorkflowPanel from '@/components/archive/DifyWorkflowPanel.vue'
import CacheConfigPanel from '@/components/archive/CacheConfigPanel.vue'
import RosterPreview from '@/components/archive/RosterPreview.vue'
import ExtractStates from '@/components/archive/ExtractStates.vue'
import TracksToolbar from '@/components/archive/TracksToolbar.vue'
import TracksTable from '@/components/archive/TracksTable.vue'

// 提取结果由名单与提取流程共享：名单负责缓存恢复 / 清空，提取负责写入
const records = ref([])
/** 名单原始文件：CSV 模式要把它原样上传给 Dify 工作流 */
const rosterFile = ref(null)

const rosterStore = useArchiveRoster({
  records,
  // 名单被替换时需重置提取进度与错误，用惰性引用避免初始化循环依赖
  onRosterReplaced: () => extractStore.onRosterReplaced()
})
const matchStore = useMatchTest()
const extractStore = useArchiveExtract({ roster: rosterStore, match: matchStore, records, rosterFile })

const {
  parseError, roster, detectedKeys, cacheEnabled, cacheInfo,
  handleFile, restoreCache, clearCache, markPhoto, photoState,
  startPhotoWatchdog, stopPhotoWatchdog
} = rosterStore
const { difyWorkflowId, fileVar, extraInputs, templateCols } = matchStore
const {
  extracting, extractProgress, processedCount, extractError, useRealApi,
  runExtract, runMockExtract, doExportXlsx, doExportCsv, doExportZip,
  analyzing, analysis, analysisError, analyzeModel, runAnalyze, stopAnalyze, abort
} = extractStore

/** 上传入口：留存原始文件供 Dify 上传，其余交给名单解析 */
function onRosterFile(file) {
  rosterFile.value = file || null
  handleFile(file)
}

const filterRegion = ref('')
const filterPerson = ref('')
const keyword = ref('')
const previewRecord = ref(null)

/** 提取区当前展示的形态：空态 / 提取中 / 失败独占 / 结果列表 */
const extractMode = computed(() => {
  if (!records.value.length && !extracting.value && !extractError.value) return 'empty'
  if (extracting.value) return 'busy'
  if (extractError.value && !records.value.length) return 'error'
  return 'list'
})

// 空态文案：区分「有名单待提取」与「未上传可直接点按钮看示例」
const emptyTitle = computed(() =>
  roster.value.rows.length ? '待提取' : '点击右上角「载入模拟轨迹」'
)
const emptyDesc = computed(() =>
  roster.value.rows.length
    ? `名单已就绪（${roster.value.rows.length} 条），点击右上角「开始提取轨迹」，由关联的 Dify 工作流批量解析轨迹`
    : '可直接点击右上角「载入模拟轨迹」体验完整效果；上传 CSV / XLS / XLSX 名单并关联 Dify 工作流后，将走真实提取'
)

const regionOptions = computed(() => [...new Set(records.value.map(r => r.region).filter(Boolean))].sort())
const personOptions = computed(() => [...new Set(records.value.map(r => r.person).filter(Boolean))].sort())

const filteredRecords = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return records.value.filter(r => {
    if (filterRegion.value && r.region !== filterRegion.value) return false
    if (filterPerson.value && r.person !== filterPerson.value) return false
    if (kw) {
      const hay = `${r.time} ${r.location} ${r.region} ${r.person}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

function openPhoto(r) {
  // 仍在加载或已失败时不放大，避免打开空白图
  if (!r.photo || photoState(r) === 'failed') return
  previewRecord.value = r
}

function onKeydown(e) {
  if (e.key === 'Escape') previewRecord.value = null
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  restoreCache()
  startPhotoWatchdog()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  stopPhotoWatchdog()
  abort()
})
</script>

<style scoped>
/* ── 页面 ─────────────────────────────── */
.archive-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(ellipse 80% 50% at 15% -5%, rgba(0, 212, 255, 0.10) 0%, transparent 60%),
    radial-gradient(ellipse 60% 45% at 90% 10%, rgba(0, 255, 136, 0.05) 0%, transparent 60%),
    var(--background);
}
.archive-page::before {
  content: '';
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background-image: linear-gradient(rgba(0,212,255,0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0,212,255,0.035) 1px, transparent 1px);
  background-size: 40px 40px;
}
/* 品牌标题样式统一在 styles/global.css，此处不再重复定义 */

.content-wrapper {
  flex: 1; display: flex; flex-direction: column; gap: 18px;
  padding: 22px 40px 48px; max-width: 1440px; width: 100%; margin: 0 auto;
  box-sizing: border-box; position: relative; z-index: 1;
}

/* ── 通用面板 ─────────────────────────── */
.panel {
  background: rgba(8, 11, 22, 0.85);
  border: 1px solid rgba(0, 212, 255, 0.18);
  border-radius: 16px;
  backdrop-filter: blur(16px);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}
.panel-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 22px; border-bottom: 1px solid rgba(0, 212, 255, 0.1);
}
.panel-title { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; color: var(--primary); }
.panel-count {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 24px; height: 22px; padding: 0 8px; border-radius: 999px;
  background: rgba(0, 212, 255, 0.18); color: var(--primary); font-size: 12px; font-weight: 700;
}
.header-right { display: flex; align-items: center; gap: 12px; }
.upload-tip { font-size: 13px; color: var(--text-secondary); }

/* ── 上传区 ───────────────────────────── */
.upload-body {
  display: grid;
  grid-template-columns: minmax(320px, 1fr) minmax(340px, 1.05fr);
  gap: 22px;
  padding: 20px 22px;
}
/* ── 配置侧栏 ─────────────────────────── */
.config-side { display: flex; flex-direction: column; gap: 20px; }

.inline-error {
  display: flex; align-items: center; gap: 8px; margin: 0 22px 18px;
  padding: 11px 14px; border-radius: 10px;
  background: rgba(255, 71, 87, 0.1); border: 1px solid rgba(255, 71, 87, 0.3);
  color: #FF4757; font-size: 13px;
}
.inline-error.in-list { margin: 0; align-items: flex-start; line-height: 1.6; }
.inline-retry {
  margin-left: auto; flex-shrink: 0; padding: 4px 12px; border-radius: 6px;
  background: rgba(255, 71, 87, 0.14); border: 1px solid rgba(255, 71, 87, 0.35);
  color: #FF4757; font-size: 12px; cursor: pointer; font-family: inherit; transition: all 0.2s;
}
.inline-retry:hover { background: rgba(255, 71, 87, 0.25); }

/* ── 提取区 ───────────────────────────── */
.extract-btn {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 22px; border-radius: 10px; border: none;
  background: linear-gradient(135deg, var(--primary), #00c8d4);
  color: #020c12; font-size: 14px; font-weight: 800; cursor: pointer;
  transition: all 0.25s; font-family: inherit; letter-spacing: 1px;
  box-shadow: 0 4px 16px rgba(0, 212, 255, 0.3);
}
.extract-btn:hover:not(:disabled) { background: linear-gradient(135deg, var(--secondary), var(--primary)); box-shadow: 0 6px 24px rgba(0, 212, 255, 0.45); transform: translateY(-1px); }
.extract-btn:disabled { opacity: 0.4; cursor: not-allowed; box-shadow: none; }
.extract-hint {
  display: inline-flex; align-items: center; padding: 4px 12px; border-radius: 999px;
  background: rgba(255, 165, 2, 0.1); border: 1px solid rgba(255, 165, 2, 0.3);
  color: #FFA502; font-size: 12px; font-weight: 600; white-space: nowrap;
}
.extract-body { padding: 20px 22px 22px; }

/* ── 轨迹列表 ─────────────────────────── */
.tracks-wrap { display: flex; flex-direction: column; gap: 14px; }

/* ── 大模型研判 ───────────────────────── */
.analysis {
  margin-top: 6px; padding: 14px; border-radius: 12px;
  background: rgba(0, 212, 255, 0.04); border: 1px solid rgba(0, 212, 255, 0.18);
}
.an-head { display: flex; align-items: center; gap: 10px; }
.an-title { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--primary); }
.an-model { font-size: 11.5px; color: var(--text-muted); }
.an-model.bad { color: #FFA502; }
.an-gap { flex: 1; }
.an-btn {
  height: 28px; padding: 0 14px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 12px;
  color: var(--text-secondary); background: transparent; border: 1px solid rgba(255, 255, 255, 0.16);
}
.an-btn:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.45); background: rgba(0, 212, 255, 0.1); }
.an-btn.primary { color: var(--primary); background: rgba(0, 212, 255, 0.14); border-color: rgba(0, 212, 255, 0.4); }
.an-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.an-body {
  margin: 12px 0 0; padding: 12px 14px; border-radius: 10px; max-height: 420px; overflow: auto;
  background: rgba(0, 0, 0, 0.32); border: 1px solid rgba(255, 255, 255, 0.06);
  font-family: inherit; font-size: 13px; line-height: 1.75; color: var(--text-primary); white-space: pre-wrap;
}
.an-empty { margin: 10px 0 0; font-size: 12px; color: var(--text-muted); }
.an-err { margin: 10px 0 0; font-size: 12px; color: #FF4757; }

/* ── 灯箱 ─────────────────────────────── */
.lightbox {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(2, 6, 14, 0.9); backdrop-filter: blur(8px);
  display: flex; align-items: center; justify-content: center; padding: 40px;
  animation: fadeIn 0.2s ease;
}
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.lightbox-inner {
  display: flex; flex-direction: column; gap: 16px; align-items: center;
  max-width: min(900px, 92vw); max-height: 90vh;
}
.lightbox-img {
  max-width: 100%; max-height: 66vh; object-fit: contain;
  border-radius: 14px; border: 1px solid rgba(0, 212, 255, 0.3);
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.6);
}
.lightbox-img.placeholder { opacity: 0.6; border-style: dashed; }
.lightbox-meta { display: flex; gap: 26px; flex-wrap: wrap; justify-content: center; }
.lm-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.lm-row span { color: var(--text-secondary); }
.lm-row b { color: var(--primary); font-weight: 600; }
.lightbox-close {
  position: absolute; top: 24px; right: 24px; width: 40px; height: 40px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 107, 53, 0.3);
  color: #FF6B35; cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: all 0.2s;
}
.lightbox-close:hover { background: rgba(255, 107, 53, 0.18); }

/* ── 通用 ─────────────────────────────── */
.flex-center { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.mini-spinner { width: 14px; height: 14px; border: 2px solid rgba(0, 212, 255, 0.3); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.7s linear infinite; }
.mini-spinner.dark { border-color: rgba(2, 12, 18, 0.3); border-top-color: #020c12; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 900px) {
  .upload-body { grid-template-columns: 1fr; }
  .content-wrapper { padding: 18px 20px 40px; }
}
</style>
