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

    // 解析 org 请求单 YAML frontmatter：提取 status / createdAt（够用即可，不做完整 YAML）。
    function parseRequestFrontmatter(text) {
      const head = /^---\s*\n([\s\S]*?)\n---/.exec(text);
      const fm = head ? head[1] : text;
      const status = (/^status:\s*(\S+)/m.exec(fm) || [])[1];
      const createdAt = (/^createdAt:\s*(\S+)/m.exec(fm) || [])[1];
      return { status, createdAt };
    }

    // 等待天数（毫秒差 → 整天，向下取整，负值钳 0）。
    function waitDays(createdAt, now) {
      if (!createdAt) return null;
      const t = Date.parse(createdAt);
      if (Number.isNaN(t)) return null;
      return Math.max(0, Math.floor((now - t) / 86400000));
    }

    // Step 36：真实读取收件箱待办——列 org/requests/*.md，读 frontmatter，数 pending + 最久等待。
    // 路径统一走 workspace 相对路径（后端按 session 解析）；读失败降级为「无待办」，不抛错。
    async function readInbox(remote, sessionId, signal) {
      let pending = 0;
      let oldestDays = null;
      try {
        const listing = await remote.workspaceFiles.list(sessionId, 'org/requests', signal);
        if (!listing.ok || !listing.value) return { pending, oldestDays };
        const files = listing.value.entries.filter((e) => e.type === 'file' && e.name.endsWith('.md'));
        const now = Date.now();
        for (const f of files) {
          const read = await remote.workspaceFiles.read(sessionId, 'org/requests/' + f.name, {}, signal);
          if (!read.ok || !read.value) continue;
          const { status, createdAt } = parseRequestFrontmatter(read.value.text);
          if (status !== 'pending') continue;
          pending += 1;
          const d = waitDays(createdAt, now);
          if (d !== null && (oldestDays === null || d > oldestDays)) oldestDays = d;
        }
      } catch (err) {
        // 非 org 项目 / 读取失败 → 待办归零，不抛错。
        void err;
      }
      return { pending, oldestDays };
    }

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

    // 状态条快照：待办走真实投影；agent 统计暂 mock（TODO step36b：接 roster + 运行态）。
    async function readStatusbar(remote, sessionId, signal) {
      const project = await isOrgProject(remote, sessionId, signal);
      if (!project) return { project: false };
      const { pending, oldestDays } = await readInbox(remote, sessionId, signal);
      return {
        project: true,
        state: 'running', // TODO: 接 computeExecutionState（running/paused/silent）
        running: 3, // TODO: 接 roster 运行态计数
        idle: 7,
        resident: 9,
        pending,
        oldestWait: oldestDays === null ? null : oldestDays + ' 天',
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
            }, ROLES.map(([slot, role]) => h('div', { key: slot, style: { display: 'flex', justifyContent: 'space-between', gap: 20 } },
              h('span', { style: { fontWeight: 'bold' } }, slot),
              h('span', { style: { color: '#555' } }, role),
            ))) : null,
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
