// requests/service：请示协议的业务逻辑（校验 + 幂等 + 权限 + 状态机）。
// 不直接依赖 DSH 运行时；通过 RequestContext 注入调用者身份与上级判定，便于单测 mock。
import { generateId, requireOk, requireString, type CallerContext } from '../shared/index.js'
import type {
  AnswerArgs,
  CancelArgs,
  RequestActorKind,
  RequestEvent,
  RequestRecord,
  RequestUserArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
import { RequestStore } from './store.js'

/** 硬上限（字符数，按 Unicode code point 计）；建议目标更短，见 team-repo global 规则第 10 条。 */
export const REQUEST_TEXT_LIMITS = {
  summary: 80,
  detail: 1500,
  option: 120,
} as const

function charCount(value: string): number {
  return Array.from(value).length
}

/** 工具调用上下文（由 tools.ts 从 DSH 运行时组装）。 */
export interface RequestContext extends CallerContext {
  /** 判断 callerId 是否是 originSessionId 的直属上级。 */
  isSuperiorOf(callerId: string, originSessionId: string): boolean | Promise<boolean>
  /** 面板上人类老板操作时的显示署名（仅用于事件 by；不参与权限）。 */
  actorLabel?: string
  /** 只有经收件箱面板的老板本人操作才带 actorKind='boss'；agent 无此标记。 */
  actorKind?: RequestActorKind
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
  if (charCount(summary) > REQUEST_TEXT_LIMITS.summary) {
    throw new Error(`summary 最多 ${REQUEST_TEXT_LIMITS.summary} 字（当前 ${charCount(summary)} 字）：只写一句结论，详细背景放 detail / 文档`)
  }
  const detailRaw = args?.detail
  if (detailRaw !== undefined && typeof detailRaw !== 'string') throw new Error('detail 必须是字符串')
  const detail = detailRaw?.trim()
  if (detail !== undefined && charCount(detail) > REQUEST_TEXT_LIMITS.detail) {
    throw new Error(`detail 最多 ${REQUEST_TEXT_LIMITS.detail} 字（当前 ${charCount(detail)} 字）：只写老板决策所需信息，完整方案放文档`)
  }
  const responsibleRaw = args?.responsibleSlot
  if (responsibleRaw !== undefined && (typeof responsibleRaw !== 'string' || responsibleRaw.trim() === '')) {
    throw new Error('responsibleSlot 必须是非空字符串')
  }
  const responsibleSlot = responsibleRaw === undefined ? ctx.callerSlot : responsibleRaw.trim()
  const formRaw = args?.form
  if (formRaw !== undefined && formRaw !== 'simple' && formRaw !== 'complex') {
    throw new Error('form 必须是 simple / complex 之一')
  }
  const options = args?.options ?? []
  if (!Array.isArray(options) || options.some((o) => typeof o !== 'string')) {
    throw new Error('options 必须是字符串数组')
  }
  const longOption = options.findIndex((o) => charCount(o) > REQUEST_TEXT_LIMITS.option)
  if (longOption !== -1) {
    throw new Error(`options[${longOption}] 最多 ${REQUEST_TEXT_LIMITS.option} 字（当前 ${charCount(options[longOption])} 字）：一个选项用一句话说明含义与代价`)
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
      responsibleSlot,
      summary,
      ...(detail !== undefined && detail !== '' ? { detail } : {}),
      ...(formRaw !== undefined ? { form: formRaw } : {}),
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
 * 老板本人经收件箱（面板）答复；pending → answered。agent 工具不再暴露 org_answer。
 * 幂等：非 pending 的请求回答时返回 already、不重写事件。
 */
export async function answerRequest(
  ctx: RequestContext,
  store: RequestStore,
  args: AnswerArgs,
): Promise<ServiceResult> {
  const requestId = requireString(args?.requestId, 'requestId')
  const answerRaw = args?.answer
  if (typeof answerRaw !== 'string') throw new Error('answer 必须是字符串')
  // 空回答 = 「知道了」（投递型 ack，Step 31）：统一为显式文本，幂等与事件保持一致。
  const answer = answerRaw.trim() === '' ? '知道了' : answerRaw.trim()
  if (!ctx.callerIsRoot || ctx.actorKind !== 'boss') {
    return { ok: false, requestId, error: '请示只能由老板本人（收件箱）答复' }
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
      by: ctx.actorLabel ?? ctx.callerSlot,
      actorKind: 'boss',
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
 * 老板本人经收件箱（面板）关闭请示；pending → canceled。agent 工具不再暴露 org_cancel。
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
  if (ctx.actorKind !== 'boss') {
    return { ok: false, requestId, error: '请示只能由老板本人（收件箱）关闭' }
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
    const cancelEvent: RequestEvent = {
      type: 'cancel',
      at: ctx.now(),
      by: ctx.actorLabel ?? ctx.callerSlot,
      actorKind: 'boss',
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
