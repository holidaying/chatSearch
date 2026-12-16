<template>
  <Teleport to="body">
    <Transition name="am">
      <div v-if="open" class="am-mask">
        <section class="am-panel" role="dialog" aria-modal="true" aria-label="通用智能体管理">
          <header class="am-head">
            <div class="am-title">
              <span class="am-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 9h6v6H9z" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
                </svg>
              </span>
              <div>
                <h3>通用智能体管理</h3>
                <p>把现场每份报告模板的格式约束做成一个智能体，进入会话时填写变量后随提示词送给大模型</p>
              </div>
            </div>
            <button class="am-x" type="button" title="关闭" @click="close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <div class="am-body">
            <!-- 列表态 -->
            <div v-if="!editing" class="am-list">
              <p v-if="agentState.loading" class="am-empty">正在读取智能体配置…</p>
              <p v-else-if="!agentState.list.length" class="am-empty">
                还没有任何通用智能体，点击下方「新增智能体」，或先恢复出厂定义再改。
              </p>

              <p v-else class="am-hint">
                共 {{ agentState.list.length }} 个通用智能体 · 提示词中含变量的有 {{ varAgents.length }} 个
              </p>

              <article
                v-for="a in sortedList"
                :key="a.id"
                class="am-item"
                :class="{ off: !a.enabled }"
              >
                <div class="am-row1">
                  <span class="am-ico" v-html="a.icon"></span>
                  <span class="am-name">{{ a.name }}</span>
                  <span class="am-tag">{{ a.category }}</span>
                  <span v-if="a.builtin && !a.dirty" class="am-badge">出厂</span>
                  <span v-else-if="a.builtin" class="am-badge mod">已修改</span>
                  <span v-else class="am-badge self">自建</span>
                  <span v-if="agentVars(a).length" class="am-badge vars" :title="'变量：' + agentVars(a).join('、')">
                    变量 {{ agentVars(a).length }}
                  </span>
                  <div class="am-acts">
                    <button class="am-btn" type="button" @click="startEdit(a)">编辑</button>
                    <button v-if="a.builtin" class="am-btn" type="button" @click="onRestore(a)">恢复默认</button>
                    <button class="am-btn danger" type="button" @click="onRemove(a)">删除</button>
                  </div>
                </div>
                <p class="am-desc">{{ a.description || '未填写简介' }}</p>
                <p v-if="agentVars(a).length" class="am-varlist font-mono">
                  {{ '{{' + agentVars(a).join('} {{') + '}' }}
                </p>
              </article>

              <div v-if="removed.length" class="am-removed">
                <span>有 {{ removed.length }} 个出厂智能体已被删除</span>
                <button class="am-btn" type="button" @click="onRestoreAll">全部恢复默认</button>
              </div>
            </div>

            <!-- 新增 / 编辑表单态 -->
            <form v-else class="am-form" @submit.prevent="submit">
              <h4>{{ form.id ? '编辑智能体' : '新增智能体' }}</h4>

              <div class="am-grid">
                <label class="am-f">
                  <span>名称</span>
                  <input v-model="form.name" class="am-i" maxlength="20" placeholder="如：月度安全态势报告" />
                </label>
                <label class="am-f">
                  <span>分类</span>
                  <input v-model="form.category" class="am-i" list="am-cats" maxlength="12" placeholder="通用 / 报告 / 写作 / 质检" />
                  <datalist id="am-cats">
                    <option v-for="c in CATEGORY_PRESETS" :key="c" :value="c"></option>
                  </datalist>
                </label>
                <label class="am-f">
                  <span>图标</span>
                  <select v-model="form.iconKey" class="am-i" @change="onIconChange">
                    <option v-for="i in ICON_OPTIONS" :key="i.key" :value="i.key">{{ i.label }}</option>
                  </select>
                </label>
                <label class="am-f">
                  <span>标签（逗号分隔）</span>
                  <input v-model="form.tags" class="am-i" placeholder="如：报告，月报" maxlength="80" />
                </label>
                <label class="am-f span2">
                  <span>简介</span>
                  <input v-model="form.description" class="am-i" maxlength="120" placeholder="一句话说明这个智能体擅长什么" />
                </label>
              </div>

              <div class="am-block">
                <div class="am-block-head">
                  <span>提示词（System Prompt）<em>作为大模型的行为约束，进入会话时整体发送</em></span>
                  <button class="am-btn mini" type="button" title="在末尾插入一个变量占位符" @click="insertVar">
                    插入 <span class="font-mono" v-text="VAR_SAMPLE"></span>
                  </button>
                </div>
                <textarea
                  ref="promptRef"
                  v-model="form.systemPrompt"
                  class="am-i am-area font-mono"
                  rows="10"
                  spellcheck="false"
                  placeholder="你是…&#10;报告必须包含以下章节：&#10;1. 总体情况（{{统计周期}}）&#10;2. …&#10;要求：只依据给出的数据，不得编造。"
                ></textarea>
                <p class="am-vars" :class="{ none: !formVars.length }">
                  <template v-if="formVars.length">
                    识别到 {{ formVars.length }} 个变量：<b class="font-mono">{{ varsLabel(formVars) }}</b>
                    ，进入会话时会弹窗要求填写
                  </template>
                  <template v-else>
                    未检测到变量。模板里变化的部分（单位名称、统计周期、口径等）建议写成
                    <b class="font-mono" v-text="'{{统计周期}}'"></b> 的形式
                  </template>
                </p>
              </div>

              <div class="am-block">
                <span class="am-block-tit">预设问题（每行一条，最多 5 条）</span>
                <textarea v-model="form.presetQuestions" class="am-i am-area" rows="3" spellcheck="false" placeholder="帮我按模板生成本月报告"></textarea>
              </div>

              <!-- Dify 接入：appKey 的真源放在「设置大模型」，智能体只保存对那条配置的引用 -->
              <div class="am-block">
                <div class="am-block-head">
                  <span class="am-block-tit">Dify 接入</span>
                  <button class="am-btn mini" type="button" :disabled="testing" @click="testDify">
                    {{ testing ? '测试中…' : '测试连接' }}
                  </button>
                </div>
                <div class="am-opts am-radios">
                  <label class="am-check">
                    <input v-model="form.difyMode" type="radio" value="" @change="testResult = null" /> 不启用（走大模型配置）
                  </label>
                  <label class="am-check">
                    <input v-model="form.difyMode" type="radio" value="model" @change="testResult = null" /> 引用已有 Dify 模型配置
                  </label>
                  <label class="am-check">
                    <input v-model="form.difyMode" type="radio" value="inline" @change="testResult = null" /> 直接填写 appKey
                  </label>
                </div>

                <template v-if="form.difyMode === 'model'">
                  <select v-model="form.difyModelId" class="am-i">
                    <option value="">请选择一条 Dify 模型配置…</option>
                    <option v-for="m in difyOptions" :key="m.id" :value="m.id">{{ m.label }}</option>
                  </select>
                  <p v-if="difyStale" class="am-vars warn">
                    引用的模型配置已被删除，保存后该智能体会回落到聊天框当前选择的大模型；仍可以保存，改选其它配置即可覆盖。
                  </p>
                  <p v-else-if="!difyOptions.length" class="am-vars none">
                    还没有 Dify 类型的模型配置，请先在右上角「设置模型」里新增（类型选 Dify 智能体 / 对话 或 Dify 工作流）。
                  </p>
                </template>

                <div v-else-if="form.difyMode === 'inline'" class="am-grid">
                  <label class="am-f span2">
                    <span>应用 API 地址<em>Dify 应用的 API 基址（含 /v1），只填到主机名也可以，保存后自动补齐</em></span>
                    <input v-model="form.difyBaseUrl" class="am-i font-mono" placeholder="http://10.0.0.5/v1" autocomplete="off" />
                  </label>
                  <label class="am-f">
                    <span>appKey<em>该密钥会保存在本地智能体的 config 里；多处复用请改用「引用模型配置」</em></span>
                    <input v-model="form.difyAppKey" class="am-i font-mono" type="password" autocomplete="off" placeholder="dataset-…" />
                  </label>
                  <label class="am-f">
                    <span>应用类型<em>决定调用 /chat-messages 还是 /workflows/run</em></span>
                    <select v-model="form.difyAppType" class="am-i">
                      <option v-for="t in APP_TYPES" :key="t" :value="t">{{ APP_TYPE_LABELS[t] }}</option>
                    </select>
                  </label>
                </div>

                <p class="am-vars none">{{ difyNote }}</p>
                <p v-if="testResult" class="am-vars" :class="testResult.ok ? 'ok' : 'warn'">{{ testResult.text }}</p>
              </div>

              <div class="am-opts">
                <label class="am-check"><input v-model="form.enabled" type="checkbox" /> 启用</label>
                <label class="am-check"><input v-model="form.capabilities.thinking" type="checkbox" /> 支持思考模式</label>
                <label class="am-check"><input v-model="form.capabilities.vision" type="checkbox" /> 支持图片输入</label>
              </div>

              <p v-if="formError" class="am-err">{{ formError }}</p>

              <div class="am-foot">
                <button class="am-btn ghost" type="button" @click="cancel">返回列表</button>
                <button class="am-btn primary" type="submit" :disabled="agentState.saving">
                  {{ agentState.saving ? '保存中…' : form.id ? '保存修改' : '确认新增' }}
                </button>
              </div>
            </form>
          </div>

          <footer v-if="!editing" class="am-footbar">
            <button class="am-btn primary wide" type="button" @click="startAdd">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              新增智能体
            </button>
            <button class="am-btn ghost" type="button" :disabled="!dirtyCount && !removed.length" @click="onRestoreAll">
              恢复出厂定义
            </button>
            <p class="am-tip">仅保存在当前浏览器的 IndexedDB 中，不会上传；中枢下发的业务智能体不在此列表，也不受删除影响。</p>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useAgentStore } from '@/composables/useAgentStore'
