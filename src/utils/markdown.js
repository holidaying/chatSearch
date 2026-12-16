/**
 * Markdown 渲染工具 —— 供聊天助手 / 智能体 / 报告页共用
 *
 * 设计要点：
 * 1. marked 解析 → DOMPurify 消毒，聊天内容属于不可信输入，严禁裸 v-html
 * 2. highlight.js 按需注册语言子集，不引全量（~1MB）
 * 3. 高亮与代码块增强走「解析后处理 DOM」，不依赖 marked 的 renderer 私有 API
 *    （marked v12+ 移除了 highlight 选项，v15+ renderer 改为 Token 入参，
 *     自定义 renderer 在不同版本间不稳定，故在 DOM 层增强）
 * 4. 渲染结果按原文做 LRU 缓存，避免切换会话时重复解析
 */
import { Marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'

import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import go from 'highlight.js/lib/languages/go'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import shell from 'highlight.js/lib/languages/shell'
import sql from 'highlight.js/lib/languages/sql'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import markdown from 'highlight.js/lib/languages/markdown'
import ini from 'highlight.js/lib/languages/ini'
import plaintext from 'highlight.js/lib/languages/plaintext'

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('js', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('ts', typescript)
hljs.registerLanguage('python', python)
hljs.registerLanguage('py', python)
hljs.registerLanguage('java', java)
hljs.registerLanguage('go', go)
hljs.registerLanguage('json', json)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('sh', shell)
hljs.registerLanguage('shell', shell)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('html', xml)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('yml', yaml)
hljs.registerLanguage('markdown', markdown)
hljs.registerLanguage('md', markdown)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('toml', ini)
hljs.registerLanguage('text', plaintext)
hljs.registerLanguage('plaintext', plaintext)

// breaks: 聊天里单个换行应当换行，这是与文档写作最大的差异
const marked = new Marked({ gfm: true, breaks: true, headerIds: false, mangle: false })

/**
 * ==高亮== → <mark>（marked 不支持该语法，解析前预处理）。
 * 按「围栏代码 / 行内代码」切分，只改写正文部分，避免破坏代码内容。
 */
function highlightToMark(src) {
  const parts = String(src || '').split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
  return parts
    .map((p, i) => (i % 2 === 1 ? p : p.replace(/==([^=\n]{1,200}?)==/g, '<mark>$1</mark>')))
    .join('')
}

/** 语言别名 → 展示名 */
const LANG_LABELS = {
  js: 'JavaScript', javascript: 'JavaScript',
  ts: 'TypeScript', typescript: 'TypeScript',
  py: 'Python', python: 'Python',
  java: 'Java', go: 'Go', json: 'JSON',
  bash: 'Bash', sh: 'Shell', shell: 'Shell',
  sql: 'SQL', html: 'HTML', xml: 'XML',
  yaml: 'YAML', yml: 'YAML',
  markdown: 'Markdown', md: 'Markdown',
  ini: 'INI', toml: 'TOML', text: 'Text', plaintext: 'Text'
}

let purifyConfigured = false

/** DOMPurify 全局钩子：外链强制 noopener，禁用残余危险属性 */
function ensurePurifyHooks() {
  if (purifyConfigured) return
  purifyConfigured = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
    if (node.tagName === 'IMG') {
      node.setAttribute('loading', 'lazy')
    }
  })
}

// ============ 渲染缓存（LRU）============
const CACHE_LIMIT = 60
const renderCache = new Map()

function cacheGet(key) {
  if (!renderCache.has(key)) return null
  const val = renderCache.get(key)
  // 命中后移到队尾，保持最近使用
  renderCache.delete(key)
  renderCache.set(key, val)
  return val
}

function cacheSet(key, val) {
  if (renderCache.size >= CACHE_LIMIT) {
    const oldest = renderCache.keys().next().value
    renderCache.delete(oldest)
  }
  renderCache.set(key, val)
}

/**
 * Markdown → 已消毒的安全 HTML 字符串
 * @param {string} src 原始 markdown
 * @returns {string} 可直接用于 v-html 的 HTML
 */
