# 架构范围索引

- `workspace`：根 `package.json` 定义 `packages/*` 工作区，各包独立构建、测试和发布，安装方式由宿主决定；`scripts/install-obsidian-plugin.mjs` 负责将构建产物安装到已有 Obsidian 插件目录（`--package` 指定包，缺省为 `obsidian-ai-rewrite`）。新增包仍归同一个根 `.codestable/`。
- `package:obsidian-ai-rewrite`：[Obsidian AI 改写插件](packages/obsidian-ai-rewrite.md)，代码位置 `packages/obsidian-ai-rewrite/`；公开边界由 `manifest.json` 的插件 ID、`src/main.ts` 的 Obsidian 命令和编辑器菜单，以及 `src/ai.ts` 的外部 Chat Completions 请求构成。领域映射：[context:selection-rewrite](../requirements/contexts/selection-rewrite.md)。
- `package:obsidian-svg-preview`：[Obsidian SVG 块预览插件](packages/obsidian-svg-preview.md)，代码位置 `packages/obsidian-svg-preview/`；公开边界由 `manifest.json` 的插件 ID、`src/main.ts` 注册的编辑器扩展与阅读视图后处理器、设置页开关构成。
- `package:usage-peek`：[Usage Peek](packages/usage-peek.md)，代码位置 `packages/vscode-usage-peek/`；VS Code 扩展身份、命令和设置由包内 `package.json` 定义。领域映射：[context:usage-peek](../requirements/contexts/usage-peek.md)。
- `package:fusi-tools`：[Fusi Tools](packages/fusi-tools.md)，代码位置 `packages/vscode-fusi-tools/`；`src/features/` 下的功能是同一 VS Code 扩展的内部模块。修改命令、视图、设置或激活方式前先核对[清单与运行时边界](packages/fusi-tools.md#清单与运行时边界)。
- `package:minimalist-dev-tracker`：[Minimalist Dev Tracker](packages/minimalist-dev-tracker.md)，代码位置 `packages/vscode-minimalist-dev-tracker/`；公开边界由包内 `package.json` 的命令与设置、`src/extension.js#activate` 和本地 SQLite 存储路径构成。领域映射：[context:activity-tracking](../requirements/contexts/activity-tracking.md)。
- `package:log-viewer`：[Log Viewer（Reddit Edition）](packages/log-viewer.md)，代码位置 `packages/vscode-reddit-edition/`；公开边界由包内 `package.json` 的视图、命令与设置、`stealth-log:` 虚拟文档和 VS Code 存储/SecretStorage 构成。领域映射：[context:reddit-reading](../requirements/contexts/reddit-reading.md)。
- `package:vscode-keywords-intersection`：[关键词交集搜索](packages/keywords-intersection.md)，代码位置 `packages/vscode-keywords-intersection/`；公开边界由 3 个命令、结果树、5 项设置和 Webview 搜索面板构成。领域映射：[context:keyword-search](../requirements/contexts/keyword-search.md)。

先按代码路径定位包页；只有出现跨包契约时才建立 `architecture/shared/` 页面。
