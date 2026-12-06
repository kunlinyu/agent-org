// executors/tools：把执行者/spec 暴露为四个 org_* 工具（手写 ToolDefinition）。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { ROOT_SLOT } from '../roster/index.js'
import { TaskStore } from '../tasks/store.js'
import { SpecStore } from './store.js'
import { releaseExecutor, reviewSpec, spawnExecutor, submitSpec, type ExecutorContext } from './service.js'
import type { ServiceResult, ToolResult } from './types.js'

interface ToolExec {
  readonly agent?: AgentRef
  readonly signal?: unknown
}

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
    executorId: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
} as const

const taskStores = new Map<string, TaskStore>()
const specStores = new Map<string, SpecStore>()

function taskStoreFor(cwd: string): TaskStore {
  let s = taskStores.get(cwd)
  if (!s) { s = new TaskStore(cwd); taskStores.set(cwd, s) }
  return s
}

function specStoreFor(cwd: string): SpecStore {
  let s = specStores.get(cwd)
  if (!s) { s = new SpecStore(cwd); specStores.set(cwd, s) }
  return s
}

function isOrgProject(cwd: string): boolean {
  try { return existsSync(join(cwd, 'org', 'layout.yml')) } catch { return false }
}

async function buildContext(adapters: Adapters, exec: ToolExec): Promise<ExecutorContext> {
  const agent = exec.agent
  if (!agent) throw new Error('org_* 工具缺少调用者 agent 上下文')
  const callerId = agent.id
  const session = adapters.sessions.get(callerId)
  const callerIsRoot = !session || session.header.origin !== 'subagent'
  let callerSlot: string
  if (callerIsRoot) {
    callerSlot = ROOT_SLOT
  } else {
    try { callerSlot = adapters.subagent.namesOf(agent).self } catch { callerSlot = callerId }
  }
  const cwd = await adapters.workingDirectory.ensure(agent, exec.signal)
  if (!isOrgProject(cwd)) throw new Error('当前不在 agent-org 项目目录（缺少 org/layout.yml）')
  return { cwd, callerId, callerIsRoot, callerSlot, callerAgent: agent, now: () => new Date().toISOString() }
}

function toToolResult(r: ServiceResult): ToolResult {
  if (!r.ok) throw new Error(r.error ?? '请求失败')
  return {
    ok: true,
    ...(r.taskId !== undefined ? { taskId: r.taskId } : {}),
    ...(r.executorId !== undefined ? { executorId: r.executorId } : {}),
    message: r.executorId !== undefined ? `执行者 ${r.executorId} 已处理` : `任务 ${r.taskId} 已处理`,
  }
}

function renderJson(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function definitionSpawnExecutor(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_spawn_executor',
    description:
      'Spawn an executor subagent under rd. Only rd (or root) may spawn. At most 3 live executors. '
      + 'The executor does not bind a task here; it claims a task by submitting a spec.',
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
