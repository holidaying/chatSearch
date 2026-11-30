<template>
  <div class="mcp-page">
    <AppHeader active="mcp">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">MCP 服务</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <section class="panel bar-panel">
        <div class="search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input v-model.trim="kw" placeholder="搜索服务名称 / 地址 / 工具名" />
          <button v-if="kw" class="s-clear" type="button" @click="kw = ''">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div class="tail">
          <span class="stat"><b>{{ list.length }}</b> 个服务 · 已启用 {{ enabledCount }} · 工具 {{ totalTools }}</span>
          <button class="mgr-btn" type="button" @click="mgrOpen = true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
              <line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
            管理 MCP 服务
          </button>
        </div>
      </section>

      <p v-if="mcpState.error" class="err-bar">{{ mcpState.error }}</p>

      <section class="panel">
        <div v-if="mcpState.loading && !list.length" class="empty">正在读取本地 MCP 配置…</div>
        <div v-else-if="!list.length" class="empty">
          还没有 MCP 服务。点右上角「管理 MCP 服务」新增，或导入一份 mcpServers JSON 文件。
        </div>
        <div v-else-if="!filteredList.length" class="empty">没有匹配「{{ kw }}」的服务</div>
        <div v-else class="cards">
          <article v-for="s in filteredList" :key="s.id" class="card" :class="{ off: s.enabled === false }">
            <header class="card-head">
              <h3 class="card-name">{{ s.name }}</h3>
              <span v-if="s.builtin" class="chip">内置</span>
              <span v-if="s.enabled === false" class="chip gray">已停用</span>
              <span v-if="s.allowInChat" class="chip green">会话可调用</span>
              <span class="chip" :class="s.probe.ok ? 'green' : s.probe.at ? 'red' : 'gray'">{{ probeChip(s) }}</span>
            </header>
            <p class="card-url">{{ s.url }}</p>
            <p class="card-meta">{{ headerChipText(s) }}</p>
            <div class="card-tools">
              <span v-if="!s.toolsFetchedAt" class="muted">未拉取工具清单</span>
              <span v-else-if="s.toolsError" class="bad">{{ s.toolsError }}</span>
              <template v-else>
                <span class="muted">{{ s.tools.length }} 个工具：</span>
                <code v-for="t in s.tools.slice(0, 6)" :key="t.name" class="tool-name">{{ t.name }}</code>
                <span v-if="s.tools.length > 6" class="muted">…</span>
              </template>
            </div>
            <footer class="card-ops">
              <button type="button" :disabled="!!busy(s.id)" @click="onProbe(s)">{{ busy(s.id) === 'probe' ? '探测中…' : '健康探测' }}</button>
              <button type="button" :disabled="busy(s.id) || s.enabled === false" @click="onTools(s)">{{ busy(s.id) === 'tools' ? '拉取中…' : '拉取工具' }}</button>
              <button type="button" class="primary" @click="openDrawer(s.id)">查看清单 / 注册文件</button>
            </footer>
          </article>
        </div>
      </section>

      <section class="panel note">
        <h4>使用说明</h4>
        <ul>
          <li>导出文件为标准 <code>mcpServers</code> 格式，可直接粘贴进其他 MCP 客户端；默认脱敏（敏感头呈现为 <code>sk-a****xyz</code>），勾选「含密钥」才输出明文。</li>
          <li>本系统只支持 remote（url + headers）型服务；<code>command/args</code> 型 stdio 配置导入时会被跳过（浏览器无法拉起本地进程）。</li>
          <li>znt-server 未开放浏览器跨域，地址请填 <code>/mcp-api/mcp/</code> 走 dev 代理；生产环境需在 nginx 配置同名前缀。</li>
          <li><code>/mcp</code> 端点本身不校验 Authorization，天气 / gitee 工具真正要求的是入参 <code>agent_access_token</code>，可在「默认工具入参」里配置。</li>
        </ul>
      </section>
    </div>

    <McpManager :open="mgrOpen" @close="mgrOpen = false" @inspect="openDrawer" />
    <McpToolsDrawer :open="drawerOpen" :server-id="drawerId" @close="drawerOpen = false" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import McpManager from '@/components/McpManager.vue'
import McpToolsDrawer from '@/components/McpToolsDrawer.vue'
import { useMcpStore } from '@/composables/useMcpStore'
import { useToast } from '@/composables/useToast'
import { maskHeaders } from '@/utils/mcpStore'

const { mcpState, ensureServers, probe, refreshTools } = useMcpStore()
const { show: toast } = useToast()

const kw = ref('')
const mgrOpen = ref(false)
const drawerOpen = ref(false)
const drawerId = ref('')

const list = computed(() => mcpState.list)
const enabledCount = computed(() => list.value.filter((s) => s.enabled !== false).length)
const totalTools = computed(() => list.value.reduce((n, s) => n + (s.toolCount || 0), 0))

const filteredList = computed(() => {
  const k = kw.value.toLowerCase()
  if (!k) return list.value
  return list.value.filter((s) =>
    [s.name, s.url, ...(s.tools || []).map((t) => t.name)].join(' ').toLowerCase().includes(k)
  )
})

