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

test('statusOf：agent/status 事件推送状态（0.3.0-rc.4 Agent 无 status 字段）', () => {
  let statusListener = null
  const on = (name, listener) => {
    if (name === 'agent/status') statusListener = listener
    return () => {}
  }
  const agents = bindAgents({ agents: { get: () => ({ id: 's-rd' }) }, on })
  // 初始无事件 → 回退 agent.status（undefined）→ idle
  assert.strictEqual(agents.statusOf('s-rd'), 'idle')
  // 模拟 agent/status 推送 running
  statusListener({ agent: { id: 's-rd' }, status: 'running' })
  assert.strictEqual(agents.statusOf('s-rd'), 'running')
  // 再推 idle
  statusListener({ agent: { id: 's-rd' }, status: 'idle' })
  assert.strictEqual(agents.statusOf('s-rd'), 'idle')
})
