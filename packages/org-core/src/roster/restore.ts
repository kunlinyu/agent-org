// roster/restore：跨重启恢复（Step 33）。
// 冷恢复 = startActivation 传 childId，在「保留身份」下重新激活已存在的本地子代理，
// 拿回带 dispose 的 activation 句柄，并让 resumed 成员重新进入 live agent 注册表。
// 依据：DSH subagents.startActivation 的 childId 重载（"Start a local child under its reserved identity"），
// 本地子级支持冷恢复（cold-resume），需要 persistence + Session 查询服务。
// 注：冷恢复的真实 spec 形状（prompt 是否被忽略、parent 是否必须 live）留动态验证校准；此处按契约实现。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import type { SubagentHandle } from '../adapter/subagent.js'
import { registerRosterHandle } from './handles.js'
import { MAX_DEPTH, ROOT_SLOT, slotPath, topoSorted, type Layout, type Slot } from './layout.js'

/** listDescendants 返回条目的最小形状（catalog 持久化，resume 场景仍可读）。 */
interface DescendantEntry {
  readonly id: string
  readonly path?: string
}

/** 冷恢复单个本地子代理；失败（已 live / 无权限 / 容量满）静默返回 undefined。 */
export async function coldResume(
  adapters: Pick<Adapters, 'subagent'>,
  parent: AgentRef,
  childId: string,
  prompt: string,
): Promise<SubagentHandle | undefined> {
  try {
    return await adapters.subagent.startActivation({
      prompt: [{ type: 'text', text: prompt }],
      label: childId,
      agentPreset: 'org-agent',
      maxDepth: MAX_DEPTH,
      parent,
      provider: 'spawn',
      delivery: 'parent',
      signal: new AbortController().signal,
      childId,
    })
  } catch {
    return undefined
  }
}

/**
 * 拓扑序冷恢复常驻角色（parent 先于 child），重新登记 roster 句柄。返回实际恢复数量。
 * 输入 = listDescendants 的 path→id（读持久化 catalog，resume 场景仍可见）；已 live 的成员跳过；
 * 树中不存在的槽位（尚未 spawn）跳过。
 */
export async function restoreRoster(
  adapters: Pick<Adapters, 'subagent' | 'agents'>,
  root: AgentRef,
  layout: Layout,
  promptFor: (slot: Slot) => string,
): Promise<number> {
  const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
  const byPath = new Map<string, string>()
  for (const d of descendants) {
    if (d.path) byPath.set(d.path, d.id)
  }

  let restored = 0
  for (const slot of topoSorted(layout)) {
    const path = slotPath(slot, layout)
    const childId = byPath.get(path)
    if (!childId) continue
    if (adapters.agents.get(childId)) continue
    const parentPath = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : undefined
    const parentId = parentPath === undefined ? root.id : byPath.get(parentPath)
    if (!parentId) continue
    const parent = adapters.agents.get(parentId) as AgentRef | undefined
    if (!parent) continue
    const handle = await coldResume(adapters, parent, childId, promptFor(slot))
    if (handle) {
      registerRosterHandle(slot.id, handle)
      restored += 1
    }
  }
  return restored
}
