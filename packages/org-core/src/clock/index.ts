// clock：停滞/静默/编制漂移检测（timer）+ 会话活动实时触发（session/event）+ org_clock_check 手动触发（调试/验证）。
// 事件来源（Q2 A+B）：A=文件 mtime（org 单据最新写入，真相源/冷启动兜底）；B=session/event（实时刷新活动时间）。
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { resolveMemberId } from '../adapter/subagent.js'
import { loadLayout, buildRosterTree, DEFAULT_LAYOUT, type DescendantEntry } from '../roster/index.js'
import { bindCallerContext, commitWorktree, renderJson, type LocalToolDefinition } from '../shared/index.js'
import { computeExecutionState, decideSilence, decideStall, getSyncedLayout } from './state.js'
import { contextRatio, decideContextRestart } from '../model/context.js'
import { computeProjections } from '../projections/index.js'

/** 可注入依赖（测试用短间隔 / 假 now / 假 mtime）。 */
export interface ClockDeps {
  /** 检测间隔（毫秒），默认 10 分钟。 */
  intervalMs?: number
  /** 停滞/静默阈值（毫秒），默认 = intervalMs。 */
  thresholdMs?: number
  now?(): number
  scanLatestMtime?(cwd: string): number
  readLayoutText?(cwd: string): string | undefined
  hasProposal?(cwd: string): boolean
}

export interface ClockHandle {
  dispose(): void
}

/** clock 运行态（每棵树一份，timer 与手动 tick 共享）。 */
export interface ClockState {
  lastActivityMs: number
  silenced: boolean
  lastStallNotifyMs: number
  lastDriftNotifyMs: number
}

/** 单次检测结果（org_clock_check 回显 + 单测断言用）。 */
export interface ClockCheckResult {
  state: 'running' | 'paused' | 'silenced'
  idleMs: number
  drifted: boolean
  driftMessage?: string
  stalled: boolean
  stallMessage?: string
  contextOverflow?: boolean
  contextMessage?: string
}

/** 每棵树一份运行态（root.id 为键）。 */
const clocks = new Map<string, ClockState>()

/** 取（或初始化）某棵树的 clock 状态。 */
export function getClockState(rootId: string): ClockState {
  let s = clocks.get(rootId)
  if (!s) {
    s = { lastActivityMs: Date.now(), silenced: false, lastStallNotifyMs: 0, lastDriftNotifyMs: 0 }
    clocks.set(rootId, s)
  }
  return s
}

/** 递归扫目录下最新 mtime（深度 2 以内，覆盖 org/requests、tasks 子目录 spec、reports 子目录汇报）。 */
function scanDirMtime(dir: string, depth: number, latest: number): number {
  if (depth > 2) return latest
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return latest
  }
  for (const name of entries) {
    const p = join(dir, name)
    let st
    try {
      st = statSync(p)
    } catch {
      continue
    }
    if (st.isDirectory()) latest = scanDirMtime(p, depth + 1, latest)
    else if (st.isFile()) latest = Math.max(latest, st.mtimeMs)
  }
  return latest
}

function defaultScanLatestMtime(cwd: string): number {
  let latest = 0
  for (const rel of ['org/requests', 'tasks', 'reports']) {
    latest = scanDirMtime(join(cwd, rel), 0, latest)
  }
  return latest
}

function defaultReadLayoutText(cwd: string): string | undefined {
  return readLayoutText(cwd)
}

/** 读 org/layout.yml 的原始文本（缺失返回 undefined）。 */
export function readLayoutText(cwd: string): string | undefined {
  const file = join(cwd, 'org', 'layout.yml')
  if (!existsSync(file)) return undefined
  return readFileSync(file, 'utf8')
}

function defaultHasProposal(cwd: string): boolean {
  return existsSync(join(cwd, 'org', 'roster-proposed.yml'))
}

async function notifySlot(adapters: Adapters, root: AgentRef, slotName: string, message: string): Promise<void> {
  // 用 listDescendants 解析槽位（覆盖 resume 场景）；缺失时回退 resolveName。
  const id =
    (await resolveMemberId(adapters.subagent, root, slotName)) ??
    (await adapters.subagent.resolveName(root, slotName, new AbortController().signal))
  await adapters.subagent.sendMessage(root, id, [{ type: 'text', text: message }], {
    signal: new AbortController().signal,
  })
}

async function notifyRoot(_adapters: Adapters, _root: AgentRef, message: string): Promise<void> {
  // 0.3.0-rc.4 不允许 sendMessage 给自己（root→root）；drift 提醒改为日志。
  // boss 通过 org_clock_check 返回（drifted/driftMessage）或日志感知，不再依赖 self-message。
  console.log(`[org-core][clock] ${message}`)
}

/** 状态条快照实时刷新的最小间隔（session/event 触发时节流，避免每个事件都写盘）。 */
const SNAPSHOT_MIN_INTERVAL_MS = 2000

