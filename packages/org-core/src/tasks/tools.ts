// tasks/tools：把任务/通信暴露为三个 org_* 工具（手写 ToolDefinition）。
import type { Adapters } from '../adapter/index.js'
import {
  applyWriteEffects,
  bindCallerContext,
  makeStoreCache,
  outputSchema,
  renderJson,
  requireOk,
  type LocalToolDefinition,
} from '../shared/index.js'
import { ReportStore, TaskStore } from './store.js'
import { assignTask, reportParent, updateTask } from './service.js'
import type { AssignTaskArgs, ReportArgs, ServiceResult, ToolResult } from './types.js'

const OUTPUT_SCHEMA = outputSchema({ taskId: { type: 'string' }, reportId: { type: 'string' } })

const taskStoreFor = makeStoreCache((cwd: string) => new TaskStore(cwd))
const reportStoreFor = makeStoreCache((cwd: string) => new ReportStore(cwd))

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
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
      'Create or update a task card. Only rd (and root) may create a task; only root may reassign (add an assignee); ' +
      'only pm (and root) may set milestone; pm must not invent priority (DEV-3). New taskId creates, existing taskId updates.',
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
      const ctx = await bindCallerContext(adapters, exec)
      const r = await assignTask(ctx, taskStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        const a = args as AssignTaskArgs
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 任务 ${r.taskId}`,
          notify:
            a.assignee !== undefined
              ? { target: { kind: 'session' as const, id: a.assignee }, message: `你被指派了任务「${a.taskId}」，请查看任务卡并认领` }
              : undefined,
        })
      }
      return toToolResult(r)
    },
  }
}

function definitionUpdateTask(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_update_task',
    description:
      'Update your own task card (status, estimate, goal, acceptance criteria, summary). ' +
      'Only the current assignee, the creator, or root may update.',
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
      const ctx = await bindCallerContext(adapters, exec)
      const r = await updateTask(ctx, taskStoreFor(ctx.cwd), args as never)
      if (r.ok) await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, { commit: `org: 更新任务 ${r.taskId}` })
      return toToolResult(r)
    },
  }
}

function definitionReportParent(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_report_parent',
    description:
      'Report to your direct supervisor (the task creator). The report target must equal the task creator. ' +
      'This is task-level feedback to your supervisor, NOT a channel to the boss: anything needing the boss\'s ' +
      'confirmation, approval, or awareness must go through org_request_user (the inbox is the only boss-facing channel). ' +
      'Keep it short: conclusion <= 120 characters, blocking <= 120 characters. Write only the conclusion, blocker, ' +
      'and what the supervisor must do; do not narrate process, tool calls, arguments, or return values.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id the report is about.' },
        conclusion: { type: 'string', description: 'One-line conclusion, max 120 chars. No process narration; details belong in docs.' },
        status: { type: 'string', description: 'Task status.' },
        blocking: { type: 'string', description: 'Blocking issue or what the supervisor must do, max 120 chars.' },
        target: {
          type: 'string',
          description: 'Report recipient; defaults to the task creator, anything else is rejected.',
        },
      },
      required: ['taskId', 'conclusion'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = await reportParent(ctx, taskStoreFor(ctx.cwd), reportStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        const task = taskStoreFor(ctx.cwd).read(r.taskId!)
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 汇报 ${r.reportId}`,
          notify: task
            ? { target: { kind: 'slot', slot: task.creator }, message: `收到关于任务「${task.taskId}」的汇报：${(args as ReportArgs).conclusion}` }
            : undefined,
        })
      }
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
