// ops 契约测试：bootstrap、propose_roster（草案/apply）、status 只读、cost 占位、pause/resume。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  bootstrap,
  startRoster,
  proposeRoster,
  status,
  costReport,
  pause,
  resume,
} from '../../packages/org-core/dist/ops/service.js'
import { registerRosterHandle, resetRosterHandles } from '../../packages/org-core/dist/roster/handles.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-ops-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'root-session',
    callerIsRoot: true,
    callerSlot: 'hrd',
    callerAgent: { id: 'root-session' },
    now: () => new Date('2026-12-06T12:00:00.000Z').toISOString(),
    ...overrides,
  }
}

/** 默认 8 槽位的 descendant 条目（用于 listDescendants mock）。 */
const DEFAULT_DESCENDANTS = [
  { id: 's-rd', path: 'rd', parentId: 'root-session', depth: 1 },
  { id: 's-pm', path: 'pm', parentId: 'root-session', depth: 1 },
  { id: 's-prd', path: 'prd', parentId: 'root-session', depth: 1 },
  { id: 's-compliance', path: 'compliance', parentId: 'root-session', depth: 1 },
  { id: 's-hr', path: 'hr', parentId: 'root-session', depth: 1 },
  { id: 's-arch', path: 'rd/arch', parentId: 's-rd', depth: 2 },
  { id: 's-verify', path: 'rd/verify', parentId: 's-rd', depth: 2 },
  { id: 's-tester', path: 'rd/tester', parentId: 's-rd', depth: 2 },
]

