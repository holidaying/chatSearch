/**
 * 自定义模型配置存储层（IndexedDB key: chat:models）
 *
 * 一个 ModelConfig = 「一个可调用的模型端点」，支持四种协议：
 *   openai         → POST {baseUrl}/chat/completions   头 Authorization: Bearer <apiKey>
 *   anthropic      → POST {baseUrl}/messages           头 x-api-key + anthropic-version
 *   dify-chat      → POST {baseUrl}/chat-messages      头 Authorization: Bearer app-xxx
 *   dify-workflow  → POST {baseUrl}/workflows/run      头 Authorization: Bearer app-xxx
 *
 * ⚠️ apiKey 按登录用户落盘到 agent-server（chat_model_config 表），本地 IndexedDB 仅作回落缓存；
 *    服务端为明文存储，仅适合内网环境，公网部署时应由后端代理持有密钥。
 * ⚠️ Dify 类型的 baseUrl 必须已包含 /v1（例：http://dify-host/v1），不做自动补全。
 */
import { idbGet, idbSet } from './idb'
import { CHAT_KEYS, newId } from './chatStore'
import { requestGetModelConfigs, requestSaveModelConfigs } from '@/api/chat'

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

/** 预置模板：首次进入自动写入，用户可自行改地址 / 模型 ID / 密钥、删除或新增（全部为全路径地址） */
export const MODEL_PRESETS = [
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
    // 智谱开放平台为 OpenAI 兼容协议，v4 目录即端点前缀
    name: '智谱 GLM-4',
    provider: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKey: '',
    model: 'glm-4-plus',
    temperature: 0.7,
    maxTokens: 2048,
    thinking: false,
    vision: false
  },
  {
    // MiniMax 提供 OpenAI 兼容接口，M1 系列支持深度思考
    name: 'MiniMax M1',
    provider: 'openai',
    baseUrl: 'https://api.minimaxi.com/v1',
    apiKey: '',
    model: 'MiniMax-M1',
    temperature: 0.7,
    maxTokens: 4096,
    thinking: true,
    vision: false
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

/**
 * 模型配置条目 → 智能体 runtime（api/dify.js 里 runtimeToCfg 的逆函数）。
 *
 * 业务智能体只保存 difyModelId 引用，appKey 的真源始终是「设置大模型」里的这条 Dify
 * 配置：改一次密钥即可影响所有引用它的智能体，不必在每个智能体里重复填。
 *
 * 与本页顶部注释相反的是：模型条目约定「baseUrl 已含 /v1、不自动补全」，但这里产出的
 * runtime.apiBaseUrl 会被 dify.js 直接拼上 /chat-messages、/workflows/run，
 * 所以引用别人的条目时必须兜底补齐 /v1。
 */
export function runtimeFromModel(cfg) {
  const provider = String(cfg?.provider || '')
  const appType = String(cfg?.appType || (provider === 'dify-workflow' ? 'workflow' : 'chat'))
  let apiBaseUrl = difyApiBase(cfg)
  if (apiBaseUrl && !/\/v\d+$/i.test(apiBaseUrl)) apiBaseUrl = `${apiBaseUrl}/v1`
  return {
    kind: 'dify',
    appType,
    apiBaseUrl,
    apiKey: String(cfg?.apiKey || ''),
    responseMode: String(cfg?.responseMode || (appType === 'workflow' ? 'blocking' : 'streaming')),
    inputs: {},
    declare: [], // 模型配置没有变量声明表，模板变量只从提示词 {{var}} 抽取
    user: String(cfg?.difyUser || '')
  }
}

// ============ 读写 ============

/** 预置播种版本：每次新增预置模板时 +1，触发存量用户增量补入
 *  v5：预置收敛为 4 条（千问/DeepSeek/智谱/MiniMax），与后端服务端播种口径一致，关闭 v4 增量 */
const PRESET_SEED_VERSION = 5
/** 各版本新增的预置名称（只补这些，避免把用户已删除的旧预置加回来） */
const PRESETS_ADDED_BY_VERSION = {
  2: ['千问网关（内网代理）'],
  3: ['智谱 GLM-4', 'MiniMax M1'],
  // v4：修复联调期间后端快照被测试数据覆盖、原预置（千问/DeepSeek）未迁移的缺失
  4: ['通义千问 Plus', 'DeepSeek Chat', 'DeepSeek Reasoner']
}

export async function loadModels() {
  // 后端为真源：登录用户优先拉取自己的模型配置（含 apiKey），按 userId 隔离
  let remoteConfigs = null
  try {
    const res = await requestGetModelConfigs()
    if (res.ok) remoteConfigs = res.configs
  } catch (e) { /* 网络异常按无后端处理，回落本地 */ }
  let list
  if (remoteConfigs && remoteConfigs.length) {
    list = remoteConfigs.map((m) => normalizeModel(m)).filter(Boolean)
  } else {
    // 远端为空或不可用：走本地读取（含预置播种）
    list = await loadLocalModels()
  }
  // 增量补入新版本预置（后端快照里也生效，按 name 去重，删除过的不再补回）
  list = await mergeNewPresets(list)
  // 回写：本地缓存必写；远端可达时同步后端（含首启迁移与新增预置）
  await idbSet(CHAT_KEYS.models, list)
  if (remoteConfigs !== null && list.length) {
    try {
      const res = await requestSaveModelConfigs({ configs: list })
      if (res.ok) console.info('[modelStore] 模型配置已同步到后端')
    } catch (e) { /* 同步失败不阻断，下次保存时重试 */ }
  }
  return list
}

/** 增量补入新版本预置：以本地 seed 版本号为闸门（远端快照用户同样适用） */
async function mergeNewPresets(list) {
  const seededVersion = Number(await idbGet(CHAT_KEYS.modelsSeed)) || 0
  if (seededVersion >= PRESET_SEED_VERSION) return list
  const existing = new Set(list.map((m) => m.name))
  const toAdd = []
  Object.keys(PRESETS_ADDED_BY_VERSION).forEach((ver) => {
    if (Number(ver) <= seededVersion) return
    const names = PRESETS_ADDED_BY_VERSION[ver]
    MODEL_PRESETS.filter((p) => names.includes(p.name) && !existing.has(p.name))
      .forEach((p) => toAdd.push(normalizeModel({ ...p, builtin: true })))
  })
  await idbSet(CHAT_KEYS.modelsSeed, PRESET_SEED_VERSION)
  return toAdd.length ? [...list, ...toAdd] : list
}

/** 本地 IndexedDB 读取（含首启预置播种），作为后端不可用时的回落 */
async function loadLocalModels() {
  const saved = await idbGet(CHAT_KEYS.models)
  if (Array.isArray(saved) && saved.length) {
    return saved.map((m) => normalizeModel(m)).filter(Boolean)
  }
  // 首次使用：写入完整预置模板（不含密钥），并落库以留下稳定 ID
  const list = MODEL_PRESETS.map((p) => normalizeModel({ ...p, builtin: true }))
  await idbSet(CHAT_KEYS.models, list)
  await idbSet(CHAT_KEYS.modelsSeed, PRESET_SEED_VERSION)
  return list
}

export async function saveModels(list) {
  const arr = (Array.isArray(list) ? list : [])
    .map((m) => normalizeModel(m))
    .filter(Boolean)
  // 本地缓存 + 后端落盘（后端为真源；失败不阻断本地编辑，下次保存重试）
  await idbSet(CHAT_KEYS.models, arr)
  try {
    await requestSaveModelConfigs({ configs: arr })
  } catch (e) {
    console.warn('[modelStore] 模型配置同步后端失败（本地已缓存）:', e)
  }
  return arr
}
