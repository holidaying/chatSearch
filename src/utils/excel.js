/**
 * Excel 解析与导出工具（基于 SheetJS）
 * 解析支持 .xls / .xlsx，导出支持 .xlsx 与 .csv
 */
import * as XLSX from 'xlsx'

export const ACCEPTED_EXT = ['xls', 'xlsx']
export const ACCEPT_ATTR = '.xls,.xlsx'

/** 校验文件扩展名 */
export function checkExtension(file) {
  const name = (file?.name || '').toLowerCase()
  const ext = name.split('.').pop()
  if (!ACCEPTED_EXT.includes(ext)) {
    return { ok: false, ext, msg: `仅支持 xls、xlsx 格式，当前文件为 .${ext || '未知'}` }
  }
  return { ok: true, ext }
}

/** 读取文件为 ArrayBuffer */
function readArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'))
    reader.readAsArrayBuffer(file)
  })
}

/** 把工作表二维数组转成对象数组（以首行为表头） */
function sheetToObjects(ws) {
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false })
  if (!matrix.length) return { headers: [], rows: [], matrix: [] }

  // 找到第一行非空行作为表头
  let headerIdx = matrix.findIndex(r => r.some(c => String(c).trim() !== ''))
  if (headerIdx === -1) return { headers: [], rows: [], matrix }

  const rawHeaders = matrix[headerIdx].map((h, i) => {
    const s = String(h ?? '').trim()
    return s || `列${i + 1}`
  })
  // 表头去重
  const seen = new Map()
  const headers = rawHeaders.map(h => {
    const n = (seen.get(h) || 0) + 1
    seen.set(h, n)
    return n > 1 ? `${h}_${n}` : h
  })

  const rows = matrix.slice(headerIdx + 1)
    .filter(r => r.some(c => String(c ?? '').trim() !== ''))
    .map(r => {
      const o = {}
      headers.forEach((h, i) => { o[h] = r[i] ?? '' })
      return o
    })

  return { headers, rows, matrix }
}

/**
 * 解析人员名单文件
 * @returns {Promise<{ headers: string[], rows: object[], sheetNames: string[], fileName: string, size: number }>}
 */
export async function parseRosterFile(file) {
  const buf = await readArrayBuffer(file)
  const wb = XLSX.read(buf, { type: 'array', cellDates: true })
  const sheetNames = wb.SheetNames || []
  if (!sheetNames.length) throw new Error('文件中未找到任何工作表')

  const { headers, rows } = sheetToObjects(wb.Sheets[sheetNames[0]])
  return { headers, rows, sheetNames, fileName: file.name, size: file.size }
}

/** 猜测人员主键列（姓名 / 身份证 / 手机号） */
export function detectPersonKeys(headers = []) {
  const find = (cands) => headers.find(h => cands.some(c => h.includes(c))) || ''
  return {
    name: find(['姓名', '名字', '人员', 'name']),
    idCard: find(['身份证', '证件号', 'idCard', 'idNumber']),
    phone: find(['手机', '电话', 'phone', 'mobile'])
  }
}

/** 构造一个极简的占位图（SVG DataURL），避免列表出现破图 */
export const PLACEHOLDER_IMG =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60" viewBox="0 0 80 60">
      <rect width="80" height="60" fill="#0d1524"/>
      <rect x="0.5" y="0.5" width="79" height="59" fill="none" stroke="#1f3a5c"/>
      <circle cx="40" cy="25" r="9" fill="none" stroke="#3d6a99" stroke-width="2"/>
      <path d="M22 48c0-7 8-10 18-10s18 3 18 10" fill="none" stroke="#3d6a99" stroke-width="2"/>
    </svg>`
  )

/**
 * 批量导出为 xlsx
 * @param {Array<object>} rows 数据行
 * @param {Array<{key:string,title:string}>} columns 列定义
 * @param {string} fileName 输出文件名（不含扩展名）
 * @param {string} sheetName 工作表名，默认「轨迹数据」；Excel 限制 31 字符且不含 []:*?/\
 */
export function exportXlsx(rows, columns, fileName, sheetName = '轨迹数据') {
  const aoa = [columns.map(c => c.title)]
  rows.forEach(r => aoa.push(columns.map(c => r[c.key] ?? '')))
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = columns.map(c => ({ wch: c.width || 16 }))
  const wb = XLSX.utils.book_new()
  const safeSheet = String(sheetName || '轨迹数据').replace(/[\\/*?[\]:]/g, '').slice(0, 31) || '轨迹数据'
  XLSX.utils.book_append_sheet(wb, ws, safeSheet)
  XLSX.writeFile(wb, `${fileName}.xlsx`)
}

/** 批量导出为 csv（带 BOM，Excel 打开不乱码） */
export function exportCsv(rows, columns, fileName) {
  const esc = (v) => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map(c => esc(c.title)).join(',')]
  rows.forEach(r => lines.push(columns.map(c => esc(r[c.key] ?? '')).join(',')))
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${fileName}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
