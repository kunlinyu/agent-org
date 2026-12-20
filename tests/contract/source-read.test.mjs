// source-read 门禁单元测试：源码读门禁的纯判定函数。
import { test } from 'node:test'
import assert from 'node:assert'
import { join } from 'node:path'
import {
  isReadTool,
  extractReadPath,
  isWithinSourceRoot,
  decideSourceReadGate,
} from '../../packages/org-core/dist/gates/source-read.js'

test('isReadTool 识别 read/glob/grep，非读类工具放行', () => {
  assert.strictEqual(isReadTool('read'), true)
  assert.strictEqual(isReadTool('glob'), true)
  assert.strictEqual(isReadTool('grep'), true)
  assert.strictEqual(isReadTool('write'), false)
  assert.strictEqual(isReadTool('pwsh'), false)
})

test('extractReadPath 从参数提取目标路径', () => {
  assert.strictEqual(extractReadPath('read', { file_path: '/a/b.ts' }), '/a/b.ts')
  assert.strictEqual(extractReadPath('grep', { path: '/a/b' }), '/a/b')
  assert.strictEqual(extractReadPath('glob', { path: '/a' }), '/a')
  assert.strictEqual(extractReadPath('glob', { pattern: 'src/**/*.ts' }), undefined, 'pattern 模糊不精确判断')
  assert.strictEqual(extractReadPath('read', {}), undefined)
  assert.strictEqual(extractReadPath('read', { file_path: 123 }), undefined)
})

test('isWithinSourceRoot 判断路径是否落在包根内（含前缀陷阱）', () => {
  const root = join('C:', 'x', 'org-core')
  assert.strictEqual(isWithinSourceRoot(join(root, 'src', 'index.ts'), root), true)
  assert.strictEqual(isWithinSourceRoot(join(root, 'dist', 'index.js'), root), true)
  assert.strictEqual(isWithinSourceRoot(root, root), true)
  assert.strictEqual(isWithinSourceRoot(join('C:', 'x', 'other', 'a.ts'), root), false)
  assert.strictEqual(isWithinSourceRoot(join('C:', 'x', 'org-core2', 'a.ts'), root), false, 'org-core2 不算')
})

test('decideSourceReadGate：compliance 放行、非 compliance 拦、无路径放行', () => {
  const root = join('C:', 'x', 'org-core')
  const cwd = join('C:', 'x')
  // compliance 特例：读包根内放行。
  assert.strictEqual(decideSourceReadGate(true, join(root, 'src', 'index.ts'), cwd, root), undefined)
  // 非 compliance 读包根内 → 拦。
  const deny = decideSourceReadGate(false, join(root, 'src', 'index.ts'), cwd, root)
  assert.ok(deny !== undefined && deny.includes('禁止'), '应返回禁止理由')
  // 非 compliance 读包根外 → 放行。
  assert.strictEqual(decideSourceReadGate(false, join(cwd, 'docs', 'a.md'), cwd, root), undefined)
  // 无路径信息 → fail-open 放行。
  assert.strictEqual(decideSourceReadGate(false, undefined, cwd, root), undefined)
})

test('decideSourceReadGate：相对路径解析到包根内 → 拦', () => {
  const root = join('C:', 'x', 'org-core')
  const cwd = join('C:', 'x')
  const deny = decideSourceReadGate(false, 'org-core/src/index.ts', cwd, root)
  assert.ok(deny !== undefined && deny.includes('禁止'), '相对路径命中包根应被拦')
})
