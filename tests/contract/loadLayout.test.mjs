// loadLayout 单元测试：验证「读 org/layout.yml 解析建树、缺失才回退 DEFAULT_LAYOUT、非法/坏形状不静默回退」。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadLayout } from '../../packages/org-core/dist/roster/loadLayout.js'
import { DEFAULT_LAYOUT } from '../../packages/org-core/dist/roster/layout.js'

/** 建临时项目目录；yamlText 为 undefined 时不创建 org/layout.yml。 */
function makeProject(yamlText) {
  const dir = mkdtempSync(join(tmpdir(), 'org-layout-'))
  if (yamlText !== undefined) {
    mkdirSync(join(dir, 'org'), { recursive: true })
    writeFileSync(join(dir, 'org', 'layout.yml'), yamlText, 'utf8')
  }
  return dir
}

test('有 layout.yml 时按文件建树（source=file）', () => {
  const dir = makeProject(
    [
      'version: 1',
      'slots:',
      '  - id: rd',
      '    role: 研发总监',
      '    parent: hrd',
      '    depth: 1',
      '    resident: true',
      '  - id: arch',
      '    role: 架构师',
      '    parent: rd',
      '    depth: 2',
      '    resident: true',
    ].join('\n'),
  )
  try {
    const r = loadLayout(dir)
    assert.ok(r.ok, '应解析成功')
    assert.strictEqual(r.source, 'file')
    assert.strictEqual(r.layout.slots.length, 2, '应读文件而非 DEFAULT_LAYOUT（默认是 8 个）')
    assert.deepStrictEqual(
      r.layout.slots.map((s) => s.id),
      ['rd', 'arch'],
    )
    assert.strictEqual(r.layout.models, undefined, '旧 layout 没有 models 时保持 undefined（回退默认）')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('无 layout.yml 时回退 DEFAULT_LAYOUT（source=default）', () => {
  const dir = makeProject(undefined)
  try {
    const r = loadLayout(dir)
    assert.ok(r.ok)
    assert.strictEqual(r.source, 'default')
    assert.deepStrictEqual(r.layout, DEFAULT_LAYOUT)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('非法 YAML → ok:false，不静默回退', () => {
  const dir = makeProject('version: [未闭合\nslots:')
  try {
    const r = loadLayout(dir)
    assert.strictEqual(r.ok, false)
    assert.ok(r.error.includes('解析失败'), r.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('version 不支持 → ok:false', () => {
  const dir = makeProject('version: 2\nslots: []')
  try {
    const r = loadLayout(dir)
    assert.strictEqual(r.ok, false)
    assert.ok(r.error.includes('version'), r.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('字段类型错误 → ok:false', () => {
  const dir = makeProject(
    [
      'version: 1',
      'slots:',
      '  - id: rd',
      '    role: 研发总监',
      '    parent: hrd',
      '    depth: not-a-number',
      '    resident: true',
    ].join('\n'),
  )
  try {
    const r = loadLayout(dir)
    assert.strictEqual(r.ok, false)
    assert.ok(r.error.includes('类型错误'), r.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('语义校验失败（重名）→ ok:false', () => {
  const dir = makeProject(
    [
      'version: 1',
      'slots:',
      '  - id: rd',
      '    role: a',
      '    parent: hrd',
      '    depth: 1',
      '    resident: true',
      '  - id: rd',
      '    role: b',
      '    parent: hrd',
      '    depth: 1',
      '    resident: true',
    ].join('\n'),
  )
  try {
    const r = loadLayout(dir)
    assert.strictEqual(r.ok, false)
    assert.ok(r.error.includes('校验失败'), r.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('models 节：读入角色的 model / reasoningEffort 覆盖', () => {
  const dir = makeProject(
    [
      'version: 1',
      'slots:',
      '  - id: rd',
      '    role: 研发总监',
      '    parent: hrd',
      '    depth: 1',
      '    resident: true',
      'models:',
      '  rd:',
      '    model: custom-model',
      '    reasoningEffort: max',
      '  exec:',
      '    reasoningEffort: low',
    ].join('\n'),
  )
  try {
    const r = loadLayout(dir)
    assert.ok(r.ok, r.error)
    assert.deepStrictEqual(r.layout.models.rd, { model: 'custom-model', reasoningEffort: 'max' })
    assert.deepStrictEqual(r.layout.models.exec, { reasoningEffort: 'low' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('models 节的非法推理强度 → ok:false', () => {
  const dir = makeProject(
    [
      'version: 1',
      'slots:',
      '  - id: rd',
      '    role: 研发总监',
      '    parent: hrd',
      '    depth: 1',
      '    resident: true',
      'models:',
      '  rd:',
      '    reasoningEffort: turbo',
    ].join('\n'),
  )
  try {
    const r = loadLayout(dir)
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /reasoningEffort/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
