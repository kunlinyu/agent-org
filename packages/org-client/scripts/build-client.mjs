// 构建 org-client 的 client half：把 src/client/*.js 片段按文件名序号拼接成 dist/client.js。
// 静态 bundle（无 tsup/rollup），片段共享同一个 factory 闭包，故拼接顺序即作用域顺序。
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const clientDir = join(root, 'src', 'client')

// 只取 src/client/ 下的 .js 片段，按文件名排序（00/10/…/90 保证顺序）。
const files = readdirSync(clientDir).filter((f) => f.endsWith('.js')).sort()
const out = files.map((f) => readFileSync(join(clientDir, f), 'utf8')).join('\n\n') + '\n'

mkdirSync(join(root, 'dist'), { recursive: true })
writeFileSync(join(root, 'dist', 'client.js'), out)
console.log(`[org-client] build-client: ${files.length} 个片段 → dist/client.js`)
