import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const root=new URL('../',import.meta.url);
const foundation=await readFile(new URL('onesa-ai-robot-frontend/public/onesa-foundation.css',root),'utf8');
const manifest=JSON.parse(await readFile(new URL('docs/engineering/design-system.consumer.json',root),'utf8'));
test('the Robot consumes the exact pinned shared foundation',()=>{assert.equal(createHash('sha256').update(foundation).digest('hex'),manifest.sha256);assert.equal(manifest.version,'1.0.0');assert.match(foundation,/@media \(prefers-color-scheme: dark\)/);assert.match(foundation,/color-scheme: light/);});
test('public and operator appearance have no clock or persisted theme dependency',async()=>{for(const file of ['index.html','console.html','theme.css','app.js']){const source=await readFile(new URL('onesa-ai-robot-frontend/public/'+file,root),'utf8');assert.doesNotMatch(source,/automatic-day-night|data-theme|OnesaDayNight|getHours\(|localStorage\.|sessionStorage\./);if(file.endsWith('.html')){assert.match(source,/data-onesa-product="robot"/);assert.match(source,/onesa-foundation\.css/);}}});
test('public product page cannot start private telemetry or session requests',async()=>{const source=await readFile(new URL('onesa-ai-robot-frontend/public/index.html',root),'utf8');assert.doesNotMatch(source,/<script|api\/v1|id="operator"|id="position"|id="history"/);assert.match(source,/<img[^>]*src="\/opening\/robot-1440\.webp"[^>]*alt="Original illustration of a simulated Onesa inspection robot /);assert.match(source,/<p class="badge">Under development<\/p>/);assert.match(source,/<small>Software simulation only\. No physical robot is connected\.<\/small>/);});
test('the public feature sample and account actions do not rely on the console', async () => {
  const source = await readFile(new URL('onesa-ai-robot-frontend/public/index.html', root), 'utf8');
  assert.match(source, /<summary>View a synthetic inspection result<\/summary>/);
  assert.match(source, /class="opening-primary" href="\/demo">Explore the demo<\/a>/);
  assert.match(source, /<nav aria-label="Product navigation">.*href="\/console">Sign in<\/a><\/nav>/);
  assert.match(source, /href="https:\/\/account\.onesa\.eu\/register\?product=robot&amp;platform=web&amp;audience=user">Create an Onesa account<\/a>/);
});

test('product screenshots and opening art match their recorded provenance and say what they are', async () => {
  const base = new URL('onesa-ai-robot-frontend/public/', root);
  const page = await readFile(new URL('index.html', base), 'utf8');
  for (const [folder, record] of [['images', 'inspection-report'], ['images', 'console-workspace'], ['opening', 'robot']]) {
    const provenance = JSON.parse(await readFile(new URL(`${folder}/${record}.provenance.json`, base), 'utf8'));
    assert.equal(provenance.operator_data, false);
    assert.equal(provenance.third_party_media, false);
    for (const [name, sha256] of Object.entries(provenance.files)) {
      assert.equal(createHash('sha256').update(await readFile(new URL(`${folder}/${name}`, base))).digest('hex'), sha256, name);
      assert.ok(page.includes(`/${folder}/${name}`), `${name} is used on the product page`);
    }
  }
  assert.equal((page.match(/<figcaption>[^<]*with synthetic demonstration data\.<\/figcaption>/g) || []).length, 2);
});

test('independent frontend build manifest matches the engineering consumer record',async()=>{const local=JSON.parse(await readFile(new URL('onesa-ai-robot-frontend/design-system.consumer.json',root),'utf8'));assert.deepEqual(local,manifest);const registry=await readFile(new URL('onesa-ai-robot-frontend/onesa-applications.json',root));assert.equal(createHash('sha256').update(registry).digest('hex'),manifest.applications.sha256);const applications=JSON.parse(registry);assert.equal(applications.version,manifest.applications.version);assert.equal(applications.version,'1.0.1');assert.equal(applications.applications.find(product=>product.id==='robot').label,'Onesa Robot');});

test('approved Robot icon bytes have valid SVG, PNG and three-size ICO identities',async()=>{
 const provenance=await readFile(new URL(manifest.icons.local_manifest,root));assert.equal(createHash('sha256').update(provenance).digest('hex'),manifest.icons.local_manifest_sha256);const icons=JSON.parse(provenance);assert.equal(icons.products[0].title,'Onesa Robot');const source=await readFile(new URL('onesa-ai-robot-frontend/public/brand/onesa-orbit.png',root));assert.equal(createHash('sha256').update(source).digest('hex'),icons.sourceSha256);
 for(const file of icons.products[0].files){const bytes=await readFile(new URL('onesa-ai-robot-frontend/public/brand/icons/v1/'+file.name,root));assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);if(file.name.endsWith('.png')){assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(bytes.readUInt32BE(16),file.width);assert.equal(bytes.readUInt32BE(20),file.height);}if(file.name.endsWith('.svg')){assert.ok(bytes.toString().includes('<title>Onesa Robot</title>'));assert.match(bytes.toString(),/viewBox="0 0 32 32"/);assert.doesNotMatch(bytes.toString(),/<script|<foreignObject|\bon\w+=|(?:href|src)\s*=|url\(/i);}}
 const ico=await readFile(new URL('onesa-ai-robot-frontend/public/favicon.ico',root));assert.equal(ico.subarray(0,4).toString('hex'),'00000100');assert.equal(ico.readUInt16LE(4),3);assert.deepEqual([0,1,2].map(index=>ico[6+index*16]),[16,32,64]);for(let i=0;i<3;i++){const entry=6+i*16;assert.equal(ico[entry+1],ico[entry]);assert.ok(ico.readUInt32LE(entry+12)+ico.readUInt32LE(entry+8)<=ico.length);}assert.equal(createHash('sha256').update(ico).digest('hex'),icons.products[0].files.find(file=>file.name.endsWith('.ico')).sha256);
});
test('public and console metadata explicitly select the Robot SVG, ICO and touch icon',async()=>{for(const file of ['index.html','console.html','privacy.html','404.html']){const source=await readFile(new URL('onesa-ai-robot-frontend/public/'+file,root),'utf8');assert.match(source,/<title>[^<]*Onesa Robot<\/title>/);assert.doesNotMatch(source,/AI Robot|AI ROBOT/);assert.match(source,/rel="icon" type="image\/svg\+xml" sizes="any" href="\/brand\/icons\/v1\/onesa-robot.svg"/);assert.match(source,/rel="icon" type="image\/vnd.microsoft.icon" sizes="16x16 32x32 64x64" href="\/favicon.ico"/);assert.match(source,/rel="apple-touch-icon" sizes="180x180" href="\/brand\/icons\/v1\/onesa-robot-180.png"/);}});

test('the product 404 page is script-free, private-data-free and leads back to Robot',async()=>{
 const source=await readFile(new URL('onesa-ai-robot-frontend/public/404.html',root),'utf8');
 assert.doesNotMatch(source,/<script|api\/v1|id="operator"|\sstyle=|\son[a-z]+=/);
 assert.match(source,/<meta name="robots" content="noindex,nofollow">/);
 assert.match(source,/data-onesa-product="robot"/);
 assert.match(source,/<a class="button" href="\/">Go to Onesa Robot<\/a>/);
 assert.match(source,/href="\/console">Open the operator console<\/a>/);
});
