// ops/service：编制（propose/apply）+ 观测（status/cost）+ 控制（pause/resume）+ 初始化（bootstrap）。
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { CallerContext } from '../shared/index.js'
import {
  ensureRoster,
  loadLayout,
  modelOptionsForRole,
  modelRoleKey,
  validateLayout,
  type DescendantEntry,
  type Layout,
  type Slot,
} from '../roster/index.js'
import { getRosterHandle } from '../roster/handles.js'
import { scanTaskRecords } from '../projections/scan.js'
import { markSyncedLayout, readLayoutText, startClock } from '../clock/index.js'
import { collectAgentTokenUsages, computeCostReport, type AgentTokenUsage } from '../cost/index.js'
import { bootstrapProject, isBootstrapped, readLayout, readProposal, writeLayout, writeProposal } from './store.js'
import { expandTemplate, TEAM_REPO_DIR, type ExpandResult } from '../templates/index.js'
import { readStage } from '../stage/store.js'
import { INITIAL_STAGE_PROMPT } from '../stage/service.js'
import type {
  BootstrapArgs,
  CostReportArgs,
  PauseArgs,
  ProposeRosterArgs,
  ResumeArgs,
  RosterProposal,
  ServiceResult,
  StartRosterArgs,
} from './types.js'

/** 工具调用上下文。 */
export type OpsContext = CallerContext

type SubagentAdapter = Pick<Adapters, 'subagent' | 'agents' | 'tokenMeter' | 'sessions'>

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

/** bootstrap 依赖注入点（测试注入 git clone / 模板展开）。 */
export interface BootstrapDeps {
  cloneRepo?(url: string, dest: string): void
  expandProject?(dest: string): ExpandResult
  expandTeam?(dest: string): ExpandResult
}

/** 默认 clone：git clone <url> <dest>。 */
export function cloneRepoDefault(url: string, dest: string): void {
  execFileSync('git', ['clone', url, dest], { stdio: 'ignore' })
}

/** org_bootstrap：仅 root + 未初始化。三场景分叉（clone / 本地新建 + 展开模板）+ 建树。 */
export async function bootstrap(
  ctx: OpsContext,
  adapters: SubagentAdapter,
  args: BootstrapArgs,
  deps: BootstrapDeps = {},
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_bootstrap 仅限 root' }
  if (isBootstrapped(ctx.cwd)) return { ok: false, error: '项目已初始化（已存在 org/layout.yml）' }
  const cloneRepo = deps.cloneRepo ?? cloneRepoDefault
  const expandProject = deps.expandProject ?? ((dest: string) => expandTemplate('project-repo', dest))
  const expandTeam = deps.expandTeam ?? ((dest: string) => expandTemplate('team-repo', dest))
  const teamDir = join(ctx.cwd, TEAM_REPO_DIR)

  // 项目仓库：clone 或本地新建 + 展开项目模板。
  if (args.projectRepo) {
    cloneRepo(args.projectRepo, ctx.cwd)
  } else {
    expandProject(ctx.cwd)
  }
  // 团队规范仓库：clone（不重展开 seed）或本地新建 + 展开 roles seed。
  if (args.teamRepo) {
    cloneRepo(args.teamRepo, teamDir)
  } else {
    expandTeam(teamDir)
  }
  // org 骨架：layout.yml（不覆盖已有）+ 目录 + org/tools.yml。
  bootstrapProject(ctx.cwd)

  // 建树（Step 22 补漏）：init 完成即 spawn，不用再新开会话触发 agent/created。
  let spawnNote = ''
  const loaded = loadLayout(ctx.cwd)
  if (loaded.ok) {
    const root = adapters.subagent.rootOf(ctx.callerAgent)
    const roster = await ensureRoster(adapters, root, loaded.layout, ctx.cwd)
    if (roster.errors.length > 0) {
      spawnNote = `；建树被拦截：${roster.errors.join('; ')}`
    } else if (roster.spawned.length > 0) {
      spawnNote = `；已建树 ${roster.spawned.length} 个角色（${roster.spawned.join(', ')}）`
    } else {
      spawnNote = '；建树：全部角色已存在（幂等）'
    }
    markSyncedLayout(readLayoutText(ctx.cwd))
    // AO-002：新项目初始化后立即通知 PM 起草第一份阶段提案，不靠 HRD 记得点名、也不靠任务卡。
    if (roster.errors.length === 0) {
      const pmId = roster.roster.pm
      if (pmId && typeof adapters.subagent.sendMessage === 'function') {
        try {
          await adapters.subagent.sendMessage(
            root,
            pmId,
            [{ type: 'text', text: INITIAL_STAGE_PROMPT }],
            { signal: new AbortController().signal },
          )
          spawnNote += '；已通知 pm 起草第一份阶段提案'
        } catch {
          // 通知失败不阻断 bootstrap；HRD 仍可手动让 PM 起草。
        }
      }
    }
  }

  const parts = [
    args.projectRepo ? 'clone 项目仓库' : '展开项目模板',
    args.teamRepo ? 'clone 团队规范仓库' : '展开团队规范模板（roles seed）',
  ]
  return { ok: true, message: `已初始化：${parts.join(' + ')}${spawnNote}` }
}

