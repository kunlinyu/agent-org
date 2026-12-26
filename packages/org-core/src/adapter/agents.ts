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
  const on = (ctx as { on?: unknown }).on as ((name: string, listener: (...args: unknown[]) => unknown) => () => void) | undefined

  // 0.3.0-rc.4 起 Agent 对象不再带 status 字段（只有 id），agent 状态改由 agent/status 事件推送。
  // 维护 statusMap 收口最新状态；statusOf 从 map 读，回退 agent.status（兼容旧版，0.3.0-rc.4 下恒 undefined）。
  const statusMap = new Map<string, 'idle' | 'running'>()
  on?.('agent/status', (payload) => {
    const p = payload as { agent?: { id?: unknown }; status?: unknown } | undefined
    const id = typeof p?.agent?.id === 'string' ? p.agent.id : undefined
    if (id !== undefined && (p?.status === 'idle' || p?.status === 'running')) {
      statusMap.set(id, p.status)
    }
  })

  return {
    get: (id) => a.get(id),
    statusOf: (id) => {
      const tracked = statusMap.get(id)
      if (tracked !== undefined) return tracked
      const agent = a.get(id) as { status?: 'idle' | 'running' } | undefined
      if (!agent) return undefined
      // DSH 空闲时 agent.status 缺失（只有 running 才显式赋值）；归一化为 'idle' 表示「空闲」。
      return agent.status ?? 'idle'
    },
  }
}
