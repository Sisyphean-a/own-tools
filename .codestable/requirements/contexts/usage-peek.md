---
scope: context:usage-peek
code-paths:
  - packages/vscode-usage-peek
---

# Usage Peek 领域上下文

## 通用语言

- **Usage Peek**：从声明、组件入口或 emit 事件反向查询使用位置的 VS Code 扩展。
- **反向查询目标**：函数/方法声明名、Vue 组件入口、`defineEmits` 声明或其返回变量的静态事件调用、父组件静态监听名。
- **直接父组件监听**：导入子组件的同一模板标签上的 `@event` 或 `v-on:event`；不沿组件树继续追踪。
- **原生 References Peek**：多结果时交给 VS Code 的原生引用列表；单结果可按配置直接跳转。
- **静态资源链接**：由 DocumentLinkProvider 标记的静态资源 import 名称，按 Ctrl/Cmd 点击后打开资源文件或定位到其第一层来源源码文件中的对应导出；资源重导出中的导出名称和资源路径则打开资源文件；模块级变量初始化器和 Vue 模板中的简单绑定则回到同一文件的 import。

## 稳定规则与不变量

1. 只处理可由 TypeScript AST 与 Vue SFC/模板 AST 明确证明的静态写法；动态组件、动态或拼接事件、`$attrs` 透传、宏包装、多层 emit、Vue JSX/TSX 事件、跨仓库和完整调用图不在范围内。
2. 函数反向查询只能从受支持函数或方法的**声明名称**触发；调用位置必须保留 TypeScript 或 Volar 的原生“转到定义”。
3. 组件查询以静态 import 对应的模板标签为结果；标签支持 PascalCase 与 kebab-case，路径只解析相对路径、`@/` 和 `tsconfig` paths。
4. emit 查询必须精确匹配事件名，只返回直接父组件同一标签上的静态监听，或从该监听反向定位子组件的声明与调用。
5. 无法确认支持目标时，DefinitionProvider 返回 `undefined`，不接管其他 Provider；无结果不修改用户文件，按设置只给出非阻塞提示。
6. 扩展只读取工作区和显示结果；不得改写用户源码。查询结果必须使用原始文档偏移定位。
7. 静态资源链接只接受可由 TypeScript AST 和 Vue SFC script AST 证明的 import；直接导入存在的图片文件时链接到该文件，资源重导出的名称和路径在目标图片存在时链接到该文件；命名 import 只有在其第一层来源源码文件静态重导出存在的图片时才定位到该重导出的名称。模块级变量初始化器和 Vue 模板只处理名称与已识别资源 import 精确相同的简单值引用，并定位到该 import。无法解析、动态导入、函数内引用、复杂表达式、虚拟模块和不存在文件不生成链接，且不替代原生“转到定义”。
