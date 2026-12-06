// shared/frontmatter：YAML frontmatter 的序列化/解析（各单据落盘的统一格式 `---\n<yaml>\n---\n\n<body>`）。
import { parse, stringify } from 'yaml'

/** 序列化为 `---\n<yaml>\n---\n\n<body>`。 */
export function serializeFrontmatter(record: object, body: string): string {
  return `---\n${stringify(record, { lineWidth: 0 })}---\n\n${body}`
}

/** 从文件文本解析出 frontmatter 里的结构化对象。 */
export function parseFrontmatter<T = unknown>(text: string): T {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) throw new Error('文件格式非法：缺少 YAML frontmatter')
  const raw = parse(m[1]) as unknown
  if (typeof raw !== 'object' || raw === null) throw new Error('frontmatter 不是对象')
  return raw as T
}
