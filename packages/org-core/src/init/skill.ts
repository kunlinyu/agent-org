// init/skill：org-init skill（Step 21，只引导不执行的五步 onboarding 话术）。
// 以 runtime skill 注册进 DSH 的 skills 注册表（随 org-core 插件分发，不依赖文件系统扫描目录）。

/** ctx.skills 的最小接口（dsh-skill SkillRegistry.register 的 runtime skill 形态）。 */
export interface SkillRegistry {
  register(skill: {
    name: string
    description: string
    source: string
    content: string
    whenToUse?: string
    invocation?: { modelInvocable: boolean; userInvocable: boolean }
  }): () => void
}

/** org-init skill 定义（name/description 决定它在 available_skills 里的呈现）。 */
export const ORG_INIT_SKILL = {
  name: 'org-init',
  description:
    'Guide HRD through agent-org project initialization: a five-step onboarding (detect, collect config, expand/clone templates, build roster, inject norms). It only guides; org_bootstrap performs the deterministic work.',
  source: 'org-core',
  content: [
    '# agent-org 项目初始化',
    '',
    '引导 HRD 完成 agent-org 项目初始化（五步 onboarding）。本 skill 只引导、不执行：所有确定性动作（展开模板 / clone / 建树）由 org_bootstrap 工具完成，不要自己用 shell 做 git clone 或复制模板。',
    '',
    '## 五步流程',
    '',
    '1. **检测**：确认当前工作目录是否已初始化——存在 org/layout.yml 即已初始化，停止引导。',
    '2. **收集配置**：向用户问清两项：',
    '   - 项目仓库 git 地址（全新项目 = 本地新建，省略）',
    '   - 团队规范仓库 git 地址（全新 = 本地新建，省略）',
    '   三场景：全新项目（两仓库都本地新建）、已有项目（给项目仓库地址）、已有团队规范仓库（给团队规范地址）。',
    '3. **展开 / 克隆**：调用 org_bootstrap，传 projectRepo / teamRepo 两参（省略 = 本地新建并展开内置模板，含 roles seed）。',
    '4. **建树**：org_bootstrap 生成 org/layout.yml 后，由新开会话（cwd 指向项目目录）触发 ensureRoster 自动建树（lead + 8 常驻角色）。',
    '5. **注入**：读取团队规范仓库 rules/roles/ + 项目覆盖，经 agent.inject 注入（Step 23 起生效）。',
    '',
    '## 约束',
    '',
    '- 只引导：不要自己执行 git clone、模板展开、spawn——这些分别由 org_bootstrap 和 ensureRoster 完成。',
    '- local-first：团队规范 roles seed 只在首次初始化落盘，之后框架升级不覆盖本地。',
    '- 三场景分叉只在步骤 3：全新项目 = 本地新建两仓库；已有项目 = clone 后跳过展开；已有团队规范 = clone 后不重展开 seed。',
  ].join('\n'),
}

/** 向 skills 注册表注册 org-init skill，返回 disposer。 */
export function registerInitSkill(skills: SkillRegistry): () => void {
  return skills.register(ORG_INIT_SKILL)
}
