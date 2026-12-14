import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findStaticAssetReExport,
  findStaticAssetReExports,
  findStaticAssetReExportSource,
  findStaticImportBindings,
  findStaticImportUses,
  findVueTemplateImportUses,
  isStaticAssetSource,
} from '../src/analyzers/staticAssetAnalyzer';

function bindingSlices(source: string, fileName: string): Array<{ localName: string; importedName: string; source: string; text: string }> {
  return findStaticImportBindings(source, fileName).map((binding) => ({
    localName: binding.localName,
    importedName: binding.importedName,
    source: binding.source,
    text: source.slice(binding.range.start, binding.range.end),
  }));
}

test('collects static import bindings for direct assets and barrel modules', () => {
  const source = `import logo from './logo.svg?url';
import { AdvantageKeyIcon as keyIcon } from '@/icons';
import * as illustration from './illustration.png';
import type { AssetMetadata } from './metadata';`;

  assert.deepEqual(bindingSlices(source, 'example.ts'), [
    { localName: 'logo', importedName: 'default', source: './logo.svg?url', text: 'logo' },
    { localName: 'keyIcon', importedName: 'AdvantageKeyIcon', source: '@/icons', text: 'keyIcon' },
    { localName: 'illustration', importedName: '*', source: './illustration.png', text: 'illustration' },
  ]);
});

test('maps Vue script imports to original document offsets', () => {
  const source = `<script lang="ts">
import { HeaderIcon } from '@/icons';
</script>
<script setup lang="ts">
import logo from './logo.png';
</script>`;

  assert.deepEqual(bindingSlices(source, 'Example.vue'), [
    { localName: 'HeaderIcon', importedName: 'HeaderIcon', source: '@/icons', text: 'HeaderIcon' },
    { localName: 'logo', importedName: 'default', source: './logo.png', text: 'logo' },
  ]);
});

test('finds imported static asset values in module-level initializers only', () => {
  const source = `import { GuideHelpIcon, GuideStepsIcon } from '@/icons';
const guideItems = [
  { imageSrc: GuideStepsIcon },
  { imageSrc: GuideHelpIcon },
  { GuideStepsIcon: 'property name only' },
];
const deferred = () => GuideStepsIcon;
const typed = null as GuideHelpIcon;`;
  const uses = findStaticImportUses(source, 'useHomePage.ts', new Set(['GuideHelpIcon', 'GuideStepsIcon']));

  assert.deepEqual(uses.map((use) => ({ name: use.name, text: source.slice(use.range.start, use.range.end) })), [
    { name: 'GuideStepsIcon', text: 'GuideStepsIcon' },
    { name: 'GuideHelpIcon', text: 'GuideHelpIcon' },
  ]);
});

test('finds simple Vue template bindings for imported static assets', () => {
  const source = `<script setup lang="ts">
import brandLogo from '@/assets/home/brand-logo.png';
import { HomeIcon } from '@/icons';
</script>
<template>
  <img :src="brandLogo" />
  <AppPageShell :icon="HomeIcon" />
  <img :src="brandLogo.url" />
</template>`;
  const uses = findVueTemplateImportUses(source, new Set(['brandLogo', 'HomeIcon']));

  assert.deepEqual(uses.map((use) => ({ name: use.name, text: source.slice(use.range.start, use.range.end) })), [
    { name: 'brandLogo', text: 'brandLogo' },
    { name: 'HomeIcon', text: 'HomeIcon' },
  ]);
});

test('recognizes asset re-exports and supported asset source suffixes', () => {
  const source = `export { default as AdvantageKeyIcon } from './AdvantageKeyIcon.svg';
export { default as HeroImage } from './hero.webp?url';
export { default as Helper } from './helper.ts';
export type { AssetMetadata } from './metadata';`;

  const reExports = findStaticAssetReExports(source, 'icons.ts');
  const advantageKeyIcon = findStaticAssetReExport(source, 'icons.ts', 'AdvantageKeyIcon');

  assert.deepEqual(reExports.map((item) => item.exportedName), ['AdvantageKeyIcon', 'HeroImage']);
  assert.equal(advantageKeyIcon?.source, './AdvantageKeyIcon.svg');
  assert.equal(source.slice(advantageKeyIcon?.range.start, advantageKeyIcon?.range.end), 'AdvantageKeyIcon');
  assert.equal(source.slice(advantageKeyIcon?.sourceRange.start, advantageKeyIcon?.sourceRange.end), "'./AdvantageKeyIcon.svg'");
  assert.equal(findStaticAssetReExportSource(source, 'icons.ts', 'HeroImage'), './hero.webp?url');
  assert.equal(findStaticAssetReExportSource(source, 'icons.ts', 'Helper'), undefined);
  assert.equal(isStaticAssetSource('./icon.svg?raw'), true);
  assert.equal(isStaticAssetSource('./icon.ts'), false);
});
