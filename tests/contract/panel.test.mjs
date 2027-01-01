// panel 契约测试（Step 44 返工）：Host→Client 面板投影（connection.rpc，纯内存）。
// 覆盖：owner 读取 / 每次从 git 现算 / 权限与坏请求 / 子代理回根 / 通道注册 / 无效 layout。
import { test } from 'node:test'
import assert from 'node:assert'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'
import { markSyncedLayout } from '../../packages/org-core/dist/clock/index.js'
import { RequirementStore } from '../../packages/org-core/dist/requirements/store.js'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import {
  ORG_PANEL_CHANNEL,
  ORG_PANEL_METHOD,
  createOrgPanelHandler,
  registerOrgPanelChannel,
} from '../../packages/org-core/dist/panel/channel.js'

const CREATED = '2026-12-27T00:00:00.000Z'
const OWNER = { principal: { kind: 'owner' } }

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), 'org-panel-'))
  mkdirSync(join(dir, 'org'), { recursive: true })
  const layoutText = JSON.stringify(DEFAULT_LAYOUT)
  writeFileSync(join(dir, 'org', 'layout.yml'), layoutText)
  markSyncedLayout(layoutText)
  return { dir, layoutText }
}

function makeAdapters(cwd) {
  const sessions = new Map([
    ['root-panel', { header: { cwd } }],
    ['child-panel', { header: { cwd, origin: 'subagent', parentSession: 'root-panel' } }],
  ])
  const adapters = {
    sessions: { get: (id) => sessions.get(id) },
    subagent: {
      listDescendants: async (rootId) => {
        adapters.lastRootId = rootId
        return []
      },
    },
    lastRootId: undefined,
  }
  return adapters
}

function writeRequirement(dir, reqId, title = '通过 RPC 读取面板投影') {
  new RequirementStore(dir).write({
    reqId,
    title,
    description: '需求来自 git 原文件',
    priority: 'P1',
    acceptanceCriteria: '看板数据正确',
    status: 'approved',
    creator: 'prd',
    createdAt: CREATED,
    updatedAt: CREATED,
    events: [],
  })
}

