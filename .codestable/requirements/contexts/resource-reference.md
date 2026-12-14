---
scope: context:resource-reference
code-paths:
  - packages/vscode-fusi-tools/src/features/resourceManager
---

# 资源引用

## 通用语言

**代码地址**：供 AI 等调用方定位选中代码的文本引用，在 `@相对路径` 后附上行号；不是所选代码的内容。

## 稳定规则

- 以文件所属的工作区文件夹为路径基准，统一用 `/`；从 1 开始计行。单行用 `@路径:行`，多行用 `@路径:起始行-结束行`。只计入实际选中的行：多行选区若结束于下一行第 0 列，该行不计入。依据：[`codeReference.ts`](../../../packages/vscode-fusi-tools/src/features/resourceManager/codeReference.ts)。
- [复制代码地址](../../../packages/vscode-fusi-tools/src/features/resourceManager/commands.ts)要求活动编辑器有非空选区且文件在工作区内，否则明确提示，不降级为复制路径。它是独立的[编辑器菜单命令](../../../packages/vscode-fusi-tools/src/features/resourceManager/feature.json)，不改变资源管理器的路径复制命令。
