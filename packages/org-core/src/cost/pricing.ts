// cost/pricing：token 计量 + 参考价估算的纯函数层（§10.2）。
// 价格为参考值（团队规范仓库 prices.yml），非账单。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { resolveTeamRepo } from '../rules/index.js'

/** 单个模型的参考价（元 / 百万 token）。 */
export interface ModelPrice {
  input: number
  output: number
}

/** 团队规范仓库 prices.yml 的配置形状。 */
export interface PricesConfig {
  /** 预算（元），可选；缺省则不校验余额。 */
  budget?: number
  currency?: string
  prices?: Record<string, ModelPrice>
}

/** 单个 agent 的累计 token 用量（来自 tokenMeter 的 tokenUsage 投影）。 */
export interface AgentTokenUsage {
  sessionId: string
  slotId: string
  model: string
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}

/** 读团队规范仓库 prices.yml（缺失/解析失败返回 undefined）。 */
export function readPrices(cwd: string): PricesConfig | undefined {
  try {
    const file = join(resolveTeamRepo(cwd), 'prices.yml')
    if (!existsSync(file)) return undefined
    const parsed = parse(readFileSync(file, 'utf8')) as PricesConfig | undefined
    return parsed?.prices !== undefined || parsed?.budget !== undefined ? parsed : undefined
  } catch {
    return undefined
  }
}

/** 单个 agent 的 token 总量（四桶相加）。 */
export function tokenTotal(usage: AgentTokenUsage): number {
  return usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

/** 单个 agent 的 token 成本估算（元）：输入（含缓存）× input 单价 + 输出 × output 单价。 */
export function estimateTokenCost(usage: AgentTokenUsage, prices: PricesConfig | undefined): number {
  const price = prices?.prices?.[usage.model]
  if (price === undefined) return 0
  const inputTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  return (inputTokens / 1_000_000) * price.input + (usage.outputTokens / 1_000_000) * price.output
}
