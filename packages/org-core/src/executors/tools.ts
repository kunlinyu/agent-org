// executors/tools：把执行者/spec 暴露为四个 org_* 工具（手写 ToolDefinition）。
import type { Adapters } from '../adapter/index.js'
import {
  applyWriteEffects,
  bindCallerContext,
  makeStoreCache,
  renderJson,
  requireOk,
  type LocalToolDefinition,
  type ToolExec,
} from '../shared/index.js'
import { SpecStore, TaskStore } from '../tasks/store.js'
import { releaseExecutor, reviewSpec, spawnExecutor, submitSpec, type ExecutorContext } from './service.js'
import type { ReleaseExecutorArgs, ReviewSpecArgs, ServiceResult, ToolResult } from './types.js'

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean' },
    taskId: { type: 'string' },
    executorId: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
} as const

const taskStoreFor = makeStoreCache((cwd: string) => new TaskStore(cwd))
const specStoreFor = makeStoreCache((cwd: string) => new SpecStore(cwd))

function buildContext(adapters: Adapters, exec: ToolExec): Promise<ExecutorContext> {
  return bindCallerContext(adapters, exec)
}

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
  return {
    ok: true,
    ...(r.taskId !== undefined ? { taskId: r.taskId } : {}),
    ...(r.executorId !== undefined ? { executorId: r.executorId } : {}),
    message: r.executorId !== undefined ? `执行者 ${r.executorId} 已处理` : `任务 ${r.taskId} 已处理`,
  }
}

function definitionSpawnExecutor(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_spawn_executor',
    description:
      'Spawn an executor subagent under rd. Only rd (or root) may spawn. At most 3 live executors. ' +
      'The executor does not bind a task here; it claims a task by submitting a spec.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: 'Optional executor instance name; defaults to exec-<timestamp>.' },
      },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await spawnExecutor(ctx, adapters, args as never)
      return toToolResult(r)
    },
  }
}

function definitionReleaseExecutor(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_release_executor',
    description:
      'Release the executor(s) of a task. Only rd (or root). Requires the task to be merge-confirmed (DEV-16).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id whose assignees are released.' },
      },
      required: ['taskId'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await releaseExecutor(ctx, adapters, taskStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 释放执行者 ${r.taskId}`,
          notify: { target: { kind: 'slot', slot: 'rd' }, message: `任务「${r.taskId}」的执行者已释放` },
        })
      }
      return toToolResult(r)
    },
  }
}

function definitionSubmitSpec(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_submit_spec',
    description:
      'Submit a short spec for a task. Executor only; claims the task when unclaimed. The task must belong to you.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id to submit a spec for.' },
        summary: { type: 'string', description: 'Short design note.' },
      },
      required: ['taskId', 'summary'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await submitSpec(ctx, taskStoreFor(ctx.cwd), specStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: spec 提交 ${r.taskId}`,
          notify: { target: { kind: 'slot', slot: 'rd' }, message: `任务「${r.taskId}」的 spec 已提交，请评审` },
        })
      }
      return toToolResult(r)
    },
  }
}

function definitionReviewSpec(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_review_spec',
    description: 'Approve or reject a submitted spec. Only rd (or root).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        taskId: { type: 'string', description: 'Task id whose spec is reviewed.' },
        approve: { type: 'boolean', description: 'true approves, false rejects.' },
        note: { type: 'string', description: 'Review note.' },
      },
      required: ['taskId', 'approve'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await reviewSpec(ctx, taskStoreFor(ctx.cwd), specStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        const spec = specStoreFor(ctx.cwd).read(r.taskId!)
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: spec 评审 ${r.taskId}`,
          notify: spec
            ? { target: { kind: 'session' as const, id: spec.author }, message: `你的 spec（任务 ${spec.taskId}）已被${(args as ReviewSpecArgs).approve ? '批准' : '驳回'}` }
            : undefined,
        })
      }
      return toToolResult(r)
    },
  }
}

export function registerExecutorTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionSpawnExecutor(adapters)),
    adapters.hooks.registerTool(definitionReleaseExecutor(adapters)),
    adapters.hooks.registerTool(definitionSubmitSpec(adapters)),
    adapters.hooks.registerTool(definitionReviewSpec(adapters)),
  ]
}
