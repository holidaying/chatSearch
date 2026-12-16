<template>
  <!-- data-theme='dark'：登录页在任何主题下都保持深色视觉（子树级主题覆盖） -->
  <div class="login-page" data-theme="dark">
    <!-- Particle Background -->
    <ParticleBackground />

    <!-- Grid / Decoration Icons / Scanline / Corner -->
    <DecorationLayer />

    <!-- Split Layout: Brand Left + Login Right -->
    <div class="login-container">
      <LoginBrand />

      <!-- Login Form Panel -->
      <div class="login-card glass">
        <!-- Welcome Header -->
        <div class="login-header">
          <h1 class="title font-orbitron">欢迎登录</h1>
          <p class="subtitle">请输入账号信息以进入系统</p>
        </div>

        <!-- Login Form -->
        <form @submit.prevent="handleLogin" class="login-form">
          <!-- Username -->
          <div class="form-group">
            <label class="form-label">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
              </svg>
              账号
            </label>
            <div class="input-wrapper">
              <input
                v-model="formData.username"
                type="text"
                class="input"
                :class="{ error: errorMsg }"
                placeholder="请输入账号"
                @input="errorMsg = ''"
              />
              <div class="input-border"></div>
            </div>
          </div>

          <!-- Password -->
          <div class="form-group">
            <label class="form-label">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 1 1 8 0v4" />
              </svg>
              密码
            </label>
            <div class="input-wrapper">
              <input
                v-model="formData.password"
                :type="showPassword ? 'text' : 'password'"
                class="input"
                :class="{ error: errorMsg }"
                placeholder="请输入密码"
                @input="errorMsg = ''"
              />
              <button type="button" class="toggle-password" @click="showPassword = !showPassword">
                <svg v-if="!showPassword" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              </button>
              <div class="input-border"></div>
            </div>
          </div>

          <!-- Error Message -->
          <div v-if="errorMsg" class="error-message">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            {{ errorMsg }}
          </div>

          <!-- Login Button -->
          <button type="submit" class="btn btn-primary login-btn" :disabled="loading">
            <span v-if="!loading" class="btn-text">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              登录系统
            </span>
            <span v-else class="loading-text">
              <span class="loading-dot"></span>
              <span class="loading-dot"></span>
              <span class="loading-dot"></span>
              验证中...
            </span>
          </button>
        </form>

        <!-- Footer -->
        <div class="login-footer">
          <div class="system-info">
            <span class="info-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              v1.0.0
            </span>
            <span class="info-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              安全连接
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { hubLogin } from '@/api/hub'
import ParticleBackground from '@/components/login/ParticleBackground.vue'
import DecorationLayer from '@/components/login/DecorationLayer.vue'
import LoginBrand from '@/components/login/LoginBrand.vue'

const router = useRouter()

const showPassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

const formData = ref({
  username: '',
  password: ''
})

// Handle login
const handleLogin = async () => {
  if (!formData.value.username || !formData.value.password) {
    errorMsg.value = '请输入账号和密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    // 直接使用 dashboard（锋智中枢）的账号体系登录：输入的账号密码原样走
    // /auth/login 校验，通过后换取 Admin-Token。业务智能体 / 技能 / 聊天等
    // 页面复用同一 token，无需二次登录。
    const res = await hubLogin(formData.value.username, formData.value.password)
    if (!res.ok) {
      errorMsg.value = res.error || '登录失败，请检查账号密码'
      return
    }

    localStorage.setItem('isLoggedIn', 'true')
    localStorage.setItem('username', formData.value.username)
    router.push('/chat')
  } catch (error) {    errorMsg.value = error.message || '登录失败，请检查账号密码'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
/* ============ 布局层 ============ */
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  background: var(--background);
}

.login-container {
  position: relative;
  z-index: 10;
  width: 100%;
  max-width: 900px;
  display: flex;
  align-items: stretch;
  gap: 0;
  animation: fadeInUp 0.8s ease;
}

/* Login Form Panel - Right Side */
.login-card {
  flex: 1;
  padding: 48px 40px;
  position: relative;
  overflow: hidden;
  border-radius: 0 16px 16px 0;
}

.login-card::before {
  content: '';
  position: absolute;
  top: -50%;
  left: -50%;
  width: 200%;
  height: 200%;
  background: conic-gradient(
    from 0deg,
    transparent,
    rgba(0, 212, 255, 0.1),
    transparent,
    rgba(0, 255, 136, 0.1),
    transparent
  );
  animation: rotate 20s linear infinite;
  z-index: -1;
}

@keyframes rotate {
  100% {
    transform: rotate(360deg);
  }
}

/* ============ 表单层：头部 ============ */
.login-header {
  text-align: center;
  margin-bottom: 36px;
}

.title {
  font-size: 22px;
  font-weight: 700;
  color: var(--primary);
  margin-bottom: 8px;
  letter-spacing: 3px;
}

.subtitle {
  font-size: 13px;
  color: var(--text-secondary);
  letter-spacing: 1px;
}

/* 以下 highlight-* 规则在原文件中即未被模板引用，按纯重构原则原样保留 */
.login-highlights {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
}

.highlight-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--tint-bg);
  border: 1px solid var(--tint-border);
  border-radius: 8px;
  transition: border-color 0.3s, background 0.3s;
}

