// adapter/sessionQuery：跨 live/persisted 的会话元数据查询。
// 面板必须在「子会话刚被停止、live session 已释放、但 UI 还在看它的历史」时仍能解析 cwd / 父链。
export interface SessionHeaderLite {
  readonly id: string
  readonly cwd?: string
  readonly parentSession?: string
}

export interface SessionQueryAdapter {
  /** 全部逻辑会话的 header（live 优先 + persisted）；只需元数据，不激活会话。 */
  listHeaders(signal?: AbortSignal): Promise<SessionHeaderLite[]>
}

interface RawSessionRecord {
  header?: {
    id?: unknown
    cwd?: unknown
    parentSession?: unknown
  }
}

interface RawSessionQuery {
  listSessions?: (signal?: AbortSignal) => Promise<RawSessionRecord[]>
}

export function bindSessionQuery(ctx: unknown): SessionQueryAdapter | undefined {
  const q = (ctx as { sessionQuery?: RawSessionQuery }).sessionQuery
  if (!q || typeof q.listSessions !== 'function') return undefined
  const listSessions = q.listSessions.bind(q)
  return {
    listHeaders: async (signal) => {
      const rows = await listSessions(signal)
      const out: SessionHeaderLite[] = []
      for (const row of rows ?? []) {
        const h = row?.header
        if (typeof h?.id !== 'string') continue
        out.push({
          id: h.id,
          ...(typeof h.cwd === 'string' ? { cwd: h.cwd } : {}),
          ...(typeof h.parentSession === 'string' ? { parentSession: h.parentSession } : {}),
        })
      }
      return out
    },
  }
}
