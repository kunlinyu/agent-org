// projections/requests：收件箱投影（orgRequests），从 org/requests/*.md 派生。
// 真相源 = git 单据文件（frontmatter 内嵌 events），此处只读派生，不建第二份存储、不做缓存。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../shared/index.js'
import { REQUESTS_DIR } from '../requests/index.js'
import type { RequestRecord } from '../requests/types.js'
import type { InboxProjection, InboxRow } from './types.js'

/**
 * waiting 谓词：pending 且（blocking ‖ 不可逆 ‖ 花钱）。
 * 「花钱」当前无字段支撑，默认 false；cost 字段随 Step 11 成本一起加（此处留可扩展位）。
 */
function isWaiting(record: RequestRecord): boolean {
  const spendsMoney = false
  return record.blocking || !record.reversible || spendsMoney
}

/** 计算收件箱投影（now 可注入，便于测试 waitMs）。 */
export function computeRequests(cwd: string, now: Date | string = new Date()): InboxProjection {
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime()
  const dir = join(cwd, REQUESTS_DIR)
  const rows: InboxRow[] = []

  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.md')) continue
      try {
        const record = parseFrontmatter<RequestRecord>(readFileSync(join(dir, name), 'utf8'))
        const pending = record.status === 'pending'
        const createdAtMs = Date.parse(record.createdAt)
        const waitMs = Number.isFinite(createdAtMs) ? Math.max(0, nowMs - createdAtMs) : 0
        rows.push({
          requestId: record.requestId,
          originSlot: record.originSlot,
          summary: record.summary,
          status: record.status,
          ...(record.taskId !== undefined ? { taskId: record.taskId } : {}),
          options: record.options ?? [],
          ...(record.recommendation !== undefined ? { recommendation: record.recommendation } : {}),
          blocking: record.blocking,
          reversible: record.reversible,
          read: record.read,
          createdAt: record.createdAt,
          pending,
          waiting: pending && isWaiting(record),
          unread: record.read === false,
          waitMs,
        })
      } catch {
        // 跳过无法解析的请示单。
      }
    }
  } catch {
    // org/requests 目录不存在 → 空收件箱。
  }

  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const pendingRows = rows.filter((r) => r.pending)
  const waiting = pendingRows.filter((r) => r.waiting).length
  const unread = pendingRows.filter((r) => r.unread).length
  const oldestWaitMs = pendingRows.reduce<number | undefined>(
    (max, r) => (max === undefined || r.waitMs > max ? r.waitMs : max),
    undefined,
  )
  return {
    rows,
    total: rows.length,
    pending: pendingRows.length,
    waiting,
    unread,
    ...(oldestWaitMs !== undefined ? { oldestWaitMs } : {}),
  }
}
