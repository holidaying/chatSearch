<template>
  <div class="composer">
    <!-- 附件预览：无附件但处于 URL 输入态时也要渲染，否则「从 URL 添加图片」点不开 -->
    <div v-if="files.length || urlMode" class="attach">
      <div v-for="(f, i) in files" :key="i" class="att">
        <img :src="f.url" :alt="f.name" @error="onThumbError" />
        <button class="att-x" type="button" title="移除" @click="files.splice(i, 1)">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
      <button v-if="urlMode" class="att-add url" type="button">
        <input
          ref="urlInput"
          v-model="urlText"
          class="url-input"
          placeholder="粘贴图片地址后回车"
          @keydown.enter.prevent="addByUrl"
          @blur="urlMode = false"
        />
      </button>
    </div>

    <div class="box" :class="{ focused }">
      <textarea
        ref="ta"
        v-model="text"
        class="ta"
        rows="1"
        :disabled="disabled"
        :placeholder="placeholder"
        @input="resize"
        @click="syncSlash"
        @keydown="onKeydown"
        @paste="onPaste"
        @focus="focused = true"
        @blur="focused = false"
      ></textarea>

      <div class="bar">
        <div class="tools">
          <button class="tool" type="button" title="上传图片" @click="pickFiles">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
            </svg>
          </button>
          <button class="tool" type="button" title="从 URL 添加图片" @click="openUrl">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
              <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
            </svg>
          </button>
          <button
            class="tool toggle"
            :class="{ on: thinking }"
            type="button"
            :title="thinking ? '思考模式已开启' : '思考模式已关闭'"
            @click="thinking = !thinking"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 18h6M10 21h4" />
              <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.45.9 1.05.9 1.7h5.4c0-.65.3-1.25.9-1.7A6 6 0 0 0 12 3z" />
            </svg>
            深度思考
          </button>
          <button
            ref="agentBtnRef"
            class="tool agent"
            :class="{ on: pickerOpen || !!currentAgent }"
            type="button"
            :title="agentTip"
            @click="togglePicker"
          >
            <span v-if="currentAgent" class="agent-ico" v-html="currentAgent.icon"></span>
            <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="4" y="8" width="16" height="11" rx="2.5" />
              <path d="M12 8V4.6" /><circle cx="12" cy="3.4" r="1.2" />
              <path d="M9.2 13h.01M14.8 13h.01" /><path d="M9.6 16.2h4.8" />
            </svg>
            <span class="agent-name">{{ currentAgent ? currentAgent.name : '智能体' }}</span>
            <svg class="agent-chev" :class="{ up: pickerOpen }" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <label class="model" :title="modelTip">
            <span>模型</span>
            <select ref="selRef" v-model="model" class="model-sel">
              <option v-for="m in models" :key="m.value" :value="m.value">{{ m.label }}</option>
            </select>
            <span v-if="model && !hasKey" class="model-warn" title="该模型未填写 API Key，发送会失败">缺密钥</span>
          </label>
        </div>

        <div class="right">
          <span class="hint font-mono">{{ text.length }} 字 · Enter 发送</span>
          <button v-if="sending" class="btn-stop" type="button" @click="emit('stop')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
            停止
          </button>
          <button
            v-else
            class="btn-send"
            type="button"
            :disabled="!canSend"
            :title="canSend ? '发送（Enter）' : '输入问题后发送'"
            @click="submit"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
            发送
          </button>
        </div>
      </div>

      <!-- 智能体候选：点击「智能体」按钮或输入 / 时弹出，两种入口共用同一份列表 -->
      <div v-if="pickerOpen" ref="pickerRef" class="picker" @mousedown.prevent>
        <div class="pk-head">
          <span class="pk-title">选择智能体</span>
          <span v-if="slashMode && slashQuery" class="pk-kw">/{{ slashQuery }}</span>
          <span class="pk-hint">↑ ↓ 移动 · Enter 选用 · Esc 关闭</span>
        </div>
        <ul v-if="pickerList.length" class="pk-list">
          <template v-for="row in pickerRows" :key="row.key">
            <li v-if="row.type === 'group'" class="pk-group">
              <span class="pk-gname">{{ row.label }}</span>
              <span class="pk-gcount">{{ row.count }}</span>
              <span class="pk-gtip">{{ row.tip }}</span>
            </li>
            <li v-else
                class="pk-item"
                :class="{ hover: row.index === cursor, current: row.agent.id === agentId }"
                @mouseenter="cursor = row.index"
                @click="pickAgent(row.agent)">
              <span class="pk-ico" v-html="row.agent.icon"></span>
              <span class="pk-body">
                <span class="pk-name">
                  {{ row.agent.name }}
                  <em v-if="row.agent.id === agentId" class="pk-badge">当前</em>
                </span>
                <span class="pk-desc">{{ row.agent.description }}</span>
              </span>
              <span class="pk-cat">{{ row.agent.category }}</span>
            </li>
          </template>
        </ul>
        <p v-else class="pk-empty">{{ agents.length ? '没有匹配的智能体' : '智能体列表加载中…' }}</p>
        <p v-if="agentsError" class="pk-err">{{ agentsError }}</p>
      </div>
    </div>

    <input ref="fileInput" type="file" accept="image/*" multiple class="hidden" @change="onFiles" />
    <p v-if="tip" class="tip">{{ tip }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { PLACEHOLDER_IMG } from '@/utils/excel'
import { GROUP_META, groupOf } from '@/api/agent'

const props = defineProps({
  sending: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  defaultThinking: { type: Boolean, default: true },
  agentName: { type: String, default: '' },
  /** 当前选用的模型 ID（'' = 内置演示 / 后端网关默认模型） */
  modelValue: { type: String, default: '' },
  models: {
    type: Array,
    default: () => [{ value: '', label: '本地演示模型', ready: true }]
  },
  /** 可选智能体列表（图标 / 名称 / 分类 / 简介） */
  agents: { type: Array, default: () => [] },
  /** 当前会话绑定的智能体 ID，空串表示未使用智能体 */
  agentId: { type: String, default: '' },
  /** 业务智能体拉取失败原因，非空时在面板底部提示 */
  agentsError: { type: String, default: '' }
})
const emit = defineEmits(['send', 'stop', 'model-change', 'agent-change'])

const ta = ref(null)
const selRef = ref(null)
const fileInput = ref(null)
const urlInput = ref(null)
const agentBtnRef = ref(null)
const pickerRef = ref(null)
const text = ref('')
const files = ref([])
const thinking = ref(props.defaultThinking)
/** 模型选择：值由父级持有（settings.modelId），切换即通知父级持久化 */
const model = computed({
  get: () => props.modelValue,
  set: (v) => emit('model-change', v)
})
const currentChoice = computed(() => props.models.find((m) => m.value === model.value) || null)
/** 内置模式（value 为空串）不需要密钥 */
const hasKey = computed(() => !model.value || currentChoice.value?.ready !== false)
const modelTip = computed(() => {
  if (!model.value) return '未选用自定义模型：本地模式为演示回复，接口模式由后端网关决定模型'
  const via = currentChoice.value?.provider === 'anthropic' ? 'Anthropic 协议浏览器直连' : 'OpenAI 兼容协议浏览器直连'
  return `${via}${hasKey.value ? '' : ' · 尚未填写 API Key'}`
})
const focused = ref(false)
const urlMode = ref(false)
const urlText = ref('')
const tip = ref('')

// ---- 智能体选择（按钮面板 / 「/」快捷面板共用）----
const pickerOpen = ref(false)
/** true = 由输入框中的 / 唤起，选中后需要把 /关键词 从文本里删掉 */
const slashMode = ref(false)
const slashQuery = ref('')
const cursor = ref(0)

const currentAgent = computed(() => props.agents.find((a) => a.id === props.agentId) || null)
const agentTip = computed(() =>
  currentAgent.value
    ? `当前智能体：${currentAgent.value.name}，回复会带入其角色设定；点击可更换`
    : '选择智能体，或在输入框键入 / 快速选择'
)
const pickerList = computed(() => {
  const q = slashQuery.value.trim().toLowerCase()
  if (!q) return props.agents
  return props.agents.filter((a) =>
    `${a.name} ${a.description || ''} ${a.category || ''} ${(a.tags || []).join(' ')}`.toLowerCase().includes(q)
  )
})

watch(pickerList, (l) => {
  if (cursor.value > l.length - 1) cursor.value = Math.max(0, l.length - 1)
})

/** 面板渲染行：在扁平候选里插入分组标题，保证 cursor 仍按 pickerList 下标导航 */
const srcOf = groupOf
const pickerRows = computed(() => {
  const rows = []
  const list = pickerList.value
  let last = ''
  list.forEach((a, i) => {
    const src = srcOf(a)
    if (src !== last) {
      rows.push({
        type: 'group', key: `g-${src}`, label: GROUP_META[src].label, tip: GROUP_META[src].tip,
        count: list.filter((x) => srcOf(x) === src).length
      })
      last = src
    }
    rows.push({ type: 'agent', key: a.id, agent: a, index: i })
  })
  return rows
})

function closePicker() {
  pickerOpen.value = false
  slashMode.value = false
  slashQuery.value = ''
}

function togglePicker() {
  if (pickerOpen.value) { closePicker(); return }
  slashMode.value = false
  slashQuery.value = ''
  cursor.value = 0
  pickerOpen.value = true
}

const canSend = computed(() => !props.disabled && (!!text.value.trim() || files.value.length > 0))
const placeholder = computed(() =>
  props.agentName ? `向「${props.agentName}」提问…（Enter 发送，Shift+Enter 换行，输入 / 切换智能体）`
    : '输入消息，Enter 发送，Shift+Enter 换行，输入 / 选择智能体'
)

watch(() => props.defaultThinking, (v) => { thinking.value = v })

/**
 * 候选列表与选中值在同一次更新中变化（例如停用/删除当前选中的模型）时，
 * Vue 会先移除 <option> 再回填 value，浏览器会留下 selectedIndex=-1 的空框。
 * 这里在 DOM 更新后显式对齐一次。
 */
watch(
  () => [props.modelValue, props.models.map((m) => m.value).join('|')],
  async () => {
    await nextTick()
    const el = selRef.value
    if (!el) return
    const inList = props.models.some((m) => m.value === props.modelValue)
    const want = inList ? props.modelValue : ''
    if (el.value !== want) el.value = want
  }
)

function resize() {
  const el = ta.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  syncSlash()
}

/**
 * 取光标前最后一个「/词」的区间：仅当 / 出现在行首或空白后才生效，
 * 避免把「1/2」「http://」这类正文误判成快捷指令。
 */
function slashToken() {
  const el = ta.value
  if (!el) return null
  const caret = typeof el.selectionStart === 'number' ? el.selectionStart : text.value.length
  const m = /(?:^|\s)\/([^\s/]*)$/.exec(text.value.slice(0, caret))
  if (!m) return null
  return { start: caret - m[0].length + (m[0][0] === '/' ? 0 : 1), end: caret, query: m[1] }
}

/** 输入 / 光标移动时同步「/」面板的开关与过滤词 */
function syncSlash() {
  const tok = slashToken()
  if (!tok) {
    if (slashMode.value) closePicker()
    return
  }
  if (!pickerOpen.value || !slashMode.value) cursor.value = 0
  slashMode.value = true
  slashQuery.value = tok.query
  pickerOpen.value = true
}

function moveCursor(step) {
  const n = pickerList.value.length
  if (!n) return
  cursor.value = (cursor.value + step + n) % n
  nextTick(() => pickerRef.value?.querySelector('.pk-item.hover')?.scrollIntoView({ block: 'nearest' }))
}

/** 选中智能体：「/」入口会先把 /关键词 从输入框中删掉，再通知父级切换会话 */
function pickAgent(a) {
  if (!a) return
  const tok = slashMode.value ? slashToken() : null
  if (tok) text.value = text.value.slice(0, tok.start) + text.value.slice(tok.end)
  const same = a.id === props.agentId
  closePicker()
  nextTick(() => {
    const el = ta.value
    if (el) {
      el.focus()
      const pos = tok ? tok.start : text.value.length
      el.setSelectionRange(pos, pos)
    }
    resize()
  })
  if (same) { flash(`当前已在「${a.name}」会话中`); return }
  emit('agent-change', a.id)
}

function onDocMouseDown(e) {
  const t = e.target
  if (pickerRef.value?.contains(t) || agentBtnRef.value?.contains(t)) return
  // 「/」入口点输入框时不关：光标移动后由 syncSlash 重新判定
  if (slashMode.value && ta.value?.contains(t)) return
  closePicker()
}

/** 面板打开时焦点可能仍在按钮上，Esc 需要挂到 document 才生效 */
function onDocKeydown(e) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  closePicker()
  ta.value?.focus()
}

