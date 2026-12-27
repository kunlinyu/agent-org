# agent-org

> 在 DeepSeek Harness（DSH）之上运行的单人 AI 开发组织：你是老板，主会话是 HRD，
> 团队由固定的角色槽位、按任务生灭的执行者和一条可审计的 git 单据流组成。

## 当前状态

截至 2026-12-27：

- 主线完成 **Step 1–50**（阶段〇~十三）；阶段十四的 Step 51–52（规范界面）已取消，客户端面板定为 **4 个子 tab**。
- 右侧边栏 `agent-org` 已提供：**状态条、编队/状态、看板、收件箱、成本**。
- 收件箱支持回复、深谈、合并；成本支持 agent / 模型 / 任务三种分组。
- 自动验证：`pnpm build` 通过，`pnpm test:contract` **245 tests 全绿**。
- 已知欠账：3 条未处理遗留、11 条技术债（[docs/07](docs/07-遗留台账.md)）。收尾 P1-1「决策者上下文自动重启」已实现并通过自动测试，实机动态验收仍待触发 50%。

> **进度真相源是 [docs/06-开发进展.md](docs/06-开发进展.md)**；本段是摘要，若不一致以 06 总进度表为准。

## 它是什么

- **组织编制**：默认 8 个常驻槽位（rd / pm / prd / compliance / hr / arch / verify / tester），由根会话（lead / HRD）协调；执行者 `exec-*` 按任务 spawn / release。
- **请示收件箱**：任意 agent 用 `org_request_user` 提交决策/知悉事项；老板在面板里回答，Host 用 `subagents.sendMessage` 唤醒发起会话。
- **可审计的真相源**：需求、任务卡、spec、报告、请示、待办、合并记录和规则都在项目 git；面板数据由 Host 经 `connection.rpc` 现算下发，**不写 `.status.json` 之类的状态快照**。
- **治理门禁**：spec 批后才允许执行者写代码；合入前要 test-passed 与 rd 评审；源码读、危险命令、合入纪律都有确定性门禁。
- **成本与上下文**：token 用量按 `prices.yml` 估算并显示预算/余额；决策者上下文达到 50% 且空闲时自动落库、重建同槽位实例并读回私有待办。

## 环境与兼容性

| 项目 | 口径 |
|---|---|
| DSH | **0.3.0-rc.4**（`tests/contract/fixtures/dsh-contract.json` 锁定；其他版本未验证） |
| Node.js | ≥ 22.13（当前验证 24.22.3） |
| pnpm | 11.28.5（见根 `package.json` 的 `packageManager`） |
| 平台 | 当前验证 Windows |
| 包位置 | `packages/org-presets`（纯 YAML preset）、`packages/org-core`（Host）、`packages/org-client`（Client） |

本机若没有全局 node/pnpm，用 DSH runtime 自带的 node 直接执行 pnpm 的 `pnpm.cjs`（例：`& "<runtime>\node\bin\node.exe" "<runtime>\pnpm\bin\pnpm.cjs" build`）；本机实际路径见 `docs/06-开发进展.md` 的「环境与验证约定」。

## 构建与测试

```bash
pnpm install
pnpm build            # org-presets 校验 + org-core / org-client 构建
pnpm test:contract    # tests/contract/*.test.mjs
pnpm chart            # 重新生成 analysis/code-growth.html（可选）
```

`dist/` 不入库；安装插件前必须先 `pnpm build`。

## 安装到 DSH

三个包各自声明了 `dsh.bundle.patch`，是三个可独立安装的 bundle：

1. 先在仓库根构建。
2. 在 DSH 的 **Plugins** 页依次安装并启用本地目录：
   - `packages/org-presets`（通用 preset `org-agent`）
   - `packages/org-core`（Host：工具、投影、门禁、clock、成本）
   - `packages/org-client`（Client：右侧边栏面板）
3. 按 DSH 提示重载或重启后，新开会话即加载 `org-agent`、`org_*` 工具和 `agent-org` 面板。

