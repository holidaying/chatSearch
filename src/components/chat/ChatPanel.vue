<template>
  <section class="panel">
    <!-- 头部 -->
    <header class="head">
      <div class="left">
        <span v-if="agent" class="a-icon" v-html="agent.icon"></span>
        <div class="a-meta">
          <h3 class="title">{{ session?.title || '新会话' }}</h3>
          <p class="sub">
            <span v-if="agent">{{ agent.name }}</span>
            <span v-else>聊天助手</span>
            <span class="sep">·</span>
            <span>{{ messages.length }} 条消息</span>
            <span class="sep">·</span>
            <span class="mode" :class="{ remote: isRemote }">{{ isRemote ? '后端接口' : '本地入库' }}</span>
            <button
              v-if="agentVars.length"
              class="vars-chip"
              :class="{ todo: varsFilled < agentVars.length }"
              type="button"
              :title="varsTip"
              @click="openVars"
            >提示词变量 {{ varsFilled }}/{{ agentVars.length }}</button>
          </p>
        </div>
      </div>

      <div class="right">
        <ExportMenu
          :session="session"
          :messages="messages"
          :agent-name="agent?.name || ''"
          @exported="(k) => toast(`已导出 ${k.toUpperCase()} 文件`)"
        />
        <button class="icon-btn" type="button" title="清空当前会话消息" :disabled="!messages.length" @click="clear">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" />
          </svg>
        </button>
        <div class="mcp-wrap">
          <button type="button" class="icon-btn" :class="{ on: showTools }" @click="toggleTools">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
            MCP 工具
          </button>
          <div v-if="showTools" class="mcp-pop">
            <p v-if="!mcpServers.length" class="mcp-empty">还没有可用的 MCP 服务，请到「MCP 服务」页新增并拉取工具清单。</p>
            <button v-for="s in mcpServers" :key="s.id" type="button" class="mcp-item" @click="openTools(s.id)">
              <span class="mcp-name">{{ s.name }}</span>
              <small>{{ s.toolCount ? `${s.toolCount} 个工具` : '未拉取工具' }}</small>
            </button>
          </div>
        </div>
        <ChatSettings :settings="state.settings" @save="onSaveSettings" />
      </div>
    </header>

    <!-- 消息流 -->
    <MessageList
      ref="listRef"
      :messages="messages"
      :agent-name="agent?.name || ''"
      :agent-icon="agent?.icon || ''"
      :presets="agent?.presetQuestions || []"
      :has-more="state.hasMore"
      :loading="state.messagesLoading"
      :title="agent ? `${agent.name}` : '开始新的对话'"
      :desc="agent?.description || '直接输入问题，或从左侧选择历史会话。支持思考模式、Markdown 与图片预览。'"
      @load-more="loadMore"
      @copy="onCopy"
      @export-word="onExportWord"
      @regenerate="onRegenerate"
      @preset="(q) => composerRef?.sendText(q)"
      @image-click="(imgs, idx) => emit('image-click', imgs, idx)"
    />

    <!-- 流式提示条 -->
    <div v-if="state.sending" class="stream-bar">
      <span class="pulse"></span>
      {{ directModel ? `正在通过「${directModel.name}」直连生成，可随时停止…` : '正在生成回答，可随时停止…' }}
    </div>

    <ChatComposer
      ref="composerRef"
      :sending="state.sending"
      :default-thinking="state.settings.thinkingDefault"
      :agent-name="agent?.name || ''"
      :model-value="activeModelId"
      :models="modelChoices"
      :agents="state.agents"
      :agents-error="state.agentsError"
      :agent-id="agent?.id || ''"
      @send="onSend"
      @stop="onStop"
      @model-change="onModelChange"
      @agent-change="onAgentChange"
    />

    <!-- MCP 工具：会话内手动调用并把结果作为上下文插入 -->
    <McpToolsDrawer
      :open="!!toolsServerId"
      :server-id="toolsServerId"
      mode="chat"
      @close="toolsServerId = ''"
      @insert="onInsertTool"
    />

    <Transition name="toast">
      <div v-if="tip" class="toast">{{ tip }}</div>
    </Transition>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import MessageList from './MessageList.vue'
import ChatComposer from './ChatComposer.vue'
import ExportMenu from './ExportMenu.vue'
import ChatSettings from './ChatSettings.vue'
import { useChatStore } from '@/composables/useChatStore'
import { useAgentVars } from '@/composables/useAgentVars'
import { copyText, safeFileName } from '@/utils/markdown'
import { exportSessionDocx } from '@/utils/word'
import McpToolsDrawer from '@/components/McpToolsDrawer.vue'
import { useMcpStore } from '@/composables/useMcpStore'

