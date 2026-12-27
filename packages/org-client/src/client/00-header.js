// org-client Client half：DSH 右侧边栏「agent-org」tab。
// 风格对齐原生：全部用 --dsw-alias-* / --dsw-* 主题 token，自适应 light/dark。
// 本目录为「片段源文件」，构建时按文件名序号拼接成 dist/client.js（静态 bundle，无 bundler）。
window.__ModuleLoader__.load({
  id: '@local/org-client',
  factory(require) {
    const React = require('react');
    const h = React.createElement;