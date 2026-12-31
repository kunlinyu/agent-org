// 上下文自动重启（P1 遗留）：旧实例 dispose → 同 label 新实例（新 name，不 fork）→ 读回私有待办。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeDescendants } from '../../packages/org-core/dist/adapter/descendantAlias.js'
import { restartDecisionMaker } from '../../packages/org-core/dist/roster/contextRestart.js'
import { registerRosterHandle, getRosterHandle, resetRosterHandles } from '../../packages/org-core/dist/roster/handles.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'
import { runClockCheck, getClockState, markSyncedLayout } from '../../packages/org-core/dist/clock/index.js'
import { bindCallerIdentity } from '../../packages/org-core/dist/shared/context.js'

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), 'org-ctx-restart-'))
  mkdirSync(join(dir, 'org'), { recursive: true })
  writeFileSync(join(dir, 'org', 'layout.yml'), JSON.stringify(DEFAULT_LAYOUT), 'utf8')
  return dir
}

function makeHandle(id, onDispose) {
  return {
    childId: id,
    name: id,
    result: Promise.resolve({}),
    dispose: async () => { await onDispose?.() },
  }
}

test('上下文中继：同 label 只保留最新一代，路径/parentId 还原到逻辑槽位', () => {
  const rows = [
    { id: 'old-rd', path: 'rd', parentId: 'root', depth: 1, label: 'rd', kind: 'child' },
    { id: 'old-arch', path: 'rd/arch', parentId: 'old-rd', depth: 2, label: 'arch', kind: 'child' },
    { id: 'old-verify', path: 'rd/verify', parentId: 'old-rd', depth: 2, label: 'verify', kind: 'child' },
    { id: 'new-rd', path: 'rd-r1', parentId: 'root', depth: 1, label: 'rd', kind: 'child' },
    { id: 'new-arch', path: 'rd-r1/arch-r1', parentId: 'new-rd', depth: 2, label: 'arch', kind: 'child' },
    { id: 'exec-1', path: 'rd-r1/exec-1', parentId: 'new-rd', depth: 2, label: 'exec-1', kind: 'child' },
    { id: 'bad', kind: 'diagnostic', reason: 'corrupt' },
  ]
  const n = normalizeDescendants(rows)
  const ids = n.map((d) => d.id)
  assert.ok(!ids.includes('old-rd') && !ids.includes('old-arch'), '同 label 旧实例被过滤')
  assert.ok(ids.includes('old-verify'), '未重启的旧子实例保留')
  assert.deepStrictEqual(
    n.filter((d) => d.kind === 'child').map((d) => [d.id, d.path, d.parentId]),
    [
      ['old-verify', 'rd/verify', 'new-rd'],
      ['new-rd', 'rd', 'root'],
      ['new-arch', 'rd/arch', 'new-rd'],
      ['exec-1', 'rd/exec-1', 'new-rd'],
    ],
  )
  assert.deepStrictEqual(n.at(-1), rows.at(-1), 'diagnostic 原样保留')
  assert.strictEqual(normalizeDescendants(n).length, n.length, '归一化幂等')
})