const emit = defineEmits(['image-click'])

const {
  state, activeSession, activeAgent, isRemote,
  sendMessage, stopStreaming, regenerateLast, addToolMessage,
  loadMoreMessages, clearSessionMessages, updateSettings,
  modelChoices, chooseModel, directModel, activeModelId,
  ensureAgents, openAgentSession
} = useChatStore()

const messages = computed(() => state.messages)
const session = activeSession
const agent = activeAgent
const listRef = ref(null)
const composerRef = ref(null)
const tip = ref('')

const { openVarsDialog, varSpecs } = useAgentVars()

/** 当前智能体需填写的变量名（提示词 {{变量}} ∪ 中枢 declare / Dify inputs） */
const agentVars = computed(() => varSpecs(agent.value).map((v) => v.name))
const varsFilled = computed(() => {
  const saved = session.value?.agentVariables || {}
  return agentVars.value.filter((n) => String(saved[n] ?? '').trim()).length
})
const varsTip = computed(() => (agent.value?.runtime?.kind === 'dify'
  ? '填写 Dify 应用的输入变量，随本次请求的 inputs 一并发送'
  : '填写智能体提示词变量，填写结果会替换进系统提示词后再送给大模型'))

// ── MCP 工具（P4a：会话内手动调用，结果作为上下文插入）──
const { enabledServers: mcpServers, ensureServers } = useMcpStore()
const showTools = ref(false)
const toolsServerId = ref('')

function toggleTools() {
  showTools.value = !showTools.value
  if (showTools.value) ensureServers()
}

function openTools(id) {
  showTools.value = false
  toolsServerId.value = id
}

async function onInsertTool(payload) {
  const res = await addToolMessage(payload)
  if (res.ok) {
    toolsServerId.value = ''
    toast('已把工具结果插入会话，可在下一轮提问中引用')
  } else {
    toast(res.error || '插入失败')
  }
}

function openVars() {
  if (!session.value || !agent.value) {
    toast('请先创建该智能体的会话再填写变量')
    return
  }
  openVarsDialog({ sessionId: session.value.id, agent: agent.value, session: session.value })
}

let timer = null
function toast(msg) {
  tip.value = msg
  clearTimeout(timer)
  timer = setTimeout(() => { tip.value = '' }, 2400)
}

async function onSend({ text, images, thinking }) {
  const res = await sendMessage({ text, images, thinking })
  if (!res.ok && res.error) {
    toast(res.error)
    // 变量未填被拦截：把草稿退回输入框，别让人白打一遍字
    if (res.needsVars) composerRef.value?.restoreDraft({ text, images })
  }
}

function onStop() {
  stopStreaming()
  toast('已停止生成，保留已产出的内容')
}

async function onRegenerate() {
  const res = await regenerateLast({ thinking: state.settings.thinkingDefault })
  if (!res.ok && res.error) toast(res.error)
}

async function onCopy(message) {
  const ok = await copyText(message.content || '')
  toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择文本')
}

function onExportWord(message) {
  const name = safeFileName(session.value?.title || '消息记录')
  exportSessionDocx(session.value, [message], `${name}_${message.id}`, {
    agentName: agent.value?.name || '',
    includeReasoning: true
  })
  toast('已导出本条回复 Word')
}

async function clear() {
  await clearSessionMessages(session.value?.id)
  toast('已清空当前会话消息')
}

function loadMore() {
  loadMoreMessages()
}

async function onSaveSettings(patch) {
  await updateSettings(patch)
  // 数据源地址变了就重新拉一次智能体（通用 + 中枢业务智能体）
  if (patch.hubApiUrl !== undefined || patch.agentApiUrl !== undefined) ensureAgents(true)
  toast(`已保存：${patch.dataMode === 'remote' ? '后端接口模式' : '本地入库模式'}`)
}

async function onModelChange(v) {
  await chooseModel(v)
  const hit = modelChoices.value.find((m) => m.value === v)
  if (!v) toast('已切回' + (isRemote.value ? '后端网关默认模型' : '本地演示模型'))
  else if (hit && hit.ready === false) toast(`已选用「${hit.label}」，请在右上角头像菜单「设置大模型」中填写 API Key`)
  else toast(`已切换到模型「${hit?.label || v}」，下一条消息起直连生效`)
}

/**
 * 输入框切换智能体：复用「智能体页 → 开始对话」的语义，
 * 即切到该智能体已有的会话，没有则新建一条绑定该智能体的会话。
 */
