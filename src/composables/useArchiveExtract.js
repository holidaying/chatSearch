/**
 * 大模型轨迹提取与结果导出（轨迹页）
 *
 * 门面写法与 useModelStore / useChatStore 一致；状态每次调用新建，随视图生命周期销毁。
 * 依赖注入：roster（名单/缓存门面）、match（API 地址）、records（视图共享的结果 ref，
 * 恢复缓存与主表格渲染均需直接读写）。
 */
import { ref, computed } from 'vue'
import { requestExtraction, mockExtraction, normalizeRecords } from '@/api/archive'
import { runWorkflow, pollWorkflowTask, workflowRecords } from '@/api/dify'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { exportXlsx, exportCsv } from '@/utils/excel'
import { EXTRACT_FIELDS, EXPORT_COLUMNS } from '@/constants/archive'
import { useToast } from '@/composables/useToast'

export function useArchiveExtract({ roster, match, records }) {
  const { roster: rosterData, detectedKeys, cacheEnabled, saveRecordsCache, resetPhotos } = roster
  const { apiUrl, difyWorkflowId } = match
  const { show: showToast } = useToast()
  const { findModel } = useModelStore()

  const extracting = ref(false)
  const extractProgress = ref(0)
  const processedCount = ref(0)
  const extractError = ref('')

  let extractAbort = null

  // 是否走真实提取：名单就绪 + （可用的 Dify 工作流 或 已配置 API 地址）
  const useRealApi = computed(() => {
    if (!rosterData.value.rows.length) return false
    if (apiUrl.value.trim() !== '') return true
    const id = String(difyWorkflowId?.value || '')
    if (!id) return false
    const m = findModel(id)
    return !!(m && m.enabled && m.provider === 'dify-workflow' && m.apiKey && m.baseUrl)
  })

  /** 名单被整体替换时清空旧的提取结果与进度 */
  function onRosterReplaced() {
    records.value = []
    extractError.value = ''
    extractProgress.value = 0
  }

  /**
   * 解析「接口配置」里绑定的 Dify 工作流。
   * 未绑定 / 已停用 / 缺密钥 / 类型不符 → 返回 null，由调用方回落后端接口。
   */
  function resolveDifyWorkflow() {
    const id = String(difyWorkflowId?.value || localStorage.getItem('dify_archive_workflow_id') || '')
    if (!id) return null
    const m = findModel(id)
    if (!m || !m.enabled || m.provider !== 'dify-workflow' || !m.apiKey || !m.baseUrl) return null
    return m
  }

  /** 名单 → Dify 工作流入参（persons 以 JSON 文本传递，字段与后端接口保持一致） */
  function buildExtractInputs(persons) {
    const rows = persons.map((p) => {
      const o = {}
      Object.keys(p).forEach((k) => { if (k !== '__index') o[k] = p[k] })
      return o
    })
    return {
      count: persons.length,
      persons: JSON.stringify(rows),
      fields: EXTRACT_FIELDS.join(','),
      schema: JSON.stringify({ time: '时间', location: '地点', photo: '照片', region: '区域' })
    }
  }

  /**
   * Dify 工作流提取：async 提交 + 轮询，进度按已完成节点数在 5 → 65 之间线性推进。
   * @returns {Promise<{ok:boolean, records?:Array, error?:string, aborted?:boolean, source?:string}>}
   */
  async function extractByDify(cfg, persons) {
    const signal = extractAbort.signal
    const onProgress = ({ done = 0, total = 0 } = {}) => {
      if (total > 0) extractProgress.value = Math.min(65, 5 + Math.round((done / total) * 60))
    }
    let r = await runWorkflow({ cfg, inputs: buildExtractInputs(persons), mode: 'async', signal, onProgress })
    if (r.ok && r.async && r.taskId) {
      r = await pollWorkflowTask({ cfg, taskId: r.taskId, signal, onProgress })
    }
    if (!r.ok) {
      return { ok: false, aborted: !!r.aborted, error: r.error || 'Dify 工作流执行失败' }
    }
    const list = normalizeRecords(workflowRecords(r.outputs))
    if (!list.length) {
      return {
        ok: false,
        error: 'Dify 工作流执行成功，但未解析到轨迹记录（请确认输出变量为 records / data 数组）'
      }
    }
    return { ok: true, records: list, source: `Dify · ${cfg.name || '工作流'}` }
  }

  /**
   * 提取入口：按钮默认可点击，优先级 Dify 工作流 → 后端接口 → 本地模拟
   * - 名单未就绪            → 直接灌入模拟轨迹（便于演示/试用）
   * - 已绑定 Dify 工作流    → 走工作流；失败且配了接口则回落接口
   * - 接口调用失败          → 展示错误并提供「使用本地模拟数据」降级入口
   */
  async function runExtract() {
    if (extracting.value) return

    // 未上传名单时，直接用模拟数据填充
    if (!rosterData.value.rows.length) {
      runMockExtract({ silent: false, reason: '未上传名单，已载入模拟轨迹数据' })
      return
    }

    await ensureModels().catch(() => {})
    const wf = resolveDifyWorkflow()

    // Dify 未绑定且 API 地址为空时，无法调真实接口，同样走模拟数据
    if (!wf && !apiUrl.value.trim()) {
      runMockExtract({ silent: false, reason: '未绑定 Dify 工作流且未配置 API 地址，已载入模拟轨迹数据' })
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
      let res = null
      if (wf) {
        res = await extractByDify(wf, persons)
        // 用户主动中断则不再回落，直接按「已取消」处理
        if (!res.ok && !res.aborted && apiUrl.value.trim()) {
          showToast(`Dify 工作流未成功（${res.error}），已改走接口提取`, 'info')
          extractProgress.value = 40
          res = await requestExtraction({
            apiUrl: apiUrl.value,
            persons,
            fields: EXTRACT_FIELDS,
            signal: extractAbort.signal
          })
        }
      } else {
        res = await requestExtraction({
          apiUrl: apiUrl.value,
          persons,
          fields: EXTRACT_FIELDS,
          signal: extractAbort.signal
        })
      }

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
      resetPhotos()
      showToast(`${res.source ? res.source + ' 提取' : '提取'}完成，共 ${enriched.length} 条轨迹记录`, 'success')
      if (cacheEnabled.value) saveRecordsCache(enriched)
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

  /** 组件卸载时中断进行中的提取请求 */
  function abort() {
    if (extractAbort) extractAbort.abort()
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
    abort
  }
}