/** 写状态条快照到 org/.status.json（供 client 面板读取；gitignored，best-effort）。silenced=true 时记静默态。 */
async function writeStatusSnapshot(adapters: Adapters, root: AgentRef, cwd: string, silenced: boolean): Promise<void> {
  try {
    const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
    const roster = descendants.filter((d) => !(((d.path ?? '').split('/').pop() ?? '').startsWith('exec-')))
    const rootStatus = adapters.agents.statusOf(root.id)
    const running =
      descendants.filter((d) => adapters.agents.statusOf(d.id) === 'running').length +
      (rootStatus === 'running' ? 1 : 0)
    const statuses = descendants.map((d) => adapters.agents.statusOf(d.id))
    const state = silenced ? 'silenced' : computeExecutionState(statuses)
    const roles = [
      { slot: 'lead', status: rootStatus ?? 'idle' },
      ...roster.map((d) => ({
        slot: (d.path ?? '').split('/').pop() ?? d.id,
        status: adapters.agents.statusOf(d.id) ?? 'idle',
      })),
    ]
    const projections = computeProjections(cwd)
    const inbox = projections.requests
    // 编队树（Step 38-39）：layout 层级 + 角色名 + 活体状态 + 等待老板三态。
    const loaded = loadLayout(cwd)
    const layout = loaded.ok ? loaded.layout : DEFAULT_LAYOUT
    const statusOf = (id: string): 'idle' | 'running' | 'unknown' => adapters.agents.statusOf(id) ?? 'unknown'
    const tree = buildRosterTree(layout, descendants, root.id, rootStatus ?? 'unknown', statusOf, projections)
    // 编制漂移 / 待确认草案（只读横幅，Step 39）。
    const currentLayout = readLayoutText(cwd)
    const synced = getSyncedLayout()
    const drifted = synced !== undefined && currentLayout !== undefined && currentLayout !== synced
    const hasProposal = existsSync(join(cwd, 'org', 'roster-proposed.yml'))
    const snapshot = {
      state,
      running,
      idle: descendants.length + 1 - running,
      resident: roster.length + 1,
      roles,
      tree,
      drifted,
      hasProposal,
      pending: inbox.pending,
      ...(inbox.oldestWaitMs !== undefined ? { oldestWaitMs: inbox.oldestWaitMs } : {}),
    }
    mkdirSync(join(cwd, 'org'), { recursive: true })
    writeFileSync(join(cwd, 'org', '.status.json'), JSON.stringify(snapshot))
  } catch {
    // 快照写入 best-effort，失败不影响检测主流程。
  }
}

/** 执行一次停滞/静默/漂移检测（timer 与 org_clock_check 共用）。 */
export async function runClockCheck(
  adapters: Adapters,
  root: AgentRef,
  cwd: string,
  state: ClockState,
  deps: ClockDeps = {},
): Promise<ClockCheckResult> {
  const intervalMs = deps.intervalMs ?? 10 * 60 * 1000
  const thresholdMs = deps.thresholdMs ?? intervalMs
  const now = deps.now ?? Date.now
  const scanLatestMtime = deps.scanLatestMtime ?? ((c: string) => defaultScanLatestMtime(c))
  const readLayout = deps.readLayoutText ?? ((c: string) => defaultReadLayoutText(c))
  const hasProposal = deps.hasProposal ?? ((c: string) => defaultHasProposal(c))

  const fileMtime = scanLatestMtime(cwd)
  const lastEventMs = Math.max(state.lastActivityMs, fileMtime)
  const idleMs = now() - lastEventMs

  const result: ClockCheckResult = { state: 'paused', idleMs, drifted: false, stalled: false }

  // drift：layout.yml 变更但未 apply（快照不一致）、或存在未确认草案。
  const currentLayout = readLayout(cwd)
  const synced = getSyncedLayout()
  const drifted = synced !== undefined && currentLayout !== undefined && currentLayout !== synced
  if ((drifted || hasProposal(cwd)) && now() - state.lastDriftNotifyMs >= thresholdMs) {
    result.drifted = true
    result.driftMessage = drifted
      ? '编制已变更但未生效（layout.yml 与已应用编制不一致），请确认是否 apply'
      : '存在未确认的编制草案（roster-proposed.yml），请确认后 apply'
    await notifyRoot(adapters, root, result.driftMessage)
    state.lastDriftNotifyMs = now()
  }

  if (state.silenced) {
    result.state = 'silenced'
    return result
  }

  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const statuses = descendants.map((d) => adapters.agents.statusOf(d.id))
  const execState = computeExecutionState(statuses)
  result.state = execState

  if (decideStall(execState, idleMs, thresholdMs)) {
    if (now() - state.lastStallNotifyMs >= thresholdMs) {
      result.stalled = true
      result.stallMessage = `停滞提醒：有 agent 运行中但已 ${Math.round(idleMs / 60000)} 分钟无产出，请关注`
      await notifySlot(adapters, root, 'pm', result.stallMessage)
      state.lastStallNotifyMs = now()
    }
  } else if (decideSilence(execState, idleMs, thresholdMs)) {
    state.silenced = true
    result.state = 'silenced'
  }

  // 上下文占用检测（§10.2）：常驻决策者（跳过执行者）上下文占用 ≥ 50% → 落库 + 通知。
  // 自动 dispose/spawn 重启留 Step 33（跨重启恢复）；本步做「检测 + 落库 + 通知」。
  if (adapters.tokenMeter !== undefined) {
    for (const d of descendants) {
      const slotId = (d.path ?? '').split('/').pop() ?? ''
      if (slotId.startsWith('exec-')) continue
      const session = adapters.sessions.get(d.id)
      if (!session) continue
      const cp = adapters.tokenMeter.contextPressure(session)
      const ratio = contextRatio(cp.pressureTokens, cp.contextWindow)
      if (decideContextRestart(ratio)) {
        commitWorktree(cwd, 'org: 决策者上下文落库')
        result.contextOverflow = true
        result.contextMessage = `决策者「${slotId}」上下文占用 ${Math.round((ratio ?? 0) * 100)}%（≥50%），已落库，建议重启`
        await notifyRoot(adapters, root, result.contextMessage)
        break
      }
    }
  }

  return result
}

