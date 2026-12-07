// projections/types：投影领域的类型（orgRequests 收件箱 / orgBusiness 业务态 / orgCost 成本）。
// 三个投影全部从项目 git 单据文件派生，不建第二份存储，可重复计算、幂等。
import type { RequestStatus } from '../requests/types.js'
import type { SpecStatus, TaskStatus, TaskType } from '../tasks/types.js'

/** 收件箱行（§6.2：pending/waiting/unread/waitMs 从 org/requests/<id>.md 派生）。 */
export interface InboxRow {
  requestId: string
  originSlot: string
  summary: string
  status: RequestStatus
  taskId?: string
  options: string[]
  recommendation?: string
  blocking: boolean
  reversible: boolean
  read: boolean
  createdAt: string
  /** 是否未终结（status === 'pending'）。 */
  pending: boolean
  /** 是否需要老板优先裁决：pending 且（blocking ‖ 不可逆 ‖ 花钱）。 */
  waiting: boolean
  /** 是否未读（read === false）。 */
  unread: boolean
  /** 距 createdAt 的等待毫秒数（now − createdAt，负值钳为 0）。 */
  waitMs: number
}

/** 收件箱投影（orgRequests）。 */
export interface InboxProjection {
  rows: InboxRow[]
  /** 文件总数（含已终结）。 */
  total: number
  /** pending 数量。 */
  pending: number
  /** waiting 数量（pending 子集）。 */
  waiting: number
  /** 未读 pending 数量（面板徽标）。 */
  unread: number
  /** pending 中最久等待毫秒数。 */
  oldestWaitMs?: number
}

/** 单任务全貌（任务卡 + spec 状态 + 汇报数）。 */
export interface TaskProjection {
  taskId: string
  type: TaskType
  goal: string
  status: TaskStatus
  creator: string
  assignees: string[]
  /** 当前执行者（assignees 最后一位）。 */
  currentAssignee?: string
  priority?: string
  milestone?: string
  estimateMinutes?: number
  /** 来自 tasks/<taskId>/spec.md（无则 undefined）。 */
  specStatus?: SpecStatus
  /** reports/<taskId>/ 下的汇报文件数。 */
  reportCount: number
  createdAt: string
  updatedAt: string
}

/** 业务态投影（orgBusiness）：任务状态分布 + 单任务全貌。 */
export interface BusinessProjection {
  tasks: TaskProjection[]
  taskCount: number
  /** 各状态数量（键为 TaskStatus）。 */
  statusCounts: Record<string, number>
}

/** 成本投影（orgCost）：Step 9 只做「估算」层（求和任务工时），计量/余额留 Step 11。 */
export interface CostProjection {
  estimatedMinutes: number
  estimatedHours: number
  /** 有工时估算的任务数。 */
  estimatedTaskCount: number
  /** 标注非账单。 */
  note: string
}

/** 三个投影汇总。 */
export interface Projections {
  requests: InboxProjection
  business: BusinessProjection
  cost: CostProjection
}
