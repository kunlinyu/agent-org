// 收件箱动作契约测试（Step 48）：答复 / 深谈 / 合并 经同一 connection.rpc 通道，
// 复用现有 requests / discussion 服务，动作成功后提交并通知发起会话。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import { InboxMergeStore } from '../../packages/org-core/dist/requests/inbox-merge.js'
import { createOrgPanelHandler } from '../../packages/org-core/dist/panel/channel.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'

const CREATED = '2026-12-27T00:00:00.000Z'
const SIGNAL = new AbortController().signal
const OWNER = { principal: { kind: 'owner' } }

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

function makeRig(cwd) {
  mkdirSync(join(cwd, 'org'), { recursive: true })
  writeFileSync(join(cwd, 'org', 'layout.yml'), JSON.stringify(DEFAULT_LAYOUT))
  const sent = []
  const spawned = []
  const rootAgent = { id: 'root-x' }
  const sessions = new Map([['root-x', { header: { cwd } }]])
  const adapters = {
    sent,
    spawned,
    sessions: { get: (id) => sessions.get(id) },
    agents: { get: (id) => id === 'root-x' ? rootAgent : undefined },
    subagent: {
      rootOf: (a) => a,
      sendMessage: async (sender, targetId, content) => {
        sent.push({ sender, targetId, text: content[0].text })
        return 'ok'
      },
      startActivation: async (spec) => {
        spawned.push(spec)
        return { childId: 'advisor-x', name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
      },
      listDescendants: async () => [],
    },
  }
  return { adapters, sent, spawned }
}

test('Step 48：answer 经 RPC 答复——落盘 answer 事件、通知 originSession、重复回答幂等', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-answer-'))
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-a', { originSessionId: 'session-origin' })
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)

    const r = await handler('answer', { sessionId: 'root-x', requestId: 'req-a', answer: '同意' }, SIGNAL, OWNER)
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.ok, true)
    assert.strictEqual(r.value.status, 'answered')
    const rec = store.read('req-a')
    assert.strictEqual(rec.status, 'answered')
    assert.strictEqual(rec.read, true)
    assert.strictEqual(rec.events.length, 2)
    assert.strictEqual(rec.events[1].type, 'answer')
    assert.strictEqual(rec.events[1].answer, '同意')
    assert.strictEqual(rec.events[1].by, '老板', '面板老板答复应署名为老板，不是 HRD')
    assert.strictEqual(rec.events[1].actorKind, 'boss', '面板答复带机器可读的 boss 标记')
    assert.strictEqual(rig.sent.length, 1)
    assert.strictEqual(rig.sent[0].targetId, 'session-origin')
    assert.ok(rig.sent[0].text.includes('同意'))

    const again = await handler('answer', { sessionId: 'root-x', requestId: 'req-a', answer: '再答' }, SIGNAL, OWNER)
    assert.strictEqual(again.ok, true)
    assert.strictEqual(again.value.ok, true)
    assert.strictEqual(again.value.already, true)
    assert.strictEqual(store.read('req-a').events.length, 2, '重复回答不追加事件')
    assert.strictEqual(rig.sent.length, 1, '重复回答不重复通知')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 48：mergeRequests — 同一回答答复全部成员 + 写 org/merges 记录 + 通知各 origin', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-merge-'))
  try {
    const store = new RequestStore(dir)
    writeRequest(store, 'req-a', { originSessionId: 'session-rd' })
    writeRequest(store, 'req-b', { originSessionId: 'session-pm', originSlot: 'pm' })
    writeRequest(store, 'req-c', { originSessionId: 'session-rd' })
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)

    const r = await handler('mergeRequests', {
      sessionId: 'root-x',
      requestIds: ['req-a', 'req-b'],
      reason: '两个请示可由同一回答满足',
      answer: '统一采用方案 A',
    }, SIGNAL, OWNER)
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.ok, true)
    assert.ok(r.value.mergeId)
    assert.deepStrictEqual(r.value.requestIds, ['req-a', 'req-b'])
    assert.strictEqual(r.value.status, 'answered')

    for (const id of ['req-a', 'req-b']) {
      const rec = store.read(id)
      assert.strictEqual(rec.status, 'answered')
      assert.strictEqual(rec.read, true)
      assert.strictEqual(rec.events[rec.events.length - 1].answer, '统一采用方案 A')
      assert.strictEqual(rec.events[rec.events.length - 1].by, '老板')
      assert.strictEqual(rec.events[rec.events.length - 1].actorKind, 'boss')
    }
    assert.strictEqual(store.read('req-c').status, 'pending', '未选成员保持 pending')
    const merge = new InboxMergeStore(dir).read(r.value.mergeId)
    assert.deepStrictEqual(merge.requestIds, ['req-a', 'req-b'])
    assert.strictEqual(merge.reason, '两个请示可由同一回答满足')
    assert.strictEqual(merge.answer, '统一采用方案 A')
    assert.strictEqual(merge.by, '老板')
    assert.strictEqual(merge.actorKind, 'boss')
    assert.strictEqual(rig.sent.length, 2)
    assert.ok(rig.sent.some((x) => x.targetId === 'session-rd' && x.text.includes(r.value.mergeId)))
    assert.ok(rig.sent.some((x) => x.targetId === 'session-pm'))

    const late = await handler('mergeRequests', {
      sessionId: 'root-x',
      requestIds: ['req-a', 'req-c'],
      reason: '再合并',
      answer: '再答',
    }, SIGNAL, OWNER)
    assert.strictEqual(late.ok, true)
    assert.strictEqual(late.value.ok, false)
    assert.match(late.value.error, /已终结/)
    assert.strictEqual(store.read('req-c').status, 'pending', '校验失败不得部分作答')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 48：consult 经 RPC 以 root 为问题提出者 fork 顾问（pro / fork / parent=root）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-consult-'))
  try {
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)
    const r = await handler('consult', { sessionId: 'root-x', topic: '要不要换方案 A？' }, SIGNAL, OWNER)
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.ok, true)
    assert.strictEqual(r.value.advisorId, 'advisor-x')
    assert.strictEqual(rig.spawned.length, 1)
    const spec = rig.spawned[0]
    assert.strictEqual(spec.provider, 'fork')
    assert.strictEqual(spec.delivery, 'parent')
    assert.strictEqual(spec.parent.id, 'root-x')
    assert.strictEqual(spec.agentOptions.model, 'deepseek-v4-pro')
    assert.ok(spec.prompt[0].text.includes('要不要换方案 A？'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Step 48：坏 payload 走结构化失败，不写任何单据', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-inbox-bad-'))
  try {
    const rig = makeRig(dir)
    const handler = createOrgPanelHandler(rig.adapters)
    const bad = await handler('answer', { sessionId: 'root-x', requestId: 'req-x' }, SIGNAL, OWNER)
    assert.strictEqual(bad.ok, false)
    assert.strictEqual(bad.error.code, 'org/invalid-request')
    const notOwner = await handler('answer', { sessionId: 'root-x', requestId: 'req-x', answer: 'x' }, SIGNAL, { principal: { kind: 'user' } })
    assert.strictEqual(notOwner.ok, false)
    assert.strictEqual(notOwner.error.code, 'org/forbidden')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('停止子代理后（live session 已释放）面板仍能通过 sessionQuery 解析 cwd / root，不显示「未检测到项目」', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-panel-stopped-'))
  try {
    const rig = makeRig(dir)
    // 模拟：UI 还在看刚被停止的 PM session，但 live sessions.get(child) 已为 undefined。
    const childId = 'stopped-child'
    rig.adapters.sessionQuery = {
      listHeaders: async () => [
        { id: childId, cwd: dir, parentSession: 'root-x' },
        { id: 'root-x', cwd: dir },
      ],
    }
    const handler = createOrgPanelHandler(rig.adapters)
    const r = await handler('panel', { sessionId: childId }, SIGNAL, OWNER)
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.project, true, '非 live 子会话仍应投影到项目')
    assert.strictEqual(r.value.ready, true)
    assert.strictEqual(r.value.tree.sessionId, 'root-x', '父链应解析到 root-x')

    const noQuery = createOrgPanelHandler(rig.adapters)
    delete rig.adapters.sessionQuery
    const nulled = await noQuery('panel', { sessionId: childId }, SIGNAL, OWNER)
    assert.strictEqual(nulled.ok, true)
    assert.strictEqual(nulled.value.project, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
