# Log Viewer (Reddit Edition)

一个伪装成日志查看器的 VS Code 扩展：把 Reddit 内容拉取到虚拟文档中，以普通服务器日志的形式展示，并把标题、正文和评论自动翻译成中文。扩展不使用 Webview。

## 功能

- 侧边栏按配置的 subreddit 列出热门帖子，每个帖子显示为 `.log` 文件。
- 通过 `stealth-log:` 虚拟文档阅读帖子；标题、作者、评分、正文和嵌套评论按日志格式排列。
- 先展示快速占位内容，再在后台流式翻译并刷新同一文档；结果按帖子缓存。
- 翻译源支持 `machine`（Google 翻译）、`deepseek` 和 `openrouter`；AI 源不可用或失败时回退到机器翻译。
- 支持匿名模式和 Reddit OAuth2 登录；登录令牌保存在 VS Code SecretStorage。
- 请求按 2 秒间隔串行发送，避免触发 Reddit 限流。
- 账户视图提供登录、登出、匿名切换、清除缓存和打开设置。

## 配置

| 设置 | 默认 | 用途 |
| --- | --- | --- |
| `logViewer.subreddits` | `["programming"]` | 侧边栏展示的 subreddit |
| `logViewer.translationProvider` | `machine` | `machine`、`deepseek` 或 `openrouter` |
| `logViewer.deepseekApiKey` | 空 | DeepSeek API Key |
| `logViewer.deepseekModel` | `deepseek-chat` | DeepSeek 模型 |
| `logViewer.openRouterApiKey` | 空 | OpenRouter API Key |
| `logViewer.openRouterModel` | `qwen/qwen-2.5-7b-instruct` | OpenRouter 模型 ID |
| `logViewer.cacheDuration` | `30` | 内容缓存时长（分钟） |
| `logViewer.wordWrapWidth` | `80` | 评论正文硬换行宽度 |
| `logViewer.auth.clientId` | 空 | Reddit OAuth2 Client ID |
| `logViewer.auth.redirectUri` | `http://localhost:54321/callback` | OAuth2 回调地址 |
| `logViewer.auth.autoRestoreSession` | `true` | 启动时恢复登录会话 |
| `logViewer.auth.forceAnonymous` | `false` | 强制匿名，即使存在令牌也不使用 OAuth |
| `logViewer.auth.anonymous` | `false` | 已废弃，仅作为旧配置兼容 |

## OAuth2 登录

1. 在 [Reddit Apps](https://www.reddit.com/prefs/apps) 创建 `installed app`。
2. 回调地址填写 `http://localhost:54321/callback`。
3. 在设置中填入 `logViewer.auth.clientId`。
4. 在账户视图点击 `登录 (OAuth2)`，在浏览器中完成授权。

本地回调不可用时会提示手动粘贴授权码。OAuth 使用 `read identity mysubreddits` 权限，并保存刷新令牌用于后续恢复。

## 命令

- `Log Viewer: 刷新日志`
- `Log Viewer: 刷新所有日志`
- `Log Viewer: 清除缓存`
- `Log Viewer: 加载更多`
- `Log Viewer: 加载更多评论`
- `Log Viewer: 设置`
- `Log Viewer: 登录 (OAuth2)`
- `Log Viewer: 登出`
- `Log Viewer: 切换匿名模式 (Guest Mode)`
- `Log Viewer: 刷新账户状态`

## 开发

在 `own-tools` 仓库根目录执行：

```bash
npm ci
npm run check:reddit
npm run test:reddit
npm run build:reddit
```

用 VS Code 打开仓库根目录，选择 `Run Reddit Edition Extension`，按 `F5` 启动扩展开发宿主。需要持续编译时运行 `npm run watch:reddit`。

## 打包

```bash
npm run package:reddit
```

扩展由 esbuild 打包到 `dist/extension.js`，`.vsix` 生成在 `packages/vscode-reddit-edition/`。
