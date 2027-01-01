// requests 模块汇总：请示协议（单据落盘 + 状态机 + org_* 工具）。
export { RequestStore, REQUESTS_DIR } from './store.js'
export { requestUser, answerRequest, cancelRequest, toToolResult } from './service.js'
export type { RequestContext } from './service.js'
export { registerRequestTools } from './tools.js'
export { InboxMergeStore, INBOX_MERGES_DIR, mergeInboxRequests } from './inbox-merge.js'
export type { InboxMergeRecord, MergeInboxArgs, MergeInboxResult } from './inbox-merge.js'
export { wakeOriginSession, formatWakeMessage, resolveResponsibleSessionId } from './wake.js'
export type { WakeOriginInput } from './wake.js'
export type {
  RequestStatus,
  RequestEvent,
  RequestRecord,
  RequestUserArgs,
  AnswerArgs,
  CancelArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
