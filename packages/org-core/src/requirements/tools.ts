// requirements/tools：把需求单暴露为两个 org_* 工具（手写 ToolDefinition）。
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
import { RequirementStore } from './store.js'
import { createRequirement, reviewRequirement, type RequirementContext } from './service.js'
import type { ReviewRequirementArgs, ServiceResult, ToolResult } from './types.js'

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean' },
    reqId: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
} as const

const requirementStoreFor = makeStoreCache((cwd: string) => new RequirementStore(cwd))

function buildContext(adapters: Adapters, exec: ToolExec): Promise<RequirementContext> {
  return bindCallerContext(adapters, exec)
}

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
  return { ok: true, ...(r.reqId !== undefined ? { reqId: r.reqId } : {}), message: `需求单 ${r.reqId} 已处理` }
}

function definitionCreateRequirement(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_create_requirement',
    description:
      'Create a requirement ticket. Only prd (and root) may create; priority is set by prd (DEV-3).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        reqId: { type: 'string', description: 'Requirement id.' },
        title: { type: 'string', description: 'Requirement title.' },
        description: { type: 'string', description: 'Requirement description.' },
        priority: { type: 'string', description: 'Priority; set by prd (DEV-3).' },
        acceptanceCriteria: { type: 'string', description: 'Acceptance criteria.' },
      },
      required: ['reqId', 'title', 'priority'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await createRequirement(ctx, requirementStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 需求 ${r.reqId}`,
          notify: { target: { kind: 'root' }, message: `新需求「${r.reqId}」已创建，待你放行` },
        })
      }
      return toToolResult(r)
    },
  }
}

function definitionReviewRequirement(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_review_requirement',
    description:
      'Approve or reject a requirement ticket. Only root may review. proposed→approved (approve=true) / proposed→rejected (approve=false).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        reqId: { type: 'string', description: 'Requirement id to review.' },
        approve: { type: 'boolean', description: 'true approves, false rejects.' },
        note: { type: 'string', description: 'Review note.' },
      },
      required: ['reqId', 'approve'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await reviewRequirement(ctx, requirementStoreFor(ctx.cwd), args as never)
      if (r.ok) {
        const rec = requirementStoreFor(ctx.cwd).read(r.reqId!)
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 需求评审 ${r.reqId}`,
          notify: rec
            ? { target: { kind: 'slot', slot: rec.creator }, message: `需求「${rec.reqId}」已被${(args as ReviewRequirementArgs).approve ? '放行' : '驳回'}` }
            : undefined,
        })
      }
      return toToolResult(r)
    },
  }
}

export function registerRequirementTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionCreateRequirement(adapters)),
    adapters.hooks.registerTool(definitionReviewRequirement(adapters)),
  ]
}
