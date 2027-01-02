// stage/service：阶段状态（AO-002）——由 PM 起草阶段提案、老板通过 org_request_user 确认后 apply；
// apply 时校验并写 org/stage.yml，然后给 activeRoles 逐个发「阶段启动」消息（只叫醒这些角色）。
import type { Adapters } from '../adapter/index.js'
import type { AgentRef } from '../adapter/types.js'
import { requireString, type CallerContext } from '../shared/index.js'
import { loadLayout } from '../roster/loadLayout.js'
import type { Layout } from '../roster/layout.js'
import { RequestStore } from '../requests/store.js'
import { readStage, writeStage } from './store.js'
import { STAGE_KINDS, type ApplyStageArgs, type StageDeliverable, type StageKind, type StageRecord } from './types.js'

export interface StageApplyResult {
  ok: boolean
  error?: string
  message?: string
  unchanged?: boolean
  notified?: string[]
  missing?: string[]
  stage?: StageRecord
}

/** bootstrap 后自动发给 PM 的初始任务：起草第一份阶段提案（AO-002）。 */
export const INITIAL_STAGE_PROMPT =
  '【项目初始化】请项目经理（pm）起草第一份阶段提案。默认需求分析分三层：整体需求 → 模块拆分需求 → 详细需求。' +
  '第一个阶段是整体需求（stageKind: overall-requirements，只激活 pm/prd，不含 arch），交付物是 docs/prd.md 的整体需求；' +
  '先通过 org_request_user 请老板确认，再用 org_apply_stage（confirmedBy = 该请示 id）apply。' +
  '整体需求阶段完成后再提 architecture-module-split 阶段：arch 才能开始需求无关架构（构建 / 工具链 / 依赖等，依据整体需求与已给约束），与模块拆分并行；之后是 detailed-requirements。' +
  '不要等任务卡；active 角色收到阶段启动消息后按自己的交付物主动推进（缺信息用 org_request_user）。'

function stringArray(value: unknown, field: string, requireOne: boolean): string[] {
  if (!Array.isArray(value) || value.some((x) => typeof x !== 'string' || x.trim() === '')) {
    throw new Error(`${field} 必须是非空字符串数组`)
  }
  const out = value.map((x) => (x as string).trim())
  if (requireOne && out.length === 0) throw new Error(`${field} 至少 1 项`)
  return out
}

function normalizeDeliverables(value: unknown): StageDeliverable[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('deliverables 至少 1 项')
  return value.map((raw, i) => {
    if (typeof raw !== 'object' || raw === null) throw new Error(`deliverables[${i}] 必须是对象`)
    const d = raw as Record<string, unknown>
    const role = requireString(d.role, `deliverables[${i}].role`)
    const output = requireString(d.output, `deliverables[${i}].output`)
    if (d.target !== undefined && (typeof d.target !== 'string' || d.target.trim() === '')) {
      throw new Error(`deliverables[${i}].target 必须是非空字符串`)
    }
    if (d.doneWhen !== undefined && (typeof d.doneWhen !== 'string' || d.doneWhen.trim() === '')) {
      throw new Error(`deliverables[${i}].doneWhen 必须是非空字符串`)
    }
    return {
      role,
      output,
      ...(d.target !== undefined ? { target: (d.target as string).trim() } : {}),
      ...(d.doneWhen !== undefined ? { doneWhen: (d.doneWhen as string).trim() } : {}),
    }
  })
}

function parseStageKind(value: unknown): StageKind {
  if (typeof value === 'string' && (STAGE_KINDS as readonly string[]).includes(value)) {
    return value as StageKind
  }
  throw new Error(`stageKind 必须是 ${STAGE_KINDS.join(' / ')} 之一`)
}

