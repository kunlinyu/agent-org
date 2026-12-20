// rules 模块单元测试：规范文件读取 + 合并 + 路径切片 + 组装。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  composePrompt,
  readGlobal,
  readPathSlices,
  readRole,
  readRuleFile,
  resolveTeamRepo,
  ruleDirs,
} from '../../packages/org-core/dist/rules/index.js'

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'org-rules-'))
  const teamRules = join(root, 'team-repo', 'rules')
  mkdirSync(join(teamRules, 'roles'), { recursive: true })
  mkdirSync(join(teamRules, 'paths', 'src'), { recursive: true })
  writeFileSync(join(teamRules, 'global.md'), '# 团队全局\n规则A', 'utf8')
  writeFileSync(join(teamRules, 'roles', 'rd.md'), '# 团队 rd\n职责A', 'utf8')
  writeFileSync(join(teamRules, 'paths', 'index.md'), '# 团队根切片', 'utf8')
  writeFileSync(join(teamRules, 'paths', 'src', 'index.md'), '# 团队 src 切片', 'utf8')

  const projRules = join(root, 'rules')
  mkdirSync(join(projRules, 'roles'), { recursive: true })
  mkdirSync(join(projRules, 'paths', 'src', 'utils'), { recursive: true })
  writeFileSync(join(projRules, 'global.md'), '# 项目全局\n规则B', 'utf8')
  writeFileSync(join(projRules, 'roles', 'rd.md'), '# 项目 rd\n职责B', 'utf8')
  writeFileSync(join(projRules, 'paths', 'index.md'), '# 项目根切片', 'utf8')
  writeFileSync(join(projRules, 'paths', 'src', 'index.md'), '# 项目 src 切片', 'utf8')
  writeFileSync(join(projRules, 'paths', 'src', 'utils', 'index.md'), '# 项目 src/utils 切片', 'utf8')

  mkdirSync(join(root, 'org'), { recursive: true })
  writeFileSync(join(root, 'org', 'tools.yml'), 'teamRepo: ./team-repo\n', 'utf8')
  return root
}

test('resolveTeamRepo 读 org/tools.yml 的 teamRepo 相对路径', () => {
  const root = makeFixture()
  try {
    assert.strictEqual(resolveTeamRepo(root), join(root, 'team-repo'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('resolveTeamRepo 缺失 tools.yml 时回退默认 team-repo/', () => {
  const root = mkdtempSync(join(tmpdir(), 'org-rules-'))
  try {
    assert.strictEqual(resolveTeamRepo(root), join(root, 'team-repo'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readRuleFile 缺失返回 undefined，存在原样读入', () => {
  const root = makeFixture()
  try {
    assert.strictEqual(readRuleFile(join(root, 'rules', 'nope.md')), undefined)
    assert.strictEqual(readRuleFile(join(root, 'rules', 'global.md')), '# 项目全局\n规则B')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readGlobal 团队在前、项目在后合并', () => {
  const root = makeFixture()
  try {
    const global = readGlobal(ruleDirs(root))
    assert.ok(global.includes('团队全局'), '含团队全局')
    assert.ok(global.includes('项目全局'), '含项目全局')
    assert.ok(global.indexOf('团队全局') < global.indexOf('项目全局'), '团队在前')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readRole 按角色合并团队 + 项目覆盖', () => {
  const root = makeFixture()
  try {
    const role = readRole(ruleDirs(root), 'rd')
    assert.ok(role.includes('团队 rd'))
    assert.ok(role.includes('项目 rd'))
    assert.ok(role.indexOf('团队 rd') < role.indexOf('项目 rd'), '团队在前')
    // 未定义角色 → 空串。
    assert.strictEqual(readRole(ruleDirs(root), 'ghost'), '')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readPathSlices 从根到叶逐层匹配，团队在前项目在后', () => {
  const root = makeFixture()
  try {
    const slices = readPathSlices(ruleDirs(root), 'src/utils')
    const order = ['团队根切片', '项目根切片', '团队 src 切片', '项目 src 切片', '项目 src/utils 切片']
    for (const item of order) assert.ok(slices.includes(item), `含 ${item}`)
    // 团队没有 src/utils 切片，只有项目有。
    assert.ok(!slices.includes('团队 src/utils 切片'))
    // 顺序：根 → src → src/utils。
    assert.ok(slices.indexOf('团队根切片') < slices.indexOf('团队 src 切片'))
    assert.ok(slices.indexOf('团队 src 切片') < slices.indexOf('项目 src/utils 切片'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('readPathSlices 根级 relPath 只匹配 index.md', () => {
  const root = makeFixture()
  try {
    const slices = readPathSlices(ruleDirs(root), '')
    assert.ok(slices.includes('团队根切片'))
    assert.ok(slices.includes('项目根切片'))
    assert.ok(!slices.includes('src 切片'), '根级不匹配子目录切片')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('composePrompt 空段跳过对应小节', () => {
  const full = composePrompt({ identity: '我是谁', global: '全局', role: '职责', paths: '路径' })
  assert.ok(full.includes('## 全局规范'))
  assert.ok(full.includes('## 角色职责'))
  assert.ok(full.includes('## 路径规范'))

  const onlyIdentity = composePrompt({ identity: '我是谁' })
  assert.strictEqual(onlyIdentity, '我是谁')
  assert.ok(!onlyIdentity.includes('## 全局规范'))
})
