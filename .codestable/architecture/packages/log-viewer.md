---
scope: package:log-viewer
---

# Log Viewer（Reddit Edition）

## 职责

把 Reddit 内容伪装成普通日志文件，在 VS Code 侧边栏和虚拟文档中阅读，并自动翻译成中文。扩展不使用 Webview，也不把内容上传到自有服务。

## 公开边界

- 入口、激活条件、2 个视图、9 个命令和 13 项设置定义在包内 `package.json#contributes`。
- 阅读入口是 `stealth-log:` 虚拟文档；侧边栏提供账户信息和按 subreddit 分组的帖子列表。
- 缓存写入 VS Code `globalState`，OAuth 刷新令牌写入 `SecretStorage`；不新增本地数据库或独立配置文件。

## 组成与依赖

- **入口**：`src/extension.ts#activate` 组装配置、限流、缓存、OAuth、Reddit 客户端、翻译器、两个 TreeView、虚拟文档 Provider 和命令，并监听配置变化；配置解析统一走 `resolveTranslationSettings`。
- **领域**：`src/domain/models.ts` 与 `interfaces.ts` 定义帖子、评论、翻译设置和客户端/翻译服务接口。
- **Reddit**：`redditClient` 按匿名或 OAuth 选择主机并串行请求；`redditResponse` 校验并解析帖子、评论和账户 JSON，HTTP 客户端不直接处理响应结构。
- **认证**：`oauthManager` 负责授权、刷新和会话恢复；`authServer` 提供默认 `54321` 端口的本地回调，失败时退回手动粘贴授权码。
- **翻译**：`translator` 选择 `machine`、`deepseek` 或 `openrouter` 策略；`translationStrategies` 共用一个 OpenAI 兼容实现，`translationResponse` 负责代码块清理、结构校验和 JSON 解析，AI 不可用时回退机器翻译。
- **展示**：`treeProvider` 加载 subreddit 和帖子并按帖子增量翻译标题，`contentProvider` 提供虚拟日志并触发去重的后台翻译，`logPresenter` 输出日志格式，`accountProvider` 管理账户视图，`logUri` 校验虚拟文档路径并生成缓存键。
- **缓存**：`CacheManager` 只清理自己登记的键，写入全部等待完成；缓存时长可随配置更新。
- **构建**：esbuild 将扩展和 `axios` 打成 `dist/extension.js`，VSIX 不依赖工作区提升后的 `node_modules`。

## 关联约束

术语、认证与翻译回退规则见 [Reddit 阅读](../../requirements/contexts/reddit-reading.md)。
