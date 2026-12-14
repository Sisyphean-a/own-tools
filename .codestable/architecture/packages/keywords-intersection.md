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

- **入口**：`src/extension.ts#activate` 组装输出通道、`SearchService`、`ResultPresenter`、结果树和命令；停用时由 `context.subscriptions` 释放资源。
- **配置**：`src/config.ts` 读取 5 项设置，并校验 Webview 提交的配置类型；配置只在全局级别写入。
- **搜索**：`src/search/searchService.ts` 编排 ripgrep 与 JavaScript 两条路径；`fileScanner.ts` 用同一套关键词校验生成结果和预览，`matcher.ts` 同时负责命中判断与位置计算；`glob.ts` 负责忽略模式。
- **ripgrep**：`src/search/ripgrep.ts` 定位 VS Code 内置或系统可执行文件，使用 `--fixed-strings` 保证字面量语义；失败或不可用时回退 JavaScript 枚举。
- **展示**：`src/presentation/resultPresenter.ts` 负责快速选择器与输出面板，`treeProvider.ts` 负责资源管理器树，`webviewPanel.ts` 负责面板消息与 HTML，`openFile.ts` 统一打开与高亮。
- **预览**：`src/search/preview.ts` 先转义文件内容再包裹关键词标记，预览 HTML 不直接包含原始文件内容。
- **构建**：`tsc` 输出到 `out/`，编译前清理旧产物；VSIX 不包含运行时 npm 依赖。

## 关联约束

关键词交集、搜索范围、全字匹配和 ripgrep 回退规则见[关键词搜索](../../requirements/contexts/keyword-search.md)。
