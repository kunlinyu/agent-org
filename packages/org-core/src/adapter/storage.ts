// adapter/storage：收口领域 KV 存储（成本/投影等非 git 的运行时状态）。
// 契约依赖：DSH Service `storageDomain`（ctx.storageDomain）。
export interface StorageDomainHandle {
  readonly name: string
  close(): Promise<void>
}

export interface StorageAdapter {
  openDomain(spec: unknown): Promise<StorageDomainHandle>
}

export function bindStorage(ctx: unknown): StorageAdapter {
  const d = (ctx as { storageDomain?: unknown }).storageDomain as {
    open: (spec: unknown) => Promise<StorageDomainHandle>
  }
  return {
    openDomain: (spec) => d.open(spec),
  }
}