/** 校验阶段记录与当前编制（不访问磁盘）。返回错误列表（空 = 合法）。 */
export function validateStage(record: StageRecord, layout: Layout): string[] {
  const errors: string[] = []
  if (record.stageKind !== undefined && !STAGE_KINDS.includes(record.stageKind)) {
    errors.push(`stageKind 非法: "${String(record.stageKind)}"`)
  }
  if (!/^[a-z][a-z0-9-]*$/.test(record.stageId)) errors.push(`stageId 非法: "${record.stageId}"`)
  if (!record.name?.trim()) errors.push('name 不能为空')
  if (!record.goal?.trim()) errors.push('goal 不能为空')
  const known = new Set(layout.slots.map((s) => s.id))
  if (!known.has(record.owner)) errors.push(`owner "${record.owner}" 不是当前编制里的槽位`)
  if (!Array.isArray(record.activeRoles) || record.activeRoles.length === 0) {
    errors.push('activeRoles 至少 1 个角色')
  } else if (new Set(record.activeRoles).size !== record.activeRoles.length) {
    errors.push('activeRoles 不能重复')
  } else {
    for (const role of record.activeRoles) {
      if (!known.has(role)) errors.push(`activeRoles 含未知槽位 "${role}"`)
    }
    if (record.owner && !record.activeRoles.includes(record.owner)) {
      errors.push('owner 必须在 activeRoles 中')
    }
  }
  if (!Array.isArray(record.deliverables) || record.deliverables.length === 0) {
    errors.push('deliverables 至少 1 项')
  } else {
    const covered = new Set<string>()
    const active = new Set(record.activeRoles ?? [])
    for (let i = 0; i < record.deliverables.length; i += 1) {
      const d = record.deliverables[i]
      if (typeof d.role !== 'string' || d.role === '') errors.push(`deliverables[${i}] 缺 role`)
      else if (!active.has(d.role)) errors.push(`deliverables[${i}] 的 role "${d.role}" 不是 active 角色`)
      else covered.add(d.role)
      if (typeof d.output !== 'string' || d.output.trim() === '') errors.push(`deliverables[${i}] 缺 output`)
    }
    for (const role of record.activeRoles ?? []) {
      if (!covered.has(role)) errors.push(`active 角色 "${role}" 没有对应的交付物`)
    }
  }
  if (!Array.isArray(record.exitCriteria) || record.exitCriteria.length === 0) errors.push('exitCriteria 至少 1 项')
  else if (record.exitCriteria.some((s) => typeof s !== 'string' || s.trim() === '')) errors.push('exitCriteria 必须是非空字符串')
  if (!record.confirmedBy?.trim()) errors.push('confirmedBy 必填（老板确认该阶段的 org_request_user 请示 id）')
  return errors
}

function comparable(record: StageRecord): string {
  const { appliedAt: _appliedAt, appliedBy: _appliedBy, overallRequirementsConfirmed: _confirmed, ...rest } = record
  return JSON.stringify(rest)
}

/** 给一个 active 角色生成阶段启动消息。 */
export function buildStageKickoff(record: StageRecord, role: string): string {
  const mine = record.deliverables.filter((d) => d.role === role)
  const lines = [
    `【阶段启动】${record.name}（${record.stageId}）`,
    `阶段目标：${record.goal}`,
    `阶段 owner：${record.owner}；本阶段 active 角色：${record.activeRoles.join('、')}`,
    '本阶段你的交付物：',
    ...mine.map((d, i) => `${i + 1}. ${d.output}`
      + (d.target ? ` → ${d.target}` : '')
      + (d.doneWhen ? `（完成标准：${d.doneWhen}）` : '')),
    `阶段退出条件：${record.exitCriteria.join('；')}`,
    '信息不明确 → 责任角色本人 org_request_user（先分 simple / complex）；不要等任务卡。',
    '阶段状态与交付物见 org_status.stage。',
  ]
  return lines.join('\n')
}

function sessionOfRole(rows: readonly { id: string; path?: string; label?: string }[], role: string): string | undefined {
  const hit = rows.find((d) => {
    const last = typeof d.path === 'string' ? d.path.split('/').pop() : undefined
    return last === role || d.label === role
  })
  return hit?.id
}

/**
 * 应用阶段：校验 → （确认请示必须 answered）→ 写 org/stage.yml → 给 active 角色发阶段启动消息。
 * 只允许 pm 或 root 调用。相同内容重复 apply 不重发消息。
 */
