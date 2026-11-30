# package:obsidian-svg-preview

代码：`packages/obsidian-svg-preview/`。面向 Obsidian Markdown 笔记的插件：把独占整行的裸 `<svg>…</svg>` 渲染成块级图片，实时预览与阅读视图一致，点击回到源码编辑。行内 SVG、围栏代码块与界面图标保持 Obsidian 原生行为。

## 边界与路径

- `manifest.json` 提供插件身份（`id` 为 `obsidian-svg-preview`）；`src/main.ts` 的 `SvgPreviewPlugin.onload` 注册编辑器扩展、阅读视图后处理器和设置页，并持有唯一的 `SvgSettings`；设置变化后 `saveSettings` 调用 `repaint` 用空事务触发装饰重算。
- `src/svg.ts` 的 `findSvgBlocks` 是唯一的块识别入口：按文档文本扫描 `<svg`，同层配对 `</svg>`，要求前后只有行内空白，返回覆盖整行的替换范围与源码；`maskedRanges` 排除围栏代码块、行内代码与 HTML 注释，`MAX_SOURCE_LENGTH`（256 KiB）之外不渲染；`intrinsicSize` 取 `width`/`height` 属性，缺失时按 `viewBox` 比例补齐一侧，全部缺失返回 `null` 交给样式回退。
- `src/live-preview.ts` 的 `createSvgPreviewExtension` 用 `StateField` 缓存块索引（文档变化时重建并以 `sameBlock` 复用旧值），再用 `EditorView.decorations.compute` 产出 `Decoration.replace({ block: true })`；只有 `editorLivePreviewField` 为真时生效，`touched` 使选区一旦碰到块范围就撤掉替换，因此点击底板进源码、光标离开即恢复。
- `src/widget.ts` 的 `SvgBlockWidget` 与 `renderFrame` 共用同一套底板标记，实时预览与阅读视图都走这里；`eq` 只比较源码与相关设置，`ignoreEvent` 放行 `click` 以触发 `reveal`。尺寸通过 `--svg-block-width` / `--svg-block-height` 写在底板上，最大高度由 `--svg-block-max-height` 控制。
- `src/sanitize.ts` 的 `sanitizeSvg` 用 `DOMParser` 独立解析后清理：整体移除 `script`、`foreignObject`、`iframe`、`object`、`embed`、`link`、`meta`、`base`、`audio`、`video`、`canvas`，移除全部 `on*` 属性，URL 类属性拒绝脚本协议与 `data:text/html`，`blockExternal` 开启时再去掉 `http(s)` 外链；含 `@import` 或危险 `url()` 的 `<style>` 整块丢弃。返回节点仍属临时文档，必须 `document.importNode` 后插入。
- `src/main.ts` 的阅读视图分支只处理父节点属于 `P`/`LI`/`DIV`/`BLOCKQUOTE`/`TD`、除该 SVG 外无其它子节点、且不在 `UI_CONTAINERS`（折叠箭头、图标、嵌入预览、画布等）内的情形；已包过底板的 SVG 直接跳过，避免重复套壳。
- `styles.css` 的 `.svg-block-frame` 用 `width: fit-content` 贴合内容，`.svg-block-checker` 提供棋盘底板；`--svg-block-max-height` 控制最大高度。
- 根 `scripts/install-obsidian-plugin.mjs` 的 `installPlugin(destination, packageName)` 支持 `--package` 选择包，安装前校验插件 ID 与版本、备份旧文件到根 `.tmp/`，失败时恢复；不修改目标 `data.json`。
