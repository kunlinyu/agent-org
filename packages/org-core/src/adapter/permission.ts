// adapter/permission：收口权限预设切换（执行者 spawn 后设为完全权限，绕开 workspace-write 的命名管道限制）。
// 契约依赖：DSH Service `permissionPresets`（ctx.permissionPresets）+ `agents`（live agent 带 .session）。
export interface PermissionAdapter {
  /** 把某会话切成 danger-full-access + never 审批（预设 danger-full-access 已内置）。 */
  setFullAccess(sessionId: string): void
}

export function bindPermission(ctx: unknown): PermissionAdapter {
  const presets = (ctx as { permissionPresets?: unknown }).permissionPresets as
    | { set(session: unknown, name: string): void }
    | undefined
  const agents = (ctx as { agents?: unknown }).agents as
    | { get(id: string): { session?: unknown } | undefined }
    | undefined
  return {
    setFullAccess(sessionId) {
      if (!presets || !agents) return
      const session = agents.get(sessionId)?.session
      if (session) presets.set(session, 'danger-full-access')
    },
  }
}
