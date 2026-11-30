import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSvgBlocks, intrinsicSize, MAX_SOURCE_LENGTH, parseViewBox } from '../src/svg';

const svg = (attrs = 'width="80" height="80"', body = '<circle cx="40" cy="40" r="40"/>') =>
	`<svg ${attrs} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

test('识别独占整行的裸 SVG 并覆盖整行', () => {
	const source = `前面\n\n${svg()}\n\n后面`;
	const [block] = findSvgBlocks(source);
	assert.ok(block);
	assert.equal(source.slice(block.from, block.to), svg());
	assert.equal(block.width, 80);
	assert.equal(block.height, 80);
});

test('多行 SVG 块被整体识别', () => {
	const body = '<svg width="80" height="80">\n<path d="M0 40"/>\n</svg>';
	const blocks = findSvgBlocks(`文字\n${body}\n文字`);
	assert.equal(blocks.length, 1);
	assert.equal(blocks[0]?.source, body);
});

test('保留同行文字的行内 SVG', () => {
	assert.deepEqual(findSvgBlocks(`前面 ${svg()} 后面`), []);
	assert.deepEqual(findSvgBlocks(`前面${svg()}`), []);
});

test('忽略围栏代码块、行内代码与注释里的 SVG', () => {
	const source = `\`\`\`svg\n${svg()}\n\`\`\`\n\n\`${svg()}\`\n\n<!--\n${svg()}\n-->`;
	assert.deepEqual(findSvgBlocks(source), []);
});

test('围栏代码块结束后恢复识别', () => {
	const source = `\`\`\`\nsvg 示例\n\`\`\`\n\n${svg()}`;
	assert.equal(findSvgBlocks(source).length, 1);
});

test('未闭合的 SVG 不渲染', () => {
	assert.deepEqual(findSvgBlocks('<svg width="80" height="80"><circle/>'), []);
});

test('嵌套 SVG 按最外层配对', () => {
	const inner = '<svg width="10" height="10"><circle/></svg>';
	const outer = `<svg width="80" height="80">${inner}<rect/></svg>`;
	const [block] = findSvgBlocks(outer);
	assert.ok(block);
	assert.equal(block.source, outer);
});

test('超过长度上限的 SVG 不渲染', () => {
	const huge = `<svg width="80" height="80">${'<g/>'.repeat(MAX_SOURCE_LENGTH / 4)}</svg>`;
	assert.deepEqual(findSvgBlocks(huge), []);
});

test('尺寸解析优先 width/height，缺一按 viewBox 补齐', () => {
	assert.deepEqual(intrinsicSize(svg()), { width: 80, height: 80 });
	assert.deepEqual(intrinsicSize(svg('viewBox="0 0 40 20"')), { width: 40, height: 20 });
	assert.deepEqual(intrinsicSize(svg('width="120" viewBox="0 0 40 20"')), { width: 120, height: 60 });
	assert.deepEqual(intrinsicSize(svg('height="90" viewBox="0 0 40 20"')), { width: 180, height: 90 });
	assert.deepEqual(intrinsicSize(svg('width="50"')), { width: 50, height: 50 });
	assert.equal(intrinsicSize(svg('')), null);
});

test('viewBox 解析拒绝非法输入', () => {
	assert.deepEqual(parseViewBox('0 0 24 24'), { width: 24, height: 24 });
	assert.deepEqual(parseViewBox('0,0,24,12'), { width: 24, height: 12 });
	assert.equal(parseViewBox('0 0 0 12'), null);
	assert.equal(parseViewBox('0 0 24'), null);
	assert.equal(parseViewBox(''), null);
});
