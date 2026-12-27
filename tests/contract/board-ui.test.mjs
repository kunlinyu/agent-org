// 看板组件契约测试（Step 44）：不启浏览器，用最小假 React 把 60-board.js 的组件树渲染成文本。
// 覆盖：排序辅助 / 三层渲染 + done 只显示数量 / 展开详情 / 空态 / 筛选排序状态。
import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(
  new URL('../../packages/org-client/src/client/60-board.js', import.meta.url),
  'utf8',
)

/** hookOverrides 按 BoardTab 的 useState 调用次序覆盖初值（0–7 筛选与排序，8 展开需求，9 展开任务）。 */
function loadBoardUi(hookOverrides = {}) {
  let hookIndex = 0
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (initial) => {
      const i = hookIndex++
      const value = Object.prototype.hasOwnProperty.call(hookOverrides, i)
        ? hookOverrides[i]
        : typeof initial === 'function' ? initial() : initial
      return [value, () => {}]
    },
  }
  const h = React.createElement
  return new Function('h', 'React',
    SOURCE + '\nreturn { BoardTab, BoardMilestones, BoardRequirementRow, BoardTaskRow, boardSortTasks, boardSortRequirements, boardTime };',
  )(h, React)
}

function textOf(node) {
  if (node == null || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') {
    if (typeof node.type === 'function') return textOf(node.type(node.props))
    if (node.type === 'style') return ''
    return textOf(node.children)
  }
  return ''
}

function makeTask(overrides = {}) {
  return {
    taskId: 'task-1',
    type: 'dev',
    goal: '实现看板',
    summary: '任务摘要',
    acceptanceCriteria: '任务验收标准',
    status: 'doing',
    creator: 'rd',
    assignees: ['exec-a'],
    currentAssignee: 'exec-a',
    priority: 'P1',
    milestone: 'M1',
    estimateMinutes: 120,
    reportCount: 1,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    subdirs: ['packages/org-client'],
    dependencies: [],
    ...overrides,
  }
}

function sampleBoard() {
  return {
    requirements: [{
      reqId: 'req-2',
      title: '客户端面板驾驶舱',
      description: '老板一眼看清状态',
      priority: 'P1',
      acceptanceCriteria: '面板展示正确',
      status: 'approved',
      creator: 'prd',
      createdAt: '2026-12-27T00:00:00.000Z',
      updatedAt: '2026-12-27T00:00:00.000Z',
    }],
    tasks: [makeTask({
      specStatus: 'submitted',
      specSummary: 'spec 简短说明',
      specReviewNote: '再补测试',
      reqId: 'req-2',
      dependencies: ['task-0'],
    })],
    milestones: [{ name: 'M1', status: 'doing', total: 2, done: 1, percent: 50 }],
    reports: [{
      reportId: 'rep-1',
      taskId: 'task-1',
      reporter: 'rd',
      target: 'lead',
      conclusion: '第一版投影完成',
      createdAt: '2026-12-27T00:00:00.000Z',
      path: 'reports/task-1/rep-1.md',
    }],
    doneCount: { requirements: 1, tasks: 2 },
    skipped: ['tasks/bad/task.md'],
  }
}

test('Step 44：看板排序辅助——更新时间 / 工时 / 优先级', () => {
  const ui = loadBoardUi()
  const tasks = [
    makeTask({ taskId: 'a', updatedAt: '2026-12-27T01:00:00.000Z', estimateMinutes: 30, priority: 'P2' }),
    makeTask({ taskId: 'b', updatedAt: '2026-12-27T03:00:00.000Z', estimateMinutes: 120, priority: 'P0' }),
    makeTask({ taskId: 'c', updatedAt: '2026-12-27T02:00:00.000Z', estimateMinutes: undefined, priority: undefined }),
  ]
  assert.deepStrictEqual(ui.boardSortTasks(tasks, 'updated').map((t) => t.taskId), ['b', 'c', 'a'])
  assert.deepStrictEqual(ui.boardSortTasks(tasks, 'estimate').map((t) => t.taskId), ['b', 'a', 'c'])
  assert.deepStrictEqual(ui.boardSortTasks(tasks, 'priority').map((t) => t.taskId), ['b', 'a', 'c'])

  const reqs = [
    { reqId: 'r1', updatedAt: '2026-12-27T01:00:00.000Z', priority: 'P2' },
    { reqId: 'r2', updatedAt: '2026-12-27T03:00:00.000Z', priority: 'P1' },
    { reqId: 'r3', updatedAt: '2026-12-27T02:00:00.000Z', priority: 'P0' },
  ]
  assert.deepStrictEqual(ui.boardSortRequirements(reqs, 'updated').map((r) => r.reqId), ['r2', 'r3', 'r1'])
  assert.deepStrictEqual(ui.boardSortRequirements(reqs, 'priority').map((r) => r.reqId), ['r3', 'r2', 'r1'])
})

