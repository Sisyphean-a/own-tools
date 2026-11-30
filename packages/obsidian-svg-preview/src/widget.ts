import { WidgetType } from '@codemirror/view';
import { sanitizeSvg } from './sanitize';
import type { SvgBlock } from './svg';
import type { SvgSettings } from './settings';

/** Flow: 点击底板把光标移入源码块，装饰随即消失，用户看到可编辑的原文。 */
export type RevealHandler = (block: SvgBlock) => void;

export class SvgBlockWidget extends WidgetType {
	constructor(
		private readonly block: SvgBlock,
		private readonly settings: SvgSettings,
		private readonly reveal: RevealHandler,
	) {
		super();
	}

	/** Rule: 相同源码与设置视为等价，避免重建 DOM。 */
	eq(other: SvgBlockWidget): boolean {
		return other.block.source === this.block.source &&
			other.settings.checkerboard === this.settings.checkerboard &&
			other.settings.maxHeightVh === this.settings.maxHeightVh &&
			other.settings.blockExternal === this.settings.blockExternal;
	}

	get estimatedHeight(): number {
		return this.block.height ?? 120;
	}

	toDOM(): HTMLElement {
		return renderFrame(this.block, this.settings, this.reveal);
	}

	/** Rule: 底板自身处理点击，编辑器不再接管块内事件。 */
	ignoreEvent(event: Event): boolean {
		return event.type !== 'click';
	}
}

export function renderFrame(block: SvgBlock, settings: SvgSettings, reveal: RevealHandler | null): HTMLElement {
	const host = createDiv({ cls: 'svg-block-host' });
	const frame = host.createDiv({ cls: 'svg-block-frame' });
	frame.style.setProperty('--svg-block-max-height', `${settings.maxHeightVh}vh`);
	if (settings.checkerboard) frame.classList.add('svg-block-checker');

	const result = sanitizeSvg(block.source, settings.blockExternal);
	if (!result.ok) {
		// Failure: 解析失败时显示错误提示并保留回到源码的入口。
		frame.createDiv({ cls: 'svg-block-error', text: result.error });
		host.title = '点击编辑源码';
		if (reveal) host.addEventListener('click', () => reveal(block));
		return host;
	}

	// Rule: 内建尺寸写在页面上作为 CSS 变量；缺失时由样式回退到按可用宽度铺满。
	if (block.width) frame.style.setProperty('--svg-block-width', `${block.width}px`);
	if (block.height) frame.style.setProperty('--svg-block-height', `${block.height}px`);
	const svg = document.importNode(result.svg, true);
	svg.classList.add('svg-block-graphic');
	svg.removeAttribute('style');
	frame.appendChild(svg);
	host.title = '点击编辑源码';
	if (reveal) host.addEventListener('click', () => reveal(block));
	return host;
}