import { useModelStore } from '@/composables/useModelStore'
import { AGENT_ICON_KEYS, APP_TYPES, ICONS } from '@/api/agent'
import { PROVIDERS, isDifyProvider } from '@/utils/modelStore'
import { extractVars, varsLabel } from '@/utils/promptVars'

const props = defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'toast'])

const {
  agentState, addAgent, editAgent, removeAgent, restoreAgent,
  restoreAllFactoryAgents, listRemovedFactory, agentToForm, ensureLocalAgents
} = useAgentStore()
const { modelState, ensureModels } = useModelStore()

const editing = ref(false)
const formError = ref('')
const promptRef = ref(null)
const CATEGORY_PRESETS = ['通用', '报告', '写作', '质检']
const ICON_OPTIONS = AGENT_ICON_KEYS
/** Dify 应用类型文案（键与 api/agent.js 的 APP_TYPES 一一对应） */
const APP_TYPE_LABELS = {
  chat: 'Chat（对话）',
  agent: 'Agent（智能体对话）',
  completion: 'Completion（文本生成）',
  workflow: 'Workflow（工作流）'
}
/** Dify /parameters 返回的 model_mode → 本系统 appType */
const APP_TYPE_BY_MODE = { chat: 'chat', 'agent-chat': 'agent', agent: 'agent', completion: 'completion', workflow: 'workflow' }
/** 变量占位符示例（模板插值会吞掉花括号，故用常量 + v-text 输出） */
const VAR_SAMPLE = '{{变量名}}'

