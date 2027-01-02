// stage/types：阶段状态（AO-002）的类型。事实存于项目 git 的 org/stage.yml。
export type StageKind =
  | 'overall-requirements'
  | 'architecture-module-split'
  | 'detailed-requirements'
  | 'delivery'
  | 'other'

export const STAGE_KINDS: readonly StageKind[] = [
  'overall-requirements',
  'architecture-module-split',
  'detailed-requirements',
  'delivery',
  'other',
]

export interface StageDeliverable {
  /** 负责该交付物的 active 角色槽位 id。 */
  readonly role: string
  /** 交付物是什么（一句话）。 */
  readonly output: string
  /** 写到哪个文件/单据（可选）。 */
  readonly target?: string
  /** 完成标准（可选）。 */
  readonly doneWhen?: string
}

export interface StageRecord {
  readonly version: 1
  /** 阶段类型（默认应走 overall-requirements → architecture-module-split → detailed-requirements → delivery）。 */
  readonly stageKind?: StageKind
  /** 派状态：已有一个 overall-requirements 阶段被越过（由 applyStage 维护，入参不要填）。 */
  readonly overallRequirementsConfirmed?: boolean
  readonly stageId: string
  readonly name: string
  readonly goal: string
  /** 阶段 owner（pm）。 */
  readonly owner: string
  /** 本阶段被激活、会收到阶段启动消息的角色槽位。 */
  readonly activeRoles: readonly string[]
  readonly deliverables: readonly StageDeliverable[]
  readonly exitCriteria: readonly string[]
  /** 粗粒度里程碑（可选；细化在 docs/progress.md）。 */
  readonly milestones?: readonly string[]
  /** 老板确认该阶段的 org_request_user 请示 id（必须 answered）。 */
  readonly confirmedBy: string
  readonly appliedAt: string
  /** 谁 apply 的（pm / hrd）。 */
  readonly appliedBy: string
}

/** org_apply_stage 入参。 */
export interface ApplyStageArgs {
  stageKind?: StageKind
  stageId?: string
  name?: string
  goal?: string
  owner?: string
  activeRoles?: string[]
  deliverables?: StageDeliverable[]
  exitCriteria?: string[]
  milestones?: string[]
  confirmedBy?: string
}
