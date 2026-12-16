/**
 * 语音输入「内网录音转写」路线 —— MediaRecorder 录音 → agent-server /asr 转发 → 内网 ASR
 *
 * 与 useSpeechRecognition（浏览器 Web Speech API 路线）对外契约一致：
 *   recording / start / stop；区别是本路线为「录完整段再转写」（内网无流式 ASR 时的务实方案）。
 *
 * 流程：getUserMedia 采音 → MediaRecorder 分片累积 → stop() 后合成 Blob →
 *       POST /agent-api/asr/transcribe（multipart）→ { ok, text } → resolve(text)
 *
 * 细节：
 *   - 浏览器输出的 audio/webm 大部分自建 whisper 服务可直接解码；Safari 走 audio/mp4
 *   - maxSeconds 超时自动停止（防止忘记关导致超大文件）
 *   - busy 状态覆盖「停止 → 等待转写返回」的间隙，UI 用转圈提示
 */
import { onBeforeUnmount, ref } from 'vue'
import { requestAsrTranscribe } from '@/api/agentExt'

export function useAsrDictation({ maxSeconds = 60, onError, onFinish } = {}) {
  const recording = ref(false)
  /** true = 录音已结束、正在等服务端转写返回 */
  const busy = ref(false)

  let stream = null
  let recorder = null
  let chunks = []
  let timer = null
  let aborted = false

  async function start() {
    if (recording.value) return true
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      onError && onError('当前浏览器不支持录音（MediaRecorder 不可用）')
      return false
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      onError && onError('麦克风权限被拒绝或设备不可用，请检查浏览器权限设置')
      return false
    }
    chunks = []
    aborted = false
    // webm/opus 兼容面最广；Safari 不支持 webm 时回退 mp4
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      .find((m) => MediaRecorder.isTypeSupported(m)) || ''
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data) }
    recorder.onstop = async () => {
      release()
      if (aborted) { busy.value = false; return }
      busy.value = true
      try {
        const type = recorder.mimeType || mime || 'audio/webm'
        const blob = new Blob(chunks, { type })
        const res = await requestAsrTranscribe(blob)
        if (res.ok) {
          onFinish && onFinish(String(res.text || ''))
        } else {
          onError && onError(res.error || '语音识别失败')
        }
      } catch (e) {
        onError && onError(`语音识别请求失败：${e?.message || e}`)
      } finally {
        busy.value = false
        chunks = []
      }
    }
    recorder.start(1000) // 每秒一片，断流时已录内容不丢失
    recording.value = true
    // 超时自动截断：到时长上限后自动 stop 并转写
    timer = setTimeout(() => { if (recording.value) stop() }, maxSeconds * 1000)
    return true
  }

  /** 停止录音并触发转写；返回 void，结果经 onFinish/onError 回调 */
  function stop() {
    if (!recording.value || !recorder) return
    recording.value = false
    try { recorder.stop() } catch (e) { release(); busy.value = false }
  }

  /** 放弃本次录音：停止采音但不转写（组件卸载/发送打断时用） */
  function abort() {
    aborted = true
    if (recording.value && recorder) {
      recording.value = false
      try { recorder.stop() } catch (e) { release() }
    } else {
      release()
      busy.value = false
    }
  }

  function release() {
    if (timer) { clearTimeout(timer); timer = null }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
    }
  }

  onBeforeUnmount(() => abort())

  return { recording, busy, start, stop, abort }
}