watch(pickerOpen, (open) => {
  if (open) {
    document.addEventListener('mousedown', onDocMouseDown)
    document.addEventListener('keydown', onDocKeydown)
  } else {
    document.removeEventListener('mousedown', onDocMouseDown)
    document.removeEventListener('keydown', onDocKeydown)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocMouseDown)
  document.removeEventListener('keydown', onDocKeydown)
})

function flash(msg) {
  tip.value = msg
  setTimeout(() => { if (tip.value === msg) tip.value = '' }, 2600)
}

function pushImage(url, name = '', size = 0, type = '') {
  if (!url) return
  if (files.value.some((f) => f.url === url)) return
  if (files.value.length >= 6) { flash('单条消息最多附加 6 张图片'); return }
  files.value.push({ url, name: name || 'image', size, type })
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(fr.result)
    fr.onerror = () => reject(fr.error || new Error('读取失败'))
    fr.readAsDataURL(file)
  })
}

function pickFiles() {
  fileInput.value?.click()
}

async function onFiles(e) {
  const list = Array.from(e.target.files || [])
  await addFiles(list)
  e.target.value = ''
}

async function addFiles(list) {
  for (const f of list) {
    if (!f.type?.startsWith('image/')) { flash(`已跳过非图片文件：${f.name}`); continue }
    if (f.size > 4 * 1024 * 1024) { flash(`图片过大（>4MB）已跳过：${f.name}`); continue }
    try {
      pushImage(await readFile(f), f.name, f.size, f.type)
    } catch (err) {
      flash(`图片读取失败：${f.name}`)
    }
  }
}

