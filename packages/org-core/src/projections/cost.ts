// projections/cost：成本投影（orgCost）——Step 9 只做「估算」层（求和任务工时），计量/余额留 Step 11。
import { scanTaskRecords } from './scan.js'
import type { TaskRecord } from '../tasks/types.js'
import type { CostProjection } from './types.js'

/** 估算派生（纯函数）：求和任务工时。 */
export function buildCost(records: TaskRecord[], skipped: string[] = []): CostProjection {
  let estimatedMinutes = 0
  let estimatedTaskCount = 0
  for (const r of records) {
    if (typeof r.estimateMinutes === 'number' && Number.isFinite(r.estimateMinutes)) {
      estimatedMinutes += r.estimateMinutes
      estimatedTaskCount += 1
    }
  }
  return {
    estimatedMinutes,
    estimatedHours: Math.round((estimatedMinutes / 60) * 10) / 10,
    estimatedTaskCount,
    note: '估算值（求和任务工时），非账单；计量/余额留 Step 11',
    skipped,
  }
}

/** 计算成本投影。 */
export function computeCost(cwd: string): CostProjection {
  const { records, skipped } = scanTaskRecords(cwd)
  return buildCost(records, skipped)
}
