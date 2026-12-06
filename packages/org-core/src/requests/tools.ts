// requests/tools：把请示协议暴露为三个 org_* 工具（手写 ToolDefinition，不依赖 @deepseek-ai/dsh-tools）。
// 工具回调里从 exec.agent 取调用者，组装 RequestContext 后交给 service。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { ROOT_SLOT, type DescendantEntry } from '../roster/index.js'
import { RequestStore } from './store.js'
import { answerRequest, cancelRequest, requestUser, type RequestContext } from './service.js'
import type { ServiceResult, ToolResult } from './types.js'

/** 工具执行上下文的最小形状（运行时为 DSH 的 ToolRunContext）。 */
interface ToolExec {
  readonly agent?: AgentRef
  readonly signal?: unknown
}

/** 手写工具定义的最小形状（满足 tools.register 的运行时校验）。 */
interface LocalToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
  readonly output: {
    readonly schema: unknown
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: ToolExec): Promise<unknown>
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    requestId: { type: 'string' },
    status: { type: 'string' },
    message: { type: 'string' },
    alreadyAnswered: { type: 'boolean' },
    alreadyCanceled: { type: 'boolean' },
  },
  required: ['requestId', 'status', 'message'],
} as const

/** 按项目目录缓存 store，保证同一目录共享串行队列。 */
const stores = new Map<string, RequestStore>()

function getStore(cwd: string): RequestStore {
  let store = stores.get(cwd)
  if (!store) {
    store = new RequestStore(cwd)
    stores.set(cwd, store)
  }
  return store
}

/** 判定当前工作目录是否已初始化的 agent-org 项目。 */
function isOrgProject(cwd: string): boolean {
  try {
    return existsSync(join(cwd, 'org', 'layout.yml'))
  } catch {
    return false
  }
}

/** 从工具执行上下文组装 RequestContext（含调用者身份 + 上级判定）。 */
async function buildContext(adapters: Adapters, exec: ToolExec): Promise<RequestContext> {
  const agent = exec.agent
  if (!agent) {
    throw new Error('org_* 工具缺少调用者 agent 上下文')
  }
  const callerId = agent.id
  const session = adapters.sessions.get(callerId)
  const callerIsRoot = !session || session.header.origin !== 'subagent'
  let callerSlot: string
  if (callerIsRoot) {
    callerSlot = ROOT_SLOT
  } else {
    try {
      callerSlot = adapters.subagent.namesOf(agent).self
    } catch {
      callerSlot = callerId
    }
  }
  const cwd = await adapters.workingDirectory.ensure(agent, exec.signal)
  if (!isOrgProject(cwd)) {
    throw new Error('当前不在 agent-org 项目目录（缺少 org/layout.yml），无法发起请示')
  }

  const isSuperiorOf = async (candidateId: string, originSessionId: string): Promise<boolean> => {
    const root = adapters.subagent.rootOf(agent)
    const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
    for (const d of descendants) {
      if (d.id === originSessionId) return d.parentId === candidateId
    }
    return false
  }

  return {
    cwd,
    callerId,
    callerIsRoot,
    callerSlot,
    isSuperiorOf,
    now: () => new Date().toISOString(),
  }
}

/** ServiceResult → 工具返回结构；ok=false 时抛错让模型看到被拒原因。 */
function toToolResult(r: ServiceResult): ToolResult {
  if (!r.ok) {
    throw new Error(r.error ?? '请求失败')
  }
  const status = r.status ?? 'pending'
  let message: string
  if (r.already === 'answered') message = '该请示已答复，未重复写入事件'
  else if (r.already === 'canceled') message = '该请示已取消，未重复写入事件'
  else if (status === 'answered') message = '已答复'
  else if (status === 'canceled') message = '已取消'
  else message = '请示已创建，等待老板裁决'
  return {
    requestId: r.requestId!,
    status,
    message,
    ...(r.already === 'answered' ? { alreadyAnswered: true } : {}),
    ...(r.already === 'canceled' ? { alreadyCanceled: true } : {}),
  }
}

function renderJson(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function definitionRequestUser(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_request_user',
    description:
      'Raise one decision request to the boss (org inbox). Use only for matters that will set precedent for '
      + 'future decisions of the same kind; everything else reports to your direct supervisor instead. '
      + 'One request asks exactly one question. Non-reversible requests are forced blocking.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string', description: 'One-line conclusion of the matter.' },
        options: { type: 'array', items: { type: 'string' }, description: 'Choices the boss can select among.' },
        recommendation: { type: 'string', description: 'Your recommended choice.' },
        reversible: { type: 'boolean', description: 'Whether the decision is reversible; defaults to true.' },
        blocking: { type: 'boolean', description: 'Whether it blocks your work; defaults to false.' },
      },
      required: ['summary'],
    },
    output: {
      schema: OUTPUT_SCHEMA,
      render: renderJson,
    },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const result = await requestUser(ctx, getStore(ctx.cwd), args as never)
      return toToolResult(result)
    },
  }
}

function definitionAnswer(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_answer',
    description:
      'Answer a pending decision request by its requestId. Only the boss (root) may answer. '
      + 'Answering an already-settled request returns its current state without rewriting history.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        requestId: { type: 'string', description: 'The request id to answer.' },
        answer: { type: 'string', description: 'The decision answer.' },
      },
      required: ['requestId', 'answer'],
    },
    output: {
      schema: OUTPUT_SCHEMA,
      render: renderJson,
    },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const result = await answerRequest(ctx, getStore(ctx.cwd), args as never)
      return toToolResult(result)
    },
  }
}

function definitionCancel(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_cancel',
    description:
      'Cancel a pending decision request by its requestId. Only the requester or their direct supervisor may cancel. '
      + 'Canceling an already-settled request returns its current state without rewriting history.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        requestId: { type: 'string', description: 'The request id to cancel.' },
        reason: { type: 'string', description: 'Why the request is canceled.' },
      },
      required: ['requestId'],
    },
    output: {
      schema: OUTPUT_SCHEMA,
      render: renderJson,
    },
    async execute(args, exec) {
      const ctx = await buildContext(adapters, exec)
      const result = await cancelRequest(ctx, getStore(ctx.cwd), args as never)
      return toToolResult(result)
    },
  }
}

/** 注册三个 org_* 工具；返回 disposers。 */
export function registerRequestTools(adapters: Adapters): Array<() => void> {
  return [
    adapters.hooks.registerTool(definitionRequestUser(adapters)),
    adapters.hooks.registerTool(definitionAnswer(adapters)),
    adapters.hooks.registerTool(definitionCancel(adapters)),
  ]
}
