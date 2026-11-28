<template>
  <div class="photo-cell" :class="record.photo ? 'state-' + state : 'state-none'">
    <!-- 有照片：真实图，加载中显示骨架，失败则露出占位底纹 -->
    <img
      v-if="record.photo"
      :src="record.photo"
      class="photo-thumb"
      :class="{ loading: state === 'loading', failed: state === 'failed' }"
      :alt="record.person || '轨迹照片'"
      loading="lazy"
      @load="$emit('mark', 'loaded')"
      @error="$emit('mark', 'failed')"
    />
    <!-- 加载中：骨架 shimmer -->
    <div v-if="record.photo && state === 'loading'" class="photo-skeleton"></div>
    <!-- 无照片：占位图 -->
    <img
      v-if="!record.photo"
      :src="PLACEHOLDER_IMG"
      class="photo-thumb placeholder"
      :alt="record.person || '无照片'"
    />
    <span v-if="!record.photo" class="photo-empty">无</span>
  </div>
</template>

<script setup>
import { PLACEHOLDER_IMG } from '@/utils/excel'

defineProps({
  record: { type: Object, required: true },
  // 由父级 photoState(record) 计算：loading | loaded | failed
  state: { type: String, default: 'loading' }
})
defineEmits(['mark'])
</script>

<style scoped>
.photo-cell { position: relative; width: 76px; height: 54px; }
/* 失败态的占位底纹（真实图隐藏后露出） */
.photo-cell::after {
  content: '';
  position: absolute; inset: 0; border-radius: 8px;
  border: 1px dashed rgba(0, 212, 255, 0.2);
  background: rgba(0, 212, 255, 0.03);
  opacity: 0; pointer-events: none; transition: opacity 0.2s;
}
.photo-cell.state-failed::after { opacity: 1; }
.photo-thumb {
  width: 76px; height: 54px; object-fit: cover; border-radius: 8px;
  border: 1px solid rgba(0, 212, 255, 0.18); background: rgba(0, 212, 255, 0.05); display: block;
}
.photo-thumb.loading { opacity: 0; }
/* 加载失败：隐藏破图，露出下方的占位底纹 */
.photo-thumb.failed { opacity: 0; }
.photo-thumb.placeholder { opacity: 0.55; border-style: dashed; }
.photo-skeleton {
  position: absolute; inset: 0; border-radius: 8px;
  border: 1px solid rgba(0, 212, 255, 0.12);
  background: linear-gradient(
    90deg,
    rgba(0, 212, 255, 0.05) 25%,
    rgba(0, 212, 255, 0.14) 50%,
    rgba(0, 212, 255, 0.05) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
.photo-empty {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 12px; color: var(--text-muted); pointer-events: none;
}
</style>
