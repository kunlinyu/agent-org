// cost：成本报告（估算层）——求和任务工时 + 标注非账单。计量（token）/余额/参考价留 Step 17。
import { computeCost } from '../projections/index.js'

/** org_cost_report 的结构化返回。 */
export interface CostReport {
  implemented: true
  estimatedMinutes: number
  estimatedHours: number
  estimatedTaskCount: number
  note: string
}

/** 计算成本报告（估算层，非账单）。 */
export function computeCostReport(cwd: string): CostReport {
  const cost = computeCost(cwd)
  return {
    implemented: true,
    estimatedMinutes: cost.estimatedMinutes,
    estimatedHours: cost.estimatedHours,
    estimatedTaskCount: cost.estimatedTaskCount,
    note: '估算值（求和任务工时），非账单；计量/余额/参考价留 Step 17',
  }
}
