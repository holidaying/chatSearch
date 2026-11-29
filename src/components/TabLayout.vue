<template>
  <div class="app">
    <!-- 搜索区（始终渲染，ResultsView fixed 浮在其上方） -->
    <div class="tab-content">
      <QueryView
        :result-tabs="resultTabs"
        :active-tab-id="activeTabId"
        :switch-tab="switchTab"
        :close-tab="closeTab"
        @search-done="onSearchDone"
      />
      <ResultsView
        v-if="activeTab.type === 'result'"
        :result-data="activeTab.data"
        :tab-label="activeTab.label"
        :result-tabs="resultTabs"
        :active-tab-id="activeTabId"
        :switch-tab="switchTab"
        :close-tab="closeTab"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import QueryView from '@/views/QueryView.vue'
import ResultsView from '@/views/ResultsView.vue'

const tabs = ref([
  { id: 'tab-query', type: 'query', label: '查询', count: 0 }
])
const activeTabId = ref('tab-query')

const activeTab = computed(() => tabs.value.find(t => t.id === activeTabId.value) || tabs.value[0])
const hasResultTabs = computed(() => tabs.value.some(t => t.type === 'result'))
const resultTabs = computed(() => tabs.value.filter(t => t.type === 'result'))

function switchTab(id) {
  activeTabId.value = id
}

function closeTab(id) {
  const idx = tabs.value.findIndex(t => t.id === id)
  if (idx <= 0) return
  tabs.value.splice(idx, 1)
  if (activeTabId.value === id) {
    activeTabId.value = tabs.value[Math.max(0, idx - 1)].id
  }
}

function onSearchDone({ keyword, results, sources, demo = false, workflow = '' }) {
  const id = `tab-result_${Date.now()}`
  const tab = {
    id,
    type: 'result',
    label: keyword,
    count: results.length,
    data: { keyword, results, sources, demo, workflow }
  }
  const existIdx = tabs.value.findIndex(t => t.label === keyword && t.type === 'result')
  if (existIdx !== -1) {
    tabs.value.splice(existIdx, 1)
    tabs.value.push(tab)
  } else {
    tabs.value.push(tab)
  }
  if (tabs.value.length > 20) tabs.value.splice(1, tabs.value.length - 20)
  activeTabId.value = id
}
</script>

<style scoped>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--background);
}
.tab-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
}
</style>
