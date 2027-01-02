// requests/tools：把请示协议暴露为两个 org_* 工具（手写 ToolDefinition，不依赖 @deepseek-ai/dsh-tools）。
// 请示必须由老板本人在收件箱（面板）答复 / 关闭 / 合并；不向 agent 注册 org_answer / org_cancel，避免 HRD/root 代答或自行撤回。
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
import { requestUser, toToolResult, type RequestContext } from './service.js'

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
      'Only the human boss may answer, close, or merge a request in the inbox; never answer or cancel it yourself, ' +
      'and never ask the requester to withdraw or replace an already-submitted request. ' +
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
      'Do not force a quick vote on a complex topic. ' +
      'Brevity budget: summary <= 60 characters (hard max 80), detail <= 600 characters (hard max 1500), ' +
      'each option <= 80 characters (hard max 120). Put the full plan in project docs and link the file; ' +
      'do not paste the whole document or narrate tool calls.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string', description: 'One-line conclusion of the matter. Target <= 60 characters; hard max 80.' },
        detail: {
          type: 'string',
          description: 'Only what the boss needs to decide: background, proposal, trade-offs, exact question. Target <= 600 characters, hard max 1500. Link project docs instead of pasting a full plan.',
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
          description: 'Choices the boss can select among. Empty = a pure notice (no decision needed). For a simple choice give 4-8 options; each one sentence, target <= 80 chars (hard max 120), with meaning + cost/impact.',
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
        await applyWriteEffects(adapters, ctx.callerAgent, ctx.cwd, {
          commit: `org: 请示 ${result.requestId}`,
        })
      }
      return toToolResult(result)
    },
  }
}

/** 只注册一个 org_* 工具：org_request_user。老板的答复/关闭/合并不作为 agent 工具暴露。 */
export function registerRequestTools(adapters: Adapters): Array<() => void> {
  return [adapters.hooks.registerTool(definitionRequestUser(adapters))]
}
