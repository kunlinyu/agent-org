// requests/service：请示协议的业务逻辑（校验 + 幂等 + 权限 + 状态机）。
// 不直接依赖 DSH 运行时；通过 RequestContext 注入调用者身份与上级判定，便于单测 mock。
import { generateId, requireOk, requireString } from '../shared/index.js'
import type { AgentRef } from '../adapter/types.js'
import type {
  AnswerArgs,
  CancelArgs,
  RequestEvent,
  RequestRecord,
  RequestUserArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
import { RequestStore } from './store.js'

/** 工具调用上下文（由 tools.ts 从 DSH 运行时组装）。 */
export interface RequestContext {
  /** 项目根（会话工作目录）。 */
  readonly cwd: string
  /** 调用者会话 id。 */
  readonly callerId: string
  /** 调用者是否为老板（树根，header.origin !== 'subagent'）。 */
  readonly callerIsRoot: boolean
  /** 调用者槽位 id（root 为 hrd，子代理为名字）。 */
  readonly callerSlot: string
  /** 调用者 live agent（通知 sendMessage 的 sender）。 */
  readonly callerAgent: AgentRef
  /** 判断 callerId 是否是 originSessionId 的直属上级。 */
  isSuperiorOf(callerId: string, originSessionId: string): boolean | Promise<boolean>
  /** 当前时间（ISO 字符串，事件时间戳）。 */
  now(): string
}

/**
 * org_request_user：任意 agent 发起请示 → 写 pending 单据（events 含 request 事件）。
 * 不可逆的请示按实现方案 §5.1 强制 blocking=true。
 */
export async function requestUser(
  ctx: RequestContext,
  store: RequestStore,
  args: RequestUserArgs,
): Promise<ServiceResult> {
  const summary = requireString(args?.summary, 'summary')
  const options = args?.options ?? []
  if (!Array.isArray(options) || options.some((o) => typeof o !== 'string')) {
    throw new Error('options 必须是字符串数组')
  }
  const recommendation = args?.recommendation
  if (recommendation !== undefined && typeof recommendation !== 'string') {
    throw new Error('recommendation 必须是字符串')
  }
  const reversible = args?.reversible ?? true
  if (typeof reversible !== 'boolean') throw new Error('reversible 必须是布尔值')
  const blockingRaw = args?.blocking ?? false
  if (typeof blockingRaw !== 'boolean') throw new Error('blocking 必须是布尔值')
  // 不可逆必须 blocking（§5.1 校验）。
  const blocking = blockingRaw || !reversible
  const cost = args?.cost
  if (cost !== undefined && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0)) {
    throw new Error('cost 必须是非负数字')
  }

  return store.transact<ServiceResult>(() => {
    const requestId = generateId('req', new Date(ctx.now()))
    const createdAt = ctx.now()
    const requestEvent: RequestEvent = {
      type: 'request',
      at: createdAt,
      originSessionId: ctx.callerId,
      originSlot: ctx.callerSlot,
    }
    const record: RequestRecord = {
      requestId,
      originSessionId: ctx.callerId,
      originSlot: ctx.callerSlot,
      summary,
      options,
      ...(recommendation !== undefined ? { recommendation } : {}),
      reversible,
      blocking,
      ...(cost !== undefined ? { cost } : {}),
      createdAt,
      status: 'pending',
      read: false,
      events: [requestEvent],
    }
    store.write(record)
    return { ok: true, requestId, status: 'pending' }
  })
}

/**
 * org_answer：仅老板（root）可回答；pending → answered。
 * 幂等：非 pending 的请求回答时返回 already、不重写事件。
 */
export async function answerRequest(
  ctx: RequestContext,
  store: RequestStore,
  args: AnswerArgs,
): Promise<ServiceResult> {
  const requestId = requireString(args?.requestId, 'requestId')
  const answer = requireString(args?.answer, 'answer')
  if (!ctx.callerIsRoot) {
    return { ok: false, requestId, error: 'org_answer 仅限老板（root）调用' }
  }

  return store.transact<ServiceResult>(() => {
    const record = store.read(requestId)
    if (!record) {
      return { ok: false, requestId, error: `请示单 ${requestId} 不存在` }
    }
    if (record.status !== 'pending') {
      return {
        ok: false,
        requestId,
        status: record.status,
        already: record.status === 'answered' ? 'answered' : 'canceled',
      }
    }
    const answerEvent: RequestEvent = {
      type: 'answer',
      at: ctx.now(),
      answer,
      by: ctx.callerSlot,
    }
    const updated: RequestRecord = {
      ...record,
      status: 'answered',
      read: true,
      events: [...record.events, answerEvent],
    }
    store.write(updated)
    return { ok: true, requestId, status: 'answered' }
  })
}

/**
 * org_cancel：发起者本人或直属上级可取消；pending → canceled。
 * 幂等：非 pending 的请求取消时返回 already、不重写事件。
 */
export async function cancelRequest(
  ctx: RequestContext,
  store: RequestStore,
  args: CancelArgs,
): Promise<ServiceResult> {
  const requestId = requireString(args?.requestId, 'requestId')
  const reason = args?.reason
  if (reason !== undefined && typeof reason !== 'string') {
    throw new Error('reason 必须是字符串')
  }

  return store.transact<ServiceResult>(async () => {
    const record = store.read(requestId)
    if (!record) {
      return { ok: false, requestId, error: `请示单 ${requestId} 不存在` }
    }
    if (record.status !== 'pending') {
      return {
        ok: false,
        requestId,
        status: record.status,
        already: record.status === 'answered' ? 'answered' : 'canceled',
      }
    }
    const isOrigin = record.originSessionId === ctx.callerId
    const isSuperior = isOrigin ? false : await ctx.isSuperiorOf(ctx.callerId, record.originSessionId)
    if (!isOrigin && !isSuperior) {
      return { ok: false, requestId, error: 'org_cancel 仅限发起者本人或其直属上级' }
    }
    const cancelEvent: RequestEvent = {
      type: 'cancel',
      at: ctx.now(),
      by: ctx.callerSlot,
      ...(reason !== undefined ? { reason } : {}),
    }
    const updated: RequestRecord = {
      ...record,
      status: 'canceled',
      events: [...record.events, cancelEvent],
    }
    store.write(updated)
    return { ok: true, requestId, status: 'canceled' }
  })
}

/**
 * ServiceResult → 工具返回结构（纯函数，可单测）。
 * 幂等命中（already）是正常信息，返回结构化结果而非抛错；
 * 真正的失败（error）才抛错让模型看到被拒原因。
 */
export function toToolResult(r: ServiceResult): ToolResult {
  if (r.already) {
    const answered = r.already === 'answered'
    return {
      requestId: r.requestId!,
      status: r.status!,
      message: answered ? '该请示已答复，未重复写入事件' : '该请示已取消，未重复写入事件',
      ...(answered ? { alreadyAnswered: true } : { alreadyCanceled: true }),
    }
  }
  requireOk(r)
  const status = r.status ?? 'pending'
  const message = status === 'answered' ? '已答复' : status === 'canceled' ? '已取消' : '请示已创建，等待老板裁决'
  return { requestId: r.requestId!, status, message }
}
