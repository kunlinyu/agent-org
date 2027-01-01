// requests 契约测试：验证请示单落盘、状态机流转、幂等（不重写事件）与权限。
// 用真实 RequestStore 落临时目录 + mock RequestContext，不依赖 DSH 宿主。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RequestStore } from '../../packages/org-core/dist/requests/store.js'
import { generateId } from '../../packages/org-core/dist/shared/index.js'
import {
  requestUser,
  answerRequest,
  cancelRequest,
  toToolResult,
} from '../../packages/org-core/dist/requests/service.js'
import { registerRequestTools } from '../../packages/org-core/dist/requests/tools.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-requests-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-rd',
    callerIsRoot: false,
    callerSlot: 'rd',
    isSuperiorOf: async () => false,
    now: () => new Date('2026-12-05T14:00:00.000Z').toISOString(),
    ...overrides,
  }
}

test('generateId 生成可读有序 id（req-YYYYMMDDTHHmmssSSS）', () => {
  const id = generateId('req', new Date('2026-12-05T14:00:00.123Z'))
  assert.match(id, /^req-\d{8}T\d{9}$/, id)
})

test('requestUser 写 pending 单据（frontmatter + request 事件）', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const ctx = makeCtx({ cwd: dir })
    const r = await requestUser(ctx, store, {
      summary: '是否采用 monorepo 结构',
      options: ['是', '否'],
      recommendation: '是',
      reversible: true,
      blocking: false,
    })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(r.status, 'pending')
    assert.match(r.requestId, /^req-/)

    const rec = store.read(r.requestId)
    assert.ok(rec, '文件应已落盘')
    assert.strictEqual(rec.status, 'pending')
    assert.strictEqual(rec.originSessionId, 'session-rd')
    assert.strictEqual(rec.originSlot, 'rd')
    assert.strictEqual(rec.summary, '是否采用 monorepo 结构')
    assert.deepStrictEqual(rec.options, ['是', '否'])
    assert.strictEqual(rec.reversible, true)
    assert.strictEqual(rec.blocking, false)
    assert.strictEqual(rec.read, false)
    assert.strictEqual(rec.events.length, 1)
    assert.strictEqual(rec.events[0].type, 'request')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('不可逆请示强制 blocking=true', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const ctx = makeCtx({ cwd: dir })
    const r = await requestUser(ctx, store, { summary: '删除生产数据', reversible: false })
    const rec = store.read(r.requestId)
    assert.strictEqual(rec.blocking, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('answer 流转 pending→answered，重复回答幂等不重写事件', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const requester = makeCtx({ cwd: dir })
    const boss = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })

    const created = await requestUser(requester, store, { summary: '选择技术栈' })
    const id = created.requestId

    const a1 = await answerRequest(boss, store, { requestId: id, answer: '用 TypeScript' })
    assert.strictEqual(a1.ok, true)
    assert.strictEqual(a1.status, 'answered')
    let rec = store.read(id)
    assert.strictEqual(rec.status, 'answered')
    assert.strictEqual(rec.read, true)
    assert.strictEqual(rec.events.length, 2)
    assert.strictEqual(rec.events[1].type, 'answer')
    assert.strictEqual(rec.events[1].answer, '用 TypeScript')

    // 幂等：重复回答返回已答、不追加事件。
    const a2 = await answerRequest(boss, store, { requestId: id, answer: '改用 Go' })
    assert.strictEqual(a2.ok, false)
    assert.strictEqual(a2.already, 'answered')
    rec = store.read(id)
    assert.strictEqual(rec.events.length, 2, '重复回答不得重写事件')
    assert.strictEqual(rec.events[1].answer, '用 TypeScript', '原始回答不被覆盖')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('非 root 调用 answer 被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const requester = makeCtx({ cwd: dir })
    const created = await requestUser(requester, store, { summary: 'x' })
    const r = await answerRequest(requester, store, { requestId: created.requestId, answer: 'y' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅限老板/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cancel 流转 pending→canceled（发起者），重复取消幂等', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const requester = makeCtx({ cwd: dir })
    const created = await requestUser(requester, store, { summary: 'x' })
    const id = created.requestId

    const c1 = await cancelRequest(requester, store, { requestId: id, reason: '不用问了' })
    assert.strictEqual(c1.ok, true)
    assert.strictEqual(c1.status, 'canceled')
    let rec = store.read(id)
    assert.strictEqual(rec.status, 'canceled')
    assert.strictEqual(rec.events.length, 2)
    assert.strictEqual(rec.events[1].type, 'cancel')

    const c2 = await cancelRequest(requester, store, { requestId: id })
    assert.strictEqual(c2.ok, false)
    assert.strictEqual(c2.already, 'canceled')
    rec = store.read(id)
    assert.strictEqual(rec.events.length, 2, '重复取消不得重写事件')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('直属上级可取消，非发起者且非上级被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const requester = makeCtx({ cwd: dir, callerId: 'session-arch', callerSlot: 'arch' })
    const created = await requestUser(requester, store, { summary: 'x' })
    const id = created.requestId

    // 上级（isSuperiorOf 返回 true）可取消。
    const superior = makeCtx({
      cwd: dir,
      callerId: 'session-rd',
      callerSlot: 'rd',
      isSuperiorOf: async (cid, oid) => cid === 'session-rd' && oid === 'session-arch',
    })
    const bySuperior = await cancelRequest(superior, store, { requestId: id })
    assert.strictEqual(bySuperior.ok, true)

    // 重新发起，非上级被拒。
    const created2 = await requestUser(requester, store, { summary: 'y' })
    const stranger = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm' })
    const denied = await cancelRequest(stranger, store, { requestId: created2.requestId })
    assert.strictEqual(denied.ok, false)
    assert.match(denied.error, /仅限发起者本人或其直属上级/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('answer/cancel 不存在的请求返回 error', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const boss = makeCtx({ cwd: dir, callerIsRoot: true })
    const a = await answerRequest(boss, store, { requestId: 'req-nope', answer: 'x' })
    assert.strictEqual(a.ok, false)
    assert.match(a.error, /不存在/)
    const c = await cancelRequest(makeCtx({ cwd: dir }), store, { requestId: 'req-nope' })
    assert.strictEqual(c.ok, false)
    assert.match(c.error, /不存在/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('toToolResult：幂等命中返回结构化结果，不抛错', () => {
  const answered = toToolResult({ ok: false, requestId: 'req-x', status: 'answered', already: 'answered' })
  assert.deepStrictEqual(answered, {
    requestId: 'req-x',
    status: 'answered',
    message: '该请示已答复，未重复写入事件',
    alreadyAnswered: true,
  })

  const canceled = toToolResult({ ok: false, requestId: 'req-x', status: 'canceled', already: 'canceled' })
  assert.deepStrictEqual(canceled, {
    requestId: 'req-x',
    status: 'canceled',
    message: '该请示已取消，未重复写入事件',
    alreadyCanceled: true,
  })
})

test('toToolResult：真实失败抛错，正常结果不抛', () => {
  assert.throws(
    () => toToolResult({ ok: false, requestId: 'req-x', error: 'org_answer 仅限老板（root）调用' }),
    /仅限老板/,
  )
  assert.deepStrictEqual(toToolResult({ ok: true, requestId: 'req-x', status: 'pending' }), {
    requestId: 'req-x',
    status: 'pending',
    message: '请示已创建，等待老板裁决',
  })
})

test('requestUser 写入 cost 字段，负数被拒', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const ctx = makeCtx({ cwd: dir })
    const r = await requestUser(ctx, store, { summary: '买服务器', cost: 100 })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(store.read(r.requestId).cost, 100)

    await assert.rejects(requestUser(makeCtx({ cwd: dir }), store, { summary: 'x', cost: -1 }), /cost/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('空回答归一化为「知道了」（投递型 ack，options 空）', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const requester = makeCtx({ cwd: dir })
    const boss = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })
    // options 空 = 纯知悉投递（报告/成本/审计摘要）。
    const created = await requestUser(requester, store, { summary: '本周成本：工时 120 分钟' })
    assert.strictEqual(created.ok, true)
    assert.deepStrictEqual(store.read(created.requestId).options, [])

    const a = await answerRequest(boss, store, { requestId: created.requestId, answer: '' })
    assert.strictEqual(a.ok, true)
    assert.strictEqual(a.status, 'answered')
    assert.strictEqual(store.read(created.requestId).events[1].answer, '知道了')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-008：org_request_user 说明与 PRD 规则要求给足选项并说明取舍', () => {
  const defs = []
  registerRequestTools({
    hooks: { registerTool: (def) => { defs.push(def); return () => {} } },
  })
  const def = defs.find((d) => d.name === 'org_request_user')
  assert.ok(def, '应注册 org_request_user')
  assert.match(def.description, /4-8/, '说明应给出选项数量建议')
  assert.match(def.description, /cost or impact/i, '说明应要求每个选项写清代价/影响')
  assert.match(def.description, /say why/i, '说明应要求推荐时说明理由')

  const prd = readFileSync(
    new URL('../../packages/org-core/templates/team-repo/rules/roles/prd.md', import.meta.url),
    'utf8',
  )
  assert.ok(prd.includes('4–8'), 'PRD 规则应给出选项数量建议')
  assert.ok(prd.includes('代价/影响'), 'PRD 规则应要求写清代价/影响')
  assert.ok(prd.includes('推荐理由'), 'PRD 规则应要求说明推荐理由')
})

test('AO-003/004/005：工具说明要求必须进收件箱，并新增 detail / responsibleSlot', () => {
  const defs = []
  registerRequestTools({
    hooks: { registerTool: (def) => { defs.push(def); return () => {} } },
  })
  const def = defs.find((d) => d.name === 'org_request_user')
  assert.match(def.description, /confirmation, approval, or awareness MUST/i)
  assert.match(def.description, /does NOT count/i)
  assert.ok(def.parameters.properties.detail, '应有 detail 入参')
  assert.ok(def.parameters.properties.responsibleSlot, '应有 responsibleSlot 入参')
})

test('AO-004/005：requestUser 落 detail 与 responsibleSlot（缺省 = originSlot）', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const ctx = makeCtx({ cwd: dir })
    const detail = '## 背景\n第一阶段是需求收集。\n\n## 需要确认\n是否批准？'
    const r = await requestUser(ctx, store, {
      summary: '批准阶段规划',
      detail,
      responsibleSlot: 'pm',
    })
    const rec = store.read(r.requestId)
    assert.strictEqual(rec.detail, detail)
    assert.strictEqual(rec.responsibleSlot, 'pm', '代发时记录责任角色')
    assert.strictEqual(rec.originSlot, 'rd', 'originSlot 仍是发起者')
    assert.ok(
      readFileSync(join(dir, 'org', 'requests', r.requestId + '.md'), 'utf8').includes('完整正文'),
      '请求单正文应带 detail',
    )

    const r2 = await requestUser(ctx, store, { summary: '默认责任角色' })
    assert.strictEqual(store.read(r2.requestId).responsibleSlot, 'rd', '缺省=originSlot')
    assert.strictEqual(store.read(r2.requestId).detail, undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-009：requestUser 落 form（simple / complex），非法值拒绝', async () => {
  const dir = makeProject()
  try {
    const store = new RequestStore(dir)
    const ctx = makeCtx({ cwd: dir })
    const complex = await requestUser(ctx, store, {
      summary: '先聊聊整体方向',
      detail: '这个方向需要多轮讨论。',
      form: 'complex',
    })
    assert.strictEqual(store.read(complex.requestId).form, 'complex')
    const simple = await requestUser(ctx, store, { summary: '选 A 还是 B', form: 'simple' })
    assert.strictEqual(store.read(simple.requestId).form, 'simple')
    await assert.rejects(
      () => requestUser(ctx, store, { summary: '坏形式', form: 'chat' }),
      /form/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('AO-009：org_request_user 说明与 PRD 规则要求先判断 simple / complex', () => {
  const defs = []
  registerRequestTools({
    hooks: { registerTool: (def) => { defs.push(def); return () => {} } },
  })
  const def = defs.find((d) => d.name === 'org_request_user')
  assert.ok(def.parameters.properties.form, '应有 form 入参')
  assert.match(def.description, /form="complex"/)
  assert.match(def.description, /先深谈/)

  const prd = readFileSync(
    new URL('../../packages/org-core/templates/team-repo/rules/roles/prd.md', import.meta.url),
    'utf8',
  )
  assert.ok(prd.includes('form: complex'), 'PRD 规则应说明复杂沟通用 complex')
  assert.ok(prd.includes('先深谈（推荐）'), 'PRD 规则应提到深谈入口')
})
