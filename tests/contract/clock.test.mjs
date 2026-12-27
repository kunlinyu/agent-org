// clock 契约测试：整体执行状态投影 + 停滞/静默/漂移判定 + startClock 集成。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  startClock,
  computeExecutionState,
  decideStall,
  decideSilence,
  markSyncedLayout,
  runClockCheck,
  getClockState,
} from '../../packages/org-core/dist/clock/index.js'

const ROOT = { id: 'root' }

/** mock adapter：捕获 session/event 与 interval 回调，记录 sendMessage 通知。 */
function makeAdapters(initialStatuses = []) {
  const state = { statuses: initialStatuses, pm: [], root: [], onEvent: null, interval: null }
  return {
    state,
    projection: {
      onSessionEvent: (fn) => {
        state.onEvent = fn
        return () => {}
      },
    },
    timer: {
      interval: (fn) => {
        state.interval = fn
        return () => {}
      },
    },
    subagent: {
      listDescendants: async () => state.statuses.map((s, i) => ({ id: `a${i}`, path: `s${i}`, depth: 1 })),
      resolveName: async () => 'pm-id',
      sendMessage: async (_sender, targetId, content) => {
        if (targetId === 'pm-id') state.pm.push(content[0].text)
        else state.root.push(content[0].text)
        return 'ok'
      },
    },
    agents: {
      statusOf: (id) => state.statuses[Number(id.slice(1))],
    },
  }
}

function makeDeps(t) {
  return {
    intervalMs: 100,
    thresholdMs: 100,
    now: () => t.value,
    scanLatestMtime: () => 0,
    readLayoutText: () => 'layout: A',
    hasProposal: () => false,
  }
}

test('整体执行状态：≥1 running → running，全 idle → paused', () => {
  assert.strictEqual(computeExecutionState(['running', 'idle']), 'running')
  assert.strictEqual(computeExecutionState(['idle', 'idle']), 'paused')
  assert.strictEqual(computeExecutionState([]), 'paused')
  assert.strictEqual(computeExecutionState([undefined, 'running']), 'running')
})

test('停滞/静默判定纯函数', () => {
  assert.strictEqual(decideStall('running', 101, 100), true)
  assert.strictEqual(decideStall('running', 99, 100), false)
  assert.strictEqual(decideStall('paused', 101, 100), false)
  assert.strictEqual(decideSilence('paused', 101, 100), true)
  assert.strictEqual(decideSilence('running', 101, 100), false)
  assert.strictEqual(decideSilence('paused', 99, 100), false)
})

test('停滞：有 running 且超阈值无产出 → 通知 pm', async () => {
  const t = { value: 0 }
  const a = makeAdapters(['running'])
  markSyncedLayout('layout: A')
  const clock = startClock(a, ROOT, '/p', makeDeps(t))

  t.value = 200
  await a.state.interval()
  assert.strictEqual(a.state.pm.length, 1)
  assert.match(a.state.pm[0], /停滞/)
  clock.dispose()
})

test('静默：全 idle 超阈值进静默；新事件退出后恢复检测', async () => {
  const t = { value: 0 }
  const a = makeAdapters(['idle'])
  markSyncedLayout('layout: A')
  const clock = startClock(a, ROOT, '/p', makeDeps(t))

  // 全 idle + 超阈值 → 进静默（不通知 pm）。
  t.value = 200
  await a.state.interval()
  assert.strictEqual(a.state.pm.length, 0)

  // 新事件退出静默，之后 running + 超阈值 → 停滞通知。
  a.state.onEvent()
  t.value = 250
  a.state.statuses = ['running']
  t.value = 400
  await a.state.interval()
  assert.strictEqual(a.state.pm.length, 1)
  clock.dispose()
})

test('drift：layout.yml 变化（快照不一致）→ drifted', async () => {
  const root = { id: 'root-drift' }
  const t = { value: 0 }
  const a = makeAdapters(['idle'])
  markSyncedLayout('layout: A')
  const state = getClockState(root.id)
  t.value = 200
  const r = await runClockCheck(a, root, '/p', state, {
    ...makeDeps(t),
    readLayoutText: () => 'layout: B',
  })

  assert.strictEqual(r.drifted, true)
  assert.match(r.driftMessage, /编制已变更/)
})

test('未确认草案（roster-proposed.yml）→ drifted', async () => {
  const root = { id: 'root-proposal' }
  const t = { value: 0 }
  const a = makeAdapters(['idle'])
  markSyncedLayout('layout: A')
  const state = getClockState(root.id)
  t.value = 200
  const r = await runClockCheck(a, root, '/p', state, {
    ...makeDeps(t),
    hasProposal: () => true,
  })

  assert.strictEqual(r.drifted, true)
  assert.match(r.driftMessage, /草案/)
})

test('session/event 刷新活动时间，避免误报停滞', async () => {
  const t = { value: 0 }
  const a = makeAdapters(['running'])
  markSyncedLayout('layout: A')
  const clock = startClock(a, ROOT, '/p', makeDeps(t))

  t.value = 150
  a.state.onEvent() // 有活动，刷新 lastActivityMs = 150
  await a.state.interval() // idleMs = 0，不 stall
  assert.strictEqual(a.state.pm.length, 0)
  clock.dispose()
})

test('session/event 触发快照刷新（节流 + 写文件派生快照：silenced + tree）', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'org-clock-'))
  const t = { value: 0 }
  const a = makeAdapters(['idle'])
  markSyncedLayout('layout: A')
  const clock = startClock(a, ROOT, tmp, makeDeps(t))

  // 等初始 tick 写完快照。
  await new Promise((resolve) => setTimeout(resolve, 10))

  // 时间越过 2s 节流 → onEvent 触发快照刷新（活体状态已不在快照里，这里验证文件派生快照重写成功）。
  t.value = 3000
  a.state.onEvent()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const snap = JSON.parse(readFileSync(join(tmp, 'org', '.status.json'), 'utf8'))
  assert.strictEqual(snap.silenced, false)
  assert.strictEqual(snap.tree.slot, 'lead')
  assert.strictEqual(snap.tree.role, 'HRD')
  assert.deepStrictEqual(snap.board, {
    requirements: [],
    tasks: [],
    milestones: [],
    reports: [],
    doneCount: { requirements: 0, tasks: 0 },
    skipped: [],
  })
  clock.dispose()
  rmSync(tmp, { recursive: true, force: true })
})
