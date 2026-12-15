<template>
  <div
    class="drop-zone"
    :class="{ dragging, 'has-file': !!rowCount }"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
    @click="triggerPick"
  >
    <input ref="fileInput" type="file" :accept="ACCEPT_ATTR" class="file-input" @change="onPick" />
    <template v-if="!rowCount">
      <div class="dz-icon">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="9" y1="13" x2="15" y2="13"/>
          <line x1="9" y1="17" x2="13" y2="17"/>
        </svg>
      </div>
      <div class="dz-title">拖拽文件到此处，或<span class="dz-link">点击选择</span></div>
      <div class="dz-desc">支持 .csv / .xls / .xlsx 格式的人员名单批量信息</div>
    </template>
    <template v-else>
      <div class="dz-icon ok">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <polyline points="9 15 11 17 15 13"/>
        </svg>
      </div>
      <div class="dz-title">{{ fileName }}</div>
      <div class="dz-desc">
        {{ rowCount }} 条人员记录 · {{ formatSize(size) }} · 点击可重新选择
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { ACCEPT_ATTR } from '@/utils/excel'
import { formatSize } from '@/utils/format'

defineProps({
  fileName: { type: String, default: '' },
  rowCount: { type: Number, default: 0 },
  size: { type: Number, default: 0 }
})
const emit = defineEmits(['file'])

const fileInput = ref(null)
const dragging = ref(false)

function triggerPick() {
  fileInput.value?.click()
}

function onPick(e) {
  const f = e.target.files?.[0]
  if (f) emit('file', f)
  e.target.value = ''
}

function onDrop(e) {
  dragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) emit('file', f)
}
</script>

<style scoped>
.drop-zone {
  position: relative;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; min-height: 190px; padding: 26px 20px; cursor: pointer;
  border: 2px dashed rgba(0, 212, 255, 0.3); border-radius: 14px;
  background: rgba(0, 212, 255, 0.03);
  transition: all 0.25s;
}
.drop-zone:hover { border-color: var(--primary); background: rgba(0, 212, 255, 0.07); }
.drop-zone.dragging { border-color: var(--secondary); background: rgba(0, 255, 136, 0.08); box-shadow: 0 0 24px rgba(0,255,136,0.15); }
.drop-zone.has-file { border-style: solid; border-color: rgba(0, 255, 136, 0.4); background: rgba(0, 255, 136, 0.04); }
.file-input { display: none; }
.dz-icon {
  width: 62px; height: 62px; border-radius: 16px;
  background: rgba(0, 212, 255, 0.08); border: 1.5px solid rgba(0, 212, 255, 0.2);
  display: flex; align-items: center; justify-content: center; color: var(--primary);
}
.dz-icon.ok { background: rgba(0, 255, 136, 0.08); border-color: rgba(0, 255, 136, 0.25); color: var(--secondary); }
.dz-title { font-size: 15px; font-weight: 700; color: var(--text-primary); }
.dz-link { color: var(--primary); text-decoration: underline; }
.dz-desc { font-size: 13px; color: var(--text-secondary); text-align: center; line-height: 1.6; }
</style>
