// Step 33 跨重启恢复单元测试：冷恢复（startActivation + childId）按 listDescendants 拓扑序恢复 + 句柄登记。
// 用 mock adapter 验证拓扑序冷恢复与句柄登记，不依赖真实 DSH 宿主。
import { test } from 'node:test'
import assert from 'node:assert'
import { coldResume, restoreRoster } from '../../packages/org-core/dist/roster/restore.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'
import { getRosterHandle, resetRosterHandles } from '../../packages/org-core/dist/roster/handles.js'

const ROOT = { id: 'root-session' }

/** mock adapter：listDescendants 返回持久化 catalog（path→id）；agents.get 按 live 集合判 live。 */
function makeAdapter(descendants, liveIds = [ROOT.id]) {
  const live = new Set(liveIds)
  const resumeLog = []
  return {
    resumeLog,
    agents: {
      get: (id) => (live.has(id) ? { id } : undefined),
    },
    subagent: {
      listDescendants: async () => descendants,
      startActivation: async (spec) => {
        resumeLog.push({ childId: spec.childId, parent: spec.parent.id })
        live.add(spec.childId)
        return { childId: spec.childId, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
      },
    },
  }
}

const FULL_TREE = [
  { id: 's-rd', path: 'rd' },
  { id: 's-pm', path: 'pm' },
  { id: 's-prd', path: 'prd' },
  { id: 's-compliance', path: 'compliance' },
  { id: 's-hr', path: 'hr' },
  { id: 's-arch', path: 'rd/arch' },
  { id: 's-verify', path: 'rd/verify' },
  { id: 's-tester', path: 'rd/tester' },
]

test('restoreRoster 拓扑序冷恢复（parent 先于 child），并登记句柄', async () => {
  resetRosterHandles()
  try {
    const a = makeAdapter(FULL_TREE, [ROOT.id])
    const n = await restoreRoster(a, ROOT, DEFAULT_LAYOUT, (slot) => `prompt-${slot.id}`)
    assert.strictEqual(n, 8)
    assert.strictEqual(a.resumeLog.length, 8)
    assert.strictEqual(a.resumeLog[0].childId, 's-rd', '拓扑序：depth 1 先于 depth 2')
    assert.strictEqual(a.resumeLog[0].parent, 'root-session')
    const arch = a.resumeLog.find((r) => r.childId === 's-arch')
    assert.strictEqual(arch.parent, 's-rd', 'depth 2 的 parent 是已冷恢复的 rd')
    assert.ok(getRosterHandle('rd'), 'rd 句柄已登记')
    assert.ok(getRosterHandle('arch'), 'arch 句柄已登记')
  } finally {
    resetRosterHandles()
  }
})

test('restoreRoster 已 live 的成员跳过，不冷恢复', async () => {
  resetRosterHandles()
  try {
    const live = [ROOT.id, ...FULL_TREE.map((d) => d.id)]
    const a = makeAdapter(FULL_TREE, live)
    const n = await restoreRoster(a, ROOT, DEFAULT_LAYOUT, (slot) => `prompt-${slot.id}`)
    assert.strictEqual(n, 0)
    assert.strictEqual(a.resumeLog.length, 0)
  } finally {
    resetRosterHandles()
  }
})

test('restoreRoster 树中不存在的槽位跳过（只恢复已 spawn 的）', async () => {
  resetRosterHandles()
  try {
    const a = makeAdapter([{ id: 's-rd', path: 'rd' }], [ROOT.id])
    const n = await restoreRoster(a, ROOT, DEFAULT_LAYOUT, (slot) => `prompt-${slot.id}`)
    assert.strictEqual(n, 1, '只有 rd 在树中且不 live，其余槽位跳过')
    assert.strictEqual(a.resumeLog.length, 1)
    assert.strictEqual(a.resumeLog[0].childId, 's-rd')
  } finally {
    resetRosterHandles()
  }
})

test('coldResume startActivation 抛错时静默返回 undefined', async () => {
  const adapter = {
    subagent: {
      startActivation: async () => {
        throw new Error('ACTIVATION_LIMIT_REACHED')
      },
    },
  }
  const handle = await coldResume(adapter, ROOT, 's-rd', 'prompt')
  assert.strictEqual(handle, undefined)
})
