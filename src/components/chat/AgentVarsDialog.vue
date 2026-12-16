<template>
  <Teleport to="body">
    <Transition name="av">
      <div v-if="varsState.open" class="av-mask">
        <section class="av-panel" role="dialog" aria-modal="true" aria-label="填写提示词变量">
          <header class="av-head">
            <div class="av-title">
              <span class="av-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
                </svg>
              </span>
              <div>
                <h3 v-text="headTitle" />
                <p v-text="headTip" />
              </div>
            </div>
            <button class="av-x" type="button" title="关闭" @click="dismiss">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <form class="av-body" @submit.prevent="submit">
            <label v-for="v in specs" :key="v.name" class="av-f">
              <span>
                <span v-text="v.label" /><span v-if="!v.required" class="av-opt">（选填）</span>
              </span>
              <textarea
                v-if="v.type === 'textarea'"
                v-model.trim="varsState.values[v.name]"
                class="av-i av-textarea"
                :placeholder="`请输入${v.label}`"
                rows="3"
                maxlength="2000"
              />
              <select
                v-else-if="v.options.length"
                v-model.trim="varsState.values[v.name]"
                class="av-i"
              >
                <option value="">请选择</option>
                <option v-for="o in v.options" :key="o" :value="o" v-text="o" />
              </select>
              <input
                v-else
                v-model.trim="varsState.values[v.name]"
                class="av-i"
                :type="v.type === 'number' ? 'number' : 'text'"
                :placeholder="`请输入${v.label}`"
                maxlength="200"
              />
            </label>

            <p v-if="!specs.length" class="av-empty">该智能体没有需要填写的变量，直接开始对话即可。</p>

            <p v-if="varsState.auto && varsState.auto.length" class="av-note">
              自动带入（无需填写）：<span v-for="a in varsState.auto" :key="a.name" class="av-note-i" v-text="a.label" />
            </p>

            <p v-if="error" class="av-err">{{ error }}</p>
          </form>

          <footer class="av-foot">
            <button class="av-btn ghost" type="button" @click="dismiss">稍后填写</button>
            <button class="av-btn primary" type="button" :disabled="saving" @click="submit">
              {{ saving ? '保存中…' : '保存并开始对话' }}
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useChatStore } from '@/composables/useChatStore'
import { useAgentVars } from '@/composables/useAgentVars'
import { validateVars, toVarSpec } from '@/utils/promptVars'

const { saveAgentVars, cancelPendingWorkflowSend } = useChatStore()
const { varsState, closeVarsDialog } = useAgentVars()

const error = ref('')
const saving = ref(false)

/** 兼容旧数据：vars 元素可能是字符串，也可能是 {name,label,required,type,options} */
const specs = computed(() => (varsState.vars || []).map(toVarSpec).filter(Boolean).map((v) => ({ ...v, options: v.options || [] })))
const headTitle = computed(() => `填写「${varsState.agentName}」的模板变量`)
const headTip = computed(() => (varsState.dify
  ? '这些值会作为 Dify 应用的输入变量（inputs）随本次请求发送'
  : '这些值会替换进提示词的 {{变量名}} 槽位，随系统提示一起发给大模型'))

async function submit() {
  error.value = ''
  const err = validateVars(specs.value, varsState.values)
  if (err) {
    error.value = err
    return
  }
  saving.value = true
  const res = await saveAgentVars(varsState.sessionId, varsState.values)
  saving.value = false
  if (!res.ok) error.value = res.error || '保存失败'
}

function dismiss() {
  error.value = ''
  // 「稍后填写」＝这次不发了：清掉被闸门按住的那条消息，避免之后保存时又补发一条旧草稿
  cancelPendingWorkflowSend()
  closeVarsDialog()
}
</script>

<style scoped>
.av-mask {
  position: fixed; inset: 0; z-index: 2160;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: var(--overlay-bg); backdrop-filter: blur(4px);
}
.av-panel {
  width: min(520px, 100%); display: flex; flex-direction: column;
  background: var(--card-bg);
  border: 1px solid var(--tint-border); border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
}
.av-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 14px;
  padding: 16px 18px 12px; border-bottom: 1px solid var(--tint-border);
}
.av-title { display: flex; gap: 11px; align-items: flex-start; }
.av-icon {
  width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center;
  color: var(--primary); background: rgba(0, 212, 255, 0.1); border: 1px solid var(--tint-border);
}
.av-title h3 { margin: 0; font-size: 14px; color: var(--text-primary); font-weight: 600; }
.av-title p { margin: 3px 0 0; font-size: 11.8px; color: var(--text-muted); line-height: 1.55; }
.av-x {
  background: transparent; border: 0; color: var(--text-muted); cursor: pointer;
  display: flex; padding: 4px; border-radius: 6px;
}
.av-x:hover { color: var(--accent); background: rgba(255, 107, 53, 0.1); }
.av-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 13px; max-height: 56vh; overflow-y: auto; }
.av-f { display: flex; flex-direction: column; gap: 5px; }
.av-f > span { font-size: 12.3px; color: var(--text-secondary); }
.av-i {
  height: 34px; padding: 0 11px; border-radius: 8px; width: 100%; box-sizing: border-box;
  background: var(--surface-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-family: inherit; font-size: 13px; outline: none;
}
.av-i:focus { border-color: var(--primary); }
.av-opt { color: var(--text-muted); font-size: 11.4px; margin-left: 4px; }
.av-textarea { resize: vertical; min-height: 66px; line-height: 1.6; padding: 8px 11px; font-family: inherit; }
select.av-i { appearance: none; cursor: pointer; }
.av-empty { margin: 0; font-size: 12.5px; color: var(--text-muted); }
.av-note {
  margin: 0; padding: 7px 10px; border-radius: 8px; font-size: 12px; line-height: 1.6;
  color: var(--text-muted); background: var(--hover-bg);
  border: 1px solid var(--tint-border);
}
.av-note-i { display: inline-block; margin-right: 8px; color: var(--primary); font-family: 'JetBrains Mono', monospace; }
.av-err {
  margin: 0; padding: 8px 12px; border-radius: 8px; font-size: 12.3px;
  background: rgba(255, 107, 53, 0.1); border: 1px solid rgba(255, 107, 53, 0.3); color: var(--accent);
}
.av-foot {
  display: flex; justify-content: flex-end; gap: 9px; padding: 12px 18px 16px;
}
.av-btn {
  padding: 7px 15px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 12.6px;
  background: var(--hover-bg); border: 1px solid var(--tint-border); color: var(--text-secondary);
  transition: all 0.18s;
}
.av-btn:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.av-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.av-btn.ghost { background: transparent; }
.av-btn.primary {
  color: var(--btn-primary-text); font-weight: 600; border-color: transparent;
  background: linear-gradient(135deg, var(--primary), var(--secondary));
}
/* primary 悬停保持渐变底与浅色文字，避免被通用 hover 覆盖 */
.av-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  color: var(--btn-primary-text); transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(0, 212, 255, 0.4);
}

.av-enter-active, .av-leave-active { transition: opacity 0.18s ease; }
.av-enter-active .av-panel, .av-leave-active .av-panel { transition: transform 0.2s ease; }
.av-enter-from, .av-leave-to { opacity: 0; }
.av-enter-from .av-panel, .av-leave-to .av-panel { transform: translateY(10px) scale(0.985); }
</style>
