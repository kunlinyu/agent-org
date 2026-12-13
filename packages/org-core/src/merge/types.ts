// merge/types：合入流程的领域类型（rd 评审合入 / 打回）。
// 事实存放：任务卡 events（merge-confirmed / merge-rejected / test-invalidated）。

/** org_merge 入参。 */
export interface MergeArgs {
  taskId: string
  /** true 合入主干（fast-forward + 删分支）；false 打回重写。 */
  approve: boolean
  /** 打回原因（approve=false 时建议提供）。 */
  reason?: string
  /** 合入的分支；默认 feature/<taskId>。 */
  branch?: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  taskId?: string
  /** merged | rejected。 */
  action?: 'merged' | 'rejected'
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  taskId?: string
  action?: 'merged' | 'rejected'
  message: string
}
