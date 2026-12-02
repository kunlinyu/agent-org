// org-presets 的构建即「存在性 + 非空」校验：本包为纯 YAML bundle，无编译产物。
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = join(root, 'cordis.patch.yml')

if (!existsSync(patch)) {
  console.error('org-presets: missing cordis.patch.yml')
  process.exit(1)
}
const text = readFileSync(patch, 'utf8')
if (text.trim().length === 0) {
  console.error('org-presets: cordis.patch.yml is empty')
  process.exit(1)
}
console.log('org-presets: cordis.patch.yml OK')
