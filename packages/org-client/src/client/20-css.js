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
`;
