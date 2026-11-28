/**
 * 字节数 → 可读大小（B/KB/MB/GB）
 * 合并自 ArchiveView 与 ImageLightbox 的两份实现，二者对 0/undefined 输出一致（均为 "0 B"）
 */
export function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes || 1) / Math.log(1024)), units.length - 1)
  return `${((bytes || 0) / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}
