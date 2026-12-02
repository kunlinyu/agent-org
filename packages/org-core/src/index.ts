// org-core：Host 插件入口。
// Step 4：绑定 adapter，并在树根（hrd，新会话启动）时幂等执行 ensureRoster 建树。
import { bindAdapters, type Adapters } from './adapter/index.js'
import { ensureRoster, DEFAULT_LAYOUT } from './roster/index.js'
import type { AgentRef } from './adapter/types.js'

/** 声明 org-core 依赖的 Host Service（Cordis 依赖注入）。 */
export const inject = ['subagents', 'timer', 'storageDomain', 'tools']

export function apply(ctx: unknown, _config: unknown): void {
  const adapters: Adapters = bindAdapters(ctx)
  const host = ctx as { on?: unknown }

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

  // 树根（新会话启动）的 agent/created 时幂等建树；子代理（有 parent）不触发。
  on('agent/created', (payload) => {
    const agent = (payload as { agent?: AgentRef } | undefined)?.agent
    if (!agent) return
    try {
      if (adapters.subagent.namesOf(agent).parent !== undefined) return
    } catch {
      return
    }
    void trigger(agent)
  })
}
