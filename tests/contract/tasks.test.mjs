// tasks 契约测试：任务卡落盘、派活/改派/排期权限、owner 更新、汇报目标=创建者校验。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TaskStore, ReportStore } from '../../packages/org-core/dist/tasks/store.js'
import { assignTask, updateTask, reportParent } from '../../packages/org-core/dist/tasks/service.js'
import { RequirementStore } from '../../packages/org-core/dist/requirements/store.js'
import { createRequirement } from '../../packages/org-core/dist/requirements/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-tasks-'))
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

test('rd 创建任务写 tasks/<id>/task.md（creator=rd、status=todo、created 事件）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const r = await assignTask(rd, store, {
      taskId: 'task-1',
      type: 'dev',
      goal: '实现 X',
      acceptanceCriteria: '可运行',
      subdirs: ['src/a'],
    })
    assert.strictEqual(r.ok, true)
    const rec = store.read('task-1')
    assert.ok(rec)
    assert.strictEqual(rec.status, 'todo')
    assert.strictEqual(rec.creator, 'rd')
    assert.strictEqual(rec.type, 'dev')
    assert.deepStrictEqual(rec.assignees, [])
    assert.strictEqual(rec.events.length, 1)
    assert.strictEqual(rec.events[0].type, 'created')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pm 创建任务被拒（创建仅 rd/root）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const pm = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm' })
    const r = await assignTask(pm, store, { taskId: 'task-2', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限研发总监/)
    assert.strictEqual(store.exists('task-2'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pm 发明优先级被拒（DEV-3）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const pm = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm' })
    await assignTask(rd, store, { taskId: 'task-3', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })
    const r = await assignTask(pm, store, { taskId: 'task-3', priority: 'P0' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /优先级只由产品经理给/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('改派（assignee）仅 root；追加历史接手者', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const root = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })
    await assignTask(rd, store, { taskId: 'task-4', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })

    const denied = await assignTask(rd, store, { taskId: 'task-4', assignee: 'session-exec-1' })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /仅限 root/)

    const ok = await assignTask(root, store, { taskId: 'task-4', assignee: 'session-exec-1' })
    assert.strictEqual(ok.ok, true)
    const rec = store.read('task-4')
    assert.deepStrictEqual(rec.assignees, ['session-exec-1'])
    assert.ok(rec.events.some((e) => e.type === 'assigned' && e.assignee === 'session-exec-1'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('排期（milestone）仅 pm/root', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const pm = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm' })
    await assignTask(rd, store, { taskId: 'task-5', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })

    const denied = await assignTask(rd, store, { taskId: 'task-5', milestone: 'M1' })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /排期/)

    const ok = await assignTask(pm, store, { taskId: 'task-5', milestone: 'M1' })
    assert.strictEqual(ok.ok, true)
    assert.strictEqual(store.read('task-5').milestone, 'M1')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('org_update_task 只操作自己的任务（当前 assignee / creator / root）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })
    const root = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })
    const executor = makeCtx({ cwd: dir, callerId: 'session-exec', callerSlot: 'executor' })
    const stranger = makeCtx({ cwd: dir, callerId: 'session-arch', callerSlot: 'arch' })

    await assignTask(rd, store, { taskId: 'task-6', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })
    await assignTask(root, store, { taskId: 'task-6', assignee: 'session-exec' })

    // 当前 assignee 可更新。
    const byExecutor = await updateTask(executor, store, { taskId: 'task-6', status: 'doing' })
    assert.strictEqual(byExecutor.ok, true)
    assert.strictEqual(store.read('task-6').status, 'doing')

    // 非 assignee/creator/root 被拒。
    const denied = await updateTask(stranger, store, { taskId: 'task-6', status: 'done' })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /当前执行者、创建者或 root/)

    // creator（rd）可更新。
    const byCreator = await updateTask(rd, store, { taskId: 'task-6', summary: '更新现状' })
    assert.strictEqual(byCreator.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('挂 reqId 时校验需求单存在（防悬空，不强制 approved）', async () => {
  const dir = makeProject()
  try {
    const reqStore = new RequirementStore(dir)
    const prd = makeCtx({ cwd: dir, callerId: 'session-prd', callerSlot: 'prd' })
    await createRequirement(prd, reqStore, { reqId: 'req-1', title: 'x', priority: 'P1' })

    const store = new TaskStore(dir)
    const rd = makeCtx({ cwd: dir })

    const ok = await assignTask(rd, store, {
      taskId: 'task-8',
      type: 'dev',
      goal: 'x',
      acceptanceCriteria: 'y',
      reqId: 'req-1',
    })
    assert.strictEqual(ok.ok, true)
    assert.strictEqual(store.read('task-8').reqId, 'req-1')

    const dangling = await assignTask(rd, store, {
      taskId: 'task-9',
      type: 'dev',
      goal: 'x',
      acceptanceCriteria: 'y',
      reqId: 'req-nope',
    })
    assert.strictEqual(dangling.ok, false)
    assert.match(dangling.error, /需求单不存在/)
    assert.strictEqual(store.exists('task-9'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('org_report_parent 落 reports/<taskId>/<reportId>.md，目标=创建者', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const reportStore = new ReportStore(dir)
    const rd = makeCtx({ cwd: dir })
    const executor = makeCtx({ cwd: dir, callerId: 'session-exec', callerSlot: 'executor' })
    await assignTask(rd, taskStore, { taskId: 'task-7', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })

    // 默认目标=创建者，成功。
    const ok = await reportParent(executor, taskStore, reportStore, {
      taskId: 'task-7',
      conclusion: '完成了一半',
      status: 'doing',
    })
    assert.strictEqual(ok.ok, true)
    assert.match(ok.reportId, /^report-/)
    const file = join(dir, 'reports', 'task-7', `${ok.reportId}.md`)
    assert.ok(existsSync(file), '汇报文件应已落盘')
    const text = readFileSync(file, 'utf8')
    assert.ok(text.includes('target: rd'), '汇报目标应为创建者 rd')
    assert.ok(text.includes('完成了一半'))

    // 指定非创建者 → 拒。
    const denied = await reportParent(executor, taskStore, reportStore, {
      taskId: 'task-7',
      conclusion: 'x',
      target: 'pm',
    })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /汇报目标必须是任务创建者/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('短汇报：org_report_parent conclusion / blocking 最多 120 字，超限拒绝', async () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const reportStore = new ReportStore(dir)
    const rd = makeCtx({ cwd: dir })
    const executor = makeCtx({ cwd: dir, callerId: 'session-exec', callerSlot: 'executor' })
    await assignTask(rd, taskStore, { taskId: 'task-9', type: 'dev', goal: 'x', acceptanceCriteria: 'y' })

    await assert.rejects(
      () => reportParent(executor, taskStore, reportStore, { taskId: 'task-9', conclusion: '字'.repeat(121) }),
      /conclusion 最多 120/,
    )
    await assert.rejects(
      () => reportParent(executor, taskStore, reportStore, { taskId: 'task-9', conclusion: 'ok', blocking: '字'.repeat(121) }),
      /blocking 最多 120/,
    )

    const ok = await reportParent(executor, taskStore, reportStore, {
      taskId: 'task-9',
      conclusion: '字'.repeat(120),
      blocking: '字'.repeat(120),
    })
    assert.strictEqual(ok.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
