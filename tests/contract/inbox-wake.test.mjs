// 收件箱回答回流唤醒契约测试（task-inbox-wake）：org_answer 落盘后经 subagents.sendMessage 唤醒 originSessionId。
// 关注点：首答恰好唤醒 1 次且目标=originSessionId；重复回答幂等（不重复落盘 / 不重复唤醒）；canceled / 不存在不唤醒；投递失败不阻断答复。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import { formatWakeMessage, wakeOriginSession } from '../../packages/org-core/dist/requests/index.js'
import { createOrgPanelHandler } from '../../packages/org-core/dist/panel/channel.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'

const CREATED = '2026-12-27T00:00:00.000Z'
const SIGNAL = new AbortController().signal
const OWNER = { principal: { kind: 'owner' } }

function writeRequest(store, requestId, overrides = {}) {
  store.write({
    requestId,
    originSessionId: 'session-origin-1',
    originSlot: 'rd',
    summary: '请示 ' + requestId,
    options: ['方案 A', '方案 B'],
    reversible: true,
    blocking: false,
    createdAt: CREATED,
    status: 'pending',
    read: false,
    events: [{ type: 'request', at: CREATED, originSessionId: 'session-origin-1', originSlot: 'rd' }],
    ...overrides,
  })
}

function makeRig(cwd, options = {}) {
  mkdirSync(join(cwd, 'org'), { recursive: true })
  writeFileSync(join(cwd, 'org', 'layout.yml'), JSON.stringify(DEFAULT_LAYOUT))
  const sent = []
  let attempts = 0
  const rootAgent = { id: 'root-w' }
  const sessions = new Map([['root-w', { header: { cwd } }]])
  const subagent = {
    rootOf: (a) => a,
    sendMessage: async (sender, targetId, content) => {
      attempts += 1
      if (options.failWake) throw new Error('wake channel down')
      sent.push({ sender, targetId, text: content[0].text })
      return 'msg-1'
    },
    startActivation: async () => {
      throw new Error('not used')
    },
    listDescendants: async () => options.descendants ?? [],
  }
  const adapters = {
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => (id === 'root-w' ? rootAgent : undefined) },
    subagent,
  }
  return { adapters, rootAgent, sent, attempts: () => attempts }
}

