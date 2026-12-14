# 关键词交集搜索

在 VS Code 工作区中查找同时包含多个关键词的文件。输入用空格分隔的关键词，扩展只返回全部命中的文件，并支持预览、过滤和关键词高亮。

## 功能

- 输入一个或多个关键词，按交集匹配；命令面板入口要求至少两个，Webview 面板允许单个关键词。结果展示文件名、相对路径和每个关键词的匹配统计。
- 优先使用 VS Code 内置或系统 `ripgrep`，不可用时回退到 JavaScript 搜索。
- 支持包含模式、忽略模式、大小写敏感、全字匹配和文件大小上限。
- 搜索结果同时展示在快速选择器、资源管理器侧边栏和输出面板。
- 独立 Webview 搜索面板支持文件预览、结果分页、文件类型/大小/修改时间/最少匹配数过滤。
- 单击预览、双击打开，可复制文件路径；打开文件时高亮所有关键词。

## 命令

- `交集搜索: 搜索多个关键词`
- `交集搜索: 打开搜索面板`
- `交集搜索: 打开文件`

## 配置

| 设置 | 默认 | 用途 |
| --- | --- | --- |
| `intersectionSearch.includePatterns` | 常见源码、样式、配置和文档扩展名 | 参与搜索的文件模式 |
| `intersectionSearch.ignorePatterns` | `node_modules`、`.git`、`dist`、`build`、压缩文件和 map | 排除的文件或目录模式 |
| `intersectionSearch.caseSensitive` | `false` | 是否区分大小写 |
| `intersectionSearch.wholeWord` | `false` | 是否按完整单词匹配 |
| `intersectionSearch.maxFileSize` | `1024` | 单文件大小上限，单位 KB |

## 使用

1. 打开命令面板，运行 `交集搜索: 打开搜索面板`，或使用 `交集搜索: 搜索多个关键词`。
2. 输入两个及以上关键词，用空格分隔。
3. 在结果中选择文件预览或打开；也可在资源管理器的“关键词交集搜索结果”视图中继续操作。

Webview 面板快捷键：`Ctrl/Cmd+Enter` 搜索，`Ctrl/Cmd+K` 聚焦搜索框，`Alt+W` 切换全字匹配，`Esc` 清除。

## 系统要求

- VS Code 1.74.0 或更高版本。
- 推荐安装 [ripgrep](https://github.com/BurntSushi/ripgrep) 以获得更好的搜索性能；未安装时自动回退到 JavaScript 搜索。

## 开发

在 `own-tools` 仓库根目录执行：

```bash
npm ci
npm run build:search
npm run test:search
npm run lint:search
```

用 VS Code 打开仓库根目录，选择 `Run Keywords Intersection Extension`，按 `F5` 启动扩展开发宿主。需要持续编译时运行 `npm run watch:search`。

## 打包

```bash
npm run package:search
```

生成的 `.vsix` 位于 `packages/vscode-keywords-intersection/`。
