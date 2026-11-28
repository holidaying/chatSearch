<template>
  <!-- 空态 -->
  <div v-if="mode === 'empty'" class="extract-empty">
    <div class="ee-icon">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
    </div>
    <div class="ee-title">{{ title }}</div>
    <div class="ee-desc">{{ desc }}</div>
  </div>

  <!-- 提取中 -->
  <div v-else-if="mode === 'busy'" class="extract-empty">
    <div class="ee-icon busy">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
        <path d="M12 2v4M12 18v4M4.9 4.9l2.9 2.9M16.2 16.2l2.9 2.9M2 12h4M18 12h4M4.9 19.1l2.9-2.9M16.2 7.8l2.9-2.9"/>
      </svg>
    </div>
    <div class="ee-title">大模型分析中…</div>
    <div class="progress-track"><div class="progress-fill" :style="{ width: progress + '%' }"></div></div>
    <div class="ee-desc">已处理 {{ processed }} / {{ total }} 条人员记录</div>
  </div>

  <!-- 提取失败（无历史结果时独占展示） -->
  <div v-else-if="mode === 'error'" class="extract-empty">
    <div class="ee-icon warn">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
        <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
    </div>
    <div class="ee-title">提取失败</div>
    <div class="ee-desc err">{{ desc }}</div>
    <div class="ee-actions">
      <button class="ghost-btn" @click="$emit('retry')">重试</button>
      <button class="ghost-btn" @click="$emit('use-mock')">使用本地模拟数据</button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  mode: { type: String, required: true },  // empty | busy | error
  title: { type: String, default: '' },
  desc: { type: String, default: '' },
  progress: { type: Number, default: 0 },
  processed: { type: Number, default: 0 },
  total: { type: Number, default: 0 }
})
defineEmits(['retry', 'use-mock'])
</script>

<style scoped>
.extract-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 44px 20px; text-align: center; }
.ee-icon {
  width: 88px; height: 88px; border-radius: 22px;
  background: rgba(0, 212, 255, 0.06); border: 1.5px solid rgba(0, 212, 255, 0.18);
  display: flex; align-items: center; justify-content: center; color: var(--primary);
  animation: breathe 3s ease-in-out infinite;
}
.ee-icon.busy { animation: spin 1.6s linear infinite; color: var(--secondary); border-color: rgba(0,255,136,0.25); }
.ee-icon.warn { animation: none; color: #FF6B35; border-color: rgba(255, 107, 53, 0.3); background: rgba(255, 107, 53, 0.07); }
@keyframes breathe { 0%, 100% { transform: scale(1); opacity: 0.55; } 50% { transform: scale(1.05); opacity: 0.85; } }
@keyframes spin { to { transform: rotate(360deg); } }
.ee-title { font-size: 17px; font-weight: 700; color: var(--text-primary); }
.ee-desc { font-size: 13px; color: var(--text-secondary); line-height: 1.7; max-width: 560px; }
.ee-desc.err { color: #FF4757; word-break: break-all; }
.ee-actions { display: flex; gap: 10px; margin-top: 4px; }
.ghost-btn {
  padding: 8px 18px; border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.07);
  color: var(--primary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.25s; font-family: inherit;
}
.ghost-btn:hover { background: rgba(0, 212, 255, 0.16); box-shadow: 0 0 14px rgba(0, 212, 255, 0.2); }
.progress-track { width: min(460px, 100%); height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--primary), var(--secondary)); transition: width 0.4s ease; box-shadow: 0 0 12px rgba(0, 212, 255, 0.5); }
</style>
