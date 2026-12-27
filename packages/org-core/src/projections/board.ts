// projections/board：看板投影（Step 43）——只给「当前工作」的活跃明细 + 聚合数字。
// 读真相源：docs/requirements/*.md、tasks/*.md、tasks/*/spec.md、reports/*/*.md。
// 设计：done 的需求/任务明细不进入看板；只把 done 数量贡献给 milestone 进度和 doneCount。
import { buildTaskProjection } from './business.js'
import {
  scanReportCount,
  scanReportRecords,
  scanRequirementRecords,
  scanSpec,
  scanTaskRecords,
} from './scan.js'
import type { ScannedReport } from './scan.js'
import type { RequirementRecord } from '../requirements/types.js'
import type { SpecRecord, TaskRecord } from '../tasks/types.js'
import type {
  BoardProjection,
  BoardReport,
  BoardRequirement,
  BoardTask,
  MilestoneProjection,
  MilestoneStatus,
} from './types.js'

/** 「最近动态」默认取最近 10 份汇报。 */
export const RECENT_REPORT_LIMIT = 10

/** 看板需求：去掉 events 等历史字段，只留展示/展开所需字段。 */
export function buildBoardRequirement(record: RequirementRecord): BoardRequirement {
  return {
    reqId: record.reqId,
    title: record.title,
    description: record.description,
    priority: record.priority,
    ...(record.acceptanceCriteria !== undefined ? { acceptanceCriteria: record.acceptanceCriteria } : {}),
    status: record.status,
    creator: record.creator,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

/** 看板任务：在 TaskProjection 之上补展开详情所需的字段。 */
export function buildBoardTask(
  record: TaskRecord,
  spec: SpecRecord | undefined,
  reportCount: number,
): BoardTask {
  return {
    ...buildTaskProjection(record, spec?.status, reportCount),
    ...(record.reqId !== undefined ? { reqId: record.reqId } : {}),
    acceptanceCriteria: record.acceptanceCriteria ?? '',
    summary: record.summary ?? '',
    subdirs: record.subdirs ?? [],
    dependencies: record.dependencies ?? [],
    ...(spec && typeof spec.summary === 'string' ? { specSummary: spec.summary } : {}),
    ...(spec && typeof spec.reviewNote === 'string' ? { specReviewNote: spec.reviewNote } : {}),
  }
}

/** 看板汇报行：去掉 session id 等内部字段，补相对项目根的仓库路径。 */
export function buildBoardReport(record: ScannedReport): BoardReport {
  return {
    reportId: record.reportId,
    taskId: record.taskId,
    reporter: record.reporter,
    target: record.target,
    conclusion: record.conclusion,
    ...(record.status !== undefined ? { status: record.status } : {}),
    ...(record.blocking !== undefined ? { blocking: record.blocking } : {}),
    createdAt: record.createdAt,
    path: record.path,
  }
}

/**
 * 按任务卡的 milestone 聚合（含 done 任务，它们只贡献计数）。
 * status：全 done → done；全 todo → todo；其余 → doing。
 * percent = round(done / total * 100)；名字按自然序排（M1、M2、…、M10）。
 */
export function buildMilestones(
  tasks: Array<Pick<TaskRecord, 'milestone' | 'status'>>,
): MilestoneProjection[] {
  const acc = new Map<string, { name: string; total: number; done: number; started: boolean }>()
  for (const task of tasks) {
    const name = typeof task.milestone === 'string' ? task.milestone.trim() : ''
    if (!name) continue
    let item = acc.get(name)
    if (!item) {
      item = { name, total: 0, done: 0, started: false }
      acc.set(name, item)
    }
    item.total += 1
    if (task.status === 'done') item.done += 1
    else if (task.status !== 'todo') item.started = true
  }
  return [...acc.values()]
    .map((item) => {
      const status: MilestoneStatus =
        item.done === item.total ? 'done' : item.done > 0 || item.started ? 'doing' : 'todo'
      return {
        name: item.name,
        status,
        total: item.total,
        done: item.done,
        percent: Math.round((item.done / item.total) * 100),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** 计算看板投影（Step 43）：活跃明细 + milestone 聚合 + 最近汇报 + skipped。 */
export function computeBoard(cwd: string, reportLimit = RECENT_REPORT_LIMIT): BoardProjection {
  const requirementScan = scanRequirementRecords(cwd)
  const taskScan = scanTaskRecords(cwd)
  const reportScan = scanReportRecords(cwd)
  const skipped = new Set<string>([
    ...requirementScan.skipped,
    ...taskScan.skipped,
    ...reportScan.skipped,
  ])

  const requirements = requirementScan.records
    .filter((r) => r.status !== 'done')
    .map(buildBoardRequirement)
    .sort(
      (a, b) =>
        text(b.updatedAt).localeCompare(text(a.updatedAt)) || text(a.reqId).localeCompare(text(b.reqId)),
    )

  const tasks: BoardTask[] = []
  let doneTasks = 0
  for (const record of taskScan.records) {
    const spec = scanSpec(cwd, record.taskId)
    if (spec.skipped) skipped.add(spec.skipped)
    if (record.status === 'done') {
      doneTasks += 1
      continue
    }
    tasks.push(buildBoardTask(record, spec.spec, scanReportCount(cwd, record.taskId)))
  }
  tasks.sort(
    (a, b) =>
      text(b.updatedAt).localeCompare(text(a.updatedAt)) || text(a.taskId).localeCompare(text(b.taskId)),
  )

  const reports = reportScan.records
    .slice()
    .sort(
      (a, b) =>
        text(b.createdAt).localeCompare(text(a.createdAt)) || text(a.reportId).localeCompare(text(b.reportId)),
    )
    .slice(0, Math.max(0, reportLimit))
    .map(buildBoardReport)

  return {
    requirements,
    tasks,
    milestones: buildMilestones(taskScan.records),
    reports,
    doneCount: {
      requirements: requirementScan.records.filter((r) => r.status === 'done').length,
      tasks: doneTasks,
    },
    skipped: [...skipped],
  }
}
