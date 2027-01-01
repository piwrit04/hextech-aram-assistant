import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Tauri 2 前端配置：固定端口供 tauri.conf.json 的 devUrl 使用
export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    target: 'chrome110',
    assetsInlineLimit: 2048,
    // 由 scripts/clean-dist.mjs 清理旧的入口与哈希产物，保留并覆盖复制过来的图标目录
    emptyOutDir: false,
  },
})
