// ops/types：编制 + 观测 + 控制 + 初始化的领域类型。
import type { Slot } from '../roster/index.js'

/** org_bootstrap 入参（仅未初始化时可用）。 */
export interface BootstrapArgs {
  /** 项目仓库 git 地址；省略/空 = 本地新建并展开项目模板。 */
  projectRepo?: string | null
  /** 团队规范仓库 git 地址；省略/空 = 本地新建并展开团队规范模板（roles seed）。 */
  teamRepo?: string | null
}

/** org_propose_roster 入参（两段式：apply=false 提案，apply=true 确认后执行）。 */
export interface ProposeRosterArgs {
  /** 新增槽位（完整 slot 定义）。 */
  add?: Slot[]
  /** 删除的槽位 id。 */
  remove?: string[]
  reason?: string
  /** true = 确认后执行（写回 layout.yml + 增 spawn/删 drain）。 */
  apply?: boolean
}

/** org_start_roster 入参（两段式：不传 confirm 只回预览；confirm=true 才真正拉起集群）。 */
export interface StartRosterArgs {
  confirm?: boolean
}

/** 编制草案（org/roster-proposed.yml）。 */
export interface RosterProposal {
  add: Slot[]
  remove: string[]
  reason?: string
  proposedAt: string
  proposedBy: string
}

/** org_status 入参（无参）。 */
export interface StatusArgs {}

/** org_cost_report 入参（无参）。 */
export interface CostReportArgs {}

/** org_pause 入参（二次确认）。 */
export interface PauseArgs {
  confirm?: boolean
}

/** org_resume 入参（无参）。 */
export interface ResumeArgs {}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  error?: string
  /** 固定回显（propose_roster 提案 / pause 确认等）。 */
  preview?: string
  /** 状态/报告的结构化数据（status / cost_report）。 */
  data?: unknown
  message?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  message: string
  preview?: string
  data?: unknown
}
