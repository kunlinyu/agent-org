// model/context：决策者上下文策略（§10.2）—— 上下文占用检测（纯函数）。
// 决策者不压缩；上下文占用约 50% 时落库重启（clock → roster/contextRestart 自动 dispose/spawn）。

/** 上下文占用率 = pressureTokens / contextWindow（字段缺失返回 undefined）。 */
export function contextRatio(pressureTokens: number | undefined, contextWindow: number | undefined): number | undefined {
  if (pressureTokens === undefined || contextWindow === undefined || contextWindow <= 0) return undefined
  return pressureTokens / contextWindow
}

/** 是否触发上下文落库重启（占用率 ≥ 阈值，默认 50%）。 */
export function decideContextRestart(ratio: number | undefined, threshold = 0.5): boolean {
  return ratio !== undefined && ratio >= threshold
}
