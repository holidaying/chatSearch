/**
 * 「一人一档」大模型轨迹提取接口层
 *
 * 请求约定（POST JSON）：
 *   {
 *     "persons": [ { 姓名, 身份证号, ... } ],
 *     "fields":  ["时间", "地点", "照片", "区域"]
 *   }
 *
 * 响应兼容多种常见结构：
 *   - 裸数组
 *   - { data: [...] } / { list: [...] } / { result: [...] } / { records: [...] } / { trajectories: [...] }
 *   - OpenAI 兼容：{ choices: [{ message: { content: "[{...}]" } }] }
 */

export const DEFAULT_API_URL = '/api/v1/archive/extract'

/** 字段别名 → 标准字段 */
const FIELD_ALIASES = {
  time: ['时间', '轨迹时间', '抓拍时间', '发生时间', 'time', 'datetime', 'dateTime', 'occurTime', 'timestamp'],
  location: ['地点', '位置', '地址', '轨迹地点', 'location', 'place', 'address', 'addr', 'position'],
  photo: ['照片', '图片', '抓拍图', '影像', 'photo', 'image', 'img', 'picture', 'photoUrl', 'imageUrl', 'url'],
  region: ['区域', '所属区域', '行政区', '辖区', 'region', 'area', 'district', 'zone', 'belong'],
  person: ['姓名', '人员', '对象', 'name', 'person', 'personName', 'target']
}

function matchKey(obj, field) {
  const keys = Object.keys(obj || {})
  const aliases = FIELD_ALIASES[field] || []
  // 完全匹配优先
  for (const a of aliases) {
    const hit = keys.find(k => k.toLowerCase() === a.toLowerCase())
    if (hit) return hit
  }
  // 包含匹配兜底
  for (const a of aliases) {
    const hit = keys.find(k => k.toLowerCase().includes(a.toLowerCase()))
    if (hit) return hit
  }
  return null
}

function pickField(obj, field) {
  const key = matchKey(obj, field)
  if (!key) return ''
  const v = obj[key]
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return v.filter(Boolean).join('; ')
  if (typeof v === 'object') {
    // { url: '...' } 之类
    if (v.url) return v.url
    if (v.src) return v.src
    if (v.path) return v.path
    return JSON.stringify(v)
  }
  return String(v)
}

/** 从响应中尽力找出轨迹数组 */
/** 从各种可能的包装形态里取出数组 */
export function extractArray(payload) {
  if (!payload) return []
  if (Array.isArray(payload)) return payload
  if (typeof payload === 'string') {
    const t = payload.trim()
    if (t.startsWith('[') || t.startsWith('{')) {
      try {
        return extractArray(JSON.parse(t))
      } catch (e) {
        return []
      }
    }
    return []
  }
  if (typeof payload !== 'object') return []

  // OpenAI 兼容
  if (Array.isArray(payload.choices) && payload.choices.length) {
    const content = payload.choices[0]?.message?.content
    if (typeof content === 'string') {
      const match = content.match(/\[[\s\S]*\]/)
      const raw = match ? match[0] : content
      try {
        return extractArray(JSON.parse(raw))
      } catch (e) { /* ignore */ }
    }
  }

  const directKeys = ['data', 'list', 'result', 'results', 'records', 'trajectories', 'items', 'rows']
  for (const k of directKeys) {
    const v = payload[k]
    if (Array.isArray(v)) return v
    if (v && typeof v === 'object') {
      const nested = extractArray(v)
      if (nested.length) return nested
    }
  }
  return []
}

/** 把任意形状的记录归一化成 { time, location, photo, region, person } */
export function normalizeRecords(rawArray, fallbackPerson = '') {
  return (rawArray || [])
    .filter((r) => r && typeof r === 'object')
    .map((r) => ({
      time: pickField(r, 'time'),
      location: pickField(r, 'location'),
      photo: pickField(r, 'photo'),
      region: pickField(r, 'region'),
      person: pickField(r, 'person') || fallbackPerson || ''
    }))
    .filter((r) => r.time || r.location || r.photo || r.region)
}

/**
 * 调用大模型提取接口
 * @returns {Promise<{ ok: boolean, records: Array, raw: any, error?: string, mock?: boolean }>}
 */
export async function requestExtraction({ apiUrl, persons, fields, signal }) {
  const url = (apiUrl || DEFAULT_API_URL).trim()
  if (!url) {
    return { ok: false, records: [], raw: null, error: 'API 地址为空' }
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        persons,
        count: persons.length,
        fields,
        schema: { time: '时间', location: '地点', photo: '照片', region: '区域' }
      }),
      signal
    })

    if (!resp.ok) {
      const text = await resp.text().catch(() => '')
      return {
        ok: false,
        records: [],
        raw: null,
        error: `接口返回 HTTP ${resp.status}${text ? '：' + text.slice(0, 200) : ''}`
      }
    }

    const payload = await resp.json()
    const arr = extractArray(payload)
    const records = normalizeRecords(arr)
    if (!records.length) {
      return { ok: false, records: [], raw: payload, error: '接口返回成功，但未解析到轨迹记录（请检查返回结构是否为数组）' }
    }
    return { ok: true, records, raw: payload }
  } catch (e) {
    if (e?.name === 'AbortError') {
      return { ok: false, records: [], raw: null, error: '请求已取消' }
    }
    return {
      ok: false,
      records: [],
      raw: null,
      error: `接口调用失败：${e?.message || e}（若是跨域问题，请配置后端代理或使用同源地址）`
    }
  }
}

/**
 * 本地模拟提取
 * 用于无后端环境演示：未上传名单、API 未配置、或接口调用失败时兜底。
 * 传入 persons 时按名单人员生成；未传时生成一组内置示例人员。
 */
export function mockExtraction(persons) {
  const areas = ['杏花岭区', '小店区', '迎泽区', '万柏林区', '晋源区', '尖草坪区', '古交市']
  const places = ['长风街与解放路交叉口', '太原南站出站口', '柳巷商业街', '五一路地铁站B口',
    '青年路与新建路交汇处', '滨河体育中心西门', '府西街电子城', '迎泽公园东门',
    '亲贤北街茂业天地', '学府街山西大学东门']
  const hours = ['07:42:15', '09:18:03', '11:05:47', '13:26:31', '15:50:12', '18:33:56', '20:11:24', '22:47:09']

  // 无名单时使用内置示例人员，保证点击即可看到完整效果
  const demoPersons = [
    { 姓名: '张伟' }, { 姓名: '李静' }, { 姓名: '王强' },
    { 姓名: '刘洋' }, { 姓名: '陈静' }, { 姓名: '杨帆' }
  ]
  const list = persons && persons.length ? persons : demoPersons

  const records = []
  list.slice(0, 20).forEach((p, idx) => {
    const name = p['姓名'] || p['name'] || p['人员'] || `人员${idx + 1}`
    const count = 2 + (idx % 4)
    for (let i = 0; i < count; i++) {
      records.push({
        time: `2026-10-${String(10 + (idx % 15)).padStart(2, '0')} ${hours[(idx + i) % hours.length]}`,
        location: places[(idx * 3 + i) % places.length],
        photo: '',
        region: areas[(idx + i * 2) % areas.length],
        person: name
      })
    }
  })
  return records
}
