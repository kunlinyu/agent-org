    // AO-006：子会话与主会话共用「最后一次选中的子 tab」，切换会话后看到的仍是同一页。
    let lastOrgTab = 0;

    function OverviewBody(props) {
      const { sessionId, useSessionStatus } = props;
      const statuses = useSessionStatus((value) => value);
      const [snapshot, setSnapshot] = React.useState(null);
      const [statsHover, setStatsHover] = React.useState(false);
      const [activeTab, setActiveTab] = React.useState(lastOrgTab);
      const [reloadSeq, setReloadSeq] = React.useState(0);

      React.useEffect(() => {
        let alive = true;
        const controller = new AbortController();
        const load = async () => {
          const s = await readPanel(connectionRef, sessionId, controller.signal);
          if (alive && s !== null) setSnapshot(s);
        };
        load().catch(() => {});
        // 近实时：每 5s 轮询 Host 投影（connection.rpc）；活体 running 由 useSessionStatus 订阅。
        const timer = setInterval(() => { load().catch(() => {}); }, 5000);
        return () => { alive = false; controller.abort(); clearInterval(timer); };
      }, [sessionId, reloadSeq]);

      if (snapshot === null) {
        return h('div', { className: 'org-overview' },
          h('style', null, CSS),
          h('div', { className: 'org-content' }, '加载中…'),
        );
      }
      const s = snapshot;
      const unavailable = s.error ? '面板投影不可用：' + s.error : '等待面板投影…';

      const dot = (color) => h('span', { className: 'org-statusbar__dot', style: { background: color } });
      // 展平后的树节点（ready 时才有；状态条复用）。
      const nodes = (s.project && s.ready) ? flattenTree(s.tree) : [];

      // 状态条三段（按 project / ready 分支）。
      let segLeft, segMid, segRight;
      if (!s.project) {
        segLeft = h('span', { className: 'org-statusbar__strong' },
          dot(STATE_COLOR.silenced), '未检测到项目（无 org/layout.yml）');
        segMid = null;
        segRight = null;
      } else if (!s.ready) {
        segLeft = h('span', { className: 'org-statusbar__strong' },
          dot(STATE_COLOR.silenced), unavailable);
        segMid = null;
        segRight = null;
      } else {
        // 活体 running 从 useSessionStatus 读（IPC）；Host 投影只给结构 + 静默 + 待办。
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

      // 子 tab 条 + 内容。
      const tabs = h('div', { className: 'org-tabs' },
        TABS.map((label, i) => h('span', {
          key: label,
          className: i === activeTab ? 'org-tab org-tab--active' : 'org-tab',
          onClick: () => { lastOrgTab = i; setActiveTab(i); },
        }, label)),
      );
      let content;
      if (!s.project) {
        content = h('div', { className: 'org-content' }, '未检测到项目（无 org/layout.yml）');
      } else if (!s.ready) {
        content = h('div', { className: 'org-content' }, unavailable);
      } else if (activeTab === 0) {
        content = h(RosterTab, { statuses, tree: s.tree, nodes, drifted: s.drifted, hasProposal: s.hasProposal });
      } else if (activeTab === 1) {
        content = h(BoardTab, { board: s.board });
      } else if (activeTab === 2) {
        content = h(InboxTab, {
          inbox: s.inbox,
          sessionId,
          nodes,
          onAnswer: (requestId, answer) => callOrgAction('answer', { sessionId, requestId, answer }),
          onConsult: (topic) => callOrgAction('consult', { sessionId, topic }),
          onMerge: (requestIds, reason, answer) => callOrgAction('mergeRequests', { sessionId, requestIds, reason, answer }),
          onRefresh: () => setReloadSeq((n) => n + 1),
        });
      } else if (activeTab === 3) {
        content = h(CostTab, { cost: s.cost });
      } else {
        content = h('div', { className: 'org-content' }, TAB_CONTENT[TABS[activeTab]]);
      }
      const stage = s.stage;
      const stageLine = s.project && s.ready
        ? (stage
            ? h('div', { className: 'org-stagebar' },
                h('span', { className: 'org-stagebar__name' }, '阶段：' + stage.name),
                h('span', { className: 'org-stagebar__meta' },
                  'owner ' + stage.owner + ' · active ' + (stage.activeRoles || []).join('、')),
                h('span', { className: 'org-stagebar__meta' },
                  '交付物 ' + (stage.deliverables || []).length + ' 项 · 退出条件 ' + (stage.exitCriteria || []).length + ' 条'),
              )
            : h('div', { className: 'org-stagebar org-stagebar--empty' },
                '阶段：未设置（PM 起草阶段提案 → 老板确认 → org_apply_stage）'))
        : null;

      return h('div', { className: 'org-overview' },
        h('style', null, CSS),
        h('div', { className: 'org-statusbar' }, segLeft, segMid, segRight),
        tabs,
        stageLine,
        content,
      );
    }

    function OverviewTitle(props) {
      const { useTabInfo } = props;
      const { tab } = useTabInfo();
      return tab.title;
    }
