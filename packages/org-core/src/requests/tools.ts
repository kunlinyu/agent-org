// requests/tools：把请示协议暴露为三个 org_* 工具（手写 ToolDefinition，不依赖 @deepseek-ai/dsh-tools）。
// 工具回调里从 exec.agent 取调用者，组装 RequestContext 后交给 service。
import type { Adapters } from '../adapter/index.js'
import {
  applyWriteEffects,
  bindCallerContext,
  makeStoreCache,
  renderJson,
  type LocalToolDefinition,
  type ToolExec,
} from '../shared/index.js'
import type { DescendantEntry } from '../roster/index.js'
import { RequestStore } from './store.js'
import { answerRequest, cancelRequest, requestUser, toToolResult, type RequestContext } from './service.js'
import type { AnswerArgs, CancelArgs, RequestUserArgs } from './types.js'
import { resolveResponsibleSessionId } from './wake.js'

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
const getStore = makeStoreCache((cwd: string) => new RequestStore(cwd))

/** 从工具执行上下文组装 RequestContext（含调用者身份 + 上级判定）。 */
async function buildContext(adapters: Adapters, exec: ToolExec): Promise<RequestContext> {
  const base = await bindCallerContext(adapters, exec)
  const isSuperiorOf = async (candidateId: string, originSessionId: string): Promise<boolean> => {
    const root = adapters.subagent.rootOf(base.callerAgent)
    const descendants = (await adapters.subagent.listDescendants(root.id)) as unknown as DescendantEntry[]
    for (const d of descendants) {
      if (d.id === originSessionId) return d.parentId === candidateId
    }
    return false
  }
  return { ...base, isSuperiorOf }
}

function definitionRequestUser(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_request_user',
    description:
      'Unified delivery to the boss (org inbox): raise a decision request OR deliver a notice the boss must see ' +
      '(report summary, cost, audit). One request asks exactly one question; leave options empty for a pure notice ' +
      '(the boss acknowledges with an empty answer = "知道了" or asks a follow-up). ' +
      'Non-reversible requests are forced blocking. ' +
      'Anything that needs the boss\'s confirmation, approval, or awareness MUST be submitted through this tool — ' +
      'writing it only in project docs, reporting via org_report_parent, or letting HRD relay does NOT count. ' +
      'The responsible role should submit in its own name; if someone else must file it, set responsibleSlot so ' +
      'the answer wakes that role and the inbox shows who will receive it. ' +
      'Option quality for a decision request: for a simple choice give enough directly selectable options ' +
      '(typically 4-8), covering the realistic routes (recommended / conservative / do-not-do or defer), ' +
      'without padding; each option must state in one sentence what choosing it means and its cost or impact — ' +
      'no bare labels; when you recommend an option, say why (in its option text or the summary). ' +
      'Classify the ask with form before submitting: form="simple" (default) for a direct question; ' +
      'form="complex" for an open-ended discussion that needs back-and-forth — keep summary to the overall theme, ' +
      'put the background in detail, and let the inbox show a prominent "先深谈（推荐）" option that opens 深谈. ' +
      'Do not force a quick vote on a complex topic.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string', description: 'One-line conclusion of the matter.' },
        detail: {
          type: 'string',
          description: 'Full context for an informed decision: background, proposal, trade-offs, what exactly must be confirmed. Shown in the inbox detail.',
        },
        responsibleSlot: {
          type: 'string',
          description: 'Slot that owns this question and receives the answer (e.g. "pm") when someone else submits on its behalf; defaults to your own slot.',
        },
        form: {
          type: 'string',
          description: 'simple = direct question with selectable options (default); complex = open-ended discussion that should start with 深谈 (summary = overall theme, detail = background).',
        },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: 'Choices the boss can select among. Empty = a pure notice (no decision needed).',
        },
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
      if (result.ok) {
        const a = args as RequestUserArgs
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 请示 ${result.requestId}`,
          notify: { target: { kind: 'root' }, message: `收到新请示「${a.summary}」（${result.requestId}），请在收件箱裁决` },
        })
      }
      return toToolResult(result)
    },
  }
}

function definitionAnswer(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_answer',
    description:
      'Answer a pending delivery by its requestId. Only the boss (root) may answer. An empty answer acknowledges ' +
      'a notice ("知道了"). ' +
      'Answering an already-settled request returns its current state without rewriting history.',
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
      if (result.ok) {
        const rec = getStore(ctx.cwd).read(result.requestId!)
        const targetId = rec ? await resolveResponsibleSessionId(adapters, ctx.callerAgent, rec) : undefined
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 答复 ${result.requestId}`,
          notify: rec && targetId
            ? {
                target: { kind: 'session' as const, id: targetId },
                message: `你的请示「${rec.summary}」（${rec.requestId}）已被答复：${(args as AnswerArgs).answer}`,
              }
            : undefined,
        })
      }
      return toToolResult(result)
    },
  }
}

function definitionCancel(adapters: Adapters): LocalToolDefinition {
  return {
    name: 'org_cancel',
    description:
      'Cancel a pending decision request by its requestId. Only the requester or their direct supervisor may cancel. ' +
      'Canceling an already-settled request returns its current state without rewriting history.',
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
      if (result.ok) {
        const rec = getStore(ctx.cwd).read(result.requestId!)
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 取消 ${result.requestId}`,
          notify: rec
            ? { target: { kind: 'session' as const, id: rec.originSessionId }, message: `你的请示「${rec.summary}」（${rec.requestId}）已被取消` }
            : undefined,
        })
      }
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
