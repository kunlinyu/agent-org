// todos/types：私有待办的领域类型（每决策者一份清单，open→done 逐条结清）。
// 事实存放：`org/todos/<slot>.md`；仅本人 + hr + hrd 可见。

export type TodoStatus = 'open' | 'done'

export interface TodoItem {
  /** 清单内唯一序号（1 起，逐条追加，不删除不重排）。 */
  id: string
  text: string
  status: TodoStatus
  createdAt: string
  doneAt?: string
}

export interface TodoListRecord {
  /** 槽位 id（= 决策者本人）。 */
  slot: string
  items: TodoItem[]
  updatedAt: string
}

/** org_todo 入参。 */
export interface TodoArgs {
  /** 目标槽位；默认 = 调用者本人槽位。 */
  slot?: string
  action: 'list' | 'add' | 'done'
  /** add：待办内容。 */
  text?: string
  /** done：待办 id。 */
  id?: string
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  slot?: string
  items?: TodoItem[]
  error?: string
}

/** 工具返回给模型的结构化值。 */
export interface ToolResult {
  ok: boolean
  slot?: string
  items?: TodoItem[]
  message: string
}
