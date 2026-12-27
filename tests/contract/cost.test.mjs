// cost 契约测试：成本报告为纯 token 计量（Step 49 已去掉工时估算），并标注非账单。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeCostReport } from '../../packages/org-core/dist/cost/index.js'
import { TaskStore } from '../../packages/org-core/dist/tasks/store.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-cost-'))
}

test('computeCostReport 返回纯 token 报告：无工时字段、含分组骨架并标注非账单', () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    store.write({
      taskId: 'task-1',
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
      status: 'doing',
      estimateMinutes: 90,
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
      events: [],
    })
    const report = computeCostReport(dir)
    assert.strictEqual(report.implemented, true)
    assert.strictEqual(report.totalTokens, 0)
    assert.strictEqual(report.tokenCost, 0)
    assert.deepStrictEqual(report.groups, { agent: [], model: [], task: [] })
    assert.strictEqual('estimatedMinutes' in report, false, '工时估算字段应已移除')
    assert.strictEqual('estimatedHours' in report, false)
    assert.strictEqual('estimatedTaskCount' in report, false)
    assert.match(report.note, /非账单/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
