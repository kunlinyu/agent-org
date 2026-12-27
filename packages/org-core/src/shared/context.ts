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

/** 槽位目录名（执行者 clone 所在子目录，Step 15 引入）。 */
const SLOTS_DIR = 'slots'

/**
 * 若 cwd 位于 <项目>/slots/<name> 下，解析回项目根 <项目>。
 * 原因：org_* 单据（tasks/spec/reports/org）真相源在项目仓库，而非执行者的槽位 clone；
 * 执行者写代码仍在槽位 clone，但调 org_* 工具读写单据必须落在项目根。
 */
export function resolveProjectRoot(cwd: string): string {
  const sep = cwd.includes('\\') ? '\\' : '/'
  const marker = `${sep}${SLOTS_DIR}${sep}`
  const idx = cwd.indexOf(marker)
  if (idx > 0) return cwd.slice(0, idx)
  return cwd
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
    let resolvedSlot: string | undefined
    try {
      // 用 listDescendants 的归一化 path（上下文重启后的新名字已还原到原槽位），
      // 不再依赖 DSH namesOf：重启替换的子代理 DSH 名字是新的（如 rd-r...）。
      const root = adapters.subagent.rootOf(agent)
      const rows = (await adapters.subagent.listDescendants(root.id)) as { id?: string; path?: string }[]
      const self = rows.find((d) => d.id === callerId)
      if (self?.path) resolvedSlot = self.path.split('/').pop()
    } catch {
      resolvedSlot = undefined
    }
    if (!resolvedSlot) {
      try {
        // 兼容无 listDescendants 的旧 mock：namesOf(self) 取最后一段。
        resolvedSlot = adapters.subagent.namesOf(agent).self.split('/').pop()
      } catch {
        resolvedSlot = undefined
      }
    }
    callerSlot = resolvedSlot ?? callerId
  }
  const rawCwd = await adapters.workingDirectory.ensure(agent, exec.signal)
  // 槽位目录解析回项目根：执行者的 org_* 单据读写必须落在项目仓库，而非槽位 clone。
  const cwd = resolveProjectRoot(rawCwd)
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
