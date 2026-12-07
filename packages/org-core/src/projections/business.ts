// projections/business：业务态投影（orgBusiness），从 tasks/*.md + tasks/*/spec.md + reports/*/*.md 派生。
// 分层：scan 层（scanTaskRecords / scanSpec / scanReportCount，IO）+ 纯派生层（buildTaskProjection）。
// 只派生单据业务态；「整体执行状态」（运行中/全面暂停/静默）留 Step 11 clock。
import { scanReportCount, scanSpec, scanTaskRecords } from './scan.js'
import type { SpecStatus, TaskRecord } from '../tasks/types.js'
import type { BusinessProjection, TaskProjection } from './types.js'

/** 单任务全貌派生（纯函数）。 */
export function buildTaskProjection(
  record: TaskRecord,
  specStatus: SpecStatus | undefined,
  reportCount: number,
): TaskProjection {
  const assignees = record.assignees ?? []
  return {
    taskId: record.taskId,
    type: record.type,
    goal: record.goal,
    status: record.status,
    creator: record.creator,
    assignees,
    ...(assignees.length > 0 ? { currentAssignee: assignees[assignees.length - 1] } : {}),
    ...(record.priority !== undefined ? { priority: record.priority } : {}),
    ...(record.milestone !== undefined ? { milestone: record.milestone } : {}),
    ...(record.estimateMinutes !== undefined ? { estimateMinutes: record.estimateMinutes } : {}),
    ...(specStatus !== undefined ? { specStatus } : {}),
    reportCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

/** 计算业务态投影。 */
export function computeBusiness(cwd: string): BusinessProjection {
  const { records, skipped: taskSkipped } = scanTaskRecords(cwd)
  const skipped = [...taskSkipped]
  const tasks: TaskProjection[] = records.map((r) => {
    const spec = scanSpec(cwd, r.taskId)
    if (spec.skipped) skipped.push(spec.skipped)
    return buildTaskProjection(r, spec.spec?.status, scanReportCount(cwd, r.taskId))
  })
  const statusCounts: Record<string, number> = {}
  for (const t of tasks) statusCounts[t.status] = (statusCounts[t.status] ?? 0) + 1
  return { tasks, taskCount: tasks.length, statusCounts, skipped }
}
