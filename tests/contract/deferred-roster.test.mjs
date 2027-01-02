// 启动时机（选项 B）：不在 agent/created 建树；等 root 第一条直接用户消息到达后才 ensureRoster。
import { test } from 'node:test'
import assert from 'node:assert'
import { attachDeferredRosterTrigger, isDirectUserMessageEvent } from '../../packages/org-core/dist/roster/index.js'

function harness() {
  let listener
  const calls = []
  attachDeferredRosterTrigger(
    (fn) => { listener = fn; return () => {} },
    {
      getAgent: (id) => (id.startsWith('root-') ? { id } : undefined),
      isOrgProject: () => true,
      trigger: (root, cwd) => { calls.push([root.id, cwd]) },
    },
  )
  return { listener, calls }
}

test('B：只有 root 的直接用户消息才触发 ensureRoster，且每个 root 只触发一次', () => {
  const { listener, calls } = harness()
  const root = { id: 'root-1', header: { cwd: 'C:/proj', origin: 'root' } }

  listener(root, { type: 'assistant/message', data: {} })
  listener(root, { type: 'user/message', data: { source: { kind: 'agent-message' } } })
  listener(root, { type: 'user/message', data: { source: { kind: 'system' } } })
  assert.strictEqual(calls.length, 0, 'assistant / 注入消息 / 子代理消息不应触发')

  listener(root, { type: 'user/message', data: { source: { kind: 'user' } } })
  assert.deepStrictEqual(calls, [['root-1', 'C:/proj']])

  listener(root, { type: 'user/message', data: { source: { kind: 'user' } } })
  assert.strictEqual(calls.length, 1, '同一个 root 的后续消息不重复 ensureRoster')

  listener({ id: 'root-2', header: { cwd: 'C:/proj', origin: 'root' } },
    { type: 'user/message', data: { source: { kind: 'user' } } })
  assert.strictEqual(calls.length, 2, '另一个 root 的第一条用户消息仍触发')
})

test('B：子代理会话 / 不存在的 root / 无 source 不触发；无 source 不判为直接用户消息', () => {
  const { listener, calls } = harness()
  const ev = { type: 'user/message', data: { source: { kind: 'user' } } }
  listener({ id: 'root-1', header: { cwd: 'C:/proj', origin: 'subagent' } }, ev)
  listener({ id: 'root-1', header: { cwd: 'C:/proj' } }, ev)
  listener({ id: 'child-1', header: { cwd: 'C:/proj', origin: 'subagent' } }, ev)
  listener(null, ev)
  listener({ id: 'root-1', header: { cwd: 'C:/proj' } }, { type: 'user/message', data: {} })
  assert.strictEqual(calls.length, 1, 'root-1 是唯一合格的 root')
  assert.deepStrictEqual(calls[0], ['root-1', 'C:/proj'])
  assert.strictEqual(isDirectUserMessageEvent(undefined), false)
  assert.strictEqual(isDirectUserMessageEvent(ev), true)
})
