<template>
  <div v-if="reasoning || streaming" class="thinking" :class="{ open }">
    <button class="th-head" type="button" @click="open = !open">
      <span class="th-icon" :class="{ spinning: streaming }">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 18h6M10 21h4" />
          <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.45.9 1.05.9 1.7h5.4c0-.65.3-1.25.9-1.7A6 6 0 0 0 12 3z" />
        </svg>
      </span>
      <span class="th-title">{{ streaming ? '正在思考…' : `已思考${durationText ? ' · ' + durationText : ''}` }}</span>
      <span class="th-arrow" :class="{ rotate: open }">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </span>
    </button>
    <Transition name="th-slide">
      <div v-show="open" class="th-body">
        <p class="th-text">{{ reasoning }}<span v-if="streaming" class="th-caret"></span></p>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  reasoning: { type: String, default: '' },
  durationMs: { type: [Number, String], default: null },
  streaming: { type: Boolean, default: false },
  /** 流式中是否自动展开（结束后自动折叠） */
  autoOpen: { type: Boolean, default: true }
})

const open = ref(false)
const durationText = computed(() => {
  const ms = Number(props.durationMs)
  if (!Number.isFinite(ms) || ms <= 0) return ''
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

watch(() => props.streaming, (v, old) => {
  if (v && props.autoOpen) open.value = true
  if (!v && old) open.value = false
}, { immediate: true })
</script>

<style scoped>
.thinking {
  margin-bottom: 10px; border-radius: 10px;
  background: rgba(0, 212, 255, 0.05);
  border: 1px solid rgba(0, 212, 255, 0.16);
  overflow: hidden; transition: border-color 0.25s;
}
.thinking.open { border-color: rgba(0, 255, 136, 0.28); }
.th-head {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 7px 12px; cursor: pointer;
  background: transparent; border: 0; color: var(--text-secondary);
  font-family: inherit; font-size: 12.5px; font-weight: 600; letter-spacing: 0.4px;
  transition: background 0.2s;
}
.th-head:hover { background: rgba(0, 212, 255, 0.06); color: var(--primary); }
.th-icon { display: flex; align-items: center; color: var(--secondary); }
.th-icon.spinning { animation: th-pulse 1.2s ease-in-out infinite; color: var(--primary); }
@keyframes th-pulse { 50% { opacity: 0.35; } }
.th-title { flex: 1; text-align: left; }
.th-arrow { display: flex; transition: transform 0.22s; color: var(--text-muted); }
.th-arrow.rotate { transform: rotate(180deg); }
.th-body { padding: 0 12px 10px; }
.th-text {
  margin: 0; padding: 9px 11px; border-radius: 8px;
  background: rgba(4, 8, 18, 0.5);
  font-size: 12.8px; line-height: 1.7; color: var(--text-secondary);
  white-space: pre-wrap; word-break: break-word;
  border-left: 2px solid rgba(0, 255, 136, 0.35);
  max-height: 260px; overflow-y: auto;
}
.th-caret {
  display: inline-block; width: 2px; height: 1em; margin-left: 2px;
  background: var(--secondary); vertical-align: text-bottom;
  animation: th-blink 1s steps(1) infinite;
}
@keyframes th-blink { 50% { opacity: 0; } }
.th-slide-enter-active, .th-slide-leave-active { transition: all 0.22s ease; overflow: hidden; }
.th-slide-enter-from, .th-slide-leave-to { opacity: 0; transform: translateY(-4px); }
</style>