/**
 * org_start_roster：显式启动整个常驻集群（两段式）。
 * 必须在 HRD 判断老板当前意图、并得到老板同意后才 confirm；首条用户消息不再自动调用。
 */
export async function startRoster(
  ctx: OpsContext,
  adapters: Adapters,
  args: StartRosterArgs,
): Promise<ServiceResult> {
  if (!ctx.callerIsRoot) return { ok: false, error: 'org_start_roster 仅限 root' }
  const loaded = loadLayout(ctx.cwd)
  if (!loaded.ok) return { ok: false, error: `layout.yml 不可用: ${loaded.error}` }
  if (args?.confirm !== true) {
    const names = loaded.layout.slots.map((s) => `${s.role}（${s.id}）`).join('、')
    return {
      ok: true,
      message: '请确认是否初始化整个集群',
      preview:
        `将按 org/layout.yml 启动 ${loaded.layout.slots.length} 个常驻角色：${names}。` +
        '会立即唤醒这些角色并开启健康监测；重复调用只补齐缺失角色。' +
        '若老板尚未明确同意，请先向老板说明并确认；确认后再次调用并传 confirm=true 执行。',
    }
  }
  const root = adapters.subagent.rootOf(ctx.callerAgent)
  const roster = await ensureRoster(adapters, root, loaded.layout, ctx.cwd)
  if (roster.errors.length > 0) {
    return { ok: false, error: `建树被拦截：${roster.errors.join('; ')}` }
  }
  markSyncedLayout(readLayoutText(ctx.cwd))
  let note = roster.spawned.length > 0
    ? `已启动 ${roster.spawned.length} 个角色（${roster.spawned.join(', ')}）`
    : '集群已全部存在（幂等，无新增角色）'
  // 之前由首条消息的自动触发调用 startClock；现在只在真正拉起集群时开启健康监测。
  if (roster.spawned.length > 0 && adapters.timer && adapters.projection) {
    try {
      startClock(adapters, root, ctx.cwd)
    } catch {
      // 健康监测启动失败不撤销已完成的 spawn。
    }
  }
  if (!readStage(ctx.cwd) && roster.roster.pm && typeof adapters.subagent.sendMessage === 'function') {
    try {
      await adapters.subagent.sendMessage(
        root,
        roster.roster.pm,
        [{ type: 'text', text: INITIAL_STAGE_PROMPT }],
        { signal: new AbortController().signal },
      )
      note += '；已通知 pm 起草第一份阶段提案'
    } catch {
      // 通知失败不阻断 startRoster；HRD 仍可手动让 PM 起草。
    }
  }
  return { ok: true, message: note }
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
  const remainingModels = current.models === undefined
    ? undefined
    : Object.fromEntries(Object.entries(current.models).filter(([roleId]) => !removeSet.has(roleId)))
  const newLayout: Layout = {
    version: 1,
    slots: [...remaining, ...proposal.add],
    ...(remainingModels !== undefined ? { models: remainingModels } : {}),
  }
  const errors = validateLayout(newLayout)
  if (errors.length > 0) {
    return { ok: false, error: `新编制校验失败: ${errors.join('; ')}` }
  }
  writeLayout(ctx.cwd, newLayout)
  markSyncedLayout(readLayoutText(ctx.cwd))

  const root = adapters.subagent.rootOf(ctx.callerAgent)
  // 增：立即 spawn 缺失槽位（幂等）。
  const roster = await ensureRoster(adapters, root, newLayout, ctx.cwd)
  // 删：优雅 drain——先 interrupt 停止当前 turn，再 dispose 真正销毁（Step 16，不瞬间杀）。
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const released: string[] = []
  for (const slotId of proposal.remove) {
    const entry = descendants.find((d) => d.path === slotId || d.path?.endsWith(`/${slotId}`))
    if (!entry) continue
    adapters.subagent.interrupt(entry.id, { kind: 'ancestor', agent: ctx.callerAgent })
    const handle = getRosterHandle(slotId)
    if (handle) await handle.dispose()
    released.push(slotId)
  }

  const note =
    roster.errors.length > 0 ? `；注意：增 spawn 有 ${roster.errors.length} 个失败（${roster.errors.join('; ')}）` : ''
  return {
    ok: true,
    message: `编制已应用：新增 ${roster.spawned.length} 个、释放 ${released.length} 个${note}`,
    preview: renderProposal(proposal.add, proposal.remove, proposal.reason),
  }
}

