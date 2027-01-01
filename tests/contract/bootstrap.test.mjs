// bootstrap 契约测试：模板展开（项目 / 团队规范）+ 三场景分叉 + 建树 + local-first。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expandTemplate, TEAM_REPO_DIR } from '../../packages/org-core/dist/templates/index.js'
import { bootstrap } from '../../packages/org-core/dist/ops/service.js'
import { resetRosterHandles } from '../../packages/org-core/dist/roster/handles.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-boot-'))
}

function makeCtx(cwd, overrides = {}) {
  return {
    cwd,
    callerId: 'root-session',
    callerIsRoot: true,
    callerSlot: 'hrd',
    callerAgent: { id: 'root-session' },
    now: () => new Date('2026-12-19T12:00:00.000Z').toISOString(),
    ...overrides,
  }
}

/** 空树 mock：listDescendants 返回空 → ensureRoster 会 spawn 全部槽位。 */
function makeAdapters() {
  const spawned = []
  const sent = []
  return {
    spawned,
    sent,
    subagent: {
      rootOf: () => ({ id: 'root-session' }),
      listDescendants: async () => [],
      sendMessage: async (_sender, targetId, content) => {
        sent.push({ targetId, text: content[0].text })
        return 'msg'
      },
      startActivation: async (spec) => {
        spawned.push(spec.name)
        return { childId: `new-${spec.name}`, name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
      },
    },
    agents: {
      get: (id) => ({ id, status: 'idle' }),
    },
  }
}

test('全新项目（都 null）：展开模板 + 建树 8 角色 + org 骨架', async () => {
  resetRosterHandles()
  const dir = makeProject()
  try {
    const adapters = makeAdapters()
    const r = await bootstrap(makeCtx(dir), adapters, {})
    assert.strictEqual(r.ok, true)
    assert.match(r.message, /已建树 8 个角色/, r.message)
    assert.ok(
      adapters.sent.some((s) => s.targetId === 'new-pm' && s.text.includes('阶段提案')),
      'bootstrap 后应自动通知 PM 起草第一份阶段提案（AO-002 的启动触发）',
    )
    // 项目模板展开。
    assert.ok(existsSync(join(dir, 'docs', 'prd.md')), '项目 docs/prd.md 应展开')
    assert.ok(existsSync(join(dir, 'docs', 'devops.md')), '项目 docs/devops.md 应展开')
    assert.ok(existsSync(join(dir, 'rules', 'global.md')), '项目 rules/global.md 应展开')
    const prdText = readFileSync(join(dir, 'docs', 'prd.md'), 'utf8')
    for (const section of ['约束', '成功标准', '非功能需求', '术语表', '项目元信息']) {
      assert.ok(prdText.includes(section), 'prd.md 模板应含栏目：' + section)
    }
    const layoutText = readFileSync(join(dir, 'org', 'layout.yml'), 'utf8')
    assert.match(layoutText, /models:/, 'layout.yml 应含 models 配置')
    assert.match(layoutText, /reasoningEffort:/, 'layout.yml 应含 reasoningEffort')
    // 团队规范模板展开（roles seed + baselines + prices）。
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'rd.md')), 'roles seed rd.md 应落本地')
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'tester.md')), 'roles seed tester.md 应落本地')
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'global.md')), '团队规范 global.md 应落本地')
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'baselines', 'coding.md')), 'baselines 应落本地')
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'prices.yml')), 'prices.yml 应落本地')
    // org 骨架。
    assert.ok(existsSync(join(dir, 'org', 'layout.yml')), 'layout.yml 应生成')
    assert.ok(existsSync(join(dir, 'org', 'tools.yml')), 'tools.yml 应生成')
    assert.ok(existsSync(join(dir, 'rules', 'roles')), '项目 rules/roles 目录应建')
    assert.ok(existsSync(join(dir, 'rules', 'paths')), '项目 rules/paths 目录应建')
    assert.ok(existsSync(join(dir, 'docs', 'requirements')), 'docs/requirements 目录应建')
    // tools.yml 记录团队规范仓库相对路径。
    const tools = readFileSync(join(dir, 'org', 'tools.yml'), 'utf8')
    assert.match(tools, /teamRepo: \.\/team-repo/)
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('已有项目（projectRepo）：clone 项目仓库，不展开项目模板', async () => {
  resetRosterHandles()
  const dir = makeProject()
  try {
    const calls = []
    const r = await bootstrap(
      makeCtx(dir),
      makeAdapters(),
      { projectRepo: 'https://x/proj.git' },
      { cloneRepo: (url, dest) => calls.push([url, dest]) },
    )
    assert.strictEqual(r.ok, true)
    assert.ok(
      calls.some((c) => c[0] === 'https://x/proj.git' && c[1] === dir),
      '应 clone 项目仓库到 cwd',
    )
    assert.ok(!existsSync(join(dir, 'docs', 'prd.md')), '已有项目不应展开项目模板')
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'rd.md')), '团队规范仍应展开')
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('已有团队规范仓库（teamRepo）：clone，不重展开 seed', async () => {
  resetRosterHandles()
  const dir = makeProject()
  try {
    const calls = []
    const r = await bootstrap(
      makeCtx(dir),
      makeAdapters(),
      { teamRepo: 'https://x/team.git' },
      { cloneRepo: (url, dest) => calls.push([url, dest]) },
    )
    assert.strictEqual(r.ok, true)
    assert.ok(
      calls.some((c) => c[0] === 'https://x/team.git' && c[1] === join(dir, TEAM_REPO_DIR)),
      '应 clone 团队规范仓库到 team-repo 目录',
    )
    assert.ok(!existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'rd.md')), '已有团队规范不应重展开 seed')
    assert.ok(existsSync(join(dir, 'docs', 'prd.md')), '项目模板仍应展开')
  } finally {
    resetRosterHandles()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('local-first：已存在文件不覆盖，overwrite=true 才覆盖', () => {
  const dir = makeProject()
  try {
    const rdRel = join('rules', 'roles', 'rd.md')
    const r1 = expandTemplate('team-repo', dir)
    assert.ok(r1.copied.includes(rdRel), `首次展开应复制 ${rdRel}`)
    writeFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'CUSTOM', 'utf8')
    const r2 = expandTemplate('team-repo', dir)
    assert.ok(r2.skipped.includes(rdRel), '已存在文件应被跳过')
    assert.strictEqual(readFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'utf8'), 'CUSTOM', '本地改动应保留')
    expandTemplate('team-repo', dir, true)
    assert.notStrictEqual(readFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'utf8'), 'CUSTOM', 'overwrite 应覆盖')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
