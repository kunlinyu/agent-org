// 看板契约测试（Step 41–43）：需求扫描 / 报告扫描 / 看板投影。
// 用真实 store 落临时目录造单据 → 扫描/投影 → 改真相源后重算一致。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequirementStore } from '../../packages/org-core/dist/requirements/store.js'
import { ReportStore } from '../../packages/org-core/dist/tasks/store.js'
import {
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
