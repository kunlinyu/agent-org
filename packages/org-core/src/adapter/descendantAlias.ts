// adapter/descendantAlias：上下文重启后子代理的新名字 → 逻辑槽位的归一化。
// DSH 的子代理名在 catalog 中永久唯一（dispose 后也不能复用）；自动重启会用 `slot-r<time>` 新名字、
// 但 label 保留原槽位 id。这里按 label 选最新的一代，并把 parentId / depth / path 还原成编制树语义。
// 不持久化：label 在 DSH catalog 里持久，重启后照样能选出新一代。
interface DescendantLike {
  readonly id: string
  readonly path?: string
  readonly parentId?: string
  readonly depth?: number
  readonly label?: string
  readonly kind?: string
}

function labelOf(row: DescendantLike): string | undefined {
  return typeof row.label === 'string' && row.label.length > 0 ? row.label : undefined
}

function lastSegment(path: string): string {
  const i = path.lastIndexOf('/')
  return i < 0 ? path : path.slice(i + 1)
}

/**
 * 纯函数：同一 label 的多个 catalog 条目（旧实例已被 dispose）只保留目录顺序中的最后一个；
 * 有 label 的条目用「父代理论槽位? + label」重建 path（无 label 的旧条目保持原样）。
 * DSH listDescendants 的目录序是创建顺序，重启后的新实例总在旧实例之后。
 */
export function normalizeDescendants<T extends DescendantLike>(rows: readonly T[]): T[] {
  const children = rows.filter((r) => r.kind !== 'diagnostic')
  const byId = new Map<string, T>()
  for (const r of children) byId.set(r.id, r)
  const canonicalByLabel = new Map<string, string>()
  for (const r of children) {
    const label = labelOf(r)
    if (label !== undefined) canonicalByLabel.set(label, r.id)
  }

  const pathCache = new Map<string, string>()
  const normalizedPath = (row: T): string => {
    const cached = pathCache.get(row.id)
    if (cached !== undefined) return cached
    const label = labelOf(row)
    let path: string
    if (label === undefined) {
      path = row.path ?? row.id
    } else {
      const parent = row.parentId ? byId.get(row.parentId) : undefined
      const parentPath = parent ? normalizedPath(parent) : ''
      path = parentPath.length > 0 ? `${parentPath}/${label}` : label
    }
    pathCache.set(row.id, path)
    return path
  }

  const result: T[] = []
  for (const row of rows) {
    if (row.kind === 'diagnostic') {
      result.push(row)
      continue
    }
    const label = labelOf(row)
    if (label !== undefined && canonicalByLabel.get(label) !== row.id) continue
    if (label === undefined) {
      result.push(row)
      continue
    }
    const parent = row.parentId ? byId.get(row.parentId) : undefined
    const parentLabel = parent ? labelOf(parent) : undefined
    const canonicalParentId =
      parent === undefined
        ? row.parentId
        : parentLabel !== undefined
          ? canonicalByLabel.get(parentLabel) ?? parent.id
          : row.parentId
    const parentDepth = parent?.depth
    result.push({
      ...row,
      path: normalizedPath(row),
      ...(row.parentId !== undefined ? { parentId: canonicalParentId } : {}),
      ...(row.depth !== undefined && parentDepth !== undefined ? { depth: parentDepth + 1 } : {}),
    })
  }
  return result
}

/** 槽位名：优先 label，旧条目退回 path 最后一段/id（从 descendants 行取）。 */
export function descendantSlot(row: DescendantLike): string {
  return labelOf(row) ?? (row.path ? lastSegment(row.path) : row.id)
}
