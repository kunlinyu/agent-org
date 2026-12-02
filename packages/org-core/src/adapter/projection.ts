// adapter/projection：收口事件订阅（投影从 git 派生，事件仅作实时触发与审计）。
// 契约依赖：DSH Event `session/event`（post-commit append feed）、`session/flush`。
export interface ProjectionAdapter {
  onSessionEvent(listener: (session: unknown, event: unknown) => void): () => void
  onSessionFlush(listener: (session: unknown) => void | Promise<void>): () => void
}

export function bindProjection(ctx: unknown): ProjectionAdapter {
  const on = (ctx as { on?: unknown }).on as (name: string, listener: (...args: unknown[]) => unknown) => () => void
  return {
    onSessionEvent: (listener) => on('session/event', listener),
    onSessionFlush: (listener) => on('session/flush', listener),
  }
}
