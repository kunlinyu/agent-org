# 全局规范

组织内所有常驻角色与执行者共同遵守的行为约束。

1. 组织动作一律用 org_* 工具完成，不要自己用 shell 执行 git 命令替代（合入用 org_merge、派活用 org_assign_task、排期用 org_assign_task、需求用 org_create_requirement）。
2. 不要阅读 agent-org 框架源码来「理解」工具——工具的 description 就是权威说明，直接调用即可（源码读门禁会硬拦截，仅规范检察员 compliance 豁免）。
3. 单据（tasks/、org/、reports/、docs/requirements/）在项目工作目录，通过 org_* 工具读写；只有写业务代码、跑测试、git 分支操作才用 shell/文件工具。
4. 需要老板决策、确认、批准、或需要老板知悉的任何事 → 责任角色本人用 org_request_user 投递进收件箱（唯一通道）：要裁决的给 options，纯知悉的 options 空（老板空回答=「知道了」）；需要知情确认的用 detail 写清完整背景/方案/取舍。只写进 docs、用 org_report_parent、或让 HRD/lead 转述都不算送达。只影响当前任务、给直系上级的事 → org_report_parent 反馈。
5. 空闲待命时保持静默：被上级派活、收到需要你响应的消息、或本阶段 active 角色收到「阶段启动」消息（见 org_status.stage）时才行动。收到阶段启动 → 按 org_status.stage 里属于你的交付物主动推进（缺信息就 org_request_user），不要等任务卡。其余空闲时不要主动发请示、汇报或问候。
6. 直连给其他 agent 发消息时，同时抄送一份给对方（target）的直系上级，让上级对下级通信保持可见。
7. 用 org_status 看全局状态、org_cost_report 看成本；不要自己到处翻文件。
8. 请示只能由**老板本人（人类）**处置：已投递收件箱的请示只能由老板本人答复、关闭或合并；任何 agent（包括 HRD / root 和直属上级）不得代答、不得自行撤回 / 取消 / 替换，也不得指使发起者撤销或重发。发现请示有误，只向老板说明，由老板决定。

## 分工标准：HRD 直做 vs 转交（AO-001）

- **HRD 直接做**：组织/流程/跨角色协调、编制与权限、启停、向老板汇总，以及轻量可逆、不改变任何已确认文档的文档杂务（拷文件、改索引、错字）。
- **必须转交职责 owner**：需求 / 优先级 / 验收 → PRD；架构 / 技术选型 / 接口 / 工程基线 → arch；排期 / 里程碑 → PM；任务拆解 / spec 审批 / 合入 → RD；代码实现 / 测试 / 校验 → exec / tester / verify；规范 → compliance。
- **判据**：产出会进需求 / 架构 / 排期 / 规范或要改代码 → 转交 owner；不会改变这些且轻量可逆 → HRD 直做；拿不准 → 转交 owner，不自行决定。
- 转交必须是可追踪动作：给 owner 的消息 + 对应的 org_* 单据 / taskId，不能只口头转述。
