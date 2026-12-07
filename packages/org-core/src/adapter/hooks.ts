// adapter/hooks：收口门禁与生命周期钩子（spec 门禁、命令门禁、注入时机）。
// 契约依赖：
//   - `tools/pre-execute`（waterfall，工具级拦截，V2）
//   - `fs/write-intent` / `fs/edit-intent`（waterfall，文件级拦截，V2 兜底）
//   - `agent/created`（serial，per-agent 初始化 = agent.inject 时机，V7）
//   - `tools` Service 的 `register` / `restrict` / `guard`（V7 工具白名单 + 门禁）
export interface HooksAdapter {
  onPreExecute(listener: (exec: unknown, next: () => Promise<unknown>) => Promise<unknown>): () => void
  onPostExecute(
    listener: (exec: unknown, result: unknown, next: () => Promise<unknown>) => Promise<unknown>,
  ): () => void
  onToolResult(listener: (exec: unknown, result: unknown) => void): () => void
  onFsWriteIntent(listener: (target: unknown, actor: unknown, next: () => unknown) => unknown): () => void
  onFsEditIntent(listener: (target: unknown, actor: unknown, next: () => unknown) => unknown): () => void
  onAgentCreated(listener: (payload: unknown) => void | Promise<void>): () => void
  registerTool(definition: unknown, options?: unknown): () => void
  restrictTools(filter: unknown): () => void
  guardTools(guard: (exec: unknown) => unknown): () => void
}

export function bindHooks(ctx: unknown): HooksAdapter {
  // 同 bindSubagent：事件总线 on 与 tools Service 边界用 any 透传，形状由 fixture 的 events.* 与 services.tools 锁定。
  const on = (ctx as { on?: unknown }).on as any
  const tools = (ctx as { tools?: unknown }).tools as any
  return {
    onPreExecute: (listener) => on('tools/pre-execute', listener),
    onPostExecute: (listener) => on('tools/post-execute', listener),
    onToolResult: (listener) => on('tools/result', listener),
    onFsWriteIntent: (listener) => on('fs/write-intent', listener),
    onFsEditIntent: (listener) => on('fs/edit-intent', listener),
    onAgentCreated: (listener) => on('agent/created', listener),
    registerTool: (definition, options) => tools.register(definition, options ?? {}),
    restrictTools: (filter) => tools.restrict(filter),
    guardTools: (guard) => tools.guard(guard),
  }
}
