export type SanitizeResult =
	| { ok: true; svg: SVGSVGElement }
	| { ok: false; error: string };

/**
 * Effect: 把粘贴的 SVG 源码解析成独立文档并就地清理，返回的节点仍需 `document.importNode` 才能插入主文档。
 * Rule: 事件属性一律移除；脚本协议与（可选）http(s) 外链从 URL 类属性移除；脚本载体元素整体丢弃。
 */
export function sanitizeSvg(source: string, blockExternal: boolean): SanitizeResult {
	const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
	const failure = parsed.querySelector('parsererror');
	if (failure) return { ok: false, error: `SVG 解析失败：${(failure.textContent ?? '').trim().slice(0, 160) || '未知错误'}` };
	const root = parsed.documentElement;
	if (root.tagName.toLowerCase() !== 'svg') return { ok: false, error: '根元素不是 <svg>' };
	clean(root, blockExternal);
	return { ok: true, svg: root as unknown as SVGSVGElement };
}

/** Rule: 可能执行脚本或加载外部资源的元素直接删除，连子内容一起丢弃。 */
const BLOCKED_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'audio', 'video', 'canvas']);

function clean(element: Element, blockExternal: boolean): void {
	for (const child of Array.from(element.children)) {
		const tag = child.tagName.toLowerCase();
		if (BLOCKED_TAGS.has(tag)) {
			child.remove();
			continue;
		}
		if (tag === 'style' && blockedStyle(child.textContent ?? '', blockExternal)) {
			child.remove();
			continue;
		}
		clean(child, blockExternal);
	}
	for (const attribute of Array.from(element.attributes)) {
		if (blockedAttribute(attribute.name, attribute.value, blockExternal)) element.removeAttribute(attribute.name);
	}
}

function unsafeUrl(value: string): boolean {
	return /^\s*(?:javascript|vbscript)\s*:/i.test(value) ||
		/^\s*data\s*:\s*(?:text\/html|application\/(?:javascript|xhtml))/i.test(value);
}

function externalUrl(value: string): boolean {
	return /^\s*(?:https?:)?\/\//i.test(value);
}

function blockedAttribute(name: string, value: string, blockExternal: boolean): boolean {
	const attribute = name.toLowerCase();
	if (/^on/.test(attribute)) return true;
	if (attribute === 'style') {
		return /url\s*\(|@import/i.test(value) && (unsafeUrl(value) || (blockExternal && externalUrl(value)));
	}
	if (['href', 'xlink:href', 'src', 'from', 'to', 'values', 'attributename'].includes(attribute)) {
		return unsafeUrl(value) || (blockExternal && externalUrl(value));
	}
	return false;
}

function blockedStyle(text: string, blockExternal: boolean): boolean {
	if (/@import/i.test(text)) return true;
	if (/url\s*\(\s*['"]?\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i.test(text)) return true;
	return blockExternal && /url\s*\(\s*['"]?\s*(?:https?:)?\/\//i.test(text);
}
