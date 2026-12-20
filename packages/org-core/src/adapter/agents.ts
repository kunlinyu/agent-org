// adapter/agents：收口 live Agent 查询（spawn 子代理需要 exact live parent agent）。
// 契约依赖：DSH Service `agents`（ctx.agents）。
import type { SessionId } from './types.js'

export interface AgentsAdapter {
  get(id: SessionId): unknown
  /** 读 live agent 的 lifecycle 状态（'idle' | 'running'）；DSH 无 'inactive' 第三态。 */
  statusOf(id: SessionId): 'idle' | 'running' | undefined
}

export function bindAgents(ctx: unknown): AgentsAdapter {
  const a = (ctx as { agents?: unknown }).agents as { get: (id: string) => unknown }
  return {
    get: (id) => a.get(id),
    statusOf: (id) => {
      const agent = a.get(id) as { status?: 'idle' | 'running' } | undefined
      if (!agent) return undefined
      // DSH 空闲时 agent.status 缺失（只有 running 才显式赋值）；归一化为 'idle' 表示「空闲」。
      return agent.status ?? 'idle'
    },
  }
}
