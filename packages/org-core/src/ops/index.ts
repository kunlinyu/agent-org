// ops 模块汇总：编制 + 观测 + 控制 + 初始化。
export {
  readLayout,
  writeLayout,
  readProposal,
  writeProposal,
  bootstrapProject,
  isBootstrapped,
  PROPOSAL_FILE,
} from './store.js'
export { bootstrap, startRoster, proposeRoster, status, costReport, pause, resume } from './service.js'
export type { OpsContext } from './service.js'
export { registerOpsTools } from './tools.js'
export type {
  BootstrapArgs,
  ProposeRosterArgs,
  RosterProposal,
  StatusArgs,
  CostReportArgs,
  PauseArgs,
  ResumeArgs,
  StartRosterArgs,
  ServiceResult,
  ToolResult,
} from './types.js'
