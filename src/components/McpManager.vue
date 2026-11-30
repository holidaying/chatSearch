<template>
  <Teleport to="body">
    <Transition name="mcp-fade">
      <div v-if="open" class="mcp-mask" role="dialog" aria-modal="true" @click.self="close">
        <div class="mcp-panel">
          <header class="mcp-head">
            <div>
              <h2 class="mcp-title">{{ headTitle }}</h2>
              <p class="mcp-sub">导出文件里的 <code>mcpServers</code> 键即服务名称</p>
            </div>
            <button class="mcp-x" type="button" aria-label="关闭" @click="close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <div class="mcp-body">
            <!-- 列表态 -->
            <template v-if="!editing">
              <div class="mm-actions">
                <button class="mm-primary" type="button" @click="startCreate">新增服务</button>
                <button class="mm-ghost" type="button" @click="pickFile">导入 mcpServers 文件</button>
                <input ref="fileInput" class="mm-file" type="file" accept=".json,application/json" @change="onFile" />
                <button class="mm-ghost" type="button" :disabled="!list.length" @click="doExport(false)">导出配置（脱敏）</button>
                <button class="mm-ghost" type="button" :disabled="!list.length" @click="doExport(true)">导出配置（含密钥）</button>
              </div>

              <p v-if="notice" class="mm-notice">{{ notice }}</p>

              <div v-if="!list.length" class="mm-empty">还没有 MCP 服务，点「新增服务」或导入一份 mcpServers JSON</div>
              <ul v-else class="mm-list">
                <li v-for="s in list" :key="s.id" class="mm-item" :class="{ off: s.enabled === false }">
                  <div class="mm-row1">
                    <span class="mm-name">{{ s.name }}</span>
                    <span v-if="s.builtin" class="mm-tag">内置</span>
                    <span v-if="s.enabled === false" class="mm-tag gray">已停用</span>
                    <span v-if="s.allowInChat" class="mm-tag green">会话可调用</span>
                    <span class="mm-count" :class="countClass(s)">{{ toolCountText(s) }}</span>
                  </div>
                  <div class="mm-url">{{ s.url }}</div>
                  <div class="mm-meta">
                    <span>{{ headerSummary(s) }}</span>
                    <span>{{ probeText(s) }}</span>
                  </div>
                  <div class="mm-ops">
                    <button type="button" :disabled="busyId === s.id" @click="onProbe(s)">{{ busyId === s.id ? '探测中…' : '健康探测' }}</button>
                    <button type="button" :disabled="busyId === s.id || s.enabled === false" @click="onTools(s)">拉取工具</button>
                    <button type="button" @click="startEdit(s)">编辑</button>
                    <button type="button" @click="onToggle(s)">{{ s.enabled === false ? '启用' : '停用' }}</button>
                    <button type="button" class="danger" @click="onRemove(s)">删除</button>
                  </div>
                </li>
              </ul>
            </template>

            <!-- 表单态 -->
            <form v-else class="mm-form" @submit.prevent="submit">
              <label class="mm-field">
                <span class="mm-label">服务名称<i>*</i></span>
                <input v-model.trim="form.name" maxlength="40" placeholder="例如 dify_tools" />
              </label>
              <label class="mm-field">
                <span class="mm-label">MCP 地址<i>*</i></span>
                <input v-model.trim="form.url" placeholder="/mcp-api/mcp/ 或 http://127.0.0.1:8000/mcp/" />
                <small class="mm-hint">本机服务建议填 <code>/mcp-api/mcp/</code>（走 dev 代理，绕开跨域）；路径无扩展名时会自动补尾斜杠，避免 307 跳转丢头</small>
              </label>
              <label class="mm-field">
                <span class="mm-label">附加请求头</span>
                <textarea v-model="form.headersText" rows="3" spellcheck="false" placeholder="Authorization: Bearer sk-your-token"></textarea>
                <small class="mm-hint">每行一条 <code>Key: Value</code>（也支持 <code>Key=Value</code>），<code>#</code> 开头为注释。注意：znt-server 的 <code>/mcp</code> 当前不校验该头，主要用于第三方 MCP 网关</small>
              </label>
              <label class="mm-field">
                <span class="mm-label">管理端 Token</span>
                <input v-model.trim="form.adminToken" placeholder="留空则复用上面的 Authorization" />
                <small class="mm-hint">拉取 skills 注册文件（<code>/admin/skills</code>）用，与 MCP 握手无关</small>
              </label>
              <label class="mm-field">
                <span class="mm-label">默认工具入参</span>
                <textarea v-model="form.injectDefaultsText" rows="2" spellcheck="false" placeholder="agent_access_token: 你的中枢访问令牌"></textarea>
                <small class="mm-hint">调用工具时自动并入这些入参。znt-server 的天气/gitee 工具要求 <code>agent_access_token</code>，不填模型会反复重试</small>
              </label>
              <div class="mm-switches">
                <label class="mm-switch"><input v-model="form.enabled" type="checkbox" /><span>启用该服务</span></label>
                <label class="mm-switch"><input v-model="form.allowInChat" type="checkbox" /><span>允许模型在会话中自主调用</span></label>
              </div>

              <p v-if="error" class="mm-error">{{ error }}</p>
              <div class="mm-foot">
                <button class="mm-ghost" type="button" @click="editing = false">返回列表</button>
                <button class="mm-primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useMcpStore } from '@/composables/useMcpStore'
