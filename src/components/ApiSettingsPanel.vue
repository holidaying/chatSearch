<template>
  <div class="ttl">数据源</div>
  <p class="desc">
    会话与消息统一存后端 agent-server（/agent-api/chat，按登录账号隔离；
    接口异常时自动回落浏览器本地缓存，历史数据可用下方「迁移本地会话」一次性导入。
    业务智能体与登录共用 dashboard 账号体系，拉取地址固定走 /hub-api，无需配置。
  </p>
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

  <label class="field">
    <span>语音识别方式</span>
    <select v-model="form.voiceAsrMode">
      <option value="browser">浏览器识别</option>
      <option value="backend">后端识别</option>
    </select>
  </label>
  <p class="desc">
    浏览器识别边说边出字（Chrome/Edge 内置，识别引擎在厂商云端）；内网现场浏览器连不上语音服务时
    会当次自动改用后端识别。后端识别需在 agent-server 的 application.yml 配置 asr 服务地址。
  </p>

  <div v-if="result" class="result" :class="{ ok: result.ok }">
    <span>{{ result.ok ? '连通正常' : '不可用' }}</span>
    <span class="rtxt">{{ result.msg }}</span>
  </div>

  <div class="acts migrate-row">
    <button
      class="a migrate"
      type="button"
      :disabled="migrating"
      title="把浏览器 IndexedDB 里的历史会话与消息按原样导入后端（幂等，可重复执行），成功后自动切换到后端接口模式"
      @click="migrate"
    >
      {{ migrating ? '迁移中…' : '迁移本地会话 → 后端' }}
    </button>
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
import { requestHubAgents, DEFAULT_HUB_API_URL } from '@/api/agent'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { migrateLocalToRemote } from '@/composables/useChatStore'
import { loadSettings } from '@/utils/chatStore'

const props = defineProps({
  settings: { type: Object, required: true },
  /** 弹层形态需要取消按钮时打开 */
  showCancel: { type: Boolean, default: false }
})
const emit = defineEmits(['save', 'cancel'])

const probing = ref(false)
const migrating = ref(false)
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
  const chatUrl = DEFAULT_CHAT_API_URL
  const hubUrl = form.hubApiUrl || DEFAULT_HUB_API_URL
  const [a, b] = await Promise.all([
    requestListSessions({ apiUrl: chatUrl }),
    requestHubAgents({ apiUrl: hubUrl })
  ])
  result.value = a.ok
    ? {
        ok: true,
        msg: `后端 ${chatUrl} → ${a.sessions.length} 个会话；`
          + `${hubUrl} → ${b.ok ? b.agents.length + ' 个业务智能体' : '中枢不可用：' + b.error}`
      }
    : { ok: false, msg: `后端 ${chatUrl} → ${a.error}` }
  probing.value = false
}

function save() {
  emit('save', { ...form })
}

/**
 * 本地 → 后端一次性迁移：读取 IndexedDB 全部真实会话（演示数据过滤）导入 agent-server，
 * 成功后刷新后端会话列表；失败原因明示，不静默。
 */
async function migrate() {
  if (migrating.value) return
  migrating.value = true
  result.value = null
  try {
    const res = await migrateLocalToRemote()
    result.value = res.ok
      ? { ok: true, msg: `已导入 ${res.imported.sessions} 个会话、${res.imported.messages} 条消息到后端` }
      : { ok: false, msg: res.error || '迁移失败' }
  } catch (e) {
    result.value = { ok: false, msg: `迁移异常：${e?.message || e}` }
  } finally {
    migrating.value = false
  }
}
</script>

<style scoped>
.ttl { margin: 0 0 10px; font-size: 13px; color: var(--primary); letter-spacing: 0.6px; }
.desc { margin: 0 0 12px; font-size: 11.5px; line-height: 1.65; color: var(--text-muted); }
.field { display: block; margin-bottom: 10px; }
.field span { display: block; margin-bottom: 4px; font-size: 11.5px; color: var(--text-secondary); }
.field input {
  width: 100%; height: 32px; padding: 0 10px; border-radius: 8px; outline: none;
  background: var(--input-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-family: 'JetBrains Mono', Consolas, monospace; font-size: 12.2px;
}
.field select {
  width: 100%; height: 32px; padding: 0 8px; border-radius: 8px; outline: none; cursor: pointer;
  background: var(--input-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-family: inherit; font-size: 12.2px;
}
.field select option { background: var(--option-bg); color: var(--text-primary); }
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
.migrate-row { justify-content: stretch; margin-bottom: 8px; }
.migrate { flex: 1; white-space: nowrap; text-align: center; }
.a {
  height: 30px; padding: 0 14px; border-radius: 8px; cursor: pointer; white-space: nowrap;
  background: transparent; border: 1px solid var(--tint-border);
  color: var(--text-secondary); font-family: inherit; font-size: 12.5px; transition: all 0.2s;
}
.a:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.a:disabled { opacity: 0.5; cursor: not-allowed; }
.a.primary {
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.24), rgba(0, 255, 136, 0.14));
  color: var(--primary); border-color: var(--primary); font-weight: 600;
}
</style>
