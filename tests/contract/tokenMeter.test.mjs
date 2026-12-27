// adapter/tokenMeter 单元测试：tokenUsage 投影字段映射（防 NaN 回归）。
import { test } from 'node:test'
import assert from 'node:assert'
import { bindTokenMeter } from '../../packages/org-core/dist/adapter/tokenMeter.js'

test('usageOf 映射 uncachedInputTokens → inputTokens，求和为有限数', () => {
  const ctx = {
    tokenMeter: { contextPressure: () => ({}) },
    sessionProjections: {
      stateOf: (_session, key) => {
        assert.strictEqual(key, 'tokenUsage')
        return {
          totals: { uncachedInputTokens: 1000, outputTokens: 2000, cacheReadTokens: 300, cacheWriteTokens: 400 },
        }
      },
    },
  }
  const tm = bindTokenMeter(ctx)
  assert.ok(tm)
  const buckets = tm.usageOf({})
  assert.deepStrictEqual(buckets, {
    inputTokens: 1000,
    outputTokens: 2000,
    cacheReadTokens: 300,
    cacheWriteTokens: 400,
  })
  const total = buckets.inputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
  assert.strictEqual(total, 3700)
  assert.ok(Number.isFinite(total), '求和应为有限数（不 NaN）')
})

test('usageOf 字段缺失兜底 0（不产生 undefined → NaN）', () => {
  const ctx = {
    tokenMeter: { contextPressure: () => ({}) },
    sessionProjections: { stateOf: () => ({ totals: { outputTokens: 5 } }) },
  }
  const tm = bindTokenMeter(ctx)
  const buckets = tm.usageOf({})
  assert.strictEqual(buckets.inputTokens, 0, 'uncachedInputTokens 缺失兜底 0')
  assert.strictEqual(buckets.outputTokens, 5)
  assert.ok(Number.isFinite(buckets.inputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens))
})

test('usageOf 优先读 sessionProjections.getProjections 的 wire view（真实 DSH 0.3.0-rc.4 形状）', () => {
  let legacyCalled = false
  const ctx = {
    tokenMeter: { contextPressure: () => ({}) },
    sessionProjections: {
      getProjections: (session, keys) => {
        assert.deepStrictEqual(keys, ['tokenUsage'])
        return {
          values: {
            tokenUsage: {
              uncachedInputTokens: 100,
              outputTokens: 20,
              cacheReadTokens: 300,
              cacheWriteTokens: 4,
            },
          },
        }
      },
      stateOf: () => { legacyCalled = true; return undefined },
    },
  }
  const tm = bindTokenMeter(ctx)
  const buckets = tm.usageOf({})
  assert.deepStrictEqual(buckets, { inputTokens: 100, outputTokens: 20, cacheReadTokens: 300, cacheWriteTokens: 4 })
  assert.strictEqual(legacyCalled, false, '有 getProjections 时不应走已弃用 stateOf')
})
