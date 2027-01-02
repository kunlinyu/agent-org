// panel/actions：老板在收件箱的写动作（答复 / 深谈 / 合并答复）的 Host 侧实现。
// 复用既有 requests / discussion 服务；UI 不绕过权限或另写一份业务逻辑。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { consult } from '../discussion/service.js'
import { ROOT_SLOT } from '../roster/index.js'
import { answerRequest, type RequestContext } from '../requests/service.js'
import { RequestStore } from '../requests/store.js'
import { InboxMergeStore, mergeInboxRequests } from '../requests/inbox-merge.js'
import { resolveResponsibleSessionId, wakeOriginSession } from '../requests/wake.js'
import type { RequestStatus } from '../requests/types.js'
import { applyWriteEffects, commitWorktree, makeStoreCache, sendNotification } from '../shared/index.js'

const requestStoreFor = makeStoreCache((cwd: string) => new RequestStore(cwd))
const mergeStoreFor = makeStoreCache((cwd: string) => new InboxMergeStore(cwd))

export interface PanelActionResult {
  ok: boolean
  error?: string
  [key: string]: unknown
}

export interface PanelAnswerResult extends PanelActionResult {
  status?: RequestStatus
  already?: boolean
}

export interface PanelConsultResult extends PanelActionResult {
  advisorId?: string
  message?: string
}

export interface PanelMergeResult extends PanelActionResult {
  mergeId?: string
  requestIds?: string[]
  status?: RequestStatus
}

/** 面板上的「老板」= root；用活的 root agent 承载通知副作用。 */
function makeBossContext(
  adapters: Adapters,
  rootId: string,
  sessionId: string,
  cwd: string,
): RequestContext | undefined {
  const agent = (adapters.agents.get(rootId) ?? adapters.agents.get(sessionId)) as AgentRef | undefined
  if (!agent) return undefined
  return {
    cwd,
    callerId: rootId,
    callerIsRoot: true,
    callerSlot: ROOT_SLOT,
    actorLabel: '老板',
    actorKind: 'boss',
    callerAgent: agent,
    now: () => new Date().toISOString(),
    isSuperiorOf: async () => false,
  }
}

/** 收件箱回复：调用既有 answerRequest（幂等 + 权限），成功后提交并唤醒发起 agent。 */
export async function answerFromPanel(
  adapters: Adapters,
  input: { rootId: string; sessionId: string; cwd: string; requestId: string; answer: string },
): Promise<PanelAnswerResult> {
  const ctx = makeBossContext(adapters, input.rootId, input.sessionId, input.cwd)
  if (!ctx) return { ok: false, error: '找不到活跃的老板会话，无法答复' }
  const store = requestStoreFor(input.cwd)
  const result = await answerRequest(ctx, store, { requestId: input.requestId, answer: input.answer })
  if (!result.ok && result.already === undefined) return { ok: false, error: result.error ?? '答复失败' }
  if (result.already !== undefined) return { ok: true, status: result.status, already: true }

  const rec = store.read(input.requestId)
  if (rec) {
    const answerEvent = [...rec.events].reverse().find((e) => e.type === 'answer')
    const answerText = answerEvent?.answer ?? input.answer
    await applyWriteEffects(adapters, ctx.callerAgent, input.cwd, {
      commit: `org: 答复 ${input.requestId}`,
    })
    // 回答回流：仅首次成功回答走到这里（重复回答 / canceled 已在上面按 already 提前返回，不重复唤醒）。
    // AO-005：代发时唤醒 responsibleSlot 的当前活体会话，而不是 origin。
    const targetId = await resolveResponsibleSessionId(adapters, ctx.callerAgent, rec)
    if (targetId) {
      await wakeOriginSession(adapters, {
        sender: ctx.callerAgent,
        originSessionId: targetId,
        requestId: rec.requestId,
        summary: rec.summary,
        answer: answerText,
      })
    }
  }
  return { ok: true, status: 'answered' }
}

/** 收件箱「深谈」：以老板 root 为问题提出者 fork 顾问（pro），结论回填 root 主对话。 */
export async function consultFromPanel(
  adapters: Adapters,
  input: { rootId: string; sessionId: string; cwd: string; topic: string },
): Promise<PanelConsultResult> {
  const ctx = makeBossContext(adapters, input.rootId, input.sessionId, input.cwd)
  if (!ctx) return { ok: false, error: '找不到活跃的老板会话，无法发起深谈' }
  const result = await consult(ctx, adapters, { topic: input.topic })
  if (!result.ok) return { ok: false, error: result.error ?? '深谈发起失败' }
  return { ok: true, advisorId: result.advisorId, message: result.message }
}

/** 收件箱合并答复：成员列表 + 理由 + 共同回答；明细写 org/merges，原始请示保留。 */
export async function mergeFromPanel(
  adapters: Adapters,
  input: {
    rootId: string
    sessionId: string
    cwd: string
    requestIds: string[]
    reason: string
    answer: string
  },
): Promise<PanelMergeResult> {
  const ctx = makeBossContext(adapters, input.rootId, input.sessionId, input.cwd)
  if (!ctx) return { ok: false, error: '找不到活跃的老板会话，无法合并答复' }
  const store = requestStoreFor(input.cwd)
  const result = await mergeInboxRequests(ctx, store, mergeStoreFor(input.cwd), {
    requestIds: input.requestIds,
    reason: input.reason,
    answer: input.answer,
  })
  if (!result.ok) return { ok: false, error: result.error ?? '合并答复失败' }

  const answer = input.answer.trim() === '' ? '知道了' : input.answer.trim()
  const records = (result.requestIds ?? [])
    .map((id) => store.read(id))
    .filter((r): r is NonNullable<typeof r> => r !== undefined)
  commitWorktree(input.cwd, `org: 合并答复 ${result.mergeId}`)
  for (const rec of records) {
    const targetId = await resolveResponsibleSessionId(adapters, ctx.callerAgent, rec)
    if (!targetId) continue
    await sendNotification(
      adapters,
      ctx.callerAgent,
      { kind: 'session', id: targetId },
      `你的请示「${rec.summary}」（${rec.requestId}）已被老板合并答复（${result.mergeId}）：${answer}`,
    )
  }
  return { ok: true, mergeId: result.mergeId, requestIds: result.requestIds, status: result.status }
}
