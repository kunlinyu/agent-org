// shared/store：串行队列基类（同一目录内读写事务不交错 = 单进程唯一写入者）+ tmp→rename 原子写。
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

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
