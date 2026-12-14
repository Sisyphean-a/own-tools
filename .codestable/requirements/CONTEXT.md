---
scope: workspace
---

# 领域上下文

工作区以 `packages/*` 容纳不同宿主的工具包。包边界不自动成为领域边界，领域事实由下列上下文拥有。

## 作用域

- [context:selection-rewrite](contexts/selection-rewrite.md)：在 Obsidian 中对选中内容改写或在光标处生成，并决定是否应用结果。代码位置：`packages/obsidian-ai-rewrite/`。
- [context:usage-peek](contexts/usage-peek.md)：在 VS Code 中反查静态使用位置和定位资源来源。代码位置：`packages/vscode-usage-peek/`。
- [context:smart-translate](contexts/smart-translate.md)：智能翻译、翻译方向与翻译源。代码位置：`packages/vscode-fusi-tools/src/features/smartTranslate/`。
- [context:resource-reference](contexts/resource-reference.md)：资源路径和编辑器代码地址。代码位置：`packages/vscode-fusi-tools/src/features/resourceManager/`。
- [context:activity-tracking](contexts/activity-tracking.md)：在 VS Code 中统计本地编码活动并生成日报。代码位置：`packages/vscode-minimalist-dev-tracker/`。
- [context:reddit-reading](contexts/reddit-reading.md)：以日志外观阅读 Reddit 并翻译内容。代码位置：`packages/vscode-reddit-edition/`。
- [context:keyword-search](contexts/keyword-search.md)：在工作区内按关键词交集筛选文件。代码位置：`packages/vscode-keywords-intersection/`。

工作区暂无跨上下文共用的业务术语或规则；不创建空的 `shared/` 页面。
