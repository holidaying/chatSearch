<template>
  <div class="archive-page">

    <AppHeader active="archive">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">人员轨迹</h1>
          <p class="navbar-sub">Person Trajectory Archive</p>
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
            <span class="upload-tip">人员名单的批量信息，支持 xls、xlsx</span>
          </div>
        </div>

        <div class="upload-body">
          <!-- 拖拽区 -->
          <div
            class="drop-zone"
            :class="{ dragging: dragOver, 'has-file': !!roster.rows.length }"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
            @click="triggerPick"
          >
            <input ref="fileInput" type="file" :accept="ACCEPT_ATTR" class="file-input" @change="onPick" />
            <template v-if="!roster.rows.length">
              <div class="dz-icon">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <line x1="9" y1="13" x2="15" y2="13"/>
                  <line x1="9" y1="17" x2="13" y2="17"/>
                </svg>
              </div>
              <div class="dz-title">拖拽文件到此处，或<span class="dz-link">点击选择</span></div>
              <div class="dz-desc">支持 .xls / .xlsx 格式的人员名单批量信息</div>
            </template>
            <template v-else>
              <div class="dz-icon ok">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <polyline points="9 15 11 17 15 13"/>
                </svg>
              </div>
              <div class="dz-title">{{ roster.fileName }}</div>
              <div class="dz-desc">
                {{ roster.rows.length }} 条人员记录 · {{ formatSize(roster.size) }} · 点击可重新选择
              </div>
            </template>
          </div>

          <!-- 配置区 -->
          <div class="config-side">
            <!-- API 地址 -->
            <div class="field-block">
              <label class="field-label">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="2" y1="12" x2="22" y2="12"/>
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                </svg>
                API 地址
              </label>
              <div class="api-row">
                <input
                  v-model="apiUrl"
                  class="api-input"
                  :class="{ error: apiError }"
                  type="text"
                  placeholder="https://api.example.com/v1/archive/extract"
                  spellcheck="false"
                />
                <button class="api-test-btn" :disabled="testing" @click="testApi">
                  <span v-if="!testing">测试</span>
                  <span v-else class="flex-center"><span class="mini-spinner"></span></span>
                </button>
              </div>
              <div class="field-hint">
                <span v-if="apiError" class="hint-error">{{ apiError }}</span>
                <span v-else-if="apiOk" class="hint-ok">接口连通性正常</span>
                <span v-else>POST JSON：{ persons: [...] }，返回时间 / 地点 / 照片 / 区域</span>
              </div>
            </div>

            <!-- 本地缓存 -->
            <div class="field-block">
              <label class="field-label">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3"/>
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
                </svg>
                本地缓存
              </label>
              <label class="switch-row">
                <input type="checkbox" v-model="cacheEnabled" class="switch-input" />
                <span class="switch-track"><span class="switch-thumb"></span></span>
                <span class="switch-text">
                  缓存到本地
                  <em>名单与提取结果写入 IndexedDB，刷新后自动恢复</em>
                </span>
              </label>
              <div class="cache-meta">
                <span v-if="cacheInfo.lastSaved" class="cache-time">
                  上次缓存：{{ cacheInfo.lastSaved }}（{{ cacheInfo.records }} 条）
                </span>
                <span v-else class="cache-time dim">尚未缓存</span>
                <button class="clear-cache-btn" :disabled="!cacheInfo.lastSaved" @click="clearCache">清除缓存</button>
              </div>
            </div>
          </div>
        </div>

        <!-- 解析结果预览 -->
        <div v-if="roster.rows.length" class="roster-preview">
          <div class="preview-head">
            <span class="preview-title">名单预览（前 5 条）</span>
            <div class="preview-head-right">
              <span class="preview-cols">识别字段：{{ detectedKeys.name || '姓名未识别' }} / {{ detectedKeys.idCard || '身份证未识别' }} / {{ detectedKeys.phone || '手机号未识别' }}</span>
            </div>
          </div>
          <div class="preview-table-wrap">
            <table class="preview-table">
              <thead>
                <tr>
                  <th v-for="h in roster.headers" :key="h">{{ h }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in roster.rows.slice(0, 5)" :key="i">
                  <td v-for="h in roster.headers" :key="h">{{ formatCell(r[h]) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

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
            <!-- 有名单且配置了 API 才走真实提取，否则载入模拟数据 -->
            <span v-if="!useRealApi" class="extract-hint">当前将载入模拟数据</span>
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
          <!-- 空态 -->
          <div v-if="!records.length && !extracting && !extractError" class="extract-empty">
            <div class="ee-icon">
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/>
                <circle cx="12" cy="10" r="3"/>
              </svg>
            </div>
            <div class="ee-title">{{ emptyTitle }}</div>
            <div class="ee-desc">{{ emptyDesc }}</div>
          </div>

          <!-- 提取中 -->
          <div v-else-if="extracting" class="extract-empty">
            <div class="ee-icon busy">
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <path d="M12 2v4M12 18v4M4.9 4.9l2.9 2.9M16.2 16.2l2.9 2.9M2 12h4M18 12h4M4.9 19.1l2.9-2.9M16.2 7.8l2.9-2.9"/>
              </svg>
            </div>
            <div class="ee-title">大模型分析中…</div>
            <div class="progress-track"><div class="progress-fill" :style="{ width: extractProgress + '%' }"></div></div>
            <div class="ee-desc">已处理 {{ processedCount }} / {{ roster.rows.length }} 条人员记录</div>
          </div>

          <!-- 提取失败（无历史结果时独占展示） -->
          <div v-else-if="extractError && !records.length" class="extract-empty">
            <div class="ee-icon warn">
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div class="ee-title">提取失败</div>
            <div class="ee-desc err">{{ extractError }}</div>
            <div class="ee-actions">
              <button class="ghost-btn" @click="runExtract">重试</button>
              <button class="ghost-btn" @click="runMockExtract({ reason: '已改用本地模拟轨迹数据' })">使用本地模拟数据</button>
            </div>
          </div>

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
            <!-- 工具条 -->
            <div class="tracks-toolbar">
              <div class="toolbar-left">
                <div class="filter-group">
                  <select v-model="filterRegion" class="filter-select">
                    <option value="">全部区域</option>
                    <option v-for="r in regionOptions" :key="r" :value="r">{{ r }}</option>
                  </select>
                  <select v-model="filterPerson" class="filter-select">
                    <option value="">全部人员</option>
                    <option v-for="p in personOptions" :key="p" :value="p">{{ p }}</option>
                  </select>
                  <input v-model="keyword" class="filter-input" type="text" placeholder="搜索时间 / 地点…" />
                </div>
                <span class="result-count">共 {{ filteredRecords.length }} 条{{ filteredRecords.length !== records.length ? ` / ${records.length}` : '' }}</span>
              </div>
              <div class="toolbar-right">
                <button class="export-btn" :disabled="!filteredRecords.length" @click="doExportXlsx">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                  导出 XLSX
                </button>
                <button class="export-btn" :disabled="!filteredRecords.length" @click="doExportCsv">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                  导出 CSV
                </button>
              </div>
            </div>

            <!-- 表格 -->
            <div class="tracks-table-wrap">
              <table class="tracks-table">
                <thead>
                  <tr>
                    <th class="col-idx">#</th>
                    <th class="col-time">时间</th>
                    <th class="col-loc">地点</th>
                    <th class="col-photo">照片</th>
                    <th class="col-region">区域</th>
                    <th class="col-person">人员</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(r, i) in filteredRecords" :key="i" @click="openPhoto(r)">
                    <td class="td-idx">{{ i + 1 }}</td>
                    <td class="td-time font-mono">{{ r.time || '—' }}</td>
                    <td class="td-loc">{{ r.location || '—' }}</td>
                    <td class="td-photo">
                      <div class="photo-cell" :class="cellState(r)">
                        <!-- 有照片：真实图，加载中显示骨架，失败则露出占位底纹 -->
                        <img
                          v-if="r.photo"
                          :src="r.photo"
                          class="photo-thumb"
                          :class="{ loading: photoState(r) === 'loading', failed: photoState(r) === 'failed' }"
                          :alt="r.person || '轨迹照片'"
                          loading="lazy"
                          @load="markPhoto(r, 'loaded')"
                          @error="markPhoto(r, 'failed')"
                        />
                        <!-- 加载中：骨架 shimmer -->
                        <div v-if="r.photo && photoState(r) === 'loading'" class="photo-skeleton"></div>
                        <!-- 无照片：占位图 -->
                        <img
                          v-if="!r.photo"
                          :src="PLACEHOLDER_IMG"
                          class="photo-thumb placeholder"
                          :alt="r.person || '无照片'"
                        />
                        <span v-if="!r.photo" class="photo-empty">无</span>
                      </div>
                    </td>
                    <td class="td-region">
                      <span v-if="r.region" class="region-tag">{{ r.region }}</span>
                      <span v-else class="muted">—</span>
                    </td>
                    <td class="td-person">{{ r.person || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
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

    <!-- 提示条 -->
    <Teleport to="body">
      <Transition name="toast">
        <div v-if="toast" class="toast-bar" :class="toast.type">{{ toast.msg }}</div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import {
  ACCEPT_ATTR, checkExtension, parseRosterFile, detectPersonKeys,
  exportXlsx, exportCsv, PLACEHOLDER_IMG
} from '@/utils/excel'
import { requestExtraction, mockExtraction, DEFAULT_API_URL } from '@/api/archive'
import { idbSet, idbGet, idbDel } from '@/utils/idb'

const CACHE_ROSTER = 'roster'
const CACHE_RECORDS = 'records'
const CACHE_META = 'meta'

const fileInput = ref(null)
const dragOver = ref(false)
const parseError = ref('')
const roster = ref({ headers: [], rows: [], fileName: '', size: 0 })

const apiUrl = ref(localStorage.getItem('archive_api_url') || DEFAULT_API_URL)
const apiError = ref('')
const apiOk = ref(false)
const testing = ref(false)

const cacheEnabled = ref(localStorage.getItem('archive_cache_enabled') !== 'false')
const cacheInfo = ref({ lastSaved: '', records: 0 })

const records = ref([])
const extracting = ref(false)
const extractProgress = ref(0)
const processedCount = ref(0)
const extractError = ref('')

const filterRegion = ref('')
const filterPerson = ref('')
const keyword = ref('')

const previewRecord = ref(null)
const toast = ref(null)
// 图片加载状态：url → loading | loaded | failed
const photoStatus = ref(new Map())

let toastTimer = null
let extractAbort = null

const detectedKeys = computed(() => detectPersonKeys(roster.value.headers))

// 是否走真实接口：需同时满足「名单就绪」和「API 地址已配置」
const useRealApi = computed(() =>
  roster.value.rows.length > 0 && apiUrl.value.trim() !== ''
)

// 空态文案：区分「有名单待提取」与「未上传可直接点按钮看示例」
const emptyTitle = computed(() =>
  roster.value.rows.length ? '待提取' : '点击右上角「载入模拟轨迹」'
)
const emptyDesc = computed(() =>
  roster.value.rows.length
    ? `名单已就绪（${roster.value.rows.length} 条），点击右上角「开始提取轨迹」，由大模型提取时间、地点、照片、区域`
    : '可直接点击右上角「载入模拟轨迹」体验完整效果；上传 xls / xlsx 人员名单后，将改为调用大模型接口真实提取'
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

/* ── 提示 ─────────────────────────────── */
function showToast(msg, type = 'info') {
  toast.value = { msg, type }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = null }, 3200)
}

/* ── 上传与解析 ─────────────────────────── */
function triggerPick() {
  fileInput.value?.click()
}

function onPick(e) {
  const f = e.target.files?.[0]
  if (f) handleFile(f)
  e.target.value = ''
}

function onDrop(e) {
  dragOver.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) handleFile(f)
}

async function handleFile(file) {
  parseError.value = ''
  const chk = checkExtension(file)
  if (!chk.ok) {
    parseError.value = chk.msg
    return
  }
  try {
    const parsed = await parseRosterFile(file)
    if (!parsed.rows.length) {
      parseError.value = '文件解析成功，但未读取到有效数据行'
      return
    }
    roster.value = parsed
    records.value = []
    extractError.value = ''
    extractProgress.value = 0
    showToast(`已解析 ${parsed.rows.length} 条人员记录`, 'success')
    if (cacheEnabled.value) saveCache(CACHE_ROSTER, parsed)
  } catch (e) {
    parseError.value = `解析失败：${e?.message || e}`
  }
}

/* ── API 连通性测试 ─────────────────────── */
async function testApi() {
  apiError.value = ''
  apiOk.value = false
  const url = apiUrl.value.trim()
  if (!url) {
    apiError.value = 'API 地址不能为空'
    return
  }
  testing.value = true
  try {
    // 用空名单做一次轻量探测，避免污染真实数据
    const res = await requestExtraction({ apiUrl: url, persons: [], fields: FIELDS })
    if (res.error && /HTTP 4\d\d|HTTP 5\d\d/.test(res.error)) {
      apiError.value = res.error
    } else {
      apiOk.value = true
      showToast('接口连通性正常', 'success')
    }
  } catch (e) {
    apiError.value = e?.message || String(e)
  } finally {
    testing.value = false
  }
}

/* ── 提取 ─────────────────────────────── */
const FIELDS = ['时间', '地点', '照片', '区域']

/**
 * 提取入口：按钮默认可点击
 * - 名单就绪 + API 地址有效 → 调用真实大模型接口
 * - 未上传名单            → 直接灌入模拟轨迹（便于演示/试用）
 * - 接口调用失败          → 展示错误并提供「使用本地模拟数据」降级入口
 */
async function runExtract() {
  if (extracting.value) return

  // 未上传名单时，直接用模拟数据填充
  if (!roster.value.rows.length) {
    runMockExtract({ silent: false, reason: '未上传名单，已载入模拟轨迹数据' })
    return
  }

  // API 地址为空时，无法调真实接口，同样走模拟数据
  if (!apiUrl.value.trim()) {
    runMockExtract({ silent: false, reason: '未配置 API 地址，已载入模拟轨迹数据' })
    return
  }

  extracting.value = true
  extractError.value = ''
  extractProgress.value = 5
  processedCount.value = 0

  extractAbort = new AbortController()

  const persons = roster.value.rows.map((r, i) => {
    const o = { ...r }
    const k = detectedKeys.value
    o.__index = i
    o.__name = (k.name && r[k.name]) || (k.idCard && r[k.idCard]) || `第${i + 1}条`
    return o
  })

  try {
    const res = await requestExtraction({
      apiUrl: apiUrl.value,
      persons,
      fields: FIELDS,
      signal: extractAbort.signal
    })

    // 进度条推进到 70%（真实请求已完成）
    extractProgress.value = 70
    await new Promise(r => setTimeout(r, 180))

    if (!res.ok) {
      extractError.value = res.error
      extractProgress.value = 0
      return
    }

    // 逐条回填人员标识（接口未返回姓名时用名单里的）
    const nameByIndex = new Map(persons.map((p, i) => [i, p.__name]))
    const enriched = res.records.map((r, i) => ({
      ...r,
      person: r.person || nameByIndex.get(i) || '',
      photo: r.photo || ''
    }))

    extractProgress.value = 100
    processedCount.value = persons.length
    records.value = enriched
    photoStatus.value = new Map()
    showToast(`提取完成，共 ${enriched.length} 条轨迹记录`, 'success')
    if (cacheEnabled.value) saveCache(CACHE_RECORDS, enriched)
  } catch (e) {
    extractError.value = e?.message || String(e)
    extractProgress.value = 0
  } finally {
    extracting.value = false
    extractAbort = null
  }
}

/**
 * 载入本地模拟轨迹
 * @param {Object} opts
 * @param {boolean} opts.silent 是否静默（不弹提示）
 * @param {string} opts.reason 提示原因
 */
function runMockExtract(opts = {}) {
  const { silent = false, reason = '' } = opts
  extractError.value = ''
  extracting.value = false
  extractProgress.value = 100

  const persons = roster.value.rows.map((r, i) => {
    const k = detectedKeys.value
    return { ...r, 姓名: (k.name && r[k.name]) || `第${i + 1}条` }
  })

  const list = mockExtraction(persons)
  records.value = list
  photoStatus.value = new Map()
  processedCount.value = roster.value.rows.length

  if (!silent) {
    showToast(reason ? `${reason}（共 ${list.length} 条）` : `已生成 ${list.length} 条本地模拟轨迹`, 'info')
  }
  if (cacheEnabled.value) saveCache(CACHE_RECORDS, list)
}

/* ── 本地缓存 ───────────────────────────── */
async function saveCache(key, value) {
  try {
    await idbSet(key, value)
    const count = key === CACHE_RECORDS
      ? (Array.isArray(value) ? value.length : 0)
      : (Array.isArray(records.value) ? records.value.length : cacheInfo.value.records)
    await idbSet(CACHE_META, {
      lastSaved: new Date().toLocaleString('zh-CN', { hour12: false }),
      records: count
    })
    await refreshCacheMeta()
  } catch (e) {
    showToast('本地缓存写入失败：' + (e?.message || e), 'error')
  }
}

async function refreshCacheMeta() {
  const meta = await idbGet(CACHE_META)
  cacheInfo.value = {
    lastSaved: meta?.lastSaved || '',
    records: meta?.records || 0
  }
}

async function restoreCache() {
  if (!cacheEnabled.value) return
  try {
    const [r, rec] = await Promise.all([idbGet(CACHE_ROSTER), idbGet(CACHE_RECORDS)])
    if (r && r.rows?.length) {
      roster.value = r
    }
    if (rec?.length) {
      records.value = rec
    }
    await refreshCacheMeta()
    if (r?.rows?.length || rec?.length) {
      const parts = []
      if (r?.rows?.length) parts.push(`${r.rows.length} 条名单`)
      if (rec?.length) parts.push(`${rec.length} 条轨迹`)
      showToast(`已从本地缓存恢复 ${parts.join('、')}`, 'info')
    }
  } catch (e) {
    console.warn('恢复本地缓存失败:', e)
    showToast('本地缓存恢复失败：' + (e?.message || e), 'error')
  }
}

async function clearCache() {
  await idbDel(CACHE_ROSTER)
  await idbDel(CACHE_RECORDS)
  await idbDel(CACHE_META)
  await refreshCacheMeta()
  showToast('本地缓存已清除', 'info')
}

watch(apiUrl, (v) => {
  localStorage.setItem('archive_api_url', v)
  apiError.value = ''
  apiOk.value = false
})

watch(cacheEnabled, (v) => {
  localStorage.setItem('archive_cache_enabled', String(v))
  if (v) {
    if (roster.value.rows.length) saveCache(CACHE_ROSTER, roster.value)
    if (records.value.length) saveCache(CACHE_RECORDS, records.value)
  }
})

/* ── 导出 ─────────────────────────────── */
const EXPORT_COLUMNS = [
  { key: 'time', title: '时间', width: 20 },
  { key: 'location', title: '地点', width: 28 },
  { key: 'photo', title: '照片', width: 30 },
  { key: 'region', title: '区域', width: 14 },
  { key: 'person', title: '人员', width: 16 }
]

function exportBaseName() {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
  return `人员轨迹_${stamp}`
}

function doExportXlsx() {
  exportXlsx(filteredRecords.value, EXPORT_COLUMNS, exportBaseName())
  showToast(`已导出 ${filteredRecords.value.length} 条记录（XLSX）`, 'success')
}

function doExportCsv() {
  exportCsv(filteredRecords.value, EXPORT_COLUMNS, exportBaseName())
  showToast(`已导出 ${filteredRecords.value.length} 条记录（CSV）`, 'success')
}

/* ── 交互辅助 ───────────────────────────── */
function openPhoto(r) {
  // 仍在加载或已失败时不放大，避免打开空白图
  if (!r.photo || photoState(r) === 'failed') return
  previewRecord.value = r
}

/** 单元格状态类名：state-loading / state-loaded / state-failed */
function cellState(r) {
  if (!r.photo) return 'state-none'
  return 'state-' + photoState(r)
}

/** 读取图片加载状态：loading / loaded / failed */
function photoState(r) {
  if (!r.photo) return 'failed'
  const st = photoStatus.value.get(r.photo)
  return st || 'loading'
}

/** 记录图片加载结果 */
function markPhoto(r, st) {
  if (!r.photo) return
  const map = new Map(photoStatus.value)
  map.set(r.photo, st)
  photoStatus.value = map
}

/** 图片加载超时兜底：外网不可达时请求会一直挂着，需主动降级为占位图 */
let photoWatchTimer = null
function startPhotoWatchdog() {
  clearInterval(photoWatchTimer)
  photoWatchTimer = setInterval(() => {
    if (!records.value.length) return
    const map = new Map(photoStatus.value)
    let changed = false
    records.value.forEach(r => {
      if (r.photo && !map.has(r.photo)) {
        map.set(r.photo, 'failed')
        changed = true
      }
    })
    if (changed) photoStatus.value = map
  }, 8000)
}

function formatCell(v) {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toLocaleString('zh-CN', { hour12: false })
  return String(v)
}

function formatSize(bytes) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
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
  clearTimeout(toastTimer)
  clearInterval(photoWatchTimer)
  if (extractAbort) extractAbort.abort()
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
.navbar-title-area { display: flex; flex-direction: column; flex-shrink: 0; }
.navbar-title {
  font-size: 18px; font-weight: 800; letter-spacing: 2px;
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; white-space: nowrap;
}
.navbar-sub { font-size: 11px; color: var(--text-secondary); letter-spacing: 1px; white-space: nowrap; }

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
.drop-zone {
  position: relative;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; min-height: 190px; padding: 26px 20px; cursor: pointer;
  border: 2px dashed rgba(0, 212, 255, 0.3); border-radius: 14px;
  background: rgba(0, 212, 255, 0.03);
  transition: all 0.25s;
}
.drop-zone:hover { border-color: var(--primary); background: rgba(0, 212, 255, 0.07); }
.drop-zone.dragging { border-color: var(--secondary); background: rgba(0, 255, 136, 0.08); box-shadow: 0 0 24px rgba(0,255,136,0.15); }
.drop-zone.has-file { border-style: solid; border-color: rgba(0, 255, 136, 0.4); background: rgba(0, 255, 136, 0.04); }
.file-input { display: none; }
.dz-icon {
  width: 62px; height: 62px; border-radius: 16px;
  background: rgba(0, 212, 255, 0.08); border: 1.5px solid rgba(0, 212, 255, 0.2);
  display: flex; align-items: center; justify-content: center; color: var(--primary);
}
.dz-icon.ok { background: rgba(0, 255, 136, 0.08); border-color: rgba(0, 255, 136, 0.25); color: var(--secondary); }
.dz-title { font-size: 15px; font-weight: 700; color: var(--text-primary); }
.dz-link { color: var(--primary); text-decoration: underline; }
.dz-desc { font-size: 13px; color: var(--text-secondary); text-align: center; line-height: 1.6; }

/* ── 配置侧栏 ─────────────────────────── */
.config-side { display: flex; flex-direction: column; gap: 20px; }
.field-block { display: flex; flex-direction: column; gap: 9px; }
.field-label {
  display: flex; align-items: center; gap: 7px;
  font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px;
}
.field-label svg { color: var(--primary); }
.api-row { display: flex; gap: 8px; }
.api-input {
  flex: 1; min-width: 0; height: 40px; padding: 0 14px;
  background: rgba(0, 212, 255, 0.05); border: 1px solid rgba(0, 212, 255, 0.2);
  border-radius: 10px; color: var(--text-primary); font-size: 13px; font-family: inherit;
  transition: all 0.25s;
}
.api-input::placeholder { color: var(--text-muted); }
.api-input:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 16px rgba(0, 212, 255, 0.2); }
.api-input.error { border-color: #FF4757; box-shadow: 0 0 12px rgba(255, 71, 87, 0.25); }
.api-test-btn {
  flex-shrink: 0; height: 40px; padding: 0 18px; border-radius: 10px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.08);
  color: var(--text-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.25s; font-family: inherit;
}
.api-test-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); background: rgba(0, 212, 255, 0.15); }
.api-test-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.field-hint { font-size: 12px; color: var(--text-muted); line-height: 1.6; }
.hint-error { color: #FF4757; }
.hint-ok { color: var(--secondary); }

/* 开关 */
.switch-row { display: flex; align-items: flex-start; gap: 11px; cursor: pointer; }
.switch-input { display: none; }
.switch-track {
  width: 42px; height: 22px; border-radius: 999px; flex-shrink: 0;
  background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.2);
  position: relative; transition: all 0.25s; margin-top: 2px;
}
.switch-thumb {
  position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--text-secondary); transition: all 0.25s;
}
.switch-input:checked + .switch-track {
  background: rgba(0, 212, 255, 0.25); border-color: var(--primary);
  box-shadow: 0 0 12px rgba(0, 212, 255, 0.3);
}
.switch-input:checked + .switch-track .switch-thumb { left: 22px; background: var(--primary); }
.switch-text { display: flex; flex-direction: column; gap: 3px; font-size: 14px; color: var(--text-primary); font-weight: 500; }
.switch-text em { font-style: normal; font-size: 12px; color: var(--text-muted); font-weight: 400; line-height: 1.5; }
.cache-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cache-time { font-size: 12px; color: var(--text-secondary); }
.cache-time.dim { color: var(--text-muted); }
.clear-cache-btn {
  background: transparent; border: 1px solid rgba(255, 107, 53, 0.3);
  color: #FF6B35; font-size: 12px; padding: 4px 12px; border-radius: 6px;
  cursor: pointer; transition: all 0.2s; font-family: inherit;
}
.clear-cache-btn:hover:not(:disabled) { background: rgba(255, 107, 53, 0.14); }
.clear-cache-btn:disabled { opacity: 0.35; cursor: not-allowed; }

