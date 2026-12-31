// roster/tree：编队树投影（阶段十 Step 38-39）。
// 从 layout（层级 + 角色名）+ 活体 descendants（sessionId，含 exec-*）+ 投影（等待老板判定）派生嵌套树。
// 只含「结构 + 文件派生的 waiting 标记」；活体 running/idle 由 client 用 useSessionStatus 读（不落这里）。
import { ROOT_SLOT, modelOptionsForRole, type Layout } from './layout.js'
import type { ReasoningEffort } from '../model/tiers.js'
import type { DescendantEntry } from './ensureRoster.js'
import type { Projections } from '../projections/index.js'

export interface TreeSlot {
  /** 槽位 id：root=lead，常驻槽位/执行者为其 id。 */
  slot: string
  /** 角色名（lead=HRD，常驻=layout 角色，exec-*=执行者）。 */
  role: string
  depth: number
  /** 活体会话 id（未 spawn 的槽位为 undefined）。 */
  sessionId?: string
  /** 是否「等待老板」（文件派生：该槽位有 pending 请示 ∨ 该会话是 waitingUser 任务 currentAssignee）。 */
  waiting: boolean
  /** 生效的模型 / 推理强度（layout.models 覆盖或代码默认）。 */
  model: string
  reasoningEffort: ReasoningEffort
  children: TreeSlot[]
}

const ROOT_SLOT_NAME = 'lead'
const ROOT_ROLE = 'HRD'
const EXECUTOR_ROLE = '执行者'

function lastSegment(path: string): string {
  const idx = path.lastIndexOf('/')
  return idx < 0 ? path : path.slice(idx + 1)
}

function parentSlotOf(path: string): string | undefined {
  const idx = path.lastIndexOf('/')
  return idx < 0 ? undefined : path.slice(0, idx)
}

/**
 * 派生编队树（结构 + waiting 标记）。
 * @param layout 编制表（常驻槽位层级 + 角色名）。
 * @param descendants 活体子代理（listDescendants），含 exec-*。
 * @param rootId 树根（lead/HRD）会话 id。
 * @param projections 投影（requests/business），供「等待老板」判定。
 */
export function buildRosterTree(
  layout: Layout,
  descendants: readonly DescendantEntry[],
  rootId: string,
  projections: Projections,
): TreeSlot {
  // 活体映射：槽位 id → sessionId（path 最后一段 = 槽位 id）。
  const liveSession = new Map<string, string>()
  for (const d of descendants) {
    const slot = d.path ? lastSegment(d.path) : d.id
    liveSession.set(slot, d.id)
  }

  const bySlot = new Map<string, TreeSlot>()
  const rootModel = modelOptionsForRole(layout, 'hrd')
  const root: TreeSlot = {
    slot: ROOT_SLOT_NAME,
    role: ROOT_ROLE,
    depth: 0,
    sessionId: rootId,
    waiting: false,
    model: rootModel.model,
    reasoningEffort: rootModel.reasoningEffort,
    children: [],
  }
  bySlot.set(ROOT_SLOT_NAME, root)

  // 常驻槽位节点。
  for (const slot of layout.slots) {
    const m = modelOptionsForRole(layout, slot.id)
    bySlot.set(slot.id, {
      slot: slot.id,
      role: slot.role,
      depth: slot.depth,
      sessionId: liveSession.get(slot.id),
      waiting: false,
      model: m.model,
      reasoningEffort: m.reasoningEffort,
      children: [],
    })
  }

  // 挂常驻槽位到父节点（layout 的 parent=ROOT_SLOT 即树根 lead）。
  for (const slot of layout.slots) {
    const node = bySlot.get(slot.id)
    if (!node) continue
    const parent = slot.parent === ROOT_SLOT ? root : bySlot.get(slot.parent)
    ;(parent ?? root).children.push(node)
  }

  // exec-*（动态执行者，不在 layout）：按 path 挂到父槽位。
  const execModel = modelOptionsForRole(layout, 'exec')
  for (const d of descendants) {
    const slot = d.path ? lastSegment(d.path) : d.id
    if (!slot.startsWith('exec-') || bySlot.has(slot)) continue
    const node: TreeSlot = {
      slot,
      role: EXECUTOR_ROLE,
      depth: d.depth,
      sessionId: d.id,
      waiting: false,
      model: execModel.model,
      reasoningEffort: execModel.reasoningEffort,
      children: [],
    }
    bySlot.set(slot, node)
    const parentSlot = d.path ? parentSlotOf(d.path) : undefined
    const parent = parentSlot ? (bySlot.get(parentSlot) ?? root) : root
    parent.children.push(node)
  }

  // 等待老板（文件派生）：pending 请示按 originSlot 关联；waitingUser 任务按 currentAssignee（sessionId）关联。
  const pendingSlots = new Set(projections.requests.rows.filter((r) => r.pending).map((r) => r.originSlot))
  const waitingUserSessions = new Set(
    projections.business.tasks
      .filter((t) => t.status === 'waitingUser' && typeof t.currentAssignee === 'string')
      .map((t) => t.currentAssignee as string),
  )

  const applyWaiting = (node: TreeSlot): void => {
    node.waiting = pendingSlots.has(node.slot) || (node.sessionId !== undefined && waitingUserSessions.has(node.sessionId))
    for (const child of node.children) applyWaiting(child)
  }
  applyWaiting(root)

  return root
}
