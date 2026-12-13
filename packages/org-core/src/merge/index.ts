// merge 模块汇总：合入流程（rd 评审合入 / 打回 + test-passed 有效性判定）。
export { mergeTask, hasValidTestPassed, mergeBranchDefault, type MergeDeps } from './service.js'
export { registerMergeTools } from './tools.js'
export type { MergeArgs, ServiceResult, ToolResult } from './types.js'
