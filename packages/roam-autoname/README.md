# Roam Auto Name

自动为 Pi Roam 的对话命名：在用户发送第一条消息时使用配置的模型生成标题，也可以在对话的右键菜单中点击“自动重命名”手动重新生成。模型在 Pi 设置的“自动重命名”中选择。

- 第一次自动命名只对每个会话触发一次。
- 手动“自动重命名”会读取当前对话内容并覆盖当前标题。
- 模型请求在会话的 worker 中通过 Pi 的模型供应商配置完成，密钥不会进入页面或对话。
- 目前请选择使用默认连接配置的模型供应商（例如已登录的 OpenCode Go 等内置供应商）；带自定义连接配置的供应商会提示另选模型。

## 安装

从本仓库的检出中只安装此插件：

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-autoname
```

从 GitHub 安装时，先 clone 仓库再运行上面的命令，或安装整个仓库源并关闭其他插件：

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.secrets roam.websearch roam.ask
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
