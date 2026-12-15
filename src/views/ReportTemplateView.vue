<template>
  <div class="tpl-page">
    <AppHeader active="templates">
      <template #brand>
        <div class="navbar-title-area">
          <h1 class="navbar-title font-orbitron">报告模板</h1>
        </div>
      </template>
    </AppHeader>

    <div class="content-wrapper">
      <section class="panel bar-panel">
        <div class="intro">
          <h2 class="i-title">报告模板</h2>
          <p class="i-sub">把 Dify 返回的原始结果按固定口径整理成报告；一条模板可关联多条业务智能体</p>
        </div>
        <div class="tail">
          <span class="stat"><b>{{ list.length }}</b> 条模板</span>
          <button class="mgr-btn" type="button" @click="openCreate">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            新建模板
          </button>
        </div>
      </section>

      <section v-if="list.length" class="grid">
        <article v-for="t in list" :key="t.id" class="card" :class="{ off: !t.enabled }">
          <header class="c-top">
            <h3 class="c-name">{{ t.name }}</h3>
            <span class="c-model">{{ modelLabel(t) }}</span>
          </header>
          <p v-if="t.desc" class="c-desc">{{ t.desc }}</p>
          <p class="c-prompt">{{ t.prompt }}</p>
          <div class="c-agents">
            <span class="c-tag" v-for="n in agentNames(t.agentIds)" :key="n">{{ n }}</span>
            <span v-if="!t.agentIds.length" class="c-none">未关联业务智能体</span>
          </div>
          <footer class="c-acts">
            <button class="c-btn" type="button" @click="toggleEnabled(t)">{{ t.enabled ? '停用' : '启用' }}</button>
            <button class="c-btn" type="button" @click="openEdit(t)">编辑</button>
            <button class="c-btn danger" type="button" @click="askRemove(t)">删除</button>
          </footer>
        </article>
      </section>

      <section v-else class="empty">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h4" />
        </svg>
        <p>还没有报告模板，新建一条即可套用到业务智能体</p>
        <button type="button" @click="openCreate">新建模板</button>
      </section>

      <p class="note">
        整理规则的优先级：<b>业务智能体自己的「结果整理」配置</b> &gt; <b>此处关联的报告模板</b> &gt; 不整理（原样展示）。
        模板里的模型留空时，依次回落到智能体绑定的模型、首个可用的非 Dify 模型。
        规则里可用「原始结果」代表工作流返回的内容，模型会据此重写正文。
      </p>
    </div>

    <!-- 新建 / 编辑 -->
    <div v-if="editing" class="dlg-mask" @click.self="closeEdit">
      <div class="dlg" role="dialog" aria-modal="true">
        <header class="d-head">
          <h3>{{ form.id ? '编辑报告模板' : '新建报告模板' }}</h3>
          <button class="d-x" type="button" aria-label="关闭" @click="closeEdit">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </header>

        <div class="d-body">
          <label class="d-f">
            <span>模板名称</span>
            <input v-model.trim="form.name" class="d-i" placeholder="如：反恐研判日报" />
          </label>
          <label class="d-f">
            <span>说明（可选）</span>
            <input v-model.trim="form.desc" class="d-i" placeholder="这个模板适用什么场景" />
          </label>
          <label class="d-f">
            <span>整理使用的模型</span>
            <select v-model="form.modelId" class="d-i">
              <option value="">不指定（回落到智能体绑定 / 首个可用模型）</option>
              <option v-for="m in modelOptions" :key="m.id" :value="String(m.id)">{{ m.name }} · {{ m.provider }}</option>
            </select>
          </label>
          <label class="d-f">
            <span>整理规则</span>
            <textarea v-model="form.prompt" class="d-i d-ta" rows="9" :placeholder="DEFAULT_SUMMARY_PROMPT" />
          </label>
          <p class="d-hint">留空即使用内置默认规则：「结论 → 基本信息 / 关联线索 / 时间地点 / 风险提示」。</p>
          <label class="d-f">
            <span>关联业务智能体</span>
            <div class="d-agents">
              <label v-for="a in hubAgents" :key="a.id" class="d-ag">
                <input v-model="form.agentIds" type="checkbox" :value="String(a.id)" /> {{ a.name }}
              </label>
              <p v-if="!hubAgents.length" class="d-hint">暂无可选业务智能体（需先登录中枢并拉到业务智能体）</p>
            </div>
          </label>
          <label class="d-chk">
            <input v-model="form.enabled" type="checkbox" /> 启用（停用后不参与整理）
          </label>
          <p v-if="err" class="d-err">{{ err }}</p>
        </div>

        <footer class="d-foot">
          <button class="d-btn ghost" type="button" @click="closeEdit">取消</button>
          <button class="d-btn primary" type="button" @click="save">保存</button>
        </footer>
      </div>
    </div>

    <Transition name="toast">
      <div v-if="tip" class="page-toast">{{ tip }}</div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import { useChatStore } from '@/composables/useChatStore'
