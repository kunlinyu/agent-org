// 任务依赖门禁 + estimateMinutes 校验单元测试（Step 28）。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TaskStore } from '../../packages/org-core/dist/tasks/store.js'
import { assignTask, updateTask } from '../../packages/org-core/dist/tasks/service.js'
import { danglingDeps, unmetDeps, wouldCycle } from '../../packages/org-core/dist/tasks/deps.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-deps-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-rd',
    callerIsRoot: false,
    callerSlot: 'rd',
    now: () => new Date('2026-12-06T06:00:00.000Z').toISOString(),
    ...overrides,
  }
}

const ROOT = () => makeCtx({ callerIsRoot: true, callerSlot: 'hrd' })

function execCtx(dir, id) {
  return makeCtx({ cwd: dir, callerId: id, callerIsRoot: false, callerSlot: id })
}

function create(store, ctx, taskId, deps = []) {
  return assignTask(ctx, store, { taskId, type: 'dev', goal: 'g', acceptanceCriteria: 'ac', dependencies: deps })
}

test('拆分门禁：悬空依赖被拒', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const r = await create(store, rd, 'task-b', ['task-ghost'])
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /依赖任务不存在/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('wouldCycle：依赖闭包回到自身 → 循环', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    await create(store, rd, 'task-a')
    await create(store, rd, 'task-b', ['task-a']) // b 依赖 a
    // 若 a 依赖 b → 成环（b 又依赖 a）。
    assert.strictEqual(wouldCycle(store, 'task-a', ['task-b']), true)
    // c 依赖 a → 无环。
    assert.strictEqual(wouldCycle(store, 'task-c', ['task-a']), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('开工门禁：依赖未完成拒绝 doing，依赖 done 后放行', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    await create(store, rd, 'task-a')
    await create(store, rd, 'task-b', ['task-a'])
    // 指派同一执行者到 a 和 b。
    await assignTask(ROOT(), store, { taskId: 'task-a', assignee: 'exec-1' })
    await assignTask(ROOT(), store, { taskId: 'task-b', assignee: 'exec-1' })
    const exec = execCtx(dir, 'exec-1')

    // a 未 done → b 不能 doing。
    const blocked = await updateTask(exec, store, { taskId: 'task-b', status: 'doing' })
    assert.strictEqual(blocked.ok, false)
    assert.match(blocked.error, /依赖未完成/)

    // a done 后 → b 可 doing。
    await updateTask(exec, store, { taskId: 'task-a', status: 'done' })
    const ok = await updateTask(exec, store, { taskId: 'task-b', status: 'doing' })
    assert.strictEqual(ok.ok, true)
    assert.strictEqual(store.read('task-b').status, 'doing')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('estimateMinutes：非执行者设被拒，执行者设允许（DEV-2）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    await create(store, rd, 'task-1')
    await assignTask(ROOT(), store, { taskId: 'task-1', assignee: 'exec-1' })

    // rd（creator 非 assignee）设 estimateMinutes → 拒。
    const rdSet = await updateTask(rd, store, { taskId: 'task-1', estimateMinutes: 10 })
    assert.strictEqual(rdSet.ok, false)
    assert.match(rdSet.error, /只由执行者/)

    // 改派/排期时设 estimateMinutes → 拒（updateAssignment 分支）。
    const viaAssign = await assignTask(rd, store, { taskId: 'task-1', estimateMinutes: 5 })
    assert.strictEqual(viaAssign.ok, false)
    assert.match(viaAssign.error, /只由执行者/)

    // 执行者设 estimateMinutes → 允许。
    const exec = execCtx(dir, 'exec-1')
    const execSet = await updateTask(exec, store, { taskId: 'task-1', estimateMinutes: 10 })
    assert.strictEqual(execSet.ok, true)
    assert.strictEqual(store.read('task-1').estimateMinutes, 10)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('danglingDeps / unmetDeps 纯函数', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    await create(store, rd, 'task-a')
    await create(store, rd, 'task-b', ['task-a'])
    assert.deepStrictEqual(danglingDeps(store, ['task-a', 'task-ghost']), ['task-ghost'])
    assert.deepStrictEqual(unmetDeps(store, ['task-a']), ['task-a'], 'todo 视为未完成')
    // a done 后 → 无未完成。
    const exec = execCtx(dir, 'exec-1')
    await assignTask(ROOT(), store, { taskId: 'task-a', assignee: 'exec-1' })
    await updateTask(exec, store, { taskId: 'task-a', status: 'done' })
    assert.deepStrictEqual(unmetDeps(store, ['task-a']), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
