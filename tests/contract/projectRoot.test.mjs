// projectRoot 契约测试：resolveProjectRoot 把槽位目录解析回项目根（org_* 单据目录始终是项目仓库）。
import { test } from 'node:test'
import assert from 'node:assert'
import { resolveProjectRoot } from '../../packages/org-core/dist/shared/context.js'

test('Windows 槽位目录解析回项目根', () => {
  const cwd = 'C:\\Users\\me\\Documents\\deepseek-harness\\agent-org\\demo-project\\slots\\exec-a'
  assert.strictEqual(
    resolveProjectRoot(cwd),
    'C:\\Users\\me\\Documents\\deepseek-harness\\agent-org\\demo-project',
  )
})

test('Unix 槽位目录解析回项目根', () => {
  assert.strictEqual(resolveProjectRoot('/home/me/agent-org/demo-project/slots/exec-a'), '/home/me/agent-org/demo-project')
})

test('项目根（无 slots）原样返回', () => {
  const cwd = 'C:\\Users\\me\\Documents\\deepseek-harness\\agent-org\\demo-project'
  assert.strictEqual(resolveProjectRoot(cwd), cwd)
})

test('普通目录（无 slots 段）原样返回', () => {
  const cwd = 'C:\\tmp\\some\\other\\dir'
  assert.strictEqual(resolveProjectRoot(cwd), cwd)
})
