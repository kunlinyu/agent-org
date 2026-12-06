// requests/store：请示单的落盘（项目 git `org/requests/<id>.md`）+ 串行唯一写入者。
// 事实以文件为真相源，事件内嵌在 frontmatter 的 events 数组里，不额外建事件流、不做 git commit（见 Step 5 决策）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter, serializeFrontmatter, SerializedStore } from '../shared/index.js'
import type { RequestRecord } from './types.js'

/** 项目内请示目录。 */
export const REQUESTS_DIR = 'org/requests'

/** 渲染请示正文（给人看；真相在 frontmatter）。 */
function renderBody(record: RequestRecord): string {
  const lines: string[] = [
    `# 请示 ${record.requestId}`,
    '',
    `**结论**：${record.summary}`,
    '',
  ]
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

/** 一个项目目录的请示落盘器；读写事务串行化。 */
export class RequestStore extends SerializedStore {
  /** 底层同步读取（仅应在 transact 内调用）。 */
  read(requestId: string): RequestRecord | undefined {
    const file = this.filePath(requestId)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<RequestRecord>(readFileSync(file, 'utf8'))
  }

  /** 底层同步写入（仅应在 transact 内调用）。 */
  write(record: RequestRecord): void {
    this.writeAtomic(this.filePath(record.requestId), serializeFrontmatter(record, renderBody(record)))
  }

  exists(requestId: string): boolean {
    return existsSync(this.filePath(requestId))
  }

  private filePath(requestId: string): string {
    return join(this.cwd, REQUESTS_DIR, `${requestId}.md`)
  }
}
