// shared/git：git 仓库信息探测（origin remote、主干分支）。
import { execFileSync } from 'node:child_process'

/**
 * 探测主干分支名。
 * - origin remote 必须存在，否则抛错。
 * - 主干分支：main 优先、master 兜底；两者都没有则抛错。
 */
export function resolveMainBranch(cwd: string): string {
  let remotes = ''
  try {
    remotes = execFileSync('git', ['remote'], { cwd, encoding: 'utf8' })
  } catch {
    throw new Error('不是 git 仓库，无法合入/重置')
  }
  if (!remotes.split(/\s+/).includes('origin')) {
    throw new Error('项目仓库没有 origin remote（请先 git remote add origin <url>）')
  }
  let branches = ''
  try {
    branches = execFileSync('git', ['branch', '--format=%(refname:short)'], { cwd, encoding: 'utf8' })
  } catch {
    throw new Error('无法读取分支列表')
  }
  const names = branches.split('\n').map((s) => s.trim()).filter(Boolean)
  if (names.includes('main')) return 'main'
  if (names.includes('master')) return 'master'
  throw new Error('项目仓库既无 main 也无 master 分支，无法确定主干')
}
