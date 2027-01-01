// model/tiers：模型分档 —— 角色决定模型档 + 档位→model 映射 + 上提校验（实现方案 §10.1）。
// 档位是抽象档；具体 model 由 TIER_MODEL 映射（DSH 0.3.0-rc.4 DeepSeek 目录：deepseek-flash / deepseek-v4-pro）。
export type Tier = 'flash' | 'pro' | 'max'

/** 档位强度序（上提仅可上调 = 序值只能增不能减）。 */
const TIER_ORDER: Readonly<Record<Tier, number>> = { flash: 0, pro: 1, max: 2 }

/** 档位→model 映射。max 当前顶格 = v4-pro（目录暂无更贵模型，预留升级）。 */
export const TIER_MODEL: Readonly<Record<Tier, string>> = {
  flash: 'deepseek-flash',
  pro: 'deepseek-v4-pro',
  max: 'deepseek-v4-pro',
}

/** 角色（槽位 id）→默认档位（实现方案 §10.1）。执行者统一归 'exec'。 */
export const ROLE_TIER: Readonly<Record<string, Tier>> = {
  hrd: 'flash',
  rd: 'pro',
  pm: 'flash',
  prd: 'pro',
  arch: 'pro',
  exec: 'flash',
  verify: 'pro',
  tester: 'flash',
  compliance: 'pro',
  hr: 'flash',
  intern: 'flash',
  discussion: 'pro',
}

/** 推理强度取值（DSH llm-deepseek 适配器定义：off | low | high | max）。 */
export type ReasoningEffort = 'off' | 'low' | 'high' | 'max'

export const REASONING_EFFORTS: readonly ReasoningEffort[] = ['off', 'low', 'high', 'max']

/** 角色（槽位 id）→ 默认推理强度（实现方案 §10.1 分派表）。执行者统一归 'exec'。 */
export const ROLE_EFFORT: Readonly<Record<string, ReasoningEffort>> = {
  hrd: 'low',
  rd: 'high',
  pm: 'high',
  prd: 'high',
  arch: 'high',
  exec: 'high',
  verify: 'high',
  tester: 'low',
  compliance: 'high',
  hr: 'low',
  intern: 'low',
  discussion: 'high',
}

/** 槽位 id → 默认档位（执行者 exec-xxx 归一为 exec；未知回退 flash）。 */
export function tierOf(slotId: string): Tier {
  if (slotId.startsWith('exec-')) return ROLE_TIER.exec
  return ROLE_TIER[slotId] ?? 'flash'
}

/** 档位 → model 字符串。 */
export function modelOf(tier: Tier): string {
  return TIER_MODEL[tier]
}

/** 解析档位字符串；非法回退 undefined。 */
export function parseTier(value: unknown): Tier | undefined {
  if (value === 'flash' || value === 'pro' || value === 'max') return value
  return undefined
}

/** 上提校验：requested 档不得低于 base 档（上提仅可上调）。返回错误或 undefined。 */
export function checkUpgrade(base: Tier, requested: Tier): string | undefined {
  if (TIER_ORDER[requested] < TIER_ORDER[base]) {
    return `模型档不得下调：默认 ${base}，请求 ${requested}（上提仅可上调）`
  }
  return undefined
}

/** 槽位 id → 默认推理强度（执行者 exec-xxx 归一为 exec；未知回退 high）。 */
export function effortOf(slotId: string): ReasoningEffort {
  if (slotId.startsWith('exec-')) return ROLE_EFFORT.exec
  return ROLE_EFFORT[slotId] ?? 'high'
}

/** 解析推理强度字符串；非法回退 undefined。 */
export function parseReasoningEffort(value: unknown): ReasoningEffort | undefined {
  return typeof value === 'string' && (REASONING_EFFORTS as readonly string[]).includes(value)
    ? (value as ReasoningEffort)
    : undefined
}

const EFFORT_ORDER: Readonly<Record<ReasoningEffort, number>> = { off: 0, low: 1, high: 2, max: 3 }

/** 推理强度上提校验：requested 不得低于 base（上提仅可上调、不可下调，MOD-2）。 */
export function checkEffortUpgrade(base: ReasoningEffort, requested: ReasoningEffort): string | undefined {
  if (EFFORT_ORDER[requested] < EFFORT_ORDER[base]) {
    return `推理强度不得下调：默认 ${base}，请求 ${requested}（上提仅可上调）`
  }
  return undefined
}

export interface ModelOptions {
  readonly model: string
  readonly reasoningEffort: ReasoningEffort
}

/**
 * 角色生效的模型配置：layout.models 的覆盖优先，否则回退角色默认
 * （tierOf → modelOf + effortOf）。用于 spawn 传参、状态查询与面板展示。
 */
export function modelOptionsOf(
  slotId: string,
  override?: { readonly model?: string; readonly reasoningEffort?: ReasoningEffort },
): ModelOptions {
  return {
    model: override?.model !== undefined && override.model.trim() !== '' ? override.model : modelOf(tierOf(slotId)),
    reasoningEffort: override?.reasoningEffort ?? effortOf(slotId),
  }
}
