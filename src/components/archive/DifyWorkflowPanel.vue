<template>
  <div class="dwp">
    <div class="dwp-head">
      <span class="dwp-title">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
        关联 Dify 工作流
      </span>
      <button class="dwp-refresh" type="button" title="重新读取「设置大模型」里的 Dify 工作流配置" @click="refresh">刷新</button>
    </div>

    <select v-model="difyWorkflowId" class="dwp-select">
      <option value="">不关联（回落后端接口 / 模拟数据）</option>
      <option v-for="m in options" :key="m.id" :value="String(m.id)">{{ m.name }}{{ m.ready ? '' : '（缺密钥）' }}</option>
    </select>

    <p v-if="!options.length" class="dwp-hint">
      没检测到可用的 Dify 工作流配置：请到右上角头像菜单「设置大模型」新增类型为
      <b>Dify 工作流</b>的配置（填 API 基址与 appKey，参考
      <span class="mono">http://192.168.50.201/v1</span>）。
    </p>

    <div class="dwp-row">
      <label class="dwp-f">
        <span>文件变量名</span>
        <input v-model.trim="fileVar" class="dwp-i mono" placeholder="file" />
      </label>
      <label class="dwp-f">
        <span>附加 inputs（JSON，可选）</span>
        <input v-model.trim="extraInputs" class="dwp-i mono" placeholder='{"count": 10}' />
      </label>
    </div>

    <!-- 名单模板：列名与 Dify 工作流变量保持一致；默认不带 BOM，Dify 校验表头时首列才不会多出不可见字符 -->
    <div class="dwp-tpl">
      <label class="dwp-f dwp-tpl-in">
        <span>名单模板列名（逗号分隔）</span>
        <input v-model.trim="templateCols" class="dwp-i mono" placeholder="身份证号,姓名" />
      </label>
      <button class="dwp-tpl-btn" type="button" @click="downloadTemplate">下载模板 CSV</button>
    </div>
    <label class="dwp-bom">
      <input v-model="excelMode" type="checkbox" /> Excel 兼容（加 BOM，仅用 Excel 打开时勾选；上传 Dify 请不要勾）
    </label>
    <p class="dwp-hint">
      模板表头就是 Dify 工作流「开始」节点里的变量名（顺序、写法都要一致）。
      上传到 Dify 时用默认（无 BOM）；加了 BOM 后第一列会被读成「<span class="mono">\uFEFF</span>身份证号」，Dify 就会报
      <b>结构不匹配</b>。
    </p>

    <p v-if="current" class="dwp-ok">
      已关联：<b>{{ current.name }}</b> · {{ current.baseUrl }}
    </p>
    <p v-else-if="difyWorkflowId" class="dwp-bad">该配置已删除或缺密钥，请重新选择。</p>

    <!-- 直接从 Dify 读取该工作流「开始」节点声明的变量，用来核对表头与变量名 -->
    <div class="dwp-vars">
      <button class="dwp-tpl-btn" type="button" :disabled="!current || varsLoading" @click="loadVars">
        {{ varsLoading ? '读取中…' : '读取工作流入参变量' }}
      </button>
      <button v-if="vars && vars.length" class="dwp-link" type="button" @click="applyVars">用变量名填充列名</button>
      <span v-if="varsError" class="dwp-bad">{{ varsError }}</span>
    </div>
    <ul v-if="vars && vars.length" class="dwp-varlist">
      <li v-for="v in vars" :key="v.name">
        <span class="mono">{{ v.name }}</span>
        <em>{{ v.type }}</em>
        <i v-if="v.required">必填</i>
      </li>
    </ul>
    <p v-else-if="vars && !vars.length" class="dwp-bad">没读到变量：确认该 appKey 属于这个工作流，且应用已发布。</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useModelStore, ensureModels } from '@/composables/useModelStore'
import { downloadBlob } from '@/utils/zip'
import { fetchAppInputForm } from '@/api/dify'

const props = defineProps({
  modelValue: { type: String, default: '' },
  fileVar: { type: String, default: 'file' },
  extraInputs: { type: String, default: '' },
  templateCols: { type: String, default: '身份证号,姓名' }
})
const emit = defineEmits(['update:modelValue', 'update:fileVar', 'update:extraInputs', 'update:templateCols'])

const { modelState, ensureModels: ensure } = useModelStore()

const options = computed(() => (modelState.list || [])
  .filter((m) => m.provider === 'dify-workflow')
  .map((m) => ({
    id: String(m.id),
    name: m.name,
    baseUrl: m.baseUrl,
    ready: !!(m.enabled && m.apiKey && m.baseUrl)
  })))

const current = computed(() => options.value.find((m) => m.id === String(props.modelValue)) || null)

const difyWorkflowId = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})
const fileVar = computed({
  get: () => props.fileVar,
  set: (v) => emit('update:fileVar', v)
})
const extraInputs = computed({
  get: () => props.extraInputs,
  set: (v) => emit('update:extraInputs', v)
})
const templateCols = computed({
  get: () => props.templateCols,
  set: (v) => emit('update:templateCols', v)
})

