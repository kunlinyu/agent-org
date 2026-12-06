// tasks 模块汇总：任务卡 + 汇报 + spec（assign/update/report + 落盘 + 权限）。
export { TaskStore, ReportStore, SpecStore, TASKS_DIR, REPORTS_DIR } from './store.js'
export { assignTask, updateTask, reportParent } from './service.js'
export type { TaskContext } from './service.js'
export { registerTaskTools } from './tools.js'
export type {
  TaskType,
  TaskStatus,
  TaskEvent,
  TaskRecord,
  AssignTaskArgs,
  UpdateTaskArgs,
  ReportArgs,
  ReportRecord,
  SpecStatus,
  SpecEvent,
  SpecRecord,
  ServiceResult,
  ToolResult,
} from './types.js'
