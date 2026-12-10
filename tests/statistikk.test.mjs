import { test } from 'node:test';
import assert from 'node:assert/strict';
import { osloDag, sisteDager, rensRader, dagSerie, perKort, sum, ukeSerie, kortDato, langDato, dagerMellom, pentTak } from '../src/lib/statistikk.ts';

const rader = rensRader([
  { card_id: 'heim-1', dag: '2026-12-10', antall: '3' },
  { card_id: 'heim-2', dag: '2026-12-10', antall: 1 },
  { card_id: 'heim-1', dag: '2026-12-01', antall: 2 },
  { card_id: 'egon-1', dag: '2026-11-01', antall: 5 },
  { card_id: 'feil', dag: 'tull', antall: 1 },
  { card_id: '', dag: '2026-12-10', antall: 1 },
]);

test('rensRader gjør tekst om til tall og fjerner ugyldige rader', () => {
  assert.equal(rader.length, 4);
  assert.equal(rader[0].antall, 3);
});

test('osloDag bruker norsk tid (sent på kvelden UTC er neste dag i Norge)', () => {
  assert.equal(osloDag(new Date('2026-12-10T23:30:00Z')), '2026-12-11');
  assert.equal(osloDag(new Date('2026-07-01T21:59:00Z')), '2026-07-01');
  assert.equal(osloDag(new Date('2026-07-01T22:01:00Z')), '2026-07-02');
});

test('sisteDager går over månedsskifte og slutter på idag', () => {
  assert.deepEqual(sisteDager(3, '2026-12-01'), ['2026-11-29', '2026-11-30', '2026-12-01']);
  assert.equal(sisteDager(30, '2026-12-10').length, 30);
});

test('dagSerie fyller inn 0 og kan filtrere på kort', () => {
  const alle = dagSerie(rader, 30, '2026-12-10');
  assert.equal(alle.length, 30);
  assert.equal(alle.at(-1).antall, 4);
  assert.equal(sum(alle), 6); // egon-1 1. nov er utenfor 30 dager
  assert.equal(sum(dagSerie(rader, 30, '2026-12-10', ['heim-2'])), 1);
  assert.equal(sum(dagSerie(rader, 30, '2026-12-10', [])), 0);
});

test('perKort teller bare innenfor perioden', () => {
  const m = perKort(rader, 30, '2026-12-10');
  assert.equal(m.get('heim-1'), 5);
  assert.equal(m.get('egon-1'), undefined);
  assert.equal(perKort(rader, 60, '2026-12-10').get('egon-1'), 5);
});

test('ukeSerie samler mandag–søndag', () => {
  // 10.12.2026 er en torsdag, så uken starter mandag 7.12
  const u = ukeSerie(rader, 2, '2026-12-10');
  assert.deepEqual(u.map((x) => x.dag), ['2026-11-30', '2026-12-07']);
  assert.deepEqual(u.map((x) => x.antall), [2, 4]);
  const tolv = ukeSerie(rader, 12, '2026-12-10');
  assert.equal(tolv.length, 12);
  assert.equal(sum(tolv), 11);
});

test('datoformat og hjelpere', () => {
  assert.equal(kortDato('2026-12-10'), '10. des');
  assert.equal(langDato('2026-03-01'), '1. mars 2026');
  assert.equal(dagerMellom('2026-11-30', '2026-12-10'), 10);
  assert.deepEqual([0, 1, 3, 7, 12, 51].map(pentTak), [1, 1, 5, 10, 20, 100]);
});

import { kundeOversikt, lesKundeNokkel, visningsnavn } from '../src/lib/statistikk.ts';

test('kundeOversikt regner ut tall for kundesiden', () => {
  const o = kundeOversikt({
    navn: 'Heim Hamar',
    logg_fra: '2026-12-09T23:30:00+00:00',
    kort: [{ id: 'heim-1', totalt: 40 }, { id: 'heim-2', totalt: 7 }, { id: 'heim-3', totalt: 0 }],
    dager: [
      { kort: 'heim-2', dag: '2026-12-10', antall: 3 },
      { kort: 'heim-1', dag: '2026-12-01', antall: 2 },
      { kort: 'heim-1', dag: '2026-10-01', antall: 9 },
    ],
  }, '2026-12-10');
  assert.equal(o.navn, 'Heim Hamar');
  assert.equal(o.totalt, 47);
  assert.equal(o.siste7, 3);
  assert.equal(o.siste30, 5);
  assert.equal(o.dager30.length, 30);
  assert.equal(o.uker12.length, 12);
  assert.equal(o.loggFra, '2026-12-10'); // norsk tid
  assert.deepEqual(o.kort.map((k) => [k.id, k.siste30]), [['heim-2', 3], ['heim-1', 2], ['heim-3', 0]]);
});

test('kundeOversikt tåler tomt og ugyldig svar', () => {
  assert.equal(kundeOversikt(null, '2026-12-10'), null);
  assert.equal(kundeOversikt({}, '2026-12-10'), null);
  const tom = kundeOversikt({ navn: 'X', logg_fra: null, kort: [], dager: [] }, '2026-12-10');
  assert.equal(tom.totalt, 0);
  assert.equal(tom.loggFra, null);
});

test('lesKundeNokkel godtar bare gyldige nøkler', () => {
  const n = 'a'.repeat(16) + '0123456789abcdef';
  assert.equal(lesKundeNokkel('#' + n), n);
  assert.equal(lesKundeNokkel('#k=' + n.toUpperCase()), n);
  assert.equal(lesKundeNokkel('#kort'), null);
  assert.equal(lesKundeNokkel(''), null);
  assert.equal(lesKundeNokkel('#' + n + '<script>'), null);
});

test('visningsnavn', () => {
  assert.equal(visningsnavn('kafe-hansen_1'), 'Kafe hansen 1');
});
