# pi-roam-plugins

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

开发和维护 Pi Roam 插件的 monorepo。仓库本身作为一个 Pi Roam 的插件源加载，每个插件位于 `packages/<plugin>/`，各自是一个独立的 npm workspace 与一个独立的插件包（Pi Roam 文档中的 layout E）。

## 插件

- [Roam Quota](packages/roam-quota/README.md)（`roam.quota`）：仅 Pi 所有者可见的 AI 用量与余额页面，显示 OpenCode Go 的 5 小时滚动、每周和每月用量，以及 DeepSeek API 余额和当前峰谷计费时段。
- [Roam Secrets](packages/roam-secrets/README.md)（`roam.secrets`）：通过对话框向人索要 secret，值不进入对话；agent 可在命令中通过 `run` 使用，输出自动脱敏。支持按会话/项目/全局记住，以及一次性使用或限时过期；Pi 设置的「Saved secrets」条目供所有者查看与删除。
- [Roam Web Search](packages/roam-websearch/README.md)（`roam.websearch`）：为 agent 提供网络搜索工具（Exa 或 Tavily）；所有者在 Pi 设置的「Web search」条目选择提供商并把 API 密钥保存到 Pi 的 Vault，密钥只在服务端使用。
- [Roam Todos](packages/roam-todos/README.md)（`roam.todos`）：为每个会话提供一份任务清单；agent 在开始前用 `roam__todos__todo__write` 写下计划，每完成一项就更新状态，清单实时显示在对话框上方。
- [Roam Auto Name](packages/roam-autoname/README.md)（`roam.autoname`）：自动为对话命名；用户发送第一条消息时用配置的模型生成标题，也可以在对话右键菜单里点击「自动重命名」手动重新生成，模型在 Pi 设置的「自动重命名」中选择。
- [Roam Ask](packages/roam-ask/README.md)（`roam.ask`）：增强的提问工具；agent 用 `roam__ask__question__ask` 一次问多个问题（写作回答、单选、多选，可带「其他」自由填写），工具调用等待回答并直接返回答案。
- [Roam Artideck](packages/roam-artideck/README.md)（`roam.artideck`）：连接 Pi Roam 与 Artideck；agent 用 `adeck` 绘制画板、文档等产物，评论与选择回到对应会话，并在会话侧边面板直接打开嵌入的 Artideck 查看器（经 Pi 转发，其他设备也能访问），左侧栏「AI 余额」下方有打开 Artideck 资料库的入口，等待处理的产物显示在会话头部，并在 Pi 设置中管理集成。

## 目录结构

```text
.
├── package.json          根：npm workspaces + chord.plugins（"packages/*"）与仓库级脚本
├── biome.json            继承 @earendil-works/pi-roam/biome.plugin.json
├── scripts/typecheck.mjs 对每个插件包运行 tsc
└── packages/
    └── roam-secrets/     一个插件目录（每个子目录即一个 npm workspace 与一个 Pi Roam 插件）
        ├── plugin.json   插件清单：name / version / title / description
        ├── package.json  npm 包：导出 contract，声明 peer/dev 依赖与脚本
        ├── plugin.ts     plugin("<name>")：生成插件所有名字的 maker
        ├── contract.ts   插件的公共契约（kind、view 等），其他插件可以导入
        ├── messages.ts   面向用户的多语言文本
        ├── server.ts     server facet
        ├── worker.ts     worker facet（如有）
        ├── web.tsx       page facet（页面视图，如有）
        ├── test/         服务端测试与页面测试
        ├── README.md     插件说明（面向选择插件的用户）
        ├── CHANGELOG.md  版本记录
        └── tsconfig.json 继承 @earendil-works/pi-roam/tsconfig.plugin.json
```

插件按需提供 facet（`server.ts`、`worker.ts`、`web.tsx` 等），文件位置与命名约定见 Pi Roam 文档 `plugins.md`。

## 环境要求

- Node.js >= 26.15.1（与 Pi Roam 一致；Pi Roam 的安装目录自带 Node，例如 Linux 下 `~/.local/share/pi/install/node/<version>/bin`）。
- npm（使用 npm workspaces）。

## 常用命令

在仓库根目录运行：

