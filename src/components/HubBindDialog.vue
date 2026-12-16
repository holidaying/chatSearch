<!--
  中枢业务智能体的 Dify 绑定弹窗

  中枢「智能体管理」下发的业务智能体在本系统只读（名称 / 提示词 / 标签归中枢维护），
  而中枢自己的表单保存时会把 agent_info.config 整个覆盖成 { chatUrl, requiredSkills, ... }，
  既没有 Dify 入口也留不住 dify 键。所以这里只补「这条业务智能体走哪个 Dify 应用」，
  写进本地覆盖表（utils/hubBindStore），拉取中枢数据后在 resolveAgentRuntime 里合并生效。

  范式与 AgentManager 的 Dify 区块一致：三态接入 + GET {base}/parameters 探测。
-->
<template>
  <div v-if="open && agent" class="hb-mask" @click.self="cancel">
    <div class="hb-panel" role="dialog" aria-modal="true" aria-label="配置 Dify 接入">
      <header class="hb-head">
        <div>
          <h3 class="hb-title">Dify 接入 · {{ agent.name }}</h3>
          <p class="hb-sub">中枢下发的业务智能体，名称与提示词在中枢维护，这里只绑定运行时</p>
        </div>
        <button class="hb-x" type="button" aria-label="关闭" @click="cancel">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" />
          </svg>
        </button>
      </header>

      <div class="hb-body">
        <p v-if="hubInline" class="hb-note">
          中枢已在 config 里内联下发过 Dify 配置（{{ hubInline.appType }} · {{ hubInline.apiBaseUrl }}）。
          保持「不启用」即沿用该配置；一旦在此绑定，本浏览器的选择优先。
        </p>

        <div class="hb-opts">
          <label class="hb-radio">
            <input v-model="form.mode" type="radio" value="" @change="testResult = null" /> 不启用
          </label>
          <label class="hb-radio">
            <input v-model="form.mode" type="radio" value="model" @change="testResult = null" /> 引用已有 Dify 模型配置
          </label>
          <label class="hb-radio">
            <input v-model="form.mode" type="radio" value="inline" @change="testResult = null" /> 直接填写 appKey
          </label>
        </div>

        <template v-if="form.mode === 'model'">
          <select v-model="form.difyModelId" class="hb-i" :disabled="!difyOptions.length">
            <option value="">{{ difyOptions.length ? '请选择一条 Dify 模型配置…' : '（暂无 Dify 类型的模型配置）' }}</option>
            <option v-for="m in difyOptions" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
          <p v-if="difyStale" class="hb-warn">
            引用的模型配置已被删除，保存后该智能体回落到中枢下发值或聊天框当前大模型；改选其它配置即可覆盖。
          </p>
          <div v-else-if="!difyOptions.length" class="hb-empty">
            <p>下拉是空的：本系统还没有 Dify 类型的大模型配置。两种做法任选其一：</p>
            <ol>
              <li>点下面的「改为直接填写 appKey」，appKey 只绑在这一条业务智能体上；</li>
              <li>或到右上角「设置模型」新增一条类型为 <b>Dify 智能体 / 对话</b> 或
                <b>Dify 工作流</b> 的配置，回到这里即可选中它（多处复用推荐这种）。</li>
            </ol>
            <button class="hb-btn primary" type="button" @click="switchToInline">改为直接填写 appKey</button>
          </div>
        </template>

        <div v-else-if="form.mode === 'inline'" class="hb-grid">
          <label class="hb-f span2">
            <span>应用 API 地址</span>
            <input v-model="form.apiBaseUrl" class="hb-i mono" placeholder="http://10.0.0.5/v1" autocomplete="off" />
          </label>
          <label class="hb-f">
            <span>appKey</span>
            <input v-model="form.apiKey" class="hb-i mono" type="password" autocomplete="off" placeholder="app-…" />
          </label>
          <label class="hb-f">
            <span>应用类型</span>
            <select v-model="form.appType" class="hb-i">
              <option v-for="t in APP_TYPES" :key="t" :value="t">{{ APP_TYPE_LABELS[t] }}</option>
            </select>
          </label>
        </div>

        <p class="hb-tip">{{ modeNote }}</p>
        <p v-if="testResult" class="hb-result" :class="testResult.ok ? 'ok' : 'bad'">{{ testResult.text }}</p>

        <!-- 结果整理：工作流返回的原始 JSON 交给一个模型按规则重写后再显示 -->
        <div class="hb-sep"></div>
        <h4 class="hb-h4">结果整理</h4>
        <p v-if="linkedTemplate" class="hb-tpl">
          场景管理「报告模板」已关联：<b>{{ linkedTemplate.name }}</b>
          <button class="hb-tpl-btn" type="button" @click="applyTemplateRule">套用它的规则</button>
        </p>
        <label class="hb-radio">
          <input v-model="post.enabled" type="checkbox" /> 把返回结果交给模型按规则总结后再显示
        </label>
        <template v-if="post.enabled">
          <select v-model="post.modelId" class="hb-i">
            <option value="">请选择用于整理的模型配置…</option>
            <option v-for="m in allModels" :key="m.id" :value="String(m.id)">
              {{ m.name }} · {{ PROVIDERS[m.provider]?.label || m.provider }}
            </option>
          </select>
          <label class="hb-f span2">
            <span>整理规则（留空用默认规则）</span>
            <textarea
              v-model="post.prompt"
              class="hb-i hb-ta"
              rows="6"
              :placeholder="DEFAULT_SUMMARY_PROMPT"
            />
          </label>
          <p class="hb-tip">原始结果只在整理失败时原样显示；整理过程按所选模型计费。</p>
        </template>
      </div>

      <footer class="hb-foot">
        <button v-if="bound" class="hb-btn ghost" type="button" @click="unbind">清除本地绑定</button>
        <span class="hb-spacer"></span>
        <button class="hb-btn ghost" type="button" :disabled="testing" @click="testDify">
          {{ testing ? '测试中…' : '测试连接' }}
        </button>
        <button class="hb-btn ghost" type="button" @click="cancel">取消</button>
        <button class="hb-btn primary" type="button" @click="save">保存</button>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { APP_TYPES } from '@/api/agent'
