// Step 33 跨重启恢复单元测试：冷恢复（startActivation + childId）+ roster-state 持久化往返。
// 用 mock adapter 验证拓扑序冷恢复与句柄登记，不依赖真实 DSH 宿主。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { coldResume, restoreRoster } from '../../packages/org-core/dist/roster/restore.js'
import { readRosterState, writeRosterState } from '../../packages/org-core/dist/roster/state.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'
import { getRosterHandle, resetRosterHandles } from '../../packages/org-core/dist/roster/handles.js'

const ROOT = { id: 'root-session' }

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-restore-'))
}

test('writeRosterState / readRosterState 往返', () => {
  const dir = makeProject()
  try {
    writeRosterState(dir, { rd: 's-rd', arch: 's-arch' })
    assert.deepStrictEqual(readRosterState(dir), { rd: 's-rd', arch: 's-arch' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('restoreRoster 拓扑序冷恢复（parent 先于 child），并登记句柄', async () => {
  const dir = makeProject()
  try {
    resetRosterHandles()
    writeRosterState(dir, {
      rd: 's-rd',
      pm: 's-pm',
      prd: 's-prd',
      compliance: 's-compliance',
      hr: 's-hr',
      arch: 's-arch',
      verify: 's-verify',
      tester: 's-tester',
    })
    const resumeLog = []
    const live = new Set([ROOT.id])
    const adapter = {
      agents: {
        get: (id) => (live.has(id) ? { id } : undefined),
      },
      subagent: {
        startActivation: async (spec) => {
          resumeLog.push({ childId: spec.childId, parent: spec.parent.id })
          live.add(spec.childId)
          return { childId: spec.childId, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
        },
      },
    }
    const n = await restoreRoster(adapter, ROOT, DEFAULT_LAYOUT, dir, (slot) => `prompt-${slot.id}`)
    assert.strictEqual(n, 8)
    assert.strictEqual(resumeLog.length, 8)
    assert.strictEqual(resumeLog[0].childId, 's-rd', '拓扑序：depth 1 先于 depth 2')
    assert.strictEqual(resumeLog[0].parent, 'root-session')
    const arch = resumeLog.find((r) => r.childId === 's-arch')
    assert.strictEqual(arch.parent, 's-rd', 'depth 2 的 parent 是已冷恢复的 rd')
    assert.ok(getRosterHandle('rd'), 'rd 句柄已登记')
    assert.ok(getRosterHandle('arch'), 'arch 句柄已登记')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    resetRosterHandles()
  }
})

test('restoreRoster 已 live 的成员跳过，state 缺失的槽位跳过', async () => {
  const dir = makeProject()
  try {
    resetRosterHandles()
    // 只持久化 rd，且 rd 已 live → 跳过；其余槽位 state 缺失 → 跳过。
    writeRosterState(dir, { rd: 's-rd' })
    const resumeLog = []
    const adapter = {
      agents: { get: (id) => ({ id }) },
      subagent: {
        startActivation: async (spec) => {
          resumeLog.push(spec.childId)
          return { childId: spec.childId, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
        },
      },
    }
    const n = await restoreRoster(adapter, ROOT, DEFAULT_LAYOUT, dir, (slot) => `prompt-${slot.id}`)
    assert.strictEqual(n, 0)
    assert.strictEqual(resumeLog.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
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
