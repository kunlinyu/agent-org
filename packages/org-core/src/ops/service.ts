// ops/service：编制（propose/apply）+ 观测（status/cost）+ 控制（pause/resume）+ 初始化（bootstrap）。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { ensureRoster, validateLayout, type DescendantEntry, type Layout, type Slot } from '../roster/index.js'
import type { TaskRecord } from '../tasks/types.js'
import { bootstrapProject, isBootstrapped, readLayout, readProposal, writeLayout, writeProposal } from './store.js'
import type {
  BootstrapArgs,
  CostReportArgs,
  PauseArgs,
  ProposeRosterArgs,
  ResumeArgs,
  RosterProposal,
  ServiceResult,
} from './types.js'

/** 工具调用上下文。 */
export interface OpsContext {
  readonly cwd: string
  readonly callerId: string
  readonly callerIsRoot: boolean
  readonly callerSlot: string
  readonly callerAgent: AgentRef
  now(): string
}

type SubagentAdapter = Pick<Adapters, 'subagent' | 'agents'>

/** 固定回显编制草案。 */
function renderProposal(add: readonly Slot[], remove: readonly string[], reason?: string): string {
  const lines: string[] = ['编制变更草案：']
  if (add.length > 0) {
    lines.push('新增：')
    for (const s of add) lines.push(`  + ${s.id}（${s.role}，parent=${s.parent}）`)
  }
  if (remove.length > 0) {
    lines.push('删除：')
    for (const id of remove) lines.push(`  - ${id}`)
  }
  if (reason) lines.push(`原因：${reason}`)
  lines.push('（确认后再次调用 org_propose_roster 并 apply=true 执行）')
  return lines.join('\n')
}

/** 扫描 tasks 目录统计各状态数量。 */
function scanTasks(cwd: string): Record<string, number> {
  const stats: Record<string, number> = {}
  const dir = join(cwd, 'tasks')
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.md')) continue
      try {
        const text = readFileSync(join(dir, name), 'utf8')
        const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
        if (!m) continue
        const raw = parse(m[1]) as Partial<TaskRecord>
        const s = raw.status ?? 'unknown'
        stats[s] = (stats[s] ?? 0) + 1
      } catch {
        // 跳过无法解析的任务卡。
      }
    }
  } catch {
    // tasks 目录不存在。
  }
  return stats
}

/** org_bootstrap：仅 root + 未初始化。 */
export function bootstrap(ctx: OpsContext, _args: BootstrapArgs): ServiceResult {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_bootstrap 仅限 root' }
  if (isBootstrapped(ctx.cwd)) return { ok: false, error: '项目已初始化（已存在 org/layout.yml）' }
  bootstrapProject(ctx.cwd)
  return { ok: true, message: '已生成 org/layout.yml（默认 8 角色编制）+ org/tasks/reports 目录骨架' }
}

/**
 * org_propose_roster：两段式。apply=false 写草案 + 固定回显；apply=true 读草案写回 layout + 增 spawn/删 drain。
 */
