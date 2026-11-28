/**
 * 自定义模型配置存储层（IndexedDB key: chat:models）
 *
 * 一个 ModelConfig = 「一个可调用的模型端点」，支持两种协议：
 *   openai    → POST {baseUrl}/chat/completions   头 Authorization: Bearer <apiKey>
 *   anthropic → POST {baseUrl}/messages           头 x-api-key + anthropic-version
 *
 * ⚠️ apiKey 明文存放在浏览器 IndexedDB 中，仅适合个人 / 内网测试环境；
 *    正式环境应由后端代理持有密钥，前端只填代理地址（baseUrl 指向自己的服务即可）。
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
  }
}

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

/** 归一化：非法 provider 直接落到 openai，缺 id 补 id */
export function normalizeModel(raw, fallback = {}) {
  if (!raw || typeof raw !== 'object') return null
  const provider = raw.provider === 'anthropic' ? 'anthropic' : 'openai'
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
    createdAt: num(raw.createdAt, Date.now()),
    updatedAt: num(raw.updatedAt, Date.now())
  }
}

/** 表单校验，返回错误文案（空串表示通过） */
export function validateModel(cfg) {
  if (!cfg?.name?.trim()) return '请填写模型名称'
  if (!cfg?.model?.trim()) return '请填写模型标识（如 deepseek-chat）'
  if (!cfg?.baseUrl?.trim()) return '请填写接口地址（baseUrl）'
  if (!/^https?:\/\//i.test(cfg.baseUrl.trim()) && !cfg.baseUrl.trim().startsWith('/')) {
    return '接口地址需以 http(s):// 或 / 开头'
  }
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
  // 用户已经填到端点级别时不再重复拼接
  if (base.endsWith('/chat/completions') || base.endsWith('/messages')) return base
  return `${base}${suffix}`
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
