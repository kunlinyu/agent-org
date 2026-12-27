// 成本 UI 契约测试（Step 50）：假 React 渲染 80-cost.js；总览/维度/排序/展开/空态 + readPanel 透传。
import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(
  new URL('../../packages/org-client/src/client/80-cost.js', import.meta.url),
  'utf8',
)

function loadCostUi(hookOverrides = {}) {
  let hookIndex = 0
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (initial) => {
      const i = hookIndex++
      const value = Object.prototype.hasOwnProperty.call(hookOverrides, i)
        ? hookOverrides[i]
        : typeof initial === 'function' ? initial() : initial
      return [value, () => {}]
    },
  }
  const h = React.createElement
  return new Function('h', 'React', SOURCE + '\nreturn { CostTab, costFmtTokens, costFmtMoney };')(h, React)
}

function textOf(node) {
  if (node == null || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') {
    if (typeof node.type === 'function') return textOf(node.type(node.props))
    if (node.type === 'style') return ''
    return textOf(node.children)
  }
  return ''
}

function classTextOf(node, out = []) {
  if (node == null || typeof node !== 'object') return out.join(' ')
  if (Array.isArray(node)) {
    for (const n of node) classTextOf(n, out)
    return out.join(' ')
  }
  if (typeof node.type === 'function') {
    classTextOf(node.type(node.props), out)
    return out.join(' ')
  }
  if (node.props && typeof node.props.className === 'string') out.push(node.props.className)
  classTextOf(node.children, out)
  return out.join(' ')
}

function row(key, label, model, totalTokens, tokenCost) {
  return {
    key, label, ...(model ? { model } : {}),
    inputTokens: Math.round(totalTokens * 0.6), outputTokens: Math.round(totalTokens * 0.3),
    cacheReadTokens: Math.round(totalTokens * 0.08), cacheWriteTokens: Math.round(totalTokens * 0.02),
    totalTokens, tokenCost,
  }
}

function sampleCost() {
  return {
    totalTokens: 6_000_000, tokenCost: 5.5, currency: 'CNY', budget: 10, balance: 4.5,
    note: '参考价（prices.yml），非账单',
    skipped: ['tasks/bad/task.md'],
    groups: {
      agent: [
        row('rd', 'rd', 'deepseek-v4-pro', 1_000_000, 3),
        row('arch', 'arch', 'deepseek-flash', 3_000_000, 0.5),
        row('exec', 'exec', 'deepseek-flash', 2_000_000, 2),
      ],
      model: [
        row('deepseek-v4-pro', 'deepseek-v4-pro', undefined, 1_000_000, 3),
        row('deepseek-flash', 'deepseek-flash', undefined, 5_000_000, 2.5),
      ],
      task: [
        row('task-a', 'task-a', undefined, 3_000_000, 0.5),
        row('task-b', 'task-b', undefined, 2_000_000, 2),
        row('未归类', '未归类', undefined, 1_000_000, 3),
      ],
    },
  }
}

test('Step 50：成本总览卡 + 默认按 agent + 成本降序 + 模型列 + skipped 告警', () => {
  const node = loadCostUi().CostTab({ cost: sampleCost() })
  const text = textOf(node)
  for (const need of [
    '总成本', '¥5.50', '预算 ¥10.00', '余额 ¥4.50', 'Token 用量 6M',
    '参考价（prices.yml），非账单', '按 agent', '按模型', '按任务',
    '成本 ↓', 'tokens ↓', '模型', 'deepseek-v4-pro', 'tasks/bad/task.md',
  ]) assert.ok(text.includes(need), '默认渲染缺少：' + need)
  assert.ok(text.indexOf('rd') < text.indexOf('exec') && text.indexOf('exec') < text.indexOf('arch'), '默认按成本降序')
  const classes = classTextOf(node)
  assert.ok(classes.includes('org-cost__card'))
  assert.ok(classes.includes('org-cost__table'))
  assert.ok(classes.includes('org-cost__alert'))
  assert.ok(!text.includes('缓存读'), '默认不展开明细')
})

test('Step 50：切换按模型/按任务、按 tokens 排序（降序）', () => {
  const modelText = textOf(loadCostUi({ 0: 'model' }).CostTab({ cost: sampleCost() }))
  assert.ok(modelText.includes('deepseek-v4-pro') && modelText.includes('deepseek-flash'))
  assert.ok(!modelText.includes('exec'), '模型维度不显示 agent 行')
  const taskText = textOf(loadCostUi({ 0: 'task' }).CostTab({ cost: sampleCost() }))
  assert.ok(taskText.includes('task-a') && taskText.includes('未归类'))
  assert.ok(!taskText.includes('deepseek-v4-pro'), '任务维度不显示模型行')
  const tokenText = textOf(loadCostUi({ 1: 'totalTokens' }).CostTab({ cost: sampleCost() }))
  assert.ok(tokenText.indexOf('arch') < tokenText.indexOf('exec') && tokenText.indexOf('exec') < tokenText.indexOf('rd'), '按 tokens 降序')
})

test('Step 50：展开分组显示四桶明细；空 data 显示「暂无 token 用量」', () => {
  const expanded = textOf(loadCostUi({ 2: 'rd' }).CostTab({ cost: sampleCost() }))
  assert.ok(expanded.includes('缓存读') && expanded.includes('输入 600k') && expanded.includes('合计 1M tokens'))
  const empty = loadCostUi().CostTab({
    cost: { totalTokens: 0, tokenCost: 0, currency: 'CNY', groups: { agent: [], model: [], task: [] }, note: '非账单', skipped: [] },
  })
  assert.ok(textOf(empty).includes('暂无 token 用量'))
  assert.ok(!classTextOf(empty).includes('org-cost__table'))
  assert.ok(textOf(loadCostUi().CostTab({ cost: null })).includes('暂无 token 用量'))
})

test('Step 50：readPanel 必须把 cost 投影透传给 UI', async () => {
  const source = readFileSync(
    new URL('../../packages/org-client/src/client/30-data.js', import.meta.url),
    'utf8',
  )
  const cost = sampleCost()
  const connection = {
    rpc: {
      call: async () => ({
        ok: true,
        value: {
          project: true, ready: true, silenced: false, tree: null, drifted: false, hasProposal: false,
          pending: 0, board: null, inbox: null, cost,
        },
      }),
    },
  }
  const api = new Function('connectionRef', source + '\nreturn { readPanel };')(connection)
  const view = await api.readPanel(connection, 'sid', new AbortController().signal)
  assert.deepStrictEqual(view.cost, cost)
})
