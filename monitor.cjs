// Run against the public site, or pass --local to validate dist without network access.
'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const base = 'https://vintoki021.github.io/robomon-atlas/';
const local = process.argv.includes('--local');

async function read(path) {
  if (local) {
    const file = !path || path.endsWith('/') ? path + 'index.html' : path;
    return readFileSync(join(__dirname, 'dist', file), 'utf8');
  }
  const response = await fetch(base + path, {redirect: 'error', signal: AbortSignal.timeout(20000)});
  assert.equal(response.status, 200, `${path || '/'} returned HTTP ${response.status}`);
  return response.text();
}

async function page(path, lang) {
  const html = await read(path);
  const actual = html.match(/<html\b[^>]*\slang=["']([a-z]{2})(?:-[a-z-]+)?["']/i)?.[1];
  assert.equal(actual?.toLowerCase(), lang, path + ' language');
  assert.match(html, /<title>[^<]*\S[^<]*<\/title>/i, path + ' title');
  if (path.includes('robots/g1/')) assert.match(html, /\bG1\b/i, path + ' model');
  return html;
}

function checkCalculator(method) {
  assert.equal(method.id, 'carton-throughput');
  const measure = require('./dock.js');
  const input = {cartons: 500, unloadMin: 37.5, clearMin: 12.5, manual: 12};
  assert.deepEqual(measure(input), {dockRate: 600, unloadRate: 800, manualShare: 2.4, elapsedMin: 50});
  const parallel = measure({...input, clearMin: 0, manual: 0});
  assert.equal(parallel.dockRate, parallel.unloadRate);
  assert.equal(parallel.manualShare, 0);
  assert.equal(measure({...input, manual: input.cartons}).manualShare, 100);
  for (const [field, value] of [['cartons', 0], ['cartons', 1.1], ['manual', -1], ['manual', 0.1],
    ['manual', 501], ['unloadMin', 0], ['clearMin', -1], ['unloadMin', Infinity], ['clearMin', NaN]]) {
    assert.deepEqual(measure({...input, [field]: value}), {error: field});
  }
  assert.equal(method.example.illustrative, true);
  assert.deepEqual(measure(method.example.inputs), method.example.results);
}

async function audit(rows) {
  assert.ok(Array.isArray(rows) && rows.length, 'Empty source data');
  const robots = JSON.parse(await read('robots.json'));
  assert.ok(Array.isArray(robots) && robots.length === rows.length, 'Published model count differs from source');
  const ids = new Set(robots.map(r => r.id));
  assert.equal(ids.size, robots.length, 'Duplicate model ID');
  assert.ok(ids.has('g1') && rows.every(r => ids.has(r.id)), 'Missing model');
  const sourceById = new Map(rows.map(r => [r.id, r]));
  for (const r of robots) {
    assert.ok(/^[a-z0-9-]+$/.test(r.id) && Array.isArray(r.specs) && r.specs.length, 'Invalid model or specifications');
    const src = sourceById.get(r.id);
    for (const key of ['serial','year','debut']) assert.deepEqual(r[key], src[key], r.id+' '+key);
    if (local) assert.deepEqual(JSON.parse(await read('data/robots/'+r.id+'.json')), r, r.id+' model file');
  }
  const xml = await read('sitemap.xml');
  assert.match(xml, /<urlset\b/);
  const urls = new Set(Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g), m => m[1]));
  const guides = JSON.parse(await read('guides.json'));
  assert.deepEqual(guides, require('./guides.json'), 'Guide data differs from source');
  const guide = guides.find(g => g.id === 'truck-unloading');
  checkCalculator(guide.measurement);
  assert.equal(await read('dock.js'), readFileSync(join(__dirname, 'dock.js'), 'utf8'), 'Stale calculator');
  const makerIds = new Set(rows.map(r => r.makerId));
  for (const [prefix, lang] of [['', 'en'], ['zh/', 'zh']]) {
    assert.ok(urls.has(base + prefix), 'Sitemap missing ' + lang + ' home');
    const home = await page(prefix, lang);
    if(lang==='zh'){
      for(const name of ['visual.css','visual-data.js','visual-ui.js','assets/map/metro-data.js','assets/map/landmarks.js'])
        assert(home.includes('../'+name),name);
      assert(home.includes('id="district-assets"')&&home.includes('id="app"'));
      const runtime=await read('visual-ui.js');
      assert(runtime.includes('mountAtlas')&&runtime.includes("load('../assets/earth.jpg')"));
      const data=await read('visual-data.js');
      assert(data.includes('window.ROBOMON=')&&data.includes('window.PHOTOS='));
      assert(!/assets\/(?:press-|real-(?!spot\.))/.test(data));
    }else assert(home.includes('zh/#map')&&home.includes('zh/#explore'));
    const tiles = [...home.matchAll(/data-forms="([a-z ]+)"/g)].map(m => m[1]);
    assert.deepEqual(tiles.sort(), rows.map(r => r.forms.join(' ')).sort(), 'Missing body types');
    const guidePath = prefix + 'guides/truck-unloading/';
    assert(urls.has(base + guidePath));
    const html = await page(guidePath, lang);
    assert.match(html, /<script src="(?:\.\.\/)+dock\.js" defer>/);
    for (const [field, value] of Object.entries(guide.measurement.example.results)) {
      assert(html.includes(`data-result="${field}">${value}</strong>`), guidePath + ' ' + field);
    }
    if (local) {
      const paths = ['data/', 'makers/', 'guides/', ...Array.from(makerIds, id => 'makers/'+id+'/'),
        ...guides.filter(g => g !== guide).map(g => 'guides/'+g.id+'/')];
      for (const path of paths) {
        assert(urls.has(base + prefix + path), 'Missing page ' + path);
        await page(prefix + path, lang);
      }
    }
    for (const id of ids) {
      const path = prefix + 'robots/' + id + '/';
      assert.ok(urls.has(base + path), 'Sitemap missing ' + path);
      if (local || id === 'g1') {
        const html = await page(path, lang);
        const d = sourceById.get(id).debut;
        assert.equal(html.includes('data-debut'), !!d, path);
        if (d) {
          const line = html.split('data-debut')[1].split('</span>')[0];
          assert.ok(line.includes(d.date) && line.includes(d.url.replaceAll('&','&amp;')), path+' citation');
        }
      }
    }
  }
  console.log(`Verified ${robots.length} records, sitemap and ${local ? 'all' : 'sampled'} bilingual pages.`);
}

// Rotate over a small sample of the checked-in sources. Never follow third-party
// redirects or probe URLs supplied by the live site. HEAD failures are advisory.
async function sample(rows) {
  const urls = [...new Map(rows.map(r => [r.url, r.id]))];
  const n = Math.min(6, urls.length);
  const start = Math.floor(Date.now() / 86400000) * n;
  for (let i = 0; i < n; i++) {
    const [url, id] = urls[(start + i) % urls.length];
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.port || u.username || u.password || !/\.[a-z]{2,}$/i.test(u.hostname)) throw Error('Unexpected source URL');
      const res = await fetch(u, {method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000)});
      if (!res.ok) throw Error('HTTP ' + res.status);
      console.log('Source OK', id, u.hostname);
    } catch (error) {
      console.warn(`::warning::Recheck the source for ${id} manually. ${error.message}`);
    }
  }
}

async function main() {
  const rows = require('./robots.json');
  await audit(rows);
  if (!local) await sample(rows);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
