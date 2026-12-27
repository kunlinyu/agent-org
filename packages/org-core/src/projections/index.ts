// projections 模块汇总：orgRequests（收件箱）/ orgBusiness（业务态）/ orgCost（成本）/ 看板（Step 43）。
// 全部从项目 git 单据文件派生，不建第二份存储；scan 层（IO）+ 纯派生层（可单测），可重复计算、幂等。
import { computeRequests } from './requests.js'
import { computeBusiness } from './business.js'
import { computeCost } from './cost.js'
import { computeBoard } from './board.js'
import type { Projections } from './types.js'

/** 一次性计算三个投影（now 可注入，便于测试 waitMs）。 */
export function computeProjections(cwd: string, now: Date | string = new Date()): Projections {
  return {
    requests: computeRequests(cwd, now),
    business: computeBusiness(cwd),
    cost: computeCost(cwd),
    board: computeBoard(cwd),
  }
}

export {
  computeRequests,
  buildRequests,
  buildInboxRow,
  isWaiting,
  normalizeEvents,
  INBOX_RECENT_CLOSED_LIMIT,
  buildInboxDetail,
  computeInboxDetail,
} from './requests.js'
export { computeBusiness, buildTaskProjection } from './business.js'
export { computeCost, buildCost } from './cost.js'
export {
  computeBoard,
  buildBoardRequirement,
  buildBoardTask,
  buildBoardReport,
  buildMilestones,
  RECENT_REPORT_LIMIT,
} from './board.js'
export {
  scanRequestRecords,
  scanTaskRecords,
  scanRequirementRecords,
  scanReportRecords,
  scanSpec,
  scanReportCount,
  type ScanResult,
  type ScannedReport,
} from './scan.js'
export type {
  InboxRow,
  InboxProjection,
  InboxDetail,
  TaskProjection,
  BusinessProjection,
  CostProjection,
  MilestoneStatus,
  MilestoneProjection,
  BoardRequirement,
  BoardTask,
  BoardReport,
  BoardProjection,
  CostGroupDimension,
  CostGroupRow,
  CostGroups,
  Projections,
} from './types.js'
