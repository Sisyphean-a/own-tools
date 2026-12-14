---
scope: package:vscode-keywords-intersection
---

# 关键词交集搜索

## 职责

在当前 VS Code 工作区中查找同时包含多个关键词的文件，并把结果交给快速选择器、资源管理器树、输出面板或独立 Webview 搜索面板。它只做字面关键词交集，不做正则、模糊或跨工作区搜索。

## 公开边界

- 3 个命令、1 个资源管理器视图和 5 项设置定义在包内 `package.json#contributes`。
- 搜索命令要求至少两个关键词；打开文件命令由结果视图和 Webview 调用。
- 扩展只读取工作区文件并调用本机 ripgrep，不访问网络或写入业务数据。

## 组成与依赖

- **入口**：`src/extension.ts#activate` 注册结果树、搜索命令、Webview 命令和打开文件命令；停用时释放输出通道。
- **搜索**：`src/search.ts#searchKeywordsIntersection` 优先调用 ripgrep，失败时回退 JavaScript 搜索；`findAllFiles` 按包含模式枚举文件，`containsAllKeywords` 做最终交集校验。
- **工具**：`src/utils.ts` 提供配置读取、关键词匹配、忽略模式、匹配位置和预览片段生成。
- **展示**：`src/resultView.ts` 负责快速选择器、输出面板和资源管理器树；`src/webviewPanel.ts` 与 `media/` 提供搜索面板、分页、过滤、预览和配置编辑。
- **构建**：`tsc` 输出到 `out/`，VSIX 不包含运行时 npm 依赖。

## 关联约束

关键词交集、搜索范围、全字匹配和 ripgrep 回退规则见[关键词搜索](../../requirements/contexts/keyword-search.md)。
