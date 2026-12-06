// adapter/subagent：收口所有子代理（subagent / fork / 树）相关的 DSH 调用。
// 契约依赖：DSH Service `subagents`（ctx.subagents）——见 tests/contract/fixtures/dsh-contract.json。
import type { AgentRef, SessionId } from './types.js'

export interface SubagentSpawnSpec {
  readonly prompt: unknown[]
  readonly label: string
  readonly name?: string
  readonly cwd?: string
  readonly agentPreset?: string
  readonly maxDepth?: number
  readonly parent: AgentRef
  readonly provider?: string
  readonly delivery?: 'parent' | 'caller'
  readonly signal?: unknown
}

export interface SubagentHandle {
  readonly childId: SessionId
  readonly name: string
  readonly result: Promise<unknown>
  dispose(): Promise<void>
}

export interface SubagentAdapter {
  /** spawn 一个本地或外部子代理（V5/V6 的落地路径）。 */
  startActivation(spec: SubagentSpawnSpec): Promise<SubagentHandle>
  /** 向同树内另一成员发消息（V3 降级后的跨 session 通知通道）。 */
  sendMessage(
    sender: AgentRef,
    targetId: SessionId,
    content: unknown[],
    options: { readonly signal: unknown },
  ): Promise<string>
  /** 递归列出子代理树（roster 校验、停滞检测用）。 */
  listDescendants(rootSessionId: SessionId, signal?: unknown): Promise<unknown[]>
  /** 把模型给出的 agent 名字解析为 SessionId。 */
  resolveName(caller: AgentRef, name: string, signal: unknown): Promise<SessionId>
  /** 解析树根。 */
  rootOf(caller: AgentRef): AgentRef
  /** 报告树成员的名字与其创建者；root 无 parent。 */
  namesOf(agent: AgentRef): { readonly self: string; readonly parent?: string }
  /** 打断一个子代理的当前执行。 */
  interrupt(targetSessionId: SessionId, authority: unknown): void
  /** 解析深度策略（V6：maxDepth）。 */
  resolveMaxDepth(configured?: number | 'provider-managed'): number | undefined
}

export function bindSubagent(ctx: unknown): SubagentAdapter {
  // 边界用 any 透传（org-core 不引入 cordis 类型包），形状由 fixture 的 services.subagents 锁定 + 动态验证兜底。
  const s = (ctx as { subagents?: unknown }).subagents as any
  return {
    startActivation: (spec) => s.startActivation(spec),
    sendMessage: (sender, targetId, content, options) => s.sendMessage(sender, targetId, content, options),
    listDescendants: (rootSessionId, signal) => s.listDescendants(rootSessionId, signal),
    resolveName: (caller, name, signal) => s.resolveName(caller, name, signal),
    rootOf: (caller) => s.rootOf(caller),
    namesOf: (agent) => s.namesOf(agent) as { self: string; parent?: string },
    interrupt: (targetSessionId, authority) => s.interrupt(targetSessionId, authority),
    resolveMaxDepth: (configured) => s.resolveMaxDepth(configured),
  }
}
