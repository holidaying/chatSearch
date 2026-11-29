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
  /** 提示词里出现的变量名（按出现顺序去重） */
  vars: [],
  /** 表单值，键与 vars 对应 */
  values: {}
})

/** 提示词中尚未填写的变量名 */
export function pendingVars(agent, session) {
  const names = extractVars(agent?.systemPrompt)
  if (!names.length) return []
  const saved = session?.agentVariables && typeof session.agentVariables === 'object' ? session.agentVariables : {}
  return names.filter((n) => String(saved[n] ?? '').trim() === '')
}

/** 打开填写弹窗（已填过的变量会预填，便于修改） */
export function openVarsDialog({ sessionId = '', agent = null, session = null } = {}) {
  const names = extractVars(agent?.systemPrompt)
  const saved = session?.agentVariables && typeof session.agentVariables === 'object' ? session.agentVariables : {}
  varsState.sessionId = sessionId
  varsState.agentId = String(agent?.id || '')
  varsState.agentName = agent?.name || '智能体'
  varsState.vars = names
  varsState.values = names.reduce((acc, n) => {
    acc[n] = String(saved[n] ?? '')
    return acc
  }, {})
  varsState.open = true
}

export function closeVarsDialog() {
  varsState.open = false
}

export function useAgentVars() {
  return { varsState, pendingVars, openVarsDialog, closeVarsDialog }
}

export default useAgentVars
