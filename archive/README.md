# 归档插件

此目录保存已归档的自制 Pi Roam 插件，仅供查阅与参考，不再作为活跃插件维护、安装或发布。其中多数插件的功能已由 pi-continuo 提供更好的版本替代。

## 归档插件

- [Roam Ask](roam-ask/README.md)（`roam.ask`）：增强的提问工具；原位于 `packages/roam-ask`。
- [Roam Auto Name](roam-autoname/README.md)（`roam.autoname`）：自动为对话命名；原位于 `packages/roam-autoname`。
- [Roam Artideck](roam-artideck/README.md)（`roam.artideck`）：连接 Pi Roam 与 Artideck；原位于 `packages/roam-artideck`。
- [Roam Quota](roam-quota/README.md)（`roam.quota`）：仅 Pi 所有者可见的 AI 用量与余额页面；原位于 `packages/roam-quota`，此前在提交 `1a7f8e4` 中删除，现从其父提交恢复并归档。
- [Roam Todos](roam-todos/README.md)（`roam.todos`）：会话任务清单；原位于 `packages/roam-todos`。

## 为什么不再作为活跃插件

根 `package.json` 的 `workspaces` 与 `chord.plugins` 都只包含 `packages/*`，`scripts/typecheck.mjs`、`npm test` 与 `npm run test:page` 也只遍历 `packages/*`。因此 `archive/` 中的插件不会被安装依赖、发布、类型检查、测试或作为 Pi Roam 插件加载；每个子目录保留原来的文件与提交历史。

每个归档插件的 `README.md` 开头都说明了归档状态，安装与开发说明不再适用。其中由 pi-continuo 替代的功能请使用 pi-continuo。
