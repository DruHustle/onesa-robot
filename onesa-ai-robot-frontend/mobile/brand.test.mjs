import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('the native lockup uses the provenance-pinned Robot mark and one accessible name', async () => {
  assert.deepEqual(await readFile(new URL('./assets/onesa-robot-64.png', import.meta.url)),
    await readFile(new URL('../public/brand/icons/v1/onesa-robot-64.png', import.meta.url)));
  const source = await readFile(new URL('./BrandLockup.jsx', import.meta.url), 'utf8');
  assert.match(source, /accessibilityLabel="Onesa Robot"/);
  assert.match(source, />onesa<\/Text> <Text style=\{styles\.product\}>robot<\/Text>/);
  // Very large system text must not break the lockup; everything else keeps scaling.
  assert.match(source, /maxFontSizeMultiplier=\{1\.25\}/);
  const app = await readFile(new URL('./App.jsx', import.meta.url), 'utf8');
  assert.match(app, /<BrandLockup \/>/);
  assert.doesNotMatch(app, />Onesa Robot<\/Text>/);
});
