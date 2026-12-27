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
`;