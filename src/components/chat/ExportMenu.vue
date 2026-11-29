<template>
  <div class="export" ref="root">
    <button class="btn" type="button" :disabled="!count" :title="count ? '导出当前会话记录' : '当前会话暂无消息'" @click="toggle">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      导出
      <span class="cnt font-mono" v-if="count">{{ count }}</span>
      <svg class="arrow" :class="{ up: open }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <Transition name="pop">
      <div v-if="open" class="menu">
        <label class="opt-check">
          <input v-model="includeReasoning" type="checkbox" />
          <span>包含思考过程</span>
        </label>
        <button class="opt" type="button" @click="doExport('md')">
          <span class="fmt md">MD</span>
          <span class="txt">导出 Markdown<div class="sub">整会话存档，含图片链接</div></span>
        </button>
        <button class="opt" type="button" @click="doExport('docx')">
          <span class="fmt wd">DOC</span>
          <span class="txt">导出 Word<div class="sub">.docx，保留标题/表格/代码格式</div></span>
        </button>
        <button class="opt" type="button" @click="doExport('xlsx')">
          <span class="fmt xl">XLS</span>
          <span class="txt">导出 Excel<div class="sub">按消息逐行表格</div></span>
        </button>
        <button class="opt" type="button" @click="doExport('csv')">
          <span class="fmt cs">CSV</span>
          <span class="txt">导出 CSV<div class="sub">UTF-8 BOM，Excel 直接打开</div></span>
        </button>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { buildSessionMarkdown, messagesToRows, MESSAGE_EXPORT_COLUMNS, safeFileName, downloadBlob } from '@/utils/markdown'
import { exportXlsx, exportCsv } from '@/utils/excel'
import { exportSessionDocx } from '@/utils/word'

const props = defineProps({
  session: { type: Object, default: null },
  messages: { type: Array, default: () => [] },
  agentName: { type: String, default: '' }
})
const emit = defineEmits(['exported'])

const root = ref(null)
const open = ref(false)
const includeReasoning = ref(true)
const count = computed(() => props.messages.filter((m) => m.status !== 'streaming').length)

function toggle() {
  if (!count.value) return
  open.value = !open.value
}

function onDocClick(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false
}
onMounted(() => document.addEventListener('click', onDocClick, true))
onUnmounted(() => document.removeEventListener('click', onDocClick, true))

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

function doExport(kind) {
  open.value = false
  const list = props.messages.filter((m) => m.status !== 'streaming')
  if (!list.length) return
  const name = safeFileName(props.session?.title || '会话记录')
  const file = `${name}_${stamp()}`

  const opts = { agentName: props.agentName, includeReasoning: includeReasoning.value }
  if (kind === 'md') {
    downloadBlob(buildSessionMarkdown(props.session, list, opts), `${file}.md`, 'text/markdown;charset=utf-8')
  } else if (kind === 'docx') {
    exportSessionDocx(props.session, list, file, opts)
  } else if (kind === 'xlsx') {
    exportXlsx(messagesToRows(list), MESSAGE_EXPORT_COLUMNS, file, props.agentName ? `智能会话` : '会话记录')
  } else {
    exportCsv(messagesToRows(list), MESSAGE_EXPORT_COLUMNS, file)
  }
  emit('exported', kind)
}
</script>

<style scoped>
.export { position: relative; }
.btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 12px; border-radius: 9px; cursor: pointer;
  background: rgba(0, 212, 255, 0.07); border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); font-family: inherit; font-size: 12.8px; font-weight: 500;
  transition: all 0.22s;
}
.btn:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.14); }
.btn:disabled { opacity: 0.42; cursor: not-allowed; }
.cnt { font-size: 11px; color: var(--secondary); }
.arrow { transition: transform 0.2s; }
.arrow.up { transform: rotate(180deg); }

.menu {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 60;
  width: 232px; padding: 8px; border-radius: 12px;
  background: rgba(8, 14, 26, 0.98);
  border: 1px solid rgba(0, 212, 255, 0.24);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.6);
}
.opt-check {
  display: flex; align-items: center; gap: 7px;
  padding: 4px 8px 8px; font-size: 12px; color: var(--text-muted);
  border-bottom: 1px solid rgba(0, 212, 255, 0.12); margin-bottom: 6px; cursor: pointer;
}
.opt-check input { accent-color: var(--primary); cursor: pointer; }
.opt {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 8px; border-radius: 9px; cursor: pointer; text-align: left;
  background: transparent; border: 0; color: var(--text-primary); font-family: inherit;
  transition: background 0.18s;
}
.opt:hover { background: rgba(0, 212, 255, 0.1); }
.fmt {
  flex-shrink: 0; width: 38px; height: 26px; border-radius: 6px;
  display: flex; align-items: center; justify-content: center;
  font-family: 'JetBrains Mono', Consolas, monospace; font-size: 10.5px; font-weight: 700;
}
.fmt.md { background: rgba(0, 212, 255, 0.14); color: var(--primary); }
.fmt.xl { background: rgba(0, 255, 136, 0.14); color: var(--secondary); }
.fmt.cs { background: rgba(255, 107, 53, 0.16); color: var(--accent); }
.fmt.wd { background: rgba(43, 108, 255, 0.18); color: #6ea8ff; }
.txt { font-size: 13px; line-height: 1.35; }
.sub { font-size: 11px; color: var(--text-muted); margin-top: 2px; }

.pop-enter-active, .pop-leave-active { transition: all 0.18s ease; transform-origin: top right; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(0.94) translateY(-4px); }
</style>
