// merge 契约测试：合入门禁（rd 评审合入 / 打回）、test-passed 有效性、merge-confirmed 产生。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpecStore, TaskStore } from '../../packages/org-core/dist/tasks/store.js'
import { mergeTask, hasValidTestPassed } from '../../packages/org-core/dist/merge/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-merge-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-rd',
    callerIsRoot: false,
    callerSlot: 'rd',
    callerAgent: { id: 'session-rd' },
    now: () => new Date('2026-12-06T07:00:00.000Z').toISOString(),
    ...overrides,
  }
}

/** 直接写任务卡（用于构造含 test-passed 等特定状态）。 */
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

/** 直接写一个已批准的 spec。 */
function writeSpec(store, taskId, status = 'approved') {
  store.write({
    taskId,
    author: 'session-exec-1',
    authorSlot: 'exec-1',
    summary: '设计说明',
    status,
    reviewer: 'rd',
    createdAt: '2026-12-06T06:30:00.000Z',
    events: [
      { type: 'submitted', at: '2026-12-06T06:30:00.000Z', author: 'session-exec-1' },
      { type: 'reviewed', at: '2026-12-06T06:31:00.000Z', approve: true },
    ],
  })
}

const TP = { type: 'test-passed', at: '2026-12-06T06:50:00.000Z', by: 'session-exec-1' }

test('非 rd/root 合入被拒', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const pm = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm', callerAgent: { id: 'session-pm' } })
    const r = await mergeTask(pm, taskStore, specStore, { taskId: 'task-1', approve: true })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限研发总监/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('任务不存在被拒', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    const r = await mergeTask(rd, taskStore, specStore, { taskId: 'nope', approve: true })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /不存在/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('spec 未批准被拒（DEV-11）', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { events: [TP] })
    const r = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: true })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /spec 尚未批准/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('无有效 test-passed 合入被拒', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1')
    writeSpec(specStore, 'task-1')
    const r = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: true })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /test-passed/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('有 test-passed 合入成功：merge-confirmed + verifying + 调 git 合入', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { events: [TP] })
    writeSpec(specStore, 'task-1')

    let mergedBranch = null
    const r = await mergeTask(
      rd,
      taskStore,
      specStore,
      { taskId: 'task-1', approve: true },
      { mergeBranch: (_cwd, branch) => { mergedBranch = branch } },
    )
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.action, 'merged')
    assert.strictEqual(mergedBranch, 'feature/task-1', '默认合入 feature/<taskId>')

    const rec = taskStore.read('task-1')
    assert.strictEqual(rec.status, 'verifying')
    assert.ok(rec.events.some((e) => e.type === 'merge-confirmed' && e.branch === 'feature/task-1'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('打回：merge-rejected + test-invalidated + 状态回 doing（决策 A）', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { status: 'reviewing' })
    writeSpec(specStore, 'task-1')

    const r = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: false, reason: '测试没过' })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.action, 'rejected')

    const rec = taskStore.read('task-1')
    assert.strictEqual(rec.status, 'doing')
    assert.ok(rec.events.some((e) => e.type === 'merge-rejected' && e.reason === '测试没过'))
    assert.ok(rec.events.some((e) => e.type === 'test-invalidated'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('打回作废 test-passed：打回后再合入被拒（决策 B）', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { events: [TP] })
    writeSpec(specStore, 'task-1')

    const rejected = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: false })
    assert.strictEqual(rejected.ok, true)

    const retry = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: true }, { mergeBranch: () => {} })
    assert.strictEqual(retry.ok, false)
    assert.match(retry.error, /test-passed/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重新 test-passed 后可再合入', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { events: [TP] })
    writeSpec(specStore, 'task-1')

    await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: false }) // 打回

    const task = taskStore.read('task-1')
    taskStore.write({ ...task, events: [...task.events, { type: 'test-passed', at: '2026-12-06T07:00:00.000Z', by: 'session-exec-1' }] })

    const r = await mergeTask(rd, taskStore, specStore, { taskId: 'task-1', approve: true }, { mergeBranch: () => {} })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.action, 'merged')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('git 合入失败返回 error，不写 merge-confirmed', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const rd = makeCtx({ cwd: dir })
    writeTask(taskStore, 'task-1', { events: [TP] })
    writeSpec(specStore, 'task-1')

    const r = await mergeTask(
      rd,
      taskStore,
      specStore,
      { taskId: 'task-1', approve: true },
      { mergeBranch: () => { throw new Error('merge conflict') } },
    )
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /合入失败/)
    assert.ok(!taskStore.read('task-1').events.some((e) => e.type === 'merge-confirmed'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('hasValidTestPassed 边界', () => {
  assert.strictEqual(hasValidTestPassed([]), false)
  assert.strictEqual(hasValidTestPassed([{ type: 'test-passed', at: 'x' }]), true)
  assert.strictEqual(hasValidTestPassed([{ type: 'test-passed', at: 'x' }, { type: 'test-invalidated', at: 'y' }]), false)
  assert.strictEqual(hasValidTestPassed([{ type: 'test-invalidated', at: 'x' }, { type: 'test-passed', at: 'y' }]), true)
})
