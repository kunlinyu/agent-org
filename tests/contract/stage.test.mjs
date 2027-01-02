// AO-002 / AO-010–012：阶段状态 org/stage.yml + org_apply_stage；需求三层与架构门禁。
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

function overallArgs(confirmedBy, overrides = {}) {
  return {
    stageKind: 'overall-requirements',
    stageId: 'overall-requirements',
    name: '整体需求',
    goal: '明确产品定位、范围、约束与成功标准',
    owner: 'pm',
    activeRoles: ['pm', 'prd'],
    deliverables: [
      { role: 'pm', output: '阶段计划与里程碑', target: 'docs/progress.md' },
      { role: 'prd', output: '整体需求草案', target: 'docs/prd.md' },
    ],
    exitCriteria: ['整体需求经老板确认'],
    confirmedBy,
    ...overrides,
  }
}

function architectureArgs(confirmedBy, overrides = {}) {
  return {
    stageKind: 'architecture-module-split',
    stageId: 'architecture-module-split',
    name: '架构与模块拆分',
    goal: '基于整体需求做需求无关架构，并与模块拆分并行迭代',
    owner: 'pm',
    activeRoles: ['pm', 'prd', 'arch'],
    deliverables: [
      { role: 'pm', output: '阶段与模块规划', target: 'docs/progress.md' },
      { role: 'prd', output: '模块拆分需求', target: 'docs/prd.md' },
      { role: 'arch', output: '工程基线 / 架构方案', target: 'docs/architecture.md' },
    ],
    exitCriteria: ['架构方案与模块拆分经老板确认'],
    confirmedBy,
    ...overrides,
  }
}

async function makeConfirmedRequest(cwd) {
  const store = new RequestStore(cwd)
  const created = await requestUser(makeCtx(cwd), store, { summary: '阶段提案确认', detail: '阶段提案' })
  const boss = { ...makeCtx(cwd, 'hrd', true), actorKind: 'boss', actorLabel: '老板' }
  await answerRequest(boss, store, { requestId: created.requestId, answer: '批准，按提案推进' })
  return created.requestId
}

test('AO-002：applyStage 写 org/stage.yml，只给 active 角色发消息；整体需求→架构阶段按序', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-'))
  try {
    const requestId = await makeConfirmedRequest(dir)
    const adapters = makeAdapters()
    const r = await applyStage(makeCtx(dir), adapters, overallArgs(requestId))
    assert.strictEqual(r.ok, true, r.error)
    assert.deepStrictEqual(r.notified, ['pm', 'prd'])
    assert.deepStrictEqual(r.missing, [])
    assert.strictEqual(adapters.sent.length, 2)
    assert.deepStrictEqual(adapters.sent.map((s) => s.targetId), ['session-pm', 'session-prd'])
    assert.ok(!adapters.sent.some((s) => s.targetId === 'session-arch'), '整体需求阶段不叫醒 arch')
    assert.ok(adapters.sent.every((s) => s.text.includes('【阶段启动】')))

    const rec = readStage(dir)
    assert.strictEqual(rec.stageKind, 'overall-requirements')
    assert.strictEqual(rec.confirmedBy, requestId)
    const st = await status(makeCtx(dir), { ...adapters, agents: { statusOf: () => 'idle' } })
    assert.strictEqual(st.ok, true)
    assert.strictEqual(st.data.stage.stageId, 'overall-requirements', 'org_status 应带当前阶段')

    // 同样内容重复 apply：不重发通知
    const again = await applyStage(makeCtx(dir), adapters, overallArgs(requestId))
    assert.strictEqual(again.ok, true)
    assert.strictEqual(again.unchanged, true)
    assert.strictEqual(adapters.sent.length, 2)

    // 整体需求阶段被越过 → architecture-module-split 可以激活 arch
    const arch = await applyStage(makeCtx(dir), adapters, architectureArgs(requestId))
    assert.strictEqual(arch.ok, true, arch.error)
    assert.deepStrictEqual(arch.notified, ['pm', 'prd', 'arch'])
    assert.strictEqual(adapters.sent.length, 5)
    assert.ok(adapters.sent.find((s) => s.targetId === 'session-arch').text.includes('工程基线'))
    const rec2 = readStage(dir)
    assert.strictEqual(rec2.stageKind, 'architecture-module-split')
    assert.strictEqual(rec2.overallRequirementsConfirmed, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-010–012：整体需求确认前不允许架构；overall-requirements 阶段不得含 arch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-gate-'))
  try {
    const requestId = await makeConfirmedRequest(dir)
    const adapters = makeAdapters()

    // 没有整体需求阶段就先做架构 → 拒绝
    const early = await applyStage(makeCtx(dir), adapters, architectureArgs(requestId))
    assert.strictEqual(early.ok, false)
    assert.match(early.error, /整体需求/)
    assert.strictEqual(adapters.sent.length, 0)
    assert.strictEqual(readStage(dir), undefined)

    // overall-requirements 阶段自己带 arch → 拒绝
    const overallWithArch = await applyStage(makeCtx(dir), adapters, overallArgs(requestId, {
      activeRoles: ['pm', 'prd', 'arch'],
      deliverables: [
        { role: 'pm', output: '计划' },
        { role: 'prd', output: '整体需求' },
        { role: 'arch', output: '工程基线' },
      ],
    }))
    assert.strictEqual(overallWithArch.ok, false)
    assert.match(overallWithArch.error, /overall-requirements.*不能包含 arch|不能包含 arch/)
    assert.strictEqual(readStage(dir), undefined)

    // 通过整体需求阶段后才允许架构
    const overall = await applyStage(makeCtx(dir), adapters, overallArgs(requestId))
    assert.strictEqual(overall.ok, true, overall.error)
    const arch = await applyStage(makeCtx(dir), adapters, architectureArgs(requestId))
    assert.strictEqual(arch.ok, true, arch.error)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-002：阶段校验拒绝缺交付物 / 未知角色 / owner 不在 active；须有已答复的确认请示', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-invalid-'))
  try {
    const requestId = await makeConfirmedRequest(dir)
    const adapters = makeAdapters()
    const missingDeliverable = await applyStage(makeCtx(dir), adapters, overallArgs(requestId, {
      deliverables: [{ role: 'prd', output: '整体需求草案' }],
    }))
    assert.strictEqual(missingDeliverable.ok, false)
    assert.match(missingDeliverable.error, /没有对应的交付物|active 角色/)

    const unknownRole = await applyStage(makeCtx(dir), adapters, overallArgs(requestId, { activeRoles: ['pm', 'ghost'] }))
    assert.strictEqual(unknownRole.ok, false)
    assert.match(unknownRole.error, /未知槽位/)

    const pending = await requestUser(makeCtx(dir), new RequestStore(dir), { summary: '还没答' })
    const unconfirmed = await applyStage(makeCtx(dir), adapters, overallArgs(pending.requestId))
    assert.strictEqual(unconfirmed.ok, false)
    assert.match(unconfirmed.error, /尚未答复|已取消/)

    const byRd = await applyStage(makeCtx(dir, 'rd'), adapters, overallArgs(requestId))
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
    version: 1, stageKind: 'overall-requirements', stageId: 's1', name: '整体需求', goal: 'x', owner: 'pm',
    activeRoles: ['pm', 'prd'],
    deliverables: [{ role: 'pm', output: '计划' }, { role: 'prd', output: '问题' }], exitCriteria: ['确认'],
    confirmedBy: 'req-1', appliedAt: CREATED, appliedBy: 'pm',
  }
  assert.deepStrictEqual(validateStage(record, layout), [])
  assert.ok(validateStage({ ...record, owner: 'ghost' }, layout).some((e) => e.includes('owner')))
  const text = buildStageKickoff(record, 'prd')
  assert.ok(text.includes('问题'))
  assert.ok(text.includes('整体需求'))
  assert.ok(text.includes('退出条件'))
})

