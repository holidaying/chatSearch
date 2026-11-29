<template>
  <aside class="side">
    <div class="side-head">
      <button class="new" type="button" @click="emit('create')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
        </svg>
        新建会话
      </button>
      <div class="search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input v-model="kw" placeholder="搜索会话标题 / 内容" />
        <button v-if="kw" class="clear" type="button" @click="kw = ''">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>

    <div class="side-body">
      <p v-if="loading" class="ph">加载中…</p>
      <p v-else-if="!groups.length && !kw" class="ph">还没有会话，点击「新建会话」开始</p>
      <p v-else-if="!groups.length && kw" class="ph">没有匹配「{{ kw }}」的会话</p>

      <section v-for="g in groups" :key="g.key" class="group">
        <h4 class="g-label">
          <span>{{ g.label }}</span>
          <span class="g-cnt font-mono">{{ g.items.length }}</span>
        </h4>

        <div
          v-for="s in g.items"
          :key="s.id"
          class="item"
          :class="{ active: s.id === activeId, editing: editingId === s.id }"
          @click="pick(s)"
        >
          <!-- 重命名态 -->
          <input
            v-if="editingId === s.id"
            ref="editRef"
            v-model="editText"
            class="edit"
            @click.stop
            @keydown.enter.prevent="commitRename(s)"
            @keydown.esc.prevent="cancelRename"
            @blur="commitRename(s)"
          />

          <template v-else>
            <div class="row1">
              <span v-if="s.pinned" class="pin" title="已置顶">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14 3l7 7-3 1-3 4-4 4-1-1 3-5-5-5 4-3 4-3z" />
                </svg>
              </span>
              <span class="title">{{ s.title || '未命名会话' }}</span>
              <span class="time font-mono">{{ shortTime(s.updatedAt) }}</span>
            </div>
            <div class="row2">
              <span class="preview">{{ s.lastPreview || '暂无消息' }}</span>
              <span v-if="s.messageCount" class="cnt font-mono">{{ s.messageCount }}</span>
            </div>
            <span v-if="agentTag(s)" class="agent-tag">{{ agentTag(s) }}</span>

            <div class="ops" @click.stop>
              <button class="op" :title="s.pinned ? '取消置顶' : '置顶'" @click="emit('toggle-pin', s.id)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 17v5" /><path d="M9 3h6l1 6 2 2H6l2-2 1-6z" />
                </svg>
              </button>
              <button class="op" title="重命名" @click="startRename(s)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                </svg>
              </button>
              <button class="op danger" title="删除" @click="askDelete(s)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" />
                </svg>
              </button>
            </div>
          </template>
        </div>
      </section>
    </div>

    <div class="side-foot">
      <button class="collapse" type="button" title="收起会话列表" @click="emit('toggle-side')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" /><line x1="9" y1="4" x2="9" y2="20" />
        </svg>
        收起会话列表
      </button>
    </div>

    <!-- 删除确认 -->
    <Transition name="fade">
      <div v-if="pending" class="confirm" @click.self="pending = null">
        <div class="cbox">
          <h5>删除会话</h5>
          <p>「{{ pending.title }}」及其 {{ pending.messageCount || 0 }} 条消息将一并删除，且不可恢复。</p>
          <div class="cacts">
            <button class="cbtn" type="button" @click="pending = null">取消</button>
            <button class="cbtn danger" type="button" @click="confirmDelete">确认删除</button>
          </div>
        </div>
      </div>
    </Transition>
  </aside>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { findAgent } from '@/api/agent'

const props = defineProps({
  groups: { type: Array, default: () => [] },
  activeId: { type: String, default: '' },
  loading: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'create', 'rename', 'delete', 'toggle-pin', 'toggle-side'])

const kw = ref('')
const editingId = ref('')
const editText = ref('')
const editRef = ref(null)
const pending = ref(null)