import { useToast } from '@/composables/useToast'
import { downloadBlob, safeFileName } from '@/utils/markdown'
import { serverToForm, maskHeaders } from '@/utils/mcpStore'

defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'inspect'])

const { mcpState, ensureServers, addServer, editServer, removeServer, toggleEnabled, importServers, exportText, probe, refreshTools } = useMcpStore()
const { show: toast } = useToast()

const list = computed(() => mcpState.list)
const busyId = ref('')
const notice = ref('')
const error = ref('')
const saving = ref(false)
const editing = ref(false)
const editId = ref('')
const fileInput = ref(null)
const form = ref(serverToForm({}))

const headTitle = computed(() => (editing.value ? (editId.value ? '编辑 MCP 服务' : '新增 MCP 服务') : `MCP 服务（${list.value.length}）`))

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

function toolCountText(s) {
  if (!s.toolsFetchedAt) return '未拉取工具'
  return `工具 ${s.toolCount} 个`
}

function countClass(s) {
  if (s.toolsError) return 'bad'
  if (!s.toolsFetchedAt) return 'idle'
  return 'good'
}

function headerSummary(s) {
  const keys = Object.keys(maskHeaders(s.headers))
  if (!keys.length) return '无附加请求头'
  const shown = keys.slice(0, 2).join('、')
  return `请求头：${shown}${keys.length > 2 ? ` 等 ${keys.length} 项` : ''}`
}

function probeText(s) {
  if (!s.probe?.at) return '未探测'
  if (s.probe.ok) return `探测正常 ${s.probe.latencyMs}ms${s.probe.serverInfo ? ` · ${s.probe.serverInfo}` : ''}`
  return '探测失败'
}

async function boot() {
  await ensureServers()
}
boot()

function startCreate() {
  editId.value = ''
  form.value = serverToForm({ enabled: true, url: '/mcp-api/mcp/' })
  error.value = ''
  editing.value = true
}

function startEdit(s) {
  editId.value = s.id
  form.value = serverToForm(s)
  error.value = ''
  editing.value = true
}

async function submit() {
  error.value = ''
  saving.value = true
  try {
    const res = editId.value ? await editServer(editId.value, form.value) : await addServer(form.value)
    if (!res.ok) {
      error.value = res.error
      return
    }
    toast(editId.value ? 'MCP 服务已更新' : `已新增 MCP 服务「${res.server.name}」`, 'success', 'header')
    editing.value = false
  } finally {
    saving.value = false
  }
}

