// tools-schema 契约测试：遍历所有 org_* 工具的 output.schema，确保 type 是 DSH 原生 JSON Schema 支持的类型。
// 防复发：Step 8 曾误用 type:'json'（dsh-tools 作者 DSL 语法），导致 tools.register 抛错、org-core 整体 failed。
import { test } from 'node:test'
import assert from 'node:assert'
import { registerRequestTools } from '../../packages/org-core/dist/requests/tools.js'
import { registerTaskTools } from '../../packages/org-core/dist/tasks/tools.js'
import { registerExecutorTools } from '../../packages/org-core/dist/executors/tools.js'
import { registerOpsTools } from '../../packages/org-core/dist/ops/tools.js'
import { registerRequirementTools } from '../../packages/org-core/dist/requirements/tools.js'
import { registerTodoTools } from '../../packages/org-core/dist/todos/tools.js'
import { registerMergeTools } from '../../packages/org-core/dist/merge/tools.js'
import { registerClockTools } from '../../packages/org-core/dist/clock/index.js'
import { registerRuleTools } from '../../packages/org-core/dist/rules/tools.js'
import { registerStageTools } from '../../packages/org-core/dist/stage/index.js'

const VALID_TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null']

function captureDefs(registerFn) {
  const defs = []
  const adapters = {
    hooks: {
      registerTool: (def) => {
        defs.push(def)
        return () => {}
      },
    },
    sessions: { get: () => ({ header: { origin: 'subagent' } }) },
    subagent: { namesOf: () => ({ self: 'rd' }), resolveName: async () => 'x' },
    workingDirectory: { ensure: async () => 'x' },
  }
  registerFn(adapters)
  return defs
}

function assertSchemaNode(node, path) {
  if (!node || typeof node !== 'object') return
  if (node.type !== undefined) {
    assert.ok(VALID_TYPES.includes(node.type), `${path}: type 非法 "${node.type}"`)
  }
  for (const [k, v] of Object.entries(node.properties ?? {})) {
    assertSchemaNode(v, `${path}.${k}`)
  }
  if (node.items) assertSchemaNode(node.items, `${path}[]`)
  if (node.oneOf) node.oneOf.forEach((b, i) => assertSchemaNode(b, `${path}.oneOf[${i}]`))
}

const MODULES = [
  ['requests', registerRequestTools],
  ['tasks', registerTaskTools],
  ['executors', registerExecutorTools],
  ['ops', registerOpsTools],
  ['requirements', registerRequirementTools],
  ['todos', registerTodoTools],
  ['merge', registerMergeTools],
  ['clock', registerClockTools],
  ['rules', registerRuleTools],
  ['stage', registerStageTools],
]

for (const [name, fn] of MODULES) {
  test(`${name} 工具的 output.schema 只用 DSH 支持的 type`, () => {
    const defs = captureDefs(fn)
    assert.ok(defs.length > 0, `${name} 应注册工具`)
    for (const def of defs) {
      assert.ok(def.output && def.output.schema, `${def.name} 应有 output.schema`)
      assertSchemaNode(def.output.schema, def.name)
    }
  })
}
