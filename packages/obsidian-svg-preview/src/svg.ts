/** Rule: 只识别独占整行的裸 `<svg>` 块；行内 SVG 交回 Obsidian 原生行内渲染。 */
export interface SvgBlock {
	/** 覆盖整行的替换范围起点（行首）。 */
	from: number;
	/** 覆盖整行的替换范围终点（行尾，不含换行）。 */
	to: number;
	/** 原始 SVG 源码。 */
	source: string;
	width: number | null;
	height: number | null;
}

/** Rule: 单个 SVG 超过该长度时不渲染，避免超长源码反复解析拖慢编辑器。 */
export const MAX_SOURCE_LENGTH = 256 * 1024;

type Range = [from: number, to: number];

export function findSvgBlocks(text: string): SvgBlock[] {
	const masked = maskedRanges(text);
	const blocks: SvgBlock[] = [];
	const opener = /<svg(?=[\s/>])/gi;
	let occupied = 0;
	let match: RegExpExecArray | null;
	while ((match = opener.exec(text)) !== null) {
		const start = match.index;
		if (start < occupied || insideAny(masked, start)) continue;
		const end = findSvgEnd(text, start);
		// Failure: 未闭合的 SVG 不渲染，保持用户原文可见。
		if (end < 0) continue;
		occupied = end;
		if (end - start > MAX_SOURCE_LENGTH) continue;
		if (!standalone(text, start, end)) continue;
		const size = intrinsicSize(text.slice(start, end));
		blocks.push({
			from: text.lastIndexOf('\n', start - 1) + 1,
			to: lineEnd(text, end),
			source: text.slice(start, end),
			width: size?.width ?? null,
			height: size?.height ?? null,
		});
	}
	return blocks;
}

/** Flow: 从 `<svg` 起按同层配对 `</svg>`，嵌套 SVG 逐层计数。 */
function findSvgEnd(text: string, start: number): number {
	const token = /<svg(?=[\s/>])|<\/svg\s*>/gi;
	token.lastIndex = start;
	let depth = 0;
	let match: RegExpExecArray | null;
	while ((match = token.exec(text)) !== null) {
		if (match[0][1] === '/') {
			depth--;
			if (depth === 0) return match.index + match[0].length;
		} else {
			depth++;
		}
	}
	return -1;
}

function lineEnd(text: string, index: number): number {
	const newline = text.indexOf('\n', index);
	return newline < 0 ? text.length : newline;
}

function standalone(text: string, start: number, end: number): boolean {
	return /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', start - 1) + 1, start)) &&
		/^[ \t]*$/.test(text.slice(end, lineEnd(text, end)));
}

/** 下标：围栏代码块、HTML 注释与行内代码，这些区域里的 `<svg` 按源码文本处理。 */
function maskedRanges(text: string): Range[] {
	const ranges: Range[] = [];
	const plain: Range[] = [];
	let pos = 0;
	let fence: { char: string; length: number; from: number } | null = null;
	while (pos <= text.length) {
		const newline = text.indexOf('\n', pos);
		const end = newline < 0 ? text.length : newline;
		const line = text.slice(pos, end);
		const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
		const run = marker?.[1];
		if (fence) {
			const closes = !!run && run[0] === fence.char && run.length >= fence.length &&
				/^\s*$/.test(line.slice(marker[0].length));
			if (closes) {
				ranges.push([fence.from, end]);
				fence = null;
			}
		} else if (run) {
			fence = { char: run.charAt(0), length: run.length, from: pos };
		} else {
			plain.push([pos, end]);
		}
		if (newline < 0) break;
		pos = end + 1;
	}
	if (fence) ranges.push([fence.from, text.length]);

	const comment = /<!--[\s\S]*?-->/g;
	let match: RegExpExecArray | null;
	while ((match = comment.exec(text)) !== null) ranges.push([match.index, match.index + match[0].length]);

	for (const [lineFrom, lineEndPos] of plain) {
		if (insideAny(ranges, lineFrom)) continue;
		const line = text.slice(lineFrom, lineEndPos);
		let i = 0;
		while (i < line.length) {
			if (line[i] !== '`') {
				i++;
				continue;
			}
			let run = 1;
			while (line[i + run] === '`') run++;
			const close = line.indexOf('`'.repeat(run), i + run);
			// Failure: 行内代码未闭合时按普通文本处理，后续仍按独占行判断。
			if (close < 0) break;
			ranges.push([lineFrom + i, lineFrom + close + run]);
			i = close + run;
		}
	}
	ranges.sort((a, b) => a[0] - b[0]);
	return ranges;
}

function insideAny(ranges: Range[], index: number): boolean {
	for (const [from, to] of ranges) {
		if (index < from) return false;
		if (index < to) return true;
	}
	return false;
}

/** 取内建像素尺寸：width/height 优先，缺失时按 viewBox 比例补齐一侧。 */
export function intrinsicSize(source: string): { width: number; height: number } | null {
	const tag = openingTag(source);
	if (!tag) return null;
	const box = parseViewBox(attribute(tag, 'viewBox'));
	const width = pixelValue(attribute(tag, 'width'));
	const height = pixelValue(attribute(tag, 'height'));
	if (width && height) return { width, height };
	if (width && box) return { width, height: round(width * box.height / box.width) };
	if (height && box) return { width: round(height * box.width / box.height), height };
	if (width) return { width, height: width };
	if (height) return { width: height, height };
	return box;
}

export function parseViewBox(value: string): { width: number; height: number } | null {
	const parts = value.trim().split(/[\s,]+/).map(Number);
	if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
	const width = parts[2] ?? 0;
	const height = parts[3] ?? 0;
	return width > 0 && height > 0 ? { width, height } : null;
}

function openingTag(source: string): string {
	let quote = '';
	for (let i = 0; i < source.length; i++) {
		const char = source[i];
		if (quote) {
			if (char === quote) quote = '';
			continue;
		}
		if (char === '"' || char === "'") {
			quote = char;
			continue;
		}
		if (char === '>') return source.slice(0, i + 1);
	}
	return '';
}

function attribute(tag: string, name: string): string {
	const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
	return match ? (match[1] ?? match[2] ?? '') : '';
}

function pixelValue(value: string): number | null {
	const match = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i.exec(value);
	if (!match) return null;
	const number = Number(match[1]);
	return number > 0 ? round(number) : null;
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}
