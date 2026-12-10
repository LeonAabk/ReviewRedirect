/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  QrCode as QrIcon,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  Plus,
  Search,
  Smartphone,
  Download,
  Settings,
  X,
  Eye,
  EyeOff,
  LogOut,
  Pencil,
  RefreshCw,
  Nfc,
  MapPin,
  RotateCcw,
  ImageDown
} from 'lucide-react';
import { FYLL_INN, QR_FARGER, QR_STORRELSER, QR_KANTER, lesQrValg, forLysFarge, filnavn, type QrValg } from './lib/qr-valg';
import { lagKortbilde, lastNed } from './lib/kortbilde';
import { rensRader, dagSerie, perKort, sum, osloDag, dagerMellom, langDato, LOGG_START, type DagRad } from './lib/statistikk';
import TrykkGraf from './components/TrykkGraf';
import Mark from './components/Mark';

interface RedirectItem {
  id: string;
  google_url: string;
  clicks: number;
  created_at?: string;
  kunde_id?: string | null;
}

interface Kunde {
  id: string;
  navn: string;
  token: string;
  created_at?: string;
}

const PLACE_ID_FINDER_URL = 'https://developers.google.com/maps/documentation/javascript/examples/places-placeid-finder';

const DEFAULT_SUPABASE_URL = 'https://eqdxlbhupyvvfhoomliu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_o7wt9THRQ8XQ2JNnw0a-Bg_aV4dWz9A';

// Én klient per prosjekt, slik at innloggingen deles i hele appen
const clientCache = new Map<string, SupabaseClient>();
function getCachedClient(url: string, key: string): SupabaseClient {
  const cacheKey = url + '|' + key;
  let client = clientCache.get(cacheKey);
  if (!client) {
    client = createClient(url, key);
    clientCache.set(cacheKey, client);
  }
  return client;
}

interface SupabaseConfig {
  url: string;
  key: string;
  customDomain: string;
}

// Kortet slik det blir trykt (85,6 × 54 mm).
const STANDARD_UNDERTEKST = 'Gi oss en anmeldelse';
const STANDARD_SMATEKST = 'Hold telefonen mot kortet, eller skann koden.';

