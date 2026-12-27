// adapter/subagent：收口所有子代理（subagent / fork / 树）相关的 DSH 调用。
// 契约依赖：DSH Service `subagents`（ctx.subagents）——见 tests/contract/fixtures/dsh-contract.json。
import type { AgentRef, SessionId } from './types.js'
import { normalizeDescendants } from './descendantAlias.js'

interface RawSubagentRow {
  readonly id: string
  readonly path?: string
  readonly parentId?: string
  readonly depth?: number
  readonly label?: string
  readonly kind?: string
}

export interface SubagentSpawnSpec {
  readonly prompt: unknown[]
  readonly label: string
  readonly name?: string
  readonly cwd?: string
  readonly agentPreset?: string
  /** 子代理模型选择（覆盖继承父模型的默认）；Step 26 模型分档用。 */
  readonly agentOptions?: { readonly provider?: string; readonly model?: string; readonly reasoningEffort?: string }
  readonly maxDepth?: number
  readonly parent: AgentRef
  readonly provider?: string
  readonly delivery?: 'parent' | 'caller'
  readonly signal?: unknown
  /** 冷恢复：在「保留身份」下启动已存在的本地子代理（Step 33 跨重启恢复）。 */
  readonly childId?: SessionId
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
    listDescendants: async (rootSessionId, signal) =>
      normalizeDescendants((await s.listDescendants(rootSessionId, signal)) as RawSubagentRow[]),
    resolveName: async (caller, name, signal) => {
      try {
        const root = s.rootOf(caller) as AgentRef
        const rows = normalizeDescendants((await s.listDescendants(root.id, signal)) as RawSubagentRow[])
        const hit = rows.find(
          (d) => d.id === name || d.path === name || (d.path !== undefined && d.path.split('/').pop() === name),
        )
        if (hit) return hit.id
      } catch {
        // 归一化查不到时退回 DSH 原生解析。
      }
      return s.resolveName(caller, name, signal)
    },
    rootOf: (caller) => s.rootOf(caller),
    namesOf: (agent) => s.namesOf(agent) as { self: string; parent?: string },
    interrupt: (targetSessionId, authority) => s.interrupt(targetSessionId, authority),
    resolveMaxDepth: (configured) => s.resolveMaxDepth(configured),
  }
}

/**
 * 按树内名字路径解析成员 SessionId（用 listDescendants）。
 * 相比 resolveName：0.3.0-rc.4 的 resolveName 对单 token 槽位名解析失效；
 * 相比 getRosterHandle：句柄只在 ensureRoster 新 spawn 时登记，DSH 重启后 roster 是 resume、句柄丢失。
 * listDescendants 读持久化的 subagentCatalog，新 spawn / resume 两种场景都覆盖。
 */
export async function resolveMemberId(
  subagent: SubagentAdapter,
  root: AgentRef,
  name: string,
): Promise<string | undefined> {
  try {
    const descendants = (await subagent.listDescendants(root.id)) as unknown as { id: string; path?: string }[]
    return descendants.find((d) => d.path === name)?.id
  } catch {
    return undefined
  }
}
