// AO-002：阶段状态（org/stage.yml）+ org_apply_stage → 只给 active 角色发阶段启动消息。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import { requestUser, answerRequest } from '../../packages/org-core/dist/requests/service.js'
import { applyStage, buildStageKickoff, readStage, validateStage } from '../../packages/org-core/dist/stage/index.js'
import { status } from '../../packages/org-core/dist/ops/service.js'

const CREATED = '2027-01-01T00:00:00.000Z'

function makeCtx(cwd, callerSlot = 'pm', callerIsRoot = false) {
  return {
    cwd,
    callerId: `session-${callerSlot}`,
    callerIsRoot,
    callerSlot,
    callerAgent: { id: `session-${callerSlot}` },
    now: () => CREATED,
  }
}

function makeAdapters() {
  const root = { id: 'root-session' }
  const sent = []
  return {
    root,
    sent,
    subagent: {
      rootOf: () => root,
      listDescendants: async () => [
        { id: 'session-pm', path: 'pm', parentId: 'root-session', depth: 1 },
        { id: 'session-prd', path: 'prd', parentId: 'root-session', depth: 1 },
        { id: 'session-arch', path: 'rd/arch', parentId: 'session-rd', depth: 2 },
        { id: 'session-rd', path: 'rd', parentId: 'root-session', depth: 1 },
      ],
      sendMessage: async (_sender, targetId, content) => {
        sent.push({ targetId, text: content[0].text })
        return 'msg'
      },
    },
  }
}

function stageArgs(confirmedBy, overrides = {}) {
  return {
    stageId: 'requirement-collection',
    name: '需求收集与产品定义',
    goal: '澄清产品定义并启动需求无关的工程基线',
    owner: 'pm',
    activeRoles: ['pm', 'prd', 'arch'],
    deliverables: [
      { role: 'pm', output: '阶段计划与里程碑', target: 'docs/progress.md' },
      { role: 'prd', output: '产品定义问题清单', target: 'docs/prd.md' },
      { role: 'arch', output: '工程基线草案', target: 'docs/architecture.md' },
    ],
    exitCriteria: ['产品定义经老板确认', '工程基线草案经老板确认'],
    milestones: ['M1 需求收集', 'M2 产品定义'],
    confirmedBy,
    ...overrides,
  }
}

async function makeConfirmedRequest(cwd) {
  const store = new RequestStore(cwd)
  const created = await requestUser(makeCtx(cwd), store, { summary: '阶段提案确认', detail: '阶段：需求收集' })
  const boss = makeCtx(cwd, 'hrd', true)
  await answerRequest(boss, store, { requestId: created.requestId, answer: '批准，按提案推进' })
  return created.requestId
}

test('AO-002：applyStage 写 org/stage.yml，并只给 active 角色发阶段启动消息', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-'))
  try {
    const requestId = await makeConfirmedRequest(dir)
    const adapters = makeAdapters()
    const r = await applyStage(makeCtx(dir), adapters, stageArgs(requestId))
    assert.strictEqual(r.ok, true, r.error)
    assert.deepStrictEqual(r.notified, ['pm', 'prd', 'arch'])
    assert.deepStrictEqual(r.missing, [])
    assert.strictEqual(adapters.sent.length, 3)
    assert.deepStrictEqual(adapters.sent.map((s) => s.targetId), ['session-pm', 'session-prd', 'session-arch'])
    assert.ok(adapters.sent.every((s) => s.text.includes('【阶段启动】')))
    assert.ok(adapters.sent.find((s) => s.targetId === 'session-arch').text.includes('工程基线草案'))
    assert.ok(!adapters.sent.some((s) => s.targetId === 'session-rd'), '未 active 的 rd 不应被阶段消息叫醒')

    const rec = readStage(dir)
    assert.strictEqual(rec.stageId, 'requirement-collection')
    assert.strictEqual(rec.owner, 'pm')
    assert.strictEqual(rec.confirmedBy, requestId)
    assert.ok(rec.deliverables.length === 3)
    const st = await status(makeCtx(dir), { ...adapters, agents: { statusOf: () => 'idle' } })
    assert.strictEqual(st.ok, true)
    assert.strictEqual(st.data.stage.stageId, 'requirement-collection', 'org_status 应带当前阶段')

    // 同样内容重复 apply：不重发通知
    const again = await applyStage(makeCtx(dir), adapters, stageArgs(requestId))
    assert.strictEqual(again.ok, true)
    assert.strictEqual(again.unchanged, true)
    assert.strictEqual(adapters.sent.length, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-002：阶段校验拒绝缺交付物 / 未知角色 / owner 不在 active；须有已答复的确认请示', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-invalid-'))
  try {
    const requestId = await makeConfirmedRequest(dir)
    const adapters = makeAdapters()
    const missingDeliverable = await applyStage(makeCtx(dir), adapters, stageArgs(requestId, {
      deliverables: [{ role: 'prd', output: '产品定义问题清单' }],
    }))
    assert.strictEqual(missingDeliverable.ok, false)
    assert.match(missingDeliverable.error, /没有对应的交付物|active 角色/)

    const unknownRole = await applyStage(makeCtx(dir), adapters, stageArgs(requestId, { activeRoles: ['pm', 'ghost'] }))
    assert.strictEqual(unknownRole.ok, false)
    assert.match(unknownRole.error, /未知槽位/)

    const pending = await requestUser(makeCtx(dir), new RequestStore(dir), { summary: '还没答' })
    const unconfirmed = await applyStage(makeCtx(dir), adapters, stageArgs(pending.requestId))
    assert.strictEqual(unconfirmed.ok, false)
    assert.match(unconfirmed.error, /尚未答复|已取消/)

    const byRd = await applyStage(makeCtx(dir, 'rd'), adapters, stageArgs(requestId))
    assert.strictEqual(byRd.ok, false)
    assert.match(byRd.error, /仅限项目经理/)

    assert.strictEqual(adapters.sent.length, 0, '校验失败/未确认都不应发阶段消息')
    assert.strictEqual(readStage(dir), undefined, '校验失败不应写 stage.yml')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-002：validateStage / buildStageKickoff 纯函数', () => {
  const layout = { version: 1, slots: [
    { id: 'pm', role: '项目经理', parent: 'hrd', depth: 1, resident: true },
    { id: 'prd', role: '产品经理', parent: 'hrd', depth: 1, resident: true },
  ] }
  const record = {
    version: 1, stageId: 's1', name: '需求收集', goal: 'x', owner: 'pm', activeRoles: ['pm', 'prd'],
    deliverables: [{ role: 'pm', output: '计划' }, { role: 'prd', output: '问题' }], exitCriteria: ['确认'],
    confirmedBy: 'req-1', appliedAt: CREATED, appliedBy: 'pm',
  }
  assert.deepStrictEqual(validateStage(record, layout), [])
  assert.ok(validateStage({ ...record, owner: 'ghost' }, layout).some((e) => e.includes('owner')))
  const text = buildStageKickoff(record, 'prd')
  assert.ok(text.includes('问题'))
  assert.ok(text.includes('需求收集'))
  assert.ok(text.includes('退出条件'))
})

test('AO-001：全局规范写入 HRD 直做 / 转交的分工标准与阶段启动例外', () => {
  const rules = readFileSync(
    new URL('../../packages/org-core/templates/team-repo/rules/global.md', import.meta.url),
    'utf8',
  )
  assert.ok(rules.includes('HRD 直接做'))
  assert.ok(rules.includes('必须转交职责 owner'))
  assert.ok(rules.includes('拿不准'))
  assert.ok(rules.includes('org_status.stage'), '空闲静默规则应有阶段启动例外')
})
