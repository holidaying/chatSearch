/**
 * 模型调用适配层 —— OpenAI 兼容（经 agent-server 网关转发）/ Anthropic（浏览器直连）双通道
 *
 * 与 api/chat.js 的分工：
 *   api/chat.js   → 会话/消息/模型配置等自有后端数据接口
 *   api/provider.js → 对话补全调用：
 *       openai 兼容协议（千问/DeepSeek/智谱/MiniMax…）统一走 agent-server 网关
 *       POST /agent-api/chat/completions（body 传 modelId，服务端按已保存配置解析
 *       baseUrl/apiKey，apiKey 不回传浏览器，彻底规避 CORS 与密钥暴露问题）；
 *       anthropic 协议暂未接入网关，仍浏览器直连。
 *
 * 统一返回包，任何异常都不 throw：
 *   { ok, content, reasoning, images, toolCalls, aborted, error, elapsed, url, provider }
 */
import { PROVIDERS, ANTHROPIC_VERSION, completionUrl, parseHeaders, isDifyProvider } from '@/utils/modelStore'
import { DEFAULT_API_ROOT, authHeaders } from './chat'
import { callDifyChat } from './dify'

// ============ 消息转换 ============

const imageDataUrl = (url) => /^data:image\//i.test(String(url || ''))

function splitDataUrl(url) {
  const m = /^data:([^;,]+)(?:;base64)?,(.*)$/is.exec(String(url || ''))
  return m ? { mediaType: m[1], data: m[2] } : { mediaType: 'image/png', data: '' }
}

/** {role,content,images[]} → OpenAI messages */
function toOpenAIMessages(list) {
  const out = []
  let system = ''
  for (const m of list || []) {
    if (!m || !m.role) continue
    const imgs = (m.images || []).filter((it) => it?.url)
    if (m.role === 'system') {
      system += `${system ? '\n' : ''}${m.content || ''}`
      continue
    }
    // function-calling 回环：assistant 带 tool_calls、tool 带 tool_call_id，必须原样保留，
    // 否则模型看不到自己调用过什么工具，第二轮会重复调用。
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      out.push({ role: 'assistant', content: String(m.content || ''), tool_calls: m.tool_calls })
      continue
    }
    if (m.role === 'tool') {
      if (m.tool_call_id) {
        out.push({ role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content || '') })
        continue
      }
      // 手动插入的工具结果（无 call id）：折叠成 user 轮次，模型同样能读到
      out.push({ role: 'user', content: `[工具 ${m.toolName || ''} 返回]\n${String(m.content || '')}` })
      continue
    }
    const role = m.role === 'assistant' ? 'assistant' : 'user'
    if (!imgs.length) {
      out.push({ role, content: String(m.content || '') })
      continue
    }
    const parts = []
    if (m.content) parts.push({ type: 'text', text: String(m.content) })
    imgs.forEach((it) => parts.push({ type: 'image_url', image_url: { url: it.url } }))
    out.push({ role, content: parts })
  }
  return { messages: out, system }
}

/** {role,content,images[]} → Anthropic messages（system 提升为顶层字段） */
function toAnthropicMessages(list) {
  const out = []
  let system = ''
  for (const m of list || []) {
    if (!m || !m.role) continue
    const imgs = (m.images || []).filter((it) => it?.url)
    if (m.role === 'system') {
      system += `${system ? '\n' : ''}${m.content || ''}`
      continue
    }
    const role = m.role === 'assistant' ? 'assistant' : 'user'
    if (!imgs.length) {
      // Anthropic 不允许 assistant 消息为空
      if (role === 'assistant' && !m.content) continue
      out.push({ role, content: String(m.content || '') })
      continue
    }
    const parts = []
    if (m.content) parts.push({ type: 'text', text: String(m.content) })
    imgs.forEach((it) => {
      if (imageDataUrl(it.url)) {
        const { mediaType, data } = splitDataUrl(it.url)
        parts.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data } })
      } else {
        parts.push({ type: 'image', source: { type: 'url', url: it.url } })
      }
    })
    out.push({ role, content: parts })
  }
  return { messages: out, system }
}

// ============ 请求构造 ============

