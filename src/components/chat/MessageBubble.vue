<template>
  <div class="bubble" :class="[message.role, { 'is-error': message.status === 'error' }]">
    <div class="avatar">
      <template v-if="message.role === 'user'">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
        </svg>
      </template>
      <template v-else-if="isTool">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        </svg>
      </template>
      <template v-else>
        <span class="bot-icon" v-html="agentIcon"></span>
      </template>
    </div>

    <div class="content">
      <div class="meta">
        <span class="who">{{ who }}</span>
        <span class="time font-mono">{{ clock }}</span>
        <span v-if="message.role !== 'user' && !isTool" class="badge">
          <template v-if="message.status === 'streaming'">生成中</template>
          <template v-else-if="message.status === 'aborted'">已停止</template>
          <template v-else-if="message.status === 'error'">失败</template>
          <template v-else-if="durationText">{{ durationText }}</template>
        </span>
        <span v-if="message.model && message.role !== 'user'" class="model font-mono">{{ message.model }}</span>
      </div>

      <div class="card">
        <!-- 思考过程 -->
        <ThinkingPanel
          v-if="message.role !== 'user' && !isTool"
          :reasoning="message.reasoning"
          :duration-ms="message.durationMs"
          :streaming="isStreaming && !message.content"
        />

        <!-- 模型自主调用的 MCP 工具 -->
        <div v-if="callItems.length" class="calls">
          <p class="calls-title">MCP 工具调用（{{ callItems.length }}）</p>
          <div
            v-for="(c, i) in callItems"
            :key="(c.id || '') + i"
            class="call"
            :class="{ fail: c.ok === false && !c.pending }"
          >
            <p class="tool-line">
              <span class="call-state">{{ c.pending ? '调用中' : c.ok ? '成功' : '失败' }}</span>
              <span>{{ c.serverName || 'MCP' }}</span>
              <code>{{ c.name }}</code>
              <span v-if="c.elapsed">· {{ c.elapsed }}ms</span>
            </p>
            <p v-if="formatArgs(c.args)" class="tool-args">入参：{{ formatArgs(c.args) }}</p>
            <pre v-if="c.text" class="tool-out">{{ c.text }}</pre>
          </div>
        </div>

        <!-- 正文 -->
        <div v-if="isTool" class="tool-box">
          <p class="tool-line">
            <span>{{ message.tool?.serverName || 'MCP' }}</span>
            <code>{{ message.tool?.toolName || '' }}</code>
            <span v-if="message.tool?.elapsed">· {{ message.tool.elapsed }}ms</span>
          </p>
          <p v-if="toolArgText" class="tool-args">入参：{{ toolArgText }}</p>
          <pre class="tool-out">{{ message.content }}</pre>
        </div>
        <MarkdownView
          v-else-if="message.role !== 'user'"
          :content="message.content"
          :streaming="isStreaming"
          @image-click="(it) => emit('image-click', [it], 0)"
        />
        <p v-else class="user-text">{{ message.content }}</p>

        <!-- 图片 -->
        <div v-if="images.length" class="imgs" :class="images.length === 1 ? 'single' : 'grid'">
          <button
            v-for="(img, i) in images"
            :key="(img.url || '') + i"
            class="img-cell"
            type="button"
            :title="img.name || '点击查看大图'"
            @click="emit('image-click', images, i)"
          >
            <img :src="img.url" :alt="img.name || '图片'" @error="onImgError" />
            <span class="img-mask">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.65" y2="16.65" /><line x1="11" y1="8" x2="11" y2="14" /><line x1="8" y1="11" x2="14" y2="11" />
              </svg>
            </span>
          </button>
        </div>

        <!-- 错误 -->
        <p v-if="message.status === 'error'" class="err">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {{ message.error || '生成失败' }}
        </p>
      </div>

      <!-- 操作条 -->
      <div v-if="!isStreaming" class="acts">
        <button class="act" type="button" title="复制正文" @click="emit('copy', message)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
            <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          复制
        </button>
        <button
          v-if="message.role !== 'user' && !isTool"
          class="act"
          type="button"
          title="导出本条回复为 Word（.docx）"
          @click="emit('export-word', message)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          下载
        </button>
        <button
          v-if="message.role !== 'user' && !isTool && isLast"
          class="act"
          type="button"
          title="重新生成回答"
          @click="emit('regenerate')"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 12a9 9 0 1 0 3-6.7" /><polyline points="3 4 3 9 8 9" />
          </svg>
          重试
        </button>
        <button
          v-if="message.role !== 'user' && !isTool && message.status === 'aborted'"
          class="act warn"
          type="button"
          @click="emit('regenerate')"
        >继续生成</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import MarkdownView from './MarkdownView.vue'
