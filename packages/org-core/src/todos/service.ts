// todos/service：私有待办的业务逻辑（校验 + 可见性权限 + open→done）。
// 不直接依赖 DSH 运行时；通过 TodoContext 注入调用者身份，便于单测 mock。
import { optionalString, requireString } from '../shared/index.js'
import type { AgentRef } from '../adapter/types.js'
import { TodoStore } from './store.js'
import type { ServiceResult, TodoArgs, TodoItem, TodoListRecord } from './types.js'

/** 工具调用上下文（由 tools.ts 从 DSH 运行时组装）。 */
export interface TodoContext {
  readonly cwd: string
  readonly callerId: string
  readonly callerIsRoot: boolean
  readonly callerSlot: string
  /** 调用者 live agent（通知 sendMessage 的 sender）。 */
  readonly callerAgent: AgentRef
  now(): string
}

/** 可读：本人 + hr + hrd。 */
function canRead(ctx: TodoContext, slot: string): boolean {
  return ctx.callerIsRoot || ctx.callerSlot === 'hr' || ctx.callerSlot === slot
}

/** 可写：本人 + root。 */
function canWrite(ctx: TodoContext, slot: string): boolean {
  return ctx.callerIsRoot || ctx.callerSlot === slot
}

/** org_todo：决策者维护自己的私有待办（list/add/done）。 */
export async function manageTodo(ctx: TodoContext, store: TodoStore, args: TodoArgs): Promise<ServiceResult> {
  const action = args?.action
  if (action !== 'list' && action !== 'add' && action !== 'done') {
    throw new Error('action 必须是 list | add | done')
  }
  const slot = optionalString(args?.slot, 'slot') ?? ctx.callerSlot

  return store.transact<ServiceResult>(() => {
    if (action === 'list') {
      if (!canRead(ctx, slot)) {
        return { ok: false, slot, error: `org_todo 仅本人、hr、hrd 可查看 ${slot} 的待办` }
      }
      return { ok: true, slot, items: store.read(slot)?.items ?? [] }
    }

    if (!canWrite(ctx, slot)) {
      return { ok: false, slot, error: `org_todo 仅本人或 root 可维护 ${slot} 的待办` }
    }

    if (action === 'add') {
      const text = requireString(args?.text, 'text')
      const now = ctx.now()
      const record = store.read(slot) ?? { slot, items: [], updatedAt: now }
      const item: TodoItem = { id: String(record.items.length + 1), text, status: 'open', createdAt: now }
      const updated: TodoListRecord = { slot, items: [...record.items, item], updatedAt: now }
      store.write(updated)
      return { ok: true, slot, items: updated.items }
    }

    // action === 'done'
    const id = requireString(args?.id, 'id')
    const record = store.read(slot)
    if (!record) return { ok: false, slot, error: `槽位 ${slot} 暂无待办清单` }
    const idx = record.items.findIndex((it) => it.id === id)
    if (idx < 0) return { ok: false, slot, error: `待办 ${id} 不存在` }
    if (record.items[idx].status === 'done') {
      return { ok: true, slot, items: record.items } // 幂等：重复 done 不重写。
    }
    const now = ctx.now()
    const items = record.items.map((it, i) => (i === idx ? { ...it, status: 'done' as const, doneAt: now } : it))
    const updated: TodoListRecord = { slot, items, updatedAt: now }
    store.write(updated)
    return { ok: true, slot, items: updated.items }
  })
}
