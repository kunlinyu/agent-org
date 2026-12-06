// tasks/tools：把任务/通信暴露为三个 org_* 工具（手写 ToolDefinition）。
import type { Adapters } from '../adapter/index.js'
import { bindCallerIdentity, renderJson, type ToolExec } from '../shared/index.js'
import { ReportStore, TaskStore } from './store.js'
import { assignTask, reportParent, updateTask, type TaskContext } from './service.js'
import type { ServiceResult, ToolResult } from './types.js'

interface LocalToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
  readonly output: {
    readonly schema: unknown
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: ToolExec): Promise<unknown>
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean' },
    taskId: { type: 'string' },
    reportId: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
} as const

const taskStores = new Map<string, TaskStore>()
const reportStores = new Map<string, ReportStore>()

function taskStoreFor(cwd: string): TaskStore {
  let s = taskStores.get(cwd)
  if (!s) { s = new TaskStore(cwd); taskStores.set(cwd, s) }
  return s
}

function reportStoreFor(cwd: string): ReportStore {
  let s = reportStores.get(cwd)
  if (!s) { s = new ReportStore(cwd); reportStores.set(cwd, s) }
  return s
}

async function buildContext(adapters: Adapters, exec: ToolExec): Promise<TaskContext> {
  const id = await bindCallerIdentity(adapters, exec)
  return {
    cwd: id.cwd,
    callerId: id.callerId,
    callerIsRoot: id.callerIsRoot,
    callerSlot: id.callerSlot,
    now: () => new Date().toISOString(),
  }
}

function toToolResult(r: ServiceResult): ToolResult {
  if (!r.ok) throw new Error(r.error ?? '请求失败')
  return {
    ok: true,
    ...(r.taskId !== undefined ? { taskId: r.taskId } : {}),
    ...(r.reportId !== undefined ? { reportId: r.reportId } : {}),
    message: r.reportId !== undefined ? `已汇报 ${r.reportId}` : `任务 ${r.taskId} 已处理`,
  }
}

function definitionAssignTask(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_assign_task',
    description:
      'Create or update a task card. Only rd (and root) may create a task; only root may reassign (add an assignee); '
      + 'only pm (and root) may set milestone; pm must not invent priority (DEV-3). New taskId creates, existing taskId updates.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id; creates the task when absent, updates when present.' },
        type: { type: 'string', description: 'arch | dev | test-dev; required when creating.' },
        reqId: { type: 'string', description: 'Source requirement id.' },
        goal: { type: 'string', description: 'Task goal; required when creating.' },
        acceptanceCriteria: { type: 'string', description: 'Acceptance criteria; required when creating.' },
        subdirs: { type: 'array', items: { type: 'string' }, description: 'Affected subdirectories.' },
        dependencies: { type: 'array', items: { type: 'string' }, description: 'Dependent task ids.' },
        consensusRules: { type: 'array', items: { type: 'string' }, description: 'Relevant consensus rules.' },
        specSnippets: { type: 'array', items: { type: 'string' }, description: 'Applicable spec snippets.' },
        summary: { type: 'string', description: 'Current-state summary.' },
        assignee: { type: 'string', description: 'Reassign: append an assignee session id (root only).' },
        priority: { type: 'string', description: 'Priority; pm must not set it.' },
        estimateMinutes: { type: 'number', description: 'Estimated minutes.' },
        milestone: { type: 'string', description: 'Schedule milestone (pm).' },
      },
      required: ['taskId'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await assignTask(ctx, taskStoreFor(ctx.cwd), args as never)
      return toToolResult(r)
    },
  }
}

function definitionUpdateTask(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_update_task',
    description:
      'Update your own task card (status, estimate, goal, acceptance criteria, summary). '
      + 'Only the current assignee, the creator, or root may update.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id to update.' },
        status: { type: 'string', description: 'todo | doing | reviewing | verifying | done | blocked | waitingUser.' },
        estimateMinutes: { type: 'number', description: 'Estimated minutes.' },
        goal: { type: 'string' },
        acceptanceCriteria: { type: 'string' },
        summary: { type: 'string' },
      },
      required: ['taskId'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await updateTask(ctx, taskStoreFor(ctx.cwd), args as never)
      return toToolResult(r)
    },
  }
}

function definitionReportParent(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_report_parent',
    description:
      'Report to your direct supervisor (the task creator). The report target must equal the task creator.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id the report is about.' },
        conclusion: { type: 'string', description: 'One-line conclusion.' },
        status: { type: 'string', description: 'Task status.' },
        blocking: { type: 'string', description: 'Blocking issue, if any.' },
        target: { type: 'string', description: 'Report recipient; defaults to the task creator, anything else is rejected.' },
      },
      required: ['taskId', 'conclusion'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await reportParent(ctx, taskStoreFor(ctx.cwd), reportStoreFor(ctx.cwd), args as never)
      return toToolResult(r)
    },
  }
}

export function registerTaskTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionAssignTask(adapters)),
    adapters.hooks.registerTool(definitionUpdateTask(adapters)),
    adapters.hooks.registerTool(definitionReportParent(adapters)),
  ]
}
