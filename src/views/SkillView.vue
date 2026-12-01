<template>
  <div class="skill-page">
    <AppHeader active="skill">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">技能管理</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <section class="panel bar-panel">
        <div class="search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input v-model.trim="kw" placeholder="搜索技能名称 / 描述 / 标签" />
          <button v-if="kw" class="s-clear" type="button" @click="kw = ''">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div class="tail">
          <span class="stat"><b>{{ skills.length }}</b> 个技能 · 已发布 {{ publishedCount }}</span>
          <button class="refresh-btn" type="button" :disabled="loading" @click="load()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            {{ loading ? '加载中…' : '刷新' }}
          </button>
        </div>
      </section>

      <p v-if="error" class="err-bar">{{ error }}</p>

      <section class="panel">
        <div v-if="loading && !skills.length" class="grid">
          <div v-for="i in 6" :key="i" class="skel skeleton" />
        </div>
        <div v-else-if="!skills.length" class="empty">
          {{ error ? '未能获取到技能数据' : '中枢还没有技能数据' }}
        </div>
        <div v-else-if="!filteredList.length" class="empty">没有匹配「{{ kw }}」的技能</div>
        <div v-else class="cards">
          <article v-for="s in filteredList" :key="s.id" class="card">
            <header class="card-head">
              <h3 class="card-name">{{ s.name }}</h3>
              <span class="chip" :class="s.statusTone">{{ s.statusLabel }}</span>
              <span v-if="s.version" class="chip ver">{{ s.version }}</span>
            </header>
            <p class="card-meta">
              <span v-if="s.skillId && s.skillId !== s.name" class="mono">{{ s.skillId }}</span>
              <span v-if="s.ownerName">· {{ s.ownerName }}</span>
              <span v-if="s.publishTime">· 发布于 {{ s.publishTime }}</span>
            </p>
            <p class="card-desc">{{ s.description || '暂无描述' }}</p>
            <footer v-if="s.tags.length" class="card-tags">
              <span v-for="t in s.tags" :key="t" class="tag">{{ t }}</span>
            </footer>
          </article>
        </div>
      </section>

      <section class="panel note">
        <h4>说明</h4>
        <ul>
          <li>技能数据全部来自中枢管理系统（当前中枢地址：<code>{{ hubBase }}</code>），本页面仅供查看，不提供新增、编辑、发布或下架操作。</li>
          <li>登录本系统时会自动登录中枢并保存 <code>Admin-Token</code>；若中枢账号没有技能管理权限或登录失败，这里会给出具体原因。</li>
          <li>列表一次拉取 100 条，搜索为本地过滤，不重复请求接口。</li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { requestHubSkills } from '@/api/skill'
import { useChatStore } from '@/composables/useChatStore'

const { state } = useChatStore()
const hubBase = computed(() => state.settings?.hubApiUrl || '/hub-api')

const skills = ref([])
const kw = ref('')
const loading = ref(false)
const error = ref('')

const publishedCount = computed(() => skills.value.filter((s) => s.status === 1).length)

const filteredList = computed(() => {
  const k = kw.value.toLowerCase()
  if (!k) return skills.value
  return skills.value.filter((s) =>
    [s.name, s.skillId, s.description, s.ownerName, ...s.tags].join(' ').toLowerCase().includes(k)
  )
})

async function load() {
  loading.value = true
  error.value = ''
  const res = await requestHubSkills({ apiUrl: hubBase.value })
  if (res.ok) {
    skills.value = res.skills
  } else {
    error.value = res.error
  }
  loading.value = false
}

onMounted(load)
</script>

<style scoped>
.skill-page { min-height: 100vh; }
.content-wrapper {
  position: relative;
  z-index: 2;
  max-width: 1320px;
  margin: 0 auto;
  padding: 20px 24px 48px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.panel {
  background: rgba(8, 11, 22, 0.85);
  border: 1px solid rgba(0, 212, 255, 0.18);
  border-radius: 14px;
  padding: 16px 18px;
  backdrop-filter: blur(8px);
}
.bar-panel { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.search {
  flex: 1;
  min-width: 260px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid rgba(0, 212, 255, 0.24);
  border-radius: 10px;
  background: rgba(4, 8, 18, 0.6);
  color: var(--text-muted);
}
.search input { flex: 1; border: none; background: transparent; color: var(--text-primary); font-size: 13.5px; padding: 10px 0; outline: none; }
.s-clear { border: none; background: transparent; color: var(--text-muted); cursor: pointer; display: grid; place-items: center; }
.s-clear:hover { color: var(--primary); }
.tail { display: flex; align-items: center; gap: 14px; }
.stat { font-size: 12.5px; color: var(--text-muted); }
.stat b { color: var(--primary); font-weight: 600; }
.refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  padding: 8px 14px;
  border-radius: 9px;
  border: 1px solid rgba(0, 212, 255, 0.35);
  background: rgba(0, 212, 255, 0.08);
  color: var(--primary);
  cursor: pointer;
}
.refresh-btn:hover:not(:disabled) { background: rgba(0, 212, 255, 0.16); }
.refresh-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.err-bar { font-size: 12.5px; color: var(--error); }
.empty { font-size: 13px; color: var(--text-muted); padding: 26px 0; text-align: center; line-height: 1.7; }

.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }
.skel { height: 118px; border-radius: 12px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }
.card {
  border: 1px solid rgba(0, 212, 255, 0.16);
  background: rgba(10, 16, 34, 0.72);
  border-radius: 12px;
  padding: 14px 15px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.card-name { font-size: 14.5px; font-weight: 600; color: var(--text-primary); }
.chip { font-size: 11px; padding: 1px 7px; border-radius: 20px; border: 1px solid rgba(0, 212, 255, 0.35); color: var(--primary); }
.chip.gray { border-color: rgba(184, 212, 238, 0.28); color: var(--text-muted); }
.chip.green { border-color: rgba(0, 255, 136, 0.4); color: var(--secondary); }
.chip.amber { border-color: rgba(255, 178, 0, 0.42); color: #ffb200; }
.chip.ver { font-family: Consolas, monospace; }
.card-meta { font-size: 11px; color: var(--text-muted); display: flex; flex-wrap: wrap; gap: 5px; }
.card-meta .mono { font-family: Consolas, monospace; }
.card-desc {
  font-size: 12.5px;
  color: var(--text-secondary);
  line-height: 1.65;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.card-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.tag { font-size: 11px; padding: 1px 7px; border-radius: 5px; background: rgba(0, 212, 255, 0.1); color: var(--primary); }

.note h4 { font-size: 13.5px; color: var(--text-secondary); margin-bottom: 8px; }
.note ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 5px; }
.note li { font-size: 12px; color: var(--text-muted); line-height: 1.65; }
.note code { font-family: Consolas, monospace; color: var(--primary); }
</style>