async function onAgentChange(agentId) {
  if (state.sending) {
    toast('请等待当前回复完成后再切换智能体')
    return
  }
  const hit = state.agents.find((a) => a.id === agentId)
  const s = await openAgentSession(agentId)
  if (!s) {
    toast(state.error || '切换智能体会话失败')
    return
  }
  toast(`已切换到「${hit?.name || s.title}」${hit?.source === 'hub' ? '业务智能体（已注入中枢角色说明）' : '智能体'}会话`)
}

onMounted(() => { ensureAgents() })
</script>

<style scoped>
.panel {
  flex: 1; min-width: 0; display: flex; flex-direction: column;
  background: rgba(8, 12, 24, 0.66);
  border: 1px solid rgba(0, 212, 255, 0.16); border-radius: 14px;
  overflow: hidden; position: relative;
}
.head {
  display: flex; align-items: center; justify-content: space-between; gap: 14px;
  padding: 12px 18px; border-bottom: 1px solid rgba(0, 212, 255, 0.14);
  background: rgba(6, 9, 18, 0.5);
}
.left { display: flex; align-items: center; gap: 11px; min-width: 0; }
.a-icon {
  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0, 212, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.26); color: var(--primary);
}
.a-icon :deep(svg) { width: 18px; height: 18px; }
.a-meta { min-width: 0; }
.title {
  margin: 0; font-size: 15px; font-weight: 600; color: var(--text-primary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sub { margin: 2px 0 0; font-size: 11.5px; color: var(--text-muted); display: flex; align-items: center; gap: 6px; }
.sep { opacity: 0.5; }
.mode { color: var(--secondary); }
.mode.remote { color: var(--accent); }
.vars-chip {
  padding: 1px 9px; border-radius: 999px; cursor: pointer; flex-shrink: 0;
  background: rgba(255, 209, 102, 0.1); border: 1px solid rgba(255, 209, 102, 0.32);
  color: #FFD166; font-family: inherit; font-size: 11px; transition: all 0.2s;
}
.vars-chip:hover { border-color: #FFD166; background: rgba(255, 209, 102, 0.2); }
.vars-chip.todo { color: #FF9AA4; border-color: rgba(255, 71, 87, 0.36); background: rgba(255, 71, 87, 0.1); }
.vars-chip.todo:hover { border-color: #FF4757; background: rgba(255, 71, 87, 0.18); }
.right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.icon-btn {
  width: 32px; height: 32px; border-radius: 9px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0, 212, 255, 0.07); border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); transition: all 0.22s;
}
.icon-btn:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); background: rgba(255, 107, 53, 0.12); }
.icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }

/* MCP 工具入口：图标 + 文案，点击展开服务列表 */
.mcp-wrap { position: relative; }
.mcp-wrap .icon-btn { width: auto; padding: 0 10px; gap: 5px; font-size: 12.5px; }
.mcp-wrap .icon-btn.on { color: var(--accent); border-color: var(--accent); background: rgba(255, 107, 53, 0.12); }
.mcp-pop {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 30;
  width: 240px; padding: 6px; display: flex; flex-direction: column; gap: 4px;
  background: var(--card-bg); border: 1px solid var(--border-glow); border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
}
.mcp-empty { margin: 0; padding: 8px; font-size: 12px; line-height: 1.6; color: var(--text-muted); }
.mcp-item {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
  padding: 8px 10px; border-radius: 9px; cursor: pointer; text-align: left;
  background: transparent; border: 1px solid transparent; color: inherit;
}
.mcp-item:hover { background: rgba(0, 212, 255, 0.08); border-color: rgba(0, 212, 255, 0.22); }
.mcp-name { font-size: 13px; color: var(--text-primary); }
.mcp-item small { font-size: 11.5px; color: var(--text-muted); }

.stream-bar {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 18px; font-size: 12px; color: var(--primary);
  background: rgba(0, 212, 255, 0.06); border-top: 1px solid rgba(0, 212, 255, 0.14);
}
.pulse {
  width: 7px; height: 7px; border-radius: 50%; background: var(--primary);
  box-shadow: 0 0 0 0 rgba(0, 212, 255, 0.6); animation: sb-pulse 1.3s infinite;
}
@keyframes sb-pulse {
  70% { box-shadow: 0 0 0 8px rgba(0, 212, 255, 0); }
  100% { box-shadow: 0 0 0 0 rgba(0, 212, 255, 0); }
}

.toast {
  position: absolute; bottom: 96px; left: 50%; transform: translateX(-50%);
  padding: 9px 18px; border-radius: 999px; z-index: 40;
  background: rgba(8, 14, 26, 0.96); border: 1px solid rgba(0, 255, 136, 0.36);
  color: var(--secondary); font-size: 12.8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
}
.toast-enter-active, .toast-leave-active { transition: all 0.24s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>
