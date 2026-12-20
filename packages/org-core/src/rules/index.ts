// rules：规范（规则卡片）读取 + 注入文本组装。
// 真相源 = 团队规范仓库 + 项目仓库的 rules/ 目录，纯自然语言 markdown，原样读入、不做结构化解析。
// 合并序 = 团队规范仓库（权威基线）在前、项目仓库（项目覆盖）在后；文件缺失/读失败即跳过（best-effort）。
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { parse } from 'yaml'

/** 团队规范仓库在项目下的默认相对目录名（与 ops/store.ts 的 TEAM_REPO_REL 一致）。 */
const DEFAULT_TEAM_REPO_DIR = 'team-repo'

/** 规则来源目录：团队规范仓库（权威）+ 项目仓库（覆盖）。 */
export interface RuleDirs {
  readonly teamRepo: string
  readonly projectRepo: string
}

/** 规则切片文件名（每个目录一个，约定 index.md）。 */
export const PATH_RULE_FILE = 'index.md'

/** 规则卡片文件名（CNS-5：一行一条，带编号/作用域/日期/来源）。 */
export const CARDS_FILE = 'cards.md'

/**
 * 解析团队规范仓库的绝对路径：读 org/tools.yml 的 teamRepo（相对路径），缺失/解析失败回退 <cwd>/team-repo/。
 */
export function resolveTeamRepo(cwd: string): string {
  try {
    const toolsFile = join(cwd, 'org', 'tools.yml')
    if (existsSync(toolsFile)) {
      const parsed = parse(readFileSync(toolsFile, 'utf8')) as { teamRepo?: unknown } | undefined
      const rel = parsed?.teamRepo
      if (typeof rel === 'string' && rel.length > 0) {
        return resolve(cwd, rel)
      }
    }
  } catch {
    // 回退默认目录。
  }
  return join(cwd, DEFAULT_TEAM_REPO_DIR)
}

/** 构造规则来源目录（项目仓库 = 项目根）。 */
export function ruleDirs(cwd: string): RuleDirs {
  return { teamRepo: resolveTeamRepo(cwd), projectRepo: cwd }
}

/** 读一个规则文件，缺失/读失败返回 undefined（纯自然语言，原样读入）。 */
export function readRuleFile(file: string): string | undefined {
  try {
    if (!existsSync(file)) return undefined
    const text = readFileSync(file, 'utf8').trim()
    return text.length > 0 ? text : undefined
  } catch {
    return undefined
  }
}

/** 团队规范仓库 + 项目仓库的全局规则（global.md），按「团队在前、项目在后」拼接。 */
export function readGlobal(dirs: RuleDirs): string {
  const parts: string[] = []
  for (const base of [dirs.teamRepo, dirs.projectRepo]) {
    const text = readRuleFile(join(base, 'rules', 'global.md'))
    if (text !== undefined) parts.push(text)
    // 规则卡片一并注入（团队 + 项目），让「写卡片 → 生效」闭环（AC-4）。
    const cards = readRuleFile(join(base, 'rules', CARDS_FILE))
    if (cards !== undefined) parts.push(cards)
  }
  return parts.join('\n\n')
}

/** 团队规范仓库 + 项目仓库的某角色规则（roles/<role>.md）。 */
export function readRole(dirs: RuleDirs, role: string): string {
  const parts: string[] = []
  for (const base of [dirs.teamRepo, dirs.projectRepo]) {
    const text = readRuleFile(join(base, 'rules', 'roles', `${role}.md`))
    if (text !== undefined) parts.push(text)
  }
  return parts.join('\n\n')
}

/**
 * 路径切片：按 agent 相对项目根的路径，从根到叶逐层匹配 rules/paths/<层级>/index.md。
 * 每层同样按「团队在前、项目在后」合并；未命中该层即跳过。
 * @param relPath - agent cwd 相对项目根的路径（'' 表示项目根，仅匹配根级）。
 */
export function readPathSlices(dirs: RuleDirs, relPath: string): string {
  const segments = relPath === '' ? [] : relPath.split(/[\\/]/).filter(Boolean)
  const layers: string[] = ['']
  let acc = ''
  for (const seg of segments) {
    acc = acc === '' ? seg : join(acc, seg)
    layers.push(acc)
  }
  const parts: string[] = []
  for (const layer of layers) {
    for (const base of [dirs.teamRepo, dirs.projectRepo]) {
      const file = layer === ''
        ? join(base, 'rules', 'paths', PATH_RULE_FILE)
        : join(base, 'rules', 'paths', layer, PATH_RULE_FILE)
      const text = readRuleFile(file)
      if (text !== undefined) parts.push(text)
    }
  }
  return parts.join('\n\n')
}

/** 把多段规则文本组装成一段注入文本；空段跳过对应小节。 */
export function composePrompt(sections: {
  readonly identity: string
  readonly global?: string
  readonly role?: string
  readonly paths?: string
}): string {
  const out: string[] = [sections.identity]
  if (sections.global) out.push('## 全局规范\n' + sections.global)
  if (sections.role) out.push('## 角色职责\n' + sections.role)
  if (sections.paths) out.push('## 路径规范\n' + sections.paths)
  return out.join('\n\n')
}

/** 规范化相对路径：统一用平台分隔符，去掉首尾分隔符。 */
export function relativeProjectPath(cwd: string, agentCwd: string): string {
  const rel = agentCwd.startsWith(cwd)
    ? agentCwd.slice(cwd.length)
    : ''
  return rel.replace(/^[\\/]+|[\\/]+$/g, '').replace(/[\\/]+/g, sep)
}
