// org-init skill 契约测试：runtime skill 注册形态 + 内容完整性。
import { test } from 'node:test'
import assert from 'node:assert'
import { ORG_INIT_SKILL, registerInitSkill } from '../../packages/org-core/dist/init/skill.js'

test('registerInitSkill 注册 org-init runtime skill 并透传 disposer', () => {
  let captured = null
  const disposer = () => {}
  const skills = {
    register: (skill) => {
      captured = skill
      return disposer
    },
  }
  const r = registerInitSkill(skills)
  assert.strictEqual(r, disposer, '应透传 register 返回的 disposer')
  assert.strictEqual(captured.name, 'org-init')
  assert.ok(captured.description.length > 0, 'description 非空')
  assert.strictEqual(captured.source, 'org-core', 'source 必填（get 时 validateDefinition 校验）')
  assert.ok(captured.content.length > 0, 'content 非空')
})

test('org-init 内容含五步引导 + 指向 org_bootstrap（只引导不执行）', () => {
  assert.match(ORG_INIT_SKILL.content, /五步/, '应含五步 onboarding 引导')
  assert.match(ORG_INIT_SKILL.content, /org_bootstrap/, '应指向 org_bootstrap 完成确定性动作')
  assert.match(ORG_INIT_SKILL.content, /只引导/, '应声明只引导不执行')
})

test('name 符合 kebab-case 校验（isSkillName）', () => {
  assert.match(ORG_INIT_SKILL.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
})
