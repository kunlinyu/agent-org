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
    /** 当前读法（DSH 0.3.0-rc.4）：values.tokenUsage 是 wire view（四桶 totals 本体的直接字段）。 */
    getProjections?: (
      session: unknown,
      keys?: readonly string[],
    ) => { values?: Record<string, unknown> } | undefined
    /** 旧读法（deprecated）：返回含 totals 的 state；保留兜底兼容。 */
    stateOf?: (session: unknown, key: string) => unknown
  } | undefined
  if (tm === undefined) return undefined
  return {
    usageOf: (session) => {
      try {
        // tokenUsage 投影 totals 的真实字段是 uncachedInputTokens（见 dsh-token-meter TokenUsageProjection），
        // 此处映射到 inputTokens 并兜底 0，避免字段名不匹配产生 undefined → NaN。
        type Totals = {
          uncachedInputTokens?: number
          outputTokens?: number
          cacheReadTokens?: number
          cacheWriteTokens?: number
        }
        // 优先用 sessionProjections.getProjections(session, ['tokenUsage'])（`values.tokenUsage` 即四桶）；
        // 兼容旧 stateOf(session, 'tokenUsage')（返回 { totals, last }）。
        let raw: unknown
        const snapshot = sp?.getProjections?.(session, ['tokenUsage'])
        raw = snapshot?.values?.tokenUsage
        if (raw === undefined) {
          raw = sp?.stateOf?.(session, 'tokenUsage')
        }
        if (raw === undefined) return undefined
        const container = raw as { totals?: Totals } & Totals
        const t = container.totals ?? container
        if (t === undefined) return undefined
        return {
          inputTokens: t.uncachedInputTokens ?? 0,
          outputTokens: t.outputTokens ?? 0,
          cacheReadTokens: t.cacheReadTokens ?? 0,
          cacheWriteTokens: t.cacheWriteTokens ?? 0,
        }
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
