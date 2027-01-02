// 收件箱 UI 契约测试（Step 47）：假 React 渲染 70-inbox.js 组件树成文本。
import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(
  new URL('../../packages/org-client/src/client/70-inbox.js', import.meta.url),
  'utf8',
)

function loadInboxUi(hookOverrides = {}) {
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
    useEffect: () => {},
  }
  const h = React.createElement
  const boardTime = (value) => String(value || '')
  return new Function('h', 'React', 'boardTime', 'uiWorkspaceRef',
    SOURCE + '\nreturn { InboxTab, inboxWaitLabel, inboxEventLine };',
  )(h, React, boardTime, null)
}

// 可交互的小渲染器：useState 的值在多次 render 之间保留，用来验证「选择 → 再提交」。
function mountInboxUi(props) {
  const values = []
  let cursor = 0
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (initial) => {
      const i = cursor++
      if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial
      return [values[i], (next) => { values[i] = typeof next === 'function' ? next(values[i]) : next }]
    },
    useEffect: () => {},
  }
  const h = React.createElement
  const boardTime = (value) => String(value || '')
  const api = new Function('h', 'React', 'boardTime', 'uiWorkspaceRef',
    SOURCE + '\nreturn { InboxTab, inboxWaitLabel, inboxEventLine };',
  )(h, React, boardTime, null)
  const render = () => {
    cursor = 0
    return api.InboxTab(props)
  }
  return { render }
}

function findAllNodes(node, predicate, out = []) {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAllNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.children) findAllNodes(node.children, predicate, out)
  return out
}

