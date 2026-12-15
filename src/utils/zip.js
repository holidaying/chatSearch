/**
 * 极简 ZIP 打包（STORE 直存，不压缩）
 *
 * 为什么自己写：只需要把若干文本/二进制文件打成一个 zip 让浏览器下载，
 * 引入 jszip 会增加 100KB+ 依赖；这里用 ZIP 的 store 模式（method=0）直接拼，
 * 兼容 Windows 资源管理器 / macOS 归档工具 / 7-Zip。
 *
 * 用法：const blob = buildZip([{ name: 'a.csv', data: '文本或 Uint8Array' }])
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

function toBytes(data) {
  if (data instanceof Uint8Array) return data
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  return new TextEncoder().encode(String(data ?? ''))
}

/** 本地时间 → ZIP 用的 DOS 日期时间 */
function dosDateTime(d = new Date()) {
  const time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1F)
  const date = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F)
  return { time, date }
}

/**
 * @param {Array<{name: string, data: string|Uint8Array|ArrayBuffer}>} files
 * @param {Date} [when] 归档内记录的修改时间
 * @returns {Blob}
 */
export function buildZip(files = [], when = new Date()) {
  const { time, date } = dosDateTime(when)
  const chunks = []
  const central = []
  let offset = 0

  files.forEach((f) => {
    const nameBytes = new TextEncoder().encode(String(f.name || 'file.txt').replace(/^\/+/, ''))
    const data = toBytes(f.data)
    const crc = crc32(data)

    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true) // 本地文件头签名
    lv.setUint16(4, 20, true)          // version needed
    lv.setUint16(6, 0x0800, true)      // flag：文件名 UTF-8
    lv.setUint16(8, 0, true)           // method = 0（store）
    lv.setUint16(10, time, true)
    lv.setUint16(12, date, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)

    chunks.push(local, data)

    const cd = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true) // 中央目录签名
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, date, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)  // 本地头偏移
    cd.set(nameBytes, 46)
    central.push(cd)

    offset += local.length + data.length
  })

  const centralSize = central.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)  // 中央目录结束签名
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  return new Blob([...chunks, ...central, end], { type: 'application/zip' })
}

/** 触发浏览器下载 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
