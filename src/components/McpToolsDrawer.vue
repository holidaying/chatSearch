<template>
  <Teleport to="body">
    <Transition name="td-slide">
      <div v-if="open && server" class="td-mask" @click.self="close">
        <aside class="td-panel">
          <header class="td-head">
            <div class="td-title-wrap">
              <h2 class="td-title">{{ server.name }}</h2>
              <p class="td-url">{{ server.url }}</p>
            </div>
            <div class="td-head-ops">
              <button type="button" :disabled="busy" @click="reloadTools">重新拉取</button>
              <button class="td-x" type="button" aria-label="关闭" @click="close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </header>

          <div class="td-body">
            <p v-if="server.toolsError" class="td-err">{{ server.toolsError }}</p>
            <div v-if="!server.tools.length && !server.toolsError" class="td-empty">还没有工具清单，点上方「重新拉取」</div>
            <div v-for="t in server.tools" :key="t.name" class="td-tool" :class="{ on: expanded === t.name }">
              <button class="td-tool-head" type="button" @click="toggle(t.name)">
                <span class="td-tool-name">{{ t.name }}</span>
                <span class="td-tool-desc">{{ t.description }}</span>
                <svg class="td-caret" :class="{ on: expanded === t.name }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="9 6 15 12 9 18" />
                </svg>
              </button>
              <div v-if="expanded === t.name" class="td-tool-body">
                <div v-for="f in fieldsOf(t)" :key="f.key" class="td-field">
                  <label class="td-flabel">
                    {{ f.key }}<i v-if="f.required">*</i>
                    <small v-if="f.desc">{{ f.desc }}</small>
                  </label>
                  <select v-if="f.enum" v-model="args[f.key]">
                    <option value="">（未选择）</option>
                    <option v-for="o in f.enum" :key="String(o)" :value="o">{{ o }}</option>
                  </select>
                  <textarea v-else-if="f.complex" v-model="args[f.key]" rows="3" spellcheck="false" :placeholder="f.placeholder"></textarea>
                  <input v-else-if="f.type === 'number'" v-model.number="args[f.key]" type="number" />
                  <input v-else-if="f.type === 'boolean'" v-model="args[f.key]" type="checkbox" class="td-check" />
                  <input v-else v-model="args[f.key]" type="text" :placeholder="f.placeholder" />
                </div>
                <p v-if="!fieldsOf(t).length" class="td-noparam">该工具无入参，可直接调用</p>
                <div class="td-call-row">
                  <button class="td-call" type="button" :disabled="busy" @click="invoke(t)">{{ busy ? '调用中…' : '调用 tools/call' }}</button>
                  <button type="button" @click="resetArgs(t)">清空参数</button>
                  <button type="button" @click="copySchema(t)">复制 inputSchema</button>
                </div>
                <div v-if="result && result.tool === t.name" class="td-result" :class="{ bad: result.isError }">
                  <div class="td-result-bar">
                    <span>{{ result.isError ? '工具执行失败' : '调用成功' }} · {{ result.elapsed }}ms</span>
                    <button v-if="mode === 'chat' && !result.isError" type="button" @click="emitInsert(t)">作为上下文插入会话</button>
                  </div>
                  <pre class="td-pre">{{ result.text || result.error || '（无文本内容）' }}</pre>
                </div>
              </div>
            </div>
            <button v-if="server.tools.length" class="td-export" type="button" @click="exportTools">导出工具清单 JSON</button>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useMcpStore } from '@/composables/useMcpStore'
import { useToast } from '@/composables/useToast'
import { downloadBlob, safeFileName } from '@/utils/markdown'

const props = defineProps({
  open: { type: Boolean, default: false },
  serverId: { type: String, default: '' },
  /** manage = MCP 页查看；chat = 会话内手动调用并允许插入上下文 */
  mode: { type: String, default: 'manage' }
})
const emit = defineEmits(['close', 'insert'])

const { findServer, refreshTools, callTool } = useMcpStore()
const { show: toast } = useToast()

const expanded = ref('')
const args = ref({})
const result = ref(null)
const busy = ref(false)

const server = computed(() => findServer(props.serverId))

watch(() => props.open, (v) => {
  if (v) {
    expanded.value = ''
    result.value = null
    args.value = {}
  }
})

function close() {
  emit('close')
}

function toggle(name) {
  expanded.value = expanded.value === name ? '' : name
  if (expanded.value === name) resetArgs({ name })
}

