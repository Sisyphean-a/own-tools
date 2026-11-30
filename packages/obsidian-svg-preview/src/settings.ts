export interface SvgSettings {
	/** 为白底或透明 SVG 显示棋盘底板。 */
	checkerboard: boolean;
	/** 从 URL 属性中移除 http(s) 外链。 */
	blockExternal: boolean;
	/** 单个 SVG 的最大展示高度（视口高度百分比）。 */
	maxHeightVh: number;
}

export const DEFAULT_SETTINGS: SvgSettings = {
	checkerboard: true,
	blockExternal: true,
	maxHeightVh: 60,
};

export function normalizeSettings(next: Partial<SvgSettings>): SvgSettings {
	return {
		checkerboard: typeof next.checkerboard === 'boolean' ? next.checkerboard : DEFAULT_SETTINGS.checkerboard,
		blockExternal: typeof next.blockExternal === 'boolean' ? next.blockExternal : DEFAULT_SETTINGS.blockExternal,
		maxHeightVh: normalizeMaxHeight(next.maxHeightVh),
	};
}

/** Rule: 展示高度限制在 20%–100% 视口之间，避免设置项把图形压成不可读。 */
export function normalizeMaxHeight(value: unknown): number {
	const parsed = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.maxHeightVh;
	return Math.min(100, Math.max(20, Math.round(parsed)));
}
