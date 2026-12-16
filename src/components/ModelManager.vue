<template>
  <Teleport to="body">
    <Transition name="mm">
      <div v-if="open" class="mm-mask">
        <section class="mm-panel" role="dialog" aria-modal="true" aria-label="模型配置">
          <header class="mm-head">
            <div class="mm-title">
              <span class="mm-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                  <path d="M9 9h6v6H9z" /><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2" />
                </svg>
              </span>
              <div>
                <h3>模型配置</h3>
                <p v-text="headTip" />
              </div>
            </div>
            <button class="mm-x" type="button" title="关闭" @click="close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <div class="mm-body">
            <!-- 列表 -->
            <div v-if="!editing" class="mm-list">
              <p v-if="modelState.loading" class="mm-empty">正在读取模型配置…</p>
              <p v-else-if="!modelState.list.length" class="mm-empty">
                还没有任何模型，点击下方「添加模型」开始配置。
              </p>
              <article v-for="m in modelState.list" :key="m.id" class="mm-item" :class="{ off: !m.enabled, cur: m.id === modelState.activeId }">
                <div class="mm-row1">
                  <span class="mm-name">{{ m.name }}</span>
                  <span class="mm-tag" :class="m.provider" v-text="providerLabel(m.provider)" />
                  <span v-if="m.id === modelState.activeId" class="mm-tag cur">当前使用</span>
                  <span v-if="m.thinking" class="mm-badge" title="支持思考模式">思考</span>
                  <span v-if="m.vision" class="mm-badge" title="支持图片输入">识图</span>
                  <div class="mm-acts">
                    <button class="mm-btn" type="button" :class="{ on: m.enabled }" @click="onToggle(m)">
                      {{ m.enabled ? '已启用' : '已停用' }}
                    </button>
                    <button class="mm-btn" type="button" :disabled="!m.enabled || probing(m.id)" @click="onProbe(m)">
                      {{ probing(m.id) ? '测试中…' : '测试' }}
                    </button>
                    <button class="mm-btn" type="button" :disabled="!m.enabled" @click="onUse(m)">
                      {{ m.id === modelState.activeId ? '已选用' : '选用' }}
                    </button>
                    <button class="mm-btn" type="button" @click="startEdit(m)">编辑</button>
                    <button class="mm-btn danger" type="button" @click="onRemove(m)">删除</button>
                  </div>
                </div>
                <div class="mm-row2 font-mono">
                  <span :title="m.model">{{ m.model }}</span>
                  <i>·</i>
                  <span :title="m.baseUrl">{{ m.baseUrl || '未填写地址' }}</span>
                  <i>·</i>
                  <span>{{ maskKey(m.apiKey) }}</span>
                </div>
                <p v-if="modelState.probes[m.id]?.pending" class="mm-probe run">正在请求 {{ completionUrl(m) }} …</p>
                <p v-else-if="modelState.probes[m.id]?.ok" class="mm-probe ok">
                  连通正常（{{ ((modelState.probes[m.id].elapsed || 0) / 1000).toFixed(1) }}s）：{{ modelState.probes[m.id].preview }}
                </p>
                <p v-else-if="modelState.probes[m.id]" class="mm-probe err">{{ modelState.probes[m.id].error }}</p>
              </article>
            </div>

            <!-- 新增 / 编辑表单 -->
            <form v-else class="mm-form" @submit.prevent="submit">
              <h4>{{ form.id ? '编辑模型' : '添加模型' }}</h4>

              <div class="mm-grid">
                <label class="mm-f">
                  <span>协议格式</span>
                  <select v-model="form.provider" class="mm-i" @change="onProviderChange">
                    <option v-for="p in providerList" :key="p.value" :value="p.value" v-text="p.label" />
                  </select>
                </label>
                <label class="mm-f">
                  <span>模型名称（自定义）</span>
                  <input v-model="form.name" class="mm-i" placeholder="如：DeepSeek 线上" maxlength="40" />
                </label>
                <label v-if="!isDify" class="mm-f">
                  <span>模型标识</span>
                  <input v-model="form.model" class="mm-i font-mono" :placeholder="providerHint.model" maxlength="80" />
                </label>
                <label v-else class="mm-f">
                  <span>应用类型</span>
                  <select v-model="form.appType" class="mm-i">
                    <option value="chat">对话 / Chatbot</option>
                    <option value="agent">智能体 / Agent</option>
                    <option value="completion">文本生成 / Completion</option>
                    <option value="workflow">工作流 / Workflow</option>
                  </select>
                </label>
                <label class="mm-f">
                  <span>接口地址 baseUrl</span>
                  <input v-model="form.baseUrl" class="mm-i font-mono" :placeholder="providerHint.baseUrl" maxlength="200" />
                </label>
                <label class="mm-f span2">
                  <span v-text="isDify ? 'Dify API Key（app- 开头）' : 'API Key'" />
                  <div class="mm-key">
                    <input v-model="form.apiKey" class="mm-i font-mono" :type="showKey ? 'text' : 'password'" :placeholder="providerHint.apiKey" autocomplete="off" spellcheck="false" />
                    <button class="mm-btn" type="button" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
                  </div>
                </label>
                <template v-if="!isDify">
                  <label class="mm-f">
                    <span>Temperature</span>
                    <input v-model.number="form.temperature" class="mm-i" type="number" step="0.1" min="0" max="2" />
                  </label>
                  <label class="mm-f">
                    <span>最大输出 Tokens</span>
                    <input v-model.number="form.maxTokens" class="mm-i" type="number" step="1" min="1" max="128000" />
                  </label>
                </template>
                <template v-else>
                  <label class="mm-f">
                    <span>响应模式</span>
                    <select v-model="form.responseMode" class="mm-i">
                      <option value="streaming">streaming（流式，聊天推荐）</option>
                      <option value="blocking">blocking（一次性返回，短任务）</option>
                      <option value="async">async（异步 + 轮询，长任务）</option>
                    </select>
                  </label>
                  <label class="mm-f">
                    <span>user 标识（可选）</span>
                    <input v-model="form.difyUser" class="mm-i font-mono" placeholder="留空则自动生成 znt-xxx" maxlength="60" />
                  </label>
                </template>
                <label class="mm-f span2">
                  <span>附加请求头（可选，每行 k=v）</span>
                  <input v-model="form.headers" class="mm-i font-mono" placeholder="如 X-Token=abc" maxlength="300" />
                </label>
              </div>

              <div class="mm-opts">
                <label class="mm-check"><input v-model="form.enabled" type="checkbox" /> 启用</label>
                <template v-if="!isDify">
                  <label class="mm-check"><input v-model="form.thinking" type="checkbox" /> 支持思考模式</label>
                  <label class="mm-check"><input v-model="form.vision" type="checkbox" /> 支持图片输入</label>
                </template>
              </div>

              <p class="mm-note">
                请求地址自动补全为
                <code class="font-mono" v-text="previewUrl" />
                ；<span v-text="providerNote" />
              </p>

              <p v-if="formError" class="mm-err">{{ formError }}</p>

              <div class="mm-foot">
                <button class="mm-btn ghost" type="button" @click="cancel">取消</button>
                <button class="mm-btn primary" type="submit" :disabled="modelState.saving">
                  {{ modelState.saving ? '保存中…' : form.id ? '保存修改' : '确认添加' }}
                </button>
              </div>
            </form>
          </div>

          <footer v-if="!editing" class="mm-footbar">
            <button class="mm-btn primary wide" type="button" @click="startAdd">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              添加模型
            </button>
            <p class="mm-tip">模型配置与 API Key 按登录账号保存在后端（agent-server），换设备登录自动恢复；本地缓存仅作后端不可用时的回落。</p>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useModelStore } from '@/composables/useModelStore'