function buildRequest(cfg, { messages, thinking, stream, tools }) {
  // 白名单校验：Dify 协议由 callProvider 提前委派 api/dify.js，不应走到这里
  const provider = PROVIDERS[cfg.provider] ? cfg.provider : 'openai'
  const maxTokens = Number(cfg.maxTokens) > 0 ? Number(cfg.maxTokens) : 2048
  const temperature = Number.isFinite(Number(cfg.temperature)) ? Number(cfg.temperature) : 0.7
  const headers = {
    'Content-Type': 'application/json',
    ...(provider === 'anthropic'
      ? {
          'x-api-key': cfg.apiKey || '',
          'anthropic-version': ANTHROPIC_VERSION,
          // 官方要求：浏览器直连必须显式带此头，否则返回 403
          'anthropic-dangerous-direct-browser-access': 'true'
        }
      : { Authorization: `Bearer ${cfg.apiKey || ''}` }),
    ...parseHeaders(cfg.headers)
  }

  let body
  if (provider === 'anthropic') {
    const { messages: msgs, system } = toAnthropicMessages(messages)
    body = { model: cfg.model, messages: msgs, max_tokens: maxTokens, stream }
    if (system) body.system = system
    const wantThink = !!cfg.thinking && thinking
    if (wantThink) {
      // thinking 模式下 Anthropic 强制 temperature=1，且 budget < max_tokens
      body.thinking = { type: 'enabled', budget_tokens: Math.min(1024, Math.max(1, maxTokens - 1)) }
      body.temperature = 1
    } else {
      body.temperature = temperature
    }
  } else {
    const { messages: msgs, system } = toOpenAIMessages(messages)
    // Chat Completions 协议里 system 不是顶层字段，而是 messages 的第一条；
    // 丢了它智能体提示词就完全不会发出，必须放回队首。
    if (system) msgs.unshift({ role: 'system', content: system })
    body = { model: cfg.model, messages: msgs, stream, temperature, max_tokens: maxTokens }
    // MCP function-calling：只在 OpenAI 兼容分支下发（Anthropic 的 tools 结构不同，本期不支持）
    if (Array.isArray(tools) && tools.length) {
      body.tools = tools
      body.tool_choice = 'auto'
    }
    // 思考链由模型自身决定（如 deepseek-reasoner），不额外传私有参数以免被严格网关拒绝
  }
  return { url: completionUrl(cfg), headers, body, provider }
}

// ============ 流式解析 ============

/**
 * SSE 帧解析。
 * 回调签名 onPayload(obj, event)：event 取自帧内 `event:` 行，
 * 无 event 行时回落载荷自身的 type 字段（OpenAI 帧为空串，Anthropic 帧为 content_block_delta 等）。
 * Dify 的事件类型（message / workflow_finished / error …）必须靠 event 区分，故此处一并解析。
 */
export async function readSse(resp, onPayload) {
  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buf = ''
  let got = false
  const flush = (text) => {
    let event = ''
    for (const line of text.split('\n')) {
      const l = line.trim()
      if (!l) continue
      if (l.startsWith('event:')) { event = l.slice(6).trim(); continue }
      if (!l.startsWith('data:')) continue
      const payload = l.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      let obj = null
      try { obj = JSON.parse(payload) } catch (e) { continue }
      if (!obj) continue
      // Dify 心跳帧，忽略
      if (event === 'ping' || obj.event === 'ping') continue
      got = true
      onPayload(obj, event || String(obj.type || obj.event || ''))
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      flush(buf.slice(0, i))
      buf = buf.slice(i + 2)
    }
  }
  if (buf.trim()) flush(buf)
  return got
}

/** OpenAI 增量帧 → 累加 */
function applyOpenAIDelta(obj, acc) {
  const choice = obj?.choices?.[0]
  if (!choice) return
  const delta = choice.delta || choice.message || {}
  if (delta.reasoning_content) acc.reasoning += delta.reasoning_content
  else if (delta.reasoning) acc.reasoning += delta.reasoning
  if (delta.content) acc.content += delta.content
  if (Array.isArray(delta.tool_calls)) applyToolCallDelta(delta.tool_calls, acc)
}

/**
 * tool_calls 增量分片拼接。
 * 网关按 index 分槽下发，name 通常只出现一次，arguments 会被切成多段，必须逐段追加；
 * 有些实现不带 index，则按出现顺序占位。
 */