export async function proposeRoster(
  ctx: OpsContext,
  adapters: SubagentAdapter,
  args: ProposeRosterArgs,
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_propose_roster 仅限 root' }
  const apply = args?.apply === true
  const add = args?.add ?? []
  const remove = args?.remove ?? []
  if (!Array.isArray(add) || !Array.isArray(remove)) {
    return { ok: false, error: 'add/remove 必须是数组' }
  }
  const reason = args?.reason

  if (!apply) {
    const proposal: RosterProposal = {
      add,
      remove,
      ...(reason !== undefined ? { reason } : {}),
      proposedAt: ctx.now(),
      proposedBy: ctx.callerSlot,
    }
    writeProposal(ctx.cwd, proposal)
    return { ok: true, preview: renderProposal(add, remove, reason), message: '已写编制草案' }
  }

  // apply 模式。
  const proposal = readProposal(ctx.cwd)
  if (!proposal) return { ok: false, error: '无待执行的编制草案（请先 propose）' }
  const current = readLayout(ctx.cwd)
  if (!current) return { ok: false, error: 'layout.yml 不存在，请先 bootstrap' }

  const removeSet = new Set(proposal.remove)
  const remaining = current.slots.filter((s) => !removeSet.has(s.id))
  const newLayout: Layout = { version: 1, slots: [...remaining, ...proposal.add] }
  const errors = validateLayout(newLayout)
  if (errors.length > 0) {
    return { ok: false, error: `新编制校验失败: ${errors.join('; ')}` }
  }
  writeLayout(ctx.cwd, newLayout)

  const root = adapters.subagent.rootOf(ctx.callerAgent)
  // 增：立即 spawn 缺失槽位（幂等）。
  const roster = await ensureRoster(adapters, root, newLayout)
  // 删：优雅 drain（interrupt 被删槽位的 agent，不瞬间杀；dispose 收口留 Step 14）。
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const released: string[] = []
  for (const slotId of proposal.remove) {
    const entry = descendants.find((d) => d.path === slotId || d.path?.endsWith(`/${slotId}`))
    if (entry) {
      adapters.subagent.interrupt(entry.id, { kind: 'ancestor', agent: ctx.callerAgent })
      released.push(slotId)
    }
  }

  const note =
    roster.errors.length > 0 ? `；注意：增 spawn 有 ${roster.errors.length} 个失败（${roster.errors.join('; ')}）` : ''
  return {
    ok: true,
    message: `编制已应用：新增 ${roster.spawned.length} 个、释放 ${released.length} 个${note}`,
    preview: renderProposal(proposal.add, proposal.remove, proposal.reason),
  }
}

/** org_status：只读，返回树结构 + 任务统计，不写事件。 */
export async function status(ctx: OpsContext, adapters: SubagentAdapter): Promise<ServiceResult> {
  const root = adapters.subagent.rootOf(ctx.callerAgent)
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const tree = descendants.map((d) => ({ path: d.path, id: d.id, depth: d.depth }))
  return {
    ok: true,
    data: {
      tree,
      taskStats: scanTasks(ctx.cwd),
    },
  }
}

/** org_cost_report：占位（成本三层留 Step 11）。 */
export function costReport(ctx: OpsContext, _args: CostReportArgs): ServiceResult {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'hr') {
    return { ok: false, error: 'org_cost_report 仅限 HR 或 root' }
  }
  return { ok: true, data: { implemented: false, note: '成本估算占位，Step 11 实现（计量/估算/余额三层）' } }
}

/** 向全树常驻 agent 投递一条 steer 消息，返回送达数量。 */
async function steerAll(ctx: OpsContext, adapters: SubagentAdapter, content: string): Promise<number> {
  const root = adapters.subagent.rootOf(ctx.callerAgent)
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  let count = 0
  for (const d of descendants) {
    await adapters.subagent.sendMessage(ctx.callerAgent, d.id, [{ type: 'text', text: content }], {
      signal: new AbortController().signal,
    })
    count += 1
  }
  return count
}

/** org_pause：root + 二次确认 + 全树 steer 停机。 */
export async function pause(ctx: OpsContext, adapters: SubagentAdapter, args: PauseArgs): Promise<ServiceResult> {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_pause 仅限 root' }
  if (args?.confirm !== true) {
    return {
      ok: true,
      message: '请确认停机',
      preview:
        '将向全树 agent 投递停机引导（不 interrupt 当前轮），各 agent 完成当前 turn 后自然 idle。再次调用并 confirm=true 执行。',
    }
  }
  const count = await steerAll(
    ctx,
    adapters,
    '停机引导：boss 已发起全面暂停，请完成当前 turn 后停止接活，等待恢复指令。',
  )
  return { ok: true, message: `已向 ${count} 个 agent 投递停机引导` }
}

/** org_resume：root + 全树 steer 恢复。 */
export async function resume(ctx: OpsContext, adapters: SubagentAdapter, _args: ResumeArgs): Promise<ServiceResult> {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_resume 仅限 root' }
  const count = await steerAll(ctx, adapters, '恢复指令：boss 已恢复，请继续未完成的工作。')
  return { ok: true, message: `已向 ${count} 个 agent 投递恢复指令` }
}
