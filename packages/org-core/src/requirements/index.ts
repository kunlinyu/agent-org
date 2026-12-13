// requirements 模块汇总：需求单（落盘 + 状态机 + org_* 工具）。
export { RequirementStore, REQUIREMENTS_DIR } from './store.js'
export { createRequirement, reviewRequirement } from './service.js'
export type { RequirementContext } from './service.js'
export { registerRequirementTools } from './tools.js'
export type {
  RequirementStatus,
  RequirementEvent,
  RequirementRecord,
  CreateRequirementArgs,
  ReviewRequirementArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
