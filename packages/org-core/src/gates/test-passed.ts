// gates/test-passed：执行者自测通过检测（tools/result 观察）→ 写任务卡 test-passed 事件（幂等）。
// 注意：rd 合入前「必须 test-passed」的校验留 Step 14；本步只做事件产生（旁路标记，尽力而为）。
import { scanTaskRecords } from '../projections/scan.js'
import { TaskStore } from '../tasks/store.js'
import type { TaskEvent } from '../tasks/types.js'
import { hasValidTestPassed } from '../merge/service.js'

const TEST_COMMAND_PATTERNS: readonly RegExp[] = [
  /(?:^|[;&|\n])\s*(?:pnpm|npm|yarn|npx)\s+(?:run\s+)?test(?=\b|[:/])/i,
  /\bnode(?:\.exe)?"?\s+--test\b/i,
  /\bnode(?:\.exe)?"?\s+[^\s;|&]*\.(?:test|spec)\.[^\s;|&]*\b/i,
  /\bvitest\b/i,
  /\bjest\b/i,
  /\b(?:mocha|pytest)\b/i,
  /\bpython(?:3)?\s+-m\s+(?:unittest|pytest)\b/i,
  /\bpython(?:3)?\s+[^\s;|&]*test[^\s;|&]*\.py\b/i,
  /\b(?:go|cargo|mvn)\s+test\b/i,
]

/** 是否测试命令（bash/pwsh + 测试模式）。 */
export function isTestCommand(toolName: string, command: string): boolean {
  if (toolName !== 'bash' && toolName !== 'pwsh') return false
  if (typeof command !== 'string' || command.trim().length === 0) return false
  return TEST_COMMAND_PATTERNS.some((p) => p.test(command))
}

/** 测试是否通过（foreground 且 exitCode === 0）。 */
export function isTestPassed(result: unknown): boolean {
  if (result === null || typeof result !== 'object') return false
  const r = result as { isError?: boolean; value?: { kind?: string; exitCode?: number | null } }
  return r.isError === false && r.value?.kind === 'foreground' && r.value.exitCode === 0
}

/** 给执行者当前 task 追加 test-passed 事件（幂等：已有则跳过）。 */
export async function recordTestPassed(
  cwd: string,
  agentId: string,
  taskStore: TaskStore,
  now: string,
): Promise<boolean> {
  const { records } = scanTaskRecords(cwd)
  const task = records.find((t) => {
    const a = t.assignees ?? []
    return a.length > 0 && a[a.length - 1] === agentId
  })
  if (!task) return false
  return taskStore.transact<boolean>(() => {
    const current = taskStore.read(task.taskId)
    if (!current) return false
    // 幂等只对「有效」test-passed 生效：打回（test-invalidated）后重跑测试应重新记录（决策 B）。
    if (hasValidTestPassed(current.events)) return false
    const event: TaskEvent = { type: 'test-passed', at: now, by: agentId }
    taskStore.write({ ...current, updatedAt: now, events: [...current.events, event] })
    return true
  })
}
