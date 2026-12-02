// org-core：Host 插件入口。
// Step 4：绑定 adapter，并在树根（hrd，新会话启动且 cwd 为 agent-org 项目）时幂等执行 ensureRoster 建树。
import { bindAdapters, type Adapters } from './adapter/index.js'
import { ensureRoster, DEFAULT_LAYOUT } from './roster/index.js'
import type { AgentRef } from './adapter/types.js'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** 声明 org-core 依赖的 Host Service（Cordis 依赖注入）。 */
export const inject = ['subagents', 'timer', 'storageDomain', 'tools', 'workingDirectory']

/** 判断某会话工作目录是否是已初始化的 agent-org 项目（有 org/layout.yml）。 */
function isOrgProject(cwd: string): boolean {
  try {
    return existsSync(join(cwd, 'org', 'layout.yml'))
  } catch {
    return false
  }
}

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

  // 树根（新会话，无 parent）且 cwd 为 agent-org 项目时幂等建树；子代理 / 普通会话不触发。
  on('agent/created', async (payload) => {
    const agent = (payload as { agent?: AgentRef } | undefined)?.agent
    if (!agent) return
    try {
      if (adapters.subagent.namesOf(agent).parent !== undefined) return
    } catch {
      return
    }
    try {
      const cwd = await adapters.workingDirectory.ensure(agent)
      if (!isOrgProject(cwd)) return
    } catch {
      return
    }
    void trigger(agent)
  })
}
