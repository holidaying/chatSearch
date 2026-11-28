# 融合查询系统 - SPEC.md

## 1. Concept & Vision

**人、车、物、情融合查询平台** — 一个面向公共安全领域的多维度情报分析工具。整体视觉风格采用"科技感 + 知识图谱"的设计语言：深色全屏背景配合霓虹蓝绿光效、流动粒子网络、节点连线动画，让用户在操作过程中感受到数据的脉搏与关联。页面如同进入一个数字化指挥中心。

## 2. Design Language

### 色彩体系
- **主色 Primary**: `#00D4FF` (科技蓝)
- **次色 Secondary**: `#00FF88` (信号绿)
- **强调色 Accent**: `#FF6B35` (警示橙)
- **背景色 Background**: `#0a0e1a` (深空黑)
- **卡片背景**: `rgba(16, 24, 48, 0.85)` (半透明深蓝)
- **边框光晕**: `rgba(0, 212, 255, 0.3)`
- **文字主色**: `#E8F4FD`
- **文字次色**: `#7AA2C4`

### 字体
- **主字体**: "Orbitron", "Noto Sans SC", sans-serif (标题/数据)
- **正文字体**: "Noto Sans SC", "PingFang SC", sans-serif
- **数据字体**: "JetBrains Mono", monospace (数字/代码)

### 动效哲学
- **页面入场**: 元素从下方淡入上浮，stagger 100ms
- **背景粒子**: 持续的微粒子流动 + 节点连线动画（requestAnimationFrame）
- **数据加载**: 骨架屏 shimmer + 脉冲光效
- **交互反馈**: hover 光晕扩散 + 轻微 scale(1.02)
- **图谱动画**: 节点脉冲呼吸 + 连线绘制动画
- **报告生成**: 打字机效果 + 进度条

### 装饰元素
- 粒子背景画布（全屏 Canvas）
- 知识图谱节点与连线（SVG/Canvas）
- 扫描线光效（CSS animation）
- 霓虹边框（box-shadow glow）
- 网格背景纹理

## 3. Layout & Structure

### 页面 1: 登录页 (Login)
- 全屏深色背景 + 粒子动画
- 中央登录卡片，玻璃拟态（glassmorphism）
- 顶部标题区：系统 Logo + "融合查询系统"
- 表单区：账号 / 密码 / 验证码
- 底部装饰：流动数据流动画

### 页面 2: 融合查询页 (Integrated Query)
- **顶部导航栏**: Logo + 系统名称 + 用户信息 + 退出
  - 用户名下方提供「设置模型」入口（带已启用模型数量徽标），打开全局模型配置面板
- **模块菜单**: 常驻四个入口 —— 融合查询（`/query`）、人员轨迹（`/archive`）、聊天助手（`/chat`）、智能体（`/agent`）
- **左侧面板**: 输入查询区
  - 输入框（带图标）
  - 系统选择（多选：云搜、视综、综合）
  - 查询按钮
- **中央画布**: 知识图谱可视化区
  - 主节点（查询对象）
  - 各类数据节点（户籍、住宿、轨迹等）
  - 节点连线与关系标注
- **右侧面板**: 结果卡片列表
  - 户籍信息卡
  - 住宿信息卡
  - 人员关系分析卡
  - 出入境信息卡
  - 人员轨迹卡
  - 伴随分析卡
  - 落脚点分析卡
  - 快递分析卡
  - 车辆轨迹卡
- **结果层**: `ResultsView` 以 CSS 叠在查询页之上（非路由切换），展示九模块结果卡片 + 已选数据源摘要 + `AI智能分析报告` 段落

### 页面 4: 一人一档页 (Person Archive)
- **顶部导航栏**: 复用 `AppHeader`（模块菜单高亮「一人一档」）
- **人员名单上传区**
  - 拖拽 / 点击选择文件，支持 `.xls`、`.xlsx`（SheetJS 解析）
  - 提示文案：人员名单的批量信息，支持 xls、xlsx
  - 解析后展示名单预览（前 5 条）+ 自动识别姓名 / 身份证 / 手机号字段
- **API 地址行**
  - 可配置大模型提取接口地址，localStorage 持久化
  - 「测试」按钮做连通性探测
