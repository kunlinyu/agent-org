// git 契约测试：resolveMainBranch 探测 origin remote + 主干分支（main 优先、master 兜底）。
import { test } from 'node:test'
import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveMainBranch } from '../../packages/org-core/dist/shared/git.js'

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

/** 建一个临时 git 仓库，HEAD 指向 branchName 并提交一次。 */
function makeRepo(branchName) {
  const dir = mkdtempSync(join(tmpdir(), 'org-git-'))
  git(dir, 'init')
  git(dir, 'symbolic-ref', 'HEAD', `refs/heads/${branchName}`)
  writeFileSync(join(dir, 'a.txt'), 'x')
  git(dir, 'add', '-A')
  git(dir, '-c', 'user.email=a@b.c', '-c', 'user.name=t', 'commit', '-m', 'init')
  return dir
}

test('main 优先：有 origin + main → main', () => {
  const dir = makeRepo('main')
  try {
    git(dir, 'remote', 'add', 'origin', 'https://example.com/r.git')
    assert.strictEqual(resolveMainBranch(dir), 'main')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('master 兜底：无 main 有 master → master', () => {
  const dir = makeRepo('master')
  try {
    git(dir, 'remote', 'add', 'origin', 'https://example.com/r.git')
    assert.strictEqual(resolveMainBranch(dir), 'master')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('无 origin remote → 抛错', () => {
  const dir = makeRepo('main')
  try {
    assert.throws(() => resolveMainBranch(dir), /origin/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('无 main 也无 master → 抛错', () => {
  const dir = makeRepo('dev')
  try {
    git(dir, 'remote', 'add', 'origin', 'https://example.com/r.git')
    assert.throws(() => resolveMainBranch(dir), /既无 main 也无 master/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
