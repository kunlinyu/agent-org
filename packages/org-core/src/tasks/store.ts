// tasks/store：任务卡（tasks/<taskId>/task.md）、汇报（reports/<taskId>/<reportId>.md）、spec（tasks/<taskId>/spec.md）的落盘。
// 复用 shared：YAML frontmatter + 串行唯一写入者 + tmp→rename 原子写。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter, serializeFrontmatter, SerializedStore } from '../shared/index.js'
import type { ReportRecord, SpecRecord, TaskRecord } from './types.js'

export const TASKS_DIR = 'tasks'
export const REPORTS_DIR = 'reports'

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
  if (record.subdirs.length > 0) lines.push(`**涉及子目录**：${record.subdirs.join(', ')}`, '')
  if (record.dependencies.length > 0) lines.push(`**依赖任务**：${record.dependencies.join(', ')}`, '')
  if (record.assignees.length > 0) lines.push(`**当前执行者**：${record.assignees[record.assignees.length - 1]}`, '')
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

/** spec 正文。 */
function renderSpecBody(record: SpecRecord): string {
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

/** 任务卡落盘器。 */
export class TaskStore extends SerializedStore {
  read(taskId: string): TaskRecord | undefined {
    const file = this.filePath(taskId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<TaskRecord>(readFileSync(file, 'utf8'))
  }

  write(record: TaskRecord): void {
    this.writeAtomic(this.filePath(record.taskId), serializeFrontmatter(record, renderTaskBody(record)))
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
    this.writeAtomic(file, serializeFrontmatter(record, renderReportBody(record)))
  }
}

/** spec 落盘器（tasks/<taskId>/spec.md）。 */
export class SpecStore extends SerializedStore {
  read(taskId: string): SpecRecord | undefined {
    const file = this.filePath(taskId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<SpecRecord>(readFileSync(file, 'utf8'))
  }

  write(record: SpecRecord): void {
    this.writeAtomic(this.filePath(record.taskId), serializeFrontmatter(record, renderSpecBody(record)))
  }

  exists(taskId: string): boolean {
    return existsSync(this.filePath(taskId))
  }

  private filePath(taskId: string): string {
    return join(this.cwd, TASKS_DIR, taskId, 'spec.md')
  }
}
