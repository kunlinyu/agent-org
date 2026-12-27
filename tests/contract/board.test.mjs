// 看板契约测试（Step 41–43）：需求扫描 / 报告扫描 / 看板投影。
// 用真实 store 落临时目录造单据 → 扫描/投影 → 改真相源后重算一致。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequirementStore } from '../../packages/org-core/dist/requirements/store.js'
import { ReportStore, SpecStore, TaskStore } from '../../packages/org-core/dist/tasks/store.js'
import {
  buildMilestones,
  computeBoard,
  computeProjections,
  RECENT_REPORT_LIMIT,
  scanRequirementRecords,
  scanReportRecords,
} from '../../packages/org-core/dist/projections/index.js'

const CREATED = '2026-12-27T00:00:00.000Z'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-board-'))
}

function writeRequirement(store, overrides = {}) {
  store.write({
    reqId: 'req-1',
    title: '客户端面板驾驶舱',
    description: '老板一眼看清状态',
    priority: 'P1',
    acceptanceCriteria: '面板展示正确',
    status: 'approved',
    creator: 'prd',
    createdAt: CREATED,
    updatedAt: CREATED,
    events: [],
    ...overrides,
  })
}

function writeTask(store, overrides = {}) {
  store.write({
    taskId: 'task-1',
    type: 'dev',
    reqId: 'req-1',
    goal: '实现看板',
    acceptanceCriteria: '看板展示正确',
    subdirs: ['packages/org-client'],
    dependencies: [],
    consensusRules: [],
    specSnippets: [],
    summary: '看板摘要',
    assignees: ['exec-a'],
    creator: 'rd',
    status: 'todo',
    milestone: 'M1',
    estimateMinutes: 30,
    createdAt: CREATED,
    updatedAt: CREATED,
    events: [],
    ...overrides,
  })
}

function writeSpec(store, overrides = {}) {
  store.write({
    taskId: 'task-1',
    author: 'session-exec-a',
    authorSlot: 'exec-a',
    summary: '先做投影，再做组件',
    status: 'submitted',
    createdAt: CREATED,
    events: [],
    ...overrides,
  })
}

