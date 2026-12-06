// ops/tools：把编制/观测/控制/初始化暴露为六个 org_* 工具（手写 ToolDefinition）。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { ROOT_SLOT } from '../roster/index.js'
import { bootstrap, costReport, pause, proposeRoster, resume, status, type OpsContext } from './service.js'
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
    message: { type: 'string' },
    preview: { type: 'string' },
    data: { type: 'object', additionalProperties: true },
  },
  required: ['ok', 'message'],
} as const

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

function isOrgProject(cwd: string): boolean {
  try { return existsSync(join(cwd, 'org', 'layout.yml')) } catch { return false }
}

async function buildContext(adapters: Adapters, exec: ToolExec, requireOrg = true): Promise<OpsContext> {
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
  if (requireOrg && !isOrgProject(cwd)) throw new Error('当前不在 agent-org 项目目录（缺少 org/layout.yml）')
  return { cwd, callerId, callerIsRoot, callerSlot, callerAgent: agent, now: () => new Date().toISOString() }
}

function toToolResult(r: ServiceResult): ToolResult {
  if (!r.ok) throw new Error(r.error ?? '请求失败')
  return {
    ok: true,
    message: r.message ?? '已处理',
    ...(r.preview !== undefined ? { preview: r.preview } : {}),
    ...(r.data !== undefined ? { data: r.data } : {}),
  }
}

function renderJson(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function definitionBootstrap(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_bootstrap',
    description:
      'Initialize an agent-org project: generate org/layout.yml (default roster) and directory skeleton. Only root, only when not yet initialized.',
    parameters: EMPTY_PARAMS,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(_args, exec) {
      const ctx = await buildContext(adapters, exec, false)
      return toToolResult(bootstrap(ctx, {}))
    },
  }
}

function definitionProposeRoster(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_propose_roster',
    description:
      'Propose a roster change (write a draft + fixed preview) or apply a confirmed draft (rewrite layout.yml, spawn additions, drain removals). '
      + 'Only root. Pass apply=true to execute after confirmation.',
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
      return toToolResult(r)
    },
  }
}

function definitionStatus(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_status',
    description: 'Read-only global status: subagent tree and task-card statistics. Never writes events.',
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
    description: 'Read-only cost report (placeholder; full estimation lands in Step 11). Only hr or root.',
    parameters: EMPTY_PARAMS,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    async execute(_args, exec) {
      const ctx = await buildContext(adapters, exec)
      return toToolResult(costReport(ctx, {}))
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
    adapters.hooks.registerTool(definitionProposeRoster(adapters)),
    adapters.hooks.registerTool(definitionStatus(adapters)),
    adapters.hooks.registerTool(definitionCostReport(adapters)),
    adapters.hooks.registerTool(definitionPause(adapters)),
    adapters.hooks.registerTool(definitionResume(adapters)),
  ]
}
