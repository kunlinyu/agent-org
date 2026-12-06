// shared 契约测试：bindCallerIdentity 的 callerSlot 语义统一（depth 2 树路径取最后一段为槽位 id）。
import { test } from 'node:test'
import assert from 'node:assert'
import { bindCallerIdentity } from '../../packages/org-core/dist/shared/index.js'

function makeAdapters(namesOfSelf, origin = 'subagent') {
  return {
    sessions: { get: () => ({ header: { origin } }) },
    subagent: { namesOf: () => ({ self: namesOfSelf }) },
    workingDirectory: { ensure: async () => 'unused' },
  }
}

test('depth 2 树路径 rd/arch → callerSlot 为 arch', async () => {
  const id = await bindCallerIdentity(makeAdapters('rd/arch'), { agent: { id: 's-arch' } }, false)
  assert.strictEqual(id.callerSlot, 'arch')
  assert.strictEqual(id.callerIsRoot, false)
})

test('depth 1 槽位名 rd → callerSlot 为 rd', async () => {
  const id = await bindCallerIdentity(makeAdapters('rd'), { agent: { id: 's-rd' } }, false)
  assert.strictEqual(id.callerSlot, 'rd')
})

test('root（origin 非 subagent）→ callerSlot 为 hrd', async () => {
  const id = await bindCallerIdentity(makeAdapters('lead', 'user'), { agent: { id: 's-root' } }, false)
  assert.strictEqual(id.callerSlot, 'hrd')
  assert.strictEqual(id.callerIsRoot, true)
})

test('namesOf 返回 session id（无 /）→ callerSlot 保持不变', async () => {
  const id = await bindCallerIdentity(makeAdapters('session-x-y'), { agent: { id: 'session-x-y' } }, false)
  assert.strictEqual(id.callerSlot, 'session-x-y')
})