注意：

- 开发期从**本地目录**安装的 link bundle，在 DSH 重启后可能变为 `absent`；遇到时重新安装/启用即可。
- 给别人使用时用 DSH `install_bundle` 的 **git URL + commit + `path:`** 指向子包；目前三个包都是 `private: true` 的 `@local/*` 包，没有 npm registry 发布物。

## 第一次使用：初始化项目

1. 准备一个项目目录，打开 cwd 指向该目录的 DSH 会话（已有仓库可直接用）。
2. 在主对话里说「初始化 agent-org 项目」；`org-init` skill 会引导 HRD。
3. root 调 `org_bootstrap`：
   - 全新项目：两个参数都省略 → 本地展开项目模板 + 团队规范模板 + `org/layout.yml`，并立即建树 **lead + 8 个常驻角色**。
   - 已有项目/团队规范仓库：传 `projectRepo` / `teamRepo` 的 git 地址。
4. 打开右侧 `agent-org`，应能看到状态条与 4 个子 tab。

不需要手工复制模板或手动 spawn。DSH 的 root 固定名是 `lead`，默认编制定义在 `packages/org-core/src/roster/layout.ts`。

## 每天怎么用

1. 在 **主对话**里像老板一样用自然语言下指令、拍板；它就是 HRD / lead 会话。
2. 需要你裁决的事项会出现在右侧「收件箱」。面板只在这里提供写动作：
   - 选择选项，或写自定义文本；
   - 「深谈」：以 root 为提问者 fork 顾问（pro 档），对话合适时用自然语言结束并回填最终结论；
   - 「合并」：勾选 ≥2 条 pending，填理由，用同一草稿回答全部；原请示保留，另写 `org/merges/<mergeId>.md`。
3. 其余面板只读：
   - **状态条**：整体状态（运行中/全面暂停/静默）、运行/空闲统计、待处理数；悬停看按角色明细。
   - **编队/状态**：组织树、三态、漂移/草案提示，点击角色跳转会话。
   - **看板**：活跃需求、任务、milestone、最近汇报；可筛选/排序/展开；仓库路径可点击复制。
   - **成本**：总成本、预算/余额、Token 用量、agent / 模型 / 任务三种分组；按成本或 tokens 降序，可展开四桶明细。
4. 需要停机、恢复、编制 apply、规范沉淀等，仍在主对话用自然语言走 `org_*` 工具（二次确认/放行），面板不提供对应按钮。

### 角色速览

| 槽位 | 职责 |
|---|---|
| `lead`（root，主会话） | HRD / 老板：发起、放行、审计 |
| `rd` | 研发总监：拆任务、派活、spawn/release 执行者、spec 审批、评审合入 |
| `pm` | 项目经理：排期、milestone、进度与停滞处理 |
| `prd` | 产品经理：需求、优先级、验收标准 |
| `compliance` | 规范检察员：审查规范、规则卡片、提审批 |
| `hr` | HR：组织诊断、成本、审计汇报 |
| `arch` / `verify` / `tester` | 架构、代码校验、测试报告（挂 rd 下） |
| `exec-*` | 执行者（按任务建/销，独立 slot clone） |
| `advisor-*` | 深谈顾问，临时 fork，pro 档 |

## 数据与运行机制

