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
}

async function audit(rows) {
  assert.ok(Array.isArray(rows) && rows.length, 'Empty source data');
  const robots = JSON.parse(await read('robots.json'));
  assert.ok(Array.isArray(robots) && robots.length === rows.length, 'Published model count differs from source');
  const ids = new Set(robots.map(r => r.id));
  assert.equal(ids.size, robots.length, 'Duplicate model ID');
  assert.ok(ids.has('g1') && rows.every(r => ids.has(r.id)), 'Missing model');
  for (const r of robots) {
    assert.ok(/^[a-z0-9-]+$/.test(r.id) && Array.isArray(r.specs) && r.specs.length, 'Invalid model or specifications');
  }
  const xml = await read('sitemap.xml');
  assert.match(xml, /<urlset\b/);
  const urls = new Set(Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g), m => m[1]));
  for (const [prefix, lang] of [['', 'en'], ['zh/', 'zh']]) {
    assert.ok(urls.has(base + prefix), 'Sitemap missing ' + lang + ' home');
    await page(prefix, lang);
    for (const id of ids) {
      const path = prefix + 'robots/' + id + '/';
      assert.ok(urls.has(base + path), 'Sitemap missing ' + path);
      if (local || id === 'g1') await page(path, lang);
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
