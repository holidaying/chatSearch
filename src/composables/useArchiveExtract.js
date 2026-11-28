/**
 * 大模型轨迹提取与结果导出（轨迹页）
 *
 * 门面写法与 useModelStore / useChatStore 一致；状态每次调用新建，随视图生命周期销毁。
 * 依赖注入：roster（名单/缓存门面）、match（API 地址）、records（视图共享的结果 ref，
 * 恢复缓存与主表格渲染均需直接读写）。
 */
import { ref, computed } from 'vue'
import { requestExtraction, mockExtraction } from '@/api/archive'
import { exportXlsx, exportCsv } from '@/utils/excel'
import { EXTRACT_FIELDS, EXPORT_COLUMNS } from '@/constants/archive'
import { useToast } from '@/composables/useToast'

export function useArchiveExtract({ roster, match, records }) {
  const { roster: rosterData, detectedKeys, cacheEnabled, saveRecordsCache, resetPhotos } = roster
  const { apiUrl } = match
  const { show: showToast } = useToast()

  const extracting = ref(false)
  const extractProgress = ref(0)
  const processedCount = ref(0)
  const extractError = ref('')

  let extractAbort = null

  // 是否走真实接口：需同时满足「名单就绪」和「API 地址已配置」
  const useRealApi = computed(() =>
    rosterData.value.rows.length > 0 && apiUrl.value.trim() !== ''
  )

  /** 名单被整体替换时清空旧的提取结果与进度 */
  function onRosterReplaced() {
    records.value = []
    extractError.value = ''
    extractProgress.value = 0
  }

  /**
   * 提取入口：按钮默认可点击
   * - 名单就绪 + API 地址有效 → 调用真实大模型接口
   * - 未上传名单            → 直接灌入模拟轨迹（便于演示/试用）
   * - 接口调用失败          → 展示错误并提供「使用本地模拟数据」降级入口
   */
  async function runExtract() {
    if (extracting.value) return

    // 未上传名单时，直接用模拟数据填充
    if (!rosterData.value.rows.length) {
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

    const persons = rosterData.value.rows.map((r, i) => {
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
        fields: EXTRACT_FIELDS,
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
      resetPhotos()
      showToast(`提取完成，共 ${enriched.length} 条轨迹记录`, 'success')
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
