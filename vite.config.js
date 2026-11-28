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
      // 中枢管理系统（锋智中枢）后端：/hub-api/xxx → http://localhost:8181/api/xxx
      // 中枢 CORS 未放行 5175，业务智能体列表必须走 dev proxy；生产由 nginx 反代同名前缀
      '/hub-api': {
        target: 'http://localhost:8181',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/hub-api/, '/api')
      }
    }
  }
})
