// requests/inbox-merge：老板把多条可被同一个回答满足的 pending 请示合并答复。
// 原始请示保留可回溯（各追加一条 answer 事件）；合并成员列表 + 理由 + 回答落 org/merges/<mergeId>.md。
import { join } from 'node:path'
import { FrontmatterStore, generateId } from '../shared/index.js'
import type { RequestActorKind, RequestRecord, RequestStatus } from './types.js'
import { RequestStore } from './store.js'
import type { RequestContext } from './service.js'

export const INBOX_MERGES_DIR = 'org/merges'

export interface InboxMergeRecord {
  mergeId: string
  /** 被合并答复的原始请示 id（保留原条目，不删除）。 */
  requestIds: string[]
  /** 合并理由（老板填写，必填）。 */
  reason: string
  /** 本次同时答复给所有成员的文本。 */
  answer: string
  createdAt: string
  /** 操作者槽位（root=hrd）。 */
  by: string
  /** 操作者类别；合并答复只允许老板本人，因此为 boss。 */
  actorKind?: RequestActorKind
}

export class InboxMergeStore extends FrontmatterStore<InboxMergeRecord> {
  protected idOf(record: InboxMergeRecord): string {
    return record.mergeId
  }

  protected filePath(mergeId: string): string {
    return join(this.cwd, INBOX_MERGES_DIR, `${mergeId}.md`)
  }

  protected renderBody(record: InboxMergeRecord): string {
    return [
      `# 收件箱合并 ${record.mergeId}`,
      '',
      `**成员**：${record.requestIds.join('、')}`,
      '',
      `**合并理由**：${record.reason}`,
      '',
      `**共同回答**：${record.answer}`,
      '',
    ].join('\n')
  }
}

export interface MergeInboxArgs {
  requestIds: string[]
  reason: string
  answer: string
}

export interface MergeInboxResult {
  ok: boolean
  mergeId?: string
  requestIds?: string[]
  status?: RequestStatus
  error?: string
}

/**
 * 合并答复：把同一回答写入所有被选中的 pending 请示，并留一份合并记录。
 * 校验全部通过才写文件；已有终态成员 / 原因空 / 少于 2 条都会被拒。
 */
export async function mergeInboxRequests(
  ctx: RequestContext,
  store: RequestStore,
  mergeStore: InboxMergeStore,
  args: MergeInboxArgs,
): Promise<MergeInboxResult> {
  if (!ctx.callerIsRoot || ctx.actorKind !== 'boss') {
    return { ok: false, error: '请示只能由老板本人（收件箱）合并答复' }
  }
  const ids = Array.isArray(args?.requestIds) ? args.requestIds : []
  if (ids.length < 2) return { ok: false, error: '合并至少需要 2 条 pending 请示' }
  if (ids.some((id) => typeof id !== 'string' || id.length === 0)) {
    return { ok: false, error: 'requestIds 必须是字符串数组' }
  }
  const unique = [...new Set(ids)]
  if (unique.length !== ids.length) return { ok: false, error: 'requestIds 不能重复' }
  const reason = typeof args?.reason === 'string' ? args.reason.trim() : ''
  if (reason === '') return { ok: false, error: '合并须给出理由' }
  if (typeof args?.answer !== 'string') return { ok: false, error: 'answer 必须是字符串' }
  const answer = args.answer.trim() === '' ? '知道了' : args.answer.trim()
  const now = ctx.now()

  return store.transact<MergeInboxResult>(() => {
    const records: RequestRecord[] = []
    for (const requestId of unique) {
      const record = store.read(requestId)
      if (!record) return { ok: false, error: `请示单 ${requestId} 不存在` }
      if (record.status !== 'pending') {
        return { ok: false, error: `请示 ${requestId} 已终结（${record.status}），不能合并答复` }
      }
      records.push(record)
    }

    const mergeId = generateId('merge', new Date(now))
    mergeStore.write({
      mergeId,
      requestIds: unique,
      reason,
      answer,
      createdAt: now,
      by: ctx.actorLabel ?? ctx.callerSlot,
      actorKind: 'boss',
    })
    for (const record of records) {
      store.write({
        ...record,
        status: 'answered',
        read: true,
        events: [
          ...record.events,
          { type: 'answer', at: now, answer, by: ctx.actorLabel ?? ctx.callerSlot, actorKind: 'boss' },
        ],
      })
    }
    return { ok: true, mergeId, requestIds: unique, status: 'answered' }
  })
}
