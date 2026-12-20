// roster/ensureRoster：确定性建树的核心逻辑。
// 依赖注入 adapter（subagent），因此可在 node 进程里用 mock 做单元测试；真实运行时由宿主注入。

import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { Layout, Slot, MAX_DEPTH, ROOT_SLOT, topoSorted, slotPath, validateLayout } from './layout.js'
import { registerRosterHandle } from './handles.js'
import { COMMON_RULES, ROLE_DUTIES, identityPrompt } from './persona.js'
import { composePrompt, readGlobal, readPathSlices, readRole, ruleDirs } from '../rules/index.js'
import { modelOf, tierOf } from '../model/tiers.js'
import { restoreRoster } from './restore.js'
import { writeRosterState } from './state.js'

/** listDescendants 返回条目的最小形状（运行时为 DSH 的 SubagentDescendantListEntry）。 */
export interface DescendantEntry {
  readonly id: string
  readonly path?: string
  readonly parentId: string
  readonly depth: number
}

export interface RosterResult {
  /** 本次实际 spawn 的槽位 id（幂等：已存在则不在此列）。 */
  readonly spawned: readonly string[]
  /** slotId → SessionId 的完整映射（含已存在与新建）。 */
  readonly roster: Readonly<Record<string, string>>
  /** 校验/建树错误（非空表示被拦截，未 spawn）。 */
  readonly errors: readonly string[]
}

export function rolePrompt(slot: Slot, cwd: string): string {
  const dirs = ruleDirs(cwd)
  // 规范文件（团队规范仓库 + 项目仓库）为权威；缺失时回退内置 seed。
  const global = readGlobal(dirs) || COMMON_RULES.join('\n')
  const role = readRole(dirs, slot.id) || ROLE_DUTIES[slot.id] || `${slot.role}：按职责工作，通过 org_* 工具与组织协作。`
  // 常驻角色 cwd = 项目根，仅匹配根级路径切片。
  const paths = readPathSlices(dirs, '')
  return composePrompt({ identity: identityPrompt(slot), global, role, paths })
}

/** 解析 spawn 某个 slot 时 parent 的 SessionId。 */
function resolveParent(slot: Slot, roster: Record<string, string>, root: AgentRef): string {
  if (slot.parent === ROOT_SLOT) return root.id
  return roster[slot.parent]
}

/**
 * 幂等建树：读编制表 → 按拓扑序补齐缺失角色 → 产出 slot→SessionId 映射。
 * 校验失败（深度/容量/名字/parent）时返回 errors 且不 spawn。
 */
export async function ensureRoster(
  adapters: Pick<Adapters, 'subagent' | 'agents'>,
  root: AgentRef,
  layout: Layout,
  cwd: string,
): Promise<RosterResult> {
  const errors = validateLayout(layout)
  if (errors.length > 0) {
    return { spawned: [], roster: {}, errors }
  }

  // Step 33：restart 后先冷恢复已存在的常驻角色（resumed 成员重新 live、拿回 dispose 句柄），
  // 使后续 spawn 缺失槽位时 parent 可解析、spawn 执行者时 rd 可解析。
  await restoreRoster(adapters, root, layout, cwd, (slot) => rolePrompt(slot, cwd))

  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const byPath = new Map<string, DescendantEntry>()
  for (const d of descendants) {
    if (d.path) byPath.set(d.path, d)
  }

  const roster: Record<string, string> = {}
  const spawned: string[] = []

  for (const slot of topoSorted(layout)) {
    const path = slotPath(slot, layout)
    const existing = byPath.get(path)
    if (existing) {
      roster[slot.id] = existing.id
      continue
    }

    const parentId = resolveParent(slot, roster, root)
    if (!parentId) {
      errors.push(`slot "${slot.id}" 的 parent "${slot.parent}" 尚未建树`)
      continue
    }

    const parent = adapters.agents.get(parentId) as AgentRef
    if (!parent) {
      errors.push(`slot "${slot.id}" 的 parent "${parentId}" 不是 live agent`)
      continue
    }
    const handle = await adapters.subagent.startActivation({
      prompt: [{ type: 'text', text: rolePrompt(slot, cwd) }],
      label: slot.id,
      name: slot.id,
      agentPreset: 'org-agent',
      agentOptions: { model: modelOf(tierOf(slot.id)) },
      maxDepth: MAX_DEPTH,
      parent,
      provider: 'spawn',
      delivery: 'parent',
      signal: new AbortController().signal,
    })

    registerRosterHandle(slot.id, handle)
    roster[slot.id] = handle.childId
    spawned.push(slot.id)
  }

  // Step 33：持久化 slot→sessionId 映射，供下次重启冷恢复。
  writeRosterState(cwd, roster)

  return { spawned, roster, errors }
}
