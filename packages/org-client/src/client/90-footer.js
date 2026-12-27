    // apply 时绑定 ctx.remote / ctx.uiWorkspace，供组件闭包读取（模块级 mutable 变量，factory 仅运行一次）。
    let remoteRef = null;
    let uiWorkspaceRef = null;

    return {
      inject: ['slots', 'sidebarRightTabs', 'remote', 'remote.workspaceFiles', 'uiWorkspace'],
      apply(ctx) {
        remoteRef = ctx.remote;
        uiWorkspaceRef = ctx.uiWorkspace;
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: ORG_ID,
          kind: ORG_KIND,
          priority: 'extension',
          title: () => 'agent-org',
          guide: [{
            id: 'overview',
            order: 1,
            title: () => 'agent-org',
            description: () => '组织状态、待办、看板、收件箱、成本',
          }],
        }), 'org-client: agent-org tab 类型');
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab', key: ORG_ID },
          OverviewBody,
        )), 'org-client: agent-org tab body');
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab.title', key: ORG_ID },
          OverviewTitle,
        )), 'org-client: agent-org tab title');
      },
    };
  },
});