/** 表单里的 icon 用键名选择，出厂 svg 字符串反查键名，查不到就按「通用业务」 */
function iconKeyOf(svg) {
  const hit = AGENT_ICON_KEYS.find((i) => ICONS[i.key] === svg)
  return hit ? hit.key : 'business'
}

const emptyForm = () => ({
  id: '', name: '', category: '报告', icon: ICONS.report, iconKey: 'report',
  description: '', tags: '', systemPrompt: '', presetQuestions: '',
  capabilities: { thinking: true, vision: false }, enabled: true,
  // Dify 接入：'' 不启用 / model 引用模型配置 / inline 直接填 appKey
  difyMode: '', difyModelId: '', difyBaseUrl: '', difyAppKey: '', difyAppType: 'chat'
})
const form = reactive(emptyForm())
const testing = ref(false)
const testResult = ref(null)

const sortedList = computed(() => [...agentState.list].sort((a, b) => (a.order ?? 100) - (b.order ?? 100)))
const agentVars = (a) => extractVars(a?.systemPrompt)
const varAgents = computed(() => agentState.list.filter((a) => agentVars(a).length))
const removed = computed(() => listRemovedFactory())
const dirtyCount = computed(() => agentState.list.filter((a) => a.builtin && a.dirty).length)

const formVars = computed(() => extractVars(form.systemPrompt))

