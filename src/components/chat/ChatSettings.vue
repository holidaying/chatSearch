<template>
  <div class="set" ref="root">
    <button class="btn" type="button" title="数据源设置" @click="toggle">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1v.2a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.8-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.4 15H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.2a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1z" />
      </svg>
      <span class="dot" :class="form.dataMode"></span>
    </button>

    <Transition name="pop">
      <div v-if="open" class="panel">
        <h5 class="ttl">数据源</h5>
        <div class="radios">
          <label class="radio" :class="{ on: form.dataMode === 'local' }">
            <input v-model="form.dataMode" type="radio" value="local" />
            <span>本地入库（测试环境）</span>
          </label>
          <label class="radio" :class="{ on: form.dataMode === 'remote' }">
            <input v-model="form.dataMode" type="radio" value="remote" />
            <span>后端接口</span>
          </label>
        </div>
        <p class="desc">
          {{ form.dataMode === 'local'
            ? '会话与消息写入浏览器 IndexedDB（fusion-archive-cache 的 chat: 键空间），接口层已按 REST 契约预留。'
            : '读写走 REST：GET/POST /api/v1/chat/sessions、/messages、/completions。接口未就绪时自动降级为本地。' }}
        </p>

        <label class="field">
          <span>对话接口</span>
          <input v-model.trim="form.chatApiUrl" placeholder="/api/v1/chat" />
        </label>
        <label class="field">
          <span>智能体接口</span>
          <input v-model.trim="form.agentApiUrl" placeholder="/api/v1/agents" />
        </label>
        <label class="field">
          <span>中枢地址（业务智能体）</span>
          <input v-model.trim="form.hubApiUrl" placeholder="/hub-api" />
        </label>
        <label class="field">
          <span>默认模型</span>
          <input v-model.trim="form.model" placeholder="local-demo" />
        </label>
        <label class="check">
          <input v-model="form.thinkingDefault" type="checkbox" />
          <span>默认开启思考模式</span>
        </label>

        <div v-if="result" class="result" :class="{ ok: result.ok }">
          <span>{{ result.ok ? '连通正常' : '不可用' }}</span>
          <span class="rtxt">{{ result.msg }}</span>
        </div>

        <div class="acts">
          <button class="a" type="button" :disabled="probing" @click="probe">
            {{ probing ? '检测中…' : '测试连接' }}
          </button>
          <button class="a primary" type="button" @click="save">保存</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import { requestListSessions, DEFAULT_CHAT_API_URL } from '@/api/chat'
import { requestListAgents, requestHubAgents, DEFAULT_AGENT_API_URL, DEFAULT_HUB_API_URL } from '@/api/agent'

const props = defineProps({
  settings: { type: Object, required: true }
})
const emit = defineEmits(['save'])

const root = ref(null)
const open = ref(false)
const probing = ref(false)
const result = ref(null)
const form = reactive({ ...props.settings })

function toggle() {
  if (open.value) { open.value = false; return }
  Object.assign(form, props.settings)
  result.value = null
  open.value = true
}

function onDocClick(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false
}
onMounted(() => document.addEventListener('click', onDocClick, true))
onUnmounted(() => document.removeEventListener('click', onDocClick, true))

async function probe() {
  probing.value = true
  result.value = null
  const chatUrl = form.chatApiUrl || DEFAULT_CHAT_API_URL
  const agentUrl = form.agentApiUrl || DEFAULT_AGENT_API_URL
  const hubUrl = form.hubApiUrl || DEFAULT_HUB_API_URL
  const [a, b, c] = await Promise.all([
    requestListSessions({ apiUrl: chatUrl }),
    requestListAgents({ apiUrl: agentUrl }),
    requestHubAgents({ apiUrl: hubUrl })
  ])
  result.value = a.ok
    ? {
        ok: true,
        msg: `${chatUrl} → ${a.sessions.length} 个会话；`
          + `${agentUrl} → ${b.ok ? b.agents.length + ' 个智能体' : '不可用：' + b.error}；`
          + `${hubUrl} → ${c.ok ? c.agents.length + ' 个业务智能体' : '中枢不可用：' + c.error}`
      }
    : { ok: false, msg: `${chatUrl} → ${a.error}` }
  probing.value = false
}

