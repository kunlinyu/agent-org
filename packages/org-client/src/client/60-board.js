    // 看板 tab（Step 44）：三层（milestone → 活跃需求/任务 → 最近汇报）+ 筛选排序 + 展开详情。
    // 数据来自 org-core 的 panel 投影（connection.rpc；Step 44 返工后不落盘）；本组件只读展示。
    const BOARD_MILESTONE_LABEL = { done: '✓ 完成', doing: '进行中', todo: '未开始' };

    function boardTime(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      const p = (n) => String(n).padStart(2, '0');
      return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }

    function boardDistinct(values) {
      return [...new Set(values.filter((v) => typeof v === 'string' && v.length > 0))];
    }

    function boardPriorityRank(value) {
      if (typeof value !== 'string' || !value.trim()) return Number.MAX_SAFE_INTEGER;
      const m = /^p\s*(\d+)$/i.exec(value.trim());
      return m ? Number(m[1]) : 500;
    }

    function boardUpdatedDesc(a, b) {
      const ta = typeof a.updatedAt === 'string' ? a.updatedAt : '';
      const tb = typeof b.updatedAt === 'string' ? b.updatedAt : '';
      return tb.localeCompare(ta)
        || String(a.taskId || a.reqId || '').localeCompare(String(b.taskId || b.reqId || ''));
    }

    function boardSortRequirements(list, sort) {
      return list.slice().sort((a, b) => {
        if (sort === 'priority') {
          const pa = boardPriorityRank(a.priority);
          const pb = boardPriorityRank(b.priority);
          if (pa !== pb) return pa - pb;
        }
        return boardUpdatedDesc(a, b);
      });
    }

    function boardSortTasks(list, sort) {
      return list.slice().sort((a, b) => {
        if (sort === 'estimate') {
          const ae = typeof a.estimateMinutes === 'number' ? a.estimateMinutes : null;
          const be = typeof b.estimateMinutes === 'number' ? b.estimateMinutes : null;
          if (ae !== be) {
            if (ae === null) return 1;
            if (be === null) return -1;
            return be - ae;
          }
        } else if (sort === 'priority') {
          const pa = boardPriorityRank(a.priority);
          const pb = boardPriorityRank(b.priority);
          if (pa !== pb) return pa - pb;
        }
        return boardUpdatedDesc(a, b);
      });
    }

    function boardEffective(value, options) {
      return value === 'all' || options.indexOf(value) !== -1 ? value : 'all';
    }

    function BoardSelect(props) {
      const { label, value, options, onChange } = props;
      return h('label', { className: 'org-board__filter' },
        h('span', null, label),
        h('select', {
          className: 'org-board__select',
          value,
          onChange: (e) => onChange(e.target.value),
        }, options.map((o) => h('option', { key: o.value, value: o.value }, o.label))),
      );
    }

    function BoardMilestones(props) {
      const { milestones } = props;
      if (milestones.length === 0) {
        return h('div', { className: 'org-board__empty' }, '暂无 milestone');
      }
      return h('div', null, milestones.map((m) => {
        const status = m.status || 'todo';
        const pct = Math.max(0, Math.min(100, Math.round(Number(m.percent) || 0)));
        const doing = status === 'doing';
        return h('div', {
          key: m.name,
          className: 'org-board__ms-row',
          title: `已完成 ${m.done ?? 0} / 共 ${m.total ?? 0} 个任务`,
        },
          h('span', { className: 'org-board__ms-name' }, m.name),
          doing
            ? h('span', { className: 'org-board__chip org-board__chip--solid' }, BOARD_MILESTONE_LABEL.doing)
            : h('span', { className: 'org-board__ms-status' }, BOARD_MILESTONE_LABEL[status] || status),
          doing
            ? h('span', { className: 'org-board__progress' },
                h('span', { className: 'org-board__progress-fill', style: { width: pct + '%' } }))
            : null,
          doing ? h('span', { className: 'org-board__ms-pct' }, pct + '%') : null,
        );
      }));
    }

    function BoardRequirementRow(props) {
      const { requirement: r, open, onToggle } = props;
      return h('div', { className: 'org-board__item' },
        h('div', {
          className: 'org-board__row',
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open,
          title: r.title,
          onClick: onToggle,
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); }
          },
        },
          h('span', { className: 'org-board__caret' }, open ? '▾' : '▸'),
          h('span', { className: 'org-board__id' }, r.reqId),
          h('span', { className: 'org-board__title' }, r.title || '（未命名需求）'),
          h('span', { className: 'org-board__chip' }, r.priority || '—'),
          h('span', { className: 'org-board__chip org-board__chip--solid' }, r.status || '—'),
        ),
        open ? h('div', { className: 'org-board__detail' },
          h('div', null, h('span', { className: 'org-board__muted' }, '描述：'), r.description || '（无）'),
          h('div', null, h('span', { className: 'org-board__muted' }, '验收标准：'), r.acceptanceCriteria || '（无）'),
          h('div', { className: 'org-board__muted' },
            '创建者 ' + (r.creator || '—') + ' · 更新 ' + boardTime(r.updatedAt)),
        ) : null,
      );
    }

    function BoardTaskRow(props) {
      const { task: t, open, onToggle, reports } = props;
      const meta = [
        t.type || '—',
        t.currentAssignee || '未分配',
        t.milestone || '—',
        typeof t.estimateMinutes === 'number' ? t.estimateMinutes + 'min' : '—',
        '报告 ' + (t.reportCount ?? 0),
        'spec ' + (t.specStatus || '—'),
      ].join(' · ');
      const taskReports = (reports || []).filter((r) => r.taskId === t.taskId);
      const specText = t.specStatus
        ? t.specStatus
          + (t.specSummary ? '：' + t.specSummary : '')
          + (t.specReviewNote ? '（审批：' + t.specReviewNote + '）' : '')
        : '（无 spec）';
      return h('div', { className: 'org-board__item' },
        h('div', {
          className: 'org-board__row',
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open,
          title: t.goal,
          onClick: onToggle,
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); }
          },
        },
          h('span', { className: 'org-board__caret' }, open ? '▾' : '▸'),
          h('span', { className: 'org-board__id' }, t.taskId),
          h('span', { className: 'org-board__title' }, t.goal || '（无目标）'),
          h('span', { className: 'org-board__chip org-board__chip--solid' }, t.status || '—'),
        ),
        h('div', { className: 'org-board__meta' }, meta),
        open ? h('div', { className: 'org-board__detail' },
          h('div', null, h('span', { className: 'org-board__muted' }, '摘要：'), t.summary || '（无）'),
          h('div', null, h('span', { className: 'org-board__muted' }, '验收标准：'), t.acceptanceCriteria || '（无）'),
          t.reqId ? h('div', null, h('span', { className: 'org-board__muted' }, '需求：'), t.reqId) : null,
          h('div', null, h('span', { className: 'org-board__muted' }, 'Spec：'), specText),
          taskReports.length > 0
            ? h('div', null,
                h('div', { className: 'org-board__muted' }, '最近汇报：'),
                taskReports.map((r) => h('div', { key: r.reportId, className: 'org-board__detail-line' },
                  boardTime(r.createdAt) + ' · ' + r.reporter + ' · ' + r.conclusion)),
              )
            : h('div', null, h('span', { className: 'org-board__muted' }, '汇报：'),
                (t.reportCount ?? 0) > 0 ? '共 ' + t.reportCount + ' 份（不在最近 10 条内）' : '暂无汇报'),
          (t.subdirs && t.subdirs.length > 0)
            ? h('div', null, h('span', { className: 'org-board__muted' }, '子目录：'), t.subdirs.join(', '))
            : null,
          (t.dependencies && t.dependencies.length > 0)
            ? h('div', null, h('span', { className: 'org-board__muted' }, '依赖：'), t.dependencies.join(', '))
            : null,
          h('div', { className: 'org-board__muted' },
            '优先级 ' + (t.priority || '—') + ' · 创建者 ' + (t.creator || '—') + ' · 更新 ' + boardTime(t.updatedAt)),
        ) : null,
      );
    }

    function BoardTab(props) {
      const { board } = props;
      const [reqStatus, setReqStatus] = React.useState('all');
      const [reqPriority, setReqPriority] = React.useState('all');
      const [reqSort, setReqSort] = React.useState('updated');
      const [taskStatus, setTaskStatus] = React.useState('all');
      const [taskPriority, setTaskPriority] = React.useState('all');
      const [taskAssignee, setTaskAssignee] = React.useState('all');
      const [taskMilestone, setTaskMilestone] = React.useState('all');
      const [taskSort, setTaskSort] = React.useState('updated');
      const [openReq, setOpenReq] = React.useState(null);
      const [openTask, setOpenTask] = React.useState(null);
      const [copiedPath, setCopiedPath] = React.useState('');

      if (!board) {
        return h('div', { className: 'org-content' }, '等待看板投影…');
      }

      const requirements = Array.isArray(board.requirements) ? board.requirements : [];
      const tasks = Array.isArray(board.tasks) ? board.tasks : [];
      const milestones = Array.isArray(board.milestones) ? board.milestones : [];
      const reports = Array.isArray(board.reports) ? board.reports : [];
      const skipped = Array.isArray(board.skipped) ? board.skipped : [];
      const doneCount = board.doneCount || {};

      const reqStatusValues = boardDistinct(requirements.map((r) => r.status)).sort();
      const reqPriorityValues = boardDistinct(requirements.map((r) => r.priority))
        .sort((a, b) => boardPriorityRank(a) - boardPriorityRank(b) || a.localeCompare(b));
      const taskStatusValues = boardDistinct(tasks.map((t) => t.status)).sort();
      const taskPriorityValues = boardDistinct(tasks.map((t) => t.priority))
        .sort((a, b) => boardPriorityRank(a) - boardPriorityRank(b) || a.localeCompare(b));
      const assigneeValues = boardDistinct(tasks.map((t) => t.currentAssignee)).sort();
      const milestoneValues = boardDistinct(tasks.map((t) => t.milestone))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      const reqStatusValue = boardEffective(reqStatus, reqStatusValues);
      const reqPriorityValue = boardEffective(reqPriority, reqPriorityValues);
      const reqSortValue = reqSort === 'priority' ? 'priority' : 'updated';
      const taskStatusValue = boardEffective(taskStatus, taskStatusValues);
      const taskPriorityValue = boardEffective(taskPriority, taskPriorityValues);
      const taskAssigneeValue = boardEffective(taskAssignee, assigneeValues);
      const taskMilestoneValue = boardEffective(taskMilestone, milestoneValues);
      const taskSortValue = taskSort === 'estimate' || taskSort === 'priority' ? taskSort : 'updated';

      const filteredRequirements = requirements.filter((r) =>
        (reqStatusValue === 'all' || r.status === reqStatusValue)
        && (reqPriorityValue === 'all' || r.priority === reqPriorityValue));
      const shownRequirements = boardSortRequirements(filteredRequirements, reqSortValue);
      const filteredTasks = tasks.filter((t) =>
        (taskStatusValue === 'all' || t.status === taskStatusValue)
        && (taskPriorityValue === 'all' || t.priority === taskPriorityValue)
        && (taskAssigneeValue === 'all' || t.currentAssignee === taskAssigneeValue)
        && (taskMilestoneValue === 'all' || t.milestone === taskMilestoneValue));
      const shownTasks = boardSortTasks(filteredTasks, taskSortValue);

      const hasReqFilter = reqStatusValue !== 'all' || reqPriorityValue !== 'all';
      const hasTaskFilter = taskStatusValue !== 'all' || taskPriorityValue !== 'all'
        || taskAssigneeValue !== 'all' || taskMilestoneValue !== 'all';
      const noWork = requirements.length === 0 && tasks.length === 0;

      const copyBoardPath = (path) => {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(path).then(() => setCopiedPath(path)).catch(() => {});
          }
        } catch (err) {
          void err;
        }
      };

      const allOption = { value: 'all', label: '全部' };
      const reqFilterBar = h('div', { className: 'org-board__filters' },
        h(BoardSelect, {
          label: '状态',
          value: reqStatusValue,
          options: [allOption, ...reqStatusValues.map((v) => ({ value: v, label: v }))],
          onChange: setReqStatus,
        }),
        h(BoardSelect, {
          label: '优先级',
          value: reqPriorityValue,
          options: [allOption, ...reqPriorityValues.map((v) => ({ value: v, label: v }))],
          onChange: setReqPriority,
        }),
        h(BoardSelect, {
          label: '排序',
          value: reqSortValue,
          options: [{ value: 'updated', label: '更新时间' }, { value: 'priority', label: '优先级' }],
          onChange: setReqSort,
        }),
        hasReqFilter
          ? h('button', {
              type: 'button',
              className: 'org-board__clear',
              onClick: () => { setReqStatus('all'); setReqPriority('all'); },
            }, '清除')
          : null,
      );

      const taskFilterBar = h('div', { className: 'org-board__filters' },
        h(BoardSelect, {
          label: '状态',
          value: taskStatusValue,
          options: [allOption, ...taskStatusValues.map((v) => ({ value: v, label: v }))],
          onChange: setTaskStatus,
        }),
        h(BoardSelect, {
          label: '优先级',
          value: taskPriorityValue,
          options: [allOption, ...taskPriorityValues.map((v) => ({ value: v, label: v }))],
          onChange: setTaskPriority,
        }),
        h(BoardSelect, {
          label: '执行者',
          value: taskAssigneeValue,
          options: [allOption, ...assigneeValues.map((v) => ({ value: v, label: v }))],
          onChange: setTaskAssignee,
        }),
        h(BoardSelect, {
          label: 'milestone',
          value: taskMilestoneValue,
          options: [allOption, ...milestoneValues.map((v) => ({ value: v, label: v }))],
          onChange: setTaskMilestone,
        }),
        h(BoardSelect, {
          label: '排序',
          value: taskSortValue,
          options: [
            { value: 'updated', label: '更新时间' },
            { value: 'estimate', label: '工时' },
            { value: 'priority', label: '优先级' },
          ],
          onChange: setTaskSort,
        }),
        hasTaskFilter
          ? h('button', {
              type: 'button',
              className: 'org-board__clear',
              onClick: () => {
                setTaskStatus('all');
                setTaskPriority('all');
                setTaskAssignee('all');
                setTaskMilestone('all');
              },
            }, '清除')
          : null,
      );

      const requirementsBlock = h('div', { key: 'requirements' },
        h('div', { className: 'org-board__subhead' }, '需求（活跃）'),
        requirements.length > 0 ? reqFilterBar : null,
        shownRequirements.length > 0
          ? shownRequirements.map((r) => h(BoardRequirementRow, {
              key: r.reqId,
              requirement: r,
              open: openReq === r.reqId,
              onToggle: () => setOpenReq(openReq === r.reqId ? null : r.reqId),
            }))
          : h('div', { className: 'org-board__empty' },
              requirements.length > 0 ? '没有符合筛选的需求' : '暂无需求'),
        h('div', { className: 'org-board__done' },
          '已完成 ' + (doneCount.requirements ?? 0) + ' 项（明细不入看板）'),
      );

      const tasksBlock = h('div', { key: 'tasks' },
        h('div', { className: 'org-board__subhead' }, '任务（活跃）'),
        tasks.length > 0 ? taskFilterBar : null,
        shownTasks.length > 0
          ? shownTasks.map((t) => h(BoardTaskRow, {
              key: t.taskId,
              task: t,
              reports,
              open: openTask === t.taskId,
              onToggle: () => setOpenTask(openTask === t.taskId ? null : t.taskId),
            }))
          : h('div', { className: 'org-board__empty' },
              tasks.length > 0 ? '没有符合筛选的任务' : '暂无任务'),
        h('div', { className: 'org-board__done' },
          '已完成 ' + (doneCount.tasks ?? 0) + ' 项（明细不入看板）'),
      );

      const currentWork = noWork
        ? h('div', null,
            h('div', { className: 'org-board__empty' }, '暂无需求 / 任务'),
            h('div', { className: 'org-board__done' },
              '已完成需求 ' + (doneCount.requirements ?? 0) + ' 项 · 已完成任务 ' + (doneCount.tasks ?? 0) + ' 项（明细不入看板）'),
          )
        : h('div', null, requirementsBlock, tasksBlock);

      return h('div', { className: 'org-board' },
        skipped.length > 0 ? h('div', { className: 'org-board__alert' },
          h('div', { className: 'org-board__alert-title' }, 'skipped 告警：以下文件无法解析'),
          skipped.map((p) => h('div', { key: p, className: 'org-board__alert-path' }, p)),
        ) : null,
        h('div', { className: 'org-board__section' },
          h('div', { className: 'org-board__heading' }, '① 整体节奏'),
          h(BoardMilestones, { milestones }),
        ),
        h('div', { className: 'org-board__section' },
          h('div', { className: 'org-board__heading' }, '② 当前工作'),
          currentWork,
        ),
        h('div', { className: 'org-board__section' },
          h('div', { className: 'org-board__heading' }, '③ 最近动态'),
          reports.length === 0
            ? h('div', { className: 'org-board__empty' }, '暂无汇报')
            : reports.map((r) => h('div', { key: r.taskId + '/' + r.reportId, className: 'org-board__report' },
                h('div', { className: 'org-board__report-head' },
                  h('span', { className: 'org-board__report-reporter' }, (r.reporter || '—') + ' 汇报'),
                  h('span', { className: 'org-board__muted' }, boardTime(r.createdAt)),
                ),
                h('div', { className: 'org-board__report-conclusion' }, r.conclusion || '（无结论）'),
                h('span', {
                  className: 'org-board__path',
                  role: 'link',
                  tabIndex: 0,
                  title: '点击复制仓库路径',
                  onClick: () => copyBoardPath(r.path),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyBoardPath(r.path); }
                  },
                }, copiedPath === r.path ? r.path + '（已复制）' : r.path),
              )),
        ),
      );
    }
