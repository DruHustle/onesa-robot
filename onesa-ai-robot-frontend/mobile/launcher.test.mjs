import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const mobile = new URL('./', import.meta.url);
const read = path => readFile(new URL(path, mobile));

test('Onesa Robot uses its full-resolution launcher on iOS and Android', async () => {
  const { expo } = JSON.parse(await read('app.json'));
  assert.equal(expo.icon, './assets/launcher.png');
  assert.equal(expo.ios.icon ?? expo.icon, expo.icon);
  assert.equal(expo.android.icon ?? expo.icon, expo.icon);
  const png = await read(expo.icon);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
  assert.equal(png[25], 2, 'Opaque RGB, no alpha channel');
  const { foregroundImage, backgroundColor } = expo.android.adaptiveIcon;
  assert.equal(foregroundImage, './assets/launcher-foreground.png');
  const svg = (await read('assets/launcher.svg')).toString();
  assert.ok(svg.includes(`<rect width="128" height="128" fill="${backgroundColor}"/>`));
  const foreground = await read(foregroundImage);
  assert.equal(foreground.readUInt32BE(16), 1024);
  assert.equal(foreground.readUInt32BE(20), 1024);
  assert.equal(foreground[25], 6, 'RGBA for the adaptive foreground');
});
