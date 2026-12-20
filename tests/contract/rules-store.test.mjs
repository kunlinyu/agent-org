// rules 卡片写入 + 沉淀放行单元测试（org_add_rule / org_promote_rule）。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  cardLine,
  parseCard,
  readCards,
  writeCard,
  nextCardId,
  cardsFile,
  teamCardsFile,
  readPromotions,
} from '../../packages/org-core/dist/rules/store.js'
import { addRule, promoteRule } from '../../packages/org-core/dist/rules/service.js'
import { readGlobal, ruleDirs } from '../../packages/org-core/dist/rules/index.js'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'org-rules-store-'))
  mkdirSync(join(root, 'org'), { recursive: true })
  mkdirSync(join(root, 'rules'), { recursive: true })
  mkdirSync(join(root, 'team-repo', 'rules'), { recursive: true })
  writeFileSync(join(root, 'org', 'tools.yml'), 'teamRepo: ./team-repo\n', 'utf8')
  return root
}

function ctx(root, slot = 'rd', isRoot = false) {
  return { cwd: root, callerSlot: slot, callerIsRoot: isRoot, now: () => '2026-12-20T10:00:00.000Z' }
}

test('cardLine / parseCard 序列化往返', () => {
  const card = { id: 'rule-001', scope: 'project', date: '2026-12-20', source: 'rd', text: '合并前先跑测试' }
  const line = cardLine(card)
  assert.strictEqual(line, '- rule-001（project，2026-12-20，来源：rd）：合并前先跑测试')
  assert.deepStrictEqual(parseCard(line), card)
  assert.strictEqual(parseCard('不是卡片'), undefined)
})

test('nextCardId 递增', () => {
  const cards = [
    { id: 'rule-001', scope: 'project', date: '2026-12-20', source: 'rd', text: 'a' },
    { id: 'rule-003', scope: 'project', date: '2026-12-20', source: 'rd', text: 'c' },
  ]
  assert.strictEqual(nextCardId(cards), 'rule-004')
  assert.strictEqual(nextCardId([]), 'rule-001')
})

test('org_add_rule：rd 写卡片落盘，非授权角色被拒', () => {
  const root = makeProject()
  try {
    const r = addRule(ctx(root), { text: '合并前先跑测试' })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.ruleId, 'rule-001')
    const raw = readFileSync(cardsFile(root), 'utf8')
    assert.ok(raw.includes('rule-001'))
    assert.ok(raw.includes('合并前先跑测试'))

    const denied = addRule(ctx(root, 'pm'), { text: '越权' })
    assert.strictEqual(denied.ok, false)
    assert.ok(denied.error.includes('仅限'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('org_add_rule：compliance / root 也可写', () => {
  const root = makeProject()
  try {
    assert.strictEqual(addRule(ctx(root, 'compliance'), { text: 'a' }).ok, true)
    assert.strictEqual(addRule(ctx(root, 'hrd', true), { text: 'b' }).ok, true)
    assert.strictEqual(readCards(cardsFile(root)).length, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('写卡片后 readGlobal 注入 cards.md（AC-4 闭环）', () => {
  const root = makeProject()
  try {
    addRule(ctx(root), { text: '合并前先跑测试' })
    const global = readGlobal(ruleDirs(root))
    assert.ok(global.includes('rule-001'))
    assert.ok(global.includes('合并前先跑测试'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('org_promote_rule 提案：rd 加清单，非 rd/root 或不存在卡片被拒', () => {
  const root = makeProject()
  try {
    addRule(ctx(root), { text: '规则A' })
    const r = promoteRule(ctx(root), { ruleId: 'rule-001' })
    assert.strictEqual(r.ok, true)
    assert.deepStrictEqual(readPromotions(root), ['rule-001'])

    const denied = promoteRule(ctx(root, 'pm'), { ruleId: 'rule-001' })
    assert.strictEqual(denied.ok, false)

    const missing = promoteRule(ctx(root), { ruleId: 'rule-999' })
    assert.strictEqual(missing.ok, false)
    assert.ok(missing.error.includes('不存在'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('org_promote_rule 放行：root 复制到团队仓库（scope 改 team），非 root 被拒', () => {
  const root = makeProject()
  try {
    addRule(ctx(root), { text: '规则A' })
    promoteRule(ctx(root), { ruleId: 'rule-001' })

    const denied = promoteRule(ctx(root, 'rd'), { apply: true })
    assert.strictEqual(denied.ok, false)

    const r = promoteRule(ctx(root, 'hrd', true), { apply: true })
    assert.strictEqual(r.ok, true)
    assert.ok(r.message.includes('沉淀 1 条'))

    const teamCards = readCards(teamCardsFile(root))
    assert.strictEqual(teamCards.length, 1)
    assert.strictEqual(teamCards[0].id, 'rule-001')
    assert.strictEqual(teamCards[0].scope, 'team', '沉淀后作用域改为 team')
    assert.deepStrictEqual(readPromotions(root), [], '放行后清空提案')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('org_promote_rule 放行幂等：已沉淀的卡片不重复写', () => {
  const root = makeProject()
  try {
    addRule(ctx(root), { text: '规则A' })
    promoteRule(ctx(root), { ruleId: 'rule-001' })
    promoteRule(ctx(root, 'hrd', true), { apply: true })
    // 再次提案 + 放行：团队仓库已存在，跳过，不重复追加。
    promoteRule(ctx(root), { ruleId: 'rule-001' })
    const r = promoteRule(ctx(root, 'hrd', true), { apply: true })
    assert.strictEqual(r.ok, true)
    assert.ok(r.message.includes('沉淀 0 条'), '幂等跳过已沉淀卡片')
    assert.strictEqual(readCards(teamCardsFile(root)).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
