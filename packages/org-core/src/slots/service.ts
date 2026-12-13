// slots/service：槽位目录（执行者独立 clone，独立 .git）的创建/复用/重置。
// §8.1：spawn 时 cwd 指到槽位目录；销毁后保留目录；初始化/重置失败删目录重建（幂等）。
// 非 git 项目无法 clone → 降级返回项目 cwd（Step 15 前行为）。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveMainBranch } from '../shared/index.js'

/** 槽位目录在项目下的相对位置。 */
export const SLOTS_DIR = 'slots'

/** 槽位目录绝对路径。 */
export function slotDir(cwd: string, name: string): string {
  return join(cwd, SLOTS_DIR, name)
}

/** 依赖注入点（测试注入 git clone/reset）。 */
export interface SlotDeps {
  clone?(src: string, dest: string): void
  reset?(dir: string): void
}

/** 默认首次 clone：优先 clone 项目仓库的 origin（中心 bare 远程）；无 origin 则回退 clone 本地工作树。 */
export function cloneDefault(src: string, dest: string): void {
  let originUrl = ''
  try {
    originUrl = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: src, encoding: 'utf8' }).trim()
  } catch {
    originUrl = ''
  }
  if (originUrl !== '') {
    execFileSync('git', ['clone', originUrl, dest], { stdio: 'ignore' })
  } else {
    execFileSync('git', ['clone', src, dest], { stdio: 'ignore' })
  }
}

/** 默认重置到主干（探测主干分支 → fetch + reset --hard origin/<主干>）。 */
export function resetDefault(dir: string): void {
  const mainBranch = resolveMainBranch(dir)
  execFileSync('git', ['fetch', 'origin'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['reset', '--hard', `origin/${mainBranch}`], { cwd: dir, stdio: 'ignore' })
}

/** 确保项目 .gitignore 忽略 slots/（避免 nested git 污染 commitWorktree 的 add -A）。 */
function ensureIgnored(cwd: string): void {
  const file = join(cwd, '.gitignore')
  try {
    if (!existsSync(file)) {
      writeFileSync(file, `${SLOTS_DIR}/\n`, 'utf8')
      return
    }
    const text = readFileSync(file, 'utf8')
    if (!/(^|\n)slots\/\s*(\n|$)/.test(text)) {
      writeFileSync(file, `${text.replace(/\n$/, '')}\n${SLOTS_DIR}/\n`, 'utf8')
    }
  } catch {
    // best-effort：忽略失败不阻断 spawn。
  }
}

/**
 * 确保槽位目录就绪，返回执行者应使用的 cwd。
 * - 非 git 项目：降级返回项目 cwd（无法 clone）。
 * - 首次：git clone 项目仓库到槽位目录。
 * - 复用：reset 到主干；reset 失败则删目录重建（幂等）。
 */
export function ensureSlot(cwd: string, name: string, deps: SlotDeps = {}): string {
  const dir = slotDir(cwd, name)
  if (!existsSync(join(cwd, '.git'))) return cwd
  const clone = deps.clone ?? cloneDefault
  const reset = deps.reset ?? resetDefault
  if (existsSync(dir)) {
    try {
      reset(dir)
      return dir
    } catch {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  mkdirSync(join(cwd, SLOTS_DIR), { recursive: true })
  clone(cwd, dir)
  ensureIgnored(cwd)
  return dir
}
