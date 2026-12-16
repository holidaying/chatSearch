<template>
  <div class="ac-page">
    <AppHeader active="alarm-check">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">警情核查</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <!-- 主页面双 Tab：任务列表 / 核查配置 -->
      <div class="tabs">
        <button class="tab" :class="{ on: tab === 'tasks' }" type="button" @click="switchTab('tasks')">
          任务列表
          <b v-if="tasks.length" class="tab-num">{{ tasks.length }}</b>
        </button>
        <button class="tab" :class="{ on: tab === 'config' }" type="button" @click="switchTab('config')">
          核查配置
          <b v-if="editingId" class="tab-num editing">编辑中</b>
        </button>
      </div>

      <!-- ══════════ Tab 1：任务列表 ══════════ -->
      <template v-if="tab === 'tasks'">
        <section class="panel">
          <div class="panel-head">
            <span class="p-sub">执行在浏览器内完成：MCP 拉取警情 → Dify 工作流分片核查 → 结果 Excel 上传后端生成下载直链</span>
            <button class="btn primary" type="button" @click="openCreate">＋ 新建任务</button>
          </div>

          <div v-if="tasks.length" class="table-wrap">
            <table class="tbl tasks-tbl">
              <thead>
                <tr>
                  <th>任务名称</th>
                  <th>状态</th>
                  <th>警情数</th>
                  <th>核查进度</th>
                  <th>不合法</th>
                  <th>更新时间</th>
                  <th class="op-th">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in tasks" :key="t.id" :class="{ running: t.id === runningId }">
                  <td class="name-cell" :title="t.name">{{ t.name }}</td>
                  <td><span class="badge" :class="t.status">{{ statusLabel(t) }}</span></td>
                  <td>{{ t.totalAlarms || '—' }}</td>
                  <td>
                    <template v-if="t.totalChunks">
                      <div class="prog">
                        <div class="prog-bar"><i :style="{ width: progPct(t) + '%' }" /></div>
                        <span class="prog-txt">{{ t.checkedCount || 0 }}/{{ t.totalChunks }}<template v-if="t.failedChunks">（失败 {{ t.failedChunks }}）</template></span>
                      </div>
                    </template>
                    <template v-else>—</template>
                  </td>
                  <td><b :class="{ 'bad-b': t.illegalCount > 0 }">{{ t.status === 'done' || t.illegalCount ? t.illegalCount : '—' }}</b></td>
                  <td class="time-cell">{{ fmtTime(t.updatedAt) }}</td>
                  <td class="op-cell">
                    <button class="mini" type="button" :disabled="!!runningId" :title="runningId && runningId !== t.id ? '已有任务在执行' : ''" @click="runTask(t)">执行</button>
                    <button v-if="t.hasResult" class="mini" type="button" @click="downloadResult(t)">下载</button>
                    <button v-if="t.status === 'done'" class="mini" type="button" @click="viewResult(t)">查看</button>
                    <button class="mini" type="button" :disabled="!!runningId" @click="editTask(t)">编辑</button>
                    <button class="mini danger" type="button" :disabled="!!runningId" @click="removeTask(t)">删除</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="empty-line task-empty">
            还没有核查任务。先在「核查配置」里填好 MCP 服务 / Dify 工作流 / 核查规则，再点右上角「新建任务」以当前配置建任务。
          </p>
          <p v-if="tasksError" class="err">{{ tasksError }}</p>
        </section>

        <!-- 结果预览 -->
        <section v-if="viewing" class="panel">
          <div class="panel-head">
            <h2 class="p-title">
              结果预览 · {{ viewing.name }}
              <b v-if="viewingRows.length" class="num">不合法 {{ viewingRows.length }}</b>
            </h2>
            <div class="stats">
              <button v-if="viewing.hasResult" class="btn primary" type="button" @click="downloadResult(viewing)">下载 Excel</button>
              <button class="btn ghost" type="button" @click="viewing = null">收起</button>
            </div>
          </div>
          <p v-if="viewing.error" class="err">{{ viewing.error }}</p>
          <div v-if="viewingRows.length" class="table-wrap">
            <table class="tbl">
              <thead>
                <tr><th v-for="h in viewingHeaders" :key="h">{{ h }}</th></tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in viewingRows" :key="i">
                  <td v-for="h in viewingHeaders" :key="h">{{ cell(r[h]) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="empty-line">该任务未发现不合法警情（或未生成结果文件）</p>
        </section>
      </template>

      <!-- ══════════ Tab 2：核查配置（两步向导） ══════════ -->
      <template v-else>
        <!-- 步骤指示条 -->
        <div class="steps">
          <button class="step" :class="{ on: step === 1, done: dataReady }" type="button" @click="goStep(1)">
            <b class="step-idx">1</b>
            <span>拉取数据</span>
            <em v-if="dataReady" class="step-ok">{{ normalized.length }} 条</em>
          </button>
          <i class="step-line" />
          <button class="step" :class="{ on: step === 2 }" type="button" :disabled="!dataReady" :title="dataReady ? '' : '请先在第一步拉取到警情数据'" @click="goStep(2)">
            <b class="step-idx">2</b>
            <span>核查配置</span>
          </button>
        </div>

        <!-- ── 步骤 1：拉取数据 ── -->
        <section v-if="step === 1" class="panel cfg-panel">
          <div class="panel-head">
            <h2 class="p-title">第一步 · 拉取数据</h2>
            <span class="p-sub">选择 MCP 工具在线拉取，或上传 Excel 表格解析；两类来源均按 public/alarm-field-map.json 映射为统一字段后输出</span>
          </div>

          <div v-if="editingId" class="edit-banner">
            正在编辑任务「{{ editingTask?.name || editingId }}」，保存后回任务列表执行
            <button class="mini" type="button" @click="cancelEdit">取消编辑</button>
          </div>

          <!-- 数据来源切换 -->
          <div class="src-pills">
            <button class="src-pill" :class="{ on: sourceMode === 'mcp' }" type="button" @click="setSource('mcp')">MCP 工具拉取</button>
            <button class="src-pill" :class="{ on: sourceMode === 'excel' }" type="button" @click="setSource('excel')">上传 Excel 表格</button>
          </div>

          <!-- 来源 A：MCP 工具 -->
          <div v-if="sourceMode === 'mcp'" class="cfg-grid">
            <label class="f">
              <span>MCP 服务</span>
              <select v-model="cfg.serverId" class="i" @change="onServerChange">
                <option value="">请选择已启用的 MCP 服务</option>
                <option v-for="s in enabledServers" :key="s.id" :value="s.id">{{ s.name }}（{{ s.toolCount || 0 }} 个工具）</option>
              </select>
            </label>
            <label class="f">
              <span>警情工具</span>
              <select v-model="cfg.toolName" class="i" :disabled="!tools.length">
                <option value="">{{ tools.length ? '请选择警情查询工具' : '该服务暂无工具清单，请先拉取' }}</option>
                <option v-for="t in tools" :key="t.name" :value="t.name">{{ t.name }}</option>
              </select>
            </label>
            <label class="f">
              <span>工具入参（JSON，可选，如时间范围）</span>
              <input v-model.trim="cfg.toolArgs" class="i" placeholder='{"date": "2026-12-15"}' />
            </label>
            <div class="f pull-f">
              <span>&nbsp;</span>
              <button class="btn primary" type="button" :disabled="pulling" @click="pullFromMcp">
                {{ pulling ? '拉取中…' : '拉取数据' }}
              </button>
            </div>
          </div>
          <p v-if="sourceMode === 'mcp' && pullError" class="err">{{ pullError }}</p>

          <!-- 来源 B：Excel 上传 -->
          <div v-else class="excel-box">
            <input ref="excelInput" type="file" :accept="excelAccept" class="excel-input" @change="onExcelChange" />
            <button class="btn primary" type="button" @click="excelInput && excelInput.click()">选择文件</button>
            <span class="excel-name" :title="excelName">{{ excelName || '尚未选择文件（支持 .xlsx / .xls / .csv，首个工作表为数据表，首行为表头）' }}</span>
          </div>
          <p v-if="sourceMode === 'excel' && pullError" class="err">{{ pullError }}</p>

          <!-- 归一化结果预览 -->
          <template v-if="dataReady">
            <div class="map-meta">
              <span class="stat">共 <b>{{ normalized.length }}</b> 条警情</span>
              <span class="stat">已映射字段 <b>{{ mappedFields.length }}</b> / {{ fieldMapFields.length }}</span>
              <span v-if="unmappedKeys.length" class="stat bad">未识别源字段 {{ unmappedKeys.length }} 个（可在 public/alarm-field-map.json 补充映射）</span>
            </div>
            <div v-if="mappedFields.length" class="map-chips">
              <span v-for="f in mappedFields" :key="f.key" class="chip">{{ f.label }} ← {{ f.sourceKey }}</span>
            </div>
            <p v-if="unmappedKeys.length" class="unmapped-line">
              未识别源字段：{{ unmappedKeys.join('、') }}
            </p>
            <div class="table-wrap">
              <table class="tbl">
                <thead>
                  <tr><th v-for="f in fieldMapFields" :key="f.key">{{ f.label }}</th></tr>
                </thead>
                <tbody>
                  <tr v-for="(r, i) in previewRows" :key="i">
                    <td v-for="f in fieldMapFields" :key="f.key">{{ cell(r[f.key]) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="local-tip">仅展示前 {{ previewRows.length }} 条统一字段数据；全部数据将暂存本页，供第二步核查使用。</p>
            <div class="cfg-acts">
              <button class="btn primary" type="button" @click="goStep(2)">下一步 · 核查配置</button>
            </div>
          </template>
        </section>

        <!-- ── 步骤 2：核查配置 ── -->
        <section v-else class="panel cfg-panel">
          <div class="panel-head">
            <h2 class="p-title">第二步 · 核查配置</h2>
            <span class="p-sub">配置 Dify 工作流（需 API Key）→ 按「分片大小」批量核查第一步的 {{ normalized.length }} 条警情 → 汇总不合法警情导出 Excel</span>
          </div>

          <label class="f f-name">
            <span>{{ editingId ? '任务名称' : '任务名称（保存为任务时使用）' }}</span>
            <input v-model.trim="taskName" class="i" placeholder="如：12月15日警情合法性核查" />
          </label>

          <div class="cfg-grid">
            <label class="f">
              <span>Dify 工作流地址（含 /v1）</span>
              <input v-model.trim="cfg.baseUrl" class="i" placeholder="如 http://xx.xx.xx.xx/v1" />
            </label>
            <label class="f">
              <span>Dify API Key</span>
              <input v-model.trim="cfg.apiKey" class="i" type="password" placeholder="app-xxxxxxxx" autocomplete="off" />
            </label>
            <label class="f">
              <span>分片大小（每次工作流核查的警情条数）</span>
              <input v-model.number="cfg.chunkSize" class="i" type="number" min="1" max="200" />
            </label>
          </div>

          <label class="f f-rules">
            <span>核查规则（将随警情数据一起传给 Dify 工作流）</span>
            <textarea v-model="cfg.rules" class="i ta" rows="4" placeholder="例：1. 同一设备 5 分钟内重复报警视为无效；2. 报警时间为非当日的视为无效；3. 报警内容为空或无实际描述的视为无效" />
          </label>

          <div class="cfg-acts">
            <button class="btn ghost" type="button" @click="goStep(1)">上一步 · 拉取数据</button>
            <button v-if="editingId" class="btn primary" type="button" :disabled="savingTask" @click="saveToTask">
              {{ savingTask ? '保存中…' : '保存到任务' }}
            </button>
            <button v-else class="btn primary" type="button" :disabled="savingTask" @click="openCreate">
              {{ savingTask ? '创建中…' : '保存为任务' }}
            </button>
            <button class="btn ghost" type="button" @click="saveCfg">保存配置</button>
          </div>
          <p v-if="cfgError" class="err">{{ cfgError }}</p>
          <p class="local-tip">「保存配置」仅存本机浏览器（下次打开自动回填）；「保存为任务」按登录账号入库，可反复执行、换设备可见。Excel 来源任务的表格数据会随任务一并保存。</p>
        </section>
      </template>
    </div>

    <!-- 新建任务弹窗（以当前核查配置为快照） -->
    <div v-if="nameDialog" class="dlg-mask" @click.self="nameDialog = false">
      <div class="dlg">
        <h3>新建核查任务</h3>
        <input v-model.trim="nameDraft" class="i" placeholder="任务名称，如：12月15日警情合法性核查" @keyup.enter="confirmCreate" />
        <p class="dlg-tip">将以当前「核查配置」的完整快照作为任务配置，之后可在任务列表反复执行</p>
        <div class="dlg-acts">
          <button class="btn ghost" type="button" @click="nameDialog = false">取消</button>
          <button class="btn primary" type="button" :disabled="savingTask || !nameDraft" @click="confirmCreate">创建</button>
        </div>
      </div>
    </div>

    <Transition name="toast">
      <div v-if="tip" class="page-toast">{{ tip }}</div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { useMcpStore } from '@/composables/useMcpStore'
import { runWorkflow } from '@/api/dify'
import { extractArray } from '@/api/archive'
import { buildXlsxBase64, parseRosterFile, ACCEPT_ATTR } from '@/utils/excel'
import {
  requestListAlarmTasks,
  requestCreateAlarmTask,
  requestUpdateAlarmTask,
  requestDeleteAlarmTask,
  requestUploadAlarmResult,
  requestGetAlarmTask,
  alarmTaskResultUrl
} from '@/api/alarmCheck'

const { mcpState, enabledServers, ensureServers, refreshTools, findServer, callTool } = useMcpStore()

// ── Tab 切换 ─────────────────────────────────────────
const tab = ref('tasks')
function switchTab(v) {
  tab.value = v
  if (v === 'tasks') loadTasks()
}

// ── 配置（本机 localStorage，作为「新建任务」的配置来源） ──
const CFG_KEY = 'alarm-check:cfg'
const cfg = reactive({ source: 'mcp', serverId: '', toolName: '', toolArgs: '', baseUrl: '', apiKey: '', rules: '', chunkSize: 20 })
const cfgError = ref('')
const taskName = ref('')

function loadCfg() {
  try {
    const saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}')
    Object.assign(cfg, {
      source: saved.source === 'excel' ? 'excel' : 'mcp',
      serverId: String(saved.serverId || ''),
      toolName: String(saved.toolName || ''),
      toolArgs: String(saved.toolArgs || ''),
      baseUrl: String(saved.baseUrl || ''),
      apiKey: String(saved.apiKey || ''),
      rules: String(saved.rules || ''),
      chunkSize: Number(saved.chunkSize) || 20
    })
    taskName.value = String(saved.taskName || '')
    // Excel 来源：恢复上次暂存的表格数据与映射结果
    sourceMode.value = cfg.source
    excelName.value = String(saved.excelName || '')
    if (Array.isArray(saved.dataRows) && saved.dataRows.length) {
      normalized.value = saved.dataRows
      const meta = saved.mapMeta || {}
      mappedFields.value = Array.isArray(meta.mappedFields) ? meta.mappedFields : []
      unmappedKeys.value = Array.isArray(meta.unmappedKeys) ? meta.unmappedKeys : []
      rawRows.value = []
    } else {
      clearData()
    }
  } catch (e) { /* 首次进入无配置 */ }
}

function cfgSnapshot() {
  const base = {
    source: sourceMode.value,
    serverId: cfg.serverId, toolName: cfg.toolName, baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey, rules: cfg.rules, chunkSize: Number(cfg.chunkSize) || 20, toolArgs: cfg.toolArgs
  }
  // Excel 来源任务：把归一化后的数据随任务保存，执行时不再依赖 MCP
  if (sourceMode.value === 'excel') {
    base.excelName = excelName.value
    base.dataRows = normalized.value
    base.mapMeta = { mappedFields: mappedFields.value, unmappedKeys: unmappedKeys.value }
  }
  return base
}

function saveCfg() {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify({ ...cfgSnapshot(), taskName: taskName.value }))
    toast('配置已保存（本机）')
  } catch (e) {
    toast('配置保存失败')
  }
}

// ── MCP 工具清单 ──────────────────────────────────────
const currentServer = computed(() => findServer(cfg.serverId))
const tools = computed(() => currentServer.value?.tools || [])

async function onServerChange() {
  cfg.toolName = ''
  if (!cfg.serverId) return
  if (!tools.value.length) {
    const res = await refreshTools(cfg.serverId)
    if (!res.ok) toast(`工具清单拉取失败：${res.error}`)
  }
}

// ── 两步向导：步骤 1 拉取数据（MCP / Excel） + 字段映射归一化 ──
const step = ref(1)
const sourceMode = ref('mcp')
const pulling = ref(false)
const pullError = ref('')
const excelName = ref('')
const excelInput = ref(null)
const excelAccept = ACCEPT_ATTR

/** 统一字段映射表（public/alarm-field-map.json） */
const fieldMapFields = ref([])
const rawRows = ref([])
const normalized = ref([])
const mappedFields = ref([])   // [{ key, label, sourceKey }]
const unmappedKeys = ref([])   // 未识别的源字段名

const dataReady = computed(() => normalized.value.length > 0)
const previewRows = computed(() => normalized.value.slice(0, 8))

async function loadFieldMap() {
  try {
    const resp = await fetch(`${import.meta.env.BASE_URL}alarm-field-map.json`, { cache: 'no-cache' })
    const json = await resp.json()
    fieldMapFields.value = Array.isArray(json.unifiedFields) ? json.unifiedFields : []
  } catch (e) {
    fieldMapFields.value = []
    console.warn('[alarm-check] 字段映射文件加载失败:', e)
  }
}

/** 统一字段名归一：忽略大小写、空格、下划线（Alarm_ID / alarm id / alarmId 视为同名字段） */
function normKey(s) {
  return String(s).toLowerCase().replace(/[\s_]/g, '')
}

/**
 * 按 public/alarm-field-map.json 把原始警情记录归一为统一字段。
 * 映射文件加载失败时降级为原样透传，不阻断流程。
 */
function mapRowsWithFieldMap(list) {
  const fields = fieldMapFields.value
  if (!fields.length) {
    return { rows: list, mapped: [], unmapped: [] }
  }
  const objs = list.filter((r) => r && typeof r === 'object' && !Array.isArray(r))
  // 收集全部源字段名（保留出现顺序）
  const sourceKeys = []
  const keySeen = new Set()
  objs.forEach((r) => Object.keys(r).forEach((k) => {
    const nk = normKey(k)
    if (!keySeen.has(nk)) { keySeen.add(nk); sourceKeys.push(k) }
  }))
  const index = new Map(sourceKeys.map((k) => [normKey(k), k]))

  // 逐个统一字段按 aliases 顺序找第一个命中的源字段
  const matchedSrc = new Set()
  const mapped = []
  const hits = new Map() // unifiedKey → sourceKey
  fields.forEach((f) => {
    const aliases = [f.key, ...(Array.isArray(f.aliases) ? f.aliases : [])]
    let hit = ''
    for (const a of aliases) {
      const k = index.get(normKey(a))
      if (k !== undefined) { hit = k; break }
    }
    if (hit) {
      matchedSrc.add(hit)
      hits.set(f.key, hit)
      mapped.push({ key: f.key, label: f.label || f.key, sourceKey: hit })
    }
  })
  const unmapped = sourceKeys.filter((k) => !matchedSrc.has(k))

  const rows = objs.map((r) => {
    const o = {}
    fields.forEach((f) => {
      const src = hits.get(f.key)
      const v = src !== undefined ? r[src] : undefined
      o[f.key] = v === undefined || v === null ? '' : v
    })
    return o
  })
  return { rows, mapped, unmapped }
}

function clearData() {
  rawRows.value = []
  normalized.value = []
  mappedFields.value = []
  unmappedKeys.value = []
  pullError.value = ''
}

function acceptRows(list) {
  const { rows, mapped, unmapped } = mapRowsWithFieldMap(list)
  rawRows.value = list
  normalized.value = rows
  mappedFields.value = mapped
  unmappedKeys.value = unmapped
  pullError.value = ''
}

function setSource(mode) {
  if (sourceMode.value === mode) return
  sourceMode.value = mode
  cfg.source = mode
  clearData()
  if (mode === 'mcp' && cfg.serverId && !tools.value.length) refreshTools(cfg.serverId)
}

function goStep(n) {
  if (n === 2 && !dataReady.value) {
    toast('请先在第一步拉取或上传警情数据')
    return
  }
  step.value = n
}

/** 步骤 1 · 来源 A：MCP 工具在线拉取 */
async function pullFromMcp() {
  pullError.value = ''
  if (!cfg.serverId) { pullError.value = '请先选择 MCP 服务'; return }
  if (!cfg.toolName) { pullError.value = '请先选择警情查询工具'; return }
  pulling.value = true
  try {
    await ensureServers()
    const srv = findServer(cfg.serverId)
    if (srv && !(srv.tools || []).length) await refreshTools(cfg.serverId)

    let args = {}
    if (String(cfg.toolArgs || '').trim()) {
      try { args = JSON.parse(cfg.toolArgs) } catch (e) { throw new Error(`工具入参不是合法 JSON：${e.message}`) }
    }
    const pull = await callTool(cfg.serverId, cfg.toolName, args)
    if (!pull.ok) throw new Error(`警情拉取失败：${pull.error}`)
    let list = extractArray(pull.structured)
    if (!list.length) list = extractArray(stripFence(pull.text))
    if (!list.length) throw new Error('工具返回内容中没有解析到警情数组（支持 data/list/records/items 等常见包裹键）')

    if (!fieldMapFields.value.length) await loadFieldMap()
    acceptRows(list)
    toast(`拉取成功，共 ${normalized.value.length} 条警情`)
  } catch (e) {
    pullError.value = String(e?.message || e)
  } finally {
    pulling.value = false
  }
}

/** 步骤 1 · 来源 B：Excel / CSV 表格解析 */
async function onExcelChange(ev) {
  pullError.value = ''
  const file = ev.target.files && ev.target.files[0]
  if (!file) return
  try {
    const parsed = await parseRosterFile(file)
    if (!parsed.rows.length) throw new Error('表格中没有解析到数据行（请确认首个工作表首行为表头）')
    if (!fieldMapFields.value.length) await loadFieldMap()
    excelName.value = parsed.fileName || file.name
    acceptRows(parsed.rows)
    toast(`解析成功，共 ${normalized.value.length} 条警情`)
  } catch (e) {
    pullError.value = `表格解析失败：${e?.message || e}`
  } finally {
    ev.target.value = '' // 允许重复选择同一个文件
  }
}

// ── 任务列表（按登录账号入库） ────────────────────────
const tasks = ref([])
const tasksError = ref('')
const runningId = ref('')
const savingTask = ref(false)
const editingId = ref('')
const viewing = ref(null)
const viewingRows = ref([])
const nameDialog = ref(false)
const nameDraft = ref('')

async function loadTasks() {
  tasksError.value = ''
  const res = await requestListAlarmTasks()
  if (!res.ok) {
    tasksError.value = `任务列表加载失败：${res.error}`
    return
  }
  tasks.value = res.tasks
}

const editingTask = computed(() => tasks.value.find((t) => t.id === editingId.value) || null)

function statusLabel(t) {
  if (t.status === 'running') return `执行中 ${t.checkedCount || 0}/${t.totalChunks || '?'}`
  return { pending: '待执行', done: '已完成', failed: '失败', running: '执行中' }[t.status] || t.status
}

function progPct(t) {
  const total = Number(t.totalChunks) || 0
  if (!total) return 0
  return Math.round(((Number(t.checkedCount) || 0) / total) * 100)
}

function fmtTime(ms) {
  if (!ms) return '—'
  const d = new Date(Number(ms))
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function cell(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

// ── 新建任务（以当前配置为快照） ──────────────────────
function openCreate() {
  nameDraft.value = taskName.value || ''
  nameDialog.value = true
}

async function confirmCreate() {
  if (!nameDraft.value) { toast('请填写任务名称'); return }
  savingTask.value = true
  try {
    const res = await requestCreateAlarmTask({ name: nameDraft.value, config: cfgSnapshot() })
    if (!res.ok) {
      toast(`任务创建失败：${res.error}`)
      return
    }
    saveCfg()
    tasks.value = [res.task, ...tasks.value]
    nameDialog.value = false
    taskName.value = nameDraft.value
    toast(`任务「${res.task.name}」已创建`)
  } finally {
    savingTask.value = false
  }
}

// ── 编辑任务（把任务配置载入表单，保存回任务） ────────
function editTask(t) {
  editingId.value = t.id
  taskName.value = t.name || ''
  const c = t.config || {}
  Object.assign(cfg, {
    source: c.source === 'excel' ? 'excel' : 'mcp',
    serverId: String(c.serverId || ''),
    toolName: String(c.toolName || ''),
    toolArgs: String(c.toolArgs || ''),
    baseUrl: String(c.baseUrl || ''),
    apiKey: String(c.apiKey || ''),
    rules: String(c.rules || ''),
    chunkSize: Number(c.chunkSize) || 20
  })
  sourceMode.value = cfg.source
  excelName.value = String(c.excelName || '')
  if (Array.isArray(c.dataRows) && c.dataRows.length) {
    normalized.value = c.dataRows
    const meta = c.mapMeta || {}
    mappedFields.value = Array.isArray(meta.mappedFields) ? meta.mappedFields : []
    unmappedKeys.value = Array.isArray(meta.unmappedKeys) ? meta.unmappedKeys : []
    rawRows.value = []
  } else {
    clearData()
  }
  step.value = 1
  switchTab('config')
  if (cfg.source === 'mcp' && cfg.serverId && !tools.value.length) refreshTools(cfg.serverId)
}

function cancelEdit() {
  editingId.value = ''
  loadCfg()
}

async function saveToTask() {
  if (!editingId.value) return
  savingTask.value = true
  try {
    const res = await requestUpdateAlarmTask({
      taskId: editingId.value,
      fields: { name: taskName.value || '未命名任务', config: cfgSnapshot(), status: 'pending', error: '' }
    })
    if (!res.ok) {
      toast(`任务保存失败：${res.error}`)
      return
    }
    const idx = tasks.value.findIndex((t) => t.id === editingId.value)
    if (idx >= 0) tasks.value.splice(idx, 1, res.task)
    toast(`任务「${res.task.name}」已更新`)
    editingId.value = ''
    switchTab('tasks')
  } finally {
    savingTask.value = false
  }
}

// ── 删除任务 ─────────────────────────────────────────
async function removeTask(t) {
  if (!window.confirm(`确定删除任务「${t.name}」？执行结果与下载文件将一并删除。`)) return
  const res = await requestDeleteAlarmTask({ taskId: t.id })
  if (!res.ok) {
    toast(`删除失败：${res.error}`)
    return
  }
  tasks.value = tasks.value.filter((x) => x.id !== t.id)
  if (viewing.value && viewing.value.id === t.id) viewing.value = null
  if (editingId.value === t.id) editingId.value = ''
  toast('任务已删除')
}

// ── 执行任务：拉警情 → 分片核查 → 上传结果换直链 ──────
/** 进度回写串行化：本地立即生效，PATCH 按序发出，避免并发覆盖 */
let patchChain = Promise.resolve()
function patchTask(t, fields) {
  if (fields) Object.assign(t, fields)
  patchChain = patchChain
    .then(() => requestUpdateAlarmTask({ taskId: t.id, fields }))
    .then((r) => { if (!r.ok) console.warn('[alarm-check] 进度回写失败:', r.error) })
    .catch(() => {})
  return patchChain
}

const ILLEGAL_KEYS = ['illegal', 'invalid', 'illegal_alarms', 'invalid_alarms', 'illegalAlarms', 'bad_alarms', 'results', 'data', 'records', 'list', 'items', 'rows']
const LEGAL_TRUE = ['是', '合法', 'true', 'valid', 'yes', '1']

function chunk(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

function stripFence(text) {
  const m = /```(?:json)?\s*([\s\S]*?)```/i.exec(String(text || ''))
  return (m ? m[1] : String(text || '')).trim()
}

function hasLegalFlag(obj) {
  return ['合法', '是否合法', '合法性', 'isLegal', 'isValid', 'valid'].some((k) => k in obj)
}
function getLegalValue(obj) {
  for (const k of ['合法', '是否合法', '合法性', 'isLegal', 'isValid', 'valid']) {
    if (k in obj) return obj[k]
  }
  return ''
}
function isLegalTrue(v) {
  return LEGAL_TRUE.includes(String(v ?? '').trim().toLowerCase())
}

/** 工作流 outputs → 不合法记录数组；兼容「只回不合法数组」与「全量 + 合法标记」两种形态 */
function pickIllegal(outputs) {
  if (typeof outputs === 'string') return extractArray(stripFence(outputs))
  let arr = []
  if (Array.isArray(outputs)) {
    arr = outputs
  } else if (outputs && typeof outputs === 'object') {
    for (const k of ILLEGAL_KEYS) {
      const hit = outputs[k]
      if (Array.isArray(hit)) { arr = hit; break }
    }
    if (!arr.length) arr = extractArray(outputs)
  }
  const flagged = arr.filter((x) => x && typeof x === 'object' && hasLegalFlag(x))
  if (arr.length && flagged.length === arr.length) {
    return arr.filter((x) => !isLegalTrue(getLegalValue(x)))
  }
  return arr
}

function objectHeaders(rows) {
  const keys = []
  const seen = new Set()
  rows.forEach((r) => {
    if (!r || typeof r !== 'object') return
    Object.keys(r).forEach((k) => {
      if (!seen.has(k)) { seen.add(k); keys.push(k) }
    })
  })
  return keys
}

async function runTask(t) {
  if (runningId.value) return
  const c = t.config || {}
  const src = c.source === 'excel' ? 'excel' : 'mcp'
  if (src === 'mcp' && (!c.serverId || !c.toolName)) { toast('任务配置缺少 MCP 服务或警情工具，请先编辑任务'); return }
  if (src === 'excel' && !(Array.isArray(c.dataRows) && c.dataRows.length)) { toast('任务未携带表格数据，请先编辑任务并重新上传 Excel'); return }
  if (!c.baseUrl || !c.apiKey || !String(c.rules || '').trim()) { toast('任务配置缺少 Dify 地址 / API Key / 核查规则，请先编辑任务'); return }

  runningId.value = t.id
  viewing.value = null
  patchTask(t, { status: 'running', totalAlarms: 0, totalChunks: 0, checkedCount: 0, failedChunks: 0, illegalCount: 0, error: '' })

  try {
    // 1. 拉取警情：MCP 在线拉取，或直接使用任务随存的表格数据
    let list
    if (src === 'mcp') {
      await ensureServers()
      const srv = findServer(c.serverId)
      if (srv && !(srv.tools || []).length) await refreshTools(c.serverId)

      let args = {}
      if (String(c.toolArgs || '').trim()) {
        try { args = JSON.parse(c.toolArgs) } catch (e) { throw new Error(`任务的工具入参不是合法 JSON：${e.message}`) }
      }
      const pull = await callTool(c.serverId, c.toolName, args)
      if (!pull.ok) throw new Error(`警情拉取失败：${pull.error}`)
      list = extractArray(pull.structured)
      if (!list.length) list = extractArray(stripFence(pull.text))
      if (!list.length) throw new Error('工具返回内容中没有解析到警情数组（支持 data/list/records/items 等常见包裹键）')
    } else {
      list = c.dataRows
    }

    // 1.5 按 public/alarm-field-map.json 归一为统一字段（映射文件加载失败时原样透传）
    if (!fieldMapFields.value.length) await loadFieldMap()
    list = mapRowsWithFieldMap(list).rows
    if (!list.length) throw new Error('警情数据为空')

    const size = Math.max(1, Math.min(200, Number(c.chunkSize) || 20))
    const chunks = chunk(list, size)
    patchTask(t, { totalAlarms: list.length, totalChunks: chunks.length })

    // 2. 分片核查（3 路并发，进度逐片回写）
    const difyCfg = { provider: 'dify-workflow', name: '警情核查工作流', baseUrl: c.baseUrl, apiKey: c.apiKey, appType: 'workflow', responseMode: 'blocking' }
    const rules = String(c.rules).trim()
    const collected = []
    let firstErr = ''
    let failed = 0
    let done = 0

    const CONCURRENCY = 3
    let cursor = 0
    const worker = async () => {
      while (cursor < chunks.length) {
        const idx = cursor++
        try {
          const res = await runWorkflow({
            cfg: difyCfg,
            inputs: { alarms: JSON.stringify(chunks[idx]), rules },
            mode: 'blocking'
          })
          if (res.ok) {
            collected.push(...pickIllegal(res.outputs || stripFence(res.content)))
          } else {
            failed += 1
            if (!firstErr) firstErr = res.error
          }
        } catch (e) {
          failed += 1
          if (!firstErr) firstErr = e?.message || String(e)
        }
        done += 1
        patchTask(t, { checkedCount: done, failedChunks: failed })
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker))

    // 3. 生成 Excel 并上传后端换取下载直链（无不合法时只回写结果行，不生成文件）
    if (collected.length) {
      const columns = objectHeaders(collected).map((k) => ({ key: k, title: k, width: 18 }))
      const stamp = new Date().toISOString().slice(0, 10)
      const fileName = `${(t.name || '警情核查').replace(/[\\/:*?"<>|]/g, '_')}_${stamp}.xlsx`
      let dataBase64 = ''
      try {
        dataBase64 = await buildXlsxBase64(collected, columns, '不合法警情')
      } catch (e) {
        throw new Error(`结果 Excel 生成失败：${e?.message || e}`)
      }
      const up = await requestUploadAlarmResult({
        taskId: t.id, fileName, dataBase64,
        illegalCount: collected.length, resultRows: collected
      })
      if (!up.ok) throw new Error(`结果上传失败：${up.error}`)
      t.hasResult = true
      t.resultName = fileName
    }

    patchTask(t, {
      status: 'done',
      checkedCount: chunks.length,
      failedChunks: failed,
      illegalCount: collected.length,
      error: firstErr ? `部分分片核查失败：${firstErr}` : ''
    })
    toast(collected.length ? `核查完成，发现 ${collected.length} 条不合法警情，可下载结果` : '核查完成，未发现不合法警情')
  } catch (e) {
    patchTask(t, { status: 'failed', error: String(e?.message || e) })
    toast(`任务执行失败：${e?.message || e}`)
  } finally {
    runningId.value = ''
    await loadTasks()
  }
}

// ── 结果查看 / 下载 ──────────────────────────────────
const viewingHeaders = computed(() => objectHeaders(viewingRows.value))

async function viewResult(t) {
  const res = await requestGetAlarmTask({ taskId: t.id })
  if (!res.ok) {
    toast(`结果读取失败：${res.error}`)
    return
  }
  viewing.value = res.task
  viewingRows.value = Array.isArray(res.task.resultRows) ? res.task.resultRows : []
}

function downloadResult(t) {
  const url = alarmTaskResultUrl(t)
  if (!url) {
    toast('该任务暂无结果文件')
    return
  }
  const a = document.createElement('a')
  a.href = url
  a.download = t.resultName || '不合法警情核查结果.xlsx'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

// ── 页面提示 ──────────────────────────────────────────
const tip = ref('')
let tipTimer = null
function toast(msg) {
  tip.value = msg
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => { tip.value = '' }, 2600)
}

onMounted(() => {
  loadFieldMap()
  loadCfg()
  ensureServers()
  loadTasks()
})
</script>

<style scoped>
.ac-page { min-height: 100vh; background: var(--background); color: var(--text-primary); }
.content-wrapper { max-width: 1180px; margin: 0 auto; padding: 18px 24px 40px; display: flex; flex-direction: column; gap: 14px; }
.panel { background: var(--surface-bg); border: 1px solid var(--tint-border); border-radius: 14px; padding: 14px 18px; }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.p-title { margin: 0; font-size: 15px; font-weight: 600; }
.p-title .num { color: var(--primary); margin-left: 8px; font-size: 13px; }
.p-sub { font-size: 12px; color: var(--text-muted); }
.head-sub { margin: 0 0 4px; }

/* ── Tab ── */
.tabs { display: flex; gap: 8px; }
.tab {
  display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 18px;
  border-radius: 10px; border: 1px solid var(--tint-border); background: transparent;
  color: var(--text-secondary); font-size: 13.5px; font-weight: 600; cursor: pointer;
  font-family: inherit; transition: all 0.2s;
}
.tab:hover { color: var(--primary); border-color: var(--primary); }
.tab.on {
  color: var(--btn-primary-text, #e3f4fd);
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  border-color: transparent;
}
.tab-num { font-size: 11.5px; color: var(--primary); }
.tab.on .tab-num { color: var(--btn-primary-text, #e3f4fd); }
.tab-num.editing { color: var(--warning, #FFA502); }

/* ── 两步向导 ── */
.steps { display: flex; align-items: center; gap: 12px; }
.step {
  display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px;
  border-radius: 10px; border: 1px solid var(--tint-border); background: transparent;
  color: var(--text-secondary); font-size: 13.5px; font-weight: 600; cursor: pointer;
  font-family: inherit; transition: all 0.2s;
}
.step:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.step:disabled { opacity: 0.45; cursor: not-allowed; }
.step.on {
  color: var(--btn-primary-text, #e3f4fd);
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  border-color: transparent;
}
.step-idx {
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; border-radius: 50%;
  border: 1px solid currentColor; font-size: 12px;
}
.step.done:not(.on) { color: var(--success); border-color: var(--success); }
.step-ok { font-style: normal; font-size: 11.5px; font-weight: 500; }
.step-line { flex: 0 0 36px; height: 1px; background: var(--tint-border); }

.src-pills { display: flex; gap: 8px; flex-wrap: wrap; }
.src-pill {
  height: 30px; padding: 0 16px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
  font-family: inherit; cursor: pointer; transition: all 0.18s;
  border: 1px solid var(--tint-border); background: transparent; color: var(--text-secondary);
}
.src-pill:hover { color: var(--primary); border-color: var(--primary); }
.src-pill.on {
  color: var(--primary); border-color: var(--primary); background: var(--tint-bg);
}
.pull-f { justify-content: flex-end; }
.pull-f .btn { height: 34px; }
.excel-box { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.excel-input { display: none; }
.excel-name {
  font-size: 12px; color: var(--text-muted); max-width: 460px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.map-meta { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; margin-top: 4px; }
.map-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip {
  display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 999px;
  font-size: 11.5px; color: var(--primary);
  border: 1px solid var(--tint-border); background: var(--tint-bg);
}
.unmapped-line { margin: 0; font-size: 11.5px; color: var(--warning, #FFA502); line-height: 1.7; word-break: break-all; }

/* ── 配置区 ── */
.cfg-panel { display: flex; flex-direction: column; gap: 12px; }
.cfg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.f { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--text-secondary); }
.f-name { max-width: 420px; }
.f-rules { width: 100%; }
.i {
  width: 100%; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 12.5px;
  background: var(--input-bg); border: 1px solid var(--tint-border); color: var(--text-primary);
}
.i:focus { outline: none; border-color: var(--primary); }
select.i { cursor: pointer; }
select.i:disabled { opacity: 0.5; cursor: not-allowed; }
.ta { resize: vertical; min-height: 96px; line-height: 1.65; }
.cfg-acts { display: flex; gap: 10px; flex-wrap: wrap; }
.err { margin: 0; font-size: 12px; color: var(--error); line-height: 1.6; word-break: break-all; }
.local-tip { margin: 0; font-size: 11.5px; color: var(--text-muted); line-height: 1.7; }
.edit-banner {
  display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 9px;
  background: rgba(255, 165, 2, 0.1); border: 1px solid rgba(255, 165, 2, 0.35);
  color: var(--warning, #FFA502); font-size: 12.5px;
}
.edit-banner .mini { margin-left: auto; }

/* ── 按钮 ── */
.btn {
  display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 16px;
  border-radius: 9px; border: 1px solid var(--tint-border); background: var(--tint-bg);
  color: var(--primary); font-size: 12.5px; font-weight: 500; cursor: pointer; font-family: inherit;
  transition: all 0.2s;
}
.btn:hover:not(:disabled) { background: var(--hover-bg); }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn.primary {
  background: var(--tint-bg);
  border-color: var(--primary); color: var(--primary);
}
.btn.primary:hover:not(:disabled) { background: var(--hover-bg); }
.btn.ghost { background: transparent; color: var(--text-secondary); border-color: var(--tint-border); }
.btn.ghost:hover { color: var(--primary); border-color: var(--primary); }

/* 行内小按钮 */
.mini {
  height: 26px; padding: 0 10px; border-radius: 7px; font-size: 12px; cursor: pointer;
  font-family: inherit; border: 1px solid var(--tint-border);
  background: var(--hover-bg); color: var(--text-secondary); transition: all 0.18s;
}
.mini:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.mini:disabled { opacity: 0.45; cursor: not-allowed; }
.mini.danger:hover:not(:disabled) { color: var(--error); border-color: var(--error); background: rgba(255, 71, 87, 0.12); }

/* ── 任务表 ── */
.tasks-tbl th, .tasks-tbl td { white-space: nowrap; }
.name-cell { max-width: 240px; overflow: hidden; text-overflow: ellipsis; color: var(--text-primary); }
.time-cell { font-size: 11.5px; color: var(--text-muted); }
.op-th { text-align: right; }
.op-cell { text-align: right; white-space: nowrap; }
.op-cell .mini { margin-left: 6px; }
tr.running td { background: var(--tint-bg); }
.badge {
  display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
  font-size: 11.5px; border: 1px solid var(--tint-border); color: var(--text-muted);
  background: var(--tint-bg);
}
.badge.pending { color: var(--text-muted); }
.badge.running { color: var(--primary); border-color: var(--primary); animation: pulse 1.2s ease-in-out infinite; }
.badge.done { color: var(--success); border-color: var(--success); }
.badge.failed { color: var(--error); border-color: var(--error); }
@keyframes pulse { 50% { opacity: 0.55; } }
.prog { display: flex; align-items: center; gap: 8px; min-width: 140px; }
.prog-bar { flex: 1; height: 6px; border-radius: 999px; background: var(--tint-bg); overflow: hidden; }
.prog-bar i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--primary), var(--secondary)); transition: width 0.3s; }
.prog-txt { font-size: 11.5px; color: var(--text-muted); white-space: nowrap; }
.bad-b { color: var(--error); }
.task-empty { padding: 26px 0 10px; }

/* ── 结果表 ── */
.table-wrap { margin-top: 10px; overflow-x: auto; border-radius: 10px; border: 1px solid var(--tint-border); }
.tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.tbl th {
  text-align: left; padding: 8px 10px; white-space: nowrap;
  background: var(--hover-bg); color: var(--primary);
  border-bottom: 1px solid var(--tint-border); font-weight: 600;
}
.tbl td {
  padding: 7px 10px; color: var(--text-secondary); border-bottom: 1px solid var(--tint-border);
  max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tbl tr:last-child td { border-bottom: 0; }
.stats { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.stat { font-size: 12px; color: var(--text-muted); }
.stat b { color: var(--primary); }
.stat.bad b { color: var(--error); }
.empty-line { margin: 10px 0 0; font-size: 12.5px; color: var(--text-muted); }

/* ── 新建任务弹窗 ── */
.dlg-mask {
  position: fixed; inset: 0; z-index: 600; display: flex; align-items: center; justify-content: center;
  background: var(--overlay-bg); backdrop-filter: blur(2px);
}
.dlg {
  width: 420px; max-width: calc(100vw - 48px); padding: 18px;
  background: var(--card-bg); border: 1px solid var(--tint-border); border-radius: 14px;
  box-shadow: var(--shadow-md);
  display: flex; flex-direction: column; gap: 12px;
}
.dlg h3 { margin: 0; font-size: 15px; }
.dlg-tip { margin: 0; font-size: 11.5px; color: var(--text-muted); line-height: 1.7; }
.dlg-acts { display: flex; justify-content: flex-end; gap: 10px; }

/* ── 空态 / 提示 ── */
.page-toast {
  position: fixed; left: 50%; bottom: 42px; transform: translateX(-50%); z-index: 700;
  padding: 9px 18px; border-radius: 10px; font-size: 12.5px;
  background: var(--card-bg); border: 1px solid var(--tint-border); color: var(--primary);
}
.toast-enter-active, .toast-leave-active { transition: all 0.22s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateX(-50%) translateY(8px); }
</style>
