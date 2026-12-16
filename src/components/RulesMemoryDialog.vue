<template>
  <Teleport to="body">
    <Transition name="rm">
      <div v-if="open" class="rm-mask" @click.self="close">
        <section class="rm-panel" role="dialog" aria-modal="true" aria-label="规则和记忆">
          <header class="rm-head">
            <div class="rm-title">
              <span class="rm-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </span>
              <div>
                <h3>规则和记忆</h3>
                <p>全局生效，注入每次对话；跟随账号自动同步</p>
              </div>
            </div>
            <button class="rm-x" type="button" title="关闭" @click="close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <nav class="rm-tabs">
            <button class="rm-tab" type="button" :class="{ on: tab === 'rules' }" @click="tab = 'rules'">
              规则
              <span v-if="rulesMemory.rulesText.trim()" class="rm-tab-dot" />
            </button>
            <button class="rm-tab" type="button" :class="{ on: tab === 'memory' }" @click="tab = 'memory'">
              记忆
              <span class="rm-tab-count">{{ activeMemoryCount }}</span>
            </button>
          </nav>

          <div class="rm-body">
            <!-- 规则 -->
            <div v-if="tab === 'rules'" class="rm-pane">
              <div class="rm-switch-row">
                <label class="rm-switch">
                  <input v-model="rulesMemory.rulesEnabled" type="checkbox" @change="saveRulesMemory" />
                  <span class="rm-slider" />
                </label>
                <div class="rm-switch-txt">
                  <strong>启用全局规则</strong>
                  <span>关闭后本次登录不再注入，配置保留</span>
                </div>
              </div>
              <textarea
                v-model="rulesMemory.rulesText"
                class="rm-area"
                rows="12"
                placeholder="例如：&#10;· 所有数据结论必须注明来源与统计口径&#10;· 输出报告使用中文，数字保留两位小数&#10;· 涉及身份证号时先做校验位核验"
                maxlength="8000"
                @input="saveRulesMemory"
              />
              <div class="rm-foot-row">
                <span class="rm-hint">规则始终注入系统提示词，适合放长期有效的硬性要求</span>
                <span class="rm-count">{{ rulesMemory.rulesText.length }} / 8000</span>
              </div>
            </div>

            <!-- 记忆 -->
            <div v-else class="rm-pane">
              <div class="rm-switch-row">
                <label class="rm-switch">
                  <input v-model="rulesMemory.memoryEnabled" type="checkbox" @change="saveRulesMemory" />
                  <span class="rm-slider" />
                </label>
                <div class="rm-switch-txt">
                  <strong>启用全局记忆</strong>
                  <span>关闭后全部条目暂停注入，条目保留</span>
                </div>
              </div>

              <form class="rm-add" @submit.prevent="onAdd">
                <input v-model="draft" class="rm-i" placeholder="记一条信息，如：我的团队叫运维一组，汇报对象是张工" maxlength="2000" />
                <button class="rm-btn primary" type="submit" :disabled="!draft.trim()">添加</button>
              </form>

              <div v-if="rulesMemory.memories.length" class="rm-list">
                <article
                  v-for="m in rulesMemory.memories"
                  :key="m.id"
                  class="rm-item"
                  :class="{ off: m.enabled === false || !rulesMemory.memoryEnabled }"
                >
                  <label class="rm-switch sm" :title="m.enabled === false ? '已停用' : '已启用'">
                    <input type="checkbox" :checked="m.enabled !== false" @change="onToggleMem(m)" />
                    <span class="rm-slider" />
                  </label>
                  <p class="rm-item-txt">{{ m.text }}</p>
                  <button class="rm-del" type="button" title="删除" @click="onRemoveMem(m)">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                </article>
              </div>
              <p v-else class="rm-empty">还没有记忆条目。把需要长期记住的事实、偏好、背景信息记在这里，对话时自动带上。</p>

              <div class="rm-foot-row">
                <span class="rm-hint">记忆以条目为单位注入，可单独停用；适合放事实与偏好，而非硬性要求</span>
                <span class="rm-count">{{ rulesMemory.memories.length }} 条</span>
              </div>
            </div>
          </div>

          <footer class="rm-note">
            规则与记忆会拼接到对话的系统提示词中，对所有走「设置大模型」的智能体生效；
            Dify 应用（提示词在 Dify 侧维护）不受影响。修改自动保存并同步到当前账号。
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed } from 'vue'
import { rulesMemory, saveRulesMemory, addMemory, removeMemory } from '@/composables/useRulesMemory'

defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'toast'])

const tab = ref('rules')
const draft = ref('')

const activeMemoryCount = computed(() => rulesMemory.memories.filter((m) => m.enabled !== false).length)

function onAdd() {
  const t = draft.value.trim()
  if (!t) return
  if (addMemory(t)) {
    draft.value = ''
    emit('toast', '已添加记忆并自动保存')
  }
}

function onToggleMem(m) {
  m.enabled = m.enabled === false ? true : false
  saveRulesMemory()
}

function onRemoveMem(m) {
  removeMemory(m.id)
  emit('toast', '已删除该条记忆')
}

function close() {
  emit('close')
}
</script>

