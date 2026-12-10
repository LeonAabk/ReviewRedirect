// Rene hjelpefunksjoner for trykk over tid. Ingen DOM, slik at de kan testes med node --test.
// Datoer er alltid 'ÅÅÅÅ-MM-DD' i norsk tid, samme som Supabase-funksjonene gir.

export interface DagRad {
  card_id: string;
  dag: string;
  antall: number;
}

export interface DagPunkt {
  dag: string;
  antall: number;
}

// Datoen trykk-loggen ble slått på (supabase/statistikk.sql). Eldre trykk finnes bare i totalen.
export const LOGG_START = '2026-12-10';

const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

// Dagens dato i norsk tid.
export function osloDag(dato: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(dato);
}

function leggTilDager(dag: string, n: number): string {
  const [a, m, d] = dag.split('-').map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

// De siste n dagene, eldste først, med idag til slutt.
export function sisteDager(n: number, idag: string): string[] {
  const ut: string[] = [];
  for (let i = n - 1; i >= 0; i--) ut.push(leggTilDager(idag, -i));
  return ut;
}

// Gjør om rader fra Supabase (antall kan komme som tekst) til tall og riktig datoformat.
export function rensRader(rader: unknown): DagRad[] {
  if (!Array.isArray(rader)) return [];
  return rader
    .map((r: any) => ({
      card_id: String(r?.card_id ?? r?.kort ?? ''),
      dag: String(r?.dag ?? '').slice(0, 10),
      antall: Number(r?.antall) || 0,
    }))
    .filter((r) => r.card_id && /^\d{4}-\d{2}-\d{2}$/.test(r.dag) && r.antall > 0);
}

// Trykk per dag for de siste n dagene, med 0 der det ikke var trykk.
// kort = undefined gir alle kort, ellers bare kortene i listen.
export function dagSerie(rader: DagRad[], n: number, idag: string, kort?: string[]): DagPunkt[] {
  const med = kort ? new Set(kort) : null;
  const sum = new Map<string, number>();
  for (const r of rader) {
    if (med && !med.has(r.card_id)) continue;
    sum.set(r.dag, (sum.get(r.dag) || 0) + r.antall);
  }
  return sisteDager(n, idag).map((dag) => ({ dag, antall: sum.get(dag) || 0 }));
}

// Trykk per kort de siste n dagene.
export function perKort(rader: DagRad[], n: number, idag: string): Map<string, number> {
  const fra = leggTilDager(idag, -(n - 1));
  const ut = new Map<string, number>();
  for (const r of rader) {
    if (r.dag < fra || r.dag > idag) continue;
    ut.set(r.card_id, (ut.get(r.card_id) || 0) + r.antall);
  }
  return ut;
}

export function sum(serie: DagPunkt[]): number {
  return serie.reduce((s, p) => s + p.antall, 0);
}

// Slår sammen dager til uker (mandag–søndag). Gir siste n uker, eldste først.
export function ukeSerie(rader: DagRad[], n: number, idag: string, kort?: string[]): DagPunkt[] {
  const [a, m, d] = idag.split('-').map(Number);
  const ukedag = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7; // mandag = 0
  const sisteMandag = leggTilDager(idag, -ukedag);
  const dager = dagSerie(rader, n * 7 - (6 - ukedag), idag, kort);
  const uker: DagPunkt[] = [];
  for (let i = n - 1; i >= 0; i--) uker.push({ dag: leggTilDager(sisteMandag, -7 * i), antall: 0 });
  for (const p of dager) {
    const idx = uker.findIndex((u, i) => p.dag >= u.dag && (i === uker.length - 1 || p.dag < uker[i + 1].dag));
    if (idx >= 0) uker[idx].antall += p.antall;
  }
  return uker;
}

// '2026-12-10' -> '10. des'
export function kortDato(dag: string): string {
  const [, m, d] = dag.split('-').map(Number);
  return `${d}. ${MND[m - 1]}`;
}

// '2026-12-10' -> '10. desember 2026'
export function langDato(dag: string): string {
  const navn = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
  const [a, m, d] = dag.split('-').map(Number);
  return `${d}. ${navn[m - 1]} ${a}`;
}

// Antall hele dager fra dag a til dag b (b - a).
export function dagerMellom(a: string, b: string): number {
  const t = (s: string) => { const [x, y, z] = s.split('-').map(Number); return Date.UTC(x, y - 1, z); };
  return Math.round((t(b) - t(a)) / 86400000);
}

// Pen øvre grense for y-aksen: 1, 2, 5, 10, 20, 50 …
export function pentTak(maks: number): number {
  if (maks <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(maks)));
  for (const f of [1, 2, 5, 10]) if (f * p >= maks) return f * p;
  return 10 * p;
}

// 'kafe-hansen-1' -> 'Kafe hansen 1'
export function visningsnavn(id: string): string {
  const ord = id.replace(/[-_]+/g, ' ').trim();
  return ord.charAt(0).toUpperCase() + ord.slice(1);
}

export interface KortTall {
  id: string;
  totalt: number;
  siste30: number;
}

export interface KundeOversikt {
  navn: string;
  totalt: number;
  siste7: number;
  siste30: number;
  dager30: DagPunkt[];
  uker12: DagPunkt[];
  kort: KortTall[];
  // Første dag med trykk per dag, eller null hvis loggen er tom
  loggFra: string | null;
}

// Gjør om svaret fra kunde_statistikk til det kundesiden viser. null = ugyldig lenke.
export function kundeOversikt(svar: any, idag: string): KundeOversikt | null {
  if (!svar || typeof svar !== 'object' || typeof svar.navn !== 'string') return null;
  const rader = rensRader(svar.dager);
  const p30 = perKort(rader, 30, idag);
  const kort: KortTall[] = (Array.isArray(svar.kort) ? svar.kort : [])
    .filter((k: any) => k && typeof k.id === 'string')
    .map((k: any) => ({ id: k.id, totalt: Number(k.totalt) || 0, siste30: p30.get(k.id) || 0 }))
    .sort((a: KortTall, b: KortTall) => b.siste30 - a.siste30 || b.totalt - a.totalt || a.id.localeCompare(b.id));
  const dager30 = dagSerie(rader, 30, idag);
  const loggFra = typeof svar.logg_fra === 'string' && svar.logg_fra ? osloDag(new Date(svar.logg_fra)) : null;
  return {
    navn: svar.navn,
    totalt: kort.reduce((s, k) => s + k.totalt, 0),
    siste7: sum(dagSerie(rader, 7, idag)),
    siste30: sum(dager30),
    dager30,
    uker12: ukeSerie(rader, 12, idag),
    kort,
    loggFra,
  };
}

// Henter nøkkelen fra kundelenken (kunde.html#nøkkel). Godtar bare 32–64 tegn a–z og 0–9.
export function lesKundeNokkel(hash: string): string | null {
  const n = decodeURIComponent((hash || '').replace(/^#/, '').replace(/^k=/, '')).trim().toLowerCase();
  return /^[a-z0-9]{32,64}$/.test(n) ? n : null;
}
