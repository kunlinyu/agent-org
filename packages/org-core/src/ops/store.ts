// ops/store：编制草案（org/roster-proposed.yml）+ layout.yml 写回 + bootstrap 生成。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { DEFAULT_LAYOUT, type Layout } from '../roster/index.js'
import type { RosterProposal } from './types.js'

export const PROPOSAL_FILE = 'roster-proposed.yml'

function parseYaml<T>(file: string): T | undefined {
  if (!existsSync(file)) return undefined
  const raw = parse(readFileSync(file, 'utf8')) as unknown
  return raw as T
}

/** 读 org/layout.yml（缺失返回 undefined）。 */
export function readLayout(cwd: string): Layout | undefined {
  return parseYaml<Layout>(join(cwd, 'org', 'layout.yml'))
}

/** 写 org/layout.yml。 */
export function writeLayout(cwd: string, layout: Layout): void {
  const dir = join(cwd, 'org')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'layout.yml'), stringify(layout, { lineWidth: 0 }), 'utf8')
}

/** 读 org/roster-proposed.yml。 */
export function readProposal(cwd: string): RosterProposal | undefined {
  return parseYaml<RosterProposal>(join(cwd, 'org', PROPOSAL_FILE))
}

/** 写 org/roster-proposed.yml。 */
export function writeProposal(cwd: string, proposal: RosterProposal): void {
  const dir = join(cwd, 'org')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, PROPOSAL_FILE), stringify(proposal, { lineWidth: 0 }), 'utf8')
}

/** 团队规范仓库在项目下的相对路径（写入 org/tools.yml）。 */
export const TEAM_REPO_REL = './team-repo'

/** org_bootstrap：写 layout.yml（不覆盖已有）+ 目录骨架 + org/tools.yml。 */
export function bootstrapProject(cwd: string): void {
  // layout.yml：已存在不覆盖（clone 场景团队已有编制）。
  if (!existsSync(join(cwd, 'org', 'layout.yml'))) {
    writeLayout(cwd, DEFAULT_LAYOUT)
  }
  for (const dir of [
    'org/requests',
    'org/todos',
    'tasks',
    'reports',
    'docs/requirements',
    'rules/roles',
    'rules/paths',
  ]) {
    mkdirSync(join(cwd, dir), { recursive: true })
  }
  writeToolsConfig(cwd, TEAM_REPO_REL)
}

/** 写 org/tools.yml（记录团队规范仓库相对路径，跨机 git pull 可迁移）。 */
function writeToolsConfig(cwd: string, teamRepo: string): void {
  const dir = join(cwd, 'org')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'tools.yml'), `# 组织工具配置（org_bootstrap 写入）\n${stringify({ teamRepo })}\n`, 'utf8')
}

/** 判断是否已初始化（有 org/layout.yml）。 */
export function isBootstrapped(cwd: string): boolean {
  return existsSync(join(cwd, 'org', 'layout.yml'))
}