import { PROVIDERS, isDifyProvider } from '@/utils/modelStore'
import { DEFAULT_SUMMARY_PROMPT, bindOf, removeBind, setBind } from '@/utils/hubBindStore'
import { ensureTemplatesLoaded, templateForAgent } from '@/utils/reportTemplateStore'
import { state as modelState } from '@/composables/useModelStore'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 中枢下发的业务智能体对象 */
  agent: { type: Object, default: null }
})
const emit = defineEmits(['close', 'toast'])

const APP_TYPE_LABELS = {
  chat: '对话型 Chat',
  agent: 'Agent 智能体',
  completion: '文本生成 Completion',
  workflow: '工作流 Workflow'
}
const APP_TYPE_BY_MODE = { chat: 'chat', 'agent-chat': 'agent', agent: 'agent', completion: 'completion', workflow: 'workflow' }

const form = reactive({ mode: '', difyModelId: '', apiBaseUrl: '', apiKey: '', appType: 'chat' })
/** 结果整理配置：工作流返回原始内容后，交给指定模型按规则重写 */
const post = reactive({ enabled: false, modelId: '', prompt: '' })
const testResult = ref(null)
const testing = ref(false)

/** 可选的整理模型：任何能对话的配置都行（不只 Dify） */
const allModels = computed(() => (modelState.list || []).map((m) => ({ ...m, id: String(m.id) })))

/** 场景管理里关联到该智能体的报告模板（未单独配置整理规则时由它生效） */
const linkedTemplate = computed(() => templateForAgent(props.agent?.id))

/** 勾选「结果整理」时，若已关联模板则把模板规则/模型带进来，省得重复手写 */
watch(() => post.enabled, (on) => {
  if (!on || !linkedTemplate.value) return
  if (!post.prompt) post.prompt = linkedTemplate.value.prompt || ''
  if (!post.modelId) post.modelId = linkedTemplate.value.modelId || ''
})

