# agent-org 开发协作约定

> 本文件是给**每一个新会话**的入口 + 干活约定。开始任何工作前，先按「入口」走一遍，恢复上下文。

## 入口（新会话第一步）

1. 读 `docs/06-开发进展.md` 顶部的「总进度」表 → 确认当前完成到第几步、下一步是什么。
2. 读 `docs/03-实施计划.md` 里对应 Step 的「实现 + 验收」。
3. 需要设计细节时，读 `docs/02-实现方案.md` 对应章节。
4. 用三句话复述你理解的「目标 + 约束 + 验收」，等用户确认后再动手。

> **进度真相源 = `docs/06-开发进展.md`**。本文件或 README 里的进度描述可能滞后，一律以 06 为准。
>
> 最近进度快照（截至本文件最后更新）：**Step 1–17 已完成（全链路联调第一/二层 + DSH 0.3.0-rc.4 兼容性 + 静默验证），下一步是 Step 18（停滞/漂移通知落地，阶段四）**。

## 仓库规则

- 本仓库已进入**实现阶段**（不再只是需求阶段），已有可执行代码。
- 需求变更 → `docs/01-需求说明书.md`（同步版本号与日期）。
- 设计决定 → `docs/02-实现方案.md`（留结论记录，不混进需求文档）。
- **开发进展 → `docs/06-开发进展.md`**（每完成一个 Step 或关键决策都要更新总进度表 + 记录）。
- **commit 信息前缀规范**：`feat(stepN)`（功能）/ `fix(stepN)`（修复）/ `docs(stepN)`（文档）/ `refactor(scope)`（重构）/ `chore`（杂项），一律带 step 号或 scope；不要出现无前缀的裸描述（如 `rename: ...`）。
- 未决事项 → 需求说明书第 18 节（解决后移除，不散落）。
- **UI 界面类 Step（阶段九~十四，Step 34–52）的设计与验收 → `docs/10-UI约定.md`**（开发前先出黑白 HTML 原型并经确认；验收对照原型）。

## 开发闭环（每个 Step 怎么走）

1. 复述该 Step 的目标、约束、验收标准（3~6 行）。
2. 动手实现。
3. 跑验收——优先 `pnpm test:contract` 单测/契约测试；能用单测覆盖的不要依赖动态验证。
4. 验收通过后 `git commit`（信息带 step 号，如 `feat(step5): ...`）。
5. 更新 `docs/06-开发进展.md` 的总进度表 + 该 Step 记录。
6. `git push`，然后汇报「改了什么 / 怎么验证 / 剩余风险」。

**协作节奏**：每完成一个 Step 就**停下汇报，等用户确认后再进下一个 Step**，不要自动往下跳。

## 环境约定

- **node / pnpm 不在系统 PATH**：用 `load_workspace_dependencies` 工具拿绝对路径（返回 `node`、`pnpm` 字段），用这些路径调用。不要假设裸 `node` / `pnpm` 命令可用。
- **`.devshim/pnpm.cmd`**（gitignored）：把 pnpm 包装成可执行命令的 shim，内容含**机器相关的绝对路径**，换电脑需按新路径重建；人类环境有全局 node/pnpm 时无需它。
- **验证命令**：
  - `pnpm build`：三包构建（org-presets 校验、org-core / org-client 走 tsc）。
  - `pnpm test:contract`：契约 + 单测（glob 匹配 `tests/contract/*.test.mjs`）。
