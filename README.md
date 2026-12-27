# agent-org

让 **DeepSeek Harness（DSH）** 变成你的单人 AI 开发组织：你当老板，主对话是 HRD，团队由固定的角色槽位、按任务生灭的执行者和一条可审计的 git 单据流组成。

## 快速开始

需要 **DSH 0.3.0-rc.4**、Node.js ≥ 22.13、pnpm 11.28.5（当前 Windows 验证）。

```bash
pnpm install
pnpm build            # 必须先构建；dist/ 不入库
pnpm test:contract
```

在 DSH 的 **Plugins** 页依次安装并启用这三个本地目录，然后重载/重启：

1. `packages/org-presets`
2. `packages/org-core`
3. `packages/org-client`

本地目录装的是 link bundle，DSH 重启后可能变 `absent`，重新启用即可；给别人用的稳定方式是带 commit 和 `path:` 的 git URL（三个包目前未发布 npm）。

**开始一个项目**：准备项目目录，开一个 cwd 指向它的 DSH 会话，在主对话说「初始化 agent-org 项目」。`org-init` 会引导 HRD 调 `org_bootstrap`（省略仓库参数 = 本地展开模板），立即建好 **lead + 8 个常驻角色**。随后打开右侧 `agent-org`。

## 你会看到什么

- **主对话**：和 HRD / lead 自然语言沟通，像老板一样下指令、拍板。
- **右侧 `agent-org`**：一个 tab 内的四个子页——
  - **编队/状态**：谁在运行、谁在等老板、谁空闲；点角色可跳到对应会话。
  - **看板**：活跃需求、任务、milestone、最近汇报；可筛选、排序、展开。
  - **收件箱（唯一可写）**：回复选项或自定义文本、深谈、勾选多条合并答复；答复后会唤醒发起会话。
  - **成本**：总成本、预算/余额、按 **agent / 模型 / 任务** 三种分组，可按成本或 tokens 排序并展开明细。
- **状态条**：全局运行状态、运行/空闲数量、待处理数，悬停看角色明细。

停机、恢复、编制 apply、规范沉淀等仍在主对话用自然语言通过 `org_*` 工具完成（需二次确认/放行），面板不提供这些按钮。

## 团队角色

```text
lead（HRD，root 主会话）
├─ rd 研发总监
│  ├─ arch 架构师
│  ├─ verify 校验者
│  ├─ tester 运行测试员
│  └─ exec-* 执行者（按任务建/销，独立 slot clone）
├─ pm 项目经理
├─ prd 产品经理
├─ compliance 规范检察员
└─ hr

advisor-* 深谈顾问（临时 fork，pro 档）
```

- `rd`：拆任务、派活、spawn/release 执行者、spec 审批、评审合入
- `pm`：排期、milestone、进度与停滞处理
- `prd`：需求、优先级、验收标准
- `compliance`：规范审查、规则卡片、提审批
- `hr`：组织诊断、成本、审计汇报

## 核心机制

- **事实都在 git**：`org/requests/*.md`、`org/todos/<slot>.md`、`org/merges/*.md`、`tasks/<taskId>/{task.md,spec.md}`、`reports/<taskId>/*.md`、`docs/requirements/*.md`、`rules/`。
- **面板数据不落盘**：Host 每次经 `connection.rpc` 从 git 单据和活体会话内存现算；running/idle 由 Client 的 `useSessionStatus` 读取。
- **组织闭环**：请示 → 收件箱 → 回答回流；任务 → spec 门禁 → 执行 → 测试/校验 → rd 合入。写操作后自动 git commit 并通知相关会话。
- **上下文**：决策者不压缩；达到 50% 且空闲时自动落库、重建同槽位新实例并读回私有待办。
- **恢复**：同机 DSH 重启会冷恢复常驻角色；DSH 的 session/catalog 不在项目 git 中（换机只恢复仓库单据，详见 `docs/09-备份恢复.md`）。

更多说明见 [docs/00-文档目录.md](docs/00-文档目录.md)。