function applyToolCallDelta(list, acc) {
  acc.toolCalls = acc.toolCalls || []
  for (const tc of list) {
    if (!tc || typeof tc !== 'object') continue
    const idx = Number.isFinite(Number(tc.index)) ? Number(tc.index) : acc.toolCalls.length
    let slot = acc.toolCalls[idx]
    if (!slot) {
      slot = { id: '', type: 'function', function: { name: '', arguments: '' } }
      acc.toolCalls[idx] = slot
    }
    if (tc.id) slot.id = tc.id
    if (tc.type) slot.type = tc.type
    if (tc.function) {
      if (tc.function.name) slot.function.name += tc.function.name
      if (tc.function.arguments) slot.function.arguments += tc.function.arguments
    }
  }
  // 压缩掉稀疏数组造成的空洞（index 从 1 开始的网关）
  acc.toolCalls = acc.toolCalls.filter(Boolean)
}

/** Anthropic 事件帧 → 累加 */
function applyAnthropicDelta(obj, acc) {
  const type = obj?.type
  if (type === 'content_block_delta') {
    const d = obj.delta || {}
    if (d.type === 'thinking_delta' && d.thinking) acc.reasoning += d.thinking
    else if (d.type === 'text_delta' && d.text) acc.content += d.text
  } else if (type === 'message_delta' && obj.delta?.content) {
    acc.content += obj.delta.content
  }
}

/** 增量帧累加器派发表（Dify 不在此列，由 api/dify.js 独立处理） */
const DELTA_APPLYERS = {
  openai: applyOpenAIDelta,
  anthropic: applyAnthropicDelta
}

/** 非流式 JSON → 完整内容 */
function extractOnce(obj, provider) {
  const acc = { content: '', reasoning: '' }
  if (!obj || typeof obj !== 'object') return acc
  if (provider === 'anthropic') {
    const blocks = Array.isArray(obj.content) ? obj.content : []
    blocks.forEach((b) => {
      if (b?.type === 'text') acc.content += b.text || ''
      if (b?.type === 'thinking') acc.reasoning += b.thinking || ''
    })
    if (!acc.content && typeof obj.content === 'string') acc.content = obj.content
  } else {
    const choice = obj?.choices?.[0]
    const msg = choice?.message || choice?.delta || {}
    acc.content = String(msg.content || '')
    acc.reasoning = String(msg.reasoning_content || msg.reasoning || '')
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      applyToolCallDelta(msg.tool_calls, acc)
    }
  }
  return acc
}

function friendlyError(e, url, provider) {
  const msg = String(e?.message || e || '未知错误')
  if (e?.name === 'AbortError') return { aborted: true, error: '请求已取消' }
  if (/failed to fetch|networkerror|load failed|cors/i.test(msg)) {
    return {
      error: `${url} 无法访问：可能是 ${provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} 服务未开放浏览器跨域（CORS）、地址不可达或密钥被网关拦截。生产环境建议改走后端代理地址。`
    }
  }
  return { error: `${url} 请求失败：${msg}` }
}

async function readErrorBody(resp) {
  const text = await resp.text().catch(() => '')
  let detail = text.slice(0, 300)
  try {
    const j = JSON.parse(text)
    detail = j?.error?.message || j?.message || j?.error?.type || detail
  } catch (e) { /* 保留原始文本 */ }
  const hint = resp.status === 401 || resp.status === 403 ? '（密钥无效或未授权）'
    : resp.status === 429 ? '（触发限流，稍后重试）'
      : resp.status >= 500 ? '（服务端异常）' : ''
  return `HTTP ${resp.status}${hint}：${detail}`
}

// ============ OpenAI 兼容：agent-server 网关转发 ============

/**
 * 经网关调用一个已保存的 openai 兼容模型。
 * 请求体只带 modelId + 已归一化消息，baseUrl/apiKey 由服务端按配置快照解析。
 */
