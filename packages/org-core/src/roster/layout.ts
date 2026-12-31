// roster/layout：编制表（org/layout.yml 的结构）+ 内置默认编制 + 校验。
// 编制表来自实现方案 §4.3；hrd 是 root（本会话），不在 slots 里，ensureRoster 只 spawn 其余 8 个常驻槽位。
import {
  modelOptionsOf,
  parseReasoningEffort,
  type ModelOptions,
  type ReasoningEffort,
} from '../model/tiers.js'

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
  /**
   * 角色模型 / 推理强度（roleId → 覆盖值）。roleId 为槽位 id，
   * 另含非槽位角色 hrd / exec / discussion / intern（exec-* 归一为 exec）。
   * 缺省时回退 model/tiers.ts 的默认表。
   */
  readonly models?: Readonly<Record<string, RoleModelConfig>>
}

export interface RoleModelConfig {
  readonly model?: string
  readonly reasoningEffort?: ReasoningEffort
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
  // §10.1 默认分派表（HRD 提问后由 HRD 记录；改这里即改实际 spawn 配置）。
  models: {
    hrd: { model: 'deepseek-flash', reasoningEffort: 'low' },
    rd: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    pm: { model: 'deepseek-flash', reasoningEffort: 'high' },
    prd: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    compliance: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    hr: { model: 'deepseek-flash', reasoningEffort: 'low' },
    arch: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    verify: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    tester: { model: 'deepseek-flash', reasoningEffort: 'low' },
    exec: { model: 'deepseek-flash', reasoningEffort: 'high' },
    discussion: { model: 'deepseek-v4-pro', reasoningEffort: 'high' },
    intern: { model: 'deepseek-flash', reasoningEffort: 'low' },
  },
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

  if (layout.models !== undefined) {
    if (typeof layout.models !== 'object' || layout.models === null || Array.isArray(layout.models)) {
      errors.push('models 必须是对象（roleId → { model, reasoningEffort }）')
    } else {
      for (const [roleId, cfg] of Object.entries(layout.models)) {
        if (typeof cfg !== 'object' || cfg === null || Array.isArray(cfg)) {
          errors.push(`models.${roleId} 必须是对象`)
          continue
        }
        if (cfg.model !== undefined && (typeof cfg.model !== 'string' || cfg.model.trim() === '')) {
          errors.push(`models.${roleId}.model 必须是非空字符串`)
        }
        if (cfg.reasoningEffort !== undefined && parseReasoningEffort(cfg.reasoningEffort) === undefined) {
          errors.push(`models.${roleId}.reasoningEffort 非法: ${String(cfg.reasoningEffort)}（可选 off|low|high|max）`)
        }
      }
    }
  }

  return errors
}

/** 槽位 / 角色 id → models 的键（exec-* 归一为 exec）。 */
export function modelRoleKey(roleId: string): string {
  return roleId.startsWith('exec-') ? 'exec' : roleId
}

/** 解析某角色生效的模型 + 推理强度（layout.models 覆盖 > 代码默认）。 */
export function modelOptionsForRole(layout: Layout | undefined, roleId: string): ModelOptions {
  return modelOptionsOf(roleId, layout?.models?.[modelRoleKey(roleId)])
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