/* ── 名单预览 ─────────────────────────── */
.roster-preview { border-top: 1px solid rgba(0, 212, 255, 0.1); padding: 16px 22px 18px; }
.preview-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 10px; flex-wrap: wrap; }
.preview-title { font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; }
.preview-cols { font-size: 12px; color: var(--text-muted); }
.preview-table-wrap { overflow-x: auto; border-radius: 10px; border: 1px solid rgba(0, 212, 255, 0.1); }
.preview-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.preview-table th {
  padding: 9px 14px; text-align: left; white-space: nowrap;
  background: rgba(0, 212, 255, 0.07); color: var(--text-secondary);
  font-size: 12px; font-weight: 700; letter-spacing: 0.5px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.12);
}
.preview-table td {
  padding: 9px 14px; color: var(--text-primary); white-space: nowrap;
  border-bottom: 1px solid rgba(0, 212, 255, 0.05); max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}
.preview-table tbody tr:last-child td { border-bottom: none; }
.preview-table tbody tr:hover { background: rgba(0, 212, 255, 0.04); }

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

.extract-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 44px 20px; text-align: center; }
.ee-icon {
  width: 88px; height: 88px; border-radius: 22px;
  background: rgba(0, 212, 255, 0.06); border: 1.5px solid rgba(0, 212, 255, 0.18);
  display: flex; align-items: center; justify-content: center; color: var(--primary);
  animation: breathe 3s ease-in-out infinite;
}
.ee-icon.busy { animation: spin 1.6s linear infinite; color: var(--secondary); border-color: rgba(0,255,136,0.25); }
.ee-icon.warn { animation: none; color: #FF6B35; border-color: rgba(255, 107, 53, 0.3); background: rgba(255, 107, 53, 0.07); }
@keyframes breathe { 0%, 100% { transform: scale(1); opacity: 0.55; } 50% { transform: scale(1.05); opacity: 0.85; } }
@keyframes spin { to { transform: rotate(360deg); } }
.ee-title { font-size: 17px; font-weight: 700; color: var(--text-primary); }
.ee-desc { font-size: 13px; color: var(--text-secondary); line-height: 1.7; max-width: 560px; }
.ee-desc.err { color: #FF4757; word-break: break-all; }
.ee-actions { display: flex; gap: 10px; margin-top: 4px; }
.ghost-btn {
  padding: 8px 18px; border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.07);
  color: var(--primary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.25s; font-family: inherit;
}
.ghost-btn:hover { background: rgba(0, 212, 255, 0.16); box-shadow: 0 0 14px rgba(0, 212, 255, 0.2); }
.progress-track { width: min(460px, 100%); height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--primary), var(--secondary)); transition: width 0.4s ease; box-shadow: 0 0 12px rgba(0, 212, 255, 0.5); }

