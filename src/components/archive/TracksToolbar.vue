<template>
  <div class="tracks-toolbar">
    <div class="toolbar-left">
      <div class="filter-group">
        <select v-model="filterRegion" class="filter-select">
          <option value="">全部区域</option>
          <option v-for="r in regionOptions" :key="r" :value="r">{{ r }}</option>
        </select>
        <select v-model="filterPerson" class="filter-select">
          <option value="">全部人员</option>
          <option v-for="p in personOptions" :key="p" :value="p">{{ p }}</option>
        </select>
        <input v-model="keyword" class="filter-input" type="text" placeholder="搜索时间 / 地点…" />
      </div>
      <span class="result-count">共 {{ shown }} 条{{ shown !== total ? ` / ${total}` : '' }}</span>
    </div>
    <div class="toolbar-right">
      <button class="export-btn" :disabled="!shown" @click="$emit('export-zip')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        导出 ZIP（按人）
      </button>
      <button class="export-btn" :disabled="!shown" @click="$emit('export-xlsx')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        导出 XLSX
      </button>
      <button class="export-btn" :disabled="!shown" @click="$emit('export-csv')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        导出 CSV
      </button>
    </div>
  </div>
</template>

<script setup>
// 轨迹列表工具条：区域 / 人员 / 关键字筛选 + 导出入口（筛选值双向绑定回视图）
const filterRegion = defineModel('filterRegion', { type: String, default: '' })
const filterPerson = defineModel('filterPerson', { type: String, default: '' })
const keyword = defineModel('keyword', { type: String, default: '' })

defineProps({
  regionOptions: { type: Array, default: () => [] },
  personOptions: { type: Array, default: () => [] },
  shown: { type: Number, default: 0 },
  total: { type: Number, default: 0 }
})
defineEmits(['export-zip', 'export-xlsx', 'export-csv'])
</script>

<style scoped>
.tracks-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.toolbar-left { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.filter-group { display: flex; gap: 8px; flex-wrap: wrap; }
.filter-select, .filter-input {
  height: 36px; padding: 0 12px; border-radius: 9px;
  background: rgba(0, 212, 255, 0.05); border: 1px solid rgba(0, 212, 255, 0.18);
  color: var(--text-primary); font-size: 13px; font-family: inherit; transition: all 0.25s;
}
.filter-select option { background: #0a1120; color: var(--text-primary); }
.filter-input { width: 200px; }
.filter-select:focus, .filter-input:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 14px rgba(0, 212, 255, 0.18); }
.filter-input::placeholder { color: var(--text-muted); }
.result-count { font-size: 13px; color: var(--text-secondary); }
.toolbar-right { display: flex; gap: 9px; }
.export-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 16px; border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.3); background: rgba(0, 212, 255, 0.08);
  color: var(--text-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
  transition: all 0.2s; font-family: inherit;
}
.export-btn:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); background: rgba(0, 212, 255, 0.15); }
.export-btn:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
