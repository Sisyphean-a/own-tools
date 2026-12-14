# Minimalist Dev Tracker

在 VS Code 内按仓库统计本地编码活动，用本地 SQLite 数据生成日报，并支持离线导出。扩展只读取工作区和写入本机存储，不上传网络。

## 功能

- 跟踪当前窗口工作区文件夹解析出的仓库和工作树，同时接收编辑器事件与文件系统事件。
- 按仓库和分支聚合活动会话；120 秒无活动或提交时结束会话。
- 使用 Git diff 记录本会话触达文件的已跟踪变更和未纳入 Git 文件变更。
- 在 Webview 中展示趋势热力线、按日统计、项目与文件类型明细和最近会话。
- 支持 `最近30天`、`本月`、`最近3个月`、`最近半年`、`最近1年`、`全部` 六档范围。
- 支持导出纯数据（JSON/YAML），或数据加离线 HTML 图表与说明文档。
- 自动把旧版 JSON 会话文件幂等导入 SQLite。

## 配置

| 设置 | 默认 | 用途 |
| --- | --- | --- |
| `minimalTracker.fileWatch.excludeGlobs` | `[]` | 相对跟踪根目录的额外排除模式 |
| `minimalTracker.flushBeforeReport` | `true` | 打开日报前先结算活动会话 |
| `minimalTracker.sharedStoragePath` | 空 | 跨 IDE 共享的存储根目录；空值时使用 `~/.minimalist-dev-tracker` |

## 命令

- `Minimal Tracker: Open Daily Report`
- `Minimal Tracker: Migrate Legacy Data to Shared Storage`

## 存储

数据写入存储根目录下的 `storage.db`。旧版按日期拆分的 JSON 文件会导入同一数据库，已导入或无效的会话不会重复写入。

## 开发

在 `own-tools` 仓库根目录执行：

```bash
npm ci
npm run build:tracker
npm test -w minimalist-dev-tracker
```

用 VS Code 打开仓库根目录，选择 `Run Minimalist Dev Tracker Extension`，按 `F5` 启动 Extension Development Host。

## 打包

```bash
npm run package -w minimalist-dev-tracker
```

生成的 `.vsix` 位于 `packages/vscode-minimalist-dev-tracker/`。