async function onProbe(s) {
  busyId.value = s.id
  try {
    const res = await probe(s.id)
    toast(res.ok ? `${s.name}：${res.latencyMs}ms${res.serverInfo ? ` · ${res.serverInfo}` : ''}` : `${s.name}：${res.error}`, res.ok ? 'success' : 'error', 'header')
  } finally {
    busyId.value = ''
  }
}

async function onTools(s) {
  busyId.value = s.id
  try {
    const res = await refreshTools(s.id, { force: true })
    if (res.ok) {
      toast(`${s.name}：拉到 ${res.count} 个工具`, 'success', 'header')
      emit('inspect', s.id)
    } else {
      toast(`${s.name}：${res.error}`, 'error', 'header')
    }
  } finally {
    busyId.value = ''
  }
}

async function onToggle(s) {
  const res = await toggleEnabled(s.id)
  if (!res.ok) toast(res.error, 'error', 'header')
}

async function onRemove(s) {
  if (!window.confirm(`确认删除 MCP 服务「${s.name}」？已缓存的工具清单会一并移除。`)) return
  const res = await removeServer(s.id)
  if (res.ok) toast(`已删除「${s.name}」`, 'info', 'header')
  else toast(res.error, 'error', 'header')
}

function doExport(includeSecret) {
  if (!list.value.length) return toast('还没有可导出的服务', 'error', 'header')
  const text = exportText({ includeSecret })
  const name = `mcpServers_${includeSecret ? 'full' : 'masked'}_${stamp()}.json`
  downloadBlob(text, name, 'application/json;charset=utf-8')
  toast(includeSecret ? '已导出含明文密钥的配置，请注意外传风险' : '已导出脱敏配置（敏感头以 **** 呈现）', 'success', 'header')
}

function pickFile() {
  fileInput.value?.click()
}

async function onFile(e) {
  const file = e.target?.files?.[0]
  e.target.value = ''
  if (!file) return
  notice.value = ''
  try {
    const parsed = JSON.parse(await file.text())
    const conflict = list.value.some((s) => Object.keys(parsed?.mcpServers || parsed || {}).includes(s.name))
      ? window.confirm('存在同名服务。点「确定」重命名导入，点「取消」跳过同名项') ? 'rename' : 'skip'
      : 'rename'
    const res = await importServers(parsed, { conflict })
    if (!res.ok) return (error.value = res.error)
    const bits = [`导入 ${res.imported} 个`]
    if (res.renamed.length) bits.push(`重命名 ${res.renamed.map((r) => `${r.from}→${r.to}`).join('，')}`)
    if (res.skipped.length) bits.push(`跳过 ${res.skipped.length} 项：${res.skipped.map((x) => `${x.name}（${x.reason}）`).join('；')}`)
    notice.value = bits.join('；')
    toast('mcpServers 配置已导入', 'success', 'header')
  } catch (err) {
    error.value = `解析失败：${err?.message || err}`
  }
}

function close() {
  emit('close')
}
</script>

<style scoped>
.mcp-mask {
  position: fixed;
  inset: 0;
  z-index: 400;
  background: rgba(3, 6, 14, 0.72);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.mcp-panel {
  width: min(860px, 100%);
  max-height: min(86vh, 760px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(160deg, rgba(16, 24, 48, 0.98), rgba(8, 12, 26, 0.98));
  border: 1px solid var(--border-glow);
  border-radius: 14px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6);
  overflow: hidden;
}
.mcp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.16);
}
.mcp-title { font-size: 16px; font-weight: 600; }
.mcp-sub { margin-top: 4px; font-size: 12px; color: var(--text-muted); }
.mcp-sub code, .mm-hint code { color: var(--primary); font-family: Consolas, monospace; }
.mcp-x {
  border: 1px solid rgba(184, 212, 238, 0.2);
  background: transparent;
  color: var(--text-secondary);
  width: 28px; height: 28px;
  border-radius: 7px;
  cursor: pointer;
  display: grid; place-items: center;
}
.mcp-x:hover { border-color: var(--primary); color: var(--primary); }
.mcp-body { padding: 16px 20px 20px; overflow: auto; }

