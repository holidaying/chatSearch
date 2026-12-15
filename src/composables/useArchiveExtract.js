/**
 * 人员轨迹页：批量提取 / 导出 / 大模型研判
 *
 * 数据来源只有一个 —— Dify 工作流（在「设置大模型」里配置 Dify 工作流类型）。
 * 名单以 CSV（或 xls/xlsx）原文件上传到 Dify，由工作流的 file 变量接收；
 * 工作流返回结构化轨迹，这里负责解析、展示、打包 ZIP 与调用大模型做整批研判。
 */
import { ref, computed } from 'vue'
import { mockExtraction, normalizeRecords } from '@/api/archive'
import { runWorkflow, pollWorkflowTask, workflowRecords, uploadDifyFile } from '@/api/dify'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { callProvider } from '@/api/provider'
import { exportXlsx, exportCsv } from '@/utils/excel'
import { buildZip, downloadBlob } from '@/utils/zip'
import { EXTRACT_FIELDS, EXPORT_COLUMNS } from '@/constants/archive'
import { useToast } from '@/composables/useToast'

export function useArchiveExtract({ roster, match, records, rosterFile }) {
  const { roster: rosterData, detectedKeys, cacheEnabled, saveRecordsCache, resetPhotos } = roster
  const { difyWorkflowId, fileVar, extraInputs } = match
  const { show: showToast } = useToast()
  const { findModel, modelState } = useModelStore()

  const extracting = ref(false)
  const extractProgress = ref(0)
  const processedCount = ref(0)
  const extractError = ref('')
  /** 工作流返回的原始 outputs，导出 ZIP 时附上，便于追溯 */
  const rawOutputs = ref(null)

  /* ── 大模型整批研判 ── */
  const analyzing = ref(false)
  const analysis = ref('')
  const analysisError = ref('')

  let extractAbort = null
  let analyzeAbort = null

  /** 解析「设置大模型」里绑定的 Dify 工作流；未绑定 / 缺密钥返回 null */
  function resolveDifyWorkflow() {
    const id = String(difyWorkflowId?.value || localStorage.getItem('dify_archive_workflow_id') || '')
    if (!id) return null
    const m = findModel(id)
    if (!m || !m.enabled || m.provider !== 'dify-workflow' || !m.apiKey || !m.baseUrl) return null
    return m
  }

  const useRealApi = computed(() => !!rosterData.value.rows.length && !!resolveDifyWorkflow())

  /** 研判用的模型：优先第一个已启用的非 Dify 配置（Dify 那条是业务工作流，不能拿来写报告） */
  const analyzeModel = computed(() => (modelState.list || []).find((m) => m.enabled !== false && m.provider !== 'dify-workflow' && m.provider !== 'dify-agent') || null)

  function onRosterReplaced() {
    records.value = []
    extractError.value = ''
    extractProgress.value = 0
    rawOutputs.value = null
    analysis.value = ''
    analysisError.value = ''
  }

  /** 额外 inputs（可选 JSON）：工作流除文件变量外还有固定参数时用 */
  function parseExtraInputs() {
    const raw = String(extraInputs?.value || '').trim()
    if (!raw) return { ok: true, value: {} }
    try {
      const v = JSON.parse(raw)
      if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: '附加 inputs 必须是 JSON 对象' }
      return { ok: true, value: v }
    } catch (e) {
      return { ok: false, error: `附加 inputs 不是合法 JSON：${e.message}` }
    }
  }

  /**
   * 走 Dify 工作流提取：先把名单文件上传（file 变量），再运行工作流。
   * 拿不到文件（例如从缓存恢复的名单）时退化为 persons JSON 传参。
   */
  async function extractByDify(cfg, persons) {
    const signal = extractAbort.signal
    const onProgress = ({ done = 0, total = 0 } = {}) => {
      if (total > 0) extractProgress.value = Math.min(65, 5 + Math.round((done / total) * 60))
    }

    const extra = parseExtraInputs()
    if (!extra.ok) return { ok: false, error: extra.error }

    const inputs = { ...extra.value }
    const varName = String(fileVar?.value || 'file').trim() || 'file'
    const file = rosterFile?.value || null
    if (file) {
      extractProgress.value = 8
      const up = await uploadDifyFile({ cfg, file })
      if (!up.ok) return { ok: false, error: up.error }
      inputs[varName] = { type: 'document', transfer_method: 'local_file', upload_file_id: up.id }
    } else {
      // 没有原始文件（名单来自缓存）时用 JSON 文本兜底，避免整批失败
      inputs.persons = JSON.stringify(persons.map(({ __index, __name, ...rest }) => rest))
      inputs.count = persons.length
      inputs.fields = EXTRACT_FIELDS.join(',')
    }

    extractProgress.value = 20
    let r = await runWorkflow({ cfg, inputs, mode: 'async', signal, onProgress })
    if (r.ok && r.async && r.taskId) {
      r = await pollWorkflowTask({ cfg, taskId: r.taskId, signal, onProgress })
    }
    if (!r.ok) return { ok: false, aborted: !!r.aborted, error: r.error || 'Dify 工作流执行失败' }

    rawOutputs.value = r.outputs || null
    const list = normalizeRecords(workflowRecords(r.outputs))
    if (!list.length) {
      return {
        ok: false,
        error: '工作流执行成功，但没有解析到轨迹记录：请确认工作流输出变量名为 records / data，且是对象数组'
      }
    }
    return { ok: true, records: list, source: `Dify · ${cfg.name || '工作流'}` }
  }

  async function runExtract() {
    if (extracting.value) return

    if (!rosterData.value.rows.length) {
      runMockExtract({ silent: false, reason: '未上传名单，已载入模拟轨迹数据' })
      return
    }

    await ensureModels().catch(() => {})
    const wf = resolveDifyWorkflow()
    if (!wf) {
      extractError.value = '还没有关联 Dify 工作流：请在右侧选择一条「Dify 工作流」类型的大模型配置后再提取'
      showToast('请先在右侧关联 Dify 工作流', 'info')
      return
    }

    extracting.value = true
    extractError.value = ''
    extractProgress.value = 5
    processedCount.value = 0

    extractAbort = new AbortController()

    const persons = rosterData.value.rows.map((r, i) => {
      const o = { ...r }
      const k = detectedKeys.value
      o.__index = i
      o.__name = (k.name && r[k.name]) || (k.idCard && r[k.idCard]) || `第${i + 1}条`
      return o
    })

    try {
      const res = await extractByDify(wf, persons)
      if (!res.ok) {
        extractError.value = res.aborted ? '已取消提取' : res.error
        extractProgress.value = 0
        return
      }

      extractProgress.value = 70
      const nameByIndex = new Map(persons.map((p, i) => [i, p.__name]))
      const enriched = res.records.map((r, i) => ({
        ...r,
        person: r.person || nameByIndex.get(i) || '',
        photo: r.photo || ''
      }))

      extractProgress.value = 100
      processedCount.value = persons.length
      records.value = enriched
      resetPhotos()
      showToast(`${res.source} 提取完成，共 ${enriched.length} 条轨迹记录`, 'success')
      if (cacheEnabled.value) saveRecordsCache(enriched)
    } catch (e) {
      extractError.value = e?.message || String(e)
      extractProgress.value = 0
    } finally {
      extracting.value = false
      extractAbort = null
    }
  }

  function runMockExtract(opts = {}) {
    const { silent = false, reason = '' } = opts
    extractError.value = ''
    extracting.value = false
    extractProgress.value = 100

    const persons = rosterData.value.rows.map((r, i) => {
      const k = detectedKeys.value
      return { ...r, 姓名: (k.name && r[k.name]) || `第${i + 1}条` }
    })

    const list = mockExtraction(persons)
    records.value = list
    resetPhotos()
    processedCount.value = rosterData.value.rows.length

    if (!silent) {
      showToast(reason ? `${reason}（共 ${list.length} 条）` : `已生成 ${list.length} 条本地模拟轨迹`, 'info')
    }
    if (cacheEnabled.value) saveRecordsCache(list)
  }

  /* ── 导出 ─────────────────────────────── */
  function exportBaseName() {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
    return `人员轨迹_${stamp}`
  }

  function doExportXlsx(rows) {
    exportXlsx(rows, EXPORT_COLUMNS, exportBaseName())
    showToast(`已导出 ${rows.length} 条记录（XLSX）`, 'success')
  }

  function doExportCsv(rows) {
    exportCsv(rows, EXPORT_COLUMNS, exportBaseName())
    showToast(`已导出 ${rows.length} 条记录（CSV）`, 'success')
  }

  /** CSV 单元格转义 */
  function cell(v) {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }

  function rowsToCsv(rows, columns) {
    const head = columns.map((c) => cell(c.title)).join(',')
    const body = rows.map((r) => columns.map((c) => cell(r[c.key])).join(',')).join('\n')
    return `\uFEFF${head}\n${body}`
  }

  function safeName(s) {
    return String(s || '未命名').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)
  }

  /**
   * 批量导出 ZIP：每人一份 CSV + 一份汇总 CSV + 工作流原始输出 JSON
   * @param {Array} rows 以当前筛选结果为准
   */
  function doExportZip(rows) {
    if (!rows.length) {
      showToast('没有可导出的记录', 'info')
      return
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
    const byPerson = new Map()
    rows.forEach((r) => {
      const key = String(r.person || '未命名')
      if (!byPerson.has(key)) byPerson.set(key, [])
      byPerson.get(key).push(r)
    })

    const files = []
    byPerson.forEach((list, person) => {
      // 文件名带身份证/手机号前缀，避免同名冲突
      const extra = list[0]?.idCard || list[0]?.phone || ''
      files.push({
        name: `人员轨迹/${safeName(person)}${extra ? `_${safeName(extra)}` : ''}.csv`,
        data: rowsToCsv(list, EXPORT_COLUMNS)
      })
    })
    files.push({ name: '人员轨迹/汇总.csv', data: rowsToCsv(rows, EXPORT_COLUMNS) })
    if (rawOutputs.value) {
      files.push({ name: '人员轨迹/工作流原始输出.json', data: JSON.stringify(rawOutputs.value, null, 2) })
    }
    files.push({
      name: '人员轨迹/说明.txt',
      data: [
        `导出时间：${new Date().toLocaleString()}`,
        `人员数：${byPerson.size}`,
        `轨迹条数：${rows.length}`,
        '数据来源：Dify 工作流（人员轨迹）',
        '目录结构：每人一份 CSV + 汇总.csv + 工作流原始输出.json'
      ].join('\r\n')
    })

    downloadBlob(buildZip(files), `人员轨迹_${stamp}.zip`)
    showToast(`已打包 ${byPerson.size} 人 / ${rows.length} 条轨迹`, 'success')
  }

  /* ── 大模型整批研判 ───────────────────── */
  async function runAnalyze() {
    if (analyzing.value) return
    if (!records.value.length) {
      showToast('还没有轨迹数据，先提取或载入数据', 'info')
      return
    }
    const cfg = analyzeModel.value
    if (!cfg) {
      analysisError.value = '没有可用的大模型：请到「设置大模型」新增一条非 Dify 的模型配置'
      return
    }

    analyzing.value = true
    analysis.value = ''
    analysisError.value = ''
    analyzeAbort = new AbortController()

    const compact = records.value.slice(0, 300).map((r) => ({
      人员: r.person, 时间: r.time, 地点: r.location, 区域: r.region, 照片: r.photo ? '有' : '无'
    }))
    try {
      const res = await callProvider({
        cfg,
        messages: [
          {
            role: 'system',
            content: '你是情报研判助手。基于给定的人员轨迹数据输出中文研判：'
              + '1. 先给整体结论（几人、几条轨迹、时间跨度、活动区域分布）；'
              + '2. 按人员分组列出关键活动特征（常出现的地点/时段/异常点）；'
              + '3. 给出需要进一步核查的线索；'
              + '4. 只依据数据说话，不要编造；不要输出 JSON 或代码块。'
          },
          { role: 'user', content: JSON.stringify(compact) }
        ],
        stream: true,
        signal: analyzeAbort.signal,
        onDelta: (_c, full) => { analysis.value = full }
      })
      if (!res.ok) analysisError.value = res.error || '大模型调用失败'
    } catch (e) {
      analysisError.value = e?.message || String(e)
    } finally {
      analyzing.value = false
      analyzeAbort = null
    }
  }

  function stopAnalyze() {
    if (analyzeAbort) analyzeAbort.abort()
  }

  function abort() {
    if (extractAbort) extractAbort.abort()
    if (analyzeAbort) analyzeAbort.abort()
  }

  return {
    extracting,
    extractProgress,
    processedCount,
    extractError,
    useRealApi,
    onRosterReplaced,
    runExtract,
    runMockExtract,
    doExportXlsx,
    doExportCsv,
    doExportZip,
    analyzing,
    analysis,
    analysisError,
    analyzeModel,
    runAnalyze,
    stopAnalyze,
    abort
  }
}