function onPaste(e) {
  const items = Array.from(e.clipboardData?.items || []).filter((it) => it.type?.startsWith('image/'))
  if (!items.length) return
  e.preventDefault()
  addFiles(items.map((it) => it.getAsFile()).filter(Boolean))
}

async function openUrl() {
  urlMode.value = true
  await nextTick()
  urlInput.value?.focus()
}

function addByUrl() {
  const u = urlText.value.trim()
  if (!u) return
  if (!/^(https?:|data:|blob:|\/)/i.test(u)) { flash('请输入 http(s):// 或 / 开头的图片地址'); return }
  pushImage(u, u.split('/').pop()?.split('?')[0] || '图片')
  urlText.value = ''
  urlMode.value = false
}

function onImgError(e) {
  if (e.target.src !== PLACEHOLDER_IMG) e.target.src = PLACEHOLDER_IMG
}

function onKeydown(e) {
  if (e.isComposing) return
  if (pickerOpen.value && pickerList.value.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(1); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(-1); return }
    if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault()
      pickAgent(pickerList.value[cursor.value])
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); closePicker(); return }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    submit()
  }
}

function submit() {
  if (!canSend.value) return
  emit('send', { text: text.value, images: [...files.value], thinking: thinking.value })
  text.value = ''
  files.value = []
  nextTick(resize)
}

