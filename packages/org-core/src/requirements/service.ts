// requirements/service：需求单的业务逻辑（校验 + 权限 + 状态机）。
// 不直接依赖 DSH 运行时；通过 RequirementContext 注入调用者身份，便于单测 mock。
import { optionalString, requireString } from '../shared/index.js'
import type { AgentRef } from '../adapter/types.js'
import { RequirementStore } from './store.js'
import type {
  CreateRequirementArgs,
  RequirementEvent,
  RequirementRecord,
  ReviewRequirementArgs,
  ServiceResult,
} from './types.js'

/** 工具调用上下文（由 tools.ts 从 DSH 运行时组装）。 */
export interface RequirementContext {
  readonly cwd: string
  readonly callerId: string
  readonly callerIsRoot: boolean
  readonly callerSlot: string
  /** 调用者 live agent（通知 sendMessage 的 sender）。 */
  readonly callerAgent: AgentRef
  now(): string
}

/**
 * org_create_requirement：prd（或 root）创建需求单并定优先级（DEV-3）。
 * 校验：创建仅 prd/root；reqId 已存在则拒。
 */
export async function createRequirement(
  ctx: RequirementContext,
  store: RequirementStore,
  args: CreateRequirementArgs,
): Promise<ServiceResult> {
  const reqId = requireString(args?.reqId, 'reqId')
  const title = requireString(args?.title, 'title')
  const priority = requireString(args?.priority, 'priority')
  const description = optionalString(args?.description, 'description') ?? ''
  const acceptanceCriteria = optionalString(args?.acceptanceCriteria, 'acceptanceCriteria')

  return store.transact<ServiceResult>(() => {
    if (!ctx.callerIsRoot && ctx.callerSlot !== 'prd') {
      return { ok: false, reqId, error: 'org_create_requirement 创建需求单仅限产品经理（prd）' }
    }
    if (store.exists(reqId)) {
      return { ok: false, reqId, error: `需求单 ${reqId} 已存在` }
    }
    const now = ctx.now()
    const createdEvent: RequirementEvent = { type: 'created', at: now, by: ctx.callerSlot, creator: ctx.callerSlot }
    const record: RequirementRecord = {
      reqId,
      title,
      description,
      priority,
      ...(acceptanceCriteria !== undefined ? { acceptanceCriteria } : {}),
      status: 'proposed',
      creator: ctx.callerSlot,
      createdAt: now,
      updatedAt: now,
      events: [createdEvent],
    }
    store.write(record)
    return { ok: true, reqId }
  })
}

/**
 * org_review_requirement：仅 root 放行（proposed→approved）或驳回（proposed→rejected）。
 * 校验：仅 root；仅 proposed 状态可评审（已终态则拒，避免重复改写）。
 */
export async function reviewRequirement(
  ctx: RequirementContext,
  store: RequirementStore,
  args: ReviewRequirementArgs,
): Promise<ServiceResult> {
  const reqId = requireString(args?.reqId, 'reqId')
  if (!ctx.callerIsRoot) {
    return { ok: false, reqId, error: 'org_review_requirement 仅限老板（root）调用' }
  }
  const approve = args?.approve
  if (typeof approve !== 'boolean') throw new Error('approve 必须是布尔值')
  const note = optionalString(args?.note, 'note')

  return store.transact<ServiceResult>(() => {
    const record = store.read(reqId)
    if (!record) return { ok: false, reqId, error: `需求单 ${reqId} 不存在` }
    if (record.status !== 'proposed') {
      return { ok: false, reqId, error: `需求单 ${reqId} 当前状态为 ${record.status}，无法评审` }
    }
    const now = ctx.now()
    const event: RequirementEvent = {
      type: approve ? 'approved' : 'rejected',
      at: now,
      by: ctx.callerSlot,
      ...(note !== undefined ? { note } : {}),
    }
    const updated: RequirementRecord = {
      ...record,
      status: approve ? 'approved' : 'rejected',
      updatedAt: now,
      events: [...record.events, event],
    }
    store.write(updated)
    return { ok: true, reqId }
  })
}