/* ── 轨迹列表 ─────────────────────────── */
.tracks-wrap { display: flex; flex-direction: column; gap: 14px; }
.tracks-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.toolbar-left { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.filter-group { display: flex; gap: 8px; flex-wrap: wrap; }
.filter-select, .filter-input {
  height: 36px; padding: 0 12px; border-radius: 9px;
  background: rgba(0, 212, 255, 0.05); border: 1px solid rgba(0, 212, 255, 0.18);
  color: var(--text-primary); font-size: 13px; font-family: inherit; transition: all 0.25s;
}
.filter-select option { background: #0a1120; color: var(--text-primary); }
.filter-input { width: 200px; }
.filter-select:focus, .filter-input:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 14px rgba(0, 212, 255, 0.18); }
.filter-input::placeholder { color: var(--text-muted); }
.result-count { font-size: 13px; color: var(--text-secondary); }
.toolbar-right { display: flex; gap: 9px; }
.export-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 16px; border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.08);
  color: var(--text-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.2s; font-family: inherit;
}
.export-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); background: rgba(0, 212, 255, 0.15); }
.export-btn:disabled { opacity: 0.4; cursor: not-allowed; }

.tracks-table-wrap { overflow: auto; max-height: 56vh; border-radius: 12px; border: 1px solid rgba(0, 212, 255, 0.12); }
.tracks-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tracks-table thead th {
  position: sticky; top: 0; z-index: 2;
  padding: 11px 14px; text-align: left; white-space: nowrap;
  background: rgba(10, 18, 33, 0.98); color: var(--primary);
  font-size: 12px; font-weight: 700; letter-spacing: 1px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.2);
}
.tracks-table tbody td { padding: 10px 14px; border-bottom: 1px solid rgba(0, 212, 255, 0.05); vertical-align: middle; }
.tracks-table tbody tr { cursor: pointer; transition: background 0.15s; }
.tracks-table tbody tr:hover { background: rgba(0, 212, 255, 0.05); }
.td-idx { width: 46px; color: var(--text-muted); font-size: 12px; }
.td-time { color: var(--text-primary); font-size: 12.5px; white-space: nowrap; }
.td-loc { color: var(--text-primary); max-width: 320px; }
.td-region { white-space: nowrap; }
.td-person { color: var(--text-secondary); white-space: nowrap; }
.muted { color: var(--text-muted); }
.region-tag {
  display: inline-block; padding: 3px 10px; border-radius: 999px;
  background: rgba(0, 255, 136, 0.08); border: 1px solid rgba(0, 255, 136, 0.22);
  color: var(--secondary); font-size: 12px; font-weight: 600;
}
.photo-cell { position: relative; width: 76px; height: 54px; }
/* 失败态的占位底纹（真实图隐藏后露出） */
.photo-cell::after {
  content: '';
  position: absolute; inset: 0; border-radius: 8px;
  border: 1px dashed rgba(0, 212, 255, 0.2);
  background: rgba(0, 212, 255, 0.03);
  opacity: 0; pointer-events: none; transition: opacity 0.2s;
}
.photo-cell.state-failed::after { opacity: 1; }
.photo-thumb {
  width: 76px; height: 54px; object-fit: cover; border-radius: 8px;
  border: 1px solid rgba(0, 212, 255, 0.18); background: rgba(0, 212, 255, 0.05); display: block;
}
.photo-thumb.loading { opacity: 0; }
/* 加载失败：隐藏破图，露出下方的占位底纹 */
.photo-thumb.failed { opacity: 0; }
.photo-thumb.placeholder { opacity: 0.55; border-style: dashed; }
.photo-skeleton {
  position: absolute; inset: 0; border-radius: 8px;
  border: 1px solid rgba(0, 212, 255, 0.12);
  background: linear-gradient(
    90deg,
    rgba(0, 212, 255, 0.05) 25%,
    rgba(0, 212, 255, 0.14) 50%,
    rgba(0, 212, 255, 0.05) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
.photo-empty {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 12px; color: var(--text-muted); pointer-events: none;
}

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

/* ── 提示条 ───────────────────────────── */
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

/* ── 通用 ─────────────────────────────── */
.flex-center { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.mini-spinner { width: 14px; height: 14px; border: 2px solid rgba(0, 212, 255, 0.3); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.7s linear infinite; }
.mini-spinner.dark { border-color: rgba(2, 12, 18, 0.3); border-top-color: #020c12; }

@media (max-width: 900px) {
  .upload-body { grid-template-columns: 1fr; }
  .content-wrapper { padding: 18px 20px 40px; }
}
</style>
