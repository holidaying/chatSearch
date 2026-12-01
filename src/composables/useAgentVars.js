/**
 * 智能体提示词变量填写状态（模块级单例）
 *
 * ⚠️ 这里只维护「弹窗该不该开、开在哪个会话、要填哪些变量」这一份 UI 状态，
 *    填写结果由 useChatStore.saveAgentVars() 写回会话头并落库。
 *    之所以不做成 await：AgentView.enter() 是先 openAgentSession() 再 router.push()，
 *    弹窗必须在路由跳转后由目标页渲染，阻塞在 openAgentSession 里会被导航打断。
 */
import { reactive } from 'vue'
import { extractVars } from '@/utils/promptVars'
import { resolveAgentRuntime } from '@/api/agent'
import { DIFY_CHAT_INPUTS } from '@/api/dify'
import { bindOf, ensureBindsLoaded } from '@/utils/hubBindStore'
import { state as modelState } from './useModelStore'

const varsState = reactive({
  open: false,
  /** 待填写的会话；提交后写入该会话的 agentVariables */
  sessionId: '',
  agentId: '',
  agentName: '',
  /** 需填写的变量清单：提示词 {{变量}} ∪ 中枢 runtime.declare，元素为 {name,label,required,type,options} */
  vars: [],
  /** 当前智能体是否走 Dify 运行时（仅影响弹窗文案，变量仍统一存进 session.agentVariables） */
  dify: false,
  /** 表单值，键与 vars 对应 */
  values: {},
  /** 由程序自动带入、无需手填的变量：[{name, label, from}]，在弹窗里只做说明 */
  auto: []
})

/**
 * 智能体真正生效的运行时（本地 Dify 绑定 → 中枢 config 内联 → 引用模型条目 → openai 回落），
 * 与 useChatStore 发送链路走同一个解析函数，避免「弹窗认为是 Dify、发送时不是」的错位。
 * 中枢业务智能体在本系统只读，其 Dify 绑定存在本地覆盖表里，这里按智能体 ID 取出来合并解析。
 */
export function agentRuntime(agent) {
  ensureBindsLoaded()
  const id = String(agent?.id ?? '').trim()
  return resolveAgentRuntime(agent, modelState.list, id ? bindOf(id) : null)
}

/** 声明式变量（runtime.declare）。引用模型配置时没有声明表，提示词 {{变量}} 仍照常抽取 */
function declaredVars(agent) {
  const list = agentRuntime(agent).declare
  return Array.isArray(list) ? list.filter((v) => v && v.name) : []
}

/**
 * 需要用户填写的变量清单 = 提示词 {{变量}} ∪ 中枢 runtime.declare，按出现顺序去重。
 * 统一成 { name, label, required, type, options } 结构，供弹窗渲染与闸门校验复用。
 */
export function varSpecs(agent, session) {
  const saved = session?.agentVariables && typeof session.agentVariables === 'object' ? session.agentVariables : {}
  const out = []
  const seen = new Set()
  extractVars(agent?.systemPrompt).forEach((name) => {
    if (seen.has(name)) return
    seen.add(name)
    out.push({ name, label: name, required: true, type: 'text', options: [] })
  })
  declaredVars(agent).forEach((v) => {
    if (seen.has(v.name)) {
      // 同名时以中枢声明的元信息为准（能拿到 label / 是否必填），但仍要求填写
      const hit = out.find((o) => o.name === v.name)
      if (hit) Object.assign(hit, { label: v.label || hit.label, type: v.type || hit.type, options: v.options || [] })
      return
    }
    seen.add(v.name)
    out.push({ name: v.name, label: v.label || v.name, required: !!v.required, type: v.type || 'text', options: v.options || [] })
  })
  // Dify 应用自己的输入变量（GET /parameters 的 user_input_form）：工作流必填项都在这里。
  // 对话型应用的「本轮问题」类变量（query 等）由聊天文本自动填，不打扰用户；
  // 工作流的入参是数据契约，query 也要弹出来手填，不能拿聊天文本顶替。
  const runtime = agentRuntime(agent)
  const autoChatInput = runtime.kind === 'dify' && runtime.appType !== 'workflow'
  ;(Array.isArray(agent?.difyInputs) ? agent.difyInputs : []).forEach((v) => {
    if (!v || !v.name || (autoChatInput && DIFY_CHAT_INPUTS.includes(v.name))) return
    if (seen.has(v.name)) {
      const hit = out.find((o) => o.name === v.name)
      if (hit) Object.assign(hit, { label: v.label || hit.label, required: hit.required || !!v.required })
      return
    }
    seen.add(v.name)
    out.push({ name: v.name, label: v.label || v.name, required: !!v.required, type: v.type || 'text', options: v.options || [] })
  })
  // agent_access_token 由业务智能体的 agentToken 自动填入 Dify inputs，不再让人手填、也不阻塞发送
  return out.filter((v) => !(v.name === 'agent_access_token' && agentRuntime(agent).kind === 'dify'))
}

/** 提示词中尚未填写的变量名（非必填的声明变量不阻塞发送） */
export function pendingVars(agent, session) {
  const saved = session?.agentVariables && typeof session.agentVariables === 'object' ? session.agentVariables : {}
  return varSpecs(agent, session)
    .filter((v) => v.required && String(saved[v.name] ?? '').trim() === '')
    .map((v) => v.label || v.name)
}

/** 打开填写弹窗（已填过的变量会预填，便于修改） */
export function openVarsDialog({ sessionId = '', agent = null, session = null } = {}) {
  const specs = varSpecs(agent, session)
  const saved = session?.agentVariables && typeof session.agentVariables === 'object' ? session.agentVariables : {}
  const runtime = agentRuntime(agent)
  varsState.sessionId = sessionId
  varsState.agentId = String(agent?.id || '')
  varsState.agentName = agent?.name || '智能体'
  varsState.dify = runtime.kind === 'dify'
  varsState.vars = specs
  // 应用声明了、但由程序自动带入的变量：不占输入框，只在这里说明，避免「明明两个变量只让我填一个」的误会
  varsState.auto = runtime.kind === 'dify'
    ? (Array.isArray(agent?.difyInputs) ? agent.difyInputs : []).filter((s) => {
      if (!s || !s.name) return false
      if (s.name === 'agent_access_token') return true
      return runtime.appType !== 'workflow' && DIFY_CHAT_INPUTS.includes(s.name)
    }).map((s) => ({
      name: s.name,
      label: s.name === 'agent_access_token' ? `${s.name}（取该智能体的 agentToken）` : `${s.name}（取聊天框文本）`
    }))
    : []
  varsState.values = specs.reduce((acc, v) => {
    acc[v.name] = String(saved[v.name] ?? '')
    return acc
  }, {})
  varsState.open = true
}

export function closeVarsDialog() {
  varsState.open = false
}

export function useAgentVars() {
  return { varsState, agentRuntime, varSpecs, pendingVars, openVarsDialog, closeVarsDialog }
}

export default useAgentVars
