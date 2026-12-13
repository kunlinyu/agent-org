// todos/tools：把私有待办暴露为 org_todo 工具（手写 ToolDefinition）。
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
import { TodoStore } from './store.js'
import { manageTodo, type TodoContext } from './service.js'
import type { ServiceResult, TodoArgs, ToolResult } from './types.js'

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean' },
    slot: { type: 'string' },
    items: { type: 'array', items: { type: 'object', additionalProperties: true } },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
} as const

const todoStoreFor = makeStoreCache((cwd: string) => new TodoStore(cwd))

function buildContext(adapters: Adapters, exec: ToolExec): Promise<TodoContext> {
  return bindCallerContext(adapters, exec)
}

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
  return {
    ok: true,
    ...(r.slot !== undefined ? { slot: r.slot } : {}),
    ...(r.items !== undefined ? { items: r.items } : {}),
    message: `待办 ${r.slot} 已处理`,
  }
}

function definitionTodo(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_todo',
    description:
      'Maintain a decision-maker private todo list (org/todos/<slot>.md). Actions: list / add / done. ' +
      'Write = owner or root; read = owner, hr, or hrd.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        slot: { type: 'string', description: 'Target slot; defaults to the caller.' },
        action: { type: 'string', description: 'list | add | done.' },
        text: { type: 'string', description: 'Todo text (required for add).' },
        id: { type: 'string', description: 'Todo item id (required for done).' },
      },
      required: ['action'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await manageTodo(ctx, todoStoreFor(ctx.cwd), args as never)
      if (r.ok && (args as TodoArgs).action !== 'list') {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, { commit: `org: 待办 ${r.slot}` })
      }
      return toToolResult(r)
    },
  }
}

export function registerTodoTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionTodo(adapters))]
}
