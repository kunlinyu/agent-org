// projections/types：投影领域的类型（orgRequests 收件箱 / orgBusiness 业务态 / orgCost 成本 / 看板）。
// 全部从项目 git 单据文件派生，不建第二份存储，可重复计算、幂等。
// 每个投影都携带 skipped：无法解析（frontmatter 非法）的单据文件相对路径，供上层告警，不静默丢失。
import type { RequestEvent, RequestStatus } from '../requests/types.js'
import type { RequirementStatus } from '../requirements/types.js'
import type { SpecStatus, TaskStatus, TaskType } from '../tasks/types.js'

/** 收件箱行（§6.2：pending/waiting/unread/waitMs 从 org/requests/<id>.md 派生）。 */
export interface InboxRow {
  requestId: string
  originSlot: string
  /** 发起者会话 id（打开来源会话 / 深谈 fork 用）。 */
  originSessionId: string
  /** 责任角色槽位（AO-005）：代发时与 originSlot 不同；答复唤醒它。 */
  responsibleSlot: string
  summary: string
  /** 完整背景 / 方案（AO-004）。 */
  detail?: string
  /** 请示形式（AO-009）：simple / complex；缺省按 simple。 */
  form: 'simple' | 'complex'
  status: RequestStatus
  taskId?: string
  options: string[]
  recommendation?: string
  blocking: boolean
  reversible: boolean
  /** 预计花费金额（正数 = 花钱）。 */
  cost?: number
  read: boolean
  createdAt: string
  /** 是否未终结（status === 'pending'）。 */
  pending: boolean
  /** 是否需要老板优先裁决：pending 且（blocking ‖ 不可逆 ‖ 花钱）。 */
  waiting: boolean
  /** 是否未读（pending 且 read === false；终态不存在「未读」概念）。 */
  unread: boolean
  /** 距 createdAt 的等待毫秒数（now − createdAt，负值钳为 0）。 */
  waitMs: number
  /** 请示单内嵌的事件时间线（request / answer / cancel）。 */
  events: RequestEvent[]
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
  /** 最近 10 条已终结（answered/canceled）单据，按 createdAt 倒序；避免历史无限增长。 */
  recentClosed: InboxRow[]
  /** 无法解析的请示单文件相对路径。 */
  skipped: string[]
}

/** 收件箱详情投影（Step 46）：当前请示 + 同槽位可见线程 + 派生答复/取消信息。 */
export interface InboxDetail {
  request: InboxRow
  /** 同 originSlot 的可见请求（pending + 最近 10 条已终结），按 createdAt 升序。 */
  thread: InboxRow[]
  /** 最后一条 answer 事件的回答文本。 */
  answer?: string
  /** 最后一条 cancel 事件的原因。 */
  cancelReason?: string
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
  /** 无法解析的任务卡 / spec 文件相对路径。 */
  skipped: string[]
}

/** 成本分组维度：按 agent / 按模型 / 按任务（PRD §5.2 + stage13 原型）。 */
export type CostGroupDimension = 'agent' | 'model' | 'task'

/** 成本分组明细行（纯 token 口径；tokenCost 为 prices.yml 参考价估算，非账单）。 */
export interface CostGroupRow {
  /** 分组键：agent → 槽位 id；model → 模型名；task → taskId（未关联为「未归类」）。 */
  key: string
  /** 展示名（与 key 相同）。 */
  label: string
  /** 按 agent 分组时展示该 agent 的模型；其它维度不需要。 */
  model?: string
  /** 未命中缓存的输入 token。 */
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  /** 四桶合计（与 CostProjection.totalTokens 同口径）。 */
  totalTokens: number
  /** 参考价估算（元，非账单）；行成本四舍五入到分。 */
  tokenCost: number
}

/** 三种成本分组视图（全量，与 CostProjection.totalTokens 逐项对账）。 */
export interface CostGroups {
  agent: CostGroupRow[]
  model: CostGroupRow[]
  task: CostGroupRow[]
}

/** 成本投影（orgCost）：纯 token 计量 + 三种分组 + 余额（Step 49，已按 UI 设计去掉工时估算）。 */
export interface CostProjection {
  /** token 总用量（与 org_cost_report.totalTokens 一致）。 */
  totalTokens: number
  /** token 成本估算（元，与 org_cost_report.tokenCost 一致）。 */
  tokenCost: number
  currency: string
  budget?: number
  /** 预算余额（元）。 */
  balance?: number
  /** 分组视图：agent / model / task 可切换。 */
  groups: CostGroups
  /** 标注非账单。 */
  note: string
  /** 无法解析的任务卡文件相对路径。 */
  skipped: string[]
}

/** 看板里的 milestone（由全部任务卡的 milestone 字段聚合；done 只贡献数字，不带明细）。 */
export type MilestoneStatus = 'done' | 'doing' | 'todo'

export interface MilestoneProjection {
  name: string
  status: MilestoneStatus
  total: number
  done: number
  /** 0–100 整数：done / total。 */
  percent: number
}

/** 看板里的活跃需求（不带 events 等历史，减少传输）。 */
export interface BoardRequirement {
  reqId: string
  title: string
  description: string
  priority: string
  acceptanceCriteria?: string
  status: RequirementStatus
  creator: string
  createdAt: string
  updatedAt: string
}

/** 看板里的活跃任务：TaskProjection + 展开详情所需的字段。 */
export interface BoardTask extends TaskProjection {
  reqId?: string
  acceptanceCriteria: string
  summary: string
  subdirs: string[]
  dependencies: string[]
  /** spec 的简短设计说明 / 审批注记（有 spec 时）。 */
  specSummary?: string
  specReviewNote?: string
}

/** 看板里的汇报（最近 N 条；path 为相对项目根的仓库路径）。 */
export interface BoardReport {
  reportId: string
  taskId: string
  reporter: string
  target: string
  conclusion: string
  status?: string
  blocking?: string
  createdAt: string
  path: string
}

/**
 * 看板投影：只含活跃需求/任务明细 + milestone 聚合 + 最近汇报。
 * done 单据的明细不进入看板；只保留聚合到 milestone 进度和 doneCount 的数量。
 */
export interface BoardProjection {
  requirements: BoardRequirement[]
  tasks: BoardTask[]
  milestones: MilestoneProjection[]
  reports: BoardReport[]
  doneCount: {
    requirements: number
    tasks: number
  }
  /** 需求 / 任务 / spec / 汇报扫描中的坏文件路径并集。 */
  skipped: string[]
}

/** 四个投影汇总。 */
export interface Projections {
  requests: InboxProjection
  business: BusinessProjection
  cost: CostProjection
  board: BoardProjection
}
