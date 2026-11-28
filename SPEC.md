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
- **模块菜单**: 常驻两个入口 —— 融合查询（`/query`）、一人一档（`/archive`）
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
- **底部工具栏**: 已选信息摘要 + 生成报告按钮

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

### 页面 3: AI 报告页 (AI Report)
- 全屏展示报告内容
- 左侧报告目录
- 右侧报告正文（Markdown 渲染）
- 顶部工具栏：导出/打印/返回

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

### 知识图谱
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
    ├── App.vue
    ├── router/
    │   └── index.js
    ├── views/
    │   ├── LoginView.vue
    │   ├── QueryView.vue
    │   ├── ArchiveView.vue      # 一人一档
    │   └── ReportView.vue
    ├── components/
    │   ├── AppHeader.vue        # 公共头部（模块菜单）
    │   ├── TabLayout.vue
    │   ├── ParticleBg.vue
    │   ├── KnowledgeGraph.vue
    │   ├── DataCard.vue
    │   └── AIGenerator.vue
    ├── api/
    │   └── archive.js           # 大模型轨迹提取接口层
    ├── utils/
    │   ├── excel.js             # xls/xlsx 解析与导出
    │   └── idb.js               # IndexedDB 本地缓存
    └── styles/
        └── global.css
```