function applyTemplateRule() {
  if (!linkedTemplate.value) return
  post.enabled = true
  post.prompt = linkedTemplate.value.prompt || DEFAULT_SUMMARY_PROMPT
  post.modelId = linkedTemplate.value.modelId || ''
}

onMounted(() => { ensureTemplatesLoaded() })

/** 中枢是否已内联下发 dify runtime，用于提示与「不启用」时的回落目标 */
const hubInline = computed(() => (props.agent?.runtime?.kind === 'dify' ? props.agent.runtime : null))
const bound = computed(() => {
  const b = bindOf(props.agent?.id)
  if (!b) return false
  return b.mode === 'inline' ? !!(b.apiBaseUrl && b.apiKey) : (b.mode === 'model' ? !!b.difyModelId : false)
})

const difyOptions = computed(() => (modelState.list || [])
  .filter((m) => isDifyProvider(m.provider))
  .map((m) => ({ id: String(m.id), label: `${m.name} · ${PROVIDERS[m.provider]?.label || m.provider}`, entry: m })))

const difyEntry = computed(() => (form.mode === 'model'
  ? difyOptions.value.find((o) => o.id === String(form.difyModelId))?.entry || null
  : null))

const difyStale = computed(() => form.mode === 'model' && !!String(form.difyModelId).trim() && !difyEntry.value)

const modeNote = computed(() => {
  if (form.mode === 'model') {
    const e = difyEntry.value
    if (!e) return difyStale.value ? '' : '进入会话时直连被引用的 Dify 应用，appKey 由该模型配置提供，改一处即可全局生效。'
    return `进入会话时直连「${e.name}」对应的 Dify 应用（${e.baseUrl || '未填地址'}）；Workflow 类型不保留会话 ID。`
  }
  if (form.mode === 'inline') return '仅这台浏览器上的这个智能体使用该 Dify 应用，地址与 appKey 存在本地，不会回写中枢。'
  return hubInline.value
    ? '沿用中枢 config 内联下发的 Dify 配置，本浏览器不再额外覆盖。'
    : '不启用时，进入会话仍使用聊天框当前选择的大模型配置。'
})

// 打开时以本地已有绑定为准回填，没有绑定则给出干净的空表单
watch(() => [props.open, props.agent?.id], () => {
  testResult.value = null
  const b = bindOf(props.agent?.id)
  form.mode = b?.mode || ''
  form.difyModelId = b?.difyModelId || ''
  form.apiBaseUrl = b?.apiBaseUrl || ''
  form.apiKey = b?.apiKey || ''
  form.appType = b?.appType || 'chat'
  post.enabled = !!(b?.postProcess && b.postProcess.enabled)
  post.modelId = b?.postProcess?.modelId || ''
  post.prompt = b?.postProcess?.prompt || ''
}, { immediate: true })

/** 归一成 Dify API 基址：去掉误填的端点后缀，缺 /v1 自动补齐（与 runtimeFromModel 同规则） */
function difyApiRoot(v) {
  let base = String(v || '').trim().replace(/\/+$/, '')
  base = base.replace(/\/(chat-messages|completion-messages|workflows\/run|parameters|info)$/i, '')
  if (base && !/\/v\d+$/i.test(base)) base = `${base}/v1`
  return base
}

function difyTarget() {
  if (form.mode === 'model') {
    const e = difyEntry.value
    return e
      ? { baseUrl: e.baseUrl, apiKey: e.apiKey, appType: String(e.appType || (e.provider === 'dify-workflow' ? 'workflow' : 'chat')) }
      : null
  }
  if (form.mode === 'inline') return { baseUrl: form.apiBaseUrl, apiKey: form.apiKey, appType: form.appType }
  return null
}