// ============ Dify 接入 ============

/** 「设置大模型」里所有 Dify 类型的条目，作为引用候选（带上原始条目以便取 baseUrl / apiKey） */
const difyOptions = computed(() => (modelState.list || [])
  .filter((m) => isDifyProvider(m.provider))
  .map((m) => ({
    id: String(m.id),
    label: `${m.name} · ${PROVIDERS[m.provider]?.label || m.provider}`,
    entry: m
  })))

/** 当前引用命中的模型配置条目；不启用 / 直接填写 / 条目已删除时为 null */
const difyEntry = computed(() => (form.difyMode === 'model'
  ? (difyOptions.value.find((o) => o.id === String(form.difyModelId)) || null)?.entry || null
  : null))

/** 选了「引用」但那条配置已被删除 */
const difyStale = computed(() => form.difyMode === 'model' && !!String(form.difyModelId).trim() && !difyEntry.value)

/** 表单底部的说明，随接入方式变化 */
const difyNote = computed(() => {
  if (form.difyMode === 'model') {
    const e = difyEntry.value
    if (!e) return difyStale.value ? '' : '进入会话时直连被引用的 Dify 应用，appKey 由该模型配置提供，改一处即可全局生效。'
    return `进入会话时直连「${e.name}」对应的 Dify 应用（${e.baseUrl || '未填地址'}），提示词变量随 inputs 一并发送；Workflow 类型不保留会话 ID。`
  }
  if (form.difyMode === 'inline') return '仅这个智能体使用该 Dify 应用；地址与 appKey 保存在本地智能体的 config 字段里。'
  return '不启用时，进入会话仍使用聊天框当前选择的大模型配置。'
})

/** 归一成 Dify API 基址：去掉误填的端点后缀，缺 /v1 自动补齐（与 runtimeFromModel 同规则） */
function difyApiRoot(v) {
  let base = String(v || '').trim().replace(/\/+$/, '')
  base = base.replace(/\/(chat-messages|completion-messages|workflows\/run|parameters|info)$/i, '')
  if (base && !/\/v\d+$/i.test(base)) base = `${base}/v1`
  return base
}

/** 测试连接的目标地址与密钥：引用模式取被引用条目，直接填写模式取表单当前输入 */
function difyTarget() {
  if (form.difyMode === 'model') {
    const e = difyEntry.value
    return e ? { baseUrl: e.baseUrl, apiKey: e.apiKey, appType: String(e.appType || (e.provider === 'dify-workflow' ? 'workflow' : 'chat')) } : null
  }
  if (form.difyMode === 'inline') return { baseUrl: form.difyBaseUrl, apiKey: form.difyAppKey, appType: form.difyAppType }
  return null
}

/**
 * GET {apiBaseUrl}/parameters 探测应用可用性。
 * 该接口是应用级元数据，返回 model_mode / opening_statement / user_input_form /
 * suggested_questions / system_parameters 等，既能验证 appKey，也能纠正填错的应用类型。
 */