- **`dist/` 不入库**（gitignored）：`install_bundle` 装插件前**必须先 `pnpm build`**，否则找不到 `dist/index.js`。
- **沙箱 EPERM**：`workspace-write` 模式下 `pnpm -r run build` / `node --test` 会报 `EPERM`（沙箱禁用命名管道，pnpm/node 内部 spawn 子进程用 pipe 捕获输出）；`danger-full-access` 下解除。**项目脚本保持标准写法，不要为沙箱去改脚本**。
- **pnpm 无 TTY 报错**：`pnpm install` 在无 TTY 下可能报 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`，设环境变量 `CI=true` 重跑。

## DSH 集成关键坑（已踩过，务必遵守）

1. **Host 插件访问 Service 必须声明 `export const inject = [...]`**，否则激活报 `cannot get property "xxx" without inject`。org-core 目前需要：`subagents`、`timer`、`storageDomain`、`tools`、`sessions`、`workingDirectory`、`agents`。
2. **spawn 子代理的 `parent` 必须拿 live agent**：用 `agents.get(parentId)`，传 `{ id }` 会报 `subagent creation requires the exact live parent agent`。
3. **`maxDepth` 恒传 `MAX_DEPTH`（=3）**，不要按 `slot.depth` 递减，否则报 `subagent depth 2 exceeds maxDepth 1`。
4. **`agent/created` 时 `namesOf` 不可用**（抛 `agent has no active runtime owner`）：用 `sessions.get(id).header.origin` 判 root/子代理（`origin === 'subagent'` 即子代理）。
5. **项目声明 = 会话 cwd 下有 `org/layout.yml`**：有则触发 `ensureRoster` 建树，无则只有 DSH 默认设施、不建树。
6. **真实建树需「新开会话 + cwd 指向项目目录」**：`ensureRoster` 挂在 `agent/created` 事件上，已存在的旧会话不会再次触发。动态验证要用户配合新开会话（测试目录：`agent-org/demo-project`，gitignored）。
7. **运行时安装的 link 包可能变 `absent`**：DSH 重启后，`install_bundle` 用本地目录 link 的包会失效（Config 状态 `absent`），需重新 `remove_bundle` + `install_bundle`。
8. **bundle 分发走插件安装机制**：正式分发用 `install_bundle` 的 git URL（monorepo 需 `path:` 指向子包，如 `...agent-org.git#<commit>&path:packages/org-core`）或 npm registry，**不走手动 git clone**。框架走插件安装、项目走 git clone，两者分离。
9. **Step 17 类动态验证必须「全新会话」，禁止 resume 旧会话**：DSH 重启后 resume 的 roster，`agents.get(rdId)` 拿不到 live agent（resumed 子代理不在 `ctx.agents` 注册表），`org_spawn_executor` 报「仅限 rd 或 root」。resume 场景是 Step 33（跨重启恢复）的范畴，Step 17 单会话闭环不覆盖它。
10. **Host→Client 通道**：运行/空闲（活体 agent 状态）走客户端 `useSessionStatus`（slot 标准 hook，Host 以 `api-session/status` 事件推送，纯内存 IPC）；其余面板数据（待办/漂移/草案/静默/编队树/看板）**只能在内存中计算并经内存通道传给 Client**（Host 用 `connection.rpc.handle('/agent-org')` 注册，Client 用 `connection.rpc.call` 取，每次从项目 git 原文件现算）。**禁止用点开头的文件（如 `org/.status.json`）记录或缓存面板数据；项目 git 原文件是唯一事实源，投影不落盘。**
11. **动手实现前先确认 DSH 原生是否已有现成能力**（`cordis_inspect` 查 Service/Event/Slot + 读 DSH 源码）：避免重复造轮子。教训：Step 36 选「写文件快照」作 Host→Client 通道，Step 40 才发现 DSH 已内置 `session-status` 服务（`api-session/status` 事件推送），推倒重来；子 tab 样式也因没先对齐「原生 tab 长啥样」返工三轮。**先 spike 原生能力，再动手。**

## 当前框架结构速览

- 三个包（在 `packages/` 下）：
  - `@local/org-presets`：纯 YAML bundle，声明通用 preset `org-agent`。
  - `@local/org-core`：Host 插件（adapter 收口 + roster 建树 + requests/tools 工具，后续加 projections/gates/clock/cost）。
  - `@local/org-client`：Client 插件（目前空壳，收件箱等界面 Step 34 起，阶段九~十四）。
- `tests/contract/`：契约测试（`v1-v7.test.mjs` + 各模块单测）+ `fixtures/dsh-contract.json`（DSH API 契约基线，锁定 0.3.0-rc.4）。
- 测试项目目录：`demo-project/`（gitignored，含 `org/layout.yml`，用于手动验证建树）。
