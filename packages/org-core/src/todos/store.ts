// todos/store：私有待办的落盘（项目 git `org/todos/<slot>.md`）+ 串行唯一写入者。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter, serializeFrontmatter, SerializedStore } from '../shared/index.js'
import type { TodoListRecord } from './types.js'

/** 项目内私有待办目录。 */
export const TODOS_DIR = 'org/todos'

/** 渲染待办正文（给人看；真相在 frontmatter）。 */
function renderBody(record: TodoListRecord): string {
  const lines = [`# 待办 ${record.slot}`, '']
  if (record.items.length === 0) {
    lines.push('（空）', '')
  } else {
    record.items.forEach((it) => lines.push(`- [${it.status === 'done' ? 'x' : ' '}] ${it.id} ${it.text}`))
    lines.push('')
  }
  return lines.join('\n')
}

/** 一个项目目录的私有待办落盘器。 */
export class TodoStore extends SerializedStore {
  read(slot: string): TodoListRecord | undefined {
    const file = this.filePath(slot)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<TodoListRecord>(readFileSync(file, 'utf8'))
  }

  write(record: TodoListRecord): void {
    this.writeAtomic(this.filePath(record.slot), serializeFrontmatter(record, renderBody(record)))
  }

  private filePath(slot: string): string {
    return join(this.cwd, TODOS_DIR, `${slot}.md`)
  }
}