test('老板专属：没有 actorKind=boss 的 answered 请示不能作为阶段确认（旧 hrd 代答不算）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'org-stage-legacy-answer-'))
  try {
    const store = new RequestStore(dir)
    const created = await requestUser(makeCtx(dir), store, { summary: '阶段提案确认' })
    const rec = store.read(created.requestId)
    // 模拟修复前的 hrd 代答记录：status=answered 但 answer 没有老板 actorKind。
    store.write({
      ...rec,
      status: 'answered',
      read: true,
      events: [...rec.events, { type: 'answer', at: CREATED, answer: '同意', by: 'hrd' }],
    })
    const res = await applyStage(makeCtx(dir), makeAdapters(), overallArgs(created.requestId))
    assert.strictEqual(res.ok, false)
    assert.match(res.error, /老板本人/)
    assert.strictEqual(readStage(dir), undefined, '无效确认不得写 org/stage.yml')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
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
  assert.ok(rules.includes('请示只能由**老板本人（人类）**处置'), '全局规范应有老板专属处置答复/关闭')
  assert.ok(rules.includes('**汇报与请示要短**'), '全局规范应有汇报/请示长度约束')
  assert.ok(rules.includes('summary` ≤ 60 字'), '全局规范应有给老板的请示推荐长度')
})

test('AO-010–012：arch/PRD 规则与 PRD 模板写明需求三层与架构门禁', () => {
  const arch = readFileSync(new URL('../../packages/org-core/templates/team-repo/rules/roles/arch.md', import.meta.url), 'utf8')
  assert.ok(arch.includes('整体需求经老板确认后开始'))
  assert.ok(arch.includes('需求无关'))
  const prd = readFileSync(new URL('../../packages/org-core/templates/team-repo/rules/roles/prd.md', import.meta.url), 'utf8')
  assert.ok(prd.includes('L1 整体需求'))
  assert.ok(prd.includes('L2 模块拆分需求'))
  assert.ok(prd.includes('L3 详细需求'))
  const doc = readFileSync(new URL('../../packages/org-core/templates/project-repo/docs/prd.md', import.meta.url), 'utf8')
  assert.ok(doc.includes('L1 整体需求'))
  assert.ok(doc.includes('L2 模块拆分需求'))
  assert.ok(doc.includes('L3 详细需求'))
})

test('面向老板：团队规则模板不泄露 AO 内部反馈编号，并写明业务语言约束', () => {
  for (const rel of ['rules/global.md', 'rules/roles/arch.md', 'rules/roles/compliance.md']) {
    const text = readFileSync(
      new URL(`../../packages/org-core/templates/team-repo/${rel}`, import.meta.url),
      'utf8',
    )
    assert.doesNotMatch(text, /AO-\d/, `${rel} 不应把内部反馈编号带进角色规范`)
  }
  const global = readFileSync(
    new URL('../../packages/org-core/templates/team-repo/rules/global.md', import.meta.url),
    'utf8',
  )
  assert.ok(global.includes('不要出现内部编号（如 AO-xxx、Step N、ORG-xx、§N）'))
})
