// clock/state：整体执行状态投影 + 停滞/静默判定（纯函数）+ 编制快照（进程内单例）。
// DSH 的 AgentStatus = 'idle' | 'running'（无 'inactive' 第三态；disposal 不是可观察状态）。

/** 整体执行状态：运行中 = 至少一个 running；全面暂停 = 全 idle。 */
export type ExecutionState = 'running' | 'paused'

/** 由各 agent 状态聚合出整体执行状态。 */
export function computeExecutionState(statuses: ReadonlyArray<'idle' | 'running' | undefined>): ExecutionState {
  return statuses.some((s) => s === 'running') ? 'running' : 'paused'
}

/** 停滞：有 agent running 且空闲（无产出）超过阈值。 */
export function decideStall(state: ExecutionState, idleMs: number, thresholdMs: number): boolean {
  return state === 'running' && idleMs > thresholdMs
}

/** 静默：全 idle 且空闲超过阈值。 */
export function decideSilence(state: ExecutionState, idleMs: number, thresholdMs: number): boolean {
  return state === 'paused' && idleMs > thresholdMs
}

// 编制快照（进程内单例）：org-core 建树 / ops apply 后 markSynced；clock 的 drift 检测与之对比。
let syncedLayoutText: string | undefined

export function getSyncedLayout(): string | undefined {
  return syncedLayoutText
}

export function markSyncedLayout(text: string | undefined): void {
  syncedLayoutText = text
}
