// rules/tools：org_add_rule / org_promote_rule 工具注册。
import type { Adapters } from '../adapter/index.js'
import {
  applyWriteEffects,
  bindCallerContext,
  outputSchema,
  renderJson,
  requireOk,
  type LocalToolDefinition,
} from '../shared/index.js'
import { addRule, promoteRule } from './service.js'
import type { AddRuleArgs, PromoteRuleArgs, ServiceResult } from './types.js'

function toResult(r: ServiceResult) {
  requireOk(r)
  return {
    ok: true,
    ...(r.ruleId !== undefined ? { ruleId: r.ruleId } : {}),
    message: r.message ?? '已处理',
  }
}

function definitionAddRule(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_add_rule',
    description:
      'Write one rule card into the project repository (rules/cards.md). One card = one line with id/scope/date/source. ' +
      'Write = rd / compliance / root. Use it when the same decision repeats a 2nd time, when it conflicts with an existing rule, ' +
      'or when the boss states a generalization such as "以后都…" / "一律…".',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: 'The rule itself, one line.' },
        scope: { type: 'string', description: 'project (default) or team.' },
      },
      required: ['text'],
    },
    output: { schema: outputSchema({ ruleId: { type: 'string' } }), render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = addRule(ctx, args as AddRuleArgs)
      if (r.ok) await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, { commit: `org: 规则卡片 ${r.ruleId}` })
      return toResult(r)
    },
  }
}

function definitionPromoteRule(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_promote_rule',
    description:
      'Promote a project rule card into the team norms repository (KN-3). ' +
      'apply=false (propose) = rd/root adds a ruleId to the promotion list; ' +
      'apply=true = root copies the listed cards into team-repo/rules/cards.md.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ruleId: { type: 'string', description: 'Card id (required when apply=false).' },
        apply: { type: 'boolean', description: 'true = root executes the promotion.' },
      },
      required: [],
    },
    output: { schema: outputSchema({ ruleId: { type: 'string' } }), render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      const r = promoteRule(ctx, args as PromoteRuleArgs)
      if (r.ok) await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, { commit: 'org: 沉淀规则卡片' })
      return toResult(r)
    },
  }
}

export function registerRuleTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionAddRule(adapters)),
    adapters.hooks.registerTool(definitionPromoteRule(adapters)),
  ]
}
