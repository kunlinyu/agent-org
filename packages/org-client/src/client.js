// org-client Client half：DSH 右侧边栏「总览」tab（阶段九 · 状态条界面）。
// 风格对齐原生：全部用 --dsw-alias-* 主题 token，自适应 light/dark。
window.__ModuleLoader__.load({
  id: '@local/org-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const ORG_ID = '@local/org-client';
    const ORG_KIND = 'org-overview';

    // 主题 token（--dsw-alias-*）：原生配色，light/dark 自适应。
    const T = {
      label: 'var(--dsw-alias-label-primary)',
      label2: 'var(--dsw-alias-label-secondary)',
      border: 'var(--dsw-alias-border-l1)',
      brand: 'var(--dsw-alias-brand-primary)',
      overlay: 'var(--dsw-alias-bg-overlay)',
      success: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      idle: 'var(--dsw-alias-state-idle-primary)',
    };

    const STATE_LABEL = { running: '运行中', paused: '全面暂停', silent: '静默' };
    // 运行中=绿(success)、全面暂停=黄(warn)、静默=灰(idle)。
    const STATE_COLOR = { running: T.success, paused: T.warn, silent: T.idle };
    const TABS = ['编队/状态', '看板', '收件箱', '成本'];
    // 各 tab 占位内容（阶段十~十三逐个实现）。
    const TAB_CONTENT = {
      '编队/状态': '目录树（阶段十，Step 38–40 实现）',
      '看板': '需求 / 任务 / 报告（阶段十一，Step 41–44 实现）',
      '收件箱': '邮箱式收件箱（阶段十二，Step 45–48 实现）',
      '成本': '成本总览 + 明细（阶段十三，Step 49–50 实现）',
    };
    // 常驻槽位（与 org-core DEFAULT_LAYOUT 一致，用于悬停角色明细的角色名映射）。
    const ROLES = [
      ['lead', 'HRD'], ['rd', '研发总监'], ['pm', '项目经理'], ['prd', '产品经理'],
      ['compliance', '规范检察员'], ['hr', 'HR'], ['arch', '架构师'], ['verify', '校验者'], ['tester', '运行测试员'],
    ];

    // 检测当前会话是否为 org 项目（workspace 下有 org/layout.yml）。
    async function isOrgProject(remote, sessionId, signal) {
      try {
        const listing = await remote.workspaceFiles.list(sessionId, 'org', signal);
        if (!listing.ok || !listing.value) return false;
        return listing.value.entries.some((e) => e.type === 'file' && e.name === 'layout.yml');
      } catch (err) {
        void err;
        return false;
      }
    }

    // 读 org-core 写的状态条快照 org/.status.json（单文件，零 client 侧重算）。
    async function readStatusbar(remote, sessionId, signal) {
      const project = await isOrgProject(remote, sessionId, signal);
      if (!project) return { project: false };
      let snap;
      try {
        const read = await remote.workspaceFiles.read(sessionId, 'org/.status.json', {}, signal);
        if (!read.ok || !read.value) return { project: true, ready: false };
        snap = JSON.parse(read.value.text);
      } catch (err) {
        void err;
        return { project: true, ready: false };
      }
      const oldestMs = typeof snap.oldestWaitMs === 'number' ? snap.oldestWaitMs : null;
      return {
        project: true,
        ready: true,
        state: snap.state,
        running: snap.running ?? 0,
        idle: snap.idle ?? 0,
        resident: snap.resident ?? 0,
        roles: snap.roles ?? [],
        pending: snap.pending ?? 0,
        oldestWait: oldestMs === null ? null : Math.max(0, Math.floor(oldestMs / 86400000)) + ' 天',
      };
    }

    function OverviewBody(props) {
      const { sessionId } = props;
      const [snapshot, setSnapshot] = React.useState(null);
      const [statsHover, setStatsHover] = React.useState(false);
      const [activeTab, setActiveTab] = React.useState(0);

      React.useEffect(() => {
        let alive = true;
        const controller = new AbortController();
        (async () => {
          const s = await readStatusbar(remoteRef, sessionId, controller.signal);
          if (alive) setSnapshot(s);
        })().catch(() => {});
        return () => { alive = false; controller.abort(); };
      }, [sessionId]);

      if (snapshot === null) {
        return h('div', { style: { padding: '40px 16px', textAlign: 'center', color: T.label2 } }, '加载中…');
      }
      const s = snapshot;

      const dot = (color) => h('span', {
        style: {
          display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
          background: color, marginRight: 6, verticalAlign: -1,
        },
      });

      // 状态条三段（按 project / ready 分支）。
      let segLeft, segMid, segRight;
      if (!s.project) {
        segLeft = h('span', { style: { fontWeight: 600, color: T.label } },
          dot(T.idle), '未检测到项目（无 org/layout.yml）');
        segMid = null;
        segRight = null;
      } else if (!s.ready) {
        segLeft = h('span', { style: { fontWeight: 600, color: T.label } },
          dot(T.idle), '等待状态快照…');
        segMid = null;
        segRight = null;
      } else {
        const stateColor = STATE_COLOR[s.state] || T.idle;
        segLeft = h('span', { style: { fontWeight: 600, color: stateColor } },
          dot(stateColor), STATE_LABEL[s.state] || s.state);
        segMid = h('span', {
          style: { position: 'relative', cursor: 'default', color: T.label2 },
          onMouseEnter: () => setStatsHover(true),
          onMouseLeave: () => setStatsHover(false),
        },
          `运行中 ${s.running} · 空闲 ${s.idle}（共 ${s.resident} 常驻）`,
          statsHover ? h('div', {
            style: {
              position: 'absolute', top: '100%', right: 0, marginTop: 4, background: T.overlay,
              border: '1px solid ' + T.border, padding: '8px 12px', fontSize: 12, zIndex: 10,
              whiteSpace: 'nowrap', boxShadow: '0 2px 8px rgba(0,0,0,.15)', borderRadius: 6,
            },
          }, (() => {
            const bySlot = {};
            s.roles.forEach((r) => { bySlot[r.slot] = r.status; });
            return ROLES.map(([slot, role]) => {
              const st = bySlot[slot] ?? 'idle';
              return h('div', { key: slot, style: { display: 'flex', justifyContent: 'space-between', gap: 20 } },
                h('span', { style: { fontWeight: 600, color: T.label } }, slot),
                h('span', { style: { color: T.label2 } }, role),
                h('span', { style: { color: st === 'running' ? T.success : T.idle } }, st === 'running' ? '运行中' : '空闲'),
              );
            });
          })()) : null,
        );
        segRight = h('span', { style: { fontWeight: 600, color: s.pending > 0 ? T.warn : T.label2 } },
          s.pending > 0
            ? `待处理 ${s.pending}` + (s.oldestWait ? ` · 最久等待 ${s.oldestWait}` : '')
            : '无待办');
      }

      // 共享 tabs（可切换）+ content。
      const tabs = h('div', { style: { display: 'flex', borderBottom: '1px solid ' + T.border, flexShrink: 0 } },
        TABS.map((label, i) => h('span', {
          key: label,
          onClick: () => setActiveTab(i),
          style: {
            padding: '8px 12px', fontSize: 13, cursor: 'pointer',
            color: i === activeTab ? T.label : T.label2,
            borderBottom: i === activeTab ? '2px solid ' + T.brand : '2px solid transparent',
            fontWeight: i === activeTab ? 600 : 400,
          },
        }, label)),
      );
      const content = h('div', {
        style: { padding: '32px 16px', textAlign: 'center', fontSize: 13, color: T.label2, flex: 1 },
      }, TAB_CONTENT[TABS[activeTab]]);

      return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderBottom: '1px solid ' + T.border, flexShrink: 0,
          },
        }, segLeft, segMid, segRight),
        tabs,
        content,
      );
    }

    function OverviewTitle(props) {
      const { useTabInfo } = props;
      const { tab } = useTabInfo();
      return tab.title;
    }

    // apply 时绑定 ctx.remote，供组件闭包读取（模块级 mutable 变量，factory 仅运行一次）。
    let remoteRef = null;

    return {
      inject: ['slots', 'sidebarRightTabs', 'remote', 'remote.workspaceFiles'],
      apply(ctx) {
        remoteRef = ctx.remote;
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
