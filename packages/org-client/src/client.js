// org-client Client half：DSH 右侧边栏「总览」tab（阶段九 · 状态条界面）。
// Step 34 数据通道（先 mock，Step 36 接真实投影）；Step 35 面板骨架。
window.__ModuleLoader__.load({
  id: '@local/org-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const ORG_ID = '@local/org-client';
    const ORG_KIND = 'org-overview';

    // Step 34：状态条数据读取层（通道 seam）。
    // TODO(step36)：经 ctx.remote.workspaceFiles 读 org/requests/*.md（待办 + 最久等待），
    // 经 ctx.remote.sessionStatus 读 agent 状态（运行中 N · 空闲 M + 整体状态）。
    function readStatusbar(sessionId) {
      void sessionId;
      return {
        state: 'running', // running | paused | silent
        running: 3,
        idle: 7,
        resident: 9,
        pending: 2,
        oldestWait: '3 天',
      };
    }

    const STATE_LABEL = { running: '运行中', paused: '全面暂停', silent: '静默' };
    const STATE_DOT = { running: '#000', paused: '#fff', silent: '#888' };
    const TABS = ['编队/状态', '看板', '收件箱', '成本'];

    function OverviewBody(props) {
      const s = readStatusbar(props.sessionId);
      const pendingText = s.pending > 0 ? `待处理 ${s.pending} · 最久等待 ${s.oldestWait}` : '无待办';

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
        // 常驻状态条
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 16px', borderBottom: '1px solid #000', flexShrink: 0,
          },
        },
          h('span', { style: { fontWeight: 'bold' } },
            h('span', {
              style: {
                display: 'inline-block', width: 9, height: 9, border: '1px solid #000',
                borderRadius: '50%', background: STATE_DOT[s.state] || '#000',
                marginRight: 6, verticalAlign: -1,
              },
            }),
            STATE_LABEL[s.state] || s.state,
          ),
          h('span', null, `运行中 ${s.running} · 空闲 ${s.idle}（共 ${s.resident} 常驻）`),
          h('span', { style: { fontWeight: 'bold' } }, pendingText),
        ),
        // 4 个自定义 tab（骨架，阶段十~十三逐个实现内容）
        h('div', { style: { display: 'flex', borderBottom: '1px solid #000', flexShrink: 0 } },
          TABS.map((label, i) => h('span', {
            key: label,
            style: {
              padding: '6px 14px', fontSize: 13, borderRight: '1px solid #000',
              ...(i === 0 ? { fontWeight: 'bold', background: '#000', color: '#fff' } : {}),
            },
          }, label)),
        ),
        // 内容占位
        h('div', {
          style: { padding: '40px 16px', textAlign: 'center', fontSize: 13, color: '#555', flex: 1 },
        }, '各 tab 内容（阶段十~十三逐个实现，此处占位）'),
      );
    }

    function OverviewTitle(props) {
      const { useTabInfo } = props;
      const { tab } = useTabInfo();
      return tab.title;
    }

    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: ORG_ID,
          kind: ORG_KIND,
          priority: 'extension',
          title: () => '总览',
          guide: [{
            id: 'overview',
            order: 1,
            title: () => '总览',
            description: () => '组织状态、待办、看板、收件箱、成本',
          }],
        }), 'org-client: 总览 tab 类型');
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab', key: ORG_ID },
          OverviewBody,
        )), 'org-client: 总览 tab body');
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab.title', key: ORG_ID },
          OverviewTitle,
        )), 'org-client: 总览 tab title');
      },
    };
  },
});
