// discussion 单元测试：顾问 prompt 组装 + 深谈 fork 参数。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildAdvisorPrompt, consult } from '../../packages/org-core/dist/discussion/service.js'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'org-discuss-'))
  mkdirSync(join(root, 'docs', 'requirements'), { recursive: true })
  writeFileSync(join(root, 'docs', 'requirements', 'req-1.md'), '# 需求1\n内容A', 'utf8')
  writeFileSync(join(root, 'docs', 'architecture.md'), '# 架构\n内容B', 'utf8')
  return root
}

function makeCtx(cwd) {
  return {
    cwd,
    callerId: 'session-root',
    callerIsRoot: true,
    callerSlot: 'hrd',
    callerAgent: { id: 'session-root' },
    now: () => new Date('2026-12-06T06:00:00.000Z').toISOString(),
  }
}

test('buildAdvisorPrompt 含 persona + 主题 + 需求 + 架构', () => {
  const dir = makeProject()
  try {
    const prompt = buildAdvisorPrompt(dir, '讨论主题X')
    assert.ok(prompt.includes('顾问'), '含顾问 persona')
    assert.ok(prompt.includes('讨论主题X'), '含讨论主题')
    assert.ok(prompt.includes('内容A'), '含需求')
    assert.ok(prompt.includes('内容B'), '含架构')
    assert.ok(prompt.includes('多轮'), '应要求多轮对话')
    assert.ok(prompt.includes('最终结论'), '结束时应产出最终结论')
    assert.ok(prompt.includes('回填主对话'), '只有结论回填主对话')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('consult fork 顾问：provider=fork / delivery=parent / model=pro / parent=caller', async () => {
  const dir = makeProject()
  try {
    const spawned = []
    const adapters = {
      subagent: {
        startActivation: async (spec) => {
          spawned.push(spec)
          return { childId: 'advisor-session', name: spec.name, result: Promise.resolve({}), dispose: async () => {} }
        },
      },
    }
    const r = await consult(makeCtx(dir), adapters, { topic: '讨论X' })
    assert.strictEqual(r.ok, true)
    assert.strictEqual(spawned.length, 1)
    const spec = spawned[0]
    assert.strictEqual(spec.provider, 'fork', 'provider=fork 继承父上下文')
    assert.strictEqual(spec.delivery, 'parent', 'delivery=parent 回填结论')
    assert.strictEqual(spec.agentOptions.model, 'deepseek-v4-pro', '顾问用 pro 档')
    assert.strictEqual(spec.agentOptions.reasoningEffort, 'high', '顾问默认强度 high')
    assert.ok(spec.name.startsWith('advisor-'), '名字 advisor-<时间戳>')
    assert.strictEqual(spec.parent.id, 'session-root', 'parent=问题提出者（caller）')
    assert.strictEqual(spec.agentPreset, 'org-agent')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
