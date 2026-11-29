/**
 * 自定义模型配置存储层（IndexedDB key: chat:models）
 *
 * 一个 ModelConfig = 「一个可调用的模型端点」，支持四种协议：
 *   openai         → POST {baseUrl}/chat/completions   头 Authorization: Bearer <apiKey>
 *   anthropic      → POST {baseUrl}/messages           头 x-api-key + anthropic-version
 *   dify-chat      → POST {baseUrl}/chat-messages      头 Authorization: Bearer app-xxx
 *   dify-workflow  → POST {baseUrl}/workflows/run      头 Authorization: Bearer app-xxx
 *
 * ⚠️ apiKey 明文存放在浏览器 IndexedDB 中，仅适合个人 / 内网测试环境；
 *    正式环境应由后端代理持有密钥，前端只填代理地址（baseUrl 指向自己的服务即可）。
 * ⚠️ Dify 类型的 baseUrl 必须已包含 /v1（例：http://dify-host/v1），不做自动补全。
 */
import { idbGet, idbSet } from './idb'
import { CHAT_KEYS, newId } from './chatStore'

export const PROVIDERS = {
  openai: {
    value: 'openai',
    label: 'OpenAI 兼容',
    suffix: '/chat/completions',
    desc: 'DeepSeek、通义千问、Kimi、vLLM、Ollama 等均适用'
  },
  anthropic: {
    value: 'anthropic',
    label: 'Anthropic',
    suffix: '/messages',
    desc: 'Claude 官方 Messages API 或其兼容网关'
  },
  'dify-chat': {
    value: 'dify-chat',
    label: 'Dify 智能体 / 对话',
    suffix: '/chat-messages',
    kind: 'dify',
    desc: 'Dify 平台的 Chatbot / Agent / 文本应用，地址需含 /v1'
  },
  'dify-workflow': {
    value: 'dify-workflow',
    label: 'Dify 工作流',
    suffix: '/workflows/run',
    kind: 'dify',
    desc: 'Dify Workflow 应用，用于融合查询、轨迹要素提取等编排任务'
  }
}

/** provider 是否走 Dify 协议 */
export const isDifyProvider = (p) => String(p || '').startsWith('dify')


export const ANTHROPIC_VERSION = '2023-06-01'

/** 预置模板：首次进入自动写入，用户可自行改密钥、删除或新增 */
export const MODEL_PRESETS = [
  {
    name: 'DeepSeek Chat',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.7,
    maxTokens: 2048,
    thinking: false,
    vision: false
  },
  {
    name: 'DeepSeek Reasoner',
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-reasoner',
    temperature: 0.7,
    maxTokens: 4096,
    thinking: true,
    vision: false
  },
  {
    name: '通义千问 Plus',
    provider: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: '',
    model: 'qwen-plus',
    temperature: 0.7,
    maxTokens: 2048,
    thinking: false,
    vision: false
  },
  {
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: '',
    model: 'claude-3-7-sonnet-latest',
    temperature: 1,
    maxTokens: 2048,
    thinking: true,
    vision: true
  }
]

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d)
const bool = (v) => v === true || v === 'true' || v === 1

/** 归一化：非法 provider 直接落到 openai（白名单校验，不再吞掉 dify），缺 id 补 id */
export function normalizeModel(raw, fallback = {}) {
  if (!raw || typeof raw !== 'object') return null
  const provider = PROVIDERS[raw.provider] ? raw.provider : 'openai'
  const dify = isDifyProvider(provider)
  const name = String(raw.name ?? raw.title ?? '').trim()
  const model = String(raw.model ?? raw.model_name ?? raw.modelId ?? '').trim()
  if (!name && !model) return null
  return {
    id: String(raw.id || fallback.id || newId('model')),
    name: name || model || '未命名模型',
    provider,
    baseUrl: String(raw.baseUrl ?? raw.base_url ?? '').trim().replace(/\/+$/, ''),
    apiKey: String(raw.apiKey ?? raw.api_key ?? '').trim(),
    model: model || PROVIDERS[provider].label,
    temperature: num(raw.temperature, provider === 'anthropic' ? 1 : 0.7),
    maxTokens: num(raw.maxTokens ?? raw.max_tokens, 2048),
    thinking: bool(raw.thinking),
    vision: bool(raw.vision),
    enabled: raw.enabled === undefined ? true : bool(raw.enabled),
    headers: String(raw.headers ?? '').trim(),
    builtin: bool(raw.builtin),
    /** 仅 Dify 有意义：chat | agent | completion | workflow，缺省按 provider 推断 */
    appType: dify ? String(raw.appType || (provider === 'dify-workflow' ? 'workflow' : 'chat')) : '',
    /** 仅 Dify workflow 有意义：blocking | streaming | async，缺省 blocking */
    responseMode: dify ? String(raw.responseMode || 'blocking') : '',
    /** 仅 Dify chat 有意义：传给 /chat-messages 的 user 标识前缀 */
    difyUser: dify ? String(raw.difyUser || '').trim() : '',
    createdAt: num(raw.createdAt, Date.now()),
    updatedAt: num(raw.updatedAt, Date.now())
  }
}

