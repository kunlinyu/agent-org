// 收件箱契约测试（Step 45–48）：InboxRow 明细字段 / 最近 10 条已终结 / 详情投影 / 回复 & 合并。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import {
  buildInboxDetail,
  buildRequests,
  computeInboxDetail,
  computeRequests,
  INBOX_RECENT_CLOSED_LIMIT,
  normalizeEvents,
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
      [
        'req-closed-11',
        'req-closed-10',
        'req-closed-09',
        'req-closed-08',
        'req-closed-07',
        'req-closed-06',
        'req-closed-05',
        'req-closed-04',
        'req-closed-03',
        'req-closed-02',
      ],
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
    assert.deepStrictEqual(
      detail.thread.map((r) => r.requestId),
      ['req-rd-old', 'req-rd-new'],
    )
    assert.strictEqual(detail.answer, undefined)

    const answered = buildInboxDetail(inbox, 'req-rd-old')
    assert.strictEqual(answered.answer, '按方案 A')
    assert.strictEqual(answered.request.pending, false)

    const canceled = buildInboxDetail(inbox, 'req-pm-canceled')
    assert.strictEqual(canceled.cancelReason, '已过期')

    assert.strictEqual(
      computeInboxDetail(dir, 'req-rd-new', '2026-12-27T12:00:00.000Z').request.requestId,
      'req-rd-new',
    )
    assert.strictEqual(computeInboxDetail(dir, 'req-missing', '2026-12-27T12:00:00.000Z'), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 46：幂等——同一 requestId 重复派生结果一致；events 稳定去重升序；渲染稳定；与请示单一致', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const NOW = '2026-12-27T12:00:00.000Z'
    const reqEvt = {
      type: 'request',
      at: '2026-12-27T02:00:00.000Z',
      originSessionId: 'session-rd-idem',
      originSlot: 'rd',
    }
    const ansEvt = { type: 'answer', at: '2026-12-27T02:05:00.000Z', answer: '同意', by: 'hrd' }
    // 故意写入乱序 + 重复事件，验证派生时归一化。
    writeRequest(store, 'req-idem', {
      summary: '正文结论：是否按方案 B 推进',
      options: ['方案 A', '方案 B'],
      recommendation: '方案 B',
      originSessionId: 'session-rd-idem',
      events: [ansEvt, reqEvt, { ...ansEvt }, reqEvt],
    })
    writeRequest(store, 'req-idem-tie', { events: [] })

    const first = computeRequests(dir, NOW)
    const second = computeRequests(dir, NOW)
    assert.strictEqual(JSON.stringify(first), JSON.stringify(second), '同一 now 重复派生结果逐字段一致')
    assert.deepStrictEqual(
      first.rows.map((r) => r.requestId),
      ['req-idem', 'req-idem-tie'],
      '同 createdAt 按 requestId 稳定排序，不依赖目录遍历顺序',
    )

    const row = first.rows.find((r) => r.requestId === 'req-idem')
    assert.deepStrictEqual(row.events, [reqEvt, ansEvt], '重复事件只保留首次出现，且按 at 升序')
    assert.strictEqual(row.originSessionId, 'session-rd-idem')
    assert.strictEqual(row.summary, '正文结论：是否按方案 B 推进')
    assert.deepStrictEqual(row.options, ['方案 A', '方案 B'])
    assert.strictEqual(row.recommendation, '方案 B')

    const d1 = computeInboxDetail(dir, 'req-idem', NOW)
    const d2 = computeInboxDetail(dir, 'req-idem', NOW)
    assert.strictEqual(JSON.stringify(d1), JSON.stringify(d2), '渲染稳定：同输入多次输出字节级一致')
    assert.deepStrictEqual(
      d1.thread.map((r) => r.requestId),
      ['req-idem', 'req-idem-tie'],
    )
    assert.strictEqual(d1.answer, '同意')

    // 纯函数：倒序输入得到同一 rows 顺序；normalizeEvents 不改写入参。
    const reversed = buildRequests([...first.rows].reverse(), [])
    assert.deepStrictEqual(
      reversed.rows.map((r) => r.requestId),
      first.rows.map((r) => r.requestId),
    )
    const input = [ansEvt, reqEvt, ansEvt]
    const normalized = normalizeEvents(input)
    assert.deepStrictEqual(normalized, [reqEvt, ansEvt])
    assert.strictEqual(input.length, 3, 'normalizeEvents 不改写入参')
    // 边界：无 events 的请示重复派生仍是同一空时间线；不存在的 requestId 恒为 undefined。
    assert.deepStrictEqual(computeInboxDetail(dir, 'req-idem-tie', NOW).request.events, [])
    assert.strictEqual(computeInboxDetail(dir, 'req-idem-tie', NOW).request.events.length, 0)
    assert.strictEqual(computeInboxDetail(dir, 'req-missing', NOW), undefined)
    assert.strictEqual(computeInboxDetail(dir, 'req-missing', NOW), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-004/005：InboxRow 透传 detail 与 responsibleSlot；旧单回退 originSlot', () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-detail', {
      detail: '完整背景与方案\n第二段',
      originSlot: 'hrd',
      originSessionId: 'session-hrd',
      responsibleSlot: 'pm',
      form: 'complex',
    })
    writeRequest(store, 'req-legacy', {})
    const inbox = computeRequests(dir, '2026-12-27T12:00:00.000Z')
    const withDetail = inbox.rows.find((r) => r.requestId === 'req-detail')
    assert.strictEqual(withDetail.detail, '完整背景与方案\n第二段')
    assert.strictEqual(withDetail.responsibleSlot, 'pm')
    assert.strictEqual(withDetail.form, 'complex', '透传 form（AO-009）')
    const legacy = inbox.rows.find((r) => r.requestId === 'req-legacy')
    assert.strictEqual(legacy.responsibleSlot, 'rd', '旧单无 responsibleSlot → 取 originSlot')
    assert.strictEqual(legacy.form, 'simple', '旧单无 form → 按 simple')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