test('Step 44：BoardTab 渲染三层看板、skipped 告警、done 只显示数量', () => {
  const out = textOf(loadBoardUi().BoardTab({ board: sampleBoard() }))
  for (const need of [
    '① 整体节奏', 'M1', '50%',
    '② 当前工作', 'req-2', '客户端面板驾驶舱', 'task-1', '实现看板', '报告 1', 'spec submitted',
    '③ 最近动态', '第一版投影完成', 'reports/task-1/rep-1.md',
    '已完成 1 项（明细不入看板）', '已完成 2 项（明细不入看板）',
    'skipped 告警', 'tasks/bad/task.md',
  ]) {
    assert.ok(out.includes(need), '渲染结果缺少：' + need)
  }
})

test('Step 44：点击展开详情（hook 状态）——需求描述 / 验收标准；任务 spec / 汇报 / 验收标准', () => {
  const out = textOf(loadBoardUi({ 8: 'req-2', 9: 'task-1' }).BoardTab({ board: sampleBoard() }))
  for (const need of [
    '老板一眼看清状态', '面板展示正确', '任务摘要', '任务验收标准',
    'Spec：', 'submitted', 'spec 简短说明', '再补测试',
    '最近汇报：', '第一版投影完成', '需求：', 'req-2', '依赖：', 'task-0', '优先级 P1',
  ]) {
    assert.ok(out.includes(need), '展开详情缺少：' + need)
  }
})

test('Step 44：空项目与投影缺失态', () => {
  assert.ok(textOf(loadBoardUi().BoardTab({ board: null })).includes('等待看板投影'))
  const empty = textOf(loadBoardUi().BoardTab({
    board: { requirements: [], tasks: [], milestones: [], reports: [], doneCount: { requirements: 0, tasks: 0 }, skipped: [] },
  }))
  for (const need of ['暂无需求 / 任务', '暂无 milestone', '暂无汇报', '已完成需求 0 项 · 已完成任务 0 项（明细不入看板）']) {
    assert.ok(empty.includes(need), '空态缺少：' + need)
  }
})

test('Step 44：筛选与排序状态生效（状态/优先级/执行者/milestone + 工时排序）', () => {
  const board = sampleBoard()
  board.tasks = [
    makeTask({ taskId: 'task-alpha', status: 'doing', priority: 'P1', currentAssignee: 'exec-a', milestone: 'M1', estimateMinutes: 30, updatedAt: '2026-12-27T02:00:00.000Z' }),
    makeTask({ taskId: 'task-beta', status: 'todo', priority: 'P0', currentAssignee: 'exec-b', milestone: 'M2', estimateMinutes: 120, updatedAt: '2026-12-27T01:00:00.000Z' }),
    makeTask({ taskId: 'task-gamma', status: 'doing', priority: 'P0', currentAssignee: 'exec-b', milestone: 'M1', estimateMinutes: 60, updatedAt: '2026-12-27T03:00:00.000Z' }),
  ]
  const filtered = textOf(loadBoardUi({ 3: 'doing', 4: 'P0', 5: 'exec-b', 6: 'M1' }).BoardTab({ board }))
  assert.ok(filtered.includes('task-gamma'))
  assert.ok(!filtered.includes('task-alpha'))
  assert.ok(!filtered.includes('task-beta'))

  const sorted = textOf(loadBoardUi({ 7: 'estimate' }).BoardTab({ board }))
  const order = ['task-beta', 'task-gamma', 'task-alpha'].map((id) => sorted.indexOf(id))
  assert.ok(order.every((n) => n >= 0) && order[0] < order[1] && order[1] < order[2], '工时排序应为高→低')
})