/** GET {apiBaseUrl}/parameters 探测应用：既验 appKey，也用 model_mode 纠正应用类型 */
async function testDify() {
  const t = difyTarget()
  if (!t) {
    testResult.value = { ok: false, text: '请先选择「引用已有 Dify 模型配置」或「直接填写 appKey」' }
    return
  }
  const base = difyApiRoot(t.baseUrl)
  const key = String(t.apiKey || '').trim()
  if (!base) {
    testResult.value = { ok: false, text: form.mode === 'model' ? '被引用的模型配置没有地址，请到「设置模型」补齐' : '请先填写 Dify 应用 API 地址' }
    return
  }
  if (!key) {
    testResult.value = { ok: false, text: form.mode === 'model' ? '被引用的模型配置没有 appKey，请到「设置模型」补齐' : '请先填写 appKey' }
    return
  }
  // Dify 应用密钥固定以 app- 开头；控制台密钥 / 数据集密钥（dataset-）走的是另一套接口，
  // 拿来调 /v1/parameters 必然 401，先拦住省得误判成「地址要加代理」。
  if (!/^app-/i.test(key)) {
    testResult.value = {
      ok: false,
      text: `密钥不是应用 appKey（当前以「${key.slice(0, 6)}…」开头）。`
        + `请到 Dify 应用页「访问 API → API 密钥」复制 app- 开头的密钥，`
        + (form.mode === 'model' ? '在「设置大模型」里替换该配置的密钥' : '重新填入上面的 appKey')
    }
    emit('toast', { type: 'err', text: 'appKey 格式不对' })
    return
  }
  testing.value = true
  try {
    const resp = await fetch(`${base}/parameters`, { headers: { Authorization: `Bearer ${key}` } })
    if (!resp.ok) {
      // 把 Dify 自己返回的 message 摊出来：能区分「密钥无效」和「请求没带对头」，
      // 也证明请求已经打通（拿得到状态码就说明不是跨域，不需要本地代理）
      let srv = ''
      try { const e = await resp.clone().json(); srv = String(e?.message || e?.code || '') } catch (err) { /* 非 JSON 响应忽略 */ }
      const hint = resp.status === 401 || resp.status === 403
        ? (srv ? `${srv}（appKey 与该应用不匹配，或密钥已被重新生成）` : 'appKey 无效，或该密钥没有这个应用的访问权限')
        : resp.status === 404
          ? '地址不对：请填应用的 API 基址（含 /v1），不是控制台页面地址'
          : `HTTP ${resp.status}`
      testResult.value = { ok: false, text: `连接失败：${hint} · 请求 ${base}/parameters` }
      emit('toast', { type: 'err', text: 'Dify 连接失败' })
      return
    }
    const j = await resp.json().catch(() => ({}))
    const detected = APP_TYPE_BY_MODE[String(j.model_mode || '').trim().toLowerCase()]
    let extra = ''
    if (detected && detected !== t.appType) {
      if (form.mode === 'inline') {
        form.appType = detected
        extra = `，应用类型已按 model_mode 纠正为 ${APP_TYPE_LABELS[detected]}`
      } else {
        extra = `，但该模型配置标注的是 ${APP_TYPE_LABELS[t.appType] || t.appType}，与探测到的 ${APP_TYPE_LABELS[detected]} 不一致，请到「设置模型」修改`
      }
    }
    const opening = String(j.opening_statement || '').trim().slice(0, 40)
    const inputs = Array.isArray(j.user_input_form) ? j.user_input_form.length : 0
    const questions = Array.isArray(j.suggested_questions) ? j.suggested_questions.length : 0
    testResult.value = {
      ok: true,
      text: `连接成功：${APP_TYPE_LABELS[detected] || j.model_mode || t.appType}`
        + `${inputs ? ` · 输入变量 ${inputs} 个` : ''}${questions ? ` · 推荐问题 ${questions} 条` : ''}`
        + `${opening ? ` · 开场白「${opening}」` : ''}${extra}`
    }
    emit('toast', { type: 'ok', text: 'Dify 连接正常' })
  } catch (e) {
    testResult.value = { ok: false, text: `请求失败：${e?.message || e}（疑似跨域未放行或地址不可达）` }
  } finally {
    testing.value = false
  }
}