/** 表单校验，返回错误文案（空串表示通过） */
export function validateModel(cfg) {
  if (!cfg?.name?.trim()) return '请填写模型名称'
  const provider = cfg.provider
  const base = String(cfg?.baseUrl || '').trim()
  if (!base) return '请填写接口地址（baseUrl）'
  if (!/^https?:\/\//i.test(base) && !base.startsWith('/')) {
    return '接口地址需以 http(s):// 或 / 开头'
  }
  if (isDifyProvider(provider)) {
    // Dify 应用没有「模型标识」概念，但地址必须已含 /v1 端点前缀
    if (!/\/v\d+$|\/v\d+\//i.test(base) && !/\/dify-proxy\/v\d+$/i.test(base)) {
      return 'Dify 接口地址需以 /v1 结尾（例：http://dify主机/v1）'
    }
    if (!cfg?.apiKey?.trim()) return '请填写 Dify 应用的 API Key（app- 开头）'
    return ''
  }
  if (!cfg?.model?.trim()) return '请填写模型标识（如 deepseek-chat）'
  return ''
}

/** 展示用脱敏：sk-ab****yz */
export function maskKey(key) {
  const s = String(key || '')
  if (!s) return '未填写'
  if (s.length <= 8) return '****'
  return `${s.slice(0, 4)}****${s.slice(-4)}`
}

/** 解析「每行 k=v」形式的附加请求头 */
export function parseHeaders(text) {
  const out = {}
  String(text || '')
    .split(/[\n;,]/)
    .forEach((line) => {
      const i = line.indexOf('=')
      if (i <= 0) return
      const k = line.slice(0, i).trim()
      const v = line.slice(i + 1).trim()
      if (k) out[k] = v
    })
  return out
}

/** 按协议补全完整请求地址 */
export function completionUrl(cfg) {
  const base = String(cfg?.baseUrl || '').replace(/\/+$/, '')
  const suffix = PROVIDERS[cfg?.provider]?.suffix || PROVIDERS.openai.suffix
  // 用户已经填到端点级别时不再重复拼接（含 Dify 的 /chat-messages、/workflows/run）
  if (Object.keys(PROVIDERS).some((k) => base.endsWith(PROVIDERS[k].suffix))) return base
  return `${base}${suffix}`
}

/**
 * Dify API 根地址：去掉可能误填的端点后缀，供 /workflows/tasks/{id} 等二级端点拼接。
 * 约定 baseUrl 已含 /v1，本函数不会自动补 /v1。
 */
export function difyApiBase(cfg) {
  let base = String(cfg?.baseUrl || '').replace(/\/+$/, '')
  for (const p of Object.keys(PROVIDERS)) {
    if (PROVIDERS[p].kind !== 'dify') continue
    if (base.endsWith(PROVIDERS[p].suffix)) {
      base = base.slice(0, -PROVIDERS[p].suffix.length)
      break
    }
  }
  return base
}

// ============ 读写 ============

export async function loadModels() {
  const saved = await idbGet(CHAT_KEYS.models)
  if (Array.isArray(saved) && saved.length) {
    return saved.map((m) => normalizeModel(m)).filter(Boolean)
  }
  // 首次使用：写入预置模板（不含密钥），并落库以留下稳定 ID
  const seeded = MODEL_PRESETS.map((p) => normalizeModel({ ...p, builtin: true }))
  await idbSet(CHAT_KEYS.models, seeded)
  return seeded
}

export async function saveModels(list) {
  const arr = (Array.isArray(list) ? list : [])
    .map((m) => normalizeModel(m))
    .filter(Boolean)
  await idbSet(CHAT_KEYS.models, arr)
  return arr
}
