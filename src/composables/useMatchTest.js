/**
 * 人员轨迹页的 Dify 工作流绑定（localStorage 持久化）
 *
 * 只保留「关联哪条 Dify 工作流 + 文件变量名 + 附加 inputs」，
 * 具体地址与密钥一律走「设置大模型」里的 Dify 工作流配置，页面不再单独维护 API 地址。
 */
import { ref, watch } from 'vue'

const K_ID = 'dify_archive_workflow_id'
const K_VAR = 'dify_archive_file_var'
const K_EXTRA = 'dify_archive_extra_inputs'
const K_COLS = 'dify_archive_template_cols'

export function useMatchTest() {
  /** 绑定的大模型配置 ID（provider 必须为 dify-workflow） */
  const difyWorkflowId = ref(localStorage.getItem(K_ID) || '')
  /** 工作流里接收名单文件的变量名 */
  const fileVar = ref(localStorage.getItem(K_VAR) || 'file')
  /** 额外 inputs（JSON 文本，可选）：工作流除文件之外还有固定参数时填 */
  const extraInputs = ref(localStorage.getItem(K_EXTRA) || '')
  /** 名单模板的表头列名：与 Dify 开始节点的变量名保持一致，导出模板时用 */
  const templateCols = ref(localStorage.getItem(K_COLS) || '身份证号,姓名')

  watch(difyWorkflowId, (v) => localStorage.setItem(K_ID, v || ''))
  watch(fileVar, (v) => localStorage.setItem(K_VAR, v || 'file'))
  watch(extraInputs, (v) => localStorage.setItem(K_EXTRA, v || ''))
  watch(templateCols, (v) => localStorage.setItem(K_COLS, v || '身份证号,姓名'))

  return { difyWorkflowId, fileVar, extraInputs, templateCols }
}
