// clock：停滞/静默/编制漂移检测（timer）+ 会话活动实时触发（session/event）。
// 事件来源（Q2 A+B）：A=文件 mtime（org 单据最新写入，真相源/冷启动兜底）；B=session/event（实时刷新活动时间）。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { resolveMemberId } from '../adapter/subagent.js'
import type { DescendantEntry } from '../roster/index.js'
import { computeExecutionState, decideSilence, decideStall, getSyncedLayout } from './state.js'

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

async function notifyRoot(adapters: Adapters, root: AgentRef, message: string): Promise<void> {
  await adapters.subagent.sendMessage(root, root.id, [{ type: 'text', text: message }], {
    signal: new AbortController().signal,
  })
}

/** 启动一棵树的停滞/静默/漂移检测；返回 disposer。 */
export function startClock(adapters: Adapters, root: AgentRef, cwd: string, deps: ClockDeps = {}): ClockHandle {
  const intervalMs = deps.intervalMs ?? 10 * 60 * 1000
  const thresholdMs = deps.thresholdMs ?? intervalMs
  const now = deps.now ?? Date.now
  const scanLatestMtime = deps.scanLatestMtime ?? ((c) => defaultScanLatestMtime(c))
  const readLayout = deps.readLayoutText ?? ((c) => defaultReadLayoutText(c))
  const hasProposal = deps.hasProposal ?? ((c) => defaultHasProposal(c))

  let lastActivityMs = now()
  let silenced = false
  let lastStallNotifyMs = 0
  let lastDriftNotifyMs = 0

  // B：session/event 实时刷新「最近活动时间」，并退出静默。
  const offEvent = adapters.projection.onSessionEvent(() => {
    lastActivityMs = now()
    silenced = false
  })

  // A + 检测：timer 周期检查。
  const offTimer = adapters.timer.interval(async () => {
    try {
      const fileMtime = scanLatestMtime(cwd)
      const lastEventMs = Math.max(lastActivityMs, fileMtime)
      const idleMs = now() - lastEventMs

      // drift：layout.yml 变更但未 apply（快照不一致）、或存在未确认草案。
      const currentLayout = readLayout(cwd)
      const synced = getSyncedLayout()
      const drifted = synced !== undefined && currentLayout !== undefined && currentLayout !== synced
      if ((drifted || hasProposal(cwd)) && now() - lastDriftNotifyMs >= thresholdMs) {
        const msg = drifted
          ? '编制已变更但未生效（layout.yml 与已应用编制不一致），请确认是否 apply'
          : '存在未确认的编制草案（roster-proposed.yml），请确认后 apply'
        await notifyRoot(adapters, root, msg)
        lastDriftNotifyMs = now()
      }

      if (silenced) return // 静默中停检测（新事件会退出静默）。

      const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
      const statuses = descendants.map((d) => adapters.agents.statusOf(d.id))
      const state = computeExecutionState(statuses)

      if (decideStall(state, idleMs, thresholdMs)) {
        if (now() - lastStallNotifyMs >= thresholdMs) {
          const mins = Math.round(idleMs / 60000)
          await notifySlot(adapters, root, 'pm', `停滞提醒：有 agent 运行中但已 ${mins} 分钟无产出，请关注`)
          lastStallNotifyMs = now()
        }
      } else if (decideSilence(state, idleMs, thresholdMs)) {
        silenced = true
      }
    } catch {
      // 检测失败不抛出（timer 回调内静默）。
    }
  }, intervalMs)

  return {
    dispose() {
      offEvent()
      offTimer()
    },
  }
}

export { computeExecutionState, decideSilence, decideStall, getSyncedLayout, markSyncedLayout, type ExecutionState } from './state.js'
