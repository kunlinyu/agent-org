// org-core：Host 插件入口。
// Step 4：绑定 adapter，并在树根（hrd，新会话启动且 cwd 为 agent-org 项目）时幂等执行 ensureRoster 建树。
// Step 5：注册请示协议工具 org_request_user / org_answer / org_cancel。
// Step 6：注册任务/通信工具 org_assign_task / org_update_task / org_report_parent。
// Step 7：注册执行者/spec 工具 org_spawn_executor / org_release_executor / org_submit_spec / org_review_spec。
// Step 8：注册编制/观测/控制/初始化工具。
import { bindAdapters, type Adapters } from './adapter/index.js'
import { ensureRoster, loadLayout } from './roster/index.js'
import { registerRequestTools } from './requests/index.js'
import { registerTaskTools } from './tasks/index.js'
import { registerExecutorTools } from './executors/index.js'
import { registerOpsTools } from './ops/index.js'
import { registerRequirementTools } from './requirements/index.js'
import { registerTodoTools } from './todos/index.js'
import { registerMergeTools } from './merge/index.js'
import { bindGates } from './gates/index.js'
import { startClock, registerClockTools, markSyncedLayout, readLayoutText } from './clock/index.js'
import { isOrgProject } from './shared/index.js'
import { registerInitSkill, type SkillRegistry } from './init/skill.js'
import { registerRuleTools } from './rules/tools.js'
import { registerDiscussionTools } from './discussion/tools.js'
import { registerOrgPanelChannel } from './panel/channel.js'
import type { AgentRef } from './adapter/types.js'
import { registerStageTools } from './stage/index.js'

/** 声明 org-core 依赖的 Host Service（Cordis 依赖注入）。 */
export const inject = ['subagents', 'timer', 'storageDomain', 'tools', 'sessions', 'workingDirectory', 'agents', 'permissionPresets', 'skills', 'tokenMeter', 'sessionProjections']

export function apply(ctx: unknown, _config: unknown): void {
  const adapters: Adapters = bindAdapters(ctx)
  // Step 5：注册请示协议工具（全局注册，所有 agent 可见；权限在 service 层校验）。
  registerRequestTools(adapters)
  // Step 6：注册任务/通信工具。
  registerTaskTools(adapters)
  // Step 7：注册执行者/spec 工具。
  registerExecutorTools(adapters)
  // Step 8：注册编制/观测/控制/初始化工具。
  registerOpsTools(adapters)
  // AO-002：注册阶段应用工具（PM 在老板确认阶段后 apply，Host 给 active 角色发启动消息）。
  registerStageTools(adapters)
  // Step 12：注册需求单 + 私有待办工具。
  registerRequirementTools(adapters)
  registerTodoTools(adapters)
  // Step 14：注册合入工具（rd 评审合入 / 打回）。
  registerMergeTools(adapters)
  // Step 18：注册 clock 手动触发工具（org_clock_check，root only，动态验证停滞/漂移通知用）。
  registerClockTools(adapters)
  // Step 21：注册 org-init skill（runtime skill，只引导不执行）。
  const skills = (ctx as { skills?: SkillRegistry }).skills
  if (skills) registerInitSkill(skills)
  // Step 25：注册规则卡片 + 沉淀放行工具。
  registerRuleTools(adapters)
  // Step 30：注册深谈 fork 工具（org_consult）。
  registerDiscussionTools(adapters)
  // Step 10：注册门禁（spec 门禁 + 命令/合入纪律门禁 + test-passed 检测）。
  bindGates(adapters)
  // Host→Client 面板投影（Step 44 返工）：connection.rpc 纯内存出口，不写快照文件。
  registerOrgPanelChannel(ctx, adapters)
  const host = ctx as { on?: unknown }

  const trigger = async (root: AgentRef, cwd: string): Promise<void> => {
    try {
      const loaded = loadLayout(cwd)
      if (!loaded.ok) {
        console.error('[org-core] layout.yml 无效，跳过建树:', loaded.error)
        return
      }
      const result = await ensureRoster(adapters, root, loaded.layout, cwd)
      if (result.errors.length > 0) {
        console.error('[org-core] ensureRoster 被拦截:', result.errors.join('; '))
        return
      }
      if (result.spawned.length > 0) {
        console.log(`[org-core] ensureRoster 建树（来源=${loaded.source}）:`, result.spawned.join(', '))
      }
      // Step 11：同步编制快照 + 启动停滞/静默/漂移检测（timer + session/event）。
      markSyncedLayout(readLayoutText(cwd))
      startClock(adapters, root, cwd)
    } catch (err) {
      console.error('[org-core] ensureRoster 失败:', err)
    }
  }

  const on = host.on as (name: string, listener: (...args: unknown[]) => unknown) => () => void

  // 树根（新会话，origin 非 subagent）且 cwd 为 agent-org 项目时幂等建树；子代理 / 普通会话不触发。
  on('agent/created', (payload) => {
    const agent = (payload as { agent?: AgentRef } | undefined)?.agent
    if (!agent) return
    const session = adapters.sessions.get(agent.id)
    if (!session) return
    const header = session.header
    if (header.origin === 'subagent') return
    const cwd = header.cwd
    if (!cwd || !isOrgProject(cwd)) return
    void trigger(agent, cwd)
  })
}
