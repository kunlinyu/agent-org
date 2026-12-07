// projections/business：业务态投影（orgBusiness），从 tasks/*.md + tasks/*/spec.md + reports/*/*.md 派生。
// 只读派生单据业务态（任务状态分布 + 单任务全貌）；「整体执行状态」（运行中/全面暂停/静默）留 Step 11 clock。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../shared/index.js'
import { REPORTS_DIR, TASKS_DIR } from '../tasks/index.js'
import type { SpecRecord, TaskRecord } from '../tasks/types.js'
import type { BusinessProjection, TaskProjection } from './types.js'

/** 扫描 tasks/*.md 得到任务卡原始记录（跳过无法解析的）。 */
export function scanTaskRecords(cwd: string): TaskRecord[] {
  const dir = join(cwd, TASKS_DIR)
  const records: TaskRecord[] = []
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.md')) continue
      try {
        records.push(parseFrontmatter<TaskRecord>(readFileSync(join(dir, name), 'utf8')))
      } catch {
        // 跳过无法解析的任务卡。
      }
    }
  } catch {
    // tasks 目录不存在。
  }
  return records
}

/** 读 tasks/<taskId>/spec.md 的 spec 记录（无则 undefined）。 */
function readSpec(cwd: string, taskId: string): SpecRecord | undefined {
  const file = join(cwd, TASKS_DIR, taskId, 'spec.md')
  if (!existsSync(file)) return undefined
  try {
    return parseFrontmatter<SpecRecord>(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** 数 reports/<taskId>/ 下的汇报文件数。 */
function countReports(cwd: string, taskId: string): number {
  const dir = join(cwd, REPORTS_DIR, taskId)
  try {
    return readdirSync(dir).filter((n) => n.endsWith('.md')).length
  } catch {
    return 0
  }
}

/** 计算业务态投影。 */
export function computeBusiness(cwd: string): BusinessProjection {
  const records = scanTaskRecords(cwd)
  const tasks: TaskProjection[] = records.map((r) => {
    const assignees = r.assignees ?? []
    const spec = readSpec(cwd, r.taskId)
    return {
      taskId: r.taskId,
      type: r.type,
      goal: r.goal,
      status: r.status,
      creator: r.creator,
      assignees,
      ...(assignees.length > 0 ? { currentAssignee: assignees[assignees.length - 1] } : {}),
      ...(r.priority !== undefined ? { priority: r.priority } : {}),
      ...(r.milestone !== undefined ? { milestone: r.milestone } : {}),
      ...(r.estimateMinutes !== undefined ? { estimateMinutes: r.estimateMinutes } : {}),
      ...(spec ? { specStatus: spec.status } : {}),
      reportCount: countReports(cwd, r.taskId),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }
  })
  const statusCounts: Record<string, number> = {}
  for (const t of tasks) statusCounts[t.status] = (statusCounts[t.status] ?? 0) + 1
  return { tasks, taskCount: tasks.length, statusCounts }
}
