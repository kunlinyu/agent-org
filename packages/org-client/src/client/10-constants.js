    const ORG_ID = '@local/org-client';
    const ORG_KIND = 'org-overview';

    const STATE_LABEL = { running: '运行中', paused: '全面暂停', silenced: '静默' };
    // 状态点颜色：运行中=success、全面暂停=warn、静默=idle（这三色是官方 alias token）。
    const STATE_COLOR = {
      running: 'var(--dsw-alias-state-success-primary)',
      paused: 'var(--dsw-alias-state-warn-primary)',
      silenced: 'var(--dsw-alias-state-idle-primary)',
    };
    const DISPLAY_LABEL = { running: '运行中', waiting: '等待老板', idle: '空闲' };
    const DISPLAY_COLOR = {
      running: 'var(--dsw-alias-state-success-primary)',
      waiting: 'var(--dsw-alias-state-warn-primary)',
      idle: 'var(--dsw-alias-state-idle-primary)',
    };
    const TABS = ['编队/状态', '看板', '收件箱', '成本'];
    // 各 tab 占位内容（阶段十一~十三逐个替换为真实组件；编队/状态已由 RosterTab 实现）。
    const TAB_CONTENT = {
      '看板': '需求 / 任务 / 报告（阶段十一，Step 41–44 实现）',
      '收件箱': '邮箱式收件箱（阶段十二，Step 45–48 实现）',
      '成本': '成本总览 + 明细（阶段十三，Step 49–50 实现）',
    };