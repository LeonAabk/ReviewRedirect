// Henter alle kort fra Supabase og skriver public/redirects.json.
// r.html bruker filen som reservekopi når Supabase er nede eller tregt.
// Filen skrives bare når Supabase gir et gyldig svar med minst ett kort,
// ellers beholdes forrige kopi og skriptet avslutter med feilkode 1.
//
// Bruk: node scripts/eksporter-redirects.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Samme offentlige lesenøkkel som r.html bruker (bare lesetilgang via RLS).
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://eqdxlbhupyvvfhoomliu.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_o7wt9THRQ8XQ2JNnw0a-Bg_aV4dWz9A';
const OUTPUT = fileURLToPath(new URL('../public/redirects.json', import.meta.url));

// Gjør om rader fra Supabase til reservekopi-format. Kaster feil hvis dataene ser feil ut.
export function byggReservekopi(rows) {
  if (!Array.isArray(rows)) throw new Error('Svaret fra Supabase er ikke en liste.');
  const kort = rows
    .filter((r) => r && typeof r.id === 'string' && r.id.trim() && typeof r.google_url === 'string' && r.google_url.trim())
    .map((r) => ({ id: r.id.trim(), google_url: r.google_url.trim() }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (kort.length === 0) throw new Error('Supabase ga ingen kort. Beholder forrige reservekopi.');
  return kort;
}

async function hentRader() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/redirects?select=id,google_url&order=id`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Supabase svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const kort = byggReservekopi(await hentRader());
  const nyTekst = JSON.stringify(kort, null, 2) + '\n';
  let gammelTekst = '';
  try { gammelTekst = await readFile(OUTPUT, 'utf8'); } catch {}
  if (nyTekst === gammelTekst) {
    console.log(`Reservekopi uendret (${kort.length} kort).`);
    return;
  }
  await writeFile(OUTPUT, nyTekst);
  console.log(`Reservekopi oppdatert: ${kort.length} kort.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error('Klarte ikke oppdatere reservekopien:', err.message);
    process.exit(1);
  });
}
