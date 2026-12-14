# Usage Peek

Usage Peek 是一个 VS Code 扩展，用原生 References Peek 查看 TypeScript 函数、Vue 组件和 Vue emit 事件的使用位置，并为可静态识别的资源 import 提供文件链接。

## MVP 能力

- 在 `function foo() {}`、`const foo = () => {}`、函数表达式和类方法的声明名称上执行使用位置查询。
- 调用位置不拦截，仍由 TypeScript 或 Volar 执行原生“转到定义”。
- 从 Vue 组件入口查询静态 `<UserForm />` 和 `<user-form />` 使用位置，优先返回模板标签而不是 import；传统组件可点击 `export default` 或组件 `name`，`<script setup>` 组件可点击 `<script setup>` 中的 `setup` 关键字或 `defineOptions({ name })` 的名称。
- 在子组件的 `defineEmits(['submit'])`、`defineEmits<{ submit: [] }>()` 或 `emit('submit')` 上查询直接父组件的 `@submit` 与 `v-on:submit`；也可从父组件静态监听属性的事件名反向跳到子组件对应的 emit 声明或调用。仅追踪直接父子级。
- 多结果通过 VS Code 原生 References Peek 展示；单结果默认直接跳转，可配置为始终 Peek。
- 对 TypeScript、TSX 和 Vue script 中的静态资源 import，按住 Ctrl（macOS 为 Cmd）点击导入名称可跟随文件链接：直接导入图片时打开图片；资源重导出文件中的导出名称和资源路径也会打开对应图片；从该文件命名导入时定位到对应导出。模块级变量初始化器和 Vue 模板中使用这些资源的简单绑定（如 `imageSrc: GuideStepsIcon`、`:src="brandLogo"`）会定位回同一文件中的 import。支持相对路径、`@/` 和 tsconfig paths，以及 SVG、PNG、JPG、GIF、WebP、AVIF、BMP、ICO。该链接不改变原生“转到定义”的候选结果。

## 不支持的写法

MVP 不支持动态组件、动态事件、事件字符串拼接、`$attrs` 透传、多层 emit 追踪、Vue JSX/TSX 事件、宏封装后的 `defineEmits`、跨仓库查询或完整调用图。遇到这些写法时不会修改文件，也不会接管原生定义跳转。

## 使用方式

- 在支持的声明目标上按住 Ctrl（macOS 为 Cmd）点击。
- 在受支持的静态资源 import 名称上按住 Ctrl（macOS 为 Cmd）点击以跟随资源来源链接。
- 运行命令面板中的 `Usage Peek: Show Usages`。
- 使用 `Ctrl+Alt+U`（macOS 为 `Cmd+Alt+U`）。
- 在 TypeScript、TSX 或 Vue 编辑器右键菜单选择 `Usage Peek: Show Usages`。

扩展命令还包括 `Usage Peek: Show Component Usages`、`Usage Peek: Show Emit Listeners`、`Usage Peek: Clear Cache` 和 `Usage Peek: Open Logs`。

## 设置

| Setting | Default | Purpose |
| --- | --- | --- |
| `usagePeek.enabled` | `true` | 总开关 |
| `usagePeek.vue.enabled` | `true` | Vue 查询开关 |
| `usagePeek.functions.enabled` | `true` | 函数查询开关 |
| `usagePeek.components.enabled` | `true` | 组件查询开关 |
| `usagePeek.emits.enabled` | `true` | emit 查询开关 |
| `usagePeek.singleResultBehavior` | `goto` | `goto` 或 `peek` |
| `usagePeek.excludeDeclaration` | `true` | 排除当前声明 |
| `usagePeek.excludeImports` | `true` | 排除 import 引用 |
| `usagePeek.showStatusMessage` | `true` | 无结果时显示状态栏提示 |
| `usagePeek.cache.enabled` | `true` | Vue 文件缓存开关 |

## 开发

在 `own-tools` 仓库根目录执行：

```bash
npm ci
npm run check:usage
npm run test:usage
npm run build:usage
```

用 VS Code 打开仓库根目录，选择 `Run Usage Peek Extension`，按 `F5` 构建并启动 Extension Development Host。

## 打包

```bash
npm run package:usage
```

从仓库根目录运行后，安装包位于 `packages/vscode-usage-peek/` 下，后缀为 `.vsix`。
