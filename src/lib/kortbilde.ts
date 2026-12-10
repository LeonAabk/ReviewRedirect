// Tegner kortet (85,6 × 54 mm) som PNG i 600 dpi, med samme oppsett som forhåndsvisningen.
import QRCode from 'qrcode';
import { brytLinjer } from './qr-valg';

export interface KortTekst {
  tittel: string;
  undertekst: string;
  smatekst: string;
}

const BREDDE = 2022; // 85,6 mm i 600 dpi
const HOYDE = 1276; // 54 mm i 600 dpi
const BLEKK = '#14171a';
const GRA = '#4a5159';
const FONT = '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif';

const NFC_STREKER = [
  'M6 8.32a7.43 7.43 0 0 1 0 7.36',
  'M9.46 6.21a11.76 11.76 0 0 1 0 11.58',
  'M12.91 4.1a15.91 15.91 0 0 1 .01 15.8',
  'M16.37 2a20.16 20.16 0 0 1 0 20',
];

function lastBilde(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function lagKortbilde(url: string, tekst: KortTekst, qrFarge: string): Promise<Blob> {
  const pad = BREDDE * 0.06;
  const navnPx = BREDDE * 0.064;
  const underPx = BREDDE * 0.035;
  const smaPx = BREDDE * 0.03;
  const qrSide = Math.round(BREDDE * 0.3);
  const ikon = BREDDE * 0.09;

  // Vent på skrifta, ellers tegner nettleseren med reserveskrift.
  try {
    await Promise.all([
      document.fonts.load(`600 ${navnPx}px "IBM Plex Sans"`),
      document.fonts.load(`400 ${underPx}px "IBM Plex Sans"`),
    ]);
  } catch {}

  const qrData = await QRCode.toDataURL(url, {
    width: qrSide,
    margin: 0,
    errorCorrectionLevel: 'M',
    color: { dark: qrFarge, light: '#ffffff' },
  });
  const qr = await lastBilde(qrData);

  const canvas = document.createElement('canvas');
  canvas.width = BREDDE;
  canvas.height = HOYDE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Nettleseren kan ikke tegne bildet');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, BREDDE, HOYDE);
  ctx.textBaseline = 'top';

  // Tittel og undertekst øverst til venstre
  const tekstBredde = BREDDE - pad * 2 - ikon - BREDDE * 0.03;
  ctx.fillStyle = BLEKK;
  ctx.font = `600 ${navnPx}px ${FONT}`;
  let y = pad;
  for (const linje of brytLinjer(tekst.tittel, tekstBredde, s => ctx.measureText(s).width).slice(0, 2)) {
    ctx.fillText(linje, pad, y);
    y += navnPx * 1.2;
  }
  if (tekst.undertekst.trim()) {
    ctx.fillStyle = GRA;
    ctx.font = `400 ${underPx}px ${FONT}`;
    ctx.fillText(tekst.undertekst.trim(), pad, y + underPx * 0.25, tekstBredde);
  }

  // NFC-ikonet øverst til høyre (Lucide «nfc», 24 × 24)
  ctx.save();
  ctx.translate(BREDDE - pad - ikon, pad);
  ctx.scale(ikon / 24, ikon / 24);
  ctx.strokeStyle = BLEKK;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of NFC_STREKER) ctx.stroke(new Path2D(d));
  ctx.restore();

  // QR-koden nederst til høyre
  ctx.drawImage(qr, BREDDE - pad - qrSide, HOYDE - pad - qrSide, qrSide, qrSide);

  // Småtekst nederst til venstre
  if (tekst.smatekst.trim()) {
    ctx.fillStyle = GRA;
    ctx.font = `400 ${smaPx}px ${FONT}`;
    const linjer = brytLinjer(tekst.smatekst, BREDDE * 0.55 - pad * 0.5, s => ctx.measureText(s).width).slice(0, 4);
    const linjeHoyde = smaPx * 1.35;
    let ly = HOYDE - pad - linjer.length * linjeHoyde;
    for (const linje of linjer) {
      ctx.fillText(linje, pad, ly);
      ly += linjeHoyde;
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Kunne ikke lage bildet'))), 'image/png');
  });
}

export function lastNed(data: Blob | string, navn: string) {
  const href = typeof data === 'string' ? data : URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = href;
  a.download = navn;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(href), 1000);
}
