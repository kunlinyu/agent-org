// executors 模块汇总：执行者生命周期（spec 数据层已归 tasks）。
export { spawnExecutor, releaseExecutor, submitSpec, reviewSpec, MAX_EXECUTORS } from './service.js'
export type { ExecutorContext, SpawnDeps } from './service.js'
export { registerExecutorTools } from './tools.js'
export type {
  SpawnExecutorArgs,
  ReleaseExecutorArgs,
  SubmitSpecArgs,
  ReviewSpecArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
