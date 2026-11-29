<template>
  <div class="field-block">
    <label class="field-label">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <line x1="2" y1="12" x2="22" y2="12"/>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
      </svg>
      API 地址
    </label>
    <div class="api-row">
      <input
        v-model="apiUrl"
        class="api-input"
        :class="{ error: apiError }"
        type="text"
        placeholder="https://api.example.com/v1/archive/extract"
        spellcheck="false"
      />
      <button class="api-test-btn" :disabled="testing" @click="$emit('test')">
        <span v-if="!testing">测试</span>
        <span v-else class="flex-center"><span class="mini-spinner"></span></span>
      </button>
    </div>
    <div class="field-hint">
      <span v-if="apiError" class="hint-error">{{ apiError }}</span>
      <span v-else-if="apiOk" class="hint-ok">接口连通性正常</span>
      <span v-else>POST JSON：{ persons: [...] }，返回时间 / 地点 / 照片 / 区域</span>
    </div>

    <label class="field-label">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M12 2l2.4 5.2L20 8l-4 3.9.9 5.6L12 15l-4.9 2.5.9-5.6L4 8l5.6-.8z"/>
      </svg>
      Dify 工作流
    </label>
    <!-- :key 选项集合变化时重建 select：原生 select 的 v-model 只在挂载时同步值，
         冷启动时模型列表晚于本面板渲染，会让已绑定的工作流回显为空 -->
    <select v-model="difyWorkflowId" class="api-select" :key="wfOptionsKey">
      <option value="">不启用（按下方 API 地址提取）</option>
      <option v-for="w in difyWorkflows" :key="w.id" :value="w.id" v-text="w.name" />
    </select>
    <div class="field-hint">
      <span v-if="!difyWorkflows.length" v-text="noWorkflowTip"></span>
      <span v-else v-text="workflowTip"></span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useModelStore, ensureModels } from '@/composables/useModelStore'

const apiUrl = defineModel({ type: String, default: '' })
/** 轨迹要素提取绑定的 Dify 工作流模型 ID */
const difyWorkflowId = defineModel('difyWorkflowId', { type: String, default: '' })

defineProps({
  apiError: { type: String, default: '' },
  apiOk: { type: Boolean, default: false },
  testing: { type: Boolean, default: false }
})
defineEmits(['test'])

const { modelState } = useModelStore()
/** 可作为提取后端的 Dify 工作流（已启用且已填密钥） */
const difyWorkflows = computed(() =>
  modelState.list.filter((m) => m.provider === 'dify-workflow' && m.enabled && m.apiKey)
)
/** 选项集合指纹，用于模型列表异步就绪后强制重建 select 以回显绑定值 */
const wfOptionsKey = computed(() => difyWorkflows.value.map((w) => w.id).join(','))
const noWorkflowTip = '未检测到可用的 Dify 工作流配置：请在「设置大模型」中新增一条，类型选 Dify 工作流，地址填 http://Dify主机/v1，密钥填 app- 开头的 API Key。'
const workflowTip = '绑定后优先由 Dify 工作流完成轨迹要素提取，失败再回落到上方 API 地址。'

onMounted(() => { ensureModels() })
</script>

<style scoped>
.field-block { display: flex; flex-direction: column; gap: 9px; }
.field-label {
  display: flex; align-items: center; gap: 7px;
  font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px;
}
.field-label svg { color: var(--primary); }
.api-row { display: flex; gap: 8px; }
.api-input {
  flex: 1; min-width: 0; height: 40px; padding: 0 14px;
  background: rgba(0, 212, 255, 0.05); border: 1px solid rgba(0, 212, 255, 0.2);
  border-radius: 10px; color: var(--text-primary); font-size: 13px; font-family: inherit;
  transition: all 0.25s;
}
.api-input::placeholder { color: var(--text-muted); }
.api-input:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 16px rgba(0, 212, 255, 0.2); }
.api-input.error { border-color: #FF4757; box-shadow: 0 0 12px rgba(255, 71, 87, 0.25); }
.api-select {
  width: 100%; height: 40px; padding: 0 12px; cursor: pointer;
  background: rgba(0, 212, 255, 0.05); border: 1px solid rgba(0, 212, 255, 0.2);
  border-radius: 10px; color: var(--text-primary); font-size: 13px; font-family: inherit;
  transition: all 0.25s;
}
.api-select:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 16px rgba(0, 212, 255, 0.2); }
.api-select option { background: #080c18; color: var(--text-primary); }
.api-test-btn {
  flex-shrink: 0; height: 40px; padding: 0 18px; border-radius: 10px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.08);
  color: var(--text-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.25s; font-family: inherit;
}
.api-test-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); background: rgba(0, 212, 255, 0.15); }
.api-test-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.field-hint { font-size: 12px; color: var(--text-muted); line-height: 1.6; }
.hint-error { color: #FF4757; }
.hint-ok { color: var(--secondary); }
.flex-center { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.mini-spinner { width: 14px; height: 14px; border: 2px solid rgba(0, 212, 255, 0.3); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