.highlight-card:hover {
  border-color: var(--primary);
  background: var(--hover-bg);
}

.highlight-icon {
  flex: none;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 212, 255, 0.1);
  border-radius: 8px;
  color: var(--primary);
}

.highlight-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.highlight-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--primary);
  letter-spacing: 0.5px;
}

.highlight-desc {
  font-size: 10px;
  color: var(--text-secondary);
  opacity: 0.7;
}

/* ============ 表单层：输入项 ============ */
.login-form {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.form-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-secondary);
  font-weight: 500;
}

.form-label svg {
  color: var(--primary);
}

.input-wrapper {
  position: relative;
}

.input-wrapper .input {
  padding-right: 44px;
}

.toggle-password {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  transition: color 0.3s;
}

.toggle-password:hover {
  color: var(--primary);
}

.input-border {
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 0;
  height: 2px;
  background: linear-gradient(90deg, var(--primary), var(--secondary));
  transition: all 0.3s ease;
  transform: translateX(-50%);
}

.input:focus ~ .input-border {
  width: 100%;
}

.error-message {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(255, 71, 87, 0.1);
  border: 1px solid rgba(255, 71, 87, 0.3);
  border-radius: 8px;
  color: var(--error);
  font-size: 13px;
  animation: shake 0.5s ease;
}

/* ============ 表单层：提交按钮（保留品牌渐变底，文字浅白提升可读性） ============ */
.login-btn {
  height: 50px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 2px;
  margin-top: 8px;
  color: var(--btn-primary-text);
  text-shadow: 0 1px 2px rgba(4, 32, 54, 0.3);
}
.login-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.login-btn .btn-text {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.loading-text {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.loading-dot {
  width: 6px;
  height: 6px;
  background: var(--background);
  border-radius: 50%;
  animation: loadingDot 1.4s infinite ease-in-out both;
}

.loading-dot:nth-child(1) { animation-delay: -0.32s; }
.loading-dot:nth-child(2) { animation-delay: -0.16s; }

@keyframes loadingDot {
  0%, 80%, 100% {
    transform: scale(0);
  }
  40% {
    transform: scale(1);
  }
}

/* ============ 表单层：底部信息 ============ */
.login-footer {
  margin-top: 32px;
  padding-top: 24px;
  border-top: 1px solid var(--tint-border);
}

.system-info {
  display: flex;
  justify-content: center;
  gap: 24px;
}

.info-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}

.info-item svg {
  color: var(--secondary);
}

/* Responsive */
@media (max-width: 640px) {
  .login-container {
    max-width: 100%;
  }

  .login-card {
    flex: 1;
    border-radius: 16px;
    border-left: 1px solid var(--tint-border);
    padding: 40px 28px;
  }

  .title {
    font-size: 20px;
  }
}

@media (max-width: 480px) {
  .login-card {
    padding: 30px 20px;
  }
}
</style>