async function gatewayChat({ cfg, messages, stream, signal, onDelta, onReasoning, tools, sessionId, started }) {
  const empty = { content: '', reasoning: '', images: [], toolCalls: [] }
  if (!cfg.id) {
    return { ok: false, ...empty, error: `模型「${cfg.name}」尚未保存，请先保存后再调用（网关按已保存配置转发）` }
  }
  const { messages: msgs, system } = toOpenAIMessages(messages)
  // Chat Completions 协议里 system 不是顶层字段，而是 messages 的第一条；
  // 丢了它智能体提示词就完全不会发出，必须放回队首。
  if (system) msgs.unshift({ role: 'system', content: system })
  const body = { modelId: cfg.id, messages: msgs, stream, sessionId: sessionId || '' }
  if (Array.isArray(tools) && tools.length) body.tools = tools
  const url = `${DEFAULT_API_ROOT}/chat/completions`

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
      signal
    })
    if (!resp.ok) {
      return { ok: false, ...empty, error: await readErrorBody(resp), elapsed: Date.now() - started, url, provider: 'gateway' }
    }

    if (!stream || !resp.body) {
      const obj = await resp.json().catch(() => null)
      if (obj?.error) {
        return { ok: false, ...empty, error: String(obj.error.message || JSON.stringify(obj.error)), elapsed: Date.now() - started, url, provider: 'gateway' }
      }
      const got = extractOnce(obj, 'openai')
      return { ok: true, ...got, images: [], elapsed: Date.now() - started, url, provider: 'gateway' }
    }

    const acc = { content: '', reasoning: '', toolCalls: [], error: '' }
    const framed = await readSse(resp, (obj) => {
      // 网关错误帧（{ error: { message } }）：记录后终止累加
      if (obj && obj.error && !obj.choices) {
        acc.error = String(obj.error.message || JSON.stringify(obj.error))
        return
      }
      const before = { ...acc }
      applyOpenAIDelta(obj, acc)
      if (acc.reasoning !== before.reasoning) onReasoning?.(acc.reasoning.slice(before.reasoning.length), acc.reasoning)
      if (acc.content !== before.content) onDelta?.(acc.content.slice(before.content.length), acc.content)
    })

    if (acc.error && !acc.content && !acc.reasoning && !acc.toolCalls.length) {
      return { ok: false, ...empty, error: acc.error, elapsed: Date.now() - started, url, provider: 'gateway' }
    }
    if (!framed) {
      return { ok: false, ...empty, error: `${url} 返回了空响应（可能不是流式接口）`, elapsed: Date.now() - started, url, provider: 'gateway' }
    }
    if (!acc.content && !acc.reasoning && !acc.toolCalls.length) {
      return { ok: false, ...empty, error: `${url} 流式响应中没有内容，请检查模型标识是否正确`, elapsed: Date.now() - started, url, provider: 'gateway' }
    }
    return { ok: true, ...acc, images: [], elapsed: Date.now() - started, url, provider: 'gateway' }
  } catch (e) {
    const f = friendlyError(e, url, 'gateway')
    return { ok: false, ...empty, aborted: !!f.aborted, error: f.error, elapsed: Date.now() - started, url, provider: 'gateway' }
  }
}

// ============ 对外入口 ============

/**
 * 调用一个已配置的模型
 * @param {{cfg:Object, messages:Array, thinking?:boolean, stream?:boolean, signal?:AbortSignal,
 *          onDelta?:Function, onReasoning?:Function}} params
 */
/**
 * 调用一个已配置的模型
 * @param {{cfg:Object, messages:Array, thinking?:boolean, stream?:boolean, signal?:AbortSignal,
 *          onDelta?:Function, onReasoning?:Function, conversationId?:string}} params
 */