function findButton(root, label) {
  return findAllNodes(root, (n) => n.type === 'button' && textOf(n).trim() === label)[0] || null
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

function inboxRow(overrides = {}) {
  return {
    requestId: 'req-a',
    originSlot: 'rd',
    originSessionId: 'session-rd',
    summary: '生产主干可否强推',
    status: 'pending',
    options: ['允许强推', '先走 feature 分支'],
    recommendation: '先走 feature 分支',
    blocking: false,
    reversible: true,
    read: false,
    createdAt: '2026-12-27T02:00:00.000Z',
    pending: true,
    waiting: false,
    unread: true,
    waitMs: 3 * 86400000,
    events: [{ type: 'request', at: '2026-12-27T02:00:00.000Z', originSessionId: 'session-rd', originSlot: 'rd' }],
    ...overrides,
  }
}

function sampleInbox() {
  const pendingA = inboxRow()
  const pendingB = inboxRow({
    requestId: 'req-b', originSlot: 'pm', originSessionId: 'session-pm', summary: '里程碑是否顺延',
    options: [], recommendation: undefined, blocking: true, waiting: true, createdAt: '2026-12-27T01:00:00.000Z',
    events: [{ type: 'request', at: '2026-12-27T01:00:00.000Z', originSessionId: 'session-pm', originSlot: 'pm' }],
  })
  const closed = inboxRow({
    requestId: 'req-closed', originSlot: 'arch', summary: '架构选型确认', status: 'answered', pending: false,
    unread: false, read: true, waitMs: 0, options: ['方案 A', '方案 B'], recommendation: '方案 A', createdAt: '2026-12-26T01:00:00.000Z',
    events: [
      { type: 'request', at: '2026-12-26T01:00:00.000Z', originSessionId: 'session-arch', originSlot: 'arch' },
      { type: 'answer', at: '2026-12-26T02:00:00.000Z', answer: '方案 A', by: 'hrd' },
    ],
  })
  return {
    rows: [pendingA, pendingB, closed],
    total: 3, pending: 2, waiting: 1, unread: 2, recentClosed: [closed], skipped: [],
  }
}

test('Step 47：收件箱默认只列 pending，显示邮箱三段、未读/等待标记与正文/时间线', () => {
  const ui = loadInboxUi()
  const node = ui.InboxTab({ inbox: sampleInbox(), sessionId: 'session-root' })
  const text = textOf(node)
  for (const need of [
    '待办 2', '全部 3', '已终结 1',
    'rd', '生产主干可否强推', '3 天', 'pm', '里程碑是否顺延', '阻塞',
    '生产主干可否强推', '可逆', '允许强推', '先走 feature 分支', '建议',
    'events 时间线', '待回复', '点击选项只选中', '深谈',
  ]) {
    assert.ok(text.includes(need), '默认视图缺少：' + need)
  }
  assert.ok(!text.includes('架构选型确认'), '默认 pending 视图不应显示已终结记录')
  const classes = classTextOf(node)
  assert.ok(classes.includes('org-inbox__mailbox'))
  assert.ok(classes.includes('org-inbox__thread--unread'), '未读应有独立样式类')
  assert.ok(classes.includes('org-inbox__option--recommended'), '建议项应高亮')
})

test('Step 47：筛选「已终结」只显示最近已终结记录及其时间线', () => {
  const ui = loadInboxUi({ 0: 'closed' })
  const text = textOf(ui.InboxTab({ inbox: sampleInbox(), sessionId: 'session-root' }))
  assert.ok(text.includes('架构选型确认'))
  assert.ok(text.includes('已答复'))
  assert.ok(text.includes('方案 A'))
  assert.ok(!text.includes('生产主干可否强推'), '已终结筛选不应显示 pending 记录')
})

test('Step 47：空收件箱显示空态；等待时长封装分钟/小时/天', () => {
  const ui = loadInboxUi()
  const text = textOf(ui.InboxTab({
    inbox: { rows: [], total: 0, pending: 0, waiting: 0, unread: 0, recentClosed: [], skipped: [] },
    sessionId: 'session-root',
  }))
  assert.ok(text.includes('暂无待办'))
  assert.strictEqual(ui.inboxWaitLabel(30 * 1000), '刚刚')
  assert.strictEqual(ui.inboxWaitLabel(5 * 60 * 1000), '5 分钟')
  assert.strictEqual(ui.inboxWaitLabel(2 * 60 * 60 * 1000), '2 小时')
  assert.strictEqual(ui.inboxWaitLabel(3 * 86400000), '3 天')
})

test('readPanel 必须透传 inbox 投影（回归：漏映射导致收件箱空）', async () => {
  const source = readFileSync(
    new URL('../../packages/org-client/src/client/30-data.js', import.meta.url),
    'utf8',
  )
  const inbox = { rows: [{ requestId: 'r1' }], total: 1, pending: 1, waiting: 0, unread: 1, recentClosed: [], skipped: [] }
  const connection = {
    rpc: {
      call: async (channel, method, payload) => {
        assert.strictEqual(channel, '/agent-org')
        assert.strictEqual(method, 'panel')
        assert.deepStrictEqual(payload, { sessionId: 'sid' })
        return {
          ok: true,
          value: {
            project: true, ready: true, silenced: false, tree: null, drifted: false, hasProposal: false,
            pending: 1, oldestWaitMs: 1000, board: { requirements: [], tasks: [], milestones: [], reports: [], doneCount: { requirements: 0, tasks: 0 }, skipped: [] }, inbox,
          },
        }
      },
    },
  }
  const api = new Function('connectionRef', source + '\nreturn { readPanel };')(connection)
  const view = await api.readPanel(connection, 'sid', new AbortController().signal)
  assert.deepStrictEqual(view.inbox, inbox)
  assert.strictEqual(view.pending, 1)
})

test('AO-007：点击选项只选中不提交，再点「提交」才提交', async () => {
  const calls = []
  const mount = mountInboxUi({
    inbox: sampleInbox(),
    sessionId: 'session-root',
    onAnswer: async (requestId, answer) => { calls.push([requestId, answer]); return { ok: true } },
  })
  let tree = mount.render()
  assert.strictEqual(findButton(tree, '提交').props.disabled, true, '未选择也未输入时提交应禁用')
  const option = findButton(tree, '允许强推')
  assert.ok(option, '应渲染选项按钮')
  option.props.onClick()
  assert.strictEqual(calls.length, 0, '点击选项不应立即提交')

  tree = mount.render()
  const selected = findAllNodes(tree, (n) => n.type === 'button'
    && String(n.props.className || '').includes('org-inbox__option--selected'))
  assert.strictEqual(selected.length, 1)
  assert.ok(textOf(selected[0]).includes('允许强推'))
  assert.strictEqual(selected[0].props['aria-pressed'], true)
  const submit = findButton(tree, '提交')
  assert.strictEqual(submit.props.disabled, false, '选中选项后提交应可用')
  await submit.props.onClick()
  assert.deepStrictEqual(calls, [['req-a', '允许强推']])
})

test('AO-007：输入自定义回复会清掉选项选中，仍需点「提交」', async () => {
  const calls = []
  const mount = mountInboxUi({
    inbox: sampleInbox(),
    sessionId: 'session-root',
    onAnswer: async (requestId, answer) => { calls.push([requestId, answer]); return { ok: true } },
  })
  let tree = mount.render()
  findButton(tree, '允许强推').props.onClick()
  tree = mount.render()
  const textarea = findAllNodes(tree, (n) => n.type === 'textarea')[0]
  assert.ok(textarea, '应渲染自定义回复输入框')
  textarea.props.onChange({ target: { value: '先补充一个追问' } })
  tree = mount.render()
  assert.strictEqual(findAllNodes(tree, (n) => n.type === 'button'
    && String(n.props.className || '').includes('org-inbox__option--selected')).length, 0, '输入文字后应清除选中')
  assert.strictEqual(calls.length, 0)
  await findButton(tree, '提交').props.onClick()
  assert.deepStrictEqual(calls, [['req-a', '先补充一个追问']])
})

test('AO-004/005：收件箱正文显示 detail 全文、代发标记与回复去向', () => {
  const row = inboxRow({
    requestId: 'req-delegated',
    originSlot: 'hrd',
    originSessionId: 'session-root',
    responsibleSlot: 'pm',
    detail: '## 背景\n这是完整方案。\n\n## 需要确认\n是否批准？',
  })
  const ui = loadInboxUi()
  const node = ui.InboxTab({
    inbox: { rows: [row], total: 1, pending: 1, waiting: 0, unread: 1, recentClosed: [], skipped: [] },
    sessionId: 'session-root',
  })
  const text = textOf(node)
  assert.ok(text.includes('## 背景'), '应显示 detail 全文')
  assert.ok(text.includes('是否批准？'), '应显示 detail 完整内容')
  assert.ok(text.includes('代发'), '应显示代发标记')
  assert.ok(text.includes('发给 老板（你）'), '发件人行应显示收件人')
  assert.ok(text.includes('回复将交给：pm'), '应显示回复将交给谁')
})

test('详情头 v1.4：邮件式发件人行使用 roster 角色名，状态/摘要/时间/等待在头部', () => {
  const ui = loadInboxUi()
  const row = inboxRow({ form: 'complex', blocking: true, cost: 500 })
  const nodes = [
    { slot: 'lead', role: 'HRD' },
    { slot: 'rd', role: '研发总监' },
    { slot: 'pm', role: '项目经理' },
    { slot: 'arch', role: '架构师' },
  ]
  const node = ui.InboxTab({
    inbox: { rows: [row], total: 1, pending: 1, waiting: 1, unread: 1, recentClosed: [], skipped: [] },
    sessionId: 'session-root',
    nodes,
  })
  const text = textOf(node)
  for (const need of ['待回复', '研发总监', 'rd', '发给 老板（你）', '已等 3 天', '复杂沟通', '阻塞', '花钱 ¥500', '回复将交给：研发总监（rd）', '答复后唤醒']) {
    assert.ok(text.includes(need), '详情头缺少：' + need)
  }
  const classes = classTextOf(node)
  assert.ok(classes.includes('org-inbox__detail-head'), '应有独立详情头')
  assert.ok(classes.includes('org-inbox__avatar'), '应有发件人头像字标')
  assert.ok(classes.includes('org-inbox__head-wait'), '应有已等标签')
})

test('详情头 v1.4：代发时发件人行标「代发」，回复去向显示原发起 → 责任角色', () => {
  const ui = loadInboxUi()
  const row = inboxRow({ originSlot: 'hrd', originSessionId: 'session-root', responsibleSlot: 'pm' })
  const nodes = [
    { slot: 'lead', role: 'HRD' },
    { slot: 'rd', role: '研发总监' },
    { slot: 'pm', role: '项目经理' },
  ]
  const text = textOf(ui.InboxTab({
    inbox: { rows: [row], total: 1, pending: 1, waiting: 0, unread: 1, recentClosed: [], skipped: [] },
    sessionId: 'session-root',
    nodes,
  }))
  assert.ok(text.includes('HRD'), '来源角色应显示 HRD（root 转 lead 的 role）')
  assert.ok(text.includes('代发'))
  assert.ok(text.includes('回复将交给：项目经理（pm）'))
  assert.ok(text.includes('原发起 hrd → pm'))
})

test('AO-009：复杂沟通显示「先深谈（推荐）」入口，点击进入深谈且不直接答复', async () => {
  const consulted = []
  const answered = []
  const complexRow = inboxRow({
    requestId: 'req-complex',
    summary: '整体方向还比较模糊',
    detail: '需要先讨论目标与取舍。',
    form: 'complex',
  })
  const mount = mountInboxUi({
    inbox: { rows: [complexRow], total: 1, pending: 1, waiting: 0, unread: 1, recentClosed: [], skipped: [] },
    sessionId: 'session-root',
    onAnswer: async (requestId, answer) => { answered.push([requestId, answer]); return { ok: true } },
    onConsult: async (topic) => { consulted.push(topic); return { ok: true } },
  })
  let tree = mount.render()
  assert.ok(textOf(tree).includes('复杂沟通'))
  const deep = findAllNodes(tree, (n) => n.type === 'button' && textOf(n).includes('先深谈（推荐）'))[0]
  assert.ok(deep, '复杂沟通应显示「先深谈（推荐）」选项')
  deep.props.onClick()
  assert.strictEqual(answered.length, 0, '点深谈入口不应提交答复')
  tree = mount.render()
  assert.ok(textOf(tree).includes('深谈主题'), '点击后应展开深谈面板')
  const start = findAllNodes(tree, (n) => n.type === 'button' && textOf(n).includes('发起深谈（fork 顾问）'))[0]
  assert.ok(start)
  await start.props.onClick()
  assert.deepStrictEqual(consulted, ['整体方向还比较模糊'], '默认深谈主题 = 请示 summary')
  assert.strictEqual(answered.length, 0)
})

test('AO-009：simple 请示不生成深谈推荐选项', () => {
  const ui = loadInboxUi()
  const text = textOf(ui.InboxTab({ inbox: sampleInbox(), sessionId: 'session-root' }))
  assert.ok(!text.includes('先深谈（推荐）'))
  assert.ok(text.includes('点击选项只选中'))
})