function busy(id) {
  return mcpState.busy[String(id)] || ''
}

function probeChip(s) {
  if (!s.probe?.at) return '未探测'
  return s.probe.ok ? `正常 ${s.probe.latencyMs}ms` : '探测失败'
}

function headerChipText(s) {
  const keys = Object.keys(maskHeaders(s.headers))
  if (!keys.length) return '无附加请求头'
  return `${keys.length} 个请求头：${keys.slice(0, 3).join('、')}`
}

async function onProbe(s) {
  const res = await probe(s.id)
  toast(res.ok ? `${s.name}：${res.latencyMs}ms${res.serverInfo ? ` · ${res.serverInfo}` : ''}` : `${s.name}：${res.error}`, res.ok ? 'success' : 'error', 'header')
}

async function onTools(s) {
  const res = await refreshTools(s.id, { force: true })
  if (res.ok) {
    toast(`${s.name}：拉到 ${res.count} 个工具`, 'success', 'header')
    openDrawer(s.id)
  } else {
    toast(`${s.name}：${res.error}`, 'error', 'header')
  }
}

function openDrawer(id) {
  if (!id) return
  drawerId.value = id
  drawerOpen.value = true
  mgrOpen.value = false
}

ensureServers()
</script>

<style scoped>
.mcp-page { min-height: 100vh; }
.content-wrapper {
  position: relative;
  z-index: 2;
  max-width: 1320px;
  margin: 0 auto;
  padding: 20px 24px 48px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.panel {
  background: var(--bg-card);
  border: 1px solid var(--border-glow);
  border-radius: 14px;
  padding: 16px 18px;
  backdrop-filter: blur(8px);
}
.bar-panel { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.search {
  flex: 1;
  min-width: 260px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid rgba(0, 212, 255, 0.24);
  border-radius: 10px;
  background: rgba(4, 8, 18, 0.6);
  color: var(--text-muted);
}
.search input { flex: 1; border: none; background: transparent; color: var(--text-primary); font-size: 13.5px; padding: 10px 0; outline: none; }
.s-clear { border: none; background: transparent; color: var(--text-muted); cursor: pointer; display: grid; place-items: center; }
.s-clear:hover { color: var(--primary); }
.tail { display: flex; align-items: center; gap: 14px; }
.stat { font-size: 12.5px; color: var(--text-muted); }
.stat b { color: var(--primary); font-weight: 600; }
.mgr-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  padding: 8px 14px;
  border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.35);
  background: rgba(0, 212, 255, 0.08);
  color: var(--primary);
  cursor: pointer;
}
.mgr-btn:hover { background: rgba(0, 212, 255, 0.16); }
.err-bar { font-size: 12.5px; color: var(--error); }
.empty { font-size: 13px; color: var(--text-muted); padding: 26px 0; text-align: center; line-height: 1.7; }

.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }
.card {
  border: 1px solid rgba(0, 212, 255, 0.16);
  background: rgba(10, 16, 34, 0.72);
  border-radius: 12px;
  padding: 14px 15px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card.off { opacity: 0.62; }
.card-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.card-name { font-size: 14.5px; font-weight: 600; color: var(--text-primary); }
.chip { font-size: 11px; padding: 1px 7px; border-radius: 20px; border: 1px solid rgba(0, 212, 255, 0.35); color: var(--primary); }
.chip.gray { border-color: rgba(184, 212, 238, 0.28); color: var(--text-muted); }
.chip.green { border-color: rgba(0, 255, 136, 0.4); color: var(--secondary); }
.chip.red { border-color: rgba(255, 71, 87, 0.4); color: var(--error); }
.card-url { font-size: 11.5px; font-family: Consolas, monospace; color: var(--text-secondary); word-break: break-all; }
.card-meta { font-size: 11px; color: var(--text-muted); }
.card-tools { font-size: 11.5px; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-height: 20px; }
.muted { color: var(--text-muted); }
.bad { color: var(--error); white-space: pre-wrap; }
.tool-name { font-family: Consolas, monospace; font-size: 11px; padding: 1px 6px; border-radius: 5px; background: rgba(0, 212, 255, 0.1); color: var(--primary); }
.card-ops { margin-top: 2px; display: flex; flex-wrap: wrap; gap: 6px; }
.card-ops button { font-size: 12px; padding: 5px 10px; border-radius: 7px; border: 1px solid rgba(184, 212, 238, 0.22); background: transparent; color: var(--text-secondary); cursor: pointer; }
.card-ops button:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.card-ops button:disabled { opacity: 0.45; cursor: not-allowed; }
.card-ops button.primary { border-color: rgba(0, 255, 136, 0.36); color: var(--secondary); }

.note h4 { font-size: 13.5px; color: var(--text-secondary); margin-bottom: 8px; }
.note ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
.note li { font-size: 12px; color: var(--text-muted); line-height: 1.65; }
.note code { font-family: Consolas, monospace; color: var(--primary); }
</style>
