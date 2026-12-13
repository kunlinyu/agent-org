// todos/store：私有待办的落盘（项目 git `org/todos/<slot>.md`）+ 串行唯一写入者。
import { join } from 'node:path'
import { FrontmatterStore } from '../shared/index.js'
import type { TodoListRecord } from './types.js'

/** 项目内私有待办目录。 */
export const TODOS_DIR = 'org/todos'

/** 一个项目目录的私有待办落盘器；read/write/exists 由 FrontmatterStore 提供。 */
export class TodoStore extends FrontmatterStore<TodoListRecord> {
  protected idOf(record: TodoListRecord): string {
    return record.slot
  }

  protected filePath(slot: string): string {
    return join(this.cwd, TODOS_DIR, `${slot}.md`)
  }

  protected renderBody(record: TodoListRecord): string {
    const lines = [`# 待办 ${record.slot}`, '']
    if (record.items.length === 0) {
      lines.push('（空）', '')
    } else {
      record.items.forEach((it) => lines.push(`- [${it.status === 'done' ? 'x' : ' '}] ${it.id} ${it.text}`))
      lines.push('')
    }
    return lines.join('\n')
  }
}
