<template>
  <div class="agent-page">
    <AppHeader active="agent">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">智能体</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <!-- 工具条 -->
      <section class="panel bar-panel">
        <div class="search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input v-model.trim="kw" placeholder="搜索智能体名称 / 简介 / 标签 / 预设问题" />
          <button v-if="kw" class="s-clear" type="button" @click="kw = ''">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="cats">
          <button class="cat" :class="{ on: !cat }" type="button" @click="cat = ''">全部</button>
          <button
            v-for="c in categories"
            :key="c"
            class="cat"
            :class="{ on: cat === c }"
            type="button"
            @click="cat = c"
          >{{ c }}</button>
        </div>
        <div class="tail">
          <span class="stat"><b>{{ list.length }}</b> / {{ agents.length }} 个智能体</span>
          <button class="mgr-btn" type="button" @click="mgrOpen = true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            管理智能体
          </button>
        </div>
      </section>

      <p v-if="error" class="err-bar">{{ error }}</p>

      <!-- 骨架 -->
      <section v-if="loading" class="grid">
        <div v-for="i in 8" :key="i" class="skel skeleton"></div>
      </section>

      <!-- 两组分区：通用智能体 / 业务智能体（中枢平台拉取即业务智能体），各组下面是卡片列表 -->
      <template v-else-if="list.length">
        <section v-for="g in groups" :key="g.key" class="group">
          <header class="g-head">
            <h2 class="g-title">{{ g.label }}</h2>
            <span class="g-count">{{ g.items.length }}</span>
            <p v-if="g.tip" class="g-tip">{{ g.tip }}</p>
          </header>

          <div v-if="g.items.length" class="grid">
            <article
              v-for="a in g.items"
              :key="a.id"
              class="card"
              :class="{ used: usedIds.has(a.id) }"
              @click="enter(a)"
            >
              <div class="c-top">
                <span class="c-icon" v-html="a.icon"></span>
                <div class="c-head">
                  <h3 class="c-name">{{ a.name }}</h3>
                  <span class="c-cat">{{ a.category }}</span>
                </div>
                <span v-if="g.key !== 'hub'" class="c-use">
                  开始对话
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
                  </svg>
                </span>
              </div>

              <p class="c-desc">{{ a.description }}</p>

              <div class="c-tags">
                <span v-for="t in a.tags" :key="t" class="tag">{{ t }}</span>
              </div>

              <div class="c-foot">
                <span v-if="a.capabilities?.thinking" class="cap think">思考模式</span>
                <span v-if="a.capabilities?.vision" class="cap vision">图片理解</span>
                <span v-if="varCount(a)" class="cap vars">变量 {{ varCount(a) }}</span>
                <span v-if="originOf(a)" class="cap" :class="originOf(a).cls">{{ originOf(a).label }}</span>
                <span v-if="g.key === 'hub'" class="cap hub">中枢下发</span>
                <span v-if="difyLabel(a)" class="cap remote" v-text="difyLabel(a)" />
                <span v-if="usedIds.has(a.id)" class="cap used">已有会话</span>
              </div>

              <div v-if="g.key === 'hub'" class="c-acts">
                <button class="c-go" type="button" title="创建会话并进入聊天助手" @click.stop="enter(a)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 20l1-4.9a8.4 8.4 0 1 1 17-3.6z" />
                  </svg>
                  开始对话
                </button>
                <span class="c-gap"></span>
                <button
                  class="c-bind"
                  :class="{ bound: isBound(a.id) }"
                  type="button"
                  :title="isBound(a.id) ? '已绑定本地 Dify 运行时，点击修改' : '为该业务智能体绑定 Dify 应用（引用模型配置或直接填 appKey）'"
                  @click.stop="openBind(a)"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 3v6M15 3v6" /><path d="M6 9h12v3a6 6 0 0 1-12 0z" /><path d="M12 18v3" />
                  </svg>
                  {{ isBound(a.id) ? '已接入 Dify' : '接入 Dify' }}
                </button>
              </div>
            </article>
          </div>
          <p v-else class="g-empty">{{ emptyTip(g.key) }}</p>
        </section>
      </template>

      <section v-else class="empty">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 12h8" />
        </svg>
        <p>没有匹配「{{ kw || cat }}」的智能体</p>
        <button type="button" @click="kw = ''; cat = ''">重置筛选</button>
      </section>

      <p class="note">
        智能体分两组：<b>通用智能体</b>（报告 / 写作 / 质检）由本系统维护，可在「管理智能体」中新增、编辑、删除或恢复默认；
        <b>业务智能体</b>从中枢管理系统「智能体管理」拉取（默认 <span class="font-mono">{{ DEFAULT_HUB_API_URL }}</span>，
        可在右上角设置中改「中枢地址」，需已登录中枢）。点击卡片会创建带 agentId 的会话并跳转聊天助手；
        若智能体的系统提示词里写了 <span class="font-mono">{{ VAR_SAMPLE }}</span> 占位符，进入会话时会先弹窗填写，填写结果会替换进提示词后再送给大模型。
        业务智能体可点击卡片上的「接入 Dify」绑定 Dify 应用（引用「设置大模型」里的 Dify 配置或直接填 appKey），
        绑定只存在本浏览器并与中枢数据合并生效，不会回写中枢。
      </p>
    </div>

    <AgentManager :open="mgrOpen" @close="mgrOpen = false" @toast="toast" />

    <HubBindDialog :open="bindOpen" :agent="bindAgent" @close="bindOpen = false" @toast="toast" />

    <Transition name="toast">
      <div v-if="tip" class="page-toast">{{ tip }}</div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import AgentManager from '@/components/AgentManager.vue'
