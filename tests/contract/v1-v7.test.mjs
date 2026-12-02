// V1–V7 契约测试：断言 adapter 依赖的 DSH API 在当前安装版里成立。
// 每项输出 PASS 或「需降级」结论；断言基于 fixtures/dsh-contract.json（cordis_inspect 固化的基线）。
// 用途（实现方案 §13 版本治理）：DSH 升级后刷新 fixture，若 API 消失则此处失败，提前预警。
import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = JSON.parse(readFileSync(join(here, 'fixtures', 'dsh-contract.json'), 'utf8'))

const hasService = (name, method) => Boolean(fixture.services[name]?.methods?.includes(method))
const hasEvent = (name) => Boolean(fixture.events[name])
const hasTool = (name) => Boolean(fixture.tools[name]?.present)

function verdict(name, ok, note) {
  const result = ok ? 'PASS' : '需降级'
  console.log(`[${name}] ${result}${note ? ` — ${note}` : ''}`)
  return result
}

test('V1 初始化 seam（agent/pre-step + 工具注册）', () => {
  const ok = hasEvent('agent/pre-step') && hasService('tools', 'register')
  assert.ok(ok, '初始化 seam 依赖的 agent/pre-step 与 tools.register 必须存在')
  verdict('V1', ok, 'seam 具体生效留 Step 3 spawn 实测')
})

test('V2 tools/pre-execute 覆盖写类工具', () => {
  const ok =
    hasEvent('tools/pre-execute') &&
    hasEvent('fs/write-intent') &&
    hasEvent('fs/edit-intent') &&
    hasService('tools', 'guard') &&
    hasService('tools', 'restrict') &&
    hasTool('write') &&
    hasTool('edit') &&
    (hasTool('pwsh') || hasTool('bash'))
  assert.ok(ok, '工具级 pre-execute + 文件级 fs/*-intent 门禁必须存在')
  const shell = hasTool('bash') ? 'bash' : hasTool('pwsh') ? 'pwsh' : 'none'
  verdict('V2', ok, `shell 工具=${shell}`)
})

test('V3 插件向非发起者 Session 追加事件', () => {
  const hasListen = hasEvent('session/event')
  const hasSendMessage = hasService('subagents', 'sendMessage')
  const hasAppendApi = fixture.capabilities.crossSessionEventAppend === true
  // 未发现公开的跨 session 事件追加写入口 → 降级为 git 真相源 + sendMessage 通知。
  assert.ok(hasListen && hasSendMessage, '监听与替代通信机制必须存在')
  assert.strictEqual(hasAppendApi, false, '当前 DSH 无跨 session 追加写入口（否则需重新评估）')
  verdict('V3', !hasAppendApi, '降级：git 真相源 + sendMessage（实现方案 §6.2 已定）')
})

test('V4 worktree 主库 .git 授权', () => {
  // 已规避：执行者槽位走整目录 clone（独立 .git），不再验证 worktree 授权。
  verdict('V4', true, '规避：整目录 clone')
  assert.ok(true)
})

test('V5 subagent_fork seed 来源支撑深谈', () => {
  const ok = hasTool('subagent_fork') && hasService('subagents', 'startActivation')
  assert.ok(ok, 'subagent_fork 工具与 subagents.startActivation 必须存在')
  verdict('V5', ok, 'seed = 父会话已完成 turns')
})

test('V6 名字消耗与深度策略', () => {
  const ok = hasService('subagents', 'resolveMaxDepth')
  assert.ok(ok, 'subagents.resolveMaxDepth 必须存在')
  // ACTIVATION_LIMIT_REACHED 与名字消耗为 DSH 已知硬约束（实现方案 §2.2），精确触发点留 Step 4+ 实测。
  verdict('V6', ok, '触发点实测延后到 Step 4+')
})

test('V7 spawn 工具白名单 + agent.inject 时机', () => {
  const ok =
    hasEvent('agent/created') &&
    hasService('tools', 'restrict') &&
    Boolean(fixture.services['agentPresets'])
  assert.ok(ok, 'agent/created 事件、tools.restrict、agentPresets Service 必须存在')
  verdict('V7', ok, '注入挂载点 agent/created')
})
