// executors 模块汇总：执行者生命周期 + 前置 spec。
export { SpecStore, generateId } from './store.js'
export { spawnExecutor, releaseExecutor, submitSpec, reviewSpec, MAX_EXECUTORS } from './service.js'
export type { ExecutorContext } from './service.js'
export { registerExecutorTools } from './tools.js'
export type {
  SpecStatus,
  SpecEvent,
  SpecRecord,
  SpawnExecutorArgs,
  ReleaseExecutorArgs,
  SubmitSpecArgs,
  ReviewSpecArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
