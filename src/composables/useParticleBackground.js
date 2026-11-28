/**
 * 登录页 Canvas 粒子背景（自 LoginView.vue 抽出，绘制参数与算法保持原样）
 * 生命周期在 composable 内部注册：组件挂载启动 requestAnimationFrame 循环，
 * 卸载时取消动画帧并移除 resize 监听，保证离开页面后不再有后台循环。
 */
import { ref, onMounted, onUnmounted } from 'vue'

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

export function useParticleBackground() {
  const canvasRef = ref(null)

  let animationId = null
  let particles = []

  // Initialize particles
  const initParticles = () => {
    const canvas = canvasRef.value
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
    const canvas = canvasRef.value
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

  const start = () => {
    // 已有循环在跑则直接返回，避免重复启动叠加多个 rAF
    if (animationId !== null) return
    initParticles()
    animate()
    window.addEventListener('resize', handleResize)
  }

  const stop = () => {
    if (animationId !== null) {
      cancelAnimationFrame(animationId)
      animationId = null
    }
    window.removeEventListener('resize', handleResize)
  }

  onMounted(start)
  onUnmounted(stop)

  return { canvasRef, start, stop }
}
