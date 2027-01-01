// stage 模块汇总（AO-002）：阶段状态 org/stage.yml + org_apply_stage。
export { readStage, writeStage, STAGE_FILE } from './store.js'
export { applyStage, validateStage, buildStageKickoff, INITIAL_STAGE_PROMPT } from './service.js'
export type { StageApplyResult } from './service.js'
export { registerStageTools } from './tools.js'
export type { ApplyStageArgs, StageDeliverable, StageRecord } from './types.js'
