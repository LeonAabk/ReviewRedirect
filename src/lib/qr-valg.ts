// Rene hjelpefunksjoner for «Fyll inn»-knappene og QR-valgene.
// Ingen DOM her, slik at de kan testes med node --test.

export interface FyllInn {
  navn: string;
  url: string;
}

export const FYLL_INN: FyllInn[] = [
  { navn: 'Google-anmeldelse (Place ID)', url: 'https://search.google.com/local/writereview?placeid=' },
  { navn: 'Google Maps', url: 'https://maps.app.goo.gl/' },
  { navn: 'Instagram', url: 'https://instagram.com/' },
  { navn: 'Facebook', url: 'https://facebook.com/' },
  { navn: 'TikTok', url: 'https://tiktok.com/@' },
  { navn: 'Tripadvisor', url: 'https://www.tripadvisor.no/' },
  { navn: 'Trustpilot', url: 'https://no.trustpilot.com/evaluate/' },
  { navn: 'Snapchat', url: 'https://snapchat.com/add/' },
  { navn: 'LinkedIn', url: 'https://linkedin.com/company/' },
  { navn: 'Nettside', url: 'https://' },
];

export interface QrValg {
  farge: string;
  storrelse: number;
  kant: number;
}

export const QR_FARGER = [
  { navn: 'Svart', farge: '#000000' },
  { navn: 'Mørkegrønn', farge: '#1f6b52' },
  { navn: 'Mørkeblå', farge: '#1b3a6b' },
];

export const QR_STORRELSER = [512, 1024, 2048];

export const QR_KANTER = [
  { navn: 'Ingen', kant: 0 },
  { navn: 'Smal', kant: 2 },
  { navn: 'Vanlig', kant: 4 },
];

export const STANDARD_QR_VALG: QrValg = { farge: '#000000', storrelse: 1024, kant: 4 };

const HEX = /^#[0-9a-f]{6}$/i;

// Leser lagrede valg og faller tilbake til standard for alt som er ugyldig.
export function lesQrValg(raw: unknown): QrValg {
  let data: any = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { data = null; }
  }
  if (!data || typeof data !== 'object') return { ...STANDARD_QR_VALG };
  return {
    farge: typeof data.farge === 'string' && HEX.test(data.farge) ? data.farge.toLowerCase() : STANDARD_QR_VALG.farge,
    storrelse: QR_STORRELSER.includes(data.storrelse) ? data.storrelse : STANDARD_QR_VALG.storrelse,
    kant: QR_KANTER.some(k => k.kant === data.kant) ? data.kant : STANDARD_QR_VALG.kant,
  };
}

function lysstyrke(hex: string): number {
  const kanal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(1) + 0.7152 * kanal(3) + 0.0722 * kanal(5);
}

// Kontrast mot hvit bakgrunn (1–21). Under 4,5 kan noen telefoner slite med å skanne.
export function kontrastMotHvit(hex: string): number {
  if (!HEX.test(hex)) return 1;
  return 1.05 / (lysstyrke(hex) + 0.05);
}

export function forLysFarge(hex: string): boolean {
  return kontrastMotHvit(hex) < 4.5;
}

export function filnavn(id: string, type: 'qr' | 'kort', ending: 'png' | 'svg'): string {
  const trygg = id.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'kort';
  return `${type}-${trygg}.${ending}`;
}

// Deler tekst i linjer som får plass, gitt en målefunksjon.
export function brytLinjer(tekst: string, maksBredde: number, mal: (s: string) => number): string[] {
  const ord = tekst.trim().split(/\s+/).filter(Boolean);
  const linjer: string[] = [];
  let linje = '';
  for (const o of ord) {
    const forsok = linje ? `${linje} ${o}` : o;
    if (linje && mal(forsok) > maksBredde) {
      linjer.push(linje);
      linje = o;
    } else {
      linje = forsok;
    }
  }
  if (linje) linjer.push(linje);
  return linjer;
}
