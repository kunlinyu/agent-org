// stage/tools：org_apply_stage —— PM 在老板确认阶段提案后写入 org/stage.yml，并触发 active 角色的阶段启动消息。
import type { Adapters } from '../adapter/index.js'
import {
  applyWriteEffects,
  bindCallerContext,
  outputSchema,
  renderJson,
  requireOk,
  type LocalToolDefinition,
  type ToolExec,
} from '../shared/index.js'
import { applyStage } from './service.js'
import type { ApplyStageArgs } from './types.js'

const OUTPUT_SCHEMA = outputSchema({ data: { type: 'object', additionalProperties: true } })

const DELIVERABLE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    role: { type: 'string', description: '负责该交付物的 active 角色槽位 id（如 prd / arch）。' },
    output: { type: 'string', description: '交付物是什么。' },
    target: { type: 'string', description: '写到哪份文件 / 单据（可选）。' },
    doneWhen: { type: 'string', description: '完成标准（可选）。' },
  },
  required: ['role', 'output'],
} as const

function definitionApplyStage(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_apply_stage',
    description:
      'Apply the current project stage after the boss has confirmed the stage proposal via org_request_user. ' +
      'Writes org/stage.yml and sends a stage-start message to each active role only (not all roles). ' +
      'Only pm (or root) may call. Every active role needs at least one deliverable; owner must be in activeRoles; ' +
      'confirmedBy must be an answered request id. Re-applying identical content does not re-send messages. ' +
      'Default requirement flow: overall-requirements → architecture-module-split → detailed-requirements → delivery. ' +
      'arch may only be active after the overall-requirements stage is completed; overall-requirements must not include arch; ' +
      'architecture-module-split must activate arch with an arch deliverable. Use org_status.stage to view the current stage.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        stageKind: {
          type: 'string',
          description: 'Stage kind: overall-requirements | architecture-module-split | detailed-requirements | delivery | other. Default flow starts with overall-requirements (pm + prd, no arch).',
        },
        stageId: { type: 'string', description: 'Slug id, e.g. requirement-collection.' },
        name: { type: 'string', description: 'Human-readable stage name.' },
        goal: { type: 'string', description: 'What this stage is for, in one or two sentences.' },
        owner: { type: 'string', description: 'Stage owner slot (pm), must be in activeRoles.' },
        activeRoles: {
          type: 'array',
          items: { type: 'string' },
          description: 'Slots activated for this stage; each receives a kickoff message and must have deliverables.',
        },
        deliverables: {
          type: 'array',
          items: DELIVERABLE_SCHEMA,
          description: 'Deliverables for active roles this stage.',
        },
        exitCriteria: {
          type: 'array',
          items: { type: 'string' },
          description: 'Conditions that must be met before the next stage.',
        },
        milestones: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional rough milestone list (details live in docs/progress.md).',
        },
        confirmedBy: {
          type: 'string',
          description: 'The answered org_request_user request id confirming this stage with the boss.',
        },
      },
      required: ['stageKind', 'stageId', 'name', 'goal', 'owner', 'activeRoles', 'deliverables', 'exitCriteria', 'confirmedBy'],
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec: ToolExec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = await applyStage(ctx, adapters, (args ?? {}) as ApplyStageArgs)
      requireOk(r)
      if (r.unchanged !== true) {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 阶段 ${r.stage?.stageId ?? ctx.now()}`,
        })
      }
      return {
        ok: true,
        message: r.message ?? '阶段已应用',
        data: {
          unchanged: r.unchanged === true,
          notified: r.notified ?? [],
          missing: r.missing ?? [],
          stage: r.stage ?? null,
        },
      }
    },
  }
}

export function registerStageTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionApplyStage(adapters))]
}