test('restartDecisionMaker：新实例不 fork、label=原槽位、先 spawn 后 dispose、旧实例 idle 才动', async () => {
  const dir = makeProject()
  resetRosterHandles()
  try {
    const state = {
      rows: [{ id: 'old-rd', path: 'rd', parentId: 'root', depth: 1, label: 'rd' }],
      disposed: [], spawned: [],
    }
    const rootAgent = { id: 'root' }
    const oldHandle = makeHandle('old-rd', async () => { state.disposed.push('old-rd') })
    registerRosterHandle('rd', oldHandle)
    const adapters = {
      subagent: {
        listDescendants: async () => state.rows,
        startActivation: async (spec) => {
          state.spawned.push(spec)
          state.rows.push({ id: 'new-rd', path: spec.name, parentId: spec.parent.id, depth: 1, label: spec.label })
          return makeHandle('new-rd', async () => {})
        },
      },
      agents: {
        get: (id) => id === 'root' ? rootAgent : id === 'old-rd' ? { id: 'old-rd' } : undefined,
        statusOf: (id) => id === 'old-rd' ? 'idle' : undefined,
      },
    }
    const r = await restartDecisionMaker(adapters, rootAgent, dir, 'rd')
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.oldSessionId, 'old-rd')
    assert.strictEqual(r.newSessionId, 'new-rd')
    assert.strictEqual(state.spawned.length, 1)
    const spec = state.spawned[0]
    assert.strictEqual(spec.label, 'rd')
    assert.notStrictEqual(spec.name, 'rd', 'DSH 已用名字不可复用，用新名字')
    assert.ok(spec.name.startsWith('rd-r') && spec.name.length <= 32)
    assert.strictEqual(spec.parent.id, 'root')
    assert.strictEqual(spec.provider, 'spawn')
    assert.strictEqual(spec.agentOptions.model, 'deepseek-v4-pro')
    assert.strictEqual(spec.agentOptions.reasoningEffort, 'high')
    assert.strictEqual(spec.childId, undefined, '新会话，不 fork、不 cold-resume 旧上下文')
    assert.match(spec.prompt[0].text, /上下文重启/)
    assert.match(spec.prompt[0].text, /org_todo/)
    assert.deepStrictEqual(state.disposed, ['old-rd'])
    assert.strictEqual(getRosterHandle('rd').childId, 'new-rd')
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('restartDecisionMaker：running 时不打断（返回等待）', async () => {
  const dir = makeProject()
  resetRosterHandles()
  try {
    let spawned = 0
    let disposed = 0
    const adapters = {
      subagent: {
        listDescendants: async () => [{ id: 'old-rd', path: 'rd', parentId: 'root', depth: 1, label: 'rd' }],
        startActivation: async () => { spawned++; throw new Error('should not spawn') },
      },
      agents: { statusOf: (id) => id === 'old-rd' ? 'running' : undefined, get: () => undefined },
    }
    registerRosterHandle('rd', makeHandle('old-rd', async () => { disposed++ }))
    const r = await restartDecisionMaker(adapters, { id: 'root' }, dir, 'rd')
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /运行中/)
    assert.strictEqual(spawned, 0)
    assert.strictEqual(disposed, 0)
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('回归：上下文重启后的新实例仍被识别为原槽位（callerSlot 用归一化 descendants）', async () => {
  const adapters = {
    sessions: { get: () => ({ header: { origin: 'subagent' } }) },
    subagent: {
      rootOf: () => ({ id: 'root' }),
      listDescendants: async () => [{ id: 'new-rd', path: 'rd', label: 'rd' }],
      namesOf: () => ({ self: 'rd-r1' }),
    },
    workingDirectory: { ensure: async () => 'C:\\no-org-here' },
  }
  const ex = { agent: { id: 'new-rd' }, signal: new AbortController().signal }
  const identity = await bindCallerIdentity(adapters, ex, false)
  assert.strictEqual(identity.callerSlot, 'rd')
})

test('runClockCheck：≥50% 的空闲决策者会自动重启；running 只提示等待', async () => {
  const dir = makeProject()
  resetRosterHandles()
  try {
    const root = { id: 'root-ctx-clock' }
    const state = getClockState(root.id)
    state.lastActivityMs = 1000
    state.silenced = false
    state.lastStallNotifyMs = 0
    state.lastDriftNotifyMs = 0
    let spawned = 0
    let disposed = 0
    const rows = [{ id: 'old-rd', path: 'rd', parentId: 'root', depth: 1, label: 'rd' }]
    const adapters = {
      subagent: {
        listDescendants: async () => rows,
        startActivation: async (spec) => {
          spawned++
          rows.push({ id: 'new-rd', path: spec.name, parentId: spec.parent.id, depth: 1, label: spec.label })
          return makeHandle('new-rd', async () => {})
        },
        sendMessage: async () => 'ok',
      },
      agents: {
        statusOf: (id) => id === 'old-rd' ? 'idle' : undefined,
        get: (id) => id === 'root-ctx-clock' ? root : undefined,
      },
      sessions: { get: (id) => id === 'old-rd' ? {} : undefined },
      tokenMeter: { contextPressure: () => ({ pressureTokens: 800, contextWindow: 1000 }) },
    }
    registerRosterHandle('rd', makeHandle('old-rd', async () => { disposed++ }))
    markSyncedLayout('layout-ctx')
    const deps = {
      intervalMs: 100000,
      thresholdMs: 100000,
      now: () => 1000,
      scanLatestMtime: () => 0,
      readLayoutText: () => 'layout-ctx',
      hasProposal: () => false,
    }
    const r = await runClockCheck(adapters, root, dir, state, deps)
    assert.strictEqual(r.contextOverflow, true)
    assert.strictEqual(r.contextRestarted, true)
    assert.match(r.contextMessage, /自动重启/)
    assert.strictEqual(spawned, 1)
    assert.strictEqual(disposed, 1)

    // running 的决策者：只落库提示，绝不 dispose / spawn。
    const root2 = { id: 'root-ctx-clock-running' }
    const state2 = getClockState(root2.id)
    state2.lastActivityMs = 1000
    state2.silenced = false
    state2.lastStallNotifyMs = 0
    state2.lastDriftNotifyMs = 0
    const adapters2 = { ...adapters, agents: { statusOf: () => 'running', get: () => root2 } }
    let spawned2 = 0
    adapters2.subagent = { ...adapters.subagent, startActivation: async () => { spawned2++; throw new Error('no') } }
    const r2 = await runClockCheck(adapters2, root2, dir, state2, deps)
    assert.strictEqual(r2.contextOverflow, true)
    assert.match(r2.contextMessage, /等待空闲/)
    assert.strictEqual(spawned2, 0)
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})
