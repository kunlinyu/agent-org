// rules/types：规则卡片 + 工具入参 + 结果类型。

export type RuleScope = 'project' | 'team'

/** 一条规则卡片（CNS-5：一行一条，带编号/作用域/日期/来源）。 */
export interface RuleCard {
  readonly id: string
  readonly scope: RuleScope
  readonly date: string
  readonly source: string
  readonly text: string
}

/** org_add_rule 入参。 */
export interface AddRuleArgs {
  text: string
  scope?: string
}

/** org_promote_rule 入参（apply=false 提案、apply=true 放行）。 */
export interface PromoteRuleArgs {
  ruleId?: string
  apply?: boolean
}

/** service 层统一结果。 */
export interface ServiceResult {
  ok: boolean
  ruleId?: string
  message?: string
  error?: string
}