import { useModelStore } from '@/composables/useModelStore'
import { PROVIDERS, isDifyProvider } from '@/utils/modelStore'
import { DEFAULT_SUMMARY_PROMPT } from '@/utils/hubBindStore'
import {
  templateState, createTemplate, updateTemplate, removeTemplate,
  ensureTemplatesLoaded, templateOf
} from '@/utils/reportTemplateStore'

const { state, ensureAgents } = useChatStore()
const { modelState, ensureModels } = useModelStore()

const list = computed(() => templateState.list)
const hubAgents = computed(() => state.agents.filter((a) => a.source === 'hub'))
/** 整理模型：任何能对话的配置都行，但排除 Dify 应用（那是业务智能体本身，不能拿来整理） */
const modelOptions = computed(() => (modelState.list || [])
  .filter((m) => m.enabled !== false && !isDifyProvider(m.provider))
  .map((m) => ({ id: String(m.id), name: m.name, provider: PROVIDERS[m.provider]?.label || m.provider })))

const editing = ref(false)
const err = ref('')
const tip = ref('')
let tipTimer = null
const form = reactive({ id: '', name: '', desc: '', prompt: '', modelId: '', agentIds: [], enabled: true })

function toast(msg) {
  tip.value = msg
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => { tip.value = '' }, 2200)
}

function modelLabel(t) {
  if (!t || !t.modelId) return '模型：自动'
  const hit = modelOptions.value.find((m) => m.id === t.modelId)
  return `模型：${hit ? hit.name : '已删除的配置'}`
}

function agentNames(ids) {
  return (ids || []).map((id) => state.agents.find((a) => String(a.id) === String(id))?.name || `智能体 ${id}`)
}

function openCreate() {
  err.value = ''
  Object.assign(form, {
    id: '', name: '', desc: '', prompt: '', modelId: '',
    // 关联关系默认留空，由用户明确勾选要套用这条模板的智能体
    agentIds: [], enabled: true
  })
  editing.value = true
}

function openEdit(t) {
  err.value = ''
  Object.assign(form, {
    id: t.id, name: t.name, desc: t.desc, prompt: t.prompt,
    modelId: t.modelId, agentIds: [...t.agentIds], enabled: t.enabled
  })
  editing.value = true
}

function closeEdit() {
  editing.value = false
  err.value = ''
}

async function save() {
  if (!form.name) {
    err.value = '模板名称不能为空'
    return
  }
  const payload = {
    name: form.name,
    desc: form.desc,
    prompt: form.prompt,
    modelId: form.modelId,
    agentIds: form.agentIds,
    enabled: form.enabled
  }
  const res = form.id ? await updateTemplate(form.id, payload) : await createTemplate(payload)
  if (!res.ok) {
    err.value = res.error || '保存失败'
    return
  }
  // 同一条智能体只保留一条模板关联，避免优先级含糊
  await dedupeAgentRefs(res.template.id)
  toast(form.id ? '模板已更新' : '模板已创建')
  closeEdit()
}

/** 智能体被多条模板勾选时，取消其它模板上的勾选（最后编辑者生效） */
async function dedupeAgentRefs(keepId) {
  const keep = templateOf(keepId)
  if (!keep || !keep.enabled || !keep.agentIds.length) return
  for (const t of [...templateState.list]) {
    if (t.id === keepId) continue
    const rest = t.agentIds.filter((id) => !keep.agentIds.includes(id))
    if (rest.length !== t.agentIds.length) await updateTemplate(t.id, { agentIds: rest })
  }
}

async function toggleEnabled(t) {
  await updateTemplate(t.id, { enabled: !t.enabled })
  toast(t.enabled ? '模板已停用' : '模板已启用')
}

async function askRemove(t) {
  if (!window.confirm(`确定删除模板「${t.name}」？删除后关联的智能体将不再自动整理。`)) return
  const res = await removeTemplate(t.id)
  toast(res.ok ? '模板已删除' : res.error || '删除失败')
}

onMounted(async () => {
  ensureTemplatesLoaded()
  ensureModels()
  ensureAgents()
})
</script>

