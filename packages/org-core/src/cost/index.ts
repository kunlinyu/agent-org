// cost：成本报告 —— 工时估算（求和 estimateMinutes）+ token 计量（按模型/agent）+ 余额校验（§10.2）。
// 价格为参考值（团队规范仓库 prices.yml），非账单。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { computeCost } from '../projections/index.js'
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

/** org_cost_report 的结构化返回。 */
export interface CostReport {
  implemented: true
  estimatedMinutes: number
  estimatedHours: number
  estimatedTaskCount: number
  totalTokens: number
  tokenCost: number
  currency: string
  budget?: number
  balance?: number
  note: string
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

/** 计算成本报告：工时估算 + token 计量 + 余额（纯函数，usage 由运行时采集后传入）。 */
export function computeCostReport(cwd: string, usages: AgentTokenUsage[] = []): CostReport {
  const cost = computeCost(cwd)
  const prices = readPrices(cwd)
  const currency = prices?.currency ?? 'CNY'
  let totalTokens = 0
  let tokenCost = 0
  for (const u of usages) {
    totalTokens += tokenTotal(u)
    tokenCost += estimateTokenCost(u, prices)
  }
  const budget = prices?.budget
  const roundedTokenCost = Math.round(tokenCost * 100) / 100
  const balance = budget === undefined
    ? undefined
    : Math.round(Math.max(0, budget - roundedTokenCost) * 100) / 100
  return {
    implemented: true,
    estimatedMinutes: cost.estimatedMinutes,
    estimatedHours: cost.estimatedHours,
    estimatedTaskCount: cost.estimatedTaskCount,
    totalTokens,
    tokenCost: roundedTokenCost,
    currency,
    ...(budget !== undefined ? { budget } : {}),
    ...(balance !== undefined ? { balance } : {}),
    note: '工时估算 + token 计量（参考价，非账单）',
  }
}