export function renderMarkdown(src) {
  const raw = String(src ?? '')
  if (!raw.trim()) return ''
  const hit = cacheGet(raw)
  if (hit) return hit

  ensurePurifyHooks()
  let html = ''
  try {
    html = marked.parse(highlightToMark(raw))
  } catch (e) {
    console.warn('[markdown] 解析失败，降级为纯文本:', e)
    html = escapeHtml(raw).replace(/\n/g, '<br>')
  }
  const safe = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel', 'loading'],
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['style', 'srcset', 'formaction']
  })
  cacheSet(raw, safe)
  return safe
}

/** 渲染字符串中的 ``` 围栏代码为高亮 HTML（无 DOM 场景，如导出预览） */
export function highlightString(code, lang) {
  const text = String(code ?? '')
  const key = (lang || '').toLowerCase()
  try {
    if (key && hljs.getLanguage(key)) {
      return hljs.highlight(text, { language: key }).value
    }
    return hljs.highlightAuto(text).value
  } catch (e) {
    return escapeHtml(text)
  }
}

/**
 * 增强已挂载容器内的代码块：语法高亮 + 语言标签 + 复制按钮
 * 必须在 nextTick / onMounted 之后对真实 DOM 调用
 * @param {HTMLElement} root MarkdownView 的容器元素
 */
export function enhanceCodeBlocks(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0
  const pres = root.querySelectorAll('pre')
  let count = 0
  pres.forEach((pre) => {
    if (pre.dataset.mdEnhanced === '1') return
    const code = pre.querySelector('code')
    if (!code) return
    pre.dataset.mdEnhanced = '1'
    count += 1

    const lang = extractLang(code)
    try {
      hljs.highlightElement(code)
    } catch (e) {
      console.warn('[markdown] 高亮失败:', e)
    }

    const wrap = document.createElement('div')
    wrap.className = 'md-code'
    const head = document.createElement('div')
    head.className = 'md-code-head'
    const label = document.createElement('span')
    label.className = 'md-code-lang'
    label.textContent = LANG_LABELS[lang] || (lang ? lang.toUpperCase() : 'CODE')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'md-code-copy'
    btn.textContent = '复制'
    btn.dataset.role = 'copy-code'
    head.appendChild(label)
    head.appendChild(btn)
    pre.parentNode.insertBefore(wrap, pre)
    wrap.appendChild(head)
    wrap.appendChild(pre)
    if (lang) wrap.dataset.lang = lang
  })
  return count
}

/**
 * 处理代码块复制点击（在 MarkdownView 上做事件委托时调用）
 * @returns {boolean} 是否命中了复制按钮
 */
export async function handleCodeCopy(event) {
  const btn = event.target?.closest?.('.md-code-copy')
  if (!btn) return false
  const block = btn.closest('.md-code')
  const code = block?.querySelector('pre code') || block?.querySelector('pre')
  const text = code ? code.textContent : ''
  const ok = await copyText(text)
  btn.textContent = ok ? '已复制' : '复制失败'
  btn.classList.toggle('is-done', ok)
  setTimeout(() => {
    btn.textContent = '复制'
    btn.classList.remove('is-done')
  }, 1600)
  return true
}

/** 剪贴板写入，带 execCommand 回落（内网 http 环境无 clipboard API） */
export async function copyText(text) {
  const val = String(text ?? '')
  if (!val) return false
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(val)
      return true
    }
  } catch (e) {
    // 继续走回落方案
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = val
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (e) {
    console.warn('[markdown] 复制失败:', e)
    return false
  }
}

// ============ 导出为 Markdown 文本 ============

const ROLE_LABELS = { user: '我', assistant: '助手', system: '系统' }

/**
 * 把整个会话拼装成 Markdown 文档（用于 .md 下载）
 * @param {{title?:string, model?:string, createdAt?:number, agentId?:string}} session
 * @param {Array} messages
 * @param {{agentName?:string, includeReasoning?:boolean}} options
 */