async function testDify() {
  const t = difyTarget()
  if (!t) {
    testResult.value = { ok: false, text: '请先选择「引用已有 Dify 模型配置」或「直接填写 appKey」' }
    return
  }
  const base = difyApiRoot(t.baseUrl)
  const key = String(t.apiKey || '').trim()
  if (!base) {
    testResult.value = { ok: false, text: form.difyMode === 'model' ? '被引用的模型配置没有地址，请到「设置模型」补齐' : '请先填写 Dify 应用 API 地址' }
    return
  }
  if (!key) {
    testResult.value = { ok: false, text: form.difyMode === 'model' ? '被引用的模型配置没有 appKey，请到「设置模型」补齐' : '请先填写 appKey' }
    return
  }
  testing.value = true
  try {
    const resp = await fetch(`${base}/parameters`, { headers: { Authorization: `Bearer ${key}` } })
    if (!resp.ok) {
      const hint = resp.status === 401 || resp.status === 403
        ? 'appKey 无效，或该密钥没有这个应用的访问权限'
        : resp.status === 404
          ? '地址不对：请填应用的 API 基址（含 /v1），不是控制台页面地址'
          : `HTTP ${resp.status}`
      testResult.value = { ok: false, text: `连接失败：${hint}` }
      emit('toast', { type: 'err', text: 'Dify 连接失败' })
      return
    }
    const j = await resp.json().catch(() => ({}))
    const mode = String(j.model_mode || '').trim().toLowerCase()
    const detected = APP_TYPE_BY_MODE[mode]
    let extra = ''
    if (detected && detected !== t.appType) {
      if (form.difyMode === 'inline') {
        form.difyAppType = detected
        extra = `，应用类型已按 model_mode 纠正为 ${APP_TYPE_LABELS[detected]}`
      } else {
        extra = `，但该模型配置标注的类型是 ${APP_TYPE_LABELS[t.appType] || t.appType}，与探测到的 ${APP_TYPE_LABELS[detected]} 不一致，请到「设置模型」修改`
      }
    }
    const inputs = Array.isArray(j.user_input_form) ? j.user_input_form.length : 0
    const questions = Array.isArray(j.suggested_questions) ? j.suggested_questions.length : 0
    testResult.value = {
      ok: true,
      text: `应用可用${mode ? `（model_mode: ${mode}）` : '（响应未返回 model_mode，按已选类型调用）'}：`
        + `开场白${j.opening_statement ? '已配置' : '未配置'}、输入变量 ${inputs} 个、预设问题 ${questions} 条${extra}`
    }
    emit('toast', { type: 'ok', text: 'Dify 应用可用' })
  } catch (e) {
    testResult.value = {
      ok: false,
      text: `请求未能发出：${String(e?.message || e || '未知错误')}（地址不可达、证书不受信，或被浏览器 CORS 拦截）`
    }
    emit('toast', { type: 'err', text: 'Dify 地址不可达' })
  } finally {
    testing.value = false
  }
}

watch(() => props.open, async (v) => {
  if (!v) return
  await Promise.all([ensureLocalAgents(), ensureModels()])
  editing.value = false
  formError.value = ''
})

function onIconChange() {
  form.icon = ICONS[form.iconKey] || ICONS.business
}

function startAdd() {
  Object.assign(form, emptyForm())
  formError.value = ''
  testResult.value = null
  editing.value = true
}

function startEdit(a) {
  Object.assign(form, agentToForm(a))
  form.iconKey = iconKeyOf(form.icon)
  formError.value = ''
  testResult.value = null
  editing.value = true
}

function insertVar() {
  const name = window.prompt('变量名（进入会话时要求填写，如：统计周期）', '')
  if (name === null) return
  const n = String(name).trim()
  if (!n) {
    formError.value = '变量名不能为空'
    return
  }
  form.systemPrompt = `${form.systemPrompt}${form.systemPrompt && !/\s$/.test(form.systemPrompt) ? ' ' : ''}{{${n}}}`
  formError.value = ''
}

async function submit() {
  formError.value = ''
  const payload = { ...form, icon: ICONS[form.iconKey] || form.icon }
  const res = form.id ? await editAgent(form.id, payload) : await addAgent(payload)
  if (!res.ok) {
    formError.value = res.error
    return
  }
  emit('toast', { type: 'ok', text: form.id ? '智能体已保存' : `已新增智能体「${res.agent.name}」` })
  editing.value = false
}

async function onRemove(a) {
  const tip = a.builtin
    ? `确定删除出厂智能体「${a.name}」？删除后可点「恢复出厂定义」找回。`
    : `确定删除智能体「${a.name}」？已有会话仍可继续，但不会再出现在候选列表中。`
  if (!window.confirm(tip)) return
  const res = await removeAgent(a.id)
  emit('toast', { type: res.ok ? 'ok' : 'err', text: res.ok ? `已删除「${a.name}」` : res.error })
}

