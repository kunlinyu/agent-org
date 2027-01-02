// tasks/service：任务卡 + 汇报的业务逻辑（校验 + 权限 + 状态机）。
// 不直接依赖 DSH 运行时；通过 TaskContext 注入调用者身份，便于单测 mock。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { generateId, optionalString, optionalStringArray, requireString, type CallerContext } from '../shared/index.js'
import { REQUIREMENTS_DIR } from '../requirements/store.js'
import { ReportStore, TaskStore } from './store.js'
import { danglingDeps, unmetDeps, wouldCycle } from './deps.js'
import type {
  AssignTaskArgs,
  ReportArgs,
  ReportRecord,
  ServiceResult,
  TaskEvent,
  TaskRecord,
  TaskType,
  UpdateTaskArgs,
} from './types.js'

const TASK_TYPES: readonly TaskType[] = ['arch', 'dev', 'test-dev']

/** 工具调用上下文（由 tools.ts 从 DSH 运行时组装）。 */
export type TaskContext = CallerContext

/**
 * org_assign_task：rd 创建任务（写任务卡）；root 改派（追加 assignee）；pm 排期（milestone）。
 * 校验：pm 不得发明优先级（DEV-3）；改派仅 root；创建仅 rd/root。
 */
export async function assignTask(ctx: TaskContext, store: TaskStore, args: AssignTaskArgs): Promise<ServiceResult> {
  const taskId = requireString(args?.taskId, 'taskId')

  return store.transact<ServiceResult>(() => {
    if (!store.exists(taskId)) {
      return createTask(ctx, store, taskId, args)
    }
    return updateAssignment(ctx, store, taskId, args)
  })
}

function createTask(ctx: TaskContext, store: TaskStore, taskId: string, args: AssignTaskArgs): ServiceResult {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'rd') {
    return { ok: false, taskId, error: 'org_assign_task 创建任务仅限研发总监（rd）' }
  }
  const type = args?.type
  if (!TASK_TYPES.includes(type as TaskType)) {
    return { ok: false, taskId, error: `type 必须是 ${TASK_TYPES.join(' | ')}` }
  }
  const goal = requireString(args?.goal, 'goal')
  const acceptanceCriteria = requireString(args?.acceptanceCriteria, 'acceptanceCriteria')
  const reqId = optionalString(args?.reqId, 'reqId')
  // 轻校验：reqId 存在性（防悬空；不强制 approved）。
  if (reqId !== undefined && !existsSync(join(ctx.cwd, REQUIREMENTS_DIR, `${reqId}.md`))) {
    return { ok: false, taskId, error: `reqId ${reqId} 对应的需求单不存在（${REQUIREMENTS_DIR}/${reqId}.md）` }
  }
  const dependencies = optionalStringArray(args?.dependencies, 'dependencies') ?? []
  // 拆分门禁 1：防悬空依赖。
  const dangling = danglingDeps(store, dependencies)
  if (dangling.length > 0) {
    return { ok: false, taskId, error: `依赖任务不存在：${dangling.join(', ')}` }
  }
  // 拆分门禁 2：防循环依赖。
  if (wouldCycle(store, taskId, dependencies)) {
    return { ok: false, taskId, error: '依赖声明形成循环，禁止' }
  }
  const now = ctx.now()
  const createdEvent: TaskEvent = { type: 'created', at: now, by: ctx.callerSlot, creator: ctx.callerSlot }
  const record: TaskRecord = {
    taskId,
    type: type as TaskType,
    ...(reqId !== undefined ? { reqId } : {}),
    goal,
    acceptanceCriteria,
    subdirs: optionalStringArray(args?.subdirs, 'subdirs') ?? [],
    dependencies,
    consensusRules: optionalStringArray(args?.consensusRules, 'consensusRules') ?? [],
    specSnippets: optionalStringArray(args?.specSnippets, 'specSnippets') ?? [],
    summary: optionalString(args?.summary, 'summary') ?? '',
    assignees: [],
    creator: ctx.callerSlot,
    status: 'todo',
    ...(optionalString(args?.priority, 'priority') !== undefined
      ? { priority: optionalString(args?.priority, 'priority') }
      : {}),
    ...(optionalString(args?.milestone, 'milestone') !== undefined
      ? { milestone: optionalString(args?.milestone, 'milestone') }
      : {}),
    createdAt: now,
    updatedAt: now,
    events: [createdEvent],
  }
  store.write(record)
  return { ok: true, taskId }
}

function updateAssignment(ctx: TaskContext, store: TaskStore, taskId: string, args: AssignTaskArgs): ServiceResult {
  const record = store.read(taskId)
  if (!record) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }

  // pm 发明优先级 → 拒（DEV-3）。
  if (args?.priority !== undefined && ctx.callerSlot === 'pm') {
    return { ok: false, taskId, error: '优先级只由产品经理给，项目经理不得发明优先级' }
  }
  // 改派（追加 assignee）→ 仅 root。
  if (args?.assignee !== undefined && !ctx.callerIsRoot) {
    return { ok: false, taskId, error: '改派（assignee）仅限 root' }
  }
  // 排期（milestone）→ 仅 pm / root。
  if (args?.milestone !== undefined && !ctx.callerIsRoot && ctx.callerSlot !== 'pm') {
    return { ok: false, taskId, error: '排期（milestone）仅限项目经理或 root' }
  }
  // DEV-2：工时只由执行者给；改派/排期不是执行者设工时。
  if (args?.estimateMinutes !== undefined) {
    return { ok: false, taskId, error: '工时（estimateMinutes）只由执行者给（DEV-2），改派/排期不得设' }
  }

  const now = ctx.now()
  const events = [...record.events]
  const assignees = [...record.assignees]
  if (args?.assignee !== undefined) {
    assignees.push(args.assignee)
    events.push({ type: 'assigned', at: now, by: ctx.callerSlot, assignee: args.assignee })
  }
  const updated: TaskRecord = {
    ...record,
    assignees,
    ...(args?.priority !== undefined ? { priority: args.priority } : {}),
    ...(args?.milestone !== undefined ? { milestone: args.milestone } : {}),
    ...(args?.estimateMinutes !== undefined ? { estimateMinutes: args.estimateMinutes } : {}),
    updatedAt: now,
    events,
  }
  store.write(updated)
  return { ok: true, taskId }
}