/** org_status：只读，返回树结构（含 per-agent 状态 + 当前任务）+ 任务统计，不写事件。 */
export async function status(ctx: OpsContext, adapters: SubagentAdapter): Promise<ServiceResult> {
  const root = adapters.subagent.rootOf(ctx.callerAgent)
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const { records } = scanTaskRecords(ctx.cwd)
  const loadedLayout = loadLayout(ctx.cwd)
  const layout = loadedLayout.ok ? loadedLayout.layout : undefined

  // 当前执行者（assignees 最后一个）→ taskId 映射，支撑 AC-2「看到每个 agent 卡在哪条任务」。
  const taskByAgent = new Map<string, string>()
  for (const r of records) {
    const a = r.assignees ?? []
    if (a.length > 0) taskByAgent.set(a[a.length - 1], r.taskId)
  }

  const tree = descendants.map((d) => {
    const slotId = (d.path ?? '').split('/').pop() ?? d.id
    const modelOptions = modelOptionsForRole(layout, slotId)
    return {
      path: d.path,
      id: d.id,
      depth: d.depth,
      status: adapters.agents.statusOf(d.id) ?? 'unknown',
      model: modelOptions.model,
      reasoningEffort: modelOptions.reasoningEffort,
      ...(taskByAgent.has(d.id) ? { task: taskByAgent.get(d.id) } : {}),
    }
  })

  // 角色模型 / 推理强度统一视图：常驻槽位 + 非槽位角色（hrd / exec / discussion / intern）。
  const modelRows: Array<{
    slot: string
    role: string
    model: string
    reasoningEffort: string
    source: 'layout' | 'default'
  }> = []
  const pushModelRow = (slotId: string, role: string): void => {
    const key = modelRoleKey(slotId)
    const override = layout?.models?.[key]
    const options = modelOptionsForRole(layout, slotId)
    modelRows.push({
      slot: key === 'exec' ? 'exec' : slotId,
      role,
      model: options.model,
      reasoningEffort: options.reasoningEffort,
      source: override === undefined ? 'default' : 'layout',
    })
  }
  if (layout) for (const slot of layout.slots) pushModelRow(slot.id, slot.role)
  pushModelRow('hrd', 'HRD')
  pushModelRow('exec', '执行者')
  pushModelRow('discussion', '深谈顾问')
  pushModelRow('intern', '实习生')

  const statusCounts: Record<string, number> = {}
  for (const r of records) {
    const s = typeof r.status === 'string' ? r.status : 'unknown'
    statusCounts[s] = (statusCounts[s] ?? 0) + 1
  }
  return {
    ok: true,
    data: {
      tree,
      taskStats: statusCounts,
      models: modelRows,
      stage: readStage(ctx.cwd) ?? null,
    },
  }
}

/** org_cost_report：纯 token 计量（按 agent/模型/任务）+ 余额校验（§10.2）。 */
export async function costReport(ctx: OpsContext, adapters: SubagentAdapter): Promise<ServiceResult> {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'hr') {
    return { ok: false, error: 'org_cost_report 仅限 HR 或 root' }
  }
  // 采集每个 agent 的累计 token 用量（tokenMeter 不可用 → 空 usage 的空成本投影）；与面板共用采集逻辑。
  let usages: AgentTokenUsage[] = []
  if (adapters.tokenMeter !== undefined) {
    const root = adapters.subagent.rootOf(ctx.callerAgent)
    const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
    usages = collectAgentTokenUsages(adapters.tokenMeter, adapters.sessions, descendants)
  }
  return { ok: true, data: computeCostReport(ctx.cwd, usages) }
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
