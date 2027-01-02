// ops/tools：把编制/观测/控制/初始化暴露为六个 org_* 工具（手写 ToolDefinition）。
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
import { bootstrap, costReport, pause, proposeRoster, resume, startRoster, status, type OpsContext } from './service.js'
import type { BootstrapArgs, ServiceResult, ToolResult } from './types.js'

const OUTPUT_SCHEMA = outputSchema({ preview: { type: 'string' }, data: { type: 'object', additionalProperties: true } })

const SLOT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    role: { type: 'string' },
    parent: { type: 'string' },
    depth: { type: 'number' },
    resident: { type: 'boolean' },
  },
  required: ['id', 'role', 'parent', 'depth', 'resident'],
} as const

const EMPTY_PARAMS = { type: 'object', additionalProperties: false, properties: {} } as const

function buildContext(adapters: Adapters, exec: ToolExec, requireOrg = true): Promise<OpsContext> {
  return bindCallerContext(adapters, exec, requireOrg)
}

function toToolResult(r: ServiceResult): ToolResult {
  requireOk(r)
  return {
    ok: true,
    message: r.message ?? '已处理',
    ...(r.preview !== undefined ? { preview: r.preview } : {}),
    ...(r.data !== undefined ? { data: r.data } : {}),
  }
}

function definitionBootstrap(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_bootstrap',
    description:
      'Initialize an agent-org project: clone project/team-norms repos, or expand local templates (roles seed), then write org/layout.yml and directory skeleton. It immediately starts the whole cluster (all resident roles) and asks PM to draft the first stage proposal. Only root, only when not yet initialized. ' +
      'Do not call just because a user message arrived: judge the boss intent first. If the boss asked for preliminary work (a branch, analysis, a discussion) before starting the cluster, finish that work first, then ask the boss via org_request_user whether to initialize the whole cluster. If the boss already explicitly asked to initialize now, proceed.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        projectRepo: { type: 'string', description: '项目仓库 git 地址；省略 = 本地新建并展开项目模板。' },
        teamRepo: { type: 'string', description: '团队规范仓库 git 地址；省略 = 本地新建并展开 roles seed。' },
      },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec, false)
      const r = await bootstrap(ctx, adapters, (args ?? {}) as BootstrapArgs)
      if (r.ok) await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, { commit: 'org: bootstrap 初始化' })
      return toToolResult(r)
    },
  }
}

function definitionStartRoster(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_start_roster',
    description:
      'Explicitly start the full resident agent cluster for an already initialized agent-org project: spawn all missing roles from org/layout.yml, start health monitoring, and (if no stage exists) ask PM to draft the first stage proposal. Only root. ' +
      'Do NOT call just because a user message arrived. Judge the boss intent: if the boss only asked for preliminary work, finish that first; when appropriate, ask the boss via org_request_user whether to initialize the whole cluster and call with confirm=true only after the boss agrees (or when the boss already explicitly authorized it). Without confirm=true it only returns a preview and spawns nothing.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        confirm: { type: 'boolean', description: 'true executes the start after the boss has agreed; otherwise only return the preview.' },
      },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      return toToolResult(await startRoster(ctx, adapters, args as never))
    },
  }
}

function definitionProposeRoster(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_propose_roster',
    description:
      'Propose a roster change (write a draft + fixed preview) or apply a confirmed draft (rewrite layout.yml, spawn additions, drain removals). ' +
      'Only root. Pass apply=true to execute after confirmation.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        add: { type: 'array', items: SLOT_SCHEMA, description: 'Slots to add.' },
        remove: { type: 'array', items: { type: 'string' }, description: 'Slot ids to remove.' },
        reason: { type: 'string', description: 'Reason for the change.' },
        apply: { type: 'boolean', description: 'true executes the confirmed draft.' },
      },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await proposeRoster(ctx, adapters, args as never)
      if (r.ok) {
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: 'org: 编制提案',
          notify: { target: { kind: 'root' }, message: '有新的编制变更提案，请确认后 apply' },
        })
      }
      return toToolResult(r)
    },
  }
}

function definitionStatus(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_status',
    description:
      'Read-only global status: subagent tree (with effective model and reasoningEffort), ' +
      'role model table, current stage (org/stage.yml), and task-card statistics. Never writes events.',
    parameters: EMPTY_PARAMS,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(_args, exec) {
      const ctx = await buildContext(adapters, exec)
      return toToolResult(await status(ctx, adapters))
    },
  }
}

function definitionCostReport(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_cost_report',
    description: 'Read-only cost report: pure token usage + tokenCost + budget/balance with agent/model/task groups. Only hr or root.',
    parameters: EMPTY_PARAMS,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(_args, exec) {
      const ctx = await buildContext(adapters, exec)
      return toToolResult(await costReport(ctx, adapters))
    },
  }
}

function definitionPause(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_pause',
    description:
      'Pause the whole tree: steer (not interrupt) every agent to finish its current turn then idle. Only root. Requires confirm=true.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        confirm: { type: 'boolean', description: 'true executes the pause after confirmation.' },
      },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await pause(ctx, adapters, args as never)
      return toToolResult(r)
    },
  }
}

function definitionResume(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_resume',
    description: 'Resume the whole tree: steer every agent to continue. Only root.',
    parameters: EMPTY_PARAMS,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(_args, exec) {
      const ctx = await buildContext(adapters, exec)
      const r = await resume(ctx, adapters, {})
      return toToolResult(r)
    },
  }
}

export function registerOpsTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionBootstrap(adapters)),
    adapters.hooks.registerTool(definitionStartRoster(adapters)),
    adapters.hooks.registerTool(definitionProposeRoster(adapters)),
    adapters.hooks.registerTool(definitionStatus(adapters)),
    adapters.hooks.registerTool(definitionCostReport(adapters)),
    adapters.hooks.registerTool(definitionPause(adapters)),
    adapters.hooks.registerTool(definitionResume(adapters)),
  ]
}