- **本地缓存开关**
  - 名单与提取结果写入 IndexedDB，刷新后自动恢复；支持一键清除
- **大模型分析提取**
  - POST `{ persons, fields, schema }` 到配置的接口
  - 响应兼容：裸数组 / `{data|list|result|records|trajectories}` / OpenAI `choices[].message.content`
  - 字段归一化：时间、地点、照片、区域（支持中英文别名）
  - 失败时展示错误并提供「本地模拟数据」降级入口
- **轨迹列表**
  - 字段：时间、地点、照片、区域、人员
  - 照片缩略图 + 点击灯箱大图
  - 筛选：区域下拉 / 人员下拉 / 关键词
  - 批量导出：XLSX + CSV（带 BOM）

### 页面 3: AI 报告页 (AI Report) —— 设计意图，当前无独立路由
- 实际实现：已选信息的 AI 分析结论在「融合查询」结果层内以 `AI智能分析报告` 段落呈现（`ResultsView.vue`），不再有独立报告页
- 以下为原始设计（保留备查）：全屏报告 + 左侧报告目录 + 右侧 Markdown 正文 + 顶部导出/打印/返回

### 页面 5: 聊天助手 (Chat Assistant)
- **左侧会话管理**: 新建 / 搜索 / 按时间分组（置顶 → 今天 → 昨天 → 近 7 天 → 近 30 天 → 更早）/ 重命名 / 置顶 / 删除（二次确认）
- **右侧会话框**: 气泡列表 + 输入区
  - 思考模式：推理段折叠面板，展示思考耗时，流式期间自动展开、结束自动收起
  - Markdown 渲染：`marked` + DOMPurify 消毒 + highlight.js 代码高亮，代码块带复制
  - 图片预览：附件缩略图 → 灯箱（键盘切换、缩放、下载）
  - 下载导出：整会话 Markdown / Excel / CSV，单条消息 TXT，代码块复制
  - 流式生成：预留 SSE（`fetch` + ReadableStream），本地模式用打字机模拟，可随时停止并保留半截内容
- **数据入库**: 本地模式写 IndexedDB（`chat:` key 前缀），后端接口模式按 REST 契约直连，失败自动降级读本地缓存
- **模型配置**（右上角「设置模型」面板，全站共享同一份单例）
  - 协议：`OpenAI 兼容`（`POST {baseUrl}/chat/completions` + `Authorization: Bearer`）与 `Anthropic`（`POST {baseUrl}/messages` + `x-api-key` + `anthropic-version` + 浏览器直连头）
  - 预置模板：DeepSeek Chat / DeepSeek Reasoner / 通义千问 Plus / Claude 3.7 Sonnet（首次进入自动播种，API Key 留空）
  - 自定义增删改查：名称 / 协议 / baseUrl / API Key / model / temperature / maxTokens / 附加请求头 / 启用 / 支持思考 / 支持识图；编辑前有校验，删除需二次确认
  - 连通性测试：面板内「测试」按钮发起非流式 `ping`，回显耗时与错误原因（401/403 密钥无效、429 限流、5xx、CORS 等）
  - 存储：IndexedDB `chat:models`；选中项镜像持久化到 `chat:settings.modelId`，刷新后保持
  - 风险与约束：API Key 明文存于当前浏览器；浏览器直连第三方端点受 CORS 限制，正式环境建议改填自建后端代理地址
- **聊天框选择模型**: 输入区「模型」下拉列出内置模式 + 全部已启用模型，未填密钥的模型标注「（未填密钥）」并显示「缺密钥」徽标；选中后下一条消息起直连该模型（缺密钥直接短路报错）；停用/删除当前模型自动回落内置模式

### 页面 6: 智能体 (Agent)
- 智能体卡片列表：图标 / 名称 / 分类 / 描述 / 标签 / 能力徽标 / 预设问题数
- 搜索 + 分类筛选
- 点击进入与该智能体的会话（`/chat?agent=<id>`），复用已有会话或新建，注入 systemPrompt 与预设问题

## 4. Features & Interactions

### 登录功能
- 账号密码校验（mock：admin / admin123）
- 记住登录状态（localStorage）
- 登录按钮点击时有波纹 + 加载动画
- 错误时输入框抖动 + 红色边框闪烁

