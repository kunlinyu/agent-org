// executors 契约测试：执行者 spawn/释放、spec 提交/评审、认领、merge-confirmed 门禁。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpecStore, TaskStore } from '../../packages/org-core/dist/tasks/store.js'
import {
  spawnExecutor,
  releaseExecutor,
  submitSpec,
  reviewSpec,
  resetExecutorHandles,
} from '../../packages/org-core/dist/executors/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-exec-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-rd',
    callerIsRoot: false,
    callerSlot: 'rd',
    callerAgent: { id: 'session-rd' },
    now: () => new Date('2026-12-06T06:30:00.000Z').toISOString(),
    ...overrides,
  }
}

function makeAdapters() {
  const disposed = []
  const fullAccess = []
  const spawnedSpecs = []
  let n = 0
  return {
    disposed,
    fullAccess,
    spawnedSpecs,
    subagent: {
      startActivation: async (spec) => {
        spawnedSpecs.push(spec)
        n += 1
        const childId = `session-exec-${n}`
        return {
          childId,
          name: spec.name,
          result: Promise.resolve({}),
          dispose: async () => {
            disposed.push(childId)
          },
        }
      },
      resolveName: async () => 'session-rd',
      interrupt: () => {},
    },
    agents: { get: (id) => ({ id }) },
    permission: { setFullAccess: (id) => { fullAccess.push(id) } },
  }
}

/** 直接写一个任务卡（用于构造含 merge-confirmed 等特定状态）。 */
function writeTask(store, taskId, extra = {}) {
  store.write({
    taskId,
    type: 'dev',
    goal: 'x',
    acceptanceCriteria: 'y',
    subdirs: [],
    dependencies: [],
    consensusRules: [],
    specSnippets: [],
    summary: '',
    assignees: [],
    creator: 'rd',
    status: 'todo',
    createdAt: '2026-12-06T06:30:00.000Z',
    updatedAt: '2026-12-06T06:30:00.000Z',
    events: [],
    ...extra,
  })
}

test('rd spawn 执行者，返回 exec- 实例名', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  const rd = makeCtx({ cwd: 'x' })
  const r = await spawnExecutor(rd, adapters, {})
  assert.strictEqual(r.ok, true)
  assert.match(r.executorName, /^exec-\d{8}t\d{9}$/, r.executorName)
  assert.ok(r.executorId)
})

test('非 rd/root spawn 执行者被拒', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  const pm = makeCtx({ cwd: 'x', callerId: 'session-pm', callerSlot: 'pm', callerAgent: { id: 'session-pm' } })
  const r = await spawnExecutor(pm, adapters, {})
  assert.strictEqual(r.ok, false)
  assert.match(r.error, /仅限研发总监/)
})

test('执行者容量上限 3：第 4 个被拒', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  const rd = makeCtx({ cwd: 'x' })
  for (let i = 0; i < 3; i++) {
    const r = await spawnExecutor(rd, adapters, {})
    assert.strictEqual(r.ok, true)
  }
  const overflow = await spawnExecutor(rd, adapters, {})
  assert.strictEqual(overflow.ok, false)
  assert.match(overflow.error, /上限 3/)
})

