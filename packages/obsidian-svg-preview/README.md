# SVG Block Preview（Obsidian 插件）

把笔记里独占整行的裸 `<svg>…</svg>` 渲染成图片：实时预览和阅读视图都显示图形，点击图形回到源码编辑。行内 SVG 与围栏代码块里的 SVG 保持 Obsidian 原生行为。

## 为什么需要它

Obsidian 1.15 起其实已经能把裸 `<svg>` 塞进 DOM，但实时预览把图形压成一行行高，阅读视图也不会给出任何尺寸约束；再加上白底或透明图形与页面背景同色，看起来就是“没渲染”。本插件解决的是这三点，而不是“能否插入 SVG”。

## 行为

- **独占整行的 `<svg>`**：整行替换为块级底板，按 `width`/`height`（缺失时按 `viewBox`）给定尺寸，超出设置的高度上限时等比缩小。
- **棋盘底板**：白色或透明图形也能看清边界，可在设置里关闭。
- **点击回源码**：光标进入块范围的瞬间装饰让位，直接编辑原文；光标离开后恢复图形。
- **行内 SVG**（同一行还有文字）、**围栏代码块**、**行内代码**、**HTML 注释**里的 `<svg>` 不处理。
- **消毒**：移除 `script`、`foreignObject`、`iframe`、`object`、`embed`、`link` 等元素，移除全部 `on*` 事件属性，移除 `javascript:`/`vbscript:`/`data:text/html` 等协议，可选用设置拦截 `http(s)` 外链。

## 安装

```bash
npm run install:svg
```

构建后会写入 `.obsidian/plugins/obsidian-svg-preview/`，然后在 **设置 → 第三方插件** 里启用。插件目录已存在时覆盖前会备份到仓库 `.tmp/obsidian-plugin-backup/`。

## 开发

```bash
npm run test:svg     # 解析与设置的单元测试
npm run lint:svg
npm run build:svg
```

## 结构

- `src/svg.ts`：识别独占行的 SVG 块（含围栏、行内代码与注释的排除），解析内建尺寸。
- `src/live-preview.ts`：实时预览的 `StateField` + `Decoration.replace`，选区碰到块时让位给源码。
- `src/widget.ts`：块级底板组件，表格里的渲染入口。
- `src/sanitize.ts`：SVG 消毒策略。
- `src/main.ts`：注册编辑器扩展、阅读视图后处理器与设置页。
