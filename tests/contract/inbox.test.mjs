// 收件箱契约测试（Step 45–48）：InboxRow 明细字段 / 最近 10 条已终结 / 详情投影 / 回复 & 合并。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import {
  buildInboxDetail,
  computeInboxDetail,
  computeRequests,
  INBOX_RECENT_CLOSED_LIMIT,
} from '../../packages/org-core/dist/projections/index.js'

const CREATED = '2026-12-27T00:00:00.000Z'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-inbox-'))
}

function writeRequest(store, requestId, overrides = {}) {
  store.write({
    requestId,
    originSessionId: 'session-rd',
    originSlot: 'rd',
    summary: '请示 ' + requestId,
    options: ['是', '否'],
    reversible: true,
    blocking: false,
    createdAt: CREATED,
    status: 'pending',
    read: false,
    events: [{ type: 'request', at: CREATED, originSessionId: 'session-rd', originSlot: 'rd' }],
    ...overrides,
  })
}

test('Step 45：InboxRow 带 originSessionId 与 events 时间线', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const events = [
      { type: 'request', at: CREATED, originSessionId: 'session-rd-1', originSlot: 'rd' },
      { type: 'answer', at: '2026-12-27T01:00:00.000Z', answer: '允许', by: 'hrd' },
    ]
    writeRequest(store, 'req-e', { originSessionId: 'session-rd-1', status: 'answered', read: true, events })
    const inbox = computeRequests(dir, '2026-12-27T12:00:00.000Z')
    const row = inbox.rows.find((r) => r.requestId === 'req-e')
    assert.strictEqual(row.originSessionId, 'session-rd-1')
    assert.deepStrictEqual(row.events, events)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 45：recentClosed 只留最近 10 条已终结（倒序），不影响 pending / total', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    for (let i = 0; i < 12; i += 1) {
      writeRequest(store, `req-closed-${String(i).padStart(2, '0')}`, {
        status: i % 2 === 0 ? 'answered' : 'canceled',
        read: true,
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
        events: [],
      })
    }
    writeRequest(store, 'req-pending', { createdAt: '2026-12-27T00:00:00.000Z' })

    const inbox = computeRequests(dir, '2026-12-27T12:00:00.000Z')
    assert.strictEqual(INBOX_RECENT_CLOSED_LIMIT, 10)
    assert.strictEqual(inbox.recentClosed.length, 10)
    assert.deepStrictEqual(
      inbox.recentClosed.map((r) => r.requestId),
      ['req-closed-11', 'req-closed-10', 'req-closed-09', 'req-closed-08', 'req-closed-07', 'req-closed-06', 'req-closed-05', 'req-closed-04', 'req-closed-03', 'req-closed-02'],
    )
    assert.ok(inbox.recentClosed.every((r) => !r.pending))
    assert.strictEqual(inbox.rows.length, 13, 'rows / total 仍含全部单据（事实源不丢）')
    assert.strictEqual(inbox.total, 13)
    assert.strictEqual(inbox.pending, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 46：buildInboxDetail 给出 请求正文 + 时间线 + 同槽位线程；答复/取消原因可回读', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-rd-old', {
      originSlot: 'rd',
      status: 'answered',
      read: true,
      createdAt: '2026-12-27T01:00:00.000Z',
      events: [
        { type: 'request', at: '2026-12-27T01:00:00.000Z', originSessionId: 'session-rd', originSlot: 'rd' },
        { type: 'answer', at: '2026-12-27T01:05:00.000Z', answer: '按方案 A', by: 'hrd' },
      ],
    })
    writeRequest(store, 'req-rd-new', { originSlot: 'rd', createdAt: '2026-12-27T02:00:00.000Z' })
    writeRequest(store, 'req-pm-canceled', {
      originSlot: 'pm',
      status: 'canceled',
      read: true,
      createdAt: '2026-12-27T03:00:00.000Z',
      events: [
        { type: 'request', at: '2026-12-27T03:00:00.000Z', originSessionId: 'session-rd', originSlot: 'pm' },
        { type: 'cancel', at: '2026-12-27T03:05:00.000Z', reason: '已过期', by: 'hrd' },
      ],
    })
    const inbox = computeRequests(dir, '2026-12-27T12:00:00.000Z')

    const detail = buildInboxDetail(inbox, 'req-rd-new')
    assert.strictEqual(detail.request.requestId, 'req-rd-new')
    assert.strictEqual(detail.request.originSessionId, 'session-rd')
    assert.strictEqual(detail.request.events[0].type, 'request')
    assert.deepStrictEqual(detail.thread.map((r) => r.requestId), ['req-rd-old', 'req-rd-new'])
    assert.strictEqual(detail.answer, undefined)

    const answered = buildInboxDetail(inbox, 'req-rd-old')
    assert.strictEqual(answered.answer, '按方案 A')
    assert.strictEqual(answered.request.pending, false)

    const canceled = buildInboxDetail(inbox, 'req-pm-canceled')
    assert.strictEqual(canceled.cancelReason, '已过期')

    assert.strictEqual(computeInboxDetail(dir, 'req-rd-new', '2026-12-27T12:00:00.000Z').request.requestId, 'req-rd-new')
    assert.strictEqual(computeInboxDetail(dir, 'req-missing', '2026-12-27T12:00:00.000Z'), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
