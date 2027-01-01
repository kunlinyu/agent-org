// projections/requests：收件箱投影（orgRequests），从 org/requests/*.md 派生。
// 分层：scan 层（scanRequestRecords，IO）+ 纯派生层（isWaiting / buildInboxRow / buildRequests）。
import { scanRequestRecords } from './scan.js'
import type { RequestEvent, RequestRecord } from '../requests/types.js'
import type { InboxDetail, InboxProjection, InboxRow } from './types.js'

/** 收件箱保留的最近已终结记录数。 */
export const INBOX_RECENT_CLOSED_LIMIT = 10

/** 事件去重键：按固定字段顺序序列化（与文件里键的书写顺序无关），同一事件多次派生键一致。 */
function eventKey(event: RequestEvent): string {
  return JSON.stringify([
    event.type,
    event.at,
    event.originSessionId ?? null,
    event.originSlot ?? null,
    event.answer ?? null,
    event.by ?? null,
    event.reason ?? null,
  ])
}

/**
 * 归一化事件时间线（纯函数，幂等）：按稳定键去重（重复事件只保留首次出现），
 * 再按 at 升序稳定排序（同 at 保原序）。同一输入重复调用结果逐字段一致。
 */
export function normalizeEvents(events: readonly RequestEvent[]): RequestEvent[] {
  const seen = new Set<string>()
  const unique: RequestEvent[] = []
  for (const event of events) {
    const key = eventKey(event)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(event)
  }
  return unique
    .map((event, index) => ({ event, index }))
    .sort((a, b) => a.event.at.localeCompare(b.event.at) || a.index - b.index)
    .map((entry) => entry.event)
}

/**
 * waiting 谓词（导出，供 Step 11 加 cost 字段时扩展 + 单测）。
 * pending 且（blocking ‖ 不可逆 ‖ 花钱）；「花钱」当前无字段支撑，默认 false。
 */
export function isWaiting(record: RequestRecord): boolean {
  const spendsMoney = typeof record.cost === 'number' && record.cost > 0
  return record.blocking || !record.reversible || spendsMoney
}

/** 单行派生（纯函数）。unread 只对 pending 有意义：终态单据（answered/canceled）不存在「未读」概念。 */
export function buildInboxRow(record: RequestRecord, nowMs: number): InboxRow {
  const pending = record.status === 'pending'
  const createdAtMs = Date.parse(record.createdAt)
  const waitMs = Number.isFinite(createdAtMs) ? Math.max(0, nowMs - createdAtMs) : 0
  return {
    requestId: record.requestId,
    originSlot: record.originSlot,
    originSessionId: record.originSessionId,
    responsibleSlot: record.responsibleSlot ?? record.originSlot,
    summary: record.summary,
    ...(record.detail !== undefined ? { detail: record.detail } : {}),
    form: record.form ?? 'simple',
    status: record.status,
    ...(record.taskId !== undefined ? { taskId: record.taskId } : {}),
    options: record.options ?? [],
    ...(record.recommendation !== undefined ? { recommendation: record.recommendation } : {}),
    blocking: record.blocking,
    reversible: record.reversible,
    ...(record.cost !== undefined ? { cost: record.cost } : {}),
    read: record.read,
    createdAt: record.createdAt,
    pending,
    waiting: pending && isWaiting(record),
    unread: pending && record.read === false,
    waitMs,
    events: normalizeEvents(record.events ?? []),
  }
}

/** 聚合派生（纯函数）：排序 + 计数 + 最久等待。排序同刻按 requestId 兜底，不依赖目录遍历顺序。 */
export function buildRequests(rows: InboxRow[], skipped: string[] = []): InboxProjection {
  const sorted = [...rows].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.requestId.localeCompare(b.requestId),
  )
  const pendingRows = sorted.filter((r) => r.pending)
  const waiting = pendingRows.filter((r) => r.waiting).length
  const unread = pendingRows.filter((r) => r.unread).length
  const oldestWaitMs = pendingRows.reduce<number | undefined>(
    (max, r) => (max === undefined || r.waitMs > max ? r.waitMs : max),
    undefined,
  )
  const recentClosed = sorted
    .filter((r) => !r.pending)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.requestId.localeCompare(a.requestId))
    .slice(0, INBOX_RECENT_CLOSED_LIMIT)
  return {
    rows: sorted,
    total: sorted.length,
    pending: pendingRows.length,
    waiting,
    unread,
    recentClosed,
    skipped,
    ...(oldestWaitMs !== undefined ? { oldestWaitMs } : {}),
  }
}

/** 计算收件箱投影（now 可注入，便于测试 waitMs）。 */
export function computeRequests(cwd: string, now: Date | string = new Date()): InboxProjection {
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime()
  const { records, skipped } = scanRequestRecords(cwd)
  return buildRequests(
    records.map((r) => buildInboxRow(r, nowMs)),
    skipped,
  )
}

/** 从收件箱投影里取一条请示的详情（线程 + 正文 + 时间线）。 */
export function buildInboxDetail(inbox: InboxProjection, requestId: string): InboxDetail | undefined {
  const request = inbox.rows.find((r) => r.requestId === requestId)
  if (!request) return undefined
  const visible = new Set<string>([
    ...inbox.rows.filter((r) => r.pending).map((r) => r.requestId),
    ...inbox.recentClosed.map((r) => r.requestId),
  ])
  const thread = inbox.rows
    .filter((r) => r.originSlot === request.originSlot && visible.has(r.requestId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.requestId.localeCompare(b.requestId))
  const answerEvent = [...request.events].reverse().find((e) => e.type === 'answer')
  const cancelEvent = [...request.events].reverse().find((e) => e.type === 'cancel')
  return {
    request,
    thread,
    ...(answerEvent?.answer !== undefined ? { answer: answerEvent.answer } : {}),
    ...(cancelEvent?.reason !== undefined ? { cancelReason: cancelEvent.reason } : {}),
  }
}

/** 计算收件箱详情投影（now 可注入）。 */
export function computeInboxDetail(
  cwd: string,
  requestId: string,
  now: Date | string = new Date(),
): InboxDetail | undefined {
  return buildInboxDetail(computeRequests(cwd, now), requestId)
}
