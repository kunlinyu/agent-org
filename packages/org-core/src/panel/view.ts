// panel/view：Host→Client 面板投影的「请求时现算」构建器（Step 44 返工）。
// 只读项目 git 单据与内存状态；不写任何文件（不再有 org/.status.json）。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { readLayoutText } from '../clock/index.js'
import { getSyncedLayout } from '../clock/state.js'
import { collectAgentTokenUsages, computeCostProjection } from '../cost/index.js'
import {
  computeProjections,
  type BoardProjection,
  type CostProjection,
  type InboxProjection,
} from '../projections/index.js'
import {
  buildRosterTree,
  loadLayout,
  type DescendantEntry,
  type TreeSlot,
} from '../roster/index.js'
import { readStage } from '../stage/store.js'
import type { StageRecord } from '../stage/types.js'

/** 一次面板投影的完整返回（字段与旧客户端状态条/编队树/看板用的一致）。 */
export interface PanelView {
  project: boolean
  ready: boolean
  silenced: boolean
  tree: TreeSlot | null
  drifted: boolean
  hasProposal: boolean
  pending: number
  oldestWaitMs?: number
  board: BoardProjection | null
  /** 收件箱投影（Step 46）：rows 全量 + recentClosed 最近 10 条已终结；行内带 events 时间线。 */
  inbox: InboxProjection
  /** 成本投影（Step 49）：纯 token 计量 + agent/model/task 三种分组 + 余额。 */
  cost: CostProjection | null
  /** 当前阶段（AO-002）：org/stage.yml；未设置时 null。 */
  stage: StageRecord | null
  /** ready=false 时的原因（例如 layout.yml 无效）。 */
  error?: string
}

/** 非 org 项目（或未就绪）时的空面板投影。 */
export function emptyPanelView(): PanelView {
  return {
    project: false,
    ready: false,
    silenced: false,
    tree: null,
    drifted: false,
    hasProposal: false,
    pending: 0,
    board: null,
    inbox: {
      rows: [],
      total: 0,
      pending: 0,
      waiting: 0,
      unread: 0,
      recentClosed: [],
      skipped: [],
    },
    cost: null,
    stage: null,
  }
}

/**
 * 计算面板投影：活跃需求/任务（board）、编队树（含 waiting）、待办计数、漂移/草案、静默。
 * @param root 树的根（root session id）
 * @param cwd 项目根目录
 * @param silenced clock 内存态中的静默标记（由调用方从 getClockState(root.id) 读取）
 */
export async function buildPanelView(
  adapters: Adapters,
  root: AgentRef,
  cwd: string,
  silenced: boolean,
): Promise<PanelView> {
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const projections = computeProjections(cwd)
  const inbox = projections.requests
  const usages = collectAgentTokenUsages(adapters.tokenMeter, adapters.sessions, descendants)
  const cost = computeCostProjection(cwd, usages)
  const loaded = loadLayout(cwd)
  const currentLayout = readLayoutText(cwd)
  const synced = getSyncedLayout()
  const drifted = synced !== undefined && currentLayout !== undefined && currentLayout !== synced
  const hasProposal = existsSync(join(cwd, 'org', 'roster-proposed.yml'))

  if (!loaded.ok) {
    return {
      project: true,
      ready: false,
      silenced,
      tree: null,
      drifted,
      hasProposal,
      pending: inbox.pending,
      ...(inbox.oldestWaitMs !== undefined ? { oldestWaitMs: inbox.oldestWaitMs } : {}),
      board: projections.board,
      inbox,
      cost,
      stage: readStage(cwd) ?? null,
      error: loaded.error,
    }
  }

  const tree = buildRosterTree(loaded.layout, descendants, root.id, projections)
  return {
    project: true,
    ready: true,
    silenced,
    tree,
    drifted,
    hasProposal,
    pending: inbox.pending,
    ...(inbox.oldestWaitMs !== undefined ? { oldestWaitMs: inbox.oldestWaitMs } : {}),
    board: projections.board,
    inbox,
    cost,
    stage: readStage(cwd) ?? null,
  }
}
