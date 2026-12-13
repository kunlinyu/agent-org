// requirements 契约测试：需求单落盘、prd 创建/定优先级、root 放行/驳回、状态机流转。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequirementStore } from '../../packages/org-core/dist/requirements/store.js'
import { createRequirement, reviewRequirement } from '../../packages/org-core/dist/requirements/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-req-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-prd',
    callerIsRoot: false,
    callerSlot: 'prd',
    now: () => new Date('2026-12-10T02:00:00.000Z').toISOString(),
    ...overrides,
  }
}

test('prd 创建需求单写 docs/requirements/<reqId>.md（proposed + created 事件）', async () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    const prd = makeCtx({ cwd: dir })
    const r = await createRequirement(prd, store, {
      reqId: 'req-1',
      title: '支持多项目',
      priority: 'P0',
      acceptanceCriteria: '能切换项目',
    })
    assert.strictEqual(r.ok, true)
    const rec = store.read('req-1')
    assert.ok(rec)
    assert.strictEqual(rec.status, 'proposed')
    assert.strictEqual(rec.creator, 'prd')
    assert.strictEqual(rec.priority, 'P0')
    assert.strictEqual(rec.acceptanceCriteria, '能切换项目')
    assert.strictEqual(rec.events.length, 1)
    assert.strictEqual(rec.events[0].type, 'created')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('非 prd（rd）创建需求单被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    const rd = makeCtx({ cwd: dir, callerId: 'session-rd', callerSlot: 'rd' })
    const r = await createRequirement(rd, store, { reqId: 'req-2', title: 'x', priority: 'P1' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限产品经理/)
    assert.strictEqual(store.exists('req-2'), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重复 reqId 被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    const prd = makeCtx({ cwd: dir })
    await createRequirement(prd, store, { reqId: 'req-3', title: 'x', priority: 'P1' })
    const r = await createRequirement(prd, store, { reqId: 'req-3', title: 'y', priority: 'P2' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /已存在/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('root 放行 proposed→approved，驳回 proposed→rejected', async () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    const prd = makeCtx({ cwd: dir })
    const root = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })

    await createRequirement(prd, store, { reqId: 'req-4', title: 'x', priority: 'P1' })
    const a = await reviewRequirement(root, store, { reqId: 'req-4', approve: true, note: 'ok' })
    assert.strictEqual(a.ok, true)
    let rec = store.read('req-4')
    assert.strictEqual(rec.status, 'approved')
    assert.strictEqual(rec.events[1].type, 'approved')
    assert.strictEqual(rec.events[1].note, 'ok')

    await createRequirement(prd, store, { reqId: 'req-5', title: 'y', priority: 'P2' })
    const b = await reviewRequirement(root, store, { reqId: 'req-5', approve: false, note: '打回' })
    assert.strictEqual(b.ok, true)
    rec = store.read('req-5')
    assert.strictEqual(rec.status, 'rejected')
    assert.strictEqual(rec.events[1].type, 'rejected')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('非 root 评审被拒；已终态再评审被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequirementStore(dir)
    const prd = makeCtx({ cwd: dir })
    const root = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })

    await createRequirement(prd, store, { reqId: 'req-6', title: 'x', priority: 'P1' })
    const denied = await reviewRequirement(prd, store, { reqId: 'req-6', approve: true })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /仅限老板/)

    await reviewRequirement(root, store, { reqId: 'req-6', approve: true })
    const again = await reviewRequirement(root, store, { reqId: 'req-6', approve: false })
    assert.strictEqual(again.ok, false)
    assert.match(again.error, /无法评审/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
