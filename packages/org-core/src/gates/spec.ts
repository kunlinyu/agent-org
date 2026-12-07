// gates/spec：spec 门禁 —— 执行者写代码前必须 spec 已批（实现方案 §5.2）。
// 纯判定函数 + spec 状态扫描；DSH 运行时绑定在 gates/index.ts（tools/pre-execute）。
import { scanSpec, scanTaskRecords } from '../projections/scan.js'
import type { SpecStatus } from '../tasks/types.js'

/** spec 未批时禁止的写类工具（文件写 + shell；apply_patch 防御性列入）。 */
export const WRITE_TOOLS: readonly string[] = ['write', 'edit', 'apply_patch', 'bash', 'pwsh']

/** 是否为写类工具（spec 门禁的拦截对象）。 */
export function isWriteTool(name: string): boolean {
  return WRITE_TOOLS.includes(name)
}

/** 扫 tasks/&lt;taskId&gt;/spec.md，找 author === agentId 的 spec 状态（无则 undefined）。 */
export function scanSpecStatusByAuthor(cwd: string, agentId: string): SpecStatus | undefined {
  const { records } = scanTaskRecords(cwd)
  for (const task of records) {
    const { spec } = scanSpec(cwd, task.taskId)
    if (spec && spec.author === agentId) return spec.status
  }
  return undefined
}

/** spec 门禁判定（纯函数）：返回 deny 理由，undefined = 放行。 */
export function decideSpecGate(isExecutor: boolean, specStatus: SpecStatus | undefined): string | undefined {
  if (!isExecutor) return undefined
  if (specStatus === 'approved') return undefined
  return 'spec 未批准，禁止写操作：请先 org_submit_spec 提交设计说明，经研发总监 rd 用 org_review_spec 批准后再写码'
}
