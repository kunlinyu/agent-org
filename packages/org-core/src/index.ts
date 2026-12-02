// org-core：Host 插件入口。
// Step 4：绑定 adapter，并在树根（hrd）激活时幂等执行 ensureRoster 建树。
import { bindAdapters, type Adapters } from './adapter/index.js'
import { ensureRoster, DEFAULT_LAYOUT } from './roster/index.js'
import type { AgentRef } from './adapter/types.js'

export function apply(ctx: unknown, _config: unknown): void {
  const adapters: Adapters = bindAdapters(ctx)
  const host = ctx as { on?: unknown; agents?: unknown }

  const trigger = async (root: AgentRef): Promise<void> => {
    try {
      const result = await ensureRoster(adapters, root, DEFAULT_LAYOUT)
      if (result.errors.length > 0) {
        console.error('[org-core] ensureRoster 被拦截:', result.errors.join('; '))
        return
      }
      if (result.spawned.length > 0) {
        console.log('[org-core] ensureRoster 建树:', result.spawned.join(', '))
      }
    } catch (err) {
      console.error('[org-core] ensureRoster 失败:', err)
    }
  }

  const on = host.on as (name: string, listener: (...args: unknown[]) => unknown) => () => void

  // 触发 1：新 agent 创建时，若它是树根，幂等建树。
  on('agent/created', (payload) => {
    const agent = (payload as { agent?: AgentRef } | undefined)?.agent
    if (!agent) return
    let root: AgentRef
    try {
      root = adapters.subagent.rootOf(agent)
    } catch {
      return
    }
    if (root.id === agent.id) {
      void trigger(root)
    }
  })

  // 触发 2：插件激活时兜底检查已存在的树根（可能早于本插件激活）。
  const agents = host.agents as { list?: () => AgentRef[] } | undefined
  for (const agent of agents?.list?.() ?? []) {
    let root: AgentRef
    try {
      root = adapters.subagent.rootOf(agent)
    } catch {
      continue
    }
    if (root.id === agent.id) {
      void trigger(root)
      break
    }
  }
}
