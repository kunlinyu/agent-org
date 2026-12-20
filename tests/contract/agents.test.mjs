// adapter/agents 单元测试：statusOf 的 status 缺失归一化（resume 场景空闲时 agent.status 为 undefined）。
import { test } from 'node:test'
import assert from 'node:assert'
import { bindAgents } from '../../packages/org-core/dist/adapter/agents.js'

test('statusOf：agent 存在但 status 缺失 → idle（空闲）', () => {
  const agents = bindAgents({ agents: { get: () => ({ id: 's-rd' }) } })
  assert.strictEqual(agents.statusOf('s-rd'), 'idle')
})

test('statusOf：agent status=running → running', () => {
  const agents = bindAgents({ agents: { get: () => ({ id: 's-rd', status: 'running' }) } })
  assert.strictEqual(agents.statusOf('s-rd'), 'running')
})

test('statusOf：agent 不存在 → undefined（真 unknown）', () => {
  const agents = bindAgents({ agents: { get: () => undefined } })
  assert.strictEqual(agents.statusOf('ghost'), undefined)
})
