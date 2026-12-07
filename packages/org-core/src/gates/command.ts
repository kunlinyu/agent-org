// gates/command：命令门禁（全局危险命令）+ 流程门禁·执行者侧（合入纪律）。
// 纯判定函数；guard 绑定在 gates/index.ts。命令字符串匹配为启发式（无法看当前分支），属最小可靠集合。
interface Rule {
  readonly pattern: RegExp
  readonly reason: string
}

/** 全局无条件危险命令（所有 agent，含 rd/root）。 */
const DANGEROUS_RULES: readonly Rule[] = [
  {
    pattern: /\b(?:curl|wget)\b[^\n|;&]*\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b/i,
    reason: '禁止 curl|sh / wget|sh 之类管道直执行（供应链风险）：请先下载、检查内容、再执行',
  },
  { pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, reason: '禁止在命令中提交私钥（PRIVATE KEY）' },
  { pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}/, reason: '禁止在命令中提交 GitHub token' },
  { pattern: /\bsk-[A-Za-z0-9]{20,}/, reason: '禁止在命令中提交 API 密钥' },
  { pattern: /\bAKIA[0-9A-Z]{16}/, reason: '禁止在命令中提交 AWS 访问密钥' },
]

/** 合入纪律（仅执行者；rd/root 合入走评审流程，不受此限）。 */
const MERGE_DISCIPLINE_RULES: readonly Rule[] = [
  {
    pattern: /\bgit\s+push\b[^\n]*(?:--force-with-lease|--force|-f\b)/i,
    reason: '禁止强推（--force）：会覆盖历史。请推 feature/<taskId> 特性分支，由 rd 评审合入',
  },
  {
    pattern: /\bgit\s+push\b[^\n]*\b(?:main|master)\b/i,
    reason: '执行者禁止直接 push 主干：请推特性分支，由 rd 评审合入（并删除分支）',
  },
  { pattern: /\bgit\s+merge\b[^\n]*\b(?:main|master)\b/i, reason: '执行者禁止合并主干：合入由 rd 评审执行' },
  { pattern: /\bgit\s+checkout\b[^\n]*\b(?:main|master)\b/i, reason: '执行者禁止切到主干直接操作' },
  { pattern: /\bgit\s+rebase\b[^\n]*-i\b/i, reason: '禁止交互式 rebase（改写历史）' },
  { pattern: /\bgit\s+commit\b[^\n]*--amend/i, reason: '禁止 commit --amend（改写历史）' },
  { pattern: /\bgit\s+reset\b[^\n]*--hard/i, reason: '禁止 reset --hard（丢弃提交）' },
  { pattern: /\bgit\s+filter-branch\b/i, reason: '禁止 filter-branch（改写历史）' },
]

function firstMatch(command: string, rules: readonly Rule[]): string | undefined {
  for (const r of rules) {
    if (r.pattern.test(command)) return r.reason
  }
  return undefined
}

/** 全局危险命令判定（所有 agent 生效）。 */
export function decideDangerousCommand(command: string): string | undefined {
  return firstMatch(command, DANGEROUS_RULES)
}

/** 合入纪律判定（仅执行者生效）。 */
export function decideMergeDiscipline(command: string): string | undefined {
  return firstMatch(command, MERGE_DISCIPLINE_RULES)
}
