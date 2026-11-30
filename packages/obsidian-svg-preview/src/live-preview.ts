import { EditorState, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { findSvgBlocks, type SvgBlock } from './svg';
import type { SvgSettings } from './settings';
import { SvgBlockWidget, type RevealHandler } from './widget';

export interface PreviewContext {
	readSettings(): SvgSettings;
	reveal(block: SvgBlock): void;
}

/**
 * Rule: 只在实时预览里替换，光标或选区离开块时恢复图形；点进块内立即回到源码。
 * Flow: 文档变化时重建块索引；装饰随块索引与选区同步重算。
 */
export function createSvgPreviewExtension(context: PreviewContext): Extension {
	const blocks = StateField.define<SvgBlock[]>({
		create: (state) => findSvgBlocks(state.doc.toString()),
		update(value, tr) {
			if (!tr.docChanged) return value;
			const next = findSvgBlocks(tr.state.doc.toString());
			return next.length === value.length && next.every((block, i) => sameBlock(block, value[i])) ? value : next;
		},
	});

	const reveal: RevealHandler = (block) => context.reveal(block);

	const decorations = EditorView.decorations.compute([blocks, 'selection', editorLivePreviewField], (state): DecorationSet => {
		if (!state.field(editorLivePreviewField)) return Decoration.none;
		const settings = context.readSettings();
		const parts = [];
		for (const block of state.field(blocks)) {
			if (touched(state, block)) continue;
			parts.push(Decoration.replace({ widget: new SvgBlockWidget(block, settings, reveal), block: true }).range(block.from, block.to));
		}
		return Decoration.set(parts, true);
	});

	return [blocks, decorations];
}

function sameBlock(a: SvgBlock, b: SvgBlock | undefined): boolean {
	return !!b && a.from === b.from && a.to === b.to && a.source === b.source;
}

/** Rule: 选区只要碰到块范围（含块首光标）就保持源码，否则用户点进块内也看不到可编辑文本。 */
function touched(state: EditorState, block: SvgBlock): boolean {
	for (const range of state.selection.ranges) {
		if (range.from <= block.to && range.to >= block.from) return true;
	}
	return false;
}
