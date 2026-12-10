// Tester videresendingen i public/r.html med falske nettverkssvar.
// Kjør: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { byggReservekopi } from '../scripts/eksporter-redirects.mjs';

const html = readFileSync(new URL('../public/r.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');

const SUPA = 'https://eqdxlbhupyvvfhoomliu.supabase.co';
const RESERVE = [{ id: 'heim-hamar', google_url: 'https://reserve.example/heim' }];

function json(body, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
}
const hang = () => new Promise(() => {});

// Kjører r.html med gitt ?id og falsk fetch. Gir hvor gjesten ble sendt og hvilke kall som ble gjort.
async function run(id, { supabase, reserve, rpc }) {
  const calls = [];
  const els = {};
  const el = (name) => (els[name] ||= { style: {}, textContent: '', innerHTML: '', href: '' });
  let target = null;
  const fetch = (url, opts = {}) => {
    calls.push(url);
    if (url.startsWith(SUPA + '/rest/v1/redirects')) return supabase(url, opts);
    if (url.startsWith(SUPA + '/rest/v1/rpc/increment_click')) return (rpc || (() => json(null)))(url, opts);
    if (url === 'redirects.json') return reserve();
    return json({}, 404);
  };
  const ctx = {
    window: { location: { search: '?id=' + id, hash: '', replace: (u) => { target = u; } } },
    document: { getElementById: el, addEventListener: () => {} },
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: {},
    fetch, URLSearchParams, AbortController, setTimeout, clearTimeout, console: { warn() {}, log() {} },
    Promise, JSON, Object, Array, Error, encodeURIComponent,
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(script, ctx);
  await vm.runInContext('executeRedirect()', ctx);
  return { target, calls, error: els['error-card']?.style.display === 'block' };
}

test('Supabase svarer: bruker Supabase og teller trykket', async () => {
  const r = await run('Heim-Hamar', {
    supabase: () => json([{ id: 'heim-hamar', google_url: 'https://supa.example/heim' }]),
    reserve: () => json(RESERVE),
  });
  assert.equal(r.target, 'https://supa.example/heim');
  assert.ok(r.calls.some((u) => u.includes('increment_click')));
});

test('Supabase nede (500): bruker reservekopien uten å telle', async () => {
  const r = await run('heim-hamar', { supabase: () => json({}, 500), reserve: () => json(RESERVE) });
  assert.equal(r.target, 'https://reserve.example/heim');
  assert.ok(!r.calls.some((u) => u.includes('increment_click')));
});

test('Supabase nettverksfeil: bruker reservekopien', async () => {
  const r = await run('heim-hamar', { supabase: () => Promise.reject(new TypeError('Failed to fetch')), reserve: () => json(RESERVE) });
  assert.equal(r.target, 'https://reserve.example/heim');
});

test('Supabase henger: bruker reservekopien etter tidsgrensen', async () => {
  const start = Date.now();
  const r = await run('heim-hamar', { supabase: hang, reserve: () => json(RESERVE) });
  assert.equal(r.target, 'https://reserve.example/heim');
  assert.ok(Date.now() - start < 2500, 'skal ikke vente mye mer enn 1,5 sek');
});

test('Supabase mangler kortet: reservekopien redder det', async () => {
  const r = await run('heim-hamar', { supabase: () => json([]), reserve: () => json(RESERVE) });
  assert.equal(r.target, 'https://reserve.example/heim');
});

test('ilike-treff på feil kort brukes ikke (understrek er jokertegn)', async () => {
  const r = await run('heim_hamar', {
    supabase: () => json([{ id: 'heim-hamar', google_url: 'https://supa.example/heim' }]),
    reserve: () => json(RESERVE),
  });
  assert.equal(r.target, null);
  assert.ok(r.error);
});

test('Ukjent kort begge steder: viser feilkort', async () => {
  const r = await run('finnes-ikke', { supabase: () => json([]), reserve: () => json(RESERVE) });
  assert.equal(r.target, null);
  assert.ok(r.error);
});

test('Telling som henger forsinker maks 800 ms', async () => {
  const start = Date.now();
  const r = await run('heim-hamar', {
    supabase: () => json([{ id: 'heim-hamar', google_url: 'https://supa.example/heim' }]),
    reserve: () => json(RESERVE),
    rpc: hang,
  });
  assert.equal(r.target, 'https://supa.example/heim');
  assert.ok(Date.now() - start < 1500);
});

test('r.html laster ikke lenger supabase-js fra CDN', () => {
  assert.ok(!html.includes('cdn.jsdelivr.net'));
});

test('reservekopi: tom liste fra Supabase gir feil (gammel kopi beholdes)', () => {
  assert.throws(() => byggReservekopi([]));
  assert.throws(() => byggReservekopi({ message: 'error' }));
});

test('reservekopi: rydder og sorterer kort', () => {
  const kort = byggReservekopi([
    { id: ' b ', google_url: 'https://b', clicks: 4 },
    { id: 'a', google_url: 'https://a' },
    { id: 'tom', google_url: '' },
  ]);
  assert.deepEqual(kort, [{ id: 'a', google_url: 'https://a' }, { id: 'b', google_url: 'https://b' }]);
});

test('publisert reservekopi inneholder gyldige kort', () => {
  const list = JSON.parse(readFileSync(new URL('../public/redirects.json', import.meta.url), 'utf8'));
  assert.ok(list.length > 0);
  for (const k of list) assert.match(k.google_url, /^https?:\/\//);
});