async function onRestore(a) {
  const res = await restoreAgent(a.id)
  emit('toast', { type: res.ok ? 'ok' : 'err', text: res.ok ? `「${a.name}」已恢复出厂定义` : res.error })
}

async function onRestoreAll() {
  if (!window.confirm('把所有出厂智能体恢复为出厂定义？本地自建的智能体会保留。')) return
  await restoreAllFactoryAgents()
  emit('toast', { type: 'ok', text: '出厂智能体已恢复默认' })
}

function cancel() {
  editing.value = false
  formError.value = ''
  testResult.value = null
}

function close() {
  if (editing.value) {
    editing.value = false
    return
  }
  emit('close')
}
</script>

<style scoped>
.am-mask {
  position: fixed; inset: 0; z-index: 2150;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: var(--overlay-bg); backdrop-filter: blur(4px);
}
.am-panel {
  width: min(860px, 100%); max-height: min(86vh, 780px);
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--card-bg);
  border: 1px solid var(--tint-border); border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
}
.am-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 14px;
  padding: 16px 18px; border-bottom: 1px solid var(--tint-border);
}
.am-title { display: flex; gap: 11px; align-items: flex-start; }
.am-icon {
  width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center;
  color: var(--primary); background: rgba(0, 212, 255, 0.1); border: 1px solid var(--tint-border);
}
.am-title h3 { margin: 0; font-size: 14.5px; color: var(--text-primary); font-weight: 600; }
.am-title p { margin: 3px 0 0; font-size: 12px; color: var(--text-muted); line-height: 1.5; max-width: 620px; }
.am-x {
  background: transparent; border: 0; color: var(--text-muted); cursor: pointer;
  display: flex; padding: 4px; border-radius: 6px;
}
.am-x:hover { color: var(--accent); background: rgba(255, 107, 53, 0.1); }
.am-body { flex: 1; overflow-y: auto; padding: 16px 18px; }

.am-empty { margin: 0; padding: 26px 0; text-align: center; font-size: 12.8px; color: var(--text-muted); }
.am-hint { margin: 0 0 12px; font-size: 12px; color: var(--text-muted); }

