import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FYLL_INN, lesQrValg, STANDARD_QR_VALG, kontrastMotHvit, forLysFarge, filnavn, brytLinjer } from '../src/lib/qr-valg.ts';

test('fyll inn-knappene har unike navn og gyldige adresser', () => {
  assert.ok(FYLL_INN.length >= 8);
  assert.equal(new Set(FYLL_INN.map(f => f.navn)).size, FYLL_INN.length);
  for (const f of FYLL_INN) assert.match(f.url, /^https:\/\//);
});

test('lesQrValg tåler tomme, ødelagte og ugyldige verdier', () => {
  assert.deepEqual(lesQrValg(null), STANDARD_QR_VALG);
  assert.deepEqual(lesQrValg('{ikke json'), STANDARD_QR_VALG);
  assert.deepEqual(lesQrValg({ farge: 'red', storrelse: 99999, kant: 7 }), STANDARD_QR_VALG);
  assert.deepEqual(lesQrValg('{"farge":"#1F6B52","storrelse":2048,"kant":0}'), { farge: '#1f6b52', storrelse: 2048, kant: 0 });
});

test('kontrast: svart er best, lyse farger gir advarsel', () => {
  assert.ok(Math.abs(kontrastMotHvit('#000000') - 21) < 0.01);
  assert.equal(forLysFarge('#000000'), false);
  assert.equal(forLysFarge('#1f6b52'), false);
  assert.equal(forLysFarge('#ffcc00'), true);
  assert.equal(forLysFarge('ugyldig'), true);
});

test('filnavn er trygge', () => {
  assert.equal(filnavn('Kafe-Hansen', 'kort', 'png'), 'kort-kafe-hansen.png');
  assert.equal(filnavn('../x y', 'qr', 'svg'), 'qr-xy.svg');
  assert.equal(filnavn('', 'qr', 'png'), 'qr-kort.png');
});

test('brytLinjer deler tekst som ikke får plass', () => {
  const mal = s => s.length;
  assert.deepEqual(brytLinjer('Hold telefonen mot kortet', 10, mal), ['Hold', 'telefonen', 'mot kortet']);
  assert.deepEqual(brytLinjer('  ', 10, mal), []);
  assert.deepEqual(brytLinjer('Kort', 10, mal), ['Kort']);
});
