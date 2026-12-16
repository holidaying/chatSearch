import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录' }
  },
  {
    // 融合查询：查询页 + 结果 Tab 页共用同一套 Tab 状态
    path: '/query',
    name: 'Query',
    component: () => import('@/components/TabLayout.vue'),
    meta: { title: '融合查询' }
  },
  {
    // 人员轨迹：独立页面，独立头部
    path: '/archive',
    name: 'Archive',
    component: () => import('@/views/ArchiveView.vue'),
    meta: { title: '人员轨迹' }
  },
  {
    // 聊天助手：左侧会话管理 + 右侧会话框
    path: '/chat',
    name: 'Chat',
    component: () => import('@/views/ChatView.vue'),
    meta: { title: '聊天助手' }
  },
  {
    // 智能体：卡片列表 + 对话入口
    path: '/agent',
    name: 'Agent',
    component: () => import('@/views/AgentView.vue'),
    meta: { title: '智能体' }
  },
  /* 技能管理模块已屏蔽（需要恢复时取消注释）
  {
    // 技能管理：从中枢拉取技能列表，只读展示
    path: '/skill',
    name: 'Skill',
    component: () => import('@/views/SkillView.vue'),
    meta: { title: '技能管理' }
  },
  */
  {
    // 报告模板：场景管理下的整理规则模板，可关联业务智能体
    path: '/templates',
    name: 'Templates',
    component: () => import('@/views/ReportTemplateView.vue'),
    meta: { title: '报告模板' }
  },
  {
    // 警情核查：MCP 拉警情 → Dify 工作流批量判定合法性 → 不合法数据导出 Excel
    path: '/alarm-check',
    name: 'AlarmCheck',
    component: () => import('@/views/AlarmCheckView.vue'),
    meta: { title: '警情核查' }
  },
  {
    // MCP 服务：配置增删改查 + 工具清单 / 注册文件拉取
    path: '/mcp',
    name: 'MCP',
    component: () => import('@/views/MCPView.vue'),
    meta: { title: 'MCP 服务' }
  },
  {
    path: '/',
    redirect: '/chat'
  }]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to, from, next) => {
  // 登录态 = isLoggedIn + dashboard 签发的 Admin-Token。
  // 历史遗留的 mock 登录只有 isLoggedIn 没有 token，会被这里拦回登录页重新登录一次。
  const isAuthenticated = localStorage.getItem('isLoggedIn') && localStorage.getItem('Admin-Token')
  if (to.path === '/login') {
    next()
  } else if (!isAuthenticated) {
    next('/login')
  } else {
    next()
  }
})

export default router
