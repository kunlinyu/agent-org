// requests 模块汇总：请示协议（单据落盘 + 状态机 + org_* 工具）。
export { RequestStore, REQUESTS_DIR, generateRequestId, serializeRequest, parseRequest } from './store.js'
export { requestUser, answerRequest, cancelRequest, toToolResult } from './service.js'
export type { RequestContext } from './service.js'
export { registerRequestTools } from './tools.js'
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
