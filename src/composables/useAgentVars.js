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
  values: {}
})

/** 中枢声明的变量（agent.runtime.declare），无声明时为空数组 */
function declaredVars(agent) {
  const list = agent?.runtime?.declare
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
  return out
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
  varsState.sessionId = sessionId
  varsState.agentId = String(agent?.id || '')
  varsState.agentName = agent?.name || '智能体'
  varsState.dify = agent?.runtime?.kind === 'dify'
  varsState.vars = specs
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
  return { varsState, varSpecs, pendingVars, openVarsDialog, closeVarsDialog }
}

export default useAgentVars
