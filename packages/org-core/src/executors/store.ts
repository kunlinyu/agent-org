// executors/store：spec 落盘（tasks/<taskId>/spec.md）+ 串行唯一写入者。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import type { SpecRecord } from './types.js'

/** 生成实例名 / 报告 id（本地时间，毫秒防碰撞）。 */
export function generateId(prefix: string, date: Date): string {
  const p = (n: number, w: number): string => String(n).padStart(w, '0')
  return [
    prefix, '-',
    p(date.getFullYear(), 4), p(date.getMonth() + 1, 2), p(date.getDate(), 2),
    'T', p(date.getHours(), 2), p(date.getMinutes(), 2), p(date.getSeconds(), 2), p(date.getMilliseconds(), 3),
  ].join('')
}

function renderBody(record: SpecRecord): string {
  const lines = [
    `# Spec ${record.taskId}`,
    '',
    `**设计说明**：${record.summary}`,
    '',
    `**状态**：${record.status}`,
    '',
  ]
  if (record.reviewer) {
    lines.push(`**审批**：${record.reviewer} ${record.status === 'approved' ? '已批准' : '已驳回'}`, '')
    if (record.reviewNote) lines.push(`**审批记录**：${record.reviewNote}`, '')
  }
  return lines.join('\n')
}

function serialize(record: SpecRecord): string {
  return `---\n${stringify(record, { lineWidth: 0 })}---\n\n${renderBody(record)}`
}

function parseFrontmatter(text: string): unknown {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) throw new Error('文件格式非法：缺少 YAML frontmatter')
  const raw = parse(m[1]) as unknown
  if (typeof raw !== 'object' || raw === null) throw new Error('frontmatter 不是对象')
  return raw
}

/** spec 落盘器（读改写走同一条串行队列）。 */
export class SpecStore {
  private queue: Promise<unknown> = Promise.resolve()
  constructor(private readonly cwd: string) {}

  transact<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  read(taskId: string): SpecRecord | undefined {
    const file = this.filePath(taskId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter(readFileSync(file, 'utf8')) as SpecRecord
  }

  write(record: SpecRecord): void {
    const file = this.filePath(record.taskId)
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, serialize(record), 'utf8')
    renameSync(tmp, file)
  }

  exists(taskId: string): boolean {
    return existsSync(this.filePath(taskId))
  }

  private filePath(taskId: string): string {
    return join(this.cwd, 'tasks', taskId, 'spec.md')
  }
}
