// executors/types：执行者生命周期的领域类型（spec 类型已归 tasks/types.ts）。
// 事实存放：spec `tasks/<taskId>/spec.md`；执行者槽位状态只记任务卡 assignees（不建独立文件，Step 7 决策）。

/** org_spawn_executor 入参（不绑任务，执行者自行认领）。 */
export interface SpawnExecutorArgs {
  /** 可选实例名；默认 exec-<时间戳>。 */
  name?: string
  /** 上提档位（flash / pro / max）；默认 flash。上提仅可上调（§10.1）。 */
  model?: string
  /** 上提推理强度（off / low / high / max）；默认取 layout.models.exec，缺省 high。仅可上调（MOD-2）。 */
  reasoningEffort?: string
}

/** org_release_executor 入参（从任务 assignees 找执行者 session id）。 */
export interface ReleaseExecutorArgs {
  taskId: string
}

/** org_submit_spec 入参（提交时隐含认领任务）。 */
export interface SubmitSpecArgs {
  taskId: string
  summary: string
}

/** org_review_spec 入参。 */
export interface ReviewSpecArgs {
  taskId: string
  approve: boolean
  note?: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  taskId?: string
  executorId?: string
  executorName?: string
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  taskId?: string
  executorId?: string
  message: string
}
