// roster/layout：编制表（org/layout.yml 的结构）+ 内置默认编制 + 校验。
// 编制表来自实现方案 §4.3；hrd 是 root（本会话），不在 slots 里，ensureRoster 只 spawn 其余 8 个常驻槽位。

export interface Slot {
  readonly id: string
  readonly role: string
  readonly parent: string
  readonly depth: number
  readonly resident: boolean
}

export interface Layout {
  readonly version: 1
  readonly slots: readonly Slot[]
}

/** root（hrd）槽位 id，用于 parent 指向 root 与 path 计算。 */
export const ROOT_SLOT = 'hrd'

export const MAX_DEPTH = 3
export const MAX_ACTIVE_SUBAGENTS = 16

export const DEFAULT_LAYOUT: Layout = {
  version: 1,
  slots: [
    { id: 'rd', role: '研发总监', parent: ROOT_SLOT, depth: 1, resident: true },
    { id: 'pm', role: '项目经理', parent: ROOT_SLOT, depth: 1, resident: true },
    { id: 'prd', role: '产品经理', parent: ROOT_SLOT, depth: 1, resident: true },
    { id: 'compliance', role: '规范检察员', parent: ROOT_SLOT, depth: 1, resident: true },
    { id: 'hr', role: 'HR', parent: ROOT_SLOT, depth: 1, resident: true },
    { id: 'arch', role: '架构师', parent: 'rd', depth: 2, resident: true },
    { id: 'verify', role: '校验者', parent: 'rd', depth: 2, resident: true },
    { id: 'tester', role: '运行测试员', parent: 'rd', depth: 2, resident: true },
  ],
}

const NAME_RE = /^[a-z][a-z0-9-]*$/

/**
 * 校验编制表。返回错误列表（空 = 合法）。
 * 覆盖：名字合法/唯一、深度不超 MAX_DEPTH、parent 指向已存在槽位或 root、常驻数不超容量。
 */
export function validateLayout(layout: Layout): string[] {
  const errors: string[] = []
  const seen = new Set<string>()
  const byId = new Map<string, Slot>()

  for (const slot of layout.slots) {
    if (!NAME_RE.test(slot.id)) {
      errors.push(`slot id 非法: "${slot.id}"`)
    }
    if (seen.has(slot.id)) {
      errors.push(`slot id 重复: "${slot.id}"`)
    }
    seen.add(slot.id)
    byId.set(slot.id, slot)
    if (slot.depth < 1 || slot.depth > MAX_DEPTH) {
      errors.push(`slot "${slot.id}" 深度 ${slot.depth} 超出 1..${MAX_DEPTH}`)
    }
  }

  for (const slot of layout.slots) {
    if (slot.parent !== ROOT_SLOT && !byId.has(slot.parent)) {
      errors.push(`slot "${slot.id}" 的 parent "${slot.parent}" 不存在`)
    }
  }

  const resident = layout.slots.filter((s) => s.resident).length
  if (resident + 1 > MAX_ACTIVE_SUBAGENTS) {
    errors.push(`常驻角色 ${resident + 1}（含 root）超过容量 ${MAX_ACTIVE_SUBAGENTS}`)
  }

  return errors
}

/** 拓扑序：按深度升序（被依赖者先 spawn）。 */
export function topoSorted(layout: Layout): readonly Slot[] {
  return [...layout.slots].sort((a, b) => a.depth - b.depth)
}

/** slot 在树中的名字路径（'rd'、'rd/arch'），用于幂等匹配 listDescendants 的 path。 */
export function slotPath(slot: Slot, layout: Layout): string {
  const chain: string[] = [slot.id]
  let cur = slot
  while (cur.parent !== ROOT_SLOT) {
    const parent = layout.slots.find((s) => s.id === cur.parent)
    if (!parent) break
    chain.unshift(parent.id)
    cur = parent
  }
  return chain.join('/')
}