### 融合查询功能
- 输入框：聚焦时边框发光
- 系统选择：两级分类结构
  - 平台级别（3选1）：部级平台 | 省级平台 | 市级平台
  - 业务分类（4类，可展开折叠）：人员核查类、轨迹追踪类、图像检索类、综合分析类
  - 数据源平台（6个）：云搜、视综、城市之眼、智搜、火车、出入境
  - 业务项点击后自动勾选关联数据源，已选数据源实时汇总展示
- 查询按钮：点击后出现加载动画
- 结果卡片：点击选中（边框高亮 + 打勾），可多选
- 生成报告：收集所有已选卡片的标题 + 内容

### 知识图谱（设计项，当前未实现，代码中无对应组件）
- 主节点居中
- 各数据节点围绕主节点环形排列
- 节点 hover 时放大 + 光晕
- 节点点击时高亮相关连线
- 连线有数据流动动画

### AI 报告生成
- 进度条动画
- 打字机效果逐字显示报告内容
- 支持 Markdown 渲染

## 5. Component Inventory

> 本节为设计期组件清单；当前落地的组件与分层以第 7 节文件结构为准。

### LoginCard
- 玻璃拟态卡片
- 状态：default / loading / error / success

### SearchInput
- 搜索图标 + 输入框 + 清除按钮
- 状态：default / focused / filled

### SystemSelector
- 多选标签组
- 状态：default / active / disabled

### DataCard
- 标题栏 + 内容区 + 选中状态
- 状态：default / hover / selected / loading / error

### KnowledgeGraph
- Canvas/SVG 渲染的图谱
- 节点 + 连线 + 标注
- 支持拖拽/缩放

### AIGenerator
- 进度指示器
- 打字机文本区
- 操作按钮组

### NavBar
- 顶部导航
- 用户信息 + 退出

## 6. Technical Approach

- **框架**: Vue 3 (Composition API) + Vite
- **路由**: Vue Router 4
- **状态**: 响应式 ref / reactive（简化，不用 Pinia）
- **样式**: Scoped CSS + 全局 CSS 变量
- **动画**: CSS Animations + Canvas API（知识图谱）
- **构建**: Vite 默认配置
- **Mock 数据**: 直接内嵌 JS 对象，模拟异步请求

## 7. File Structure

