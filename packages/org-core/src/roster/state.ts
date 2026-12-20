// roster/state：持久化 slotId → sessionId 映射（org/roster-state.yml），供跨重启冷恢复。
// Step 33 前该映射只在进程内（rosterHandles），DSH 重启后丢失；落盘后冷恢复可据此按身份恢复。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'

export type RosterState = Record<string, string>

const STATE_FILE = 'roster-state.yml'

/** 读 org/roster-state.yml（缺失/非法返回空对象，不抛）。 */
export function readRosterState(cwd: string): RosterState {
  const file = join(cwd, 'org', STATE_FILE)
  if (!existsSync(file)) return {}
  try {
    const raw = parse(readFileSync(file, 'utf8')) as unknown
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: RosterState = {}
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

/** 写 org/roster-state.yml（原子性由调用方的串行/幂等语义兜底；此处直接覆盖写）。 */
export function writeRosterState(cwd: string, state: RosterState): void {
  try {
    const dir = join(cwd, 'org')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, STATE_FILE), stringify(state, { lineWidth: 0 }), 'utf8')
  } catch {
    // best-effort：持久化失败不阻断建树（与 commitWorktree 的静默一致）。
  }
}