/** 启动一棵树的停滞/静默/漂移检测；返回 disposer。 */
export function startClock(adapters: Adapters, root: AgentRef, cwd: string, deps: ClockDeps = {}): ClockHandle {
  const intervalMs = deps.intervalMs ?? 10 * 60 * 1000
  const now = deps.now ?? Date.now
  const state = getClockState(root.id)
  state.lastActivityMs = now()
  state.silenced = false

  // 快照近实时刷新：session/event 触发时写快照（节流 2s），让状态条及时反映 agent 状态/待办变化。
  let lastSnapshotMs = 0
  const refreshSnapshot = async (): Promise<void> => {
    const nowMs = now()
    if (nowMs - lastSnapshotMs < SNAPSHOT_MIN_INTERVAL_MS) return
    lastSnapshotMs = nowMs
    await writeStatusSnapshot(adapters, root, cwd, state.silenced)
  }

  // B：session/event 实时刷新「最近活动时间」、退出静默，并近实时刷快照。
  const offEvent = adapters.projection.onSessionEvent(() => {
    state.lastActivityMs = now()
    state.silenced = false
    void refreshSnapshot().catch(() => {})
  })

  // A + 检测：timer 周期检查（附带写状态条快照 org/.status.json，作为兜底）。
  const tick = async (): Promise<void> => {
    try {
      const result = await runClockCheck(adapters, root, cwd, state, deps)
      await writeStatusSnapshot(adapters, root, cwd, result.state === 'silenced')
    } catch {
      // 检测失败不抛出（timer 回调内静默）。
    }
  }
  const offTimer = adapters.timer.interval(tick, intervalMs)
  void tick()

  return {
    dispose() {
      offEvent()
      offTimer()
      clocks.delete(root.id)
    },
  }
}

// ---- org_clock_check 工具（root only，手动触发一次检测，用于动态验证/调试）----

const CLOCK_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    state: { type: 'string' },
    idleMs: { type: 'number' },
    drifted: { type: 'boolean' },
    driftMessage: { type: 'string' },
    stalled: { type: 'boolean' },
    stallMessage: { type: 'string' },
    contextOverflow: { type: 'boolean' },
    contextMessage: { type: 'string' },
    message: { type: 'string' },
  },
  required: ['state', 'idleMs', 'drifted', 'stalled', 'message'],
} as const

function definitionClockCheck(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_clock_check',
    description:
      'Manually trigger one stall/silence/drift check now (root only). For debugging and verifying clock ' +
      'notifications. Optional thresholdMs overrides the idle threshold (default 0 = force immediate verdict).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        thresholdMs: { type: 'number', description: 'Optional idle threshold in ms; default 0.' },
      },
    },
    output: { schema: CLOCK_OUTPUT_SCHEMA, render: renderJson },
    async execute(args, exec) {
      const ctx = await bindCallerContext(adapters, exec)
      if (!ctx.callerIsRoot) throw new Error('org_clock_check 仅限 root')
      const root = adapters.subagent.rootOf(ctx.callerAgent)
      const state = getClockState(root.id)
      const a = args as { thresholdMs?: number }
      const thresholdMs = typeof a.thresholdMs === 'number' ? a.thresholdMs : 0
      const r = await runClockCheck(adapters, root, ctx.cwd, state, { thresholdMs })
      await writeStatusSnapshot(adapters, root, ctx.cwd, r.state === 'silenced')
      const message = r.contextOverflow
        ? (r.contextMessage ?? '上下文溢出')
        : r.drifted
          ? (r.driftMessage ?? 'drift')
          : r.stalled
            ? (r.stallMessage ?? 'stall')
            : r.state === 'silenced'
              ? '静默中'
              : '无异常'
      return { ...r, message }
    },
  }
}

export function registerClockTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionClockCheck(adapters))]
}

export { computeExecutionState, decideSilence, decideStall, getSyncedLayout, markSyncedLayout, type ExecutionState } from './state.js'
