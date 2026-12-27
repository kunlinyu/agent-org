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
    'events 时间线', '待回复', '选择一个选项', '深谈',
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
