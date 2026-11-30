import { MarkdownView, Plugin } from 'obsidian';
import { createSvgPreviewExtension } from './live-preview';
import { normalizeSettings, type SvgSettings } from './settings';
import { SvgSettingTab } from './settings-tab';
import { intrinsicSize, type SvgBlock } from './svg';
import { renderFrame } from './widget';

/** Rule: 这些容器内的 SVG 属于 Obsidian 界面元素（折叠箭头、图标、嵌入预览），不套底板。 */
const UI_CONTAINERS = '.collapse-indicator, .svg-icon, .view-header, .menu, .markdown-embed, .callout-fold, .canvas-node, .block-language-svg';

/** Rule: 只有段落、列表项、引用与纯容器这几种块级父节点才视为独占整行的 SVG。 */
const BLOCK_PARENTS = new Set(['P', 'LI', 'DIV', 'BLOCKQUOTE', 'TD']);

export default class SvgPreviewPlugin extends Plugin {
	settings!: SvgSettings;

	async onload(): Promise<void> {
		this.settings = normalizeSettings((await this.loadData() as Partial<SvgSettings> | null) ?? {});
		this.registerEditorExtension(createSvgPreviewExtension({
			readSettings: () => this.settings,
			reveal: (block) => this.reveal(block),
		}));
		this.registerMarkdownPostProcessor((el) => this.decorateReadingView(el));
		this.addSettingTab(new SvgSettingTab(this.app, this));
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.repaint();
	}

	/** Flow: 设置变化后重绘已打开的实时预览；装饰按新设置重建。 */
	private repaint(): void {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) continue;
			(view.editor as unknown as { cm?: import('@codemirror/view').EditorView }).cm?.dispatch({});
		}
	}

	/** Effect: 光标移到块首，装饰随即让位给源码。 */
	private reveal(block: SvgBlock): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) return;
		view.editor.setCursor(view.editor.offsetToPos(block.from));
		view.editor.focus();
	}

	/**
	 * Flow: 只处理“父节点里除了这个 SVG 没有别的内容”的情形，行内 SVG 与界面图标保持原生渲染。
	 * 尺寸取自身属性（DOM 已解析，源码不再可得），交给同一个底板组件上屏。
	 */
	private decorateReadingView(el: HTMLElement): void {
		for (const svg of Array.from(el.querySelectorAll('svg'))) {
			if (!standalone(svg)) continue;
			const parent = svg.parentElement;
			if (!parent) continue;
			const source = svg.outerHTML;
			const size = intrinsicSize(source);
			const block: SvgBlock = {
				from: 0,
				to: source.length,
				source,
				width: size?.width ?? null,
				height: size?.height ?? null,
			};
			parent.insertBefore(renderFrame(block, this.settings, null), svg);
			svg.remove();
			// Rule: 父节点被清空后去掉仅剩的空白文本，避免留下空段落占位。
			if (!(parent.textContent ?? '').trim()) parent.normalize();
		}
	}
}

/** Guarantee: 返回真时父节点只有这一个 SVG，且父节点属于正文块级容器。 */
function standalone(svg: SVGSVGElement): boolean {
	const parent = svg.parentElement;
	if (!parent) return false;
	// Rule: 已经包过底板的 SVG 不再处理，避免重复套壳。
	if (parent.closest('.svg-block-frame')) return false;
	if (!BLOCK_PARENTS.has(parent.tagName)) return false;
	if (parent.closest(UI_CONTAINERS)) return false;
	if (svg.classList.contains('svg-icon')) return false;
	if (parent.querySelector(':scope > :not(svg)')) return false;
	return (parent.textContent ?? '').trim().length === 0;
}