function save() {
  emit('save', { ...form })
  open.value = false
}
</script>

<style scoped>
.set { position: relative; }
.btn {
  display: inline-flex; align-items: center; gap: 7px;
  width: 32px; height: 32px; justify-content: center; border-radius: 9px; cursor: pointer;
  background: rgba(0, 212, 255, 0.07); border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); transition: all 0.22s;
}
.btn:hover { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.14); }
.dot { width: 6px; height: 6px; border-radius: 50%; background: var(--secondary); }
.dot.remote { background: var(--accent); }

.panel {
  position: absolute; top: calc(100% + 10px); right: 0; z-index: 80;
  width: 320px; padding: 14px; border-radius: 12px;
  /* 祖先 .panel 为 overflow:hidden，限制高度并内部滚动，避免小屏时按钮被裁掉 */
  max-height: calc(100vh - 150px); overflow-y: auto;
  background: rgba(8, 14, 26, 0.985); border: 1px solid rgba(0, 212, 255, 0.26);
  box-shadow: 0 16px 46px rgba(0, 0, 0, 0.62);
}
.ttl { margin: 0 0 10px; font-size: 13px; color: var(--primary); letter-spacing: 0.6px; }
.radios { display: flex; gap: 8px; margin-bottom: 8px; }
.radio {
  flex: 1; display: flex; align-items: center; gap: 6px;
  padding: 8px 9px; border-radius: 9px; cursor: pointer; font-size: 12.2px;
  background: rgba(4, 8, 18, 0.6); border: 1px solid rgba(0, 212, 255, 0.16);
  color: var(--text-secondary); transition: all 0.2s;
}
.radio input { accent-color: var(--primary); }
.radio.on { border-color: var(--primary); color: var(--primary); background: rgba(0, 212, 255, 0.1); }
.desc { margin: 0 0 12px; font-size: 11.5px; line-height: 1.65; color: var(--text-muted); }
.field { display: block; margin-bottom: 10px; }
.field span { display: block; margin-bottom: 4px; font-size: 11.5px; color: var(--text-secondary); }
.field input {
  width: 100%; height: 32px; padding: 0 10px; border-radius: 8px; outline: none;
  background: rgba(4, 8, 18, 0.75); border: 1px solid rgba(0, 212, 255, 0.18);
  color: var(--text-primary); font-family: 'JetBrains Mono', Consolas, monospace; font-size: 12.2px;
}
.field input:focus { border-color: var(--primary); }
.check { display: flex; align-items: center; gap: 7px; font-size: 12.2px; color: var(--text-secondary); margin-bottom: 12px; cursor: pointer; }
.check input { accent-color: var(--primary); }
.result {
  padding: 8px 10px; border-radius: 8px; margin-bottom: 12px; font-size: 11.5px; line-height: 1.6;
  background: rgba(255, 71, 87, 0.1); border: 1px solid rgba(255, 71, 87, 0.32); color: #FF4757;
}
.result.ok { background: rgba(0, 255, 136, 0.09); border-color: rgba(0, 255, 136, 0.32); color: var(--secondary); }
.rtxt { display: block; margin-top: 3px; color: var(--text-muted); word-break: break-all; }
.acts { display: flex; gap: 8px; justify-content: flex-end; }
.a {
  height: 30px; padding: 0 14px; border-radius: 8px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.24);
  color: var(--text-secondary); font-family: inherit; font-size: 12.5px; transition: all 0.2s;
}
.a:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.a:disabled { opacity: 0.5; cursor: not-allowed; }
.a.primary {
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.24), rgba(0, 255, 136, 0.14));
  color: var(--primary); border-color: var(--primary); font-weight: 600;
}
.pop-enter-active, .pop-leave-active { transition: all 0.18s ease; transform-origin: top right; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: scale(0.95) translateY(-4px); }
</style>
