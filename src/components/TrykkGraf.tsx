import React, { useState } from 'react';
import { type DagPunkt, kortDato, pentTak, sum } from '../lib/statistikk';

interface Props {
  serie: DagPunkt[];
  // 'dag' viser «10. des», 'uke' viser «uke fra 7. des»
  enhet?: 'dag' | 'uke';
  hoyde?: number;
  beskrivelse: string;
}

// Søylediagram for trykk over tid. Én farge, tynne søyler, verdi ved pekeren.
export default function TrykkGraf({ serie, enhet = 'dag', hoyde = 140, beskrivelse }: Props) {
  const [aktiv, setAktiv] = useState<number | null>(null);
  const tak = pentTak(Math.max(0, ...serie.map((p) => p.antall)));
  const navn = (p: DagPunkt) => (enhet === 'uke' ? `Uke fra ${kortDato(p.dag)}` : kortDato(p.dag));
  const totalt = sum(serie);
  const midt = Math.floor((serie.length - 1) / 2);
  const vist = aktiv !== null ? serie[aktiv] : null;
  const venstre = aktiv !== null ? ((aktiv + 0.5) / serie.length) * 100 : 0;

  return (
    <figure className="m-0">
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0" style={{ height: hoyde }}>
          {/* Rutenett: topp, midt og grunnlinje */}
          <div className="absolute inset-x-0 top-0 border-t border-line/70" aria-hidden="true" />
          <div className="absolute inset-x-0 top-1/2 border-t border-line/70" aria-hidden="true" />
          <div className="absolute inset-x-0 bottom-0 border-t border-line" aria-hidden="true" />

          <div
            className="absolute inset-0 flex items-end gap-[2px]"
            role="img"
            aria-label={`${beskrivelse}: ${totalt} trykk totalt`}
            onPointerLeave={() => setAktiv(null)}
          >
            {serie.map((p, i) => (
              <div
                key={p.dag}
                className={`relative h-full flex-1 flex items-end justify-center rounded-sm ${aktiv === i ? 'bg-hover' : ''}`}
                onPointerEnter={() => setAktiv(i)}
                onClick={() => setAktiv(aktiv === i ? null : i)}
              >
                {p.antall > 0 && (
                  <div
                    className="w-full max-w-6 bg-accent rounded-t-[4px]"
                    style={{ height: `${Math.max(2, (p.antall / tak) * 100)}%` }}
                  />
                )}
              </div>
            ))}
          </div>

          {vist && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md whitespace-nowrap"
              style={{ left: `clamp(0px, calc(${venstre}% - 3.5rem), calc(100% - 7rem))` }}
            >
              <span className="text-muted">{navn(vist)}</span>{' '}
              <span className="font-semibold tabular-nums text-ink">{vist.antall} trykk</span>
            </div>
          )}
        </div>

        {/* Y-akse til høyre */}
        <div className="relative w-6 shrink-0 text-xs text-subtle tabular-nums" style={{ height: hoyde }} aria-hidden="true">
          <span className="absolute top-0 -translate-y-1/2">{tak}</span>
          <span className="absolute top-1/2 -translate-y-1/2">{tak / 2 === Math.round(tak / 2) ? tak / 2 : ''}</span>
          <span className="absolute bottom-0 translate-y-1/2">0</span>
        </div>
      </div>

      {/* X-akse: første, midterste og siste */}
      <div className="mt-1.5 mr-8 flex justify-between text-xs text-subtle" aria-hidden="true">
        <span>{serie.length ? navn(serie[0]) : ''}</span>
        <span>{serie.length > 2 ? kortDato(serie[midt].dag) : ''}</span>
        <span>{serie.length ? (enhet === 'dag' ? 'I dag' : 'Denne uken') : ''}</span>
      </div>

      {/* Tabell for skjermlesere */}
      <table className="sr-only">
        <caption>{beskrivelse}</caption>
        <thead><tr><th scope="col">{enhet === 'uke' ? 'Uke' : 'Dag'}</th><th scope="col">Trykk</th></tr></thead>
        <tbody>
          {serie.map((p) => (<tr key={p.dag}><td>{navn(p)}</td><td>{p.antall}</td></tr>))}
        </tbody>
      </table>
    </figure>
  );
}