/** Excel 兼容开关：加 BOM 让 Excel 正确识别中文，但 Dify 校验表头时会把 BOM 当成首列的一部分 */
const excelMode = ref(false)

/** 从 Dify 读到的入参变量（name/type/required），用来核对模板表头 */
const vars = ref(null)
const varsLoading = ref(false)
const varsError = ref('')

function currentModel() {
  const id = String(props.modelValue || '')
  return (modelState.list || []).find((m) => String(m.id) === id) || null
}

async function loadVars() {
  const m = currentModel()
  if (!m) return
  varsLoading.value = true
  varsError.value = ''
  vars.value = await fetchAppInputForm({ baseUrl: m.baseUrl, apiKey: m.apiKey, appType: 'workflow' }, { force: true })
  varsLoading.value = false
  if (!vars.value.length) varsError.value = ''
}

/** 用读到的变量名回填：文件变量名取 file 类型的那一个，其余填成模板列名 */
function applyVars() {
  const list = vars.value || []
  const file = list.find((v) => /file/i.test(String(v.type)))
  if (file) fileVar.value = file.name
  const cols = list.filter((v) => !/file/i.test(String(v.type))).map((v) => v.name)
  if (cols.length) templateCols.value = cols.join(',')
}

/** 下载名单模板：表头取用户填的列名，附一行占位数据 */
function downloadTemplate() {
  const cols = String(props.templateCols || '')
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const header = cols.length ? cols : ['身份证号', '姓名']
  const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const sample = header.map((h) => (/身份|证件/.test(h) ? '110101199001011234' : /手机|电话/.test(h) ? '13800000000' : '张三'))
  // Dify 的批量运行/文件校验会逐字比对表头，BOM 会让首列变成 "\uFEFF身份证号" 从而判定结构不一致，
  // 所以默认不写 BOM；只有用户明确要用 Excel 打开时才加。
  const bom = excelMode.value ? '\uFEFF' : ''
  const csv = `${bom}${header.map(cell).join(',')}\r\n${sample.map(cell).join(',')}\r\n`
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), '人员名单模板.csv')
}

async function refresh() {
  await ensure(true).catch(() => {})
}

onMounted(() => { ensure().catch(() => {}) })
</script>

<style scoped>
.dwp { display: flex; flex-direction: column; gap: 10px; }
.dwp-head { display: flex; align-items: center; justify-content: space-between; }
.dwp-title { display: inline-flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 700; color: var(--primary); }
.dwp-refresh {
  height: 26px; padding: 0 10px; border-radius: 7px; cursor: pointer; font-family: inherit; font-size: 11.5px;
  color: var(--text-secondary); background: transparent; border: 1px solid rgba(255, 255, 255, 0.16);
}
.dwp-refresh:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.45); background: rgba(0, 212, 255, 0.1); }
.dwp-select, .dwp-i {
  width: 100%; height: 36px; padding: 0 10px; border-radius: 9px; font-family: inherit; font-size: 12.5px;
  background: rgba(0, 0, 0, 0.34); border: 1px solid rgba(0, 212, 255, 0.2); color: var(--text-primary);
}
.dwp-select:focus, .dwp-i:focus { outline: none; border-color: rgba(0, 212, 255, 0.5); }
.dwp-row { display: grid; grid-template-columns: 1fr 1.3fr; gap: 10px; }
.dwp-tpl { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: end; }
.dwp-tpl-in { min-width: 0; }
.dwp-tpl-btn {
  height: 36px; padding: 0 12px; border-radius: 9px; cursor: pointer; font-family: inherit; font-size: 12px;
  color: var(--primary); background: rgba(0, 212, 255, 0.12); border: 1px solid rgba(0, 212, 255, 0.4);
  white-space: nowrap;
}
.dwp-tpl-btn:hover { background: rgba(0, 212, 255, 0.24); }
.dwp-bom { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-muted); cursor: pointer; }
.dwp-vars { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dwp-link { background: none; border: none; padding: 0; cursor: pointer; color: var(--primary); font-size: 12px; font-family: inherit; text-decoration: underline; }
.dwp-varlist { margin: 0; padding: 8px 10px; list-style: none; border-radius: 9px; background: rgba(0, 212, 255, 0.06); border: 1px solid rgba(0, 212, 255, 0.18); }
.dwp-varlist li { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); padding: 3px 0; }
.dwp-varlist em { font-style: normal; font-size: 11px; color: var(--text-muted); }
.dwp-varlist i { font-style: normal; font-size: 10.5px; color: #ffb020; }
.dwp-f { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--text-secondary); }
.dwp-hint { margin: 0; font-size: 11.5px; line-height: 1.7; color: var(--text-muted); }
.dwp-hint b { color: var(--text-secondary); }
.dwp-ok { margin: 0; font-size: 11.5px; color: #00ff88; word-break: break-all; }
.dwp-ok b { color: #00ff88; }
.dwp-bad { margin: 0; font-size: 11.5px; color: #ff6b6b; }
.mono { font-family: 'JetBrains Mono', monospace; }
</style>
