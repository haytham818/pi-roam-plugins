# Roam Compaction

调整 Pi Roam 自动上下文压缩的阈值，让长对话在合适的时机压缩，而不是固定使用 Durable 的默认值。设置入口在 Pi 设置的「压缩阈值」。

- **自动压缩**：达到阈值时自动压缩较早的上下文；关闭后只有手动 `/compact` 或上下文溢出时才会压缩。
- **预留 token**（`reserveTokens`，默认 16384）：给回答预留的空间。上下文超过「上下文窗口 − 预留」时，下一步请求会阻塞并先压缩。
- **后台压缩提前量**（`backgroundTokens`，默认 32768）：比阻塞阈值再低这么多 token 时就开始在后台压缩；`0` 关闭后台压缩。
- **保留最近 token**（`keepRecentTokens`，默认 20000）：摘要时约保留多少 token 的最近上下文原样不动。

留空表示使用默认值。修改保存在 Pi 的服务端，所有会话（包括已经打开的会话）从下一次请求起生效；单个对话自己的压缩设置（sessions 插件的 `setCompaction`）仍然按字段优先于这里的全局设置。

## 安装

从本仓库的检出中只安装此插件：

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-compaction
```

从 GitHub 安装时，先 clone 仓库再运行上面的命令，或安装整个仓库源并关闭其他插件：

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.secrets roam.websearch roam.ask roam.autoname roam.things
```

也可以在 Plugins 页面点击 Add plugin 选择这个目录或填写仓库地址，或写入 `pi.json` 的 `plugins.sources`。修改后点击 Apply 或运行 `pi-roam apply` 生效。

## 开发

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
