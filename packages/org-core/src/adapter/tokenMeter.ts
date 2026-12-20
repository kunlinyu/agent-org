// adapter/tokenMeter：收口 DSH tokenMeter + sessionProjections（token 计量 + 上下文压力，§10.2）。
// 契约依赖：DSH Service `tokenMeter`（ctx.tokenMeter）+ `sessionProjections`（tokenUsage 投影）。
import type { SessionId } from './types.js'

/** tokenUsage 投影的四桶累计用量（与 TokenUsageProjection 对应）。 */
export interface TokenUsageBuckets {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

export interface TokenMeterAdapter {
  /** 读某 session 的累计 token 用量（tokenUsage 投影的 totals）；不可用返回 undefined。 */
  usageOf(session: unknown): TokenUsageBuckets | undefined
  /** 读某 session 的上下文压力（pressureTokens + contextWindow）；字段缺失时省略。 */
  contextPressure(session: unknown): { readonly pressureTokens?: number; readonly contextWindow?: number }
}

export function bindTokenMeter(ctx: unknown): TokenMeterAdapter | undefined {
  const tm = (ctx as { tokenMeter?: unknown }).tokenMeter as {
    contextPressure?: (session: unknown) => { pressureTokens?: number; contextWindow?: number }
  } | undefined
  const sp = (ctx as { sessionProjections?: unknown }).sessionProjections as {
    stateOf?: (session: unknown, key: string) => unknown
  } | undefined
  if (tm === undefined) return undefined
  return {
    usageOf: (session) => {
      try {
        const state = sp?.stateOf?.(session, 'tokenUsage') as { totals?: TokenUsageBuckets } | undefined
        return state?.totals
      } catch {
        return undefined
      }
    },
    contextPressure: (session) => {
      try {
        return tm.contextPressure?.(session) ?? {}
      } catch {
        return {}
      }
    },
  }
}

export type { SessionId }
