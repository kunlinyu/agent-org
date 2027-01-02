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
.org-stagebar {
  display: flex; flex: none; flex-wrap: wrap; align-items: baseline; gap: 4px 10px;
  padding: 4px 10px 6px; font-size: 11px; color: var(--dsw-alias-label-secondary);
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.org-stagebar__name { font-weight: 600; color: var(--dsw-alias-label-primary); }
.org-stagebar__meta { color: var(--dsw-alias-label-tertiary); }
.org-stagebar--empty { color: var(--dsw-alias-label-tertiary); }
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

/* 内容区（占位空态） */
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
.org-tree__model { color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.org-tree__status { margin-left: auto; color: var(--dsw-alias-label-tertiary); }

/* 看板（Step 44）：三层 + 筛选排序 + 点击展开详情 */
.org-board {
  flex: 1 1 auto; min-height: 0; overflow: auto;
  padding: 8px 12px 16px;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  color: var(--dsw-alias-label-primary);
}
.org-board__section { padding: 6px 0 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l4); }
.org-board__section:last-child { border-bottom: 0; }
.org-board__heading { font-size: 13px; font-weight: 600; margin: 0 0 4px; }
.org-board__subhead { margin: 10px 0 2px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.org-board__empty {
  margin: 6px 0; padding: 12px 8px; text-align: center;
  border: 0.5px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-tertiary); font-size: 12px;
}
.org-board__alert {
  margin: 0 0 8px; padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-state-warn-primary);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-state-warn-primary); font-size: 12px;
}
.org-board__alert-title { font-weight: 600; }
.org-board__alert-path { word-break: break-all; }
.org-board__ms-row { display: flex; align-items: center; gap: 6px; padding: 4px 0; }
.org-board__ms-name { font-weight: 600; word-break: break-word; }
.org-board__ms-status { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.org-board__ms-pct { flex: none; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.org-board__progress {
  flex: 1; min-width: 36px; height: 8px; overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 2px;
}
.org-board__progress-fill { display: block; height: 100%; background: var(--dsw-alias-label-primary); }
.org-board__filters { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 2px 0 4px; }
.org-board__filter { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-board__select {
  max-width: 96px; padding: 1px 2px; font: inherit; font-size: 11px;
  color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 3px;
}
.org-board__clear {
  border: 0; background: none; padding: 0 2px; cursor: pointer;
  color: var(--dsw-alias-brand-primary); font-size: 11px;
}
.org-board__item { border-bottom: 0.5px solid var(--dsw-alias-border-l4); }
.org-board__item:last-child { border-bottom: 0; }
.org-board__row {
  display: flex; align-items: center; gap: 5px; min-height: 26px; padding: 3px 0;
  cursor: pointer; user-select: none;
}
.org-board__row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-board__caret { flex: none; width: 11px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-board__id { flex: none; font-weight: 600; white-space: nowrap; }
.org-board__title { flex: 1 1 60px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.org-board__chip {
  flex: none; padding: 0 4px; font-size: 11px; line-height: 16px; white-space: nowrap;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 3px;
  color: var(--dsw-alias-label-secondary);
}
.org-board__chip--solid {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-board__meta { padding: 0 0 4px 16px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); word-break: break-word; }
.org-board__detail {
  margin: 4px 0 6px 16px; padding: 5px 8px; font-size: 12px; line-height: 1.5;
  border-left: 2px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  word-break: break-word; white-space: pre-wrap;
}
.org-board__detail > div + div { margin-top: 2px; }
.org-board__detail-line { margin-top: 2px; }
.org-board__muted { color: var(--dsw-alias-label-tertiary); }
.org-board__done { margin-top: 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-board__report { padding: 6px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l4); }
.org-board__report:last-child { border-bottom: 0; }
.org-board__report-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12px; }
.org-board__report-reporter { font-weight: 600; }
.org-board__report-conclusion { margin: 2px 0; line-height: 1.45; word-break: break-word; }
.org-board__path {
  display: block; font-size: 11px; cursor: pointer; word-break: break-all;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--dsw-alias-label-tertiary);
  text-decoration: underline; text-decoration-style: dotted;
}

/* 收件箱（Step 47）：邮箱式三段 */
.org-inbox {
  flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  color: var(--dsw-alias-label-primary);
}
.org-inbox__filters { flex: none; display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 10px 0; }
.org-inbox__filter-btn {
  border: 0.5px solid var(--dsw-alias-border-l2); background: none;
  color: var(--dsw-alias-label-secondary); font-size: 11px;
  padding: 2px 6px; border-radius: 3px; cursor: pointer;
}
.org-inbox__filter-btn--active {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-inbox__mailbox {
  flex: 1 1 auto; min-height: 0; display: flex; margin-top: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l4);
}
.org-inbox__list {
  flex: 0 0 40%; min-width: 140px; min-height: 0;
  display: flex; flex-direction: column;
  border-right: 0.5px solid var(--dsw-alias-border-l4);
}
.org-inbox__threads { flex: 1 1 auto; min-height: 0; overflow: auto; }
.org-inbox__group-title {
  padding: 4px 8px 2px; font-size: 11px; font-weight: 600;
  color: var(--dsw-alias-label-tertiary);
}
.org-inbox__thread {
  display: flex; align-items: flex-start; gap: 4px;
  padding: 5px 6px; cursor: pointer;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}
.org-inbox__thread:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-inbox__thread--selected { background: var(--dsw-alias-interactive-bg-hover); box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary); }
.org-inbox__thread--unread .org-inbox__thread-summary,
.org-inbox__thread--unread .org-inbox__slot { font-weight: 600; }
.org-inbox__check { flex: none; margin: 1px 0 0; }
.org-inbox__dot {
  flex: none; width: 7px; height: 7px; margin-top: 5px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 50%;
}
.org-inbox__dot--unread {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
}
.org-inbox__thread-main { flex: 1; min-width: 0; }
.org-inbox__thread-head {
  display: flex; align-items: baseline; justify-content: space-between; gap: 4px;
  font-size: 11px; color: var(--dsw-alias-label-secondary);
}
.org-inbox__slot { flex: none; font-weight: 600; }
.org-inbox__wait {
  flex: none; max-width: 70%; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; font-size: 10px; color: var(--dsw-alias-label-tertiary);
}
.org-inbox__thread-summary {
  margin-top: 1px; font-size: 12px; line-height: 1.35;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden; word-break: break-word;
}
.org-inbox__empty {
  padding: 18px 8px; text-align: center;
  color: var(--dsw-alias-label-tertiary); font-size: 12px;
}
.org-inbox__detail { flex: 1 1 0; min-width: 0; overflow: auto; }
.org-inbox__detail-head {
  position: sticky; top: 0; z-index: 2;
  padding: 8px 10px 7px; background: var(--dsw-alias-bg-base);
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}
.org-inbox__detail-empty {
  padding: 20px 10px; text-align: center;
  color: var(--dsw-alias-label-tertiary); font-size: 12px;
}
.org-inbox__detail-body { padding: 8px 10px 14px; }
.org-inbox__subject-row { display: flex; align-items: flex-start; gap: 6px; }
.org-inbox__summary { flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 600; line-height: 1.45; word-break: break-word; }
.org-inbox__head-status { flex: none; white-space: nowrap; }
.org-inbox__head-chips { margin: 4px 0 0; }
.org-inbox__sender { display: flex; align-items: flex-start; gap: 6px; margin-top: 6px; }
.org-inbox__avatar {
  flex: none; width: 26px; height: 26px; border-radius: 50%;
  border: 0.5px solid var(--dsw-alias-border-l2);
  display: flex; align-items: center; justify-content: center;
  font-size: 9px; font-weight: 600; color: var(--dsw-alias-label-secondary);
}
.org-inbox__sender-main { flex: 1; min-width: 0; font-size: 11px; line-height: 1.45; }
.org-inbox__sender-name { font-size: 13px; font-weight: 600; }
.org-inbox__addr { margin-left: 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-inbox__delegated { margin-left: 4px; font-size: 10px; color: var(--dsw-alias-state-warn-primary); }
.org-inbox__to { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-inbox__when { flex: none; text-align: right; white-space: nowrap; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-inbox__head-wait { display: block; font-size: 10px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.org-inbox__route { margin-top: 3px; font-size: 11px; color: var(--dsw-alias-label-tertiary); word-break: break-word; }
.org-inbox__detail-text { white-space: pre-wrap; margin: 4px 0 6px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.org-inbox__chips { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0; }
.org-inbox__chip {
  padding: 0 4px; font-size: 11px; line-height: 16px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 3px;
  color: var(--dsw-alias-label-secondary);
}
.org-inbox__chip--solid {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-inbox__source { margin-top: 3px; font-size: 11px; color: var(--dsw-alias-label-tertiary); word-break: break-word; }
.org-inbox__events { margin-top: 8px; padding-top: 6px; border-top: 0.5px dashed var(--dsw-alias-border-l2); }
.org-inbox__events-title { margin-bottom: 3px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary); }
.org-inbox__event { display: flex; gap: 5px; padding: 2px 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.org-inbox__event-dot { flex: none; width: 5px; height: 5px; margin-top: 6px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.org-inbox__pending-mark { margin-top: 4px; font-size: 11px; color: var(--dsw-alias-state-warn-primary); }
.org-inbox__reply { margin-top: 8px; padding-top: 8px; border-top: 0.5px solid var(--dsw-alias-border-l4); }
.org-inbox__hint { margin: 2px 0 4px; font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); }
.org-inbox__options { display: flex; flex-direction: column; gap: 4px; margin: 4px 0; }
.org-inbox__option {
  text-align: left; padding: 3px 7px; font-size: 12px; line-height: 1.4;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); cursor: pointer;
}
.org-inbox__option:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-inbox__option--recommended {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-inbox__option-rec { font-size: 11px; }
.org-inbox__option--selected {
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary);
  font-weight: 600;
}
.org-inbox__option-picked { font-size: 11px; }
.org-inbox__option:disabled, .org-inbox__btn:disabled { opacity: 0.5; cursor: default; }
.org-inbox__input {
  width: 100%; box-sizing: border-box; resize: vertical;
  padding: 4px 6px; font: inherit; font-size: 12px; line-height: 1.4;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
}
.org-inbox__reply-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.org-inbox__btn {
  padding: 2px 7px; font-size: 12px; border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); cursor: pointer;
}
.org-inbox__btn--primary {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-inbox__closed { margin-top: 8px; padding-top: 6px; border-top: 0.5px solid var(--dsw-alias-border-l4); font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.org-inbox__talk { margin-top: 6px; padding-top: 6px; border-top: 0.5px dashed var(--dsw-alias-border-l2); }
.org-inbox__merge { flex: none; padding: 6px 8px; border-top: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.org-inbox__merge-title { margin-bottom: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.org-inbox__notice { flex: none; padding: 4px 10px; font-size: 11px; color: var(--dsw-alias-state-success-primary); }
.org-inbox__error { flex: none; padding: 4px 10px; font-size: 11px; color: var(--dsw-alias-state-error-primary); word-break: break-word; }

/* 成本（Step 50）：总览卡 + 三维度切换 + 排序 + 展开明细 */
.org-cost {
  flex: 1 1 auto; min-height: 0; overflow: auto;
  padding: 8px 12px 16px; text-align: left;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  color: var(--dsw-alias-label-primary);
}
.org-cost__card {
  padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-base);
}
.org-cost__label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.org-cost__main { font-size: 28px; font-weight: 700; line-height: 1.3; }
.org-cost__meta { margin-top: 2px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.org-cost__note { margin-top: 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-cost__alert {
  margin: 8px 0 0; padding: 6px 8px;
  border: 0.5px solid var(--dsw-alias-state-warn-primary);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-state-warn-primary); font-size: 12px;
}
.org-cost__alert-title { font-weight: 600; }
.org-cost__alert-path { word-break: break-all; }
.org-cost__toolbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 4px 8px; margin: 8px 0 4px;
}
.org-cost__dims, .org-cost__sorts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.org-cost__sort-label { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.org-cost__pill {
  padding: 2px 7px; font: inherit; font-size: 12px; line-height: 1.4;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
  background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer;
}
.org-cost__pill:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-cost__pill--active {
  background: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.org-cost__table { width: 100%; border-collapse: collapse; font-size: 12px; }
.org-cost__table th {
  padding: 4px 6px; text-align: left; font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.org-cost__table td {
  padding: 4px 6px; vertical-align: top;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}
.org-cost__num { text-align: right !important; white-space: nowrap; font-variant-numeric: tabular-nums; }
.org-cost__model { color: var(--dsw-alias-label-tertiary); word-break: break-word; }
.org-cost__row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.org-cost__row-toggle {
  padding: 0; border: 0; background: none; color: inherit; font: inherit;
  text-align: left; cursor: pointer; word-break: break-word;
}
.org-cost__detail-row td {
  padding: 4px 6px 6px 16px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px; line-height: 1.5;
}
.org-cost__empty {
  margin: 8px 0 0; padding: 20px 8px; text-align: center;
  border: 0.5px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-tertiary); font-size: 12px;
}
.org-cost__hint { margin-top: 6px; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
`;
