---
scope: package:usage-peek
---

# usage-peek

## 职责

为 TypeScript、TSX 和 Vue 的明确静态目标提供反向使用位置查询，并把结果交给 VS Code 原生跳转或 References Peek；同时为可静态证明的资源 import 提供文件链接。它不是通用调用图或 Vue 运行时分析器。

## 公开边界

- VS Code 入口、激活条件、5 个命令、编辑器菜单、快捷键和全部设置定义在 `package.json#activationEvents` 与 `package.json#contributes`；静态资源链接没有独立配置项，遵从总开关。
- 运行时入口为 `src/extension.ts#activate`；文档入口为包目录 `README.md`。
- 命令包括使用位置、组件使用、emit 监听、清缓存和打开日志；单结果按 `usagePeek.singleResultBehavior` 直接跳转或展示 Peek。
- 配置可分别启停总功能、Vue/函数/组件/emit 查询、声明与 import 过滤、无结果提示及 Vue 缓存。

## 组成与依赖

- `ReverseDefinitionProvider` 负责从编辑器位置分派函数、组件和 emit 查询，不能确认目标时不替代原生定义跳转。
- `StaticAssetLinkProvider` 从 TypeScript、TSX 和 Vue script 的静态 import 识别资源名称；直接资源 import 链接到资源文件，资源重导出文件中的导出名称和资源路径也链接到资源文件，命名 import 经该文件链接到对应导出；模块级变量初始化器和 Vue 模板中的简单资源绑定链接回同一文件的 import。它不改写原生“转到定义”的候选结果。
- `ReferenceService` 调用 `vscode.executeReferenceProvider`，并按设置过滤声明和 import 引用；import 过滤只缓存紧凑的声明范围，不常驻引用文件源码。
- `ComponentSearchService` 基于静态 Vue import、标签与监听查询组件使用和直接父子级 emit；支持相对路径、`@/` 和 `tsconfig` paths。它维护按目标组件反查的工作区索引，首次进入 Vue 编辑器时异步预热，编辑单个 Vue 文件时仅替换该文件的记录。
- `VueFileCache` 缓存不含源码的 SFC 语义索引与行起始偏移；未打开文件通过工作区文件系统读取，文件内容、保存、创建、删除或改名时失效相应缓存或工作区索引。
- 运行时依赖 VS Code API、TypeScript Compiler API 与 Vue SFC/模板编译器；仅 VS Code API 由宿主提供，esbuild 将编译器打入 `dist/extension.js`，避免 VSIX 依赖工作区提升后的 `node_modules`。SFC 只做静态解析，构建使用 Vue 的独立 ESM 版本，避免把 Node 版本可选的模板引擎当成必需依赖。

## 关联约束

术语、支持范围和不变量见[领域上下文](../../requirements/contexts/usage-peek.md)。实现取舍、验收证据与未做的 GUI 冒烟记录见[历史](../../history/2026-07.md)。
