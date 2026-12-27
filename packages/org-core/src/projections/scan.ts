// projections/scan：统一的单据扫描层（IO）。只读文件出原始记录，解析失败计入 skipped，不静默丢失。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../shared/index.js'
import { REQUESTS_DIR } from '../requests/index.js'
import { REQUIREMENTS_DIR } from '../requirements/index.js'
import { REPORTS_DIR, TASKS_DIR } from '../tasks/index.js'
import type { RequestRecord } from '../requests/types.js'
import type { RequirementRecord } from '../requirements/types.js'
import type { ReportRecord, SpecRecord, TaskRecord } from '../tasks/types.js'

/** 扫描结果：成功解析的记录 + 无法解析的文件相对路径。 */
export interface ScanResult<T> {
  records: T[]
  skipped: string[]
}

/** 扫描某目录下所有 .md 单据文件（目录不存在返回空扫描）。 */
function scanDir<T>(cwd: string, dir: string, label: string): ScanResult<T> {
  const records: T[] = []
  const skipped: string[] = []
  try {
    for (const name of readdirSync(join(cwd, dir))) {
      if (!name.endsWith('.md')) continue
      const rel = `${label}${name}`
      try {
        records.push(parseFrontmatter<T>(readFileSync(join(cwd, dir, name), 'utf8')))
      } catch {
        skipped.push(rel)
      }
    }
  } catch {
    // 目录不存在 → 空扫描。
  }
  return { records, skipped }
}

/** 扫描 org/requests/*.md。 */
export function scanRequestRecords(cwd: string): ScanResult<RequestRecord> {
  return scanDir<RequestRecord>(cwd, REQUESTS_DIR, `${REQUESTS_DIR}/`)
}

/** 扫描 tasks/*.md。 */
export function scanTaskRecords(cwd: string): ScanResult<TaskRecord> {
  return scanDir<TaskRecord>(cwd, TASKS_DIR, `${TASKS_DIR}/`)
}

/** 扫描 docs/requirements/*.md（Step 41）。 */
export function scanRequirementRecords(cwd: string): ScanResult<RequirementRecord> {
  return scanDir<RequirementRecord>(cwd, REQUIREMENTS_DIR, `${REQUIREMENTS_DIR}/`)
}

/** 读 tasks/<taskId>/spec.md；缺失返回空，解析失败返回 skipped 路径。 */
export function scanSpec(cwd: string, taskId: string): { spec?: SpecRecord; skipped?: string } {
  const rel = `${TASKS_DIR}/${taskId}/spec.md`
  const file = join(cwd, rel)
  if (!existsSync(file)) return {}
  try {
    return { spec: parseFrontmatter<SpecRecord>(readFileSync(file, 'utf8')) }
  } catch {
    return { skipped: rel }
  }
}

/** 数 reports/<taskId>/ 下的 .md 文件数（仅计数，不解析正文）。 */
export function scanReportCount(cwd: string, taskId: string): number {
  const dir = join(cwd, REPORTS_DIR, taskId)
  try {
    return readdirSync(dir).filter((n) => n.endsWith('.md')).length
  } catch {
    return 0
  }
}

/** 扫描到的汇报记录（多一个相对项目根的路径，供看板定位仓库文件）。 */
export type ScannedReport = ReportRecord & { path: string }

/** 扫描 reports/<taskId>/*.md（Step 42）；坏文件进 skipped，目录缺失=空。 */
export function scanReportRecords(cwd: string): ScanResult<ScannedReport> {
  const records: ScannedReport[] = []
  const skipped: string[] = []
  let entries: Dirent[]
  try {
    entries = readdirSync(join(cwd, REPORTS_DIR), { withFileTypes: true })
  } catch {
    return { records, skipped }
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(cwd, REPORTS_DIR, entry.name)
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.endsWith('.md')) continue
      const rel = `${REPORTS_DIR}/${entry.name}/${name}`
      try {
        const record = parseFrontmatter<ReportRecord>(readFileSync(join(dir, name), 'utf8'))
        records.push({ ...record, path: rel })
      } catch {
        skipped.push(rel)
      }
    }
  }
  return { records, skipped }
}
