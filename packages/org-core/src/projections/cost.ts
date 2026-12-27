// projections/cost：orgCost 的文件派生空壳（Step 49 起成本投影改为纯 token 口径）。
// 运行时 usage 不在文件里：真实成本投影由 cost/index.ts 的 computeCostProjection(cwd, usages) 现算；
// 这里只保留与 scanTaskRecords / skipped 对齐的空投影，供 computeProjections 汇总结构使用。
import { scanTaskRecords } from './scan.js'
import type { TaskRecord } from '../tasks/types.js'
import type { CostProjection } from './types.js'

/** 空 token 投影（无运行时 usage 时的基线；不读 estimateMinutes）。 */
export function buildCost(_records: TaskRecord[], skipped: string[] = []): CostProjection {
  return {
    totalTokens: 0,
    tokenCost: 0,
    currency: 'CNY',
    groups: { agent: [], model: [], task: [] },
    note: '无运行时 token 用量（文件派生空投影；面板成本见 computeCostProjection）',
    skipped,
  }
}

/** 仅文件层的空成本投影（运行时 usage 由 cost/index.ts 的 computeCostProjection 注入）。 */
export function computeCost(cwd: string): CostProjection {
  const { records, skipped } = scanTaskRecords(cwd)
  return buildCost(records, skipped)
}