test('wake：首答落盘 1 条 answer 事件并经 sendMessage 唤醒 originSessionId 恰好 1 次；重复回答 already 不重复落盘/不重复唤醒', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-wake-'))
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-w', { originSessionId: 'session-origin-1' })
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)

    const first = await handler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-w', answer: '同意方案 A' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(first.ok, true)
    assert.strictEqual(first.value.ok, true)
    assert.strictEqual(first.value.status, 'answered')
    assert.strictEqual(first.value.already, undefined)

    const rec = store.read('req-w')
    assert.strictEqual(rec.status, 'answered')
    assert.strictEqual(rec.read, true)
    assert.strictEqual(rec.events.length, 2, '只追加 1 条 answer 事件')
    assert.strictEqual(rec.events[1].type, 'answer')
    assert.strictEqual(rec.events[1].answer, '同意方案 A')
    assert.strictEqual(rec.events[1].by, '老板', '面板老板答复应署名为老板')
    assert.strictEqual(rec.events[1].actorKind, 'boss')

    assert.strictEqual(rig.sent.length, 1, '首答唤醒恰好 1 次')
    assert.strictEqual(rig.sent[0].targetId, 'session-origin-1', '唤醒目标 = originSessionId')
    assert.strictEqual(rig.sent[0].sender, rig.rootAgent, '发送者为活的 root agent')
    assert.strictEqual(
      rig.sent[0].text,
      formatWakeMessage({ requestId: 'req-w', summary: '请示 req-w', answer: '同意方案 A' }),
    )
    assert.ok(rig.sent[0].text.includes('同意方案 A'))

    const snapshot = JSON.stringify(store.read('req-w'))
    // 重复回答（即使换了文本）→ already，不追加事件、不重复唤醒。
    const again = await handler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-w', answer: '改成方案 B' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(again.ok, true)
    assert.strictEqual(again.value.ok, true)
    assert.strictEqual(again.value.already, true)
    assert.strictEqual(again.value.status, 'answered')
    assert.strictEqual(JSON.stringify(store.read('req-w')), snapshot, '重复回答不改写单据')
    assert.strictEqual(rig.sent.length, 1, '重复回答不重复唤醒')
    assert.strictEqual(rig.attempts(), 1, '重复回答不再次调用 sendMessage')

    // 再答一次结果一致（幂等）。
    const third = await handler('answer', { sessionId: 'root-w', requestId: 'req-w', answer: '' }, SIGNAL, OWNER)
    assert.deepStrictEqual(third.value, again.value)
    assert.strictEqual(rig.attempts(), 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('wake：canceled / 不存在的 requestId 不唤醒；投递失败不阻断已落盘的答复', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-wake-edge-'))
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-canceled', {
      status: 'canceled',
      read: true,
      events: [
        { type: 'request', at: CREATED, originSessionId: 'session-origin-1', originSlot: 'rd' },
        { type: 'cancel', at: '2026-12-27T00:05:00.000Z', reason: '已过期', by: 'hrd' },
      ],
    })
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)

    const canceled = await handler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-canceled', answer: '迟到的回答' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(canceled.ok, true)
    assert.strictEqual(canceled.value.already, true)
    assert.strictEqual(canceled.value.status, 'canceled')
    assert.strictEqual(store.read('req-canceled').status, 'canceled', '终态单据不被改写')
    assert.strictEqual(store.read('req-canceled').events.length, 2)
    assert.strictEqual(rig.attempts(), 0, 'canceled 不唤醒')

    const missing = await handler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-missing', answer: '随便' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(missing.ok, true)
    assert.strictEqual(missing.value.ok, false)
    assert.match(missing.value.error, /不存在/)
    assert.strictEqual(rig.attempts(), 0, '不存在不唤醒')

    // 投递失败（best-effort）：答复仍成功落盘，不回滚。
    writeRequest(store, 'req-fail', { originSessionId: 'session-origin-2' })
    const failing = makeRig(dir, { failWake: true })
    const failingHandler = createOrgPanelHandler(failing.adapters)
    const r = await failingHandler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-fail', answer: '照常答复' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.ok, true)
    assert.strictEqual(r.value.status, 'answered')
    assert.strictEqual(failing.attempts(), 1, '尝试唤醒 1 次')
    const rec = store.read('req-fail')
    assert.strictEqual(rec.status, 'answered')
    assert.strictEqual(rec.events.length, 2)
    assert.strictEqual(rec.events[1].answer, '照常答复')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-005：代发请示答复唤醒 responsibleSlot 的当前会话，而不是 origin', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-wake-responsible-'))
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-resp', {
      originSessionId: 'session-hrd-old',
      originSlot: 'hrd',
      responsibleSlot: 'pm',
    })
    const rig = makeRig(dir, {
      descendants: [{ id: 'session-pm-current', path: 'pm', parentId: 'root-w', depth: 1 }],
    })
    const handler = createOrgPanelHandler(rig.adapters)
    const r = await handler(
      'answer',
      { sessionId: 'root-w', requestId: 'req-resp', answer: '批准' },
      SIGNAL,
      OWNER,
    )
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.ok, true)
    assert.strictEqual(rig.sent.length, 1)
    assert.strictEqual(rig.sent[0].targetId, 'session-pm-current', '唤醒责任槽位 pm 的当前会话')
    assert.notStrictEqual(rig.sent[0].targetId, 'session-hrd-old', '不唤醒 origin')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('wake：wakeOriginSession / formatWakeMessage 带类型导出，空目标返回 false 且不调用 sendMessage', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-wake-unit-'))
  try {
    const rig = makeRig(dir)
    const input = { requestId: 'req-u', summary: '请示 req-u', answer: '知道了' }
    const text = formatWakeMessage(input)
    assert.strictEqual(formatWakeMessage(input), text, '文案生成是纯函数，重复调用一致')
    assert.ok(text.includes('req-u') && text.includes('知道了'))

    const ok = await wakeOriginSession(rig.adapters, {
      sender: rig.rootAgent,
      originSessionId: 'session-origin-9',
      ...input,
    })
    assert.strictEqual(ok, true)
    assert.strictEqual(rig.sent.length, 1)
    assert.strictEqual(rig.sent[0].targetId, 'session-origin-9')

    const skipped = await wakeOriginSession(rig.adapters, {
      sender: rig.rootAgent,
      originSessionId: '',
      ...input,
    })
    assert.strictEqual(skipped, false)
    assert.strictEqual(rig.attempts(), 1, '空目标直接返回 false，不调用 sendMessage')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
