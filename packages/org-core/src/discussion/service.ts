// discussion/service：深谈 fork —— 拉起「顾问」agent（subagent_fork）。
// 顾问上下文 = 问题提出者（caller）的完整上下文（fork 继承）+ 项目需求 + 项目架构。
// 顾问只回填结论、不回填过程（COM-10），由 delivery='parent' 把 final answer 回填给问题提出者。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Adapters } from '../adapter/index.js'
import { generateId, requireString, type CallerContext } from '../shared/index.js'
import { loadLayout } from '../roster/loadLayout.js'
import { modelOptionsForRole } from '../roster/layout.js'
import type { ConsultArgs, ServiceResult } from './types.js'

/** 顾问 agent 名前缀（CON-3：小写字母/数字/连字符，不支持中文）。 */
const ADVISOR_PREFIX = 'advisor'

function readRequirements(cwd: string): string {
  const dir = join(cwd, 'docs', 'requirements')
  try {
    if (!existsSync(dir)) return ''
    const files = readdirSync(dir).filter((f) => f.endsWith('.md'))
    return files
      .map((f) => readFileSync(join(dir, f), 'utf8').trim())
      .filter((t) => t.length > 0)
      .join('\n\n')
  } catch {
    return ''
  }
}

function readArchitecture(cwd: string): string {
  try {
    const file = join(cwd, 'docs', 'architecture.md')
    if (!existsSync(file)) return ''
    return readFileSync(file, 'utf8').trim()
  } catch {
    return ''
  }
}

/** 组装顾问的初始 prompt：persona + 讨论主题 + 需求 + 架构（缺省片段跳过）。 */
export function buildAdvisorPrompt(cwd: string, topic: string): string {
  const requirements = readRequirements(cwd)
  const architecture = readArchitecture(cwd)
  const parts = [
    '你是「顾问」（advisor），agent-org 组织的深谈议事角色。',
    '你和老板进行多轮自然语言讨论：结合「项目需求」与「项目架构」分析「讨论主题」，先给分析，再按需追问。',
    '讨论充分时，主动用普通对话问老板「结束并总结结论，还是继续谈」；老板确认结束后，输出最终结论（final answer）。',
    '只有最终结论回填主对话；讨论过程留在本顾问会话。',
    `## 讨论主题\n${topic}`,
  ]
  if (requirements !== '') parts.push(`## 项目需求\n${requirements}`)
  if (architecture !== '') parts.push(`## 项目架构\n${architecture}`)
  return parts.join('\n\n')
}

/** org_consult：拉起顾问（深谈 fork，继承问题提出者上下文 + 需求/架构，结论回填给问题提出者）。 */
export async function consult(ctx: CallerContext, adapters: Adapters, args: ConsultArgs): Promise<ServiceResult> {
  const topic = requireString(args?.topic, 'topic')
  const name = generateId(ADVISOR_PREFIX, new Date(ctx.now())).toLowerCase()
  const prompt = buildAdvisorPrompt(ctx.cwd, topic)
  const loaded = loadLayout(ctx.cwd)
  const modelOptions = modelOptionsForRole(loaded.ok ? loaded.layout : undefined, 'discussion')
  const handle = await adapters.subagent.startActivation({
    prompt: [{ type: 'text', text: prompt }],
    label: 'advisor',
    name,
    agentPreset: 'org-agent',
    agentOptions: modelOptions,
    maxDepth: 3,
    parent: ctx.callerAgent,
    provider: 'fork', // fork：继承父（问题提出者）上下文。
    delivery: 'parent', // 结论（final answer）回填给问题提出者。
    signal: new AbortController().signal,
  })
  return { ok: true, advisorId: handle.childId, message: `已拉起顾问 ${name}（深谈 fork）` }
}
