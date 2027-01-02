// panel/channel：DSH Connection 的 Host→Client 通用 RPC 通道（不落盘、不走 Typert codegen）。
// 同款用法见 DSH 自带 dsh-timeline：connection.rpc.handle(channel, handler) / client connection.rpc.call。
import type { Adapters } from '../adapter/index.js'
import type { SessionHeaderLite } from '../adapter/sessionQuery.js'
import { getClockState } from '../clock/index.js'
import { computeInboxDetail, type InboxDetail } from '../projections/index.js'
import { isOrgProject, resolveProjectRoot } from '../shared/index.js'
import {
  answerFromPanel,
  consultFromPanel,
  mergeFromPanel,
  type PanelActionResult,
} from './actions.js'
import { buildPanelView, emptyPanelView, type PanelView } from './view.js'

export const ORG_PANEL_CHANNEL = '/agent-org'
export const ORG_PANEL_METHOD = 'panel'
export const ORG_INBOX_DETAIL_METHOD = 'inboxDetail'
export const ORG_ANSWER_METHOD = 'answer'
export const ORG_CONSULT_METHOD = 'consult'
export const ORG_MERGE_METHOD = 'mergeRequests'

interface RpcPeerLike {
  principal?: { kind?: string }
}

interface RpcFailure {
  ok: false
  error: { code: string; message: string; details: Record<string, never> }
}

type RpcResult =
  | { ok: true; value: PanelView | InboxDetail | null | undefined | PanelActionResult }
  | RpcFailure

function payloadOf(payload: unknown): Record<string, unknown> {
  return payload !== null && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
}

function failure(code: string, message: string): RpcFailure {
  return { ok: false, error: { code, message, details: {} } }
}

/** 从任意会话（可能为子代理）沿 parentSession 走到树根 session id。 */
function resolveRootSessionId(
  adapters: Adapters,
  sessionId: string,
  headers?: ReadonlyMap<string, SessionHeaderLite>,
): string | undefined {
  let current: string | undefined = sessionId
  for (let i = 0; i < 32 && current !== undefined; i += 1) {
    const session = adapters.sessions.get(current)
    const meta: SessionHeaderLite | undefined = headers?.get(current)
    const header: { readonly parentSession?: string } | undefined = session?.header ?? meta
    if (!header) return undefined
    const parent: string | undefined = header.parentSession
    if (!parent) return current
    current = parent
  }
  return undefined
}

/**
 * 生成 Connection RPC handler（可单测）。
 * method='panel'，payload={ sessionId }；仅 owner 可读；每次调用现算 git 单据。
 */
export function createOrgPanelHandler(adapters: Adapters) {
  return async (
    method: string,
    payload: unknown,
    signal: AbortSignal,
    peer: RpcPeerLike,
  ): Promise<RpcResult> => {
    if (peer?.principal?.kind !== 'owner') {
      return failure('org/forbidden', 'Agent Org panel requires owner access')
    }
    if (
      method !== ORG_PANEL_METHOD
      && method !== ORG_INBOX_DETAIL_METHOD
      && method !== ORG_ANSWER_METHOD
      && method !== ORG_CONSULT_METHOD
      && method !== ORG_MERGE_METHOD
    ) {
      return failure('org/unknown-method', `Unknown method: ${method}`)
    }
    const fields = payloadOf(payload)
    const sessionId = fields.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      return failure('org/invalid-request', 'panel requires { sessionId: string }')
    }
    try {
      signal?.throwIfAborted()
      const session = adapters.sessions.get(sessionId)
      let headers: Map<string, SessionHeaderLite> | undefined
      let cwdRaw = session?.header.cwd
      // 停止子代理后它的 live Session 可能已释放，但 UI 仍在看它的历史。
      // sessionQuery 同时覆盖 live / persisted header；cwd 与父链都由它兜底。
      if ((!session || !cwdRaw) && adapters.sessionQuery) {
        try {
          headers = new Map((await adapters.sessionQuery.listHeaders(signal)).map((h) => [h.id, h]))
          cwdRaw = cwdRaw ?? headers.get(sessionId)?.cwd
        } catch {
          // 查询失败按原逻辑处理（panel 返回空面板，不抛错阻塞 UI）。
        }
      }
      const cwd = cwdRaw ? resolveProjectRoot(cwdRaw) : undefined
      if (!cwd || !isOrgProject(cwd)) {
        if (method === ORG_PANEL_METHOD) return { ok: true, value: emptyPanelView() }
        if (method === ORG_INBOX_DETAIL_METHOD) return { ok: true, value: null }
        return failure('org/not-project', '当前会话不是 agent-org 项目')
      }
      const rootId = resolveRootSessionId(adapters, sessionId, headers) ?? sessionId
      if (method === ORG_INBOX_DETAIL_METHOD) {
        const requestId = fields.requestId
        if (typeof requestId !== 'string' || requestId.length === 0) {
          return failure('org/invalid-request', 'inboxDetail requires { sessionId, requestId }')
        }
        return { ok: true, value: computeInboxDetail(cwd, requestId) ?? null }
      }
      if (method === ORG_ANSWER_METHOD) {
        const requestId = fields.requestId
        const answer = fields.answer
        if (typeof requestId !== 'string' || requestId.length === 0 || typeof answer !== 'string') {
          return failure('org/invalid-request', 'answer requires { sessionId, requestId, answer: string }')
        }
        return {
          ok: true,
          value: await answerFromPanel(adapters, { rootId, sessionId, cwd, requestId, answer }),
        }
      }
      if (method === ORG_CONSULT_METHOD) {
        const topic = fields.topic
        if (typeof topic !== 'string' || topic.trim().length === 0) {
          return failure('org/invalid-request', 'consult requires { sessionId, topic: string }')
        }
        return {
          ok: true,
          value: await consultFromPanel(adapters, { rootId, sessionId, cwd, topic: topic.trim() }),
        }
      }
      if (method === ORG_MERGE_METHOD) {
        const requestIds = fields.requestIds
        const reason = fields.reason
        const answer = fields.answer
        if (
          !Array.isArray(requestIds)
          || requestIds.some((id) => typeof id !== 'string')
          || typeof reason !== 'string'
          || typeof answer !== 'string'
        ) {
          return failure('org/invalid-request', 'mergeRequests requires { sessionId, requestIds: string[], reason, answer }')
        }
        return {
          ok: true,
          value: await mergeFromPanel(adapters, {
            rootId,
            sessionId,
            cwd,
            requestIds: requestIds as string[],
            reason,
            answer,
          }),
        }
      }
      const view = await buildPanelView(adapters, { id: rootId }, cwd, getClockState(rootId).silenced)
      return { ok: true, value: view }
    } catch (error: unknown) {
      if (signal?.aborted) throw error
      return failure('org/panel-failed', error instanceof Error ? error.message : String(error))
    }
  }
}

interface ConnectionScope {
  connection: {
    rpc: {
      handle: (channel: string, handler: ReturnType<typeof createOrgPanelHandler>) => unknown
    }
  }
}

interface InjectingContext {
  inject?: (names: string[], callback: (scope: ConnectionScope) => void) => void
}

/** 在 org-core apply 里注册 RPC 通道；由调用方 context 的 inject 作用域负责卸载。 */
export function registerOrgPanelChannel(ctx: unknown, adapters: Adapters): void {
  const injecting = ctx as InjectingContext
  if (typeof injecting.inject !== 'function') return
  injecting.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle(ORG_PANEL_CHANNEL, createOrgPanelHandler(adapters))
  })
}
