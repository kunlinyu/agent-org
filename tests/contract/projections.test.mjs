// projections 契约测试：orgRequests（收件箱）/ orgBusiness（业务态）/ orgCost（成本）三个投影。
// 用真实 store 落临时目录造单据 → computeProjections 派生 → 改真相源后重算一致。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import { TaskStore, ReportStore, SpecStore } from '../../packages/org-core/dist/tasks/store.js'
import {
  computeProjections,
  computeRequests,
  computeBusiness,
  computeCost,
  isWaiting,
  buildCost,
} from '../../packages/org-core/dist/projections/index.js'

const NOW = '2026-12-07T00:05:00.000Z'
const CREATED = '2026-12-07T00:00:00.000Z'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-projections-'))
}

/** 写一条请示单（构造最小 RequestRecord）。 */
function writeRequest(store, overrides = {}) {
  const r = {
    requestId: 'req-1',
    originSessionId: 's-rd',
    originSlot: 'rd',
    summary: '是否采用 monorepo',
    options: ['是', '否'],
    reversible: true,
    blocking: false,
    createdAt: CREATED,
    status: 'pending',
    read: false,
    events: [],
    ...overrides,
  }
  store.write(r)
}

/** 写一张任务卡（构造最小 TaskRecord）。 */
function writeTask(store, overrides = {}) {
  const r = {
    taskId: 'task-1',
    type: 'dev',
    goal: '实现 X',
    acceptanceCriteria: '可运行',
    subdirs: [],
    dependencies: [],
    consensusRules: [],
    specSnippets: [],
    summary: '',
    assignees: [],
    creator: 'rd',
    status: 'todo',
    createdAt: CREATED,
    updatedAt: CREATED,
    events: [],
    ...overrides,
  }
  store.write(r)
}

