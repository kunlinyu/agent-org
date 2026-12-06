// requests/store：请示单的落盘（项目 git `org/requests/<id>.md`）+ 串行唯一写入者。
// 事实以文件为真相源，事件内嵌在 frontmatter 的 events 数组里，不额外建事件流、不做 git commit（见 Step 5 决策）。
// 串行：所有「读→改→写」事务走同一条 Promise 链，保证单进程内唯一写入者，避免多 agent 并发写坏单据。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import type { RequestRecord } from './types.js'

/** 项目内请示目录。 */
export const REQUESTS_DIR = 'org/requests'

/** 生成可读且有序的 requestId（本地时间，含毫秒防同秒碰撞）。 */
export function generateRequestId(date: Date): string {
  const p = (n: number, w: number): string => String(n).padStart(w, '0')
  return [
    'req-',
    p(date.getFullYear(), 4),
    p(date.getMonth() + 1, 2),
    p(date.getDate(), 2),
    'T',
    p(date.getHours(), 2),
    p(date.getMinutes(), 2),
    p(date.getSeconds(), 2),
    p(date.getMilliseconds(), 3),
  ].join('')
}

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

/** 序列化为 `---\n<yaml>\n---\n\n<body>` 文件。 */
export function serializeRequest(record: RequestRecord): string {
  const frontmatter = stringify(record, { lineWidth: 0 })
  return `---\n${frontmatter}---\n\n${renderBody(record)}`
}

/** 从文件文本解析出 frontmatter 里的结构化 record。 */
export function parseRequest(text: string): RequestRecord {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) {
    throw new Error('请示单格式非法：缺少 YAML frontmatter')
  }
  const raw = parse(m[1]) as unknown
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('请示单 frontmatter 不是对象')
  }
  return raw as RequestRecord
}

/** 一个项目目录的请示落盘器；读写事务串行化。 */
export class RequestStore {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly cwd: string) {}

  /** 串行执行一个「读→改→写」事务；前后事务不会交错。 */
  transact<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  /** 底层同步读取（仅应在 transact 内调用）。 */
  read(requestId: string): RequestRecord | undefined {
    const file = this.filePath(requestId)
    if (!existsSync(file)) return undefined
    return parseRequest(readFileSync(file, 'utf8'))
  }

  /** 底层同步写入（仅应在 transact 内调用），原子写：先 tmp 再 rename。 */
  write(record: RequestRecord): void {
    const dir = join(this.cwd, REQUESTS_DIR)
    mkdirSync(dir, { recursive: true })
    const file = this.filePath(record.requestId)
    const tmp = `${file}.tmp`
    writeFileSync(tmp, serializeRequest(record), 'utf8')
    renameSync(tmp, file)
  }

  exists(requestId: string): boolean {
    return existsSync(this.filePath(requestId))
  }

  private filePath(requestId: string): string {
    return join(this.cwd, REQUESTS_DIR, `${requestId}.md`)
  }
}
