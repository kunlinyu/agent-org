// AO-006：DSH 右侧栏按会话独立；切到子智能体会话时自动打开 agent-org tab（openTab 同时展开列）。
import { test } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(
  new URL('../../packages/org-client/dist/client.js', import.meta.url),
  'utf8',
)

function loadPlugin() {
  let captured
  const window = { __ModuleLoader__: { load(def) { captured = def } } }
  new Function('window', SOURCE)(window)
  const React = { createElement: () => null, useState: () => [null, () => {}], useEffect: () => {} }
  return captured.factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  })
}

function makeSnapshot(initial) {
  let current = initial
  const listeners = new Set()
  return {
    getSnapshot: () => current,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    set(next) {
      current = next
      for (const fn of [...listeners]) fn()
    },
  }
}

function makeCtx(initialSession, tabs = [], projectFor = () => true) {
  const cleanups = []
  const opened = []
  const rpcCalls = []
  const mounted = makeSnapshot(initialSession)
  const openTabs = makeSnapshot(tabs)
  const ctx = {
    effect(fn) { const stop = fn(); if (typeof stop === 'function') cleanups.push(stop) },
    sidebarRightTabs: { register: () => () => {} },
    slots: { inject: (_name, cb) => cb(), register: () => () => {} },
    sidebarRight: {
      mounted,
      openTabs,
      openTab: (kind) => { opened.push(kind) },
    },
    connection: {
      rpc: {
        call: async (channel, method, payload) => {
          rpcCalls.push({ channel, method, payload })
          return { ok: true, value: { project: projectFor(payload.sessionId) } }
        },
      },
    },
    uiWorkspace: {},
  }
  const plugin = loadPlugin()
  return { ctx, plugin, mounted, openTabs, opened, rpcCalls, cleanups }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 20))

test('AO-006：切到未打开 agent-org tab 的子智能体会话 → 自动 openTab 一次', async () => {
  const c = makeCtx('root', [
    { sessionId: 'root', tabId: 't-root', kind: 'org-overview', contentId: 'guide' },
  ])
  assert.ok(c.plugin.inject.includes('sidebarRight'), '需要注入 sidebarRight 控制器')
  c.plugin.apply(c.ctx)
  await tick()
  assert.deepStrictEqual(c.opened, [], '主会话已有 tab，不重复打开')

  c.mounted.set('child-exec')
  await tick()
  assert.deepStrictEqual(c.opened, ['org-overview'], '子会话没有本 tab → 自动打开（openTab 同时展开列）')
  assert.ok(c.rpcCalls.some((x) => x.method === 'panel' && x.payload.sessionId === 'child-exec'))
})

test('AO-006：已有 agent-org tab 的会话不重复打开（保留用户手动收起/选定）', async () => {
  const c = makeCtx('child-a', [
    { sessionId: 'child-a', tabId: 't-child', kind: 'org-overview', contentId: 'guide' },
  ])
  c.plugin.apply(c.ctx)
  await tick()
  assert.deepStrictEqual(c.opened, [])
  assert.deepStrictEqual(c.rpcCalls, [], '已有 tab → 连探测 RPC 都不发')
})

test('AO-006：非 agent-org 项目的会话不自动打开本 tab', async () => {
  const c = makeCtx('other', [], (sessionId) => sessionId !== 'other')
  c.plugin.apply(c.ctx)
  await tick()
  assert.deepStrictEqual(c.opened, [])
  assert.ok(c.rpcCalls.some((x) => x.payload.sessionId === 'other'))
})