import HubBindDialog from '@/components/HubBindDialog.vue'
import { useChatStore } from '@/composables/useChatStore'
import { agentCategories, splitAgentGroups, DEFAULT_HUB_API_URL } from '@/api/agent'
import { varSpecs, agentRuntime } from '@/composables/useAgentVars'
import { ensureBindsLoaded, isBound } from '@/utils/hubBindStore'

const router = useRouter()
const { state, openAgentSession, initChat, ensureAgents } = useChatStore()

const kw = ref('')
const cat = ref('')
/** 说明文案里的占位符示例（写在模板里会被 Vue 当成插值语法，故抽成常量） */
const VAR_SAMPLE = '{{变量名}}'
const loading = ref(true)
const error = ref('')
const mgrOpen = ref(false)
const tip = ref('')
const bindOpen = ref(false)
const bindAgent = ref(null)

let tipTimer = null
function toast(payload) {
  tip.value = typeof payload === 'string' ? payload : String(payload?.text ?? '')
  if (!tip.value) return
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => { tip.value = '' }, 2400)
}

/** 打开中枢业务智能体的本地 Dify 绑定弹窗（不触发卡片的进入会话） */
function openBind(a) {
  if (!a) return
  bindAgent.value = a
  bindOpen.value = true
}

/** 通用 + 中枢业务智能体，与聊天输入框的智能体候选共用同一份缓存 */
const agents = computed(() => state.agents)
const categories = computed(() => agentCategories(agents.value))
const usedIds = computed(() => new Set(state.sessions.map((s) => s.agentId).filter(Boolean)))

/** 需填写的变量个数（提示词 {{变量}} ∪ 中枢 declare 声明），卡片上做角标提示 */
function varCount(a) {
  return a ? varSpecs(a).length : 0
}

/** Dify 运行时角标（中枢 config 内联 或 本地绑定 / 「设置大模型」的 Dify 条目），非 Dify 返回空串 */
function difyLabel(a) {
  const rt = agentRuntime(a)
  if (rt.kind !== 'dify') return ''
  const base = rt.appType === 'workflow' ? 'Dify 工作流' : 'Dify 智能体'
  return isBound(a?.id) ? `${base} · 本地` : base
}