async function reloadTools() {
  if (!server.value) return
  busy.value = true
  try {
    const res = await refreshTools(server.value.id, { force: true })
    toast(res.ok ? `拉到 ${res.count} 个工具` : res.error, res.ok ? 'success' : 'error', 'header')
  } finally {
    busy.value = false
  }
}

// ============ inputSchema → 一层表单 ============

/** 一层标量 + enum 走控件；嵌套 object/array/$ref/oneOf 一律降级为 JSON 文本框 */
function fieldsOf(tool) {
  const schema = tool?.inputSchema || {}
  const props_ = schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
  const required = Array.isArray(schema.required) ? schema.required : []
  return Object.entries(props_).map(([key, def]) => {
    const d = def && typeof def === 'object' ? def : {}
    const type = Array.isArray(d.type) ? d.type[0] : d.type
    const enumed = Array.isArray(d.enum) && d.enum.length ? d.enum : null
    const complex = !type || type === 'object' || type === 'array' || d.$ref || d.oneOf || d.anyOf || d.allOf
    return {
      key,
      type: type || 'string',
      desc: String(d.description || '').slice(0, 120),
      required: required.includes(key),
      enum: enumed,
      complex,
      placeholder: complex ? 'JSON 值，例如 {"a":1} 或 [1,2]' : (type === 'string' ? String(d.default ?? '') : '')
    }
  })
}

function resetArgs(tool) {
  const next = {}
  for (const f of fieldsOf(tool)) {
    if (f.type === 'boolean') next[f.key] = false
  }
  args.value = next
  result.value = null
}

function buildArgs(tool) {
  const out = {}
  const fields = fieldsOf(tool)
  for (const f of fields) {
    const v = args.value[f.key]
    if (v === '' || v === undefined || v === null) continue
    if (f.complex) {
      try {
        out[f.key] = JSON.parse(String(v))
      } catch (e) {
        return { error: `参数 ${f.key} 不是合法 JSON：${e?.message || e}` }
      }
      continue
    }
    if (f.type === 'number') {
      const n = Number(v)
      if (!Number.isFinite(n)) return { error: `参数 ${f.key} 必须是数字` }
      out[f.key] = n
      continue
    }
    out[f.key] = f.type === 'boolean' ? !!v : String(v)
  }
  return { args: out }
}

async function invoke(tool) {
  if (!server.value) return
  const built = buildArgs(tool)
  if (built.error) return toast(built.error, 'error', 'header')
  busy.value = true
  try {
    const res = await callTool(server.value.id, tool.name, built.args)
    result.value = {
      tool: tool.name,
      ok: res.ok,
      isError: res.isError || !res.ok,
      text: res.text,
      error: res.error,
      elapsed: res.elapsed,
      args: built.args
    }
  } finally {
    busy.value = false
  }
}

function emitInsert(tool) {
  const r = result.value
  if (!r) return
  emit('insert', {
    serverName: server.value.name,
    toolName: tool.name,
    args: r.args,
    text: r.text,
    elapsed: r.elapsed
  })
  close()
}

async function copySchema(tool) {
  try {
    await navigator.clipboard.writeText(JSON.stringify(tool.inputSchema || {}, null, 2))
    toast(`已复制 ${tool.name} 的 inputSchema`, 'success', 'header')
  } catch (e) {
    toast('复制失败：浏览器未授权剪贴板', 'error', 'header')
  }
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

function exportTools() {
  const s = server.value
  if (!s) return
  const payload = {
    server: { name: s.name, url: s.url },
    fetchedAt: s.toolsFetchedAt ? new Date(s.toolsFetchedAt).toISOString() : '',
    tools: s.tools
  }
  downloadBlob(`${JSON.stringify(payload, null, 2)}\n`, `${safeFileName(s.name, 'mcp')}_tools_${stamp()}.json`, 'application/json;charset=utf-8')
  toast('工具清单已导出', 'success', 'header')
}
</script>

<style scoped>
.td-mask {
  position: fixed;
  inset: 0;
  z-index: 420;
  background: rgba(3, 6, 14, 0.6);
  display: flex;
  justify-content: flex-end;
}
.td-panel {
  width: min(620px, 100%);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(200deg, rgba(16, 24, 48, 0.99), rgba(8, 12, 26, 0.99));
  border-left: 1px solid var(--border-glow);
  box-shadow: -18px 0 60px rgba(0, 0, 0, 0.55);
}
.td-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 18px; border-bottom: 1px solid rgba(0, 212, 255, 0.16); }
.td-title { font-size: 15px; font-weight: 600; }
.td-url { margin-top: 4px; font-size: 11px; font-family: Consolas, monospace; color: var(--text-muted); word-break: break-all; }
.td-head-ops { display: flex; align-items: center; gap: 8px; }
.td-head-ops button { font-size: 12px; padding: 5px 10px; border-radius: 7px; border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.06); color: var(--text-secondary); cursor: pointer; }
.td-head-ops button:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.td-head-ops button:disabled { opacity: 0.5; cursor: not-allowed; }
.td-x { width: 28px; height: 28px; display: grid; place-items: center; background: transparent !important; border-color: rgba(184, 212, 238, 0.2) !important; }
.td-body { flex: 1; overflow: auto; padding: 14px 18px 24px; display: flex; flex-direction: column; gap: 10px; }
.td-empty { font-size: 12px; color: var(--text-muted); line-height: 1.6; }
.td-err { font-size: 12px; color: var(--error); background: rgba(255, 71, 87, 0.08); border: 1px solid rgba(255, 71, 87, 0.25); border-radius: 8px; padding: 8px 10px; white-space: pre-wrap; }

