// shared/tool：手写 ToolDefinition 的公共辅助。
/** 工具执行上下文的最小形状（运行时为 DSH 的 ToolRunContext）。 */
export interface ToolExec {
  readonly agent?: { readonly id: string }
  readonly signal?: unknown
}

/** 手写 ToolDefinition 的最小形状（满足 tools.register 的运行时校验）。 */
export interface LocalToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: unknown
  readonly output: {
    readonly schema: unknown
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: ToolExec): Promise<unknown>
}

/** 把 canonical value 渲染成模型可见的 text block。 */
export function renderJson(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

/** 按 cwd 缓存单例：各 tools.ts 用它共享同一目录的 store（从而共享串行队列）。 */
export function makeStoreCache<T>(factory: (cwd: string) => T): (cwd: string) => T {
  const cache = new Map<string, T>()
  return (cwd) => {
    let value = cache.get(cwd)
    if (value === undefined) {
      value = factory(cwd)
      cache.set(cwd, value)
    }
    return value
  }
}

/**
 * 错误通道统一：service 层用 {ok:false,error} 表达业务/权限拒绝（不抛），
 * 工具层在这里统一转成抛错，让模型看到 error 文案；
 * 输入形状校验（requireString 等）则直接抛错（fail-fast），两种约定各司其职。
 */
export function requireOk(r: { ok: boolean; error?: string }): void {
  if (!r.ok) throw new Error(r.error ?? '请求失败')
}

/** 生成手写工具的 output.schema：公共 ok/message/required 由本函数提供，额外字段由 extra 注入。 */
export function outputSchema(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: { ok: { type: 'boolean' }, message: { type: 'string' }, ...extra },
    required: ['ok', 'message'],
  }
}
