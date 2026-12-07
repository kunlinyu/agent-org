// cost 契约测试：org_cost_report 估算层（求和工时 + 非账单标注）。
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

test('computeCostReport 返回估算值并标注非账单', () => {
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
    assert.strictEqual(report.estimatedMinutes, 90)
    assert.strictEqual(report.estimatedHours, 1.5)
    assert.strictEqual(report.estimatedTaskCount, 1)
    assert.match(report.note, /非账单/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
