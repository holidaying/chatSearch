<template>
  <div class="ttl">数据源</div>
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
    <span>融合查询工作流</span>
    <!-- :key 选项列表变化时重建 select：原生 select 的 v-model 只在挂载时同步值，
         冷启动时模型列表晚于面板渲染，会导致已保存的绑定回显为空 -->
    <select v-model="form.difyQueryWorkflowId" :key="wfOptionsKey">
      <option value="">不使用（页面演示数据）</option>
      <option v-for="w in difyWorkflows" :key="w.id" :value="w.id" v-text="w.name" />
    </select>
  </label>
  <p v-if="!difyWorkflows.length" class="desc">
    未检测到可用的「Dify 工作流」配置。请在右上角头像菜单「设置大模型」中新增一条：类型选 Dify 工作流，
    地址填 http://Dify主机/v1，密钥填 app- 开头的 API Key，保存后回到此处选择即可让融合查询走 Dify 编排。
  </p>
  <label class="field">
    <span>默认模型</span>
    <input v-model.trim="form.model" placeholder="local-demo" />
  </label>
  <label class="check">
    <input v-model="form.thinkingDefault" type="checkbox" />
    <span>默认开启思考模式</span>
  </label>

  <label class="field">
    <span>MCP 工具 · agent_access_token</span>
    <input v-model.trim="form.mcpAgentAccessToken" type="password" placeholder="调用 MCP 技能时自动作为参数注入" autocomplete="off" />
  </label>
  <p class="desc">
    所有 MCP 工具调用（含「/ 显式选择」和模型自主 function-calling）都会自动带上此 token；
    留空则不注入，由 MCP 服务自身的注入参数兜底。
  </p>

  <div v-if="result" class="result" :class="{ ok: result.ok }">
    <span>{{ result.ok ? '连通正常' : '不可用' }}</span>
    <span class="rtxt">{{ result.msg }}</span>
  </div>

  <div class="acts">
    <button class="a" type="button" :disabled="probing" @click="probe">
      {{ probing ? '检测中…' : '测试连接' }}
    </button>
    <button v-if="showCancel" class="a" type="button" @click="emit('cancel')">取消</button>
    <button class="a primary" type="button" @click="save">保存</button>
  </div>
</template>

<script setup>
/**
 * 数据源与智能体拉取接口设置面板（纯内容，不含触发按钮与定位）
 * 由聊天页齿轮弹层与导航栏用户下拉菜单共用，字段与保存逻辑保持单一来源。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { requestListSessions, DEFAULT_CHAT_API_URL } from '@/api/chat'
import { requestListAgents, requestHubAgents, DEFAULT_AGENT_API_URL, DEFAULT_HUB_API_URL } from '@/api/agent'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { loadSettings } from '@/utils/chatStore'

const props = defineProps({
  settings: { type: Object, required: true },
  /** 弹层形态需要取消按钮时打开 */
  showCancel: { type: Boolean, default: false }
})
const emit = defineEmits(['save', 'cancel'])

const probing = ref(false)
const result = ref(null)
const form = reactive({ ...props.settings })

const { modelState } = useModelStore()
/** 可作为融合查询编排后端的 Dify 工作流（已启用且已填密钥） */
const difyWorkflows = computed(() =>
  modelState.list.filter((m) => m.provider === 'dify-workflow' && m.enabled && m.apiKey)
)
/** 选项集合指纹，用于在模型列表异步就绪后强制重建 select 以回显绑定值 */
const wfOptionsKey = computed(() => difyWorkflows.value.map((w) => w.id).join(','))

onMounted(async () => {
  ensureModels()
  // 导航栏在 /query 等页面不会触发 initChat，settings 单例可能仍是初始值；
  // 打开面板时主动读取已持久化的设置，保证「融合查询工作流」等字段能正确回显。
  const saved = await loadSettings().catch(() => null)
  if (saved) Object.assign(form, saved)
  // 与 QueryView 的取值口径保持一致：设置库里没有时以 localStorage 镜像兜底
  if (!form.difyQueryWorkflowId) {
    form.difyQueryWorkflowId = localStorage.getItem('dify_query_workflow_id') || ''
  }
})

// 外部重新打开或设置变更时同步表单，避免残留上次未保存的编辑
watch(
  () => props.settings,
  (v) => Object.assign(form, v)
)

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
}
</script>

<style scoped>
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
.field select {
  width: 100%; height: 32px; padding: 0 8px; border-radius: 8px; outline: none; cursor: pointer;
  background: rgba(4, 8, 18, 0.75); border: 1px solid rgba(0, 212, 255, 0.18);
  color: var(--text-primary); font-family: inherit; font-size: 12.2px;
}
.field select option { background: #080c18; color: var(--text-primary); }
.field input:focus { border-color: var(--primary); }
.field select:focus { border-color: var(--primary); }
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
</style>