.mm-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.mm-primary, .mm-ghost {
  font-size: 13px;
  padding: 7px 13px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.16s;
}
.mm-primary { border: none; background: linear-gradient(120deg, var(--primary), var(--secondary)); color: #04121c; font-weight: 600; }
.mm-primary:disabled { opacity: 0.55; cursor: not-allowed; }
.mm-ghost { border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.06); color: var(--text-secondary); }
.mm-ghost:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.mm-ghost:disabled { opacity: 0.45; cursor: not-allowed; }
.mm-file { display: none; }

.mm-notice {
  font-size: 12px;
  color: var(--warning);
  background: rgba(255, 165, 2, 0.08);
  border: 1px solid rgba(255, 165, 2, 0.25);
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 10px;
  white-space: pre-wrap;
}
.mm-empty { font-size: 13px; color: var(--text-muted); padding: 28px 0; text-align: center; }
.mm-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
.mm-item {
  border: 1px solid rgba(0, 212, 255, 0.14);
  background: rgba(10, 16, 34, 0.7);
  border-radius: 10px;
  padding: 12px 14px;
}
.mm-item.off { opacity: 0.6; }
.mm-row1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mm-name { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.mm-tag {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 20px;
  border: 1px solid rgba(0, 212, 255, 0.35);
  color: var(--primary);
}
.mm-tag.gray { border-color: rgba(184, 212, 238, 0.3); color: var(--text-muted); }
.mm-tag.green { border-color: rgba(0, 255, 136, 0.4); color: var(--secondary); }
.mm-count { margin-left: auto; font-size: 11px; }
.mm-count.idle { color: var(--text-muted); }
.mm-count.good { color: var(--secondary); }
.mm-count.bad { color: var(--error); }
.mm-url { margin-top: 6px; font-size: 12px; font-family: Consolas, monospace; color: var(--text-secondary); word-break: break-all; }
.mm-meta { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--text-muted); }
.mm-ops { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
.mm-ops button {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid rgba(184, 212, 238, 0.2);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}
.mm-ops button:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.mm-ops button:disabled { opacity: 0.45; cursor: not-allowed; }
.mm-ops button.danger:hover { border-color: var(--error); color: var(--error); }

.mm-form { display: flex; flex-direction: column; gap: 13px; }
.mm-field { display: flex; flex-direction: column; gap: 5px; }
.mm-label { font-size: 12.5px; color: var(--text-secondary); }
.mm-label i { color: var(--accent); font-style: normal; margin-left: 2px; }
.mm-field input, .mm-field textarea {
  font-size: 13px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(0, 212, 255, 0.2);
  background: rgba(4, 8, 18, 0.7);
  color: var(--text-primary);
  font-family: Consolas, monospace;
  resize: vertical;
}
.mm-field input:focus, .mm-field textarea:focus { outline: none; border-color: var(--primary); }
.mm-hint { font-size: 11px; color: var(--text-muted); line-height: 1.5; }
.mm-switches { display: flex; flex-direction: column; gap: 8px; }
.mm-switch { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.mm-switch input { accent-color: var(--primary); width: 15px; height: 15px; }
.mm-error { font-size: 12px; color: var(--error); }
.mm-foot { display: flex; justify-content: flex-end; gap: 8px; }

.mcp-fade-enter-active, .mcp-fade-leave-active { transition: opacity 0.18s ease; }
.mcp-fade-enter-from, .mcp-fade-leave-to { opacity: 0; }
</style>
