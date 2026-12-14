---
scope: context:reddit-reading
code-paths:
  - packages/vscode-reddit-edition
---

# Reddit 阅读

在日志查看器的外观下读取 Reddit，并把内容翻译成中文后以虚拟日志文档呈现。

## 通用语言

**隐蔽日志**：由 `logPresenter` 生成的、外观类似服务器日志的阅读内容；不是真实日志文件，也不使用 Webview。

**虚拟日志文档**：通过 `stealth-log:/r/<subreddit>/<postId>.log` 打开的只读文档。

**游客模式**：不携带 OAuth 令牌，直接访问 `www.reddit.com` 的匿名请求模式。

**翻译源**：`machine`、`deepseek` 或 `openrouter`；机器翻译始终作为 AI 源的回退。

**快速占位**：文档首次打开时立即返回原文结构，随后由后台翻译替换为译文。

## 稳定规则

1. 阅读内容只通过 `stealth-log:` 虚拟文档和日志格式输出；不注册 Webview，错误也以日志错误形式展示。
2. 侧边栏按 `logViewer.subreddits` 列出 subreddit，每次读取 25 条热门帖子并用 `after` 分页；帖子标题异步翻译后刷新树，失败时保留原文标题。
3. OAuth 模式使用 `oauth.reddit.com` 和 Bearer 令牌；游客模式使用 `www.reddit.com` 且不发送 Authorization。`forceAnonymous` 优先于已有令牌。
4. OAuth 权限固定为 `read identity mysubreddits`，使用永久授权；刷新令牌保存在 `SecretStorage`，访问令牌过期时自动刷新。
5. 默认本地回调地址为 `http://localhost:54321/callback`；本地回调失败时提示手动粘贴授权码。授权等待上限 180 秒，令牌请求超时 10 秒。
6. 所有 Reddit 请求按 2 秒间隔串行发送。帖子内容按帖子 ID 缓存，默认 30 分钟，可通过 `logViewer.cacheDuration` 调整；运行中修改时长立即生效。清除缓存只删除扩展登记的键。
7. AI 翻译需要对应 API Key；未配置或请求失败时回退机器翻译。AI 提示只包含前 10 条评论且最多展开 3 层，返回 JSON，请求超时 60 秒；返回内容必须通过结构校验。
8. 标题翻译失败时静默保留原文，不阻塞列表展示；正文和评论翻译失败时回退机器翻译。
9. 文档先展示快速占位，再在后台流式翻译并更新同一文档；评论按 `logViewer.wordWrapWidth` 硬换行，默认 80 字符。
10. 配置修改在运行时生效；`logViewer.auth.anonymous` 已废弃，读取时仅作为 `forceAnonymous` 的旧值兼容。