/**
 * org_update_task：任务 owner（当前 assignee / 创建者 / root）更新自己的任务卡。
 * 校验：只操作自己的任务。
 */
export async function updateTask(ctx: TaskContext, store: TaskStore, args: UpdateTaskArgs): Promise<ServiceResult> {
  const taskId = requireString(args?.taskId, 'taskId')

  return store.transact<ServiceResult>(() => {
    const record = store.read(taskId)
    if (!record) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }

    const isAssignee = record.assignees.length > 0 && record.assignees[record.assignees.length - 1] === ctx.callerId
    const isCreator = record.creator === ctx.callerSlot
    if (!ctx.callerIsRoot && !isAssignee && !isCreator) {
      return { ok: false, taskId, error: 'org_update_task 仅限任务的当前执行者、创建者或 root' }
    }

    const status = args?.status
    if (status !== undefined && typeof status !== 'string') {
      return { ok: false, taskId, error: 'status 必须是字符串' }
    }
    // 开工门禁：todo → doing 时，依赖必须全部 done。
    if (status === 'doing') {
      const unmet = unmetDeps(store, record.dependencies)
      if (unmet.length > 0) {
        return { ok: false, taskId, error: `依赖未完成，不能开始：${unmet.join(', ')}` }
      }
    }
    const estimateMinutes = args?.estimateMinutes
    if (estimateMinutes !== undefined && (typeof estimateMinutes !== 'number' || estimateMinutes < 0)) {
      return { ok: false, taskId, error: 'estimateMinutes 必须是非负数字' }
    }
    // DEV-2：工时只由执行者给。
    if (estimateMinutes !== undefined && !isAssignee) {
      return { ok: false, taskId, error: '工时（estimateMinutes）只由执行者给（DEV-2）' }
    }

    const now = ctx.now()
    const updated: TaskRecord = {
      ...record,
      ...(status !== undefined ? { status: status as TaskRecord['status'] } : {}),
      ...(estimateMinutes !== undefined ? { estimateMinutes } : {}),
      ...(optionalString(args?.goal, 'goal') !== undefined ? { goal: optionalString(args?.goal, 'goal')! } : {}),
      ...(optionalString(args?.acceptanceCriteria, 'acceptanceCriteria') !== undefined
        ? { acceptanceCriteria: optionalString(args?.acceptanceCriteria, 'acceptanceCriteria')! }
        : {}),
      ...(optionalString(args?.summary, 'summary') !== undefined
        ? { summary: optionalString(args?.summary, 'summary')! }
        : {}),
      updatedAt: now,
      events: [
        ...record.events,
        {
          type: 'updated',
          at: now,
          by: ctx.callerSlot,
          ...(status !== undefined ? { status: status as TaskRecord['status'] } : {}),
        },
      ],
    }
    store.write(updated)
    return { ok: true, taskId }
  })
}

/**
 * org_report_parent：任意 agent 向直系上级（= 任务创建者）汇报。
 * 校验：汇报目标必须是任务的创建者。
 */
export async function reportParent(
  ctx: TaskContext,
  taskStore: TaskStore,
  reportStore: ReportStore,
  args: ReportArgs,
): Promise<ServiceResult> {
  const taskId = requireString(args?.taskId, 'taskId')
  const conclusion = requireString(args?.conclusion, 'conclusion')
  if (Array.from(conclusion).length > 120) {
    throw new Error(`conclusion 最多 120 字（当前 ${Array.from(conclusion).length} 字）：只写一句结论，细节放文档 / 汇报文件`)
  }
  const blocking = optionalString(args?.blocking, 'blocking')
  if (blocking !== undefined && Array.from(blocking).length > 120) {
    throw new Error(`blocking 最多 120 字（当前 ${Array.from(blocking).length} 字）：只写阻塞点 / 需要上级做什么`)
  }

  return taskStore.transact<ServiceResult>(() => {
    const task = taskStore.read(taskId)
    if (!task) return { ok: false, taskId, error: `任务 ${taskId} 不存在` }

    const target = optionalString(args?.target, 'target') ?? task.creator
    if (target !== task.creator) {
      return { ok: false, taskId, error: `汇报目标必须是任务创建者（${task.creator}），不能是 ${target}` }
    }

    const reportId = generateId('report', new Date(ctx.now()))
    const record: ReportRecord = {
      reportId,
      taskId,
      reporter: ctx.callerSlot,
      reporterSessionId: ctx.callerId,
      target,
      ...(optionalString(args?.status, 'status') !== undefined
        ? { status: optionalString(args?.status, 'status') }
        : {}),
      conclusion,
      ...(blocking !== undefined ? { blocking } : {}),
      createdAt: ctx.now(),
    }
    reportStore.write(record)
    return { ok: true, taskId, reportId }
  })
}
