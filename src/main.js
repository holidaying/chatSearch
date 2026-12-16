import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { initTheme } from './utils/theme'
import './styles/global.css'

// 主题初始化须早于首帧渲染（给 <html> 设置 data-theme，避免启动时闪错主题色）
initTheme()

const app = createApp(App)

app.use(router)

app.mount('#app')
