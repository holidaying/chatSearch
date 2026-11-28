<template>
  <Teleport to="body">
    <Transition name="lb-fade">
      <div
        v-if="visible"
        class="lightbox"
        role="dialog"
        aria-modal="true"
        aria-label="图片预览"
        @click.self="close"
        @wheel.prevent="onWheel"
      >
        <button class="lb-btn lb-close" title="关闭（Esc）" @click="close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <button
          v-if="list.length > 1"
          class="lb-btn lb-prev"
          title="上一张（←）"
          @click.stop="go(-1)"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <div class="lb-stage" @click.self="close">
          <img
            v-if="current"
            :key="current.url + zoom"
            :src="current.url"
            class="lb-img"
            :class="{ 'is-zoomed': zoom > 1 }"
            :style="{ transform: `scale(${zoom})` }"
            :alt="current.name || '预览图片'"
            @error="failed[current.url] = true"
          />
          <div v-if="current && failed[current.url]" class="lb-error">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
            <p>图片加载失败</p>
            <span class="lb-error-url">{{ shorten(current.url) }}</span>
          </div>
        </div>

        <button
          v-if="list.length > 1"
          v-show="true"
          class="lb-btn lb-next"
          title="下一张（→）"
          @click.stop="go(1)"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>

        <div class="lb-bar" @click.stop>
          <div class="lb-info">
            <span class="lb-name">{{ current?.name || '图片' }}</span>
            <span v-if="current?.size" class="lb-size">{{ formatSize(current.size) }}</span>
            <span v-if="list.length > 1" class="lb-index font-mono">{{ cursor + 1 }} / {{ list.length }}</span>
          </div>
          <div class="lb-actions">
            <button class="lb-act" title="缩小" @click="zoom = Math.max(0.5, zoom - 0.25)">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.65" y2="16.65" /><line x1="8" y1="11" x2="14" y2="11" />
              </svg>
            </button>
            <span class="lb-zoom font-mono">{{ Math.round(zoom * 100) }}%</span>
            <button class="lb-act" title="放大" @click="zoom = Math.min(4, zoom + 0.25)">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.65" y2="16.65" /><line x1="8" y1="11" x2="14" y2="11" /><line x1="11" y1="8" x2="11" y2="14" />
              </svg>
            </button>
            <button class="lb-act" title="重置" @click="zoom = 1">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 12a9 9 0 1 0 3-6.7" /><polyline points="3 4 3 9 8 9" />
              </svg>
            </button>
            <a class="lb-act" :href="current?.url || '#'" download :title="'下载'" @click.stop>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, reactive, ref, watch, onUnmounted } from 'vue'
import { formatSize } from '@/utils/format'

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** Array<{url,name?,size?,type?} | string> */
  images: { type: Array, default: () => [] },
  startIndex: { type: Number, default: 0 }
})
const emit = defineEmits(['close'])

const zoom = ref(1)
const cursor = ref(0)
const failed = reactive({})

const list = computed(() =>
  (props.images || [])
    .map((it) => (typeof it === 'string' ? { url: it, name: '', size: 0, type: '' } : { name: '', size: 0, type: '', ...it }))
    .filter((it) => it.url)
)
const current = computed(() => list.value[cursor.value] || null)

watch(
  () => [props.visible, props.startIndex, list.value.length],
  ([vis]) => {
    if (vis) {
      cursor.value = Math.min(Math.max(0, props.startIndex), Math.max(0, list.value.length - 1))
      zoom.value = 1
    }
  },
  { immediate: true }
)

function go(step) {
  const n = list.value.length
  if (n <= 1) return
  cursor.value = (cursor.value + step + n) % n
  zoom.value = 1
}

function close() {
  emit('close')
}

function onWheel(e) {
  zoom.value = Math.min(4, Math.max(0.5, zoom.value + (e.deltaY > 0 ? -0.15 : 0.15)))
}

function shorten(url) {
  const s = String(url || '')
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

function onKeydown(e) {
  if (!props.visible) return
  if (e.key === 'Escape') { e.preventDefault(); close() }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
  else if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
}
window.addEventListener('keydown', onKeydown)
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.lightbox {
  position: fixed; inset: 0; z-index: 2400;
  background: rgba(2, 6, 14, 0.93); backdrop-filter: blur(10px);
  display: flex; align-items: center; justify-content: center;
  padding: 64px 72px 96px;
}
.lb-stage {
  max-width: 100%; max-height: 100%;
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.lb-img {
  max-width: 100%; max-height: 78vh; object-fit: contain;
  border-radius: 14px; border: 1px solid rgba(0, 212, 255, 0.28);
  box-shadow: 0 16px 60px rgba(0, 0, 0, 0.65);
  transition: transform 0.18s ease; cursor: zoom-in;
}
.lb-img.is-zoomed { cursor: grab; max-height: none; }
.lb-error {
  display: flex; flex-direction: column; align-items: center; gap: 10px;
  padding: 48px 56px; border-radius: 14px;
  border: 1px dashed rgba(255, 107, 53, 0.4); color: #FF6B35;
}
.lb-error p { margin: 0; font-size: 15px; font-weight: 600; }
.lb-error-url {
  font-size: 12px; color: var(--text-muted); max-width: 480px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.lb-btn {
  position: absolute; z-index: 2;
  display: flex; align-items: center; justify-content: center;
  width: 42px; height: 42px; border-radius: 11px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); cursor: pointer; transition: all 0.2s;
}
.lb-btn:hover { background: rgba(0, 212, 255, 0.14); color: var(--primary); border-color: var(--primary); }
.lb-close { top: 22px; right: 26px; border-color: rgba(255, 107, 53, 0.3); color: #FF6B35; }
.lb-close:hover { background: rgba(255, 107, 53, 0.16); color: #FF6B35; border-color: #FF6B35; }
.lb-prev { left: 22px; top: 50%; transform: translateY(-50%); }
.lb-next { right: 22px; top: 50%; transform: translateY(-50%); }

.lb-bar {
  position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 22px;
  padding: 10px 18px; border-radius: 999px;
  background: rgba(8, 14, 26, 0.94);
  border: 1px solid rgba(0, 212, 255, 0.22);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
  max-width: 90vw;
}
.lb-info { display: flex; align-items: center; gap: 12px; min-width: 0; }
.lb-name {
  font-size: 13px; color: var(--text-primary); font-weight: 500;
  max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.lb-size, .lb-index { font-size: 12px; color: var(--text-muted); }
.lb-actions { display: flex; align-items: center; gap: 6px; }
.lb-act {
  width: 32px; height: 32px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  background: transparent; border: 1px solid transparent;
  color: var(--text-secondary); cursor: pointer; transition: all 0.2s;
  text-decoration: none;
}
.lb-act:hover { background: rgba(0, 212, 255, 0.1); color: var(--primary); border-color: rgba(0, 212, 255, 0.28); }
.lb-zoom { font-size: 12px; color: var(--text-secondary); min-width: 42px; text-align: center; }

.lb-fade-enter-active, .lb-fade-leave-active { transition: opacity 0.22s ease; }
.lb-fade-enter-from, .lb-fade-leave-to { opacity: 0; }
</style>
