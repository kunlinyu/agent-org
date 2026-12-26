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

    function OverviewBody(props) {
      const s = readStatusbar(props.sessionId);
      return h(
        'div',
        { 'data-org-overview': '' },
        h('p', null, 'org 总览（数据通道就绪，Step 36 接真实投影）'),
        h('pre', null, JSON.stringify(s, null, 2)),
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
