// roster/tree 单元测试：编队树投影（Step 38-39）——层级 + 角色 + sessionId + exec-* + waiting 标记。
import { test } from 'node:test'
import assert from 'node:assert'
import { buildRosterTree } from '../../packages/org-core/dist/roster/tree.js'

// 精简 layout：rd/pm 挂树根，arch 挂 rd（role 名来自 layout）。
const LAYOUT = {
  version: 1,
  slots: [
    { id: 'rd', role: '研发总监', parent: 'hrd', depth: 1, resident: true },
    { id: 'pm', role: '项目经理', parent: 'hrd', depth: 1, resident: true },
    { id: 'arch', role: '架构师', parent: 'rd', depth: 2, resident: true },
  ],
}

const EMPTY = { requests: { rows: [] }, business: { tasks: [] } }

function flat(node, out = []) {
  out.push(node)
  for (const c of node.children) flat(c, out)
  return out
}

test('编队树：root=lead·HRD + 常驻槽位层级 + 角色名 + sessionId', () => {
  const descendants = [
    { id: 's-rd', path: 'rd', parentId: 'root', depth: 1 },
    { id: 's-pm', path: 'pm', parentId: 'root', depth: 1 },
    { id: 's-arch', path: 'rd/arch', parentId: 's-rd', depth: 2 },
  ]
  const tree = buildRosterTree(LAYOUT, descendants, 'root', EMPTY)
  assert.strictEqual(tree.slot, 'lead')
  assert.strictEqual(tree.role, 'HRD')
  assert.strictEqual(tree.depth, 0)
  assert.strictEqual(tree.sessionId, 'root')
  assert.strictEqual(tree.children.length, 2) // rd, pm
  const rd = tree.children.find((c) => c.slot === 'rd')
  assert.strictEqual(rd.role, '研发总监')
  assert.strictEqual(rd.sessionId, 's-rd')
  assert.strictEqual(rd.children.length, 1)
  assert.strictEqual(rd.children[0].slot, 'arch')
  assert.strictEqual(rd.children[0].role, '架构师')
  assert.strictEqual(flat(tree).length, 4) // lead + rd + pm + arch
  assert.strictEqual(tree.model, 'deepseek-flash')
  assert.strictEqual(tree.reasoningEffort, 'low')
  assert.strictEqual(rd.model, 'deepseek-v4-pro')
  assert.strictEqual(rd.reasoningEffort, 'high')
  assert.strictEqual(rd.children[0].model, 'deepseek-v4-pro')
  assert.strictEqual(rd.children[0].reasoningEffort, 'high')
})

test('编队树：exec-* 动态执行者挂到父槽位（role=执行者）', () => {
  const descendants = [
    { id: 's-rd', path: 'rd', parentId: 'root', depth: 1 },
    { id: 's-exec', path: 'rd/exec-a', parentId: 's-rd', depth: 2 },
  ]
  const tree = buildRosterTree(LAYOUT, descendants, 'root', EMPTY)
  const rd = tree.children.find((c) => c.slot === 'rd')
  const exec = rd.children.find((c) => c.slot === 'exec-a')
  assert.ok(exec, 'exec-a 应挂在 rd 下')
  assert.strictEqual(exec.role, '执行者')
  assert.strictEqual(exec.depth, 2)
  assert.strictEqual(exec.sessionId, 's-exec')
  assert.strictEqual(exec.model, 'deepseek-flash')
  assert.strictEqual(exec.reasoningEffort, 'high')
})

test('编队树：未 spawn 的常驻槽位 sessionId 缺失', () => {
  const descendants = [{ id: 's-rd', path: 'rd', parentId: 'root', depth: 1 }]
  const tree = buildRosterTree(LAYOUT, descendants, 'root', EMPTY)
  const pm = tree.children.find((c) => c.slot === 'pm')
  assert.strictEqual(pm.sessionId, undefined)
})

test('编队树：waiting 标记（pending 请示 ∨ waitingUser 任务）', () => {
  const descendants = [
    { id: 's-rd', path: 'rd', parentId: 'root', depth: 1 },
    { id: 's-pm', path: 'pm', parentId: 'root', depth: 1 },
    { id: 's-arch', path: 'rd/arch', parentId: 's-rd', depth: 2 },
  ]
  const projections = {
    requests: { rows: [{ pending: true, originSlot: 'pm' }] },
    business: { tasks: [{ status: 'waitingUser', currentAssignee: 's-arch' }] },
  }
  const tree = buildRosterTree(LAYOUT, descendants, 'root', projections)
  const bySlot = Object.fromEntries(flat(tree).map((n) => [n.slot, n]))
  assert.strictEqual(bySlot.lead.waiting, false)
  assert.strictEqual(bySlot.rd.waiting, false)
  assert.strictEqual(bySlot.pm.waiting, true) // pending 请示
  assert.strictEqual(bySlot.arch.waiting, true) // waitingUser 任务
})