test('完整闭环：spawn → submit_spec（认领）→ review → merge-confirmed → release', async () => {
  resetExecutorHandles()
  const dir = makeProject()
  try {
    const adapters = makeAdapters()
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    const executor = makeCtx({
      cwd: dir,
      callerId: 'session-exec-1',
      callerSlot: 'exec-1',
      callerAgent: { id: 'session-exec-1' },
    })

    // 1. spawn 执行者（childId = session-exec-1，与 executor ctx 对齐）。
    const spawned = await spawnExecutor(rd, adapters, {})
    assert.strictEqual(spawned.executorId, 'session-exec-1')

    // 2. 写一个 todo 任务，执行者提交 spec 隐含认领。
    writeTask(taskStore, 'task-1')
    const sub = await submitSpec(executor, taskStore, specStore, { taskId: 'task-1', summary: '设计说明' })
    assert.strictEqual(sub.ok, true)
    assert.deepStrictEqual(taskStore.read('task-1').assignees, ['session-exec-1'], '认领后 assignees 应含执行者')
    assert.strictEqual(specStore.read('task-1').status, 'submitted')

    // 3. rd 评审通过。
    const rev = await reviewSpec(rd, taskStore, specStore, { taskId: 'task-1', approve: true, note: 'OK' })
    assert.strictEqual(rev.ok, true)
    assert.strictEqual(specStore.read('task-1').status, 'approved')

    // 4. 加 merge-confirmed 事件。
    const task = taskStore.read('task-1')
    taskStore.write({ ...task, events: [...task.events, { type: 'merge-confirmed', at: '2026-12-06T06:31:00.000Z' }] })

    // 5. release：dispose 执行者。
    const rel = await releaseExecutor(rd, adapters, taskStore, { taskId: 'task-1' })
    assert.strictEqual(rel.ok, true)
    assert.ok(adapters.disposed.includes('session-exec-1'), 'release 应 dispose 执行者')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('submit_spec 仅执行者可用', async () => {
  resetExecutorHandles()
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    writeTask(taskStore, 'task-1')
    const rd = makeCtx({ cwd: dir })
    const r = await submitSpec(rd, taskStore, specStore, { taskId: 'task-1', summary: 'x' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限执行者/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('review_spec 仅 rd/root 可用，且不能重复评审', async () => {
  resetExecutorHandles()
  const dir = makeProject()
  try {
    const adapters = makeAdapters()
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    // spawn 登记执行者句柄（submitSpec 用 executorHandles.has(callerId) 判身份）。
    await spawnExecutor(rd, adapters, {})
    const executor = makeCtx({ cwd: dir, callerId: 'session-exec-1', callerSlot: 'exec-1' })
    writeTask(taskStore, 'task-1')
    await submitSpec(executor, taskStore, specStore, { taskId: 'task-1', summary: 'x' })

    // 非 rd 评审被拒。
    const denied = await reviewSpec(executor, taskStore, specStore, { taskId: 'task-1', approve: true })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /仅限研发总监/)

    // rd 评审 + 重复评审被拒。
    const ok = await reviewSpec(rd, taskStore, specStore, { taskId: 'task-1', approve: true })
    assert.strictEqual(ok.ok, true)
    const dup = await reviewSpec(rd, taskStore, specStore, { taskId: 'task-1', approve: false })
    assert.strictEqual(dup.ok, false)
    assert.match(dup.error, /不能重复评审/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('release 无 merge-confirmed 被拒（DEV-16）', async () => {
  const dir = makeProject()
  try {
    const adapters = makeAdapters()
    const taskStore = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { assignees: ['session-exec-1'] })
    const r = await releaseExecutor(rd, adapters, taskStore, { taskId: 'task-1' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /尚未 merge-confirmed/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('spawn 时 cwd 指向独立槽位目录（Step 15）', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  let receivedCwd = null
  adapters.subagent.startActivation = async (spec) => {
    receivedCwd = spec.cwd
    return { childId: 'session-exec-1', name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
  }
  const rd = makeCtx({ cwd: '/proj' })
  const r = await spawnExecutor(rd, adapters, {}, { ensureSlot: () => '/proj/slots/exec-1' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(receivedCwd, '/proj/slots/exec-1', 'spawn 的 cwd 应为独立槽位目录')
})

test('spawn 执行者后自动设为完全权限（Step 15 补）', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  const rd = makeCtx({ cwd: 'x' })
  const r = await spawnExecutor(rd, adapters, {})
  assert.strictEqual(r.ok, true)
  assert.deepStrictEqual(adapters.fullAccess, [r.executorId], 'spawn 后应把执行者设为完全权限')
})

test('AO-013：spawn 执行者默认按 layout.models.exec 传 model / reasoningEffort', async () => {
  resetExecutorHandles()
  const adapters = makeAdapters()
  const r = await spawnExecutor(makeCtx({ cwd: 'x' }), adapters, {})
  assert.strictEqual(r.ok, true)
  assert.deepStrictEqual(adapters.spawnedSpecs[0].agentOptions, {
    model: 'deepseek-flash',
    reasoningEffort: 'high',
  })
})

test('AO-013：org_spawn_executor 可上提 reasoningEffort；下调/非法值拒绝', async () => {
  resetExecutorHandles()
  const up = makeAdapters()
  const ok = await spawnExecutor(makeCtx({ cwd: 'x' }), up, { reasoningEffort: 'max' })
  assert.strictEqual(ok.ok, true)
  assert.strictEqual(up.spawnedSpecs[0].agentOptions.reasoningEffort, 'max')
  assert.strictEqual(up.spawnedSpecs[0].agentOptions.model, 'deepseek-flash')

  resetExecutorHandles()
  const down = makeAdapters()
  const low = await spawnExecutor(makeCtx({ cwd: 'x' }), down, { reasoningEffort: 'low' })
  assert.strictEqual(low.ok, false)
  assert.match(low.error, /不得下调/)
  assert.strictEqual(down.spawnedSpecs.length, 0)

  resetExecutorHandles()
  const invalid = makeAdapters()
  const bad = await spawnExecutor(makeCtx({ cwd: 'x' }), invalid, { reasoningEffort: 'turbo' })
  assert.strictEqual(bad.ok, false)
  assert.match(bad.error, /reasoningEffort/)
  assert.strictEqual(invalid.spawnedSpecs.length, 0)
})
