// gates 模块汇总：spec 门禁（pre-execute）+ 命令/合入纪律门禁（guard）+ test-passed 检测（tools/result）。
// 运行时契约（已从 dsh-tools 源码确认）：
//   - tools/pre-execute（waterfall）：async 读 spec 判定，返回 {kind:'deny', reason} 拒绝带理由。
//   - tools.guard（同步单调）：返回 reason 字符串 = 拒绝，undefined = 放行。
//   - tools/result（emit）：观察最终结果，用于 test-passed 旁路标记。
import type { Adapters } from '../adapter/index.js'
import { isExecutor } from '../executors/service.js'
import { makeStoreCache, resolveProjectRoot } from '../shared/index.js'
import { TaskStore } from '../tasks/store.js'
import { decideDangerousCommand, decideMergeDiscipline } from './command.js'
import { decideSpecGate, isWriteTool, scanSpecStatusByAuthor } from './spec.js'
import { isTestCommand, isTestPassed, recordTestPassed } from './test-passed.js'
import { decideSourceReadGate, extractReadPath, isReadTool, sourceRoot } from './source-read.js'

const taskStoreFor = makeStoreCache((cwd: string) => new TaskStore(cwd))

/** 判断调用者是否为规范检察员（compliance）：root 非 compliance；子代理按 namesOf 的槽位名判断。 */
async function isComplianceCaller(adapters: Adapters, agent: { readonly id: string }): Promise<boolean> {
  const session = adapters.sessions.get(agent.id)
  if (!session || session.header.origin !== 'subagent') return false
  try {
    const root = adapters.subagent.rootOf(agent)
    const rows = (await adapters.subagent.listDescendants(root.id)) as { id?: string; path?: string }[]
    const self = rows.find((d) => d.id === agent.id)
    if (self?.path) return self.path.split('/').pop() === 'compliance'
  } catch {
    // 退回 namesOf（旧 mock / listDescendants 不可用）。
  }
  try {
    return adapters.subagent.namesOf(agent).self.split('/').pop() === 'compliance'
  } catch {
    return false
  }
}

/** 依赖注入点（测试注入 isExecutor，生产默认用 executors/service 的真实句柄）。 */
export interface GateDeps {
  isExecutor?(sessionId: string): boolean
}

/** 注册三个门禁 hook。 */
export function bindGates(adapters: Adapters, deps: GateDeps = {}): void {
  const isExec = deps.isExecutor ?? isExecutor

  // spec 门禁：执行者写类工具前校验 spec 已批（async 读 spec 文件）。
  adapters.hooks.onPreExecute(async (exec, next) => {
    const name = (exec as { name?: unknown }).name
    if (typeof name !== 'string' || !isWriteTool(name)) return next()
    const agent = (exec as { agent?: { id?: string } }).agent
    const agentId = agent?.id
    if (!agentId || !isExec(agentId)) return next()
    let cwd: string
    try {
      cwd = resolveProjectRoot(await adapters.workingDirectory.ensure(agent as { readonly id: string }))
    } catch {
      return next() // fail-open：拿不到 cwd 不拦，避免误伤。
    }
    const reason = decideSpecGate(true, scanSpecStatusByAuthor(cwd, agentId))
    if (reason !== undefined) return { kind: 'deny', reason }
    return next()
  })

  // 源码读门禁：除规范检察员（compliance）外，禁止读 org-core 源码（read/glob/grep）。
  adapters.hooks.onPreExecute(async (exec, next) => {
    const name = (exec as { name?: unknown }).name
    if (typeof name !== 'string' || !isReadTool(name)) return next()
    const agent = (exec as { agent?: { id?: string } }).agent
    if (!agent?.id) return next()
    const caller = { id: agent.id }
    if (await isComplianceCaller(adapters, caller)) return next()
    const path = extractReadPath(name, (exec as { arguments?: unknown }).arguments)
    if (path === undefined) return next()
    let cwd: string
    try {
      cwd = await adapters.workingDirectory.ensure(caller)
    } catch {
      return next() // fail-open：拿不到 cwd 不拦，避免误伤。
    }
    const reason = decideSourceReadGate(false, path, cwd, sourceRoot())
    if (reason !== undefined) return { kind: 'deny', reason }
    return next()
  })

  // 命令门禁（全局）+ 合入纪律（仅执行者）（guard，同步单调）。
  adapters.hooks.guardTools((exec) => {
    const name = (exec as { name?: unknown }).name
    if (name !== 'bash' && name !== 'pwsh') return undefined
    const command = (exec as { arguments?: { command?: unknown } }).arguments?.command
    if (typeof command !== 'string') return undefined
    const dangerous = decideDangerousCommand(command)
    if (dangerous !== undefined) return dangerous
    const agentId = (exec as { agent?: { id?: string } }).agent?.id
    if (agentId !== undefined && isExec(agentId)) {
      const discipline = decideMergeDiscipline(command)
      if (discipline !== undefined) return discipline
    }
    return undefined
  })

  // test-passed 检测：执行者测试命令成功 → 写任务卡 test-passed 事件（fire-and-forget）。
  adapters.hooks.onToolResult((exec, result) => {
    const name = (exec as { name?: unknown }).name
    const command = (exec as { arguments?: { command?: unknown } }).arguments?.command
    if (typeof name !== 'string' || typeof command !== 'string') return
    const tc = isTestCommand(name, command)
    const tp = isTestPassed(result)
    const agent = (exec as { agent?: { id?: string } }).agent
    const agentId = agent?.id
    const ie = agentId !== undefined && isExec(agentId)
    if (!tc || !tp || !ie) {
      // 诊断：跳过时打印哪个闸门失败 + 命令原文，便于定位 test-passed 未落盘的根因。
      console.error('[org-core][test-passed] skip:', JSON.stringify({ name, command, tc, tp, agentId, isExec: ie }))
      return
    }
    void (async () => {
      try {
        const cwd = resolveProjectRoot(await adapters.workingDirectory.ensure(agent as { readonly id: string }))
        await recordTestPassed(cwd, agentId, taskStoreFor(cwd), new Date().toISOString())
      } catch (err) {
        // test-passed 是旁路标记，失败不阻塞。
        console.error('[org-core][test-passed] record failed:', err)
      }
    })()
  })
}