function CardFace({ name, qr, sub = STANDARD_UNDERTEKST, small = STANDARD_SMATEKST, className = '' }: { name: string; qr?: string; sub?: string; small?: string; className?: string }) {
  return (
    <div className={`card-print w-full aspect-[1.586/1] rounded-[4.2%/6.6%] bg-white text-[#14171a] p-[6%] flex flex-col justify-between ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="card-name font-semibold leading-tight tracking-tight">{name}</p>
          {sub && <p className="card-sub mt-1 text-[#4a5159]">{sub}</p>}
        </div>
        <Nfc className="w-[9%] h-auto shrink-0" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <div className="flex items-end justify-between gap-4">
        <p className="card-small leading-snug text-[#4a5159] max-w-[55%]">{small}</p>
        {qr && <img src={qr} alt={`QR-kode for ${name}`} className="w-[30%] aspect-square" />}
      </div>
    </div>
  );
}

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [enteredPassword, setEnteredPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [enteredEmail, setEnteredEmail] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<'dashboard' | 'nfc' | 'kunder'>('dashboard');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [redirects, setRedirects] = useState<RedirectItem[]>([]);
  const [slugInput, setSlugInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'clicks' | 'siste30' | 'name'>('recent');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCopiedId, setIsCopiedId] = useState<string | null>(null);
  const [selectedForCard, setSelectedForCard] = useState<RedirectItem | null>(null);
  const [cardQrDataUrl, setCardQrDataUrl] = useState<string>('');
  const [qrValg, setQrValg] = useState<QrValg>(() => {
    try { return lesQrValg(localStorage.getItem('qr_valg')); } catch { return lesQrValg(null); }
  });
  const [kortTittel, setKortTittel] = useState('');
  const [kortUndertekst, setKortUndertekst] = useState(STANDARD_UNDERTEKST);
  const [kortSmatekst, setKortSmatekst] = useState(STANDARD_SMATEKST);
  const [lagerKortbilde, setLagerKortbilde] = useState(false);
  const [loginQr, setLoginQr] = useState<string>('');

  // QR-kode til innloggingsbildet: peker til denne siden.
  useEffect(() => {
    if (isUnlocked || loginQr) return;
    QRCode.toDataURL(window.location.origin + window.location.pathname, { width: 320, margin: 0, color: { dark: '#14171a', light: '#ffffff' } })
      .then(setLoginQr)
      .catch(() => {});
  }, [isUnlocked, loginQr]);
  const [isSimulatingNfc, setIsSimulatingNfc] = useState(false);

  // Root NFC omdirigering (?id=..., ?slug=..., ?card=..., ?kort=... eller #slug)
  const [redirectParamId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      let id = params.get('id') || params.get('slug') || params.get('card') || params.get('kort');
      if (!id && window.location.hash) {
        const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
        if (rawHash) {
          const hp = new URLSearchParams(rawHash);
          id = hp.get('id') || hp.get('slug') || rawHash;
        }
      }
      return id ? id.trim() : null;
    }
    return null;
  });
  const [redirectStatus, setRedirectStatus] = useState<'loading' | 'success' | 'not_found'>('loading');
  const [redirectTargetUrl, setRedirectTargetUrl] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  // Trykk per dag fra Supabase (bare for innlogget admin). null = ikke hentet / ikke tilgjengelig.
  const [dagRader, setDagRader] = useState<DagRad[] | null>(null);
  // Kunder (bare for innlogget admin). null = ikke hentet / tabellen finnes ikke.
  const [kunder, setKunder] = useState<Kunde[] | null>(null);
  const [nyKundeNavn, setNyKundeNavn] = useState('');
  const [velgKortFor, setVelgKortFor] = useState<string | null>(null);

  // Redigering av destinasjons-URL og Kort-ID
  const [editingItem, setEditingItem] = useState<RedirectItem | null>(null);
  const [editSlugInput, setEditSlugInput] = useState('');
  const [editUrlInput, setEditUrlInput] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Supabase konfigurasjon
  const isPlaceholderConfig = (u: string, k: string) => {
    if (!u || !k) return true;
    const lu = u.toLowerCase();
    const lk = k.toLowerCase();
    return lu.includes('ditt-prosjekt') || lu.includes('example') || lk.includes('din-offentlige') || lk.includes('din-anon') || lk === 'admin';
  };

  const [config, setConfig] = useState<SupabaseConfig>(() => {
    let url = import.meta.env.VITE_SUPABASE_URL || '';
    let key = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
    let customDomain = '';
    if (typeof window !== 'undefined') {
      customDomain = localStorage.getItem('custom_domain') || '';
      try {
        const stored = localStorage.getItem('supabase_config');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.url && parsed.key && !isPlaceholderConfig(parsed.url, parsed.key)) {
            url = parsed.url;
            key = parsed.key;
          }
        }
      } catch (e) {}
    }
    if (!url || isPlaceholderConfig(url, key)) {
      url = DEFAULT_SUPABASE_URL;
    }
    if (!key || isPlaceholderConfig(url, key)) {
      key = DEFAULT_SUPABASE_ANON_KEY;
    }
    return { url, key, customDomain };
  });

  const [isConnectedToSupabase, setIsConnectedToSupabase] = useState<boolean>(true);

  // Hent aktiv Supabase klient
  const getSupabaseClient = (overrideUrl?: string, overrideKey?: string) => {
    const url = overrideUrl || config.url || DEFAULT_SUPABASE_URL;
    const key = overrideKey || config.key || DEFAULT_SUPABASE_ANON_KEY;
    if (isPlaceholderConfig(url, key)) return null;
    try {
      return getCachedClient(url, key);
    } catch (e) {
      return null;
    }
  };

  const loadMockFallback = () => {
    try {
      const stored = localStorage.getItem('mock_redirects');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRedirects(parsed);
          setSelectedForCard(prev => prev || parsed[0]);
          return;
        }
      }
    } catch (e) {}

    const defaultData: RedirectItem[] = [
      { id: 'kafe-hansen', google_url: 'https://maps.app.goo.gl/kafe-hansen', clicks: 42 },
      { id: 'oslo-barbershop', google_url: 'https://g.page/r/oslo-barbershop/review', clicks: 128 },
      { id: 'bakeri-nord', google_url: 'https://maps.app.goo.gl/bakeri-nord', clicks: 15 }
    ];
    setRedirects(defaultData);
    setSelectedForCard(prev => prev || defaultData[0]);
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(defaultData));
    } catch (e) {}
  };

  const applyRedirectData = (data: RedirectItem[]) => {
    const sorted = data.sort((a, b) => {
      if (a.created_at && b.created_at) {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return (a.id || '').localeCompare(b.id || '');
    });
    setRedirects(sorted);
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(sorted));
    } catch (e) {}
    if (sorted.length > 0) {
      setSelectedForCard(prev => {
        if (!prev) return sorted[0];
        return sorted.find(s => s.id === prev.id) || sorted[0];
      });
    }
  };

  // Henter trykk per dag (siste 400 dager). Feiler stille hvis man ikke er admin.
  const loadStats = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      const [stat, kund] = await Promise.all([
        client.rpc('trykk_per_dag', { p_dager: 400 }),
        client.from('kunder').select('id, navn, token, created_at').order('navn'),
      ]);
      if (!stat.error) setDagRader(rensRader(stat.data));
      if (!kund.error && Array.isArray(kund.data)) setKunder(kund.data as Kunde[]);
    } catch (e) {}
  };

  // Last live redirects fra Supabase (og synkroniser med felles server dersom den kjører)
  const loadLiveRedirects = async () => {
    // 1. Primærkilde: Supabase
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client.from('redirects').select('*');
        if (!error && Array.isArray(data) && data.length > 0) {
          applyRedirectData(data);
          setIsConnectedToSupabase(true);
          loadStats();

          // Hold også lokal express-server i sync dersom den kjører lokalt
          try {
            fetch('/api/redirects', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ items: data })
            }).catch(() => {});
          } catch (e) {}

          return;
        }
      } catch (sbErr) {
        console.warn('Supabase henting feilet, prøver server API/lokalt:', sbErr);
      }
    }

    // 2. Sekundærkilde: Lokal server-API (/api/redirects) hvis aktiv
    try {
      const res = await fetch('/api/redirects');
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.items) && json.items.length > 0) {
          applyRedirectData(json.items);
          return;
        }
      }
    } catch (apiErr) {
      // Forventet på GitHub Pages uten Node.js server
    }

    loadMockFallback();
  };

  const handleSyncLocalToServer = async () => {
    setIsSyncing(true);
    try {
      let itemsToSync = [...redirects];
      const localRaw = localStorage.getItem('mock_redirects');
      if (localRaw) {
        try {
          const localList: RedirectItem[] = JSON.parse(localRaw);
          for (const it of localList) {
            if (!itemsToSync.some(r => r.id.toLowerCase() === it.id.toLowerCase())) {
              itemsToSync.push(it);
            }
          }
        } catch (e) {}
      }

      let syncedToSupabase = false;
      const client = getSupabaseClient();
      if (client) {
        try {
          const cleanItems = itemsToSync.map(it => ({
            id: it.id.trim().toLowerCase(),
            google_url: it.google_url.trim(),
            clicks: it.clicks || 0
          }));
          const { error } = await client
            .from('redirects')
            .upsert(cleanItems, { onConflict: 'id' });
          if (!error) {
            syncedToSupabase = true;
            setIsConnectedToSupabase(true);
          } else {
            console.warn('Supabase upsert feilet:', error);
          }
        } catch (sbErr) {
          console.warn('Supabase sync feilet:', sbErr);
        }
      }

      // Synkroniser også til eventuell aktiv Express-server
      let syncedToServer = false;
      try {
        const res = await fetch('/api/redirects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: itemsToSync })
        });
        if (res.ok) {
          syncedToServer = true;
          const json = await res.json();
          if (json.items) {
            itemsToSync = json.items;
          }
        }
      } catch (e) {}

      if (syncedToSupabase || syncedToServer) {
        applyRedirectData(itemsToSync);
        showToast(`Lastet opp ${itemsToSync.length} kort`);
      } else {
        showToast('Fikk ikke lastet opp kortene');
      }
    } catch (e) {
      showToast('Fikk ikke kontakt med serveren');
    } finally {
      setIsSyncing(false);
    }
  };

  // Hvis siden åpnes via NFC på rot-URL (?id=... eller ?slug=...)
  useEffect(() => {
    if (!redirectParamId) return;
    const clean = redirectParamId.trim().toLowerCase();

    // 1. Sjekk felles server API dersom tilgjengelig
    fetch(`/api/redirect/${encodeURIComponent(clean)}`)
      .then(res => res.json())
      .then(data => {
        if (data && data.success && data.item && data.item.google_url) {
          let url = data.item.google_url;
          if (!url.startsWith('http')) url = 'https://' + url;
          setRedirectTargetUrl(url);
          setRedirectStatus('success');
          window.location.href = url;
          return;
        }
        throw new Error('Ikke funnet på server');
      })
      .catch(async () => {
        // 2. Supabase oppslag (primært på GitHub Pages)
        const client = getSupabaseClient();
        if (client) {
          try {
            const { data, error } = await client
              .from('redirects')
              .select('id, google_url, clicks')
              .ilike('id', clean)
              .maybeSingle();

            if (!error && data && data.google_url) {
              let url = data.google_url;
              if (!url.startsWith('http')) url = 'https://' + url;
              setRedirectTargetUrl(url);
              setRedirectStatus('success');
              try {
                await client.rpc('increment_click', { card_id: data.id });
              } catch (e) {}
              window.location.href = url;
              return;
            }
          } catch (e) {}
        }

        // 3. Fallback til lokal cache
        try {
          const raw = localStorage.getItem('mock_redirects');
          if (raw) {
            const list: RedirectItem[] = JSON.parse(raw);
            const found = list.find(r => r.id.toLowerCase() === clean);
            if (found && found.google_url) {
              let url = found.google_url;
              if (!url.startsWith('http')) url = 'https://' + url;
              setRedirectTargetUrl(url);
              setRedirectStatus('success');
              window.location.href = url;
              return;
            }
          }
        } catch (e) {}

        setRedirectStatus('not_found');
      });
  }, [redirectParamId]);

  // Last initielle data
  useEffect(() => {
    try {
      const customDomain = localStorage.getItem('custom_domain') || '';
      const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
      const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

      let activeUrl = '';
      let activeKey = '';

      if (envUrl && envKey && !isPlaceholderConfig(envUrl, envKey)) {
        activeUrl = envUrl;
        activeKey = envKey;
        try {
          localStorage.setItem('supabase_config', JSON.stringify({ url: activeUrl, key: activeKey }));
        } catch (e) {}
      } else {
        const storedConfig = localStorage.getItem('supabase_config');
        if (storedConfig) {
          try {
            const parsed = JSON.parse(storedConfig);
            if (parsed.url && parsed.key && !isPlaceholderConfig(parsed.url, parsed.key)) {
              activeUrl = parsed.url;
              activeKey = parsed.key;
            }
          } catch (e) {}
        }
      }

      if (!activeUrl || isPlaceholderConfig(activeUrl, activeKey)) {
        activeUrl = DEFAULT_SUPABASE_URL;
      }
      if (!activeKey || isPlaceholderConfig(activeUrl, activeKey)) {
        activeKey = DEFAULT_SUPABASE_ANON_KEY;
      }

      setConfig({
        url: activeUrl,
        key: activeKey,
        customDomain: customDomain || ''
      });

      setIsConnectedToSupabase(Boolean(activeUrl && activeKey && !isPlaceholderConfig(activeUrl, activeKey)));

      // Last admin-passord og sesjonsstatus
      // Gammelt nettleserpassord er erstattet av Supabase-innlogging
      localStorage.removeItem('admin_password');
      sessionStorage.removeItem('dashboard_unlocked');
      const authClient = getSupabaseClient(activeUrl, activeKey);
      authClient?.auth.getSession().then(({ data }) => {
        setIsUnlocked(Boolean(data.session));
      });
    } catch (e) {
      console.error(e);
    }

    loadLiveRedirects();
  }, []);

  // Lytt på vindusfokus for å hente ferske klikktall automatisk etter test i ny fane
  useEffect(() => {
    const handleFocus = () => {
      loadLiveRedirects();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [config.url, config.key]);

  // Generer QR-kode når selectedForCard endrer seg
  useEffect(() => {
    if (selectedForCard) {
      const targetUrl = buildFullUrl(selectedForCard.id);
      QRCode.toDataURL(targetUrl, {
        width: qrValg.storrelse,
        margin: qrValg.kant,
        color: {
          dark: qrValg.farge,
          light: '#ffffff'
        }
      }).then(dataUri => {
        setCardQrDataUrl(dataUri);
      }).catch(err => {
        console.error('QR code generation error:', err);
      });
    }
  }, [selectedForCard, config.customDomain, qrValg]);

  useEffect(() => {
    try { localStorage.setItem('qr_valg', JSON.stringify(qrValg)); } catch {}
  }, [qrValg]);

  // Ny kort-tekst hver gang et annet kort velges
  useEffect(() => {
    if (selectedForCard) setKortTittel(displayName(selectedForCard.id));
  }, [selectedForCard?.id]);

  const downloadQrSvg = async () => {
    if (!selectedForCard) return;
    try {
      const svg = await QRCode.toString(buildFullUrl(selectedForCard.id), {
        type: 'svg',
        margin: qrValg.kant,
        color: { dark: qrValg.farge, light: '#ffffff' }
      });
      lastNed(new Blob([svg], { type: 'image/svg+xml' }), filnavn(selectedForCard.id, 'qr', 'svg'));
    } catch (err) {
      showToast('Kunne ikke lage SVG-filen');
    }
  };

  const downloadCardImage = async () => {
    if (!selectedForCard) return;
    setLagerKortbilde(true);
    try {
      const bilde = await lagKortbilde(
        buildFullUrl(selectedForCard.id),
        { tittel: kortTittel || displayName(selectedForCard.id), undertekst: kortUndertekst, smatekst: kortSmatekst },
        qrValg.farge
      );
      lastNed(bilde, filnavn(selectedForCard.id, 'kort', 'png'));
    } catch (err) {
      showToast('Kunne ikke lage bildet av kortet');
    } finally {
      setLagerKortbilde(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const buildFullUrl = (id: string) => {
    if (config.customDomain && config.customDomain.trim() !== '') {
      let clean = config.customDomain.trim().replace(/\/$/, '');
      if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
        clean = 'https://' + clean;
      }
      return `${clean}/r.html?id=${encodeURIComponent(id)}`;
    }
    if (typeof window !== 'undefined') {
      const pathname = window.location.pathname || '/';
      const dir = pathname.substring(0, pathname.lastIndexOf('/') + 1);
      return `${window.location.origin}${dir}r.html?id=${encodeURIComponent(id)}`;
    }
    return `https://dittdomene.no/r.html?id=${encodeURIComponent(id)}`;
  };

  const handleSaveRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    let slug = slugInput.trim().toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_]/g, '');

    let url = urlInput.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    if (!slug) {
      showToast('Kunde-ID / slug kan ikke være tom');
      return;
    }

    // 1. Lagre på felles server API (umiddelbart tilgjengelig for alle telefoner)
    try {
      await fetch('/api/redirects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: slug, google_url: url, clicks: 0 })
      });
    } catch (apiErr) {
      console.warn('Kunne ikke lagre til server:', apiErr);
    }

    // 2. Hvis Supabase er tilkoblet, lagre der også
    const client = getSupabaseClient();
    if (client) {
      try {
        await client
          .from('redirects')
          .upsert({ id: slug, google_url: url }, { onConflict: 'id' });
      } catch (err: any) {}
    }

    // 3. Oppdater lokal state og cache
    const existingIdx = redirects.findIndex(r => r.id === slug);
    let updated: RedirectItem[];

    if (existingIdx >= 0) {
      updated = [...redirects];
      updated[existingIdx] = {
        ...updated[existingIdx],
        google_url: url
      };
      showToast(`Ny adresse lagret for ${slug}`);
    } else {
      const newItem: RedirectItem = {
        id: slug,
        google_url: url,
        clicks: 0,
        created_at: new Date().toISOString()
      };
      updated = [newItem, ...redirects];
      showToast(`La til ${slug}`);
      setSelectedForCard(newItem);
    }

    setRedirects(updated);
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(updated));
    } catch (e) {}

    setSlugInput('');
    setUrlInput('');
    await loadLiveRedirects();
  };

  const handleDelete = async (id: string) => {
    if (confirm(`Slette ${id}? Brikker med denne lenken slutter å virke.`)) {
      // 1. Slett fra felles server
      try {
        await fetch(`/api/redirects/${encodeURIComponent(id)}`, {
          method: 'DELETE'
        });
      } catch (e) {}

      // 2. Slett fra Supabase hvis tilkoblet
      const client = getSupabaseClient();
      if (client) {
        try {
          await client.from('redirects').delete().eq('id', id);
        } catch (err: any) {}
      }

      // 3. Oppdater lokal state
      const updated = redirects.filter(r => r.id !== id);
      setRedirects(updated);
      try {
        localStorage.setItem('mock_redirects', JSON.stringify(updated));
      } catch (e) {}
      if (selectedForCard?.id === id) {
        setSelectedForCard(updated[0] || null);
      }
      showToast(`Slettet ${id}`);
      await loadLiveRedirects();
      return true;
    }
    return false;
  };

  // Setter trykktallet for ett kort tilbake til 0.
  const handleResetClicks = async (item: RedirectItem) => {
    const antall = item.clicks || 0;
    if (!confirm(`Nullstille trykk for ${item.id}? ${antall} trykk og trykkhistorikken blir slettet, og det kan ikke angres.`)) return;

    const client = getSupabaseClient();
    if (client) {
      try {
        // Nullstiller både totalen og trykk per dag
        const { error } = await client.rpc('nullstill_trykk', { p_card_id: item.id });
        if (error) {
          showToast('Kunne ikke nullstille. Er du logget inn som admin?');
          return;
        }
        setDagRader(prev => prev ? prev.filter(r => r.card_id !== item.id) : prev);
      } catch (err) {
        showToast('Kunne ikke nullstille. Sjekk nettet og prøv igjen.');
        return;
      }
    }

    const updated = redirects.map(r => r.id === item.id ? { ...r, clicks: 0 } : r);
    setRedirects(updated);
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(updated));
    } catch (e) {}
    if (selectedForCard?.id === item.id) setSelectedForCard({ ...selectedForCard, clicks: 0 });
    if (editingItem?.id === item.id) setEditingItem({ ...editingItem, clicks: 0 });
    showToast(`Nullstilte trykk for ${item.id}`);
  };

  const openEditModal = (item: RedirectItem) => {
    setEditingItem(item);
    setEditSlugInput(item.id);
    setEditUrlInput(item.google_url);
  };

  const closeEditModal = () => {
    setEditingItem(null);
    setEditSlugInput('');
    setEditUrlInput('');
    setIsSavingEdit(false);
  };

  const handleUpdateRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    let newSlug = editSlugInput.trim().toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_]/g, '');

    if (!newSlug) {
      showToast('Kort-ID / slug kan ikke være tom');
      return;
    }

    let newUrl = editUrlInput.trim();
    if (!newUrl.startsWith('http://') && !newUrl.startsWith('https://')) {
      newUrl = 'https://' + newUrl;
    }

    if (!newUrl) {
      showToast('Destinasjons-URL kan ikke være tom');
      return;
    }

    const isIdChanged = newSlug !== editingItem.id;
    if (isIdChanged && redirects.some(r => r.id.toLowerCase() === newSlug.toLowerCase())) {
      showToast(`Kort-ID "${newSlug}" finnes allerede. Velg en annen.`);
      return;
    }

    setIsSavingEdit(true);

    // 1. Oppdater på felles server API (tilgjengelig for alle telefoner)
    try {
      await fetch(`/api/redirects/${encodeURIComponent(editingItem.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newId: newSlug, google_url: newUrl })
      });
    } catch (apiErr) {
      console.warn('Feil ved server-oppdatering:', apiErr);
    }

    // 2. Oppdater i Supabase dersom tilkoblet
    const client = getSupabaseClient();
    if (client) {
      try {
        if (isIdChanged) {
          const { error: updateErr } = await client
            .from('redirects')
            .update({ id: newSlug, google_url: newUrl })
            .eq('id', editingItem.id);

          if (updateErr) {
            await client
              .from('redirects')
              .insert({
                id: newSlug,
                google_url: newUrl,
                clicks: editingItem.clicks || 0,
                created_at: editingItem.created_at || new Date().toISOString()
              });
            await client.from('redirects').delete().eq('id', editingItem.id);
          }
        } else {
          await client
            .from('redirects')
            .update({ google_url: newUrl })
            .eq('id', editingItem.id);
        }
      } catch (err: any) {}
    }

    // 3. Oppdater lokal state
    const updated = redirects.map(r => {
      if (r.id === editingItem.id) {
        return { ...r, id: newSlug, google_url: newUrl };
      }
      return r;
    });

    setRedirects(updated);
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(updated));
    } catch (e) {}

    if (selectedForCard?.id === editingItem.id) {
      setSelectedForCard({ ...selectedForCard, id: newSlug, google_url: newUrl });
    }

    showToast(isIdChanged
      ? `Oppdaterte Kort-ID til "${newSlug}" og destinasjons-URL for alle!`
      : `Oppdaterte destinasjon for "${editingItem.id}" for alle!`);

    setIsSavingEdit(false);
    closeEditModal();
    await loadLiveRedirects();
  };

  // ---------- Kunder ----------
  const kundeLenke = (k: Kunde) => buildFullUrl('x').replace(/r\.html\?id=x$/, '') + 'kunde.html#' + k.token;
  const kundeNavn = (id?: string | null) => (id && kunder?.find(k => k.id === id)?.navn) || '';

  const handleNyKunde = async (e: React.FormEvent) => {
    e.preventDefault();
    const navn = nyKundeNavn.trim();
    const client = getSupabaseClient();
    if (!navn || !client) return;
    const { data, error } = await client.from('kunder').insert({ navn }).select('id, navn, token, created_at').single();
    if (error || !data) { showToast('Kunne ikke lage kunden. Er du logget inn som admin?'); return; }
    setKunder(prev => [...(prev || []), data as Kunde].sort((a, b) => a.navn.localeCompare(b.navn, 'no')));
    setNyKundeNavn('');
    setVelgKortFor((data as Kunde).id);
    showToast(`La til ${navn}. Velg kortene som hører til.`);
  };

  const handleKortKunde = async (cardId: string, kundeId: string | null) => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data, error } = await client.from('redirects').update({ kunde_id: kundeId }).eq('id', cardId).select('id');
    if (error || !data || data.length === 0) { showToast('Kunne ikke lagre. Er du logget inn som admin?'); return; }
    setRedirects(prev => prev.map(r => r.id === cardId ? { ...r, kunde_id: kundeId } : r));
  };

  const handleEndreKundeNavn = async (k: Kunde) => {
    const navn = (prompt('Nytt navn på kunden', k.navn) || '').trim();
    const client = getSupabaseClient();
    if (!navn || navn === k.navn || !client) return;
    const { error } = await client.from('kunder').update({ navn }).eq('id', k.id);
    if (error) { showToast('Kunne ikke endre navnet.'); return; }
    setKunder(prev => (prev || []).map(x => x.id === k.id ? { ...x, navn } : x).sort((a, b) => a.navn.localeCompare(b.navn, 'no')));
    showToast('Navnet er endret');
  };

  const handleNyKundeLenke = async (k: Kunde) => {
    if (!confirm(`Lage ny lenke for ${k.navn}? Den gamle lenken slutter å virke med en gang.`)) return;
    const client = getSupabaseClient();
    if (!client) return;
    const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8);
    const { error } = await client.from('kunder').update({ token }).eq('id', k.id);
    if (error) { showToast('Kunne ikke lage ny lenke.'); return; }
    setKunder(prev => (prev || []).map(x => x.id === k.id ? { ...x, token } : x));
    showToast('Ny lenke laget. Husk å sende den til kunden.');
  };

  const handleSlettKunde = async (k: Kunde) => {
    if (!confirm(`Slette kunden ${k.navn}? Kortene virker som før, men kundelenken slutter å virke.`)) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.from('kunder').delete().eq('id', k.id);
    if (error) { showToast('Kunne ikke slette kunden.'); return; }
    setKunder(prev => (prev || []).filter(x => x.id !== k.id));
    setRedirects(prev => prev.map(r => r.kunde_id === k.id ? { ...r, kunde_id: null } : r));
    showToast(`Slettet ${k.navn}`);
  };

  const handleKopierKundeLenke = (k: Kunde) => {
    navigator.clipboard.writeText(kundeLenke(k)).then(() => {
      setIsCopiedId('kunde:' + k.id);
      showToast(`Kopierte lenken til ${k.navn}`);
      setTimeout(() => setIsCopiedId(null), 2000);
    });
  };

  const handleCopyLink = (id: string) => {
    const url = buildFullUrl(id);
    navigator.clipboard.writeText(url).then(() => {
      setIsCopiedId(id);
      showToast(`Kopierte ${url}`);
      setTimeout(() => setIsCopiedId(null), 2000);
    });
  };

  const handleTestRedirect = (e: React.MouseEvent, item: RedirectItem) => {
    // 1. Synkroniser config og oppdaterte redirects til localStorage slik at r.html umiddelbart har nyeste data
    try {
      if (config.url && config.key) {
        localStorage.setItem('supabase_config', JSON.stringify({ url: config.url, key: config.key }));
      }
      localStorage.setItem('mock_redirects', JSON.stringify(redirects));
    } catch (err) {}

    // 2. Optimistisk oppdatering av klikkteller i tabellen
    const updated = redirects.map(r => r.id === item.id ? { ...r, clicks: (r.clicks || 0) + 1 } : r);
    setRedirects(updated);
    if (selectedForCard?.id === item.id) {
      setSelectedForCard(prev => prev ? { ...prev, clicks: prev.clicks + 1 } : null);
    }
    try {
      localStorage.setItem('mock_redirects', JSON.stringify(updated));
    } catch (err) {}

    showToast(`Testet ${item.id}`);

    // 3. Last ferske data fra Supabase etter at r.html har fullført omdirigeringen
    setTimeout(() => {
      loadLiveRedirects();
    }, 1500);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (config.url && config.key) {
      localStorage.setItem('supabase_config', JSON.stringify({ url: config.url, key: config.key }));
      setIsConnectedToSupabase(true);
    } else {
      localStorage.removeItem('supabase_config');
      setIsConnectedToSupabase(false);
    }
    if (config.customDomain) {
      localStorage.setItem('custom_domain', config.customDomain);
    } else {
      localStorage.removeItem('custom_domain');
    }
    setIsSettingsOpen(false);
    showToast('Innstillinger lagret');
    loadLiveRedirects();
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setPasswordError(true);
      return;
    }
    setIsLoggingIn(true);
    const { error } = await client.auth.signInWithPassword({
      email: enteredEmail.trim(),
      password: enteredPassword
    });
    setIsLoggingIn(false);

    if (!error) {
      setIsUnlocked(true);
      setPasswordError(false);
      setEnteredPassword('');
      showToast('Logget inn');
      loadLiveRedirects();
    } else {
      setPasswordError(true);
      setTimeout(() => setPasswordError(false), 2500);
    }
  };

  const handleLock = async () => {
    const client = getSupabaseClient();
    try {
      await client?.auth.signOut();
    } catch (e) {}
    setIsUnlocked(false);
    showToast('Logget ut');
  };

  const simulateNfcTap = async () => {
    if (!selectedForCard) return;
    setIsSimulatingNfc(true);

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.rpc('increment_click', { card_id: selectedForCard.id });
      } catch (e) {
        console.error('Kunne ikke oppdatere klikk i Supabase:', e);
      }
    }

    setTimeout(() => {
      // Inkrementer klikk
      const updated = redirects.map(item => {
        if (item.id === selectedForCard.id) {
          return { ...item, clicks: item.clicks + 1 };
        }
        return item;
      });
      setRedirects(updated);
      setSelectedForCard({ ...selectedForCard, clicks: selectedForCard.clicks + 1 });
      try {
        localStorage.setItem('mock_redirects', JSON.stringify(updated));
      } catch (e) {}
      setIsSimulatingNfc(false);
      showToast(`Testtrykk registrert for ${selectedForCard.id}`);
      window.open(selectedForCard.google_url, '_blank');
      loadLiveRedirects();
    }, 700);
  };

  // Trykk over tid
  const idag = osloDag();
  const harStatistikk = dagRader !== null;
  const siste30PerKort = perKort(dagRader || [], 30, idag);
  const siste30 = (id: string) => siste30PerKort.get(id) || 0;
  const alleSerie30 = dagSerie(dagRader || [], 30, idag);
  const totalt30 = sum(alleSerie30);
  // Første 30 dager etter at loggen startet: si fra at eldre trykk bare finnes i totalen
  const loggErNy = dagerMellom(LOGG_START, idag) < 30;

  const filteredRedirects = redirects
    .filter(item => {
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      return item.id.toLowerCase().includes(term) || item.google_url.toLowerCase().includes(term);
    })
    .sort((a, b) => {
      if (sortBy === 'clicks') {
        return (b.clicks || 0) - (a.clicks || 0);
      }
      if (sortBy === 'siste30') {
        return siste30(b.id) - siste30(a.id) || (b.clicks || 0) - (a.clicks || 0);
      }
      if (sortBy === 'name') {
        return a.id.localeCompare(b.id);
      }
      if (a.created_at && b.created_at) {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      return a.id.localeCompare(b.id);
    });

  const totalClicks = redirects.reduce((sum, item) => sum + (item.clicks || 0), 0);
  const mostPopular = [...redirects].sort((a, b) => b.clicks - a.clicks)[0];

  const displayName = (id: string) => {
    const words = id.replace(/[-_]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '');
  const maxClicks = Math.max(1, ...redirects.map(r => r.clicks || 0));
  const share = (c: number) => `${Math.max(2, Math.round(((c || 0) / maxClicks) * 100))}%`;

  const btn = 'inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors min-h-11 sm:min-h-9 px-3 cursor-pointer disabled:opacity-50 disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
  const btnPrimary = `${btn} bg-ink text-surface hover:bg-ink/85`;
  const btnSecondary = `${btn} border border-line bg-surface text-ink hover:bg-hover`;
  const btnGhost = `${btn} text-muted hover:text-ink hover:bg-hover`;
  const btnDanger = `${btn} text-danger hover:bg-danger/10`;
  const inputCls = 'w-full rounded-md border border-line bg-surface px-3 py-2 text-base sm:text-sm text-ink placeholder:text-subtle focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 min-h-11 sm:min-h-10';
  const labelCls = 'block text-sm font-medium text-ink mb-1.5';

  const toast = toastMessage && (
    <div role="status" className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 sm:max-w-sm rounded-md bg-ink text-surface px-4 py-3 text-sm shadow-lg flex items-start gap-2">
      <Check className="w-4 h-4 mt-0.5 shrink-0" />
      <span className="break-words min-w-0">{toastMessage}</span>
    </div>
  );

  const urlPresets = (set: (v: string) => void) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0 text-sm">
      <span className="text-subtle">Fyll inn:</span>
      {FYLL_INN.map(f => (
        <button key={f.navn} type="button" onClick={() => set(f.url)} className="py-1.5 text-accent hover:underline cursor-pointer">
          {f.navn}
        </button>
      ))}
    </div>
  );

  // 1. Videresending for besøkende (?id=... eller ?slug=...)
  if (redirectParamId) {
    return (
      <div className="min-h-screen bg-page text-ink flex items-center justify-center p-6">
        <div className="w-full max-w-xs text-center" aria-live="polite">
          {redirectStatus === 'loading' && (
            <>
              <div className="w-8 h-8 border-2 border-line border-t-ink rounded-full animate-spin mx-auto motion-reduce:animate-none" />
              <p className="mt-4 text-muted">Sender deg videre …</p>
            </>
          )}

          {redirectStatus === 'success' && (
            <>
              <h1 className="text-xl font-semibold">Siden åpnes nå</h1>
              <p className="mt-2 text-muted">Åpnet den seg ikke? Trykk på knappen.</p>
              <a href={redirectTargetUrl} className={`${btnPrimary} w-full mt-6 min-h-12`}>
                Åpne siden
              </a>
              <button
                type="button"
                onClick={() => {
                  try { window.close(); } catch (e) {}
                  if (window.history.length > 1) {
                    try { window.history.back(); } catch (e) {}
                  }
                }}
                className={`${btnGhost} w-full mt-2 min-h-12`}
              >
                Lukk fanen
              </button>
            </>
          )}

          {redirectStatus === 'not_found' && (
            <>
              <h1 className="text-xl font-semibold">Dette kortet er ikke i bruk</h1>
              <p className="mt-2 text-muted">Si gjerne fra til de ansatte.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-page text-ink flex flex-col">
        {toast}
        <main className="flex-1 grid lg:grid-cols-2">
          <div className="flex items-center justify-center p-5 sm:p-10">
          <div className="w-full max-w-sm">
            <p className="flex items-center gap-2 text-sm font-semibold"><Mark className="w-5 h-5 text-accent" />ReviewRedirect</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Logg inn</h1>
            <p className="mt-2 text-muted">Bruk admin-kontoen din for å styre kortene.</p>

            <form onSubmit={handleUnlock} className="mt-8 space-y-5">
              <div>
                <label htmlFor="login-email" className={labelCls}>E-post</label>
                <input
                  id="login-email"
                  type="email"
                  value={enteredEmail}
                  onChange={(e) => {
                    setEnteredEmail(e.target.value);
                    setPasswordError(false);
                  }}
                  autoFocus
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="login-password" className={labelCls}>Passord</label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={enteredPassword}
                    onChange={(e) => {
                      setEnteredPassword(e.target.value);
                      setPasswordError(false);
                    }}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    aria-invalid={passwordError}
                    className={`${inputCls} pr-12 ${passwordError ? 'border-danger' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-0 top-0 h-full w-11 flex items-center justify-center text-subtle hover:text-ink cursor-pointer"
                    aria-label={showPassword ? 'Skjul passord' : 'Vis passord'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordError && (
                  <p className="text-sm text-danger mt-2" role="alert">Feil e-post eller passord.</p>
                )}
              </div>

              <button type="submit" disabled={isLoggingIn} className={`${btnPrimary} w-full min-h-11`}>
                {isLoggingIn ? 'Logger inn …' : 'Logg inn'}
              </button>
            </form>

            <p className="mt-8 text-sm text-subtle">
              Kortene på bordene virker uten innlogging.
            </p>
          </div>
          </div>
          <div className="hidden lg:flex items-center justify-center bg-surface border-l border-line p-16 overflow-hidden">
            <div className="w-full max-w-md -rotate-3">
              <CardFace name="Din bedrift" qr={loginQr} />
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page text-ink pb-16">
      {toast}

      <header className="bg-surface border-b border-line sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-6 min-w-0">
            <span className="flex items-center gap-2 font-semibold tracking-tight whitespace-nowrap"><Mark className="w-5 h-5 text-accent" /><span className="hidden sm:inline">ReviewRedirect</span></span>
            <nav className="flex items-center gap-1 h-14" aria-label="Hovedmeny">
              {([
                ['dashboard', 'Kort'],
                ['nfc', 'QR og trykk'],
                ['kunder', 'Kunder'],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className={`h-14 px-2 sm:px-3 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors cursor-pointer ${
                    activeTab === tab ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {tab === 'nfc' ? (<><span className="sm:hidden">QR</span><span className="hidden sm:inline">{label}</span></>) : label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => setIsSettingsOpen(true)} className={`${btnGhost} w-11 sm:w-9 px-0`} aria-label="Innstillinger" title="Innstillinger">
              <Settings className="w-4 h-4" />
            </button>
            <button onClick={handleLock} className={btnGhost} title="Logg ut">
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logg ut</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10">

        {activeTab === 'dashboard' && (
          <div className="space-y-10">
            <section>
              <h1 className="text-2xl font-semibold tracking-tight">Kort</h1>
              <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
                <div>
                  <dt className="text-sm text-muted">Kort i bruk</dt>
                  <dd className="text-3xl font-semibold tabular-nums tracking-tight">{redirects.length}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">Trykk totalt</dt>
                  <dd className="text-3xl font-semibold tabular-nums tracking-tight">{totalClicks}</dd>
                </div>
                {harStatistikk && (
                  <div>
                    <dt className="text-sm text-muted">Siste 30 dager</dt>
                    <dd className="text-3xl font-semibold tabular-nums tracking-tight">{totalt30}</dd>
                  </div>
                )}
                {mostPopular && (
                  <div className="min-w-0">
                    <dt className="text-sm text-muted">Mest brukt</dt>
                    <dd className="text-3xl font-semibold tracking-tight truncate">
                      {displayName(mostPopular.id)} <span className="text-muted font-normal tabular-nums">{mostPopular.clicks}</span>
                    </dd>
                  </div>
                )}
              </dl>

              {harStatistikk && (
                <div className="mt-8 max-w-3xl">
                  <h2 className="text-sm font-medium text-muted">Trykk per dag, alle kort, siste 30 dager</h2>
                  <div className="mt-6">
                    <TrykkGraf serie={alleSerie30} beskrivelse="Trykk per dag, alle kort, siste 30 dager" />
                  </div>
                  {loggErNy && (
                    <p className="mt-3 text-sm text-subtle">
                      Trykk per dag telles fra {langDato(LOGG_START)}. Eldre trykk finnes bare i totalen.
                    </p>
                  )}
                </div>
              )}
            </section>

            <section aria-labelledby="new-card-heading" className="border-t border-line pt-8">
              <h2 id="new-card-heading" className="text-lg font-semibold">Nytt kort</h2>
              <p className="mt-1 text-muted max-w-2xl">
                Kort-ID-en blir en del av lenken på brikken. Bruk små bokstaver og bindestrek, for eksempel <span className="font-mono text-ink">kafe-hansen-1</span>.
              </p>

              <form onSubmit={handleSaveRedirect} className="mt-5 grid grid-cols-1 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] gap-4 items-end">
                <div>
                  <label htmlFor="form-slug" className={labelCls}>Kort-ID</label>
                  <input
                    id="form-slug"
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="form-url" className={labelCls}>Sender til</label>
                  <input
                    id="form-url"
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://search.google.com/local/writereview?placeid=…"
                    required
                    className={inputCls}
                  />
                </div>
                <button type="submit" className={`${btnPrimary} min-h-11 sm:min-h-10`}>
                  <Plus className="w-4 h-4" />
                  Legg til kort
                </button>

                <div className="md:col-span-3">{urlPresets(setUrlInput)}</div>

                <a
                  href={PLACE_ID_FINDER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="md:col-span-3 group flex items-start gap-3 rounded-lg border border-line bg-surface p-4 hover:border-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <MapPin className="w-5 h-5 mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-medium">
                      Finn Place ID
                      <ExternalLink className="w-3.5 h-3.5 text-subtle group-hover:text-accent" aria-hidden="true" />
                    </span>
                    <span className="block mt-0.5 text-sm text-muted">
                      Søk opp bedriften i Googles Place ID Finder, kopier ID-en og lim den inn etter <span className="font-mono text-ink">placeid=</span> i «Sender til».
                    </span>
                  </span>
                </a>

                {slugInput.trim() && redirects.some(r => r.id.toLowerCase() === slugInput.trim().toLowerCase()) && (
                  <p className="md:col-span-3 text-sm text-ink border-l-2 border-warn pl-3">
                    <span className="font-mono">{slugInput.trim()}</span> finnes fra før. Lagrer du, får det kortet ny adresse.
                  </p>
                )}
              </form>
            </section>

            <section aria-labelledby="list-heading" className="border-t border-line pt-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <h2 id="list-heading" className="text-lg font-semibold">
                  Alle kort <span className="text-muted font-normal tabular-nums">{filteredRedirects.length}</span>
                </h2>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 text-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Søk"
                      aria-label="Søk i kort"
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e: any) => setSortBy(e.target.value)}
                    aria-label="Sorter"
                    className="shrink-0 rounded-md border border-line bg-surface px-3 py-2 text-base sm:text-sm text-ink focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 min-h-11 sm:min-h-10 cursor-pointer"
                  >
                    <option value="recent">Nyeste</option>
                    <option value="clicks">Flest trykk</option>
                    {harStatistikk && <option value="siste30">Flest siste 30 dager</option>}
                    <option value="name">A–Å</option>
                  </select>
                </div>
              </div>

              {filteredRedirects.length === 0 ? (
                <p className="mt-6 py-10 text-center text-muted border border-dashed border-line rounded-lg">
                  {searchTerm ? `Ingen kort passer «${searchTerm}».` : 'Ingen kort ennå. Legg til det første over.'}
                </p>
              ) : (
                <>
                  {/* Mobil: liste */}
                  <ul className="mt-5 md:hidden divide-y divide-line border-y border-line">
                    {filteredRedirects.map((item) => (
                      <li key={item.id} className="py-4">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block font-medium truncate">{displayName(item.id)}</span>
                            <span className="block font-mono text-xs text-subtle truncate">
                              {item.id}{kundeNavn(item.kunde_id) && <span className="font-sans"> · {kundeNavn(item.kunde_id)}</span>}
                            </span>
                          </span>
                          <span className="text-sm text-muted tabular-nums shrink-0 text-right">
                            {item.clicks || 0} trykk
                            {harStatistikk && <span className="block text-xs text-subtle">{siste30(item.id)} siste 30 d</span>}
                          </span>
                        </div>
                        <div className="mt-2 h-1 rounded-full bg-line overflow-hidden" aria-hidden="true">
                          <div className="h-full rounded-full bg-accent" style={{ width: share(item.clicks) }} />
                        </div>
                        <a href={item.google_url} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-muted truncate hover:text-ink hover:underline">
                          {shortUrl(item.google_url)}
                        </a>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button onClick={() => openEditModal(item)} className={btnSecondary}>
                            <Pencil className="w-4 h-4" /> Endre
                          </button>
                          <button onClick={() => handleCopyLink(item.id)} className={btnSecondary}>
                            {isCopiedId === item.id ? <Check className="w-4 h-4 text-ok" /> : <Copy className="w-4 h-4" />}
                            {isCopiedId === item.id ? 'Kopiert' : 'Kopier lenke'}
                          </button>
                          <button onClick={() => { setSelectedForCard(item); setActiveTab('nfc'); }} className={btnSecondary}>
                            <QrIcon className="w-4 h-4" /> QR
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* PC: tabell */}
                  <div className="mt-5 hidden md:block bg-surface border border-line rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-line text-left text-muted">
                          <th scope="col" className="py-2.5 px-4 font-medium">Kort-ID</th>
                          <th scope="col" className="py-2.5 px-4 font-medium">Sender til</th>
                          {harStatistikk && <th scope="col" className="py-2.5 px-4 font-medium text-right whitespace-nowrap">30 dager</th>}
                          <th scope="col" className="py-2.5 px-4 font-medium text-right">Trykk</th>
                          <th scope="col" className="py-2.5 px-4"><span className="sr-only">Handlinger</span></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {filteredRedirects.map((item) => (
                          <tr key={item.id} className="hover:bg-hover/60">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="block font-medium">{displayName(item.id)}</span>
                              <span className="block font-mono text-xs text-subtle">
                                {item.id}{kundeNavn(item.kunde_id) && <span className="font-sans"> · {kundeNavn(item.kunde_id)}</span>}
                              </span>
                            </td>
                            <td className="py-3 px-4 max-w-0 w-full">
                              <a href={item.google_url} target="_blank" rel="noreferrer" className="block truncate text-muted hover:text-ink hover:underline" title={item.google_url}>
                                {shortUrl(item.google_url)}
                              </a>
                            </td>
                            {harStatistikk && (
                              <td className="py-3 px-4 text-right tabular-nums text-muted">{siste30(item.id)}</td>
                            )}
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-3">
                                <div className="w-20 h-1 rounded-full bg-line overflow-hidden" aria-hidden="true">
                                  <div className="h-full rounded-full bg-accent" style={{ width: share(item.clicks) }} />
                                </div>
                                <span className="w-8 text-right tabular-nums">{item.clicks || 0}</span>
                              </div>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-right">
                              <button onClick={() => openEditModal(item)} className={btnGhost}>Endre</button>
                              <button onClick={() => handleCopyLink(item.id)} className={btnGhost}>
                                {isCopiedId === item.id ? 'Kopiert' : 'Kopier lenke'}
                              </button>
                              <button onClick={() => { setSelectedForCard(item); setActiveTab('nfc'); }} className={btnGhost}>QR</button>
                              <a href={buildFullUrl(item.id)} onClick={(e) => handleTestRedirect(e, item)} target="_blank" rel="noreferrer" className={btnGhost}>Test</a>
                              <button onClick={() => handleDelete(item.id)} className={`${btnDanger} w-9 px-0`} aria-label={`Slett ${item.id}`} title="Slett">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {activeTab === 'kunder' && (
          <div className="space-y-10">
            <section>
              <h1 className="text-2xl font-semibold tracking-tight">Kunder</h1>
              <p className="mt-2 text-muted max-w-2xl">
                Samle kortene til en bedrift og send dem en lenke der de ser hvor mye kortene brukes.
                Kundelenken viser bare trykk, ikke hvor kortene sender gjestene.
              </p>
            </section>

            {kunder === null ? (
              <p className="text-muted border-l-2 border-warn pl-3 max-w-2xl">
                Fant ikke kundelisten. Logg inn på nytt, eller kjør <span className="font-mono text-ink">supabase/statistikk.sql</span> i Supabase.
              </p>
            ) : (
              <>
                <section aria-labelledby="ny-kunde-heading" className="border-t border-line pt-8">
                  <h2 id="ny-kunde-heading" className="text-lg font-semibold">Ny kunde</h2>
                  <form onSubmit={handleNyKunde} className="mt-4 flex flex-col sm:flex-row gap-3 max-w-xl">
                    <div className="flex-1">
                      <label htmlFor="ny-kunde" className="sr-only">Navn på bedriften</label>
                      <input
                        id="ny-kunde"
                        value={nyKundeNavn}
                        onChange={(e) => setNyKundeNavn(e.target.value)}
                        placeholder="Navn på bedriften, f.eks. Heim Hamar"
                        className={inputCls}
                        required
                      />
                    </div>
                    <button type="submit" className={btnPrimary}><Plus className="w-4 h-4" /> Legg til</button>
                  </form>
                </section>

                <section aria-labelledby="kunder-heading" className="border-t border-line pt-8">
                  <h2 id="kunder-heading" className="text-lg font-semibold">
                    Alle kunder <span className="text-muted font-normal tabular-nums">{kunder.length}</span>
                  </h2>
                  {(() => {
                    const utenKunde = redirects.filter(r => !r.kunde_id).length;
                    return utenKunde > 0 && kunder.length > 0 ? (
                      <p className="mt-1 text-sm text-subtle">{utenKunde} av {redirects.length} kort har ingen kunde.</p>
                    ) : null;
                  })()}

                  {kunder.length === 0 ? (
                    <p className="mt-6 py-10 text-center text-muted border border-dashed border-line rounded-lg">
                      Ingen kunder ennå. Legg til den første over.
                    </p>
                  ) : (
                    <ul className="mt-5 divide-y divide-line border-y border-line">
                      {kunder.map((k) => {
                        const kort = redirects.filter(r => r.kunde_id === k.id);
                        const trykk30 = kort.reduce((sum, r) => sum + siste30(r.id), 0);
                        const apen = velgKortFor === k.id;
                        return (
                          <li key={k.id} className="py-5">
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-medium">{k.navn}</p>
                                <p className="text-sm text-muted tabular-nums">
                                  {kort.length} kort · {trykk30} trykk siste 30 dager
                                </p>
                                {kort.length > 0 && !apen && (
                                  <p className="mt-1 font-mono text-xs text-subtle break-words">{kort.map(r => r.id).join(', ')}</p>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2 md:justify-end shrink-0">
                                <button onClick={() => handleKopierKundeLenke(k)} className={btnSecondary}>
                                  {isCopiedId === 'kunde:' + k.id ? <Check className="w-4 h-4 text-ok" /> : <Copy className="w-4 h-4" />}
                                  {isCopiedId === 'kunde:' + k.id ? 'Kopiert' : 'Kopier kundelenke'}
                                </button>
                                <a href={kundeLenke(k)} target="_blank" rel="noreferrer" className={btnSecondary}>
                                  <ExternalLink className="w-4 h-4" /> Åpne
                                </a>
                                <button onClick={() => setVelgKortFor(apen ? null : k.id)} aria-expanded={apen} className={btnSecondary}>
                                  {apen ? 'Ferdig' : 'Velg kort'}
                                </button>
                              </div>
                            </div>

                            {apen && (
                              <div className="mt-4 rounded-lg border border-line bg-surface p-4">
                                <fieldset>
                                  <legend className="text-sm font-medium">Kort som hører til {k.navn}</legend>
                                  <div className="mt-3 grid sm:grid-cols-2 gap-x-6">
                                    {redirects.map(r => {
                                      const annen = r.kunde_id && r.kunde_id !== k.id ? kundeNavn(r.kunde_id) : '';
                                      return (
                                        <label key={r.id} className="flex items-start gap-3 py-2 min-h-11 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={r.kunde_id === k.id}
                                            onChange={(e) => handleKortKunde(r.id, e.target.checked ? k.id : null)}
                                            className="mt-1 w-4 h-4 accent-accent cursor-pointer"
                                          />
                                          <span className="min-w-0">
                                            <span className="block text-sm">{displayName(r.id)}</span>
                                            <span className="block font-mono text-xs text-subtle truncate">
                                              {r.id}{annen && <span className="font-sans"> · hører til {annen}</span>}
                                            </span>
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </fieldset>
                                <div className="mt-4 pt-4 border-t border-line flex flex-wrap gap-2">
                                  <button onClick={() => handleEndreKundeNavn(k)} className={btnGhost}>
                                    <Pencil className="w-4 h-4" /> Endre navn
                                  </button>
                                  <button onClick={() => handleNyKundeLenke(k)} className={btnGhost}>
                                    <RefreshCw className="w-4 h-4" /> Ny lenke
                                  </button>
                                  <button onClick={() => handleSlettKunde(k)} className={btnDanger}>
                                    <Trash2 className="w-4 h-4" /> Slett kunde
                                  </button>
                                </div>
                                <p className="mt-2 text-sm text-subtle">
                                  Ny lenke: bruk den hvis lenken er sendt til feil person. Den gamle slutter å virke.
                                </p>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === 'nfc' && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">QR og trykk</h1>
                <p className="mt-1 text-muted max-w-xl">Se hvordan kortet ser ut, last ned QR-koden til trykk, og kopier lenken du skriver til NFC-brikken.</p>
              </div>
              {redirects.length > 0 && (
                <div className="sm:w-64">
                  <label htmlFor="card-select" className={labelCls}>Kort</label>
                  <select
                    id="card-select"
                    value={selectedForCard?.id || ''}
                    onChange={(e) => {
                      const found = redirects.find(r => r.id === e.target.value);
                      if (found) setSelectedForCard(found);
                    }}
                    className={`${inputCls} font-mono cursor-pointer`}
                  >
                    {redirects.map(r => (
                      <option key={r.id} value={r.id}>{r.id}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {selectedForCard ? (
              <div className="mt-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-10 lg:gap-14 items-start">
                {/* Kortet slik det blir trykt (85,6 × 54 mm) */}
                <div className="space-y-8">
                  <div className="flex justify-center lg:justify-start">
                    <CardFace
                      name={kortTittel || displayName(selectedForCard.id)}
                      sub={kortUndertekst}
                      small={kortSmatekst}
                      qr={cardQrDataUrl}
                      className="max-w-[30rem]"
                    />
                  </div>

                  <fieldset className="max-w-[30rem] space-y-4">
                    <legend className="text-sm font-medium text-muted mb-3">Tekst på kortbildet</legend>
                    <div>
                      <label htmlFor="kort-tittel" className={labelCls}>Navn</label>
                      <input id="kort-tittel" type="text" value={kortTittel} maxLength={40} onChange={(e) => setKortTittel(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="kort-under" className={labelCls}>Undertekst</label>
                      <input id="kort-under" type="text" value={kortUndertekst} maxLength={60} onChange={(e) => setKortUndertekst(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="kort-sma" className={labelCls}>Småtekst</label>
                      <input id="kort-sma" type="text" value={kortSmatekst} maxLength={90} onChange={(e) => setKortSmatekst(e.target.value)} className={inputCls} />
                    </div>
                    {(kortUndertekst !== STANDARD_UNDERTEKST || kortSmatekst !== STANDARD_SMATEKST || kortTittel !== displayName(selectedForCard.id)) && (
                      <button
                        type="button"
                        onClick={() => { setKortTittel(displayName(selectedForCard.id)); setKortUndertekst(STANDARD_UNDERTEKST); setKortSmatekst(STANDARD_SMATEKST); }}
                        className={btnGhost}
                      >
                        Tilbakestill teksten
                      </button>
                    )}
                    <p className="text-sm text-subtle">Teksten brukes bare i bildet du laster ned. Kortet og lenken endres ikke.</p>
                  </fieldset>
                </div>

                <div className="space-y-8">
                  <div>
                    <h2 className="text-sm font-medium text-muted">Lenke til NFC-brikken</h2>
                    <p className="mt-1.5 font-mono text-sm break-all">{buildFullUrl(selectedForCard.id)}</p>
                    <button onClick={() => handleCopyLink(selectedForCard.id)} className={`${btnSecondary} mt-3`}>
                      {isCopiedId === selectedForCard.id ? <Check className="w-4 h-4 text-ok" /> : <Copy className="w-4 h-4" />}
                      {isCopiedId === selectedForCard.id ? 'Kopiert' : 'Kopier lenke'}
                    </button>
                  </div>

                  <div>
                    <h2 className="text-sm font-medium text-muted">Sender til</h2>
                    <p className="mt-1.5 text-sm break-all">{selectedForCard.google_url}</p>
                    <button onClick={() => openEditModal(selectedForCard)} className={`${btnSecondary} mt-3`}>
                      <Pencil className="w-4 h-4" /> Endre adresse
                    </button>
                  </div>

                  <div>
                    <h2 className="text-sm font-medium text-muted">Trykk</h2>
                    <p className="mt-1.5 text-2xl font-semibold tabular-nums">{selectedForCard.clicks || 0}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button onClick={simulateNfcTap} disabled={isSimulatingNfc} className={btnSecondary}>
                        <Smartphone className="w-4 h-4" />
                        {isSimulatingNfc ? 'Tester …' : 'Test et trykk'}
                      </button>
                      <button onClick={() => handleResetClicks(selectedForCard)} disabled={!selectedForCard.clicks} className={btnDanger}>
                        <RotateCcw className="w-4 h-4" /> Nullstill
                      </button>
                    </div>
                    <p className="text-sm text-subtle mt-2">Et testtrykk telles med i statistikken.</p>
                  </div>

                  <div className="border-t border-line pt-6 space-y-5">
                    <h2 className="font-semibold">QR-kode</h2>

                    <fieldset>
                      <legend className={labelCls}>Farge</legend>
                      <div className="flex flex-wrap items-center gap-2">
                        {QR_FARGER.map(f => (
                          <button
                            key={f.farge}
                            type="button"
                            onClick={() => setQrValg({ ...qrValg, farge: f.farge })}
                            aria-pressed={qrValg.farge === f.farge}
                            className={`${btn} border ${qrValg.farge === f.farge ? 'border-ink bg-hover text-ink' : 'border-line text-muted hover:bg-hover'}`}
                          >
                            <span className="w-4 h-4 rounded-sm border border-black/10" style={{ background: f.farge }} aria-hidden="true" />
                            {f.navn}
                          </button>
                        ))}
                        <label className={`${btn} border ${QR_FARGER.some(f => f.farge === qrValg.farge) ? 'border-line text-muted hover:bg-hover' : 'border-ink bg-hover text-ink'}`}>
                          <input
                            type="color"
                            value={qrValg.farge}
                            onChange={(e) => setQrValg({ ...qrValg, farge: e.target.value.toLowerCase() })}
                            className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                            aria-label="Velg egen farge"
                          />
                          Egen
                        </label>
                      </div>
                      {forLysFarge(qrValg.farge) && (
                        <p className="mt-2 text-sm text-ink border-l-2 border-warn pl-3">
                          Fargen er lys. Noen telefoner klarer ikke å skanne koden. Velg en mørkere farge.
                        </p>
                      )}
                    </fieldset>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="qr-storrelse" className={labelCls}>Størrelse</label>
                        <select
                          id="qr-storrelse"
                          value={qrValg.storrelse}
                          onChange={(e) => setQrValg({ ...qrValg, storrelse: Number(e.target.value) })}
                          className={`${inputCls} cursor-pointer`}
                        >
                          {QR_STORRELSER.map(n => <option key={n} value={n}>{n} px</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="qr-kant" className={labelCls}>Hvit kant</label>
                        <select
                          id="qr-kant"
                          value={qrValg.kant}
                          onChange={(e) => setQrValg({ ...qrValg, kant: Number(e.target.value) })}
                          className={`${inputCls} cursor-pointer`}
                        >
                          {QR_KANTER.map(k => <option key={k.kant} value={k.kant}>{k.navn}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {cardQrDataUrl && (
                        <a href={cardQrDataUrl} download={filnavn(selectedForCard.id, 'qr', 'png')} className={btnPrimary}>
                          <Download className="w-4 h-4" /> QR som PNG
                        </a>
                      )}
                      <button type="button" onClick={downloadQrSvg} className={btnSecondary}>
                        <Download className="w-4 h-4" /> QR som SVG
                      </button>
                      <button type="button" onClick={downloadCardImage} disabled={lagerKortbilde} className={btnSecondary}>
                        <ImageDown className="w-4 h-4" /> {lagerKortbilde ? 'Lager bilde …' : 'Bilde av kortet'}
                      </button>
                    </div>
                    <p className="text-sm text-subtle">SVG blir skarp i alle størrelser og passer best til trykk. Bildet av kortet er 85,6 × 54 mm i 600 dpi.</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-10 py-10 text-center text-muted border border-dashed border-line rounded-lg">
                Ingen kort ennå. Legg til et kort under «Kort» først.
              </p>
            )}
          </div>
        )}

        {/* Innstillinger */}
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={() => setIsSettingsOpen(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="settings-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-surface text-ink w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-xl sm:rounded-lg shadow-xl"
            >
              <div className="flex items-center justify-between px-5 sm:px-6 h-14 border-b border-line">
                <h2 id="settings-title" className="font-semibold">Innstillinger</h2>
                <button onClick={() => setIsSettingsOpen(false)} className={`${btnGhost} w-11 sm:w-9 px-0`} aria-label="Lukk">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  handleSaveSettings(e);
                  setIsSettingsOpen(false);
                  loadLiveRedirects();
                }}
                className="p-5 sm:p-6 space-y-5"
              >
                <div>
                  <label htmlFor="set-domain" className={labelCls}>Eget domene</label>
                  <input
                    id="set-domain"
                    type="text"
                    value={config.customDomain}
                    onChange={(e) => setConfig({ ...config, customDomain: e.target.value.trim() })}
                    placeholder="mittdomene.no"
                    className={inputCls}
                  />
                  <p className="text-sm text-subtle mt-1.5">Brukes når du kopierer lenker. La stå tomt for å bruke denne siden.</p>
                </div>

                <div>
                  <label htmlFor="set-url" className={labelCls}>Supabase-adresse</label>
                  <input
                    id="set-url"
                    type="text"
                    value={config.url}
                    onChange={(e) => setConfig({ ...config, url: e.target.value.trim() })}
                    required
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label htmlFor="set-key" className={labelCls}>Supabase offentlig nøkkel</label>
                  <input
                    id="set-key"
                    type="password"
                    value={config.key}
                    onChange={(e) => setConfig({ ...config, key: e.target.value.trim() })}
                    required
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div className="border-t border-line pt-5">
                  <h3 className="text-sm font-medium">Last opp lokale kort</h3>
                  <p className="text-sm text-subtle mt-1">
                    Skriver kortene som ligger i denne nettleseren til Supabase. Trykktallene i Supabase blir overskrevet med tallene herfra.
                  </p>
                  <button type="button" onClick={handleSyncLocalToServer} disabled={isSyncing} className={`${btnSecondary} mt-3`}>
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                    {isSyncing ? 'Laster opp …' : 'Last opp'}
                  </button>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setIsSettingsOpen(false)} className={btnGhost}>Avbryt</button>
                  <button type="submit" className={btnPrimary}>Lagre</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Endre kort */}
        {editingItem && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={closeEditModal}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-surface text-ink w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-xl sm:rounded-lg shadow-xl"
            >
              <div className="flex items-center justify-between px-5 sm:px-6 h-14 border-b border-line">
                <h2 id="edit-title" className="font-semibold">Endre <span className="font-mono">{editingItem.id}</span></h2>
                <button onClick={closeEditModal} className={`${btnGhost} w-11 sm:w-9 px-0`} aria-label="Lukk">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateRedirect} className="p-5 sm:p-6 space-y-5">
                <div>
                  <label htmlFor="edit-url" className={labelCls}>Sender til</label>
                  <input
                    id="edit-url"
                    type="url"
                    value={editUrlInput}
                    onChange={(e) => setEditUrlInput(e.target.value)}
                    required
                    autoFocus
                    className={inputCls}
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {urlPresets(setEditUrlInput)}
                    <a href={PLACE_ID_FINDER_URL} target="_blank" rel="noreferrer" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
                      Finn Place ID <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {editUrlInput && (
                      <a
                        href={editUrlInput.startsWith('http') ? editUrlInput : `https://${editUrlInput}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm text-accent hover:underline inline-flex items-center gap-1"
                      >
                        Åpne adressen <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-slug" className={labelCls}>Kort-ID</label>
                  <input
                    id="edit-slug"
                    type="text"
                    value={editSlugInput}
                    onChange={(e) => setEditSlugInput(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    className={`${inputCls} font-mono`}
                  />
                  {editSlugInput.trim().toLowerCase() !== editingItem.id.toLowerCase() ? (
                    <p className="mt-2 text-sm text-ink border-l-2 border-warn pl-3">
                      Brikker som allerede er skrevet med <span className="font-mono">{editingItem.id}</span> slutter å virke hvis du endrer ID-en. Trykktallene blir med over.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-sm text-subtle">Endre bare ID-en hvis kortet ikke er programmert ennå.</p>
                  )}
                </div>

                <div className="border-t border-line pt-4">
                {harStatistikk && (
                  <div className="mb-4">
                    <p className="text-sm text-muted">
                      Siste 30 dager: <span className="font-semibold tabular-nums text-ink">{siste30(editingItem.id)}</span>
                    </p>
                    <div className="mt-5">
                      <TrykkGraf serie={dagSerie(dagRader || [], 30, idag, [editingItem.id])} hoyde={96} beskrivelse={`Trykk per dag for ${editingItem.id}, siste 30 dager`} />
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm">
                    <span className="text-muted">Trykk totalt:</span> <span className="font-semibold tabular-nums">{editingItem.clicks || 0}</span>
                  </p>
                  <button type="button" onClick={() => handleResetClicks(editingItem)} disabled={!editingItem.clicks} className={btnGhost}>
                    <RotateCcw className="w-4 h-4" /> Nullstill trykk
                  </button>
                </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={async () => { if (await handleDelete(editingItem.id)) closeEditModal(); }}
                    className={btnDanger}
                  >
                    <Trash2 className="w-4 h-4" /> Slett
                  </button>
                  <a
                    href={buildFullUrl(editingItem.id)}
                    onClick={(e) => handleTestRedirect(e, editingItem)}
                    target="_blank"
                    rel="noreferrer"
                    className={btnGhost}
                  >
                    Test kortet
                  </a>
                  <span className="flex-1" />
                  <button type="button" onClick={closeEditModal} className={btnGhost}>Avbryt</button>
                  <button type="submit" disabled={isSavingEdit} className={btnPrimary}>
                    {isSavingEdit ? 'Lagrer …' : 'Lagre'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
