// requirements/store：需求单的落盘（项目 git `docs/requirements/<reqId>.md`）+ 串行唯一写入者。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter, serializeFrontmatter, SerializedStore } from '../shared/index.js'
import type { RequirementRecord } from './types.js'

/** 项目内需求目录。 */
export const REQUIREMENTS_DIR = 'docs/requirements'

/** 渲染需求正文（给人看；真相在 frontmatter）。 */
function renderBody(record: RequirementRecord): string {
  const lines = [`# 需求 ${record.reqId}`, '', `**标题**：${record.title}`, '', `**优先级**：${record.priority}`, '']
  if (record.description) lines.push('**描述**：', '', record.description, '')
  if (record.acceptanceCriteria) lines.push('**验收标准**：', '', record.acceptanceCriteria, '')
  lines.push(`**状态**：${record.status}`, '')
  return lines.join('\n')
}

/** 一个项目目录的需求单落盘器；读写事务串行化。 */
export class RequirementStore extends SerializedStore {
  read(reqId: string): RequirementRecord | undefined {
    const file = this.filePath(reqId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<RequirementRecord>(readFileSync(file, 'utf8'))
  }

  write(record: RequirementRecord): void {
    this.writeAtomic(this.filePath(record.reqId), serializeFrontmatter(record, renderBody(record)))
  }

  exists(reqId: string): boolean {
    return existsSync(this.filePath(reqId))
  }

  private filePath(reqId: string): string {
    return join(this.cwd, REQUIREMENTS_DIR, `${reqId}.md`)
  }
}
