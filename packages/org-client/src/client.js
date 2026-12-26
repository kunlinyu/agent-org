// org-client Client half：DSH 右侧边栏「总览」tab（阶段九 · 状态条界面）。
// Step 34/35 通道 + 骨架；Step 36 真实待办数据（org/requests）；Step 37 组件交互。
window.__ModuleLoader__.load({
  id: '@local/org-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const ORG_ID = '@local/org-client';
    const ORG_KIND = 'org-overview';

    const STATE_LABEL = { running: '运行中', paused: '全面暂停', silent: '静默' };
    const STATE_DOT = { running: '#000', paused: '#fff', silent: '#888' };
    const TABS = ['编队/状态', '看板', '收件箱', '成本'];
    // 常驻槽位（与 org-core DEFAULT_LAYOUT 一致；Step 37 悬停角色明细的静态占位，真实 per-role 状态待接 roster）。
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

    // Step 36b：读 org-core 写的状态条快照 org/.status.json（单文件，零 client 侧重算）。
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
        pending: snap.pending ?? 0,
        oldestWait: oldestMs === null ? null : Math.max(0, Math.floor(oldestMs / 86400000)) + ' 天',
      };
    }

    function OverviewBody(props) {
      const { sessionId } = props;
      const [snapshot, setSnapshot] = React.useState(null);
      const [statsHover, setStatsHover] = React.useState(false);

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
        return h('div', { style: { padding: '40px 16px', textAlign: 'center', color: '#555' } }, '加载中…');
      }
      const s = snapshot;

      if (!s.project) {
        return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
          h('div', { style: { display: 'flex', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #000' } },
            h('span', { style: { fontWeight: 'bold' } },
              h('span', { style: { display: 'inline-block', width: 9, height: 9, border: '1px solid #000', borderRadius: '50%', background: '#888', marginRight: 6, verticalAlign: -1 } }),
              '未检测到项目（无 org/layout.yml）',
            ),
          ),
          h('div', { style: { display: 'flex', borderBottom: '1px solid #000', flexShrink: 0 } },
            TABS.map((label, i) => h('span', { key: label, style: { padding: '6px 14px', fontSize: 13, borderRight: '1px solid #000', ...(i === 0 ? { fontWeight: 'bold', background: '#000', color: '#fff' } : {}) } }, label)),
          ),
          h('div', { style: { padding: '40px 16px', textAlign: 'center', fontSize: 13, color: '#555', flex: 1 } }, '各 tab 内容（阶段十~十三逐个实现，此处占位）'),
        );
      }

      if (!s.ready) {
        return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
          h('div', { style: { display: 'flex', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #000' } },
            h('span', { style: { fontWeight: 'bold' } },
              h('span', { style: { display: 'inline-block', width: 9, height: 9, border: '1px solid #000', borderRadius: '50%', background: '#888', marginRight: 6, verticalAlign: -1 } }),
              '等待状态快照…',
            ),
          ),
        );
      }

      const pendingText = s.pending > 0
        ? `待处理 ${s.pending}` + (s.oldestWait ? ` · 最久等待 ${s.oldestWait}` : '')
        : '无待办';

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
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
          h('span', {
            style: { position: 'relative', cursor: 'default' },
            onMouseEnter: () => setStatsHover(true),
            onMouseLeave: () => setStatsHover(false),
          },
            `运行中 ${s.running} · 空闲 ${s.idle}（共 ${s.resident} 常驻）`,
            statsHover ? h('div', {
              style: {
                position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff',
                border: '1px solid #000', padding: '8px 12px', fontSize: 12, zIndex: 10,
                whiteSpace: 'nowrap', boxShadow: '0 1px 4px rgba(0,0,0,.2)',
              },
            }, (() => {
              const bySlot = {};
              (s.roles || []).forEach((r) => { bySlot[r.slot] = r.status; });
              return ROLES.map(([slot, role]) => {
                const st = bySlot[slot] ?? 'idle';
                return h('div', { key: slot, style: { display: 'flex', justifyContent: 'space-between', gap: 20 } },
                  h('span', { style: { fontWeight: 'bold' } }, slot),
                  h('span', { style: { color: '#555' } }, role),
                  h('span', { style: { color: st === 'running' ? '#000' : '#888' } }, st === 'running' ? '运行中' : '空闲'),
                );
              });
            })()) : null,
          ),
          h('span', { style: { fontWeight: 'bold' } }, pendingText),
        ),
        h('div', { style: { display: 'flex', borderBottom: '1px solid #000', flexShrink: 0 } },
          TABS.map((label, i) => h('span', {
            key: label,
            style: {
              padding: '6px 14px', fontSize: 13, borderRight: '1px solid #000',
              ...(i === 0 ? { fontWeight: 'bold', background: '#000', color: '#fff' } : {}),
            },
          }, label)),
        ),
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
