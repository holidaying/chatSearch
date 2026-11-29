/**
 * 智能体提示词变量工具
 *
 * 现场有很多报告模板，模板里「单位名称 / 统计周期 / 报表口径」这类槽位是变化的。
 * 这里约定用 {{ 变量名 }} 书写，进入会话时弹窗填写，发送前替换进 system 提示词。
 *
 * 规则：
 *   · 变量名允许 中文 / 字母 / 数字 / 下划线 / 中划线 / 空格，长度 1~24
 *   · 变量个数不设上限（报告模板槽位可能很多）
 *   · 未填写的变量在渲染时原样保留 {{名称}}，便于事后排查而不是悄悄丢掉
 *
 * ⚠️ 正则必须用工厂函数每次新建：带 /g 的正则实例有 lastIndex 状态，
 *    模块级共享会导致多次调用漏匹配。
 */

const NAME_PATTERN = '[^{}]+?'
const NAME_MAX = 24

export function varRe() {
  return new RegExp(`\\{\\{\\s*(${NAME_PATTERN})\\s*\\}\\}`, 'g')
}

/** 变量名是否合法（用于编辑表单实时提示） */
export function isValidVarName(name) {
  const n = String(name ?? '').trim()
  if (!n) return false
  if (n.length > NAME_MAX) return false
  return /^[一-龥A-Za-z0-9_\-\s]+$/.test(n)
}

/**
 * 提取提示词中的变量名（去重、保持出现顺序、过滤非法名）
 * @param {string} prompt
 * @returns {string[]}
 */
export function extractVars(prompt) {
  const text = String(prompt || '')
  if (!text) return []
  const re = varRe()
  const seen = new Set()
  const out = []
  let m
  while ((m = re.exec(text)) !== null) {
    const name = String(m[1] || '').trim()
    if (!name || !isValidVarName(name) || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/** 是否含变量 */
export function hasVars(prompt) {
  return extractVars(prompt).length > 0
}

/**
 * 用填好的值渲染提示词
 * @param {string} prompt
 * @param {Record<string,string>} values
 * @returns {{text:string, missing:string[], changed:boolean}}
 */
export function renderPrompt(prompt, values = {}) {
  const text = String(prompt || '')
  const src = values && typeof values === 'object' ? values : {}
  const missing = []
  let changed = false
  const re = varRe()
  const out = text.replace(re, (whole, rawName) => {
    const name = String(rawName || '').trim()
    const val = src[name]
    if (val === undefined || val === null || String(val).trim() === '') {
      if (name && !missing.includes(name)) missing.push(name)
      return whole
    }
    changed = true
    return String(val)
  })
  return { text: out, missing, changed }
}

/** 变量项 → { name, label, required, type, options }，兼容纯字符串写法（提示词提取结果） */
export function toVarSpec(item) {
  if (typeof item === 'string') return { name: item.trim(), label: item.trim(), required: true, type: 'text', options: [] }
  if (!item || typeof item !== 'object') return null
  const name = String(item.name ?? '').trim()
  if (!name) return null
  return {
    name,
    label: String(item.label || name).trim() || name,
    required: item.required === undefined ? true : !!item.required,
    type: String(item.type || 'text').toLowerCase(),
    options: Array.isArray(item.options) ? item.options.map(String) : []
  }
}

/**
 * 校验填写结果
 * @param {Array<string|{name:string,label?:string,required?:boolean}>} names 变量清单
 * @param {Record<string,string>} values
 * @returns {string} 错误文案；空串代表通过
 */
export function validateVars(names, values = {}) {
  const list = (Array.isArray(names) ? names : []).map(toVarSpec).filter(Boolean)
  const src = values && typeof values === 'object' ? values : {}
  const empty = list.filter((v) => v.required && String(src[v.name] ?? '').trim() === '')
  if (!empty.length) return ''
  return `请填写：${empty.map((v) => v.label).join('、')}`
}

/** 变量清单 → 展示文案，如「单位名称、统计周期」 */
export function varsLabel(names) {
  const list = (Array.isArray(names) ? names : []).map(toVarSpec).filter(Boolean).map((v) => v.label)
  if (!list.length) return ''
  return list.length <= 3 ? list.join('、') : `${list.slice(0, 3).join('、')} 等 ${list.length} 个`
}
