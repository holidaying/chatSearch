<template>
  <div ref="scroller" class="list" @scroll="onScroll">
    <div v-if="loading" class="loading">
      <span class="spin"></span> 正在加载消息…
    </div>

    <button v-else-if="hasMore" class="more" type="button" @click="emit('load-more')">加载更早的消息</button>

    <!-- 空态：欢迎语 + 智能体预设问题 -->
    <div v-if="!messages.length && !loading" class="empty">
      <div class="empty-icon" v-html="icon"></div>
      <h3 class="empty-title">{{ title }}</h3>
      <p class="empty-desc">{{ desc }}</p>
      <div v-if="presets.length" class="presets">
        <button
          v-for="(q, i) in presets"
          :key="i"
          class="preset"
          type="button"
          @click="emit('preset', q)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z" />
          </svg>
          {{ q }}
        </button>
      </div>
    </div>

    <MessageBubble
      v-for="(m, i) in messages"
      :key="m.id || i"
      :message="m"
      :agent-name="agentName"
      :agent-icon="icon"
      :is-last="i === messages.length - 1"
      @copy="(msg) => emit('copy', msg)"
      @export-word="(msg) => emit('export-word', msg)"
      @regenerate="emit('regenerate')"
      @image-click="(imgs, idx) => emit('image-click', imgs, idx)"
    />
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import MessageBubble from './MessageBubble.vue'
import { ICONS } from '@/api/agent'

const props = defineProps({
  messages: { type: Array, default: () => [] },
  agentName: { type: String, default: '' },
  /** 智能体图标 svg 字符串，缺省用内置助手图标 */
  agentIcon: { type: String, default: '' },
  presets: { type: Array, default: () => [] },
  hasMore: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  title: { type: String, default: '开始新的对话' },
  desc: { type: String, default: '直接输入问题，或从左侧选择历史会话。支持思考模式、Markdown 与图片预览。' }
})
const emit = defineEmits(['load-more', 'copy', 'export-word', 'regenerate', 'preset', 'image-click'])

const scroller = ref(null)
const icon = props.agentIcon || ICONS.analysis
/** 用户是否停留在底部附近（决定是否自动跟随滚动） */
const stuck = ref(true)

function onScroll() {
  const el = scroller.value
  if (!el) return
  if (Date.now() < forceUntil) return
  stuck.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

let forceUntil = 0

async function toBottom(force = false) {
  await nextTick()
  const el = scroller.value
  if (!el) return
  if (force) {
    // 平滑滚动期间不重算 stuck，否则动画中途会被误判为「已离开底部」
    forceUntil = Date.now() + 700
    stuck.value = true
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    return
  }
  if (!stuck.value) return
  el.scrollTop = el.scrollHeight
}

watch(() => props.messages.length, () => toBottom())
watch(
  () => props.messages.map((m) => `${m.id}:${(m.content || '').length}:${(m.reasoning || '').length}`).join('|'),
  () => toBottom()
)
watch(() => props.agentName, () => toBottom(true))
onMounted(() => toBottom(true))

defineExpose({ toBottom })
</script>

<style scoped>
.list {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 22px;
  padding: 22px 26px 28px;
  /* 不用 CSS smooth：流式逐帧跟随需要瞬时滚动，平滑动画会与内容增长互相打架 */
}
.list::-webkit-scrollbar { width: 8px; }
.list::-webkit-scrollbar-track { background: transparent; }
.list::-webkit-scrollbar-thumb { background: rgba(0, 212, 255, 0.22); border-radius: 4px; }
.list::-webkit-scrollbar-thumb:hover { background: rgba(0, 212, 255, 0.4); }

.loading, .more {
  align-self: center; font-size: 12.5px; color: var(--text-muted);
}
.more {
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.2); border-radius: 999px;
  padding: 5px 16px; cursor: pointer; color: var(--text-secondary); font-family: inherit;
  transition: all 0.2s; margin-bottom: 4px;
}
.more:hover { color: var(--primary); border-color: var(--primary); }
.spin {
  display: inline-block; width: 12px; height: 12px; margin-right: 6px; vertical-align: -2px;
  border: 2px solid rgba(0, 212, 255, 0.25); border-top-color: var(--primary);
  border-radius: 50%; animation: ml-spin 0.8s linear infinite;
}
@keyframes ml-spin { to { transform: rotate(360deg); } }

.empty { text-align: center; padding: 46px 20px; animation: fade-in-up 0.4s ease; }
.empty-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 64px; height: 64px; border-radius: 18px; margin-bottom: 16px;
  background: rgba(0, 212, 255, 0.08); border: 1px solid rgba(0, 212, 255, 0.25); color: var(--primary);
}
.empty-icon :deep(svg) { width: 30px; height: 30px; }
.empty-title { margin: 0 0 8px; font-size: 19px; color: var(--text-primary); }
.empty-desc { margin: 0 auto; max-width: 480px; font-size: 13.5px; color: var(--text-muted); line-height: 1.7; }
.presets { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 24px; }
.preset {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 9px 15px; border-radius: 10px; cursor: pointer;
  background: rgba(0, 212, 255, 0.06); border: 1px solid rgba(0, 212, 255, 0.2);
  color: var(--text-secondary); font-size: 13px; font-family: inherit; transition: all 0.22s;
}
.preset:hover {
  color: var(--primary); border-color: var(--primary);
  background: rgba(0, 212, 255, 0.12); transform: translateY(-1px);
  box-shadow: 0 6px 18px rgba(0, 212, 255, 0.15);
}
.preset svg { color: var(--secondary); flex-shrink: 0; }
</style>
