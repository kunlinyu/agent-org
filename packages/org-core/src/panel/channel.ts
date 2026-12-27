// panel/channel：DSH Connection 的 Host→Client 通用 RPC 通道（不落盘、不走 Typert codegen）。
// 同款用法见 DSH 自带 dsh-timeline：connection.rpc.handle(channel, handler) / client connection.rpc.call。
import type { Adapters } from '../adapter/index.js'
import { getClockState } from '../clock/index.js'
import { computeInboxDetail, type InboxDetail } from '../projections/index.js'
import { isOrgProject, resolveProjectRoot } from '../shared/index.js'
import { buildPanelView, emptyPanelView, type PanelView } from './view.js'

export const ORG_PANEL_CHANNEL = '/agent-org'
export const ORG_PANEL_METHOD = 'panel'
export const ORG_INBOX_DETAIL_METHOD = 'inboxDetail'

interface RpcPeerLike {
  principal?: { kind?: string }
}

interface RpcFailure {
  ok: false
  error: { code: string; message: string; details: Record<string, never> }
}

type RpcResult = { ok: true; value: PanelView | InboxDetail | null | undefined } | RpcFailure

function failure(code: string, message: string): RpcFailure {
  return { ok: false, error: { code, message, details: {} } }
}

/** 从任意会话（可能为子代理）沿 parentSession 走到树根 session id。 */
function resolveRootSessionId(adapters: Adapters, sessionId: string): string | undefined {
  let current: string | undefined = sessionId
  for (let i = 0; i < 32 && current !== undefined; i += 1) {
    const session = adapters.sessions.get(current)
    if (!session) return undefined
    const parent = session.header.parentSession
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
    if (method !== ORG_PANEL_METHOD && method !== ORG_INBOX_DETAIL_METHOD) {
      return failure('org/unknown-method', `Unknown method: ${method}`)
    }
    const sessionId =
      payload !== null && typeof payload === 'object'
        ? (payload as { sessionId?: unknown }).sessionId
        : undefined
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      return failure('org/invalid-request', 'panel requires { sessionId: string }')
    }
    try {
      signal?.throwIfAborted()
      const session = adapters.sessions.get(sessionId)
      const cwd = session?.header.cwd ? resolveProjectRoot(session.header.cwd) : undefined
      if (!cwd || !isOrgProject(cwd)) {
        return { ok: true, value: method === ORG_INBOX_DETAIL_METHOD ? null : emptyPanelView() }
      }
      if (method === ORG_INBOX_DETAIL_METHOD) {
        const requestId =
          payload !== null && typeof payload === 'object'
            ? (payload as { requestId?: unknown }).requestId
            : undefined
        if (typeof requestId !== 'string' || requestId.length === 0) {
          return failure('org/invalid-request', 'inboxDetail requires { sessionId, requestId }')
        }
        return { ok: true, value: computeInboxDetail(cwd, requestId) ?? null }
      }
      const rootId = resolveRootSessionId(adapters, sessionId) ?? sessionId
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
