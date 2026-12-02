// adapter/workingDirectory：收口会话工作目录读取（用于判断会话是否在 agent-org 项目目录内）。
// 契约依赖：DSH Service `workingDirectory`（ctx.workingDirectory）。
import type { AgentRef } from './types.js'

export interface WorkingDirectoryAdapter {
  /** 读取 agent 所属会话的有效绝对工作目录。 */
  ensure(agent: AgentRef, signal?: unknown): Promise<string>
  getDefaultDirectory(): string
}

export function bindWorkingDirectory(ctx: unknown): WorkingDirectoryAdapter {
  const w = (ctx as { workingDirectory?: unknown }).workingDirectory as {
    ensure: (agent: unknown, signal?: unknown) => Promise<string>
    defaultDirectory: string
  }
  return {
    ensure: (agent, signal) => w.ensure(agent, signal),
    getDefaultDirectory: () => w.defaultDirectory,
  }
}
