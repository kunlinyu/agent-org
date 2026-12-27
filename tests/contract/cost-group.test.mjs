// Step 49 契约测试：纯 token 成本投影 + agent/model/task 三种分组 + 余额 + 面板出口。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCostGroups, computeCostProjection, resolveTaskForUsage } from '../../packages/org-core/dist/cost/index.js'
import { buildPanelView } from '../../packages/org-core/dist/panel/view.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'
import { TaskStore } from '../../packages/org-core/dist/tasks/store.js'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'org-cost-group-'))
  mkdirSync(join(root, 'org'), { recursive: true })
  mkdirSync(join(root, 'team-repo'), { recursive: true })
  writeFileSync(join(root, 'org', 'tools.yml'), 'teamRepo: ./team-repo\n', 'utf8')
  writeFileSync(
    join(root, 'team-repo', 'prices.yml'),
    [
      'budget: 10',
      'currency: CNY',
      'prices:',
      '  deepseek-v4-pro:',
      '    input: 0.55',
      '    output: 2.19',
      '  deepseek-flash:',
      '    input: 0.1',
      '    output: 0.4',
      '',
    ].join('\n'),
    'utf8',
  )
  writeFileSync(join(root, 'org', 'layout.yml'), JSON.stringify(DEFAULT_LAYOUT))
  return root
}

function writeTask(store, taskId, assignees, updatedAt = '2026-12-27T01:00:00.000Z') {
  store.write({
    taskId,
    type: 'dev',
    goal: taskId,
    acceptanceCriteria: 'y',
    subdirs: [],
    dependencies: [],
    consensusRules: [],
    specSnippets: [],
    summary: '',
    assignees,
    creator: 'rd',
    status: 'doing',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt,
    events: [],
  })
}

function usage(sessionId, slotId, model, inputTokens, outputTokens) {
  return { sessionId, slotId, model, inputTokens, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 }
}

const USAGES = [
  usage('s-rd', 'rd', 'deepseek-v4-pro', 1_000_000, 1_000_000),       // 2.0M, ¥2.74
  usage('s-arch', 'arch', 'deepseek-v4-pro', 2_000_000, 0),           // 2.0M, ¥1.10
  usage('s-exec', 'exec-a', 'deepseek-flash', 500_000, 500_000),      // 1.0M, ¥0.25
  usage('s-ghost', 'exec-ghost', 'deepseek-flash', 250_000, 250_000), // 0.5M, ¥0.125
]

const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0)

