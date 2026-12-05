// adapter/sessions：收口会话存储读取（判断 root/子代理 + 会话 cwd）。
// 契约依赖：DSH Service `sessions`（ctx.sessions）。
import type { SessionId } from './types.js'

export interface SessionHeaderRef {
  readonly cwd?: string
  readonly origin?: string
  readonly parentSession?: string
  readonly delegationDepth?: number
}

export interface SessionRef {
  readonly header: SessionHeaderRef
}

export interface SessionsAdapter {
  get(id: SessionId): SessionRef | undefined
}

export function bindSessions(ctx: unknown): SessionsAdapter {
  const s = (ctx as { sessions?: unknown }).sessions as { get: (id: string) => SessionRef | undefined }
  return {
    get: (id) => s.get(id),
  }
}
