// merge/service：合入流程业务逻辑（rd 评审合入 / 打回）+ test-passed 有效性判定。
// 不直接依赖 DSH 运行时；git 操作通过 deps.mergeBranch 注入，便于单测 mock。
import { execFileSync } from 'node:child_process'
import { optionalString, requireString, resolveMainBranch, type CallerContext } from '../shared/index.js'
import { SpecStore, TaskStore } from '../tasks/store.js'
import type { TaskEvent } from '../tasks/types.js'
import type { MergeArgs, ServiceResult } from './types.js'

/** 默认 git 合入：探测主干分支 → fetch 分支 → fast-forward 合入主干 → push 主干 → 删远程分支。 */
export function mergeBranchDefault(cwd: string, branch: string): void {
  const mainBranch = resolveMainBranch(cwd)
  execFileSync('git', ['fetch', 'origin', branch], { cwd, stdio: 'ignore' })
  execFileSync('git', ['merge', '--ff-only', `origin/${branch}`], { cwd, stdio: 'ignore' })
  execFileSync('git', ['push', 'origin', mainBranch], { cwd, stdio: 'ignore' })
  execFileSync('git', ['push', 'origin', '--delete', branch], { cwd, stdio: 'ignore' })
}

/** 依赖注入点（测试注入 git 合入操作）。 */
export interface MergeDeps {
  mergeBranch?(cwd: string, branch: string): void
}

/** test-passed 是否有效：有 test-passed 且其后无 test-invalidated（Step 14 决策 B）。 */
export function hasValidTestPassed(events: readonly TaskEvent[]): boolean {
  let lastPassed = -1
  let lastInvalidated = -1
  for (let i = 0; i < events.length; i++) {
    if (events[i].type === 'test-passed') lastPassed = i
    else if (events[i].type === 'test-invalidated') lastInvalidated = i
  }
  return lastPassed >= 0 && lastPassed > lastInvalidated
}

/**
 * org_merge：rd（或 root）评审合入 / 打回。
 * 校验：仅 rd/root；任务存在且未 done；spec 已批准；合入要求 test-passed 有效。
 * 合入：git fast-forward 合入 + 删分支 → merge-confirmed 事件 + 状态 verifying。
 * 打回：merge-rejected + test-invalidated 事件 + 状态 doing（保留分支，决策 A）。
 */
export async function mergeTask(
  ctx: CallerContext,
  taskStore: TaskStore,
  specStore: SpecStore,
  args: MergeArgs,
  deps: MergeDeps = {},
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'rd') {
    return { ok: false, error: 'org_merge 仅限研发总监（rd）或 root 调用' }
  }
  const taskId = requireString(args?.taskId, 'taskId')
  if (typeof args?.approve !== 'boolean') {
    return { ok: false, taskId, error: 'approve 必须是布尔值' }
  }
  const reason = optionalString(args?.reason, 'reason')
  const branch = args?.branch !== undefined ? requireString(args.branch, 'branch') : `feature/${taskId}`

  return taskStore.transact<ServiceResult>(() => {
    const task = taskStore.read(taskId)
    if (!task) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }
    if (task.status === 'done') return { ok: false, taskId, error: `任务 ${taskId} 已 done，不能合入` }

    const spec = specStore.read(taskId)
    if (!spec || spec.status !== 'approved') {
      return { ok: false, taskId, error: `任务 ${taskId} 的 spec 尚未批准，不能合入（DEV-11）` }
    }

    const now = ctx.now()

    if (!args.approve) {
      // 打回（决策 A）：保留分支 + 状态回 doing + merge-rejected + test-invalidated（作废 test-passed）。
      const events: TaskEvent[] = [
        ...task.events,
        { type: 'merge-rejected', at: now, by: ctx.callerSlot, ...(reason !== undefined ? { reason } : {}) },
        { type: 'test-invalidated', at: now, by: ctx.callerSlot },
      ]
      taskStore.write({ ...task, status: 'doing', updatedAt: now, events })
      return { ok: true, taskId, action: 'rejected' }
    }

    // 合入：test-passed 必须有效（决策 B）。
    if (!hasValidTestPassed(task.events)) {
      return { ok: false, taskId, error: `任务 ${taskId} 尚无有效的 test-passed（自测未通过或已作废），不能合入` }
    }

    const merge = deps.mergeBranch ?? ((cwd: string, b: string) => mergeBranchDefault(cwd, b))
    try {
      merge(ctx.cwd, branch)
    } catch (err) {
      return { ok: false, taskId, error: `合入失败：${err instanceof Error ? err.message : String(err)}` }
    }

    const event: TaskEvent = { type: 'merge-confirmed', at: now, by: ctx.callerSlot, branch }
    taskStore.write({ ...task, status: 'verifying', updatedAt: now, events: [...task.events, event] })
    return { ok: true, taskId, action: 'merged' }
  })
}
