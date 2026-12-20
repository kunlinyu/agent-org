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