<style scoped>
.tpl-page { min-height: 100vh; background: var(--bg-deep, #060912); color: var(--text-primary); }
.content-wrapper { max-width: 1180px; margin: 0 auto; padding: 18px 24px 40px; display: flex; flex-direction: column; gap: 14px; }
.panel { background: rgba(8, 12, 24, 0.72); border: 1px solid rgba(0, 212, 255, 0.16); border-radius: 14px; }
.bar-panel { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 18px; }
.i-title { margin: 0; font-size: 15px; font-weight: 600; }
.i-sub { margin: 4px 0 0; font-size: 12px; color: var(--text-muted); }
.tail { display: flex; align-items: center; gap: 12px; }
.stat { font-size: 12px; color: var(--text-muted); }
.stat b { color: var(--primary); }
.mgr-btn {
  display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px;
  border-radius: 9px; border: 1px solid rgba(0, 212, 255, 0.4); background: rgba(0, 212, 255, 0.14);
  color: var(--primary); font-size: 12.5px; font-weight: 500; cursor: pointer; font-family: inherit;
}
.mgr-btn:hover { background: rgba(0, 212, 255, 0.24); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.card {
  display: flex; flex-direction: column; gap: 9px; padding: 14px;
  background: rgba(8, 12, 24, 0.72); border: 1px solid rgba(0, 212, 255, 0.16);
  border-radius: 14px; transition: border-color 0.2s, transform 0.2s;
}
.card:hover { border-color: rgba(0, 212, 255, 0.34); transform: translateY(-2px); }
.card.off { opacity: 0.62; }
.c-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.c-name { margin: 0; font-size: 14px; font-weight: 600; }
.c-model { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.c-desc { margin: 0; font-size: 12px; color: var(--text-secondary); }
.c-prompt {
  margin: 0; font-size: 11.5px; line-height: 1.6; color: var(--text-muted);
  background: rgba(0, 0, 0, 0.28); border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px; padding: 8px 10px;
  display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
}
.c-agents { display: flex; flex-wrap: wrap; gap: 6px; }
.c-tag { font-size: 11px; padding: 2px 8px; border-radius: 999px; color: var(--primary); background: rgba(0, 212, 255, 0.1); border: 1px solid rgba(0, 212, 255, 0.28); }
.c-none { font-size: 11px; color: var(--text-muted); }
.c-acts { display: flex; gap: 8px; margin-top: auto; padding-top: 4px; }
.c-btn {
  height: 27px; padding: 0 12px; border-radius: 8px; cursor: pointer; font-family: inherit;
  font-size: 12px; background: transparent; color: var(--text-secondary);
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.c-btn:hover { color: var(--primary); border-color: rgba(0, 212, 255, 0.45); background: rgba(0, 212, 255, 0.1); }
.c-btn.danger:hover { color: #ff6b6b; border-color: rgba(255, 107, 107, 0.5); background: rgba(255, 107, 107, 0.1); }
.empty {
  display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 60px 0;
  color: var(--text-muted); background: rgba(8, 12, 24, 0.6);
  border: 1px dashed rgba(0, 212, 255, 0.22); border-radius: 14px;
}
.empty p { margin: 0; font-size: 13px; }
.empty button {
  height: 30px; padding: 0 14px; border-radius: 8px; cursor: pointer; font-family: inherit;
  color: var(--primary); border: 1px solid rgba(0, 212, 255, 0.4); background: rgba(0, 212, 255, 0.12);
}
.note { margin: 0; font-size: 11.5px; line-height: 1.8; color: var(--text-muted); }
.note b { color: var(--text-secondary); }

/* ── 编辑弹窗 ── */
.dlg-mask { position: fixed; inset: 0; z-index: 400; background: rgba(2, 4, 10, 0.72); display: flex; align-items: center; justify-content: center; padding: 24px; }
.dlg {
  width: min(620px, 100%); max-height: 88vh; display: flex; flex-direction: column;
  background: rgba(8, 14, 26, 0.985); border: 1px solid rgba(0, 212, 255, 0.26);
  border-radius: 14px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
}
.d-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid rgba(0, 212, 255, 0.14); }
.d-head h3 { margin: 0; font-size: 14px; font-weight: 600; }
.d-x { background: transparent; border: 0; color: var(--text-muted); cursor: pointer; padding: 4px; border-radius: 6px; }
.d-x:hover { color: var(--primary); background: rgba(0, 212, 255, 0.12); }
.d-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
.d-f { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--text-secondary); }
.d-i {
  width: 100%; padding: 8px 10px; border-radius: 8px; font-family: inherit; font-size: 12.5px;
  background: rgba(0, 0, 0, 0.34); border: 1px solid rgba(0, 212, 255, 0.2); color: var(--text-primary);
}
.d-i:focus { outline: none; border-color: rgba(0, 212, 255, 0.5); }
.d-ta { resize: vertical; min-height: 140px; line-height: 1.65; }
.d-hint { margin: -4px 0 0; font-size: 11px; color: var(--text-muted); }
.d-agents { display: flex; flex-wrap: wrap; gap: 8px 14px; padding: 8px 10px; border-radius: 8px; background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(0, 212, 255, 0.14); max-height: 150px; overflow-y: auto; }
.d-ag { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.d-chk { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--text-secondary); }
.d-err { margin: 0; font-size: 12px; color: #ff6b6b; }
.d-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 16px; border-top: 1px solid rgba(0, 212, 255, 0.14); }
.d-btn { height: 32px; padding: 0 16px; border-radius: 9px; cursor: pointer; font-family: inherit; font-size: 12.5px; }
.d-btn.ghost { background: transparent; color: var(--text-secondary); border: 1px solid rgba(255, 255, 255, 0.16); }
.d-btn.primary { background: rgba(0, 212, 255, 0.16); color: var(--primary); border: 1px solid rgba(0, 212, 255, 0.45); }
.d-btn.primary:hover { background: rgba(0, 212, 255, 0.28); }
.page-toast {
  position: fixed; left: 50%; bottom: 42px; transform: translateX(-50%); z-index: 500;
  padding: 9px 18px; border-radius: 10px; font-size: 12.5px;
  background: rgba(8, 14, 26, 0.96); border: 1px solid rgba(0, 212, 255, 0.32); color: var(--primary);
}
</style>
