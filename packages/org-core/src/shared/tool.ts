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
