// cost token 计量单元测试：token 总量 / 按模型单价估算 / 余额校验。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tokenTotal, estimateTokenCost, computeCostReport } from '../../packages/org-core/dist/cost/index.js'

const USAGE = {
  sessionId: 's',
  slotId: 'rd',
  model: 'deepseek-v4-pro',
  inputTokens: 1_000_000,
  outputTokens: 1_000_000,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

test('tokenTotal 四桶相加', () => {
  assert.strictEqual(tokenTotal({ ...USAGE, inputTokens: 100, outputTokens: 200, cacheReadTokens: 50, cacheWriteTokens: 30 }), 380)
})

test('estimateTokenCost 按模型单价估算（输入含缓存 × input + 输出 × output）', () => {
  const prices = { prices: { 'deepseek-v4-pro': { input: 0.55, output: 2.19 } } }
  // 输入 100 万 × 0.55 + 输出 100 万 × 2.19 = 2.74 元。
  assert.strictEqual(estimateTokenCost(USAGE, prices), 2.74)
  // 无价格的模型 → 0。
  assert.strictEqual(estimateTokenCost({ ...USAGE, model: 'unknown' }, prices), 0)
  // 无 prices 配置 → 0。
  assert.strictEqual(estimateTokenCost(USAGE, undefined), 0)
})

test('computeCostReport 含 token 计量 + 余额校验', () => {
  const root = mkdtempSync(join(tmpdir(), 'org-cost-'))
  try {
    mkdirSync(join(root, 'org'), { recursive: true })
    mkdirSync(join(root, 'team-repo'), { recursive: true })
    writeFileSync(join(root, 'org', 'tools.yml'), 'teamRepo: ./team-repo\n', 'utf8')
    writeFileSync(
      join(root, 'team-repo', 'prices.yml'),
      'budget: 10\ncurrency: CNY\nprices:\n  deepseek-v4-pro:\n    input: 0.55\n    output: 2.19\n',
      'utf8',
    )
    const r = computeCostReport(root, [USAGE])
    assert.strictEqual(r.totalTokens, 2_000_000)
    assert.strictEqual(r.tokenCost, 2.74)
    assert.strictEqual(r.budget, 10)
    assert.ok(Math.abs((r.balance ?? 0) - 7.26) < 0.001, `balance 应为 7.26，实际 ${r.balance}`)
    assert.strictEqual(r.currency, 'CNY')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
