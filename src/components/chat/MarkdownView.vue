<template>
  <div class="markdown" :class="{ 'is-streaming': streaming }">
    <!-- 流式期间：纯文本 + 光标，不跑 markdown，避免逐 token 重解析 -->
    <pre v-if="streaming" class="md-plain">{{ content || '…' }}<span class="caret"></span></pre>
    <!-- 终态：一次性渲染净化后的 HTML -->
    <div v-else ref="host" class="md-body" @click="onClick"></div>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { renderMarkdown, enhanceCodeBlocks, handleCodeCopy, copyText } from '@/utils/markdown'
import { PLACEHOLDER_IMG } from '@/utils/excel'

const props = defineProps({
  content: { type: String, default: '' },
  streaming: { type: Boolean, default: false }
})
const emit = defineEmits(['image-click'])

const host = ref(null)
let lastHtml = ''

async function paint() {
  if (props.streaming) return
  const html = renderMarkdown(props.content)
  if (!host.value) return
  if (html !== lastHtml) {
    host.value.innerHTML = html
    lastHtml = html
  }
  host.value.querySelectorAll('img').forEach((img) => {
    img.addEventListener('error', () => { img.src = PLACEHOLDER_IMG }, { once: true })
  })
  enhanceCodeBlocks(host.value)
}

function onClick(e) {
  const copyBtn = e.target.closest?.('.md-code-copy')
  if (copyBtn) {
    e.preventDefault()
    handleCodeCopy(e)
    return
  }
  const img = e.target.closest?.('img')
  if (img) {
    emit('image-click', { url: img.getAttribute('src') || '', name: img.getAttribute('alt') || '图片' })
    return
  }
  const link = e.target.closest?.('a')
  if (link) e.stopPropagation()
}

/** 供父组件调用：复制整条消息正文 */
function copySelf() {
  return copyText(props.content)
}

defineExpose({ copySelf })

watch(() => [props.content, props.streaming], paint, { flush: 'post' })
onMounted(() => nextTick(paint))
</script>

<style scoped>
.markdown { font-size: 14.5px; line-height: 1.78; color: var(--text-primary); word-break: break-word; }
.md-plain {
  margin: 0; white-space: pre-wrap; word-break: break-word;
  font-family: inherit; font-size: 14.5px; line-height: 1.78; color: var(--text-primary);
}
.caret {
  display: inline-block; width: 2px; height: 1.05em; margin-left: 2px;
  background: var(--primary); vertical-align: text-bottom;
  animation: md-blink 1s steps(1) infinite;
}
@keyframes md-blink { 50% { opacity: 0; } }
</style>

