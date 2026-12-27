// cost/collect：从运行时 tokenMeter + 会话树采集每个 agent 的累计 token 用量。
// org_cost_report（ops/service）与面板成本投影（panel/view）共用同一采集逻辑，保证口径一致。
import { modelOf, tierOf } from '../model/tiers.js'
import type { TokenMeterAdapter } from '../adapter/tokenMeter.js'
import type { AgentTokenUsage } from './pricing.js'

/** 会话树条目最小形状（与 DescendantEntry 兼容）。 */
export interface UsageTreeEntry {
  readonly id: string
  readonly path?: string
}

/** 会话读取端口最小形状（与 SessionsAdapter 兼容）。 */
export interface UsageSessionLookup {
  get(id: string): unknown
}

/**
 * 采集每个 agent 的累计 token 用量。
 * tokenMeter 不可用（profile 未装）→ 返回空数组；会话缺失或该会话无 tokenUsage 投影 → 跳过该条。
 * 模型按槽位默认档位映射（tierOf → modelOf），与 org_cost_report 的计量口径一致。
 */
export function collectAgentTokenUsages(
  tokenMeter: TokenMeterAdapter | undefined,
  sessions: UsageSessionLookup,
  descendants: readonly UsageTreeEntry[],
): AgentTokenUsage[] {
  if (tokenMeter === undefined) return []
  const usages: AgentTokenUsage[] = []
  for (const d of descendants) {
    const session = sessions.get(d.id)
    if (!session) continue
    const buckets = tokenMeter.usageOf(session)
    if (buckets === undefined) continue
    const slotId = (d.path ?? '').split('/').pop() ?? d.id
    usages.push({
      sessionId: d.id,
      slotId,
      model: modelOf(tierOf(slotId)),
      inputTokens: buckets.inputTokens,
      outputTokens: buckets.outputTokens,
      cacheReadTokens: buckets.cacheReadTokens,
      cacheWriteTokens: buckets.cacheWriteTokens,
    })
  }
  return usages
}
