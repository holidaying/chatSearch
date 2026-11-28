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
  </div>
</template>

<script setup>
const apiUrl = defineModel({ type: String, default: '' })

defineProps({
  apiError: { type: String, default: '' },
  apiOk: { type: Boolean, default: false },
  testing: { type: Boolean, default: false }
})
defineEmits(['test'])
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
