<template>
  <div class="login-page">
    <!-- Particle Background -->
    <canvas ref="particleCanvas" class="particle-canvas"></canvas>

    <!-- Grid Background -->
    <div class="grid-overlay"></div>

    <!-- Decorative Icons -->
    <div class="decoration-layer">
      <!-- 人 - 行人图标 左上 -->
      <div class="deco-icon deco-person left-top">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="5" r="3"/>
          <path d="M12 8v8"/>
          <path d="M8 12l4 4 4-4"/>
          <path d="M7 21l2-3"/>
          <path d="M17 21l-2-3"/>
        </svg>
      </div>

      <!-- 车 - 车辆图标 右上 -->
      <div class="deco-icon deco-car right-top">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/>
          <circle cx="6.5" cy="16.5" r="2.5"/>
          <circle cx="16.5" cy="16.5" r="2.5"/>
        </svg>
      </div>

      <!-- 物 - 包裹图标 左下 -->
      <div class="deco-icon deco-package left-bottom">
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
          <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
          <line x1="12" y1="22.08" x2="12" y2="12"/>
        </svg>
      </div>

      <!-- 情 - 关系网络图标 右下 -->
      <div class="deco-icon deco-network right-bottom">
        <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="5" r="3"/>
          <circle cx="5" cy="19" r="3"/>
          <circle cx="19" cy="19" r="3"/>
          <line x1="12" y1="8" x2="5" y2="16"/>
          <line x1="12" y1="8" x2="19" y2="16"/>
          <circle cx="19" cy="5" r="2"/>
          <line x1="14" y1="6" x2="16" y2="5"/>
        </svg>
      </div>

      <!-- 额外装饰 - 数据流 -->
      <div class="deco-icon deco-data top-center">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
          <line x1="8" y1="21" x2="16" y2="21"/>
          <line x1="12" y1="17" x2="12" y2="21"/>
          <polyline points="6 8 10 12 6 16"/>
          <line x1="14" y1="10" x2="18" y2="10"/>
          <line x1="14" y1="14" x2="18" y2="14"/>
        </svg>
      </div>

      <!-- 摄像头 -->
      <div class="deco-icon deco-camera bottom-center">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M23 7l-7 5 7 5V7z"/>
          <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
        </svg>
      </div>

      <!-- 定位 -->
      <div class="deco-icon deco-location left-center">
        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
          <circle cx="12" cy="10" r="3"/>
        </svg>
      </div>

      <!-- 指纹 -->
      <div class="deco-icon deco-fingerprint right-center">
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4"/>
          <path d="M5 19.5C5.5 18 6 15 6 12c0-.7.12-1.37.34-2"/>
          <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/>
          <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/>
          <path d="M8.65 22c.21-.66.45-1.32.57-2"/>
          <path d="M14 13.12c0 2.38 0 6.38-1 8.88"/>
          <path d="M2 16h.01"/>
          <path d="M21.8 16c.2-2 .131-5.354 0-6"/>
          <path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2"/>
        </svg>
      </div>
    </div>

    <!-- Scanline Effect -->
    <div class="scanline"></div>

    <!-- Split Layout: Brand Left + Login Right -->
    <div class="login-container">
      <!-- Brand Panel -->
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

    <!-- Decorative Elements -->
    <div class="corner-decor top-left"></div>
    <div class="corner-decor top-right"></div>
    <div class="corner-decor bottom-left"></div>
    <div class="corner-decor bottom-right"></div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { mockApi } from '@/data/mockData'

const router = useRouter()

const particleCanvas = ref(null)
const showPassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

const formData = ref({
  username: '',
  password: ''
})

let animationId = null
let particles = []

// Particle class
class Particle {
  constructor(canvas) {
    this.canvas = canvas
    this.reset()
  }

  reset() {
    this.x = Math.random() * this.canvas.width
    this.y = Math.random() * this.canvas.height
    this.vx = (Math.random() - 0.5) * 0.5
    this.vy = (Math.random() - 0.5) * 0.5
    this.radius = Math.random() * 2 + 1
    this.opacity = Math.random() * 0.5 + 0.2
    this.color = Math.random() > 0.5 ? '#00D4FF' : '#00FF88'
  }

  update() {
    this.x += this.vx
    this.y += this.vy

    if (this.x < 0 || this.x > this.canvas.width) this.vx *= -1
    if (this.y < 0 || this.y > this.canvas.height) this.vy *= -1
  }

  draw(ctx) {
    ctx.beginPath()
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2)
    ctx.fillStyle = this.color
    ctx.globalAlpha = this.opacity
    ctx.fill()
    ctx.globalAlpha = 1
  }
}

// Initialize particles
const initParticles = () => {
  const canvas = particleCanvas.value
  if (!canvas) return

  canvas.width = window.innerWidth
  canvas.height = window.innerHeight

  particles = []
  const particleCount = Math.floor((canvas.width * canvas.height) / 15000)

  for (let i = 0; i < particleCount; i++) {
    particles.push(new Particle(canvas))
  }
}

// Animation loop
const animate = () => {
  const canvas = particleCanvas.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)

  // Draw connections
  particles.forEach((p1, i) => {
    p1.update()
    p1.draw(ctx)

    particles.slice(i + 1).forEach(p2 => {
      const dx = p1.x - p2.x
      const dy = p1.y - p2.y
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist < 150) {
        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.strokeStyle = `rgba(0, 212, 255, ${0.1 * (1 - dist / 150)})`
        ctx.lineWidth = 0.5
        ctx.stroke()
      }
    })
  })

  animationId = requestAnimationFrame(animate)
}

