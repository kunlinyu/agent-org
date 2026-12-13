// shared 模块汇总：各领域模块复用的落盘/校验/身份解析基础设施。
export { serializeFrontmatter, parseFrontmatter } from './frontmatter.js'
export { generateId } from './id.js'
export { requireString, optionalString, optionalStringArray } from './validate.js'
export { SerializedStore, FrontmatterStore } from './store.js'
export { renderJson, makeStoreCache, requireOk, outputSchema, type ToolExec, type LocalToolDefinition } from './tool.js'
export {
  isOrgProject,
  bindCallerIdentity,
  bindCallerContext,
  resolveProjectRoot,
  type CallerIdentity,
  type CallerContext,
} from './context.js'
export { commitWorktree, sendNotification, applyWriteEffects, rootOfCaller, type NotifyTarget, type WriteEffects } from './effects.js'
export { resolveMainBranch } from './git.js'