import { maskKey, completionUrl, PROVIDERS, isDifyProvider } from '@/utils/modelStore'

const props = defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'change', 'toast'])

const { modelState, addModel, updateModel, removeModel, toggleModel, probeModel, setActiveModel, ensureModels } = useModelStore()

const editing = ref(false)
const showKey = ref(false)
const formError = ref('')

const headTip = '支持 OpenAI 兼容 / Anthropic / Dify 智能体 / Dify 工作流，配置后可在聊天框直接切换'

const emptyForm = () => ({
  id: '', name: '', provider: 'openai', baseUrl: '', apiKey: '', model: '',
  temperature: 0.7, maxTokens: 2048, thinking: false, vision: false, enabled: true, headers: '',
  appType: 'chat', responseMode: 'blocking', difyUser: ''
})
const form = reactive(emptyForm())

const providerList = Object.values(PROVIDERS)
const providerLabel = (p) => PROVIDERS[p]?.label || (p === 'anthropic' ? 'Anthropic' : 'OpenAI')

const isDify = computed(() => isDifyProvider(form.provider))

const providerHint = computed(() => {
  if (form.provider === 'dify-workflow') {
    return { model: '', baseUrl: 'http://dify主机/v1', apiKey: 'app-…' }
  }
  if (form.provider === 'dify-chat') {
    return { model: '', baseUrl: 'http://dify主机/v1', apiKey: 'app-…' }
  }
  return form.provider === 'anthropic'
    ? { model: 'claude-3-7-sonnet-latest', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-…' }
    : { model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-…' }
})

const providerNote = computed(() => {
  if (isDify.value) {
    return 'Dify 走 Authorization: Bearer app-xxx，地址必须已含 /v1（不会自动补全）；提示词、变量与模型均在 Dify 应用侧配置。'
  }
  return form.provider === 'anthropic'
    ? 'Anthropic 会带 x-api-key、anthropic-version 与浏览器直连头。'
    : 'OpenAI 兼容协议会带 Authorization: Bearer，思考链依赖模型自身返回 reasoning_content（如 deepseek-reasoner）。'
})

const previewUrl = computed(() => completionUrl({ baseUrl: form.baseUrl || providerHint.value.baseUrl, provider: form.provider }))

/** 非 Dify 协议的默认地址，切换协议时若仍是默认值则清空，避免误以为配置生效 */
const KNOWN_DEFAULT_BASES = [
  'https://api.deepseek.com/v1',
  'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'https://api.anthropic.com/v1'
]

function onProviderChange() {
  const toDify = isDifyProvider(form.provider)
  if (toDify) {
    // 切到 Dify：旧的公开模型服务地址一定不适用，一律清空强制重填
    if (KNOWN_DEFAULT_BASES.includes(form.baseUrl)) form.baseUrl = ''
    if (form.responseMode !== 'async') form.responseMode = form.provider === 'dify-workflow' ? 'blocking' : 'streaming'
    form.appType = form.provider === 'dify-workflow' ? 'workflow' : 'chat'
    return
  }
  if (!form.baseUrl) return
  // 仅在地址仍是另一协议的默认值时联动替换，避免覆盖用户手填的代理地址
  if (KNOWN_DEFAULT_BASES.includes(form.baseUrl)) form.baseUrl = ''
}

const probing = (id) => !!modelState.probes[id]?.pending

watch(() => props.open, async (v) => {
  if (v) {
    await ensureModels()
    editing.value = false
    formError.value = ''
  }
})

function startAdd() {
  Object.assign(form, emptyForm())
  showKey.value = false
  formError.value = ''
  editing.value = true
}

function startEdit(m) {
  Object.assign(form, {
    id: m.id, name: m.name, provider: m.provider, baseUrl: m.baseUrl, apiKey: m.apiKey,
    model: m.model, temperature: m.temperature, maxTokens: m.maxTokens,
    thinking: m.thinking, vision: m.vision, enabled: m.enabled, headers: m.headers,
    appType: m.appType || (m.provider === 'dify-workflow' ? 'workflow' : 'chat'),
    responseMode: m.responseMode || 'blocking', difyUser: m.difyUser || ''
  })
  formError.value = ''
  editing.value = true
}

function cancel() {
  editing.value = false
  formError.value = ''
}

async function submit() {
  formError.value = ''
  const payload = { ...form }
  const res = form.id ? await updateModel(form.id, payload) : await addModel(payload)
  if (!res.ok) {
    formError.value = res.error || '保存失败'
    return
  }
  editing.value = false
  emit('change', res.model)
  emit('toast', form.id ? `已更新模型「${res.model.name}」` : `已添加模型「${res.model.name}」`)
}

async function onToggle(m) {
  const res = await toggleModel(m.id, !m.enabled)
  if (!res.ok) return emit('toast', res.error || '操作失败')
  emit('change', res.model)
}

async function onUse(m) {
  await setActiveModel(m.id)
  emit('change', m)
  emit('toast', `聊天框已切换为「${m.name}」`)
}

async function onRemove(m) {
  if (!window.confirm(`确认删除模型「${m.name}」？该操作不可撤销。`)) return
  await removeModel(m.id)
  emit('change', null)
  emit('toast', `已删除模型「${m.name}」`)
}

async function onProbe(m) {
  emit('toast', `正在测试「${m.name}」…`)
  const res = await probeModel(m.id)
  emit('toast', res.ok ? `「${m.name}」连通正常` : `「${m.name}」测试失败`)
}

function close() {
  emit('close')
}
</script>

<style scoped>
.mm-mask {
  position: fixed; inset: 0; z-index: 2200;
  background: var(--overlay-bg); backdrop-filter: blur(3px);
  display: flex; justify-content: flex-end; align-items: flex-start;
  padding: 66px 22px 22px;
}
.mm-panel {
  width: min(760px, 100%); max-height: calc(100vh - 100px);
  display: flex; flex-direction: column;
  background: var(--card-bg);
  border: 1px solid var(--tint-border); border-radius: 16px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(0, 212, 255, 0.06) inset;
  overflow: hidden;
}

.mm-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 14px;
  padding: 15px 18px; border-bottom: 1px solid var(--tint-border);
  background: var(--tint-bg);
}
.mm-title { display: flex; gap: 11px; align-items: flex-start; }
.mm-icon {
  width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  color: var(--primary); background: var(--hover-bg); border: 1px solid var(--tint-border);
}
.mm-title h3 { margin: 0; font-size: 15.5px; color: var(--text-primary); }
.mm-title p { margin: 3px 0 0; font-size: 12px; color: var(--text-muted); }
.mm-x {
  width: 30px; height: 30px; border-radius: 8px; cursor: pointer; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: transparent; border: 1px solid var(--tint-border); color: var(--text-secondary);
}
.mm-x:hover { color: var(--accent); border-color: var(--accent); }

.mm-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 18px 0; }
.mm-empty { margin: 22px 0; text-align: center; font-size: 13px; color: var(--text-muted); }

