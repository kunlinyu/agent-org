// requirements/types：需求单的领域类型（状态机、单据、工具入参、结果）。
// 事实存放：`docs/requirements/<reqId>.md`（YAML frontmatter + 正文）。
// 状态机：proposed → approved / rejected → done；done 由后续投影「该需求拆出的任务全部 done」推导，本步不做。

export type RequirementStatus = 'proposed' | 'approved' | 'rejected' | 'done'

export interface RequirementEvent {
  readonly type: 'created' | 'approved' | 'rejected'
  readonly at: string
  /** 操作者槽位（root 为 hrd）。 */
  readonly by?: string
  /** created：创建者槽位。 */
  readonly creator?: string
  /** approved/rejected：审批注记。 */
  readonly note?: string
}

export interface RequirementRecord {
  reqId: string
  title: string
  description: string
  /** 优先级只由产品经理给（DEV-3）。 */
  priority: string
  /** 验收标准（产品经理职责），可选。 */
  acceptanceCriteria?: string
  status: RequirementStatus
  /** 创建者槽位（prd）。 */
  creator: string
  createdAt: string
  updatedAt: string
  events: RequirementEvent[]
}

/** org_create_requirement 入参。 */
export interface CreateRequirementArgs {
  reqId: string
  title: string
  description?: string
  priority: string
  acceptanceCriteria?: string
}

/** org_review_requirement 入参：root 放行（approve=true）或驳回（approve=false）。 */
export interface ReviewRequirementArgs {
  reqId: string
  approve: boolean
  note?: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  reqId?: string
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  reqId?: string
  message: string
}