test('panel：owner 可读、字段来自 git 单据、每次现算、不写任何点文件', async () => {
  const { dir } = makeProject()
  try {
    writeRequirement(dir, 'req-panel-1')
    new RequestStore(dir).write({
      requestId: 'req-panel-pending',
      originSessionId: 'root-panel',
      originSlot: 'rd',
      summary: '是否通过 RPC 读取面板投影？',
      options: ['是', '否'],
      reversible: true,
      blocking: false,
      createdAt: CREATED,
      status: 'pending',
      read: false,
      events: [],
    })
    const adapters = makeAdapters(dir)
    const handler = createOrgPanelHandler(adapters)
    const signal = new AbortController().signal

    const r = await handler(ORG_PANEL_METHOD, { sessionId: 'root-panel' }, signal, OWNER)
    assert.strictEqual(r.ok, true)
    const view = r.value
    assert.strictEqual(view.project, true)
    assert.strictEqual(view.ready, true)
    assert.strictEqual(view.pending, 1)
    assert.strictEqual(typeof view.oldestWaitMs, 'number')
    assert.strictEqual(view.hasProposal, false)
    assert.strictEqual(view.drifted, false)
    assert.strictEqual(view.tree.slot, 'lead')
    assert.strictEqual(view.tree.role, 'HRD')
    assert.strictEqual(view.board.requirements.length, 1)
    assert.strictEqual(view.board.requirements[0].reqId, 'req-panel-1')
    assert.strictEqual(view.inbox.pending, 1)
    assert.strictEqual(adapters.lastRootId, 'root-panel')
    assert.strictEqual(existsSync(join(dir, 'org', '.status.json')), false)

    const detail = await handler(
      'inboxDetail',
      { sessionId: 'root-panel', requestId: 'req-panel-pending' },
      signal,
      OWNER,
    )
    assert.strictEqual(detail.ok, true)
    assert.strictEqual(detail.value.request.requestId, 'req-panel-pending')
    assert.strictEqual(Array.isArray(detail.value.request.events), true)
    assert.strictEqual(detail.value.thread.length, 1)

    // 改真相源 → 下一次调用立即是新数据（无缓存、无快照）。
    writeRequirement(dir, 'req-panel-2', '第二条需求')
    const r2 = await handler(ORG_PANEL_METHOD, { sessionId: 'root-panel' }, signal, OWNER)
    assert.strictEqual(r2.ok, true)
    assert.strictEqual(r2.value.board.requirements.length, 2)
    assert.strictEqual(existsSync(join(dir, 'org', '.status.json')), false)

    // 草案 / 漂移是「每次现算」的投影，不是待写入的状态。
    writeFileSync(join(dir, 'org', 'roster-proposed.yml'), 'version: 1\nslots: []\n')
    markSyncedLayout('旧编制文本')
    const r3 = await handler(ORG_PANEL_METHOD, { sessionId: 'root-panel' }, signal, OWNER)
    assert.strictEqual(r3.ok, true)
    assert.strictEqual(r3.value.hasProposal, true)
    assert.strictEqual(r3.value.drifted, true)
    markSyncedLayout(readFileSync(join(dir, 'org', 'layout.yml'), 'utf8'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('panel：非 owner 拒绝；未知方法、坏 payload 返回结构化失败', async () => {
  const { dir } = makeProject()
  try {
    const handler = createOrgPanelHandler(makeAdapters(dir))
    const signal = new AbortController().signal

    const denied = await handler('panel', { sessionId: 'root-panel' }, signal, { principal: { kind: 'user' } })
    assert.strictEqual(denied.ok, false)
    assert.strictEqual(denied.error.code, 'org/forbidden')

    const unknown = await handler('other', { sessionId: 'root-panel' }, signal, OWNER)
    assert.strictEqual(unknown.ok, false)
    assert.strictEqual(unknown.error.code, 'org/unknown-method')

    const invalid = await handler('panel', {}, signal, OWNER)
    assert.strictEqual(invalid.ok, false)
    assert.strictEqual(invalid.error.code, 'org/invalid-request')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('panel：非 org 会话返回 project:false；子代理会话沿 parentSession 回根树', async () => {
  const { dir } = makeProject()
  const notOrg = mkdtempSync(join(tmpdir(), 'org-panel-notorg-'))
  try {
    const sessions = new Map([
      ['root-panel', { header: { cwd: dir } }],
      ['child-panel', { header: { cwd: dir, origin: 'subagent', parentSession: 'root-panel' } }],
      ['slot-panel', { header: { cwd: join(dir, 'slots', 'exec-a'), origin: 'subagent', parentSession: 'root-panel' } }],
      ['not-org', { header: { cwd: notOrg } }],
    ])
    let calledWith = []
    const adapters = {
      sessions: { get: (id) => sessions.get(id) },
      subagent: { listDescendants: async (id) => { calledWith.push(id); return [] } },
    }
    const handler = createOrgPanelHandler(adapters)
    const signal = new AbortController().signal

    const outside = await handler('panel', { sessionId: 'not-org' }, signal, OWNER)
    assert.strictEqual(outside.ok, true)
    assert.strictEqual(outside.value.project, false)

    const missing = await handler('panel', { sessionId: 'no-such-session' }, signal, OWNER)
    assert.strictEqual(missing.ok, true)
    assert.strictEqual(missing.value.project, false)

    const child = await handler('panel', { sessionId: 'child-panel' }, signal, OWNER)
    assert.strictEqual(child.ok, true)
    assert.strictEqual(child.value.project, true)
    assert.strictEqual(child.value.ready, true)
    assert.strictEqual(child.value.tree.slot, 'lead')
    assert.deepStrictEqual(calledWith, ['root-panel'], '树必须从根会话算（子代理自己不是根）')
    const rootView = await handler('panel', { sessionId: 'root-panel' }, signal, OWNER)
    assert.ok(rootView.ok)
    assert.deepStrictEqual(child.value, rootView.value, 'AO-006：子代理会话与根会话的面板投影应一致')

    const slot = await handler('panel', { sessionId: 'slot-panel' }, signal, OWNER)
    assert.strictEqual(slot.ok, true)
    assert.strictEqual(slot.value.project, true, '槽位 cwd（<项目>/slots/exec-*）要解析回项目根')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(notOrg, { recursive: true, force: true })
  }
})

test('panel：registerOrgPanelChannel 经 ctx.inject 注册 connection.rpc.handle 通道', () => {
  let injectedNames
  let channel
  let registered
  const ctx = {
    inject: (names, callback) => {
      injectedNames = names
      callback({
        connection: {
          rpc: {
            handle: (name, handler) => {
              channel = name
              registered = handler
              return () => {}
            },
          },
        },
      })
    },
  }
  registerOrgPanelChannel(ctx, {})
  assert.deepStrictEqual(injectedNames, ['connection', 'webServer'])
  assert.strictEqual(ORG_PANEL_CHANNEL, '/agent-org')
  assert.strictEqual(channel, '/agent-org')
  assert.strictEqual(typeof registered, 'function')
})

test('panel：layout.yml 无效 → ready:false + error，不落盘', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-panel-badlayout-'))
  try {
    mkdirSync(join(dir, 'org'), { recursive: true })
    writeFileSync(
      join(dir, 'org', 'layout.yml'),
      JSON.stringify({ version: 1, slots: [{ id: 'rd', role: '研发总监', parent: 'nope', depth: 1, resident: true }] }),
    )
    const handler = createOrgPanelHandler(makeAdapters(dir))
    const r = await handler('panel', { sessionId: 'root-panel' }, new AbortController().signal, OWNER)
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.value.project, true)
    assert.strictEqual(r.value.ready, false)
    assert.match(r.value.error, /parent/)
    assert.strictEqual(r.value.tree, null)
    assert.strictEqual(existsSync(join(dir, 'org', '.status.json')), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
