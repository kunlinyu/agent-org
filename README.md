# agent-org

在 DSH（DeepSeek Harness）之上构建的**单人 AI 开发组织**框架。

一个人像老板一样，指挥一支约 10 个角色的 AI 团队推进复杂项目：所有需要拍板的事汇入收件箱，
裁决后对应 agent 立即恢复运行；反复出现的裁决沉淀为共识规则，使打扰自然变稀；
全部 agent 卡住时系统自然冷却，逐条回复后逐步恢复。

## 当前状态

**实现阶段**：Step 1–13 已完成并验证（工程骨架、adapter 契约、org-presets、roster 建树、requests 请示协议、tools 三批、projections、gates、clock/cost、需求单/待办、事件通知/git commit），另完成两轮重构（抽 shared 层、callerSlot 语义统一）。
下一步是 Step 14（合入门禁，阶段三）。

> **进度真相源是 [docs/06-开发进展.md](docs/06-开发进展.md)**，本节的描述可能滞后，以 06 的总进度表为准。

## 快速开始

### 环境

- 需要 Node.js 18+ 与 pnpm。
- monorepo 用 pnpm workspace 管理，三个包在 `packages/` 下。

### 构建与测试

```bash
pnpm install          # 装依赖（typescript、@types/node）
pnpm build            # 三包构建（org-presets 校验、org-core/org-client 走 tsc）
pnpm test:contract    # 契约 + 单测（tests/contract/*.test.mjs）
```

### 安装插件到 DSH

```bash
pnpm build            # 先构建（dist 不入库，install 前必须 build）
```

然后在 DSH 里通过 **Plugins** 页安装本地目录，或用 `plugin_manager` 的 `install_bundle` 指向：

- `packages/org-presets`（纯 YAML bundle，通用 preset `org-agent`）
- `packages/org-core`（Host 插件）
- `packages/org-client`（Client 插件）

正式分发走 `install_bundle` 的 git URL（monorepo 需 `path:` 指向子包）或 npm registry，不手动 clone。

### 手动验证建树（Step 4）

新开一个会话，工作目录设为 `agent-org/demo-project`（gitignored，含 `org/layout.yml`），会话创建时会自动 spawn 9 个角色（lead + rd/pm/prd/compliance/hr + rd 下的 arch/verify/tester）。

## 分析工具

`analysis/` 目录存放整体分析工具与报告（后续会逐步扩充），该目录本身不参与统计。

- 生成代码增长曲线：`pnpm chart` → 运行 `analysis/gen-growth.mjs`，按 commit 历史统计业务代码（.ts/.js/.mjs）、单元测试（tests/）、JSON、Markdown 四类文件的累计行数，并生成 `analysis/code-growth.html`（四条增长曲线，横轴为 commit 序号）。

## 文档

| 文档 | 内容 |
|---|---|
| [docs/00-文档目录.md](docs/00-文档目录.md) | 全部文档的索引与简介 |
| [docs/01-需求说明书.md](docs/01-需求说明书.md) | 需求基线：100+ 条编号化需求、验收标准、未决事项（v1.11） |
| [docs/02-实现方案.md](docs/02-实现方案.md) | 实现方案（定稿） |
| [docs/03-实施计划.md](docs/03-实施计划.md) | 实施计划：拓扑序 52 步、15 阶段、独立验收 |
| [docs/04-org-core-架构图.html](docs/04-org-core-架构图.html) | org-core 系统架构图 |
| [docs/05-org-client-架构图.html](docs/05-org-client-架构图.html) | org-client 系统架构图 |
| [docs/06-开发进展.md](docs/06-开发进展.md) | **开发进展台账：逐步实现记录、验收结果、commit 与遗留（进度真相源）** |
| [docs/07-遗留台账.md](docs/07-遗留台账.md) | 遗留项对账台账（按归属 Step 分组） |
| [docs/08-客户端面板产品需求.md](docs/08-客户端面板产品需求.md) | 客户端面板 PRD（4 tab + 状态条） |
| [docs/09-备份恢复.md](docs/09-备份恢复.md) | 备份恢复与跨项目复用清单（换机 git pull 恢复） |
| [docs/10-UI约定.md](docs/10-UI约定.md) | UI 原型设计与验收约定（阶段九~十四，黑白 HTML 原型 + 验收对照） |
| [docs/11-客户端面板UI设计.md](docs/11-客户端面板UI设计.md) | 客户端面板整体 UI 设计（入口/布局/右侧栏/原型） |

## 三条核心设计

1. **请示 vs 反馈** —— 只影响当前任务的事反馈给上级；会成为以后同类问题依据的事才请示老板。
   于是条目密度 ∝ 新增规范性决策的速度，打扰自然单调递减。
2. **一个上级 + 多个对接人** —— 直系上级能派活、能打断；非上级对接人只能提约束。
3. **代码物理隔离** —— 每个执行者槽位持有独立代码拷贝，push 到中心仓库由研发总监评审合入。
   并发不靠锁，靠隔离。

## 角色

```
HRD (root, 主会话)
├─ 研发总监
│   ├─ 架构师
│   ├─ 执行者 ×3（按任务建/销）
│   ├─ 校验者
│   └─ 运行测试员
├─ 项目经理
├─ 产品经理
├─ 规范检察员
└─ HR
```

## 未决

见需求说明书第 18 节。其中最关键的：研发总监是否成为单点瓶颈 —— 先跑一周，交 HR 用真实数据评估。
