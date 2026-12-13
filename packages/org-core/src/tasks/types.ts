// tasks/types：任务卡 + 汇报的领域类型（状态机、单据、工具入参、结果）。
// 事实存放：任务卡 `tasks/<taskId>/task.md`、汇报 `reports/<taskId>/<reportId>.md`（均 YAML frontmatter + 正文）。
// assignees 存数组：执行者生命周期短，一个任务可能被多个临时 agent 先后接手（最后一个 = 当前执行者）。

export type TaskType = 'arch' | 'dev' | 'test-dev'

/** 任务状态机主链 todo→doing→reviewing→verifying→done；blocked/waitingUser 可挂任意阶段。 */
export type TaskStatus = 'todo' | 'doing' | 'reviewing' | 'verifying' | 'done' | 'blocked' | 'waitingUser'

export interface TaskEvent {
  readonly type:
    | 'created'
    | 'assigned'
    | 'updated'
    | 'merge-confirmed'
    | 'released'
    | 'test-passed'
    | 'merge-rejected'
    | 'test-invalidated'
  readonly at: string
  /** 操作者槽位（root 为 hrd）。 */
  readonly by?: string
  /** created：创建者槽位。 */
  readonly creator?: string
  /** assigned：新增的接手者 session id。 */
  readonly assignee?: string
  /** updated：变更的状态。 */
  readonly status?: TaskStatus
  /** merge-rejected：打回原因。 */
  readonly reason?: string
  /** merge-confirmed：合入的分支名。 */
  readonly branch?: string
}

export interface TaskRecord {
  taskId: string
  type: TaskType
  /** 来源需求 id（§7.3 任务单指向需求）。 */
  reqId?: string
  goal: string
  acceptanceCriteria: string
  subdirs: string[]
  dependencies: string[]
  consensusRules: string[]
  specSnippets: string[]
  summary: string
  /** 历史接手者 session id，最后一个 = 当前执行者。 */
  assignees: string[]
  /** 创建者槽位（rd）。 */
  creator: string
  status: TaskStatus
  /** 优先级只由产品经理给（DEV-3）；Step 6 只校验 pm 不得发明。 */
  priority?: string
  /** 工时（分钟），只由执行者给（DEV-2）。 */
  estimateMinutes?: number
  /** 排期 / milestone，pm 维护。 */
  milestone?: string
  createdAt: string
  updatedAt: string
  events: TaskEvent[]
}

/** org_assign_task 入参：taskId 不存在=创建，存在=改派/排期等字段级更新。 */
export interface AssignTaskArgs {
  taskId: string
  type?: TaskType
  reqId?: string
  goal?: string
  acceptanceCriteria?: string
  subdirs?: string[]
  dependencies?: string[]
  consensusRules?: string[]
  specSnippets?: string[]
  summary?: string
  /** 改派：追加接手者（仅 root）。 */
  assignee?: string
  priority?: string
  estimateMinutes?: number
  milestone?: string
}

/** org_update_task 入参：owner 更新自己的任务卡。 */
export interface UpdateTaskArgs {
  taskId: string
  status?: TaskStatus
  estimateMinutes?: number
  goal?: string
  acceptanceCriteria?: string
  summary?: string
}

/** org_report_parent 入参：向直系上级（= 任务创建者）汇报。 */
export interface ReportArgs {
  taskId: string
  conclusion: string
  status?: string
  blocking?: string
  /** 汇报接收者（默认=任务创建者）；指定非创建者会被拒。 */
  target?: string
}

export interface ReportRecord {
  reportId: string
  taskId: string
  /** 汇报者槽位。 */
  reporter: string
  reporterSessionId: string
  /** 汇报接收者槽位（= 任务创建者）。 */
  target: string
  status?: string
  conclusion: string
  blocking?: string
  createdAt: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  taskId?: string
  reportId?: string
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  taskId?: string
  reportId?: string
  message: string
}

// ---- 前置 spec（tasks/<taskId>/spec.md）—— 任务子产物，归任务域。 ----

export type SpecStatus = 'submitted' | 'approved' | 'rejected'

export interface SpecEvent {
  readonly type: 'submitted' | 'reviewed'
  readonly at: string
  readonly by?: string
  readonly author?: string
  readonly approve?: boolean
}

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
