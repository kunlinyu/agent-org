// shared/effects：写操作后的副作用（git commit 审计链 + send_message 通知「需要知道的一方」）。
// Step 13：单据写文件后收口 git add + commit（补真相源审计链），并按 §6.1 通知列 send_message 唤醒相关方。
// 两者都是 best-effort：写文件已成功，副作用失败不阻断主流程。
import { execFileSync } from 'node:child_process'
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { resolveMemberId } from '../adapter/subagent.js'

/** 通知目标：老板（root）/ 槽位（按名字解析 session）/ 直接 session id。 */
export type NotifyTarget =
  | { readonly kind: 'root' }
  | { readonly kind: 'slot'; readonly slot: string }
  | { readonly kind: 'session'; readonly id: string }

/** git add -A + commit；非 git 仓库 / 无变更 / git 不可用则静默。 */
export function commitWorktree(cwd: string, message: string): void {
  try {
    execFileSync('git', ['add', '-A'], { cwd, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', message], { cwd, stdio: 'ignore' })
  } catch {
    // 静默：非 git 仓库 / 无变更 / git 不可用。
  }
}

/** 解析调用者所在树的树根（通知的 sender 与名字解析基准）。 */
export function rootOfCaller(adapters: Adapters, caller: AgentRef): AgentRef {
  return adapters.subagent.rootOf(caller)
}

/** 向「需要知道的一方」发一条文本消息；失败静默。 */
export async function sendNotification(
  adapters: Adapters,
  sender: AgentRef,
  target: NotifyTarget,
  message: string,
): Promise<void> {
  try {
    const signal = new AbortController().signal
    const id =
      target.kind === 'root'
        ? sender.id
        : target.kind === 'slot'
          ? // 用 listDescendants 解析槽位（覆盖 resume 场景）；缺失时回退 resolveName。
            ((await resolveMemberId(adapters.subagent, sender, target.slot)) ??
              (await adapters.subagent.resolveName(sender, target.slot, signal)))
          : target.id
    await adapters.subagent.sendMessage(sender, id, [{ type: 'text', text: message }], { signal })
  } catch {
    // 通知失败不阻断主流程。
  }
}

/** 写操作后的统一副作用描述。 */
export interface WriteEffects {
  /** git commit 文案；省略则不 commit。 */
  readonly commit?: string
  /** 通知目标 + 文案；省略则不通知。 */
  readonly notify?: { readonly target: NotifyTarget; readonly message: string }
}

/** 写操作成功后统一收口副作用：git commit（可选）+ send_message 通知（可选）。 */
export async function applyWriteEffects(
  adapters: Adapters,
  caller: AgentRef,
  cwd: string,
  effects: WriteEffects,
): Promise<void> {
  if (effects.commit !== undefined) commitWorktree(cwd, effects.commit)
  if (effects.notify !== undefined) {
    await sendNotification(adapters, rootOfCaller(adapters, caller), effects.notify.target, effects.notify.message)
  }
}
