// requests/store：请示单的落盘（项目 git `org/requests/<id>.md`）+ 串行唯一写入者。
// 事实以文件为真相源，事件内嵌在 frontmatter 的 events 数组里，不额外建事件流、不做 git commit（见 Step 5 决策）。
import { join } from 'node:path'
import { FrontmatterStore } from '../shared/index.js'
import type { RequestRecord } from './types.js'

/** 项目内请示目录。 */
export const REQUESTS_DIR = 'org/requests'

/** 一个项目目录的请示落盘器；read/write/exists 由 FrontmatterStore 提供。 */
export class RequestStore extends FrontmatterStore<RequestRecord> {
  protected idOf(record: RequestRecord): string {
    return record.requestId
  }

  protected filePath(requestId: string): string {
    return join(this.cwd, REQUESTS_DIR, `${requestId}.md`)
  }

  protected renderBody(record: RequestRecord): string {
    const lines: string[] = [`# 请示 ${record.requestId}`, '', `**结论**：${record.summary}`, '']
    if (record.detail) {
      lines.push('**完整正文**：', '', record.detail, '')
    }
    if (record.options.length > 0) {
      lines.push('**选项**：')
      record.options.forEach((o, i) => lines.push(`${i + 1}. ${o}`))
      lines.push('')
    }
    if (record.recommendation) {
      lines.push(`**建议**：${record.recommendation}`)
      lines.push('')
    }
    lines.push(`**可逆性**：${record.reversible ? '可逆' : '不可逆'}`)
    lines.push(`**是否阻塞**：${record.blocking ? '阻塞' : '不阻塞'}`)
    lines.push('')
    return lines.join('\n')
  }
}
