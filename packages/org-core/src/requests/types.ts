// requests/types：请示协议的领域类型（状态机、单据、工具入参、结果）。
// 事实存放于项目 git `org/requests/<requestId>.md`（YAML frontmatter + 正文），
// 事件（request/answer/cancel）内嵌在文件 events 数组里，作为审计与幂等依据。

/** 请示单状态机：pending → answered | canceled（两者都是终态）。 */
export type RequestStatus = 'pending' | 'answered' | 'canceled'

/** 请示形式（AO-009）：simple=直接选择题；complex=建议先深谈的复杂沟通。缺省按 simple。 */
export type RequestForm = 'simple' | 'complex'

/** 操作者类别：boss = 老板本人经收件箱；agent = 任何 agent（不得答复/关闭请示）。 */
export type RequestActorKind = 'boss' | 'agent'

/** 一条内嵌事件（对应实现方案 §6.1 的 org/request、org/answer、org/cancel）。 */
export interface RequestEvent {
  readonly type: 'request' | 'answer' | 'cancel'
  /** ISO 时间戳。 */
  readonly at: string
  /** request：发起者会话 id。 */
  readonly originSessionId?: string
  /** request：发起者槽位 id（root 为 hrd）。 */
  readonly originSlot?: string
  /** answer：老板的回答内容。 */
  readonly answer?: string
  /** answer / cancel：操作者槽位 id。 */
  readonly by?: string
  /** answer / cancel：操作者类别；只有 'boss' 才是老板本人经收件箱的操作。 */
  readonly actorKind?: RequestActorKind
  /** cancel：取消原因。 */
  readonly reason?: string
}

/** 请示单（frontmatter 的结构化事实 + 状态）。 */
export interface RequestRecord {
  requestId: string
  originSessionId: string
  originSlot: string
  /** 关联任务 id，Step 6 引入任务后才会有值。 */
  taskId?: string
  summary: string
  /** 请示的完整背景 / 方案 / 取舍（AO-004）；summary 只留一句话。 */
  detail?: string
  /** 责任角色槽位（AO-005）：代发时与 originSlot 不同，答复唤醒它；缺省 = originSlot。 */
  responsibleSlot?: string
  /** 请示形式（AO-009）：simple / complex；缺省按 simple。 */
  form?: RequestForm
  options: string[]
  recommendation?: string
  reversible: boolean
  blocking: boolean
  /** 预计花费金额（正数 = 花钱）；参与 waiting 谓词（§6.2）。 */
  cost?: number
  createdAt: string
  status: RequestStatus
  /** 老板是否已读（§6.2 unread = read === false）。 */
  read: boolean
  events: RequestEvent[]
}

/** org_request_user 入参。 */
export interface RequestUserArgs {
  /** 一句话结论（必填，见 COM-11/COM-12：一条只问一个问题）。 */
  summary: string
  /** 完整背景 / 方案 / 取舍（强烈建议；收件箱详情显示全文）。 */
  detail?: string
  /** 责任角色槽位（代发时指定）；缺省 = 调用者自己的槽位。 */
  responsibleSlot?: string
  /** 请示形式：simple（直接选择题）或 complex（复杂沟通，建议先深谈）；缺省 simple。 */
  form?: RequestForm
  /** 供老板选择的选项（可空）。 */
  options?: string[]
  /** 建议（可空）。 */
  recommendation?: string
  /** 是否可逆；默认 true。 */
  reversible?: boolean
  /** 是否阻塞；默认 false（仅作投影标记，不真正阻塞 agent）。 */
  blocking?: boolean
  /** 预计花费金额（非负数字，正数表示花钱）；参与 waiting 谓词。 */
  cost?: number
}

/** 老板答复入参（仅收件箱面板内部使用；不再暴露为 agent 工具）。 */
export interface AnswerArgs {
  requestId: string
  answer: string
}

/** 老板关闭请示入参（仅收件箱面板内部使用；不再暴露为 agent 工具）。 */
export interface CancelArgs {
  requestId: string
  reason?: string
}

/** service 层统一结果；ok=false 时 error 描述被拦截原因，幂等场景用 already 标注。 */
export interface ServiceResult {
  ok: boolean
  requestId?: string
  status?: RequestStatus
  /** 幂等命中：'answered' | 'canceled'（重复操作不重写事件）。 */
  already?: 'answered' | 'canceled'
  error?: string
}

/** 工具返回给模型的结构化值（output.schema）。 */
export interface ToolResult {
  requestId: string
  status: RequestStatus
  message: string
  alreadyAnswered?: boolean
  alreadyCanceled?: boolean
}