/** 供外部回填预设问题 */
function fill(value) {
  text.value = String(value || '')
  nextTick(() => { resize(); ta.value?.focus() })
}

/** 预设问题：填入并直接提交 */
function sendText(value) {
  text.value = String(value || '')
  if (canSend.value) submit()
}

/** 发送被拦截（如提示词变量未填）时，把草稿原样退回输入框 */
function restoreDraft(payload) {
  text.value = String(payload?.text || '')
  files.value = Array.isArray(payload?.images) ? [...payload.images] : []
  nextTick(() => { resize(); ta.value?.focus() })
}
watch(text, resize)

defineExpose({ fill, sendText, restoreDraft, focus: () => ta.value?.focus() })
</script>

<style scoped>
.composer { padding: 14px 26px 16px; background: rgba(6, 9, 18, 0.72); border-top: 1px solid rgba(0, 212, 255, 0.14); }
.box {
  position: relative;
  border-radius: 14px; padding: 10px 12px 8px;
  background: rgba(10, 16, 32, 0.9);
  border: 1px solid rgba(0, 212, 255, 0.2); transition: all 0.22s;
}
.box.focused { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.09), 0 8px 26px rgba(0, 0, 0, 0.35); }
.ta {
  width: 100%; min-height: 44px; max-height: 200px; resize: none;
  background: transparent; border: 0; outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 14.5px; line-height: 1.7;
}
.ta::placeholder { color: var(--text-muted); }
.ta:disabled { opacity: 0.6; }

.bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 6px; }
.tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tool {
  display: inline-flex; align-items: center; gap: 5px;
  height: 30px; padding: 0 10px; border-radius: 8px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.16);
  color: var(--text-secondary); font-size: 12.5px; font-family: inherit; transition: all 0.2s;
}
.tool:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.42); background: rgba(0, 212, 255, 0.08); }
.tool.toggle.on {
  color: var(--secondary); border-color: rgba(0, 255, 136, 0.45);
  background: rgba(0, 255, 136, 0.1); box-shadow: 0 0 12px rgba(0, 255, 136, 0.15);
}
.model { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-muted); }

/* ---- 智能体入口 ---- */
.tool.agent.on {
  color: var(--primary); border-color: rgba(0, 212, 255, 0.45);
  background: rgba(0, 212, 255, 0.1); box-shadow: 0 0 12px rgba(0, 212, 255, 0.14);
}
.agent-ico { display: inline-flex; width: 16px; height: 16px; color: var(--primary); }
.agent-ico :deep(svg) { width: 16px; height: 16px; }
.agent-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.agent-chev { flex: none; opacity: 0.65; transition: transform 0.2s; }
.agent-chev.up { transform: rotate(180deg); }

.picker {
  position: absolute; left: 0; right: 0; bottom: calc(100% + 8px); z-index: 30;
  overflow: hidden; border-radius: 12px;
  background: rgba(8, 13, 28, 0.97);
  border: 1px solid rgba(0, 212, 255, 0.3);
  box-shadow: 0 -12px 34px rgba(0, 0, 0, 0.55);
  animation: pkIn 0.18s ease-out;
}
@keyframes pkIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.pk-head {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.14);
  font-size: 11.5px; color: var(--text-muted);
}
.pk-title { font-weight: 600; color: var(--primary); }
.pk-kw {
  padding: 1px 6px; border-radius: 5px; font-family: 'JetBrains Mono', monospace;
  color: var(--primary); background: rgba(0, 212, 255, 0.1);
}
.pk-hint { margin-left: auto; white-space: nowrap; }
.pk-list { max-height: 252px; margin: 0; padding: 6px; overflow-y: auto; list-style: none; }
.pk-group {
  position: sticky; top: 0; z-index: 1;
  display: flex; align-items: center; gap: 6px; padding: 8px 8px 4px;
  font-size: 11px; letter-spacing: 0.4px; color: var(--text-muted);
  background: rgba(8, 14, 26, 0.98);
}
.pk-group:first-child { padding-top: 2px; }
.pk-gname { font-weight: 600; color: var(--primary); }
.pk-gcount {
  padding: 0 6px; border-radius: 999px; font-size: 10.5px; color: var(--text-secondary);
  background: rgba(0, 212, 255, 0.12); border: 1px solid rgba(0, 212, 255, 0.2);
}
.pk-gtip { margin-left: auto; opacity: 0.78; }
.pk-err {
  margin: 0; padding: 8px 12px; font-size: 11.5px; line-height: 1.55;
  color: #FFB020; background: rgba(255, 176, 32, 0.08);
  border-top: 1px solid rgba(255, 176, 32, 0.24);
}
.pk-item {
  display: flex; align-items: center; gap: 10px; padding: 7px 8px;
  border-radius: 9px; cursor: pointer; transition: background 0.16s;
}
.pk-item.hover { background: rgba(0, 212, 255, 0.1); }
.pk-item.current { box-shadow: inset 0 0 0 1px rgba(0, 255, 136, 0.42); }
.pk-ico {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; border-radius: 8px;
  color: var(--primary); background: rgba(0, 212, 255, 0.1);
}
.pk-ico :deep(svg) { width: 15px; height: 15px; }
.pk-body { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.pk-name { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-primary); }
.pk-badge {
  padding: 1px 5px; border-radius: 4px; font-style: normal; font-size: 10.5px;
  color: var(--secondary); background: rgba(0, 255, 136, 0.12);
}
.pk-desc {
  overflow: hidden; font-size: 11.5px; color: var(--text-muted);
  text-overflow: ellipsis; white-space: nowrap;
}
.pk-cat { flex: none; margin-left: auto; font-size: 11px; color: var(--text-secondary); opacity: 0.8; }
.pk-empty { margin: 0; padding: 14px 12px; text-align: center; font-size: 12px; color: var(--text-muted); }
.model-sel {
  height: 30px; padding: 0 8px; border-radius: 8px; cursor: pointer;
  background: rgba(10, 16, 32, 0.9); color: var(--text-secondary);
  border: 1px solid rgba(0, 212, 255, 0.16); font-family: inherit; font-size: 12.5px; outline: none;
}
.model-sel:hover { border-color: rgba(0, 212, 255, 0.4); color: var(--primary); }
.model-warn {
  padding: 2px 7px; border-radius: 6px; font-size: 11px; white-space: nowrap;
  color: var(--accent); background: rgba(255, 107, 53, 0.12);
  border: 1px solid rgba(255, 107, 53, 0.4);
}

