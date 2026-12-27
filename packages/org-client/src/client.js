// org-client Client half：DSH 右侧边栏「agent-org」tab（阶段九 · 状态条界面）。
// 风格对齐原生：全部用 --dsw-alias-* / --dsw-* 主题 token + 原生 dockkit chip 样式，自适应 light/dark。
window.__ModuleLoader__.load({
  id: '@local/org-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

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
    // 各 tab 占位内容（阶段十~十三逐个实现）。
    const TAB_CONTENT = {
      '编队/状态': '目录树（阶段十，Step 38–40 实现）',
      '看板': '需求 / 任务 / 报告（阶段十一，Step 41–44 实现）',
      '收件箱': '邮箱式收件箱（阶段十二，Step 45–48 实现）',
      '成本': '成本总览 + 明细（阶段十三，Step 49–50 实现）',
    };
    // 样式：对齐 DSH 原生（dockkit chip + 主题 token），前缀 org- 防碰撞。
    const CSS = `
.org-overview { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.org-overview * { box-sizing: border-box; }

/* 状态条（常驻，底部 0.5px 发丝线，同原生 divider） */
.org-statusbar {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  flex: none; padding: 10px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.4;
}
.org-statusbar__dot {
  display: inline-block; flex: none; width: 8px; height: 8px; border-radius: 50%;
  margin-right: 6px; vertical-align: -1px;
}
.org-statusbar__strong { font-weight: 600; }
.org-statusbar__muted { color: var(--dsw-alias-label-tertiary); }
.org-statusbar__mid { position: relative; color: var(--dsw-alias-label-secondary); }

/* 悬停角色明细 popover（对齐原生 menu/float 浮层） */
.org-popover {
  position: absolute; top: 100%; right: 0; margin-top: 4px; z-index: 10;
  background: var(--dsw-alias-bg-overlay);
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  padding: 6px 10px; white-space: nowrap;
  box-shadow: var(--dsw-elevation-prominent);
  font-size: 12px;
}
.org-popover__row { display: flex; justify-content: space-between; gap: 20px; }

/* 子 tab 条：对齐原生蓝色下划线 tab（选中 = 品牌蓝文字 + 蓝色下划线，无底色填充） */
.org-tabs {
  display: flex; flex: none; gap: 4px; align-items: center;
  padding: 8px 6px 0 10px;
  overflow-x: auto; scrollbar-width: none;
}
.org-tabs::-webkit-scrollbar { display: none; }
.org-tab {
  display: flex; flex: 0 0 auto; align-items: center;
  height: 28px; padding: 0 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1; white-space: nowrap;
  cursor: pointer; user-select: none;
  border-bottom: 2px solid transparent;
}
@media (hover: hover) {
  .org-tab:hover { color: var(--dsw-alias-label-primary); }
}
.org-tab--active {
  color: var(--dsw-alias-brand-primary-new-colorprimary-new-color);
  border-bottom-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color);
}

/* 内容区（当前为占位空态） */
.org-content {
  flex: 1 1 auto; min-height: 0; overflow: auto;
  padding: 24px 16px; text-align: center;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  color: var(--dsw-alias-label-tertiary);
}

/* 目录树（编队/状态 tab） */
.org-tree { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 8px 0; }
.org-tree__banner {
  margin: 0 12px 6px; padding: 6px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-secondary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.4;
}
.org-tree__row {
  display: flex; align-items: center; gap: 6px;
  height: 28px; padding-right: 12px;
  cursor: pointer; user-select: none;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  color: var(--dsw-alias-label-primary);
}
.org-tree__row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-tree__arrow { width: 14px; flex: none; text-align: center; color: var(--dsw-alias-label-tertiary); }
.org-tree__dot { flex: none; width: 8px; height: 8px; border-radius: 50%; }
.org-tree__slot { font-weight: 600; }
.org-tree__role { color: var(--dsw-alias-label-secondary); }
.org-tree__status { margin-left: auto; color: var(--dsw-alias-label-tertiary); }
`;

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

    // 展平编队树 → 节点列表（含 sessionId）。
    function flattenTree(node, out = []) {
      if (!node) return out;
      out.push(node);
      for (const c of node.children || []) flattenTree(c, out);
      return out;
    }

    // 读 org-core 写的状态条快照 org/.status.json（只含文件派生状态；活体 running 走 useSessionStatus）。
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
        silenced: snap.silenced === true,
        tree: snap.tree ?? null,
        drifted: snap.drifted === true,
        hasProposal: snap.hasProposal === true,
        pending: snap.pending ?? 0,
        oldestWait: oldestMs === null ? null : Math.max(0, Math.floor(oldestMs / 86400000)) + ' 天',
      };
    }

    function OverviewBody(props) {
      const { sessionId, useSessionStatus } = props;
      const statuses = useSessionStatus((value) => value);
      const [snapshot, setSnapshot] = React.useState(null);
      const [statsHover, setStatsHover] = React.useState(false);
      const [activeTab, setActiveTab] = React.useState(0);
      // 目录树展开状态（默认展开到深度 1：只含 root）。
      const [expanded, setExpanded] = React.useState(() => new Set(['lead']));
      const toggleBranch = (slot) => {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(slot)) next.delete(slot); else next.add(slot);
          return next;
        });
      };

      React.useEffect(() => {
        let alive = true;
        const controller = new AbortController();
        const load = async () => {
          const s = await readStatusbar(remoteRef, sessionId, controller.signal);
          if (alive) setSnapshot(s);
        };
        load().catch(() => {});
        // 近实时：每 5s 轮询快照（文件派生数据）；活体 running 由 useSessionStatus 订阅，无需轮询。
        const timer = setInterval(() => { load().catch(() => {}); }, 5000);
        return () => { alive = false; controller.abort(); clearInterval(timer); };
      }, [sessionId]);

      if (snapshot === null) {
        return h('div', { className: 'org-overview' },
          h('style', null, CSS),
          h('div', { className: 'org-content' }, '加载中…'),
        );
      }
      const s = snapshot;

      const dot = (color) => h('span', { className: 'org-statusbar__dot', style: { background: color } });
      // 展平后的树节点（ready 时才有；状态条 + 目录树复用）。
      const nodes = (s.project && s.ready) ? flattenTree(s.tree) : [];

      // 递归渲染目录树节点（运行/等待老板/空闲三态由 useSessionStatus + waiting 标记拼出）。
      const renderTree = (node, depth) => {
        const children = node.children || [];
        const hasChildren = children.length > 0;
        const isExpanded = expanded.has(node.slot);
        const running = statuses.get(node.sessionId)?.running === true;
        const display = running ? 'running' : (node.waiting ? 'waiting' : 'idle');
        const row = h('div', {
          key: node.slot,
          className: 'org-tree__row',
          style: { paddingLeft: (8 + depth * 16) + 'px' },
          onClick: () => { if (node.sessionId && uiWorkspaceRef) uiWorkspaceRef.openSession(node.sessionId); },
        },
          h('span', {
            className: 'org-tree__arrow',
            onClick: hasChildren ? ((e) => { e.stopPropagation(); toggleBranch(node.slot); }) : undefined,
          }, hasChildren ? (isExpanded ? '▾' : '▸') : ''),
          h('span', { className: 'org-tree__dot', style: { background: DISPLAY_COLOR[display] } }),
          h('span', { className: 'org-tree__slot' }, node.slot),
          h('span', { className: 'org-tree__role' }, '· ' + node.role),
          h('span', { className: 'org-tree__status' }, DISPLAY_LABEL[display]),
        );
        const rows = [row];
        if (hasChildren && isExpanded) {
          for (const c of children) rows.push(...renderTree(c, depth + 1));
        }
        return rows;
      };

      // 状态条三段（按 project / ready 分支）。
      let segLeft, segMid, segRight;
      if (!s.project) {
        segLeft = h('span', { className: 'org-statusbar__strong' },
          dot(STATE_COLOR.silenced), '未检测到项目（无 org/layout.yml）');
        segMid = null;
        segRight = null;
      } else if (!s.ready) {
        segLeft = h('span', { className: 'org-statusbar__strong' },
          dot(STATE_COLOR.silenced), '等待状态快照…');
        segMid = null;
        segRight = null;
      } else {
        // 活体 running 从 useSessionStatus 读（IPC）；文件只给结构 + 静默 + 待办。
        const runningCount = nodes.filter((n) => statuses.get(n.sessionId)?.running === true).length;
        const residentNodes = nodes.filter((n) => !n.slot.startsWith('exec-'));
        const residentCount = residentNodes.length;
        const idleCount = nodes.length - runningCount;
        const state = runningCount > 0 ? 'running' : (s.silenced ? 'silenced' : 'paused');
        const stateColor = STATE_COLOR[state] || STATE_COLOR.silenced;
        segLeft = h('span', { className: 'org-statusbar__strong', style: { color: stateColor } },
          dot(stateColor), STATE_LABEL[state] || state);
        segMid = h('span', {
          className: 'org-statusbar__mid',
          onMouseEnter: () => setStatsHover(true),
          onMouseLeave: () => setStatsHover(false),
        },
          `运行中 ${runningCount} · 空闲 ${idleCount}（共 ${residentCount} 常驻）`,
          statsHover ? h('div', { className: 'org-popover' }, residentNodes.map((node) => {
            const running = statuses.get(node.sessionId)?.running === true;
            return h('div', { key: node.slot, className: 'org-popover__row' },
              h('span', { className: 'org-statusbar__strong' }, node.slot),
              h('span', { className: 'org-statusbar__muted' }, node.role),
              h('span', { style: { color: running ? STATE_COLOR.running : 'var(--dsw-alias-label-secondary)' } },
                running ? '运行中' : '空闲'),
            );
          })) : null,
        );
        segRight = h('span', {
          className: 'org-statusbar__strong',
          style: { color: s.pending > 0 ? STATE_COLOR.paused : 'var(--dsw-alias-label-tertiary)' },
        },
          s.pending > 0
            ? `待处理 ${s.pending}` + (s.oldestWait ? ` · 最久等待 ${s.oldestWait}` : '')
            : '无待办');
      }

      // 子 tab 条（原生 chip 风格）+ 内容。
      const tabs = h('div', { className: 'org-tabs' },
        TABS.map((label, i) => h('span', {
          key: label,
          className: i === activeTab ? 'org-tab org-tab--active' : 'org-tab',
          onClick: () => setActiveTab(i),
        }, label)),
      );
      let content;
      if (!s.project) {
        content = h('div', { className: 'org-content' }, '未检测到项目（无 org/layout.yml）');
      } else if (!s.ready) {
        content = h('div', { className: 'org-content' }, '等待状态快照…');
      } else if (activeTab === 0) {
        // 编队/状态：目录树 + 边界（全面暂停）/漂移/草案横幅。
        const banners = [];
        const allIdle = nodes.length > 0 && nodes.every((n) => statuses.get(n.sessionId)?.running !== true);
        if (allIdle) banners.push(h('div', { key: 'paused', className: 'org-tree__banner' }, '提示：全面暂停'));
        if (s.drifted) banners.push(h('div', { key: 'drift', className: 'org-tree__banner' }, '提示：编制已变更，尚未 apply（编制漂移）'));
        if (s.hasProposal) banners.push(h('div', { key: 'proposal', className: 'org-tree__banner' }, '提示：有 1 份待确认编制草案'));
        content = h('div', { className: 'org-tree' },
          ...banners,
          ...(s.tree ? renderTree(s.tree, 0) : []),
        );
      } else {
        content = h('div', { className: 'org-content' }, TAB_CONTENT[TABS[activeTab]]);
      }

      return h('div', { className: 'org-overview' },
        h('style', null, CSS),
        h('div', { className: 'org-statusbar' }, segLeft, segMid, segRight),
        tabs,
        content,
      );
    }

    function OverviewTitle(props) {
      const { useTabInfo } = props;
      const { tab } = useTabInfo();
      return tab.title;
    }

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
