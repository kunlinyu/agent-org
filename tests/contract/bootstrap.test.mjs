// bootstrap 契约测试：模板展开（项目 / 团队规范）+ 三场景分叉 + local-first。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expandTemplate, TEAM_REPO_DIR } from '../../packages/org-core/dist/templates/index.js'
import { bootstrap } from '../../packages/org-core/dist/ops/service.js'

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

test('全新项目（都 null）：展开项目模板 + 团队规范模板（roles seed）+ org 骨架', () => {
  const dir = makeProject()
  try {
    const r = bootstrap(makeCtx(dir), {})
    assert.strictEqual(r.ok, true)
    // 项目模板展开。
    assert.ok(existsSync(join(dir, 'docs', 'prd.md')), '项目 docs/prd.md 应展开')
    assert.ok(existsSync(join(dir, 'rules', 'global.md')), '项目 rules/global.md 应展开')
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
    rmSync(dir, { recursive: true, force: true })
  }
})

test('已有项目（projectRepo）：clone 项目仓库，不展开项目模板', () => {
  const dir = makeProject()
  try {
    const calls = []
    const r = bootstrap(makeCtx(dir), { projectRepo: 'https://x/proj.git' }, {
      cloneRepo: (url, dest) => calls.push([url, dest]),
    })
    assert.strictEqual(r.ok, true)
    assert.ok(
      calls.some((c) => c[0] === 'https://x/proj.git' && c[1] === dir),
      '应 clone 项目仓库到 cwd',
    )
    // 未展开项目模板（docs/prd.md 不存在）。
    assert.ok(!existsSync(join(dir, 'docs', 'prd.md')), '已有项目不应展开项目模板')
    // 团队规范仍本地新建展开。
    assert.ok(existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'rd.md')), '团队规范仍应展开')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('已有团队规范仓库（teamRepo）：clone，不重展开 seed', () => {
  const dir = makeProject()
  try {
    const calls = []
    const r = bootstrap(makeCtx(dir), { teamRepo: 'https://x/team.git' }, {
      cloneRepo: (url, dest) => calls.push([url, dest]),
    })
    assert.strictEqual(r.ok, true)
    assert.ok(
      calls.some((c) => c[0] === 'https://x/team.git' && c[1] === join(dir, TEAM_REPO_DIR)),
      '应 clone 团队规范仓库到 team-repo 目录',
    )
    // 未展开团队规范模板（roles seed 不存在）。
    assert.ok(!existsSync(join(dir, TEAM_REPO_DIR, 'rules', 'roles', 'rd.md')), '已有团队规范不应重展开 seed')
    // 项目模板仍本地新建展开。
    assert.ok(existsSync(join(dir, 'docs', 'prd.md')), '项目模板仍应展开')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('local-first：已存在文件不覆盖，overwrite=true 才覆盖', () => {
  const dir = makeProject()
  try {
    const rdRel = join('rules', 'roles', 'rd.md')
    const r1 = expandTemplate('team-repo', dir)
    assert.ok(r1.copied.includes(rdRel), `首次展开应复制 ${rdRel}`)
    // 本地改写。
    writeFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'CUSTOM', 'utf8')
    // 再次展开：不覆盖。
    const r2 = expandTemplate('team-repo', dir)
    assert.ok(r2.skipped.includes(rdRel), '已存在文件应被跳过')
    assert.strictEqual(readFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'utf8'), 'CUSTOM', '本地改动应保留')
    // overwrite=true：覆盖。
    expandTemplate('team-repo', dir, true)
    assert.notStrictEqual(readFileSync(join(dir, 'rules', 'roles', 'rd.md'), 'utf8'), 'CUSTOM', 'overwrite 应覆盖')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