.right { display: flex; align-items: center; gap: 12px; }
.hint { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.btn-send, .btn-stop {
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 16px; border-radius: 9px; cursor: pointer;
  font-family: inherit; font-size: 13px; font-weight: 600; transition: all 0.22s;
}
.btn-send {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  border: 0; color: #04101c; box-shadow: 0 4px 16px rgba(0, 212, 255, 0.3);
}
.btn-send:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 22px rgba(0, 212, 255, 0.42); }
.btn-send:disabled { opacity: 0.4; cursor: not-allowed; box-shadow: none; }
.btn-stop {
  background: rgba(255, 107, 53, 0.14); color: var(--accent);
  border: 1px solid rgba(255, 107, 53, 0.45);
}
.btn-stop:hover { background: rgba(255, 107, 53, 0.24); }

.attach { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.att {
  position: relative; width: 64px; height: 64px; border-radius: 10px; overflow: hidden;
  border: 1px solid rgba(0, 212, 255, 0.28); background: rgba(4, 8, 18, 0.6);
}
.att img { width: 100%; height: 100%; object-fit: cover; display: block; }
.att-x {
  position: absolute; top: 2px; right: 2px;
  width: 18px; height: 18px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 14, 0.8); border: 1px solid rgba(255, 107, 53, 0.5);
  color: var(--accent); cursor: pointer;
}
.att-x:hover { background: var(--accent); color: #fff; }
.url { width: 190px; height: 64px; border-radius: 10px; padding: 0 10px; background: rgba(4, 8, 18, 0.6); border: 1px dashed rgba(0, 212, 255, 0.3); }
.url-input {
  width: 100%; background: transparent; border: 0; outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 12.5px;
}
.url-input::placeholder { color: var(--text-muted); }
.hidden { display: none; }
.tip { margin: 8px 0 0; font-size: 12px; color: var(--accent); }
</style>