test('Step 49：computeCostProjection 纯 token + agent/model/task 全量分组 + 余额守恒', () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    writeTask(store, 'task-rd', ['s-rd'])
    writeTask(store, 'task-arch', ['s-arch'])
    writeTask(store, 'task-exec', ['s-exec'])
    const c = computeCostProjection(dir, USAGES)
    assert.strictEqual(c.totalTokens, 5_500_000)
    assert.strictEqual(c.tokenCost, 4.22)
    assert.strictEqual(c.budget, 10)
    assert.strictEqual(c.balance, 5.78)
    assert.match(c.note, /非账单/)
    assert.strictEqual('estimatedMinutes' in c, false)

    // 三种维度都与总量守恒，排序为 totalTokens 降序。
    for (const rows of [c.groups.agent, c.groups.model, c.groups.task]) {
      assert.strictEqual(sum(rows, 'totalTokens'), c.totalTokens)
      for (let i = 1; i < rows.length; i++) {
        assert.ok(rows[i - 1].totalTokens >= rows[i].totalTokens, '同量按 key 稳定排序在下一步断言')
      }
    }
    assert.strictEqual(c.groups.agent.find((r) => r.key === 'rd')?.model, 'deepseek-v4-pro')
    assert.strictEqual(c.groups.model.find((r) => r.key === 'deepseek-v4-pro')?.totalTokens, 4_000_000)
    assert.strictEqual(c.groups.model.find((r) => r.key === 'deepseek-flash')?.totalTokens, 1_500_000)
    assert.strictEqual(c.groups.task.find((r) => r.key === 'task-rd')?.totalTokens, 2_000_000)
    assert.strictEqual(c.groups.task.find((r) => r.key === '未归类')?.totalTokens, 500_000)
    assert.deepStrictEqual(c.groups.agent.slice(0, 2).map((r) => r.key), ['arch', 'rd'], '同 token 量按 key 升序')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 49：空 usage → 全零但结构完整；buildCostGroups 的 agent 行带模型/缓存桶', () => {
  const emptyDir = makeProject()
  try {
    const c = computeCostProjection(emptyDir, [])
    assert.strictEqual(c.totalTokens, 0)
    assert.deepStrictEqual(c.groups, { agent: [], model: [], task: [] })
  } finally {
    rmSync(emptyDir, { recursive: true, force: true })
  }
  const dir = makeProject()
  try {
    const record = { taskId: 't1', assignees: ['rd'] }
    const rows = buildCostGroups([record], [
      { ...usage('s-1', 'rd', 'deepseek-v4-pro', 10, 20), cacheReadTokens: 30, cacheWriteTokens: 40 },
    ], { prices: { 'deepseek-v4-pro': { input: 0.55, output: 2.19 } } })
    assert.deepStrictEqual(rows.agent[0].key, 'rd')
    assert.strictEqual(rows.agent[0].model, 'deepseek-v4-pro')
    assert.strictEqual(rows.agent[0].totalTokens, 100)
    assert.strictEqual(rows.agent[0].cacheReadTokens, 30)
    assert.strictEqual(rows.agent[0].cacheWriteTokens, 40)
    assert.deepStrictEqual(rows.task[0].key, 't1')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 49：resolveTaskForUsage—当前执行者 sessionId 优先，再历史 assignee，最后槽位名；同级取最新', () => {
  const records = [
    { taskId: 't-any-session', assignees: ['s-rd', 'other'], updatedAt: '2026-12-27T09:00:00.000Z' },
    { taskId: 't-current-session', assignees: ['boss', 's-rd'], updatedAt: '2026-12-27T04:00:00.000Z' },
    { taskId: 't-current-session-newer', assignees: ['s-rd'], updatedAt: '2026-12-27T05:00:00.000Z' },
    { taskId: 't-any-slot', assignees: ['rd', 'z'], updatedAt: '2026-12-27T08:00:00.000Z' },
    { taskId: 't-current-slot', assignees: ['old', 'rd'], updatedAt: '2026-12-27T02:00:00.000Z' },
  ]
  const u = (sessionId, slotId) => ({ sessionId, slotId, model: 'm', inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
  assert.strictEqual(resolveTaskForUsage(records, u('s-rd', 'rd'))?.taskId, 't-current-session-newer')
  assert.strictEqual(resolveTaskForUsage(records, u('nobody', 'rd'))?.taskId, 't-current-slot')
  assert.strictEqual(resolveTaskForUsage(records, u('nobody', 'nope')), undefined)
})

test('Step 49：PanelView.cost 从 tokenMeter 采集 usage，对账同口径并带三种分组', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    writeTask(store, 'task-rd', ['s-rd'])
    writeTask(store, 'task-arch', ['s-arch'])
    const buckets = {
      's-rd': { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0 },
      's-arch': { inputTokens: 2_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    }
    const adapters = {
      subagent: {
        listDescendants: async () => [
          { id: 's-rd', path: 'rd' },
          { id: 's-arch', path: 'arch' },
        ],
      },
      sessions: { get: (id) => (buckets[id] ? { id } : undefined) },
      tokenMeter: { usageOf: (session) => buckets[session.id] },
    }
    const view = await buildPanelView(adapters, { id: 'root-x' }, dir, false)
    assert.ok(view.cost)
    assert.strictEqual(view.cost.totalTokens, 4_000_000)
    assert.strictEqual(view.cost.tokenCost, 3.84)
    assert.strictEqual(view.cost.balance, 6.16)
    assert.deepStrictEqual(view.cost.groups.model.map((r) => r.key), ['deepseek-v4-pro'])
    assert.deepStrictEqual(view.cost.groups.agent.map((r) => r.key), ['arch', 'rd'])
    assert.strictEqual(view.ready, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
