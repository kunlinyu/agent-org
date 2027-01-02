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
    '## 先判断是否该初始化整个集群（先于五步）',
    '',
    '- 首条用户消息**不会**自动拉起集群。是否现在初始化整个集群，由 HRD 判断老板当前意图。',
    '- 如果老板只让先做前置工作（建分支、看代码、讨论方案等），先按他说的做；**不要调用 org_bootstrap 或 org_start_roster**。',
    '- 前置工作完成后，在合适的时机用 org_request_user 问老板「要不要初始化整个集群」：说明会按 org/layout.yml 启动哪些常驻角色、会唤醒它们，并给出选项（现在初始化 / 暂不初始化）。老板同意后再继续。',
    '- 如果老板这条消息已经明确要求现在初始化（例如「创建整个 agent-org 项目」），不必重复问，按下方五步继续。',
    '- 已有 org/layout.yml 但集群尚未启动：用 org_start_roster（两段式）——先无 confirm 预览，老板同意后 confirm=true；不要重新 org_bootstrap。',
    '',
    '## 五步流程',
    '',
    '1. **检测**：确认当前工作目录是否已初始化——存在 org/layout.yml 即已初始化，停止引导。',
    '2. **收集配置**：向用户问清两项：',
    '   - 项目仓库 git 地址（全新项目 = 本地新建，省略）',
    '   - 团队规范仓库 git 地址（全新 = 本地新建，省略）',
    '   三场景：全新项目（两仓库都本地新建）、已有项目（给项目仓库地址）、已有团队规范仓库（给团队规范地址）。',
    '3. **展开 / 克隆**：调用 org_bootstrap，传 projectRepo / teamRepo 两参（省略 = 本地新建并展开内置模板，含 roles seed）。',
    '4. **建树**：org_bootstrap 生成 org/layout.yml 后立即拉起整个集群（lead + 8 常驻角色）并通知 PM 起草首份阶段提案；只有在老板意图已确认要做整个初始化时才调用。',
    '5. **注入**：spawn 时读取团队规范仓库 rules/roles/ + 项目覆盖与全局规范，拼进子代理初始 prompt。',
    '',
    '## 约束',
    '',
    '- 只引导：不要自己执行 git clone、模板展开、spawn——这些分别由 org_bootstrap、org_start_roster 和 ensureRoster 完成。',
    '- local-first：团队规范 roles seed 只在首次初始化落盘，之后框架升级不覆盖本地。',
    '- 三场景分叉只在步骤 3：全新项目 = 本地新建两仓库；已有项目 = clone 后跳过展开；已有团队规范 = clone 后不重展开 seed。',
  ].join('\n'),
}

/** 向 skills 注册表注册 org-init skill，返回 disposer。 */
export function registerInitSkill(skills: SkillRegistry): () => void {
  return skills.register(ORG_INIT_SKILL)
}