.td-tool { border: 1px solid rgba(0, 212, 255, 0.14); background: rgba(10, 16, 34, 0.66); border-radius: 10px; overflow: hidden; }
.td-tool.on { border-color: rgba(0, 212, 255, 0.34); }
.td-tool-head { width: 100%; display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: none; background: transparent; cursor: pointer; text-align: left; }
.td-tool-name { font-size: 13px; font-family: Consolas, monospace; color: var(--primary); white-space: nowrap; }
.td-tool-desc { font-size: 11.5px; color: var(--text-muted); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.td-caret { transition: transform 0.18s; color: var(--text-muted); flex: none; }
.td-caret.on { transform: rotate(90deg); }
.td-tool-body { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 10px; }

.td-field { display: flex; flex-direction: column; gap: 4px; }
.td-flabel { font-size: 12px; color: var(--text-secondary); display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.td-flabel i { color: var(--accent); font-style: normal; }
.td-flabel small { font-size: 11px; color: var(--text-muted); }
.td-field input[type=text], .td-field input[type=number], .td-field select, .td-field textarea {
  font-size: 12.5px; padding: 7px 9px; border-radius: 7px;
  border: 1px solid rgba(0, 212, 255, 0.2); background: rgba(4, 8, 18, 0.72); color: var(--text-primary);
  font-family: Consolas, monospace; resize: vertical;
}
.td-check { width: 16px; height: 16px; accent-color: var(--primary); }
.td-noparam { font-size: 12px; color: var(--text-muted); }
.td-call-row { display: flex; flex-wrap: wrap; gap: 6px; }
.td-call-row button, .td-export { font-size: 12px; padding: 6px 11px; border-radius: 7px; cursor: pointer; border: 1px solid rgba(184, 212, 238, 0.22); background: transparent; color: var(--text-secondary); }
.td-call-row button:hover:not(:disabled), .td-export:hover { border-color: var(--primary); color: var(--primary); }
.td-call { border-color: rgba(0, 255, 136, 0.4) !important; color: var(--secondary) !important; }
.td-call:disabled { opacity: 0.5; cursor: not-allowed; }
.td-export { align-self: flex-start; margin-top: 4px; border-color: rgba(0, 212, 255, 0.35); color: var(--primary); }

.td-result { border: 1px solid rgba(0, 255, 136, 0.25); border-radius: 9px; background: rgba(0, 255, 136, 0.05); }
.td-result.bad { border-color: rgba(255, 71, 87, 0.3); background: rgba(255, 71, 87, 0.06); }
.td-result-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; font-size: 11.5px; color: var(--text-secondary); }
.td-result-bar button { font-size: 11.5px; padding: 3px 9px; border-radius: 6px; border: 1px solid rgba(0, 212, 255, 0.35); background: transparent; color: var(--primary); cursor: pointer; }
.td-pre { margin: 0; padding: 10px; font-size: 12px; line-height: 1.55; font-family: Consolas, monospace; color: var(--text-primary); white-space: pre-wrap; word-break: break-word; max-height: 320px; overflow: auto; }

.td-slide-enter-active, .td-slide-leave-active { transition: opacity 0.2s ease; }
.td-slide-enter-active .td-panel, .td-slide-leave-active .td-panel { transition: transform 0.24s ease; }
.td-slide-enter-from, .td-slide-leave-to { opacity: 0; }
.td-slide-enter-from .td-panel, .td-slide-leave-to .td-panel { transform: translateX(24px); }
</style>
