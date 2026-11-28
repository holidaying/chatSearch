/**
 * 会话列表按时间分组
 *
 * 边界规则（全部基于浏览器本地时区的「自然日」，而非裸时间差）：
 *   置顶 → 今天 → 昨天 → 近7天 → 近30天 → 更早
 * 用 startOfDay 的日序差判定，避免 23:59 → 00:01 这种跨天时刻被
 * Date.now()-ts 误算成「1 分钟前」而错误归入今天。
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** 本地时区某日零点时间戳 */
export function startOfDay(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * @param {Array} sessions 会话头数组
 * @param {number} now 参考时刻（便于测试注入）
 * @returns {Array<{key:string,label:string,items:Array}>} 仅返回非空分组，顺序即展示顺序
 */
export function groupSessionsByTime(sessions, now = Date.now()) {
  const list = Array.isArray(sessions) ? [...sessions] : []

  const buckets = {
    pinned: [],
    today: [],
    yesterday: [],
    week: [],
    month: [],
    earlier: []
  }

  const todayStart = startOfDay(now)
  list.forEach((s) => {
    const ts = Number(s?.updatedAt) || Number(s?.createdAt) || 0
    if (s?.pinned) {
      buckets.pinned.push({ ...s, _ts: ts })
      return
    }
    // 日序差：今天 0，昨天 1，以此类推
    const dayDiff = Math.floor((todayStart - startOfDay(ts)) / DAY_MS)
    if (!ts || Number.isNaN(dayDiff)) buckets.earlier.push({ ...s, _ts: ts })
    else if (dayDiff <= 0) buckets.today.push({ ...s, _ts: ts })
    else if (dayDiff === 1) buckets.yesterday.push({ ...s, _ts: ts })
    else if (dayDiff < 7) buckets.week.push({ ...s, _ts: ts })
    else if (dayDiff < 30) buckets.month.push({ ...s, _ts: ts })
    else buckets.earlier.push({ ...s, _ts: ts })
  })

  // 组内按更新时间降序（活跃会话置顶）
  const desc = (a, b) => (b._ts || 0) - (a._ts || 0)
  Object.values(buckets).forEach((arr) => arr.sort(desc))

  const order = [
    { key: 'pinned', label: '置顶', items: buckets.pinned },
    { key: 'today', label: '今天', items: buckets.today },
    { key: 'yesterday', label: '昨天', items: buckets.yesterday },
    { key: 'week', label: '近 7 天', items: buckets.week },
    { key: 'month', label: '近 30 天', items: buckets.month },
    { key: 'earlier', label: '更早', items: buckets.earlier }
  ]
  return order.filter((g) => g.items.length > 0)
}

/** 会话项右侧显示的相对时间：今天显示 HH:mm，昨天显示「昨天」，其余显示日期 */
export function relativeLabel(ts, now = Date.now()) {
  if (!ts) return ''
  const dayDiff = Math.floor((startOfDay(now) - startOfDay(ts)) / DAY_MS)
  const d = new Date(ts)
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (dayDiff <= 0) return hhmm
  if (dayDiff === 1) return '昨天'
  if (dayDiff < 7) return `${dayDiff} 天前`
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return sameYear ? `${mm}-${dd}` : `${d.getFullYear()}-${mm}-${dd}`
}