function makeAdapters(descendants = DEFAULT_DESCENDANTS) {
  const sent = []
  const interrupted = []
  const spawned = []
  return {
    sent,
    interrupted,
    spawned,
    subagent: {
      rootOf: () => ({ id: 'root-session' }),
      listDescendants: async () => [...descendants],
      sendMessage: async (_s, _t, content, _o) => {
        sent.push(content)
      },
      interrupt: (id) => {
        interrupted.push(id)
      },
      startActivation: async (spec) => {
        spawned.push(spec)
        return { childId: `new-${spec.name}`, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
      },
      resolveName: async () => 's-rd',
      namesOf: () => ({ self: 'rd' }),
      resolveMaxDepth: () => 3,
    },
    agents: {
      get: (id) => ({ id, status: 'idle' }),
      statusOf: () => 'idle',
    },
  }
}

test('bootstrap 生成 layout.yml + 目录；重复 bootstrap 被拒', async () => {
  const dir = makeProject()
  try {
    const root = makeCtx({ cwd: dir })
    const r = await bootstrap(root, makeAdapters(), {})
    assert.strictEqual(r.ok, true)
    assert.ok(existsSync(join(dir, 'org', 'layout.yml')), 'layout.yml 应生成')
    assert.ok(readFileSync(join(dir, 'org', 'layout.yml'), 'utf8').includes('version: 1'))
    assert.ok(existsSync(join(dir, 'tasks')))

    const dup = await bootstrap(root, makeAdapters(), {})
    assert.strictEqual(dup.ok, false)
    assert.match(dup.error, /已初始化/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('bootstrap 非 root 被拒', async () => {
  const dir = makeProject()
  try {
    const r = await bootstrap(makeCtx({ cwd: dir, callerIsRoot: false, callerSlot: 'rd' }), makeAdapters(), {})
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限 root/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('propose_roster 提案写草案 + 固定回显，不改 layout', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const root = makeCtx({ cwd: dir })
    const adapters = makeAdapters()
    const add = [{ id: 'qa', role: '测试负责人', parent: 'rd', depth: 2, resident: true }]
    const r = await proposeRoster(root, adapters, { add, remove: ['tester'], reason: '调整测试线' })
    assert.strictEqual(r.ok, true)
    assert.match(r.preview, /新增/, '回显应含新增')
    assert.match(r.preview, /删除/, '回显应含删除')
    assert.match(r.preview, /qa/, '回显应含新增槽位名')
    assert.ok(existsSync(join(dir, 'org', 'roster-proposed.yml')), '草案文件应生成')
    // layout 未被改（仍 8 槽位，含 tester，不含 qa）。
    const layoutText = readFileSync(join(dir, 'org', 'layout.yml'), 'utf8')
    assert.ok(layoutText.includes('tester'))
    assert.ok(!layoutText.includes('qa'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('propose_roster apply 写回 layout + 增 spawn + 删 drain', async () => {
  resetRosterHandles()
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const root = makeCtx({ cwd: dir })
    const adapters = makeAdapters()
    const add = [{ id: 'qa', role: '测试负责人', parent: 'rd', depth: 2, resident: true }]
    await proposeRoster(root, adapters, { add, remove: ['tester'], reason: 'x' })

    const r = await proposeRoster(root, adapters, { apply: true })
    assert.strictEqual(r.ok, true)
    // layout.yml 已写回：qa 在、tester 不在。
    const layoutText = readFileSync(join(dir, 'org', 'layout.yml'), 'utf8')
    assert.ok(layoutText.includes('qa'), 'layout 应含新增 qa')
    assert.ok(!layoutText.includes('tester'), 'layout 不应含被删 tester')
    // 增 spawn：qa 被 spawn。
    assert.ok(
      adapters.spawned.some((s) => s.name === 'qa'),
      '应 spawn 新增槽位 qa',
    )
    // 删 drain：tester 被 interrupt。
    assert.ok(adapters.interrupted.includes('s-tester'), '应 interrupt 被删槽位 tester')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('propose_roster 非 root 被拒', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const rd = makeCtx({ cwd: dir, callerIsRoot: false, callerSlot: 'rd' })
    const r = await proposeRoster(rd, makeAdapters(), { add: [] })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限 root/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status 只读返回树 + 任务统计，不写文件', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const ctx = makeCtx({ cwd: dir })
    const r = await status(ctx, makeAdapters())
    assert.strictEqual(r.ok, true)
    assert.ok(Array.isArray(r.data.tree), 'tree 应为数组')
    assert.strictEqual(r.data.tree[0].status, 'idle', 'tree 节点应含 status')
    assert.strictEqual(r.data.tree[0].task, undefined, '无任务时不应有 task 关联')
    assert.ok(typeof r.data.taskStats === 'object', 'taskStats 应为对象')
    const rdModel = r.data.models.find((m) => m.slot === 'rd')
    assert.ok(rdModel, 'models 应含 rd')
    assert.strictEqual(rdModel.model, 'deepseek-v4-pro')
    assert.strictEqual(rdModel.reasoningEffort, 'high')
    assert.ok(r.data.models.some((m) => m.slot === 'hrd'), 'models 应含 hrd')
    assert.ok(r.data.models.some((m) => m.slot === 'exec'), 'models 应含 exec')
    assert.strictEqual(r.data.tree.find((d) => d.path === 'rd').model, 'deepseek-v4-pro')
    assert.strictEqual(r.data.tree.find((d) => d.path === 'rd').reasoningEffort, 'high')
    // 不写事件：除 layout.yml 外无新文件。
    assert.ok(!existsSync(join(dir, 'org', 'status.json')), 'status 不应写文件')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status 关联 per-agent 当前任务（AC-2）', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    writeFileSync(join(dir, 'tasks', 't-1.md'), [
      '---',
      'taskId: t-1',
      'type: dev',
      'goal: x',
      'acceptanceCriteria: y',
      'assignees:',
      '  - s-rd',
      'creator: hrd',
      'status: doing',
      '---',
    ].join('\n'))
    const r = await status(makeCtx({ cwd: dir }), makeAdapters())
    const rd = r.data.tree.find((d) => d.path === 'rd')
    assert.strictEqual(rd.task, 't-1', 'rd 节点应关联到任务 t-1')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cost_report 仅 hr/root，返回纯 token 报告并标注非账单', async () => {
  const dir = makeProject()
  try {
    const r = await costReport(makeCtx({ cwd: dir }), makeAdapters())
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.data.implemented, true)
    assert.strictEqual(r.data.totalTokens, 0)
    assert.deepStrictEqual(r.data.groups, { agent: [], model: [], task: [] })
    assert.strictEqual('estimatedMinutes' in r.data, false)
    assert.match(r.data.note, /非账单/)
    const denied = await costReport(makeCtx({ cwd: dir, callerIsRoot: false, callerSlot: 'rd' }), makeAdapters())
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /仅限 HR 或 root/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pause 二次确认 + 全树 steer；resume 全树 steer', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const root = makeCtx({ cwd: dir })
    const adapters = makeAdapters()

    // 第一次（未确认）：只回显，不投递。
    const p1 = await pause(root, adapters, {})
    assert.strictEqual(p1.ok, true)
    assert.match(p1.message, /确认/)
    assert.strictEqual(adapters.sent.length, 0, '未确认不投递')

    // 确认后：投递全树。
    const p2 = await pause(root, adapters, { confirm: true })
    assert.strictEqual(p2.ok, true)
    assert.strictEqual(adapters.sent.length, DEFAULT_DESCENDANTS.length, '应向全树投递')
    assert.match(adapters.sent[0][0].text, /停机/)

    // resume：再投递全树。
    const r = await resume(root, adapters, {})
    assert.strictEqual(r.ok, true)
    assert.strictEqual(adapters.sent.length, DEFAULT_DESCENDANTS.length * 2, 'resume 应再投递一轮')
    assert.match(adapters.sent[DEFAULT_DESCENDANTS.length][0].text, /恢复/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('propose_roster apply 当 spawn 失败时报告 errors（不再假装成功）', async () => {
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const root = makeCtx({ cwd: dir })
    const adapters = makeAdapters()
    // 让 agents.get 返回 undefined：模拟 parent 非 live agent，导致 ensureRoster 的 spawn 失败。
    adapters.agents.get = () => undefined
    const add = [{ id: 'qa', role: '测试负责人', parent: 'rd', depth: 2, resident: true }]
    await proposeRoster(root, adapters, { add, remove: ['tester'], reason: 'x' })

    const r = await proposeRoster(root, adapters, { apply: true })
    assert.strictEqual(r.ok, true)
    assert.match(r.message, /增 spawn 有 \d+ 个失败/, r.message)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('propose_roster apply「删」有句柄时 dispose 真正销毁（Step 16）', async () => {
  resetRosterHandles()
  const dir = makeProject()
  try {
    await bootstrap(makeCtx({ cwd: dir }), makeAdapters(), {})
    const root = makeCtx({ cwd: dir })
    const adapters = makeAdapters()
    // 模拟 tester 之前被 ensureRoster spawn 过：登记句柄。
    let disposed = null
    registerRosterHandle('tester', {
      childId: 's-tester',
      name: 'tester',
      result: Promise.resolve({}),
      dispose: async () => {
        disposed = 'tester'
      },
    })
    await proposeRoster(root, adapters, { remove: ['tester'], reason: 'x' })
    const r = await proposeRoster(root, adapters, { apply: true })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(disposed, 'tester', '有句柄时应 dispose 真正销毁')
    assert.ok(adapters.interrupted.includes('s-tester'), 'dispose 前先 interrupt 停止当前 turn')
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('org_start_roster：无 confirm 只给预览不 spawn；confirm 后显式拉起 8 角色并通知 PM', async () => {
  const dir = makeProject()
  try {
    resetRosterHandles()
    const adapters = makeAdapters([])
    const root = makeCtx({ cwd: dir })
    const boot = await bootstrap(root, adapters, {})
    assert.strictEqual(boot.ok, true)
    adapters.spawned.length = 0
    adapters.sent.length = 0

    const preview = await startRoster(root, adapters, {})
    assert.strictEqual(preview.ok, true)
    assert.match(preview.message, /请确认/)
    assert.match(preview.preview, /常驻角色/)
    assert.strictEqual(adapters.spawned.length, 0, '未 confirm 不得 spawn')

    const started = await startRoster(root, adapters, { confirm: true })
    assert.strictEqual(started.ok, true)
    assert.strictEqual(adapters.spawned.length, 8, 'confirm 后才显式拉起全部常驻角色')
    assert.match(started.message, /已启动 8 个角色/)
    assert.ok(adapters.sent.some((content) => content[0].text.includes('阶段提案')), '启动后应通知 PM 起草首份阶段提案')

    const nonRoot = await startRoster(makeCtx({ cwd: dir, callerIsRoot: false }), adapters, { confirm: true })
    assert.strictEqual(nonRoot.ok, false)
    assert.match(nonRoot.error, /仅限 root/)
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})
