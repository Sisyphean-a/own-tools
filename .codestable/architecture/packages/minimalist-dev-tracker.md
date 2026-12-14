---
scope: package:minimalist-dev-tracker
---

# Minimalist Dev Tracker

## 职责

在 VS Code 内按仓库统计本地编码活动，保存到本机 SQLite，并生成日报和离线导出。它只观察当前窗口工作区，不做系统级全时段采集，也不上传数据。

## 公开边界

- VS Code 入口、激活条件、2 个命令和 3 项设置定义在包内 `package.json#activationEvents` 与 `package.json#contributes`。
- 运行时入口为 `src/extension.js#activate`；主命令打开日报 Webview，另一个命令导入旧版存储。
- 数据默认写入 `~/.minimalist-dev-tracker/storage.db`，可由 `minimalTracker.sharedStoragePath` 指定绝对路径。

## 组成与依赖

- **入口**：`src/extension.js` 只做装配和生命周期管理，按顺序创建配置、路径注册表、存储运行时、时间跟踪器和三个运行时模块。
- **采集**：`src/core/trackingRuntime.js` 组装 `runtimeTracker`、编辑器和 Git 监听、路径注册表重建与配置重载；`pathRegistry` 判断路径是否属于当前窗口仓库或工作树；`fileActivityWatcher` 按允许根创建 watcher，并忽略 `.git` 内部路径和配置的排除模式。
- **会话**：`timeTracker` 按仓库维护会话，120 秒无活动或提交时结束；LOC 只使用本会话触达文件的 diff，提交后用提交 diff 补偿。
- **存储**：`src/core/storageRuntime.js` 计算共享目录、执行旧版迁移并创建存储；`sqliteStorage` 与 `sqliteDatabase` 读写 `sessions` 表；`storageMigration` 幂等导入旧版按日期 JSON。
- **日报**：`src/core/reportRuntime.js` 创建导出器和 `reportPanelController`；控制器打开 Webview，读取当前窗口仓库且 LOC 非零的数据；`dailyReportView` 渲染趋势热力线、按日统计、项目和文件类型明细以及最近会话。
- **导出**：`exportRunner` 与 `reportExporter` 生成纯数据或数据加 HTML 包；HTML 使用包内 `assets/echarts.min.js`，不依赖网络。
- **构建**：esbuild 把扩展与 `sql.js` 打成 `dist/extension.js`，WASM 文件随 `dist/` 一起打包，避免 VSIX 依赖工作区提升后的 `node_modules`。

## 关联约束

术语、统计口径和导出规则见[编码活动统计](../../requirements/contexts/activity-tracking.md)。
