/**
 * 语音输入（ASR）composable —— 浏览器 Web Speech API 路线
 *
 * 体验对齐 Trae：点麦克风开始说话，识别文本实时同步进输入框（未定稿的中间
 * 结果也会流式显示），再点一次（或自动静音超时）结束。
 *
 * 技术要点：
 *   - webkitSpeechRecognition / SpeechRecognition（Chromium 系浏览器内置，走厂商 ASR）
 *   - interimResults: true → 中间结果流式回调（会随发音不断修正），final 才是定稿
 *   - continuous: true → 连续听写，说话停顿不自动结束；onend 后若仍是录音态则重启
 *     （Chrome 会在静音约 60s 或网络抖动后主动断开）
 *   - 输出契约：finalText（本轮累计定稿）+ interimText（当前中间结果），
 *     调用方负责合成「final + interim」写进输入框 v-model
 *
 * 备选扩展位：内网/无外网环境可换「录音 + 后端 ASR 转发」（MediaRecorder →
 * agent-server /asr → Whisper/Paraformer），调用方只需替换本 composable 内部实现，
 * 对外契约不变。
 */
import { computed, onBeforeUnmount, ref } from 'vue'

export function useSpeechRecognition({ lang = 'zh-CN', onError } = {}) {
  const SR = typeof window !== 'undefined'
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null

  /** 浏览器是否支持 Web Speech API（ref：调用方统一以 .value 判断，避免裸布尔误用） */
  const supported = ref(!!SR)
  const recording = ref(false)
  /** 本轮累计定稿文本（final） */
  const finalText = ref('')
  /** 当前未定稿中间结果（会流式变化，可能为空） */
  const interimText = ref('')
  /** 用户是否手动停止（onend 重启时区分「主动停」与「自动断开」） */
  let manualStop = false
  let rec = null

  const combined = computed(() => (finalText.value + interimText.value).trimStart())

  function ensureRec() {
    if (rec) return rec
    rec = new SR()
    rec.lang = lang
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (event) => {
      let fin = ''
      let inter = ''
      // 只处理本次回调新增的结果段（resultIndex），已定稿的历史段不再重复累计
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const item = event.results[i]
        const text = item[0] && item[0].transcript ? item[0].transcript : ''
        if (!text) continue
        if (item.isFinal) fin += text
        else inter += text
      }
      if (fin) finalText.value += fin
      interimText.value = inter
    }
    rec.onerror = (event) => {
      const err = event.error || 'unknown'
      // no-speech 不算错误：静音超时，静默等待下一句
      if (err === 'no-speech') return
      manualStop = true
      recording.value = false
      const msg = err === 'not-allowed' || err === 'service-not-allowed'
        ? '麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试'
        : err === 'network'
          ? '语音识别网络异常（浏览器 ASR 需要外网），可稍后重试'
          : `语音识别失败：${err}`
      try { onError && onError(msg) } catch (e) { /* 回调异常不阻塞 */ }
    }
    rec.onend = () => {
      if (manualStop || !recording.value) return
      // 浏览器自动断开（静音超时/网络抖动）：仍在录音态则无缝重启，保持连续听写
      try { rec.start() } catch (e) { recording.value = false }
    }
    return rec
  }

  function start() {
    if (!supported.value) {
      onError && onError('当前浏览器不支持语音输入，请使用 Chrome / Edge')
      return false
    }
    if (recording.value) return true
    const r = ensureRec()
    finalText.value = ''
    interimText.value = ''
    manualStop = false
    try {
      r.start()
      recording.value = true
      return true
    } catch (e) {
      recording.value = false
      onError && onError(`无法启动语音识别：${e?.message || e}`)
      return false
    }
  }

  function stop() {
    if (!rec) return
    manualStop = true
    recording.value = false
    try { rec.stop() } catch (e) { /* 已停止时 stop 可能抛错，忽略 */ }
  }

  /**
   * 结束并把中间结果定稿：把未定稿的 interim 全部计入 final（置信度足够场景可忽略），
   * 返回本轮完整文本。调用方在「点停止」时调用。
   */
  function finish() {
    stop()
    const full = combined.value
    finalText.value = ''
    interimText.value = ''
    return full
  }

  onBeforeUnmount(() => stop())

  return { supported, recording, finalText, interimText, combined, start, stop, finish }
}