/** 来源标识：已修改 / 自建 / 外部接口（出厂未改不标注，中枢下发的也不标注） */
function originOf(a) {
  if (!a || a.source === 'hub' || a.source === 'remote') {
    return a?.source === 'remote' ? { cls: 'remote', label: '接口下发' } : null
  }
  if (a.builtin) return a.dirty ? { cls: 'dirty', label: '已修改' } : null
  return { cls: 'custom', label: '自建' }
}

const list = computed(() => {
  const q = kw.value.toLowerCase()
  return agents.value.filter((a) => {
    if (cat.value && a.category !== cat.value) return false
    if (!q) return true
    return `${a.name} ${a.description} ${(a.tags || []).join(' ')} ${(a.presetQuestions || []).join(' ')}`
      .toLowerCase().includes(q)
  })
})

/** 两组分区：组内仍受搜索框与分类 Tab 过滤，中枢拉取的默认归业务组 */
const groups = computed(() => splitAgentGroups(list.value))

/** 空态文案要区分「被筛选掉」和「这组本来就没有」 */
function emptyTip(key) {
  if (kw.value || cat.value) return '该组没有匹配当前搜索 / 分类的智能体'
  return key === 'hub'
    ? '中枢平台暂无可用的业务智能体，可在「设置 → 中枢地址」检查后重试'
    : '本系统暂无通用智能体，可在「管理智能体」中新增或恢复默认'
}

async function load(force = false) {
  loading.value = true
  error.value = ''
  await ensureAgents(force)
  if (state.agentsError) error.value = `${state.agentsError}（通用智能体不受影响）`
  loading.value = false
}

async function enter(a) {
  await openAgentSession(a.id)
  router.push({ path: '/chat', query: { agent: a.id } })
}

onMounted(async () => {
  ensureBindsLoaded()
  await initChat()
  await load()
})
</script>

<style scoped>
.agent-page {
  min-height: 100vh;
  display: flex; flex-direction: column;
  background:
    radial-gradient(ellipse 80% 50% at 15% -5%, rgba(0, 212, 255, 0.10) 0%, transparent 60%),
    radial-gradient(ellipse 60% 45% at 90% 10%, rgba(0, 255, 136, 0.05) 0%, transparent 60%),
    var(--background);
}
.agent-page::before {
  content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 0;
  background-image:
    linear-gradient(rgba(0, 212, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, 0.03) 1px, transparent 1px);
  background-size: 48px 48px;
}
.content-wrapper {
  flex: 1; display: flex; flex-direction: column; gap: 18px;
  padding: 22px 40px 48px; max-width: 1440px; width: 100%; margin: 0 auto;
  box-sizing: border-box; position: relative; z-index: 1;
}
.panel {
  background: rgba(8, 11, 22, 0.85);
  border: 1px solid rgba(0, 212, 255, 0.18);
  border-radius: 16px;
  backdrop-filter: blur(16px);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.4);
}