```
integrated-query-system/
├── SPEC.md
├── index.html
├── vite.config.js
├── package.json
└── src/
    ├── main.js
    ├── App.vue                  # 全局壳：路由出口 + AppHeader + ToastHost
    ├── router/
    │   └── index.js             # history 路由：/login /query /archive /chat /agent
    ├── views/                   # 页面 = 编排层，业务逻辑下沉到 composables / api
    │   ├── LoginView.vue        # 登录（表单 + 校验）
    │   ├── QueryView.vue        # 融合查询（输入 + 数据源选择 + 模块导航）
    │   ├── ResultsView.vue      # 结果层（叠在查询页之上，CSS 显隐而非路由切换）
    │   ├── ArchiveView.vue      # 一人一档 / 人员轨迹
    │   ├── ChatView.vue         # 聊天助手（左会话管理 + 右会话框）
    │   └── AgentView.vue        # 智能体列表
    ├── components/
    │   ├── AppHeader.vue        # 公共头部（模块菜单 + 用户名下方「设置模型」入口）
    │   ├── ModelManager.vue     # 模型配置面板（列表 / 表单 / 连通性测试）
    │   ├── ImageLightbox.vue    # 通用图片灯箱（名称 / 体积 / 缩放 / 下载）
    │   ├── TabLayout.vue        # 查询标签页容器
    │   ├── ui/                  # 与业务无关的通用 UI
    │   │   └── ToastHost.vue    # 全局轻提示宿主（底部胶囊 / 右上角两种形态）
    │   ├── archive/             # 一人一档页面组件
    │   │   ├── RosterDropZone.vue   # 名单拖拽上传
    │   │   ├── RosterPreview.vue    # 解析后的名单预览（前 5 条）
    │   │   ├── ApiConfigPanel.vue   # 提取接口地址 + 连通性测试
    │   │   ├── CacheConfigPanel.vue # 本地缓存开关 / 状态 / 清除
    │   │   ├── ExtractStates.vue    # 提取的空态 / 进行中 / 失败三态
    │   │   ├── TracksToolbar.vue    # 区域 / 人员 / 关键词筛选 + 导出
    │   │   ├── TracksTable.vue      # 轨迹表格
    │   │   └── PhotoCell.vue        # 照片缩略图 + 加载状态
    │   ├── login/               # 登录页视觉组件
    │   │   ├── LoginBrand.vue       # 左侧品牌栏与亮点
    │   │   ├── DecorationLayer.vue  # 装饰层（悬浮图标 / 网格 / 扫描线 / 四角）
    │   │   └── ParticleBackground.vue # 粒子画布容器
    │   └── chat/                # 聊天助手组件
    │       ├── SessionSidebar.vue   # 左栏：新建/搜索/时间分组/重命名/置顶/删除
    │       ├── ChatPanel.vue        # 右栏编排
    │       ├── MessageList.vue      # 气泡列表 + 自动滚底 + 空态预设
    │       ├── MessageBubble.vue    # 单条消息
    │       ├── ThinkingPanel.vue    # 思考过程折叠面板
    │       ├── MarkdownView.vue     # Markdown 渲染 + 代码复制 + 图片点击
    │       ├── ChatComposer.vue     # 输入区（图片附件、思考开关、模型下拉、发送/停止）
    │       ├── ExportMenu.vue       # 导出下拉
    │       └── ChatSettings.vue     # 数据源与接口地址设置
    ├── composables/             # 状态与逻辑层（模块级单例或工厂函数，不使用 pinia）
    │   ├── useChatStore.js      # 聊天状态门面（local/remote/直连分流、流式控制）
    │   ├── useModelStore.js     # 模型配置单例（增删改查、选中、连通性测试）
    │   ├── useToast.js          # 全局轻提示单例（配合 ui/ToastHost）
    │   ├── useArchiveRoster.js  # 名单解析、缓存读写、照片状态机
    │   ├── useMatchTest.js      # 提取接口配置与连通性探测
    │   ├── useArchiveExtract.js # 提取流程、失败降级、CSV/XLSX 导出
    │   └── useParticleBackground.js # 粒子动画循环与生命周期清理
    ├── constants/               # 单一来源的静态配置
    │   ├── modules.js           # 九大信息模块清单与图标
    │   └── archive.js           # 提取字段与导出列定义
    ├── api/
    │   ├── archive.js           # 大模型轨迹提取接口层
    │   ├── chat.js              # 会话 CRUD / 消息 / 补全（REST 契约 + mock + SSE）
    │   ├── agent.js             # 智能体列表 / 详情 / 建会话 + 内置智能体
    │   └── provider.js          # OpenAI 兼容 / Anthropic 双协议直连（流式 + 探测）
    ├── data/
    │   └── mockData.js          # 查询与登录的 mock 数据
    ├── utils/
    │   ├── excel.js             # xls/xlsx 解析与导出
    │   ├── idb.js               # IndexedDB 本地缓存
    │   ├── chatStore.js         # chat: 前缀的会话/消息/设置读写
    │   ├── modelStore.js        # chat:models 读写、协议常量、预置模板与校验
    │   ├── markdown.js          # Markdown 渲染、高亮与导出文本
    │   ├── format.js            # 体积等通用格式化
    │   └── timeGroup.js         # 会话按时间分组
    └── styles/
        └── global.css           # CSS 变量、基础重置与全局关键帧
```

### 分层约定

- **视图层**（`views/`）只做编排：组装 composable + 子组件，不写数据请求细节。
- **逻辑层**（`composables/`）跨组件共享时用「模块级 reactive 单例」（如 `useToast` / `useModelStore`）；状态需随页面卸载复位时用工厂函数（如 `useArchiveRoster`），避免单例改变原有生命周期语义。
- **组件层**（`components/<域>/`）自带 scoped 样式，通用 UI 放 `components/ui/`，业务 UI 按域分目录。
- **常量层**（`constants/`）承载多页面复用的清单与配置，禁止重复硬编码。

