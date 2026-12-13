// requirements/store：需求单的落盘（项目 git `docs/requirements/<reqId>.md`）+ 串行唯一写入者。
import { join } from 'node:path'
import { FrontmatterStore } from '../shared/index.js'
import type { RequirementRecord } from './types.js'

/** 项目内需求目录。 */
export const REQUIREMENTS_DIR = 'docs/requirements'

/** 一个项目目录的需求单落盘器；read/write/exists 由 FrontmatterStore 提供。 */
export class RequirementStore extends FrontmatterStore<RequirementRecord> {
  protected idOf(record: RequirementRecord): string {
    return record.reqId
  }

  protected filePath(reqId: string): string {
    return join(this.cwd, REQUIREMENTS_DIR, `${reqId}.md`)
  }

  protected renderBody(record: RequirementRecord): string {
    const lines = [`# 需求 ${record.reqId}`, '', `**标题**：${record.title}`, '', `**优先级**：${record.priority}`, '']
    if (record.description) lines.push('**描述**：', '', record.description, '')
    if (record.acceptanceCriteria) lines.push('**验收标准**：', '', record.acceptanceCriteria, '')
    lines.push(`**状态**：${record.status}`, '')
    return lines.join('\n')
  }
}