export function buildSessionMarkdown(session, messages, options = {}) {
  const { agentName = '', includeReasoning = true } = options
  const list = Array.isArray(messages) ? messages : []
  const title = session?.title || '未命名会话'
  const lines = []

  lines.push(`# ${title}`)
  lines.push('')
  lines.push(`- 导出时间：${formatExportTime(Date.now())}`)
  if (session?.createdAt) lines.push(`- 创建时间：${formatExportTime(session.createdAt)}`)
  if (agentName) lines.push(`- 智能体：${agentName}`)
  if (session?.model) lines.push(`- 模型：${session.model}`)
  lines.push(`- 消息数：${list.length}`)
  lines.push('')
  lines.push('---')
  lines.push('')

  list.forEach((m) => {
    if (m.role === 'system') {
      lines.push(`> **[系统指令]** ${inline(m.content)}`)
      lines.push('')
      return
    }
    const who = m.role === 'user' ? '我' : (agentName || '助手')
    lines.push(`## ${who} · ${formatExportTime(m.createdAt)}`)
    lines.push('')
    if (includeReasoning && m.reasoning) {
      lines.push('<details><summary>思考过程</summary>')
      lines.push('')
      String(m.reasoning).split('\n').forEach((l) => lines.push(`> ${l}`))
      lines.push('')
      lines.push('</details>')
      lines.push('')
    }
    if (m.content) lines.push(String(m.content))
    if (Array.isArray(m.images) && m.images.length) {
      lines.push('')
      m.images.forEach((img, i) => {
        lines.push(`![${img.name || `图片${i + 1}`}](${img.url})`)
      })
    }
    if (m.status === 'aborted') {
      lines.push('')
      lines.push('*(本条回复被手动停止)*')
    }
    if (m.status === 'error') {
      lines.push('')
      lines.push(`*(生成失败：${m.error || '未知错误'})*`)
    }
    lines.push('')
  })

  return lines.join('\n')
}

/** 会话消息 → 表格行（用于 xlsx / csv 导出） */
export function messagesToRows(messages) {
  return (Array.isArray(messages) ? messages : []).map((m) => ({
    time: formatExportTime(m.createdAt),
    role: ROLE_LABELS[m.role] || m.role,
    content: stripInline(String(m.content || '')),
    reasoning: m.reasoning ? stripInline(String(m.reasoning)) : '',
    images: Array.isArray(m.images) ? m.images.length : 0,
    status: statusLabel(m.status),
    duration: m.durationMs ? (m.durationMs / 1000).toFixed(1) + 's' : ''
  }))
}

export const MESSAGE_EXPORT_COLUMNS = [
  { key: 'time', title: '时间', width: 20 },
  { key: 'role', title: '角色', width: 10 },
  { key: 'content', title: '内容', width: 70 },
  { key: 'reasoning', title: '思考过程', width: 50 },
  { key: 'images', title: '图片数', width: 8 },
  { key: 'status', title: '状态', width: 10 },
  { key: 'duration', title: '耗时', width: 8 }
]

/** 单条消息导出为纯文本 */
export function buildMessageText(message, options = {}) {
  const { agentName = '' } = options
  const m = message || {}
  const parts = []
  if (m.reasoning) parts.push(`【思考过程】\n${m.reasoning}\n`)
  if (m.content) parts.push(String(m.content))
  const who = m.role === 'user' ? '我' : (agentName || '助手')
  parts.push(`\n—— ${who} · ${formatExportTime(m.createdAt)}`)
  return parts.join('\n')
}

/** 触发浏览器下载 */
export function downloadBlob(content, fileName, mime = 'text/markdown;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 文件名清洗：去掉 Windows/Linux 均非法的字符 */
export function safeFileName(name, fallback = '会话记录') {
  const s = String(name || '').replace(/[\\/:*?"<>|\r\n]/g, '_').trim()
  return (s || fallback).slice(0, 80)
}

// ============ 内部工具 ============

function extractLang(codeEl) {
  const cls = String(codeEl.className || '')
  const hit = cls.match(/(?:^|\s)language-([\w+#-]+)/)
  return hit ? hit[1].toLowerCase() : ''
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 导出到表格时抹掉 markdown 记号，保持单元格可读 */
function stripInline(s) {
  return s
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/^```[^\n]*\n?/, '').replace(/```$/, ''))
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/\*([^*]*)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    .trim()
}

/** 多行内容压成单行引用 */
function inline(s) {
  return String(s || '').replace(/\s+/g, ' ').trim()
}

function statusLabel(st) {
  return { done: '完成', aborted: '已停止', error: '失败', streaming: '生成中', pending: '等待' }[st] || st || ''
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function formatExportTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export { hljs }