test('Step 41：scanRequirementRecords 解析 docs/requirements/*.md', () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    writeRequirement(store, { reqId: 'req-2', title: '团队规范跨项目复用', priority: 'P2', status: 'proposed' })
    writeRequirement(store, { reqId: 'req-1', status: 'done' })
    const scan = scanRequirementRecords(dir)
    assert.strictEqual(scan.records.length, 2)
    const byId = Object.fromEntries(scan.records.map((r) => [r.reqId, r]))
    assert.strictEqual(byId['req-2'].title, '团队规范跨项目复用')
    assert.strictEqual(byId['req-2'].priority, 'P2')
    assert.strictEqual(byId['req-2'].status, 'proposed')
    assert.strictEqual(byId['req-1'].status, 'done')
    assert.deepStrictEqual(scan.skipped, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 41：坏需求文件进 skipped，不静默丢；目录不存在返回空', () => {
  const dir = makeProject()
  try {
    assert.deepStrictEqual(scanRequirementRecords(dir), { records: [], skipped: [] })
    const store = new RequirementStore(dir)
    writeRequirement(store)
    mkdirSync(join(dir, 'docs', 'requirements'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'requirements', 'broken.md'), 'no frontmatter here')
    writeFileSync(join(dir, 'docs', 'requirements', 'notes.txt'), 'ignored')
    const scan = scanRequirementRecords(dir)
    assert.strictEqual(scan.records.length, 1)
    assert.strictEqual(scan.records[0].reqId, 'req-1')
    assert.deepStrictEqual(scan.skipped, ['docs/requirements/broken.md'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 42：scanReportRecords 解析 reports/<taskId>/*.md 并带相对路径', () => {
  const dir = makeProject()
  try {
    const store = new ReportStore(dir)
    store.write({
      reportId: 'rep-a',
      taskId: 'task-a',
      reporter: 'rd',
      reporterSessionId: 's-rd',
      target: 'lead',
      status: 'done',
      conclusion: '设计完成',
      createdAt: CREATED,
    })
    store.write({
      reportId: 'rep-b',
      taskId: 'task-b',
      reporter: 'tester',
      reporterSessionId: 's-tester',
      target: 'rd',
      conclusion: '测试通过',
      blocking: '无',
      createdAt: '2026-12-27T01:00:00.000Z',
    })
    const scan = scanReportRecords(dir)
    assert.strictEqual(scan.records.length, 2)
    const byId = Object.fromEntries(scan.records.map((r) => [r.reportId, r]))
    assert.strictEqual(byId['rep-a'].taskId, 'task-a')
    assert.strictEqual(byId['rep-a'].reporter, 'rd')
    assert.strictEqual(byId['rep-a'].conclusion, '设计完成')
    assert.strictEqual(byId['rep-a'].path, 'reports/task-a/rep-a.md')
    assert.strictEqual(byId['rep-b'].path, 'reports/task-b/rep-b.md')
    assert.strictEqual(byId['rep-b'].blocking, '无')
    assert.deepStrictEqual(scan.skipped, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 42：坏报告进 skipped，不静默丢；目录不存在返回空', () => {
  const dir = makeProject()
  try {
    assert.deepStrictEqual(scanReportRecords(dir), { records: [], skipped: [] })
    const store = new ReportStore(dir)
    store.write({
      reportId: 'rep-ok',
      taskId: 'task-a',
      reporter: 'rd',
      reporterSessionId: 's-rd',
      target: 'lead',
      conclusion: '正常汇报',
      createdAt: CREATED,
    })
    writeFileSync(join(dir, 'reports', 'task-a', 'broken.md'), 'no frontmatter here')
    writeFileSync(join(dir, 'reports', 'task-a', 'notes.txt'), 'ignored')
    const scan = scanReportRecords(dir)
    assert.strictEqual(scan.records.length, 1)
    assert.strictEqual(scan.records[0].reportId, 'rep-ok')
    assert.deepStrictEqual(scan.skipped, ['reports/task-a/broken.md'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 43：buildMilestones 状态 / 完成度 / 自然排序；无 milestone 的任务不进时间轴', () => {
  const milestones = buildMilestones([
    { milestone: 'M10', status: 'todo' },
    { milestone: 'M1', status: 'done' },
    { milestone: 'M4', status: 'done' },
    { milestone: 'M1', status: 'todo' },
    { milestone: 'M2', status: 'doing' },
    { milestone: 'M3', status: 'todo' },
    { status: 'doing' },
  ])
  assert.deepStrictEqual(
    milestones.map((m) => m.name),
    ['M1', 'M2', 'M3', 'M4', 'M10'],
  )
  assert.deepStrictEqual(milestones[0], { name: 'M1', status: 'doing', total: 2, done: 1, percent: 50 })
  assert.deepStrictEqual(milestones[1], { name: 'M2', status: 'doing', total: 1, done: 0, percent: 0 })
  assert.deepStrictEqual(milestones[2], { name: 'M3', status: 'todo', total: 1, done: 0, percent: 0 })
  assert.deepStrictEqual(milestones[3], { name: 'M4', status: 'done', total: 1, done: 1, percent: 100 })
  assert.deepStrictEqual(milestones[4], { name: 'M10', status: 'todo', total: 1, done: 0, percent: 0 })
})

test('Step 43：computeBoard 只含活跃需求/任务明细，done 只计数；milestone 与 spec 详情正确', () => {
  const dir = makeProject()
  try {
    const reqStore = new RequirementStore(dir)
    writeRequirement(reqStore, { reqId: 'req-a', status: 'approved', updatedAt: '2026-12-27T03:00:00.000Z' })
    writeRequirement(reqStore, { reqId: 'req-b', status: 'proposed', updatedAt: '2026-12-27T04:00:00.000Z' })
    writeRequirement(reqStore, { reqId: 'req-c', status: 'rejected', updatedAt: '2026-12-27T02:00:00.000Z' })
    writeRequirement(reqStore, { reqId: 'req-done', status: 'done', updatedAt: '2026-12-27T05:00:00.000Z' })

    const taskStore = new TaskStore(dir)
    writeTask(taskStore, {
      taskId: 'task-1',
      status: 'todo',
      milestone: 'M1',
      updatedAt: '2026-12-27T04:00:00.000Z',
    })
    writeTask(taskStore, {
      taskId: 'task-2',
      status: 'done',
      milestone: 'M1',
      updatedAt: '2026-12-27T05:00:00.000Z',
    })
    writeTask(taskStore, {
      taskId: 'task-3',
      status: 'doing',
      milestone: 'M2',
      updatedAt: '2026-12-27T03:00:00.000Z',
    })
    writeTask(taskStore, {
      taskId: 'task-4',
      status: 'blocked',
      milestone: 'M2',
      updatedAt: '2026-12-27T02:00:00.000Z',
    })
    writeTask(taskStore, {
      taskId: 'task-6',
      status: 'done',
      milestone: undefined,
      updatedAt: '2026-12-27T05:00:00.000Z',
    })
    const specStore = new SpecStore(dir)
    writeSpec(specStore)
    const reportStore = new ReportStore(dir)
    reportStore.write({
      reportId: 'rep-1',
      taskId: 'task-1',
      reporter: 'rd',
      reporterSessionId: 's-rd',
      target: 'lead',
      conclusion: '第一版投影完成',
      createdAt: CREATED,
    })

    const board = computeBoard(dir)
    assert.deepStrictEqual(
      board.requirements.map((r) => r.reqId),
      ['req-b', 'req-a', 'req-c'],
      '只含未 done 的需求，按 updatedAt 倒序',
    )
    assert.ok(board.requirements.every((r) => r.status !== 'done'))
    assert.strictEqual('events' in board.requirements[0], false, '不带 events 历史')
    assert.deepStrictEqual(
      board.tasks.map((t) => t.taskId),
      ['task-1', 'task-3', 'task-4'],
      '只含未 done 的任务，按 updatedAt 倒序',
    )
    assert.deepStrictEqual(board.doneCount, { requirements: 1, tasks: 2 })
    assert.deepStrictEqual(board.milestones, [
      { name: 'M1', status: 'doing', total: 2, done: 1, percent: 50 },
      { name: 'M2', status: 'doing', total: 2, done: 0, percent: 0 },
    ])
    const task1 = board.tasks.find((t) => t.taskId === 'task-1')
    assert.strictEqual(task1.specStatus, 'submitted')
    assert.strictEqual(task1.specSummary, '先做投影，再做组件')
    assert.strictEqual(task1.reportCount, 1)
    assert.strictEqual(task1.acceptanceCriteria, '看板展示正确')
    assert.strictEqual(task1.reqId, 'req-1')
    assert.strictEqual(task1.currentAssignee, 'exec-a')
    assert.deepStrictEqual(task1.subdirs, ['packages/org-client'])
    assert.deepStrictEqual(board.reports, [
      {
        reportId: 'rep-1',
        taskId: 'task-1',
        reporter: 'rd',
        target: 'lead',
        conclusion: '第一版投影完成',
        createdAt: CREATED,
        path: 'reports/task-1/rep-1.md',
      },
    ])
    assert.deepStrictEqual(board.skipped, [])

    const all = computeProjections(dir).board
    assert.strictEqual(all.tasks.length, 3)
    assert.strictEqual(all.doneCount.tasks, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 43：最近汇报按 createdAt 倒序截 10 条；reportLimit 可注入', () => {
  const dir = makeProject()
  try {
    const store = new ReportStore(dir)
    for (let i = 0; i < 12; i++) {
      store.write({
        reportId: `rep-${String(i).padStart(2, '0')}`,
        taskId: 'task-1',
        reporter: 'rd',
        reporterSessionId: 's-rd',
        target: 'lead',
        conclusion: `第 ${i} 份`,
        createdAt: new Date(Date.UTC(2026, 11, 27, 0, i)).toISOString(),
      })
    }
    const board = computeBoard(dir)
    assert.strictEqual(RECENT_REPORT_LIMIT, 10)
    assert.strictEqual(board.reports.length, 10)
    assert.strictEqual(board.reports[0].reportId, 'rep-11')
    assert.strictEqual(board.reports[9].reportId, 'rep-02')
    const limited = computeBoard(dir, 3)
    assert.deepStrictEqual(
      limited.reports.map((r) => r.reportId),
      ['rep-11', 'rep-10', 'rep-09'],
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 43：computeBoard 汇总需求 / 任务 / spec / 汇报的 skipped（去重）', () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    writeTask(taskStore, { taskId: 'task-ok' })
    writeFileSync(join(dir, 'tasks', 'task-bad.md'), '没有 frontmatter')
    mkdirSync(join(dir, 'tasks', 'task-ok'), { recursive: true })
    writeFileSync(join(dir, 'tasks', 'task-ok', 'spec.md'), '没有 frontmatter')
    mkdirSync(join(dir, 'docs', 'requirements'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'requirements', 'req-bad.md'), '没有 frontmatter')
    mkdirSync(join(dir, 'reports', 'task-ok'), { recursive: true })
    writeFileSync(join(dir, 'reports', 'task-ok', 'rep-bad.md'), '没有 frontmatter')

    const board = computeBoard(dir)
    assert.strictEqual(board.tasks.length, 1, '合法任务仍被投影')
    assert.strictEqual(board.tasks[0].taskId, 'task-ok')
    assert.deepStrictEqual(
      [...board.skipped].sort(),
      [
        'docs/requirements/req-bad.md',
        'reports/task-ok/rep-bad.md',
        'tasks/task-bad.md',
        'tasks/task-ok/spec.md',
      ],
    )
    assert.strictEqual(new Set(board.skipped).size, board.skipped.length, 'skipped 去重')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