export async function applyStage(
  ctx: CallerContext,
  adapters: Adapters,
  args: ApplyStageArgs,
): Promise<StageApplyResult> {
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'pm') {
    return { ok: false, error: 'org_apply_stage 仅限项目经理（pm）或 root 调用' }
  }
  const loaded = loadLayout(ctx.cwd)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const stageKind = parseStageKind(args?.stageKind)
  const previous = readStage(ctx.cwd)
  // AO-010–012：整体需求阶段完成（被下一阶段越过）之后，才允许 arch 开始架构设计。
  const overallDone = previous?.overallRequirementsConfirmed === true || previous?.stageKind === 'overall-requirements'

  const record: StageRecord = {
    version: 1,
    stageKind,
    stageId: requireString(args?.stageId, 'stageId'),
    name: requireString(args?.name, 'name'),
    goal: requireString(args?.goal, 'goal'),
    owner: requireString(args?.owner, 'owner'),
    activeRoles: stringArray(args?.activeRoles, 'activeRoles', true),
    deliverables: normalizeDeliverables(args?.deliverables),
    exitCriteria: stringArray(args?.exitCriteria, 'exitCriteria', true),
    ...(args?.milestones !== undefined ? { milestones: stringArray(args.milestones, 'milestones', false) } : {}),
    confirmedBy: requireString(args?.confirmedBy, 'confirmedBy'),
    appliedAt: ctx.now(),
    appliedBy: ctx.callerSlot,
  }

  const errors = validateStage(record, loaded.layout)
  const archInvolved = record.activeRoles.includes('arch') || record.deliverables.some((d) => d.role === 'arch')
  if (stageKind === 'overall-requirements' && archInvolved) {
    errors.push('overall-requirements 阶段不能包含 arch（整体需求确认后才能开始架构设计）')
  }
  if (archInvolved && !overallDone) {
    errors.push('架构设计（含需求无关架构）必须在整体需求阶段完成后才能开始：请先 apply stageKind="overall-requirements" 的阶段')
  }
  if (stageKind === 'architecture-module-split'
    && !(record.activeRoles.includes('arch') && record.deliverables.some((d) => d.role === 'arch'))) {
    errors.push('architecture-module-split 阶段必须激活 arch 并给 arch 至少一项交付物')
  }
  if (errors.length > 0) return { ok: false, error: `阶段校验失败: ${errors.join('; ')}` }

  const request = new RequestStore(ctx.cwd).read(record.confirmedBy)
  if (!request) return { ok: false, error: `确认请示 ${record.confirmedBy} 不存在（先由 PM 用 org_request_user 确认阶段）` }
  if (request.status !== 'answered') {
    return { ok: false, error: `确认请示 ${record.confirmedBy} 尚未答复/已取消（status=${request.status}），不能 apply 阶段` }
  }
  const answerEvent = [...request.events].reverse().find((e) => e.type === 'answer')
  if (answerEvent?.actorKind !== 'boss') {
    return {
      ok: false,
      error: `确认请示 ${record.confirmedBy} 没有老板本人经收件箱的答复（旧格式 / agent 代答不算），不能 apply 阶段`,
    }
  }

  if (previous !== undefined && comparable(previous) === comparable(record)) {
    return { ok: true, unchanged: true, message: '阶段未变化，未重发通知', notified: [], missing: [], stage: previous }
  }
  const finalRecord: StageRecord = overallDone ? { ...record, overallRequirementsConfirmed: true } : record

  writeStage(ctx.cwd, finalRecord)

  const root = adapters.subagent.rootOf(ctx.callerAgent) as AgentRef
  let rows: Array<{ id: string; path?: string; label?: string }> = []
  try {
    rows = (await adapters.subagent.listDescendants(root.id)) as Array<{ id: string; path?: string; label?: string }>
  } catch {
    rows = []
  }
  const notified: string[] = []
  const missing: string[] = []
  for (const role of finalRecord.activeRoles) {
    const targetId = sessionOfRole(rows, role)
    if (!targetId) {
      missing.push(role)
      continue
    }
    try {
      await adapters.subagent.sendMessage(
        root,
        targetId,
        [{ type: 'text', text: buildStageKickoff(finalRecord, role) }],
        { signal: new AbortController().signal },
      )
      notified.push(role)
    } catch {
      missing.push(role)
    }
  }

  const tail = missing.length > 0 ? `；未送达 active 角色：${missing.join('、')}` : ''
  return {
    ok: true,
    message: `阶段已应用：${finalRecord.name}（${finalRecord.stageId}），已通知 ${notified.length} 个 active 角色${tail}`,
    unchanged: false,
    notified,
    missing,
    stage: finalRecord,
  }
}
