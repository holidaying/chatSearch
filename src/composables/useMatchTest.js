/**
 * 第三方接口联调调试台：API 地址配置（localStorage 持久化）与连通性测试（轨迹页）
 * 门面写法与 useModelStore / useChatStore 一致；状态每次调用新建，随视图生命周期销毁。
 */
import { ref, watch } from 'vue'
import { requestExtraction, DEFAULT_API_URL } from '@/api/archive'
import { EXTRACT_FIELDS } from '@/constants/archive'
import { useToast } from '@/composables/useToast'

export function useMatchTest() {
  const { show: showToast } = useToast()

  const apiUrl = ref(localStorage.getItem('archive_api_url') || DEFAULT_API_URL)
  const apiError = ref('')
  const apiOk = ref(false)
  const testing = ref(false)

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
      const res = await requestExtraction({ apiUrl: url, persons: [], fields: EXTRACT_FIELDS })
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

  watch(apiUrl, (v) => {
    localStorage.setItem('archive_api_url', v)
    apiError.value = ''
    apiOk.value = false
  })

  return { apiUrl, apiError, apiOk, testing, testApi }
}
