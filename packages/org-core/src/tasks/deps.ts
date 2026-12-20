// tasks/deps：任务依赖校验（纯函数，可单测）。
// 拆分门禁（rd 声明依赖时）：防悬空 + 防循环。开工门禁（执行者 todo→doing 时）：依赖都 done。
import type { TaskStore } from './store.js'

/** 拆分门禁 1：防悬空 —— 返回 dependencies 里不存在的 taskId。 */
export function danglingDeps(store: TaskStore, dependencies: readonly string[]): string[] {
  return dependencies.filter((id) => store.read(id) === undefined)
}

/** 拆分门禁 2：防循环 —— dependencies 里的任务（沿依赖闭包）是否直接/间接依赖 taskId（会成环）。 */
export function wouldCycle(store: TaskStore, taskId: string, dependencies: readonly string[]): boolean {
  const visited = new Set<string>()
  const stack = [...dependencies]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (id === taskId) return true
    if (visited.has(id)) continue
    visited.add(id)
    const t = store.read(id)
    if (t) stack.push(...t.dependencies)
  }
  return false
}

/** 开工门禁：返回 dependencies 里尚未 done 的 taskId（含悬空/缺失，一并视为未满足）。 */
export function unmetDeps(store: TaskStore, dependencies: readonly string[]): string[] {
  return dependencies.filter((id) => {
    const t = store.read(id)
    return t === undefined || t.status !== 'done'
  })
}
