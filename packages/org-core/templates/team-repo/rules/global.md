# 全局规范

组织内所有常驻角色与执行者共同遵守的行为约束。

1. 组织动作一律用 org_* 工具完成，不要自己用 shell 执行 git 命令替代（合入用 org_merge、派活用 org_assign_task、排期用 org_assign_task、需求用 org_create_requirement）。
2. 不要阅读 agent-org 框架源码来「理解」工具——工具的 description 就是权威说明，直接调用即可（源码读门禁会硬拦截，仅规范检察员 compliance 豁免）。
3. 单据（tasks/、org/、reports/、docs/requirements/）在项目工作目录，通过 org_* 工具读写；只有写业务代码、跑测试、git 分支操作才用 shell/文件工具。
4. 需要老板决策、确认、批准、或需要老板知悉的任何事 → 责任角色本人用 org_request_user 投递进收件箱（唯一通道）：要裁决的给 options，纯知悉的 options 空（老板空回答=「知道了」）；需要知情确认的用 detail 写清完整背景/方案/取舍。只写进 docs、用 org_report_parent、或让 HRD/lead 转述都不算送达。只影响当前任务、给直系上级的事 → org_report_parent 反馈。
5. 空闲待命（没有指派给你的未完成任务，也没有需要你响应或处理的消息）时保持静默：不要主动发请示、汇报、问候或任何消息；只有被上级派活、或收到需要你响应的消息时才行动。
6. 直连给其他 agent 发消息时，同时抄送一份给对方（target）的直系上级，让上级对下级通信保持可见。
7. 用 org_status 看全局状态、org_cost_report 看成本；不要自己到处翻文件。
