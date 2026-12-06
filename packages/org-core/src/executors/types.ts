// executors/types：执行者生命周期 + 前置 spec 的领域类型。
// 事实存放：spec `tasks/<taskId>/spec.md`；执行者槽位状态只记任务卡 assignees（不建独立文件，Step 7 决策）。

export type SpecStatus = 'submitted' | 'approved' | 'rejected'

export interface SpecEvent {
  readonly type: 'submitted' | 'reviewed'
  readonly at: string
  readonly by?: string
  readonly author?: string
  readonly approve?: boolean
}

/** spec 单（tasks/<taskId>/spec.md 的 frontmatter）。 */
export interface SpecRecord {
  taskId: string
  /** 执行者 session id。 */
  author: string
  /** 执行者实例名（exec-<timestamp>）。 */
  authorSlot: string
  /** 简短设计说明。 */
  summary: string
  status: SpecStatus
  /** 审批者槽位（rd）。 */
  reviewer?: string
  /** 审批记录。 */
  reviewNote?: string
  createdAt: string
  reviewedAt?: string
  events: SpecEvent[]
}

/** org_spawn_executor 入参（不绑任务，执行者自行认领）。 */
export interface SpawnExecutorArgs {
  /** 可选实例名；默认 exec-<时间戳>。 */
  name?: string
}

/** org_release_executor 入参（从任务 assignees 找执行者 session id）。 */
export interface ReleaseExecutorArgs {
  taskId: string
}

/** org_submit_spec 入参（提交时隐含认领任务）。 */
export interface SubmitSpecArgs {
  taskId: string
  summary: string
}

/** org_review_spec 入参。 */
export interface ReviewSpecArgs {
  taskId: string
  approve: boolean
  note?: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  taskId?: string
  executorId?: string
  executorName?: string
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  taskId?: string
  executorId?: string
  message: string
}
