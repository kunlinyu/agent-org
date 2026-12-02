// 共享最小结构化类型：org-core 不直接依赖 cordis 类型包，
// 运行时由宿主注入真实对象，此处只描述 adapter 需要的形状。

export type SessionId = string
export type MessageId = string

/** 一个 agent 的最小引用（运行时为 DSH 的 Agent）。 */
export interface AgentRef {
  readonly id: SessionId
}
