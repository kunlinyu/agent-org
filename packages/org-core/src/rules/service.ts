// rules/service：规则卡片写入 + 沉淀放行（纯逻辑，可单测）。
import { requireString } from '../shared/index.js'
import { cardsFile, nextCardId, readCards, readPromotions, teamCardsFile, writeCard, writePromotions } from './store.js'
import type { AddRuleArgs, PromoteRuleArgs, RuleCard, ServiceResult } from './types.js'

/** 可写规则卡片的角色（研发总监 / 规范检察员 / root）。 */
const RULE_WRITERS = new Set(['rd', 'compliance'])

/** 规则服务上下文（tools 层 bindCallerContext 组装）。 */
export interface RuleContext {
  readonly cwd: string
  readonly callerIsRoot: boolean
  readonly callerSlot: string
  readonly now: () => string
}

/** org_add_rule：rd / compliance / root 把一条规则写成卡片（rules/cards.md）。 */
export function addRule(ctx: RuleContext, args: AddRuleArgs): ServiceResult {
  if (!ctx.callerIsRoot && !RULE_WRITERS.has(ctx.callerSlot)) {
    return { ok: false, error: 'org_add_rule 仅限研发总监（rd）/ 规范检察员（compliance）/ root' }
  }
  const text = typeof args?.text === 'string' ? args.text.trim() : ''
  if (text.length === 0) return { ok: false, error: 'text 必须是非空字符串' }
  const scope = args?.scope === 'team' ? 'team' : 'project'
  const file = cardsFile(ctx.cwd)
  const card: RuleCard = {
    id: nextCardId(readCards(file)),
    scope,
    date: ctx.now().slice(0, 10),
    source: ctx.callerSlot,
    text,
  }
  writeCard(file, card)
  return { ok: true, ruleId: card.id, message: `已写规则卡片 ${card.id}（${scope}）` }
}

/** org_promote_rule：rd 提案（apply=false）→ root 放行（apply=true）→ 复制到团队规范仓库。 */
export function promoteRule(ctx: RuleContext, args: PromoteRuleArgs): ServiceResult {
  // 放行阶段：root 把提案清单里的卡片复制到团队规范仓库（幂等：已存在跳过）。
  if (args?.apply === true) {
    if (!ctx.callerIsRoot) return { ok: false, error: 'org_promote_rule 放行仅限 root' }
    const ids = readPromotions(ctx.cwd)
    if (ids.length === 0) return { ok: false, error: '无待沉淀的规则卡片（请先 rd 提案）' }
    const projectCards = readCards(cardsFile(ctx.cwd))
    const teamFile = teamCardsFile(ctx.cwd)
    const teamIds = new Set(readCards(teamFile).map((c) => c.id))
    const promoted: string[] = []
    for (const id of ids) {
      const card = projectCards.find((c) => c.id === id)
      if (!card || teamIds.has(id)) continue
      writeCard(teamFile, { ...card, scope: 'team' })
      teamIds.add(id)
      promoted.push(id)
    }
    writePromotions(ctx.cwd, [])
    return { ok: true, message: `已沉淀 ${promoted.length} 条卡片到团队规范仓库（${promoted.join(', ')}）` }
  }

  // 提案阶段：rd / root 把一张项目卡片加入沉淀清单。
  if (!ctx.callerIsRoot && ctx.callerSlot !== 'rd') {
    return { ok: false, error: 'org_promote_rule 提案仅限研发总监（rd）/ root' }
  }
  const ruleId = requireString(args?.ruleId, 'ruleId')
  const projectCards = readCards(cardsFile(ctx.cwd))
  if (!projectCards.some((c) => c.id === ruleId)) {
    return { ok: false, ruleId, error: `规则卡片 ${ruleId} 不存在于项目仓库` }
  }
  const existing = readPromotions(ctx.cwd)
  const next = existing.includes(ruleId) ? existing : [...existing, ruleId]
  writePromotions(ctx.cwd, next)
  return { ok: true, ruleId, message: `已把 ${ruleId} 加入沉淀提案（待 root 放行）` }
}
