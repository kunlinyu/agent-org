// model/context 单元测试：上下文占用率 + 落库重启判定。
import { test } from 'node:test'
import assert from 'node:assert'
import { contextRatio, decideContextRestart } from '../../packages/org-core/dist/model/context.js'

test('contextRatio 计算占用率，字段缺失返回 undefined', () => {
  assert.strictEqual(contextRatio(5000, 10000), 0.5)
  assert.strictEqual(contextRatio(6000, 10000), 0.6)
  assert.strictEqual(contextRatio(undefined, 10000), undefined)
  assert.strictEqual(contextRatio(5000, undefined), undefined)
  assert.strictEqual(contextRatio(5000, 0), undefined, '窗口非正返回 undefined')
})

test('decideContextRestart 阈值判定（默认 50%）', () => {
  assert.strictEqual(decideContextRestart(0.5), true, '50% 触发')
  assert.strictEqual(decideContextRestart(0.6), true, '60% 触发')
  assert.strictEqual(decideContextRestart(0.49), false, '49% 不触发')
  assert.strictEqual(decideContextRestart(undefined), false, '缺失不触发')
})
