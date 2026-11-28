/**
 * 人员名单解析、IndexedDB 本地缓存、照片加载状态机（轨迹页）
 *
 * 门面写法与 useModelStore / useChatStore 一致，但状态刻意「每次调用新建」
 * 而非模块级单例：本页状态与组件挂载周期绑定（离开路由即清空），
 * 若做单例会改变 cacheEnabled=false 时重新进入页面的行为。
 *
 * records 为视图注入的共享 ref：恢复缓存 / 覆盖名单时需同步写清。
 */
import { ref, computed, watch } from 'vue'
import { checkExtension, parseRosterFile, detectPersonKeys } from '@/utils/excel'
import { idbSet, idbGet, idbDel } from '@/utils/idb'
import { useToast } from '@/composables/useToast'

const CACHE_ROSTER = 'roster'
const CACHE_RECORDS = 'records'
const CACHE_META = 'meta'

export function useArchiveRoster({ records, onRosterReplaced } = {}) {
  const { show: showToast } = useToast()

  const parseError = ref('')
  const roster = ref({ headers: [], rows: [], fileName: '', size: 0 })
  const detectedKeys = computed(() => detectPersonKeys(roster.value.headers))

  const cacheEnabled = ref(localStorage.getItem('archive_cache_enabled') !== 'false')
  const cacheInfo = ref({ lastSaved: '', records: 0 })

  // 图片加载状态：url → loading | loaded | failed
  const photoStatus = ref(new Map())
  let photoWatchTimer = null

  /* ── 上传与解析 ─────────────────────────── */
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
      // 名单被整体替换时，由外部清空旧的提取结果与进度
      onRosterReplaced?.()
      showToast(`已解析 ${parsed.rows.length} 条人员记录`, 'success')
      if (cacheEnabled.value) saveCache(CACHE_ROSTER, parsed)
    } catch (e) {
      parseError.value = `解析失败：${e?.message || e}`
    }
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

  /** 供提取流程回写轨迹缓存 */
  function saveRecordsCache(list) {
    return saveCache(CACHE_RECORDS, list)
  }

  watch(cacheEnabled, (v) => {
    localStorage.setItem('archive_cache_enabled', String(v))
    if (v) {
      if (roster.value.rows.length) saveCache(CACHE_ROSTER, roster.value)
      if (records.value.length) saveCache(CACHE_RECORDS, records.value)
    }
  })

  /* ── 照片加载状态机 ─────────────────────── */
  function resetPhotos() {
    photoStatus.value = new Map()
  }

  /** 记录图片加载结果 */
  function markPhoto(r, st) {
    if (!r.photo) return
    const map = new Map(photoStatus.value)
    map.set(r.photo, st)
    photoStatus.value = map
  }

  /** 读取图片加载状态：loading / loaded / failed */
  function photoState(r) {
    if (!r.photo) return 'failed'
    const st = photoStatus.value.get(r.photo)
    return st || 'loading'
  }

  /** 图片加载超时兜底：外网不可达时请求会一直挂着，需主动降级为占位图 */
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

  function stopPhotoWatchdog() {
    clearInterval(photoWatchTimer)
  }

  return {
    parseError,
    roster,
    detectedKeys,
    cacheEnabled,
    cacheInfo,
    handleFile,
    restoreCache,
    clearCache,
    saveRecordsCache,
    resetPhotos,
    markPhoto,
    photoState,
    startPhotoWatchdog,
    stopPhotoWatchdog
  }
}
