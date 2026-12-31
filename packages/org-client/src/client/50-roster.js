    // 编队/状态 tab：目录树组件（Step 40）。
    // 运行/等待老板/空闲三态 = useSessionStatus（活体 running）+ 文件 waiting 标记拼出。
    function RosterTab(props) {
      const { statuses, tree, nodes, drifted, hasProposal } = props;
      // 展开状态（默认展开到深度 1：只含 root）。
      const [expanded, setExpanded] = React.useState(() => new Set(['lead']));
      const toggleBranch = (slot) => {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(slot)) next.delete(slot); else next.add(slot);
          return next;
        });
      };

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
          node.model
            ? h('span', { className: 'org-tree__model' }, node.model + ' · ' + node.reasoningEffort)
            : null,
          h('span', { className: 'org-tree__status' }, DISPLAY_LABEL[display]),
        );
        const rows = [row];
        if (hasChildren && isExpanded) {
          for (const c of children) rows.push(...renderTree(c, depth + 1));
        }
        return rows;
      };

      const banners = [];
      const allIdle = nodes.length > 0 && nodes.every((n) => statuses.get(n.sessionId)?.running !== true);
      if (allIdle) banners.push(h('div', { key: 'paused', className: 'org-tree__banner' }, '提示：全面暂停'));
      if (drifted) banners.push(h('div', { key: 'drift', className: 'org-tree__banner' }, '提示：编制已变更，尚未 apply（编制漂移）'));
      if (hasProposal) banners.push(h('div', { key: 'proposal', className: 'org-tree__banner' }, '提示：有 1 份待确认编制草案'));

      return h('div', { className: 'org-tree' },
        ...banners,
        ...(tree ? renderTree(tree, 0) : []),
      );
    }