<style scoped>
.rm-mask {
  position: fixed; inset: 0; z-index: 1200;
  background: var(--overlay-bg, rgba(0, 0, 0, .55));
  backdrop-filter: blur(3px);
  display: flex; align-items: center; justify-content: center; padding: 24px;
}
.rm-panel {
  width: min(680px, 100%); max-height: min(82vh, 720px);
  display: flex; flex-direction: column;
  background: var(--surface-bg, rgba(10, 14, 26, .96));
  border: 1px solid var(--tint-border); border-radius: 14px;
  box-shadow: var(--shadow-md); overflow: hidden;
}
.rm-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 18px 12px; border-bottom: 1px solid var(--tint-border);
}
.rm-title { display: flex; align-items: center; gap: 10px; }
.rm-title h3 { margin: 0; font-size: 15px; color: var(--text-primary); }
.rm-title p { margin: 2px 0 0; font-size: 11.5px; color: var(--text-muted); }
.rm-ico {
  width: 32px; height: 32px; border-radius: 9px; flex: none;
  display: grid; place-items: center; color: var(--primary);
  background: var(--tint-bg); border: 1px solid var(--tint-border);
}
.rm-x {
  width: 28px; height: 28px; border-radius: 8px; cursor: pointer;
  background: transparent; border: 1px solid transparent; color: var(--text-muted);
  display: grid; place-items: center;
}
.rm-x:hover { color: var(--text-primary); background: var(--hover-bg); }

.rm-tabs {
  display: flex; gap: 4px; padding: 10px 18px 0;
  border-bottom: 1px solid var(--tint-border);
}
.rm-tab {
  position: relative; padding: 8px 14px 10px; cursor: pointer;
  background: transparent; border: none; border-bottom: 2px solid transparent;
  font-size: 13px; color: var(--text-secondary);
  display: inline-flex; align-items: center; gap: 6px;
}
.rm-tab.on { color: var(--primary); border-bottom-color: var(--primary); }
.rm-tab-dot {
  width: 6px; height: 6px; border-radius: 50%; background: var(--secondary);
}
.rm-tab-count {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  font-size: 11px; font-weight: 700; display: grid; place-items: center;
  color: #2f6fe4; background: rgba(76, 141, 255, .16); border: 1px solid rgba(76, 141, 255, .38);
}

.rm-body { flex: 1; overflow: auto; padding: 14px 18px; }
.rm-pane { display: flex; flex-direction: column; gap: 12px; }

.rm-switch-row { display: flex; align-items: center; gap: 10px; }
.rm-switch-txt strong { display: block; font-size: 13px; color: var(--text-primary); }
.rm-switch-txt span { font-size: 11.5px; color: var(--text-muted); }

/* 开关 */
.rm-switch { position: relative; display: inline-block; width: 38px; height: 21px; flex: none; cursor: pointer; }
.rm-switch input { opacity: 0; width: 0; height: 0; }
.rm-slider {
  position: absolute; inset: 0; border-radius: 999px;
  background: var(--input-bg, rgba(0, 0, 0, .4)); border: 1px solid var(--tint-border);
  transition: .18s;
}
.rm-slider::before {
  content: ''; position: absolute; top: 2px; left: 2px;
  width: 15px; height: 15px; border-radius: 50%;
  background: var(--text-muted); transition: .18s;
}
.rm-switch input:checked + .rm-slider { background: var(--tint-bg); border-color: var(--primary); }
.rm-switch input:checked + .rm-slider::before { transform: translateX(17px); background: var(--primary); }

.rm-area {
  width: 100%; resize: vertical; min-height: 200px;
  padding: 10px 12px; border-radius: 10px; box-sizing: border-box;
  background: var(--input-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-size: 12.5px; line-height: 1.7; font-family: inherit;
}
.rm-area::placeholder { color: var(--text-muted); }
.rm-area:focus { outline: none; border-color: var(--primary); }

.rm-foot-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.rm-hint { font-size: 11.5px; color: var(--text-muted); }
.rm-count { font-size: 11px; color: var(--text-muted); flex: none; }

.rm-add { display: flex; gap: 8px; }
.rm-i {
  flex: 1; padding: 8px 12px; border-radius: 9px;
  background: var(--input-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-size: 12.5px;
}
.rm-i::placeholder { color: var(--text-muted); }
.rm-i:focus { outline: none; border-color: var(--primary); }
.rm-btn {
  padding: 8px 16px; border-radius: 9px; cursor: pointer;
  font-size: 12.5px; color: var(--text-primary);
  background: var(--input-bg); border: 1px solid var(--tint-border);
}
.rm-btn.primary {
  color: var(--btn-primary-text, #e3f4fd);
  background: linear-gradient(135deg, #1e8bff, #0066e6); border-color: transparent;
}
.rm-btn:disabled { opacity: .5; cursor: not-allowed; }

.rm-list { display: flex; flex-direction: column; gap: 8px; }
.rm-item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: 10px;
  background: var(--card-bg); border: 1px solid var(--tint-border);
}
.rm-item.off { opacity: .55; }
.rm-item-txt { margin: 0; flex: 1; font-size: 12.5px; line-height: 1.6; color: var(--text-primary); word-break: break-all; }
.rm-del {
  width: 26px; height: 26px; border-radius: 7px; cursor: pointer; flex: none;
  background: transparent; border: 1px solid transparent; color: var(--text-muted);
  display: grid; place-items: center;
}
.rm-del:hover { color: var(--error); background: var(--hover-bg); }

.rm-empty {
  margin: 0; padding: 18px; border-radius: 10px;
  font-size: 12.5px; color: var(--text-muted); line-height: 1.7;
  border: 1px dashed var(--tint-border); background: var(--tint-bg);
}

.rm-note {
  padding: 10px 18px; border-top: 1px solid var(--tint-border);
  font-size: 11.5px; color: var(--text-muted); line-height: 1.7;
}

/* 过渡 */
.rm-enter-active, .rm-leave-active { transition: opacity .18s; }
.rm-enter-active .rm-panel, .rm-leave-active .rm-panel { transition: transform .18s; }
.rm-enter-from, .rm-leave-to { opacity: 0; }
.rm-enter-from .rm-panel, .rm-leave-to .rm-panel { transform: translateY(10px) scale(.98); }
</style>
