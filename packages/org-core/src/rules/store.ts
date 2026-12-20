// rules/store：规则卡片读写（rules/cards.md）+ 沉淀提案（org/rule-promotions.yml）。
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import { CARDS_FILE, resolveTeamRepo } from './index.js'
import type { RuleCard } from './types.js'

const PROMOTIONS_FILE = 'rule-promotions.yml'

/** 卡片行格式：`- rule-001（project，2026-12-20，来源：rd）：内容`。 */
const CARD_RE = /^- (rule-\d{3})（([a-z]+)，(\d{4}-\d{2}-\d{2})，来源：([^）]+)）：(.+)$/

/** 序列化一张卡片为一行。 */
export function cardLine(card: RuleCard): string {
  return `- ${card.id}（${card.scope}，${card.date}，来源：${card.source}）：${card.text}`
}

/** 解析一行卡片；非法行返回 undefined。 */
export function parseCard(line: string): RuleCard | undefined {
  const m = CARD_RE.exec(line.trim())
  if (!m) return undefined
  if (m[2] !== 'project' && m[2] !== 'team') return undefined
  return { id: m[1], scope: m[2], date: m[3], source: m[4], text: m[5] }
}

/** 读卡片文件全部卡片；文件缺失/读失败返回空数组（跳过无法解析的行）。 */
export function readCards(file: string): RuleCard[] {
  try {
    if (!existsSync(file)) return []
    const raw = readFileSync(file, 'utf8')
    return raw
      .split('\n')
      .map(parseCard)
      .filter((c): c is RuleCard => c !== undefined)
  } catch {
    return []
  }
}

/** 追加一张卡片到卡片文件。 */
export function writeCard(file: string, card: RuleCard): void {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, cardLine(card) + '\n', 'utf8')
}

/** 生成下一个编号（现有卡片最大编号 + 1）。 */
export function nextCardId(cards: readonly RuleCard[]): string {
  let max = 0
  for (const c of cards) {
    const n = Number.parseInt(c.id.slice('rule-'.length), 10)
    if (!Number.isNaN(n) && n > max) max = n
  }
  return `rule-${String(max + 1).padStart(3, '0')}`
}

/** 项目仓库卡片文件路径。 */
export function cardsFile(cwd: string): string {
  return join(cwd, 'rules', CARDS_FILE)
}

/** 团队规范仓库卡片文件路径。 */
export function teamCardsFile(cwd: string): string {
  return join(resolveTeamRepo(cwd), 'rules', CARDS_FILE)
}

/** 读沉淀提案清单（org/rule-promotions.yml 的 ruleIds）。 */
export function readPromotions(cwd: string): string[] {
  try {
    const file = join(cwd, 'org', PROMOTIONS_FILE)
    if (!existsSync(file)) return []
    const parsed = parse(readFileSync(file, 'utf8')) as { ruleIds?: unknown } | undefined
    if (Array.isArray(parsed?.ruleIds)) return parsed.ruleIds.filter((x): x is string => typeof x === 'string')
    return []
  } catch {
    return []
  }
}

/** 写沉淀提案清单。 */
export function writePromotions(cwd: string, ruleIds: string[]): void {
  const dir = join(cwd, 'org')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, PROMOTIONS_FILE), stringify({ ruleIds }), 'utf8')
}
