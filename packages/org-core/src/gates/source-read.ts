// gates/source-read：源码读门禁 —— 除规范检察员（compliance）外，禁止读 agent-org 框架源码。
// 动机：hrd/其他角色遇到工具行为与预期不符时，会去翻 org-core 的 src 源码「理解」实现，陷入兔子洞；
// 只有规范检察员（compliance）被允许查看框架实现。硬门禁（tools/pre-execute），不靠 persona 自觉。
import { fileURLToPath } from 'node:url'
import { isAbsolute, resolve, sep } from 'node:path'

/** 读类工具（可能读源码）。 */
export const READ_TOOLS: readonly string[] = ['read', 'glob', 'grep']

/** org-core 包根：dist/gates/ 上两级 = 包根（含 src + dist + templates 等）。 */
export function sourceRoot(): string {
  return fileURLToPath(new URL('../..', import.meta.url))
}

/** 是否为读类工具。 */
export function isReadTool(name: string): boolean {
  return READ_TOOLS.includes(name)
}

/** 从工具参数提取「目标路径」：read 的 file_path / grep 的 path / glob 的 path。
 * glob 的 pattern 是模糊匹配（可能含通配符），不精确判断 → 返回 undefined（fail-open 避免误伤）。 */
export function extractReadPath(name: string, args: unknown): string | undefined {
  const a = (args ?? {}) as Record<string, unknown>
  if (name === 'read') return typeof a.file_path === 'string' ? a.file_path : undefined
  if (name === 'grep') return typeof a.path === 'string' ? a.path : undefined
  if (name === 'glob') return typeof a.path === 'string' ? a.path : undefined
  return undefined
}

/** 相对路径 → 绝对路径（相对 cwd）。 */
export function toAbsolute(p: string, cwd: string): string {
  return isAbsolute(p) ? p : resolve(cwd, p)
}

/** 判断绝对路径是否落在 org-core 包根内（含子目录）。 */
export function isWithinSourceRoot(absPath: string, root: string): boolean {
  const rootNorm = root.replace(/[\\/]+$/g, '') + sep
  const pNorm = absPath.replace(/[\\/]/g, sep)
  return pNorm === root.replace(/[\\/]+$/g, '') || pNorm.startsWith(rootNorm)
}

/** 源码读门禁判定（纯函数）：返回 deny 理由，undefined = 放行。 */
export function decideSourceReadGate(
  isCompliance: boolean,
  path: string | undefined,
  cwd: string,
  root: string,
): string | undefined {
  if (isCompliance) return undefined // compliance 特例：唯一允许读源码的角色。
  if (path === undefined || path.length === 0) return undefined // 无路径信息，fail-open 避免误伤。
  const abs = toAbsolute(path, cwd)
  if (isWithinSourceRoot(abs, root)) {
    return '禁止阅读 agent-org 框架源码：只有规范检察员（compliance）可以查看框架实现。请以工具 description 为权威说明，直接调用即可。'
  }
  return undefined
}