// Handle resize
const handleResize = () => {
  initParticles()
}

// Handle login
const handleLogin = async () => {
  if (!formData.value.username || !formData.value.password) {
    errorMsg.value = '请输入账号和密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    await mockApi.login(formData.value.username, formData.value.password)
    localStorage.setItem('isLoggedIn', 'true')
    localStorage.setItem('username', formData.value.username)
    router.push('/query')
  } catch (error) {
    errorMsg.value = error.message || '登录失败，请检查账号密码'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  initParticles()
  animate()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  if (animationId) {
    cancelAnimationFrame(animationId)
  }
  window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  background: var(--background);
}

.particle-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
}

.grid-overlay {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(0, 212, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, 0.03) 1px, transparent 1px);
  background-size: 40px 40px;
  z-index: 1;
}

/* Decoration Icons */
.decoration-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 3;
  overflow: hidden;
}

.deco-icon {
  position: absolute;
  color: var(--primary);
  opacity: 0.12;
  animation: floatDeco 6s ease-in-out infinite;
}

.deco-icon svg {
  filter: drop-shadow(0 0 8px currentColor);
}

/* Position & Animation */
.deco-person {
  top: 12%;
  left: 8%;
  animation-delay: 0s;
}
.deco-car {
  top: 15%;
  right: 10%;
  animation-delay: 1s;
  color: var(--secondary);
}
.deco-package {
  bottom: 18%;
  left: 6%;
  animation-delay: 2s;
}
.deco-network {
  bottom: 15%;
  right: 8%;
  animation-delay: 0.5s;
  color: var(--secondary);
}
.deco-data {
  top: 8%;
  left: 50%;
  transform: translateX(-50%);
  animation-delay: 1.5s;
}
.deco-camera {
  bottom: 10%;
  left: 50%;
  transform: translateX(-50%);
  animation-delay: 2.5s;
  color: var(--accent);
}
.deco-location {
  top: 50%;
  left: 4%;
  transform: translateY(-50%);
  animation-delay: 3s;
  color: var(--secondary);
}
.deco-fingerprint {
  top: 50%;
  right: 5%;
  transform: translateY(-50%);
  animation-delay: 1s;
  color: var(--accent);
}

@keyframes floatDeco {
  0%, 100% {
    transform: translateY(0) rotate(0deg);
  }
  25% {
    transform: translateY(-8px) rotate(2deg);
  }
  75% {
    transform: translateY(8px) rotate(-2deg);
  }
}

/* Different float for center items */
.top-center,
.bottom-center {
  animation: floatDecoCenter 7s ease-in-out infinite;
}
.top-center {
  animation-delay: 1.5s;
}
.bottom-center {
  animation-delay: 0s;
}

@keyframes floatDecoCenter {
  0%, 100% {
    transform: translateX(-50%) translateY(0);
  }
  50% {
    transform: translateX(-50%) translateY(-12px);
  }
}

/* Side items */
.left-center,
.right-center {
  animation: floatDecoSide 8s ease-in-out infinite;
}
.left-center {
  animation-delay: 2s;
}
.right-center {
  animation-delay: 0.5s;
}

@keyframes floatDecoSide {
  0%, 100% {
    transform: translateY(-50%) translateX(0);
  }
  50% {
    transform: translateY(-50%) translateX(6px);
  }
}

.scanline {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(0, 212, 255, 0.3),
    rgba(0, 255, 136, 0.2),
    transparent
  );
  animation: scanline 4s linear infinite;
  z-index: 2;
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

/* Brand Panel - Left Side */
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
  background: rgba(0, 212, 255, 0.04);
  border: 1px solid rgba(0, 212, 255, 0.12);
  border-radius: 8px;
  transition: border-color 0.3s, background 0.3s;
}

.highlight-card:hover {
  border-color: rgba(0, 212, 255, 0.3);
  background: rgba(0, 212, 255, 0.07);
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

.login-btn {
  height: 50px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 2px;
  margin-top: 8px;
}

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

.login-footer {
  margin-top: 32px;
  padding-top: 24px;
  border-top: 1px solid rgba(0, 212, 255, 0.1);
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

/* Corner Decorations */
.corner-decor {
  position: absolute;
  width: 100px;
  height: 100px;
  border: 2px solid rgba(0, 212, 255, 0.2);
  z-index: 5;
}

.corner-decor.top-left {
  top: 20px;
  left: 20px;
  border-right: none;
  border-bottom: none;
}

.corner-decor.top-right {
  top: 20px;
  right: 20px;
  border-left: none;
  border-bottom: none;
}

.corner-decor.bottom-left {
  bottom: 20px;
  left: 20px;
  border-right: none;
  border-top: none;
}

.corner-decor.bottom-right {
  bottom: 20px;
  right: 20px;
  border-left: none;
  border-top: none;
}

/* Responsive */
@media (max-width: 640px) {
  .login-container {
    max-width: 100%;
  }

  .login-brand {
    display: none;
  }

  .login-card {
    flex: 1;
    border-radius: 16px;
    border-left: 1px solid rgba(0, 212, 255, 0.1);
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

  .corner-decor {
    display: none;
  }
}
</style>
