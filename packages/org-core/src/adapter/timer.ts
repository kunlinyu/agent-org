// adapter/timer：收口定时器能力（停滞/静默检测、超时）。
// 契约依赖：DSH Service `timer`（ctx.timer）。
export interface TimerAdapter {
  timeout(callback: () => void, delay: number): () => void
  interval(callback: () => void, delay: number): () => void
}

export function bindTimer(ctx: unknown): TimerAdapter {
  const t = (ctx as { timer?: unknown }).timer as any
  return {
    timeout: (cb, delay) => t.timeout(cb, delay),
    interval: (cb, delay) => t.interval(cb, delay),
  }
}