.am-list { display: flex; flex-direction: column; gap: 10px; }
.am-item {
  padding: 12px 14px; border-radius: 12px;
  background: rgba(255, 255, 255, 0.02); border: 1px solid var(--tint-border);
}
.am-item.off { opacity: 0.55; }
.am-row1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.am-ico { display: flex; color: var(--primary); }
.am-ico :deep(svg) { width: 15px; height: 15px; }
.am-name { font-size: 13.5px; font-weight: 600; color: var(--text-primary); }
.am-tag {
  font-size: 11px; padding: 1px 7px; border-radius: 999px;
  background: rgba(0, 255, 136, 0.1); color: var(--secondary); border: 1px solid rgba(0, 255, 136, 0.24);
}
.am-badge {
  font-size: 11px; padding: 1px 7px; border-radius: 999px; color: #9FB2C9;
  background: rgba(150, 170, 200, 0.12); border: 1px solid rgba(150, 170, 200, 0.24);
}
.am-badge.mod { color: #FFD37A; background: rgba(255, 200, 87, 0.12); border-color: rgba(255, 200, 87, 0.3); }
.am-badge.self { color: #8FB8FF; background: rgba(76, 141, 255, 0.12); border-color: rgba(76, 141, 255, 0.3); }
.am-badge.vars { color: var(--primary); background: rgba(0, 212, 255, 0.1); border-color: var(--primary); }
.am-acts { margin-left: auto; display: flex; gap: 6px; }
.am-desc { margin: 7px 0 0; font-size: 12.2px; color: var(--text-secondary); line-height: 1.55; }
.am-varlist { margin: 6px 0 0; font-size: 11.5px; color: var(--primary); opacity: 0.85; word-break: break-all; }
.am-removed {
  display: flex; align-items: center; gap: 10px; margin-top: 4px; padding: 10px 12px;
  border-radius: 10px; font-size: 12.3px; color: #FFD37A;
  background: rgba(255, 200, 87, 0.08); border: 1px solid rgba(255, 200, 87, 0.26);
}

.am-btn {
  padding: 5px 11px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 12px;
  background: var(--hover-bg); border: 1px solid var(--tint-border); color: var(--text-secondary);
  transition: all 0.18s;
}
.am-btn:hover:not(:disabled) { color: var(--primary); border-color: var(--primary); }
.am-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.am-btn.danger:hover:not(:disabled) { color: var(--accent); border-color: rgba(255, 107, 53, 0.5); }
.am-btn.ghost { background: transparent; }
.am-btn.primary {
  color: var(--btn-primary-text); font-weight: 600; border-color: transparent;
  background: linear-gradient(135deg, var(--primary), var(--secondary));
}
/* primary 悬停保持渐变底与浅色文字，避免被通用 hover 覆盖 */
.am-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  color: var(--btn-primary-text); transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(0, 212, 255, 0.4);
}
.am-btn.mini { padding: 3px 9px; font-size: 11.5px; }
.am-btn.wide { display: inline-flex; align-items: center; gap: 6px; }

.am-form h4 { margin: 0 0 14px; font-size: 13.5px; color: var(--text-primary); font-weight: 600; }
.am-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.am-f { display: flex; flex-direction: column; gap: 5px; }
.am-f > span, .am-block > span, .am-block-head > span { font-size: 12px; color: var(--text-secondary); }
.am-f > span em { display: block; font-style: normal; font-size: 11px; color: var(--text-muted); margin-top: 2px; }
.am-f.span2 { grid-column: span 2; }
.am-i {
  height: 32px; padding: 0 10px; border-radius: 8px; font-family: inherit; font-size: 12.8px;
  background: var(--surface-bg); border: 1px solid var(--tint-border); color: var(--text-primary);
  outline: none; box-sizing: border-box; width: 100%;
}
.am-i:focus { border-color: var(--primary); }
.am-area { height: auto; padding: 9px 10px; line-height: 1.6; resize: vertical; }
select.am-i { cursor: pointer; }
.am-block { margin-top: 14px; display: flex; flex-direction: column; gap: 6px; }
.am-block-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.am-block-tit { font-size: 12px; color: var(--text-secondary); }
.am-radios { margin-top: 2px; }
.am-vars {
  margin: 0; padding: 8px 10px; border-radius: 8px; font-size: 11.8px; line-height: 1.6;
  color: var(--primary); background: var(--hover-bg); border: 1px solid var(--tint-border);
}
.am-vars.none { color: #9FB2C9; background: rgba(150, 170, 200, 0.06); border-color: rgba(150, 170, 200, 0.18); }
.am-vars b { font-weight: 600; }
.am-vars.warn { color: #FFD37A; background: rgba(255, 200, 87, 0.08); border-color: rgba(255, 200, 87, 0.28); }
.am-vars.ok { color: var(--secondary); background: rgba(0, 255, 136, 0.07); border-color: rgba(0, 255, 136, 0.24); }
.am-opts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 14px; }
.am-check { display: flex; align-items: center; gap: 6px; font-size: 12.3px; color: var(--text-secondary); cursor: pointer; }
.am-check input { accent-color: var(--primary); }
.am-err {
  margin: 12px 0 0; padding: 8px 12px; border-radius: 8px; font-size: 12.3px;
  background: rgba(255, 107, 53, 0.1); border: 1px solid rgba(255, 107, 53, 0.3); color: var(--accent);
}
.am-foot { display: flex; justify-content: flex-end; gap: 9px; margin-top: 16px; }
.am-footbar {
  display: flex; align-items: center; gap: 10px; padding: 13px 18px;
  border-top: 1px solid var(--tint-border);
}
.am-tip { margin: 0; font-size: 11.5px; color: var(--text-muted); line-height: 1.5; }

.am-enter-active, .am-leave-active { transition: opacity 0.18s ease; }
.am-enter-active .am-panel, .am-leave-active .am-panel { transition: transform 0.2s ease; }
.am-enter-from, .am-leave-to { opacity: 0; }
.am-enter-from .am-panel, .am-leave-to .am-panel { transform: translateY(10px) scale(0.985); }
</style>
