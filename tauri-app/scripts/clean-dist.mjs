// 构建前清理：只删除旧的入口与顶层打包产物（少量文件），保留 assets/champ 与 assets/aug 图标目录。
// 这样 Vite 可以关闭 emptyOutDir，避免每次清空几百张图标触发环境的安全删除限制，也减少重复复制。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')

function removeFile(file) {
  if (fs.existsSync(file) && fs.statSync(file).isFile()) fs.rmSync(file)
}

removeFile(path.join(dist, 'index.html'))
const assets = path.join(dist, 'assets')
if (fs.existsSync(assets)) {
  for (const entry of fs.readdirSync(assets, { withFileTypes: true })) {
    if (entry.isFile()) removeFile(path.join(assets, entry.name))
  }
}
