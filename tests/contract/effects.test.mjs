// effects 契约测试：写操作后的副作用——git commit 审计链 + send_message 通知（§6.1 通知列）。
import { test } from 'node:test'
import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commitWorktree, sendNotification } from '../../packages/org-core/dist/shared/index.js'
import { registerTaskTools } from '../../packages/org-core/dist/tasks/tools.js'
import { registerExecutorTools } from '../../packages/org-core/dist/executors/tools.js'

/** 建一个 git 仓库 + org 项目骨架（isOrgProject 需要 org/layout.yml）。 */
function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), 'org-effects-'))
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' })
  mkdirSync(join(dir, 'org'), { recursive: true })
  writeFileSync(join(dir, 'org', 'layout.yml'), 'version: 1\nslots: []\n')
  return dir
}

function commitCount(dir) {
  return execFileSync('git', ['log', '--oneline'], { cwd: dir, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean).length
}

/** mock adapters：捕获注册的工具 + sendMessage 调用。 */
function makeAdapters(cwd) {
  const defs = []
  const sent = []
  const root = { id: 'root-session' }
  const slotOf = (id) => {
    if (id === 'root-session') return 'hrd'
    if (id === 'session-rd') return 'rd'
    if (id.startsWith('session-exec')) return 'exec'
    return 'rd'
  }
  const adapters = {
    hooks: { registerTool: (def) => { defs.push(def); return () => {} } },
    sessions: { get: (id) => ({ header: { origin: id === 'root-session' ? 'user' : 'subagent' } }) },
    subagent: {
      namesOf: (agent) => ({ self: slotOf(agent.id) }),
      rootOf: () => root,
      resolveName: async (_caller, name) => `session-${name}`,
      sendMessage: async (sender, targetId, content) => {
        sent.push({ sender: sender.id, targetId, text: content[0].text })
        return 'msg-1'
      },
      listDescendants: async () => [],
      startActivation: async (spec) => ({
        childId: `session-${spec.name}`,
        name: spec.name,
        result: Promise.resolve({}),
        dispose: async () => {},
      }),
    },
    workingDirectory: { ensure: async () => cwd },
    agents: { get: (id) => ({ id, status: 'idle' }), statusOf: () => 'idle' },
    permission: { setFullAccess: () => {} },
  }
  return { defs, sent, adapters }
}

test('commitWorktree 在 git 仓库生成 commit', () => {
  const dir = makeProject()
  try {
    writeFileSync(join(dir, 'a.txt'), 'hi')
    commitWorktree(dir, 'test commit')
    assert.strictEqual(
      execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim(),
      'test commit',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('commitWorktree 非 git 目录不抛错（best-effort）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-effects-'))
  try {
    writeFileSync(join(dir, 'a.txt'), 'hi')
    commitWorktree(dir, 'x') // 不应抛错
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('sendNotification 解析 root / slot / session 三种目标', async () => {
  const root = { id: 'root-session' }
  const sent = []
  const adapters = {
    subagent: {
      resolveName: async (_caller, name) => `session-${name}`,
      sendMessage: async (_sender, targetId, content) => {
        sent.push({ targetId, text: content[0].text })
      },
    },
  }
  await sendNotification(adapters, root, { kind: 'root' }, 'hi root')
  await sendNotification(adapters, root, { kind: 'slot', slot: 'rd' }, 'hi rd')
  await sendNotification(adapters, root, { kind: 'session', id: 'session-x' }, 'hi x')
  assert.deepStrictEqual(sent.map((s) => s.targetId), ['root-session', 'session-rd', 'session-x'])
  assert.strictEqual(sent[1].text, 'hi rd')
})

test('org_assign_task 改派后通知新执行者（org/task-assigned）', async () => {
  const dir = makeProject()
  try {
    const m = makeAdapters(dir)
    registerTaskTools(m.adapters)
    const assignDef = m.defs.find((d) => d.name === 'org_assign_task')

    // rd 创建任务（无 assignee，不通知）。
    await assignDef.execute(
      { taskId: 'task-1', type: 'dev', goal: 'x', acceptanceCriteria: 'y' },
      { agent: { id: 'session-rd' } },
    )
    // root 改派给执行者（触发通知）。
    await assignDef.execute({ taskId: 'task-1', assignee: 'session-exec-1' }, { agent: { id: 'root-session' } })

    assert.strictEqual(m.sent.length, 1)
    assert.strictEqual(m.sent[0].targetId, 'session-exec-1')
    assert.match(m.sent[0].text, /task-1/)
    assert.strictEqual(commitCount(dir), 2, '创建 + 改派各一次 git commit')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('org_submit_spec 提交后通知 rd（org/spec-submitted）', async () => {
  const dir = makeProject()
  try {
    const m = makeAdapters(dir)
    registerTaskTools(m.adapters)
    registerExecutorTools(m.adapters)
    const assignDef = m.defs.find((d) => d.name === 'org_assign_task')
    const spawnDef = m.defs.find((d) => d.name === 'org_spawn_executor')
    const submitDef = m.defs.find((d) => d.name === 'org_submit_spec')

    // rd 创建任务 + spawn 执行者（mock startActivation 登记句柄）。
    await assignDef.execute(
      { taskId: 'task-1', type: 'dev', goal: 'x', acceptanceCriteria: 'y' },
      { agent: { id: 'session-rd' } },
    )
    const spawned = await spawnDef.execute({}, { agent: { id: 'session-rd' } })
    // 执行者提交 spec → 通知 rd（用 spawn 返回的真实 executorId 作为调用者）。
    await submitDef.execute({ taskId: 'task-1', summary: '设计说明' }, { agent: { id: spawned.executorId } })

    const rdNotify = m.sent.find((s) => s.targetId === 'session-rd')
    assert.ok(rdNotify, '应通知 rd')
    assert.match(rdNotify.text, /spec/)
    assert.ok(commitCount(dir) >= 2, '写任务卡 + spec 均有 git commit')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