import ThinkingPanel from './ThinkingPanel.vue'
import { PLACEHOLDER_IMG } from '@/utils/excel'

const props = defineProps({
  message: { type: Object, required: true },
  agentName: { type: String, default: '' },
  agentIcon: { type: String, default: '' },
  isLast: { type: Boolean, default: false }
})
const emit = defineEmits(['copy', 'export-word', 'regenerate', 'image-click'])

const images = computed(() => (Array.isArray(props.message.images) ? props.message.images.filter((i) => i?.url) : []))
const isStreaming = computed(() => props.message.status === 'streaming')
const isTool = computed(() => props.message.role === 'tool')
const who = computed(() => {
  if (props.message.role === 'user') return '我'
  if (isTool.value) return `MCP 工具 · ${props.message.tool?.toolName || '结果'}`
  return props.agentName || '助手'
})
function formatArgs(args) {
  if (!args || typeof args !== 'object') return ''
  const keys = Object.keys(args)
  if (!keys.length) return '无入参'
  return keys.map((k) => `${k}=${JSON.stringify(args[k])}`).join('，')
}
const toolArgText = computed(() => formatArgs(props.message.tool?.args))
/** 模型自主发起的 function-calling 记录（P4b） */
const callItems = computed(() =>
  Array.isArray(props.message.toolCalls) ? props.message.toolCalls.filter((c) => c && c.name) : []
)
const clock = computed(() => {
  const ts = Number(props.message.createdAt)
  if (!ts) return ''
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  })
})
const durationText = computed(() => {
  const ms = Number(props.message.durationMs)
  if (!Number.isFinite(ms) || ms <= 0) return ''
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

function onImgError(e) {
  if (e.target.src !== PLACEHOLDER_IMG) e.target.src = PLACEHOLDER_IMG
}
</script>

<style scoped>
.bubble { display: flex; gap: 12px; align-items: flex-start; animation: bubble-in 0.28s ease; }
@keyframes bubble-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.bubble.tool {
  max-width: 820px; padding: 14px 16px;
  background: var(--card-bg); border: 1px solid rgba(0, 212, 255, 0.22);
  border-radius: 4px 14px 14px 14px;
}

.bubble.user { flex-direction: row-reverse; }

.avatar {
  flex-shrink: 0; width: 34px; height: 34px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0, 212, 255, 0.12); border: 1px solid rgba(0, 212, 255, 0.28); color: var(--primary);
}
.bubble.user .avatar { background: rgba(255, 107, 53, 0.12); border-color: rgba(255, 107, 53, 0.3); color: var(--accent); }
.bot-icon { display: flex; }
.bot-icon :deep(svg) { width: 18px; height: 18px; }

.content { min-width: 0; max-width: min(860px, 88%); display: flex; flex-direction: column; }
.bubble.user .content { align-items: flex-end; }

.meta { display: flex; align-items: center; gap: 9px; margin-bottom: 5px; font-size: 11.5px; color: var(--text-muted); }
.who { color: var(--text-secondary); font-weight: 600; }
.badge {
  padding: 1px 7px; border-radius: 999px; font-size: 11px;
  background: rgba(0, 255, 136, 0.1); border: 1px solid rgba(0, 255, 136, 0.25); color: var(--secondary);
}
.bubble.is-error .badge { background: rgba(255, 71, 87, 0.12); border-color: rgba(255, 71, 87, 0.4); color: #FF4757; }
.model { font-size: 10.5px; opacity: 0.75; }

.card {
  padding: 12px 15px; border-radius: 12px;
  background: var(--card-bg); border: 1px solid rgba(0, 212, 255, 0.16);
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
}
.bubble.user .card {
  background: rgba(255, 107, 53, 0.1);
  border-color: rgba(255, 107, 53, 0.28);
}
.bubble.is-error .card { border-color: rgba(255, 71, 87, 0.4); }
.user-text { margin: 0; white-space: pre-wrap; word-break: break-word; font-size: 14.5px; line-height: 1.75; color: var(--text-primary); }

.tool-box {
  border: 1px solid var(--border-glow); border-radius: 10px;
  background: rgba(0, 212, 255, 0.05); padding: 9px 11px;
}
.tool-line {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0;
  font-size: 12px; color: var(--text-muted);
}
.tool-line code { padding: 1px 6px; border-radius: 5px; background: rgba(0, 212, 255, 0.12); color: var(--primary); font-size: 12px; }
.tool-args { margin: 6px 0 0; font-size: 12px; color: var(--text-muted); word-break: break-all; }
.tool-out {
  margin: 6px 0 0; max-height: 320px; overflow: auto;
  white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.65;
  color: var(--text-secondary);
}

.calls {
  margin-bottom: 10px; padding: 9px 11px;
  border: 1px dashed var(--border-glow); border-radius: 10px;
  background: rgba(108, 92, 231, 0.07);
}
.calls-title { margin: 0 0 4px; font-size: 12px; color: var(--secondary); letter-spacing: 0.5px; }
.call + .call { margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(0, 212, 255, 0.12); }
.call.fail .tool-line code { background: rgba(255, 71, 87, 0.14); color: var(--error); }
.call-state {
  padding: 1px 6px; border-radius: 5px; font-size: 11px;
  background: rgba(0, 212, 255, 0.14); color: var(--primary);
}
.call.fail .call-state { background: rgba(255, 71, 87, 0.16); color: var(--error); }

.err {
  display: flex; align-items: flex-start; gap: 6px; margin: 10px 0 0;
  font-size: 12.5px; color: #FF4757; word-break: break-all;
}
.err svg { flex-shrink: 0; margin-top: 2px; }

.imgs { margin-top: 10px; }
.imgs.single { display: block; }
.imgs.single .img-cell { max-width: 320px; }
.imgs.grid { display: grid; grid-template-columns: repeat(3, 96px); gap: 8px; }
.img-cell {
  position: relative; display: block; padding: 0; cursor: zoom-in;
  border-radius: 10px; overflow: hidden; border: 1px solid rgba(0, 212, 255, 0.22);
  background: rgba(4, 8, 18, 0.6);
}
.img-cell img { display: block; width: 100%; height: 100%; object-fit: cover; }
.imgs.single .img-cell img { max-height: 300px; object-fit: contain; }
.img-mask {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 14, 0.55); color: var(--primary); opacity: 0; transition: opacity 0.2s;
}
.img-cell:hover .img-mask { opacity: 1; }

.acts { display: flex; gap: 6px; margin-top: 6px; }
.bubble.user .acts { justify-content: flex-end; }
.act {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 10px; border-radius: 7px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.16);
  color: var(--text-muted); font-size: 11.8px; font-family: inherit; transition: all 0.2s;
}
.act:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.4); background: rgba(0, 212, 255, 0.08); }
.act.warn { color: var(--accent); border-color: rgba(255, 107, 53, 0.3); }
.act.warn:hover { background: rgba(255, 107, 53, 0.1); border-color: var(--accent); }
</style>
