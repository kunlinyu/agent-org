// adapter 收口层汇总：所有 DSH/Cordis 调用统一从这里进入，
// 后续 roster/requests/tools/projections/gates/clock/cost 一律通过 Adapters 访问宿主。
// 边界约定：各 bind* 对宿主对象用 any/unknown 透传（org-core 不依赖 cordis 类型包），
// 其形状由 tests/contract/fixtures/dsh-contract.json 锁定，并在各 Step 动态验证中兜底。
import { bindSubagent, type SubagentAdapter } from './subagent.js'
import { bindProjection, type ProjectionAdapter } from './projection.js'
import { bindTimer, type TimerAdapter } from './timer.js'
import { bindStorage, type StorageAdapter } from './storage.js'
import { bindHooks, type HooksAdapter } from './hooks.js'
import { bindWorkingDirectory, type WorkingDirectoryAdapter } from './workingDirectory.js'
import { bindSessions, type SessionsAdapter } from './sessions.js'
import { bindSessionQuery, type SessionQueryAdapter } from './sessionQuery.js'
import { bindAgents, type AgentsAdapter } from './agents.js'
import { bindPermission, type PermissionAdapter } from './permission.js'
import { bindTokenMeter, type TokenMeterAdapter } from './tokenMeter.js'

export interface Adapters {
  readonly subagent: SubagentAdapter
  readonly projection: ProjectionAdapter
  readonly timer: TimerAdapter
  readonly storage: StorageAdapter
  readonly hooks: HooksAdapter
  readonly workingDirectory: WorkingDirectoryAdapter
  readonly sessions: SessionsAdapter
  /** DSH sessionQuery（可选；用于 stopped / 非 live 会话的 header 解析）。 */
  readonly sessionQuery?: SessionQueryAdapter
  readonly agents: AgentsAdapter
  readonly permission: PermissionAdapter
  /** tokenMeter 不存在时（profile 未装）为 undefined。 */
  readonly tokenMeter?: TokenMeterAdapter
}

export function bindAdapters(ctx: unknown): Adapters {
  return {
    subagent: bindSubagent(ctx),
    projection: bindProjection(ctx),
    timer: bindTimer(ctx),
    storage: bindStorage(ctx),
    hooks: bindHooks(ctx),
    workingDirectory: bindWorkingDirectory(ctx),
    sessions: bindSessions(ctx),
    sessionQuery: bindSessionQuery(ctx),
    agents: bindAgents(ctx),
    permission: bindPermission(ctx),
    tokenMeter: bindTokenMeter(ctx),
  }
}

export type { SubagentAdapter, SubagentSpawnSpec, SubagentHandle } from './subagent.js'
export type { ProjectionAdapter } from './projection.js'
export type { TimerAdapter } from './timer.js'
export type { StorageAdapter, StorageDomainHandle } from './storage.js'
export type { HooksAdapter } from './hooks.js'
export type { WorkingDirectoryAdapter } from './workingDirectory.js'
export type { SessionsAdapter, SessionRef, SessionHeaderRef } from './sessions.js'
export type { SessionQueryAdapter, SessionHeaderLite } from './sessionQuery.js'
export type { AgentsAdapter } from './agents.js'
export type { PermissionAdapter } from './permission.js'
export type { TokenMeterAdapter, TokenUsageBuckets } from './tokenMeter.js'
export type { SessionId, MessageId, AgentRef } from './types.js'
