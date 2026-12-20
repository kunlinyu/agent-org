// discussion/tools：org_consult 工具（深谈 fork 顾问）。
import type { Adapters } from '../adapter/index.js'
import { bindCallerContext, outputSchema, renderJson, requireOk, type LocalToolDefinition } from '../shared/index.js'
import { consult } from './service.js'
import type { ConsultArgs, ServiceResult } from './types.js'

function toResult(r: ServiceResult) {
  requireOk(r)
  return {
    ok: true,
    ...(r.advisorId !== undefined ? { advisorId: r.advisorId } : {}),
    message: r.message ?? '已处理',
  }
}

function definitionConsult(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_consult',
    description:
      'Start a deep discussion (深谈): fork an independent "advisor" agent that inherits the caller context ' +
      'plus project requirements (docs/requirements/*.md) and architecture (docs/architecture.md), ' +
      'and only echoes back its conclusion to the caller.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', description: 'Discussion topic, one sentence.' },
      },
      required: ['topic'],
    },
    output: { schema: outputSchema({ advisorId: { type: 'string' } }), render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = await consult(ctx, adapters, args as ConsultArgs)
      return toResult(r)
    },
  }
}

export function registerDiscussionTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionConsult(adapters))]
}