export async function callProvider({ cfg, messages, thinking = false, stream = true, signal, onDelta, onReasoning, conversationId, tools, sessionId }) {
  const started = Date.now()
  const empty = { content: '', reasoning: '', images: [], toolCalls: [] }
  if (!cfg) return { ok: false, ...empty, error: '未选择模型配置' }
  if (!cfg.baseUrl) return { ok: false, ...empty, error: `模型「${cfg.name}」缺少接口地址` }
  if (!cfg.apiKey) return { ok: false, ...empty, error: `模型「${cfg.name}」未填写 API Key` }

  // Dify 走 /chat-messages，请求体与 SSE 事件语义与 OpenAI 完全不同，整体委派给 dify 适配层，
  // 这样「设置模型」里的连通性测试（probeProvider）也自动支持 Dify。
  if (isDifyProvider(cfg.provider)) {
    return callDifyChat({ cfg, messages, stream, signal, onDelta, onReasoning, conversationId })
  }

  // OpenAI 兼容协议统一走 agent-server 网关转发：
  // 规避浏览器直连 CORS 拦截，apiKey 只存后端不进浏览器请求，服务端具备重试/熔断/并发治理
  if (cfg.provider !== 'anthropic') {
    return gatewayChat({ cfg, messages, stream, signal, onDelta, onReasoning, tools, sessionId, started })
  }

  const { url, headers, body, provider } = buildRequest(cfg, { messages, thinking, stream, tools })

  try {
    const resp = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(body), signal
    })
    if (!resp.ok) {
      return { ok: false, ...empty, error: await readErrorBody(resp), elapsed: Date.now() - started, url, provider }
    }

    const ctype = resp.headers.get('content-type') || ''
    const isSse = stream && (ctype.includes('event-stream') || !!resp.body)

    if (!isSse) {
      const obj = await resp.json().catch(() => null)
      const got = extractOnce(obj, provider)
      return { ok: true, ...got, images: [], elapsed: Date.now() - started, url, provider }
    }

    const acc = { content: '', reasoning: '', toolCalls: [] }
    const apply = DELTA_APPLYERS[provider] || applyOpenAIDelta
    const framed = await readSse(resp, (obj) => {
      const before = { ...acc }
      apply(obj, acc)
      if (acc.reasoning !== before.reasoning) onReasoning?.(acc.reasoning.slice(before.reasoning.length), acc.reasoning)
      if (acc.content !== before.content) onDelta?.(acc.content.slice(before.content.length), acc.content)
    })

    if (!framed) {
      // 网关忽略了 stream 标记，直接回了 JSON
      const obj = await resp.clone().json().catch(() => null)
      const got = extractOnce(obj, provider)
      if (got.content || got.reasoning) {
        if (got.reasoning) onReasoning?.(got.reasoning, got.reasoning)
        if (got.content) onDelta?.(got.content, got.content)
        return { ok: true, ...got, images: [], elapsed: Date.now() - started, url, provider }
      }
      return { ok: false, ...empty, error: `${url} 返回了空响应（可能不是流式接口）`, elapsed: Date.now() - started, url, provider }
    }

    if (!acc.content && !acc.reasoning && !acc.toolCalls.length) {
      return { ok: false, ...empty, error: `${url} 流式响应中没有内容，请检查模型标识是否正确`, elapsed: Date.now() - started, url, provider }
    }
    return { ok: true, ...acc, images: [], elapsed: Date.now() - started, url, provider }
  } catch (e) {
    const f = friendlyError(e, url, provider)
    return { ok: !f.aborted && false, ...empty, aborted: !!f.aborted, error: f.error, elapsed: Date.now() - started, url, provider }
  }
}

/** 连通性探测：发一条极短的非流式请求 */
export async function probeProvider({ cfg, signal }) {
  if (!cfg?.baseUrl) return { ok: false, error: '缺少接口地址' }
  const started = Date.now()
  const res = await callProvider({
    cfg,
    messages: [{ role: 'user', content: 'ping' }],
    thinking: false,
    stream: false,
    signal
  })
  const content = (res.content || res.reasoning || '').slice(0, 60)
  if (!res.ok) return { ok: false, error: res.error, elapsed: Date.now() - started }
  return { ok: true, preview: content || '（空回复）', elapsed: Date.now() - started }
}

/** 单次请求最多下发的工具数，防止工具过多撑爆上下文 */
export const MCP_MAX_TOOLS = 32

/** 函数名只允许 [a-zA-Z0-9_-]，中文服务名先转成安全串 */
function slug(v) {
  const s = String(v || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
  return s || 'x'
}

/** inputSchema 缺失时补一个空对象 schema，否则严格网关会 400 */
function normalizeSchema(schema) {
  if (schema && typeof schema === 'object' && schema.type === 'object') return schema
  if (schema && typeof schema === 'object' && (schema.properties || schema.$schema)) {
    return { ...schema, type: 'object' }
  }
  return { type: 'object', properties: {} }
}

/**
 * collectChatTools() 的结果 → OpenAI tools 数组 + 反查表。
 * 反查表用于把模型给出的函数名还原成「哪个服务的哪个工具」，
 * 因为函数名被规范化过（中文→下划线、重名加后缀）。
 * @returns {{tools: Array, index: Map<string,{serverId:string,serverName:string,toolName:string}>}}
 */
export function toOpenAITools(entries) {
  const tools = []
  const index = new Map()
  for (const e of entries || []) {
    const tool = e?.tool
    if (!tool?.name || tools.length >= MCP_MAX_TOOLS) continue
    let fn = `${slug(e.serverName)}__${slug(tool.name)}`.slice(0, 64)
    while (index.has(fn)) fn = `${fn}_`.slice(0, 64)
    index.set(fn, { serverId: String(e.serverId || ''), serverName: e.serverName || '', toolName: tool.name, server: e.server || null })
    tools.push({
      type: 'function',
      function: {
        name: fn,
        description: String(tool.description || '').slice(0, 2000),
        parameters: normalizeSchema(tool.inputSchema)
      }
    })
  }
  return { tools, index }
}

export { PROVIDERS }