test('空项目三个投影均为空', () => {
  const dir = makeProject()
  try {
    const p = computeProjections(dir, NOW)
    assert.deepStrictEqual(p.requests.rows, [])
    assert.strictEqual(p.requests.total, 0)
    assert.strictEqual(p.requests.pending, 0)
    assert.strictEqual(p.requests.unread, 0)
    assert.strictEqual(p.requests.oldestWaitMs, undefined)
    assert.strictEqual(p.business.taskCount, 0)
    assert.deepStrictEqual(p.business.statusCounts, {})
    assert.strictEqual(p.cost.totalTokens, 0)
    assert.deepStrictEqual(p.cost.groups, { agent: [], model: [], task: [] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pending 请示：pending=true、unread=true、waitMs=now-createdAt', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store)
    const inbox = computeRequests(dir, NOW)
    assert.strictEqual(inbox.total, 1)
    assert.strictEqual(inbox.pending, 1)
    assert.strictEqual(inbox.unread, 1)
    const row = inbox.rows[0]
    assert.strictEqual(row.pending, true)
    assert.strictEqual(row.waiting, false, '普通可逆非阻塞请示不应 waiting')
    assert.strictEqual(row.unread, true)
    assert.strictEqual(row.waitMs, 5 * 60 * 1000)
    assert.strictEqual(inbox.oldestWaitMs, 5 * 60 * 1000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('waiting 谓词：blocking 或不可逆 → waiting=true', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, { requestId: 'req-block', blocking: true })
    writeRequest(store, { requestId: 'req-irrev', reversible: false, blocking: false })
    const inbox = computeRequests(dir, NOW)
    assert.strictEqual(inbox.waiting, 2, 'blocking 与不可逆都算 waiting')
    assert.ok(inbox.rows.every((r) => r.waiting === true))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('answer 后：pending=false、unread 徽标只算 pending', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, { requestId: 'req-a' })
    writeRequest(store, { requestId: 'req-b', status: 'answered', read: true })
    const inbox = computeRequests(dir, NOW)
    assert.strictEqual(inbox.total, 2, '已终结的请示仍在文件里、计入 total')
    assert.strictEqual(inbox.pending, 1)
    assert.strictEqual(inbox.unread, 1, '徽标只算 pending 且未读')
    const answered = inbox.rows.find((r) => r.requestId === 'req-b')
    assert.strictEqual(answered.pending, false)
    assert.strictEqual(answered.waiting, false)
    assert.strictEqual(answered.unread, false, '已读的已终结请示 unread=false')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('业务态：任务状态分布 + spec 状态 + 汇报数', () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    const specStore = new SpecStore(dir)
    const reportStore = new ReportStore(dir)
    writeTask(taskStore, { taskId: 'task-1', status: 'doing', assignees: ['s-exec'] })
    writeTask(taskStore, { taskId: 'task-2', status: 'done' })
    specStore.write({
      taskId: 'task-1',
      author: 's-exec',
      authorSlot: 'exec-a',
      summary: '设计说明',
      status: 'approved',
      reviewer: 'rd',
      createdAt: CREATED,
      events: [],
    })
    reportStore.write({
      reportId: 'report-1',
      taskId: 'task-1',
      reporter: 'exec-a',
      reporterSessionId: 's-exec',
      target: 'rd',
      conclusion: '完成一半',
      createdAt: CREATED,
    })

    const b = computeBusiness(dir)
    assert.strictEqual(b.taskCount, 2)
    assert.deepStrictEqual(b.statusCounts, { doing: 1, done: 1 })
    const t1 = b.tasks.find((t) => t.taskId === 'task-1')
    assert.strictEqual(t1.specStatus, 'approved')
    assert.strictEqual(t1.reportCount, 1)
    assert.strictEqual(t1.currentAssignee, 's-exec')
    const t2 = b.tasks.find((t) => t.taskId === 'task-2')
    assert.strictEqual(t2.specStatus, undefined)
    assert.strictEqual(t2.reportCount, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('成本投影：文件派生空 token 投影，不再按工时估算', () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    writeTask(store, { taskId: 'task-1', estimateMinutes: 30 })
    writeTask(store, { taskId: 'task-2', estimateMinutes: 60 })
    writeTask(store, { taskId: 'task-3' }) // 无估算，不计入
    const c = computeCost(dir)
    assert.strictEqual(c.totalTokens, 0)
    assert.strictEqual(c.tokenCost, 0)
    assert.deepStrictEqual(c.groups, { agent: [], model: [], task: [] })
    assert.strictEqual('estimatedMinutes' in c, false, '成本投影不再含工时估算')
    assert.match(c.note, /非账单|空投影/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('改真相源后重算投影一致（D53）', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, { requestId: 'req-1' })
    assert.strictEqual(computeRequests(dir, NOW).pending, 1)

    // 真相源（文件）改为已答复 → 重算投影同步变化。
    store.write({
      requestId: 'req-1',
      originSessionId: 's-rd',
      originSlot: 'rd',
      summary: '是否采用 monorepo',
      options: ['是', '否'],
      reversible: true,
      blocking: false,
      createdAt: CREATED,
      status: 'answered',
      read: true,
      events: [],
    })
    const after = computeRequests(dir, NOW)
    assert.strictEqual(after.total, 1)
    assert.strictEqual(after.pending, 0)
    assert.strictEqual(after.unread, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('computeProjections 汇总三个投影', () => {
  const dir = makeProject()
  try {
    const taskStore = new TaskStore(dir)
    writeTask(taskStore, { taskId: 'task-1', estimateMinutes: 30 })
    const requestStore = new RequestStore(dir)
    writeRequest(requestStore)
    const p = computeProjections(dir, NOW)
    assert.strictEqual(p.requests.pending, 1)
    assert.strictEqual(p.business.taskCount, 1)
    assert.strictEqual(p.cost.totalTokens, 0)
    assert.strictEqual(p.cost.groups.agent.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('canceled 请示单（read=false）不再显示未读（unread 只对 pending）', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, { requestId: 'req-c', status: 'canceled', read: false })
    const inbox = computeRequests(dir, NOW)
    assert.strictEqual(inbox.total, 1)
    assert.strictEqual(inbox.pending, 0)
    assert.strictEqual(inbox.unread, 0)
    assert.strictEqual(inbox.rows[0].unread, false, '终态单据不存在「未读」概念')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('无法解析的单据进 skipped，且不影响其余投影', () => {
  const dir = makeProject()
  try {
    const requestStore = new RequestStore(dir)
    writeRequest(requestStore, { requestId: 'req-ok' })
    writeFileSync(join(dir, 'org/requests/req-bad.md'), '---\nfoo: [unclosed\n---\n\n正文')
    const taskStore = new TaskStore(dir)
    writeTask(taskStore, { taskId: 'task-ok' })
    writeFileSync(join(dir, 'tasks/task-bad.md'), '这不是 YAML frontmatter 文件\n')

    const p = computeProjections(dir, NOW)
    assert.strictEqual(p.requests.pending, 1, '合法请示仍被派生')
    assert.deepStrictEqual(p.requests.skipped, ['org/requests/req-bad.md'])
    assert.strictEqual(p.business.taskCount, 1, '合法任务卡仍被派生')
    assert.deepStrictEqual(p.business.skipped, ['tasks/task-bad.md'])
    assert.deepStrictEqual(p.cost.skipped, ['tasks/task-bad.md'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isWaiting 纯函数：blocking/不可逆/普通', () => {
  assert.strictEqual(isWaiting({ blocking: true, reversible: true }), true)
  assert.strictEqual(isWaiting({ blocking: false, reversible: false }), true)
  assert.strictEqual(isWaiting({ blocking: false, reversible: true }), false)
})

test('buildCost 纯函数：不再读取工时估算，返回空 token 投影', () => {
  const cost = buildCost([
    { taskId: 't1', estimateMinutes: 30 },
    { taskId: 't2', estimateMinutes: 60 },
    { taskId: 't3', estimateMinutes: '90' },
    { taskId: 't4' },
  ])
  assert.strictEqual(cost.totalTokens, 0)
  assert.strictEqual(cost.tokenCost, 0)
  assert.strictEqual('estimatedMinutes' in cost, false)
  assert.deepStrictEqual(cost.skipped, [])
})

test('waiting 谓词：花钱（cost>0）→ waiting=true', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, { requestId: 'req-cost', cost: 100 })
    const inbox = computeRequests(dir, NOW)
    assert.strictEqual(inbox.waiting, 1)
    assert.strictEqual(inbox.rows[0].waiting, true)
    assert.strictEqual(inbox.rows[0].cost, 100)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
