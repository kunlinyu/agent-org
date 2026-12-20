// model/tiers 单元测试：角色→档位 + 档位→model + 上提校验。
import { test } from 'node:test'
import assert from 'node:assert'
import { checkUpgrade, modelOf, parseTier, tierOf } from '../../packages/org-core/dist/model/tiers.js'

test('tierOf：角色→默认档位（§10.1）', () => {
  assert.strictEqual(tierOf('rd'), 'pro')
  assert.strictEqual(tierOf('pm'), 'flash')
  assert.strictEqual(tierOf('arch'), 'pro')
  assert.strictEqual(tierOf('tester'), 'flash')
  assert.strictEqual(tierOf('compliance'), 'pro')
  assert.strictEqual(tierOf('hrd'), 'flash')
  // 执行者 exec-xxx 归一为 exec。
  assert.strictEqual(tierOf('exec-abc123'), 'flash')
  // 未知槽位回退 flash。
  assert.strictEqual(tierOf('ghost'), 'flash')
})

test('modelOf：档位→model 字符串', () => {
  assert.strictEqual(modelOf('flash'), 'deepseek-flash')
  assert.strictEqual(modelOf('pro'), 'deepseek-v4-pro')
})

test('parseTier：合法档位解析、非法回退 undefined', () => {
  assert.strictEqual(parseTier('flash'), 'flash')
  assert.strictEqual(parseTier('pro'), 'pro')
  assert.strictEqual(parseTier('max'), 'max')
  assert.strictEqual(parseTier('ultra'), undefined)
  assert.strictEqual(parseTier(123), undefined)
})

test('checkUpgrade：上提允许、下调拒绝', () => {
  assert.strictEqual(checkUpgrade('flash', 'pro'), undefined, 'flash→pro 上提允许')
  assert.strictEqual(checkUpgrade('flash', 'max'), undefined, 'flash→max 上提允许')
  assert.strictEqual(checkUpgrade('pro', 'max'), undefined, 'pro→max 上提允许')
  const down = checkUpgrade('pro', 'flash')
  assert.ok(down !== undefined && down.includes('不得下调'), 'pro→flash 下调拒绝')
})
