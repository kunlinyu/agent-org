// ensureRoster 单元测试：用 mock adapter 验证建树的 spawn、幂等与校验，不依赖真实 DSH 宿主。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureRoster } from '../../packages/org-core/dist/roster/ensureRoster.js'
import { DEFAULT_LAYOUT, validateLayout } from '../../packages/org-core/dist/roster/layout.js'

const ROOT = { id: 'root-session' }

function makeDir() {
  return mkdtempSync(join(tmpdir(), 'org-roster-'))
}

function makeAdapter(existing = []) {
  const descendants = [...existing]
  const spawnLog = []
  let n = 0
  return {
    spawnLog,
    agents: {
      get: (id) => ({ id }),
    },
    subagent: {
      listDescendants: async () => descendants,
      startActivation: async (spec) => {
        spawnLog.push(spec)
        n += 1
        const childId = `child-${n}`
        descendants.push({ id: childId, path: spec.name, parentId: spec.parent.id, depth: 0 })
        return { childId, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
      },
    },
  }
}

test('空树 spawn 全部 8 个常驻角色，且指定 org-agent preset', async () => {
  const dir = makeDir()
  try {
    const a = makeAdapter()
    const r = await ensureRoster(a, ROOT, DEFAULT_LAYOUT, dir)
    assert.deepStrictEqual(r.errors, [])
    assert.strictEqual(r.spawned.length, 8)
    assert.strictEqual(Object.keys(r.roster).length, 8)
    assert.strictEqual(a.spawnLog.length, 8)
    assert.strictEqual(a.spawnLog[0].name, 'rd', '拓扑序：depth 1 先于 depth 2')
    assert.ok(a.spawnLog.every((s) => s.agentPreset === 'org-agent'))
    assert.deepStrictEqual(
      a.spawnLog.find((s) => s.name === 'rd').agentOptions,
      { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
      'rd 默认 v4-pro / high',
    )
    assert.strictEqual(a.spawnLog.find((s) => s.name === 'tester').agentOptions.reasoningEffort, 'low', 'tester 默认强度 low')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('layout.models 覆盖生效：spawn 按覆盖后的 model / reasoningEffort 传参', async () => {
  const dir = makeDir()
  try {
    const a = makeAdapter()
    const layout = {
      ...DEFAULT_LAYOUT,
      models: {
        ...DEFAULT_LAYOUT.models,
        rd: { model: 'custom-model', reasoningEffort: 'max' },
      },
    }
    const r = await ensureRoster(a, ROOT, layout, dir)
    assert.deepStrictEqual(r.errors, [])
    const rd = a.spawnLog.find((s) => s.name === 'rd')
    assert.deepStrictEqual(rd.agentOptions, { model: 'custom-model', reasoningEffort: 'max' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('幂等：已存在的角色不重复 spawn，映射回填', async () => {
  const dir = makeDir()
  try {
    const existing = [
      { id: 's-rd', path: 'rd', parentId: ROOT.id, depth: 1 },
      { id: 's-pm', path: 'pm', parentId: ROOT.id, depth: 1 },
      { id: 's-prd', path: 'prd', parentId: ROOT.id, depth: 1 },
      { id: 's-compliance', path: 'compliance', parentId: ROOT.id, depth: 1 },
      { id: 's-hr', path: 'hr', parentId: ROOT.id, depth: 1 },
      { id: 's-arch', path: 'rd/arch', parentId: 's-rd', depth: 2 },
      { id: 's-verify', path: 'rd/verify', parentId: 's-rd', depth: 2 },
      { id: 's-tester', path: 'rd/tester', parentId: 's-rd', depth: 2 },
    ]
    const a = makeAdapter(existing)
    const r = await ensureRoster(a, ROOT, DEFAULT_LAYOUT, dir)
    assert.strictEqual(r.spawned.length, 0)
    assert.strictEqual(Object.keys(r.roster).length, 8)
    assert.strictEqual(r.roster.rd, 's-rd')
    assert.strictEqual(r.roster.arch, 's-arch')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('validateLayout 拦截重名 / 超深度 / parent 不存在', () => {
  const dup = {
    version: 1,
    slots: [
      { id: 'rd', role: 'a', parent: 'hrd', depth: 1, resident: true },
      { id: 'rd', role: 'b', parent: 'hrd', depth: 1, resident: true },
    ],
  }
  assert.ok(validateLayout(dup).some((e) => e.includes('重复')))

  const tooDeep = { version: 1, slots: [{ id: 'rd', role: 'a', parent: 'hrd', depth: 4, resident: true }] }
  assert.ok(validateLayout(tooDeep).some((e) => e.includes('深度')))

  const badParent = { version: 1, slots: [{ id: 'rd', role: 'a', parent: 'ghost', depth: 1, resident: true }] }
  assert.ok(validateLayout(badParent).some((e) => e.includes('parent')))
})

test('校验失败时 ensureRoster 不 spawn', async () => {
  const dir = makeDir()
  try {
    const bad = { version: 1, slots: [{ id: 'rd', role: 'a', parent: 'ghost', depth: 1, resident: true }] }
    const a = makeAdapter()
    const r = await ensureRoster(a, ROOT, bad, dir)
    assert.ok(r.errors.length > 0)
    assert.strictEqual(a.spawnLog.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
