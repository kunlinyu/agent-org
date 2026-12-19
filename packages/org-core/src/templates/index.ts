// templates/index：两套模板（项目仓库 / 团队规范仓库）的展开逻辑。
// local-first：目标文件已存在则不覆盖（框架升级不覆盖本地，Step 20）。
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 模板根目录（包根 templates/，相对 dist/templates/index.js 向上两级）。 */
export const TEMPLATE_ROOT = fileURLToPath(new URL('../../templates/', import.meta.url))

/** 团队规范仓库在项目下的相对目录名。 */
export const TEAM_REPO_DIR = 'team-repo'

export type TemplateName = 'team-repo' | 'project-repo'

export interface ExpandResult {
  /** 已复制的文件（相对 targetDir 的相对路径）。 */
  copied: string[]
  /** 目标已存在而被跳过（local-first 不覆盖）。 */
  skipped: string[]
}

/** 递归展开模板到 targetDir；overwrite=true 才覆盖已存在文件。 */
export function expandTemplate(name: TemplateName, targetDir: string, overwrite = false): ExpandResult {
  const src = join(TEMPLATE_ROOT, name)
  const result: ExpandResult = { copied: [], skipped: [] }
  walk(src, targetDir, targetDir, overwrite, result)
  return result
}

/** rootTarget = 顶层展开目标，用于把 copied/skipped 记录成相对根目录的路径。 */
function walk(srcDir: string, targetDir: string, rootTarget: string, overwrite: boolean, result: ExpandResult): void {
  if (!existsSync(srcDir)) return
  mkdirSync(targetDir, { recursive: true })
  for (const entry of readdirSync(srcDir)) {
    const srcPath = join(srcDir, entry)
    const targetPath = join(targetDir, entry)
    const stat = statSync(srcPath)
    if (stat.isDirectory()) {
      walk(srcPath, targetPath, rootTarget, overwrite, result)
    } else if (stat.isFile()) {
      if (!overwrite && existsSync(targetPath)) {
        result.skipped.push(relative(rootTarget, targetPath))
      } else {
        mkdirSync(dirname(targetPath), { recursive: true })
        writeFileSync(targetPath, readFileSync(srcPath))
        result.copied.push(relative(rootTarget, targetPath))
      }
    }
  }
}
