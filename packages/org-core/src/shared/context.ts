// shared/context：从工具执行上下文解析调用者身份 + 项目目录。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { ROOT_SLOT } from '../roster/index.js'
import type { ToolExec } from './tool.js'

/** 判断某目录是否已初始化的 agent-org 项目（有 org/layout.yml）。 */
export function isOrgProject(cwd: string): boolean {
  try {
    return existsSync(join(cwd, 'org', 'layout.yml'))
  } catch {
    return false
  }
}

/** 从 exec 解析出的调用者身份。 */
export interface CallerIdentity {
  readonly callerId: string
  readonly callerIsRoot: boolean
  /** 槽位 id（root 为 hrd；子代理为 namesOf 的 self）。 */
  readonly callerSlot: string
  readonly cwd: string
  readonly callerAgent: AgentRef
}

/** 工具调用上下文 = 身份 + 当前时间源；各领域 service 的 Context 统一复用此类型。 */
export type CallerContext = CallerIdentity & { readonly now: () => string }

/**
 * 从工具执行上下文解析调用者身份 + 项目目录。
 * requireOrg=false 时放行「未初始化目录」（仅 org_bootstrap 用，避免鸡生蛋）。
 */
export async function bindCallerIdentity(
  adapters: Adapters,
  exec: ToolExec,
  requireOrg = true,
): Promise<CallerIdentity> {
  const agent = exec.agent
  if (!agent) throw new Error('org_* 工具缺少调用者 agent 上下文')
  const callerId = agent.id
  const session = adapters.sessions.get(callerId)
  const callerIsRoot = !session || session.header.origin !== 'subagent'
  let callerSlot: string
  if (callerIsRoot) {
    callerSlot = ROOT_SLOT
  } else {
    try {
      // namesOf(self) 对 depth 2 返回树路径（rd/arch），取最后一段统一为槽位 id。
      callerSlot = adapters.subagent.namesOf(agent).self.split('/').pop() ?? callerId
    } catch {
      callerSlot = callerId
    }
  }
  const cwd = await adapters.workingDirectory.ensure(agent, exec.signal)
  if (requireOrg && !isOrgProject(cwd)) {
    throw new Error('当前不在 agent-org 项目目录（缺少 org/layout.yml）')
  }
  return { callerId, callerIsRoot, callerSlot, cwd, callerAgent: agent }
}

/** bindCallerIdentity + 当前时间源（now），供各 tools.ts 组装领域 Context，避免重复实现 now()。 */
export async function bindCallerContext(
  adapters: Adapters,
  exec: ToolExec,
  requireOrg = true,
): Promise<CallerContext> {
  const id = await bindCallerIdentity(adapters, exec, requireOrg)
  return { ...id, now: () => new Date().toISOString() }
}