```sh
npm install --ignore-scripts   # 安装根目录与所有 workspace 的依赖
npm run format                 # Biome 格式化与自动修复
npm run check                  # 各插件 tsc + Biome + pi-roam plugin check
npm test                       # 所有插件的服务端测试（packages/*/test/*.test.ts）
npm run test:page              # 所有插件的页面测试（packages/*/test/*.test.tsx）
```

单个插件也可以在它自己的目录里运行：

```sh
cd packages/roam-secrets && npm run check && npm test && npm run test:page
```

## 新建插件

1. 在 `packages/` 下新建插件目录（目录名即该插件在仓库中的路径名；插件的身份由 `plugin.json` 的 `name` 决定）。可以从零创建，也可以复制现有插件后改名，或用 `pi-roam plugin new <临时目录> --name <name> --description "…"` 生成官方脚手架后再把文件移入 `packages/<插件目录>`（`plugin new` 会把该目录注册为当前 Pi 的插件源，如不需要可用 `pi-roam plugin remove` 移除）。
2. 配置：
   - `plugin.json`：`name`（形如 `acme.reading-list`，点分隔的 kebab-case；`pi.` 和 `earendil.` 为 Pi Roam 保留）、`title`、`description`、`version`；
   - `plugin.ts`：`plugin("<name>")` 与 maker 变量名；
   - `package.json`：`name`（发布到 npm 前可改成带 scope 的名字）、`version`（必须与 `plugin.json` 一致）、`exports`、依赖与脚本；
   - 按需添加 facet 文件（`contract.ts`、`server.ts`、`worker.ts`、`web.tsx`、`messages.ts` 等）与 `test/`；
   - `README.md` 与 `CHANGELOG.md`。
3. 如果新增了依赖，在仓库根目录运行 `npm install`。
4. 运行 `npm run check && npm test && npm run test:page`。

`pi-roam plugin check .` 会检查以下约定：

- `package.json` 必须有 `"type": "module"`，`peerDependencies` 包含 `@earendil-works/pi-roam`（范围需兼容当前 Pi Roam 版本），`devDependencies` 也包含它；React、Elanor 等宿主包不能写进依赖。
- `exports` 只导出 `contract` 等公共契约，不能导出 `own*.ts`。
- 每个插件目录需要 `plugin.json`、`README.md`（以 `# 标题` 开头并带一段说明）和继承 `@earendil-works/pi-roam/tsconfig.plugin.json` 的 `tsconfig.json`。
- 每个版本对应 `CHANGELOG.md` 里的 `## [<version>]` 小节。

## 在 Pi Roam 中加载

### 安装全部插件

仓库根目录本身就是一个插件源。Pi 运行后执行：

```sh
pi-roam plugin install /path/to/pi-roam-plugins
# 或直接从 GitHub 安装
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
```

也可以在 Plugins 页面点击 Add plugin 选择这个目录或填写仓库地址，或写入 `pi.json` 的 `plugins.sources`。

### 安装单个插件

每个插件目录本身也是一个独立的插件仓库（有自己的 `package.json`、`plugin.json` 与 facet 文件），可以只安装其中之一：

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/<插件目录>
# 例如只安装 Roam Secrets
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-secrets
```

插件目录与插件名对应：`roam-quota`（`roam.quota`）、`roam-secrets`（`roam.secrets`）、`roam-todos`（`roam.todos`）、`roam-websearch`（`roam.websearch`）、`roam-autoname`（`roam.autoname`）、`roam-ask`（`roam.ask`）、`roam-artideck`（`roam.artideck`）。

从 GitHub 安装单个插件时，先把仓库 clone 到本地，再像上面那样安装所需的 `<插件目录>`（Pi Roam 的 git 源按整个仓库安装）。如果已经安装了整个仓库源，但只想启用其中一部分，可以在 Plugins 页面单独关闭，或运行 `pi-roam plugin off <插件名…>`（例如 `pi-roam plugin off roam.quota roam.todos`）。

安装之后有改动时，在 Plugins 页面点击 Apply 或运行 `pi-roam apply` 即可生效。

更多文档见 Pi Roam 安装包的 `docs/`：`writing-plugins.md`、`plugins.md`、`testing.md`、`page.md`、`harness.md`、`names.md`。

## 许可证

本项目基于 MIT 许可证开源，详见 [LICENSE](LICENSE)。
