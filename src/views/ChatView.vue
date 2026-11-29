<template>
  <div class="chat-page">
    <AppHeader active="chat">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">聊天助手</h1>
          <p class="navbar-sub">Chat Assistant</p>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <p v-if="state.error" class="err-bar">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        {{ state.error }}
        <button type="button" @click="state.error = ''">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </p>

      <div class="layout">
        <button
          v-if="!sideOpen"
          class="side-expand"
          type="button"
          title="展开会话列表"
          @click="sideOpen = true"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2" /><line x1="9" y1="4" x2="9" y2="20" />
          </svg>
        </button>
        <Transition name="side">
          <SessionSidebar
            v-show="sideOpen"
            :groups="groupedSessions"
            :active-id="state.activeId"
            :loading="state.loading && !state.ready"
            @create="onCreate"
            @select="onSelect"
            @rename="onRename"
            @delete="onDelete"
            @toggle-pin="onPin"
            @toggle-side="sideOpen = false"
          />
        </Transition>
        <ChatPanel @image-click="openLightbox" />
      </div>
    </div>

    <ImageLightbox
      :visible="lb.visible"
      :images="lb.images"
      :start-index="lb.index"
      @close="lb.visible = false"
    />

    <!-- 智能体提示词 {{变量}} 填写弹窗（由 openAgentSession / 发送闸门触发） -->
    <AgentVarsDialog />
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import SessionSidebar from '@/components/chat/SessionSidebar.vue'
import ChatPanel from '@/components/chat/ChatPanel.vue'
import ImageLightbox from '@/components/ImageLightbox.vue'
import AgentVarsDialog from '@/components/chat/AgentVarsDialog.vue'
import { useChatStore } from '@/composables/useChatStore'

const route = useRoute()
const router = useRouter()
const {
  state, groupedSessions,
  initChat, createSession, selectSession,
  renameSession, deleteSession, togglePin, reloadSessions, openAgentSession
} = useChatStore()

const sideOpen = ref(window.innerWidth > 900)
const lb = reactive({ visible: false, images: [], index: 0 })

function openLightbox(images, index = 0) {
  lb.images = images || []
  lb.index = index
  lb.visible = true
}

async function onCreate() {
  const agentId = route.query.agent || null
  await createSession(agentId ? { agentId } : {})
}

async function onSelect(id) {
  if (route.query.agent) {
    // 切换到普通会话时清掉智能体上下文参数，避免标题/提示词误注入
    router.replace({ path: '/chat' })
  }
  await selectSession(id)
}

async function onRename({ id, title }) {
  await renameSession(id, title)
}
async function onDelete(id) {
  await deleteSession(id)
}
async function onPin(id) {
  await togglePin(id)
}

/** 从智能体页跳转过来：建立/复用带 agentId 的会话 */
async function applyAgentQuery(agentId) {
  if (!agentId) return
  await initChat()
  await openAgentSession(agentId)
}

watch(() => route.query.agent, (id) => { if (id) applyAgentQuery(id) })

onMounted(async () => {
  await initChat()
  await reloadSessions()
  if (route.query.agent) await applyAgentQuery(route.query.agent)
})
</script>

<style scoped>
.chat-page {
  /* 固定视口高度：消息区内部滚动，保证输入区与「停止」按钮始终可见 */
  height: 100vh;
  overflow: hidden;
  display: flex; flex-direction: column;
  background:
    radial-gradient(ellipse 80% 50% at 15% -5%, rgba(0, 212, 255, 0.10) 0%, transparent 60%),
    radial-gradient(ellipse 60% 45% at 90% 10%, rgba(0, 255, 136, 0.05) 0%, transparent 60%),
    var(--background);
}
.chat-page::before {
  content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 0;
  background-image:
    linear-gradient(rgba(0, 212, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, 0.03) 1px, transparent 1px);
  background-size: 48px 48px;
}

.side-expand {
  width: 30px; align-self: stretch; flex-shrink: 0; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  background: rgba(8, 12, 24, 0.66);
  border: 1px solid rgba(0, 212, 255, 0.16); border-radius: 14px;
  color: var(--text-muted); transition: all 0.2s;
}
.side-expand:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.42); background: rgba(0, 212, 255, 0.08); }

.content-wrapper {
  flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px;
  padding: 16px 24px 20px; width: 100%; box-sizing: border-box;
  position: relative; z-index: 1;
}
.layout {
  flex: 1; min-height: 0; display: flex; gap: 14px;
}

.err-bar {
  display: flex; align-items: center; gap: 8px; margin: 0;
  padding: 9px 14px; border-radius: 10px; font-size: 12.8px;
  background: rgba(255, 71, 87, 0.1); border: 1px solid rgba(255, 71, 87, 0.32); color: #FF9AA4;
}
.err-bar svg { flex-shrink: 0; color: #FF4757; }
.err-bar button {
  margin-left: auto; background: transparent; border: 0; cursor: pointer;
  color: #FF9AA4; display: flex; opacity: 0.7;
}
.err-bar button:hover { opacity: 1; }

.side-enter-active, .side-leave-active { transition: all 0.22s ease; }
.side-enter-from, .side-leave-to { opacity: 0; transform: translateX(-14px); }

@media (max-width: 900px) {
  .content-wrapper { padding: 12px 12px 16px; }
  .layout { position: relative; }
  .side-enter-active, .side-leave-active { position: absolute; inset: 0 auto 0 0; z-index: 20; }
}
</style>
