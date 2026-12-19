// executors/service：执行者生命周期（spawn/release）+ 前置 spec 状态机（submit/review）。
// 不直接依赖 DSH 运行时；通过 context + adapters 注入，便于单测 mock。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import type { SubagentHandle } from '../adapter/subagent.js'
import { generateId, requireString, type CallerContext } from '../shared/index.js'
import { SpecStore, TaskStore } from '../tasks/store.js'
import { ensureSlot } from '../slots/index.js'
import { COMMON_RULES } from '../roster/persona.js'
import { getRosterHandle } from '../roster/handles.js'
import type { SpecEvent, SpecRecord, TaskRecord } from '../tasks/types.js'
import type { ReleaseExecutorArgs, ReviewSpecArgs, ServiceResult, SpawnExecutorArgs, SubmitSpecArgs } from './types.js'

/** 执行者槽位上限（§4.5 执行者 ×3）。 */
export const MAX_EXECUTORS = 3

/** spawn 时缓存的 activation 句柄，release 时 dispose；进程内有效（重启丢失，见遗留）。 */
const executorHandles = new Map<string, SubagentHandle>()

/** 工具调用上下文。 */
export type ExecutorContext = CallerContext

type SubagentAdapter = Pick<Adapters, 'subagent' | 'agents' | 'permission'>

/** 解析 spawn 执行者的 parent（rd 的 live agent）。 */
async function resolveRdParent(adapters: SubagentAdapter, ctx: ExecutorContext): Promise<AgentRef | undefined> {
  if (ctx.callerSlot === 'rd') return ctx.callerAgent
  if (ctx.callerIsRoot) {
    // DSH 0.3.0-rc.4 起 resolveName 对单 token 槽位名（'rd'）解析失效：resolveAgentPath 未命中时把名字
    // 当 SessionId 原样返回，导致 agents.get('rd') 为 undefined。优先用本进程 spawn 句柄拿 rd 真实 id；
    // 句柄缺失（DSH 重启）时回退 resolveName。
    const handleId = getRosterHandle('rd')?.childId
    const rdId =
      handleId ?? (await adapters.subagent.resolveName(ctx.callerAgent, 'rd', new AbortController().signal))
    return adapters.agents.get(rdId) as AgentRef | undefined
  }
  return undefined
}

/**
 * org_spawn_executor：rd（或 root 代 rd）spawn 一个执行者；不绑任务，执行者自行认领。
 * 校验：仅 rd/root；容量（活跃执行者 < MAX_EXECUTORS）。
 */
/** spawn 依赖注入点（测试注入 ensureSlot 避免真实 git clone）。 */
export interface SpawnDeps {
  ensureSlot?(cwd: string, name: string): string
}

export async function spawnExecutor(
  ctx: ExecutorContext,
  adapters: SubagentAdapter,
  args: SpawnExecutorArgs,
  deps: SpawnDeps = {},
): Promise<ServiceResult> {
  const parent = await resolveRdParent(adapters, ctx)
  if (!parent) {
    return { ok: false, error: 'org_spawn_executor 仅限研发总监（rd）或 root 调用' }
  }
  if (executorHandles.size >= MAX_EXECUTORS) {
    return { ok: false, error: `执行者已达上限 ${MAX_EXECUTORS}（活跃 ${executorHandles.size}），请先释放` }
  }
  const name =
    args?.name !== undefined ? requireString(args.name, 'name') : generateId('exec', new Date(ctx.now())).toLowerCase()
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    return { ok: false, error: `执行者实例名非法: "${name}"` }
  }

  const prompt = [
    '你是执行者（executor），agent-org 单人开发组织的一员。',
    '你的直系上级是研发总监 rd，只有 rd 能派活或打断你。',
    '流程：认领任务并提交 spec（org_submit_spec）→ rd 批准后写码 → 自测（跑测试命令 exit 0）→ 推 feature/<taskId> 分支 → 请求 rd 评审合入。',
    '自测通过（测试命令 exit=0）后 test-passed 由系统自动记录，不要手动用 org_update_task 写 test-passed。',
    '合入由 rd 用 org_merge 完成，不要自己合入主干。',
    '任务结束（合入并 merge-confirmed）后由 rd 释放你。',
    ...COMMON_RULES,
  ].join('\n')

  // Step 15：执行者 cwd 指向独立槽位目录（clone），改动不串槽。
  const slotCwd = (deps.ensureSlot ?? ensureSlot)(ctx.cwd, name)
  const handle = await adapters.subagent.startActivation({
    prompt: [{ type: 'text', text: prompt }],
    label: name,
    name,
    cwd: slotCwd,
    agentPreset: 'org-agent',
    maxDepth: 3,
    parent,
    provider: 'spawn',
    delivery: 'parent',
    signal: new AbortController().signal,
  })
  executorHandles.set(handle.childId, handle)
  // Step 15 补：执行者默认 workspace-write 禁命名管道，git push 会挂 sh.exe；切成完全权限绕开。
  adapters.permission.setFullAccess(handle.childId)
  return { ok: true, executorId: handle.childId, executorName: name }
}

/**
 * org_release_executor：rd（或 root）释放任务的执行者。
 * 校验：任务 events 有 merge-confirmed（DEV-16：合入成功才销毁）。
 */