.mm-list { display: flex; flex-direction: column; gap: 10px; padding-bottom: 14px; }
.mm-item {
  padding: 12px 14px; border-radius: 12px;
  background: var(--tint-bg); border: 1px solid var(--tint-border);
  transition: all 0.2s;
}
.mm-item:hover { border-color: rgba(0, 212, 255, 0.36); }
.mm-item.cur { border-color: rgba(0, 255, 136, 0.5); box-shadow: 0 0 16px rgba(0, 255, 136, 0.12); }
.mm-item.off { opacity: 0.56; }
.mm-row1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mm-name { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.mm-tag {
  font-size: 10.5px; padding: 2px 7px; border-radius: 5px; letter-spacing: 0.4px;
  color: var(--primary); background: var(--hover-bg); border: 1px solid var(--tint-border);
}
.mm-tag.anthropic { color: var(--accent); background: rgba(255, 107, 53, 0.12); border-color: rgba(255, 107, 53, 0.34); }
.mm-tag.dify-chat, .mm-tag.dify-workflow { color: #c4a1ff; background: rgba(150, 90, 255, 0.14); border-color: rgba(150, 90, 255, 0.36); }
.mm-tag.cur { color: var(--secondary); background: rgba(0, 255, 136, 0.12); border-color: rgba(0, 255, 136, 0.34); }
.mm-badge { font-size: 10.5px; padding: 2px 6px; border-radius: 5px; color: var(--text-muted); border: 1px dashed rgba(122, 162, 196, 0.4); }
.mm-acts { margin-left: auto; display: flex; gap: 5px; flex-wrap: wrap; }
.mm-row2 { margin-top: 6px; font-size: 11.5px; color: var(--text-muted); display: flex; gap: 6px; flex-wrap: wrap; }
.mm-row2 span { max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mm-row2 i { font-style: normal; opacity: 0.5; }

.mm-probe { margin: 8px 0 0; font-size: 11.8px; word-break: break-all; }
.mm-probe.ok { color: var(--secondary); }
.mm-probe.err { color: var(--accent); }
.mm-probe.run { color: var(--primary); }

.mm-btn {
  height: 26px; padding: 0 10px; border-radius: 7px; cursor: pointer;
  background: var(--hover-bg); border: 1px solid var(--tint-border);
  color: var(--text-secondary); font-size: 12px; font-family: inherit; transition: all 0.18s;
  display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;
}
.mm-btn:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); background: rgba(0, 212, 255, 0.14); }
.mm-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.mm-btn.on { color: var(--secondary); border-color: rgba(0, 255, 136, 0.42); }
.mm-btn.danger:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); background: rgba(255, 107, 53, 0.14); }
.mm-btn.primary {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  border: 0; color: var(--btn-primary-text); font-weight: 600;
}
/* primary 悬停必须重新声明渐变底，否则会被上方通用 hover 的半透明背景覆盖成暗色 */
.mm-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  color: var(--btn-primary-text); transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(0, 212, 255, 0.4);
}
.mm-btn.ghost { background: transparent; }
.mm-btn.wide { height: 34px; padding: 0 18px; font-size: 13px; }

