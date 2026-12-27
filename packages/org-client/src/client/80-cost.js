    // 成本 tab（Step 50）：总览卡 + agent/model/task 分组 + 成本/tokens 排序 + 展开明细。
    function costFmtTokens(value) {
      const n = Number(value) || 0;
      if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
      if (Math.abs(n) >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
      return String(n);
    }

    function costFmtMoney(value, currency) {
      const n = Number(value) || 0;
      const sym = currency === 'USD' ? '$' : '¥';
      return sym + n.toFixed(2);
    }

    const COST_DIMENSIONS = [
      { key: 'agent', label: '按 agent', heading: 'agent' },
      { key: 'model', label: '按模型', heading: '模型' },
      { key: 'task', label: '按任务', heading: '任务' },
    ];
    const COST_SORTS = [
      { key: 'tokenCost', label: '成本 ↓' },
      { key: 'totalTokens', label: 'tokens ↓' },
    ];

    function CostTab(props) {
      const cost = props && props.cost && typeof props.cost === 'object' ? props.cost : null;
      const [dimension, setDimension] = React.useState('agent');
      const [sortBy, setSortBy] = React.useState('tokenCost');
      const [expandedKey, setExpandedKey] = React.useState(null);

      if (!cost) {
        return h('div', { className: 'org-cost org-content' },
          h('div', { className: 'org-cost__empty' }, '暂无 token 用量'),
        );
      }

      const groups = cost.groups && typeof cost.groups === 'object' ? cost.groups : {};
      const rawRows = Array.isArray(groups[dimension]) ? groups[dimension] : [];
      const rows = rawRows.slice().sort((a, b) => {
        const av = Number(a[sortBy]) || 0;
        const bv = Number(b[sortBy]) || 0;
        return bv - av || String(a.key || '').localeCompare(String(b.key || ''));
      });
      const dim = COST_DIMENSIONS.find((x) => x.key === dimension) || COST_DIMENSIONS[0];
      const skipped = Array.isArray(cost.skipped) ? cost.skipped : [];
      const money = (n) => costFmtMoney(n, cost.currency);
      const budgetText = typeof cost.budget === 'number' ? '预算 ' + money(cost.budget) : '未设预算';
      const balanceText = typeof cost.balance === 'number' ? ' · 余额 ' + money(cost.balance) : '';
      const meta = budgetText + balanceText + ' · Token 用量 ' + costFmtTokens(cost.totalTokens);
      const colCount = dimension === 'agent' ? 4 : 3;

      const head = h('tr', null,
        h('th', null, dim.heading),
        ...(dimension === 'agent' ? [h('th', { key: 'model' }, '模型')] : []),
        h('th', { className: 'org-cost__num' }, 'tokens'),
        h('th', { className: 'org-cost__num' }, '成本'),
      );

      const body = [];
      for (const row of rows) {
        const key = String(row.key || row.label || '');
        const expanded = expandedKey === key;
        body.push(h('tr', { key: 'row-' + key, className: 'org-cost__row' },
          h('td', null,
            h('button', {
              type: 'button',
              className: 'org-cost__row-toggle',
              title: '展开明细',
              onClick: () => setExpandedKey(expanded ? null : key),
            }, (expanded ? '▾ ' : '▸ ') + (row.label || key)),
          ),
          ...(dimension === 'agent' ? [h('td', { key: 'model', className: 'org-cost__model' }, row.model || '—')] : []),
          h('td', { className: 'org-cost__num' }, costFmtTokens(row.totalTokens)),
          h('td', { className: 'org-cost__num' }, money(row.tokenCost)),
        ));
        if (expanded) {
          body.push(h('tr', { key: 'detail-' + key, className: 'org-cost__detail-row' },
            h('td', { colSpan: colCount },
              h('div', { className: 'org-cost__detail' },
                h('div', null, '输入 ' + costFmtTokens(row.inputTokens)
                  + ' · 输出 ' + costFmtTokens(row.outputTokens)
                  + ' · 缓存读 ' + costFmtTokens(row.cacheReadTokens)
                  + ' · 缓存写 ' + costFmtTokens(row.cacheWriteTokens)),
                h('div', null, '合计 ' + costFmtTokens(row.totalTokens) + ' tokens · 成本 ' + money(row.tokenCost)),
              ),
            ),
          ));
        }
      }

      return h('div', { className: 'org-cost org-content' },
        h('div', { className: 'org-cost__card' },
          h('div', { className: 'org-cost__label' }, '总成本'),
          h('div', { className: 'org-cost__main' }, money(cost.tokenCost)),
          h('div', { className: 'org-cost__meta' }, meta),
          h('div', { className: 'org-cost__note' }, cost.note || '参考价（prices.yml），非账单'),
        ),
        skipped.length > 0 ? h('div', { className: 'org-cost__alert' },
          h('div', { className: 'org-cost__alert-title' }, `有 ${skipped.length} 个文件无法解析，已跳过`),
          ...skipped.map((path) => h('div', { key: path, className: 'org-cost__alert-path' }, path)),
        ) : null,
        h('div', { className: 'org-cost__toolbar' },
          h('div', { className: 'org-cost__dims' },
            ...COST_DIMENSIONS.map((d) => h('button', {
              key: d.key,
              type: 'button',
              className: 'org-cost__pill' + (dimension === d.key ? ' org-cost__pill--active' : ''),
              onClick: () => { setDimension(d.key); setExpandedKey(null); },
            }, d.label)),
          ),
          h('div', { className: 'org-cost__sorts' },
            h('span', { className: 'org-cost__sort-label' }, '排序'),
            ...COST_SORTS.map((s) => h('button', {
              key: s.key,
              type: 'button',
              className: 'org-cost__pill' + (sortBy === s.key ? ' org-cost__pill--active' : ''),
              onClick: () => setSortBy(s.key),
            }, s.label)),
          ),
        ),
        rows.length === 0
          ? h('div', { className: 'org-cost__empty' }, '暂无 token 用量')
          : h('table', { className: 'org-cost__table' },
              h('thead', null, head),
              h('tbody', null, ...body),
            ),
        h('div', { className: 'org-cost__hint' },
          '按任务 = 按 usage 归属的 agent 当前任务聚合；未关联任务归「未归类」。'),
      );
    }
