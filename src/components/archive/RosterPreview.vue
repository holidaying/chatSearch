<template>
  <div class="roster-preview">
    <div class="preview-head">
      <span class="preview-title">名单预览（前 5 条）</span>
      <div class="preview-head-right">
        <span class="preview-cols">识别字段：{{ detectedKeys.name || '姓名未识别' }} / {{ detectedKeys.idCard || '身份证未识别' }} / {{ detectedKeys.phone || '手机号未识别' }}</span>
      </div>
    </div>
    <div class="preview-table-wrap">
      <table class="preview-table">
        <thead>
          <tr>
            <th v-for="h in roster.headers" :key="h">{{ h }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in roster.rows.slice(0, 5)" :key="i">
            <td v-for="h in roster.headers" :key="h">{{ formatCell(r[h]) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
defineProps({
  roster: { type: Object, required: true },
  detectedKeys: { type: Object, required: true }
})

function formatCell(v) {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toLocaleString('zh-CN', { hour12: false })
  return String(v)
}
</script>

<style scoped>
.roster-preview { border-top: 1px solid rgba(0, 212, 255, 0.1); padding: 16px 22px 18px; }
.preview-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 10px; flex-wrap: wrap; }
.preview-title { font-size: 13px; font-weight: 700; color: var(--text-secondary); letter-spacing: 1px; }
.preview-cols { font-size: 12px; color: var(--text-muted); }
.preview-table-wrap { overflow-x: auto; border-radius: 10px; border: 1px solid rgba(0, 212, 255, 0.1); }
.preview-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.preview-table th {
  padding: 9px 14px; text-align: left; white-space: nowrap;
  background: rgba(0, 212, 255, 0.07); color: var(--text-secondary);
  font-size: 12px; font-weight: 700; letter-spacing: 0.5px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.12);
}
.preview-table td {
  padding: 9px 14px; color: var(--text-primary); white-space: nowrap;
  border-bottom: 1px solid rgba(0, 212, 255, 0.05); max-width: 220px; overflow: hidden; text-overflow: ellipsis;
}
.preview-table tbody tr:last-child td { border-bottom: none; }
.preview-table tbody tr:hover { background: rgba(0, 212, 255, 0.04); }
</style>