export async function releaseExecutor(
  ctx: ExecutorContext,
  adapters: SubagentAdapter,
  taskStore: TaskStore,
  args: ReleaseExecutorArgs,
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'rd') {
    return { ok: false, error: 'org_release_executor 仅限研发总监（rd）或 root' }
  }
  const taskId = requireString(args?.taskId, 'taskId')

  return taskStore.transact<ServiceResult>(async () => {
    const task = taskStore.read(taskId)
    if (!task) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }
    if (!task.events.some((e) => e.type === 'merge-confirmed')) {
      return { ok: false, taskId, error: `任务 ${taskId} 尚未 merge-confirmed，不能释放执行者（DEV-16）` }
    }

    const released: string[] = []
    for (const sessionId of task.assignees) {
      const handle = executorHandles.get(sessionId)
      if (handle) {
        await handle.dispose()
        executorHandles.delete(sessionId)
        released.push(sessionId)
      } else {
        // 句柄不在（重启丢失等）：退化为打断。
        adapters.subagent.interrupt(sessionId, { kind: 'ancestor', agent: ctx.callerAgent })
        released.push(sessionId)
      }
    }

    const releasedEvent = { type: 'released' as const, at: ctx.now(), by: ctx.callerSlot }
    const updated: TaskRecord = {
      ...task,
      updatedAt: ctx.now(),
      events: [...task.events, releasedEvent],
    }
    taskStore.write(updated)
    return { ok: true, taskId, executorId: released[released.length - 1] }
  })
}

/**
 * org_submit_spec：执行者提交 spec，隐含认领任务（assignees 空时追加自己）。
 * 校验：执行者身份；任务未 done；「任务属于自己」= assignees 空或最后一个==自己。
 */
export async function submitSpec(
  ctx: ExecutorContext,
  taskStore: TaskStore,
  specStore: SpecStore,
  args: SubmitSpecArgs,
): Promise<ServiceResult> {
  // 执行者身份：用 spawn 时登记的句柄判断（namesOf().self 对 depth 2 返回树路径 rd/exec-x，不能当槽位 id 用）。
  if (!executorHandles.has(ctx.callerId)) {
    return { ok: false, error: 'org_submit_spec 仅限执行者调用' }
  }
  const taskId = requireString(args?.taskId, 'taskId')
  const summary = requireString(args?.summary, 'summary')

  return taskStore.transact<ServiceResult>(() => {
    const task = taskStore.read(taskId)
    if (!task) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }
    if (task.status === 'done') return { ok: false, taskId, error: `任务 ${taskId} 已 done，不能提交 spec` }
    if (task.assignees.length > 0 && task.assignees[task.assignees.length - 1] !== ctx.callerId) {
      return { ok: false, taskId, error: `任务 ${taskId} 属于别的执行者，不能提交 spec` }
    }

    const now = ctx.now()
    // 认领（assignees 空 → 追加自己）。
    const updated: TaskRecord =
      task.assignees.length === 0
        ? {
            ...task,
            assignees: [ctx.callerId],
            updatedAt: now,
            events: [
              ...task.events,
              { type: 'assigned' as const, at: now, by: ctx.callerSlot, assignee: ctx.callerId },
            ],
          }
        : task
    if (task.assignees.length === 0) taskStore.write(updated)

    const submittedEvent: SpecEvent = { type: 'submitted', at: now, by: ctx.callerSlot, author: ctx.callerId }
    const spec: SpecRecord = {
      taskId,
      author: ctx.callerId,
      authorSlot: ctx.callerSlot,
      summary,
      status: 'submitted',
      createdAt: now,
      events: [submittedEvent],
    }
    specStore.write(spec)
    return { ok: true, taskId }
  })
}

/**
 * org_review_spec：rd 审批 spec（approve/reject）。
 * 校验：rd/root；spec 存在且 submitted。
 */
export async function reviewSpec(
  ctx: ExecutorContext,
  taskStore: TaskStore,
  specStore: SpecStore,
  args: ReviewSpecArgs,
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'rd') {
    return { ok: false, error: 'org_review_spec 仅限研发总监（rd）或 root' }
  }
  const taskId = requireString(args?.taskId, 'taskId')
  if (typeof args?.approve !== 'boolean') {
    return { ok: false, taskId, error: 'approve 必须是布尔值' }
  }
  const note = args?.note
  if (note !== undefined && typeof note !== 'string') {
    return { ok: false, taskId, error: 'note 必须是字符串' }
  }

  return specStore.transact<ServiceResult>(() => {
    const task = taskStore.read(taskId)
    if (!task) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }
    const spec = specStore.read(taskId)
    if (!spec) return { ok: false, taskId, error: `任务 ${taskId} 尚无 spec` }
    if (spec.status !== 'submitted') {
      return { ok: false, taskId, error: `spec 状态是 ${spec.status}，不能重复评审` }
    }

    const now = ctx.now()
    const reviewedEvent: SpecEvent = { type: 'reviewed', at: now, by: ctx.callerSlot, approve: args.approve }
    const updated: SpecRecord = {
      ...spec,
      status: args.approve ? 'approved' : 'rejected',
      reviewer: ctx.callerSlot,
      ...(note !== undefined ? { reviewNote: note } : {}),
      reviewedAt: now,
      events: [...spec.events, reviewedEvent],
    }
    specStore.write(updated)
    return { ok: true, taskId }
  })
}

/** 判断 sessionId 是否为活跃执行者（spawn 时登记；进程内有效，重启丢失）。 */
export function isExecutor(sessionId: string): boolean {
  return executorHandles.has(sessionId)
}

/** 测试辅助：清空执行者句柄缓存。 */
export function resetExecutorHandles(): void {
  executorHandles.clear()
}
