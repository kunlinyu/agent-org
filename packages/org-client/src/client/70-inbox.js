    // 收件箱 tab（Step 47）：邮箱式三段（左线程列表 → 右正文 → 回复区）+ 已读/未读。
    // 数据来自 panel 投影的 inbox（connection.rpc；行内带 events / originSessionId）。
    function inboxWaitLabel(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
      const mins = Math.floor(ms / 60000);
      if (mins < 1) return '刚刚';
      if (mins < 60) return mins + ' 分钟';
      const hours = Math.floor(mins / 60);
      if (hours < 24) return hours + ' 小时';
      return Math.floor(hours / 24) + ' 天';
    }

    function inboxEventLine(ev) {
      const when = boardTime(ev.at);
      if (ev.type === 'request') return when + ' · 请示' + (ev.originSlot ? ' · ' + ev.originSlot : '');
      if (ev.type === 'answer') return when + ' · 答复' + (ev.by ? '（' + ev.by + '）' : '') + '：' + (ev.answer || '');
      if (ev.type === 'cancel') return when + ' · 取消' + (ev.by ? '（' + ev.by + '）' : '') + (ev.reason ? '：' + ev.reason : '');
      return when + ' · ' + String(ev.type || '事件');
    }

    function inboxRoleName(nodes, slot) {
      if (!slot) return '';
      if (Array.isArray(nodes)) {
        const hit = nodes.find((n) => n && (n.slot === slot || (slot === 'hrd' && n.slot === 'lead')));
        if (hit && hit.role) return hit.role;
      }
      return slot === 'hrd' ? 'HRD' : '';
    }

    function inboxAvatarText(slot) {
      return String(slot || '?').replace(/^exec-/, 'ex').slice(0, 2).toUpperCase();
    }

    function InboxTab(props) {
      const { inbox, sessionId, nodes, onAnswer, onConsult, onMerge, onRefresh } = props;
      const data = inbox || {
        rows: [], total: 0, pending: 0, waiting: 0, unread: 0, recentClosed: [], skipped: [],
      };
      const [filter, setFilter] = React.useState('pending');
      const [selectedId, setSelectedId] = React.useState(null);
      const [picked, setPicked] = React.useState([]);
      const [draft, setDraft] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [talkOpen, setTalkOpen] = React.useState(false);
      const [talkTopic, setTalkTopic] = React.useState('');
      const [mergeReason, setMergeReason] = React.useState('');
      const [choice, setChoice] = React.useState('');

      const newestFirst = (a, b) => b.createdAt.localeCompare(a.createdAt) || a.requestId.localeCompare(b.requestId);
      const pendingRows = (data.rows || []).filter((r) => r.pending).slice().sort(newestFirst);
      const closedRows = (data.recentClosed || []).slice().sort(newestFirst);
      const allRows = pendingRows.concat(closedRows).slice().sort(newestFirst);
      const visible = filter === 'pending' ? pendingRows : filter === 'closed' ? closedRows : allRows;
      const selected = visible.find((r) => r.requestId === selectedId) || visible[0] || null;
      const pickedRows = pendingRows.filter((r) => picked.indexOf(r.requestId) !== -1);
      const canAct = typeof onAnswer === 'function';

      React.useEffect(() => {
        setTalkOpen(false);
        setTalkTopic('');
        setDraft('');
        setChoice('');
        setError('');
        setNotice('');
      }, [selected ? selected.requestId : '']);

      const selectThread = (requestId) => {
        setSelectedId(requestId);
      };

      const togglePick = (requestId) => {
        setPicked((prev) => prev.indexOf(requestId) === -1 ? prev.concat(requestId) : prev.filter((id) => id !== requestId));
      };

      const submitAnswer = async (text) => {
        if (!selected || busy || typeof onAnswer !== 'function') return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
          const res = await onAnswer(selected.requestId, text);
          if (res && res.ok === false) {
            setError(res.error || '回复失败');
            return;
          }
          setDraft('');
          setChoice('');
          setPicked((prev) => prev.filter((id) => id !== selected.requestId));
          setNotice('已提交');
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      };

      const submitConsult = async (topic) => {
        if (!topic || busy || typeof onConsult !== 'function') return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
          const res = await onConsult(topic);
          if (res && res.ok === false) {
            setError(res.error || '深谈发起失败');
            return;
          }
          const advisorId = res && (res.advisorId || (res.value && res.value.advisorId));
          if (advisorId && uiWorkspaceRef) uiWorkspaceRef.openSession(advisorId);
          setTalkOpen(false);
          setNotice('已拉起顾问（深谈）');
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      };

      const submitMerge = async () => {
        if (pickedRows.length < 2 || busy || typeof onMerge !== 'function') return;
        if (!mergeReason.trim()) {
          setError('合并须填写理由');
          return;
        }
        if (!draft.trim()) {
          setError('请先在回复区填写本次回答');
          return;
        }
        setBusy(true);
        setError('');
        setNotice('');
        try {
          const res = await onMerge(pickedRows.map((r) => r.requestId), mergeReason.trim(), draft);
          if (res && res.ok === false) {
            setError(res.error || '合并失败');
            return;
          }
          setPicked([]);
          setMergeReason('');
          setDraft('');
          setNotice('已合并并答复');
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      };

      const filterButton = (key, label) => h('button', {
        key,
        type: 'button',
        className: 'org-inbox__filter-btn' + (filter === key ? ' org-inbox__filter-btn--active' : ''),
        onClick: () => setFilter(key),
      }, label);

      const filters = h('div', { className: 'org-inbox__filters' },
        filterButton('pending', '待办 ' + pendingRows.length),
        filterButton('all', '全部 ' + allRows.length),
        filterButton('closed', '已终结 ' + closedRows.length),
      );

      const groups = [];
      const groupRows = new Map();
      for (const row of visible) {
        if (!groupRows.has(row.originSlot)) {
          groupRows.set(row.originSlot, []);
          groups.push(row.originSlot);
        }
        groupRows.get(row.originSlot).push(row);
      }

      const threadNode = (r) => {
        const flag = !r.reversible ? '不可逆' : (r.blocking ? '阻塞' : (typeof r.cost === 'number' && r.cost > 0 ? '花钱 ¥' + r.cost : ''));
        const waitLine = [inboxWaitLabel(r.waitMs), flag].filter(Boolean).join(' · ');
        const isSelected = selected && selected.requestId === r.requestId;
        return h('div', {
          key: r.requestId,
          className: 'org-inbox__thread' + (r.unread ? ' org-inbox__thread--unread' : '') + (isSelected ? ' org-inbox__thread--selected' : ''),
          role: 'button',
          tabIndex: 0,
          onClick: () => selectThread(r.requestId),
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectThread(r.requestId); }
          },
        },
          h('input', {
            type: 'checkbox',
            className: 'org-inbox__check',
            checked: picked.indexOf(r.requestId) !== -1,
            disabled: !r.pending,
            onClick: (e) => e.stopPropagation(),
            onChange: () => togglePick(r.requestId),
            'aria-label': '选择 ' + r.requestId + ' 参与合并',
          }),
          h('span', { className: 'org-inbox__dot' + (r.unread ? ' org-inbox__dot--unread' : '') }),
          h('div', { className: 'org-inbox__thread-main' },
            h('div', { className: 'org-inbox__thread-head' },
              h('span', { className: 'org-inbox__slot' }, r.originSlot),
              h('span', { className: 'org-inbox__wait' }, waitLine),
            ),
            h('div', { className: 'org-inbox__thread-summary' }, r.summary),
          ),
        );
      };

      const feed = visible.length === 0
        ? h('div', { className: 'org-inbox__empty' },
            filter === 'pending' ? '暂无待办' : filter === 'closed' ? '暂无已终结记录' : '暂无记录')
        : groups.map((slot) => h('div', { key: slot, className: 'org-inbox__group' },
            h('div', { className: 'org-inbox__group-title' }, slot),
            groupRows.get(slot).map(threadNode),
          ));

      const mergeBar = pickedRows.length > 0
        ? h('div', { className: 'org-inbox__merge' },
            h('div', { className: 'org-inbox__merge-title' },
              '合并已选 ' + pickedRows.length + ' 条：' + pickedRows.map((r) => r.requestId).join('、')),
            h('textarea', {
              className: 'org-inbox__input',
              rows: 2,
              value: mergeReason,
              disabled: busy,
              placeholder: '合并理由（必填）…',
              onChange: (e) => setMergeReason(e.target.value),
            }),
            h('div', { className: 'org-inbox__reply-actions' },
              h('button', {
                type: 'button',
                className: 'org-inbox__btn org-inbox__btn--primary',
                disabled: busy || !mergeReason.trim() || !draft.trim() || typeof onMerge !== 'function',
                onClick: submitMerge,
              }, '合并并回复所选'),
              h('button', { type: 'button', className: 'org-inbox__btn', onClick: () => setPicked([]) }, '取消选择'),
            ),
            h('div', { className: 'org-inbox__hint' }, '把右侧回复区的回答同时作为一次回答；原始请示保留可回溯。'),
          )
        : null;

      let detailNode = h('div', { className: 'org-inbox__detail-empty' }, '选择一条请示查看详情');
      if (selected) {
        const r = selected;
        const isComplex = r.form === 'complex';
        const statusText = r.status === 'pending' ? '待回复' : r.status;
        const respSlot = r.responsibleSlot || r.originSlot;
        const originRole = inboxRoleName(nodes, r.originSlot);
        const respRole = inboxRoleName(nodes, respSlot);
        const respLabel = respRole ? respRole + '（' + respSlot + '）' : respSlot;
        const delegated = Boolean(r.responsibleSlot && r.responsibleSlot !== r.originSlot);
        const chips = [
          isComplex ? h('span', { key: 'form', className: 'org-inbox__chip' }, '复杂沟通') : null,
          h('span', { key: 'rev', className: 'org-inbox__chip' }, r.reversible ? '可逆' : '不可逆'),
          r.blocking ? h('span', { key: 'block', className: 'org-inbox__chip' }, '阻塞') : null,
          typeof r.cost === 'number' && r.cost > 0
            ? h('span', { key: 'cost', className: 'org-inbox__chip' }, '花钱 ¥' + r.cost)
            : null,
        ];
        const events = (r.events || []).map((ev, i) => h('div', { key: i, className: 'org-inbox__event' },
          h('span', { className: 'org-inbox__event-dot' }),
          h('span', null, inboxEventLine(ev)),
        ));
        const chosen = (r.options || []).indexOf(choice) !== -1 ? choice : '';
        const optionButtons = (r.options || []).map((opt) => h('button', {
          key: opt,
          type: 'button',
          className: 'org-inbox__option'
            + (r.recommendation === opt ? ' org-inbox__option--recommended' : '')
            + (chosen === opt ? ' org-inbox__option--selected' : ''),
          'aria-pressed': chosen === opt,
          disabled: busy || !canAct,
          onClick: () => { setChoice(opt); setDraft(''); },
        }, opt,
        r.recommendation === opt ? h('span', { className: 'org-inbox__option-rec' }, ' 建议') : null,
        chosen === opt ? h('span', { className: 'org-inbox__option-picked' }, ' · 已选') : null));
        const deepTalkOption = isComplex
          ? h('button', {
              key: '__deep-talk__',
              type: 'button',
              className: 'org-inbox__option org-inbox__option--recommended org-inbox__option--deep-talk',
              disabled: busy || typeof onConsult !== 'function',
              onClick: () => { setTalkTopic(r.summary); setTalkOpen(true); },
            }, '先深谈（推荐）', h('span', { className: 'org-inbox__option-rec' }, ' 复杂沟通'))
          : null;

        const replyArea = r.pending
          ? h('div', { className: 'org-inbox__reply' },
              h('div', { className: 'org-inbox__hint' },
                isComplex
                  ? '这是复杂沟通：建议先点「先深谈」聊清楚主题，再回来提交；也可直接选择选项或自定义回复：'
                  : (r.options || []).length > 0
                    ? '点击选项只选中，选好后点「提交」；也可自定义回复（与选项二选一）：'
                    : '这是一个通知：可直接「知道了」，或自定义回复（回答 / 追问）：'),
              (optionButtons.length > 0 || deepTalkOption)
                ? h('div', { className: 'org-inbox__options' }, deepTalkOption, optionButtons)
                : null,
              h('textarea', {
                className: 'org-inbox__input',
                rows: 2,
                value: draft,
                disabled: busy,
                placeholder: '回答或追问…',
                onChange: (e) => { setDraft(e.target.value); setChoice(''); },
              }),
              h('div', { className: 'org-inbox__reply-actions' },
                h('button', {
                  type: 'button',
                  className: 'org-inbox__btn org-inbox__btn--primary',
                  disabled: busy || !canAct || (!chosen && !draft.trim() && (r.options || []).length > 0),
                  onClick: () => submitAnswer(chosen || draft),
                }, busy ? '提交中…' : '提交'),
                (r.options || []).length === 0
                  ? h('button', {
                      type: 'button',
                      className: 'org-inbox__btn',
                      disabled: busy || !canAct,
                      onClick: () => submitAnswer(''),
                    }, '知道了')
                  : null,
                h('button', {
                  type: 'button',
                  className: 'org-inbox__btn',
                  disabled: busy || typeof onConsult !== 'function',
                  onClick: () => {
                    if (!talkOpen) setTalkTopic(talkTopic || r.summary);
                    setTalkOpen(!talkOpen);
                  },
                }, talkOpen ? '收起深谈' : '深谈'),
              ),
              talkOpen
                ? h('div', { className: 'org-inbox__talk' },
                    h('div', { className: 'org-inbox__hint' }, '深谈主题（默认取本请示摘要）'),
                    h('input', {
                      className: 'org-inbox__input',
                      value: talkTopic,
                      disabled: busy,
                      placeholder: r.summary,
                      onChange: (e) => setTalkTopic(e.target.value),
                    }),
                    h('button', {
                      type: 'button',
                      className: 'org-inbox__btn org-inbox__btn--primary',
                      disabled: busy || typeof onConsult !== 'function',
                      onClick: () => submitConsult(talkTopic.trim() || r.summary),
                    }, '发起深谈（fork 顾问）'),
                  )
                : null,
            )
          : h('div', { className: 'org-inbox__closed' },
              r.status === 'answered' ? '已答复' : r.status === 'canceled' ? '已取消' : r.status);

        const detailHead = h('div', { className: 'org-inbox__detail-head' },
          h('div', { className: 'org-inbox__subject-row' },
            h('div', { className: 'org-inbox__summary' }, r.summary),
            h('span', { className: 'org-inbox__chip org-inbox__chip--solid org-inbox__head-status' }, statusText),
          ),
          h('div', { className: 'org-inbox__chips org-inbox__head-chips' }, chips),
          h('div', { className: 'org-inbox__sender' },
            h('span', { className: 'org-inbox__avatar' }, inboxAvatarText(r.originSlot)),
            h('div', { className: 'org-inbox__sender-main' },
              h('div', null,
                h('span', { className: 'org-inbox__sender-name' }, originRole || r.originSlot),
                originRole ? h('span', { className: 'org-inbox__addr' }, r.originSlot) : null,
                delegated ? h('span', { className: 'org-inbox__delegated' }, '代发') : null,
              ),
              h('div', { className: 'org-inbox__to' }, '发给 老板（你）'),
            ),
            h('div', { className: 'org-inbox__when' },
              boardTime(r.createdAt),
              r.pending
                ? h('span', { className: 'org-inbox__head-wait' }, '已等 ' + inboxWaitLabel(r.waitMs))
                : null,
            ),
          ),
          h('div', { className: 'org-inbox__route' },
            '回复将交给：' + respLabel
              + (delegated ? ' · 原发起 ' + r.originSlot + ' → ' + respSlot : '')
              + ' · 答复后唤醒'),
          r.taskId ? h('div', { className: 'org-inbox__route' }, '任务：' + r.taskId) : null,
        );

        const detailBody = h('div', { className: 'org-inbox__detail-body' },
          h('div', { className: 'org-inbox__detail-text' }, r.detail || '无更多正文'),
          r.recommendation && (r.options || []).length === 0
            ? h('div', { className: 'org-inbox__source' }, '建议：' + r.recommendation)
            : null,
          (r.options || []).length > 0 && !r.pending
            ? h('div', { className: 'org-inbox__source' }, '选项：' + r.options.join(' / '))
            : null,
          h('div', { className: 'org-inbox__events' },
            h('div', { className: 'org-inbox__events-title' }, 'events 时间线'),
            events.length > 0 ? events : h('div', { className: 'org-inbox__hint' }, '（无事件）'),
            r.pending ? h('div', { className: 'org-inbox__pending-mark' }, '待回复') : null,
          ),
          replyArea,
        );
        detailNode = [detailHead, detailBody];
      }

      return h('div', { className: 'org-inbox' },
        filters,
        h('div', { className: 'org-inbox__mailbox' },
          h('div', { className: 'org-inbox__list' },
            h('div', { className: 'org-inbox__threads' }, feed),
            mergeBar,
          ),
          h('div', { className: 'org-inbox__detail' }, detailNode),
        ),
        notice ? h('div', { className: 'org-inbox__notice' }, notice) : null,
        error ? h('div', { className: 'org-inbox__error' }, error) : null,
      );
    }
