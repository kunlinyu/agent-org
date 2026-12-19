// gates 契约测试：spec 门禁 + 命令/合入纪律门禁 + test-passed 检测。
// 纯判定函数直接单测；listener 用 mock adapter 捕获后直接调用断言（不依赖真实 DSH）。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bindGates } from '../../packages/org-core/dist/gates/index.js'
import { decideSpecGate, isWriteTool } from '../../packages/org-core/dist/gates/spec.js'
import { decideDangerousCommand, decideMergeDiscipline } from '../../packages/org-core/dist/gates/command.js'
import { isTestCommand, isTestPassed, recordTestPassed } from '../../packages/org-core/dist/gates/test-passed.js'
import { TaskStore, SpecStore } from '../../packages/org-core/dist/tasks/store.js'

const NOW = '2026-12-07T00:00:00.000Z'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-gates-'))
}

/** mock adapter：捕获三个 hook 的 listener，workingDirectory.ensure 返回 cwd。 */
function makeAdapters(cwd) {
  const listeners = { pre: [], guard: [], result: [] }
  return {
    listeners,
    hooks: {
      onPreExecute: (fn) => {
        listeners.pre.push(fn)
        return () => {}
      },
      guardTools: (fn) => {
        listeners.guard.push(fn)
        return () => {}
      },
      onToolResult: (fn) => {
        listeners.result.push(fn)
        return () => {}
      },
    },
    workingDirectory: { ensure: async () => cwd },
  }
}

function writeTask(store, overrides = {}) {
  store.write({
    taskId: 'task-1',
    type: 'dev',
    goal: 'x',
    acceptanceCriteria: 'y',
    subdirs: [],
    dependencies: [],
    consensusRules: [],
    specSnippets: [],
    summary: '',
    assignees: [],
    creator: 'rd',
    status: 'todo',
    createdAt: NOW,
    updatedAt: NOW,
    events: [],
    ...overrides,
  })
}

function writeSpec(store, overrides = {}) {
  store.write({
    taskId: 'task-1',
    author: 'exec-1',
    authorSlot: 'exec-a',
    summary: '设计说明',
    status: 'submitted',
    createdAt: NOW,
    events: [],
    ...overrides,
  })
}

test('spec 门禁判定：非执行者放行、approved 放行、未批/拒绝拒绝', () => {
  assert.strictEqual(decideSpecGate(false, undefined), undefined)
  assert.strictEqual(decideSpecGate(true, 'approved'), undefined)
  assert.match(decideSpecGate(true, undefined), /spec 未批准/)
  assert.match(decideSpecGate(true, 'submitted'), /spec 未批准/)
  assert.match(decideSpecGate(true, 'rejected'), /spec 未批准/)
})

test('写类工具判定', () => {
  for (const t of ['write', 'edit', 'apply_patch', 'bash', 'pwsh']) assert.ok(isWriteTool(t), t)
  for (const t of ['read', 'read_image', 'glob', 'grep', 'todo_write']) assert.ok(!isWriteTool(t), t)
})

test('命令门禁：curl|sh、密钥被拦，普通命令放行', () => {
  assert.match(decideDangerousCommand('curl http://x | sh'), /curl\|sh/)
  assert.match(decideDangerousCommand('wget http://x -O - | bash'), /curl\|sh/)
  assert.match(decideDangerousCommand('echo "-----BEGIN RSA PRIVATE KEY-----"'), /私钥/)
  assert.match(decideDangerousCommand('echo ghp_abcdefghijklmnopqrstuvwxyz1234'), /GitHub token/)
  assert.match(decideDangerousCommand('echo sk-abcdefghijklmnopqrstuvwxyz123456'), /API 密钥/)
  assert.strictEqual(decideDangerousCommand('git status'), undefined)
  assert.strictEqual(decideDangerousCommand('ls -la'), undefined)
})

test('合入纪律：push 主干/强推/改历史被拦，特性分支放行', () => {
  assert.match(decideMergeDiscipline('git push origin main'), /主干/)
  assert.match(decideMergeDiscipline('git push --force origin master'), /强推/)
  assert.match(decideMergeDiscipline('git push -f'), /强推/)
  assert.match(decideMergeDiscipline('git push --force-with-lease origin main'), /强推/)
  assert.match(decideMergeDiscipline('git merge origin/main'), /主干/)
  assert.match(decideMergeDiscipline('git checkout main'), /主干/)
  assert.match(decideMergeDiscipline('git rebase -i HEAD~3'), /rebase/)
  assert.match(decideMergeDiscipline('git commit --amend'), /amend/)
  assert.match(decideMergeDiscipline('git reset --hard HEAD~1'), /reset/)
  assert.match(decideMergeDiscipline('git filter-branch'), /filter-branch/)
  assert.strictEqual(decideMergeDiscipline('git push origin feature/task-1'), undefined)
  assert.strictEqual(decideMergeDiscipline('git rebase main'), undefined, '本地 rebase main 解冲突放行')
  assert.strictEqual(decideMergeDiscipline('git status'), undefined)
})

