import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  server: {
    port: 5175,
    open: true,
    proxy: {
      // 中枢管理系统（锋智中枢）后端：/hub-api/xxx → http://192.168.50.206:8181/api/xxx
      // 中枢 CORS 未放行 5175，业务智能体列表必须走 dev proxy；生产由 nginx 反代同名前缀
      '/hub-api': {
        target: 'http://192.168.50.206:8181',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/hub-api/, '/api'),
        // changeOrigin 只重写 Host，不重写 Origin：转发时仍带浏览器的
        // Origin: http://localhost:5175，中枢 WebMvcConfig 的 CORS 白名单没有这一项，
        // Spring 在 HandlerMapping 层（早于 AuthInterceptor）就返回 403 "Invalid CORS request"，
        // 导致 /auth/login 拿不到 Admin-Token、业务智能体列表全空。
        // 这里是同源代理，浏览器不看响应头，摘掉 Origin 让 Spring 判定为非 CORS 请求即可，
        // 不依赖目标后端的白名单（改白名单需要重新部署中枢）。
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('origin')
          })
        }
      },
      // 千问「token 套餐」网关：/llm-api/xxx → https://token-plan.maas.qianwenaiapi.com/xxx
      // 该网关对携带 Authorization 的 CORS 预检直接返回 401 且不带 Access-Control-Allow-Origin，
      // 浏览器无法直连，必须经代理转发；生产由 nginx 反代同名前缀（见 deploy/nginx.conf）
      '/llm-api': {
        target: 'https://token-plan.maas.qianwenaiapi.com',
        changeOrigin: true,
        secure: true,
        rewrite: (p) => p.replace(/^\/llm-api/, '')
      },
      // znt-server：/mcp-api/mcp/ → http://192.168.50.206:8000/mcp/，/mcp-api/admin/* → /admin/*
      // 该服务未挂 CORSMiddleware，浏览器无法直连，必须经 dev proxy；生产由 nginx 反代同名前缀
      '/mcp-api': {
        target: 'http://192.168.50.206:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/mcp-api/, '')
      }
    }
  }
})
