// cost/groups：成本分组投影（Step 49）—— 纯函数，按 agent / 模型 / 任务聚合 token 用量与参考成本。
// 口径（PRD §5.2 + stage13 原型）：全量聚合，三种维度都与总用量/总成本守恒。
import { estimateTokenCost, tokenTotal, type AgentTokenUsage, type PricesConfig } from './pricing.js'
import type { TaskRecord } from '../tasks/types.js'
import type { CostGroupRow } from '../projections/types.js'

/** byTask 中无法关联到任何任务卡的用量归入的桶名。 */
export const UNASSIGNED_TASK_KEY = '未归类'

const UNKNOWN_AGENT_KEY = '未知'
const UNKNOWN_MODEL_KEY = '未知模型'

interface Bucket {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  totalTokens: number
  rawCost: number
}

function emptyBucket(): Bucket {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0, rawCost: 0 }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function addToBucket(bucket: Bucket, usage: AgentTokenUsage, cost: number, total: number): void {
  bucket.inputTokens += usage.inputTokens
  bucket.outputTokens += usage.outputTokens
  bucket.cacheReadTokens += usage.cacheReadTokens
  bucket.cacheWriteTokens += usage.cacheWriteTokens
  bucket.totalTokens += total
  bucket.rawCost += cost
}

function toRow(key: string, bucket: Bucket): CostGroupRow {
  return {
    key,
    label: key,
    inputTokens: bucket.inputTokens,
    outputTokens: bucket.outputTokens,
    cacheReadTokens: bucket.cacheReadTokens,
    cacheWriteTokens: bucket.cacheWriteTokens,
    totalTokens: bucket.totalTokens,
    tokenCost: round2(bucket.rawCost),
  }
}

/** 行排序：totalTokens 降序，同量按 key 字典序升序（确定性输出）。 */
function sortedRows(map: Map<string, Bucket>): CostGroupRow[] {
  return [...map.entries()]
    .map(([key, bucket]) => toRow(key, bucket))
    .sort((a, b) => b.totalTokens - a.totalTokens || a.key.localeCompare(b.key))
}

function assigneesOf(record: TaskRecord): string[] {
  return (record.assignees ?? []).filter((a): a is string => typeof a === 'string' && a.length > 0)
}

function currentAssigneeOf(record: TaskRecord): string | undefined {
  const list = assigneesOf(record)
  return list.length > 0 ? list[list.length - 1] : undefined
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** 同优先级多条任务：updatedAt 最新者优先，再按 taskId 字典序（保证稳定）。 */
function pickLatest(records: TaskRecord[]): TaskRecord | undefined {
  return records
    .slice()
    .sort(
      (a, b) =>
        text(b.updatedAt).localeCompare(text(a.updatedAt)) || text(a.taskId).localeCompare(text(b.taskId)),
    )[0]
}

/**
 * 为一条 usage 找归属任务卡（byTask 用）。
 * 优先级：assignees 末位（当前执行者）命中 sessionId → 任一 assignee 命中 sessionId
 *        → 末位命中 slotId → 任一 assignee 命中 slotId；都未命中返回 undefined（归「未归类」）。
 */
export function resolveTaskForUsage(
  records: readonly TaskRecord[],
  usage: AgentTokenUsage,
): TaskRecord | undefined {
  const sessionId = usage.sessionId
  const slotId = usage.slotId
  if (sessionId.length > 0) {
    const current = records.filter((r) => currentAssigneeOf(r) === sessionId)
    if (current.length > 0) return pickLatest(current)
    const any = records.filter((r) => assigneesOf(r).includes(sessionId))
    if (any.length > 0) return pickLatest(any)
  }
  if (slotId.length > 0) {
    const current = records.filter((r) => currentAssigneeOf(r) === slotId)
    if (current.length > 0) return pickLatest(current)
    const any = records.filter((r) => assigneesOf(r).includes(slotId))
    if (any.length > 0) return pickLatest(any)
  }
  return undefined
}

/** buildCostGroups 的返回：三种分组视图（agent / model / task）。 */
export interface CostGroupBuild {
  agent: CostGroupRow[]
  model: CostGroupRow[]
  task: CostGroupRow[]
}

/**
 * 构建成本分组（纯函数）：同一 records / usages / prices 多次调用结果逐字段一致。
 * - agent：按 usage.slotId 聚合（空则回退 sessionId）；带该 agent 的模型名；sum = 全量。
 * - model：按 usage.model 聚合；sum = 全量。
 * - task：按 usage 归属任务卡聚合；未归属归「未归类」；sum = 全量。
 * - tokenCost 用与 org_cost_report 相同的 estimateTokenCost 估算，行成本舍入到分。
 */
export function buildCostGroups(
  records: readonly TaskRecord[],
  usages: readonly AgentTokenUsage[],
  prices: PricesConfig | undefined,
): CostGroupBuild {
  const agent = new Map<string, Bucket>()
  const model = new Map<string, Bucket>()
  const task = new Map<string, Bucket>()
  const agentModels = new Map<string, Set<string>>()

  const add = (map: Map<string, Bucket>, key: string, usage: AgentTokenUsage, cost: number, total: number): void => {
    let bucket = map.get(key)
    if (bucket === undefined) {
      bucket = emptyBucket()
      map.set(key, bucket)
    }
    addToBucket(bucket, usage, cost, total)
  }

  for (const usage of usages) {
    const total = tokenTotal(usage)
    const cost = estimateTokenCost(usage, prices)
    const agentKey = usage.slotId.length > 0 ? usage.slotId : usage.sessionId.length > 0 ? usage.sessionId : UNKNOWN_AGENT_KEY
    add(agent, agentKey, usage, cost, total)
    let models = agentModels.get(agentKey)
    if (models === undefined) {
      models = new Set<string>()
      agentModels.set(agentKey, models)
    }
    models.add(usage.model.length > 0 ? usage.model : UNKNOWN_MODEL_KEY)
    add(model, usage.model.length > 0 ? usage.model : UNKNOWN_MODEL_KEY, usage, cost, total)

    const matched = resolveTaskForUsage(records, usage)
    add(task, matched?.taskId ?? UNASSIGNED_TASK_KEY, usage, cost, total)
  }

  return {
    agent: sortedRows(agent).map((row) => {
      const models = agentModels.get(row.key)
      const modelText = models === undefined ? '' : [...models].sort().join(', ')
      return modelText.length > 0 ? { ...row, model: modelText } : row
    }),
    model: sortedRows(model),
    task: sortedRows(task),
  }
}