function save() {
  const id = String(props.agent?.id || '')
  if (!id) return
  const postProcess = post.enabled
    ? { enabled: true, modelId: post.modelId, prompt: post.prompt }
    : null
  if (post.enabled && !post.modelId) {
    testResult.value = { ok: false, text: '已勾选结果整理，请选择用于整理的模型配置' }
    return
  }
  if (!form.mode) {
    // 只配了结果整理、没启用 Dify 覆盖：保留记录，别把整理规则一起删了
    if (postProcess) {
      setBind(id, { postProcess })
      emit('toast', { type: 'ok', text: '已保存结果整理规则（沿用中枢下发配置）' })
    } else {
      removeBind(id)
      emit('toast', { type: 'ok', text: '已恢复沿用中枢配置' })
    }
    emit('close')
    return
  }
  if (form.mode === 'model' && !form.difyModelId) {
    testResult.value = { ok: false, text: '请选择要引用的 Dify 模型配置' }
    return
  }
  if (form.mode === 'inline' && !(difyApiRoot(form.apiBaseUrl) && String(form.apiKey).trim())) {
    testResult.value = { ok: false, text: '直接填写模式需要同时给出 API 地址与 appKey' }
    return
  }
  const res = setBind(id, {
    mode: form.mode,
    difyModelId: form.difyModelId,
    apiBaseUrl: form.apiBaseUrl,
    apiKey: form.apiKey,
    appType: form.appType,
    postProcess
  })
  if (!res.ok) {
    testResult.value = { ok: false, text: res.error || '保存失败' }
    return
  }
  emit('toast', { type: 'ok', text: res.bind ? 'Dify 绑定已保存（仅本浏览器）' : '已清除 Dify 绑定' })
  emit('close')
}

function unbind() {
  const id = String(props.agent?.id || '')
  const keep = bindOf(id)?.postProcess || null
  if (!keep) {
    if (!removeBind(id)) return
  } else {
    // 只清 Dify 运行时，保留「结果整理」规则
    setBind(id, { mode: '', postProcess: keep })
  }
  emit('toast', { type: 'ok', text: '已清除本地 Dify 绑定' })
  emit('close')
}

function cancel() {
  emit('close')
}

/** 没有可引用的 Dify 模型配置时，直接切到内联填写，不让用户卡在空下拉上 */
function switchToInline() {
  form.mode = 'inline'
  testResult.value = null
}
</script>

