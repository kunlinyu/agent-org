// apply 时绑定 ctx.connection / ctx.uiWorkspace，供组件闭包读取（模块级 mutable 变量，factory 仅运行一次）。
    let connectionRef = null;
    let uiWorkspaceRef = null;

    return {
      inject: ['slots', 'sidebarRightTabs', 'connection', 'uiWorkspace', 'sidebarRight'],
      apply(ctx) {
        connectionRef = ctx.connection;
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
        // AO-006：DSH 的右侧栏布局是「每会话一份」的，新会话（例如子智能体）默认收起且没有本 tab；
        // 会话切进来后，若它是 agent-org 项目且还没有本 tab，就打开它（openTab 会同时展开列）。
        ctx.effect(() => {
          const sidebar = ctx.sidebarRight;
          let disposed = false;
          let seq = 0;
          let timer = null;

          const openOrgTabIfNeeded = (sessionId) => {
            if (!sessionId) return;
            const ticket = ++seq;
            if (timer !== null) { clearTimeout(timer); timer = null; }
            timer = setTimeout(async () => {
              timer = null;
              if (disposed || ticket !== seq || sidebar.mounted.getSnapshot() !== sessionId) return;
              const hasOrgTab = () => sidebar.openTabs.getSnapshot().some(
                (t) => t.sessionId === sessionId && t.kind === ORG_KIND,
              );
              if (hasOrgTab()) return;
              const view = await readPanel(connectionRef, sessionId, new AbortController().signal);
              if (!view || !view.project) return;
              if (disposed || ticket !== seq || sidebar.mounted.getSnapshot() !== sessionId) return;
              if (hasOrgTab()) return;
              try {
                sidebar.openTab(ORG_KIND);
              } catch {
                // best-effort：本会话的 store 尚未 adopt 时下一轮会话切换再试，不影响主流程。
              }
            }, 0);
          };

          const onMounted = () => { openOrgTabIfNeeded(sidebar.mounted.getSnapshot()); };
          const stop = sidebar.mounted.subscribe(onMounted);
          onMounted();
          return () => {
            disposed = true;
            seq += 1;
            stop();
            if (timer !== null) clearTimeout(timer);
          };
        }, 'org-client: 切换会话自动打开 agent-org tab（AO-006）');
      },
    };
  },
});
