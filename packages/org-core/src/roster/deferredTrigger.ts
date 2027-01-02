// roster/deferredTrigger：启动时机（选项 B）——agent/created 不再立即建树；
// 等 root 的第一条直接用户消息（DSH session/event: user/message，source.kind = 'user'）才唤醒 ensureRoster。
// 之前一打开 session 就 spawn 全部常驻角色：ensureRoster 的 startActivation 带 prompt，会作为初始任务唤醒每个角色。
import type { AgentRef } from '../adapter/types.js'

/** 只认直接用户消息；agent-message、注入的 context、assistant 消息都不算。 */
export function isDirectUserMessageEvent(event: unknown): boolean {
  if (typeof event !== 'object' || event === null) return false
  const e = event as { type?: unknown; data?: { source?: { kind?: unknown } } | null }
  return e.type === 'user/message' && e.data?.source?.kind === 'user'
}

export interface DeferredRosterDeps {
  getAgent(id: string): unknown
  isOrgProject(cwd: string): boolean
  trigger(root: AgentRef, cwd: string): void | Promise<void>
}

/**
 * 订阅 session/event：某棵 org 树的 root 收到第一条直接用户消息后，只触发一次建树。
 * 子代理会话、非项目目录、非直接用户消息都不触发。
 */
export function attachDeferredRosterTrigger(
  onSessionEvent: (listener: (session: unknown, event: unknown) => void) => unknown,
  deps: DeferredRosterDeps,
): () => void {
  const started = new Set<string>()
  const off = onSessionEvent((rawSession, rawEvent) => {
    if (!isDirectUserMessageEvent(rawEvent)) return
    const session = rawSession as { id?: unknown; header?: { cwd?: unknown; origin?: unknown } } | null
    if (!session || typeof session.id !== 'string') return
    if (session.header?.origin === 'subagent') return
    const cwd = session.header?.cwd
    if (typeof cwd !== 'string' || !deps.isOrgProject(cwd)) return
    if (started.has(session.id)) return
    const root = deps.getAgent(session.id) as AgentRef | undefined
    if (!root) return
    started.add(session.id)
    try {
      void Promise.resolve(deps.trigger(root, cwd)).catch(() => {})
    } catch {
      // trigger 自身已记录错误；这里不让事件回调失败。
    }
  })
  return typeof off === 'function' ? (off as () => void) : () => {}
}
