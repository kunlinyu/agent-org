// tasks/store：任务卡（tasks/<taskId>/task.md）与汇报（reports/<taskId>/<reportId>.md）的落盘。
// 复用 Step 5 请示单模式：YAML frontmatter + 正文、串行唯一写入者、tmp→rename 原子写。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import type { ReportRecord, TaskRecord } from './types.js'

export const TASKS_DIR = 'tasks'
export const REPORTS_DIR = 'reports'

/** 生成可读有序的 id（本地时间，含毫秒防同秒碰撞）。 */
export function generateId(prefix: string, date: Date): string {
  const p = (n: number, w: number): string => String(n).padStart(w, '0')
  return [
    prefix, '-',
    p(date.getFullYear(), 4), p(date.getMonth() + 1, 2), p(date.getDate(), 2),
    'T', p(date.getHours(), 2), p(date.getMinutes(), 2), p(date.getSeconds(), 2), p(date.getMilliseconds(), 3),
  ].join('')
}

/** 任务卡正文（给人看；真相在 frontmatter）。 */
function renderTaskBody(record: TaskRecord): string {
  const lines = [
    `# 任务 ${record.taskId}`,
    '',
    `**目标**：${record.goal}`,
    '',
    `**验收标准**：${record.acceptanceCriteria}`,
    '',
  ]
  if (record.subdirs.length > 0) {
    lines.push(`**涉及子目录**：${record.subdirs.join(', ')}`, '')
  }
  if (record.dependencies.length > 0) {
    lines.push(`**依赖任务**：${record.dependencies.join(', ')}`, '')
  }
  if (record.assignees.length > 0) {
    lines.push(`**当前执行者**：${record.assignees[record.assignees.length - 1]}`, '')
  }
  lines.push(`**状态**：${record.status}`, '')
  return lines.join('\n')
}

/** 汇报正文。 */
function renderReportBody(record: ReportRecord): string {
  const lines = [
    `# 汇报 ${record.reportId}`,
    '',
    `**任务**：${record.taskId}`,
    '',
    `**结论**：${record.conclusion}`,
    '',
  ]
  if (record.status) lines.push(`**状态**：${record.status}`, '')
  if (record.blocking) lines.push(`**阻塞**：${record.blocking}`, '')
  return lines.join('\n')
}

function serialize(record: object, body: string): string {
  return `---\n${stringify(record, { lineWidth: 0 })}---\n\n${body}`
}

function parseFrontmatter(text: string): unknown {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) throw new Error('文件格式非法：缺少 YAML frontmatter')
  const raw = parse(m[1]) as unknown
  if (typeof raw !== 'object' || raw === null) throw new Error('frontmatter 不是对象')
  return raw
}

/** 串行队列：保证同一目录内的读写事务不交错（唯一写入者）。 */
abstract class SerializedStore {
  private queue: Promise<unknown> = Promise.resolve()
  constructor(protected readonly cwd: string) {}

  transact<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  protected writeAtomic(file: string, text: string): void {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, text, 'utf8')
    renameSync(tmp, file)
  }
}

/** 任务卡落盘器。 */
export class TaskStore extends SerializedStore {
  read(taskId: string): TaskRecord | undefined {
    const file = this.filePath(taskId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter(readFileSync(file, 'utf8')) as TaskRecord
  }

  write(record: TaskRecord): void {
    this.writeAtomic(this.filePath(record.taskId), serialize(record, renderTaskBody(record)))
  }

  exists(taskId: string): boolean {
    return existsSync(this.filePath(taskId))
  }

  private filePath(taskId: string): string {
    return join(this.cwd, TASKS_DIR, `${taskId}.md`)
  }
}

/** 汇报落盘器（append-only 事实流，只写不读）。 */
export class ReportStore extends SerializedStore {
  write(record: ReportRecord): void {
    const file = join(this.cwd, REPORTS_DIR, record.taskId, `${record.reportId}.md`)
    this.writeAtomic(file, serialize(record, renderReportBody(record)))
  }
}
