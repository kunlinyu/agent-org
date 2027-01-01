// stage/store：阶段状态的事实源 —— 项目 git `org/stage.yml`。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import type { StageRecord } from './types.js'

export const STAGE_FILE = 'org/stage.yml'

/** 读当前阶段；文件缺失 / 解析失败 / 明显坏形状返回 undefined。 */
export function readStage(cwd: string): StageRecord | undefined {
  const file = join(cwd, 'org', 'stage.yml')
  if (!existsSync(file)) return undefined
  try {
    const raw = parse(readFileSync(file, 'utf8')) as unknown
    if (typeof raw !== 'object' || raw === null) return undefined
    const record = raw as Partial<StageRecord>
    if (record.version !== 1 || typeof record.stageId !== 'string' || !Array.isArray(record.deliverables)) {
      return undefined
    }
    return record as StageRecord
  } catch {
    return undefined
  }
}

/** 写当前阶段（原子性不在此层；由串行调用方保证）。 */
export function writeStage(cwd: string, record: StageRecord): void {
  const dir = join(cwd, 'org')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'stage.yml'), stringify(record, { lineWidth: 0 }), 'utf8')
}
