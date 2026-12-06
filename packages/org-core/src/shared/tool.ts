// shared/tool：手写 ToolDefinition 的公共辅助。
/** 工具执行上下文的最小形状（运行时为 DSH 的 ToolRunContext）。 */
export interface ToolExec {
  readonly agent?: { readonly id: string }
  readonly signal?: unknown
}

/** 把 canonical value 渲染成模型可见的 text block。 */
export function renderJson(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}
