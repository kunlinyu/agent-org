// roster/loadLayout：从会话 cwd 读 org/layout.yml 解析编制表；文件缺失才回退 DEFAULT_LAYOUT。
// 文件存在但解析/形状/校验失败时返回 ok:false，不静默回退——避免「有 layout 却用 default 顶替」。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { parseReasoningEffort, type ReasoningEffort } from '../model/tiers.js'
import { DEFAULT_LAYOUT, validateLayout, type Layout, type RoleModelConfig, type Slot } from './layout.js'

export type LoadLayoutResult = { ok: true; layout: Layout; source: 'file' | 'default' } | { ok: false; error: string }

/** 把任意 YAML 解析结果收紧成 Layout 形状（只认 version===1 + slots 数组）。 */
function coerce(raw: unknown): { layout?: Layout; error?: string } {
  if (typeof raw !== 'object' || raw === null) {
    return { error: 'layout.yml 顶层必须是对象' }
  }
  const obj = raw as Record<string, unknown>
  if (obj.version !== 1) {
    return { error: `layout.yml version 不支持（期望 1，得到 ${String(obj.version)}）` }
  }
  if (!Array.isArray(obj.slots)) {
    return { error: 'layout.yml 缺少 slots 数组' }
  }
  const slots: Slot[] = []
  for (let i = 0; i < obj.slots.length; i++) {
    const s = obj.slots[i]
    if (typeof s !== 'object' || s === null) {
      return { error: `slots[${i}] 必须是对象` }
    }
    const { id, role, parent, depth, resident } = s as Record<string, unknown>
    if (
      typeof id !== 'string' ||
      typeof role !== 'string' ||
      typeof parent !== 'string' ||
      typeof depth !== 'number' ||
      typeof resident !== 'boolean'
    ) {
      return { error: `slots[${i}] 字段类型错误（id/role/parent 需 string，depth 需 number，resident 需 boolean）` }
    }
    slots.push({ id, role, parent, depth, resident })
  }

  let models: Record<string, RoleModelConfig> | undefined
  if (obj.models !== undefined) {
    if (typeof obj.models !== 'object' || obj.models === null || Array.isArray(obj.models)) {
      return { error: 'layout.yml models 必须是对象（roleId → { model, reasoningEffort }）' }
    }
    models = {}
    for (const [roleId, rawCfg] of Object.entries(obj.models as Record<string, unknown>)) {
      if (typeof rawCfg !== 'object' || rawCfg === null || Array.isArray(rawCfg)) {
        return { error: `layout.yml models.${roleId} 必须是对象` }
      }
      const cfg = rawCfg as Record<string, unknown>
      if (cfg.model !== undefined && typeof cfg.model !== 'string') {
        return { error: `layout.yml models.${roleId}.model 必须是字符串` }
      }
      let reasoningEffort: ReasoningEffort | undefined
      if (cfg.reasoningEffort !== undefined) {
        reasoningEffort = parseReasoningEffort(cfg.reasoningEffort)
        if (reasoningEffort === undefined) {
          return { error: `layout.yml models.${roleId}.reasoningEffort 非法: ${String(cfg.reasoningEffort)}（可选 off|low|high|max）` }
        }
      }
      models[roleId] = {
        ...(cfg.model !== undefined ? { model: cfg.model as string } : {}),
        ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      }
    }
  }

  return { layout: { version: 1, slots, ...(models !== undefined ? { models } : {}) } }
}

/**
 * 读 cwd 下的 org/layout.yml 并解析校验。
 * - 文件不存在 → 回退 DEFAULT_LAYOUT（source: 'default'）。
 * - 文件存在但解析/形状/校验失败 → ok:false。
 */
export function loadLayout(cwd: string): LoadLayoutResult {
  const file = join(cwd, 'org', 'layout.yml')
  if (!existsSync(file)) {
    return { ok: true, layout: DEFAULT_LAYOUT, source: 'default' }
  }
  let raw: unknown
  try {
    raw = parse(readFileSync(file, 'utf8'))
  } catch (err) {
    return { ok: false, error: `layout.yml 解析失败: ${(err as Error).message}` }
  }
  const coerced = coerce(raw)
  if (coerced.error) {
    return { ok: false, error: coerced.error }
  }
  const errors = validateLayout(coerced.layout!)
  if (errors.length > 0) {
    return { ok: false, error: `layout.yml 校验失败: ${errors.join('; ')}` }
  }
  return { ok: true, layout: coerced.layout!, source: 'file' }
}
