// roster/handles：常驻槽位 spawn 句柄缓存（进程内）。
// Step 16：propose_roster「删」用 dispose 真正销毁；句柄丢失（DSH 重启）退化 interrupt。
import type { SubagentHandle } from '../adapter/subagent.js'

const rosterHandles = new Map<string, SubagentHandle>()

/** ensureRoster spawn 常驻槽位后登记句柄。 */
export function registerRosterHandle(slotId: string, handle: SubagentHandle): void {
  rosterHandles.set(slotId, handle)
}

export function getRosterHandle(slotId: string): SubagentHandle | undefined {
  return rosterHandles.get(slotId)
}

/** 测试辅助：清空句柄缓存。 */
export function resetRosterHandles(): void {
  rosterHandles.clear()
}
