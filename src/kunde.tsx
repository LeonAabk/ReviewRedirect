// Kundesiden: kunde.html#<nøkkel>. Viser trykk for kortene til én kunde.
// Nøkkelen står etter # og sendes derfor aldri til nettserveren.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import TrykkGraf from './components/TrykkGraf';
import Mark from './components/Mark';
import { kundeOversikt, lesKundeNokkel, osloDag, langDato, dagerMellom, visningsnavn, type KundeOversikt } from './lib/statistikk';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://eqdxlbhupyvvfhoomliu.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_o7wt9THRQ8XQ2JNnw0a-Bg_aV4dWz9A';
const KONTAKT = 'aabakstudio@gmail.com';

type Tilstand =
  | { type: 'laster' }
  | { type: 'ugyldig' }
  | { type: 'feil' }
  | { type: 'ok'; data: KundeOversikt };

async function hent(nokkel: string): Promise<Tilstand> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/kunde_statistikk`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: nokkel }),
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) return { type: 'feil' };
    const data = kundeOversikt(await res.json(), osloDag());
    return data ? { type: 'ok', data } : { type: 'ugyldig' };
  } catch {
    return { type: 'feil' };
  } finally {
    clearTimeout(timer);
  }
}

function Side() {
  const [nokkel, setNokkel] = useState(() => lesKundeNokkel(window.location.hash));
  const [tilstand, setTilstand] = useState<Tilstand>({ type: 'laster' });
  const [visning, setVisning] = useState<'dager' | 'uker'>('dager');
  const [forsok, setForsok] = useState(0);

  useEffect(() => {
    const vedEndring = () => setNokkel(lesKundeNokkel(window.location.hash));
    window.addEventListener('hashchange', vedEndring);
    return () => window.removeEventListener('hashchange', vedEndring);
  }, []);

  useEffect(() => {
    if (!nokkel) { setTilstand({ type: 'ugyldig' }); return; }
    let aktiv = true;
    setTilstand({ type: 'laster' });
    hent(nokkel).then((t) => { if (aktiv) setTilstand(t); });
    return () => { aktiv = false; };
  }, [nokkel, forsok]);

  useEffect(() => {
    document.title = tilstand.type === 'ok' ? `${tilstand.data.navn} – statistikk for NFC-kortene` : 'Statistikk for NFC-kortene';
  }, [tilstand]);

  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-2 text-sm text-muted">
        <Mark className="w-5 h-5 text-accent" />
        <span className="font-medium">Aabakstudio</span>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-16">
        {tilstand.type === 'laster' && <p className="text-muted" role="status">Henter tallene …</p>}

        {tilstand.type === 'ugyldig' && (
          <div className="max-w-md">
            <h1 className="text-2xl font-semibold tracking-tight">Lenken virker ikke</h1>
            <p className="mt-2 text-muted">
              Lenken kan være skrevet feil, eller den er byttet ut. Be om en ny lenke på{' '}
              <a href={`mailto:${KONTAKT}`} className="text-accent hover:underline">{KONTAKT}</a>.
            </p>
          </div>
        )}

        {tilstand.type === 'feil' && (
          <div className="max-w-md">
            <h1 className="text-2xl font-semibold tracking-tight">Fikk ikke hentet tallene</h1>
            <p className="mt-2 text-muted">Sjekk nettet og prøv igjen. Kortene virker som vanlig for gjestene.</p>
            <button
              onClick={() => setForsok((n) => n + 1)}
              className="mt-4 inline-flex items-center justify-center rounded-md bg-ink text-surface px-4 min-h-11 text-sm font-medium cursor-pointer hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Prøv igjen
            </button>
          </div>
        )}

        {tilstand.type === 'ok' && <Oversikt data={tilstand.data} visning={visning} setVisning={setVisning} />}
      </main>
    </div>
  );
}

function Oversikt({ data, visning, setVisning }: { data: KundeOversikt; visning: 'dager' | 'uker'; setVisning: (v: 'dager' | 'uker') => void }) {
  const idag = osloDag();
  const loggErNy = data.loggFra ? dagerMellom(data.loggFra, idag) < 84 : false;
  const tittel = visning === 'dager' ? 'Trykk per dag, siste 30 dager' : 'Trykk per uke, siste 12 uker';

  return (
    <>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{data.navn}</h1>
      <p className="mt-1 text-muted">Slik brukes NFC-kortene deres. Et trykk er når noen holder telefonen mot kortet eller skanner QR-koden.</p>

      <dl className="mt-8 grid grid-cols-3 gap-4 sm:flex sm:gap-x-12">
        <div>
          <dt className="text-sm text-muted">Siste 7 dager</dt>
          <dd className="text-3xl font-semibold tabular-nums tracking-tight">{data.siste7}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Siste 30 dager</dt>
          <dd className="text-3xl font-semibold tabular-nums tracking-tight">{data.siste30}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Totalt</dt>
          <dd className="text-3xl font-semibold tabular-nums tracking-tight">{data.totalt}</dd>
        </div>
      </dl>

      <section className="mt-10" aria-labelledby="graf-tittel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="graf-tittel" className="text-sm font-medium text-muted">{tittel}</h2>
          <div className="inline-flex rounded-md border border-line bg-surface p-0.5 text-sm" role="group" aria-label="Velg periode">
            {([['dager', '30 dager'], ['uker', '12 uker']] as const).map(([v, tekst]) => (
              <button
                key={v}
                onClick={() => setVisning(v)}
                aria-pressed={visning === v}
                className={`px-3 min-h-10 sm:min-h-8 rounded cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-accent ${visning === v ? 'bg-hover text-ink' : 'text-muted hover:text-ink'}`}
              >
                {tekst}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-8">
          {visning === 'dager'
            ? <TrykkGraf serie={data.dager30} beskrivelse={tittel} hoyde={160} />
            : <TrykkGraf serie={data.uker12} enhet="uke" beskrivelse={tittel} hoyde={160} />}
        </div>
        {data.loggFra === null ? (
          <p className="mt-3 text-sm text-subtle">Ingen trykk er registrert per dag ennå. Grafen fylles ut når kortene blir brukt.</p>
        ) : loggErNy && (
          <p className="mt-3 text-sm text-subtle">
            Trykk per dag telles fra {langDato(data.loggFra)}. «Totalt» tar med alle trykk siden kortene ble satt opp.
          </p>
        )}
      </section>

      <section className="mt-12" aria-labelledby="kort-tittel">
        <h2 id="kort-tittel" className="text-lg font-semibold">
          Kortene <span className="text-muted font-normal tabular-nums">{data.kort.length}</span>
        </h2>
        {data.kort.length === 0 ? (
          <p className="mt-3 text-muted">Ingen kort er koblet til ennå.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Kort</th>
                <th scope="col" className="py-2 px-4 font-medium text-right whitespace-nowrap">30 dager</th>
                <th scope="col" className="py-2 pl-4 font-medium text-right">Totalt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.kort.map((k) => (
                <tr key={k.id}>
                  <td className="py-3 pr-4">
                    <span className="block font-medium">{visningsnavn(k.id)}</span>
                    <span className="block font-mono text-xs text-subtle break-all">{k.id}</span>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">{k.siste30}</td>
                  <td className="py-3 pl-4 text-right tabular-nums text-muted">{k.totalt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <footer className="mt-16 border-t border-line pt-6 text-sm text-muted">
        Spørsmål om kortene? Skriv til{' '}
        <a href={`mailto:${KONTAKT}`} className="text-accent hover:underline">{KONTAKT}</a>.
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Side />);
