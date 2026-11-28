<template>
  <!-- 品牌区（登录页左侧栏）：logo 与亮点图标均为装饰性 SVG -->
  <div class="login-brand">
    <div class="brand-logo">
      <svg width="64" height="64" viewBox="0 0 60 60" fill="none">
        <circle cx="30" cy="30" r="28" stroke="url(#logoGradient2)" stroke-width="2" />
        <circle cx="30" cy="30" r="18" stroke="var(--primary)" stroke-width="1.5" stroke-dasharray="4 2" />
        <circle cx="30" cy="30" r="8" fill="var(--primary)" class="pulse" />
        <circle cx="30" cy="12" r="4" fill="var(--secondary)" class="pulse" />
        <circle cx="45" cy="38" r="4" fill="var(--secondary)" class="pulse" />
        <circle cx="15" cy="38" r="4" fill="var(--secondary)" class="pulse" />
        <line x1="30" y1="16" x2="30" y2="22" stroke="var(--primary)" stroke-width="1" />
        <line x1="38" y1="36" x2="44" y2="40" stroke="var(--primary)" stroke-width="1" />
        <line x1="22" y1="36" x2="16" y2="40" stroke="var(--primary)" stroke-width="1" />
        <defs>
          <linearGradient id="logoGradient2" x1="0" y1="0" x2="60" y2="60">
            <stop offset="0%" stop-color="var(--primary)" />
            <stop offset="100%" stop-color="var(--secondary)" />
          </linearGradient>
        </defs>
      </svg>
    </div>
    <h1 class="brand-title font-orbitron">智能体融合查询系统</h1>
    <p class="brand-subtitle">人 · 车 · 物 · 情 多维情报分析平台</p>
    <div class="brand-highlights">
      <div class="brand-highlight-item">
        <div class="brand-highlight-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        </div>
        <div>
          <div class="brand-highlight-name">多源数据融合</div>
          <div class="brand-highlight-desc">跨库跨源 · 智能检索</div>
        </div>
      </div>
      <div class="brand-highlight-item">
        <div class="brand-highlight-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="2"/></svg>
        </div>
        <div>
          <div class="brand-highlight-name">智能体辅助</div>
          <div class="brand-highlight-desc">AI 决策 · 实时研判</div>
        </div>
      </div>
      <div class="brand-highlight-item">
        <div class="brand-highlight-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/></svg>
        </div>
        <div>
          <div class="brand-highlight-name">技能编排自动化</div>
          <div class="brand-highlight-desc">流程驱动 · 降本增效</div>
        </div>
      </div>
      <div class="brand-highlight-item">
        <div class="brand-highlight-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        </div>
        <div>
          <div class="brand-highlight-name">全流程效率倍增</div>
          <div class="brand-highlight-desc">闭环管理 · 数据驱动</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-brand {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 48px 40px;
  background: rgba(0, 212, 255, 0.03);
  border: 1px solid rgba(0, 212, 255, 0.1);
  border-right: none;
  border-radius: 16px 0 0 16px;
}

.brand-logo {
  margin-bottom: 24px;
}

.brand-logo svg {
  filter: drop-shadow(0 0 12px rgba(0, 212, 255, 0.3));
}

.brand-title {
  font-size: 26px;
  font-weight: 600;
  background: linear-gradient(135deg, var(--primary), var(--secondary));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin-bottom: 8px;
  letter-spacing: 2px;
}

.brand-subtitle {
  font-size: 13px;
  color: var(--text-secondary);
  letter-spacing: 4px;
  margin-bottom: 32px;
}

.brand-highlights {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.brand-highlight-item {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand-highlight-icon {
  flex: none;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 212, 255, 0.08);
  border: 1px solid rgba(0, 212, 255, 0.15);
  border-radius: 10px;
  color: var(--primary);
}

.brand-highlight-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--primary);
  letter-spacing: 0.5px;
  margin-bottom: 2px;
}

.brand-highlight-desc {
  font-size: 11px;
  color: var(--text-secondary);
  opacity: 0.65;
  letter-spacing: 0.5px;
}

/* Responsive：窄屏隐藏品牌栏，规则随组件迁移，选择器仍命中本组件根元素 */
@media (max-width: 640px) {
  .login-brand {
    display: none;
  }
}
</style>
