# package:fusi-tools

一个 VS Code Extension Host 包，公开边界是清单声明的命令、菜单、视图与设置。Git 功能依赖 VS Code 内置的 `vscode.git` 扩展，由仓库解析器接入。

## 清单与运行时边界

- [`package.base.json`](../../../packages/vscode-fusi-tools/package.base.json) 保存扩展公共元数据，各功能在 `src/features/<模块>/feature.json` 声明 VS Code 贡献项。由 [`generate-manifest.js`](../../../packages/vscode-fusi-tools/scripts/generate-manifest.js) 按 [`feature-schema.json`](../../../packages/vscode-fusi-tools/scripts/feature-schema.json) 校验功能清单并生成包内 `package.json`；修改源清单，不手改生成物。
- `onStartupFinished` 是扩展宿主的激活事件，不等于所有功能均在启动时初始化。[`extension.ts`](../../../packages/vscode-fusi-tools/src/extension.ts) 从 [`modules.ts`](../../../packages/vscode-fusi-tools/src/modules.ts) 注册模块，由 [`featureLoader.ts`](../../../packages/vscode-fusi-tools/src/featureLoader.ts) 先注册懒触发入口，再启动启动型模块。命令与视图共享模块初始化；懒视图由 [`lazyViewHost.ts`](../../../packages/vscode-fusi-tools/src/lazyViewHost.ts) 先挂代理，再接入实际数据提供者。新增贡献项时，核对清单声明和实际注册是否一致。

## 功能入口

| 模块 | 代表性源码 |
| --- | --- |
| `smartTranslate` | [`index.ts`](../../../packages/vscode-fusi-tools/src/features/smartTranslate/index.ts) 接收编辑器选区，[`translator.ts`](../../../packages/vscode-fusi-tools/src/features/smartTranslate/translator.ts) 处理翻译请求；见[智能翻译](../../requirements/contexts/smart-translate.md)。 |
| `resourceManager` | [`index.ts`](../../../packages/vscode-fusi-tools/src/features/resourceManager/index.ts) 拥有模块定义、懒触发和运行时命令注册；`src/modules.ts` 对此模块只做装配。新增资源命令在本功能目录内修改；代码地址规则见[资源引用](../../requirements/contexts/resource-reference.md)。 |
| `aiCommit` | [`index.ts`](../../../packages/vscode-fusi-tools/src/features/aiCommit/index.ts) 注册提交助手，[`ai.ts`](../../../packages/vscode-fusi-tools/src/features/aiCommit/ai.ts) 接入模型。 |
| `gitIgnoreManager` / `gitWorktree` | [`gitIgnoreManager/index.ts`](../../../packages/vscode-fusi-tools/src/features/gitIgnoreManager/index.ts) 注册忽略标记入口，[`worktreeService.ts`](../../../packages/vscode-fusi-tools/src/features/gitWorktree/worktreeService.ts) 执行工作树 Git 操作。 |
| `projectFavorites` / `scratchpad` | [`projectFavorites/index.ts`](../../../packages/vscode-fusi-tools/src/features/projectFavorites/index.ts) 接入常用文件，[`ScratchpadViewProvider.ts`](../../../packages/vscode-fusi-tools/src/features/scratchpad/ScratchpadViewProvider.ts) 承载随手记 Webview。 |

AI 提交、忽略标记和工作树的仓库选择共用 [`repositoryResolver.ts`](../../../packages/vscode-fusi-tools/src/features/git/shared/repositoryResolver.ts)。使用该解析器的入口优先按命令资源、活动编辑器、唯一有暂存变更的仓库、唯一仓库定位；仍不明确时要求选择，不默认使用仓库列表首项。
