// shared/store：串行队列基类（同一目录内读写事务不交错 = 单进程唯一写入者）+ tmp→rename 原子写。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseFrontmatter, serializeFrontmatter } from './frontmatter.js'

export abstract class SerializedStore {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(protected readonly cwd: string) {}

  /** 串行执行一个「读→改→写」事务；前后事务不会交错。 */
  transact<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  /** 原子写：先 tmp 再 rename。 */
  protected writeAtomic(file: string, text: string): void {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, text, 'utf8')
    renameSync(tmp, file)
  }
}

/**
 * 单文件 frontmatter 单据的通用落盘器：read/write/exists 收口在此，
 * 子类只提供 filePath（路径模板）、idOf（从 record 取 id）、renderBody（正文）。
 */
export abstract class FrontmatterStore<T extends object> extends SerializedStore {
  protected abstract filePath(id: string): string
  protected abstract renderBody(record: T): string
  protected abstract idOf(record: T): string

  read(id: string): T | undefined {
    const file = this.filePath(id)
    if (!existsSync(file)) return undefined
    return parseFrontmatter<T>(readFileSync(file, 'utf8'))
  }

  write(record: T): void {
    this.writeAtomic(this.filePath(this.idOf(record)), serializeFrontmatter(record, this.renderBody(record)))
  }

  exists(id: string): boolean {
    return existsSync(this.filePath(id))
  }
}
