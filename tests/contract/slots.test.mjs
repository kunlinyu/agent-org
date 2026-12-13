// slots 契约测试：槽位目录（执行者独立 clone）的创建/复用/重置/降级/幂等。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureSlot, slotDir, SLOTS_DIR } from '../../packages/org-core/dist/slots/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-slots-'))
}

test('非 git 项目降级返回 cwd，不 clone', () => {
  const dir = makeProject()
  try {
    const r = ensureSlot(dir, 'exec-1')
    assert.strictEqual(r, dir, '非 git 项目应返回项目 cwd')
    assert.strictEqual(existsSync(join(dir, SLOTS_DIR)), false, '不应创建 slots 目录')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('git 项目首次 spawn：clone 项目仓库到槽位目录', () => {
  const dir = makeProject()
  try {
    mkdirSync(join(dir, '.git')) // 模拟 git 仓库
    const calls = []
    const r = ensureSlot(dir, 'exec-1', {
      clone: (src, dest) => calls.push(['clone', src, dest]),
      reset: () => calls.push(['reset']),
    })
    assert.strictEqual(r, slotDir(dir, 'exec-1'))
    assert.strictEqual(calls.length, 1)
    assert.strictEqual(calls[0][0], 'clone')
    assert.strictEqual(calls[0][1], dir, 'clone 源应为项目目录')
    assert.strictEqual(calls[0][2], slotDir(dir, 'exec-1'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('git 项目复用：已有槽位目录 → reset 到主干', () => {
  const dir = makeProject()
  try {
    mkdirSync(join(dir, '.git'))
    mkdirSync(join(dir, SLOTS_DIR, 'exec-1'), { recursive: true })
    const calls = []
    const r = ensureSlot(dir, 'exec-1', {
      clone: () => calls.push(['clone']),
      reset: (d) => calls.push(['reset', d]),
    })
    assert.strictEqual(r, slotDir(dir, 'exec-1'))
    assert.deepStrictEqual(calls, [['reset', slotDir(dir, 'exec-1')]])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reset 失败删目录重建（幂等）', () => {
  const dir = makeProject()
  try {
    mkdirSync(join(dir, '.git'))
    mkdirSync(join(dir, SLOTS_DIR, 'exec-1'), { recursive: true })
    const calls = []
    const r = ensureSlot(dir, 'exec-1', {
      clone: (_src, dest) => calls.push(['clone', dest]),
      reset: () => {
        throw new Error('boom')
      },
    })
    assert.strictEqual(r, slotDir(dir, 'exec-1'))
    assert.deepStrictEqual(calls, [['clone', slotDir(dir, 'exec-1')]], 'reset 失败应删目录重建')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('首次 clone 后 .gitignore 追加 slots/', () => {
  const dir = makeProject()
  try {
    mkdirSync(join(dir, '.git'))
    ensureSlot(dir, 'exec-1', { clone: () => {}, reset: () => {} })
    const text = readFileSync(join(dir, '.gitignore'), 'utf8')
    assert.match(text, /slots\//)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
