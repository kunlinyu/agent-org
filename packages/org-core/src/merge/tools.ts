// merge/tools：把合入/打回暴露为 org_merge 工具（手写 ToolDefinition）。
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
import { SpecStore, TaskStore } from '../tasks/store.js'
import { mergeTask } from './service.js'
import type { MergeArgs, ServiceResult, ToolResult } from './types.js'

const OUTPUT_SCHEMA = outputSchema({
  taskId: { type: 'string' },
  action: { type: 'string', description: 'merged | rejected' },
})

const taskStoreFor = makeStoreCache((cwd: string) => new TaskStore(cwd))
const specStoreFor = makeStoreCache((cwd: string) => new SpecStore(cwd))

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
  return {
    ok: true,
    ...(r.taskId !== undefined ? { taskId: r.taskId } : {}),
    ...(r.action !== undefined ? { action: r.action } : {}),
    message: r.action === 'rejected' ? `任务 ${r.taskId} 已打回重写` : `任务 ${r.taskId} 已合入主干（merge-confirmed）`,
  }
}

function definitionMerge(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_merge',
    description:
      'Merge a feature/fix branch into main (rd review), or reject it back to the executor. ' +
      'Only rd (and root) may merge. Requires an approved spec and a valid test-passed ' +
      '(rejecting invalidates the previous test-passed).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id to merge or reject.' },
        approve: {
          type: 'boolean',
          description: 'true merges (fast-forward + delete branch); false rejects back to the executor.',
        },
        reason: { type: 'string', description: 'Reject reason; recommended when approve=false.' },
        branch: { type: 'string', description: 'Branch to merge; defaults to feature/<taskId>.' },
      },
      required: ['taskId', 'approve'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = await mergeTask(ctx, taskStoreFor(ctx.cwd), specStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        const a = args as MergeArgs
        const task = taskStoreFor(ctx.cwd).read(r.taskId!)
        const executorId = task && task.assignees.length > 0 ? task.assignees[task.assignees.length - 1] : undefined
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: r.action === 'rejected' ? `org: 打回任务 ${r.taskId}` : `org: 合入任务 ${r.taskId}`,
          notify:
            r.action === 'rejected' && executorId !== undefined
              ? {
                  target: { kind: 'session' as const, id: executorId },
                  message: `任务「${r.taskId}」被 rd 打回${a.reason ? `：${a.reason}` : ''}，请修改后重新自测并请求评审`,
                }
              : undefined,
        })
      }
      return toToolResult(r)
    },
  }
}

export function registerMergeTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionMerge(adapters))]
}
