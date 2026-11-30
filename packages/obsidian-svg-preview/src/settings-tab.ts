import { PluginSettingTab, Setting, type App } from 'obsidian';
import type SvgPreviewPlugin from './main';
import { normalizeMaxHeight } from './settings';

export class SvgSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: SvgPreviewPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('显示底板')
			.setDesc('为白底或透明的 SVG 加深浅棋盘底色，避免图形和页面背景同色而看不见。')
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.checkerboard)
				.onChange(async (value) => {
					this.plugin.settings.checkerboard = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('拦截外链资源')
			.setDesc('渲染时移除 SVG 中指向 http(s) 的图片、链接与样式引用，防止预览时访问外部地址。')
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.blockExternal)
				.onChange(async (value) => {
					this.plugin.settings.blockExternal = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('最大展示高度')
			.setDesc('单个 SVG 的最大高度，单位为视口高度百分比。超过时按比例缩小。')
			.addSlider((slider) => slider
				.setLimits(20, 100, 5)
				.setValue(this.plugin.settings.maxHeightVh)
				.onChange(async (value) => {
					this.plugin.settings.maxHeightVh = normalizeMaxHeight(value);
					await this.plugin.saveSettings();
				}));
	}
}