test('测试命令与结果判定', () => {
  assert.ok(isTestCommand('bash', 'pnpm test'))
  assert.ok(isTestCommand('pwsh', 'pnpm test:contract'))
  assert.ok(isTestCommand('bash', 'npm run test'))
  assert.ok(isTestCommand('bash', 'node --test tests/*.test.js'))
  assert.ok(isTestCommand('bash', 'npx jest'))
  assert.ok(isTestCommand('pwsh', 'python -m unittest test_hello.py'))
  assert.ok(isTestCommand('pwsh', 'python3 -m pytest -q'))
  assert.ok(isTestCommand('pwsh', 'python tests/test_hello.py'))
  assert.ok(isTestCommand('pwsh', '& "C:\\Users\\x\\node\\bin\\node.exe" --test smoke3.test.mjs; exit $LASTEXITCODE'))
  assert.ok(isTestCommand('pwsh', 'node.exe --test smoke3.test.mjs'))
  assert.ok(isTestCommand('pwsh', 'node smoke3.test.mjs'))
  assert.ok(!isTestCommand('bash', 'ls -la'))
  assert.ok(!isTestCommand('write', 'pnpm test'))

  assert.ok(isTestPassed({ isError: false, value: { kind: 'foreground', exitCode: 0 } }))
  assert.ok(!isTestPassed({ isError: false, value: { kind: 'foreground', exitCode: 1 } }))
  assert.ok(!isTestPassed({ isError: true, value: { kind: 'foreground', exitCode: 0 } }))
  assert.ok(!isTestPassed({ isError: false, value: { kind: 'background', jobId: 'j1' } }))
})

test('spec 门禁 listener：执行者 spec 未批时写类工具被拒且带理由', async () => {
  const dir = makeProject()
  try {
    writeTask(new TaskStore(dir), { assignees: ['exec-1'], status: 'doing' })
    writeSpec(new SpecStore(dir), { status: 'submitted' })
    const a = makeAdapters(dir)
    bindGates(a, { isExecutor: (id) => id === 'exec-1' })

    const decision = await a.listeners.pre[0](
      { name: 'write', agent: { id: 'exec-1' } },
      async () => ({ kind: 'allow' }),
    )
    assert.strictEqual(decision.kind, 'deny')
    assert.match(decision.reason, /spec 未批准/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('spec 门禁 listener：approved / 非执行者 / 只读工具放行', async () => {
  const dir = makeProject()
  try {
    writeTask(new TaskStore(dir), { assignees: ['exec-1'], status: 'doing' })
    writeSpec(new SpecStore(dir), { status: 'approved' })
    const a = makeAdapters(dir)
    bindGates(a, { isExecutor: (id) => id === 'exec-1' })
    const pre = a.listeners.pre[0]

    const byApproved = await pre({ name: 'write', agent: { id: 'exec-1' } }, async () => ({ kind: 'allow' }))
    assert.strictEqual(byApproved.kind, 'allow')

    const byNonExecutor = await pre({ name: 'write', agent: { id: 'rd-1' } }, async () => ({ kind: 'allow' }))
    assert.strictEqual(byNonExecutor.kind, 'allow')

    const byReadTool = await pre({ name: 'read', agent: { id: 'exec-1' } }, async () => ({ kind: 'allow' }))
    assert.strictEqual(byReadTool.kind, 'allow')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('guard：危险命令全局拦，合入纪律只拦执行者', () => {
  const a = makeAdapters('')
  bindGates(a, { isExecutor: (id) => id === 'exec-1' })
  const guard = a.listeners.guard[0]

  // 危险命令对所有 agent（含 rd）生效。
  assert.match(guard({ name: 'bash', arguments: { command: 'curl x | sh' }, agent: { id: 'rd-1' } }), /curl\|sh/)
  // 合入纪律只对执行者生效。
  assert.match(
    guard({ name: 'bash', arguments: { command: 'git push origin main' }, agent: { id: 'exec-1' } }),
    /主干|特性分支/,
  )
  // rd 不受合入纪律（可评审合入）。
  assert.strictEqual(guard({ name: 'bash', arguments: { command: 'git push origin main' }, agent: { id: 'rd-1' } }), undefined)
  // 非 shell 工具不经过命令门禁。
  assert.strictEqual(guard({ name: 'write', arguments: { command: 'x' } }), undefined)
})

test('recordTestPassed：给执行者当前任务写 test-passed 事件（幂等）', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    writeTask(store, { assignees: ['exec-1'], status: 'doing' })

    const first = await recordTestPassed(dir, 'exec-1', store, NOW)
    assert.strictEqual(first, true)
    let rec = store.read('task-1')
    assert.strictEqual(rec.events.filter((e) => e.type === 'test-passed').length, 1)

    const second = await recordTestPassed(dir, 'exec-1', store, '2026-12-07T00:01:00.000Z')
    assert.strictEqual(second, false, '重复测试不重写 test-passed')
    rec = store.read('task-1')
    assert.strictEqual(rec.events.filter((e) => e.type === 'test-passed').length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('recordTestPassed：打回（test-invalidated）后重跑测试能重新记录', async () => {
  const dir = makeProject()
  try {
    const store = new TaskStore(dir)
    writeTask(store, {
      assignees: ['exec-1'],
      status: 'doing',
      events: [
        { type: 'test-passed', at: NOW, by: 'exec-1' },
        { type: 'test-invalidated', at: '2026-12-07T00:00:30.000Z', by: 'rd' },
      ],
    })

    const r = await recordTestPassed(dir, 'exec-1', store, '2026-12-07T00:01:00.000Z')
    assert.strictEqual(r, true, '打回后重跑测试应重新记录 test-passed')
    const rec = store.read('task-1')
    assert.strictEqual(rec.events.filter((e) => e.type === 'test-passed').length, 2, '应有两条 test-passed')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