const groups = computed(() => {
  const q = kw.value.trim().toLowerCase()
  if (!q) return props.groups.filter((g) => g.items.length)
  return props.groups
    .map((g) => ({
      ...g,
      items: g.items.filter((s) =>
        `${s.title || ''} ${s.lastPreview || ''}`.toLowerCase().includes(q))
    }))
    .filter((g) => g.items.length)
})

function pick(s) {
  if (editingId.value === s.id) return
  emit('select', s.id)
}

async function startRename(s) {
  editingId.value = s.id
  editText.value = s.title || ''
  await nextTick()
  const el = Array.isArray(editRef.value) ? editRef.value[0] : editRef.value
  el?.focus(); el?.select()
}

function cancelRename() {
  editingId.value = ''
  editText.value = ''
}

function commitRename(s) {
  if (editingId.value !== s.id) return
  const name = editText.value.trim()
  if (name && name !== s.title) emit('rename', { id: s.id, title: name })
  cancelRename()
}

function askDelete(s) {
  pending.value = s
}

function confirmDelete() {
  if (pending.value) emit('delete', pending.value.id)
  pending.value = null
}

function agentTag(s) {
  if (!s.agentId) return ''
  return findAgent(s.agentId)?.name || '智能体'
}

function shortTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const sameYear = d.getFullYear() === now.getFullYear()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (d.toDateString() === now.toDateString()) return hm
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}${sameYear ? '' : ` ${d.getFullYear()}`}`
}
</script>

<style scoped>
.side {
  width: 288px; flex-shrink: 0; display: flex; flex-direction: column;
  background: rgba(8, 12, 24, 0.66);
  border: 1px solid rgba(0, 212, 255, 0.16); border-radius: 14px;
  overflow: hidden; position: relative;
}
.side-head { padding: 12px; display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid rgba(0, 212, 255, 0.12); }
.new {
  display: flex; align-items: center; justify-content: center; gap: 7px;
  height: 38px; border-radius: 10px; cursor: pointer;
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.22), rgba(0, 255, 136, 0.12));
  border: 1px solid rgba(0, 212, 255, 0.42);
  color: var(--primary); font-family: inherit; font-size: 13.5px; font-weight: 600; letter-spacing: 0.5px;
  transition: all 0.22s;
}
.new:hover { box-shadow: 0 0 18px rgba(0, 212, 255, 0.3); transform: translateY(-1px); }

.search {
  display: flex; align-items: center; gap: 7px; padding: 0 9px; height: 32px;
  border-radius: 9px; background: rgba(4, 8, 18, 0.6);
  border: 1px solid rgba(0, 212, 255, 0.16); color: var(--text-muted);
}
.search:focus-within { border-color: rgba(0, 212, 255, 0.42); color: var(--primary); }
.search input {
  flex: 1; min-width: 0; background: transparent; border: 0; outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 12.8px;
}
.search input::placeholder { color: var(--text-muted); }
.clear { background: transparent; border: 0; color: var(--text-muted); cursor: pointer; display: flex; }
.clear:hover { color: var(--accent); }

.side-body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 8px 14px; }
.side-body::-webkit-scrollbar { width: 6px; }
.side-body::-webkit-scrollbar-thumb { background: rgba(0, 212, 255, 0.2); border-radius: 3px; }

.side-foot { padding: 8px 10px 10px; border-top: 1px solid rgba(0, 212, 255, 0.12); }
.collapse {
  width: 100%; height: 30px; border-radius: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.16);
  color: var(--text-muted); font-family: inherit; font-size: 12.2px; letter-spacing: 0.4px;
  transition: all 0.2s;
}
.collapse:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.42); background: rgba(0, 212, 255, 0.08); }
.ph { padding: 26px 12px; text-align: center; font-size: 12.5px; color: var(--text-muted); line-height: 1.7; }

.group { margin-bottom: 10px; }
.g-label {
  display: flex; align-items: center; justify-content: space-between;
  margin: 6px 6px 6px; font-size: 11px; font-weight: 700;
  letter-spacing: 1.2px; color: var(--text-muted); text-transform: uppercase;
}
.g-cnt { font-size: 10px; opacity: 0.7; }

.item {
  position: relative; padding: 9px 11px; border-radius: 10px; cursor: pointer;
  border: 1px solid transparent; transition: all 0.2s; margin-bottom: 3px;
}
.item:hover { background: rgba(0, 212, 255, 0.06); border-color: rgba(0, 212, 255, 0.18); }
.item.active {
  background: linear-gradient(135deg, rgba(0, 212, 255, 0.16), rgba(0, 255, 136, 0.06));
  border-color: rgba(0, 212, 255, 0.45);
  box-shadow: 0 0 14px rgba(0, 212, 255, 0.14);
}
.row1 { display: flex; align-items: center; gap: 6px; }
.pin { color: var(--accent); display: flex; }
.title {
  flex: 1; min-width: 0; font-size: 13.4px; font-weight: 600; color: var(--text-primary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.item.active .title { color: var(--primary); }
.time { font-size: 10.5px; color: var(--text-muted); flex-shrink: 0; }
.row2 { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
.preview {
  flex: 1; min-width: 0; font-size: 11.8px; color: var(--text-muted); line-height: 1.5;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cnt { font-size: 10px; color: var(--secondary); opacity: 0.8; }
.agent-tag {
  position: absolute; left: 11px; bottom: 7px;
  font-size: 10px; padding: 1px 6px; border-radius: 999px;
  background: rgba(0, 255, 136, 0.1); color: var(--secondary);
  border: 1px solid rgba(0, 255, 136, 0.24);
}
.item:has(.agent-tag) .row2 { padding-bottom: 15px; }

.ops {
  position: absolute; right: 8px; bottom: 8px;
  display: flex; gap: 3px; opacity: 0; transition: opacity 0.18s;
}
.item:hover .ops { opacity: 1; }
.item:has(.agent-tag):hover .ops { bottom: 8px; }
.op {
  width: 24px; height: 24px; border-radius: 7px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  background: rgba(4, 8, 18, 0.85); border: 1px solid rgba(0, 212, 255, 0.22);
  color: var(--text-secondary); transition: all 0.18s;
}
.op:hover { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.16); }
.op.danger:hover { color: #FF4757; border-color: #FF4757; background: rgba(255, 71, 87, 0.14); }

.edit {
  width: 100%; padding: 5px 8px; border-radius: 7px;
  background: rgba(4, 8, 18, 0.9); border: 1px solid var(--primary); outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 13.2px;
}

.confirm {
  position: absolute; inset: 0; z-index: 10;
  display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 14, 0.78); backdrop-filter: blur(3px);
}
.cbox {
  width: 248px; padding: 16px; border-radius: 12px;
  background: rgba(10, 16, 32, 0.98); border: 1px solid rgba(255, 107, 53, 0.36);
  box-shadow: 0 16px 44px rgba(0, 0, 0, 0.6);
}
.cbox h5 { margin: 0 0 8px; font-size: 14.5px; color: var(--text-primary); }
.cbox p { margin: 0 0 14px; font-size: 12.3px; color: var(--text-muted); line-height: 1.65; }
.cacts { display: flex; gap: 8px; justify-content: flex-end; }
.cbtn {
  height: 30px; padding: 0 13px; border-radius: 8px; cursor: pointer;
  background: transparent; border: 1px solid rgba(0, 212, 255, 0.24);
  color: var(--text-secondary); font-family: inherit; font-size: 12.5px; transition: all 0.2s;
}
.cbtn:hover { border-color: var(--primary); color: var(--primary); }
.cbtn.danger { border-color: rgba(255, 71, 87, 0.5); color: #FF4757; }
.cbtn.danger:hover { background: rgba(255, 71, 87, 0.14); border-color: #FF4757; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
