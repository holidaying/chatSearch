<template>
  <div class="field-block">
    <label class="field-label">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <ellipse cx="12" cy="5" rx="9" ry="3"/>
        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
      </svg>
      本地缓存
    </label>
    <label class="switch-row">
      <input type="checkbox" v-model="cacheEnabled" class="switch-input" />
      <span class="switch-track"><span class="switch-thumb"></span></span>
      <span class="switch-text">
        缓存到本地
        <em>名单与提取结果写入 IndexedDB，刷新后自动恢复</em>
      </span>
    </label>
    <div class="cache-meta">
      <span v-if="cacheInfo.lastSaved" class="cache-time">
        上次缓存：{{ cacheInfo.lastSaved }}（{{ cacheInfo.records }} 条）
      </span>
      <span v-else class="cache-time dim">尚未缓存</span>
      <button class="clear-cache-btn" :disabled="!cacheInfo.lastSaved" @click="$emit('clear')">清除缓存</button>
    </div>
  </div>
</template>

<script setup>
const cacheEnabled = defineModel({ type: Boolean, default: false })

defineProps({
  cacheInfo: { type: Object, required: true }
})
defineEmits(['clear'])
</script>

<style scoped>
.field-block { display: flex; flex-direction: column; gap: 9px; }
.field-label {
  display: flex; align-items: center; gap: 7px;
  font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px;
}
.field-label svg { color: var(--primary); }
.switch-row { display: flex; align-items: flex-start; gap: 11px; cursor: pointer; }
.switch-input { display: none; }
.switch-track {
  width: 42px; height: 22px; border-radius: 999px; flex-shrink: 0;
  background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.2);
  position: relative; transition: all 0.25s; margin-top: 2px;
}
.switch-thumb {
  position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--text-secondary); transition: all 0.25s;
}
.switch-input:checked + .switch-track {
  background: rgba(0, 212, 255, 0.25); border-color: var(--primary);
  box-shadow: 0 0 12px rgba(0, 212, 255, 0.3);
}
.switch-input:checked + .switch-track .switch-thumb { left: 22px; background: var(--primary); }
.switch-text { display: flex; flex-direction: column; gap: 3px; font-size: 14px; color: var(--text-primary); font-weight: 500; }
.switch-text em { font-style: normal; font-size: 12px; color: var(--text-muted); font-weight: 400; line-height: 1.5; }
.cache-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cache-time { font-size: 12px; color: var(--text-secondary); }
.cache-time.dim { color: var(--text-muted); }
.clear-cache-btn {
  background: transparent; border: 1px solid rgba(255, 107, 53, 0.3);
  color: #FF6B35; font-size: 12px; padding: 4px 12px; border-radius: 6px;
  cursor: pointer; transition: all 0.2s; font-family: inherit;
}
.clear-cache-btn:hover:not(:disabled) { background: rgba(255, 107, 53, 0.14); }
.clear-cache-btn:disabled { opacity: 0.35; cursor: not-allowed; }
</style>