.mm-form h4 { margin: 0 0 12px; font-size: 14.5px; color: var(--primary); }
.mm-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 11px; }
.mm-f { display: flex; flex-direction: column; gap: 5px; }
.mm-f.span2 { grid-column: 1 / -1; }
.mm-f > span { font-size: 12px; color: var(--text-secondary); }
.mm-i {
  height: 34px; padding: 0 10px; border-radius: 8px; outline: none;
  background: var(--input-bg); border: 1px solid var(--tint-border);
  color: var(--text-primary); font-family: inherit; font-size: 13px; width: 100%;
}
.mm-i:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(0, 212, 255, 0.1); }
.mm-i::placeholder { color: var(--text-muted); }
.mm-key { display: flex; gap: 7px; align-items: center; }
.mm-key .mm-btn { flex-shrink: 0; height: 34px; }
.mm-opts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 13px; }
.mm-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--text-secondary); cursor: pointer; }
.mm-check input { accent-color: var(--primary); width: 14px; height: 14px; cursor: pointer; }
.mm-note { margin: 13px 0 0; font-size: 11.8px; line-height: 1.7; color: var(--text-muted); }
.mm-note code { color: var(--primary); word-break: break-all; }
.mm-err { margin: 10px 0 0; font-size: 12.5px; color: var(--accent); }
.mm-foot {
  position: sticky; bottom: 0; z-index: 2;
  display: flex; justify-content: flex-end; gap: 9px;
  margin: 16px -18px 0; padding: 12px 18px 14px;
  background: var(--surface-bg);
  border-top: 1px solid var(--tint-border);
}
.mm-foot .mm-btn { height: 34px; padding: 0 18px; font-size: 13px; }

.mm-footbar {
  padding: 12px 18px; border-top: 1px solid var(--tint-border);
  background: var(--navbar-bg); display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
}
.mm-tip { margin: 0; font-size: 11.5px; color: var(--text-muted); }

.mm-enter-active, .mm-leave-active { transition: opacity 0.2s ease; }
.mm-enter-active .mm-panel, .mm-leave-active .mm-panel { transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1); }
.mm-enter-from, .mm-leave-to { opacity: 0; }
.mm-enter-from .mm-panel, .mm-leave-to .mm-panel { transform: translateY(-14px) scale(0.98); }
</style>
