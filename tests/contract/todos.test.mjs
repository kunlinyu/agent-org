// todos 契约测试：私有待办落盘、list/add/done、可见性权限（本人/hr/hrd）。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TodoStore } from '../../packages/org-core/dist/todos/store.js'
import { manageTodo } from '../../packages/org-core/dist/todos/service.js'

function makeProject() {
  return mkdtempSync(join(tmpdir(), 'org-todo-'))
}

function makeCtx(overrides = {}) {
  return {
    cwd: undefined,
    callerId: 'session-rd',
    callerIsRoot: false,
    callerSlot: 'rd',
    now: () => new Date('2026-12-10T03:00:00.000Z').toISOString(),
    ...overrides,
  }
}

test('本人 add 写 org/todos/<slot>.md，list 返回清单，done 置完成', async () => {
  const dir = makeProject()
  try {
    const store = new TodoStore(dir)
    const rd = makeCtx({ cwd: dir })

    const a1 = await manageTodo(rd, store, { action: 'add', text: '评审 arch 架构任务' })
    assert.strictEqual(a1.ok, true)
    assert.strictEqual(a1.items.length, 1)
    assert.strictEqual(a1.items[0].id, '1')
    assert.strictEqual(a1.items[0].status, 'open')

    const a2 = await manageTodo(rd, store, { action: 'add', text: '派活给执行者' })
    assert.strictEqual(a2.items.length, 2)

    const list = await manageTodo(rd, store, { action: 'list' })
    assert.strictEqual(list.items.length, 2)
    assert.strictEqual(list.items[0].text, '评审 arch 架构任务')

    const done = await manageTodo(rd, store, { action: 'done', id: '1' })
    assert.strictEqual(done.ok, true)
    assert.strictEqual(done.items[0].status, 'done')

    assert.ok(existsSync(join(dir, 'org', 'todos', 'rd.md')), '待办文件应已落盘')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重复 done 幂等，不重写 doneAt', async () => {
  const dir = makeProject()
  try {
    const store = new TodoStore(dir)
    const rd = makeCtx({ cwd: dir })
    await manageTodo(rd, store, { action: 'add', text: 'x' })
    const first = await manageTodo(rd, store, { action: 'done', id: '1' })
    const doneAt = first.items[0].doneAt
    const again = await manageTodo(rd, store, { action: 'done', id: '1' })
    assert.strictEqual(again.ok, true)
    assert.strictEqual(again.items[0].doneAt, doneAt, '重复 done 不重写 doneAt')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('hr / hrd 可读他人待办，但 hr 不可写、root 可写', async () => {
  const dir = makeProject()
  try {
    const store = new TodoStore(dir)
    const rd = makeCtx({ cwd: dir })
    const hr = makeCtx({ cwd: dir, callerId: 'session-hr', callerSlot: 'hr' })
    const root = makeCtx({ cwd: dir, callerId: 'session-root', callerIsRoot: true, callerSlot: 'hrd' })

    await manageTodo(rd, store, { action: 'add', text: 'x' })

    const hrList = await manageTodo(hr, store, { action: 'list', slot: 'rd' })
    assert.strictEqual(hrList.ok, true)
    assert.strictEqual(hrList.items.length, 1)

    const rootList = await manageTodo(root, store, { action: 'list', slot: 'rd' })
    assert.strictEqual(rootList.ok, true)

    const hrWrite = await manageTodo(hr, store, { action: 'add', slot: 'rd', text: 'y' })
    assert.strictEqual(hrWrite.ok, false)
    assert.match(hrWrite.error, /仅本人或 root/)

    const rootWrite = await manageTodo(root, store, { action: 'add', slot: 'rd', text: 'z' })
    assert.strictEqual(rootWrite.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('其他角色（pm）读他人待办被拒', async () => {
  const dir = makeProject()
  try {
    const store = new TodoStore(dir)
    const rd = makeCtx({ cwd: dir })
    const pm = makeCtx({ cwd: dir, callerId: 'session-pm', callerSlot: 'pm' })
    await manageTodo(rd, store, { action: 'add', text: 'x' })

    const r = await manageTodo(pm, store, { action: 'list', slot: 'rd' })
    assert.strictEqual(r.ok, false)
    assert.match(r.error, /仅本人、hr、hrd/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
