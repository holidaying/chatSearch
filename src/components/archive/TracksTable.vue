<template>
  <div class="tracks-table-wrap">
    <table class="tracks-table">
      <thead>
        <tr>
          <th class="col-idx">#</th>
          <th class="col-time">时间</th>
          <th class="col-loc">地点</th>
          <th class="col-photo">照片</th>
          <th class="col-region">区域</th>
          <th class="col-person">人员</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in rows" :key="i" @click="$emit('open', r)">
          <td class="td-idx">{{ i + 1 }}</td>
          <td class="td-time font-mono">{{ r.time || '—' }}</td>
          <td class="td-loc">{{ r.location || '—' }}</td>
          <td class="td-photo">
            <PhotoCell :record="r" :state="photoState(r)" @mark="st => $emit('mark', r, st)" />
          </td>
          <td class="td-region">
            <span v-if="r.region" class="region-tag">{{ r.region }}</span>
            <span v-else class="muted">—</span>
          </td>
          <td class="td-person">{{ r.person || '—' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import PhotoCell from './PhotoCell.vue'

defineProps({
  // 已筛选后的轨迹行
  rows: { type: Array, default: () => [] },
  // 图片加载状态读取函数（由名单缓存提供）
  photoState: { type: Function, required: true }
})
defineEmits(['open', 'mark'])
</script>

<style scoped>
.tracks-table-wrap { overflow: auto; max-height: 56vh; border-radius: 12px; border: 1px solid rgba(0, 212, 255, 0.12); }
.tracks-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tracks-table thead th {
  position: sticky; top: 0; z-index: 2;
  padding: 11px 14px; text-align: left; white-space: nowrap;
  background: rgba(10, 18, 33, 0.98); color: var(--primary);
  font-size: 12px; font-weight: 700; letter-spacing: 1px;
  border-bottom: 1px solid rgba(0, 212, 255, 0.2);
}
.tracks-table tbody td { padding: 10px 14px; border-bottom: 1px solid rgba(0, 212, 255, 0.05); vertical-align: middle; }
.tracks-table tbody tr { cursor: pointer; transition: background 0.15s; }
.tracks-table tbody tr:hover { background: rgba(0, 212, 255, 0.05); }
.td-idx { width: 46px; color: var(--text-muted); font-size: 12px; }
.td-time { color: var(--text-primary); font-size: 12.5px; white-space: nowrap; }
.td-loc { color: var(--text-primary); max-width: 320px; }
.td-region { white-space: nowrap; }
.td-person { color: var(--text-secondary); white-space: nowrap; }
.muted { color: var(--text-muted); }
.region-tag {
  display: inline-block; padding: 3px 10px; border-radius: 999px;
  background: rgba(0, 255, 136, 0.08); border: 1px solid rgba(0, 255, 136, 0.22);
  color: var(--secondary); font-size: 12px; font-weight: 600;
}
</style>