<style>
/* 非 scoped：作用于 v-html 注入的节点，配色全部映射到项目令牌 */
.md-body > :first-child { margin-top: 0; }
.md-body > :last-child { margin-bottom: 0; }
.md-body p { margin: 0 0 10px; }
.md-body h1, .md-body h2, .md-body h3, .md-body h4 {
  margin: 18px 0 10px; font-weight: 700; color: var(--text-primary); line-height: 1.4;
}
.md-body h1 { font-size: 20px; padding-bottom: 6px; border-bottom: 1px solid var(--tint-border); }
.md-body h2 { font-size: 17px; padding-left: 9px; border-left: 3px solid var(--primary); }
.md-body h3 { font-size: 15.5px; }
.md-body h4 { font-size: 14.5px; color: var(--text-secondary); }
.md-body ul, .md-body ol { margin: 0 0 10px; padding-left: 22px; }
.md-body li { margin: 4px 0; }
.md-body li::marker { color: var(--primary); }
.md-body a { color: var(--primary); text-decoration: none; border-bottom: 1px dashed rgba(0, 212, 255, 0.4); }
.md-body a:hover { color: var(--secondary); border-bottom-color: var(--secondary); }
.md-body strong { color: var(--primary); font-weight: 700; }
.md-body em { color: var(--text-secondary); }
/* ==高亮== → mark：核心数据强调（暗色/亮色主题都走琥珀色警示调） */
.md-body mark {
  padding: 0 4px; border-radius: 4px; font-weight: 600;
  color: var(--warning, #FFA502); background: rgba(255, 165, 2, 0.16);
}
.md-body hr { border: 0; border-top: 1px solid var(--tint-border); margin: 16px 0; }
.md-body img {
  max-width: 100%; border-radius: 10px; margin: 8px 0; cursor: zoom-in;
  border: 1px solid var(--tint-border);
}
.md-body blockquote {
  margin: 10px 0; padding: 8px 14px;
  background: var(--hover-bg);
  border-left: 3px solid var(--secondary);
  border-radius: 0 8px 8px 0; color: var(--text-secondary);
}
.md-body blockquote p { margin: 0 0 6px; }
.md-body blockquote p:last-child { margin: 0; }
.md-body code {
  font-family: 'JetBrains Mono', Consolas, Monaco, monospace; font-size: 12.8px;
  padding: 2px 6px; border-radius: 5px;
  background: rgba(0, 212, 255, 0.1); color: var(--primary);
  border: 1px solid var(--tint-border);
}
.md-body table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 13.5px; display: block; overflow-x: auto; }
.md-body th, .md-body td { border: 1px solid var(--tint-border); padding: 8px 12px; text-align: left; }
.md-body th { background: rgba(0, 212, 255, 0.1); color: var(--primary); font-weight: 600; }
.md-body tbody tr:nth-child(even) { background: rgba(255, 255, 255, 0.02); }

/* 代码块（enhanceCodeBlocks 注入的结构） */
.md-body .md-code {
  margin: 12px 0; border-radius: 10px; overflow: hidden;
  background: var(--code-bg); border: 1px solid var(--tint-border);
}
.md-body .md-code-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 6px 12px; background: var(--hover-bg);
  border-bottom: 1px solid var(--tint-border);
}
.md-body .md-code-lang {
  font-family: 'JetBrains Mono', Consolas, monospace; font-size: 11px;
  letter-spacing: 1px; text-transform: uppercase; color: var(--text-muted);
}
.md-body .md-code-copy {
  font-size: 11.5px; padding: 3px 10px; border-radius: 6px; cursor: pointer;
  background: transparent; color: var(--text-secondary);
  border: 1px solid var(--tint-border); transition: all 0.2s; font-family: inherit;
}
.md-body .md-code-copy:hover { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.1); }
.md-body .md-code-copy.done { color: var(--secondary); border-color: rgba(0, 255, 136, 0.4); }
.md-body .md-code pre { margin: 0; padding: 12px 14px; overflow-x: auto; }
.md-body .md-code code {
  padding: 0; border: 0; background: none; color: #D6E6F7;
  font-size: 12.8px; line-height: 1.65; white-space: pre;
}

/* highlight.js 深色映射（不使用 hljs 默认亮色主题） */
.md-body .hljs-keyword, .md-body .hljs-selector-tag, .md-body .hljs-built_in { color: var(--primary); }
.md-body .hljs-string, .md-body .hljs-regexp, .md-body .hljs-addition { color: var(--secondary); }
.md-body .hljs-number, .md-body .hljs-literal, .md-body .hljs-symbol, .md-body .hljs-deletion { color: var(--accent); }
.md-body .hljs-comment, .md-body .hljs-quote, .md-body .hljs-meta { color: var(--text-muted); font-style: italic; }
.md-body .hljs-title, .md-body .hljs-title.function_, .md-body .hljs-title.class_ { color: #7FD8FF; font-weight: 600; }
.md-body .hljs-attr, .md-body .hljs-attribute, .md-body .hljs-variable, .md-body .hljs-template-variable { color: #FFD166; }
.md-body .hljs-type, .md-body .hljs-class .hljs-title { color: #B388FF; }
.md-body .hljs-name, .md-body .hljs-selector-id, .md-body .hljs-selector-class { color: var(--primary); }
.md-body .hljs-deletion { background: rgba(255, 71, 87, 0.12); }
.md-body .hljs-addition { background: rgba(0, 255, 136, 0.1); }
</style>
