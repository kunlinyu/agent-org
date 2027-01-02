// roster 模块汇总：确定性建树。
export { ensureRoster } from './ensureRoster.js'
export type { RosterResult, DescendantEntry } from './ensureRoster.js'
export {
  DEFAULT_LAYOUT,
  MAX_DEPTH,
  MAX_ACTIVE_SUBAGENTS,
  ROOT_SLOT,
  topoSorted,
  slotPath,
  validateLayout,
  modelRoleKey,
  modelOptionsForRole,
} from './layout.js'
export type { Slot, Layout, RoleModelConfig } from './layout.js'
export { loadLayout } from './loadLayout.js'
export type { LoadLayoutResult } from './loadLayout.js'
export { buildRosterTree } from './tree.js'
export type { TreeSlot } from './tree.js'
export { registerRosterHandle, getRosterHandle, resetRosterHandles } from './handles.js'
export { coldResume, restoreRoster } from './restore.js'
export { restartDecisionMaker, type ContextRestartResult } from './contextRestart.js'
export {
  attachDeferredRosterTrigger,
  isDirectUserMessageEvent,
  type DeferredRosterDeps,
} from './deferredTrigger.js'
