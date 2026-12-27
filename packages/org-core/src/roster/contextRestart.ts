// roster/contextRestart：决策者上下文达到 50% 后的自动「落库 → 新实例 → dispose 旧实例」。
// DSH 的 subagent 名在 catalog 中永久唯一（dispose 不可复用）；新实例用 `slot-r<time>` 新名字，
// 但 label 保留原槽位 id，adapter/descendantAlias 会把新实例的 path 归一化回原槽位。
// 新实例不 fork 旧会话（不继承上下文），只通过角色 prompt 重建 + 读回 org/todos/<slot>.md。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { commitWorktree } from '../shared/index.js'
import { modelOf, tierOf } from '../model/tiers.js'
import { loadLayout } from './loadLayout.js'
import { MAX_DEPTH, ROOT_SLOT, slotPath, type Slot } from './layout.js'
import { getRosterHandle, registerRosterHandle } from './handles.js'
import { rolePrompt } from './ensureRoster.js'

export interface ContextRestartResult {
  ok: boolean
  oldSessionId?: string
  newSessionId?: string
  error?: string
}

function restartPrompt(slot: Slot, cwd: string): string {
  return rolePrompt(slot, cwd)
    + '\n\n[上下文重启] 你的先前上下文已达到约 50% 阈值，已按组织策略落库并重置。'
    + '请先调用 org_todo（action: "list"）读回你的私有待办，从未完成的事项继续；不要重复已完成的工作。'
}

function freshName(slotId: string): string {
  // DSH 名：1–32 位小写字母/数字/连字符；一个毫秒时间戳足够区分同槽位的连续重启。
  return `${slotId}-r${Date.now().toString(36)}`
}

/**
 * 自动重启一个决策者槽位：
 * 1) 校验 idle、找到当前实例与可用句柄；
 * 2) commitWorktree 落库（私有待办已在 org/todos/<slot>.md）；
 * 3) startActivation 一个新实例（label 保留 slot id，name 用新名，不 fork）；
 * 4) dispose 旧句柄并登记新句柄。
 * 运行中不打断（返回 running）。失败保留旧实例（start 在 dispose 前）。
 */
export async function restartDecisionMaker(
  adapters: Adapters,
  root: AgentRef,
  cwd: string,
  slotId: string,
): Promise<ContextRestartResult> {
  const loaded = loadLayout(cwd)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const layout = loaded.layout
  const slot = layout.slots.find((s) => s.id === slotId)
  if (!slot) return { ok: false, error: `槽位 ${slotId} 不在 layout 中` }
  const rows = (await adapters.subagent.listDescendants(root.id)) as {
    id: string
    path?: string
  }[]
  const oldEntry = rows.find((d) => d.path === slotPath(slot, layout))
  if (!oldEntry) return { ok: false, error: `找不到槽位 ${slotId} 的当前实例` }
  if (adapters.agents.statusOf(oldEntry.id) === 'running') {
    return { ok: false, error: '槽位运行中，等待空闲后再重启' }
  }
  const oldHandle = getRosterHandle(slotId)
  if (!oldHandle) return { ok: false, error: `槽位 ${slotId} 缺少句柄，无法 dispose` }

  let parent: AgentRef | undefined
  if (slot.parent === ROOT_SLOT) {
    parent = root
  } else {
    const parentSlot = layout.slots.find((s) => s.id === slot.parent)
    const parentPath = parentSlot ? slotPath(parentSlot, layout) : slot.parent
    const parentEntry = rows.find((d) => d.path === parentPath)
    parent = parentEntry
      ? (adapters.agents.get(parentEntry.id) as AgentRef | undefined)
      : undefined
  }
  if (!parent) return { ok: false, error: `槽位 ${slotId} 的父节点不是 live agent` }

  // 先把待办 / 单据写回 git（org_todo 已写文件，这里确保 commit 审计链落库）。
  commitWorktree(cwd, `org: 上下文落库 ${slotId}`)

  let newHandle
  try {
    newHandle = await adapters.subagent.startActivation({
      prompt: [{ type: 'text', text: restartPrompt(slot, cwd) }],
      label: slot.id,
      name: freshName(slot.id),
      agentPreset: 'org-agent',
      agentOptions: { model: modelOf(tierOf(slot.id)) },
      maxDepth: MAX_DEPTH,
      parent,
      provider: 'spawn',
      delivery: 'parent',
      signal: new AbortController().signal,
    })
  } catch (err) {
    return { ok: false, error: `新实例启动失败（旧实例保留）：${err instanceof Error ? err.message : String(err)}` }
  }

  registerRosterHandle(slot.id, newHandle)
  try {
    await oldHandle.dispose()
  } catch (err) {
    return {
      ok: false,
      oldSessionId: oldEntry.id,
      newSessionId: newHandle.childId,
      error: `新实例已起，但旧实例 dispose 失败：${err instanceof Error ? err.message : String(err)}`,
    }
  }
  return { ok: true, oldSessionId: oldEntry.id, newSessionId: newHandle.childId }
}