<style scoped>
.hb-mask {
  position: fixed; inset: 0; z-index: 60;
  background: var(--overlay-bg); backdrop-filter: blur(3px);
  display: flex; align-items: center; justify-content: center; padding: 24px;
}
.hb-panel {
  width: min(560px, 100%); max-height: 86vh; overflow: auto;
  background: var(--background); border: 1px solid var(--tint-border);
  border-radius: 12px; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
  /* 让 select 下拉面板、滚动条等原生控件按深色渲染，避免白底白字看不见 */
  color-scheme: dark;
}
.hb-head { display: flex; align-items: flex-start; gap: 12px; padding: 16px 18px 10px; }
.hb-title { margin: 0; font-size: 15px; font-weight: 600; color: var(--text-primary); }
.hb-sub { margin: 4px 0 0; font-size: 12px; color: var(--text-muted); }
.hb-x { margin-left: auto; background: transparent; border: 0; color: var(--text-muted); cursor: pointer; }
.hb-x:hover { color: var(--accent); }
.hb-body { padding: 0 18px 6px; display: flex; flex-direction: column; gap: 10px; }
.hb-opts { display: flex; flex-direction: column; gap: 6px; }
.hb-radio { font-size: 12.8px; color: var(--text-secondary); cursor: pointer; display: flex; align-items: center; gap: 6px; }
.hb-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.hb-f { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--text-muted); }
.hb-f.span2 { grid-column: span 2; }
.hb-i {
  background: var(--hover-bg); border: 1px solid var(--tint-border);
  border-radius: 7px; padding: 7px 9px; color: var(--text-primary);
  font-family: inherit; font-size: 12.8px; width: 100%;
}
.hb-i:focus { outline: none; border-color: var(--primary); }
.hb-i.mono { font-family: 'JetBrains Mono', Consolas, monospace; }
.hb-i:disabled { opacity: 0.55; cursor: not-allowed; }
.hb-i option { background: var(--option-bg); color: var(--text-primary); }
/* 模型配置为空时的显式说明，避免只有一个空下拉看起来像坏了 */
.hb-empty {
  display: flex; flex-direction: column; gap: 8px; align-items: flex-start;
  background: rgba(255, 209, 102, 0.07); border: 1px solid rgba(255, 209, 102, 0.28);
  border-radius: 8px; padding: 10px 12px;
}
.hb-empty p { margin: 0; font-size: 12px; color: #FFD166; line-height: 1.6; }
.hb-empty ol { margin: 0; padding-left: 18px; font-size: 11.8px; color: var(--text-secondary); line-height: 1.7; }
.hb-empty b { color: var(--primary); font-weight: 600; }
.hb-note, .hb-tip { margin: 0; font-size: 11.8px; color: var(--text-muted); line-height: 1.6; }
.hb-sep { height: 1px; margin: 4px 0 2px; background: rgba(0, 212, 255, 0.16); }
.hb-h4 { margin: 0; font-size: 13px; font-weight: 600; color: var(--text-primary); }
.hb-ta { resize: vertical; min-height: 96px; line-height: 1.6; font-family: inherit; }
.hb-tpl {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0;
  padding: 7px 10px; border-radius: 8px; font-size: 11.8px; color: var(--text-muted);
  background: var(--hover-bg); border: 1px solid var(--tint-border);
}
.hb-tpl b { color: var(--primary); font-weight: 600; }
.hb-tpl-btn {
  height: 22px; padding: 0 10px; border-radius: 6px; cursor: pointer; font-family: inherit;
  font-size: 11px; color: var(--primary);
  background: var(--hover-bg); border: 1px solid var(--tint-border);
}
.hb-tpl-btn:hover { background: rgba(0, 212, 255, 0.24); }
.hb-note { background: var(--hover-bg); border: 1px solid var(--tint-border); border-radius: 7px; padding: 8px 10px; }
.hb-warn { margin: 0; font-size: 11.8px; color: var(--accent); line-height: 1.6; }
.hb-result { margin: 0; font-size: 12px; line-height: 1.6; border-radius: 7px; padding: 8px 10px; }
.hb-result.ok { background: rgba(0, 255, 136, 0.08); border: 1px solid rgba(0, 255, 136, 0.26); color: var(--secondary); }
.hb-result.bad { background: rgba(255, 107, 53, 0.09); border: 1px solid rgba(255, 107, 53, 0.3); color: var(--accent); }
.hb-foot { display: flex; align-items: center; gap: 8px; padding: 12px 18px 16px; }
.hb-spacer { flex: 1; }
.hb-btn {
  background: rgba(0, 212, 255, 0.1); border: 1px solid var(--tint-border);
  border-radius: 7px; padding: 6px 12px; color: var(--primary);
  font-family: inherit; font-size: 12.5px; cursor: pointer;
}
.hb-btn:hover:not(:disabled) { border-color: var(--primary); color: #9DE8FF; }
.hb-btn:disabled { opacity: 0.5; cursor: default; }
.hb-btn.primary { background: linear-gradient(135deg, var(--primary), var(--secondary)); color: var(--btn-primary-text); border-color: transparent; font-weight: 600; }
/* primary 悬停保持渐变底与浅色文字，避免被通用 hover 覆盖 */
.hb-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  color: var(--btn-primary-text); transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(0, 212, 255, 0.4);
}
.hb-btn.ghost { background: transparent; color: var(--text-muted); }
.hb-btn.ghost:hover { color: var(--primary); }
</style>