/* 工具条 */
.bar-panel { padding: 14px 18px; display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.search {
  display: flex; align-items: center; gap: 8px; min-width: 300px; flex: 1;
  height: 38px; padding: 0 12px; border-radius: 10px;
  background: rgba(4, 8, 18, 0.6); border: 1px solid rgba(0, 212, 255, 0.18); color: var(--text-muted);
}
.search:focus-within { border-color: var(--primary); color: var(--primary); }
.search input {
  flex: 1; min-width: 0; background: transparent; border: 0; outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 13.5px;
}
.search input::placeholder { color: var(--text-muted); }
.s-clear { background: transparent; border: 0; color: var(--text-muted); cursor: pointer; display: flex; }
.s-clear:hover { color: var(--accent); }
.cats { display: flex; gap: 7px; flex-wrap: wrap; }
.cat {
  padding: 6px 13px; border-radius: 999px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.2);
  color: var(--text-secondary); font-family: inherit; font-size: 12.5px; transition: all 0.2s;
}
.cat:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.5); }
.cat.on {
  color: #04101c; font-weight: 600;
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  border-color: transparent;
}
.tail { margin-left: auto; display: flex; align-items: center; gap: 14px; }
.stat { font-size: 12.5px; color: var(--text-muted); white-space: nowrap; }
.stat b { color: var(--secondary); font-size: 15px; font-family: 'JetBrains Mono', Consolas, monospace; }
.mgr-btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 14px; border-radius: 9px; cursor: pointer;
  background: rgba(0, 212, 255, 0.08); border: 1px solid rgba(0, 212, 255, 0.3);
  color: var(--primary); font-family: inherit; font-size: 12.8px; transition: all 0.2s;
}
.mgr-btn:hover { background: rgba(0, 212, 255, 0.16); border-color: var(--primary); color: #9DE8FF; }

.err-bar {
  margin: 0; padding: 9px 14px; border-radius: 10px; font-size: 12.8px;
  background: rgba(255, 107, 53, 0.1); border: 1px solid rgba(255, 107, 53, 0.32); color: var(--accent);
}

/* 卡片网格 */
/* 分组：通用 / 业务，各组标题下挂自己的卡片列表 */
.group + .group { margin-top: 24px; }
.g-head { display: flex; align-items: baseline; gap: 9px; margin: 0 0 12px; }
.g-title { margin: 0; font-size: 14px; font-weight: 600; color: #E6EDF7; letter-spacing: .4px; }
.g-count {
  font-size: 11px; padding: 1px 7px; border-radius: 999px;
  background: rgba(76, 141, 255, .14); color: #8FB8FF; border: 1px solid rgba(76, 141, 255, .28);
}
.g-tip { margin: 0; font-size: 11.5px; color: #6F829C; }
.g-empty {
  margin: 0; padding: 18px; border-radius: 12px; font-size: 12.5px; color: #8296B0;
  border: 1px dashed rgba(255, 255, 255, .1); background: rgba(255, 255, 255, .02);
}

.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.skel { height: 176px; border-radius: 14px; }
.card {
  position: relative; padding: 18px; border-radius: 14px; cursor: pointer;
  background: rgba(8, 11, 22, 0.85); border: 1px solid rgba(0, 212, 255, 0.18);
  backdrop-filter: blur(12px); transition: all 0.25s; overflow: hidden;
  display: flex; flex-direction: column; gap: 11px;
  animation: fade-in-up 0.35s ease both;
}
.card::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.08), transparent 55%);
  transition: opacity 0.25s;
}
.card:hover {
  transform: translateY(-3px); border-color: rgba(0, 212, 255, 0.46);
  box-shadow: 0 12px 34px rgba(0, 212, 255, 0.16);
}
.card:hover::after { opacity: 1; }
.card.used { border-color: rgba(0, 255, 136, 0.3); }

