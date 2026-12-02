// 契约测试框架的最小 smoke：验证 node:test 可运行。
// Step 2 起在此补充 V1–V7 契约测试。
import { test } from 'node:test'
import assert from 'node:assert'

test('smoke: 测试框架可运行', () => {
  assert.strictEqual(1 + 1, 2)
})
