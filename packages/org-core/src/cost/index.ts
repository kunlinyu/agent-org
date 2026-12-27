// cost：成本报告 —— 纯 token 计量（按模型/agent/任务）+ 参考价 + 余额校验（§10.2, Step 49 改）。
// 价格为参考值（团队规范仓库 prices.yml），非账单。
import { scanTaskRecords } from '../projections/scan.js'
import type { CostProjection } from '../projections/types.js'
import { buildCostGroups } from './groups.js'
import {
  estimateTokenCost,
  readPrices,
  tokenTotal,
  type AgentTokenUsage,
  type ModelPrice,
  type PricesConfig,
} from './pricing.js'

export { estimateTokenCost, readPrices, tokenTotal }
export type { AgentTokenUsage, ModelPrice, PricesConfig }
export { collectAgentTokenUsages, type UsageSessionLookup, type UsageTreeEntry } from './collect.js'
export { buildCostGroups, resolveTaskForUsage, UNASSIGNED_TASK_KEY, type CostGroupBuild } from './groups.js'

/** org_cost_report 的结构化返回（纯 token 口径；与 PanelView.cost 同口径）。 */
export interface CostReport extends CostProjection {
  implemented: true
}

/** 计算成本投影（Step 49）：token 总用量/成本 + 余额 + agent/model/task 三种分组。 */
export function computeCostProjection(cwd: string, usages: readonly AgentTokenUsage[] = []): CostProjection {
  const { records, skipped } = scanTaskRecords(cwd)
  const prices = readPrices(cwd)
  const currency = prices?.currency ?? 'CNY'
  let totalTokens = 0
  let rawCost = 0
  for (const usage of usages) {
    totalTokens += tokenTotal(usage)
    rawCost += estimateTokenCost(usage, prices)
  }
  const tokenCost = Math.round(rawCost * 100) / 100
  const budget = prices?.budget
  const balance =
    budget === undefined
      ? undefined
      : Math.round(Math.max(0, budget - tokenCost) * 100) / 100
  const groups = buildCostGroups(records, usages, prices)
  return {
    totalTokens,
    tokenCost,
    currency,
    ...(budget !== undefined ? { budget } : {}),
    ...(balance !== undefined ? { balance } : {}),
    groups: { agent: groups.agent, model: groups.model, task: groups.task },
    note: '参考价（prices.yml），非账单',
    skipped,
  }
}

/** 计算成本报告（org_cost_report 与面板共用；纯 token 口径，不再含工时估算）。 */
export function computeCostReport(cwd: string, usages: readonly AgentTokenUsage[] = []): CostReport {
  return { implemented: true, ...computeCostProjection(cwd, usages) }
}