.c-top { display: flex; align-items: flex-start; gap: 12px; }
.c-icon {
  width: 42px; height: 42px; border-radius: 12px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: rgba(0, 212, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.26); color: var(--primary);
}
.c-icon :deep(svg) { width: 21px; height: 21px; }
.card:hover .c-icon { color: var(--secondary); border-color: rgba(0, 255, 136, 0.4); background: rgba(0, 255, 136, 0.1); }
.c-head { flex: 1; min-width: 0; }
/* 名称最多两行，保证同组卡片高度一致、不参差 */
.c-name {
  margin: 0; font-size: 15.5px; font-weight: 600; color: var(--text-primary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.c-cat { font-size: 11.5px; color: var(--text-muted); }
/* 悬浮提示脱离文档流，不再挤占标题宽度 */
.c-use {
  position: absolute; top: 18px; right: 18px; z-index: 1;
  display: inline-flex; align-items: center; gap: 5px;
  padding-left: 26px; font-size: 12px; color: var(--primary);
  background: linear-gradient(90deg, transparent, rgba(8, 11, 22, 0.92) 42%);
  opacity: 0; transform: translateX(-6px); transition: all 0.25s; pointer-events: none;
}
/* 业务智能体的 Dify 接入入口独占一行，已绑定时高亮 */
.c-acts { display: flex; align-items: center; gap: 8px; }
/* 主操作（进入对话）靠左且高亮，绑定入口降为次要样式靠右，避免两个动作互相误点 */
.c-go {
  display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  background: rgba(0, 212, 255, 0.14); border: 1px solid rgba(0, 212, 255, 0.4);
  color: var(--primary); font-family: inherit; font-size: 12px; font-weight: 500;
  transition: all 0.2s;
}
.c-go:hover { background: rgba(0, 212, 255, 0.26); border-color: var(--primary); }
.c-gap { flex: 1; }
.c-bind {
  display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  background: rgba(179, 136, 255, 0.1); border: 1px solid rgba(179, 136, 255, 0.3);
  color: #B388FF; font-family: inherit; font-size: 12px; transition: all 0.2s;
}
.c-bind:hover { border-color: #B388FF; background: rgba(179, 136, 255, 0.2); color: #D6BCFF; }
.c-bind.bound {
  background: rgba(0, 255, 136, 0.12); border-color: rgba(0, 255, 136, 0.4); color: var(--secondary);
}
.card:hover .c-use { opacity: 1; transform: none; }
.c-desc {
  margin: 0; font-size: 12.8px; line-height: 1.7; color: var(--text-secondary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.c-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.c-foot { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 4px; }
.cap {
  font-size: 10.8px; padding: 2px 8px; border-radius: 999px;
  background: rgba(0, 212, 255, 0.08); border: 1px solid rgba(0, 212, 255, 0.2); color: var(--text-secondary);
}
.cap.think { color: var(--secondary); border-color: rgba(0, 255, 136, 0.32); background: rgba(0, 255, 136, 0.09); }
.cap.vision { color: #B388FF; border-color: rgba(179, 136, 255, 0.32); background: rgba(179, 136, 255, 0.1); }
.cap.hub { color: var(--primary); border-color: rgba(0, 212, 255, 0.34); background: rgba(0, 212, 255, 0.1); }
.cap.used { color: var(--accent); border-color: rgba(255, 107, 53, 0.34); background: rgba(255, 107, 53, 0.1); }
.cap.vars { color: #FFD166; border-color: rgba(255, 209, 102, 0.34); background: rgba(255, 209, 102, 0.1); }
.cap.dirty { color: #4CC9F0; border-color: rgba(76, 201, 240, 0.34); background: rgba(76, 201, 240, 0.1); }
.cap.custom { color: var(--secondary); border-color: rgba(0, 255, 136, 0.3); background: rgba(0, 255, 136, 0.08); }
.cap.remote { color: #B388FF; border-color: rgba(179, 136, 255, 0.3); background: rgba(179, 136, 255, 0.09); }

.page-toast {
  position: fixed; bottom: 34px; left: 50%; transform: translateX(-50%); z-index: 2300;
  padding: 10px 20px; border-radius: 999px;
  background: rgba(8, 14, 26, 0.96); border: 1px solid rgba(0, 255, 136, 0.36);
  color: var(--secondary); font-size: 12.8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
}
.toast-enter-active, .toast-leave-active { transition: all 0.24s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }

.empty {
  padding: 62px 20px; text-align: center; color: var(--text-muted);
  background: rgba(8, 11, 22, 0.6); border: 1px dashed rgba(0, 212, 255, 0.22); border-radius: 16px;
}
.empty svg { color: rgba(0, 212, 255, 0.4); }
.empty p { margin: 14px 0 18px; font-size: 13.5px; }
.empty button {
  height: 32px; padding: 0 18px; border-radius: 9px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.3);
  color: var(--primary); font-family: inherit; font-size: 12.8px;
}
.empty button:hover { background: rgba(0, 212, 255, 0.1); }

.note { margin: 4px 0 0; font-size: 12px; line-height: 1.8; color: var(--text-muted); }
.note .font-mono { color: var(--primary); }
</style>
