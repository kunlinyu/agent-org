// requests/wake：回答回流后唤醒发起 agent（org_answer 落盘成功后的 best-effort 副作用）。
// 通道：DSH subagents 服务 host 侧 sendMessage(sender, targetId, content, options)。
// 契约（0.3.0-rc.4 app.asar 声明）：running 目标下一步收到；idle 目标由此开启新 turn；冷目标在树根下恢复。
// 注：subagents.prompt 是 @Remote 的浏览器/网关侧接口（需调用方 mint 的 requestId、浏览器 zone 与目标会话访问检查），
// host 插件不经它投递；文档里「subagents/prompt 唤醒发起 agent」在 host 侧的落地就是本文件的 sendMessage。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'

/** 唤醒投递入参。 */
export interface WakeOriginInput {
  /** 发送者：活的树根 agent（root）。sendMessage 要求同树成员的 exact live Agent。 */
  readonly sender: AgentRef
  /** 发起请示的会话 id；回答后由它继续运行。 */
  readonly originSessionId: string
  readonly requestId: string
  /** 请示的一句话结论（唤醒文案引用）。 */
  readonly summary: string
  /** 老板的答复文本（空回答已归一化为「知道了」）。 */
  readonly answer: string
}

/** 唤醒文案（纯函数）：引用请示与答复，同一输入重复生成结果一致。 */
export function formatWakeMessage(input: Omit<WakeOriginInput, 'sender' | 'originSessionId'>): string {
  return `你的请示「${input.summary}」（${input.requestId}）已被答复：${input.answer}`
}

/**
 * 向 originSessionId 投递答复文本并唤醒发起 agent。
 * best-effort：投递失败返回 false，不抛出（答复已落盘，不被唤醒副作用回滚）。
 */
export async function wakeOriginSession(adapters: Adapters, input: WakeOriginInput): Promise<boolean> {
  if (typeof input.originSessionId !== 'string' || input.originSessionId.length === 0) return false
  try {
    const signal = new AbortController().signal
    await adapters.subagent.sendMessage(
      input.sender,
      input.originSessionId,
      [{ type: 'text', text: formatWakeMessage(input) }],
      { signal },
    )
    return true
  } catch {
    return false
  }
}
