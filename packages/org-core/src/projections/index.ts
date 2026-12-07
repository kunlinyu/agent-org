// projections 模块汇总：orgRequests（收件箱）/ orgBusiness（业务态）/ orgCost（成本）。
// 三个投影全部从项目 git 单据文件派生，不建第二份存储；纯函数、可重复计算、幂等。
// 实时触发（session/flush）与 client 面板消费留 Step 12，本步只交付纯派生函数 + 契约测试。
import { computeRequests } from './requests.js'
import { computeBusiness, scanTaskRecords } from './business.js'
import { computeCost } from './cost.js'
import type { Projections } from './types.js'

/** 一次性计算三个投影（now 可注入，便于测试 waitMs）。 */
export function computeProjections(cwd: string, now: Date | string = new Date()): Projections {
  return {
    requests: computeRequests(cwd, now),
    business: computeBusiness(cwd),
    cost: computeCost(cwd),
  }
}

export { computeRequests } from './requests.js'
export { computeBusiness, scanTaskRecords } from './business.js'
export { computeCost } from './cost.js'
export type {
  InboxRow,
  InboxProjection,
  TaskProjection,
  BusinessProjection,
  CostProjection,
  Projections,
} from './types.js'