- **项目真相源**：`org/layout.yml`、`org/requests/*.md`、`org/todos/<slot>.md`、`org/merges/*.md`、`org/tools.yml`、`tasks/<taskId>/{task.md,spec.md}`、`reports/<taskId>/*.md`、`docs/requirements/*.md`、`rules/`。
- **面板通道**：Host 用 `connection.rpc.handle('/agent-org', ...)`；Client 用 `connection.rpc.call(...)`。`panel` / `inboxDetail` / `answer` / `consult` / `mergeRequests`；仅 owner，每次现算。
- **活体状态**：running/idle 由 Client 的 `useSessionStatus` 读；其余面板数据来自 Host 投影。
- **git 审计**：写操作后 `applyWriteEffects` 做 `git add -A` + commit，并通知相关会话。
- **重启恢复**：同机 DSH 重启时，`ensureRoster` 用持久化的 `listDescendants` 冷恢复常驻角色；进程内句柄重新登记。DSH 的 session/subagent catalog 不在项目 git 中（见 [docs/09-备份恢复.md](docs/09-备份恢复.md)）。
- **上下文策略**：决策者不压缩；≥50% 且空闲时自动 `commitWorktree` → 新实例（新 name + 原槽位 label，不 fork）→ dispose 旧实例；实例启动失败保留旧实例；running 时等待。
- **门禁**：spec、命令/合入、源码读；模型分档；`org_*` 工具共 24 个（见 `docs/02-实现方案.md` §5）。

## 已知遗留

见 [docs/07-遗留台账.md](docs/07-遗留台账.md)：

- 未处理 3 条：`slots clone` 基点错误、文件瞬时抖动、V6 峰值 16 容量实测。
- 技术债 11 条：drift 精确判定、clock 清理、门禁启发式、执行者门禁 fail-open、阈值可配、notify root、tools-schema 校验、resume 热更新、路径切片、源码读门禁、release 后 assignee 残留。
- 收尾 P1-1 上下文自动重启：实现/自动测试完成（245 tests），实机动态验收待触发 50%；详见 [docs/06](docs/06-开发进展.md)。

## 仓库结构

```text
packages/
  org-presets/        纯 YAML bundle：org-agent preset
  org-core/           Host 插件：adapter / roster / requests / tasks / gates / clock / cost / panel ...
  org-client/         Client 插件：src/client/00-header…90-footer → dist/client.js
tests/contract/       契约测试（node:test）
analysis/             代码增长分析（pnpm chart）
prototypes/           黑白 HTML 原型（阶段九~十三）
docs/                 需求、设计、计划、进展、遗留、UI 文档
```

## 开发与验证

- 实现约定见 [AGENTS.md](AGENTS.md)。
- 每个 Step 的详细验收和 commit 在 `docs/06-开发进展.md`；当前总计 245 tests。
- 进度表/步骤记录是历史流水，早期段落出现的 `org/.status.json`、`@Remote`、Team 接入等是当时方案；现行口径以 06 顶部表、最近的「通道返工」说明，以及 `docs/02` 的设计决定为准。
- 文档索引：[docs/00-文档目录.md](docs/00-文档目录.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [docs/00-文档目录.md](docs/00-文档目录.md) | 全部文档与 UI 原型的索引 |
| [docs/01-需求说明书.md](docs/01-需求说明书.md) | 需求基线（v1.14） |
| [docs/02-实现方案.md](docs/02-实现方案.md) | 实现方案与设计决定 |
| [docs/03-实施计划.md](docs/03-实施计划.md) | 实施计划：50 步、十四阶段（Step 51–52 已取消） |
| [docs/04-org-core-架构图.html](docs/04-org-core-架构图.html) | org-core 架构图 |
| [docs/05-org-client-架构图.html](docs/05-org-client-架构图.html) | org-client 架构图 |
| [docs/06-开发进展.md](docs/06-开发进展.md) | **开发进展：进度真相源** |
| [docs/07-遗留台账.md](docs/07-遗留台账.md) | 遗留项对账 |
| [docs/08-客户端面板产品需求.md](docs/08-客户端面板产品需求.md) | 客户端面板 PRD（状态条 + 4 子 tab） |
| [docs/09-备份恢复.md](docs/09-备份恢复.md) | 备份恢复与跨项目复用 |
| [docs/10-UI约定.md](docs/10-UI约定.md) | UI 原型设计与验收约定（阶段九~十三） |
| [docs/11-客户端面板UI设计.md](docs/11-客户端面板UI设计.md) | 客户端面板整体 UI 设计 |
