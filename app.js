/* Schützenbuch 3 – Web-App für iPhone, iPad und Mac.
   Daten liegen in IndexedDB auf dem Gerät. Abgleich über eine Sync-Datei in iCloud Drive. */
'use strict';
(function () {
  /* ================= Grundlagen ================= */
  const VERSION = '3.30.0';
  const TYPES = ['gun', 'ses', 'ammo', 'comp', 'load', 'brass', 'chr', 'cfg', 'kit', 'grp', 'photo', 'ibc', 'exp', 'tgt', 'tdr', 'tpl'];
  const SYNC_NAME = 'Schuetzenbuch-Sync.json';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => isoDate(new Date());
  const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && isoDate(pd(s)) === s;
  const pd = (s) => { const p = String(s || '').split('-').map(Number); return new Date(p[0] || 1970, (p[1] || 1) - 1, p[2] || 1); };
  const daysSince = (s) => (validDate(s) ? Math.round((pd(today()) - pd(s)) / 864e5) : Infinity);
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + Math.round(n)); return isoDate(d); };
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const fd = (s) => { if (!validDate(s)) return ''; const d = pd(s); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
  const dayMon = (s) => { if (!validDate(s)) return ''; const d = pd(s); return d.getDate() + '. ' + MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + String(d.getFullYear()).slice(2) : ''); };
  const n0 = (v) => Math.round(+v || 0).toLocaleString('de-DE');
  const nfx = (v, d) => (+v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const nd = (v, max) => (v == null || v === '' || !isFinite(+v) ? '' : (+v).toLocaleString('de-DE', { maximumFractionDigits: max == null ? 2 : max }));
  const eur = (v) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 && v !== 0 ? 3 : 2 }));
  const eur0 = (v) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 }));
  const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
  const round = (x, d) => { const k = Math.pow(10, d); return Math.round(x * k) / k; };
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de');
  const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (+b.c || 0) - (+a.c || 0);
  const plural = (n, one, many) => n0(n) + ' ' + (Math.round(n) === 1 ? one : many);
  const GR_TO_G = 0.06479891;
  const MS_TO_FPS = 3.280839895;
  const MRAD_TO_MOA = 3.437746771;
  const IS_TOUCH = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const IS_ANDROID = /Android/i.test(navigator.userAgent);
  /* Beschriftung für den Ablageort der Sync-Datei: Android nutzt Google Drive, Apple-Geräte iCloud Drive. */
  const CLOUD = IS_ANDROID ? 'Google Drive' : /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? 'iCloud Drive' : 'deinem Sync-Ordner';
  const DEVICES = 'deine Geräte';
  const STANDALONE = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

  function parseNum(s, int) {
    let t = String(s == null ? '' : s).trim().replace(/\s/g, '');
    if (t === '') return null;
    if (int) t = t.replace(/[.,](?=\d{3}(?:\D|$))/g, '');
    else if (t.indexOf(',') >= 0 && t.indexOf('.') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(',', '.');
    if (!/^-?\d*\.?\d+$/.test(t) && !/^-?\d+\.?$/.test(t)) return NaN;
    const n = Number(t);
    if (!isFinite(n)) return NaN;
    return int ? (Number.isInteger(n) ? n : NaN) : n;
  }
  const fmtIn = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));

  /* ================= Icons ================= */
  const svgI = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const I = {
    plus: svgI('<path d="M12 5v14M5 12h14"/>'),
    minus: svgI('<path d="M5 12h14"/>'),
    gear: svgI('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 14.6a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1h-.2a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5v-.2a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'),
    chev: '<svg class="chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1.5 1.5 6.5 7l-5 5.5"/></svg>',
    euro: svgI('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5a4 4 0 1 0 0 7M7.5 10.5h6M7.5 13.5h6"/>'),
    trophy: svgI('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4"/>'),
    check: svgI('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    up: svgI('<path d="M7 18.5a4.5 4.5 0 0 1-.7-8.9 6 6 0 0 1 11.6 1.6 3.8 3.8 0 0 1-.4 7.3"/><path d="M12 12.5v8M9 15.5l3-3 3 3"/>'),
    down: svgI('<path d="M7 18.5a4.5 4.5 0 0 1-.7-8.9 6 6 0 0 1 11.6 1.6 3.8 3.8 0 0 1-.4 7.3"/><path d="M12 12.5v8M9 17.5l3 3 3-3"/>'),
    wrench: svgI('<path d="M15.2 3.6a4.6 4.6 0 0 0-5.7 6l-6 6a1.9 1.9 0 0 0 2.7 2.7l6-6a4.6 4.6 0 0 0 6-5.7l-2.6 2.6-2.4-.5-.5-2.4z"/>'),
    timer: svgI('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 2.2M9.5 2.8h5M12 2.8v3.2"/>'),
    box: svgI('<path d="M20.5 7.6 12 3 3.5 7.6v8.8L12 21l8.5-4.6z"/><path d="M3.8 7.8 12 12.3l8.2-4.5M12 12.3V21"/>'),
    bullet: svgI('<path d="M9 21V10.5c0-2.2 1.2-4.6 3-7 1.8 2.4 3 4.8 3 7V21z"/><path d="M7.5 21h9M9 15.5h6"/>'),
    gauge: svgI('<path d="M3.5 17.5a8.5 8.5 0 1 1 17 0"/><path d="M12 17.5l4.2-6M6.5 13.5h.01M12 9h.01M17.5 13.5h.01"/>'),
    stack: svgI('<rect x="4" y="4" width="5" height="16" rx="2"/><rect x="10" y="4" width="5" height="16" rx="2"/><rect x="16" y="4" width="4" height="16" rx="2"/>'),
    warn: svgI('<path d="M12 3.8 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17h.01"/>'),
    doc: svgI('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12.5h6M9 16.5h6"/>'),
    share: svgI('<path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M6 11H5v9.5h14V11h-1"/>'),
    copy: svgI('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
    x: svgI('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
    phone: svgI('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
    cal: svgI('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    trash: svgI('<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>'),
    lock: svgI('<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7M12 14.6v2"/>'),
    clock: svgI('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4M12 7.5V12l3 2"/>'),
    camera: svgI('<path d="M4 8h3.2l1.6-2.5h6.4L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>'),
    image: svgI('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>'),
    target: svgI('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.6"/>'),
    scope: svgI('<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>'),
    light: svgI('<path d="M4 9h9l5-3v12l-5-3H4z"/><path d="M13 9v6"/>'),
    mag: svgI('<path d="M8 3h8l-1.2 18H9.2z"/><path d="M9 7h6"/>'),
    chart: svgI('<path d="M4 20V4M4 20h16"/><path d="M7.5 15l3.5-4 3 2.5 5-6.5"/>'),
    shield: svgI('<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12l2.3 2.3 4.2-4.6"/>'),
    drop: svgI('<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z"/>'),
    sparkle: svgI('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
    swap: svgI('<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>'),
    tune: svgI('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
    battery: svgI('<rect x="3" y="7.5" width="16" height="9" rx="2"/><path d="M21 10.5v3M6.5 10.5v3M9.5 10.5v3"/>'),
    torque: svgI('<path d="M5 19l8.5-8.5"/><circle cx="16.5" cy="7.5" r="3.5"/><path d="M15 2.8A5 5 0 0 1 21.2 9"/>'),
    search: svgI('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    pin: svgI('<path d="M12 21s6.5-6.3 6.5-11.2A6.5 6.5 0 0 0 5.5 9.8C5.5 14.7 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>')
  };

  /* ================= Stammdaten ================= */
  const KINDS = ['Kurzwaffe', 'PCC / SL-Büchse', 'Langwaffe'];
  const KIND_OPTS = [['Kurzwaffe', 'Kurzwaffe'], ['PCC / SL-Büchse', 'PCC / SL'], ['Langwaffe', 'Langwaffe']];
  const DISC = {
    'BDS (Auswahl)': ['Fallscheibe Kurzwaffe', 'Fallscheibe Langwaffe / PCC', 'Mehrdistanz Kurzwaffe', 'Präzision 25 m Kurzwaffe', 'Speed Kurzwaffe', '1500 / PPC', 'Kombi Kurzwaffe', 'Mehrdistanz Selbstladebüchse', 'Ordonnanzgewehr', 'Silhouette', 'Westernschießen', 'Flinte / Wurfscheibe'],
    'IPSC': ['IPSC Handgun Open', 'IPSC Handgun Standard', 'IPSC Handgun Production', 'IPSC Handgun Production Optics', 'IPSC Handgun Classic', 'IPSC Revolver', 'IPSC PCC', 'IPSC Mini Rifle', 'IPSC Rifle', 'IPSC Shotgun', 'IPSC Action Air'],
    'Steel': ['Steel Challenge / Speed Steel'],
    'PRS': ['PRS Centerfire', 'PRS Rimfire', 'NRL22'],
    'Sonstiges': ['Freies Training', 'Einschießen', 'Trockentraining']
  };
  /* Plattformen: typische Verschleißteile als Startwerte (keine Herstellerangaben). */
  const PLATFORMS = [
    { k: 'striker', l: 'Schlagbolzen-Pistole', s: 'Glock, Walther PDP, H&K VP9, Canik, M&P', kind: 'Kurzwaffe', parts: [['Schließfeder', 5000], ['Schlagbolzenfeder', 15000], ['Abzugsfeder', 15000], ['Auszieher', 20000], ['Schlagbolzen', 25000]], groups: ['Griffstück', 'Verschluss', 'Lauf'] },
    { k: 'dasa', l: 'Hahn-Pistole DA/SA', s: 'CZ Shadow 2, Tanfoglio, Beretta 92, Sig P226', kind: 'Kurzwaffe', parts: [['Schließfeder', 3000], ['Schlagfeder (Hahnfeder)', 10000], ['Schlagbolzenfeder', 10000], ['Abzugsfeder', 15000], ['Auszieher', 15000], ['Schlagbolzen', 20000]], groups: ['Griffstück', 'Verschluss', 'Lauf'] },
    { k: 'sa1911', l: '1911 / 2011', s: 'Single Action', kind: 'Kurzwaffe', parts: [['Schließfeder', 3000], ['Schlagbolzenfeder', 3000], ['Schlagfeder (Hahnfeder)', 10000], ['Auszieher prüfen', 10000], ['Schlagbolzen', 20000]], groups: ['Griffstück', 'Verschluss', 'Lauf'] },
    { k: 'revolver', l: 'Revolver', s: 'S&W, Ruger, Korth, Colt', kind: 'Kurzwaffe', parts: [['Hahnfeder', 10000], ['Abzugsfeder', 10000], ['Ausstoßerfeder', 10000], ['Timing prüfen', 5000]], groups: ['Rahmen', 'Trommel', 'Lauf'] },
    { k: 'pcc', l: 'PCC / AR-9', s: 'Masseverschluss, z. B. Schmeisser AR15-9', kind: 'PCC / SL-Büchse', parts: [['Pufferfeder', 5000], ['Puffer prüfen', 5000], ['Auszieher + Feder', 10000], ['Schlagbolzen', 15000]], groups: ['Upper', 'Lower', 'Lauf', 'Verschluss'] },
    { k: 'ar15', l: 'AR-15', s: 'Gasdrucklader, .223 Rem', kind: 'PCC / SL-Büchse', parts: [['Auszieherfeder', 5000], ['Gasringe prüfen', 5000], ['Pufferfeder', 7500], ['Schlagbolzen', 15000], ['Verschlusskopf prüfen', 15000]], groups: ['Upper', 'Lower', 'Lauf', 'Verschluss'] },
    { k: 'bolt', l: 'Repetierbüchse', s: 'PRS, Präzision, Jagd', kind: 'Langwaffe', parts: [['Schlagbolzenfeder', 10000], ['Laufverschleiß prüfen', 2500]], groups: ['System', 'Lauf', 'Schaft / Chassis'] },
    { k: 'shotgun', l: 'Flinte', s: 'Wurfscheibe, Dynamisch', kind: 'Langwaffe', parts: [['Schlagbolzenfedern', 10000], ['Auszieher', 10000]], groups: ['System', 'Lauf'] },
    { k: 'other', l: 'Andere', s: 'Teile selbst anlegen', kind: '', parts: [], groups: ['Lauf'] }
  ];
  const platformOf = (k) => PLATFORMS.find((p) => p.k === k) || null;
  /* Pflegeprofile: Schmieren, Grundreinigung, Laufreinigung (Schuss, Tage). */
  const CARE = {
    std: { l: 'Standard', d: 'Schmieren alle 500 Schuss, Reinigung alle 1.000, Lauf alle 2.000.', items: [['lube', 'Schmieren', 500, 30], ['clean', 'Grundreinigung', 1000, 90], ['bore', 'Laufreinigung', 2000, 180]] },
    often: { l: 'Gründlich', d: 'Für Wettkampfwaffen: 250 / 500 / 1.000 Schuss.', items: [['lube', 'Schmieren', 250, 14], ['clean', 'Grundreinigung', 500, 30], ['bore', 'Laufreinigung', 1000, 90]] },
    robust: { l: 'Robust', d: 'Für unempfindliche Waffen: 1.000 / 2.000 / 4.000 Schuss.', items: [['lube', 'Schmieren', 1000, 60], ['clean', 'Grundreinigung', 2000, 180], ['bore', 'Laufreinigung', 4000, 365]] },
    off: { l: 'Aus', d: 'Keine Pflege-Erinnerungen, nur Verschleißteile.', items: [] }
  };
  const MAL = [['feed', 'Zuführung'], ['eject', 'Auswurf / Klemmer'], ['double', 'Doppelzuführung'], ['fire', 'Zündversager'], ['other', 'Sonstige']];
  const BATS = ['CR2032', 'CR1632', 'CR1620', 'CR2016', 'CR2450', 'CR123A', '2× CR123A', 'AA', 'AAA', '2× AAA', '2L76 / DL1/3N', '18650', 'Akku (USB)', 'Akku (intern/Solar)', 'keine'];
  /* Lampenkatalog: Batterietyp laut Hersteller, bitte am Gerät prüfen. Der Optik-Katalog steht in 05-optics.js. */
  const LIGHTS = [['Streamlight TLR-1 HL', '2× CR123A'], ['Streamlight TLR-7 A', 'CR123A'], ['Streamlight TLR-8', 'CR123A'], ['SureFire X300U', '2× CR123A'], ['SureFire XC1', 'AAA']];
  const KIT_CATS = ['Optik', 'Lampe', 'Baugruppe', 'Magazin'];
  const KIT_ICON = { Optik: 'scope', Lampe: 'light', Baugruppe: 'wrench', Magazin: 'mag' };
  const DEFAULT_CALS = ['9 mm Luger', '.22 lr', '.45 ACP', '.223 Rem'];
  const AR_PRESET = { platform: 'pcc', make: 'Schmeisser', model: 'AR15-9', cal: '9 mm Luger' };

  /* Optik-Katalog. Erzeugt von data/build_catalog.py, bitte nicht von Hand ändern.
     Nur Herstellerangaben (Stand 11.12.2026); leere Felder hat der Hersteller nicht genannt.
     b Hersteller, m Modell, u K/L/KL (Zuordnung nach Bauform), t Typ, bat Batterie, w Gewicht g, wm Gewicht mit Montage g,
     L/B/H mm, fp Footprint, tq [[Nm, Bezug, Detail, Originalangabe]], v Herkunft der Werte (wenn nicht die Herstellerseite selbst),
     s Quelle (Link), st Quelle (Text), x nur Name+Batterie. */
  const OPTICS_ASOF = '11.12.2026';
  const OPTICS_DB = [
  {"i":"aimpoint-3x-c","b":"Aimpoint","m":"3X-C","u":"L","t":"Magnifier","bat":"keine","w":203,"L":103,"B":45,"H":44,"mag":"3×","er":"56 mm","fov":"6°","ip":"0,5 m","s":"aimpoint.com/products/3x-c-magnifier-without-ring"},
  {"i":"aimpoint-3x-p","b":"Aimpoint","m":"3X-P","u":"L","t":"Magnifier","bat":"keine","w":203,"L":103,"B":45,"H":44,"mag":"3×","er":"56 mm","fov":"7°","ip":"25 m","s":"aimpoint.com/products/3x-p-magnifier-without-ring"},
  {"i":"aimpoint-3xmag-1","b":"Aimpoint","m":"3XMag-1","u":"L","t":"Magnifier","bat":"keine","w":230,"wm":348,"dt":"L 113 bis 120 mm · B 56 mm · H 69 mm","fp":"FlipMount 39 mm + TwistMount-Basis (Variante)","mag":"3×","er":"70 mm","fov":"7°","ip":"25 m","s":"aimpoint.com/products/3xmag-1-magnifier-with-flipmount-39-mm-and-twistmount-base"},
  {"i":"aimpoint-6xmag-1","b":"Aimpoint","m":"6XMag-1","u":"L","t":"Magnifier","bat":"keine","w":250,"fp":"TwistMount (Variante)","mag":"6×","er":"70 mm","fov":"3°","ip":"25 m","s":"aimpoint.com/products/6xmag-1-magnifier-with-twistmount"},
  {"i":"aimpoint-9000-sc","b":"Aimpoint","m":"9000 SC","u":"L","t":"Rotpunkt","bat":"2L76 / DL1/3N","w":206,"L":167,"B":53,"H":53,"dot":"2 / 4 MOA","tube":"30 mm","life":"50.000 h (Stufe 7)","ip":"5 m","s":"aimpoint.com/products/9000-sc-2-moa-red-dot-reflex-sight"},
  {"i":"aimpoint-acro-c-2","b":"Aimpoint","m":"Acro C-2","u":"L","t":"Rotpunkt","bat":"CR2032","w":61,"wm":105,"L":47,"B":34,"H":43,"dn":"mit fester 22-mm-Montage","fp":"Acro-Schnittstelle (Variante mit fester Picatinny-Montage)","dot":"3,5 MOA","life":"50.000 h (Stufe 6)","ip":"5 m","tq":[[3.0,"Optik an Montage","","3.0 Nm"],[3.0,"Montage an Schiene","","3.0 Nm"]],"s":"aimpoint.com/products/acro-c-2-35-moa-red-dot-reflex-sight-with-fixed-mount-22-mm"},
  {"i":"aimpoint-acro-p-2","b":"Aimpoint","m":"Acro P-2","u":"K","t":"Rotpunkt","bat":"CR2032","w":61,"fp":"Acro (integrierte Schnittstelle)","dot":"3,5 MOA","life":"50.000 h","ip":"35 m","s":"aimpoint.com/products/acro-p-2-35-moa-red-dot-reflex-sight-with-integrated-acro-interface"},
  {"i":"aimpoint-acro-s-2","b":"Aimpoint","m":"Acro S-2","u":"L","t":"Rotpunkt","bat":"CR2032","w":68,"wm":74,"L":47,"B":34,"H":37,"fp":"Flintenlaufschiene 6 bis 12 mm (integrierte Montage)","dot":"9 MOA","life":"50.000 h (Stufe 6)","ip":"5 m","tq":[[3.0,"Optik an Montage","","3.0 Nm"],[3.0,"Montage an Schiene","","3.0 Nm"]],"s":"aimpoint.com/products/acro-s-2-9-moa-red-dot-reflex-sight-with-integrated-shotgun-rib-mount"},
  {"i":"aimpoint-coa-pistole","b":"Aimpoint","m":"COA (Pistole)","u":"K","t":"Rotpunkt","bat":"CR2032","w":48,"L":45,"B":28,"H":30,"fp":"A-CUT","dot":"3,5 MOA","life":"50.000 h (Stufe 7)","ip":"25 m","s":"aimpoint.com/products/coa-35-moa-red-dot-reflex-sight-with-a-cut-interface-for-pistols"},
  {"i":"aimpoint-coa-r-gewehr","b":"Aimpoint","m":"COA R (Gewehr)","u":"L","t":"Rotpunkt","bat":"CR2032","w":48,"L":45,"B":28,"H":30,"fp":"A-CUT (Montageplatte PA000700 separat)","dot":"3,5 MOA","life":"50.000 h","ip":"5 m","s":"aimpoint.com/products/coa-r-35-moa-red-dot-reflex-sight-with-a-cut-interface-for-rifles"},
  {"i":"aimpoint-compc3","b":"Aimpoint","m":"CompC3","u":"L","t":"Rotpunkt","bat":"2L76 / DL1/3N","w":192,"wm":267,"L":129,"B":53,"H":56,"dot":"2 MOA","tube":"30 mm","life":"50.000 h (Stufe 7)","ip":"5 m","tq":[[2.8,"Montage an Schiene","","2.8 Nm"],[1.35,"Optik an Montage","Torx T10","1.35 Nm"]],"s":"aimpoint.com/products/comp-c3-2-moa-red-dot-reflex-sight-with-30-mm-ring"},
  {"i":"aimpoint-compm5","b":"Aimpoint","m":"CompM5","u":"L","t":"Rotpunkt","bat":"AAA","w":148,"L":85,"B":45,"H":52,"fp":"Picatinny/Weaver (Micro-Standardmontage)","dot":"2 MOA","life":"50.000 h (Stufe 7)","ip":"45 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"],[3.0,"Montage an Schiene","Torx T10","3.0 Nm"]],"s":"aimpoint.com/products/comp-m5-2-moa-red-dot-reflex-sight-with-standard-mount-for-weaver-picatinny"},
  {"i":"aimpoint-compm5s","b":"Aimpoint","m":"CompM5s","u":"L","t":"Rotpunkt","bat":"AAA","w":165,"L":85,"B":55,"H":59,"fp":"LRP-Montage (im Lieferumfang)","dot":"2 MOA","life":"50.000 h (Stufe 7)","ip":"45 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"]],"s":"aimpoint.com/products/comp-m5s-2-moa-red-dot-reflex-sight-with-lrp-mount"},
  {"i":"aimpoint-duty-rds","b":"Aimpoint","m":"Duty RDS","u":"L","t":"Rotpunkt","bat":"CR2032","w":110,"wm":160,"L":80,"B":41,"H":67,"dn":"mit Montage","fp":"Picatinny (Torsion-Nut-Montage 30 oder 39 mm)","dot":"2 MOA","life":"30.000 h (Stufe 6)","ip":"25 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"]],"s":"aimpoint.com/products/duty-rds-2-moa-red-dot-reflex-sight-with-39-mm-one-piece-torsion-nut-mount"},
  {"i":"aimpoint-duty-rds-mr-multi-reticle","b":"Aimpoint","m":"Duty RDS MR (Multi Reticle)","u":"L","t":"Rotpunkt","bat":"CR2032","w":110,"wm":167,"L":80,"B":41,"H":67,"dn":"mit Montage","fp":"Picatinny (Torsion-Nut-Montage 30 oder 39 mm)","dot":"2 MOA Punkt + 65 MOA Kreis","life":"30.000 h (Stufe 7, Punkt)","ip":"25 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"]],"s":"aimpoint.com/products/duty-rds-mr-multi-reticle-red-dot-reflex-sight-with-39-mm-one-piece-torsion-nut-mount"},
  {"i":"aimpoint-hunter-h30l","b":"Aimpoint","m":"Hunter H30L","u":"L","t":"Rotpunkt","bat":"CR2032","w":238,"L":240,"B":56,"H":56,"dot":"2 MOA","tube":"30 mm","life":"50.000 h (Stufe 7)","ip":"1 m","s":"aimpoint.com/products/hunter-h30l-2-moa-red-dot-reflex-sight"},
  {"i":"aimpoint-hunter-h34s","b":"Aimpoint","m":"Hunter H34S","u":"L","t":"Rotpunkt","bat":"CR2032","w":253,"L":208,"B":60,"H":60,"dot":"2 MOA","tube":"34 mm","life":"50.000 h (Stufe 7)","ip":"1 m","s":"aimpoint.com/products/hunter-h34s-2-moa-red-dot-reflex-sight"},
  {"i":"aimpoint-micro-h-2","b":"Aimpoint","m":"Micro H-2","u":"L","t":"Rotpunkt","bat":"CR2032","w":94,"wm":130,"L":79,"B":46,"H":48,"dn":"mit Standardmontage","fp":"Picatinny/Weaver (Standardmontage)","dot":"2 / 4 / 6 MOA","life":"50.000 h (Stufe 8)","ip":"5 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"],[2.0,"Montage an Schiene","Torx T10","2.0 Nm"]],"s":"aimpoint.com/products/micro-h-2-4-moa-red-dot-reflex-sight"},
  {"i":"aimpoint-micro-t-2","b":"Aimpoint","m":"Micro T-2","u":"L","t":"Rotpunkt","bat":"CR2032","w":94,"L":79,"B":45,"H":48,"dn":"Standardkonfiguration","dot":"2 MOA","life":"50.000 h (Stufe 8)","ip":"25 m","tq":[[1.35,"Optik an Montage","Torx T10","1.35 Nm"]],"s":"aimpoint.com/products/micro-t-2-2-moa-red-dot-reflex-sight-without-mount"},
  {"i":"aimpoint-pro-patrol-rifle-optic","b":"Aimpoint","m":"PRO (Patrol Rifle Optic)","u":"L","t":"Rotpunkt","bat":"2L76 / DL1/3N","w":192,"wm":360,"L":132,"B":72,"H":81,"fp":"QRP2-Montage (im Lieferumfang)","dot":"2 MOA","life":"30.000 h (Stufe 7)","ip":"45 m","tq":[[2.2,"Montagering oben und Basis","","2.2 Nm"]],"s":"aimpoint.com/products/pro-patrol-rifle-optic-2-moa-red-dot-reflex-sight-with-standard-spacer-and-qrp2-mount"},
  {"i":"arken-optics-break-point-rmr","b":"Arken Optics","m":"Break Point RMR","u":"K","t":"Rotpunkt","bat":"CR1632","w":41,"dt":"45 × 30 × 30,7 mm","dn":"Der Hersteller beschriftet die drei Maße nicht","fp":"RMR","dot":"3 MOA Punkt (grün)","life":"bis 80.000 h","ip":"IPX7","ill":"9 Tages- und 3 Nachtsichtstufen","win":"24,5 × 19,6 mm","n":"Offenes Gehäuse aus 6061-Aluminium. Modell BP-DG3. Kinetic Wake. Fallfest bis 1,0 m. Beiliegende Schrauben: #4-40 × 6,35 mm, M3,5 × 11 mm, #6-32 × 10,5 mm, #6-32 × 9 mm. Anzugsmomente nennt der Hersteller nicht","s":"arkenopticsusa.com/products/break-point-rmr-footprint-open-reflex-sight"},
  {"i":"arken-optics-ep-5-5-25x56-ffp","b":"Arken Optics","m":"EP-5 5-25x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1111,"L":355.6,"dot":"VPR-MIL, VPR-MOA","mag":"5–25×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"86 mm","fov":"8,4–1,6 m auf 100 m","ill":"Rot, leuchtet Mittelpunkt und den 1-MIL-Bereich (4 MOA) darum","n":"Mit Zero Stop. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Die Herstellerseite nennt keine Schutzart","conv":1,"s":"arkenopticsusa.com/products/ep-5-5-25x56-ffp-illuminated-vpr-zero-stop-34mm-tube"},
  {"i":"arken-optics-ep-5-genii-5-25x56-ffp","b":"Arken Optics","m":"EP-5 GenII 5-25x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1168,"L":396.2,"dot":"VPR-MIL, VPR-MOA, TOR-MIL","mag":"5–25×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"89 mm","fov":"8,0–1,6 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop. Parallaxe von 20 yd (≈ 18 m) bis unendlich","conv":1,"s":"arkenopticsusa.com/products/ep5-gii-5-25x56-ffp-illuminated-vpr-tor-zero-stop-34mm-tube"},
  {"i":"arken-optics-ep-5-genii-7-35x56-ffp","b":"Arken Optics","m":"EP-5 GenII 7-35x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1191,"L":406.4,"dot":"VPR-MIL, VPR-MOA, TOR-MIL","mag":"7–35×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"89 mm","fov":"5,6–1,1 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop (AZS). Parallaxe von 25 yd (≈ 23 m) bis unendlich","conv":1,"s":"arkenopticsusa.com/products/ep-5-7-35x56-gen-2-ffp-illuminated-vpr-zero-stop-34mm-tube"},
  {"i":"arken-optics-ep-8-1-8x28-ffp","b":"Arken Optics","m":"EP-8 1-8x28 FFP","u":"L","t":"LPVO","bat":"CR2032","w":595,"L":261.6,"dot":"KLG-MIL (KLGRID), KLB-MOA (KLBOX)","mag":"1–8×28","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"94 mm","fov":"40,4–4,9 m auf 100 m","ip":"IP67","ill":"Rot, mit Nachtsichtmodi NV1 und NV2 sowie Tageslicht-Helligkeitsregler","n":"Ohne Zero Stop. Parallaxe eingestellt auf 100 yd (≈ 91 m). Als Set mit werkseitig montierter Rigid Precision Mount (ARP-34Z, 34 mm, 0 MOA). Die Herstellerseite sagt nicht, ob das Gewicht die Montage einschließt","conv":1,"s":"arkenopticsusa.com/products/ep-8-1-8x28-ffp-lpvo-illum-klbox-34mm-tube"},
  {"i":"arken-optics-epl-4-4-16x44-ffp","b":"Arken Optics","m":"EPL-4 4-16x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":683,"L":335.3,"dot":"VPR-MIL, VPR-MOA, VHR-MIL, VHR-MOA","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"91 mm","fov":"10,0–2,5 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop. Parallaxe von 10 yd (≈ 9 m) bis unendlich","conv":1,"s":"arkenopticsusa.com/products/epl-4-4-16x44-ffp-illuminated-vhr-zero-stop-30mm-tube"},
  {"i":"arken-optics-epl-4-6-24x50-ffp","b":"Arken Optics","m":"EPL-4 6-24x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":709,"L":350.5,"dot":"VPR-MIL, VPR-MOA, VHR-MIL, VHR-MOA","mag":"6–24×50","tube":"30 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"89 mm","fov":"6,2–1,6 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop. Parallaxe von 10 yd (≈ 9 m) bis unendlich","conv":1,"s":"arkenopticsusa.com/products/epl-4-6-24x50-ffp-illuminated-vhr-vpr-zero-stop-30mm-tube"},
  {"i":"arken-optics-first-point-rmsc","b":"Arken Optics","m":"First Point RMSc","u":"K","t":"Rotpunkt","bat":"CR1620","w":27.3,"dt":"40,6 × 25 × 24,6 mm","dn":"Der Hersteller beschriftet die drei Maße nicht","fp":"RMSc","dot":"2 MOA Punkt, 32 MOA Kreis oder beides","life":"bis 75.000 h (nur Punkt), 46.600 h (Kreis und Punkt), 50.000 h (nur Kreis)","ip":"IPX7","ill":"9 Tages- und 3 Nachtsichtstufen, Helligkeitsautomatik","win":"21 × 14 mm","n":"Geschlossener Emitter, Gehäuse aus 7075-T6-Aluminium. Ausführungen FP-MR2 (roter Punkt) und FP-MG2 (grüner Punkt). Kinetic Wake. Fallfest bis 1,0 m. Beiliegende Schrauben: #6-32 × 0,443 in, M4 × 9,4 mm, M4 × 10,5 mm, #6-40 × 0,449 in, M3 × 10,5 mm. Anzugsmomente nennt der Hersteller nicht","s":"arkenopticsusa.com/products/first-point-rmsc-footprint-enclosed-reflex-sight"},
  {"i":"arken-optics-lh-4-4-16x44-ffp","b":"Arken Optics","m":"LH-4 4-16x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":695,"L":335.3,"dot":"VPR-MIL, VPR-MOA","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"91 mm","fov":"10,0–2,5 m auf 100 m","ill":"Rot","n":"Ohne Zero Stop, Türme mit Kappen. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Die Herstellerseite nennt keine Schutzart","conv":1,"s":"arkenopticsusa.com/products/lh-4-4-16x44-ffp-capped-tool-less-turrets-illum-vpr-30mm-tube"},
  {"i":"arken-optics-lh-6-1-6x24-sfp","b":"Arken Optics","m":"LH-6 1-6x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":573,"L":269.2,"dot":"KLB-MOA (KLBOX BDC)","mag":"1–6×24","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"94 mm","fov":"44,5–7,1 m auf 100 m","ip":"IP67","ill":"Rot, Absehenmitte; Tageslicht-Regler von 1 bis 9","n":"Ohne Zero Stop. Parallaxe eingestellt auf 100 yd (≈ 91 m). Als Set mit werkseitig montierter Rigid Precision Mount (ARP-30Z, 30 mm, 0 MOA). Die Herstellerseite sagt nicht, ob das Gewicht die Montage einschließt","conv":1,"s":"arkenopticsusa.com/products/lh-6-1-6x24-sfp-lpvo-illum-klbox-30mm-tube"},
  {"i":"arken-optics-outrider-2-12x42-sfp-dlr","b":"Arken Optics","m":"Outrider 2-12x42 SFP DLR","u":"L","t":"ZF","w":635,"L":307.3,"dot":"DLR (nicht beleuchtet)","mag":"2–12×42","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"89 mm","fov":"19,6–3,2 m auf 100 m","ip":"IP67","ill":"Keine","n":"Ohne Zero Stop. Parallaxe eingestellt auf 100 yd (≈ 91 m). Gleiches Modell auch mit beleuchtetem Absehen FDR","conv":1,"s":"arkenopticsusa.com/products/outrider-2-12x42-sfp-illuminated-fdr-non-illuminated-dlr-30mm-tube"},
  {"i":"arken-optics-outrider-2-12x42-sfp-fdr","b":"Arken Optics","m":"Outrider 2-12x42 SFP FDR","u":"L","t":"ZF","bat":"CR2032","w":675,"L":307.3,"dot":"FDR (beleuchtet)","mag":"2–12×42","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"89 mm","fov":"19,6–3,2 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","n":"Ohne Zero Stop. Parallaxe eingestellt auf 100 yd (≈ 91 m). Gleiches Modell auch mit nicht beleuchtetem Absehen DLR","conv":1,"s":"arkenopticsusa.com/products/outrider-2-12x42-sfp-illuminated-fdr-non-illuminated-dlr-30mm-tube"},
  {"i":"arken-optics-outrider-3-18x50-sfp-dlr","b":"Arken Optics","m":"Outrider 3-18x50 SFP DLR","u":"L","t":"ZF","w":799,"L":365.8,"dot":"DLR (nicht beleuchtet)","mag":"3–18×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"89 mm","fov":"13,0–2,2 m auf 100 m","ip":"IP67","ill":"Keine","n":"Ohne Zero Stop. Seitlicher Parallaxe-Fokus ab 10 yd (≈ 9 m) bis unendlich. Gleiches Modell auch mit beleuchtetem Absehen FDR","conv":1,"s":"arkenopticsusa.com/products/outrider-3-18x50-sfp-illuminated-fdr-non-illuminated-dlr-30mm-tube"},
  {"i":"arken-optics-outrider-3-18x50-sfp-fdr","b":"Arken Optics","m":"Outrider 3-18x50 SFP FDR","u":"L","t":"ZF","bat":"CR2032","w":828,"L":365.8,"dot":"FDR (beleuchtet)","mag":"3–18×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"89 mm","fov":"13,0–2,2 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","n":"Ohne Zero Stop. Seitlicher Parallaxe-Fokus ab 10 yd (≈ 9 m) bis unendlich. Gleiches Modell auch mit nicht beleuchtetem Absehen DLR","conv":1,"s":"arkenopticsusa.com/products/outrider-3-18x50-sfp-illuminated-fdr-non-illuminated-dlr-30mm-tube"},
  {"i":"arken-optics-sh-4-genii-4-16x50-ffp","b":"Arken Optics","m":"SH-4 GenII 4-16x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":1009,"L":340.4,"dot":"VPR-MIL, VPR-MOA, VHR-MIL, VHR-MOA","mag":"4–16×50","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"91 mm","fov":"10,0–2,5 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Hersteller: .50 BMG rückstoßgeprüft","conv":1,"s":"arkenopticsusa.com/products/sh-4-4-16x50-gen2-ffp-illuminated-vpr-zero-stop-34mm-tube"},
  {"i":"arken-optics-sh-4j-genii-6-24x50-ffp","b":"Arken Optics","m":"SH-4J GenII 6-24x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":1021,"L":353.1,"dot":"VPR-MIL, VPR-MOA, VHR-MIL, VHR-MOA","mag":"6–24×50","tube":"34 mm","plane":"FFP","clk":"1/10 MIL / 1/4 MOA","er":"89 mm","fov":"6,2–1,6 m auf 100 m","ip":"IP67","ill":"Rot","n":"Mit Zero Stop. Parallaxe von 20 yd (≈ 18 m) bis unendlich. Hersteller: .50 BMG rückstoßgeprüft","conv":1,"s":"arkenopticsusa.com/products/sh-4j-6-24x50-ffp-illuminated-vhr-vpr-zero-stop-34mm-tube"},
  {"i":"burris-fastfire-3-3-moa-8-moa","b":"Burris","m":"FastFire 3 (3 MOA / 8 MOA)","u":"KL","t":"Rotpunkt","bat":"CR1632","w":25,"L":48.2,"B":25.4,"H":25.4,"dn":"Gewicht betriebsbereit ohne Montage","fp":"Picatinny-Montage / Glock MOS / Optics-Ready (Platten)","dot":"3 MOA oder 8 MOA Punkt","clk":"1 MOA","win":"21 × 15 mm","n":"Verstellbereich 115 MOA Höhe / 86 MOA Seite; Batterie oben wechselbar; Händler nennen teils CR2032, die Herstellerangabe lautet CR1632","s":"burrisoptics.com/sites/default/files/2023-03/FastFire%203%20User%20Guide-9021.pdf"},
  {"i":"discovery-optics-ed-ar-1-6x24-ffp","b":"Discovery Optics","m":"ED-AR 1-6x24 FFP","u":"L","t":"LPVO","bat":"CR2032","w":657,"dn":"Länge: Die Herstellerseite nennt 423 mm, derselbe Wert wie beim ED-ELR 5-40x56. Für diese Bauform ist das unplausibel, deshalb nicht übernommen. Objektiv-Außendurchmesser laut Datenblatt: 30 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"1–6×24","tube":"30 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"103–85 mm","fov":"44,1–6,8 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Türme mit Kappen. Rückstoßangabe laut Seite: .50 BMG. Parallaxe-Angabe der Seite: 100 yd (≈ 91 m). Lieferumfang laut Seite ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-ar-1-6x24-ffp-lpvo"},
  {"i":"discovery-optics-ed-ar-1-8x24-ffp","b":"Discovery Optics","m":"ED-AR 1-8x24 FFP","u":"L","t":"LPVO","bat":"CR2032","w":687,"L":290,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 38 mm","dot":"Circle Dot Grid oder Classic Crosshair (MRAD)","mag":"1–8×24","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD","er":"102–86,5 mm","fov":"44,5–5,2 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Parallaxe von 5 yd (≈ 5 m) bis unendlich. Beide Absehen sind als eigene Angebote gelistet, die Daten sind gleich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-ar-1-8x24-ffp-lpvo"},
  {"i":"discovery-optics-ed-elr-genii-5-40x56-ffp","b":"Discovery Optics","m":"ED-ELR GenII 5-40x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1279,"L":423,"dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"5–40×56","tube":"35 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"91–89 mm","fov":"7,9–1,0 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Im Lieferumfang: Ringe 6061-35MM-1.26Med","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-elr-gen2-5-40x56"},
  {"i":"discovery-optics-ed-elr-geniii-5-40x56-ffp","b":"Discovery Optics","m":"ED-ELR GenIII 5-40x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1279,"L":423,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 67 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"5–40×56","tube":"35 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"91–89 mm","fov":"7,9–1,0 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Im Lieferumfang: Ringe 6061-35MM-1.26Med","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-elr-gen3-5-40x56"},
  {"i":"discovery-optics-ed-lht-genii-3-15x50-ffp","b":"Discovery Optics","m":"ED-LHT GenII 3-15x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":792,"L":333,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 59 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"3–15×50","tube":"30 mm","plane":"FFP","clk":"1/10 MRAD (MRAD-Z) / 1/4 MOA (MOA-L)","er":"88–83 mm","fov":"13,8–2,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"MRAD-Ausführung mit Zero Stop (Z), MOA-Ausführung mit Sperrtürmen (L). Seitlicher Parallaxe-Fokus ab 15 yd (≈ 14 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-lht-gen2-3-15x50"},
  {"i":"discovery-optics-ed-prs-genii-4-20x52-ffp","b":"Discovery Optics","m":"ED-PRS GenII 4-20x52 FFP","u":"L","t":"ZF","bat":"CR2032","w":1190,"L":375,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 63 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"4–20×52","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD","er":"87–85 mm","fov":"10,2–2,0 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme, einen Zero Stop nennt das Datenblatt nicht. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 20 yd (≈ 18 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-prs-gen2-4-20x52"},
  {"i":"discovery-optics-ed-prs-genii-5-25x56-ffp","b":"Discovery Optics","m":"ED-PRS GenII 5-25x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1260,"L":415,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 67 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"5–25×56","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"87–85 mm","fov":"8,2–1,6 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen, nur Absehenmitte","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ed-series/products/ed-prs-gen2-5-25x56"},
  {"i":"discovery-optics-hd-2-12x24-ffp","b":"Discovery Optics","m":"HD 2-12x24 FFP","u":"L","t":"ZF","bat":"CR2032","w":470,"L":215,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 33 mm","dot":"MRAD (Name nicht genannt)","mag":"2–12×24","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"86–82 mm","fov":"19,4–3,1 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .50 BMG. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hd-series/products/hd-2-12x24-ffp-mpvo"},
  {"i":"discovery-optics-hd-3-12x44-ffp","b":"Discovery Optics","m":"HD 3-12x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":575,"L":240,"dot":"MIL (Name nicht genannt)","mag":"3–12×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"92–88 mm","fov":"11,9–2,9 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","n":"Sperrbare Türme. Rückstoßangabe laut Seite: .50 BMG. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hd-series/products/hd-3-12x44-ffp-mpvo"},
  {"i":"discovery-optics-hd-genii-4-24x50-ffp","b":"Discovery Optics","m":"HD GenII 4-24x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":953,"L":340,"dot":"MRAD","mag":"4–24×50","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD","er":"93–87 mm","fov":"10,5–1,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Ausführungen mit Zero Stop und mit Sperrtürmen, einzeln angeboten. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hd-series/products/hd-gen2-4-24x50-ffp"},
  {"i":"discovery-optics-hd-genii-5-30x56-ffp","b":"Discovery Optics","m":"HD GenII 5-30x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1080,"L":380,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 67 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"5–30×56","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"90–86 mm","fov":"8,3–1,3 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hd-series/products/hd-gen2-5-30x56"},
  {"i":"discovery-optics-hd-geniii-5-30x56-ffp","b":"Discovery Optics","m":"HD GenIII 5-30x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1100,"L":386,"dot":"MRAD (Name nicht genannt)","mag":"5–30×56","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD","er":"80–78 mm","fov":"8,3–1,4 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Zero Stop, ganz ohne Werkzeug verstellbar. Parallaxe von 15 yd (≈ 14 m) bis unendlich. Das Datenblatt führt zusätzlich 1/4 MOA, nennt das Modell aber „nur MRAD“. Lieferumfang ohne Ringe, laut Seite sind 34-mm-Ringe nötig","conv":1,"s":"discoveryopt.com/collections/hd-series/products/hd-gen3-5-30x56"},
  {"i":"discovery-optics-hs-4-16x44-ffp","b":"Discovery Optics","m":"HS 4-16x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":768,"L":352,"dn":"Objektiv laut Datenblatt „nicht rund“, ohne Durchmesserangabe","dot":"MOA (Name nicht genannt)","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"90–80 mm","fov":"10,5–2,6 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Im Titel als „Anti shock“ bezeichnet. Sperrbare Türme. Rückstoßangabe laut Seite: .50 BMG. Parallaxe-Angabe der Seite: 10 yd (≈ 9 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hs-series/products/hs-4-16x44"},
  {"i":"discovery-optics-hs-6-24x44-ffp","b":"Discovery Optics","m":"HS 6-24x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":785,"L":375,"dn":"Objektiv laut Datenblatt „nicht rund“, ohne Durchmesserangabe","dot":"MOA (Name nicht genannt)","mag":"6–24×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"85–78 mm","fov":"7,0–1,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Im Titel als „Anti shock“ bezeichnet. Sperrbare Türme. Rückstoßangabe laut Seite: .50 BMG. Parallaxe-Angabe der Seite: 10 yd (≈ 9 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/hs-series/products/hs-6-24x44"},
  {"i":"discovery-optics-ht-3x24-sfp","b":"Discovery Optics","m":"HT 3x24 SFP","u":"L","t":"ZF","bat":"CR2032","w":265,"L":153,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 30 mm","dot":"MOA (Name nicht genannt)","mag":"3×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"70 mm","fov":"7,1° (Winkel, Entfernung nicht genannt)","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Festvergrößerung, extrakurz. Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe-Angabe der Seite: 50 yd (≈ 46 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-3x24"},
  {"i":"discovery-optics-ht-6-24x44-ffp","b":"Discovery Optics","m":"HT 6-24x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":615,"L":362,"dot":"MOA (Name nicht genannt)","mag":"6–24×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"85–78 mm","fov":"7,0–1,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe-Angabe der Seite: 10 yd (≈ 9 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-6-24x44"},
  {"i":"discovery-optics-ht-6x24-ffp","b":"Discovery Optics","m":"HT 6x24 FFP","u":"L","t":"ZF","bat":"CR2032","w":265,"L":150,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 30 mm","dot":"MRAD (Name nicht genannt)","mag":"6×24","tube":"30 mm","plane":"FFP","clk":"1/10 MRAD","er":"72 mm","fov":"6,2 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Festvergrößerung. Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe-Angabe der Seite: 50 yd (≈ 46 m). Lieferumfang ohne Ringe, laut Seite sind 30-mm-Ringe nötig","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-6x24"},
  {"i":"discovery-optics-ht-genii-4-16x44-ffp","b":"Discovery Optics","m":"HT GenII 4-16x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":621,"L":338,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 52 mm","dot":"MOA (Name nicht genannt)","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"90–80 mm","fov":"10,5–2,6 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-4-16x44"},
  {"i":"discovery-optics-ht-genii-4-16x50-ffp","b":"Discovery Optics","m":"HT GenII 4-16x50 FFP","u":"L","t":"ZF","bat":"CR2032","w":715,"L":338,"dot":"MOA (Name nicht genannt)","mag":"4–16×50","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"90–80 mm","fov":"10,5–2,6 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Rückstoßangabe laut Seite: .300wm. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-genii-4-16x50sfir"},
  {"i":"discovery-optics-ht-genii-6-24x44-ffp","b":"Discovery Optics","m":"HT GenII 6-24x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":615,"L":362,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 52 mm","dot":"MOA (Name nicht genannt)","mag":"6–24×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"85–78 mm","fov":"7,0–1,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang laut Seite ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ht-series/products/ht-gen2-6-24x44"},
  {"i":"discovery-optics-lhd-1-6x24-sfp","b":"Discovery Optics","m":"LHD 1-6x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":556,"L":273,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 34 mm","dot":"SFP-1/2MOA-Fiber Reticle","mag":"1–6×24","tube":"34 mm","plane":"SFP","clk":"1/2 MOA","er":"100–92 mm","fov":"44,1–6,7 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Das Datenblatt nennt SFP, die Meta-Beschreibung der Seite nennt FFP. Rückstoßangabe laut Seite: .50 BMG. Parallaxe-Angabe der Seite: 100 yd (≈ 91 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/lhd-series/products/lhd-1-6x24-ffp-lpvo"},
  {"i":"discovery-optics-lhd-8-32x50-sfp","b":"Discovery Optics","m":"LHD 8-32x50 SFP","u":"L","t":"ZF","bat":"CR2032","w":837,"L":382,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 50 mm","dot":"MOA (Name nicht genannt)","mag":"8–32×50","tube":"30 mm","plane":"SFP","clk":"1/8 MOA","er":"106–91 mm","fov":"4,8–1,2 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Datenblatt und Titel nennen SFP, Übersicht und Absehen-Simulator zeigen FFP. Sperrbare Türme. Rückstoßangabe laut Seite: .50 BMG. Lieferumfang ohne Ringe, laut Seite sind 30-mm-Ringe nötig","conv":1,"s":"discoveryopt.com/collections/lhd-series/products/lhd-8-32x50"},
  {"i":"discovery-optics-lhd-8-32x56-ffp","b":"Discovery Optics","m":"LHD 8-32x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1010,"L":378,"dn":"Das Datenblatt nennt im Tabellenkopf „LHD 8-32X50“, Titel und Objektivangabe 56 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"8–32×56","tube":"34 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"90–86 mm","fov":"5,1–1,3 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","n":"Mit Zero Stop. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/lhd-series/products/lhd-8-32x56"},
  {"i":"discovery-optics-lht-3-12x42-ffp","b":"Discovery Optics","m":"LHT 3-12x42 FFP","u":"L","t":"ZF","bat":"CR2032","w":480,"L":304,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 48 mm","dot":"MOA (Name nicht genannt)","mag":"3–12×42","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"87–86 mm","fov":"11,9–2,9 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe von 8 yd (≈ 7 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/lht-series/products/lht-3-12x42"},
  {"i":"discovery-optics-lht-4-5-18x42-ffp","b":"Discovery Optics","m":"LHT 4.5-18x42 FFP","u":"L","t":"ZF","bat":"CR2032","w":515,"L":335,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 48 mm","dot":"MOA (Name nicht genannt)","mag":"4,5–18×42","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"89–85 mm","fov":"8,7–2,1 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/lht-series/products/lht-4-18x42"},
  {"i":"discovery-optics-lht-6-24x44-ffp","b":"Discovery Optics","m":"LHT 6-24x44 FFP","u":"L","t":"ZF","bat":"CR2032","w":525,"L":362,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 48 mm","dot":"MOA (Name nicht genannt)","mag":"6–24×44","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"89–85 mm","fov":"6,3–1,5 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: .300wm. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/lht-series/products/lht-6-24x44"},
  {"i":"discovery-optics-ms-2-10x40-ir-sfp","b":"Discovery Optics","m":"MS 2-10x40 IR SFP","u":"L","t":"ZF","bat":"CR2032","w":436,"L":307,"mag":"2–10×40","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"83–72 mm","fov":"21,7–4,2 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seitentitel eine kompakte Einsteigeroptik für Jagd und Training. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe eingestellt auf 100 yd (≈ 91 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-2-10x40"},
  {"i":"discovery-optics-ms-3-9x40-ir-sfp","b":"Discovery Optics","m":"MS 3-9x40 IR SFP","u":"L","t":"ZF","bat":"CR2032","w":370,"L":307,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 48 mm. Die Seite nennt zwei Gewichte, 350 g und 370 g mit dem Zusatz „IR“, und sagt nicht ausdrücklich, welche Ausführung welches Gewicht hat. Hier steht 370 g, weil der Modellname „IR“ trägt","mag":"3–9×40","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"83–72 mm","fov":"14,5–4,9 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seite für Jagd, Luftgewehr und allgemeinen Freizeitgebrauch gedacht, geeignet für kurze bis mittlere Entfernungen. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe eingestellt auf 100 yd (≈ 91 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-3-9x40"},
  {"i":"discovery-optics-ms-3-9x50-ir-sfp","b":"Discovery Optics","m":"MS 3-9x50 IR SFP","u":"L","t":"ZF","bat":"CR2032","w":450,"L":313,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 57 mm. Die Tabelle der Seite nennt das Modell „MS 3-9X40/50IR“ mit nur einem Gewicht, das sie keinem Objektiv zuordnet","mag":"3–9×50","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"83–72 mm","fov":"14,5–4,9 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seite eine Einsteiger-Jagdoptik für wenig Licht und allgemeines Schießen im Feld, nicht für fortgeschrittene taktische oder Weitschuss-Anwendungen. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe eingestellt auf 100 yd (≈ 91 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-3-9x50"},
  {"i":"discovery-optics-ms-3-12x42-sfp","b":"Discovery Optics","m":"MS 3-12x42 SFP","u":"L","t":"ZF","bat":"CR2032","w":525,"L":315,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 51 mm","mag":"3–12×42","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"75–66 mm","fov":"12,6–3,7 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seite für Jagd, Training und mittlere Entfernungen gedacht, nicht für fortgeschrittene taktische oder Wettkampf-Anforderungen. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe von 5 yd (≈ 5 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-3-12x42"},
  {"i":"discovery-optics-ms-4-16x42-sfp","b":"Discovery Optics","m":"MS 4-16x42 SFP","u":"L","t":"ZF","bat":"CR2032","w":530,"L":326,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 51 mm","mag":"4–16×42","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"83–72 mm","fov":"9,4–2,8 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seite eine taktische Einsteigeroptik für Jagd, Training und mittlere Entfernungen, ohne Anforderungen auf Wettkampfniveau. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe von 5 yd (≈ 5 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-4-16x42"},
  {"i":"discovery-optics-ms-4-16x44-sfp","b":"Discovery Optics","m":"MS 4-16x44 SFP","u":"L","t":"ZF","bat":"CR2032","w":617,"L":338,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 52 mm","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"90–80 mm","fov":"10,5–2,6 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seitentitel eine Einsteigeroptik für Jagd und Training. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-4-16x44"},
  {"i":"discovery-optics-ms-4x32","b":"Discovery Optics","m":"MS 4x32","u":"L","t":"ZF","w":243,"L":235,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 39 mm","mag":"4×32","tube":"25,4 mm","plane":"SFP","clk":"1/2 MOA","er":"82 mm","fov":"10,1 m auf 100 m","ip":"IP66","ill":"Keine","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Festvergrößerung für einfache Jagd, Luftgewehr und Freizeitschießen laut Seite. Türme mit Kappen. Rückstoßangabe laut Seite: 5.56. Parallaxe-Angabe der Seite: 50 yd (≈ 46 m). Sehfeld: Die Seite nennt 15,2 ft (4,6 m) auf 50 yd, hier auf 100 m umgerechnet. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-4x32"},
  {"i":"discovery-optics-ms-6-24x42-sfp","b":"Discovery Optics","m":"MS 6-24x42 SFP","u":"L","t":"ZF","bat":"CR2032","w":553,"L":362,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 51 mm","mag":"6–24×42","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"78–70 mm","fov":"6,8–1,7 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seitentitel eine Einsteigeroptik für Jagd und Training. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-6-24x42"},
  {"i":"discovery-optics-ms-6-24x44-sfp","b":"Discovery Optics","m":"MS 6-24x44 SFP","u":"L","t":"ZF","bat":"CR2032","w":630,"L":362,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 52 mm","mag":"6–24×44","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"85–78 mm","fov":"7,0–1,7 m auf 100 m","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Laut Seite eine preisgünstige taktische Einsteigeroptik für Anfänger und preisbewusste Schützen. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe von 10 yd (≈ 9 m) bis unendlich. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/discoveryopt-ms-6-24x44sfir-sfp-moa-l-diameter-30mm-optics-scopes"},
  {"i":"discovery-optics-ms-6x32-sfp","b":"Discovery Optics","m":"MS 6x32 SFP","u":"L","t":"ZF","w":243,"L":235,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 39 mm","mag":"6×32","tube":"25,4 mm","plane":"SFP","clk":"1/2 MOA","er":"80 mm","fov":"8,1 m auf 100 m","ip":"IP66","ill":"Keine","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Einsteigermodell der Serie MS (Navigation der Herstellerseite: „MS Entry-Level Scopes“ und „MS Airgun Scope“). Festvergrößerung für Jagd, Training und allgemeine Anwendungen auf kurze Entfernung laut Seite. Sperrbare Türme. Rückstoßangabe laut Seite: 5.56. Parallaxe-Angabe der Seite: 50 yd (≈ 46 m). Sehfeld: Die Seite nennt 12,1 ft (3,7 m) auf 50 yd, hier auf 100 m umgerechnet. Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/ms-series/products/ms-6x32"},
  {"i":"discovery-optics-wg-1-2-6x24-sfp","b":"Discovery Optics","m":"WG 1.2-6x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":568,"L":289.7,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 24 mm","dot":"SFP-MOA (Name nicht genannt)","mag":"1,2–6×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"85–72 mm","fov":"10,7°–4,7° (Winkel, Entfernung nicht genannt)","ip":"IP66","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Sperrbare Türme. Rückstoßangabe laut Seite: 1200G. Parallaxe-Angabe der Seite: 100 yd (≈ 91 m). Lieferumfang ohne Ringe","conv":1,"s":"discoveryopt.com/collections/wg-series/products/wg-1-2-6x24-lpvo"},
  {"i":"discovery-optics-xed-6-36x56-ffp","b":"Discovery Optics","m":"XED 6-36x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1287,"L":425,"dn":"Objektiv-Außendurchmesser laut Datenblatt: 67 mm","dot":"MRAD- oder MOA-Absehen (Name nicht genannt)","mag":"6–36×56","tube":"35 mm","plane":"FFP","clk":"1/10 MRAD / 1/4 MOA","er":"95–93 mm","fov":"6,5–1,0 m auf 100 m","ip":"IP67","ill":"Rot, 6 Stufen","tq":[[1.69,"Ringschrauben, Untergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","15 in-lbs"],[2.03,"Ringschrauben, Obergrenze der empfohlenen Spanne 15 bis 18 in-lbs","Installationshinweis auf der Herstellerseite: Drehmomentschlüssel verwenden, um Schäden am Rohr zu vermeiden","18 in-lbs"]],"n":"Mit Zero Stop. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 40 yd (≈ 37 m) bis unendlich. Im Lieferumfang: Ringe 6061-35MM-1.26Med","conv":1,"s":"discoveryopt.com/collections/xed-series/products/xed-6-36x56-scope"},
  {"i":"dnt-optics-theone-7-35x56-ffp","b":"DNT Optics","m":"TheOne 7-35x56 FFP","u":"L","t":"ZF","bat":"CR2032","w":1191,"L":406.4,"dot":"TOR (The One Reticle), MIL- oder MOA-Ausführung","mag":"7–35×56","tube":"34 mm","plane":"FFP","er":"89 mm","fov":"5,6–1,1 m auf 100 m","ill":"Rot, 6 Stufen, laut Seite vollständig beleuchtetes Fadenkreuz","n":"Mit Zero Stop und Zero Reset. Stickstoffgefüllt. Rückstoßangabe laut Seite: .50 BMG. Parallaxe von 25 yd (≈ 23 m) bis unendlich. Die Seite nennt weder Klickwert noch Schutzart noch Anzugsmoment. Lieferumfang ohne Ringe und Montage","conv":1,"s":"us.dntoptics.com/products/theone-7-35x56-ffp-illuminated-tor-zero-stop-34mm-tube"},
  {"i":"docter-sight-c","b":"Docter","m":"Sight C","u":"K","t":"Rotpunkt","bat":"CR2032","x":1},
  {"i":"eotech-512","b":"EOTech","m":"512","u":"L","t":"Holo","bat":"AA","x":1},
  {"i":"eotech-eflx-ce-pistol-optic","b":"EOTech","m":"EFLX CE Pistol Optic","u":"K","t":"Rotpunkt","bat":"CR2032","w":41.4,"L":40.5,"B":25.4,"H":27.9,"fp":"Leupold DeltaPoint Pro und Shield RMSc","dot":"Single Dot 3 MOA, Circle 42 MOA, Circle-Dot","clk":"1 MOA","life":"ca. 25.000 h (Einzelpunkt)","n":"Wasserdichtigkeit nicht als Zahl angegeben","s":"eotechinc.com/products/eotech-eflxce-pistol-optic"},
  {"i":"eotech-eflx-pistol-optic","b":"EOTech","m":"EFLX Pistol Optic","u":"K","t":"Rotpunkt","bat":"CR2032","w":35,"L":47,"B":30.5,"H":25.4,"fp":"Leupold DeltaPoint Pro","dot":"3 MOA oder 6 MOA Punkt","clk":"1 MOA","life":"ca. 25.000 h (3 MOA) / 20.000 h (6 MOA) bei Stufe 5","s":"eotechinc.com/products/eflx-pistol-optic"},
  {"i":"eotech-g33-magnifier","b":"EOTech","m":"G33 Magnifier","u":"L","t":"Magnifier","bat":"keine","w":221.1,"wm":300,"L":102,"B":55.9,"H":73.7,"mag":"3×","er":"55,9 mm","fov":"7,3°","ip":"10 m Wassertiefe","n":"Gewicht ohne bzw. mit STS-Montage; Montage 1\" Weaver / Picatinny","s":"eotechinc.com/products/eotech-magnifier-g33"},
  {"i":"eotech-g45-magnifier","b":"EOTech","m":"G45 Magnifier","u":"L","t":"Magnifier","bat":"keine","w":269.3,"wm":362.9,"L":99,"B":58.4,"H":83.8,"mag":"5×","er":"66 mm","fov":"4°","ip":"10 m Wassertiefe","n":"Gewicht ohne bzw. mit STS-Montage; Montage 1\" Weaver / Picatinny; Switch-to-Side","s":"eotechinc.com/products/eotech-magnifier-g45"},
  {"i":"eotech-hws-518","b":"EOTech","m":"HWS 518","u":"L","t":"Holo","bat":"AA","w":391.2,"L":142.2,"B":55.9,"H":73.7,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"1-Dot Speed Ring","clk":"0,5 MOA","life":"Lithium 2.500 h / Alkaline 2.200 h bei Stufe 12","ip":"3 m Wassertiefe","n":"2× AA (Lithium, Alkaline oder Akku)","s":"eotechinc.com/products/eotech-hws-518"},
  {"i":"eotech-hws-552","b":"EOTech","m":"HWS 552","u":"L","t":"Holo","bat":"AA","w":326,"L":142.2,"H":63.5,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"1-Dot Speed Ring (68-MOA-Ring mit 1-MOA-Punkt)","clk":"0,5 MOA","life":"Lithium 2.500 h / Alkaline 2.200 h bei Stufe 12","ip":"10 m Wassertiefe","n":"2× AA; Breite auf der Herstellerseite widersprüchlich (55,9 / 50,8 mm), daher nicht übernommen","s":"eotechinc.com/products/eotech-hws-552"},
  {"i":"eotech-hws-558","b":"EOTech","m":"HWS 558","u":"L","t":"Holo","bat":"AA","w":391.2,"L":142.2,"B":55.9,"H":73.7,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"1-Dot Speed Ring","clk":"0,5 MOA","life":"Lithium 2.500 h / Alkaline 2.200 h bei Stufe 12","ip":"10 m Wassertiefe","n":"2× AA (Lithium, Alkaline oder Akku)","s":"eotechinc.com/products/eotech-hws-558"},
  {"i":"eotech-hws-exps2","b":"EOTech","m":"HWS EXPS2","u":"L","t":"Holo","bat":"CR123A","w":317.5,"L":96.5,"B":58.4,"H":73.7,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"0-Reticle (68-MOA-Ring mit 1-MOA-Punkt), Grün-Variante, 2-Reticle (2 Punkte)","clk":"0,5 MOA","life":"1.000 h bei Stufe 12 (grün 600 h)","ip":"3 m Wassertiefe","s":"eotechinc.com/products/eotech-hws-exps2"},
  {"i":"eotech-hws-exps3","b":"EOTech","m":"HWS EXPS3","u":"L","t":"Holo","bat":"CR123A","w":317.5,"L":96.5,"B":58.4,"H":73.7,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"1-Dot Speed Ring, DCR, Single Dot, 2-Dot Speed Ring, 4-Dot Speed Ring","clk":"0,5 MOA","life":"1.000 h bei Stufe 12","ip":"10 m Wassertiefe","n":"20 Tag-Stufen + 10 Nachtsicht-Stufen","s":"eotechinc.com/products/eotech-hws-exps3"},
  {"i":"eotech-hws-xps2","b":"EOTech","m":"HWS XPS2","u":"L","t":"Holo","bat":"CR123A","w":255,"L":96.5,"B":53.3,"H":63.5,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"Single Dot, 1-Dot Speed Ring, 2-Dot Speed Ring, 300 Blackout, 1-Dot Speed Ring grün","clk":"0,5 MOA","life":"1.000 h bei Stufe 12 (grün 600 h)","ip":"3 m Wassertiefe","s":"eotechinc.com/products/eotech-hws-xps2"},
  {"i":"eotech-hws-xps3","b":"EOTech","m":"HWS XPS3","u":"L","t":"Holo","bat":"CR123A","w":255,"L":96.5,"B":53.3,"H":63.5,"fp":"1\" Weaver / MIL-STD-1913 (Picatinny)","dot":"1-Dot Speed Ring, 2-Dot Speed Ring","clk":"0,5 MOA","life":"1.000 h bei Stufe 12","ip":"10 m Wassertiefe","s":"eotechinc.com/products/eotech-hws-xps3"},
  {"i":"holosun-507-pro-max-prs","b":"Holosun","m":"507 Pro Max (PRS)","u":"K","t":"Rotpunkt","bat":"CR1632","w":48,"L":45.7,"B":35.6,"H":35.1,"fp":"RMR","dot":"2 MOA Punkt + 8/20/32 MOA Kreis (PRS)","life":"50.000 h","ip":"IP67","n":"Wettkampf, großes Fenster, Solar-Failsafe","conv":1,"s":"holosun.com/products/hs507-promax-rd-prs"},
  {"i":"holosun-509t-x2","b":"Holosun","m":"509T X2","u":"K","t":"Rotpunkt","bat":"CR1632","w":36,"L":40.6,"B":29.5,"H":28.7,"fp":"Holosun 509T","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"geschlossen, Titan, Solar-Failsafe","conv":1,"s":"holosun.com/products/he509t-x2-rd"},
  {"i":"holosun-aems-core-x2","b":"Holosun","m":"AEMS Core X2","u":"L","t":"Rotpunkt","bat":"CR2032","w":116,"L":56.4,"B":44.7,"H":62,"dn":"mit Montage","fp":"Picatinny (Lower 1/3)","dot":"2 MOA Punkt","life":"50.000 h","ip":"IP67","n":"geschlossen, Shake Awake","conv":1,"s":"holosun.com/products/aems-core-x2-rd"},
  {"i":"holosun-aems-evo","b":"Holosun","m":"AEMS Evo","u":"L","t":"Rotpunkt","bat":"CR2032","w":231,"L":68.1,"B":45,"H":66,"dn":"mit Montage","fp":"Picatinny (Lower 1/3)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"100.000 h","ip":"IPX8","n":"geschlossen","conv":1,"s":"holosun.com/products/aems-evo-rd"},
  {"i":"holosun-aems-macro","b":"Holosun","m":"AEMS Macro","u":"K","t":"Rotpunkt","bat":"CR1632","w":71,"L":41.1,"B":30.5,"H":35.6,"fp":"Holosun 509T","dot":"2 MOA Punkt + Kreis (65 MOA laut Datenblatt)","life":"100.000 h","ip":"IPX8","n":"geschlossen","conv":1,"s":"holosun.com/products/aems-macro-rd"},
  {"i":"holosun-aems-micro","b":"Holosun","m":"AEMS Micro","u":"K","t":"Rotpunkt","bat":"CR1620","w":60,"L":38.1,"B":25.4,"H":30.5,"fp":"Shield RMSc (Adapterplatte)","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"100.000 h","ip":"IPX8","n":"geschlossen, RMSc-Adapterplatte im Lieferumfang","conv":1,"s":"holosun.com/products/aems-micro-rd"},
  {"i":"holosun-aems-pro-x2","b":"Holosun","m":"AEMS Pro X2","u":"L","t":"Rotpunkt","bat":"CR2032","w":122,"L":55.9,"B":44.7,"H":64,"dn":"mit Montage","fp":"Picatinny (Lower 1/3)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"geschlossen, Solar-Failsafe","conv":1,"s":"holosun.com/products/aems-pro-x2-rd"},
  {"i":"holosun-aro-core","b":"Holosun","m":"ARO Core","u":"L","t":"Rotpunkt","bat":"CR2032","fp":"Picatinny (T1/T2-Schnittstelle, niedrig)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"geschlossen, Fenster 22 mm","s":"holosun.com/products/aro-core-rd-mrs"},
  {"i":"holosun-aro-evo-spr","b":"Holosun","m":"ARO Evo (SPR)","u":"L","t":"Rotpunkt","bat":"CR2032","w":122,"L":72.9,"B":42.7,"H":68.6,"dn":"mit Montage","fp":"Picatinny (zentral 1.63 in / niedrig 1.05 in)","dot":"1,5 MOA Punkt, BDC-Haltepunkte, 65 MOA Kreis","life":"50.000 h","ip":"IPX8","n":"geschlossen","conv":1,"s":"holosun.com/products/aro-evo-rd-spr"},
  {"i":"holosun-dms-glock-gen6","b":"Holosun","m":"DMS Glock Gen6","u":"K","t":"Rotpunkt","bat":"CR1620","w":42,"L":48,"B":27.2,"H":24.1,"fp":"Direktmontage Glock Gen6 (ORS)","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"geschlossen, Titan","conv":1,"s":"holosun.com/products/dms-gl6-rd-mrs"},
  {"i":"holosun-eps","b":"Holosun","m":"EPS","u":"K","t":"Rotpunkt","bat":"CR1620","w":40,"L":41.4,"B":30.2,"H":25.1,"fp":"Holosun K","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IPX8","n":"geschlossen, Solar-Failsafe","conv":1,"s":"holosun.com/products/eps-rd-mrs"},
  {"i":"holosun-eps-carry","b":"Holosun","m":"EPS Carry","u":"K","t":"Rotpunkt","bat":"CR1620","w":35,"L":41.4,"B":27.2,"H":24.1,"fp":"Holosun K","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IPX8","n":"geschlossen, Solar-Failsafe, Shake Awake","conv":1,"s":"holosun.com/products/eps-carry-rd-mrs"},
  {"i":"holosun-eps-core","b":"Holosun","m":"EPS Core","u":"K","t":"Rotpunkt","bat":"CR1620","w":40,"L":40.9,"B":30,"H":24.6,"fp":"Shield RMSc","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IPX8","n":"geschlossen, Solar-Failsafe","conv":1,"s":"holosun.com/products/eps-core-rd-mrs"},
  {"i":"holosun-he508t-x2-titan","b":"Holosun","m":"HE508T X2 (Titan)","u":"K","t":"Rotpunkt","bat":"CR1632","w":57,"L":45.2,"B":29.2,"H":29.2,"fp":"RMR","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"Titan-Gehäuse, Solar-Failsafe, offen","conv":1,"s":"holosun.com/products/he508t-x2-rd"},
  {"i":"holosun-he512t-titan","b":"Holosun","m":"HE512T (Titan)","u":"L","t":"Rotpunkt","bat":"CR2032","w":260,"L":85.1,"B":41.4,"H":43.2,"fp":"Picatinny","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h","ip":"IPX8","n":"geschlossen, Titan, Solar-Failsafe","conv":1,"s":"holosun.com/products/he512t-rd"},
  {"i":"holosun-he530c","b":"Holosun","m":"HE530C","u":"L","t":"Rotpunkt","bat":"CR2032","w":186,"L":81.8,"B":48.3,"H":45,"fp":"Picatinny","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h (Stufe 6)","ip":"IP68","n":"geschlossen, Titan","conv":1,"s":"holosun.com/products/he530c-rd"},
  {"i":"holosun-hm3x","b":"Holosun","m":"HM3X","u":"L","t":"Magnifier","bat":"keine","w":278,"L":101.6,"B":43.2,"H":63.5,"fp":"Flip-to-Side-QD-Montage","mag":"3×","er":"70 mm","fov":"7°","ip":"IP67","conv":1,"s":"holosun.com/products/hm3x"},
  {"i":"holosun-hm3xt-titan","b":"Holosun","m":"HM3XT (Titan)","u":"L","t":"Magnifier","bat":"keine","w":329,"L":81.3,"B":45.7,"H":63.5,"fp":"Flip-to-Side-QD-Montage","mag":"3×","er":"65 bis 70 mm (Seite widersprüchlich)","fov":"6,6 bis 7° (Seite widersprüchlich)","ip":"IP67","conv":1,"s":"holosun.com/products/hm3xt"},
  {"i":"holosun-hm6x","b":"Holosun","m":"HM6X","u":"L","t":"Magnifier","bat":"keine","w":329,"L":110,"B":45.7,"H":63.5,"fp":"Flip-to-Side-QD-Montage","mag":"6×","er":"65 mm","fov":"3,7°","ip":"IP67","conv":1,"s":"holosun.com/products/hm6x"},
  {"i":"holosun-hs403b","b":"Holosun","m":"HS403B","u":"KL","t":"Rotpunkt","bat":"CR2032","x":1},
  {"i":"holosun-hs407c-x2","b":"Holosun","m":"HS407C X2","u":"K","t":"Rotpunkt","bat":"CR1632","w":43,"L":45.2,"B":29.2,"H":29.2,"fp":"RMR","dot":"2 MOA Punkt","life":"50.000 h","ip":"IP67","n":"Solar-Failsafe, offen","conv":1,"s":"holosun.com/products/hs407c-x2"},
  {"i":"holosun-hs407c-x3","b":"Holosun","m":"HS407C X3","u":"K","t":"Rotpunkt","bat":"CR1632","w":44,"L":45.2,"B":33.5,"H":27.9,"fp":"RMR","dot":"2 MOA Punkt","life":"100.000 h","ip":"IP67","n":"Solar-Failsafe, offen","conv":1,"s":"holosun.com/products/hs407c-x3-rd"},
  {"i":"holosun-hs407comp","b":"Holosun","m":"HS407COMP","u":"K","t":"Rotpunkt","bat":"CR1632","w":48,"L":45.7,"B":33,"H":33,"fp":"RMR","dot":"6 MOA Punkt","life":"50.000 h (Stufe 6)","ip":"IP67","n":"großes Fenster, offen","conv":1,"s":"holosun.com/products/hs407comp-rd-6"},
  {"i":"holosun-hs407k-x2","b":"Holosun","m":"HS407K X2","u":"K","t":"Rotpunkt","bat":"CR1632","w":28,"L":40.6,"B":24.9,"H":24.1,"fp":"Holosun K","dot":"6 MOA Punkt","life":"50.000 h","ip":"IP67","n":"offen, Shake Awake","conv":1,"s":"holosun.com/products/hs407k-x2"},
  {"i":"holosun-hs507c-x2","b":"Holosun","m":"HS507C X2","u":"K","t":"Rotpunkt","bat":"CR1632","w":43,"L":45.2,"B":29.2,"H":29.2,"fp":"RMR","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h (Stufe 6)","ip":"IP67","n":"Solar-Failsafe, offen","conv":1,"s":"holosun.com/products/hs507c-x2"},
  {"i":"holosun-hs507c-x3","b":"Holosun","m":"HS507C X3","u":"K","t":"Rotpunkt","bat":"CR1632","w":44,"L":45.2,"B":33.3,"H":27.9,"fp":"RMR","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"100.000 h","ip":"IP67","n":"Solar-Failsafe, offen","conv":1,"s":"holosun.com/products/hs507c-x3-rd"},
  {"i":"holosun-hs507comp","b":"Holosun","m":"HS507COMP","u":"K","t":"Rotpunkt","bat":"CR1632","w":48,"L":45.7,"B":33,"H":33,"fp":"RMR","dot":"2 MOA Punkt + 8/20/32 MOA Kreis (PRS)","life":"50.000 h","ip":"IP67","n":"großes Fenster, offen, Shake Awake","conv":1,"s":"holosun.com/products/hs507comp-rd"},
  {"i":"holosun-hs507k-x2","b":"Holosun","m":"HS507K X2","u":"K","t":"Rotpunkt","bat":"CR1632","w":28,"L":40.6,"B":24.9,"H":24.1,"fp":"Holosun K","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"50.000 h","ip":"IP67","n":"offen, Shake Awake","conv":1,"s":"holosun.com/products/hs507k-x2"},
  {"i":"holosun-hs508t-x2","b":"Holosun","m":"HS508T X2","u":"K","t":"Rotpunkt","bat":"CR1632","x":1},
  {"i":"holosun-hs510c","b":"Holosun","m":"HS510C","u":"L","t":"Rotpunkt","bat":"CR2032","w":140,"L":83.8,"B":42.7,"H":45.2,"fp":"Picatinny (QD-Montage, Lower 1/3)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h (Stufe 6)","ip":"IP67","n":"offen, Solar-Failsafe","conv":1,"s":"holosun.com/products/hs510c"},
  {"i":"holosun-hs515cm","b":"Holosun","m":"HS515CM","u":"L","t":"Rotpunkt","bat":"CR2032","w":260,"L":69.9,"B":36.3,"H":41.4,"fp":"Picatinny (QD 1.63, Lower 1/3)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h (Stufe 6)","ip":"IP68","n":"geschlossen","conv":1,"s":"holosun.com/products/hs515cm"},
  {"i":"holosun-mp3x-bdc","b":"Holosun","m":"MP3X-BDC","u":"L","t":"Prisma","bat":"CR2032","w":230,"L":76.2,"B":62,"H":45,"fp":"Picatinny","dot":"geätztes BDC-Absehen","mag":"3×","er":"67 mm","fov":"7°","life":"50.000 h","ip":"IP67","n":"neu 2026 (Datenblatt teils unvollständig)","conv":1,"s":"holosun.com/products/mp3x-bdc"},
  {"i":"holosun-ronin-aems-max","b":"Holosun","m":"Ronin AEMS Max","u":"L","t":"Rotpunkt","bat":"CR2032","w":232,"L":80,"B":49.5,"H":63.5,"dn":"mit Montage","fp":"Picatinny (Lower 1/3)","dot":"2 MOA Punkt + 65 MOA Kreis (MRS)","life":"50.000 h","ip":"IPX8","n":"geschlossen, Solar-Failsafe, großes Fenster","conv":1,"s":"holosun.com/products/ronin-aems-max-rd"},
  {"i":"holosun-scs-carry","b":"Holosun","m":"SCS Carry","u":"K","t":"Rotpunkt","bat":"Akku (intern/Solar)","w":30,"L":40.6,"B":25.4,"H":24.1,"fp":"Holosun K","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"20.000 h","ip":"IPX8","n":"geschlossen, solar geladen, Platte RMSc auf K im Lieferumfang","conv":1,"s":"holosun.com/products/scs-carry-gr"},
  {"i":"holosun-scs-pdp","b":"Holosun","m":"SCS PDP","u":"K","t":"Rotpunkt","bat":"Akku (intern/Solar)","w":38,"L":50.8,"B":26.7,"H":24.1,"fp":"Direktmontage Walther PDP 2.0","dot":"2 MOA Punkt + 32 MOA Kreis (MRS)","life":"20.000 h","ip":"IP67","n":"solar geladen","conv":1,"s":"holosun.com/products/scs-pdp-gr"},
  {"i":"leupold-deltapoint-pro-2-5-moa","b":"Leupold","m":"DeltaPoint Pro (2,5 MOA)","u":"K","t":"Rotpunkt","bat":"CR2032","w":57,"L":45.7,"fp":"DeltaPoint Pro","dot":"2,5 MOA Punkt","clk":"1 MOA","life":"1.600 h (niedrig) / 1.000 h (mittel) / 300 h (hoch)","n":"Verstellbereich 60 MOA; Länge als 'Total Length' angegeben","conv":1,"s":"leupold.com/deltapoint-pro-red-dot"},
  {"i":"leupold-freedom-rds-1x34-1-moa-mit-montage","b":"Leupold","m":"Freedom RDS 1x34 (1 MOA, mit Montage)","u":"L","t":"Rotpunkt","bat":"CR2032","w":196,"L":137.9,"fp":"Picatinny (mitgelieferte Montage)","dot":"1 MOA Punkt","clk":"1/4 MOA","life":"1.600 h (niedrig) / 1.000 h (mittel) / 300 h (hoch)","n":"Gewicht laut Spezifikation 6,9 oz; Beschreibung nennt 7,2 oz ohne Montage mit Batterie (Angaben uneinheitlich)","conv":1,"s":"leupold.com/freedom-rds-black-1x34-red-dot-w-mount"},
  {"i":"leupold-lco-pro-f2","b":"Leupold","m":"LCO Pro F2","u":"L","t":"Rotpunkt","bat":"CR123A","w":272,"L":88.9,"fp":"Picatinny","dot":"65-MOA-Kreis mit Punkt (weitere Reticle-Optionen)","clk":"1/2 MOA","life":"30.000 h (mittlere Stufe)","n":"Verstellbereich 100 MOA; Seite nennt Dichtigkeit getestet bis 33 ft","conv":1,"s":"leupold.com/lco-pro-f2"},
  {"i":"leupold-mark-5hd-2-10x30-m5c3-ffp-tmr","b":"Leupold","m":"Mark 5HD 2-10x30 (M5C3, FFP, TMR)","u":"L","t":"ZF","bat":"keine","w":680,"L":284.5,"dot":"TMR","mag":"2–10×30","tube":"35 mm","plane":"FFP","clk":"0,1 MIL","er":"91 mm (niedrig) / 94 mm (hoch)","fov":"17,6–3,5 m auf 100 m (10°–2°)","n":"Verstellbereich 165 MOA hoch / 80 MOA seitlich; Parallaxe Seitenrad ab 40 yd; nicht beleuchtet (laut Seite 'Illuminated Reticle: No')","conv":1,"s":"leupold.com/mark-5hd-2-10x30-m5c3-ffp-tmr-riflescope"},
  {"i":"leupold-mark-5hd-3-6-18x44-m5c3-ffp-pr2-mil","b":"Leupold","m":"Mark 5HD 3.6-18x44 (M5C3, FFP, PR2-MIL)","u":"L","t":"ZF","bat":"keine","w":737,"L":307.3,"dot":"PR2-MIL","mag":"3,6–18×44","tube":"35 mm","plane":"FFP","clk":"0,1 MIL","er":"89 mm (niedrig) / 97 mm (hoch)","fov":"9,4–1,9 m auf 100 m (5,4°–1,1°)","n":"Verstellbereich 100 MOA hoch / 80 MOA seitlich; Parallaxe Seitenrad ab 50 yd; nicht beleuchtet (laut Seite 'Illuminated Reticle: No')","conv":1,"s":"leupold.com/mark-5hd-3-6-18x44-m5c3-ffp-pr2-mil-riflescope"},
  {"i":"leupold-mark-5hd-5-25x56-m5c3-ffp-pr2-mil","b":"Leupold","m":"Mark 5HD 5-25x56 (M5C3, FFP, PR2-MIL)","u":"L","t":"ZF","bat":"keine","w":850,"L":398.8,"dot":"PR2-MIL","mag":"5–25×56","tube":"35 mm","plane":"FFP","clk":"0,1 MIL","er":"91 mm (niedrig) / 97 mm (hoch)","fov":"6,8–1,4 m auf 100 m (3,9°–0,8°)","n":"Verstellbereich 120 MOA hoch / 60 MOA seitlich; Parallaxe Seitenrad ab 50 yd; nicht beleuchtet (laut Seite 'Illuminated Reticle: No')","conv":1,"s":"leupold.com/mark-5hd-5-25x56-m5c3-ffp-pr2-mil-riflescope"},
  {"i":"noblex-nv-1x23-os-glock-mos","b":"Noblex","m":"NV 1x23 OS Glock MOS","u":"K","t":"Rotpunkt","w":25,"L":49,"B":27,"H":22,"fp":"Glock MOS","dot":"4 MOA rot oder grün","n":"Art.-Nr. 55800/55801","st":"noblex.de Produktkatalog (PDF)"},
  {"i":"noblex-sight-ii-plus-nv-1x25-os","b":"Noblex","m":"sight II plus (NV 1x25 OS)","u":"K","t":"Rotpunkt","bat":"CR2032","w":25,"L":46,"B":25.4,"H":23.7,"dot":"3,5 MOA oder 7 MOA","n":"Befestigungsschrauben M3×8 Torx laut Anleitung; Anzugsmoment nicht genannt; Art.-Nr. 55701/55711","st":"noblex.de Produktkatalog (PDF)"},
  {"i":"noblex-sight-ii-plus-ipsc-nv-1x25-os-ipsc","b":"Noblex","m":"sight II plus IPSC (NV 1x25 OS IPSC)","u":"K","t":"Rotpunkt","bat":"CR2032","w":25,"L":46,"B":25.4,"H":24.3,"n":"Art.-Nr. 55731/55732","st":"noblex.de Produktkatalog (PDF)"},
  {"i":"noblex-sight-ii-plus-le-nv-1x25-os-le","b":"Noblex","m":"sight II plus LE (NV 1x25 OS LE)","u":"KL","t":"Rotpunkt","w":25,"fp":"Weaver/Picatinny (mit Montage)","n":"mit Montage 42 g; Art.-Nr. 55713/55712 und 55723/55722","st":"noblex.de Produktkatalog (PDF)"},
  {"i":"noblex-sight-iii-nv-1x30-os","b":"Noblex","m":"sight III (NV 1x30 OS)","u":"K","t":"Rotpunkt","bat":"CR2032","w":36,"L":46,"B":32,"H":31.4,"dot":"3,5 MOA","n":"Art.-Nr. 55770","st":"noblex.de Produktkatalog (PDF)"},
  {"i":"osight-3-moa-original","b":"Osight","m":"3 MOA (Original)","u":"K","t":"Rotpunkt","bat":"Akku (USB)","w":60,"dt":"45 mm lang; für Breite und Höhe nennen Händler 30 mm und 32,8 mm, ordnen sie aber unterschiedlich zu","dn":"Das Gewicht gilt für das Visier mit Akku, ohne Ladecover.","fp":"RMR (407c/507c)","dot":"3 MOA Punkt (rot oder grün)","clk":"1 MOA","life":"über 70.000 h (niedrigste Stufe)","ip":"IPX6 (Ladecover IPX4)","ill":"10 Tag- und 2 Nachtsicht-Stufen","win":"24 × 21,5 mm","tq":[[1.92,"Befestigungsschrauben (je Schraube)","Osight: Schrauben mit blauem Schraubensicherungsmittel (Loctite) einsetzen","17 in-lbs"]],"n":"Erstes Osight-Modell, Vorgänger des Osight X. Händler führen es als „Osight Reflex Sight 3 MOA“ in Rot (RD) und Grün (GN). Auf osight.com ist es mit Stand 11.12.2026 nicht gelistet, die Olight-Shopseiten führen es noch. Fest eingebauter Akku, geladen über das magnetische Ladecover (USB-C, 50 g). Stellweg ±45 MOA.","v":"Olight-Shopseite (Anzugsmoment, Fenster, Laufzeit, Absehen); Gewicht, Maße, Schutzart und Stellweg von Händlerseiten (dlttrading.com, focuscamera.com, evike.com, bhphotovideo.com), nicht direkt vom Hersteller belegt","conv":1,"s":"ca.olight.com/store/osight-3-moa-with-magnetic-charging-cover"},
  {"i":"osight-c","b":"Osight","m":"C","u":"K","t":"Rotpunkt","bat":"CR1632","w":42,"L":45,"B":30,"H":30,"fp":"RMR","dot":"3 MOA Punkt und 32 MOA Kreis (rot oder grün)","clk":"1 MOA","life":"100.000 h (rot) / 130.000 h (grün), Stufe 3, nur Punkt","ip":"IPX6","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"24 × 19 mm","tq":[[1.69,"Befestigungsschrauben M3 und 4-40 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben 6-32 und 6-40 (je Schraube)","","17 in-lbs"]],"n":"Offenes Visier. Batterie seitlich wechselbar, ohne die Optik abzunehmen. Stellweg ±45 MOA, Gehäuse 7075-Aluminium. Arbeitstemperatur −30 bis 60 °C, Lagertemperatur −40 bis 70 °C.","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-c-open-reflex-optic-red-circle-dot.html"},
  {"i":"osight-k","b":"Osight","m":"K","u":"K","t":"Rotpunkt","bat":"CR1620","w":29,"L":40.4,"B":25,"H":25,"fp":"RMSc","dot":"6 MOA Punkt (rot oder grün)","clk":"1 MOA","life":"63.000 h (Stufe 3)","ip":"IPX6","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"21 × 14 mm","tq":[[1.69,"Befestigungsschrauben M3 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben M4 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-32 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-40 (je Schraube)","","17 in-lbs"]],"n":"Offenes Visier. Batterie seitlich wechselbar. Stellweg ±35 MOA, Gehäuse 7075-Aluminium. Arbeitstemperatur −30 bis 60 °C, Lagertemperatur −40 bis 70 °C. Die Zahlen stammen von der Seite der roten Variante.","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-k-open-reflex-optic-red-6-moa-dot.html"},
  {"i":"osight-r","b":"Osight","m":"R","u":"L","t":"Rotpunkt","bat":"CR2032","wm":190,"L":69,"B":36,"H":64,"dn":"Das Gewicht gilt laut Quelle mit Standardmontage und Batterie. Zum Bezug der Maße nennt die Quelle nichts.","fp":"Micro T1/T2 (Montage mitgeliefert)","dot":"2 MOA Punkt, 65 MOA Kreis oder Kreis mit Punkt (rot)","clk":"0,5 MOA","life":"83.000 h (Stufe 5)","ip":"IPX8","ill":"9 Tag- und 3 Nachtsicht-Stufen","win":"28 × 22 mm","tq":[[1.36,"Schrauben M3 (je Schraube)","Wofür die Schrauben gedacht sind, nennt die Quelle nicht","12 in-lbs"],[4.86,"Schrauben M5 (je Schraube)","Wofür die Schrauben gedacht sind, nennt die Quelle nicht","43 in-lbs"]],"n":"Mitgelieferte Montage: Höhe der optischen Achse 1,535 in (39 mm); Montagen mit 1,21 in (31 mm) und 1,93 in (49 mm) werden als weitere Optionen erwähnt. Stellweg ±50 MOA, Gehäuse 7075-T6, Wellenlänge 650 nm. Arbeitstemperatur −30 bis 60 °C, Lagertemperatur −40 bis 70 °C. Die Batterie CR2032 liegt bei.","v":"Spezifikationstabelle auf freedomgorilla.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"freedomgorilla.com/products/osight-r-enclosed-red-dot-sight-2-moa-dot-65-moa-circle-multi-reticle-micro-t1-t2-footprint"},
  {"i":"osight-s","b":"Osight","m":"S","u":"K","t":"Rotpunkt","bat":"Akku (USB)","w":27.5,"L":40.4,"B":24.9,"H":24.6,"dn":"Gewicht und Maße gelten für das Visier mit Akku, ohne Ladecover.","fp":"RMSc","dot":"2 MOA Punkt und 32 MOA Kreis (rot)","clk":"1 MOA","life":"21.900 h (Stufe 3, nur Punkt)","ip":"IPX7 (Ladecover IPX4)","ill":"10 Tag- und 2 Nachtsicht-Stufen","win":"21 × 14 mm","tq":[[1.69,"Befestigungsschrauben M3 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben M4 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-32 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-40 (je Schraube)","","17 in-lbs"]],"n":"Enclosed-Visier. Gehäuse aus „OAL™“ (Materialbezeichnung der Quelle). Fest eingebauter Akku (46 mAh), geladen über das magnetische Ladecover (USB-C, Akku 220 mAh, 33 g, 42 × 30 × 38 mm). Wellenlänge 650 nm. Stellweg ±35 MOA. Arbeitstemperatur 0 bis 45 °C, Lagertemperatur −20 bis 60 °C.","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-s-rechargeable-2-moa-red-dot-sight.html"},
  {"i":"osight-se","b":"Osight","m":"SE","u":"K","t":"Rotpunkt","bat":"CR1620","w":27.5,"L":40.4,"B":25,"H":24.7,"fp":"RMSc","dot":"2 MOA Punkt, 32 MOA Kreis oder beides (rot oder grün)","clk":"1 MOA","life":"75.000 h (Stufe 3, nur 2-MOA-Punkt; grün 100.000 h)","ip":"IPX7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"21 × 14 mm","tq":[[1.69,"Befestigungsschrauben M3 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben M4 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-32 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-40 (je Schraube)","","17 in-lbs"]],"n":"Batterie seitlich wechselbar, ohne die Optik abzunehmen. Stellweg ±35 MOA, Gehäuse 7075-Aluminium. Arbeitstemperatur −30 bis 60 °C. Seit November 2026 auch als Cerakote-Variante in Flat Dark Earth (FDE).","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-se-enclosed-optic-with-rmsc-footprint/"},
  {"i":"osight-se-6-moa","b":"Osight","m":"SE 6 MOA","u":"K","t":"Rotpunkt","bat":"CR1620","w":27.5,"L":40.4,"B":25,"H":24.7,"fp":"RMSc","dot":"6 MOA Punkt (rot oder grün)","clk":"1 MOA","life":"75.000 h (Stufe 3, nur Punkt)","ip":"IPX7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"21 × 14 mm","tq":[[1.69,"Befestigungsschrauben M3 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben M4 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-32 (je Schraube)","","17 in-lbs"],[1.92,"Befestigungsschrauben 6-40 (je Schraube)","","17 in-lbs"]],"n":"Wie die SE, aber mit 6-MOA-Punkt statt Punkt und Kreis. Händler führen sie in Rot und in Grün; die Zahlen stammen von der Seite der grünen Variante (Wellenlänge 530 nm). Batterie seitlich wechselbar. Stellweg ±35 MOA, Gehäuse 7075-Aluminium. Arbeitstemperatur −30 bis 60 °C, Lagertemperatur −30 bis 70 °C.","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osightse-6moa-greendot-enclosed-optic-sight.html"},
  {"i":"osight-se-dpp","b":"Osight","m":"SE DPP","u":"K","t":"Rotpunkt","bat":"CR1620","w":38,"L":46.4,"B":28.5,"H":28.2,"fp":"DPP (DeltaPoint Pro)","dot":"2 MOA Punkt, 32 MOA Kreis oder beides (rot)","clk":"1 MOA","life":"75.000 h (Stufe 3, nur 2-MOA-Punkt)","ip":"IPX7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"23 × 18 mm","n":"Batterie seitlich wechselbar, Gehäuse 7075-T6. Stellweg ±35 MOA. Ein Anzugsmoment nennt keine der beiden Quellen.","v":"Osight-Shopseite (Batterie, Fenster, Absehen, Footprint); alle Zahlen (Gewicht, Maße, Laufzeit, Schutzart, Stellweg, Helligkeitsstufen) von der Händlerseite freedomgorilla.com, nicht direkt vom Hersteller belegt","s":"freedomgorilla.com/products/osight-se-dpp-red-dot-mrs-reticle-with-side-loading-battery-dpp-footprint"},
  {"i":"osight-se-mos","b":"Osight","m":"SE MOS","u":"K","t":"Rotpunkt","bat":"CR1632","fp":"Glock MOS (Direktmontage, ohne Adapterplatte)","dot":"2 MOA Punkt, 32 MOA Kreis oder beides","life":"140.000 h (Stufe 3, nur 2-MOA-Punkt)","ip":"IPX7","win":"21 × 14 mm","n":"Für vollgroße Glock-MOS-Schlitten; der Hersteller nennt G17 MOS, G19 MOS und G47 MOS. Batterie seitlich wechselbar, Gehäuse 7075-T6. Gewicht, Maße und Anzugsmoment nennt Osight nicht. Nur ein Händler nennt rund 1,6 oz (45 bis 46 g, die Angaben schwanken), 2,44 × 1,02 × 1,10 in (62 × 26 × 28 mm) und 8 Tag- plus 2 Nachtsicht-Stufen, vom Hersteller nicht bestätigt. Laut diesem Händler passt sie nicht auf G43X und G48 (schmale Schlitten) und nicht auf Gen6 ORS.","v":"Osight-Shopseite und Olight-Blog (Batterie, Absehen, Fenster, Laufzeit, Schutzart, Material)","s":"ca.olight.com/blog/one-less-layer-inside-the-osight-se-mos"},
  {"i":"osight-x","b":"Osight","m":"X","u":"K","t":"Rotpunkt","bat":"Akku (USB)","w":46,"L":45,"B":30,"H":33,"dn":"Gewicht und Maße gelten für das Visier mit Akku, ohne Ladecover.","fp":"RMR","dot":"3 MOA Punkt, 32 MOA Kreis oder beides (rot oder grün)","clk":"1 MOA","life":"57.000 h (Stufe 3, nur Punkt); 228.000 h mit Ladecover","ip":"IPX6 (Ladecover IPX4)","ill":"10 Tag- und 2 Nachtsicht-Stufen","win":"24 × 21,5 mm","tq":[[1.69,"Befestigungsschrauben M3 und 4-40 (je Schraube)","","15 in-lbs"],[1.92,"Befestigungsschrauben 6-32 und 6-40 (je Schraube)","","17 in-lbs"]],"n":"Offenes Visier. Gehäuse aus „OAL™“ (Materialbezeichnung der Quelle). Fest eingebauter Akku, geladen über das magnetische Ladecover (USB-C, 50 g, 47 × 35 × 44 mm). Stellweg ±45 MOA. Arbeitstemperatur 0 bis 45 °C, Lagertemperatur −20 bis 60 °C.","v":"Spezifikationstabelle auf lapolicegear.com; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-x-rechargeable-3-moa-red-dot-sight.html"},
  {"i":"osight-xe-amrs","b":"Osight","m":"XE AMRS","u":"K","t":"Rotpunkt","bat":"CR1632","w":51,"L":48.5,"B":30.5,"H":29.5,"fp":"RMR","dot":"2 MOA Punkt, 2 + 32 MOA, 6 MOA Punkt, 6 + 32 MOA oder 32 MOA Kreis (rot)","clk":"1 MOA","life":"105.000 h (Stufe 3, nur 2-MOA-Punkt)","ip":"IPX7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"23 × 18 mm","n":"Eingebaute klappbare Notvisierung (CBRS). Batterie seitlich wechselbar, ohne die Optik abzunehmen. Stellweg ±45 MOA, Gehäuse 7075-T6, Wellenlänge 660 nm. Lagertemperatur −40 bis 70 °C. Ein Anzugsmoment nennt die Quelle nicht.","v":"Osight-Shopseite (Batterie, Absehen, Notvisierung); alle Zahlen aus der Spezifikationstabelle auf lapolicegear.com, nicht direkt vom Hersteller belegt","s":"lapolicegear.com/osight-xe-amrs-enclosed-red-dot-sight.html"},
  {"i":"osight-xe-gn","b":"Osight","m":"XE GN","u":"K","t":"Rotpunkt","bat":"CR1632","w":51,"L":48.5,"B":30,"H":29.5,"dn":"Das Gewicht gilt mit eingesetzter Batterie.","fp":"RMR","dot":"2 MOA Punkt, 32 MOA Kreis oder beides (grün)","clk":"1 MOA","life":"170.000 h (Stufe 3, 2-MOA-Punkt); 134.000 h (nur Kreis); 122.000 h (Kreis mit Punkt)","ip":"IPX7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"23 × 18 mm","tq":[[1.69,"Untergrenze der von Osight empfohlenen Spanne 15 bis 17 in-lbs","Nicht dauerhaftes (blaues) Schraubensicherungsmittel verwenden; Angabe aus dem Testbericht von The Truth About Guns","15 in-lbs"],[1.92,"Obergrenze der von Osight empfohlenen Spanne 15 bis 17 in-lbs","Nicht dauerhaftes (blaues) Schraubensicherungsmittel verwenden; Angabe aus dem Testbericht von The Truth About Guns","17 in-lbs"]],"n":"Grüne Variante der XE, ohne klappbare Notvisierung (CBRS). Batterie seitlich wechselbar, ohne die Optik abzunehmen; nach 3 Minuten ohne Bewegung schaltet das Visier ab. Stellweg ±45 MOA, Gehäuse 7075-T6, Wellenlänge 520 nm. Vorgestellt am 16.11.2026.","v":"Osight-Shopseite (Batterie, Fenster, Absehen, Footprint); alle übrigen Werte aus Testberichten (rifleconfigurator.com, The Firearm Blog, The Truth About Guns), nicht direkt vom Hersteller belegt","conv":1,"s":"osight.com/store/xe-series"},
  {"i":"osight-xr","b":"Osight","m":"XR","u":"K","t":"Rotpunkt","bat":"Akku (USB)","w":48,"L":48.7,"B":30,"H":29.5,"dn":"Gewicht und Maße gelten für das Visier mit Akku, ohne Ladecover.","fp":"RMR (407c/507c)","dot":"2 MOA Punkt, 2 + 32 MOA, 6 MOA Punkt, 6 + 32 MOA oder 32 MOA Kreis (rot)","clk":"1 MOA","life":"54.000 h (nur 2-MOA-Punkt); 324.000 h mit Ladecover","ip":"IPX7 (Ladecover IPX4)","ill":"8 Tag- und 3 Nachtsicht-Stufen","win":"23 × 18 mm","tq":[[1.69,"Befestigungsschrauben M3 und 4-40 (je Schraube)","Anleitung: mittelfestes (blaues) Schraubensicherungsmittel verwenden","15 in-lbs"],[1.92,"Befestigungsschrauben 6-32 und 6-40 (je Schraube)","Anleitung: mittelfestes (blaues) Schraubensicherungsmittel verwenden","17 in-lbs"]],"n":"Eingebaute klappbare Notvisierung (CBRS). Fest eingebauter Akku (89 mAh), geladen über das magnetische Ladecover (USB-C, Akku 800 mAh, 55 g, 51 × 36 × 42 mm). Stellweg ±45 MOA, Gehäuse 7075-T6, Wellenlänge 660 nm. Arbeitstemperatur 0 bis 45 °C, Lagertemperatur −20 bis 60 °C.","v":"Spezifikationstabelle auf lapolicegear.com, der Hinweis zum Schraubensicherungsmittel aus der XR-Anleitung; die Osight-Shopseite nennt Gewicht, Maße und Anzugsmoment nicht, die Zahlen sind daher nicht direkt vom Hersteller belegt","conv":1,"s":"lapolicegear.com/olight-osight-xr-weapon-sight.html"},
  {"i":"shield-rmsc-reflex-mini-sight-compact","b":"Shield","m":"RMSc Reflex Mini Sight Compact","u":"K","t":"Rotpunkt","bat":"CR2032","w":16.2,"L":40.8,"B":23,"H":22.8,"dn":"Gewicht ohne Batterie","fp":"Shield (RMSc-Footprint)","dot":"4 MOA oder 8 MOA","life":"20.000 h bei durchschnittlichem Tageslicht","ip":"IP67","s":"shieldsights.com/portfolio-posts/reflex-mini-sight-compact"},
  {"i":"shield-rmssc-reflex-mini-sight-sub-compact","b":"Shield","m":"RMSsc Reflex Mini Sight Sub Compact","u":"K","t":"Rotpunkt","bat":"CR1632","w":16.1,"L":40.8,"B":19,"H":21.5,"dn":"Gewicht ohne Batterie","fp":"Shield (RMSsc-Footprint)","dot":"4 MOA oder 8 MOA","life":"9.000 h bei durchschnittlichem Tageslicht","ip":"IP67","s":"shieldsights.com/portfolio-posts/rmssc"},
  {"i":"sig-sauer-romeo1-pro","b":"Sig Sauer","m":"Romeo1 Pro","u":"K","t":"Rotpunkt","bat":"CR1632","x":1},
  {"i":"sig-sauer-romeo5-1x20mm","b":"Sig Sauer","m":"ROMEO5 1x20mm","u":"L","t":"Rotpunkt","bat":"CR2032","w":145,"L":62.7,"B":38.1,"H":38.6,"dn":"Gewicht laut Anleitung mit 1,41-Zoll-Riser-Montage und Batterie (Webseite: 5,1 oz)","fp":"M1913 Picatinny (Riser-Montage im Lieferumfang)","dot":"2 MOA rot","life":"40.000 h (mit MOTAC)","ip":"IPX-7","ill":"8 Tag- und 2 Nachtsicht-Stufen","win":"Öffnung 20 mm","n":"Verstellweg laut Webseite 100 MOA, laut Anleitung mindestens ±40 MOA","s":"sigsauer.com/romeo5-1x20-mm.html"},
  {"i":"sig-sauer-romeo5-gen-ii-1x20mm","b":"Sig Sauer","m":"ROMEO5 GEN II 1x20mm","u":"L","t":"Rotpunkt","bat":"CR2032","w":155,"dn":"Gewicht laut Anleitung für Standard- und Elite-Modelle (Webseite: 5,5 oz); hohe Modelle 159 g","fp":"M1913 I-BEAM-Montage","dot":"2 MOA, rot oder grün","life":"40.000 h (mit MOTAC)","ip":"IPX-7","ill":"10 Tag- und 2 Nachtsicht-Stufen","n":"Verstellweg 100 MOA","s":"sigsauer.com/romeo5-gen-ii-1x20-mm-2.html"},
  {"i":"sig-sauer-romeo5-gen-ii-elite-1x20mm","b":"Sig Sauer","m":"ROMEO5 GEN II ELITE 1x20mm","u":"L","t":"Rotpunkt","bat":"CR2032","w":155,"L":69.7,"B":39.6,"dn":"Gewicht laut Anleitung ohne Batterie (Webseite: 5,5 oz)","fp":"M1913 I-BEAM-Montage","dot":"Quad Ballistic Circle Dot 2.0","life":"40.000 h (mit MOTAC)","ip":"IPX-7","ill":"12 Stufen (10 Tag + 2 Nachtsicht)","s":"sigsauer.com/romeo5-gen-ii-elite-1x20mm-1-41-absolute-co-witness-mount.html"},
  {"i":"sig-sauer-romeo-x-compact","b":"Sig Sauer","m":"ROMEO-X Compact","u":"K","t":"Rotpunkt","bat":"CR1632","L":41,"B":31,"H":23.9,"fp":"RX Compact (Shield RMSc)","dot":"3 MOA, 6 MOA oder Circle-Dot","life":"20.000 h","ip":"IPX-7","win":"Objektiv 24 mm","n":"Verstellweg 80 MOA; 12 Tag- und 3 Nachtsicht-Stufen","s":"sigsauer.com/romeo-x-compact.html"},
  {"i":"sig-sauer-romeo-x-pro","b":"Sig Sauer","m":"ROMEO-X Pro","u":"K","t":"Rotpunkt","bat":"CR1632","w":32.6,"L":46.5,"H":23.9,"fp":"RX Pro (DeltaPoint-Pro-Footprint)","dot":"3 MOA, 6 MOA oder Circle-Dot","life":"20.000 h","win":"Objektiv 24 mm","n":"Gewicht steht auf der Herstellerseite unter 'Overall Width' (vermutlich Etikettenfehler); Verstellweg 80 MOA","s":"sigsauer.com/romeo-x-pro.html"},
  {"i":"trijicon-mgrs-3x-magnifier","b":"Trijicon","m":"MGRS 3x Magnifier","u":"L","t":"Magnifier","bat":"keine","w":158.5,"mag":"3×","er":"63,5 mm","ip":"20 m wasserdicht","win":"Objektiv 24 mm","n":"40 MOA Verstellweg; Montage separat (MGRS MAG Mount AC32072)","s":"trijicon.com/products/details/ta50-c-400301"},
  {"i":"trijicon-mro-hd-1x25","b":"Trijicon","m":"MRO HD 1x25","u":"L","t":"Rotpunkt","bat":"CR2032","w":130.4,"L":73.7,"B":43.2,"H":50.8,"dot":"2,0 MOA Punkt mit 68-MOA-Ring","life":"2,5 Jahre (nur Punkt, Stufe 5 von 8)","ip":"30 m wasserdicht","win":"Objektiv 25 mm","n":"70 MOA Verstellbereich; ohne Montage geliefert (Variantenseite)","s":"trijicon.com/products/details/mro-c-2200050"},
  {"i":"trijicon-mro-hd-patrol-1x25","b":"Trijicon","m":"MRO HD Patrol 1x25","u":"L","t":"Rotpunkt","bat":"CR2032","w":141.8,"L":110.5,"B":43.2,"H":50.8,"dot":"2,0 MOA Punkt mit 68-MOA-Ring","clk":"0,5 MOA","life":"2,5 Jahre (nur Punkt, Stufe 5 von 8)","ip":"30 m wasserdicht","win":"Objektiv 25 mm","n":"70 MOA Verstellbereich","s":"trijicon.com/products/details/mro-c-2200107"},
  {"i":"trijicon-mro-sd-1x25","b":"Trijicon","m":"MRO SD 1x25","u":"L","t":"Rotpunkt","bat":"CR2032","w":136.1,"L":73.7,"B":43.2,"H":53.3,"dot":"2,0 MOA Punkt","clk":"0,5 MOA","life":"3 Jahre (Stufe 5 von 8)","ip":"30 m wasserdicht","win":"Objektiv 25 mm","n":"70 MOA Verstellbereich","s":"trijicon.com/products/details/mro-c-2200300"},
  {"i":"trijicon-rcr-3-25-moa","b":"Trijicon","m":"RCR (3,25 MOA)","u":"K","t":"Rotpunkt","bat":"CR2032","w":55.3,"L":45.7,"B":30.5,"H":33,"fp":"RMR","dot":"3,25 MOA Punkt","clk":"1 MOA","life":"über 6 Jahre Dauerbetrieb (Stufe 5 von 10)","ip":"20 m wasserdicht","n":"150 MOA Gesamtverstellweg; Capstan-Schrauben, Anzugsmoment nicht auf der Seite","s":"trijicon.com/products/details/rcr1-c-3300001"},
  {"i":"trijicon-rmr-dual-illuminated-9-moa","b":"Trijicon","m":"RMR Dual Illuminated (9 MOA)","u":"K","t":"Rotpunkt","bat":"keine","w":34,"L":45.7,"B":27.9,"H":25.4,"fp":"RMR","dot":"9,0 MOA Punkt (Tritium/Faser)","clk":"1 MOA","ip":"20 m wasserdicht","tq":[[1.69,"Befestigungsschrauben (Optik auf Montage)","Herstellerempfehlung laut RMR-Handbuch","15 in-lbs"]],"n":"Seite nennt Batterielebensdauer 'N/A'; für Glock MOS, Springfield OSP, Walther PDP, HK VP9 OR ist ein RMR-Montagekit nötig","conv":1,"s":"trijicon.com/products/details/rm05"},
  {"i":"trijicon-rmr-hd-3-25-moa-55-moa-ring","b":"Trijicon","m":"RMR HD (3,25 MOA + 55-MOA-Ring)","u":"K","t":"Rotpunkt","bat":"CR2032","w":47.9,"L":54.6,"B":32.3,"H":30.2,"fp":"RMR","dot":"3,25 MOA Punkt mit wählbarem 55-MOA-Ring","clk":"1 MOA","life":"über 3 Jahre Dauerbetrieb (Stufe 5, nur Punkt)","ip":"20 m wasserdicht","n":"135 MOA Gesamtverstellweg","s":"trijicon.com/products/details/rmhd2-c-3200002"},
  {"i":"trijicon-rmr-type-2-adjustable-led-rot-3-25-moa","b":"Trijicon","m":"RMR Type 2 Adjustable LED (rot, 3,25 MOA)","u":"K","t":"Rotpunkt","bat":"CR2032","w":34,"L":45.7,"B":27.9,"H":25.4,"fp":"RMR (identisch zum RMR Type 1)","dot":"3,25 MOA Punkt, rot","clk":"1 MOA","life":"über 4 Jahre Dauerbetrieb (Stufe 4 von 8)","ip":"20 m wasserdicht","tq":[[1.69,"Befestigungsschrauben (Optik auf Montage)","Herstellerempfehlung laut RMR-Handbuch","15 in-lbs"]],"conv":1,"s":"trijicon.com/products/details/rm06-c-700672"},
  {"i":"trijicon-rmrcc-3-25-moa","b":"Trijicon","m":"RMRcc (3,25 MOA)","u":"K","t":"Rotpunkt","bat":"CR2032","w":28.4,"L":45.7,"B":24.1,"H":24.6,"fp":"eigener RMRcc-Footprint","dot":"3,25 MOA Punkt, rot","clk":"3 MOA je Klick","life":"über 4 Jahre Dauerbetrieb (Stufe 4 von 8)","ip":"20 m wasserdicht","n":"150 MOA Gesamtverstellweg; Befestigungsschrauben #5-40 UNC × 0,25\" laut Seite, Anzugsmoment nicht genannt","s":"trijicon.com/products/details/cc06-c-3100001"},
  {"i":"trijicon-sro-2-5-moa","b":"Trijicon","m":"SRO (2,5 MOA)","u":"K","t":"Rotpunkt","bat":"CR2032","w":45.4,"L":55.9,"B":33,"H":35.6,"fp":"RMR","dot":"2,5 MOA Punkt, rot","clk":"1 MOA","life":"über 3 Jahre Dauerbetrieb (Stufe 4 von 8)","ip":"3 m wasserdicht","n":"150 MOA Gesamtverstellweg; Schrauben #6-32 Torx laut Seite, Anzugsmoment nicht genannt","s":"trijicon.com/products/details/sro2-c-2500002"},
  {"i":"vector-optics-scff-22-veyron-4-16x44ffp","b":"Vector Optics","m":"SCFF-22 Veyron 4-16x44FFP","u":"L","t":"ZF","w":530,"L":270,"dot":"Etched MPR-4","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"90–85 mm","fov":"8,7–2,2 m auf 100 m","conv":1,"s":"vectoroptics.de/products/vector-optics-scff-22-veyron-4-16x44ffp"},
  {"i":"vector-optics-scff-28-continental-x6-3-18x50ffp-vct-34","b":"Vector Optics","m":"SCFF-28 Continental x6 3-18x50FFP VCT-34","u":"L","t":"ZF","bat":"CR2032","w":820,"L":338,"dot":"VCT-34FFP","mag":"3–18×50","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"12,4–2 m","ill":"beleuchtet Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-28-continental-x6-3-18x50-vct-34ffp"},
  {"i":"vector-optics-scff-29-continental-x6-4-24x56ffp-vct-34","b":"Vector Optics","m":"SCFF-29 Continental x6 4-24x56FFP VCT-34","u":"L","t":"ZF","bat":"CR2032","w":780,"L":362,"dot":"VCT-34FFP","mag":"4–24×56","tube":"34 mm","plane":"FFP","clk":"1/10 Mil","er":"100 mm","fov":"9,3–1,5 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-29-continental-x6-4-24x56ffp-vct-34ffp"},
  {"i":"vector-optics-scff-30-continental-x6-5-30x56ffp-vct-34","b":"Vector Optics","m":"SCFF-30 Continental x6 5-30x56FFP VCT-34","u":"L","t":"ZF","bat":"CR2032","w":810,"L":392,"dot":"VCT-34FFP","mag":"5–30×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"7,4–1,2 m","ill":"beleuchtet rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-30-continental-x6-5-30x56-vct-34ffp"},
  {"i":"vector-optics-scff-31-continental-x6-1-6x28ffp","b":"Vector Optics","m":"SCFF-31 Continental x6 1-6x28FFP","u":"L","t":"LPVO","bat":"CR2032","w":550,"L":296,"dot":"VCT-BNW","mag":"1–6×28","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"34–6 m","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-31-continental-x6-1-6x28"},
  {"i":"vector-optics-scff-32-constantine-1-8x24-ffp","b":"Vector Optics","m":"SCFF-32 Constantine 1-8x24 FFP","u":"L","t":"LPVO","w":500,"L":273,"dot":"VOF-EHT","mag":"1–8×24","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"90 mm","fov":"34,73–4,54 m","ill":"11 Stufen beleuchteter Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scff-32-constantine-1-8x24-ffp"},
  {"i":"vector-optics-scff-33-tauron-gen-ii-3-24x56-ffp","b":"Vector Optics","m":"SCFF-33 Tauron Gen II 3-24x56 FFP","u":"L","t":"ZF","bat":"keine","w":1007,"L":348,"dn":"Gewicht ohne Montage","dot":"VTA-5 MIL","mag":"3–24×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"13,69–1,71 m / 7,84–0,97°","s":"vectoroptics.de/products/vector-optics-scff-33-taurus-gen-ii-3-24x56-ffp"},
  {"i":"vector-optics-scff-34-tauron-gen-ii-4-32x56-ffp","b":"Vector Optics","m":"SCFF-34 Tauron Gen II 4-32x56 FFP","u":"L","t":"ZF","bat":"keine","w":1007,"L":360,"dot":"VAT-5 MIL","mag":"4–32×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"10,3–1,28 m","s":"vectoroptics.de/products/vector-optics-scff-34-taurus-gen-ii-4-32x56-ffp"},
  {"i":"vector-optics-scff-35-tauron-5-40x56-ed-genii-ffp","b":"Vector Optics","m":"SCFF-35 Tauron 5-40x56 ED GenII FFP","u":"L","t":"ZF","bat":"CR2032","w":978,"L":365,"dot":"VTA-8 MIL","mag":"5–40×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"8–1 m / 4,58–0,57°","ill":"beleuchtet Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-35-tauron-5-40x56-ed-genii-ffp"},
  {"i":"vector-optics-scff-37-veyron-6-24x44ir-ffp","b":"Vector Optics","m":"SCFF-37 Veyron 6-24x44IR FFP","u":"L","t":"ZF","w":585,"L":297,"dot":"Etched glass MPR-V5","mag":"6–24×44","tube":"30 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"90–85 mm","fov":"5,3–1,3 m","ill":"Center-Dot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-37-veyron-6-24x44ir-ffp"},
  {"i":"vector-optics-scff-38-veyron-4-16x44ir-ffp","b":"Vector Optics","m":"SCFF-38 Veyron 4-16x44IR FFP","u":"L","t":"ZF","w":530,"L":270,"dot":"MPR-V5","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL, 1 cm","er":"90–85 mm","fov":"8,73–2,18 m","ill":"6 Stufen beleuchteter Centerdot","s":"vectoroptics.de/products/vector-optics-scff-38-veyron-4-16x44ir-ffp"},
  {"i":"vector-optics-scff-39-continental-x6-4-24x56-coyote-fde","b":"Vector Optics","m":"SCFF-39 Continental x6 4-24x56 Coyote FDE","u":"L","t":"ZF","bat":"CR2032","w":780,"L":362,"dot":"VEC-MBR","mag":"4–24×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"9,3–1,5 m","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-39-continental-x6-4-24x56-coyote-fde"},
  {"i":"vector-optics-scff-40-continental-x6-4-24x56ffp-vec-mbr","b":"Vector Optics","m":"SCFF-40 Continental x6 4-24x56FFP VEC-MBR","u":"L","t":"ZF","bat":"CR2032","w":780,"L":362,"dot":"VEC-MBR","mag":"4–24×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"9,3–1,5 m","ill":"Rot, 6 Stufen (Center Dot)","s":"vectoroptics.de/products/vector-optics-scff-40-continental-4-24x56ffp"},
  {"i":"vector-optics-scff-41-continental-x6-5-30x56ffp-vec-mbr","b":"Vector Optics","m":"SCFF-41 Continental x6 5-30x56FFP VEC-MBR","u":"L","t":"ZF","bat":"CR2032","w":810,"L":392,"dot":"VEC-MBR","mag":"5–30×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"7,4–1,2 m","ill":"6 Stufen","s":"vectoroptics.de/products/optics-scff-41-continental-5-30x56ffp"},
  {"i":"vector-optics-scff-42-constantin-1-10x24ffp-hd","b":"Vector Optics","m":"SCFF-42 Constantin 1-10x24FFP HD","u":"L","t":"LPVO","w":558,"L":251,"dot":"VCO-2 MIL","mag":"1–10×24","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"38–3,8 m","ill":"11 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scff-42-constantin-1-10x28ffp-hd"},
  {"i":"vector-optics-scff-43-continental-x6-3-18x50ffp","b":"Vector Optics","m":"SCFF-43 Continental x6 3-18x50FFP","u":"L","t":"ZF","w":790,"L":338,"dot":"VEC-MBR","mag":"3–18×50","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"12,5–2,1 m","ill":"6 Stufen Rot beleuchtetes Mittelkreuz","s":"vectoroptics.de/products/vector-optics-scff-43-continental-x6-3-18x50"},
  {"i":"vector-optics-scff-44-orion-pro-max-6-24x50ffp-moa","b":"Vector Optics","m":"SCFF-44 Orion Pro Max 6-24x50FFP MOA","u":"L","t":"ZF","w":759,"L":340,"dot":"VE-RDF","mag":"6–24×50","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"84–80 mm","fov":"5,97–1,49 m","ill":"Rot in 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-44-orion-pro-max-6-24x50-ffp"},
  {"i":"vector-optics-scff-46-tauron-6-24x50-hd-mil","b":"Vector Optics","m":"SCFF-46 Tauron 6-24x50 HD MIL","u":"L","t":"ZF","bat":"CR2032","w":974,"L":355,"dot":"VTA-3 MIL","mag":"6–24×50","tube":"34 mm Monotube","clk":"1/10 MIL","er":"95 mm","fov":"6,98–1,75 m","ill":"6 Stufen, beleuchtet Rot","s":"vectoroptics.de/products/vector-optics-scff-46-tauron-6-24x50-hd-mil"},
  {"i":"vector-optics-scff-49-orion-max-3-18x44ffp-hd","b":"Vector Optics","m":"SCFF-49 Orion MAX 3-18x44FFP HD","u":"L","t":"ZF","bat":"CR2032","w":750,"L":340,"dot":"VOR-4 MIL","mag":"3–18×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"12,7–2,1 m","ill":"6 Stufen einstellbar","s":"vectoroptics.de/products/vector-optics-zielfernrohr-scff-49-orion-max-3-18x44-hd-ffp"},
  {"i":"vector-optics-scff-50-tauron-4-16x44-hd-moa","b":"Vector Optics","m":"SCFF-50 Tauron 4-16x44 HD MOA","u":"L","t":"ZF","bat":"CR2032","w":903,"L":317,"dot":"VTA-4 MOA","mag":"4–16×44","tube":"34 mm Monotube","plane":"FFP","clk":"1/4 MOA","er":"95 mm","fov":"10,5–2,6 m / 6–1,5°","ill":"beleuchtetes Absehen in Rot","s":"vectoroptics.de/products/vector-optics-scff-50-taurus-4-16x44-hd-moa"},
  {"i":"vector-optics-scff-51-tauron-6-24x50-hd-moa","b":"Vector Optics","m":"SCFF-51 Tauron 6-24x50 HD MOA","u":"L","t":"ZF","bat":"CR2032","w":977,"L":352,"dot":"VTA-4 MOA","mag":"6–24×50","tube":"34 mm","clk":"1/4 MOA","er":"~95 mm","ill":"6 Stufen Rot","n":"Herstellerseite nennt 1. und 2. Bildebene widersprüchlich","s":"vectoroptics.de/products/vector-optics-scff-51-tauron-6-24x50-hd-moa"},
  {"i":"vector-optics-scff-57-sentinel-6-24x50-ffp-moa","b":"Vector Optics","m":"SCFF-57 Sentinel 6-24x50 FFP MOA","u":"L","t":"ZF","w":775,"L":369,"dot":"VSE-3 MOA","mag":"6–24×50","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"100 mm","fov":"6,1–1,5 m","ill":"6 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scff-57-sentinel-6-24x50-ffp-moa"},
  {"i":"vector-optics-scff-58-sentinel-5-25x50-hd-ffp","b":"Vector Optics","m":"SCFF-58 Sentinel 5-25x50 HD FFP","u":"L","t":"ZF","bat":"CR2032","w":792,"L":355,"mag":"5–25×50","tube":"30 mm","plane":"FFP","clk":"1/4 MOA","er":"95 mm","fov":"7,7–1,5 m","ill":"beleuchtet rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-58-sentinel-5-25x50-hd-ffp"},
  {"i":"vector-optics-scff-59-orion-pro-max-4-16x44-hd-ffp","b":"Vector Optics","m":"SCFF-59 Orion Pro Max 4-16x44 HD FFP","u":"L","t":"ZF","w":756,"L":343,"dot":"VOR-4 MIL","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"9,6–2,2 m","ill":"in 6 Stufen beleuchteter Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scff-59-orion-pro-max-4-16x44-hd-ffp"},
  {"i":"vector-optics-scff-60-constantine-1-8x24-ffp-rar","b":"Vector Optics","m":"SCFF-60 Constantine 1-8x24 FFP RAR","u":"L","t":"LPVO","w":500,"L":274,"dot":"VCO-1 MIL","mag":"1–8×24","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"90 mm","fov":"34,6–4,5 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scff-60-constantine-1-8x24-ffp-rar"},
  {"i":"vector-optics-scff-61-orion-pro-max-6-24x50-mil-hd-ffp","b":"Vector Optics","m":"SCFF-61 Orion Pro Max 6-24x50 MIL HD FFP","u":"L","t":"ZF","w":756,"L":343,"dn":"Gewicht ohne Montage","dot":"VOR-4 MIL","mag":"6–24×50","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"6,3–1,5 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-61-orion-pro-max-6-24x50-mil-hd-ffp"},
  {"i":"vector-optics-scff-62-continental-x10-1-10x28-ed-rar-c-mil","b":"Vector Optics","m":"SCFF-62 Continental x10 1-10x28 ED RAR-C MIL","u":"L","t":"LPVO","w":651,"L":278,"dn":"Gewicht ohne Montage","dot":"VET-RAR 2","mag":"1–10×28","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"35–3,5 m / 20–2,0°","ill":"rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scff-62-continental-x10-1-10x28-ed-rar-c-mil"},
  {"i":"vector-optics-scff-63-tauron-1-6x24ffp-genii","b":"Vector Optics","m":"SCFF-63 Tauron 1-6x24FFP GenII","u":"L","t":"LPVO","bat":"CR2032","w":539,"L":264,"dot":"VTA - 9 MIL","mag":"1–6×24","tube":"30 mm","plane":"FFP","clk":"0,1 MRAD","er":"100 mm","fov":"38–6,4 m","ill":"beleuchtetes Absehen in Rot, 6 Stufen einstellbar","s":"vectoroptics.de/products/vector-optics-scff-63-tauron-1-6x24ffp-genii"},
  {"i":"vector-optics-scff-64-tauron-3-18x50-ffp-genii","b":"Vector Optics","m":"SCFF-64 Tauron 3-18x50 FFP GenII","u":"L","t":"ZF","bat":"CR2032","w":849,"L":335,"dot":"MPX1","mag":"3–18×50","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"9,19–1,90 m","ill":"beleuchtetes Absehen in Rot, 6 Stufen einstellbar","s":"vectoroptics.de/products/vector-optics-zielfernrohr-scff-64-taurus-3-18x50-ffp-genii"},
  {"i":"vector-optics-scff-65-tauron-4-24x50ffp-gen-ii","b":"Vector Optics","m":"SCFF-65 Tauron 4-24x50FFP Gen II","u":"L","t":"ZF","w":877,"L":370,"dot":"MPX1","mag":"4–24×50","tube":"30 mm","plane":"FFP","clk":"1/10 MIL, 1 cm, 0.1 MRAD","er":"~95 mm","fov":"8,4–1,4 m","s":"vectoroptics.de/products/vector-optics-scff-65-tauron-4-24x50ffp"},
  {"i":"vector-optics-scff-66-tauron-5-30x56-genii-mil","b":"Vector Optics","m":"SCFF-66 Tauron 5-30x56 GenII MIL","u":"L","t":"ZF","bat":"CR2032","w":924,"L":394.5,"dot":"MPX1","mag":"5–30×56","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"6,8–1,2 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-66-taurus-5-30x56-genii-mil"},
  {"i":"vector-optics-scff-67-continental-x6-2-12x44-ctr","b":"Vector Optics","m":"SCFF-67 Continental x6 2-12x44 CTR","u":"L","t":"ZF","bat":"CR2032","w":767,"L":317,"dot":"MPVO VET-CTR 2","mag":"2–12×44","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"20,8–3,6 m","ill":"beleuchtet rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scff-67-continental-x6-2-12x44-ctr"},
  {"i":"vector-optics-scff-69-continental-x6-2-12x44-rar","b":"Vector Optics","m":"SCFF-69 Continental x6 2-12x44 RAR","u":"L","t":"ZF","bat":"CR2032","w":767,"L":317,"dot":"VET-RAR 2","mag":"2–12×44","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"20,8–3,6 m","ill":"beleuchtetes Absehen in Rot, 11 Stufen einstellbar","s":"vectoroptics.de/products/vector-optics-scff-69-continental-x6-2-12x44-rar"},
  {"i":"vector-optics-scff-70-continental-x6-6-36x56ffp","b":"Vector Optics","m":"SCFF-70 Continental x6 6-36x56FFP","u":"L","t":"ZF","bat":"CR2032","w":861,"L":404,"dot":"VEC-MBR2","mag":"6–36×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"7,2–1,2 m","ill":"rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scff-70-continental-x6-6-36x56ffp"},
  {"i":"vector-optics-scff-71-tauron-5-25x56-hd-mil","b":"Vector Optics","m":"SCFF-71 Tauron 5-25x56 HD MIL","u":"L","t":"ZF","bat":"CR2032","w":1023,"L":361,"dot":"VTA-8 MIL","mag":"5–25×56","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"7,85–1,59 m / 4,5–0,91°","ill":"6 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scff-71-tauron-5-25x56-hd-mil"},
  {"i":"vector-optics-scff-72-veyron-genii-3-12x44ffp","b":"Vector Optics","m":"SCFF-72 Veyron GENII 3-12x44FFP","u":"L","t":"ZF","w":629,"L":242,"dot":"Etched VVE-1 MIL","mag":"3–12×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"13,9–3,6 m","ill":"bel. Mittelpunkt, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-72-veyron-genii-3-12x44ffp"},
  {"i":"vector-optics-scff-73-veyron-4-16x44-hd-ctr","b":"Vector Optics","m":"SCFF-73 Veyron 4-16x44 HD CTR","u":"L","t":"ZF","bat":"CR2032","w":645,"L":251,"dot":"VVE-1 MIL","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"10,4–2,8 m / 6,0–1,6°","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-73-veyron-4-16x44-hd-ctr"},
  {"i":"vector-optics-scff-74-veyron-genii-6-24x44-hd-ctr-ffp","b":"Vector Optics","m":"SCFF-74 Veyron GenII 6-24x44 HD CTR FFP","u":"L","t":"ZF","w":655,"L":277,"dot":"VVE-1 MIL","mag":"6–24×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"6,8–1,7 m","ill":"6 Stufen in Rot","s":"vectoroptics.de/products/vector-optics-scff-74-veyron-genii-6-24x44-hd-ctr-ffp"},
  {"i":"vector-optics-scff-75-orion-pro-max-5-30x56-hd-ffp","b":"Vector Optics","m":"SCFF-75 Orion Pro MAX 5-30x56 HD FFP","u":"L","t":"ZF","w":943,"L":348,"dot":"VOR-8 MIL","mag":"5–30×56","tube":"34 mm","plane":"FFP","er":"100 mm","fov":"8–1,2 m / 4,6–0,7°","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-75-orion-pro-max-5-30x56-hd-ffp"},
  {"i":"vector-optics-scff-78-veyron-genii-4-16x44-hd-dcr-ffp","b":"Vector Optics","m":"SCFF-78 Veyron GENII 4-16x44 HD DCR FFP","u":"L","t":"ZF","w":645,"L":251,"dot":"VVE-2 MIL","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL, 1 cm","er":"100 mm","fov":"10,4–2,8 m","ill":"6 Stufen beleuchteter Centerdot","s":"vectoroptics.de/products/vector-optics-scff-78-veyron-genii-4-16x44-hd-dcr-ffp"},
  {"i":"vector-optics-scff-79-tauron-4-16x44-hd-mil-ffp","b":"Vector Optics","m":"SCFF-79 Tauron 4-16x44 HD MIL FFP","u":"L","t":"ZF","bat":"CR2032","w":951,"L":334,"dot":"VTA-3 MIL","mag":"4–16×44","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"10,12–2,55 m / 5,8–1,46°","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-79-tauron-4-16x44-hd-mil-ffp"},
  {"i":"vector-optics-scff-80-tauron-4-16x44-hd-moa-ffp","b":"Vector Optics","m":"SCFF-80 Tauron 4-16x44 HD MOA FFP","u":"L","t":"ZF","bat":"CR2032","w":951,"L":334,"dot":"VTA-4 MOA","mag":"4–16×44","tube":"34 mm Monotube","plane":"FFP","clk":"1/4 MOA","er":"95 mm","fov":"10,12–2,55 m / 5,8–1,46°","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-80-tauron-4-16x44-hd-moa-ffp"},
  {"i":"vector-optics-scff-81-tauron-6-24x50-hd-mil","b":"Vector Optics","m":"SCFF-81 Tauron 6-24x50 HD MIL","u":"L","t":"ZF","bat":"CR2032","w":986,"L":361,"dot":"VTA-3 MIL","mag":"6–24×50","tube":"34 mm","plane":"FFP","clk":"1/10 MIL","er":"95 mm","fov":"6,81–1,71 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-81-tauron-6-24x50-hd-mil"},
  {"i":"vector-optics-scff-82-tauron-6-24x50-hd-moa","b":"Vector Optics","m":"SCFF-82 Tauron 6-24x50 HD MOA","u":"L","t":"ZF","bat":"CR2032","w":986,"L":361,"dot":"VTA-4 MOA","mag":"6–24×50","tube":"34 mm","clk":"1/4 MOA","er":"95 mm","fov":"6,81–1,71 m","ill":"6 Stufen, beleuchtetes Absehen in Rot","s":"vectoroptics.de/products/vector-optics-scff-82-tauron-6-24x50-hd-moa"},
  {"i":"vector-optics-scff-83-veyron-genii-2-10x32-hd-ctr","b":"Vector Optics","m":"SCFF-83 Veyron GenII 2-10x32 HD CTR","u":"L","t":"ZF","w":607,"L":243,"dot":"VVE-1 MIL","mag":"2–10×32","tube":"30 mm","plane":"FFP","clk":"1/10 MIL, 1 cm, 0,1 MRAD","er":"85–90 mm","fov":"20,5–4,1 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scff-83-veyron-genii-2-10x32-hd-ctr"},
  {"i":"vector-optics-scff-89-veyron-genii-3-12x44-hd-dcr-ffp","b":"Vector Optics","m":"SCFF-89 Veyron GenII 3-12x44 HD DCR FFP","u":"L","t":"ZF","w":629,"L":242,"dot":"VVE-2 MIL","mag":"3–12×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"100 mm","fov":"13–3,2 m","ill":"6 Stufen Rot, bel. Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scff-89-veyron-genii-3-12x44-hd-dcr-ffp"},
  {"i":"vector-optics-scff-93-continental-x6-6-36x56-ffp","b":"Vector Optics","m":"SCFF-93 Continental x6 6-36X56 FFP","u":"L","t":"ZF","w":861,"L":404,"dot":"VCT-34","mag":"6–36×56","tube":"34 mm Monotube","plane":"FFP","clk":"1/10 MIL","er":"100 mm","ill":"Rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scff-93-continental-x6-6-36x56-ffp"},
  {"i":"vector-optics-scmf-32-maverick-iii-3x22-magnifier-sop","b":"Vector Optics","m":"SCMF-32 Maverick-III 3x22 Magnifier SOP","u":"L","t":"Magnifier","bat":"keine","w":290,"L":103,"H":36,"dn":"Höhe: Montage bis Okularmitte","fp":"Picatinny-Montage","mag":"3×","er":"69 mm","fov":"14,94 m auf 100 m","s":"vectoroptics.de/collections/vergrosserer-leuchtpunktvisiere"},
  {"i":"vector-optics-scmf-33-paragon-3x18-magnifier-micro","b":"Vector Optics","m":"SCMF-33 Paragon 3x18 Magnifier (Micro)","u":"L","t":"Magnifier","bat":"keine","w":215,"L":70,"fp":"Flip-to-Side-Schnellmontage für Picatinny","mag":"3×","er":"67 mm","fov":"7,4°","n":"stoßfest, regen- und nebelresistent","s":"vectoroptics.de/collections/vergrosserer-leuchtpunktvisiere"},
  {"i":"vector-optics-scmf-34-paragon-5x30-magnifier-micro","b":"Vector Optics","m":"SCMF-34 Paragon 5x30 Magnifier (Micro)","u":"L","t":"Magnifier","bat":"keine","w":250,"L":94,"fp":"Flip-to-Side-Schnellmontage für Picatinny","mag":"5×","er":"67 mm","fov":"4,4° (7,68 m auf 100 m)","n":"stoßfest, regen- und nebelresistent","s":"vectoroptics.de/collections/vergrosserer-leuchtpunktvisiere"},
  {"i":"vector-optics-scmf-35-37-maverick-iv-3x22-magnifier-mini","b":"Vector Optics","m":"SCMF-35/37 Maverick-IV 3x22 Magnifier (Mini)","u":"L","t":"Magnifier","bat":"keine","w":271,"L":75,"H":40,"mag":"3×","er":"70 mm","fov":"8°","n":"IP56","s":"vectoroptics.de/collections/vergrosserer-leuchtpunktvisiere"},
  {"i":"vector-optics-scoc-03ii-forester-1-5x24sfp-genii","b":"Vector Optics","m":"SCOC-03II Forester 1-5x24SFP GenII","u":"L","t":"LPVO","bat":"CR2032","w":425,"L":260,"dot":"VFD-2","mag":"1–5×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"115–95 mm","fov":"100 m","ill":"rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-03ii-forester-1-5x24sfp-genii"},
  {"i":"vector-optics-scoc-23t-continental-x6-1-6x24","b":"Vector Optics","m":"SCOC-23T Continental x6 1-6x24","u":"L","t":"LPVO","w":510,"L":283,"dn":"Gewicht ohne Montage","dot":"BDC VEC-T6M","mag":"1–6×24","tube":"30 mm","clk":"1/10 MIL","er":"100 mm","fov":"42–7,0 m","ill":"6 Stufen beleuchtete Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scoc-23t-continental-x6-1-6x24"},
  {"i":"vector-optics-scoc-27-constantine-1-8x24-sfp","b":"Vector Optics","m":"SCOC-27 Constantine 1-8x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":500,"L":263,"dot":"VOS-EHT","mag":"1–8×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"90 mm","fov":"38,28–4,51 m","ill":"11 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scoc-27-constantine-1-8x24-sfp"},
  {"i":"vector-optics-scoc-28-forester-jr-1-4x24-sfp","b":"Vector Optics","m":"SCOC-28 Forester JR 1-4x24 SFP","u":"L","t":"LPVO","bat":"keine","w":390,"L":260,"dn":"Gewicht ohne Montage","dot":"VFD-3","mag":"1–4×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"110–90 mm","fov":"22,34–7,19 m","s":"vectoroptics.de/products/vector-optics-scoc-28-forester-jr-1-4x24-sfp"},
  {"i":"vector-optics-scoc-31-constantine-1-10x24-sfp","b":"Vector Optics","m":"SCOC-31 Constantine 1-10x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":530,"L":280,"dot":"VOS-TMOA","mag":"1–10×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"95–90 mm","fov":"31,31–3,1 m","ill":"11 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scoc-31-constantine-1-10x24-sfp"},
  {"i":"vector-optics-scoc-32-forester-1-5x24-genii-coyote-fde","b":"Vector Optics","m":"SCOC-32 Forester 1-5x24 GenII Coyote FDE","u":"L","t":"LPVO","bat":"CR2032","w":425,"L":260,"dot":"VFD-2","mag":"1–5×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"115–95 mm","fov":"100 m","ill":"Rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-32-forester-1-5x24-genii-coyote-fde"},
  {"i":"vector-optics-scoc-34-continental-x6-1-6x24-coyote-fde","b":"Vector Optics","m":"SCOC-34 Continental x6 1-6x24 Coyote FDE","u":"L","t":"LPVO","w":510,"L":283,"dot":"BDC VEC-T6m","mag":"1–6×24","tube":"30 mm","clk":"1/10 MIL","er":"100 mm","fov":"42–7,0 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-34-continental-x6-1-6x24-coyote-fde"},
  {"i":"vector-optics-scoc-35-constantine-1-10x24-fiber","b":"Vector Optics","m":"SCOC-35 Constantine 1-10x24 Fiber","u":"L","t":"LPVO","w":525,"L":277,"dot":"Absehen 4 mit beleuchtetem Center Dot","mag":"1–10×24","tube":"30 mm","clk":"1/2 MOA","er":"95–90 mm","fov":"34,71–3,5 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-35-constantine-1-10x24-fiber"},
  {"i":"vector-optics-scoc-36-constantine-1-6x24sfp-fiber","b":"Vector Optics","m":"SCOC-36 Constantine 1-6x24SFP Fiber","u":"L","t":"LPVO","bat":"CR2032","w":495,"L":262,"dot":"Fiber Center Dot","mag":"1–6×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"100 mm","fov":"38,7–6,40 m","ill":"11 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scoc-36-constantine-1-6x24sfp-fiber"},
  {"i":"vector-optics-scoc-39-forester-1-8x24-sfp-fde","b":"Vector Optics","m":"SCOC-39 Forester 1-8x24 SFP FDE","u":"L","t":"LPVO","w":531,"L":272,"mag":"1–8×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"105–120 mm","fov":"35–4,9 m","ill":"Beleuchteter Mittelpunkt in Rot mit 11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-39-forester-1-8x24-sfp-fde"},
  {"i":"vector-optics-scoc-41-grizzly-1-4x24","b":"Vector Optics","m":"SCOC-41 Grizzly 1-4x24","u":"L","t":"LPVO","w":470,"L":260,"dn":"Gewicht ohne Montage","dot":"German #4 mit beleuchtetem Mittelpunkt","mag":"1–4×24","tube":"30 mm","clk":"1/2 MOA","er":"105–100 mm","fov":"32,25–7,99 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-41-grizzly-1-4x24"},
  {"i":"vector-optics-scoc-43-veyron-2-8x32ir-sfp","b":"Vector Optics","m":"SCOC-43 Veyron 2-8x32IR SFP","u":"L","t":"ZF","w":420,"L":218,"dot":"MPR-V5","mag":"2–8×32","tube":"30 mm","plane":"SFP","clk":"1/10 MIL, 1 cm, 0,1 MRAD","er":"90–95 mm","fov":"17,4–13,1 m","ill":"6 Stufen beleuchteter Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scoc-43-veyron-2-8x32ir-sfp"},
  {"i":"vector-optics-scoc-44-continental-x6-1-6x24i-fiber","b":"Vector Optics","m":"SCOC-44 Continental x6 1-6x24i Fiber","u":"L","t":"LPVO","w":510,"L":283,"dn":"Gewicht ohne Montage","dot":"VET-FDR fiber Dot reticle","mag":"1–6×24","tube":"30 mm","clk":"1/10 MIL","er":"100 mm","fov":"42–7,0 m","ill":"6 Stufen beleuchteter Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scoc-44-continental-x6-1-6x24i-fiber"},
  {"i":"vector-optics-scoc-45-continental-x8-1-8x24sfp-ed-fiber","b":"Vector Optics","m":"SCOC-45 Continental x8 1-8x24SFP ED Fiber","u":"L","t":"LPVO","w":530,"L":290,"dot":"VET-FDR fiber dot reticle","mag":"1–8×24","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","ill":"11 Stufen in rot","s":"vectoroptics.de/products/vector-optics-scoc-45-continental-x8-1-8x24i-ed-fiber"},
  {"i":"vector-optics-scoc-46-continental-x6-1-6x24-coyote-fde","b":"Vector Optics","m":"SCOC-46 Continental x6 1-6x24 Coyote FDE","u":"L","t":"LPVO","bat":"CR2032","w":480,"L":283,"mag":"1–6×24","tube":"30 mm Monotube","clk":"1/2 MOA","er":"100 mm","fov":"42–7,0 m","ill":"6 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scoc-46-continental-x6-1-6x24-coyote-fde"},
  {"i":"vector-optics-scoc-47-continental-1-10x24i-ed-fiber-mil","b":"Vector Optics","m":"SCOC-47 Continental 1-10x24i ED Fiber MIL","u":"L","t":"LPVO","w":519,"L":280,"dn":"Gewicht ohne Montage","dot":"Absehen:","mag":"1–10×24","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"35,88–3,93 m / 20,66–2,25°","ill":"11 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scoc-47-continental-1-10x24i-ed-fiber-mil"},
  {"i":"vector-optics-scoc-48-continental-x6-1-6x24-fiber","b":"Vector Optics","m":"SCOC-48 Continental x6 1-6x24 Fiber","u":"L","t":"LPVO","bat":"CR2032","w":478,"L":283,"dot":"FIBER","mag":"1–6×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"100 mm","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-48-continental-x6-1-6x24-fiber"},
  {"i":"vector-optics-scoc-49-tauron-1-6x24-sfp","b":"Vector Optics","m":"SCOC-49 TAURON 1-6x24 SFP","u":"L","t":"LPVO","bat":"CR2032","w":537,"L":264,"dot":"VTC-SMIL","mag":"1–6×24","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"35–6 m / 20,05–3,44°","ill":"6 Stufen einstellbar","s":"vectoroptics.de/products/vector-optics-scoc-49-tauron-1-6x24-sfp"},
  {"i":"vector-optics-scoc-50-grizzly-1-6x24i-hd-fiber","b":"Vector Optics","m":"SCOC-50 Grizzly 1-6x24i HD Fiber","u":"L","t":"LPVO","w":510,"L":257,"dot":"#4","mag":"1–6×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"40,8–6,4 m","ill":"6 Stufen Rot (Center Dot)","s":"vectoroptics.de/products/vector-optics-scoc-50-grizzly-1-6x24i-hd-fiber"},
  {"i":"vector-optics-scoc-51-continental-x8-1-8x24-ed-fiber","b":"Vector Optics","m":"SCOC-51 Continental x8 1-8x24 ED FIBER","u":"L","t":"LPVO","bat":"CR2032","w":504,"L":287,"dot":"German #4","mag":"1–8×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/2 MOA","er":"100 mm","fov":"38–4,6 m / 21,8–2,64°","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-51-continental-x8-1-8x24-ed-fiber"},
  {"i":"vector-optics-scoc-54-forester-1-5x24-fiber","b":"Vector Optics","m":"SCOC-54 Forester 1-5x24 FIBER","u":"L","t":"LPVO","bat":"CR2032","w":424,"L":262,"dot":"VFD-2","mag":"1–5×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/5 MIL","er":"100 mm","fov":"32–6,7 m / 18,33–3,84°","ill":"beleuchtetes Absehen in Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-54-forester-1-5x24-fiber"},
  {"i":"vector-optics-scoc-55-forester-1-5x24-fiber-fde","b":"Vector Optics","m":"SCOC-55 Forester 1-5x24 FIBER FDE","u":"L","t":"LPVO","w":424,"L":262,"mag":"1–5×24","tube":"30 mm Monotube","clk":"1/5 MIL","er":"100 mm","fov":"32–6,7 m","ill":"beleuchtetes Absehen in Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-55-forester-1-5x24-fiber-fde"},
  {"i":"vector-optics-scoc-56-forester-1-8x24-sfp-fiber","b":"Vector Optics","m":"SCOC-56 Forester 1-8x24 SFP FIBER","u":"L","t":"LPVO","w":532,"L":274,"mag":"1–8×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"100 mm","fov":"32,8–4,2 m","ill":"rot beleuchteter Mittelpunkt, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-56-forester-1-8x24-sfp-fiber"},
  {"i":"vector-optics-scoc-t37-continental-x8-1-8x24-ed-tactical","b":"Vector Optics","m":"SCOC-T37 Continental x8 1-8x24 ED Tactical","u":"L","t":"LPVO","w":520,"L":285,"dot":"VEC T8M","mag":"1–8×24","tube":"30 mm","plane":"SFP","clk":"0.1 MRAD","er":"95 mm","fov":"41,0–5,1 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scoc-t37-continental-x8-1-8x24-ed-tactical"},
  {"i":"vector-optics-scol-28-matiz-6-18x44","b":"Vector Optics","m":"SCOL-28 Matiz 6-18x44","u":"L","t":"ZF","bat":"keine","w":530,"L":345,"dot":"VOW-10BDC","mag":"6–18×44","tube":"25,4 mm","clk":"1/4 MOA","er":"102–96 mm","s":"vectoroptics.de/products/vector-optics-scol-28-matiz-6-18x44"},
  {"i":"vector-optics-scol-29-hugo-4-16x44-sfp","b":"Vector Optics","m":"SCOL-29 Hugo 4-16x44 SFP","u":"L","t":"ZF","bat":"keine","w":625,"L":345,"dot":"VOW-10BDC","mag":"4–16×44","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–100 mm","fov":"6,43–1,62 m","s":"vectoroptics.de/products/vector-optics-scol-29-hugo-4-16x44-sfp"},
  {"i":"vector-optics-scol-30-hugo-4-16x44-gt-sfp","b":"Vector Optics","m":"SCOL-30 Hugo 4-16x44 GT SFP","u":"L","t":"ZF","w":625,"L":345,"dot":"VOI-10BDC","mag":"4–16×44","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–100 mm","fov":"6,43–1,62 m","ill":"Rot in 11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-30-hugo-4-16x44-gt"},
  {"i":"vector-optics-scol-31-hugo-6-24x50sfp","b":"Vector Optics","m":"SCOL-31 Hugo 6-24x50SFP","u":"L","t":"ZF","bat":"keine","w":660,"L":360,"dn":"Gewicht ohne Montage","dot":"VOW-10BDC","mag":"6–24×50","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–100 mm","fov":"4,82–1,22 m","s":"vectoroptics.de/products/vector-optics-scol-31-hugo-6-24x50sfp"},
  {"i":"vector-optics-scol-32-hugo-6-24x50sfp-gt","b":"Vector Optics","m":"SCOL-32 Hugo 6-24x50SFP GT","u":"L","t":"ZF","w":680,"L":360,"dot":"VOI-10BDC","mag":"6–24×50","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–100 mm","fov":"4,82–1,22 m","ill":"Rot beleuchtet in 11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-32-hugo-6-24x50-gt"},
  {"i":"vector-optics-scol-37-minotaur-genii-12-60x60-dot","b":"Vector Optics","m":"SCOL-37 Minotaur GenII 12-60x60 DOT","u":"L","t":"ZF","bat":"CR2032","w":960,"L":425,"dot":"VETD-LR","mag":"12–60×60","tube":"34 mm Monotube","plane":"SFP","clk":"1/8 MOA","er":"96–95 mm","fov":"3,03–0,60 m","ill":"10 Stufen +1 Nacht","s":"vectoroptics.de/products/vector-optics-scol-37-minotaur-genii-12-60x60-genii-sfp-riflescope"},
  {"i":"vector-optics-scol-38-minotaur-genii-46x60sfp-dot","b":"Vector Optics","m":"SCOL-38 Minotaur GenII 46x60SFP DOT","u":"L","t":"ZF","bat":"CR2032","w":945,"L":425,"dot":"VETD-LR","mag":"46×60","tube":"34 mm","plane":"SFP","clk":"1/8 MOA","er":"96–95 mm","fov":"0,76 m","ill":"10 Stufen plus 1 Nachtsicht, Rot","s":"vectoroptics.de/products/vector-optics-scol-38-minotaur-genii-46x60-dot"},
  {"i":"vector-optics-scol-39-minotaur-genii-10-50x60sfp-mfl","b":"Vector Optics","m":"SCOL-39 Minotaur GenII 10-50x60SFP MFL","u":"L","t":"ZF","bat":"CR2032","w":960,"L":425,"dot":"VEMP-LR","mag":"10–50×60","tube":"34 mm","plane":"SFP","clk":"1/8 MOA","er":"96–95 mm","fov":"3,40–0,67 m","ill":"10 Stufen plus 1 Nachtsicht, Rot","s":"vectoroptics.de/products/vector-optisc-scol-39-minotaur-genii-10-50x60sfp-mfl"},
  {"i":"vector-optics-scol-41-minotaur-genii-46x60sfp-mfl","b":"Vector Optics","m":"SCOL-41 Minotaur GenII 46x60SFP MFL","u":"L","t":"ZF","bat":"CR2032","w":945,"L":425,"dot":"VEMP-LR","mag":"46×60","tube":"34 mm","plane":"SFP","clk":"1/8 MIL","er":"96–95 mm","fov":"0,76 m","ill":"10 Stufen +1 Nacht","s":"vectoroptics.de/products/vector-optics-scol-41-minotaur-46x60-mfl"},
  {"i":"vector-optics-scol-43-continental-x6-4-24x50-coyote-fde","b":"Vector Optics","m":"SCOL-43 Continental x6 4-24x50 Coyote FDE","u":"L","t":"ZF","w":690,"L":370,"dot":"VCT-20A","mag":"4–24×50","tube":"30 mm","clk":"1/10 MIL","er":"100 mm","fov":"10,4–1,7 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-43-continental-x6-4-24x50-coyote-fde"},
  {"i":"vector-optics-scol-44-paragon-4-20x50","b":"Vector Optics","m":"SCOL-44 Paragon 4-20x50","u":"L","t":"ZF","w":690,"L":343,"dot":"German #4","mag":"4–20×50","tube":"24,5 mm","clk":"1/4 MOA","er":"92 mm","fov":"9,3–1,9 m","ill":"Rot in 5 Stufen","s":"vectoroptics.de/products/vector-optics-scol-44-paragon-4-20x50"},
  {"i":"vector-optics-scol-45-tauron-4-16x44sfp-hd","b":"Vector Optics","m":"SCOL-45 Tauron 4-16x44SFP HD","u":"L","t":"ZF","w":730,"L":356,"dn":"Gewicht ohne Montage","dot":"MPX-1","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"0,1 MRAD, 1/10 MIL, 1 cm","er":"94 mm","fov":"7,99–2,0 m","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-45-taurus-4-16x44-hd"},
  {"i":"vector-optics-scol-46-tauron-6-24x50sfp-hd","b":"Vector Optics","m":"SCOL-46 Tauron 6-24x50SFP HD","u":"L","t":"ZF","bat":"CR2032","w":763,"L":365,"dot":"MPX1","mag":"6–24×50","tube":"30 mm","plane":"SFP","clk":"1/10 MIL (1 cm, 0.1 MRAD)","er":"~100 mm","fov":"5,5–1,4 m / 3,4–0,85°","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-46-taurus-6-24x50sfp-hd"},
  {"i":"vector-optics-scol-47-continental-x6-5-30x56sfp-ari","b":"Vector Optics","m":"SCOL-47 Continental x6 5-30x56SFP ARI","u":"L","t":"ZF","bat":"CR2032","w":725,"L":400,"dot":"VCT-20A","mag":"5–30×56","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"8,3–1,4 m","ill":"6 level rot","s":"vectoroptics.de/products/vector-optics-scol-47-continental-x6-5-30x56sfp-tactical"},
  {"i":"vector-optics-scol-49-veyron-6-24x44ir-sfp","b":"Vector Optics","m":"SCOL-49 Veyron 6-24x44IR SFP","u":"L","t":"ZF","w":580,"L":297,"dn":"Gewicht ohne Montage","dot":"MPR-V10 Mittelpunkt beleuchtet","mag":"6–24×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL, 1 cm, 0,1 MRAD","er":"90–85 mm","fov":"5,8–1,45 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-49-veyron-6-24x44ir"},
  {"i":"vector-optics-scol-50-continental-x8-3-24x56-ed-sfp","b":"Vector Optics","m":"SCOL-50 Continental x8 3-24x56 ED SFP","u":"L","t":"ZF","bat":"CR2032","w":736,"L":376,"dot":"VECON-CDM","mag":"3–24×56","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"13,67–1,71 m","ill":"6 Stufen rot","s":"vectoroptics.de/products/vector-optics-scol-50-continental-x8-3-24x56ed"},
  {"i":"vector-optics-scol-51-continental-x8-4-32x56-ed-sfp","b":"Vector Optics","m":"SCOL-51 Continental x8 4-32x56 ED SFP","u":"L","t":"ZF","bat":"CR2032","w":730,"L":385,"dot":"VECON-DCM","mag":"4–32×56","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"10,25–1,28 m","ill":"6 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scol-50-continental-x8-3-24x56ed-1"},
  {"i":"vector-optics-scol-53-continental-x6-3-18x50-ari-sfp","b":"Vector Optics","m":"SCOL-53 Continental x6 3-18x50 ARI SFP","u":"L","t":"ZF","bat":"CR2032","w":630,"L":345,"dot":"VCT-10A","mag":"3–18×50","tube":"30 mm","clk":"1/4 MOA","er":"100 mm","ill":"11 Stufen","n":"Titel und Datenblatt der Herstellerseite widersprechen sich (3–18× / 2–16×)","s":"vectoroptics.de/products/vector-optics-scol-53-continental-x6-3-18x50-sfp-tactical"},
  {"i":"vector-optics-scol-54-continental-x6-4-24x50-ari-sfp","b":"Vector Optics","m":"SCOL-54 Continental x6 4-24x50 ARI SFP","u":"L","t":"ZF","w":670,"L":370,"dot":"VCT-20A","mag":"4–24×50","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"10,4–1,7 m","ill":"6 Stufen voll beleuchtet","s":"vectoroptics.de/products/vector-optics-scol-54-continental-x6-4-24x50sfp-tactical"},
  {"i":"vector-optics-scol-55-tauron-3-24x56-ed-sfp","b":"Vector Optics","m":"SCOL-55 Tauron 3-24x56 ED SFP","u":"L","t":"ZF","bat":"CR2032","w":991,"L":345,"dot":"VTA-6 MIL","mag":"3–24×56","tube":"34 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"13,6–1,71 m","ill":"in 6 Stufen verstellbar","s":"vectoroptics.de/products/vector-optics-scol-55-taurus-3-24x56-ed-sfp"},
  {"i":"vector-optics-scol-56-tauron-4-32x56sfp","b":"Vector Optics","m":"SCOL-56 Tauron 4-32x56SFP","u":"L","t":"ZF","w":1004,"L":360,"mag":"4–32×56","tube":"34 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"95 mm","ill":"beleuchtet rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-56-taurus-4-32x56sfp"},
  {"i":"vector-optics-scol-57-orion-pro-max-3-18x50-hd-sfp","b":"Vector Optics","m":"SCOL-57 Orion Pro Max 3-18x50 HD SFP","u":"L","t":"ZF","w":825,"L":338,"dot":"VOR-5 MOA","mag":"3–18×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"12,7–2,1 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-57-orion-pro-max-3-18x50-hd-sfp"},
  {"i":"vector-optics-scol-58-sentinel-x-pro10-40x50-sfp","b":"Vector Optics","m":"SCOL-58 Sentinel-X Pro10-40x50 SFP","u":"L","t":"ZF","w":792,"L":409,"dot":"COM-25M","mag":"10–40×50","tube":"30 mm Monotube","plane":"SFP","clk":"1/8 MOA","er":"90 mm","fov":"6,63–1,92 m","ill":"Rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-58-sentinel-x-pro10-40x50-sfp"},
  {"i":"vector-optics-scol-59-sentinel-gen-ii-4-16x50sfp","b":"Vector Optics","m":"SCOL-59 Sentinel Gen II 4-16x50SFP","u":"L","t":"ZF","bat":"CR2032","w":759,"L":355,"mag":"4–16×50","tube":"30 mm Monotube","plane":"SFP","clk":"1/4 MOA","er":"100 mm","fov":"8,2–2,1 m","ill":"rot, 6 Stufen","n":"Zero Stop / Turret Lock laut Hersteller","s":"vectoroptics.de/products/vector-optics-scol-59-sentinel-gen-ii-4-16x50sfp"},
  {"i":"vector-optics-scol-60-sentinel-6-24x50-genii-sfp","b":"Vector Optics","m":"SCOL-60 Sentinel 6-24x50 GenII SFP","u":"L","t":"ZF","w":728,"L":354,"dn":"Gewicht ohne Montage","dot":"VSE-7 MOA","mag":"6–24×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"6,1–1,53 m / 3,5–0,88°","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-60-sentinel-6-24x50-genii-sfp"},
  {"i":"vector-optics-scol-61-sentinel-8-34x56-genii-sfp","b":"Vector Optics","m":"SCOL-61 Sentinel 8-34x56 GenII SFP","u":"L","t":"ZF","bat":"CR2032","w":753,"L":354,"dot":"VSE-7 MOA","mag":"8–34×56","tube":"30 mm Monotube","plane":"SFP","clk":"1/8 MOA","er":"95 mm","fov":"4,19–0,99 m","ill":"beleuchteter Mittelpunkt, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-61-sentinel-8-34x56-genii-sfp"},
  {"i":"vector-optics-scol-62-orion-pro-max-4-16x44-hd-sfp","b":"Vector Optics","m":"SCOL-62 Orion Pro Max 4-16x44 HD SFP","u":"L","t":"ZF","bat":"CR2032","w":675,"L":328,"dot":"VOR-7 MIL","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"9,6–2,2 m","ill":"beleuchteter Mittelpunkt, 6 Stufen rot","s":"vectoroptics.de/products/vector-optics-scol-62-orion-pro-max-4-16x44-hd-sfp"},
  {"i":"vector-optics-scol-63-orion-pro-max-6-24x50-hd-sfp","b":"Vector Optics","m":"SCOL-63 Orion Pro Max 6-24x50 HD SFP","u":"L","t":"ZF","w":753,"L":353,"dn":"Gewicht ohne Montage","dot":"VOR-6 MIL","mag":"6–24×50","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"6,3–1,6 m","ill":"beleuchteter Mittelpunkt, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-63-orion-pro-max-6-24x50-hd-sfp"},
  {"i":"vector-optics-scol-64-continental-x8-3-24x56-ed-fiber","b":"Vector Optics","m":"SCOL-64 Continental x8 3-24x56 ED Fiber","u":"L","t":"ZF","bat":"CR2032","w":750,"L":376,"dot":"#4","mag":"3–24×56","tube":"30 mm","clk":"1/4 MOA","er":"95 mm","fov":"13,67–1,71 m","ill":"beleuchtetes Absehen in Rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-64-continental-x8-3-24x56-ed-fiber"},
  {"i":"vector-optics-scol-65-continental-x6-3-18x50-fiber","b":"Vector Optics","m":"SCOL-65 Continental x6 3-18x50 Fiber","u":"L","t":"ZF","bat":"CR2032","w":645,"L":338,"dot":"G4 Fiber","mag":"3–18×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"100 mm","fov":"12,2–2,1 m / 6,99–1,2°","ill":"6 Stufen, Rot","s":"vectoroptics.de/products/vector-optics-scol-65-continental-x6-3-18x50-fiber"},
  {"i":"vector-optics-scol-66-continental-x6-5-30x56sfp-fiber","b":"Vector Optics","m":"SCOL-66 Continental x6 5-30x56SFP Fiber","u":"L","t":"ZF","bat":"CR2032","w":683,"L":361,"dot":"G4 Fiber","mag":"5–30×56","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"100 mm","fov":"7,7–1,35 m / 4,41–0,77°","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-66-continental-x6-5-30x56sfp-fiber"},
  {"i":"vector-optics-scol-67-grizzly-3-18x56-hd","b":"Vector Optics","m":"SCOL-67 Grizzly 3-18x56 HD","u":"L","t":"ZF","w":770,"L":343,"dot":"#4 Fiber","mag":"3–18×56","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"11,7–2,0 m / 6,7–1,15°","ill":"6 Stufen, rot","s":"vectoroptics.de/products/vector-optics-scol-67-grizzly-3-18x56-hd"},
  {"i":"vector-optics-scol-69-tauron-5-50x60-ed-sfp","b":"Vector Optics","m":"SCOL-69 Tauron 5-50x60 ED SFP","u":"L","t":"ZF","w":1007,"L":360,"dot":"VCO-5 MIL","mag":"5–50×60","plane":"SFP","clk":"0,05 MIL","er":"95 mm","fov":"8,2–0,82 m / 4,7–0,47°","ill":"beleuchteter Mittelpunkt in Rot und mit 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-69-tauron-5-50x60-ed-sfp"},
  {"i":"vector-optics-scol-73-veyron-genii-4-16x44i-hd-g4","b":"Vector Optics","m":"SCOL-73 Veyron GenII 4-16x44i HD G4","u":"L","t":"ZF","w":636,"L":258,"dot":"G4","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"9,6–2,5 m / 5,50–1,43°","ill":"6 Stufen beleuchteter Mittelpunkt","s":"vectoroptics.de/products/vector-optics-scol-73-veyron-genii-4-16x44i-hd-g4"},
  {"i":"vector-optics-scol-74-veyron-genii-6-24x44-hd-dcr-sfp","b":"Vector Optics","m":"SCOL-74 Veyron GenII 6-24x44 HD DCR SFP","u":"L","t":"ZF","w":655,"L":277,"dot":"MPR-V8","mag":"6–24×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL, 1 cm, 0,1 MRAD","er":"100 mm","fov":"6,8–1,7 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-74-veyron-genii-6-24x44-hd-dcr-sfp"},
  {"i":"vector-optics-scol-79-veyron-genii-4-16x44-hd-dcr-sfp","b":"Vector Optics","m":"SCOL-79 Veyron GenII 4-16x44 HD DCR SFP","u":"L","t":"ZF","w":636,"dot":"MPR-V7","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"9,6–2,5 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-79-veyron-genii-4-16x44-hd-dcr-sfp"},
  {"i":"vector-optics-scol-t44-paragon-4-20x50-tactical","b":"Vector Optics","m":"SCOL-T44 Paragon 4-20x50 Tactical","u":"L","t":"ZF","w":765,"L":343,"dot":"VEPG-TMIL","mag":"4–20×50","tube":"25,4 mm","clk":"1/10 MIL","er":"95–92 mm","fov":"9,3–1,9 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scol-t44-paragon-4-20x50-tactical"},
  {"i":"vector-optics-scol-t50-continental-x8-3-24x56-ed-sfp-tactical","b":"Vector Optics","m":"SCOL-T50 Continental x8 3-24x56 ED SFP Tactical","u":"L","t":"ZF","bat":"CR2032","w":795,"L":376,"dot":"VCT-20A","mag":"3–24×56","tube":"30 mm","plane":"SFP","clk":"0.1 MRAD, 1/10 MIL, 1 cm","er":"95 mm","fov":"13,67–1,71 m","ill":"6 Stufen Rot","s":"vectoroptics.de/products/vector-optics-scol-t50-continental-x8-3-24x56-ed-sfp-tactical"},
  {"i":"vector-optics-scol-t51-continental-x8-4-32x56sfp-ed-tactical","b":"Vector Optics","m":"SCOL-T51 Continental x8 4-32x56SFP ED Tactical","u":"L","t":"ZF","w":795,"L":385,"dot":"VCT-20A","mag":"4–32×56","tube":"30 mm","clk":"0,1 MRAD, 1/10 MIL, 1 cm","er":"95 mm","fov":"10,25–1,28 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-t51-continental-x8-4-32x56-ed-tactical"},
  {"i":"vector-optics-scol-te52-continental-6-48x56ed-sfp-moa","b":"Vector Optics","m":"SCOL-TE52 Continental 6-48x56ED SFP MOA","u":"L","t":"ZF","w":807,"L":403,"dot":"VCO-6 MOA","mag":"6–48×56","tube":"30 mm","plane":"SFP","clk":"1/8 MOA","er":"95 mm","fov":"6,8–0,85 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scol-te52-continental-6-48x56ed-sfp-moa"},
  {"i":"vector-optics-scol-tm52-continental-6-48x56ed-sfp-mil","b":"Vector Optics","m":"SCOL-TM52 Continental 6-48x56ED SFP MIL","u":"L","t":"ZF","w":807,"L":403,"dot":"VCO-5 MIL","mag":"6–48×56","tube":"30 mm","plane":"SFP","clk":"0,05 MIL","er":"95 mm","fov":"6,8–0,85 m","ill":"Beleuchteter Mittelpunkt in Rot in 11 Stufen regelbar","s":"vectoroptics.de/products/vector-optics-scol-tm52-continental-6-48x56ed-sfp-mil"},
  {"i":"vector-optics-scom-15-continental-2-12x50sfp","b":"Vector Optics","m":"SCOM-15 Continental 2-12x50SFP","u":"L","t":"ZF","bat":"CR2032","w":605,"L":335,"dot":"VET-10BDC (L4-ähnlich)","mag":"2–12×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":">100 mm","fov":"21–3,5 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-continental-2-12x50"},
  {"i":"vector-optics-scom-16-forester-3-15x50-sfp","b":"Vector Optics","m":"SCOM-16 Forester 3-15x50 SFP","u":"L","t":"ZF","bat":"CR2032","w":575,"L":385,"dot":"VDF-2 bzw. FD7","mag":"3–15×50","tube":"30 mm Monotube","plane":"SFP","clk":"1/4 MOA","er":"95–85 mm","fov":"39,59–7,87 m","ill":"rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-forester-3-15x50-sfp"},
  {"i":"vector-optics-scom-23-continental-1-5-9x42sfp","b":"Vector Optics","m":"SCOM-23 Continental 1.5-9x42SFP","u":"L","t":"LPVO","bat":"CR2032","w":580,"L":385,"dot":"VET-10BDC (L4-ähnlich)","mag":"1,5–9×42","tube":"30 mm Monotube","plane":"SFP","clk":"1/4 MOA","er":"100 mm","fov":"28–4,6 m","ill":"beleuchtet rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-continental-1-5-9x42-sfp"},
  {"i":"vector-optics-scom-27-matiz-3-9x40-duplex-sfp","b":"Vector Optics","m":"SCOM-27 Matiz 3-9x40 Duplex SFP","u":"L","t":"ZF","w":390,"L":305,"dot":"Duplex","mag":"3–9×40","tube":"25.4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–96 mm","fov":"6,6–2,2°","s":"vectoroptics.de/products/vector-optics-scom-27-matiz-3-9x40sfp"},
  {"i":"vector-optics-scom-29-matiz-4-12x40sfp","b":"Vector Optics","m":"SCOM-29 Matiz 4-12x40SFP","u":"L","t":"ZF","w":470,"L":345,"dot":"VOW-10BDC","mag":"4–12×40","tube":"25.4 mm","plane":"SFP","clk":"1/4 MOA","er":"108–98 mm","fov":"6,54–2,03 m","s":"vectoroptics.de/products/vector-optics-scom-29-matiz-4-12x40"},
  {"i":"vector-optics-scom-30-hugo-3-12x44sfp","b":"Vector Optics","m":"SCOM-30 Hugo 3-12x44SFP","u":"L","t":"ZF","bat":"keine","w":595,"L":325,"dot":"VOW-10BDC","mag":"3–12×44","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"105–100 mm","fov":"9,6–2,41 m","s":"vectoroptics.de/products/vector-optics-scom-30-hugo-3-12x44sfp"},
  {"i":"vector-optics-scom-32-matiz-3-9x40-mil-sfp","b":"Vector Optics","m":"SCOM-32 Matiz 3-9x40 MIL SFP","u":"L","t":"ZF","bat":"keine","w":390,"L":305,"dot":"VMD-2","mag":"3–9×40","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"105–96 mm","fov":"10,47–3,66 m / 6,0–2,1°","s":"vectoroptics.de/products/vector-optics-scom-32-matiz-3-9x40-mil"},
  {"i":"vector-optics-scom-33-matiz-2-7x32-moa-sfp","b":"Vector Optics","m":"SCOM-33 Matiz 2-7x32 MOA SFP","u":"L","t":"ZF","bat":"keine","w":375,"L":280,"dot":"VOW-MOA","mag":"2–7×32","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"108–98 mm","fov":"13,96–3,75 m","s":"vectoroptics.de/products/vector-optics-scom-33-maziz-2-7x32-moa"},
  {"i":"vector-optics-scom-35-forester-jr-power-3-9x40","b":"Vector Optics","m":"SCOM-35 Forester JR Power 3-9x40","u":"L","t":"ZF","bat":"keine","w":430,"L":295,"dot":"VFD-3","mag":"3–9×40","tube":"30 mm","clk":"1/4 MOA","er":"75–70 mm","fov":"11,83–3,99 m","s":"vectoroptics.de/products/vector-optics-scom-35-forester-jr-power-3-9x40"},
  {"i":"vector-optics-scom-36-matiz-3-9x50-fiber-sfp","b":"Vector Optics","m":"SCOM-36 Matiz 3-9x50 Fiber SFP","u":"L","t":"ZF","bat":"CR2032","w":471,"L":311,"dot":"VFD1-MOA","mag":"3–9×50","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"10,3–3,5 m","ill":"11 Stufen","s":"vectoroptics.de/products/vector-optics-scom-36-matiz-3-9x50-fiber-sfp"},
  {"i":"vector-optics-scom-37-paragon-3-15x44sfp","b":"Vector Optics","m":"SCOM-37 Paragon 3-15x44SFP","u":"L","t":"ZF","w":635,"L":335,"dn":"Gewicht ohne Montage","dot":"German #4","mag":"3–15×44","tube":"25,4 mm","plane":"SFP","clk":"1/4 MOA","er":"92 mm","fov":"12,4–2,6 m / 7,1–1,5°","ill":"6 Stufen in Rot","s":"vectoroptics.de/products/vector-optics-scom-37-paragon-3-15x44"},
  {"i":"vector-optics-scom-41-veyron-10x44","b":"Vector Optics","m":"SCOM-41 Veyron 10x44","u":"L","t":"ZF","bat":"keine","w":500,"L":245,"dot":"MPR-V5","mag":"10×44","tube":"30 mm","clk":"1/10 MIL, 1 cm, 0,1 MRAD","er":"90–85 mm","fov":"3,5 m","s":"vectoroptics.de/products/vector-optics-scom-41-veyron-10x44"},
  {"i":"vector-optics-scom-43-tauron-2-16x50-hd-sfp","b":"Vector Optics","m":"SCOM-43 Tauron 2-16x50 HD SFP","u":"L","t":"ZF","w":766,"L":337,"dot":"VTA-6 MIL","mag":"2–16×50","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"20,6–2,57 m","ill":"rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scom-43-taurus-2-16x50-hd-sfp"},
  {"i":"vector-optics-scom-44-hugo-3-12x40i-fiber-sfp","b":"Vector Optics","m":"SCOM-44 Hugo 3-12x40i Fiber SFP","u":"L","t":"ZF","w":612,"L":326,"dot":"VOW-10BDC","mag":"3–12×40","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"8,4–2,6 m","ill":"rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scom-44-hugo-3-12x40i-fiber-sfp"},
  {"i":"vector-optics-scom-45-continental-x8-2-16x50-ed-sfp","b":"Vector Optics","m":"SCOM-45 Continental x8 2-16x50 ED SFP","u":"L","t":"ZF","bat":"CR2032","w":672,"L":345,"mag":"2–16×50","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"95 mm","fov":"20,5–2,56 m","ill":"beleuchtetes Absehen in Rot, 11 Stufen","s":"vectoroptics.de/products/vector-optics-scom-45-continental-x8-2-16x50-ed-sfp"},
  {"i":"vector-optics-scom-46-veyron-plus-10x30-zero","b":"Vector Optics","m":"SCOM-46 Veyron Plus 10x30 Zero","u":"L","t":"ZF","w":420,"L":212,"dot":"MPR-V10 (MIL)","mag":"10×30","tube":"30 mm","clk":"1/10 MIL","fov":"9,4 m","ill":"11 Stufen","n":"Zuordnung der Daten über Seitenwechsel, bitte am Gerät prüfen","s":"vectoroptics.de/products/vector-optics-scom-46-veyron-plus-10x30-zero"},
  {"i":"vector-optics-scom-47-continental-x6-2-5-15x56-g4-fiber-hunting","b":"Vector Optics","m":"SCOM-47 Continental x6 2.5-15x56 G4 Fiber Hunting","u":"L","t":"ZF","bat":"CR2032","w":665,"L":369,"dot":"L4","mag":"2,5–15×56","tube":"30 mm Monotube","er":"100 mm","fov":"16,6–2,8 m / 9,5–1,6°","ill":"Rot, 6 Stufen","n":"Klickwert widersprüchlich auf der Herstellerseite, nicht übernommen","s":"vectoroptics.de/products/vector-optics-scom-47-continental-x6-2-5-15x56-g4-fiber-hunting"},
  {"i":"vector-optics-scom-48-grizzly-2-5-15x50i-hd-sfp","b":"Vector Optics","m":"SCOM-48 Grizzly 2.5-15x50i HD SFP","u":"L","t":"ZF","w":705,"L":336,"dot":"#4 Fiber","mag":"2,5–15×50","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"14,5–2,4 m","ill":"6 Stufen, rot","s":"vectoroptics.de/products/vector-optics-scom-48-grizzly-2-5-15x50i-hd-sfp"},
  {"i":"vector-optics-scom-49-grizzly-3-12x56i-fiber-sfp","b":"Vector Optics","m":"SCOM-49 Grizzly 3-12x56i Fiber SFP","u":"L","t":"ZF","w":709,"L":315,"dot":"G4 Fiber","mag":"3–12×56","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"11,4–3,05 m / 6,53–1,75°","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scom-49-grizzly-3-12x56i-fiber-sfp"},
  {"i":"vector-optics-scom-50-veyron-genii-3-12x44-hd-dcr-sfp","b":"Vector Optics","m":"SCOM-50 Veyron GenII 3-12x44 HD DCR SFP","u":"L","t":"ZF","w":629,"L":242,"dot":"MPR-V7","mag":"3–12×44","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"13–3,2 m","ill":"6 Stufen in Rot","s":"vectoroptics.de/products/vector-optics-scom-50-veyron-genii-3-12x44-hd-dcr-sfp"},
  {"i":"vector-optics-scom-53-grizzly-1-7-10x40i-fiber-hd-sfp","b":"Vector Optics","m":"SCOM-53 Grizzly 1.7-10x40i Fiber HD SFP","u":"L","t":"ZF","w":655,"L":276,"dot":"G4 Fiber","mag":"1,7–10×40","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"22,8–3,8 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scom-53-grizzly-1-7-10x40i-fiber-hd-sfp"},
  {"i":"vector-optics-scom-54-veyron-genii-3-12x44i-hd-g4-sfp","b":"Vector Optics","m":"SCOM-54 Veyron GenII 3-12x44i HD G4 SFP","u":"L","t":"ZF","w":629,"L":242,"dot":"G4","mag":"3–12×44","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"13–3,2 m","ill":"6 Stufen","s":"vectoroptics.de/products/vector-optics-scom-54-veyron-genii-3-12x44i-hd-g4-sfp"},
  {"i":"vector-optics-scom-t37-paragon-3-15x44sfp-tactical","b":"Vector Optics","m":"SCOM-T37 Paragon 3-15x44SFP Tactical","u":"L","t":"ZF","w":710,"L":335,"dot":"VEPG-TMIL","mag":"3–15×44","tube":"25.4 mm","plane":"SFP","clk":"1/10 MIL","er":"92 mm","fov":"12,4–2,6 m / 7,1–1,5°","ill":"6 Stufen in Rot","s":"vectoroptics.de/products/vector-optics-scom-t37-paragon-3-15x44-tactical"},
  {"i":"vector-optics-scom-t39-continental-x8-2-16x44-ed-tactical","b":"Vector Optics","m":"SCOM-T39 Continental x8 2-16x44 ED Tactical","u":"L","t":"ZF","bat":"CR2032","w":675,"L":345,"dot":"VTC-10A","mag":"2–16×44","tube":"30 mm","plane":"SFP","clk":"0.1 MRAD","er":"95 mm","fov":"20,5–2,56 m","ill":"Rot, 6 Stufen","s":"vectoroptics.de/products/vector-optics-scom-t39-continental-x8-2-16x44-ed-tactical"},
  {"i":"vector-optics-scps-m03-paragon-3x18-micro-prism-scope","b":"Vector Optics","m":"SCPS-M03 Paragon 3x18 Micro Prism Scope","u":"L","t":"Prisma","bat":"CR2032","w":225,"L":77,"H":36,"fp":"Picatinny","dot":"VEPS-MBR, rot beleuchtet, 10 Stufen","mag":"3×18","er":"67,5 mm","fov":"12,9 m auf 100 m","n":"Batterie im Lieferumfang; stoßfest, regen- und nebelresistent","s":"vectoroptics.de/collections/micro-scopes"},
  {"i":"vector-optics-scps-m04-paragon-4x24-micro-prism-scope","b":"Vector Optics","m":"SCPS-M04 Paragon 4x24 Micro Prism Scope","u":"L","t":"Prisma","w":250,"L":81,"fp":"MAG-Footprint (RMSc-kompatibel)","dot":"VEPS-MBR mit BDC, rot beleuchtet, 10 Stufen","mag":"4×24","clk":"1 MOA","er":"67,5 mm","fov":"9,6 m auf 100 m","n":"Batterietyp auf der Herstellerseite nicht genannt","s":"vectoroptics.de/collections/micro-scopes"},
  {"i":"vector-optics-scps-m10-paragon-1x18-mini-prism-scope","b":"Vector Optics","m":"SCPS-M10 Paragon 1x18 Mini Prism Scope","u":"L","t":"Prisma","bat":"CR2032","w":178,"L":60.6,"dot":"rot/grün beleuchtet, 10 Stufen","mag":"1×18","clk":"1 MOA","er":"95 mm","fov":"15,1° (26,3 m auf 100 m)","n":"Batterie im Lieferumfang; stoßfest, regen- und nebelresistent","s":"vectoroptics.de/collections/micro-scopes"},
  {"i":"vector-optics-scrd-12ii-maverick-ii-1x22-genii","b":"Vector Optics","m":"SCRD-12II Maverick-II 1x22 GenII","u":"L","t":"Rotpunkt","bat":"CR2032","w":188,"L":76,"B":44,"H":38,"dn":"Höhe bis Linsenmitte","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-12ii-maverick-1x22-genii-rotpunktvisier"},
  {"i":"vector-optics-scrd-19ii-frenzy-fu-1x17x24","b":"Vector Optics","m":"SCRD-19II Frenzy FU 1x17x24","u":"K","t":"Rotpunkt","w":56,"L":46,"B":29.9,"H":24.4,"fp":"TEK","dot":"3 MOA","n":"Wassertest 30 min in 50 cm Tiefe","s":"vectoroptics.de/products/vector-optics-frenzy-1x17x24"},
  {"i":"vector-optics-scrd-26ii-nautilus-1x30-qd","b":"Vector Optics","m":"SCRD-26II Nautilus 1x30 QD","u":"L","t":"Rotpunkt","bat":"AAA","w":270,"L":110,"dot":"3 MOA","n":"stoß-, regen- und nebelresistent, keine IP-Klasse angegeben","s":"vectoroptics.de/products/vector-optics-scrd-26ii-nautilus-1x30-gen-ii"},
  {"i":"vector-optics-scrd-33-centurion-1x20","b":"Vector Optics","m":"SCRD-33 Centurion 1x20","u":"L","t":"Rotpunkt","bat":"AAA","w":175,"L":69,"B":37,"H":36,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-centurion-1x20"},
  {"i":"vector-optics-scrd-35-frenzy-x-fu-1x20x28","b":"Vector Optics","m":"SCRD-35 Frenzy-X FU 1x20x28","u":"K","t":"Rotpunkt","w":56,"L":47,"B":32.4,"H":27,"fp":"TEK","dot":"3 MOA","n":"Wassertest 30 min in 50 cm Tiefe","s":"vectoroptics.de/products/vector-optics-scrd-35-frenzy-x-1x20x28"},
  {"i":"vector-optics-scrd-36-frenzy-x-flex-1x22x26-mos","b":"Vector Optics","m":"SCRD-36 Frenzy-X FLEX 1x22x26 MOS","u":"K","t":"Rotpunkt","bat":"CR2032","w":30,"L":49.5,"B":27.4,"fp":"MOJ","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-36-frenzy-1x22x26-mos"},
  {"i":"vector-optics-scrd-37-frenzy-x-flex-1x22x26-aut","b":"Vector Optics","m":"SCRD-37 Frenzy-X FLEX 1x22x26 AUT","u":"K","t":"Rotpunkt","bat":"CR2032","w":30,"L":49.5,"B":27.4,"fp":"MOJ","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-37-frenzy-1x22x26-aut"},
  {"i":"vector-optics-scrd-38-maverick-iii-1x22-mil","b":"Vector Optics","m":"SCRD-38 Maverick-III 1x22 MIL","u":"L","t":"Rotpunkt","bat":"CR2032","w":185,"L":75,"B":45,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-38-maverick-1x22-rubber-cover"},
  {"i":"vector-optics-scrd-39-maverick-iii-1x22-sop","b":"Vector Optics","m":"SCRD-39 Maverick-III 1x22 SOP","u":"L","t":"Rotpunkt","bat":"CR2032","w":183,"L":76,"B":45,"H":31,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-maverick-1x22-dark-earth-rubber-cover"},
  {"i":"vector-optics-scrd-40-frenzy-x-fu-1x20x28-six","b":"Vector Optics","m":"SCRD-40 Frenzy-X FU 1x20x28 SIX","u":"K","t":"Rotpunkt","bat":"CR2032","w":56,"L":46,"B":32,"H":35,"fp":"TEK","dot":"6 MOA","s":"vectoroptics.de/products/vector-optics-frenzy-1x20x28-6moa-red-dot-sight"},
  {"i":"vector-optics-scrd-41-maverick-iii-1x22-s-mil","b":"Vector Optics","m":"SCRD-41 Maverick-III 1x22 S-MIL","u":"L","t":"Rotpunkt","bat":"CR2032","w":183,"L":76,"B":45,"H":41,"dn":"Höhe: Mittelpunkt bis Montage","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-41-maverick-1x22-s-mil"},
  {"i":"vector-optics-scrd-42-maverick-iii-1x22-s-sop","b":"Vector Optics","m":"SCRD-42 Maverick-III 1x22 S-SOP","u":"L","t":"Rotpunkt","bat":"CR2032","w":183,"L":76,"B":45,"H":41,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-42-maverick-1x22-s-sop"},
  {"i":"vector-optics-scrd-43-frenzy-s-fu-1x17x24-mic","b":"Vector Optics","m":"SCRD-43 Frenzy-S FU 1x17x24 MIC","u":"K","t":"Rotpunkt","bat":"CR2032","w":18.4,"L":40.9,"B":25.4,"H":24,"fp":"MGT","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-43-frenzy-s-1x17x24-mic"},
  {"i":"vector-optics-scrd-45-scrapper-1x22","b":"Vector Optics","m":"SCRD-45 Scrapper 1x22","u":"L","t":"Rotpunkt","bat":"CR2032","w":140,"L":64,"B":38,"H":70,"dot":"2 MOA","s":"vectoroptics.de/products/vector-optics-scrd-45-scrapper-1x22"},
  {"i":"vector-optics-scrd-46-scrapper-1x25-genii","b":"Vector Optics","m":"SCRD-46 Scrapper 1x25 GenII","u":"L","t":"Rotpunkt","bat":"CR2032","w":190,"L":70,"B":46,"H":70,"dot":"2 MOA","s":"vectoroptics.de/products/vector-optics-scrd-46-scrapper-1x25-gen-ii"},
  {"i":"vector-optics-scrd-47-scrapper-1x29","b":"Vector Optics","m":"SCRD-47 Scrapper 1x29","u":"L","t":"Rotpunkt","bat":"CR2032","w":200,"L":80,"B":49,"H":75,"dot":"2 MOA","s":"vectoroptics.de/products/vector-optics-scrd-47-scrapper-1x29"},
  {"i":"vector-optics-scrd-60-maverick-iv-1x20-mini-mil","b":"Vector Optics","m":"SCRD-60 Maverick-IV 1x20 Mini MIL","u":"L","t":"Rotpunkt","bat":"CR2032","w":140,"L":68,"n":"stoßfest, regen- und nebelresistent","s":"vectoroptics.de/products/vector-optics-scrd-60-maverick-1x20-mini-geniv-rotpunktvisier-mil"},
  {"i":"vector-optics-scrd-61-maverick-iv-1x20-mini-sop","b":"Vector Optics","m":"SCRD-61 Maverick-IV 1x20 Mini SOP","u":"L","t":"Rotpunkt","w":140,"L":68,"H":41,"dn":"Höhe 41 mm mit Raiser-Mount, 21 mm mit Low-Mount","s":"vectoroptics.de/products/vector-optics-scrd-61-maverick-iv-1x20-mini-sop"},
  {"i":"vector-optics-scrd-63-frenzy-plus-f3-1x18x20","b":"Vector Optics","m":"SCRD-63 Frenzy Plus F3 1x18x20","u":"KL","t":"Rotpunkt","w":81,"L":48,"B":32,"H":34,"fp":"VOD","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-63-frenzy-plus-1x18x20"},
  {"i":"vector-optics-scrd-64-frenzy-x-1x19x28-genii","b":"Vector Optics","m":"SCRD-64 Frenzy-X 1x19x28 GenII","u":"K","t":"Rotpunkt","bat":"CR2032","w":70.4,"L":46,"B":30,"H":36,"dn":"Maße inkl. Montage, Gewicht ohne Montage","fp":"MOJ","dot":"3 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar; Herstellerseiten nennen bei 64 und T64 unterschiedliche Batterien (CR2032 / CR1632), am Gerät prüfen","s":"vectoroptics.de/products/vector-optics-scrd-64-frenzy-x-1x19x28-genii"},
  {"i":"vector-optics-scrd-65-frenzy-plus-f3-1x22x32-qd","b":"Vector Optics","m":"SCRD-65 Frenzy Plus F3 1x22x32 QD","u":"KL","t":"Rotpunkt","bat":"CR2032","w":112,"L":53,"B":36,"H":44,"dn":"Gewicht und Maße inkl. Montage","fp":"GIN (kompatibel zu C-More RTS)","dot":"6 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar","s":"vectoroptics.de/products/vector-optics-scrd-65-frenzy-plus-1x22x32-qd-reflexvisier"},
  {"i":"vector-optics-scrd-67-frenzy-plus-1x31x26","b":"Vector Optics","m":"SCRD-67 Frenzy Plus 1x31x26","u":"L","t":"Rotpunkt","bat":"2× AAA","w":297,"L":97,"B":41,"H":62,"dn":"Maße inkl. Montage","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-67-frenzy-plus-1x31x26"},
  {"i":"vector-optics-scrd-68-frenzy-s-fa-1x17x20","b":"Vector Optics","m":"SCRD-68 Frenzy-S FA 1x17x20","u":"K","t":"Rotpunkt","bat":"CR1620","w":26,"L":41,"B":27,"H":35,"fp":"MGT","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-68-frenzy-s-1x17x20"},
  {"i":"vector-optics-scrd-69-scrapper-nano-1x20","b":"Vector Optics","m":"SCRD-69 Scrapper Nano 1x20","u":"L","t":"Rotpunkt","bat":"CR2032","w":123,"L":47,"B":37,"H":64,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-69-scrapper-1x20-micro"},
  {"i":"vector-optics-scrd-72-maverick-ii-1x25-genii-mos","b":"Vector Optics","m":"SCRD-72 Maverick-II 1x25 GenII MOS","u":"L","t":"Rotpunkt","bat":"CR2032","w":201,"L":68,"n":"Bewegungssensor; stoßfest, regen- und nebelresistent","s":"vectoroptics.de/products/vector-optics-scrd-72-maverick-ii-1x25-genii-motion-sensor"},
  {"i":"vector-optics-scrd-73-frenzy-s-fa-1x17x21-genii","b":"Vector Optics","m":"SCRD-73 Frenzy-S FA 1x17x21 GenII","u":"K","t":"Rotpunkt","bat":"CR1632","w":65,"L":40,"B":25.4,"H":25,"fp":"MGT","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-73-frenzy-s-1x17x21-genii"},
  {"i":"vector-optics-scrd-74-scrapper-nano-1x25","b":"Vector Optics","m":"SCRD-74 Scrapper Nano 1x25","u":"L","t":"Rotpunkt","bat":"CR2032","w":186,"L":60,"B":46,"H":63,"dn":"Höhe inkl. Montage","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-74-scrapper-1x25-micro"},
  {"i":"vector-optics-scrd-75-frenzy-plus-fa-1x18x22-enclosed","b":"Vector Optics","m":"SCRD-75 Frenzy Plus FA 1x18x22 Enclosed","u":"KL","t":"Rotpunkt","w":64,"L":47,"B":35,"H":31,"fp":"VOD","dot":"3 MOA","n":"geschlossene Bauform; stoß-, regen- und nebelresistent, keine IP-Klasse angegeben","s":"vectoroptics.de/products/vector-optics-scrd-75-1x18x22-enclosed"},
  {"i":"vector-optics-scrd-76-frenzy-flex-1x24x29-genii-6-moa","b":"Vector Optics","m":"SCRD-76 Frenzy FLEX 1x24x29 GenII 6 MOA","u":"K","t":"Rotpunkt","bat":"CR1632","w":50,"L":52,"B":36,"H":44,"dn":"Maße inkl. Montage, Gewicht ohne Montage","fp":"MOJ","dot":"6 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar","s":"vectoroptics.de/products/vector-optics-scrd-76-frenzy-1x24x29-genii-6moa-red-dot"},
  {"i":"vector-optics-scrd-77-frenzy-flex-24x29-mgt-6-moa","b":"Vector Optics","m":"SCRD-77 Frenzy FLEX 24x29 MGT 6 MOA","u":"K","t":"Rotpunkt","bat":"CR1632","w":41,"L":44,"B":33,"H":33,"dn":"ohne Montage","fp":"MGT (kompatibel zu Shield RMS/RMSc/RMSw/SMS, Sig Romeo Zero)","dot":"6 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar","s":"vectoroptics.de/products/vector-optics-scrd-76-frenzy-flex-24x29-mgt-6moa-red-dot"},
  {"i":"vector-optics-scrd-79-frenzy-f3-1x26x32-6-moa","b":"Vector Optics","m":"SCRD-79 Frenzy F3 1x26x32 6 MOA","u":"KL","t":"Rotpunkt","bat":"CR2032","w":58,"L":59.6,"B":33.1,"H":45.9,"fp":"GIN","dot":"6 MOA","s":"vectoroptics.de/products/vector-optics-scrd-79-frenzy-1x26x32-6moa"},
  {"i":"vector-optics-scrd-81-frenzy-1x16x21-glock-mos","b":"Vector Optics","m":"SCRD-81 Frenzy 1x16x21 Glock MOS","u":"K","t":"Rotpunkt","bat":"CR1632","w":33,"L":51,"B":27,"H":26,"fp":"Glock MOS (Direktmontage)","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-81-frenzy-1x16x21-glock-mos"},
  {"i":"vector-optics-scrd-82-frenzy-1x20x24-cz-shadow-2","b":"Vector Optics","m":"SCRD-82 Frenzy 1x20x24 CZ Shadow 2","u":"K","t":"Rotpunkt","bat":"CR1632","w":33,"L":51,"B":27,"H":26,"fp":"CZ Shadow 2 (Direktmontage)","dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-82-1x20x24-cz-shadow-2"},
  {"i":"vector-optics-scrd-83-frenzy-fa-1x16x24-walther-pdp-2-0","b":"Vector Optics","m":"SCRD-83 Frenzy FA 1x16x24 Walther PDP 2.0","u":"K","t":"Rotpunkt","bat":"CR1632","w":37,"fp":"Walther PDP 2.0 (Direktmontage)","dot":"3 MOA","ip":"IPX7","s":"vectoroptics.de/products/vector-optics-scrd-83-frenzy-fa-1x16x24-walther-pdp-2-0"},
  {"i":"vector-optics-scrd-c77-frenzy-flex-24x29-cdt-2-6-moa","b":"Vector Optics","m":"SCRD-C77 Frenzy FLEX 24x29 CDT 2+6 MOA","u":"K","t":"Rotpunkt","w":41,"fp":"MGT (kompatibel zu Leupold DeltaPoint/DeltaPoint Pro, Shield RMS/RMSc/RMSw/SMS, Sig Romeo Zero)","dot":"2 MOA und 6 MOA","s":"vectoroptics.de/products/vector-optics-scrd-c77-frenzy-flex-24x29-cdt-2-6moa"},
  {"i":"vector-optics-scrd-g19ii-frenzy-fu-1x17x24-green-dot","b":"Vector Optics","m":"SCRD-G19II Frenzy FU 1x17x24 Green Dot","u":"K","t":"Rotpunkt","w":56,"L":46,"B":32,"H":35,"fp":"TEK","dot":"5 MOA, grün","n":"Wassertest 30 min in 50 cm Tiefe","s":"vectoroptics.de/products/vector-optics-scrd-g19ii-frenzy-fu-1x17x24-green-dot"},
  {"i":"vector-optics-scrd-gm68-frenzy-fa-1x17x20-gmr-multi-reticle-gree","b":"Vector Optics","m":"SCRD-GM68 Frenzy FA 1x17x20 GMR Multi Reticle Green Dot","u":"K","t":"Rotpunkt","bat":"CR1620","w":26,"L":41,"B":27,"H":35,"dn":"Maße inkl. Montage für 21-mm-Picatinny","fp":"MGT (kompatibel zu Leupold DeltaPoint/DeltaPoint Pro, Shield RMS/RMSc/RMSw/SMS, Sig Romeo Zero)","dot":"Multi-Absehen, grün","s":"vectoroptics.de/products/vector-optics-scrd-gm68-frenzy-fa-1x17x20-gmr-multi-reticle-green-dot"},
  {"i":"vector-optics-scrd-gm75-frenzy-plus-fa-1x18x22-enclosed-multi-re","b":"Vector Optics","m":"SCRD-GM75 Frenzy Plus FA 1x18x22 Enclosed Multi Reticle Green Dot","u":"KL","t":"Rotpunkt","w":64,"L":47,"B":35,"H":31,"fp":"VOD (kompatibel zu Aimpoint Acro)","dot":"Multi-Absehen, grün","n":"geschlossene Bauform","s":"vectoroptics.de/products/vector-optics-scrd-gm75-frenzy-plus-fa-1x18x22-enclosed-multi-reticle-green-dot"},
  {"i":"vector-optics-scrd-gm79-frenzy-f3-1x26x32-multi-reticle-green-do","b":"Vector Optics","m":"SCRD-GM79 Frenzy F3 1x26x32 Multi Reticle Green Dot","u":"KL","t":"Rotpunkt","w":58,"L":59.6,"B":33.1,"H":45.9,"fp":"GIN (kompatibel zu C-More RTS)","dot":"Multi-Absehen, grün; 9 Helligkeitsstufen + 2 Nachtsicht-Stufen","s":"vectoroptics.de/products/vector-optics-scrd-gm79-frenzy-f3-1x26x32-multi-reticle-green-dot"},
  {"i":"vector-optics-scrd-gy12-maverick-ii-1x22-gra","b":"Vector Optics","m":"SCRD-GY12 Maverick-II 1x22 GRA","u":"L","t":"Rotpunkt","bat":"CR2032","w":188,"L":76,"B":44,"H":38,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-scrd-gy12-maverick-ii-1x22-gra"},
  {"i":"vector-optics-scrd-m36-frenzy-x-flex-1x22x26-mos-multi-reticle","b":"Vector Optics","m":"SCRD-M36 Frenzy-X FLEX 1x22x26 MOS Multi Reticle","u":"K","t":"Rotpunkt","bat":"CR2032","w":30,"L":49.5,"B":27.4,"fp":"MOJ","dot":"3 MOA, Multi-Reticle","s":"vectoroptics.de/products/vector-optics-scrd-m36-frenzy-1x22x26-mos-multi-reticle"},
  {"i":"vector-optics-scrd-m43-frenzy-s-fu-1x17x24-mos-multi-reticle","b":"Vector Optics","m":"SCRD-M43 Frenzy-S FU 1x17x24 MOS Multi Reticle","u":"K","t":"Rotpunkt","bat":"CR2032","w":18.4,"L":40.9,"H":24,"fp":"MGT","dot":"3 MOA, Multi-Reticle","s":"vectoroptics.de/products/vector-optics-scrd-m43-frenzy-s-1x17x24-mos-multi-reticle"},
  {"i":"vector-optics-scrd-m67-frenzy-plus-1x31x26-multi-reticle","b":"Vector Optics","m":"SCRD-M67 Frenzy Plus 1x31x26 Multi Reticle","u":"L","t":"Rotpunkt","bat":"2× AAA","w":297,"L":97,"B":41,"H":62,"dot":"3 MOA, Multi-Reticle","s":"vectoroptics.de/products/vector-optics-scrd-m67-frenzy-plus-1x31x26-multi-reticle"},
  {"i":"vector-optics-scrd-m68-frenzy-s-fa-1x17-mrt","b":"Vector Optics","m":"SCRD-M68 Frenzy-S FA 1x17 MRT","u":"K","t":"Rotpunkt","bat":"CR1620","w":26,"fp":"MGT","dot":"3 MOA Punkt, Kreis, Fadenkreuz","ip":"IP67","s":"vectoroptics.de/products/vector-optics-scrd-m68-frenzy-s-fa-1x17-mrt"},
  {"i":"vector-optics-scrd-m75-frenzy-plus-fa-1x18x22-enclosed-multi-ret","b":"Vector Optics","m":"SCRD-M75 Frenzy Plus FA 1x18x22 Enclosed Multi Reticle","u":"KL","t":"Rotpunkt","w":64,"L":47,"B":35,"H":31,"fp":"VOD (kompatibel zu Aimpoint Acro)","dot":"3 MOA, Multi-Reticle","n":"geschlossene Bauform","s":"vectoroptics.de/products/vector-optics-scrd-m75-frenzy-plus-fa-1x18x22-enclosed-multi-reticle"},
  {"i":"vector-optics-scrd-m76-frenzy-flex-1x24x29-genii-multi-reticle","b":"Vector Optics","m":"SCRD-M76 Frenzy FLEX 1x24x29 GenII Multi Reticle","u":"K","t":"Rotpunkt","bat":"CR1632","w":50,"L":52,"B":36,"H":44,"dn":"Maße inkl. Montage, Gewicht ohne Montage","fp":"MOJ","dot":"2 MOA, Multi-Reticle","ip":"IPX7","n":"Batterie seitlich wechselbar; stoß-, wasser- und nebelresistent","s":"vectoroptics.de/products/vector-optics-scrd-m76-frenzy-flex-1x24x29-genii-6moa-multi-reticle"},
  {"i":"vector-optics-scrd-pd12-maverick-ii-plus-1x22-dbr","b":"Vector Optics","m":"SCRD-PD12 Maverick-II Plus 1x22 DBR","u":"L","t":"Rotpunkt","bat":"CR2032","w":214,"L":84,"B":51,"H":38,"dot":"3 MOA","n":"stoß-, regen- und nebelresistent, keine IP-Klasse angegeben","s":"vectoroptics.de/products/vector-optics-scrd-pd12-maverick-ii-plus-1x22-dbr"},
  {"i":"vector-optics-scrd-ps12-maverick-ii-plus-1x22-sol","b":"Vector Optics","m":"SCRD-PS12 Maverick-II Plus 1x22 SOL","u":"L","t":"Rotpunkt","bat":"CR2032","w":214,"L":84,"B":51,"H":38,"dot":"3 MOA","n":"Solar-Variante","s":"vectoroptics.de/products/vector-optics-scrd-ps12-maverick-ii-plus-1x22-sol"},
  {"i":"vector-optics-scrd-s67-frenzy-plus-1x31x26-solar","b":"Vector Optics","m":"SCRD-S67 Frenzy Plus 1x31x26 Solar","u":"L","t":"Rotpunkt","bat":"2× AAA","w":297,"L":97,"B":41,"H":62,"dn":"Maße inkl. Montage","dot":"3 MOA","n":"Solar-Unterstützung","s":"vectoroptics.de/products/vector-optics-scrd-s67-frenzy-plus-1x31x26-solar"},
  {"i":"vector-optics-scrd-sm44-frenzy-plus-f3-1x22x32","b":"Vector Optics","m":"SCRD-SM44 Frenzy Plus F3 1x22x32","u":"KL","t":"Rotpunkt","bat":"CR2032","w":71.6,"L":53,"B":38,"H":44,"dn":"Höhe inkl. Montage, Gewicht ohne Montage","fp":"GIN (kompatibel zu C-More RTS)","dot":"3 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar","s":"vectoroptics.de/collections/leuchtpunktvisiere"},
  {"i":"vector-optics-scrd-sm45-scrapper-1x22-sol","b":"Vector Optics","m":"SCRD-SM45 Scrapper 1x22 SOL","u":"L","t":"Rotpunkt","bat":"CR2032","L":64,"B":38,"H":70,"dot":"2 MOA","n":"Solar-Variante; Herstellerseite nennt 1400 g (vermutlich Tippfehler), daher nicht übernommen","s":"vectoroptics.de/products/vector-optics-scrd-sm45-scrapper-1x22-sol"},
  {"i":"vector-optics-scrd-sm46-scrapper-1x25-sol","b":"Vector Optics","m":"SCRD-SM46 Scrapper 1x25 SOL","u":"L","t":"Rotpunkt","bat":"CR2032","w":190,"L":70,"B":52,"H":70,"dot":"2 MOA","n":"Solar-Variante","s":"vectoroptics.de/products/vector-optics-scrd-sm46-scrapper-1x25-sol"},
  {"i":"vector-optics-scrd-sm63-frenzy-plus-f3-1x18x20-sol-multi-reticle","b":"Vector Optics","m":"SCRD-SM63 Frenzy Plus F3 1x18x20 SOL Multi Reticle","u":"KL","t":"Rotpunkt","w":81,"L":46,"B":32,"H":34,"fp":"VOD","dot":"2 MOA, Multi-Reticle","n":"stoß-, nebel- und regenresistent; Solar-Variante","s":"vectoroptics.de/products/vector-optics-scrd-sm63-frenzy-plus-1x18x20-sol-multi-reticle"},
  {"i":"vector-optics-scrd-sm64-frenzy-x-flex-1x19x26-mrs-genii-solar-mu","b":"Vector Optics","m":"SCRD-SM64 Frenzy-X FLEX 1x19x26 MRS GenII Solar Multi-Reticle","u":"K","t":"Rotpunkt","bat":"CR2032","w":71.6,"L":49,"B":30,"H":38,"fp":"MOJ","dot":"3 MOA, Multi-Reticle","ip":"IPX7","n":"Solar-Unterstützung, Batterie seitlich wechselbar","s":"vectoroptics.de/products/vector-optics-scrd-sm64-frenzy-x-1x19x26-mrs-genii-solar-power-multi-reticle"},
  {"i":"vector-optics-scrd-t64-frenzy-x-flex-1x19x28-genii","b":"Vector Optics","m":"SCRD-T64 Frenzy-X FLEX 1x19x28 GenII","u":"K","t":"Rotpunkt","bat":"CR1632","w":70.4,"L":46,"B":30,"H":36,"dn":"Maße inkl. Montage, Gewicht ohne Montage","fp":"MOJ (kompatibel zu Trijicon RMR/SRO, Holosun 407C/507C/508T, Riton, Axion)","dot":"3 MOA","ip":"IPX7","n":"Batterie seitlich wechselbar; Herstellerseiten nennen bei 64 und T64 unterschiedliche Batterien (CR2032 / CR1632), am Gerät prüfen","s":"vectoroptics.de/products/vector-optics-scrd-t64-frenzy-x-1x19x28-genii"},
  {"i":"vector-optics-scrmmk-01-scrapper-1x25-mrt-paragon-3x-magnifier-s","b":"Vector Optics","m":"SCRMMK-01 Scrapper 1x25 MRT + Paragon 3x Magnifier (Set)","u":"L","t":"Rotpunkt","bat":"CR2032","w":190,"L":70,"B":46,"H":70,"dot":"2 MOA","n":"Set; Gewicht und Maße gelten für den Scrapper, der Paragon-Vergrößerer wiegt 215 g (Länge 70 mm)","s":"vectoroptics.de/products/vector-optics-scrmmk-01-scrapper-1x25-mrt-with-paragon-3x-magnifier-kit"},
  {"i":"vector-optics-scrmmk-02-scrapper-1x29-mrt-paragon-3x-magnifier-s","b":"Vector Optics","m":"SCRMMK-02 Scrapper 1x29 MRT + Paragon 3x Magnifier (Set)","u":"L","t":"Rotpunkt","bat":"CR2032","w":200,"L":80,"B":49,"H":75,"dot":"2 MOA","n":"Set; Gewicht und Maße gelten für den Scrapper, der Paragon-Vergrößerer wiegt 215 g","s":"vectoroptics.de/products/vector-optics-scrmmk-02-scrapper-1x29-mrt-with-paragon-3x-magnifier-kit"},
  {"i":"vector-optics-victoptics-opff-01-s4-4-16x44-ffp","b":"Vector Optics","m":"Victoptics OPFF-01 S4 4-16x44 FFP","u":"L","t":"ZF","bat":"keine","w":518,"L":315,"dot":"VIS-FMIL","mag":"4–16×44","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"96 mm","fov":"8,78–2,19 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opff-01-s4-4-16x44-ffp"},
  {"i":"vector-optics-victoptics-opff-02-s4-6-24x50-ffp","b":"Vector Optics","m":"Victoptics OPFF-02 S4 6-24x50 FFP","u":"L","t":"ZF","w":555,"L":375,"mag":"6–24×50","tube":"30 mm","plane":"FFP","clk":"1/10 MIL","er":"~96 mm","fov":"6,50–1,6 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opff-02-s6-6-24x50-ffp"},
  {"i":"vector-optics-victoptics-opsl09-a3-2-6x32","b":"Vector Optics","m":"Victoptics OPSL09 A3 2-6x32","u":"L","t":"ZF","w":360,"L":210,"mag":"2–6×32","tube":"25,4 mm","clk":"1/4 MOA","er":"75–95 mm","fov":"14–5,23 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl09-a3-2-6x32"},
  {"i":"vector-optics-victoptics-opsl16-s4-4-16x44","b":"Vector Optics","m":"Victoptics OPSL16 S4 4-16x44","u":"L","t":"ZF","w":500,"L":317,"dot":"MDL wire reticle","mag":"4–16×44","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"9,6–2,4 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl16-s4-4-16x44"},
  {"i":"vector-optics-victoptics-opsl18-x4-1-4x20","b":"Vector Optics","m":"Victoptics OPSL18 X4 1-4x20","u":"L","t":"ZF","w":325,"L":235,"dot":"VMD-2","mag":"18×4","tube":"25,4 mm","plane":"SFP","clk":"1/2 MOA","er":"112–95 mm","fov":"22,66–7,9 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl18-x4-1-4x20"},
  {"i":"vector-optics-victoptics-opsl19-a1-4x32","b":"Vector Optics","m":"Victoptics OPSL19 A1 4x32","u":"L","t":"ZF","bat":"keine","w":280,"L":292,"dot":"duplex","mag":"4×32","tube":"25,4 mm","clk":"1/4 MOA","er":"80–70 mm","fov":"10,12 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl19-a1-4x32"},
  {"i":"vector-optics-victoptics-opsl20-b3-3-9x40","b":"Vector Optics","m":"Victoptics OPSL20 B3 3-9x40","u":"L","t":"ZF","w":370,"L":310,"dot":"VMD-2","mag":"3–9×40","tube":"25.4 mm","plane":"SFP","clk":"1/4 MOA","er":"78 mm","fov":"6,6–2,4°","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl20-b3-3-9x40"},
  {"i":"vector-optics-victoptics-opsl21-x4-1-4x20ir","b":"Vector Optics","m":"Victoptics OPSL21 X4 1-4x20IR","u":"L","t":"ZF","bat":"CR2032","w":320,"L":235,"dot":"VMD-2","mag":"21×4","tube":"25,4 mm","plane":"SFP","clk":"1/2 MOA","er":"112–95 mm","fov":"11,16 m","ill":"Rot und Grün, je 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl21-x4-1-4x20ir"},
  {"i":"vector-optics-victoptics-opsl22-s6-1-6x24","b":"Vector Optics","m":"Victoptics OPSL22 S6 1-6x24","u":"L","t":"LPVO","w":425,"L":249,"dot":"VI-CTSIX","mag":"1–6×24","plane":"SFP","clk":"1/5 MIL","er":"101 mm","fov":"33,28–5,55 m","ill":"Rot und Grün, je 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl22-s6-1-6x24"},
  {"i":"vector-optics-victoptics-opsl25-b1-4x32c","b":"Vector Optics","m":"Victoptics OPSL25 B1 4x32C","u":"L","t":"ZF","bat":"keine","w":230,"L":191,"dn":"Gewicht ohne Montage","dot":"R14 net","mag":"4×32","tube":"25,4 mm","clk":"1/4 MOA","er":"90 mm","fov":"10,27 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl25-b1-4x32c"},
  {"i":"vector-optics-victoptics-opsl26-s4-4-16x44-coyote-fde","b":"Vector Optics","m":"Victoptics OPSL26 S4 4-16x44 Coyote FDE","u":"L","t":"ZF","w":500,"L":317,"dot":"MDL wire reticle","mag":"4–16×44","plane":"SFP","clk":"1/10 MIL","er":"95 mm","fov":"9,6–2,4 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl26-s4-4-16x44-coyote-fde"},
  {"i":"vector-optics-victoptics-opsl29-c4-3-12x40-vo-scom-22-outback","b":"Vector Optics","m":"Victoptics OPSL29 C4 3-12x40 (VO = SCOM-22 Outback)","u":"L","t":"ZF","w":510,"L":332,"dot":"mil-dot","mag":"3–12×40","tube":"25.4 mm","plane":"SFP","clk":"1/4 MOA","er":"100 mm","fov":"9,72–3,22 m","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl29-c4-3-12x40-vo-scom-22-outback"},
  {"i":"vector-optics-victoptics-opsl30-scb-2-5x24ir","b":"Vector Optics","m":"Victoptics OPSL30 SCB 2-5x24IR","u":"L","t":"ZF","w":380,"L":248,"dot":"VCB-CDO","mag":"2–5×24","tube":"30 mm","er":"96 mm","fov":"17,69–7,07 m","ill":"Absehen in Rot, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl30-scb-2-5x24ir"},
  {"i":"vector-optics-victoptics-opsl31-s4-3-12x40","b":"Vector Optics","m":"Victoptics OPSL31 S4 3-12x40","u":"L","t":"ZF","w":500,"L":317,"dot":"MDL wire reticle","mag":"3–12×40","tube":"30 mm Monotube","clk":"1/10 MIL","er":"96 mm","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl31-s4-3-12x40"},
  {"i":"vector-optics-victoptics-opsl32-s4-1-5-6x28","b":"Vector Optics","m":"Victoptics OPSL32 S4 1.5-6x28","u":"L","t":"LPVO","w":395,"L":250,"dot":"Wire VMD-2 MIL","mag":"1,5–6×28","tube":"30 mm","clk":"1/5 MIL","er":"101 mm","fov":"22,19–5,73 m","ill":"5 Stufen in Rot und Grün","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl32-s4-1-5-6x28"},
  {"i":"vector-optics-victoptics-opsl33-s6-1-6x24i-fiber","b":"Vector Optics","m":"Victoptics OPSL33 S6 1-6x24i Fiber","u":"L","t":"LPVO","w":425,"L":249,"dot":"Fiber Reticle","mag":"1–6×24","tube":"30 mm","clk":"1/5 MIL","er":"101 mm","fov":"33,28–5,54 m","ill":"6 Stufen in Rot","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl33-s6-1-6x24i-fiber"},
  {"i":"vector-optics-victoptics-opsl37-s10-1-10x24","b":"Vector Optics","m":"Victoptics OPSL37 S10 1-10x24","u":"L","t":"LPVO","bat":"CR2032","w":588,"L":274,"dot":"VS 10-1 MIL","mag":"1–10×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"101 mm","fov":"37–3,7 m","ill":"Rot & Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl37-s10-1-10x24"},
  {"i":"vector-optics-victoptics-opsl39-s10-1-10x24i","b":"Vector Optics","m":"Victoptics OPSL39 S10 1-10x24I","u":"L","t":"LPVO","bat":"CR2032","w":588,"L":274,"dot":"VS 10-1 MIL","mag":"1–10×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/4 MOA","er":"101 mm","fov":"37–3,7 m","ill":"5 Stufen Rot & Grün","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl39-s10-1-10x24i"},
  {"i":"vector-optics-victoptics-opsl122-s6-1-6x24-mit-blockmontage","b":"Vector Optics","m":"Victoptics OPSL122 S6 1-6x24 mit Blockmontage","u":"L","t":"LPVO","w":425,"L":249,"dot":"VI-CTSIX","mag":"1–6×24","plane":"SFP","er":"101 mm","ill":"Rot und Grün, je 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl122-s6-1-6x24-mit-blockmontage"},
  {"i":"vector-optics-victoptics-opsl133-s6-1-6x24i-fiber-mit-blockmonta","b":"Vector Optics","m":"Victoptics OPSL133 S6 1-6x24i Fiber mit Blockmontage","u":"L","t":"LPVO","w":425,"L":249,"dn":"Gewicht ohne Montage","dot":"Fiber Reticle","mag":"1–6×24","tube":"30 mm","clk":"1/5 MIL","er":"101 mm","fov":"33,28–5,54 m","ill":"6 Stufen in Rot","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl133-s6-1-6x24i-fiber-mit-blockmontage"},
  {"i":"vector-optics-victoptics-opsl137-s10-1-10x24-mit-blockmontage","b":"Vector Optics","m":"Victoptics OPSL137 S10 1-10x24 mit Blockmontage","u":"L","t":"LPVO","bat":"CR2032","w":588,"L":274,"dot":"VS 10-1 MIL","mag":"1–10×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/10 MIL","er":"101 mm","fov":"37–3,7 m","ill":"Rot und Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl137-s10-1-10x24-mit-blockmontage"},
  {"i":"vector-optics-victoptics-opsl139-s10-1-10x24i-mit-blockmontage","b":"Vector Optics","m":"Victoptics OPSL139 S10 1-10x24i mit Blockmontage","u":"L","t":"LPVO","bat":"CR2032","w":588,"L":274,"dot":"VS 10-1 MIL","mag":"1–10×24","tube":"30 mm Monotube","plane":"SFP","clk":"1/4 MOA","er":"101 mm","fov":"37–3,7 m / 21,2–2,1°","ill":"5 Stufen Rot & Grün, i-Fiber","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-opsl139-s10-1-10x24i-mit-blockmontage"},
  {"i":"vector-optics-victoptics-rdsl01-v2-1x18x22","b":"Vector Optics","m":"Victoptics RDSL01 V2 1x18x22","u":"KL","t":"Rotpunkt","bat":"CR2032","w":57,"L":51,"B":28,"dot":"3 MOA","s":"vectoroptics.de/products/vector-optics-victoptics-1x18x22"},
  {"i":"vector-optics-victoptics-rdsl03-z3-1x22x33","b":"Vector Optics","m":"Victoptics RDSL03 Z3 1x22x33","u":"L","t":"Rotpunkt","bat":"CR2032","w":160,"L":82,"B":48,"s":"vectoroptics.de/products/vector-optics-victoptics-tomcat-1x22x33"},
  {"i":"vector-optics-victoptics-rdsl05-t1-1x35","b":"Vector Optics","m":"Victoptics RDSL05 T1 1x35","u":"L","t":"Rotpunkt","bat":"CR2032","w":160,"L":110,"dot":"rot und grün","s":"vectoroptics.de/products/vector-optics-victoptics-1x35"},
  {"i":"vector-optics-victoptics-rdsl15-z1-1x23x34","b":"Vector Optics","m":"Victoptics RDSL15 Z1 1x23x34","u":"L","t":"Rotpunkt","bat":"CR2032","w":115,"L":80,"B":38,"s":"vectoroptics.de/products/victoptics-rdsl15-z1-1x23x34"},
  {"i":"vector-optics-victoptics-rdsl16-v3-sphinx-1x22","b":"Vector Optics","m":"Victoptics RDSL16 V3 Sphinx 1x22","u":"K","t":"Rotpunkt","bat":"CR2032","w":53,"L":48,"B":28,"fp":"TEK","dot":"3,5 MOA","n":"stoß-, regen- und nebelresistent, keine IP-Klasse angegeben","s":"vectoroptics.de/products/victoptics-rdsl16-v3-1x22"},
  {"i":"vector-optics-victoptics-rdsl25-v3-1x17x26","b":"Vector Optics","m":"Victoptics RDSL25 V3 1x17x26","u":"K","t":"Rotpunkt","w":61,"L":45,"B":30,"fp":"MOJ","dot":"3,5 MOA","s":"vectoroptics.de/products/victoptics-rdsl25-v3-1x17x26"},
  {"i":"vector-optics-victoptics-rdsl27-srd-1x20-gra","b":"Vector Optics","m":"Victoptics RDSL27 SRD 1x20 GRA","u":"L","t":"Rotpunkt","w":190,"L":79,"B":41,"H":38,"dot":"3 MOA","s":"vectoroptics.de/products/victoptics-rdsl27-srd-1x20-gra"},
  {"i":"vector-optics-victoptics-rdsl28-srd-1x20","b":"Vector Optics","m":"Victoptics RDSL28 SRD 1x20","u":"L","t":"Rotpunkt","w":190,"L":79,"B":41,"H":38,"dot":"3 MOA","s":"vectoroptics.de/products/victoptics-rdsl28-srd-1x20"},
  {"i":"vector-optics-victoptics-rdsl29-t4-1x28-scrd-05-stinger","b":"Vector Optics","m":"Victoptics RDSL29 T4 1x28 (= SCRD-05 Stinger)","u":"L","t":"Rotpunkt","w":200,"L":125,"dot":"5 MOA","s":"vectoroptics.de/products/victoptics-rdsl29-t4-1x28-vo-scrd-05-stinger"},
  {"i":"vector-optics-victoptics-rdsl30-svd-ak-1x28","b":"Vector Optics","m":"Victoptics RDSL30 SVD/AK 1x28","u":"L","t":"Rotpunkt","bat":"CR2032","w":383,"L":161,"dot":"4 MOA","s":"vectoroptics.de/products/victoptics-rdsl30-svd-ak-1x28-red-dot-sight"},
  {"i":"vector-optics-victoptics-rdsl32-v3-1x16x20","b":"Vector Optics","m":"Victoptics RDSL32 V3 1x16x20","u":"K","t":"Rotpunkt","bat":"CR2032","w":47,"L":40.8,"B":23,"H":23,"fp":"MAG","dot":"3 MOA","s":"vectoroptics.de/products/victoptics-rdsl32-v3-1x16x20"},
  {"i":"vector-optics-victoptics-rdsl33-srd-1x20x25","b":"Vector Optics","m":"Victoptics RDSL33 SRD 1x20x25","u":"K","t":"Rotpunkt","bat":"CR2032","w":28,"L":45,"B":28,"H":28,"fp":"MOJ","dot":"3 MOA","s":"vectoroptics.de/products/victoptics-rdsl33-srd-1x20x25"},
  {"i":"vector-optics-victoptics-rdsl34-srd-1x18x20-vod","b":"Vector Optics","m":"Victoptics RDSL34 SRD 1x18x20 VOD","u":"KL","t":"Rotpunkt","bat":"CR2032","w":71,"L":47,"B":34,"H":32,"fp":"VOD","dot":"4 MOA","s":"vectoroptics.de/products/victoptics-rdsl34-srd-1x18x20-vod"},
  {"i":"vector-optics-victoptics-rdsl35-omega-srd-1x27x39","b":"Vector Optics","m":"Victoptics RDSL35 Omega SRD 1x27x39","u":"KL","t":"Rotpunkt","bat":"CR2032","w":71,"L":47,"B":34,"H":32,"fp":"VOD (kompatibel zu Aimpoint Acro)","dot":"4 MOA","s":"vectoroptics.de/products/victoptics-rdsl35-srd-1x27x39"},
  {"i":"vector-optics-victoptics-rdsl36-omega-srd-1x23x33-four-reticle","b":"Vector Optics","m":"Victoptics RDSL36 Omega SRD 1x23x33 Four-Reticle","u":"L","t":"Rotpunkt","bat":"CR2032","w":193,"L":90,"B":58,"H":56,"dot":"3,5 MOA","ip":"IPX4","s":"vectoroptics.de/products/victoptics-rdsl36-omega-srd-1x23x33-four-reticle"},
  {"i":"vector-optics-victoptics-rdsl37-srd-1x30","b":"Vector Optics","m":"Victoptics RDSL37 SRD 1x30","u":"KL","t":"Rotpunkt","bat":"CR2032","w":71,"L":47,"B":34,"H":32,"fp":"VOD (kompatibel zu Aimpoint Acro)","dot":"3 MOA","s":"vectoroptics.de/products/victoptics-rdsl37-srd-1x30"},
  {"i":"vector-optics-victoptics-sso-02-svd-3-9x24-ffp","b":"Vector Optics","m":"Victoptics SSO-02 SVD 3-9x24 FFP","u":"L","t":"ZF","w":602,"L":285,"dot":"SVD","mag":"3–9×24","plane":"FFP","clk":"0,5 MIL","er":"80–76 mm","fov":"15,3–6,3 m auf 100 m","ill":"2 Stufen in Rot","n":"Victoptics = Einstiegsmarke von Vector Optics","conv":1,"s":"vectoroptics.de/products/victoptics-opff-03-svd-3-9x24-ffp"},
  {"i":"vector-optics-victoptics-vioc-01-soi-1-5-5x20","b":"Vector Optics","m":"Victoptics VIOC-01 SOI 1.5-5x20","u":"L","t":"LPVO","w":225,"L":220,"dot":"VNM-1 MIL","mag":"1,5–5×20","tube":"25,4 mm","plane":"SFP","clk":"1/5 MIL","er":"100 mm","fov":"28,3–8,5 m","ill":"Rot und Grün, je 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-vioc-01-soi-1-5-5x20"},
  {"i":"vector-optics-victoptics-vioc-02-soi-2-7x32","b":"Vector Optics","m":"Victoptics VIOC-02 SOI 2-7x32","u":"L","t":"ZF","w":328,"L":234,"dot":"VNM-1 MIL","mag":"2–7×32","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"21,2–6,1 m / 12,1–3,5°","ill":"Rot und Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-vioc-02-soi-2-7x40"},
  {"i":"vector-optics-victoptics-vioc-03-soi-3-9x40","b":"Vector Optics","m":"Victoptics VIOC-03 SOI 3-9x40","u":"L","t":"ZF","w":447,"L":305,"dot":"VNM-1 MIL","mag":"3–9×40","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"14,1–4,7 m / 8,1–2,7°","ill":"Rot und Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/vector-optics-vioc-03-soi-3-9x40"},
  {"i":"vector-optics-victoptics-vioc-04-soi-4-12x40","b":"Vector Optics","m":"Victoptics VIOC-04 SOI 4-12x40","u":"L","t":"ZF","w":458,"L":335,"dot":"VNM-1 MIL","mag":"4–12×40","tube":"25,4 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"10,6–3,5 m","ill":"5 Stufen Rot & Grün","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-vioc-04-soi-4-12x40"},
  {"i":"vector-optics-victoptics-vioc-05-soi-3-9x40-ao","b":"Vector Optics","m":"Victoptics VIOC-05 SOI 3-9x40 AO","u":"L","t":"ZF","bat":"CR2032","w":520,"L":317,"dot":"VNM-1 MIL, Wire","mag":"3–9×40","tube":"25.4 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"9,6–3,4 m / 5,5–1,95°","ill":"Rot und Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-vioc-05-soi-3-9x40-ao"},
  {"i":"vector-optics-victoptics-vioc-06-soi-4-12x40-ao","b":"Vector Optics","m":"Victoptics VIOC-06 SOI 4-12x40 AO","u":"L","t":"ZF","bat":"CR2032","w":580,"L":353,"dot":"VNM-1 MIL","mag":"4–12×40","tube":"30 mm","plane":"SFP","clk":"1/10 MIL","er":"100 mm","fov":"8,3–2,8 m / 4,76–1,6°","ill":"Rot und Grün, 5 Stufen","n":"Victoptics = Einstiegsmarke von Vector Optics","s":"vectoroptics.de/products/victoptics-vioc-06-soi-4-12x40-ao"},
  {"i":"vortex-crossfire-hd-1-4x24-dead-hold-2a-bdc-beleuchtet","b":"Vortex","m":"Crossfire HD 1-4x24 (Dead-Hold 2A BDC, beleuchtet)","u":"L","t":"LPVO","w":434,"L":241.3,"dot":"Illuminated Dead-Hold 2A BDC (MOA)","mag":"1–4×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"97 mm","fov":"36,5–8,9 m auf 100 m","n":"Verstellweg 130 MOA, 30 MOA je Umdrehung, Parallaxe 100 yd. Batterietyp auf der Seite nicht gefunden","conv":1,"s":"vortexoptics.com/crossfire-hd-1-4x24-illuminated-dead-hold-2a-bdc-moa-riflescope.html"},
  {"i":"vortex-crossfire-ii-1-4x24-v-brite-moa","b":"Vortex","m":"Crossfire II 1-4x24 (V-Brite MOA)","u":"L","t":"LPVO","bat":"CR2032","w":442,"L":243.8,"dot":"V-Brite (MOA)","mag":"1–4×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"102 mm","n":"Verstellweg 100 MOA, 30 MOA je Umdrehung, Parallaxe 100 yd. Sehfeld auf der Seite unklar angegeben und deshalb nicht übernommen","conv":1,"s":"vortexoptics.com/crossfire-ii-1-4x24-v-brite-moa.html"},
  {"i":"vortex-crossfire-red-dot-2-moa-cf-rd2","b":"Vortex","m":"Crossfire Red Dot (2 MOA, CF-RD2)","u":"L","t":"Rotpunkt","bat":"CR2032","w":147,"L":63.5,"fp":"Lower-1/3-Co-Witness-Montage, skelettiert (im Lieferumfang)","dot":"2 MOA","clk":"1 MOA","life":"bis 7.000 h (Stufe 5)","n":"Verstellweg 100 MOA. Eine zweite Vortex-Seite (Modell 2019 mit Multi-Height-Montage) nennt 5,3 oz und 50.000 h (Stufe 6)","conv":1,"s":"vortexoptics.com/vortex-crossfire-2-moa-red-dot.html"},
  {"i":"vortex-micro6x-magnifier","b":"Vortex","m":"Micro6X Magnifier","u":"L","t":"Magnifier","bat":"keine","w":309,"L":109.2,"mag":"6×","er":"64 mm","fov":"3,7° (6,4 m auf 100 m)","win":"Objektiv 28 mm","n":"Quick-Release-Flip-Mount und Riser liegen bei","conv":1,"s":"vortexoptics.com/micro-6x-magnifier.html"},
  {"i":"vortex-sparc-ii-red-dot","b":"Vortex","m":"SPARC II Red Dot","u":"L","t":"Rotpunkt","bat":"CR2032","w":167,"L":78.7,"fp":"Multi-Height-Montage (im Lieferumfang)","dot":"2 MOA","ill":"10 Stufen","win":"Objektiv 22 mm","n":"Batterie laut Lieferumfang","conv":1,"s":"vortexoptics.com/vortex-sparc-2-red-dot.html"},
  {"i":"vortex-sparc-solar-red-dot","b":"Vortex","m":"SPARC Solar Red Dot","u":"L","t":"Rotpunkt","bat":"CR2032","w":167,"L":66,"fp":"Lower-1/3-Co-Witness- und Low-Picatinny-Montage (im Lieferumfang)","dot":"2 MOA","clk":"1 MOA","life":"150.000 h (Solar und Batterie)","n":"Verstellweg 100 MOA, 42 MOA je Umdrehung; Solarzelle und Batterie","conv":1,"s":"vortexoptics.com/sparc-solar-red-dot.html"},
  {"i":"vortex-spitfire-hd-gen-ii-3x-prism-scope","b":"Vortex","m":"Spitfire HD Gen II 3x Prism Scope","u":"L","t":"Prisma","bat":"CR2032","w":264,"L":76.2,"dot":"AR-BDC4","mag":"3×","clk":"1 MOA","er":"66 mm","fov":"12,6 m auf 100 m","n":"wasserdicht (ohne Angabe der Tiefe); Montage Multi-Height (Low und Lower-1/3 mitgeliefert)","conv":1,"s":"vortexoptics.com/spitfire-hd-gen-ii-3x-prism-scope.html"},
  {"i":"vortex-spitfire-hd-gen-ii-5x-prism-scope","b":"Vortex","m":"Spitfire HD Gen II 5x Prism Scope","u":"L","t":"Prisma","bat":"CR2032","w":306,"L":91.4,"dot":"AR-BDC4","mag":"5×","clk":"1 MOA","er":"69 mm","fov":"7,8 m auf 100 m","n":"wasserdicht (ohne Angabe der Tiefe); Montage Multi-Height (Low und Lower-1/3 mitgeliefert)","conv":1,"s":"vortexoptics.com/spitfire-hd-gen-ii-5x-prism-scope.html"},
  {"i":"vortex-strike-eagle-1-8x24-ar-bdc3-sfp","b":"Vortex","m":"Strike Eagle 1-8x24 (AR-BDC3, SFP)","u":"L","t":"LPVO","bat":"CR2032","w":493,"L":254,"dot":"AR-BDC3 (MOA)","mag":"1–8×24","tube":"30 mm","plane":"SFP","clk":"1/2 MOA","er":"89 mm","fov":"36,3–4,8 m auf 100 m","n":"Batterie laut Lieferumfang; Verstellung 140 MOA; Parallaxe 100 yd","conv":1,"s":"vortexoptics.com/vortex-strike-eagle-1-8x24-ar-bdc3.html"},
  {"i":"vortex-strikefire-ii-red-green-dot-4-moa","b":"Vortex","m":"StrikeFire II Red/Green Dot (4 MOA)","u":"L","t":"Rotpunkt","w":204,"L":142.2,"dot":"4 MOA, rot oder grün","tube":"30 mm","win":"Objektiv 30 mm","n":"Batterietyp auf der Herstellerseite nicht gefunden","conv":1,"s":"vortexoptics.com/strikefire-ii-red-dot-red-green.html"},
  {"i":"vortex-venom-1-6x24-sfp-ar-bdc3","b":"Vortex","m":"Venom 1-6x24 SFP (AR-BDC3)","u":"L","t":"LPVO","bat":"CR2032","w":553,"L":261.6,"dot":"AR-BDC3","mag":"1–6×24","tube":"30 mm","plane":"SFP","clk":"1/4 MOA","er":"94 mm","fov":"42,0–6,7 m auf 100 m","n":"Verstellweg 140 MOA, 25 MOA je Umdrehung, Parallaxe 100 yd. Die Batterie steht im Lieferumfang des Venom-Bundles mit demselben Zielfernrohr","conv":1,"s":"vortexoptics.com/riflescopes-venom-1-6x24.html"},
  {"i":"vortex-venom-red-dot-3-moa","b":"Vortex","m":"Venom Red Dot (3 MOA)","u":"KL","t":"Rotpunkt","bat":"CR1632","w":30,"L":48.3,"fp":"Weaver/Picatinny-Montage (im Lieferumfang)","dot":"3 MOA (Modell VMD-3103)","life":"bis 150 h (höchste Stufe) / bis 3.000 h (niedrigere Stufen)","ill":"10 Stufen manuell oder Automatik","n":"Batterie laut Lieferumfang (CR1632, nicht CR2032). Weitere Punktgrößen nicht geprüft","conv":1,"s":"vortexoptics.com/vortex-venom-red-dot.html"},
  {"i":"vortex-viper-shotgun-enclosed-micro-red-dot-3-moa","b":"Vortex","m":"Viper Shotgun Enclosed Micro Red Dot (3 MOA)","u":"L","t":"Rotpunkt","bat":"CR2032","w":61,"L":123.4,"fp":"Integriert, für gebohrte und mit Gewinde versehene Flinten","dot":"3 MOA","clk":"1 MOA","life":"50.000 h","n":"Seite zeigt die Variante Mossy Oak Bottomland; Verstellweg 100 MOA","conv":1,"s":"vortexoptics.com/viper-shotgun-enclosed-micro-red-dot-mossy-oak-bottomland.html"}
  ];

  /* Waffen-Katalog. Erzeugt von data/build_guns.py, bitte nicht von Hand ändern.
     Werte laut Hersteller oder genannter Händlerseite (Stand 12.12.2026); leere Felder nennt die Quelle nicht.
     k K/P/L, pf Plattform, v Varianten (bl/ol/h/wd mm, w g), opt Optik-Schnittstelle, vv Herkunft, s/s2 Quellen. */
  const GUNS_ASOF = '12.12.2026';
  const GUNS_DB = [
  {"i":"walther-pdp-full-size","b":"Walther","m":"PDP Full Size","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"l":"4″","cal":"9 mm Luger","bl":102,"ol":184,"h":143,"wd":34,"w":695,"cap":"18","art":"2851822"},{"l":"4,5″","cal":"9 mm Luger","bl":115,"ol":198,"h":143,"wd":34,"w":715,"cap":"18","art":"2851741"},{"l":"5″","cal":"9 mm Luger","bl":127,"ol":210,"h":143,"wd":34,"w":745,"cap":"18","art":"2851776"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller Optics Ready und Co-Witness Ready mit niedriger Montageplattform. Welche Adapterplatten oder Footprints passen, nennt die Seite nicht"},"n":"Zubehörschiene MIL-STD-1913","s":"carl-walther.com/defense/products/p/2851822"},
  {"i":"walther-pdp-5-match-polymer","b":"Walther","m":"PDP 5″ Match Polymer","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":127,"ol":216,"h":145,"wd":40,"w":763,"cap":"18 / 20","art":"2878241"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller Optics Ready. Welche Adapterplatten oder Footprints passen, nennt die Seite nicht"},"n":"Im Lieferumfang laut Seite zwei Magazine mit 20 und eines mit 18 Patronen","s":"carl-walther.com/defense/products/p/2878241"},
  {"i":"walther-pdp-full-size-a-cut-5-1","b":"Walther","m":"PDP Full Size A-Cut 5,1″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":130,"ol":212,"h":148,"wd":34,"w":765,"cap":"18","art":"2919401"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"cut","cut":["A-CUT"],"d":"A-CUT-Schnittstelle: Laut Seite wird das Aimpoint COA direkt montiert, ohne Adapterplatte. Andere passende Optiken nennt die Seite nicht"},"s":"carl-walther.com/defense/products/p/2919401"},
  {"i":"walther-pdp-steel-frame-full-size-5-0-black-ribbon","b":"Walther","m":"PDP Steel Frame Full Size 5,0″ Black Ribbon","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"cal":"9 mm Luger","bl":127,"ol":213,"h":151,"wd":40,"w":1285,"cap":"18","art":"2896478"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller Optics Ready. Welche Adapterplatten oder Footprints passen, nennt die Seite nicht"},"s":"carl-walther.com/defense/products/p/2896478"},
  {"i":"walther-pdp-steel-frame-match-fs-5","b":"Walther","m":"PDP Steel Frame Match FS 5″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"cal":"9 mm Luger","bl":127,"ol":213,"h":150,"wd":40,"w":1195,"cap":"18 / 20","art":"2872218"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller Optics Ready. Welche Adapterplatten oder Footprints passen, nennt die Seite nicht"},"n":"Im Lieferumfang laut Seite zwei Magazine mit 20 und eines mit 18 Patronen","s":"carl-walther.com/defense/products/p/2872218"},
  {"i":"walther-pdp-steel-frame-fs-4-5","b":"Walther","m":"PDP Steel Frame FS 4,5″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"cal":"9 mm Luger","bl":114,"ol":201,"h":145,"wd":35,"w":1145,"cap":"18","art":"2872293"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"s":"carl-walther.com/defense/products/p/2872293"},
  {"i":"cz-shadow-2-or","b":"CZ","m":"Shadow 2 OR","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":120,"ol":217,"h":157,"wd":34,"w":1330,"cap":"19","art":"2001210-65 (Frankonia), TR281117 (Triebel)"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht. Triebel nennt 1.340 g, Frankonia 1.330 g","opt":{"t":"or","fam":["CZ Shadow 2"],"d":"Schlitten für eine Montageplatte gefräst, mit Abdeckplatte samt Kimme verschließbar (Triebel). Passende Montageplatten sind laut Frankonia nicht im Lieferumfang. Welche Footprints es als Platte gibt, nennen beide Seiten nicht"},"vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabelle nur als Bild. Zweite Quelle: Triebel","s":"frankonia.de/p/cz/pistole-shadow-2-or/2001210","s2":"sportwaffen-triebel.de/cz-brno/mod-cz-shadow2-or/9mmluger-optics"},
  {"i":"cz-shadow-2-sa","b":"CZ","m":"Shadow 2 SA","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, Single Action","v":[{"cal":"9 mm Luger","bl":120,"ol":217,"h":157,"wd":34,"w":1330,"cap":"19","art":"2004276"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"none","d":"Laut Quelle nicht Optics Ready"},"vv":"Werte von der Großhandelsseite des deutschen CZ-Importeurs Frankonia. Die Herstellerseite zeigt ihre Datentabelle nur als Bild","s":"frankonia-b2b.com/en/p/cz/shadow-2-sa-pistol/2004276"},
  {"i":"cz-shadow-2-target","b":"CZ","m":"Shadow 2 Target","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, Single Action","v":[{"l":"5″","cal":"9 mm Luger","bl":122,"ol":217,"h":157,"wd":45,"w":1245,"cap":"17","art":"2023122"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"none","d":"Laut Quelle nicht Optics Ready"},"n":"Die 6″-Ausführung verlinkt die Seite nur, ihre Werte fehlen hier","vv":"Werte von der Großhandelsseite des deutschen CZ-Importeurs Frankonia. Die Herstellerseite zeigt ihre Datentabelle nur als Bild","s":"frankonia-b2b.com/en/p/cz/pistol-shadow-ii-target/2023122"},
  {"i":"cz-ts-2-deep-bronze","b":"CZ","m":"TS 2 Deep Bronze","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, Single Action","v":[{"cal":"9 mm Luger","bl":134,"ol":225,"h":147,"wd":42,"w":1380,"cap":"20"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"unk","d":"Zur Optikmontage macht die Quelle keine Angabe"},"vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/cz-brno/mod-cz-ts2-deep-bronze/9mmluger/pistole"},
  {"i":"cz-ts-3-orange-or","b":"CZ","m":"TS 3 Orange OR","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn","v":[{"cal":"9 mm Luger","bl":130,"w":1470,"n":"Maße laut Händler 225 × 150 × 45 mm, ohne Angabe, welcher Wert Länge, Höhe oder Breite ist"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"cut","cut":["RMR","RMSc","DPP","K"],"d":"Laut Händler direkte Montage von RMR, RMSc, DeltaPoint Pro und Holosun K, ohne Adapterplatten"},"n":"Abzug laut Datenzeile SA. Eine Liste derselben Seite nennt einen abgestimmten Direkt-Abzug (SA/DA). Magazinkapazität nennt die Seite nicht","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/cz-brno/mod-cz-ts3-orange-or/9mmluger/pistole"},
  {"i":"sig-sauer-p320-x-five-legion","b":"SIG Sauer","m":"P320 X-Five Legion","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":127,"ol":216,"cap":"17"}],"opt":{"t":"cut","cut":["ROMEO1PRO"],"d":"Laut Händler Optic Ready über eine abnehmbare Visierplatte. Danach lässt sich das SIG Sauer ROMEO1 PRO direkt montieren. Andere Optiken nennt die Seite nicht"},"n":"Visierlänge 173 mm. Die Seite nennt 1200 g nur beim TXG-Griffmodul, deshalb fehlt hier das Gewicht der Pistole. Drei Magazine mit 17 Patronen im Lieferumfang","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/sig-sauer/mod-p320-x-five-legion/9mmluger/pistole"},
  {"i":"tanfoglio-stock-master-xtreme-or","b":"Tanfoglio","m":"Stock Master Xtreme OR","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":121,"w":1295,"cap":"19"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht. Die Datenzeile sagt ca. 1300 g","opt":{"t":"plate","multi":true,"d":"Laut Händler mit Multi-Dot-Adapterplatte, die mit vielen Bohrungen, Pins und Schrauben die meisten Red Dots aufnehmen kann. Tanfoglio empfiehlt laut Händler, die Montage einem Büchsenmacher zu überlassen"},"n":"Bull Barrel 4,76″","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/tanfoglio/mod-stock-master-xtreme-or/9mmluger-"},
  {"i":"tanfoglio-stock-master-xtreme","b":"Tanfoglio","m":"Stock Master Xtreme","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":121,"w":1295,"cap":"19"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht. Die Datenzeile sagt ca. 1300 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Quelle keine Angabe"},"n":"Titel der Händlerseite: „Stock Master Xtreme 9mmLuger | schwarz | III“","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/tanfoglio/mod-stock-master-xtreme/9mmluger-"},
  {"i":"tanfoglio-limited-master-xtreme-or","b":"Tanfoglio","m":"Limited Master Xtreme OR","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, Single Action","v":[{"cal":"9 mm Luger","bl":125,"olt":"ca. 220 mm","w":1366,"cap":"20"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"plate","multi":true,"d":"Laut Händler Optics Ready, vorbereitet für die Red-Dot-Montage, mit Multidot-Adapterplatte. Passende Red Dots nennt die Seite nicht"},"n":"Polygonlauf (Bull Barrel) 4,92″. Auch als T97L Limited Master OR Xtreme geführt","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/tanfoglio/mod-limited-master-xtreme"},
  {"i":"schmeisser-ar15-9-slim-line","b":"Schmeisser","m":"AR15-9 Slim Line","k":"P","pf":"pcc","act":"Selbstladebüchse 9 mm","v":[{"l":"10,5″","cal":"9 mm Luger","bl":266.7,"olt":"63,9 cm eingeschoben, 76,9 cm ausgezogen","cap":"10","tw":"1:10","art":"03-0270M"},{"l":"14,5″","cal":"9 mm Luger","bl":368.3,"olt":"81,0 cm eingeschoben, 89,0 cm ausgezogen","cap":"10","tw":"1:10","art":"03-0275M"}],"opt":{"t":"rail","rail":"Picatinny","d":"Picatinny-Schiene laut Hersteller, Flip-up-Visierung im Lieferumfang"},"n":"Glock-basierte Magazinplattform. M-LOK-Vorderschaft. Mündungsgewinde M14x1 mit NOFLASH-Mündungsfeuerdämpfer. Das Gewicht nennt die Herstellerseite nicht","s":"schmeisser-germany.com/ar15-9-slim-line/","conv":1},
  {"i":"schmeisser-ar15-9-sport-slim-line","b":"Schmeisser","m":"AR15-9 Sport Slim Line","k":"P","pf":"pcc","act":"Selbstladebüchse 9 mm","v":[{"l":"10,5″","cal":"9 mm Luger","bl":266.7,"olt":"63,9 cm eingeschoben, 76,9 cm ausgezogen","cap":"10","art":"03-0251M"},{"l":"14,5″","cal":"9 mm Luger","bl":368.3,"olt":"81,0 cm eingeschoben, 89,0 cm ausgezogen","cap":"10","art":"03-0256M"}],"opt":{"t":"rail","rail":"Picatinny","d":"Picatinny-Schiene laut Hersteller, Flip-up-Visierung im Lieferumfang"},"n":"Glock-basierte Magazinplattform. M-LOK-Vorderschaft. Das Gewicht nennt die Herstellerseite nicht","s":"schmeisser-germany.com/ar15-9-sport/","conv":1},
  {"i":"schmeisser-ar15-9-dynamic-pcc","b":"Schmeisser","m":"AR15-9 Dynamic PCC","k":"P","pf":"pcc","act":"Selbstladebüchse 9 mm, Masseverschluss","v":[{"l":"10,5″","cal":"9 mm Luger","bl":266.7,"olt":"63,9 cm eingeschoben, 76,9 cm ausgezogen","cap":"10","art":"03-0271M"},{"l":"14,5″","cal":"9 mm Luger","bl":368.3,"olt":"81,0 cm eingeschoben, 89,0 cm ausgezogen","cap":"10","art":"03-0275M"}],"opt":{"t":"unk","d":"Zur Optikschnittstelle macht die Seite keine Angabe"},"n":"Gerader TriggerTech-Match-Abzug, 6-fach verstellbarer Schubschaft (Standard-.223-Pufferrohr), leichter M-LOK-Handschutz. Die Seite nennt zusätzlich eine 12,5″-Ausführung, aber mit den Maßen der 10,5″ und der Artikelnummer 03-0270M der Slim Line. Auch 03-0275M steht dort ein zweites Mal. Das Gewicht nennt die Herstellerseite nicht","s":"schmeisser-germany.com/ar15-9-dynamic-pcc/","conv":1},
  {"i":"schmeisser-ar15-9-dynamic-pcc-sport","b":"Schmeisser","m":"AR15-9 Dynamic PCC Sport","k":"P","pf":"pcc","act":"Selbstladebüchse 9 mm, Masseverschluss","v":[{"l":"10,5″","cal":"9 mm Luger","bl":266.7,"olt":"63,9 cm eingeschoben, 76,9 cm ausgezogen","cap":"10","tw":"1:10","art":"03-0252M"},{"l":"12,5″","cal":"9 mm Luger","bl":317,"olt":"69,3 cm eingeschoben, 76,9 cm ausgezogen (Händler)","w":3040,"cap":"10","tw":"1:10","art":"03-0253M","n":"Lauflänge, Länge und Gewicht laut Händler Triebel (TR299406). Die Herstellerseite nennt für 03-0253M die Maße der 10,5″"},{"l":"14,5″","cal":"9 mm Luger","bl":368.3,"olt":"81,0 cm eingeschoben, 89,0 cm ausgezogen","cap":"10","tw":"1:10","art":"03-0254M"}],"opt":{"t":"unk","d":"Zur Optikschnittstelle machen Hersteller- und Händlerseite keine Angabe"},"n":"Gerader TriggerTech-Match-Abzug, 6-fach verstellbarer Schubschaft (Standard-.223-Pufferrohr), leichter M-LOK-Handschutz. Gewicht nur für die 12,5″ und nur laut Händler, dort ohne Angabe, was es einschließt","s":"schmeisser-germany.com/ar15-9-dynamic-pcc-sport/","s2":"sportwaffen-triebel.de/schmeisser/mod-ar15-9-pcc-bronze-125/9mmluger","conv":1},
  {"i":"bergara-b14-hmr","b":"Bergara","m":"B14 HMR","k":"L","pf":"bolt","act":"Repetierbüchse","v":[{"cal":".308 Win","bl":508,"ol":1016,"w":4310,"cap":"5","tw":"1:10 in"},{"cal":"6,5 Creedmoor","bl":558.8,"ol":1066.8,"w":4350,"cap":"5","tw":"1:8 in"},{"cal":".22-250 Rem","bl":609.6,"ol":1117.6,"w":4400,"cap":"5","tw":"1:9 in"},{"cal":".450 Bushmaster","bl":508,"ol":1016,"w":4310,"cap":"5","tw":"1:24 in"},{"cal":"6,5 PRC","bl":609.6,"ol":1117.6,"w":4400,"cap":"3","tw":"1:8 in"},{"cal":".300 Win Mag","bl":660.4,"ol":1206.5,"w":4490,"cap":"5","tw":"1:10 in"},{"cal":".300 PRC","bl":660.4,"ol":1206.5,"w":4490,"cap":"5","tw":"1:9 in"},{"cal":"7 mm PRC","bl":609.6,"ol":1155.7,"w":4450,"cap":"5","tw":"1:8 in"}],"opt":{"t":"unk","d":"Zur Zielfernrohrmontage (Bohrbild, Schiene) macht die Seite keine Angabe"},"n":"Abnehmbares AICS-Magazin. Werte von der US-Seite des Herstellers, die Linksausführung hat laut Seite dieselben Werte","s":"bergara.online/us/rifles/b14/hmr-rifle/","conv":1},
  {"i":"bergara-premier-hmr-pro","b":"Bergara","m":"Premier HMR Pro","k":"L","pf":"bolt","act":"Repetierbüchse","v":[{"cal":".308 Win","bl":508,"ol":1016,"w":4220,"cap":"5","tw":"1:10 in","art":"BPR20-308MC"},{"cal":"6,5 Creedmoor","bl":609.6,"ol":1117.6,"w":4310,"cap":"5","tw":"1:8 in","art":"BPR20-65MC"},{"cal":"6,5 Creedmoor","bl":609.6,"ol":1117.6,"w":4350,"cap":"5","tw":"1:8 in","art":"BPR20-65MCHB"},{"cal":"6,5 PRC","bl":660.4,"ol":1168.4,"w":4400,"cap":"3","tw":"1:8 in","art":"BPR20-65PRC"},{"cal":".22-250 Rem","bl":609.6,"ol":1117.6,"w":4310,"cap":"5","tw":"1:9 in","art":"BPR20-250MC"},{"cal":".300 Win Mag","bl":660.4,"ol":1206.5,"w":4450,"cap":"5","tw":"1:10 in","art":"BPR20-300MC"},{"cal":".300 PRC","bl":660.4,"ol":1206.5,"w":4450,"cap":"5","tw":"1:9 in","art":"BPR20-300PRCMC"},{"cal":"7 mm PRC","bl":609.6,"ol":1155.7,"w":4400,"cap":"5","tw":"1:8 in","art":"BPR20-7PRC"}],"opt":{"t":"base","base":"Remington 700 (Schrauben 8-40)","d":"Laut Seite nutzen alle Premier-Büchsen eine Zielfernrohrbasis im R700-Muster mit 8-40-Schrauben. Ob eine Basis beiliegt, sagt die Seite nicht"},"n":"Abnehmbares AICS-Magazin. Werte von der US-Seite des Herstellers","s":"bergara.online/us/rifles/premier/hmr-pro-rifle/","conv":1},
  {"i":"sig-sauer-p211-full-size","b":"SIG Sauer","m":"P211 Full Size","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011-Bauweise)","v":[{"cal":"9 mm Luger","bl":127,"ol":215.9,"h":137.2,"wd":37.6,"w":1006,"cap":"17 / 21","art":"211F-9-BXR3"}],"wn":"Laut Hersteller mit Magazin. Die Ausführung RXSL nennt die Seite mit 6 in Höhe und 46.6 oz","opt":{"t":"or","d":"Laut Hersteller Optic Ready mit dem Footprint SIG-LOC PRO. Welche Optiken außer denen von SIG passen, nennt die Seite nicht"},"n":"Bull Barrel. Visierlänge 6.5 in. Griffstück aus Leichtmetall. Ein Magazin mit 17 und zwei mit 21 Patronen im Lieferumfang","s":"sigsauer.com/p211-full-size.html","conv":1},
  {"i":"sig-sauer-p211-carry","b":"SIG Sauer","m":"P211 Carry","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011-Bauweise)","v":[{"cal":"9 mm Luger","bl":106.7,"ol":193,"h":137.2,"wd":37.6,"w":938,"cap":"17 / 21","art":"211CA-9-BXR3"}],"wn":"Laut Hersteller mit Magazin","opt":{"t":"or","d":"Laut Hersteller Optic Ready mit dem Footprint SIG-LOC PRO. Welche Optiken außer denen von SIG passen, nennt die Seite nicht"},"n":"Visierlänge 5.8 in. Griffstück aus Leichtmetall","s":"sigsauer.com/p211-carry.html","conv":1},
  {"i":"sig-sauer-p210-target","b":"SIG Sauer","m":"P210 Target","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action","v":[{"cal":"9 mm Luger","bl":127,"ol":203,"h":134,"wd":39,"w":1046,"cap":"8","art":"210A-9-TGT"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht. Eine Shop-Unterseite desselben Herstellers nennt 214 mm Länge, 40 mm Breite und 1,12 kg","opt":{"t":"none","d":"Eine Optikschnittstelle nennt die Seite nicht; das Modell hat eine einstellbare Visierung"},"n":"Edelstahl-Griffstück, Walnussgriffschalen, Visierlänge 170 mm. Zwei Magazine mit 8 Patronen","s":"sigsauer.com/p210-target.html"},
  {"i":"sig-sauer-p226-xfive","b":"SIG Sauer","m":"P226-XFIVE","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, Single Action","v":[{"cal":"9 mm Luger","bl":127,"ol":220,"h":150,"wd":43,"w":1293,"cap":"20","art":"226X5-9-CLASSIC"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Herstellertabelle Optic Ready, als Footprint steht dort „PRO“. Passende Platten nennt die Seite nicht"},"n":"Bull Barrel, Edelstahl-Griffstück, Visierlänge 173 mm, Abzug SAO AX3. Drei Magazine mit 20 Patronen","s":"sigsauer.com/p226-xfive.html"},
  {"i":"sig-sauer-p226-x-romeo-x-sig-loc-pro","b":"SIG Sauer","m":"P226-X ROMEO-X SIG-LOC PRO","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, DA/SA","v":[{"cal":"9 mm Luger","bl":111.76,"ol":203.2,"h":148.6,"wd":36.6,"w":995,"cap":"18","art":"226X-9-RXSL"}],"wn":"Laut Hersteller mit Magazin; ob die montierte Optik eingerechnet ist, sagt die Seite nicht","opt":{"t":"cut","d":"Laut Hersteller mit montierter Optik ROMEO-X über die Schnittstelle SIG-LOC PRO"},"n":"Einstellbarer AX2-Abzug DA/SA, Griffstück aus Leichtmetall, Visierlänge 6 in. Drei Magazine mit 18 Patronen","s":"sigsauer.com/p226x-romeo-x-sig-loc-pro.html","conv":1},
  {"i":"sig-sauer-p320-xten","b":"SIG Sauer","m":"P320-XTEN","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"10 mm Auto","bl":127,"ol":216,"h":142,"wd":33,"w":936,"cap":"15","art":"320X5-10-BXR3-R2"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"plate","plates":[["Dichtplatte","Für Trijicon RMR laut Hersteller nötig",["RMR"]]],"d":"Laut Hersteller Optic-Ready-Schlitten, passend für ROMEO2 und Trijicon RMR (RMR nur mit Dichtplatte)"},"n":"Bull Barrel 5 in, flacher X-Abzug, Visierlänge 171 mm. Zwei Magazine mit 15 Patronen","s":"sigsauer.com/p320-xten.html"},
  {"i":"sig-sauer-p320-xfive-sxg","b":"SIG Sauer","m":"P320-XFIVE SXG","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahl-Griffmodul","v":[{"cal":"9 mm Luger","bl":127,"ol":216,"h":147.3,"wd":41,"w":1412,"cap":"21"}],"wn":"Laut Hersteller mit Magazin","opt":{"t":"or","d":"Laut Herstellertabelle Optic Ready, als Footprint steht dort „PRO“. Passende Platten nennt die Seite nicht"},"n":"Griffmodul SXG aus Edelstahl mit G10-Griffschalen. Drei Magazine mit 21 Patronen","s":"sigsauer.com/p320-xfive-sxg.html"},
  {"i":"laugo-arms-alien-standard","b":"Laugo Arms","m":"Alien Standard","k":"K","pf":"striker","act":"Selbstladepistole, gasgebremster Masseverschluss, Schlagbolzenabzug","v":[{"cal":"9 mm Luger","bl":124,"w":1200,"cap":"17","art":"TR299193"}],"wn":"Laut Händler rund 1.200 g, ohne Angabe zum Magazin","opt":{"t":"unk","d":"Die Seite erwähnt ein kleines Leuchtpunktvisier auf der Waffe, nennt aber keine Schnittstelle oder Platte"},"n":"Visier am Griffstück fest. Abzug ca. 1400 g. Zwei Magazine mit 17 Patronen. Laufgewinde 1/2″x28 laut Titel","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/laugo-arms/mod-alien"},
  {"i":"laugo-arms-alien-target-ii-6","b":"Laugo Arms","m":"Alien Target II 6″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzenabzug","v":[{"cal":"9 mm Luger","bl":152,"w":1270,"cap":"17","art":"TR297495"}],"wn":"Laut Händler ca. 1.270 g, ohne Angabe zum Magazin","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"6-Positionen-Visier Q-Sight. Abzug ca. 1400 g. Zwei Magazine mit 17 Patronen","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/laugo-arms/mod-alien-target-ii--6/9mmluger-"},
  {"i":"laugo-arms-alien-remus","b":"Laugo Arms","m":"Alien Remus","k":"K","pf":"striker","act":"Selbstladepistole, gasverzögerter Masseverschluss","v":[{"cal":"9 mm Luger","bl":101.6,"w":825,"cap":"15 / 17","n":"Maße laut Hersteller 7.2″ × 5.5″ × 1.3″, laut Händler 18,3 × 14,0 × 3,3 cm, jeweils ohne Angabe, welcher Wert Länge, Höhe oder Breite ist"}],"wn":"Laut Hersteller 29 oz bzw. 825 g, ohne Angabe zum Magazin. Der Händler nennt zusätzlich ca. 1.200 g","opt":{"t":"plate","plates":[["Remus PTR","Wechselbares Optikmontagesystem laut Hersteller; Adapterschiene mit SHIELD-Footprint laut Händler",["RMS"]]],"d":"Laut Hersteller lässt sich die Optik mit dem Remus-PTR-System wechseln, ohne den Nullpunkt zu verlieren. Laut Händler (OpticKit) liegt eine Adapterschiene mit SHIELD-Footprint bei, ohne Leuchtpunktvisier"},"n":"Bündiges Magazin mit 15 Patronen laut Hersteller; der Händler nennt für das OpticKit Magazine mit 15 und 17 Patronen. Abzug ca. 1400 g laut Händler","vv":"Lauf, Gewicht und Kapazität von der US-Herstellerseite, Ausstattung des OpticKits vom Händler Triebel","s":"laugoarmsusa.com/alien-remus/","s2":"sportwaffen-triebel.de/laugo-arms/mod-alien-remus-optickit/9mmluger-","conv":1},
  {"i":"stp-duty-one-5-0","b":"STP","m":"Duty One 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 225 mm","w":1250,"cap":"9"},{"cal":".45 ACP","bl":127,"olt":"ca. 225 mm","w":1250,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Novak Tactical fest, Targetkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/duty-one-5/","conv":1},
  {"i":"stp-perfect-classic-5-4","b":"STP","m":"Perfect Classic 5.4","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":137.2,"olt":"ca. 225 mm","w":1235,"cap":"10"},{"cal":".40 S&W","bl":137.2,"olt":"ca. 225 mm","w":1235,"cap":"10"},{"cal":".45 ACP","bl":137.2,"olt":"ca. 225 mm","w":1235,"cap":"8"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Lichtleiterkorn. Die Seite nennt den Lauf als „5.4 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Abzugskit von Extreme Engineering mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/perfect-classic-54/","conv":1},
  {"i":"stp-rm-5-0","b":"STP","m":"RM 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 220 mm","w":1260,"cap":"9"},{"cal":".45 ACP","bl":127,"olt":"ca. 220 mm","w":1260,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/rm-5/","conv":1},
  {"i":"stp-sentry-5-0","b":"STP","m":"Sentry 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 225 mm","w":1245,"cap":"10"},{"cal":".40 S&W","bl":127,"olt":"ca. 225 mm","w":1245,"cap":"10"},{"cal":".45 ACP","bl":127,"olt":"ca. 225 mm","w":1245,"cap":"8"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „5.0 bushing“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/sentry-5/","conv":1},
  {"i":"stp-sentry-6-0","b":"STP","m":"Sentry 6.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1250,"cap":"10"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1250,"cap":"8"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bushing“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/sentry-6/","conv":1},
  {"i":"stp-tm-6-0-aristocrat","b":"STP","m":"TM 6.0 Aristocrat","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1390,"cap":"9"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1390,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Aristocrat verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/tm-6-aristocrat/","conv":1},
  {"i":"stp-tm-6-0-bomar","b":"STP","m":"TM 6.0 Bomar","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1390,"cap":"9"},{"cal":".40 S&W","bl":152.4,"olt":"ca. 250 mm","w":1390,"cap":"10"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1390,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/tm-6-bomar/","conv":1},
  {"i":"stp-tm-6-0-bomar-bds-1300","b":"STP","m":"TM 6.0 Bomar BDS 1300","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1260,"cap":"9"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/1911er-einreihig/tm-6-bomar-1300/","conv":1},
  {"i":"stp-black-major-5-0","b":"STP","m":"Black Major 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 220 mm","w":1250,"cap":"17"},{"cal":".40 S&W","bl":127,"olt":"ca. 220 mm","w":1250,"cap":"15"},{"cal":".45 ACP","bl":127,"olt":"ca. 220 mm","w":1250,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Lichtleiterkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Abzugskit von Extreme Engineering mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/black-major-5/","conv":1},
  {"i":"stp-black-major-6-0","b":"STP","m":"Black Major 6.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1410,"cap":"17"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1410,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Abzugskit von Extreme Engineering mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/black-major-6/","conv":1},
  {"i":"stp-dag-5-4","b":"STP","m":"DAG 5.4","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":137.2,"olt":"ca. 230 mm","w":1325,"cap":"17"},{"cal":".40 S&W","bl":137.2,"olt":"ca. 230 mm","w":1325,"cap":"15"},{"cal":".45 ACP","bl":137.2,"olt":"ca. 230 mm","w":1325}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „5.4 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Für .45 ACP nennt die Seite keine Kapazität","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/dag-5-4/","conv":1},
  {"i":"stp-igel-6-0-aristo","b":"STP","m":"Igel 6.0 Aristo","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1380,"cap":"17"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1380,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Aristocrat verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/igel-6-aristo/","conv":1},
  {"i":"stp-igel-6-0-bomar","b":"STP","m":"Igel 6.0 Bomar","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1380,"cap":"17"},{"cal":".40 S&W","bl":152.4,"olt":"ca. 250 mm","w":1380,"cap":"15"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1380,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/igel-6-bomar/","conv":1},
  {"i":"stp-lisa-5-0","b":"STP","m":"Lisa 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"17"},{"cal":".40 S&W","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"15"},{"cal":".45 ACP","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/lisa-5/","conv":1},
  {"i":"stp-loki-5-0","b":"STP","m":"Loki 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"17"},{"cal":".40 S&W","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"15"},{"cal":".45 ACP","bl":127,"olt":"ca. 225 mm","w":1315,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar, Targetkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/loki-5/","conv":1},
  {"i":"stp-rosa-6-0","b":"STP","m":"Rosa 6.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 250 mm","w":1340,"cap":"17"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 250 mm","w":1340,"cap":"11"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Bomar verstellbar oder Aristocrat mit 3 Positionen, Targetkorn. Die Seite nennt den Lauf als „6.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/rosa-6/","conv":1},
  {"i":"stp-swat-4-0","b":"STP","m":"SWAT 4.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":101.6,"olt":"ca. 195 mm","w":1200,"cap":"17"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Novak Tactical fest, Targetkorn. Die Seite nennt den Lauf als „4.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Als Kaliber nennt die Seite nur 9×19; die Kapazitätsangabe führt zusätzlich .40 S&W (15) und .45 ACP (11) auf","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/swat-4/","conv":1},
  {"i":"stp-swat-5-0","b":"STP","m":"SWAT 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011, zweireihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 220 mm","w":1240,"cap":"17"},{"cal":".40 S&W","bl":127,"olt":"ca. 220 mm","w":1240,"cap":"15"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Visierung: Novak Tactical fest, Targetkorn. Die Seite nennt den Lauf als „5.0 bull“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Die Kapazitätsangabe führt zusätzlich .45 ACP (11), als Kaliber nennt die Seite aber nur 9×19 und .40 S&W","s":"stpgun.de/artikel/stp-guns/2011er-zweireihig/swat-5/","conv":1},
  {"i":"stp-elsa-5-0","b":"STP","m":"Elsa 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action, Open-Gun mit Kompensator","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 270 mm","w":1400,"cap":"17"},{"cal":".38 Super","bl":127,"olt":"ca. 270 mm","w":1400,"cap":"17"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"cut","d":"Laut Hersteller mit C-More-Rotpunktvisier. Für andere Optiken nennt die Seite keine Montage"},"kp":1,"n":"Visierung: C-More-Rotpunktvisier. Die Seite nennt den Lauf als „5.0 Polygonlauf“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Kompensator: MonoComp","s":"stpgun.de/artikel/stp-guns/open-guns/elsa-5-0/","conv":1},
  {"i":"stp-max-open-5-0-t2","b":"STP","m":"Max Open 5.0 T2","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action, Open-Gun mit Kompensator","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 270 mm","w":1400,"cap":"17"},{"cal":".38 Super","bl":127,"olt":"ca. 270 mm","w":1400}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"cut","d":"Laut Hersteller mit C-More-Rotpunktvisier. Für andere Optiken nennt die Seite keine Montage"},"kp":1,"n":"Visierung: C-More-Rotpunktvisier. Die Seite nennt den Lauf als „5.0 Polygonlauf“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Abzugskit von Extreme Engineering mit verstellbarem Triggerstop. Für .38 Super nennt die Seite keine Kapazität. Kompensator: MonoComp","s":"stpgun.de/artikel/stp-guns/open-guns/max-open-5/","conv":1},
  {"i":"stp-berta","b":"STP","m":"Berta","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action, Open-Gun mit Kompensator","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 270 mm","w":1400,"cap":"17"},{"cal":".38 Super","bl":127,"olt":"ca. 270 mm","w":1400}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"cut","d":"Laut Hersteller mit C-More-Rotpunktvisier. Für andere Optiken nennt die Seite keine Montage"},"kp":1,"n":"Visierung: C-More-Rotpunktvisier. Die Seite nennt den Lauf als „5.0 Polygonlauf“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Abzugskit von Extreme Engineering mit verstellbarem Triggerstop. Die Seite heißt „Berta 5.0 / 6.0“, nennt aber nur Werte mit 5.0-Lauf. Für .38 Super nennt sie keine Kapazität. Kompensator: MonoComp","s":"stpgun.de/artikel/stp-guns/open-guns/berta/","conv":1},
  {"i":"stp-nonna-9-6-0","b":"STP","m":"Nonna 9 6.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action, Open-Gun mit Kompensator","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 250 mm","w":1460,"cap":"20"},{"cal":".38 Super","bl":127,"olt":"ca. 250 mm","w":1460}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"cut","d":"Laut Hersteller mit Trijicon SRO auf Winkelmontage mit Daumenplatte. Für andere Optiken nennt die Seite keine Montage"},"kp":1,"n":"Visierung: Trijicon SRO auf Winkelmontage mit Daumenplatte. Die Seite nennt den Lauf als „5.0 Polygonlauf + 1.0 Sieglecomp“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Für .38 Super nennt die Seite keine Kapazität. Kompensator: Siegle-Kompensator, laut Seite zusammen mit dem Lauf 6 Zoll","s":"stpgun.de/artikel/stp-guns/open-guns/nonna/","conv":1},
  {"i":"stp-lanny-9-5-4","b":"STP","m":"Lanny 9 5.4","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action, mit Kompensator","v":[{"cal":"9 mm Luger","bl":137.2,"olt":"ca. 225 mm","w":1295,"cap":"17"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"plate","d":"Laut Hersteller bietet STP für dieses Modell Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"kp":1,"n":"Visierung: Optic-Ready-Target-Visier mit Fiberkorn. Die Seite nennt den Lauf als „5.4 Polygonlauf“; die App liest die Zahl als Zoll, wie es die Modellbezeichnung nahelegt. Matchabzug mit verstellbarem Triggerstop. Kompensator: Sieglecomp","s":"stpgun.de/artikel/stp-guns/open-guns/lanny-9-54/","conv":1},
  {"i":"stp-lodur-6-0-1500","b":"STP","m":"Lodur 6.0 1500","k":"K","pf":"revolver","act":"Revolver","v":[{"cal":".357 Magnum","bl":152.4,"olt":"ca. 290 mm"},{"cal":".38 Special","bl":152.4,"olt":"ca. 290 mm"}],"wn":"Laut Hersteller unter 1.500 g (DSB-Grenze), deshalb ohne genaue Zahl","opt":{"t":"rail","rail":"Picatinny-Einsatz","d":"Laut Hersteller Aristocrat-Visierschiene mit 3 Positionen und Picatinny-Einsatz. Optic-Ready-Visiere und Adapterplatten bietet STP zusätzlich an"},"n":"Polygonlauf. Abzug 1.100 g mit Triggerstop. Die Seite nennt den Lauf als „6.0 Polygonlauf“; die App liest die Zahl als Zoll. Kammeranzahl nennt die Seite nicht","s":"stpgun.de/artikel/stp-guns/revolver/lodur-6/","conv":1},
  {"i":"stp-sissi-5-0","b":"STP","m":"Sissi 5.0","k":"K","pf":"revolver","act":"Revolver","v":[{"cal":".357 Magnum","bl":127,"olt":"ca. 275 mm","w":1450}],"wn":"Laut Hersteller ca. 1.450 g","opt":{"t":"plate","d":"Laut Hersteller bietet STP Optic-Ready-Visiere und Adapterplatten an. Welche Footprints es gibt, nennt die Seite nicht"},"n":"Polygonlauf, LPA-Visier mit Targetkorn. Abzug 1.100 g mit Triggerstop. Die Seite nennt den Lauf als „5.0 Polygonlauf“; die App liest die Zahl als Zoll. Kammeranzahl nennt die Seite nicht","s":"stpgun.de/artikel/stp-guns/revolver/sissi-5/","conv":1},
  {"i":"stp-sparta-5-0","b":"STP","m":"Sparta 5.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":127,"olt":"ca. 220 mm","w":1227,"cap":"9"},{"cal":".45 ACP","bl":127,"olt":"ca. 220 mm","w":1227,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Bull Barrel 5″, Bomar-Visierung verstellbar. Einstellbarer Abzug gegen Aufpreis","s":"stpgun.de/artikel/sparta-guns/sparta-50/","conv":1},
  {"i":"stp-sparta-6-0","b":"STP","m":"Sparta 6.0","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911, einreihig)","v":[{"cal":"9 mm Luger","bl":152.4,"olt":"ca. 245 mm","w":1320,"cap":"9"},{"cal":".45 ACP","bl":152.4,"olt":"ca. 245 mm","w":1320,"cap":"7"}],"wn":"Laut Hersteller ca.-Wert inklusive Magazin. Die Seite nennt ein Gewicht für alle Kaliber","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Bull Barrel 6″, Bomar-Visierung verstellbar. Abzugseinstellung gegen Aufpreis. Wechselsystem laut Seite nur in Kaliber .22","s":"stpgun.de/artikel/sparta-guns/sparta-60/","conv":1},
  {"i":"bul-armory-sas-ii-ultralight","b":"BUL Armory","m":"SAS II Ultralight","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":82.5,"w":670,"cap":"16"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","plates":[["B.A.O Micro","Holosun K / RMSc laut Hersteller",["K","RMSc"]]],"d":"Laut Hersteller Optiksystem „B.A.O Micro (Holosun K / RMSc)“"},"n":"Bull Barrel 3,25″. Link Trigger System, Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/ultralight-1","conv":1},
  {"i":"bul-armory-sas-ii-ultralight-pro","b":"BUL Armory","m":"SAS II Ultralight PRO","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":82.5,"w":670,"cap":"16"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","plates":[["B.A.O Micro","Holosun K / RMSc laut Hersteller",["K","RMSc"]]],"d":"Laut Hersteller Optiksystem „B.A.O Micro (Holosun K / RMSc)“"},"n":"Bull Barrel 3,25″ mit V6-Ports. Link Trigger System, Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/ultralight-pro-1","conv":1},
  {"i":"bul-armory-sas-ii-edc","b":"BUL Armory","m":"SAS II EDC","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":107.9,"w":758,"cap":"18"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″. Link Trigger System, Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/edc-2","conv":1},
  {"i":"bul-armory-sas-ii-edc-pro","b":"BUL Armory","m":"SAS II EDC PRO","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":107.9,"w":758,"cap":"18"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″ mit V8-Ports. Link Trigger System, Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/edc-pro-2","conv":1},
  {"i":"bul-armory-sas-ii-edc-compact","b":"BUL Armory","m":"SAS II EDC Compact","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":107.9,"w":742,"cap":"16"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″. Link Trigger System","s":"global.bularmory.com/product-page/edc-compact","conv":1},
  {"i":"bul-armory-sas-ii-edc-pro-compact","b":"BUL Armory","m":"SAS II EDC PRO Compact","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":107.9,"w":742,"cap":"16"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″ mit V8-Ports. Link Trigger System, Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/edc-pro-compact","conv":1},
  {"i":"bul-armory-sas-ii-tac","b":"BUL Armory","m":"SAS II TAC","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"l":"4,25″","cal":"9 mm Luger","bl":107.9,"w":908,"cap":"20"},{"l":"5″","cal":"9 mm Luger","bl":127,"w":1000,"cap":"20"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel. Link Trigger System, Abzug bis 3,2 lbs","s":"global.bularmory.com/product-page/tac-1","conv":1},
  {"i":"bul-armory-sas-ii-tac-pro","b":"BUL Armory","m":"SAS II TAC PRO","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"l":"4,25″","cal":"9 mm Luger","bl":107.9,"w":908,"cap":"20"},{"l":"5″","cal":"9 mm Luger","bl":127,"w":1000,"cap":"20"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel mit V8-Ports. Link Trigger System, Abzug bis 3,2 lbs","s":"global.bularmory.com/product-page/tac-pro-1","conv":1},
  {"i":"bul-armory-sas-ii-tac-comp","b":"BUL Armory","m":"SAS II TAC Comp","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":127,"w":987,"cap":"20"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"kp":1,"n":"Einteiliger Hybrid-Bull-Barrel 5″ mit V6-Ports, kompensiert. Link Trigger System, Abzug bis 3 lbs","s":"global.bularmory.com/product-page/tac-comp-1","conv":1},
  {"i":"bul-armory-sas-ii-blaze","b":"BUL Armory","m":"SAS II Blaze","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":127,"w":1120,"cap":"22"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Competition Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 5″. Link Trigger System","s":"global.bularmory.com/product-page/blaze-1","conv":1},
  {"i":"bul-armory-sas-ii-spitfire","b":"BUL Armory","m":"SAS II Spitfire","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":129.5,"w":1684,"cap":"28"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „PYRUS optic mount / B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"kp":1,"n":"Einteiliger Hybrid-Bull-Barrel 5,1″ (V4), kompensiert. Link Trigger System, Abzug bis 2,0 lbs","s":"global.bularmory.com/product-page/spitfire-1","conv":1},
  {"i":"bul-armory-sas-ii-fireball","b":"BUL Armory","m":"SAS II Fireball","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":127,"w":1260,"cap":"28"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „PYRUS optic mount / B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"kp":1,"n":"Einteiliger kompensierter Bull Barrel 5″. Link Trigger System, Abzug bis 2,0 lbs","s":"global.bularmory.com/product-page/fireball","conv":1},
  {"i":"bul-armory-sas-ii-bullesteros","b":"BUL Armory","m":"SAS II Bullesteros","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn (SAS II)","v":[{"cal":"9 mm Luger","bl":144.8,"w":1383,"cap":"28"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „PYRUS optic mount / B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"kp":1,"n":"Einteiliger Hybrid-Bull-Barrel 5,7″ (V2), kompensiert. Link Trigger System, Abzug bis 2,0 lbs","s":"global.bularmory.com/product-page/bullesteros","conv":1},
  {"i":"bul-armory-1911-sof","b":"BUL Armory","m":"1911 SOF","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911)","v":[{"cal":"9 mm Luger","bl":107.9,"w":1064,"cap":"10"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″. Gebogener, skelettierter Abzug, 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/sof","conv":1},
  {"i":"bul-armory-1911-sof-pro","b":"BUL Armory","m":"1911 SOF PRO","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911)","v":[{"cal":"9 mm Luger","bl":107.9,"w":1064,"cap":"10"}],"wn":"Laut Hersteller ungeladen; ob mit leerem Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller „B.A.O Multi Footprint System“. Welche Footprints dazugehören, nennt die Seite nicht"},"n":"Bull Barrel 4,25″ mit V8-Ports. Gebogener, skelettierter Abzug, 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/sof-pro","conv":1},
  {"i":"bul-armory-1911-trophy","b":"BUL Armory","m":"1911 Trophy","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911)","v":[{"cal":"9 mm Luger","bl":127,"w":1156,"cap":"10"},{"cal":".45 ACP","bl":127,"cap":"8"}],"wn":"Laut Hersteller ungeladen mit Bull Barrel; für .45 ACP nennt die Seite kein eigenes Gewicht","opt":{"t":"unk","d":"Eine Optikschnittstelle nennt die Seite nicht; das Modell hat eine einstellbare Kimme und ein Lichtleiterkorn"},"n":"5″ als Bull Barrel oder mit Laufbuchse. Abzug bis 2,8 lbs","s":"global.bularmory.com/product-page/trophy-1","conv":1},
  {"i":"bul-armory-1911-government","b":"BUL Armory","m":"1911 Government","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911)","v":[{"cal":"9 mm Luger","bl":127,"w":1130,"cap":"10"},{"cal":".45 ACP","bl":127,"cap":"8"}],"wn":"Laut Hersteller ungeladen; für .45 ACP nennt die Seite kein eigenes Gewicht","opt":{"t":"unk","d":"Eine Optikschnittstelle nennt die Seite nicht"},"n":"Bull Barrel 5″. Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/government-1","conv":1},
  {"i":"bul-armory-1911-commander","b":"BUL Armory","m":"1911 Commander","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (1911)","v":[{"cal":"9 mm Luger","bl":107.9,"w":1058,"cap":"10"},{"cal":".45 ACP","bl":107.9,"cap":"8"}],"wn":"Laut Hersteller ungeladen; für .45 ACP nennt die Seite kein eigenes Gewicht","opt":{"t":"unk","d":"Eine Optikschnittstelle nennt die Seite nicht"},"n":"Bull Barrel 4,25″, Lichtleiterkorn. Abzug 3,0 bis 3,5 lbs","s":"global.bularmory.com/product-page/commander-1","conv":1},
  {"i":"bul-armory-axe-c","b":"BUL Armory","m":"AXE C","k":"K","pf":"striker","act":"Selbstladepistole","v":[{"cal":"9 mm Luger","bl":102,"w":560,"cap":"15"}],"wn":"Laut Hersteller ohne Magazin","opt":{"t":"cut","cut":["RMR","RMSc","K"],"d":"Laut Hersteller „Optic ready: Trijicon RMR footprint & RMSc / Holosun K“"},"n":"Abzug 3,5 bis 4,0 lbs","s":"global.bularmory.com/product-page/axe-c-1"},
  {"i":"bul-armory-axe-c-pro","b":"BUL Armory","m":"AXE C PRO","k":"K","pf":"striker","act":"Selbstladepistole","v":[{"cal":"9 mm Luger","bl":102,"w":560,"cap":"15"}],"wn":"Laut Hersteller ohne Magazin","opt":{"t":"cut","cut":["RMR","RMSc","K"],"d":"Laut Hersteller „Optic ready: Trijicon RMR footprint & RMSc / Holosun K“"},"n":"Lauf mit 4 Ports. Abzug 3,5 bis 4,0 lbs","s":"global.bularmory.com/product-page/axe-c-pro-1"},
  {"i":"glock-17-gen6","b":"Glock","m":"17 Gen6","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":114,"ol":202,"h":139,"wd":34.4,"w":680,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 600 g, mit vollem Magazin 890 g","opt":{"t":"or","fam":["Glock Gen6 ORS"],"d":"Laut Hersteller Gen6 Optic Ready System. Welche Platten beiliegen und welche Footprints passen, nennt die Seite nicht"},"n":"Abzug 26 N. Visierlänge 169 mm (Polymer-Visier). Optional Magazine mit 10, 19, 24, 31 und 33 Patronen","s":"eu.glock.com/en/Products/Pistols/G17-Gen6"},
  {"i":"glock-17-gen6-coa","b":"Glock","m":"17 Gen6 COA","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":114,"ol":202,"h":139,"wd":34.4,"w":720,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 640 g, mit vollem Magazin 930 g. Alle Gewichte inklusive COA","opt":{"t":"cut","d":"Laut Hersteller mit montiertem Aimpoint COA"},"n":"Höhe mit Magazin und COA 159 mm. Wendbarer Magazinhalter","s":"eu.glock.com/en/Products/Pistols/G17-GEN6-COA"},
  {"i":"glock-19-gen6","b":"Glock","m":"19 Gen6","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"ol":185,"h":128,"wd":34.4,"w":640,"cap":"15"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 570 g, mit vollem Magazin 825 g","opt":{"t":"or","fam":["Glock Gen6 ORS"],"d":"Laut Hersteller Gen6 Optic Ready System. Welche Platten beiliegen und welche Footprints passen, nennt die Seite nicht"},"n":"Abzug 26 N. Visierlänge 157 mm (Polymer-Visier)","s":"eu.glock.com/en/Products/Pistols/G19-Gen6"},
  {"i":"glock-19-gen6-coa","b":"Glock","m":"19 Gen6 COA","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"h":128,"w":680,"cap":"15"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 610 g, mit vollem Magazin 865 g. Alle Gewichte inklusive COA","opt":{"t":"cut","d":"Laut Hersteller mit montiertem Aimpoint COA"},"n":"Höhe mit Magazin und COA 148 mm. Wendbarer Magazinhalter. Optional Magazine mit 10, 17, 24, 31 und 33 Patronen","s":"eu.glock.com/en/Products/Pistols/G19-GEN6-COA"},
  {"i":"glock-49-gen6","b":"Glock","m":"49 Gen6","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":114,"ol":197,"h":128,"wd":34.4,"w":660,"cap":"15"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 590 g, mit vollem Magazin 845 g","opt":{"t":"or","fam":["Glock Gen6 ORS"],"d":"Laut Hersteller Gen6 Optic Ready System. Welche Platten beiliegen und welche Footprints passen, nennt die Seite nicht"},"n":"Abzug 26 N. Visierlänge 169 mm (Polymer-Visier)","s":"eu.glock.com/en/Products/Pistols/G49-Gen6"},
  {"i":"glock-19x","b":"Glock","m":"19X","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"ol":189,"h":139,"wd":33,"w":704,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 625 g, mit vollem Magazin 890 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Abzug 26 N","s":"eu.glock.com/en/Products/Pistols/G19X-gns"},
  {"i":"glock-45-gen5","b":"Glock","m":"45 (Gen5)","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"ol":189,"h":139,"wd":34,"w":694,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 616 g, mit vollem Magazin 860 g","opt":{"t":"none","d":"Für dieses Modell nennt die Seite keine Optikmontage; laut Seite gibt es die G45 auch als G45 MOS"},"n":"Abzug 26 N","s":"eu.glock.com/en/Products/Pistols/G45"},
  {"i":"glock-17","b":"Glock","m":"17","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":114,"ol":204,"h":139,"wd":32,"w":705,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 625 g, mit vollem Magazin 915 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Abzug 28 N. Die Seite nennt keine Generation","s":"eu.glock.com/en/Products/Pistols/g17"},
  {"i":"glock-19","b":"Glock","m":"19","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"ol":187,"wd":32,"w":670,"cap":"15"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 600 g, mit vollem Magazin 855 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Abzug 28 N. Die Seite nennt keine Generation","s":"eu.glock.com/en/Products/Pistols/g19"},
  {"i":"glock-34","b":"Glock","m":"34","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":135,"ol":224,"h":139,"wd":33,"w":735,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 655 g, mit vollem Magazin 945 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Abzug 24 N. Laut Herstellerseite nicht mehr im Programm. Die Seite nennt keine Generation","s":"eu.glock.com/en/Products/Pistols/G34"},
  {"i":"glock-45-gen6","b":"Glock","m":"45 Gen6","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen (Safe Action)","v":[{"cal":"9 mm Luger","bl":102,"ol":189,"h":139,"wd":34.4,"w":655,"cap":"17"}],"wn":"Laut Hersteller mit leerem Magazin. Ohne Magazin 575 g, mit vollem Magazin 865 g","opt":{"t":"plate","fam":["Glock Gen6 ORS"],"only":true,"plates":[["Platte #02","Trijicon, Holosun (außer 509), Ameriglo",["RMR"]],["Platte #03","C-More",["C-More"]],["Platte #04","Leupold, EOTech, Shield",["DPP","RMS"]]],"d":"Gen6 Optic Ready System laut Hersteller. Laut Händler Triebel liegen drei Optikplatten bei; andere Footprints sind laut Händler weder geplant noch im Schlitten integriert (Stand 01/26)"},"n":"Abzug 26 N. Visierlänge 157 mm (Polymer-Visier)","vv":"Maße und Gewichte von der Herstellerseite, Optikplatten vom Händler Triebel","s":"eu.glock.com/en/Products/Pistols/G45-Gen6","s2":"sportwaffen-triebel.de/glock/mod-45-gen6-or/9mmluger/pistole"},
  {"i":"cz-shadow-2-orange","b":"CZ","m":"Shadow 2 Orange","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":120,"w":1330,"cap":"17 + 2","n":"Maße laut Händler „157x34x217 cm“ unter der Überschrift LxBxH; Einheit und Reihenfolge stimmen offensichtlich nicht, deshalb nur als Hinweis"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"unk","d":"Zur Optikmontage macht die Quelle keine Angabe"},"n":"Stahlrahmen, Aluminium-Griffschalen, verstellbare Visierung, Laufbuchse (Barrel Bushing), IPSC-Hahn","vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabellen nur als Bild","s":"frankonia.de/p/cz/pistole-cz-shadow-2-orange/2003849"},
  {"i":"cz-shadow-2-compact-or","b":"CZ","m":"Shadow 2 Compact OR","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":102,"ol":191,"h":138,"wd":35,"w":870,"cap":"15","art":"2017695-65"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"or","d":"Laut Händler Optics Ready: Leuchtpunktvisiere verschiedener Hersteller über eine spezielle Montageplatte, die nicht im Lieferumfang ist. Welche Footprints es als Platte gibt, nennt die Seite nicht"},"n":"Griffstück aus Aluminiumlegierung, Picatinny-Schiene. Abzugsgewicht 1.500 g laut Händler","vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabellen nur als Bild","s":"frankonia.de/p/cz/pistole-shadow-2-compact-or/2017695"},
  {"i":"cz-p-10-f-or","b":"CZ","m":"P-10 F OR","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":114,"ol":203,"h":150,"wd":32,"w":800,"cap":"19","art":"2006220"},{"cal":".45 ACP","bl":114,"ol":203,"h":150,"wd":32,"w":800,"cap":"13","art":"2022898-65"}],"wn":"Laut Händler ca. 800 g, ob mit oder ohne magazin, sagt die quelle nicht","opt":{"t":"or","d":"Laut Händler lassen sich Visierungen vieler Hersteller über eine spezielle Montageplatte montieren. Welche Platten es gibt, nennt die Seite nicht"},"n":"Polymerrahmen, Lumineszenz-Visierung, teilgespanntes Schlagbolzenschloss. Für die Variante in .45 ACP nennt der Händler 2.300 g Abzugsgewicht","vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabellen nur als Bild","s":"frankonia.de/p/cz/pistole-p-10-f-or/2006220","s2":"frankonia.de/p/cz/pistole-p-10-f-or/2022898"},
  {"i":"cz-p-09","b":"CZ","m":"P-09","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":115,"ol":208,"h":148,"wd":37,"w":860,"cap":"19"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"none","d":"Laut Händler nicht Optics Ready"},"n":"Polymergriffstück, Lumineszenz-Visierung, Visierlänge 171 mm. Abzug SA 1.800 g, DA 4.550 g laut Händler","vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabellen nur als Bild","s":"frankonia.de/p/cz/pistole-p-09/179852"},
  {"i":"cz-shadow-2","b":"CZ","m":"Shadow 2","k":"K","pf":"dasa","act":"Selbstladepistole, Hahn, SA/DA","v":[{"cal":"9 mm Luger","bl":120,"ol":217,"h":157,"wd":34,"w":1330,"cap":"17","art":"191143"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"unk","d":"Zur Optikmontage macht die Quelle keine Angabe"},"n":"Bei Frankonia als „Shadow 2 Double Action (Schwarz/Blau)“ geführt. Stahlgriffstück, höhenverstellbare Kimme, manuelle Sicherung, Abzugsgewicht 1.670 g laut Händler","vv":"Werte von der Händlerseite Frankonia (deutscher CZ-Importeur). Die Herstellerseite zeigt ihre Datentabellen nur als Bild","s":"frankonia.de/p/cz/pistole-75-sp-01-shadow-ii/191143"},
  {"i":"walther-pdp-compact","b":"Walther","m":"PDP Compact","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"l":"4″","cal":"9 mm Luger","bl":102,"ol":184,"h":135,"wd":34,"w":690,"cap":"15","art":"2851814"},{"l":"5″","cal":"9 mm Luger","bl":127,"ol":210,"h":135,"wd":34,"w":740,"cap":"15","art":"2851695"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller optics ready. Welche Platten passen, nennt die Seite nicht"},"s":"carl-walther.com/defense/products/p/2851814"},
  {"i":"walther-pdp-f-series","b":"Walther","m":"PDP F-Series","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"l":"4″","cal":"9 mm Luger","bl":102,"ol":184,"h":136,"wd":34,"w":680,"cap":"15","art":"2842694"},{"l":"3,5″","cal":"9 mm Luger","bl":89,"ol":172,"h":136,"wd":34,"w":660,"cap":"15","art":"2842670"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller optics ready und co-witness ready. Welche Platten passen, nennt die Seite nicht"},"s":"carl-walther.com/defense/products/p/2842694"},
  {"i":"walther-pdp-compact-4-6-or-pro-sd","b":"Walther","m":"PDP Compact 4,6″ OR PRO SD","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":117,"ol":197,"h":135,"wd":34,"w":700,"cap":"18","art":"2851831"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Walther kommen alle PDP-Modelle optics ready mit niedriger Montageplattform. Welche Platten passen, nennt die Seite nicht"},"s":"carl-walther.com/defense/products/p/2851831"},
  {"i":"walther-pdp-compact-4-5-professional-acro","b":"Walther","m":"PDP Compact 4,5″ Professional ACRO","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":115,"ol":198,"h":143,"wd":34,"w":715,"cap":"18","art":"2900459"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"cut","cut":["ACRO"],"d":"Laut Hersteller Aimpoint Acro direkt montiert, keine Adapterplatte nötig"},"s":"carl-walther.com/defense/products/p/2900459"},
  {"i":"walther-pdp-steel-frame-compact-4-0","b":"Walther","m":"PDP Steel Frame Compact 4,0″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"cal":"9 mm Luger","bl":102,"ol":188,"h":137,"wd":36,"w":1090,"cap":"15","art":"2872129"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Walther kommen alle PDP-Modelle optics ready mit niedriger Montageplattform. Welche Platten passen, nennt die Seite nicht. Auf der Seite dieses Modells steht dazu nichts"},"s":"carl-walther.com/defense/products/p/2872129"},
  {"i":"walther-pdp-steel-frame-performance-package","b":"Walther","m":"PDP Steel Frame Performance Package","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"cal":"9 mm Luger","bl":127,"ol":213,"h":150,"wd":40,"w":1195,"cap":"18 / 20","art":"2913097"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller mit Holosun 507, montiert über eine Adapterplatte"},"n":"Paket mit PDP Full Size 5,0″ Steel Frame Match, zwei Magazinen mit 18 und einem mit 20 Patronen, Gürtel, Magazinhaltern und Holster von Double Alpha sowie Walther-Range-Bag","s":"carl-walther.com/defense/products/p/2913097"},
  {"i":"walther-pdp-full-size-5-1-success-comfort","b":"Walther","m":"PDP Full Size 5,1″ Success & Comfort","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":127,"ol":235,"h":147,"wd":40,"w":700,"cap":"18 / 20","art":"2912490"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller für alle handelsüblichen Leuchtpunktvisiere über Adapterplatten vorbereitet. Welche Platten beiliegen, nennt die Seite nicht"},"kp":1,"n":"Mit Kompensator, verlängertem Schlittenweg und beidseitigen Bedienelementen. Die Seite nennt 127 mm und 5,1″, in den Merkmalen zusätzlich einen 4,5″-Lauf","s":"carl-walther.com/defense/products/p/2912490"},
  {"i":"walther-ppq-m2-ps","b":"Walther","m":"PPQ M2 PS","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"l":"4,25″","cal":".45 ACP","bl":108,"ol":188,"h":147,"wd":34,"w":808,"cap":"12","art":"2814773"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe"},"n":"Quick-Defense-Abzug mit vorgespanntem Schlagbolzen, Zubehörschiene MIL-STD-1913","s":"carl-walther.com/defense/products/p/2814773"},
  {"i":"walther-p99-as-final-edition-4","b":"Walther","m":"P99 AS Final Edition 4″","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, SA/DA (Anti-Stress)","v":[{"cal":"9 mm Luger","bl":102,"ol":180,"h":135,"wd":34,"w":605,"cap":"15","art":"2892120"}],"wn":"Laut Hersteller ohne Magazin","opt":{"t":"unk","d":"Zur Optikmontage macht die Seite keine Angabe; das Modell hat Stahlvisierung mit 3-Punkt-Leuchtfarbe"},"n":"Anti-Stress-Abzug SA/DA","s":"carl-walther.com/defense/products/p/2892120"},
  {"i":"walther-q5-steel-frame","b":"Walther","m":"Q5 Steel Frame","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen, Stahlgriffstück","v":[{"l":"5″","cal":"9 mm Luger","bl":127,"ol":220,"h":137,"wd":36,"w":1160,"cap":"15 / 17","tw":"1:10″ (250 mm)"}],"wn":"Laut Bedienungsanleitung inklusive leerem Magazin; das leere Magazin wiegt 80 g","opt":{"t":"unk","d":"Zur Optikmontage macht die Bedienungsanleitung an dieser Stelle keine Angabe"},"n":"Polygonlauf, Visierlänge 181 mm. Die Anleitung nennt auch das Kaliber 9 mm x 21. Eine 4″-Ausführung steht dort ebenfalls, aber mit zwei Wertespalten ohne eindeutige Zuordnung, deshalb fehlt sie hier","vv":"Werte aus der Walther-Bedienungsanleitung, die Frankonia als PDF bereitstellt","s":"frankonia.de/images/multimedia/pdf/p2007237-bedienungsanleitung-de-DE.pdf"},
  {"i":"staccato-p","b":"Staccato","m":"P","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":111.8,"w":936,"cap":"17 / 20","n":"Maße laut Hersteller 8.1″ × 1.5″ × 5.9″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Ob mit oder ohne Magazin, sagt die Seite nicht","opt":{"t":"or","d":"Laut Hersteller „Optic Ready - Standard Sights“. Footprint und Platten nennt die Seite nicht"},"n":"Bull Barrel 4,4″, Stahlrahmen (4140), Single-Action-Abzug 4 bis 4,5 lb. Zwei Magazine mit 17 Patronen","s":"staccato2011.com/products/staccato-p","conv":1},
  {"i":"staccato-xc","b":"Staccato","m":"XC","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":127,"w":1065,"cap":"17 / 20","n":"Maße laut Hersteller 8.7″ × 1.5″ × 5.9″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne Optik und ohne Magazin","opt":{"t":"plate","plates":[["Plattenset laut Hersteller","Abdeckplatten und Co-Witness-Visierung für Leupold DeltaPoint Pro und Trijicon RMR im Lieferumfang",["DPP","RMR"]]],"d":"Laut Hersteller liegen Abdeckplatten und Co-Witness-Visierung für Leupold DeltaPoint Pro und Trijicon RMR bei"},"kp":1,"n":"Lauf 5,0″ mit integriertem Island-Kompensator, Stahlrahmen (4140), Abzug 2,5 lb","s":"staccato2011.com/products/staccato-xc","conv":1},
  {"i":"staccato-xl","b":"Staccato","m":"XL","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":137.2,"w":1077,"cap":"17 / 20","n":"Maße laut Hersteller 9.1″ × 1.5″ × 5.9″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne Optik und ohne Magazin","opt":{"t":"plate","plates":[["Plattenset laut Hersteller","Abdeckplatten und Co-Witness-Visierung für Leupold DeltaPoint Pro und Trijicon RMR im Lieferumfang",["DPP","RMR"]]],"d":"Laut Hersteller liegen Abdeckplatten und Co-Witness-Visierung für Leupold DeltaPoint Pro und Trijicon RMR bei"},"n":"Bull Barrel 5,4″, Stahlrahmen (4140), Abzug 2,5 lb. Zwei Magazine mit 17 Patronen","s":"staccato2011.com/products/staccato-xl","conv":1},
  {"i":"staccato-c2","b":"Staccato","m":"C2","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":99.1,"w":709,"cap":"16","n":"Maße laut Hersteller 7.5″ × 1.49″ × 5.5″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne Optik und ohne Magazin","opt":{"t":"or","d":"Laut Hersteller für kompakte und große Optiken vorbereitet. Footprints und Platten nennt die Seite nicht"},"n":"Bull Barrel 3,9″, Rahmen aus 7075-Aluminium, Abzug 4 bis 4,5 lb. Zwei Magazine mit 16 Patronen","s":"staccato2011.com/products/staccato-c2","conv":1},
  {"i":"staccato-cs","b":"Staccato","m":"CS","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":88.9,"w":652,"cap":"15","n":"Maße laut Hersteller 7.1″ × 1.45″ × 5.4″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne Optik und ohne Magazin","opt":{"t":"or","d":"Laut Hersteller „Free Optic Mounting“. Footprints und Platten nennt die Seite nicht"},"n":"Bull Barrel 3,5″, Rahmen aus 7075-Aluminium, Abzug 4 bis 4,5 lb. Zwei Magazine mit 15 Patronen","s":"staccato2011.com/products/staccato-cs","conv":1},
  {"i":"staccato-c","b":"Staccato","m":"C","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":101.6,"w":737,"cap":"15 / 17","n":"Maße laut Hersteller 7.6″ × 1.45″ × 5.4″ (5.8″ mit großem Griff), ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne Optik und ohne Magazin","opt":{"t":"or","d":"Laut Hersteller „Free Optic Mounting“. Footprints und Platten nennt die Seite nicht"},"n":"Bull Barrel 4,0″, Rahmen aus 7075-Aluminium, Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-c","conv":1},
  {"i":"staccato-hd-p4x","b":"Staccato","m":"HD P4X","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":101.6,"w":921,"cap":"18","n":"Maße laut Hersteller 7.6″ × 1.6″ × 5.5″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne eingesetztes Magazin; ob mit Optik, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller HOST-System: Optiken werden mit Abstandsplatten (spacer plates) direkt auf dem Schlitten befestigt. Welche Footprints, nennt die Seite nicht"},"kp":1,"n":"Kompensierter Lauf 4,0″, Stahlrahmen, Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-hd-p4x","conv":1},
  {"i":"staccato-hd-c4x","b":"Staccato","m":"HD C4X","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":101.6,"w":695,"cap":"15","n":"Maße laut Hersteller 7.6″ × 1.6″ × 4.84″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne eingesetztes Magazin; ob mit Optik, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller HOST-System: Optiken werden mit Abstandsplatten (spacer plates) direkt auf dem Schlitten befestigt. Welche Footprints, nennt die Seite nicht"},"kp":1,"n":"Kompensierter Lauf 4,0″, Rahmen aus 7075-Aluminium, Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-hd-c4x","conv":1},
  {"i":"staccato-hd-c3-6","b":"Staccato","m":"HD C3.6","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":91.4,"w":680,"cap":"15","n":"Maße laut Hersteller 7.1″ × 1.6″ × 4.8″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne eingesetztes Magazin; ob mit Optik, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller HOST-System: Optiken werden mit Abstandsplatten (spacer plates) direkt auf dem Schlitten befestigt. Welche Footprints, nennt die Seite nicht"},"n":"Bull Barrel 3,6″, Rahmen aus 7075-Aluminium, Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-hd-c3-6","conv":1},
  {"i":"staccato-hd-p4","b":"Staccato","m":"HD P4","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":101.6,"w":907,"cap":"18","n":"Maße laut Hersteller 7.6″ × 1.6″ × 5.6″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne eingesetztes Magazin; ob mit Optik, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller HOST-System: Optiken werden mit Abstandsplatten (spacer plates) direkt auf dem Schlitten befestigt. Welche Footprints, nennt die Seite nicht"},"n":"Bull Barrel 4,0″ (Edelstahl mit DLC), Stahlrahmen (4140), Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-hd-p4","conv":1},
  {"i":"staccato-hd-p4-5","b":"Staccato","m":"HD P4.5","k":"K","pf":"sa1911","act":"Selbstladepistole, Hahn, Single Action (2011)","v":[{"cal":"9 mm Luger","bl":114.3,"w":964,"cap":"18","n":"Maße laut Hersteller 8.1″ × 1.6″ × 5.6″, ohne Angabe, welcher Wert Länge, Breite oder Höhe ist"}],"wn":"Laut Hersteller ohne eingesetztes Magazin; ob mit Optik, sagt die Seite nicht","opt":{"t":"plate","d":"Laut Hersteller HOST-System: Optiken werden mit Abstandsplatten (spacer plates) direkt auf dem Schlitten befestigt. Welche Footprints, nennt die Seite nicht"},"n":"Sight-Block-Lauf 4,5″, Stahlrahmen (4140), Abzug 4 bis 4,5 lb","s":"staccato2011.com/products/staccato-hd-p4-5","conv":1},
  {"i":"heckler-koch-sfp9-cc-or","b":"Heckler & Koch","m":"SFP9 CC OR","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":80,"ol":153,"h":112,"wd":29,"w":540,"cap":"10 / 12"}],"wn":"Ob mit oder ohne Magazin, sagt die Quelle nicht","opt":{"t":"or","d":"Laut Händler Schlitten mit OR-Fräsung (Optical Ready), Lieferung ohne Leuchtpunktvisier; Adapterplatten führt der Händler als separates Zubehör. Welche Footprints, nennt die Seite nicht"},"n":"Abzugskraft 22+5 N, Abzugsweg 5 mm, Rückstellweg 3 mm laut Händler. Picatinny-Schiene laut Titel","vv":"Werte von der Händlerseite Triebel, nicht von der Herstellerseite","s":"sportwaffen-triebel.de/heckler-koch/mod-sfp9-cc-or/9mmluger"},
  {"i":"heckler-koch-sfp9-match-or","b":"Heckler & Koch","m":"SFP9 Match OR","k":"K","pf":"striker","act":"Selbstladepistole, Schlagbolzen","v":[{"cal":"9 mm Luger","bl":139.7,"cap":"15 / 17 / 20"}],"opt":{"t":"or","d":"Laut Hersteller bietet die OR-Schnittstelle verschiedene Möglichkeiten für Leuchtpunktvisiere. Welche Platten oder Footprints, nennt die Seite nicht"},"n":"Geschliffener 5,5″-Lauf mit Polygonprofil, leichter Matchabzug 15+4 N. Die Kapazitäten nennt die Seite allgemein für die SFP9. Maße und Gewicht nennt die Seite nicht","s":"heckler-koch.com/en/Products/Hunting%20and%20Sport/Pistols/SFP9","conv":1}
  ];

  /* ================= Speicher ================= */
  const M = new Map();
  let META = {};
  const MEMO = new Map();
  const memo = (k, f) => { if (!MEMO.has(k)) MEMO.set(k, f()); return MEMO.get(k); };

  /* Fehler, nach denen ein neuer Verbindungsaufbau hilft (bekannte iOS-Fehler: „Connection to Indexed Database server lost“, „database connection is closing“). */
  const IDB_RETRY = /InvalidStateError|UnknownError|TransactionInactiveError|AbortError|TimeoutError|closing|lost|internal error/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const Store = {
    db: null,
    ls: false,
    /* Öffnet IndexedDB. Nur wenn der Browser gar keine IndexedDB hat (oder früher schon der einfache Speicher genutzt wurde), weicht die App auf localStorage aus. */
    async open() {
      let hasLs = false;
      try { hasLs = !!localStorage.getItem('sb_vault'); } catch (e) { /* ohne localStorage */ }
      if (!window.indexedDB) { this.ls = true; return; }
      let last;
      for (let i = 0; i < 3; i++) {
        try { this.db = await this.connect(); return; } catch (e) { last = e; console.warn('IndexedDB öffnen', i + 1, e); await sleep(250 * (i + 1)); }
      }
      if (hasLs) { this.ls = true; return; }
      throw Object.assign(new Error('Gerätespeicher nicht erreichbar'), { storage: true, cause: last });
    },
    connect() {
      return new Promise((resolve, reject) => {
        let req, done = false;
        const fin = (f, v) => { if (done) return; done = true; clearTimeout(to); f(v); };
        const to = setTimeout(() => fin(reject, new DOMException('IndexedDB antwortet nicht', 'TimeoutError')), 8000);
        try { req = indexedDB.open('schuetzenbuch', 2); } catch (e) { fin(reject, e); return; }
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('rec')) d.createObjectStore('rec', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
          /* Ab 3.27: große Fotodaten getrennt, damit der Start sie nicht alle laden und entschlüsseln muss. */
          if (!d.objectStoreNames.contains('blob')) d.createObjectStore('blob', { keyPath: 'id' });
        };
        req.onsuccess = () => {
          const db = req.result;
          /* Verbindung bricht ab (iOS im Hintergrund): beim nächsten Zugriff neu öffnen. */
          db.onclose = () => { if (this.db === db) this.db = null; };
          db.onversionchange = () => { try { db.close(); } catch (e) { /* weiter */ } if (this.db === db) this.db = null; };
          if (done) { try { db.close(); } catch (e) { /* weiter */ } return; }
          fin(resolve, db);
        };
        req.onerror = () => fin(reject, req.error || new Error('IndexedDB nicht verfügbar'));
      });
    },
    /* Eine Transaktion über einen oder mehrere Speicher; bei Verbindungsverlust einmal neu verbinden und wiederholen. */
    async tx(stores, mode, fn) {
      for (let i = 0; ; i++) {
        try {
          if (!this.db) this.db = await this.connect();
          return await this.once(stores, mode, fn);
        } catch (e) {
          const msg = (e && (e.name + ' ' + e.message)) || String(e);
          if (i >= 2 || !IDB_RETRY.test(msg)) throw e;
          console.warn('IndexedDB neu verbinden:', msg);
          try { if (this.db) this.db.close(); } catch (x) { /* weiter */ }
          this.db = null;
          await sleep(150 * (i + 1));
        }
      }
    },
    once(stores, mode, fn) {
      return new Promise((resolve, reject) => {
        let done = false, result;
        const fin = (f, v) => { if (done) return; done = true; clearTimeout(to); f(v); };
        /* Hängende Transaktion (iOS): nach einer Weile als Fehler behandeln. Schreiben ist idempotent, ein zweiter Versuch schadet nicht. */
        const to = setTimeout(() => { try { tx.abort(); } catch (e) { /* weiter */ } fin(reject, new DOMException('IndexedDB antwortet nicht', 'TimeoutError')); }, window.__SB_IDB_TO || (mode === 'readwrite' ? 45000 : 20000));
        let tx;
        try { tx = this.db.transaction(stores, mode); } catch (e) { fin(reject, e); return; }
        tx.oncomplete = () => fin(resolve, result);
        tx.onerror = () => fin(reject, tx.error || new Error('Speicherfehler'));
        tx.onabort = () => fin(reject, tx.error || new DOMException('Abgebrochen', 'AbortError'));
        try { const r = fn(tx); if (r) r.onsuccess = () => { result = r.result; }; } catch (e) { try { tx.abort(); } catch (x) { /* weiter */ } fin(reject, e); }
      });
    },
    run(store, mode, fn) { return this.tx(store, mode, (tx) => fn(tx.objectStore(store))); },
    /* Liefert die gespeicherten Zeilen, verschlüsselt ({id, iv, ct}) oder aus alten Versionen im Klartext. */
    async allRecords() {
      if (this.ls) {
        try { return JSON.parse(localStorage.getItem('sb_rec') || '[]').map((r) => (r && r.ct ? { id: r.id, iv: unb64(r.iv), ct: unb64(r.ct).buffer } : r)); } catch (e) { return []; }
      }
      return (await this.run('rec', 'readonly', (os) => os.getAll())) || [];
    },
    /* Schreibt nur verschlüsselt. Ohne Schlüssel wird nichts gespeichert. */
    async putRecords(list) {
      if (!Vault.key) throw new Error('Gesperrt – nichts gespeichert');
      if (this.ls) {
        const rows = await Promise.all(Array.from(M.values()).map(encRec));
        localStorage.setItem('sb_rec', JSON.stringify(rows.map((r) => ({ id: r.id, iv: b64(r.iv), ct: b64(r.ct) }))));
        return;
      }
      /* Fotos: Eintrag mit Vorschaubild in 'rec', das große Bild verschlüsselt in 'blob'. */
      /* Gelöschte Fotos: Bild bleibt bis zum nächsten Start liegen, damit „Rückgängig“ es zurückholen kann. */
      const split = [];
      const rows = await Promise.all(list.map((r) => {
        if (isBigPhoto(r)) { const slim = photoSlim(r); split.push([r, slim]); return encRec(slim); }
        return encRec(r);
      }));
      const blobs = await Promise.all(split.map((x) => encBlob(x[0].id, x[0].data)));
      const stores = blobs.length ? ['rec', 'blob'] : 'rec';
      await this.tx(stores, 'readwrite', (tx) => {
        const os = tx.objectStore('rec');
        rows.forEach((r) => os.put(r));
        if (blobs.length) { const bs = tx.objectStore('blob'); blobs.forEach((b) => bs.put(b)); }
        return null;
      });
      /* Im Speicher nur noch die schlanke Fassung; das Bild bleibt kurz im Cache. */
      split.forEach(([r, slim]) => { cachePhoto(r.id, r.data); if (M.get(r.id) === r) M.set(r.id, slim); });
    },
    async getBlob(id) { return this.run('blob', 'readonly', (os) => os.get(id)); },
    /* Bilder ohne lebenden Foto-Eintrag entfernen (gelöscht, auch über den Sync). */
    async cleanBlobs() {
      if (this.ls) return 0;
      const keys = (await this.run('blob', 'readonly', (os) => os.getAllKeys())) || [];
      const dead = keys.filter((k) => { const r = M.get(k); return !r || r.del || r.t !== 'photo'; });
      if (dead.length) await this.run('blob', 'readwrite', (os) => { dead.forEach((k) => os.delete(k)); return null; });
      return dead.length;
    },
    /* Alle Einträge mit neuem Schlüssel schreiben und den Schlüssel in einem Schritt tauschen. */
    async rekey(recs, key, info) {
      const old = Vault.key;
      /* Fotos aus dem Blob-Speicher mit dem alten Schlüssel lesen, bevor er wechselt. */
      const blobData = [];
      if (!this.ls) {
        const brows = (await this.run('blob', 'readonly', (os) => os.getAll())) || [];
        for (const b of brows) { try { blobData.push([b.id, await decBlob(b)]); } catch (e) { console.error('Foto nicht lesbar', b.id, e); } }
      }
      Vault.key = key;
      let rows, blobs;
      const inl = recs.filter(isBigPhoto);
      try {
        rows = await Promise.all(recs.map((r) => encRec(isBigPhoto(r) ? photoSlim(r) : r)));
        const inlIds = new Set(inl.map((r) => r.id));
        blobs = await Promise.all(blobData.filter((x) => !inlIds.has(x[0])).concat(inl.map((r) => [r.id, r.data])).map((x) => encBlob(x[0], x[1])));
      } catch (e) { Vault.key = old; throw e; }
      if (this.ls) {
        localStorage.setItem('sb_rec', JSON.stringify(rows.map((r) => ({ id: r.id, iv: b64(r.iv), ct: b64(r.ct) }))));
        localStorage.setItem('sb_vault', JSON.stringify(info));
      } else {
        try {
          await this.tx(['rec', 'meta', 'blob'], 'readwrite', (tx) => { const os = tx.objectStore('rec'); rows.forEach((r) => os.put(r)); const bs = tx.objectStore('blob'); blobs.forEach((b) => bs.put(b)); tx.objectStore('meta').put(info, 'vault'); return null; });
        } catch (e) { Vault.key = old; throw e; }
      }
      pendingClear();
      Vault.info = info;
      inl.forEach((r) => { cachePhoto(r.id, r.data); if (M.get(r.id) === r) M.set(r.id, photoSlim(r)); });
    },
    async loadVault() {
      if (this.ls) { try { return JSON.parse(localStorage.getItem('sb_vault') || 'null'); } catch (e) { return null; } }
      return (await this.run('meta', 'readonly', (os) => os.get('vault'))) || null;
    },
    async saveVault(v) {
      if (this.ls) { localStorage.setItem('sb_vault', JSON.stringify(v)); return; }
      await this.run('meta', 'readwrite', (os) => os.put(v, 'vault'));
    },
    async loadMeta() {
      if (this.ls) { try { return JSON.parse(localStorage.getItem('sb_meta') || '{}'); } catch (e) { return {}; } }
      return (await this.run('meta', 'readonly', (os) => os.get('meta'))) || {};
    },
    async saveMeta(m) {
      if (this.ls) { localStorage.setItem('sb_meta', JSON.stringify(m)); return; }
      await this.run('meta', 'readwrite', (os) => os.put(m, 'meta'));
    },
    async clearAll() {
      if (this.ls) { localStorage.removeItem('sb_rec'); return; }
      await this.tx(['rec', 'blob'], 'readwrite', (tx) => { tx.objectStore('rec').clear(); tx.objectStore('blob').clear(); return null; });
      PHOTO_CACHE.clear();
    }
  };
  /* ---------- Fotos ----------
     Das große Bild (data) liegt getrennt im Blob-Speicher und wird erst geladen, wenn es gebraucht wird. */
  const isBigPhoto = (r) => !!(r && r.t === 'photo' && !r.del && typeof r.data === 'string' && r.data && !Store.ls);
  function photoSlim(r) { const o = Object.assign({}, r); o.sz = r.data.length; o.big = 1; delete o.data; return o; }
  const PHOTO_CACHE = new Map();
  function cachePhoto(id, d) { PHOTO_CACHE.delete(id); PHOTO_CACHE.set(id, d); while (PHOTO_CACHE.size > 8) PHOTO_CACHE.delete(PHOTO_CACHE.keys().next().value); }
  async function photoData(p, requireOriginal = false) {
    if (!p) return '';
    if (p.data) return p.data;
    if (PHOTO_CACHE.has(p.id)) { const d = PHOTO_CACHE.get(p.id); cachePhoto(p.id, d); return d; }
    if (Store.ls || !p.big) return p.thumb || '';
    const row = await Store.getBlob(p.id);
    if (!row) {
      if (requireOriginal) throw new Error('Das Original eines Fotos fehlt. Prüfe deine Fotos oder deaktiviere „Fotos mitsichern“.');
      return p.thumb || '';
    }
    const d = await decBlob(row);
    cachePhoto(p.id, d);
    return d;
  }
  /* Bild-Tag: sofort Vorschau oder Bild aus dem Cache, das volle Bild lädt der Beobachter nach. */
  function phImg(p, attrs) {
    const full = p.data || PHOTO_CACHE.get(p.id);
    return '<img src="' + esc(full || p.thumb || '') + '"' + (full ? '' : ' data-full="' + esc(p.id) + '"') + (attrs ? ' ' + attrs : '') + '>';
  }
  const thumbImg = (p, attrs) => (p.thumb ? '<img src="' + esc(p.thumb) + '"' + (attrs ? ' ' + attrs : '') + '>' : phImg(p, attrs));
  function hydratePhotos(root) {
    const list = root.matches && root.matches('img[data-full]') ? [root] : Array.from(root.querySelectorAll ? root.querySelectorAll('img[data-full]') : []);
    list.forEach((img) => {
      const p = M.get(img.getAttribute('data-full'));
      img.removeAttribute('data-full');
      if (p) photoData(p).then((d) => { if (d && img.isConnected) img.src = d; }).catch((e) => console.error(e));
    });
  }
  if (window.MutationObserver) new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) hydratePhotos(n); }))).observe(document.documentElement, { childList: true, subtree: true });
  const saveMeta = () => Store.saveMeta(META).catch((e) => console.error(e));

  /* Nur einmal je Ansicht nach Typ gruppieren. Aufrufer dürfen ihre Kopie sortieren. */
  const live = (t) => {
    const groups = memo('liveByType', () => {
      const byType = new Map();
      M.forEach((o) => {
        if (o.del) return;
        if (!byType.has(o.t)) byType.set(o.t, []);
        byType.get(o.t).push(o);
      });
      return byType;
    });
    return (groups.get(t) || []).slice();
  };
  const G = (id) => { if (!id) return null; const o = M.get(id); return o && !o.del ? o : null; };
  const cfg = () => G('cfg') || { id: 'cfg', t: 'cfg', disc: [] };
  /* Wiederladen ein- oder ausgeblendet (gilt auf allen Geräten, liegt im Sync). */
  const RL = () => cfg().reload !== false;
  function setReload(on) { return save(Object.assign(clone(cfg()), { id: 'cfg', t: 'cfg', reload: !!on })); }

  /* ---------- Zwischenspeicher bei Schreibfehlern ----------
     Klappt das Schreiben in IndexedDB nicht (bekannter iOS-Fehler), landen die Einträge verschlüsselt in localStorage
     und werden beim nächsten Zugriff oder Start nachgetragen. Im Klartext liegt dort nie etwas. */
  const PEND_KEY = 'sb_pending';
  function pendingLoad() { try { const a = JSON.parse(localStorage.getItem(PEND_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.id && x.iv && x.ct) : []; } catch (e) { return []; } }
  function pendingStore(a) { try { if (a.length) localStorage.setItem(PEND_KEY, JSON.stringify(a)); else localStorage.removeItem(PEND_KEY); } catch (e) { console.error(e); } }
  function pendingClear() { pendingStore([]); }
  /* Nach erfolgreichem Schreiben: ältere Zwischenstände dieser Einträge sind überholt. */
  function pendingDrop(ids) { const a = pendingLoad(); if (!a.length) return; const set = new Set(ids); pendingStore(a.filter((x) => !set.has(x.id))); }
  async function pendingAdd(recs) {
    const rows = await Promise.all(recs.map(encRec));
    const map = new Map(pendingLoad().map((x) => [x.id, x]));
    rows.forEach((r) => map.set(r.id, { id: r.id, iv: b64(r.iv), ct: b64(r.ct) }));
    localStorage.setItem(PEND_KEY, JSON.stringify(Array.from(map.values())));
  }
  /* Nachtragen. Nur Einträge, die sich mit dem aktuellen Schlüssel öffnen lassen und nicht älter als der Stand im Speicher sind. */
  async function pendingFlush() {
    const a = pendingLoad();
    if (!a.length || Store.ls || !Vault.key) return 0;
    const apply = [], done = new Set();
    for (const x of a) {
      let r = null;
      try { r = await decRec({ id: x.id, iv: unb64(x.iv), ct: unb64(x.ct).buffer }); } catch (e) { console.error('Zwischenspeicher nicht lesbar', x.id, e); }
      if (!r || r.id !== x.id) continue;
      done.add(x.iv);
      const cur = M.get(r.id);
      if (!cur || (+r.u || 0) >= (+cur.u || 0)) { M.set(r.id, r); apply.push(r); }
    }
    if (apply.length) { MEMO.clear(); await Store.putRecords(apply); }
    pendingStore(pendingLoad().filter((x) => !done.has(x.iv)));
    return apply.length;
  }
  let STORE_WARNED = false;
  function storeTrouble() {
    if (STORE_WARNED) { toast('Zwischengespeichert – wird nach dem Neustart eingetragen'); return; }
    STORE_WARNED = true;
    confirmDlg({ title: 'Gerätespeicher hakt', msg: 'iOS hat die Verbindung zum Speicher der App verloren. Deine Änderung ist nicht verloren: Sie liegt verschlüsselt im Zwischenspeicher und wird nach einem Neustart eingetragen.', ok: 'Jetzt neu starten', cancel: 'Später' }).then((ok) => { if (ok) lockNow(); });
  }
  /* Schreibt Einträge, die schon in M stehen. prev: Stand davor (für das Zurücknehmen, falls gar nichts mehr geht). */
  async function persist(recs, prev) {
    try {
      await Store.putRecords(recs);
      pendingDrop(recs.map((r) => r.id));
      if (pendingLoad().length) pendingFlush().catch((e) => console.error(e));
      return;
    } catch (e) {
      console.error(e);
      const full = e && /quota/i.test(e.name + ' ' + e.message);
      if (!full && !Store.ls && Vault.key) {
        try { await pendingAdd(recs); storeTrouble(); return; } catch (x) { console.error(x); }
      }
      /* Nicht speicherbar: Anzeige auf den gespeicherten Stand zurücksetzen, damit nichts vorgetäuscht wird. */
      recs.forEach((r, i) => { if (prev[i]) M.set(r.id, prev[i]); else M.delete(r.id); });
      refresh();
      info('Nicht gespeichert', full ? 'Der Gerätespeicher ist voll. Lösche Fotos oder andere Daten auf dem Gerät und versuche es erneut.' : 'Die Änderung ließ sich nicht speichern' + (Vault.key ? '' : ', die App ist gesperrt') + '. Schließe die App ganz, öffne sie neu und versuche es noch einmal.');
      throw Object.assign(new Error('Nicht gespeichert'), { sbShown: true });
    }
  }
  /* Listen mit eigenen IDs (Käufe, Wartung, Läufe …): gelöschte IDs merken, damit der Sync sie beim Zusammenführen nicht zurückholt. */
  const isIdList = (v) => Array.isArray(v) && v.length > 0 && v.every((o) => o && typeof o === 'object' && typeof o.id === 'string');
  function trackGone(prev, rec) {
    if (!prev || rec.del) return;
    const gone = new Set([].concat(Array.isArray(prev._x) ? prev._x : [], Array.isArray(rec._x) ? rec._x : []));
    Object.keys(prev).forEach((k) => {
      if (!isIdList(prev[k])) return;
      const now = rec[k];
      if (now != null && !Array.isArray(now)) return;
      if (Array.isArray(now) && now.length && !isIdList(now)) return;
      const keep = new Set((now || []).map((o) => o.id));
      prev[k].forEach((o) => { if (!keep.has(o.id)) gone.add(o.id); });
    });
    /* Wiederhergestellt (Rückgängig): nicht mehr als gelöscht führen. */
    Object.keys(rec).forEach((k) => { if (isIdList(rec[k])) rec[k].forEach((o) => gone.delete(o.id)); });
    if (gone.size) rec._x = Array.from(gone).slice(-300);
    else delete rec._x;
  }
  async function save(...recs) {
    const now = Date.now();
    recs.forEach((r) => { if (!r.id) r.id = nid(); });
    const prev = recs.map((r) => M.get(r.id));
    recs.forEach((r, i) => trackGone(prev[i], r));
    recs.forEach((r) => { if (!r.c) r.c = now; r.u = now; M.set(r.id, r); });
    MEMO.clear();
    await persist(recs, prev);
    refresh();
    return recs[0];
  }
  async function removeRec(id, msg, extra) {
    const prev = M.get(id);
    if (!prev || prev.del) return;
    const backups = [clone(prev)].concat((extra || []).map((x) => clone(x)));
    const tombs = [{ id: prev.id, t: prev.t, c: prev.c, del: true }].concat((extra || []).map((x) => ({ id: x.id, t: x.t, c: x.c, del: true })));
    await save.apply(null, tombs);
    toast(msg || 'Gelöscht', 'Rückgängig', () => save.apply(null, backups.map((b) => { const r = clone(b); delete r.del; return r; })));
  }

  /* ================= UI-Zustand ================= */
  const UI = Object.assign(
    { trainSeg: 'list', lagerSeg: 'ammo', ladenSeg: 'loads', waffenSeg: 'guns', trainGun: '', perfGun: '', nwYear: 0, chartSel: -1, hideInstall: false, anaRange: '90' },
    (() => { try { return JSON.parse(localStorage.getItem('sb_ui') || '{}'); } catch (e) { return {}; } })()
  );
  const saveUI = () => { try { localStorage.setItem('sb_ui', JSON.stringify(UI)); } catch (e) { /* ohne Speicher weiter */ } };

  const THEMES = [['dark', 'Dunkel'], ['light', 'Hell'], ['auto', 'System']];
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const mode = UI.theme || 'dark';
    const dark = mode === 'auto' ? systemDark.matches : mode !== 'light';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('meta[name="theme-color"]').content = dark ? '#17191e' : '#f1f2f6';
    $$('[data-theme-choice]').forEach((b) => b.setAttribute('aria-pressed', String(mode === b.dataset.themeChoice)));
  }
  if (systemDark.addEventListener) systemDark.addEventListener('change', applyTheme);
  else systemDark.addListener(applyTheme);
  applyTheme();
  const themePicker = () => '<div class="theme-picker" role="group" aria-label="Darstellung">' +
    THEMES.map(([id, name]) => '<button type="button" data-theme-choice="' + id + '" aria-pressed="' + ((UI.theme || 'dark') === id) + '">' + name + '</button>').join('') + '</div>';
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-theme-choice]');
    if (b) { UI.theme = b.dataset.themeChoice; applyTheme(); saveUI(); }
  });
  const appMark = '<img width="80" height="80" class="app-mark" src="icons/icon-192.png" alt="">';

  /* Nur die oberste Ebene nimmt Eingaben an, auch während der Animationen. */
  const layers = [];
  function syncLayers() {
    const active = layers[layers.length - 1];
    $$('.appbar, #view, #tabbar').forEach((el) => { el.inert = !!active || !window.__SB.ready; });
    layers.forEach(({ el }) => { el.inert = el !== active.el; });
    document.documentElement.classList.toggle('locked', !!active);
  }
  function pushLayer(el) {
    layers.push({ el, returnTo: document.activeElement });
    syncLayers();
  }
  function popLayer(el) {
    const i = layers.findIndex((l) => l.el === el);
    if (i < 0) return;
    const [{ returnTo }] = layers.splice(i, 1);
    el.inert = true;
    syncLayers();
    if (i === layers.length && returnTo.isConnected && !returnTo.closest('[inert]')) returnTo.focus({ preventScroll: true });
  }

  /* ================= Tresor: Verschlüsselung und Sperre =================
     Alle Einträge liegen mit AES-256-GCM verschlüsselt im Gerätespeicher. Der Datenschlüssel ist zufällig und
     liegt nur mit dem Passwort verschlüsselt vor (PBKDF2-SHA256, 600 000 Runden, zufälliges Salz).
     Im Speicher hält die App nur den nicht exportierbaren Schlüssel, solange sie entsperrt ist.
     Die Sync-Datei ist mit demselben Datenschlüssel verschlüsselt und trägt den passwortgeschützten Schlüssel mit,
     damit ein zweites Gerät sie mit dem Passwort öffnen kann. Ohne Passwort ist nichts lesbar, auch nicht für uns. */
  const Vault = { key: null, info: null, hold: 0 };
  const VAULT_ITER = 600000;
  const PW_MIN = 10;
  const enc8 = (s) => new TextEncoder().encode(s);
  const dec8 = (b) => new TextDecoder().decode(b);
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  function b64(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    const bin = atob(String(s || ''));
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  async function kdf(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc8(String(pw).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const aesKey = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  async function wrapRaw(raw, pw, kid) {
    const salt = rnd(16), iv = rnd(12), kek = await kdf(pw, salt, VAULT_ITER);
    const wk = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc8('sb-vault-v1') }, kek, raw);
    return { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: VAULT_ITER, salt: b64(salt), iv: b64(iv), wk: b64(wk), kid };
  }
  /* Liefert die 32 Schlüsselbytes oder wirft bei falschem Passwort. */
  async function unwrapRaw(info, pw) {
    if (!info || info.v !== 1 || info.kdf !== 'PBKDF2-SHA256') throw new Error('Unbekanntes Schlüsselformat');
    const kek = await kdf(pw, unb64(info.salt), Math.max(100000, +info.iter || VAULT_ITER));
    try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(info.iv), additionalData: enc8('sb-vault-v1') }, kek, unb64(info.wk))); }
    catch (e) { throw new Error('Falsches Passwort'); }
  }
  async function vaultCreate(pw) {
    const raw = rnd(32);
    const info = await wrapRaw(raw, pw, b64(rnd(9)));
    const key = await aesKey(raw);
    raw.fill(0);
    return { info, key };
  }
  async function vaultOpen(info, pw) {
    const raw = await unwrapRaw(info, pw);
    const key = await aesKey(raw);
    raw.fill(0);
    return key;
  }
  async function vaultRewrap(info, oldPw, newPw) {
    const raw = await unwrapRaw(info, oldPw);
    const out = await wrapRaw(raw, newPw, info.kid);
    raw.fill(0);
    if (info.pk) out.pk = info.pk;
    return out;
  }
  /* Ein Eintrag: Kennung bleibt lesbar (zufällig), alles andere ist verschlüsselt und an die Kennung gebunden. */
  async function encRec(r) {
    const iv = rnd(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc8('rec:' + r.id) }, Vault.key, enc8(JSON.stringify(r)));
    return { id: r.id, iv, ct };
  }
  /* Großes Foto: eigene Zeile, an die Kennung gebunden. */
  async function encBlob(id, data) {
    const iv = rnd(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc8('blob:' + id) }, Vault.key, enc8(data));
    return { id, iv, ct };
  }
  async function decBlob(row, key) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv instanceof Uint8Array ? row.iv : new Uint8Array(row.iv), additionalData: enc8('blob:' + row.id) }, key || Vault.key, row.ct);
    return dec8(pt);
  }
  async function decRec(row, key) {
    if (!row || !row.ct) return row;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv instanceof Uint8Array ? row.iv : new Uint8Array(row.iv), additionalData: enc8('rec:' + row.id) }, key || Vault.key, row.ct);
    return JSON.parse(dec8(pt));
  }
  const isEncRow = (row) => !!(row && row.ct);
  /* Sync-Datei */
  async function encFile(payload) {
    const iv = rnd(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc8('sb-sync-v4') }, Vault.key, enc8(JSON.stringify(payload)));
    const enc = Object.assign({}, Vault.info);
    delete enc.pk;
    return JSON.stringify({ app: 'schuetzenbuch', v: 4, enc, exported: payload.exported, iv: b64(iv), data: b64(ct) });
  }
  async function decFile(d, key) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv), additionalData: enc8('sb-sync-v4') }, key, unb64(d.data));
    return dec8(pt);
  }
  const parseMaybe = (text) => { try { return JSON.parse(String(text || '').replace(/^﻿/, '').trim()); } catch (e) { return null; } };
  /* Entschlüsselt eine Sync-Datei; fragt nach dem Passwort, wenn sie von einem anderen Schlüssel stammt. */
  async function openSyncText(text) {
    const d = parseMaybe(text);
    if (!d || !d.enc || !d.data) return text;
    if (Vault.key && Vault.info && d.enc.kid === Vault.info.kid) return decFile(d, Vault.key);
    const pw = await askPassword('Passwort der Sync-Datei', 'Diese Datei wurde mit einem anderen Schlüssel gesichert. Gib das Passwort ein, mit dem sie erstellt wurde.');
    if (pw == null) throw new Error('Abgebrochen');
    const key = await vaultOpen(d.enc, pw);
    const text2 = await decFile(d, key);
    /* Angebot: den Schlüssel der Datei übernehmen, damit beide Geräte ohne Nachfrage synchronisieren. */
    if (Vault.key && (await confirmDlg({ title: 'Schlüssel übernehmen?', msg: 'Dann öffnen beide Geräte die Sync-Datei ohne Nachfrage. Dieses Gerät entsperrst du danach mit dem Passwort, das du gerade eingegeben hast.', ok: 'Übernehmen', cancel: 'Nein' }))) {
      const hadPk = !!(Vault.info && Vault.info.pk);
      await Store.rekey(Array.from(M.values()), key, d.enc);
      toast(hadPk ? 'Schlüssel übernommen. Passkey bitte neu einrichten.' : 'Schlüssel übernommen');
    }
    return text2;
  }

  /* ---------- Passkey (Face ID, Touch ID, Fingerabdruck) ----------
     Der Passkey liefert über die WebAuthn-PRF-Erweiterung ein geheimes, nur nach biometrischer Bestätigung
     verfügbares Byte-Muster. Daraus entsteht ein zweiter Schlüssel, der den Datenschlüssel verpackt.
     Das Passwort bleibt gültig (Rückfallweg, neue Geräte, Sync-Datei). */
  const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const PK_NAME = IS_APPLE ? 'Face ID / Touch ID' : IS_ANDROID ? 'Fingerabdruck oder Gesicht' : 'Passkey';
  const pkAvailable = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  /* Meldet der Browser schon vorab, ob er PRF kann? (false = sicher nicht, null = unbekannt) */
  async function pkPrfHint() {
    try { if (PublicKeyCredential.getClientCapabilities) { const c = await PublicKeyCredential.getClientCapabilities(); if (c && c['extension:prf'] === false) return false; if (c && c['extension:prf']) return true; } } catch (e) { /* unbekannt */ }
    return null;
  }
  async function pkKey(secret) {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc8('sb-passkey-v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const prfOf = (cred) => { const x = cred && cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}; return x && x.prf && x.prf.results && x.prf.results.first ? new Uint8Array(x.prf.results.first) : null; };
  /* Muss direkt aus einem Tipp heraus aufgerufen werden (Safari verlangt eine Nutzeraktion). */
  function pkCreate(salt) {
    return navigator.credentials.create({ publicKey: {
      rp: { name: 'Schützenbuch' },
      user: { id: rnd(16), name: 'Schützenbuch', displayName: 'Schützenbuch' },
      challenge: rnd(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      timeout: 120000,
      extensions: { prf: { eval: { first: salt } } }
    } });
  }
  function pkGet(cid, salt) {
    return navigator.credentials.get({ publicKey: {
      challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: cid }], userVerification: 'required', timeout: 120000,
      extensions: { prf: { eval: { first: salt } } }
    } });
  }
  /* Datenschlüssel mit dem Passkey-Geheimnis verpacken (Passwort nötig, um ihn einmal auszupacken). */
  async function pkWrap(info, pw, cid, salt, secret) {
    const raw = await unwrapRaw(info, pw);
    const iv = rnd(12), k = await pkKey(secret);
    const wk = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc8('sb-pk-v1') }, k, raw);
    raw.fill(0);
    return { v: 1, cid: b64(cid), salt: b64(salt), iv: b64(iv), wk: b64(wk), at: Date.now() };
  }
  async function pkOpen(pk, secret) {
    const k = await pkKey(secret);
    let raw;
    try { raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(pk.iv), additionalData: enc8('sb-pk-v1') }, k, unb64(pk.wk))); }
    catch (e) { throw new Error('Passkey passt nicht'); }
    const key = await aesKey(raw);
    raw.fill(0);
    return key;
  }
  const pkNoPrf = 'Dieses Gerät gibt den Passkey-Schlüssel nicht heraus. Nötig sind iOS/iPadOS 18.4 oder neuer bzw. macOS 15 mit iCloud-Schlüsselbund, oder Android mit dem Google Passwortmanager in Chrome.';
  /* Einrichten: kleiner Dialog, dessen Knöpfe die Passkey-Abfrage direkt auslösen. */
  /* pw: Passwort, wenn gerade eingegeben (dann keine zweite Abfrage). offer: einmaliges Angebot nach dem Entsperren. */
  function pkSetup(pw0, offer) {
    if (!pkAvailable()) { info('Passkey', 'Dieser Browser unterstützt keine Passkeys.'); return; }
    const salt = rnd(32);
    const w = document.createElement('div');
    w.className = 'alert-wrap on';
    w.innerHTML = '<div class="alert" role="alertdialog" aria-modal="true"><div class="alert-bd"><h4>' + (offer ? 'Künftig mit ' + esc(PK_NAME) + ' entsperren?' : 'Mit ' + esc(PK_NAME) + ' entsperren') + '</h4><p data-t>Die App legt einen Passkey im ' + (IS_APPLE ? 'iCloud-Schlüsselbund' : IS_ANDROID ? 'Google Passwortmanager' : 'Passwortmanager') + ' an. Danach öffnest du sie ohne Passwort. Dein Passwort bleibt gültig, z. B. für neue Geräte.</p><p class="pk-err" data-e></p></div><div class="alert-acts"><button type="button" data-x>' + (offer ? 'Nein, danke' : 'Abbrechen') + '</button><button type="button" class="b" data-go>' + (offer ? 'Ja, einrichten' : 'Passkey anlegen') + '</button></div></div>';
    document.body.appendChild(w);
    pushLayer(w);
    $('[data-x]', w).focus();
    const err = (m) => { w.querySelector('[data-e]').textContent = m || ''; };
    const close = () => { popLayer(w); w.remove(); if (offer) { META.pkAsked = 1; saveMeta(); } };
    let cid = null, secret = null;
    const finish = async () => {
      if (!w.isConnected) { if (secret) secret.fill(0); return; }
      close();
      const pw = pw0 != null ? pw0 : await confirmDlg({ title: 'Passwort bestätigen', msg: 'Zum Abschluss einmal dein App-Passwort.', input: 'Passwort', pw: true, ok: 'Fertig' });
      pw0 = null;
      if (pw == null) return;
      try {
        const pk = await pkWrap(Vault.info, pw, cid, salt, secret);
        secret.fill(0);
        const vi = Object.assign({}, Vault.info, { pk });
        await Store.saveVault(vi);
        Vault.info = vi;
        toast('Entsperren mit ' + PK_NAME + ' eingerichtet');
        refreshSheets();
      } catch (e) { toast(e.message === 'Falsches Passwort' ? 'Falsches Passwort, nichts geändert.' : 'Einrichten fehlgeschlagen'); }
    };
    w.querySelector('[data-x]').onclick = () => { pw0 = null; close(); if (offer) toast('Geht später unter Einstellungen → Sicherheit'); };
    w.querySelector('[data-go]').onclick = (ev) => {
      const b = ev.currentTarget;
      if (cid && !secret) {
        /* Zweiter Schritt, falls das Gerät den Schlüssel erst beim Anmelden liefert */
        pkGet(cid, salt).then((c) => { secret = prfOf(c); if (!secret) { err(pkNoPrf); return; } finish(); }).catch((e) => err(e && e.name === 'NotAllowedError' ? 'Abgebrochen.' : 'Fehlgeschlagen: ' + (e.message || e)));
        return;
      }
      pkCreate(salt).then((c) => {
        const ext = c.getClientExtensionResults ? c.getClientExtensionResults() : {};
        if (!ext.prf || ext.prf.enabled === false) { err(pkNoPrf); return; }
        cid = new Uint8Array(c.rawId);
        secret = prfOf(c);
        if (secret) { finish(); return; }
        b.textContent = 'Jetzt bestätigen';
        err('');
        w.querySelector('[data-t]').textContent = 'Passkey angelegt. Tippe noch einmal, um ihn zu bestätigen.';
      }).catch((e) => err(e && e.name === 'NotAllowedError' ? 'Abgebrochen.' : 'Fehlgeschlagen: ' + (e.message || e)));
    };
  }
  /* Einmal fragen, ob künftig per Face ID / Fingerabdruck entsperrt werden soll. */
  async function pkOffer(pw) {
    if (!pw || !pkAvailable() || (Vault.info && Vault.info.pk) || META.pkAsked) return;
    if ((await pkPrfHint()) === false) return;
    /* nicht über das Intro legen: warten, bis es geschlossen ist */
    let n = 0;
    const go = () => {
      if ((document.querySelector('.onb') || document.querySelector('.sheet-wrap.on') || document.querySelector('.alert-wrap.on')) && n++ < 1800) { setTimeout(go, 500); return; }
      if (!(Vault.info && Vault.info.pk)) pkSetup(pw, true);
      pw = null;
    };
    setTimeout(go, 700);
  }
  async function pkRemove() {
    const ok = await confirmDlg({ title: 'Passkey abschalten?', msg: 'Danach entsperrst du nur noch mit dem Passwort. Den Passkey selbst kannst du ' + (IS_APPLE ? 'in der App „Passwörter“' : 'im Passwortmanager') + ' löschen.', ok: 'Abschalten', danger: true });
    if (!ok) return;
    const vi = Object.assign({}, Vault.info);
    delete vi.pk;
    await Store.saveVault(vi);
    Vault.info = vi;
    toast('Passkey abgeschaltet');
    refreshSheets();
  }

  /* ---------- Sperre ---------- */
  function lockScreenEl(html) {
    const w = document.createElement('div');
    w.className = 'lock';
    w.innerHTML = '<div class="lock-body">' + appMark + html + '</div>';
    document.body.appendChild(w);
    pushLayer(w);
    w.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-reveal]');
      if (!btn) return;
      const field = w.querySelector('[data-p="' + btn.dataset.reveal + '"]');
      const visible = field.type === 'password';
      field.type = visible ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(visible));
      btn.setAttribute('aria-label', visible ? 'Passwort verbergen' : 'Passwort anzeigen');
    });
    requestAnimationFrame(() => w.classList.add('on'));
    return w;
  }
  const eye = svgI('<path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3l18 18"/>');
  const pwField = (k, label, ac, ph) => '<div class="lock-f"><label for="pw-' + k + '">' + esc(label) + '</label><div class="lock-input">' +
    I.lock + '<input id="pw-' + k + '" type="password" data-p="' + k + '" autocomplete="' + ac + '" autocapitalize="off" spellcheck="false" placeholder="' + esc(ph || '') + '">' +
    '<button type="button" data-reveal="' + k + '" aria-label="Passwort anzeigen" aria-pressed="false">' + eye + '</button></div></div>';
  function pwHint(pw) {
    const s = String(pw || '');
    if (!s) return '';
    if (s.length < PW_MIN) return 'Mindestens ' + PW_MIN + ' Zeichen.';
    const kinds = [/[a-zäöüß]/, /[A-ZÄÖÜ]/, /[0-9]/, /[^A-Za-z0-9äöüÄÖÜß]/].filter((r) => r.test(s)).length;
    return s.length >= 16 || (s.length >= 12 && kinds >= 3) ? 'Stark.' : 'Tipp: Ein längerer Satz ist leichter zu merken.';
  }
  /* Erster Start oder Update: Passwort festlegen oder mit verschlüsselter Sync-Datei einrichten. */
  function setupScreen(hasData) {
    return new Promise((resolve) => {
      const w = lockScreenEl(
        '<h2>Schützenbuch</h2>' +
        '<p>Dein Passwort verschlüsselt deine Einträge und Fotos auf diesem Gerät.</p>' +
        (hasData ? '<p><b>Deine vorhandenen Einträge werden dabei verschlüsselt.</b></p>' : '') +
        '<form data-setup novalidate><input type="text" name="username" value="Schützenbuch" autocomplete="username" hidden>' +
        pwField('a', 'Passwort', 'new-password', 'Mindestens ' + PW_MIN + ' Zeichen') + '<p class="lock-hint" data-hint aria-live="polite"></p>' + pwField('b', 'Passwort bestätigen', 'new-password', 'Passwort wiederholen') +
        '<label class="lock-chk"><input type="checkbox" data-ok><span>Ich habe mein Passwort notiert. Ohne Passwort kann ich meine Daten nicht wiederherstellen.</span></label>' +
        '<p class="lock-err" role="alert" data-err></p><button type="submit" class="btn">Verschlüsseln und starten ' + svgI('<path d="M4 12h16m-7-7 7 7-7 7"/>') + '</button></form>' +
        (hasData ? '' : '<button type="button" class="btn tint lock-alt" data-from>' + I.down + ' Mit Sync-Datei einrichten</button>'));
      const err = (m) => { w.querySelector('[data-err]').textContent = m || ''; };
      const first = $('[data-p="a"]', w), second = $('[data-p="b"]', w);
      $('form', w).addEventListener('input', () => {
        err('');
        $('[data-hint]', w).textContent = second.value && first.value !== second.value ? 'Die Passwörter stimmen noch nicht überein.' : pwHint(first.value);
      });
      w.querySelector('[data-setup]').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const a = w.querySelector('[data-p="a"]').value, b = w.querySelector('[data-p="b"]').value;
        if (a.length < PW_MIN) return err('Das Passwort braucht mindestens ' + PW_MIN + ' Zeichen.');
        if (a !== b) return err('Die beiden Passwörter sind nicht gleich.');
        if (!w.querySelector('[data-ok]').checked) return err('Bitte bestätige, dass du dir das Passwort notiert hast.');
        err(''); busyBtn(w, true, 'Verschlüssele …');
        try {
          const v = await vaultCreate(a);
          Vault.key = v.key; Vault.info = v.info;
          await Store.saveVault(v.info);
          closeLock(w); resolve({ created: true, pw: a });
        } catch (e) { console.error(e); busyBtn(w, false); err('Das hat nicht geklappt: ' + (e.message || e)); }
      });
      const from = w.querySelector('[data-from]');
      if (from) from.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.hidden = true;
        document.body.appendChild(inp);
        inp.addEventListener('cancel', () => inp.remove(), { once: true });
        inp.addEventListener('change', async () => {
          const f = inp.files && inp.files[0];
          inp.remove();
          if (!f) return;
          let d;
          try { d = parseMaybe(await f.text()); }
          catch (e) { err('Die Datei konnte nicht gelesen werden. Bitte wähle sie erneut aus.'); return; }
          if (!d || d.app !== 'schuetzenbuch' || !d.enc) { err('Das ist keine verschlüsselte Schützenbuch-Sync-Datei.'); return; }
          const pw = await askPassword('Passwort der Sync-Datei', 'Das Passwort, mit dem du auf dem anderen Gerät verschlüsselt hast. Es gilt danach auch hier.');
          if (pw == null) return;
          busyBtn(w, true, 'Öffne …');
          try {
            const key = await vaultOpen(d.enc, pw);
            const inner = await decFile(d, key);
            mergePayload(inner); // Erst prüfen, dann das Gerät mit der Datei einrichten.
            Vault.key = key; Vault.info = d.enc;
            await Store.saveVault(d.enc);
            closeLock(w); resolve({ adopted: inner, pw });
          } catch (e) { busyBtn(w, false); err(e.message === 'Falsches Passwort' ? 'Falsches Passwort.' : 'Die Datei ließ sich nicht öffnen.'); }
        });
        inp.click();
      });
    });
  }
  function busyBtn(w, on, label) {
    const b = w.querySelector('button[type="submit"]');
    if (!b) return;
    if (on) { b.dataset.l = b.innerHTML; b.textContent = label; } else if (b.dataset.l) b.innerHTML = b.dataset.l;
    $$('button, input', w).forEach((ctl) => { ctl.disabled = on; });
  }
  function closeLock(w) { popLayer(w); w.classList.remove('on'); setTimeout(() => w.remove(), 220); }
  /* Entsperren beim Start. Nach mehreren Fehlversuchen wartet die App immer länger. */
  function unlockScreen(info) {
    return new Promise((resolve) => {
      const w = lockScreenEl(
        '<h2>Schützenbuch</h2><p>' + (info.pk && pkAvailable() ? 'Entsperre mit ' + esc(PK_NAME) + ' oder mit deinem Passwort.' : 'Gib dein Passwort ein, um dein Schützenbuch zu öffnen.') + '</p>' +
        (info.pk && pkAvailable() ? '<button type="button" class="btn lock-pk" data-pk>' + I.shield + ' Mit ' + esc(PK_NAME) + ' entsperren</button><p class="lock-err" data-pkerr></p><p class="lock-or">oder mit Passwort</p>' : '') +
        '<form data-unlock novalidate><input type="text" name="username" value="Schützenbuch" autocomplete="username" hidden>' + pwField('a', 'Passwort', 'current-password') +
        '<p class="lock-err" role="alert" data-err></p><button type="submit" class="btn">Entsperren</button></form>' +
        '<button type="button" class="lock-link" data-forgot>Passwort vergessen?</button>');
      const inp = w.querySelector('[data-p="a"]'), err = (m) => { w.querySelector('[data-err]').textContent = m || ''; };
      const pkb = w.querySelector('[data-pk]');
      if (pkb) {
        pkb.addEventListener('click', () => {
          const pe = w.querySelector('[data-pkerr]');
          pe.textContent = '';
          pkGet(unb64(info.pk.cid), unb64(info.pk.salt)).then(async (c) => {
            const sec = prfOf(c);
            if (!sec) throw new Error('Kein Schlüssel vom Passkey');
            Vault.key = await pkOpen(info.pk, sec);
            sec.fill(0);
            Vault.info = info;
            sessionStorage.removeItem('sb_fail'); sessionStorage.removeItem('sb_wait');
            closeLock(w); resolve({});
          }).catch((e) => { pe.textContent = e && e.name === 'NotAllowedError' ? 'Abgebrochen. Nochmal tippen oder Passwort nutzen.' : 'Passkey ging nicht: ' + (e.message || e) + '. Bitte Passwort nutzen.'; });
        });
      } else setTimeout(() => { try { inp.focus(); } catch (e) { /* egal */ } }, 300);
      let fails = +(sessionStorage.getItem('sb_fail') || 0), waitUntil = +(sessionStorage.getItem('sb_wait') || 0);
      w.querySelector('[data-unlock]').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const left = Math.ceil((waitUntil - Date.now()) / 1000);
        if (left > 0) return err('Zu viele Fehlversuche. Bitte ' + left + ' s warten.');
        busyBtn(w, true, 'Prüfe …'); err('');
        try {
          Vault.key = await vaultOpen(info, inp.value);
          Vault.info = info;
          sessionStorage.removeItem('sb_fail'); sessionStorage.removeItem('sb_wait');
          const pw = inp.value;
          inp.value = '';
          closeLock(w); resolve({ pw });
        } catch (e) {
          busyBtn(w, false); inp.value = ''; fails++;
          if (fails >= 5) { waitUntil = Date.now() + Math.min(300, 15 * Math.pow(2, fails - 5)) * 1000; sessionStorage.setItem('sb_wait', String(waitUntil)); }
          sessionStorage.setItem('sb_fail', String(fails));
          err(e.message === 'Falsches Passwort' ? 'Falsches Passwort.' + (fails >= 3 ? ' (' + fails + ' Fehlversuche)' : '') : 'Entsperren fehlgeschlagen: ' + (e.message || e));
        }
      });
      w.querySelector('[data-forgot]').addEventListener('click', async () => {
        const v = await confirmDlg({ title: 'Passwort vergessen?', msg: 'Ohne Passwort lassen sich die Daten nicht entschlüsseln, auch nicht von uns. Du kannst nur alles auf diesem Gerät löschen und neu beginnen. Eine verschlüsselte Sync-Datei öffnest du danach nur mit ihrem Passwort.\n\nZum Löschen LÖSCHEN eingeben.', input: 'LÖSCHEN', ok: 'Alles löschen', danger: true });
        if (v == null || String(v).toUpperCase() !== 'LÖSCHEN') return;
        await wipeDevice();
        location.reload();
      });
    });
  }
  /* Passwort-Abfrage als Dialog (Sync-Datei eines anderen Schlüssels). */
  const askPassword = (title, msg) => confirmDlg({ title, msg, input: 'Passwort', pw: true, ok: 'Öffnen' });
  async function wipeDevice() {
    try { if (Store.db) Store.db.close(); } catch (e) { /* weiter */ }
    await new Promise((res) => { try { const r = indexedDB.deleteDatabase('schuetzenbuch'); r.onsuccess = r.onerror = r.onblocked = () => res(); } catch (e) { res(); } });
    ['sb_rec', 'sb_meta', 'sb_vault', 'sb_pending'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* weiter */ } });
  }

  /* ---------- Automatisch sperren und Sichtschutz ---------- */
  const LOCK_OPTS = [[0, 'Sofort'], [60, 'Nach 1 Minute'], [300, 'Nach 5 Minuten'], [900, 'Nach 15 Minuten']];
  const lockAfter = () => (META.lockAfter == null ? 60 : +META.lockAfter);
  /* Beim Öffnen von Kamera, Mediathek oder Teilen kurz nicht sperren. */
  function holdLock() { Vault.hold = Date.now() + 10 * 60 * 1000; }
  function lockNow() {
    document.documentElement.classList.add('veiled');
    try { closeAllSheets(); } catch (e) { /* weiter */ }
    const v = $('#view'); if (v) v.innerHTML = '';
    Vault.key = null;
    M.clear();
    location.reload();
  }
  function initAutoLock() {
    let hiddenAt = 0, lastAct = Date.now();
    const veil = (on) => document.documentElement.classList.toggle('veiled', on);
    document.addEventListener('visibilitychange', () => {
      if (!Vault.key) return;
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); veil(true); return; }
      const away = hiddenAt ? Date.now() - hiddenAt : 0, held = Vault.hold > Date.now();
      hiddenAt = 0; Vault.hold = 0;
      if (!held && away >= lockAfter() * 1000 && away > 0) { lockNow(); return; }
      veil(false);
      lastAct = Date.now();
      /* Zurück im Vordergrund: Zwischengespeichertes nachtragen, falls der Speicher wieder geht. */
      if (pendingLoad().length) pendingFlush().then((n) => { if (n) { refresh(); toast(plural(n, 'Änderung', 'Änderungen') + ' nachgetragen'); } }).catch((e) => console.error(e));
    });
    window.addEventListener('pagehide', () => { if (Vault.key) veil(true); });
    window.addEventListener('pageshow', () => { if (Vault.key && document.visibilityState === 'visible') veil(false); });
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((t) => document.addEventListener(t, () => { lastAct = Date.now(); }, { passive: true, capture: true }));
    /* Programmgesteuerte Dateiauswahl zählt als Halten */
    document.addEventListener('click', (ev) => {
      const t = ev.target;
      if (!t.matches('input[type="file"]')) return;
      holdLock();
      const release = () => {
        t.removeEventListener('change', release);
        t.removeEventListener('cancel', release);
        if (document.visibilityState === 'visible') Vault.hold = 0;
      };
      t.addEventListener('change', release);
      t.addEventListener('cancel', release);
    }, true);
    /* Ohne Bedienung sperrt die App nach 10 Minuten, auch wenn sie offen bleibt */
    setInterval(() => { if (Vault.key && document.visibilityState === 'visible' && Date.now() - lastAct > 10 * 60 * 1000) lockNow(); }, 15000);
  }
  /* Passwort ändern (in den Einstellungen) */
  function changePasswordForm() {
    openForm({
      title: 'Passwort ändern',
      saveLabel: 'Ändern',
      sections: [{ fields: [{ k: 'old', l: 'Bisheriges Passwort', req: 1 }, { k: 'n1', l: 'Neues Passwort', req: 1, hint: 'Mindestens ' + PW_MIN + ' Zeichen. Am besten ein Satz aus vier, fünf Wörtern.' }, { k: 'n2', l: 'Neues Passwort wiederholen', req: 1 }], foot: 'Ältere Sync-Dateien bleiben mit dem alten Passwort lesbar. Sichere danach neu und lösche die alten Dateien.' }],
      mount(root) { ['old', 'n1', 'n2'].forEach((k) => { const i = root.querySelector('[data-k="' + k + '"]'); if (i) { i.type = 'password'; i.autocomplete = k === 'old' ? 'current-password' : 'new-password'; i.autocapitalize = 'off'; } }); },
      async onSave(v) {
        if (String(v.n1).length < PW_MIN) { toast('Das neue Passwort braucht mindestens ' + PW_MIN + ' Zeichen.'); return false; }
        if (v.n1 !== v.n2) { toast('Die neuen Passwörter sind nicht gleich.'); return false; }
        try {
          const info = await vaultRewrap(Vault.info, v.old, v.n1);
          await Store.saveVault(info);
          Vault.info = info;
          toast('Passwort geändert. Bitte neu sichern.');
        } catch (e) { toast(e.message === 'Falsches Passwort' ? 'Das bisherige Passwort stimmt nicht.' : 'Ändern fehlgeschlagen'); return false; }
      }
    });
  }

  /* ================= Berechnungen ================= */
  const sesGuns = (s) => (Array.isArray(s.guns) ? s.guns : []).filter((x) => x && (x.gid || +x.rounds));
  const sesRounds = (s) => sum(sesGuns(s), (x) => x.rounds);
  const bySesDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (+b.c || 0) - (+a.c || 0);
  const runsOf = (s) => (Array.isArray(s.runs) ? s.runs : []);
  const buysOf = (o) => (Array.isArray(o.buys) ? o.buys : []);
  const usesOf = (o) => (Array.isArray(o.use) ? o.use : []);
  const partsOf = (g) => (Array.isArray(g.parts) ? g.parts : []);
  const glogOf = (g) => (Array.isArray(g.log) ? g.log : []);
  const malOf = (x) => (x && x.mal && typeof x.mal === 'object' ? x.mal : {});
  const malCount = (x) => sum(Object.keys(malOf(x)), (k) => +malOf(x)[k] || 0);

  /* Verbrauch ohne Termin (Sammelbuchung im Lager): zählt für Bestand und Waffe, aber nicht als Schießtag. */
  const offOf = (a) => (Array.isArray(a.off) ? a.off : []).filter((x) => x && +x.qty > 0);
  const offAll = () => memo('offall', () => { const l = []; live('ammo').forEach((a) => offOf(a).forEach((x) => l.push(Object.assign({ aid: a.id }, x)))); return l; });
  /* ---------- Waffen ---------- */
  function gunUse(gid) {
    return memo('gu' + gid, () => {
      const yr = String(new Date().getFullYear()) + '-';
      let r = 0, y = 0, last = '', mal = 0, malRounds = 0;
      live('ses').forEach((s) => {
        sesGuns(s).forEach((x) => {
          if (x.gid !== gid) return;
          r += +x.rounds || 0;
          if (String(s.date || '').startsWith(yr)) y += +x.rounds || 0;
          if (validDate(s.date) && s.date > last) last = s.date;
          mal += malCount(x);
          if (x.mal) malRounds += +x.rounds || 0;
        });
      });
      let off = 0;
      offAll().forEach((x) => { if (x.gid !== gid) return; off += +x.qty; r += +x.qty; if (String(x.date || '').startsWith(yr)) y += +x.qty; });
      return { r, y, last, mal, malRounds, off };
    });
  }
  const gunRounds = (g) => (+g.start || 0) + gunUse(g.id).r;
  /* Schusszahl der Waffe am Ende eines Tages (für rückdatierte Wartung). */
  function gunRoundsAt(g, date) {
    if (!validDate(date) || date >= today()) return gunRounds(g);
    let r = +g.start || 0;
    live('ses').forEach((s) => { if (validDate(s.date) && s.date <= date) sesGuns(s).forEach((x) => { if (x.gid === g.id) r += +x.rounds || 0; }); });
    offAll().forEach((x) => { if (x.gid === g.id && validDate(x.date) && x.date <= date) r += +x.qty; });
    return r;
  }
  /* Ø Schuss pro Tag der letzten 90 Tage (für Prognosen). */
  function paceOfGun(gid) {
    return memo('pace' + gid, () => {
      const from = addDays(today(), -89);
      let r = 0;
      live('ses').forEach((s) => { if (validDate(s.date) && s.date >= from && s.date <= today()) sesGuns(s).forEach((x) => { if (x.gid === gid) r += +x.rounds || 0; }); });
      return r / 90;
    });
  }
  function roleOf(p) {
    if (p.role) return p.role;
    const n = String(p.name || '').toLowerCase();
    if (/batterie/.test(n)) return 'bat';
    if (/schmier|öl|oel|lube/.test(n)) return 'lube';
    if (/laufreinig|lauf reinig|bore/.test(n)) return 'bore';
    if (/reinig|clean/.test(n)) return 'clean';
    return 'part';
  }
  const isCare = (p) => ['lube', 'clean', 'bore'].indexOf(roleOf(p)) >= 0;

  /* Beginn der Aufzeichnung einer Waffe: erster Termin mit ihr oder Anlage, was früher ist. Zählt als Startpunkt für Tagesintervalle, solange ein Punkt noch nie erledigt wurde. */
  function gunFrom(g) {
    if (!g) return '';
    return memo('from' + g.id, () => {
      let d = g.c ? isoDate(new Date(g.c)) : '';
      live('ses').forEach((s) => { if (validDate(s.date) && (!d || s.date < d) && sesGuns(s).some((x) => x.gid === g.id)) d = s.date; });
      return d;
    });
  }
  function partState(p, gr, from) {
    const every = +p.every || 0, dd = +p.days || 0;
    const since = Math.max(0, gr - (+p.at || 0));
    const never = !validDate(p.last);
    const ds = daysSince(never ? from : p.last);
    const rr = every ? since / every : 0;
    const dr = dd ? (ds === Infinity ? 1 : Math.max(0, ds) / dd) : 0;
    const v = Math.max(rr, dr);
    const bits = [];
    if (every) bits.push(n0(since) + ' von ' + n0(every) + ' Schuss');
    if (dd) bits.push(ds === Infinity ? 'noch nie erledigt' : n0(Math.max(0, ds)) + ' von ' + n0(dd) + ' Tagen' + (never ? ' seit Beginn' : ''));
    let rest;
    if (!every && !dd) rest = 'kein Intervall';
    else if (v >= 1) rest = 'fällig';
    else {
      const r = [];
      if (every) r.push('noch ' + n0(every - since) + ' Schuss');
      if (dd) r.push('noch ' + n0(dd - Math.max(0, ds)) + ' Tage');
      rest = r.join(' oder ');
    }
    return { v, since, txt: bits.join(' · ') || 'kein Intervall', rest, lvl: v >= 1 ? 'bad' : v >= 0.8 ? 'warn' : 'ok' };
  }
  /* Voraussichtliches Fälligkeitsdatum aus Intervall und Schusstempo. */
  function partDue(g, p) {
    const gr = gunRounds(g);
    const st = partState(p, gr, gunFrom(g));
    if (!(+p.every) && !(+p.days)) return null;
    if (st.v >= 1) return today();
    const c = [];
    if (+p.every) { const pace = paceOfGun(g.id); if (pace > 0) c.push(addDays(today(), Math.ceil((+p.every - st.since) / pace))); }
    const base = validDate(p.last) ? p.last : gunFrom(g);
    if (+p.days && validDate(base)) c.push(addDays(base, +p.days));
    if (!c.length) return null;
    c.sort();
    return c[0];
  }

  /* ---------- Ausstattung (Optik, Lampe, Baugruppe, Magazin) ---------- */
  const kitMounts = (k) => (Array.isArray(k.mounts) ? k.mounts : []);
  const kitActive = (k) => { const m = kitMounts(k); const l = m[m.length - 1]; return l && l.off == null ? l : null; };
  const kitGunId = (k) => (k.cat === 'Magazin' ? k.gid || '' : (kitActive(k) || {}).gid || '');
  const kitGun = (k) => G(kitGunId(k));
  const magRounds = (id) => memo('mr' + id, () => sum(live('ses'), (s) => sum(sesGuns(s).filter((x) => x.mid === id), (x) => x.rounds)));
  function kitRounds(k) {
    if (k.cat === 'Magazin') return (+k.base || 0) + magRounds(k.id);
    let r = +k.base || 0;
    kitMounts(k).forEach((m) => {
      const g = G(m.gid);
      const end = m.off != null ? +m.off : g ? gunRounds(g) : +m.at || 0;
      r += Math.max(0, end - (+m.at || 0));
    });
    return r;
  }
  const gunKits = (gid) => live('kit').filter((k) => kitGunId(k) === gid).sort((a, b) => KIT_CATS.indexOf(a.cat) - KIT_CATS.indexOf(b.cat) || byName(a, b));
  const binKits = () => live('kit').filter((k) => !kitGun(k)).sort((a, b) => KIT_CATS.indexOf(a.cat) - KIT_CATS.indexOf(b.cat) || byName(a, b));
  function batState(k) {
    if (!k.bat || k.bat === 'keine' || (k.cat !== 'Optik' && k.cat !== 'Lampe')) return null;
    const int = +k.batDays || 0;
    if (!int) return null;
    const ds = daysSince(k.batDate);
    const v = ds === Infinity ? 1 : Math.max(0, ds) / int;
    return { v, lvl: v >= 1 ? 'bad' : v >= 0.85 ? 'warn' : 'ok', rest: v >= 1 ? 'Batterie fällig' : 'Batterie noch ' + n0(int - Math.max(0, ds)) + ' Tage', due: validDate(k.batDate) ? addDays(k.batDate, int) : today() };
  }
  const zerosOf = (k) => (Array.isArray(k.zero) ? k.zero : []).slice().sort(byDateDesc);
  function zeroState(k) {
    if (k.cat !== 'Optik') return null;
    const z = zerosOf(k)[0];
    const a = kitActive(k);
    if (!z) return { ok: false, txt: 'Nicht eingeschossen' };
    if (a && validDate(a.from) && z.date < a.from) return { ok: false, txt: 'Nach Umbau neu einschießen' };
    return { ok: true, txt: 'Eingeschossen auf ' + nd(z.dist, 0) + ' m', z };
  }
  function magState(k) {
    if (k.cat !== 'Magazin' || !(+k.every)) return null;
    const r = kitRounds(k);
    /* Das Intervall gilt je Magazin. Bei einem Set verteilt sich die Schusszahl gleichmäßig auf die Magazine. */
    const qty = Math.max(1, Math.round(+k.qty || 1));
    const since = Math.max(0, r - (+k.at || 0)) / qty;
    const v = since / +k.every;
    return { v, since, qty, lvl: v >= 1 ? 'bad' : v >= 0.8 ? 'warn' : 'ok', rest: v >= 1 ? 'Federn fällig' : 'Federn noch ' + n0(+k.every - since) + ' Schuss' + (qty > 1 ? ' je Magazin' : '') };
  }
  const kitsLog = (k) => (Array.isArray(k.log) ? k.log : []);

  /* ---------- Gesamtstatus einer Waffe ---------- */
  function gunAlerts(g) {
    const gr = gunRounds(g);
    const out = [];
    partsOf(g).forEach((p) => { const st = partState(p, gr, gunFrom(g)); if (st.v >= 0.8) out.push({ kind: 'part', g, p, st, v: st.v, title: p.name, rest: st.rest, lvl: st.lvl }); });
    gunKits(g.id).forEach((k) => {
      const b = batState(k); if (b && b.v >= 0.85) out.push({ kind: 'bat', g, k, v: b.v, title: 'Batterie ' + k.name, rest: b.rest, lvl: b.lvl });
      const z = zeroState(k); if (z && !z.ok) out.push({ kind: 'zero', g, k, v: 0.9, title: k.name, rest: z.txt, lvl: 'warn' });
      const m = magState(k); if (m && m.v >= 0.8) out.push({ kind: 'mag', g, k, v: m.v, title: 'Magazine ' + k.name, rest: m.rest, lvl: m.lvl });
    });
    return out.sort((a, b) => b.v - a.v);
  }

  /* ---------- Lager ---------- */
  const ammoUsed = (a) => memo('au' + a.id, () => sum(live('ses'), (s) => sum(sesGuns(s).filter((x) => x.aid === a.id), (x) => x.rounds)) + sum(offOf(a), (x) => x.qty));
  const ammoStock = (a) => sum(buysOf(a), (b) => b.qty) - ammoUsed(a);
  const compStock = (c) => sum(buysOf(c), (b) => b.qty) - sum(usesOf(c), (u) => u.qty);
  const compUnit = (c) => (c.cat === 'Pulver' ? 'g' : 'Stk');
  const fq = (v, unit) => (unit === 'g' ? (+v || 0).toLocaleString('de-DE', { maximumFractionDigits: 1 }) : n0(v));
  function unitCost(o) {
    if (!o) return null;
    const p = buysOf(o).filter((b) => !b.corr && +b.qty > 0 && +b.price > 0);
    const q = sum(p, (b) => b.qty);
    return q ? sum(p, (b) => b.price) / q : null;
  }
  function sesCost(s) {
    let c = 0, any = false;
    sesGuns(s).forEach((x) => { const uc = unitCost(G(x.aid)); if (uc != null && +x.rounds) { c += uc * x.rounds; any = true; } });
    return any ? c : null;
  }
  function lastAmmoFor(gid) {
    const ss = live('ses').sort(bySesDesc);
    for (const s of ss) for (const x of sesGuns(s)) if (x.gid === gid && G(x.aid)) return x.aid;
    const g = G(gid);
    if (g && g.cal) { const a = live('ammo').sort(byName).find((x) => x.cal === g.cal); if (a) return a.id; }
    return '';
  }
  function recentPlaces(n) {
    const out = [];
    live('ses').sort(bySesDesc).forEach((s) => { const p = String(s.place || '').trim(); if (p && out.indexOf(p) < 0) out.push(p); });
    return out.slice(0, n);
  }
  function calChips() {
    const out = [];
    live('gun').concat(live('ammo')).forEach((x) => { const c = String(x.cal || '').trim(); if (c && out.indexOf(c) < 0) out.push(c); });
    DEFAULT_CALS.forEach((c) => { if (out.indexOf(c) < 0) out.push(c); });
    return out.slice(0, 5);
  }

  /* ---------- Wiederladen, Chrono, Trefferbilder ---------- */
  const loadName = (l) => [l.cal, l.bullet, l.gr ? nd(l.gr, 1) + ' gr' : ''].filter(Boolean).join(' · ');
  /* Geschossgewicht einer Messung: eigene Angabe, sonst aus der Ladung oder der Munition. */
  const chrGr = (c) => +c.gr || +(G(c.lid) || {}).gr || +(G(c.aid) || {}).gr || 0;
  function chrStats(c) {
    const raw = (Array.isArray(c.v) ? c.v : []).map(Number).filter((x) => isFinite(x) && x > 0);
    const ms = c.unit === 'fps' ? raw.map((x) => x / MS_TO_FPS) : raw;
    const n = ms.length;
    if (!n) return { n: 0 };
    const mean = sum(ms, (x) => x) / n;
    const sd = n > 1 ? Math.sqrt(sum(ms, (x) => (x - mean) * (x - mean)) / (n - 1)) : 0;
    const es = Math.max.apply(null, ms) - Math.min.apply(null, ms);
    const fps = mean * MS_TO_FPS;
    const gr = chrGr(c);
    return { gr, n, mean, sd, es, fps, sdF: sd * MS_TO_FPS, esF: es * MS_TO_FPS, pf: gr ? (gr * fps) / 1000 : null, raw };
  }
  /* ---------- Rückstoß ----------
     Freier Rückstoß nach SAAMI „Gun Recoil Formulae“ (Rev. 7/9/2018): Impulsbilanz aus Geschoss und Pulvergas.
     Gasmasse = Pulvermenge, Gasgeschwindigkeit = Faktor × v0 (Büchsen 1,75, Pistolen und Revolver 1,50, Flinten 1,50).
     Nur eine Näherung aus eigenen Einträgen, kein Ladungsvorschlag. */
  function recoilFactor(g) {
    const pf = g ? g.platform : '';
    if (pf === 'shotgun') return { f: 1.5, l: 'Flinte mit durchschnittlicher Lauflänge' };
    if (g && g.kind === 'Kurzwaffe') return { f: 1.5, l: 'Pistolen und Revolver' };
    if (pf === 'pcc') return { f: 1.5, l: 'Pistolenpatrone; für Karabiner in Pistolenkalibern nennt SAAMI keinen eigenen Faktor, die App nimmt den Pistolenwert' };
    return { f: 1.75, l: 'Büchsen' };
  }
  function recoilOf(grBullet, grCharge, v, kg, f) {
    if (!(grBullet > 0) || !(grCharge > 0) || !(v > 0) || !(kg > 0) || !(f > 0)) return null;
    const p = (grBullet * GR_TO_G / 1000) * v + (grCharge * GR_TO_G / 1000) * f * v;
    const vr = p / kg;
    return { p, v: vr, e: 0.5 * kg * vr * vr };
  }
  /* Masse für den Rückstoß: Waffe (leer) plus montierte Optik oder Lampe, wenn ihr Gewicht im Katalog steht. */
  function gunMass(g) {
    if (!g || !(+g.weight > 0)) return null;
    let grams = +g.weight;
    const add = [], miss = [];
    gunKits(g.id).forEach((k) => {
      if (k.cat !== 'Optik' && k.cat !== 'Lampe') return;
      const o = k.optId ? OPTICS_BY_ID.get(k.optId) : null;
      const w = o ? (o.wm != null ? o.wm : o.w) : null;
      if (w != null) { grams += w; add.push(k.name + ' ' + nd(w, 1) + ' g' + (o.wm != null ? ' mit Montage' : '')); } else miss.push(k.name);
    });
    return { kg: grams / 1000, g: grams, add, miss };
  }
  const calKey = (s) => { const k = String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); return k === '9x19' || k === '9mmpara' || k === '9mmparabellum' ? '9mmluger' : k; };
  function recoilNoteHTML(g, gm, rf, basis) {
    const parts = ['Freier Rückstoß nach der SAAMI-Formel: Impuls von Geschoss und Pulvergas, Gasmasse = Pulvermenge, Gasgeschwindigkeit = ' + nfx(rf.f, 2) + ' × v0 (' + rf.l + ').',
      'Masse ' + nfx(gm.kg, 3) + ' kg: Waffe ' + nd(g.weight, 1) + ' g' + (gm.add.length ? ' + ' + gm.add.join(' + ') : '') + '.' + (gm.miss.length ? ' Ohne ' + gm.miss.join(', ') + ', Gewicht unbekannt.' : '') + ' Magazin und Patronen nur, wenn das Waffengewicht sie enthält.',
      basis,
      (g.comp || g.ported ? 'Kompensator und Ports berücksichtigt die Formel nicht. ' : '') + 'Mündungsbremse, Schalldämpfer und Dämpfung bleiben außen vor; der gefühlte Rückstoß kann abweichen.'];
    return '<p class="c-sec" style="font-size:13px;margin:10px 4px 0">' + parts.filter(Boolean).map(esc).join(' ') + '</p>';
  }
  function grpStats(g) {
    const dist = +g.dist || 0, size = +g.size || 0;
    if (!dist || !size) return null;
    const mrad = size / dist;
    return { mrad, moa: mrad * MRAD_TO_MOA };
  }
  const photosOf = (owner, kind) => live('photo').filter((p) => p.owner === owner && (!kind || p.kind === kind)).sort((a, b) => (+a.c || 0) - (+b.c || 0));

  function changesSinceExport() { const t = +META.lastExport || 0; let n = 0; M.forEach((r) => { if ((+r.u || 0) > t) n++; }); return n; }
  function relTime(ms) {
    const d = new Date(ms);
    const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    const ds = daysSince(isoDate(d));
    if (ds === 0) return 'heute, ' + t;
    if (ds === 1) return 'gestern, ' + t;
    return 'am ' + fd(isoDate(d));
  }

  /* ================= Innenballistik ================= */
  /* Thermodynamisches Modell mit globalen Parametern (Bauart wie NATO STANAG 4367 / Corner):
     Noble-Abel-Zustandsgleichung, Energiebilanz nach Résal, Lagrange-Druckgefälle,
     Abbrandgesetz nach Charbonnier (Lebhaftigkeit Ba · Formfunktion · Druck),
     Einpressdruck, Führungsreibung und Wärmeverlust an die Wand.
     Eigenständig, ohne App-Abhängigkeiten (läuft auch in Node für die Prüfung). */
  const IB = (() => {
    const GR = 6.479891e-5; // kg je grain
    const CM3_PER_GRH2O = 0.06479891 / 0.9982; // cm³ Wasser je grain (20 °C)
    const G = {
      gam: 1.24, // Isentropenexponent der Pulvergase
      eta: 1.0e-3, // Kovolumen m³/kg
      rhoS: 1600, // Feststoffdichte kg/m³
      pig: 4e6, // Zünddruck des Zündhütchens Pa
      pssR: 25e6, // Einpressdruck Langwaffe Pa
      pssP: 10e6, // Einpressdruck Kurzwaffe Pa
      ffr: 0.15, // Führungsreibung als Anteil des Einpressdrucks
      xe: 3e-3, // Länge der Einpressphase m
      hk: 1.6, // Wärmeübergangsbeiwert (global abgestimmt)
      aR: 0.9, aP: 1.0, // Druckexponent des Abbrandgesetzes (Langwaffe, Kurzwaffe), abgestimmt an Herstellerdaten
      tw: 293, // Wandtemperatur K
    };
    // Formfunktion (Abbrandfläche relativ): k > 0 progressiv, k < 0 degressiv, monoton in k
    const sigma = (psi, k) => (k >= -1 ? Math.sqrt(Math.max(0, 1 + k * psi)) : Math.pow(Math.max(0, 1 - psi), -k / 2));

    // Pulver-Thermodynamik aus Explosionswärme (J/g)
    function thermo(q) {
      const Q = (+q || 3850) * 1000;
      const f = (G.gam - 1) * Q; // spezifische Energie (Impetus) J/kg
      const T0 = 0.75 * (+q || 3850); // Flammentemperatur K (Näherung)
      return { f, T0, R: f / T0 };
    }

    /* Eingaben in SI:
       d  Geschossdurchmesser m, Vc Hülsenvolumen m³ (Wasser, randvoll), L3 Hülsenlänge m,
       Lb Lauflänge ab Stoßboden m, coal Patronenlänge m, lb Geschosslänge m, m Geschossmasse kg,
       w Ladung kg, q Explosionswärme J/g, Ba Lebhaftigkeit 1/(MPa·s), lam Progressivität,
       pistol bool, pss optional Pa, trace bool */
    function geo(P) {
      const Ab = Math.PI / 4 * P.d * P.d;
      const A = 0.977 * Ab;
      const seat = Math.max(0, P.lb - (P.coal - P.L3));
      const V0 = P.V0 > 0 ? P.V0 : P.Vc - seat * Ab;
      const travel = P.Lb - (P.coal - P.lb);
      return { Ab, A, seat, V0, travel };
    }

    function sim(P) {
      const g = geo(P), th = thermo(P.q);
      const { A, V0, travel } = g;
      const m = P.m, w = P.w, gam = G.gam, eta = G.eta, rho = P.rhoS || G.rhoS;
      const Ba = P.Ba, lam = P.lam || 0;
      const pss = P.pss || (P.pistol ? G.pssP : G.pssR);
      const al = P.alpha || (P.pistol ? G.aP : G.aR);
      if (!(V0 > 0) || !(travel > 0) || !(w > 0) || !(m > 0)) return { err: 'geo' };
      if (w / rho >= V0 * 0.98) return { err: 'voll' };
      const lag = 1 + w / (3 * m), brk = (1 + w / (2 * m)) / lag;
      const S0 = 2 * Math.sqrt(Math.PI * V0 * P.L3) + 2 * V0 / P.L3;
      const d02 = Math.pow(P.d, -0.2);
      let psi = Math.min(0.02, G.pig * V0 / (w * th.f)), x = 0, v = 0, Wr = 0, Ql = 0, t = 0, started = false;
      let pk = 0, tpk = 0, pkMean = 0, tStart = 0;
      const tr = P.trace ? [] : null;
      function state(ps, xx, vv, wr, ql) {
        const Vg = Math.max(V0 * 0.01, V0 + A * xx - w * (1 - ps) / rho - eta * w * ps);
        const E = w * ps * th.f / (gam - 1) - 0.5 * m * lag * vv * vv - wr - ql;
        const pm = Math.max(0, (gam - 1) * E / Vg);
        return { Vg, pm };
      }
      function deriv(ps, xx, vv, wr, ql, st) {
        const s = state(ps, xx, vv, wr, ql);
        const pb = st ? s.pm / lag : s.pm;
        const pr = pss * (G.ffr + (1 - G.ffr) * Math.exp(-xx / G.xe));
        let acc = st ? A * (pb - pr) / m : 0;
        if (vv <= 0 && acc < 0) acc = 0;
        const dpsi = ps < 1 ? Ba * sigma(ps, lam) * Math.pow(s.pm * 1e-6, al) * (al === 1 ? 1 : Math.pow(100, 1 - al)) : 0;
        const mg = w * ps;
        const T = mg > 0 ? s.pm * s.Vg / (mg * th.R) : G.tw;
        const rg = mg / s.Vg;
        const h = G.hk * Math.pow(Math.max(0, rg * (0.5 * vv + 50)), 0.8) * d02;
        const dq = h * (S0 + Math.PI * P.d * xx) * Math.max(0, T - G.tw);
        return [dpsi, vv, acc, st ? A * pr * vv : 0, dq, s.pm];
      }
      const dtMax = P.pistol ? 1e-6 : 2e-6;
      let steps = 0, prev = null, exit = null;
      while (steps++ < 60000) {
        const k1 = deriv(psi, x, v, Wr, Ql, started);
        let dt = Math.min(dtMax, 0.004 / Math.max(k1[0], 1e-12));
        if (started) dt = Math.min(dt, travel / 600 / Math.max(v, 1));
        const h2 = dt / 2;
        const a = (k, f) => [Math.min(1, psi + f * k[0]), x + f * k[1], v + f * k[2], Wr + f * k[3], Ql + f * k[4]];
        const s2 = a(k1, h2), k2 = deriv(...s2, started);
        const s3 = a(k2, h2), k3 = deriv(...s3, started);
        const s4 = a(k3, dt), k4 = deriv(...s4, started);
        prev = { x, v, t, psi };
        psi = Math.min(1, psi + dt / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]));
        x += dt / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
        v = Math.max(0, v + dt / 6 * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]));
        Wr += dt / 6 * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
        Ql += dt / 6 * (k1[4] + 2 * k2[4] + 2 * k3[4] + k4[4]);
        t += dt;
        const s = state(psi, x, v, Wr, Ql);
        if (!started && s.pm / lag >= pss) { started = true; tStart = t; }
        const pbr = started ? s.pm * brk : s.pm;
        if (pbr > pk) { pk = pbr; tpk = t; pkMean = s.pm; }
        if (tr && steps % 3 === 0) tr.push([t, x, v, pbr]);
        if (x >= travel) {
          const fr = (travel - prev.x) / Math.max(1e-12, x - prev.x);
          exit = { v: prev.v + fr * (v - prev.v), t: prev.t + fr * (t - prev.t), psi: prev.psi + fr * (psi - prev.psi), pm: s.pm };
          break;
        }
        if (started && v <= 0 && psi >= 1) break;
        if (!started && psi >= 1) break;
        if (t > 0.02) break;
      }
      const out = { V0, travel, seat: g.seat, pmax: pk, tpk, pkMean, tStart, trace: tr, steps };
      if (!exit) return Object.assign(out, { err: 'stuck', v0: 0 });
      return Object.assign(out, { v0: exit.v, tb: exit.t - tStart, psiEnd: exit.psi, pmuz: exit.pm / lag * brk, eff: 0.5 * m * exit.v * exit.v / (w * th.f / (gam - 1)) });
    }

    // Ba so bestimmen, dass v0 = vT
    function fitBa(P, vT, lam) {
      let lo = Math.log(0.2), hi = Math.log(5000), best = null;
      const run = (lb) => { const r = sim(Object.assign({}, P, { Ba: Math.exp(lb), lam })); return r.err && r.err !== 'stuck' ? null : r; };
      let rlo = run(lo), rhi = run(hi);
      if (!rlo || !rhi) return null;
      if (rhi.v0 < vT) return { Ba: Math.exp(hi), r: rhi, lam, short: true };
      if (rlo.v0 > vT) return { Ba: Math.exp(lo), r: rlo, lam, short: true };
      for (let i = 0; i < 44; i++) {
        const mid = (lo + hi) / 2, r = run(mid);
        if (!r) return null;
        best = { Ba: Math.exp(mid), r, lam };
        if (Math.abs(r.v0 - vT) < (P.tolV || 0.02)) break;
        if (r.v0 < vT) lo = mid; else hi = mid;
      }
      return best;
    }
    // Ba und Progressivität so bestimmen, dass v0 = vT und pmax = pT
    function fitBaLam(P, vT, pT) {
      let lo = P.kLo != null ? P.kLo : -3, hi = P.kHi != null ? P.kHi : 4, best = null;
      const at = (l) => fitBa(P, vT, l);
      let a = at(lo), b = at(hi);
      if (!a || !b) return null;
      // höheres k -> niedrigerer Spitzendruck bei gleicher v0
      if (a.r.pmax < pT) return Object.assign(a, { edge: 'lo' });
      if (b.r.pmax > pT) return Object.assign(b, { edge: 'hi' });
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2, c = at(mid);
        if (!c) return best;
        best = c;
        if (Math.abs(c.r.pmax - pT) < pT * (P.tolP || 0.001)) break;
        if (c.r.pmax > pT) lo = mid; else hi = mid;
      }
      return best;
    }
    return { G, GR, CM3_PER_GRH2O, sim, geo, fitBa, fitBaLam, sigma, thermo };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = IB;

  /* Pulverkatalog (erzeugt von data/build_powders.py, nicht von Hand ändern).
     Spalten: Hersteller | Name | Rang (Abbrand 1 schnell … 268 langsam, Skala der Burn-Rate-Chart 2025) | Bauart | Explosionswärme J/g | Schüttdichte g/l | Flags | Platz in der Hodgdon-Tabelle 2026.
     Flags: S Flintenpulver, X nicht mehr in der Tabelle 2026 oder auslaufend, E Einordnung geschätzt (nicht in der Hodgdon-Tabelle 2026), I Rang aus der Reihenfolge der Tabelle 2026 umgelegt. */
  const IB_PW_RAW = `Reload Swiss|RS12|13|F|4050|630||
  Reload Swiss|RS14|42|F|3200|320||
  Reload Swiss|RS20|62|F|4100|670||
  Reload Swiss|RS24|92|N|4350|850||
  Reload Swiss|RS30|109|E|4000|820|X|
  Reload Swiss|RS36|129|E|3950|910||
  Reload Swiss|RS40|153|N|3950|940||
  Reload Swiss|RS50|175|E|3750|950||
  Reload Swiss|RS52|188|N|3900|950||
  Reload Swiss|RS60|201|N|4000|970||
  Reload Swiss|RS62|205|E|3750|960||
  Reload Swiss|RS70|234|N|3900|990||
  Reload Swiss|RS76|244|N|3850|990||
  Reload Swiss|RS80|260|N|3850|1000||
  Vihtavuori|N310|3|F||||2
  Vihtavuori|N320|39|F||||26
  Vihtavuori|N32C|44|F||||32
  Vihtavuori|N330|59|F||||37
  Vihtavuori|N340|67|F||||40
  Vihtavuori|3N37|80|F||||47
  Vihtavuori|N350|81|F||||48
  Vihtavuori|3N38|82|F||||49
  Vihtavuori|N105|98|E||||59
  Vihtavuori|N110|105|E||||64
  Vihtavuori|N120|133|E||||81
  Vihtavuori|N130|136|E||||84
  Vihtavuori|N133|142|E||||89
  Vihtavuori|N530|158|D||||100
  Vihtavuori|N135|161|E||||102
  Vihtavuori|N140|176|E||||112
  Vihtavuori|N540|183|D||||117
  Vihtavuori|N150|193|E||||124
  Vihtavuori|N550|202|D||||129
  Vihtavuori|N160|221|E||||143
  Vihtavuori|N555|223|D||||144
  Vihtavuori|N560|228|D||||147
  Vihtavuori|N165|238|E||||153
  Vihtavuori|N565|241|D||||157
  Vihtavuori|N170|242|E||||158
  Vihtavuori|N568|256|D||||169
  Vihtavuori|N570|258|D||||171
  Vihtavuori|24N41|263|E||||173
  Vihtavuori|20N29|268|E||||177
  Hodgdon|Perfect Pattern|9.3|F|||IS|6
  Hodgdon|Titewad|10.9|F|||IS|7
  Hodgdon|Clays|17|F||||11
  Hodgdon|Hi-Skor 700-X|19.7|F|||I|13
  Hodgdon|High Gun|24|F|||IS|16
  Hodgdon|Titegroup|25|B||||17
  Hodgdon|HP-38|48|B||||29
  Hodgdon|Universal|55|F||||35
  Hodgdon|Trail Boss|56.5|F|||I|23
  Hodgdon|International|56.5|F|||I|25
  Hodgdon|HS-6|70|B||||43
  Hodgdon|CFE Pistol|73|B||||45
  Hodgdon|Longshot|93|F||||54
  Hodgdon|Lil'Gun|106|B||||65
  Hodgdon|H110|107|B||||66
  Hodgdon|CFE BLK|121|B|||I|74
  Hodgdon|H4198|131|E||||80
  Hodgdon|H322|137|E||||85
  Hodgdon|Benchmark|144|E||||90
  Hodgdon|H335|145|B||||91
  Hodgdon|H4895|157|E||||99
  Hodgdon|Varget|178|E||||113
  Hodgdon|BL-C(2)|182|B||||116
  Hodgdon|CFE 223|184|B||||118
  Hodgdon|Leverevolution|187.8|B|||I|121
  Hodgdon|H380|189|B||||122
  Hodgdon|H414|197|B|||X|
  Hodgdon|H4350|208|E||||133
  Hodgdon|Hybrid 100V|214|N|||I|137
  Hodgdon|Superformance|216|B||||139
  Hodgdon|H4831|227|E||||146
  Hodgdon|H1000|249|E||||162
  Hodgdon|Retumbo|253|E||||166
  Hodgdon|H50BMG|264.2|E|||I|174
  Hodgdon|US869|265.5|E|||I|175
  IMR|IMR 4227|112|E||||69
  IMR|IMR 4198|128|E||||79
  IMR|IMR 3031|141|E||||88
  IMR|IMR 8208 XBR|151|E||||95
  IMR|IMR 4895|159|E||||101
  IMR|IMR 4166|164|E||||105
  IMR|IMR 4064|165|E||||106
  IMR|IMR 4320|179|E|||X|
  IMR|IMR 4350|204|E||||130
  IMR|IMR 4451|206|E||||131
  IMR|IMR 4831|218|E||||141
  IMR|IMR 4955|230|E|||I|148
  IMR|IMR 7828SC|239|E||||154
  IMR|IMR 7977|247|E||||160
  IMR|IMR 8133|255|E|||I|168
  Winchester|231|49|B||||30
  Winchester|244|51|B||||33
  Winchester|WST|56.5|B|||I|22
  Winchester|Super Handicap|56.5|B|||IS|24
  Winchester|WSF|64|B||||39
  Winchester|AutoComp|72|B||||44
  Winchester|572|84.7|B|||IS|50
  Winchester|296|108.7|B|||I|67
  Winchester|748|180|B||||114
  Winchester|StaBALL Match|181|B|||I|115
  Winchester|760|198|B||||126
  Winchester|StaBALL 6.5|215|B||||138
  Winchester|StaBALL HD|254|B|||I|167
  Accurate|Nitro 100|6.1|F|||IS|4
  Accurate|No. 2|40|B||||27
  Accurate|Solo 1000|49.5|F|||IS|19
  Accurate|No. 5|69|B||||42
  Accurate|No. 7|90|B||||52
  Accurate|TCM|95|B|||I|56
  Accurate|No. 9|99|B||||60
  Accurate|4100|100.3|B|||I|61
  Accurate|#11 FS|110.3|F|||IS|68
  Accurate|5744|115.3|E|||I|71
  Accurate|1680|117|B||||72
  Accurate|LT-30|119|B|||I|73
  Accurate|2200|124.3|B|||I|76
  Accurate|LT-32|127|B||||78
  Accurate|2015BR|138.5|E|||I|86
  Accurate|2230|149|B||||93
  Accurate|2460|150|B||||94
  Accurate|2495|163|E||||104
  Accurate|4064|167|E||||108
  Accurate|2520|171|B||||109
  Accurate|2700|199|B|||I|127
  Accurate|4350|211|E||||135
  Accurate|3100|226|E|||X|
  Accurate|High Country|240.5|B|||I|156
  Accurate|MagPro|244.5|B|||I|159
  Ramshot|Competition|12.4|B|||IS|8
  Ramshot|Zip|44|B|||I|28
  Ramshot|True Blue|74|B||||21
  Ramshot|Silhouette|75|B||||46
  Ramshot|Enforcer|97|B||||58
  Ramshot|X-Terminator|147|B|||I|92
  Ramshot|TAC|155|B||||97
  Ramshot|Big Game|191|B||||123
  Ramshot|Hunter|219|B||||142
  Ramshot|Grand|250|B|||I|163
  Ramshot|Magnum|251|B||||164
  Ramshot|LRT|257|B|||I|170
  Alliant|Extra-Lite|4.6|F|||IS|3
  Alliant|e3|7.7|F|||IS|5
  Alliant|Red Dot|14|F||||9
  Alliant|Promo|15.5|F|||IS|10
  Alliant|Clay Dot|18.3|F|||IS|12
  Alliant|Bullseye|21|F||||14
  Alliant|Sport Pistol|23|F||||15
  Alliant|American Select|37.2|F|||IS|18
  Alliant|20/28|46.5|F|||IS|31
  Alliant|Unique|54|F||||34
  Alliant|Power Pistol|57|F||||36
  Alliant|Herco|61.5|F|||I|38
  Alliant|Green Dot|61.8|F|||IS|20
  Alliant|BE-86|68|F|||I|41
  Alliant|Blue Dot|87.3|B|||I|51
  Alliant|Pro Reach|91.5|B|||IS|53
  Alliant|410|94|B|||I|55
  Alliant|2400|96|D|||I|57
  Alliant|Steel|101.7|B|||IS|62
  Alliant|Power Pro 300-MP|113.7|B|||I|70
  Alliant|Reloder 7|125.7|E|||I|77
  Alliant|Power Pro 1200-R|135|B|||I|83
  Alliant|Reloder 10X|140|D||||87
  Alliant|AR-Comp|152|D||||96
  Alliant|Power Pro Varmint|156|B|||I|98
  Alliant|Reloder 12|162|D|||I|103
  Alliant|Reloder 15|172|D||||110
  Alliant|Reloder 15.5|185.2|D|||I|119
  Alliant|Power Pro 2000-MR|186.5|B|||I|120
  Alliant|Power Pro 4000-MR|195.5|B|||I|125
  Alliant|Reloder 16|207|D||||132
  Alliant|Reloder 17|209|D||||134
  Alliant|Reloder 19|217|D||||140
  Alliant|Reloder 22|233|D||||150
  Alliant|Reloder 23|237|D||||152
  Alliant|Reloder 25|240|D||||155
  Alliant|Reloder 26|248|D||||161
  Alliant|Reloder 33|260.5|D|||I|172
  Alliant|Reloder 50|266.8|D|||I|176
  Norma|R1|1|F||||1
  Norma|R123|103|F||||63
  Norma|200|123|E||||75
  Norma|201|134|E||||82
  Norma|202|166|E||||107
  Norma|203-B|173|E||||111
  Norma|URP|200|E||||128
  Norma|204|213|E||||136
  Norma|205|225|E|||I|145
  Norma|MRP|232|D||||149
  Norma|MRP2|235|D|||I|151
  Norma|217|252|D|||I|165
  Lovex|S011|17|E||640|E|
  Lovex|D032|35|B||940||
  Lovex|D036|58|B||||
  Lovex|S020|70|E||660|E|
  Lovex|D037.1|90.5|B|||E|
  Lovex|D037.2|99.5|B|||E|
  Lovex|S040|100|E||820|E|
  Lovex|S053|112|E||860|E|
  Lovex|D060|116|B||||
  Lovex|D063|118|B||970||
  Lovex|S060|139|E||890|E|
  Lovex|D073.4|149.5|B||970|E|
  Lovex|D073.5|150.5|B||970|E|
  Lovex|D073.6|174|B||960||
  Lovex|S062|177|E||890||
  Lovex|S065|195|E||910||
  Lovex|S070|212|E||920||
  Lovex|S071|222|E||910||
  Lovex|D100|255|B|||E|
  Vectan|Ba10|14|E|||E|
  Vectan|Ba9 1/2|20|E|||E|
  Vectan|AS|30|F|||E|
  Vectan|Ba9|57|E|||E|
  Vectan|A1|58|F|||E|
  Vectan|A0|63|F|||E|
  Vectan|Ba7 1/2|85|E|||E|
  Vectan|SP2|95|B|||E|
  Vectan|Ba6 1/2|108|E|||E|
  Vectan|SP3|112|B|||E|
  Vectan|SP10|140|B|||E|
  Vectan|Tubal 3000|155|E|||E|
  Vectan|SP9|163|B|||E|
  Vectan|SP7|172|B|||E|
  Vectan|Tubal 5000|180|E|||E|
  Vectan|SP11|190|B|||E|
  Vectan|Tubal 7000|210|E|||E|
  Vectan|Tubal 8000|226|E|||E|
  Vectan|SP13|250|B|||E|
  RWS|P805|8|B|||E|
  RWS|P801|22|B|||E|
  RWS|P804|59|B|||E|
  RWS|P806|88|B|||E|
  RWS|R901|138|E|||E|
  RWS|R902|142|E|||E|
  RWS|R903|165|E|||E|
  RWS|R907|192|E|||E|
  RWS|R904|207|E|||E|
  RWS|R905|225|E|||E|
  Somchem|S121|20|B|||E|
  Somchem|MS200|26|B|||E|
  Somchem|S265|108|E|||E|
  Somchem|S321|146|B|||E|
  Somchem|S335|170|E|||E|
  Somchem|S341|174|E|||E|
  Somchem|S355|185|E|||E|
  Somchem|S365|212|E|||E|
  Somchem|S361|215|B|||E|
  Somchem|S385|242|E|||E|`;
  const IB_PW_ALIAS = {"hodgdonh4227": "imrimr4227", "imrimr7828": "imrimr7828sc"};

  /* ================= Innenballistik: Kaliber und Pulver ================= */
  /* Kaliber: Maße und Pmax nach C.I.P. (Tabelle Reload Swiss / C.I.P. TDCC). Hülsenvolumen = Wasser randvoll,
     Richtwert aus der Literatur (Wikipedia, Messlisten); die eigene Hülse besser selbst auswiegen. */
  const IB_CAL = [
    // key, Name, Aliase, Geschoss-Ø mm, L3 mm, L6 max mm, Pmax bar, Volumen gr H2O, Standardlauf mm, Kurzwaffe
    ['9luger', '9 mm Luger', ['9mm', '9x19', '9mmpara', '9mmluger', '9mmparabellum', '9x19mm'], 9.02, 19.15, 29.69, 2350, 13.3, 120, 1],
    ['38spl', '.38 Special', ['38special', '38spl', '38sp'], 9.07, 29.34, 39.37, 1500, 23.4, 102, 1],
    ['357mag', '.357 Magnum', ['357magnum', '357mag', '357'], 9.07, 32.77, 40.39, 3000, 26.2, 102, 1],
    ['40sw', '.40 S&W', ['40sw', '40s&w', '40smithwesson'], 10.16, 21.59, 28.83, 2250, 19.3, 120, 1],
    ['10auto', '10 mm Auto', ['10mmauto', '10mm'], 10.16, 25.20, 32.00, 2300, 24.1, 120, 1],
    ['45acp', '.45 ACP', ['45acp', '45auto'], 11.48, 22.81, 32.39, 1300, 25.0, 127, 1],
    ['223', '.223 Rem.', ['223rem', '223remington', '223', '556nato', '5.56x45', '556x45'], 5.70, 44.70, 57.40, 4300, 31.4, 610, 0],
    ['22250', '.22-250 Rem.', ['22250', '22250rem'], 5.70, 48.46, 59.69, 4050, 44.6, 610, 0],
    ['243', '.243 Win.', ['243win', '243winchester', '243'], 6.17, 51.94, 68.83, 4150, 52.8, 610, 0],
    ['65cm', '6.5 Creedmoor', ['65creedmoor', '65cm', '6.5creedmoor'], 6.71, 48.77, 71.76, 4350, 53.4, 610, 0],
    ['65x55', '6.5 × 55 SE', ['65x55', '65x55se', '65x55swede'], 6.71, 55.00, 80.00, 3800, 55.0, 600, 0],
    ['708', '7 mm-08 Rem.', ['7mm08', '7mm08rem', '708'], 7.23, 51.69, 71.12, 4150, 52.2, 610, 0],
    ['308', '.308 Win.', ['308win', '308winchester', '308', '762x51', '762nato'], 7.82, 51.18, 71.12, 4150, 53.5, 610, 0],
    ['270', '.270 Win.', ['270win', '270winchester', '270'], 7.06, 64.52, 84.84, 4300, 67.4, 610, 0],
    ['3006', '.30-06 Springfield', ['3006', '3006springfield', '3006spr', '762x63'], 7.82, 63.35, 84.84, 4050, 68.0, 610, 0],
    ['7rm', '7 mm Rem. Mag.', ['7mmremmag', '7mmrm', '7remmag'], 7.23, 63.50, 83.57, 4300, 85.0, 660, 0],
    ['300wm', '.300 Win. Mag.', ['300winmag', '300wm', '300win'], 7.82, 66.55, 84.84, 4300, 90.4, 660, 0],
    ['300blk', '.300 AAC Blackout', ['300blackout', '300blk', '300aac', '300aacblackout'], 7.82, 34.75, 57.40, 3900, 24.0, 406, 0],
    ['8x57', '8 × 57 IS', ['8x57is', '8x57', '8x57js'], 8.20, 57.00, 82.00, 3900, 62.7, 600, 0],
    ['93x62', '9.3 × 62', ['93x62', '9.3x62'], 9.30, 62.00, 83.60, 3900, 78.2, 600, 0],
    ['338lm', '.338 Lapua Mag.', ['338lapua', '338lm', '338lapuamagnum'], 8.61, 69.20, 93.50, 4200, 114.0, 690, 0],
  ].map((c) => ({ key: c[0], name: c[1], al: c[2], d: c[3], L3: c[4], L6: c[5], pmax: c[6], cap: c[7], barrel: c[8], pistol: !!c[9] }));
  const IB_CAL_BY = {};
  IB_CAL.forEach((c) => { IB_CAL_BY[c.key] = c; });
  const ibNorm = (s) => String(s || '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9&]/g, '');
  function ibCalFor(s) {
    const n = ibNorm(s);
    if (!n) return null;
    return IB_CAL.find((c) => c.key === n || ibNorm(c.name) === n || c.al.some((a) => ibNorm(a) === n)) || null;
  }

  /* Pulver: Rang = Abbrandreihenfolge 1 (schnell) … 268 (langsam) aus der Burn Rate Chart 2025 (loaddata.com).
     Typ: F Blättchen/poröses Kurzwaffenpulver, B Kugelpulver, E Röhrchen einbasig, N Röhrchen NG-imprägniert, D zweibasig.
     Explosionswärme (J/g) und Schüttdichte (g/l) für Reload Swiss aus den Datenblättern, sonst Richtwerte nach Typ. */
  const IB_PW_TYPE = { F: ['Blättchen/porös', 4200, 650], B: ['Kugelpulver', 4100, 0], E: ['Röhrchen, einbasig', 3850, 910], N: ['Röhrchen, NG-imprägniert', 3950, 950], D: ['Röhrchen, zweibasig', 4200, 930] };
  const IB_PW = IB_PW_RAW.split('\n').map((ln) => ln.trim()).filter(Boolean).map((ln) => {
    const p = ln.split('|'), typ = IB_PW_TYPE[p[3]] || IB_PW_TYPE.E, rank = +p[2], fl = p[6] || '';
    const bulkDef = p[3] === 'B' ? (rank < 110 ? 800 : 980) : typ[2];
    return { id: ibNorm(p[0] + p[1]), brand: p[0], name: p[1], rank, typ: p[3], q: +p[4] || typ[1], bulk: +p[5] || bulkDef, known: !!p[4], bkKnown: !!p[5], shot: fl.indexOf('S') >= 0, old: fl.indexOf('X') >= 0, est: fl.indexOf('E') >= 0, interp: fl.indexOf('I') >= 0, r26: +p[7] || 0 };
  });
  const IB_PW_BY = {};
  IB_PW.forEach((p) => { IB_PW_BY[p.id] = p; });
  Object.keys(IB_PW_ALIAS).forEach((k) => { IB_PW_BY[k] = IB_PW_BY[IB_PW_ALIAS[k]]; });
  const ibPwLabel = (p) => (p.brand === 'IMR' || p.brand === 'Reload Swiss' && /^RS/.test(p.name) ? p.name : p.brand + ' ' + p.name);
  function ibPwFor(s) {
    const n = ibNorm(s);
    if (!n) return null;
    return IB_PW_BY[n] || IB_PW_BY[IB_PW_ALIAS[n]] || IB_PW.find((p) => ibNorm(p.name) === n || ibNorm(ibPwLabel(p)) === n) || null;
  }

  /* ================= Innenballistik: Herstellerdaten im Tool ================= */
  /* Reload Swiss Ladedaten-Guide 2025 (Herstellerangaben, Druck nach C.I.P. gemessen, V5 = v in 5 m).
     Je Zeile: Kaliber, Pulver, Geschossgewicht gr, Geschoss, monolithisch, Start gr/m/s/bar, Max gr/m/s/bar, Testlauf mm, Patronenlänge mm, Hülsenraum unter dem Geschoss cm³ (aus Füllgrad).
     IB_REF_COEF: Lebhaftigkeit und Progressivität je Kaliber und Pulver, am Modell aus diesen Ladungen ermittelt (Median). */
  const IB_REF_SRC = 'Reload Swiss Ladedaten-Guide 2025';
  const IB_REF = [["308","reloadswissrs40",168,"Barnes TTSX BT",1,32.4,631,2163,40.1,788,3689,600,71.1,2.737],
    ["308","reloadswissrs50",168,"Barnes TTSX BT",1,37.2,630,2079,42.6,751,3230,600,71.1,2.767],
    ["308","reloadswissrs52",168,"Barnes TTSX BT",1,37,648,2130,42.4,765,3088,600,71.1,2.754],
    ["308","reloadswissrs40",180,"Fox Classic Hunter",1,30.1,594,2178,38.6,773,4093,600,70.5,2.772],
    ["308","reloadswissrs50",180,"Fox Classic Hunter",1,33.2,588,2105,42,764,3956,600,70.5,2.781],
    ["308","reloadswissrs52",180,"Fox Classic Hunter",1,33.5,598,1976,41.7,769,3567,600,70.5,2.761],
    ["308","reloadswissrs60",180,"Fox Classic Hunter",1,36.3,588,2153,42.7,732,3458,600,70.5,2.769],
    ["308","reloadswissrs40",180,"Norma Oryx",0,35.5,675,2716,39.7,756,3728,600,68.7,3.041],
    ["308","reloadswissrs50",180,"Norma Oryx",0,38.4,649,2348,44.8,764,3681,600,68.7,3.087],
    ["308","reloadswissrs52",180,"Norma Oryx",0,38.1,655,2202,44.8,793,3687,600,68.7,3.056],
    ["308","reloadswissrs60",180,"Norma Oryx",0,39.2,592,1988,45.8,731,3122,600,68.7,3.09],
    ["308","reloadswissrs62",180,"Norma Oryx",0,38.7,530,1322,45.4,674,2260,600,68.7,3.064],
    ["308","reloadswissrs40",200,"Sierra SBT",0,33.5,628,2546,38.7,726,3852,600,71.1,2.9],
    ["308","reloadswissrs50",200,"Sierra SBT",0,36.4,601,2150,42.7,721,3575,600,71.1,2.913],
    ["308","reloadswissrs52",200,"Sierra SBT",0,36.1,614,2113,42.4,744,3566,600,71.1,2.892],
    ["308","reloadswissrs60",200,"Sierra SBT",0,37,552,1833,43.5,695,3032,600,71.1,2.906],
    ["308","reloadswissrs62",200,"Sierra SBT",0,36.6,493,1208,42.7,625,2054,600,71.1,2.911],
    ["308","reloadswissrs40",240,"Sierra HPBT MatchKing",0,30.9,584,2625,35.5,666,3877,650,70,2.523],
    ["308","reloadswissrs50",240,"Sierra HPBT MatchKing",0,35.6,602,2678,39.5,666,3644,650,70,2.694],
    ["308","reloadswissrs52",240,"Sierra HPBT MatchKing",0,35.5,608,2484,40.1,693,3800,650,70,2.656],
    ["308","reloadswissrs60",240,"Sierra HPBT MatchKing",0,35.8,568,2268,40.1,644,3010,650,70,2.679],
    ["65cm","reloadswissrs50",93,"RWS Evo Green",1,37.7,831,2480,44.1,990,3957,600,69.1,3.008],
    ["65cm","reloadswissrs52",93,"RWS Evo Green",1,37.2,838,2297,43.7,1007,3846,600,69.1,2.981],
    ["65cm","reloadswissrs50",108,"Lapua Scenar",0,36.6,812,2848,41.2,916,3945,600,71.3,3.088],
    ["65cm","reloadswissrs52",108,"Lapua Scenar",0,37.8,851,2959,41.7,944,3977,600,71.3,3.058],
    ["65cm","reloadswissrs60",108,"Lapua Scenar",0,41.7,856,3021,45.5,952,3943,600,71.3,3.07],
    ["65cm","reloadswissrs62",108,"Lapua Scenar",0,43.2,845,2826,45.5,892,3237,600,71.3,3.071],
    ["65cm","reloadswissrs60",110,"Hasler Hunting",1,38.7,757,2324,45.8,938,3909,600,69.3,3.029],
    ["65cm","reloadswissrs60",120,"Hornady CX",1,37.7,760,2841,43.1,872,3890,600,71.7,2.938],
    ["65cm","reloadswissrs62",120,"Hornady CX",1,37.2,776,3184,44.8,869,3889,600,71.7,2.936],
    ["65cm","reloadswissrs60",120,"Barnes TTSX BT",1,38.4,775,2980,43.1,875,3925,600,70.8,2.999],
    ["65cm","reloadswissrs62",120,"Barnes TTSX BT",1,38,764,2989,45.5,885,3972,600,70.8,2.982],
    ["65cm","reloadswissrs52",123,"Fox Classic Hunter",1,33.6,775,3365,37.7,853,4092,600,69.5,2.857],
    ["65cm","reloadswissrs60",123,"Fox Classic Hunter",1,36.7,756,2923,42.1,863,3864,600,69.5,2.87],
    ["65cm","reloadswissrs62",123,"Fox Classic Hunter",1,38.6,774,3099,43.5,859,3872,600,69.5,2.879],
    ["65cm","reloadswissrs60",123,"Sierra HPBT MatchKing",0,38.7,776,2676,43.5,886,3827,600,70.7,3.027],
    ["65cm","reloadswissrs62",123,"Sierra HPBT MatchKing",0,38.4,719,2177,46.3,893,3912,600,70.7,3.034],
    ["65cm","reloadswissrs60",130,"Hornady CX",1,36.9,734,2965,41.8,837,3923,600,71.7,2.879],
    ["65cm","reloadswissrs62",130,"Hornady CX",1,36.4,725,3135,43.2,826,3908,600,71.7,2.887],
    ["65cm","reloadswissrs60",130,"Barnes TSX BT",1,37.5,743,3072,42,834,3967,600,70.4,2.985],
    ["65cm","reloadswissrs62",130,"Barnes TSX BT",1,37.5,751,3400,44,835,4018,600,70.4,2.97],
    ["65cm","reloadswissrs60",139,"Lapua Scenar",0,36.1,723,2757,41.8,838,4014,600,71.7,3.003],
    ["65cm","reloadswissrs62",139,"Lapua Scenar",0,37.8,727,2850,43.5,829,3946,600,71.7,2.996],
    ["65cm","reloadswissrs50",140,"Hornady ELD Match",0,31.6,679,2672,38,792,3998,600,71.1,2.945],
    ["65cm","reloadswissrs52",140,"Hornady ELD Match",0,32.1,696,2672,38,808,3993,600,71.1,2.979],
    ["65cm","reloadswissrs60",140,"Hornady ELD Match",0,34,674,2336,42.1,834,3883,600,71.1,2.992],
    ["65cm","reloadswissrs62",140,"Hornady ELD Match",0,35.5,667,2250,44.8,840,4031,600,71.1,2.994],
    ["65cm","reloadswissrs70",140,"Hornady ELD Match",0,40.9,737,2760,45.5,835,3778,600,71.1,2.949],
    ["65cm","reloadswissrs60",140,"Nosler HPBT RDF",0,35.6,705,2487,42.1,841,3966,600,71.7,2.96],
    ["65cm","reloadswissrs62",140,"Nosler HPBT RDF",0,37.5,712,2589,44.3,840,4003,600,71.7,2.961],
    ["65cm","reloadswissrs52",143,"Hornady ELD-X",0,31.3,693,2804,37,795,4070,600,71.1,2.901],
    ["65cm","reloadswissrs60",143,"Hornady ELD-X",0,33.2,671,2370,41.1,817,3856,600,71.1,2.952],
    ["65cm","reloadswissrs62",143,"Hornady ELD-X",0,34.9,683,2569,43.1,817,3948,600,71.1,2.939],
    ["65cm","reloadswissrs70",143,"Hornady ELD-X",0,39.8,732,2829,44.4,823,3796,600,71.1,2.877],
    ["65cm","reloadswissrs62",147,"Hornady ELD Match",0,36.7,702,2913,42.9,809,4012,600,71.7,2.896],
    ["65cm","reloadswissrs70",147,"Hornady ELD Match",0,37.5,679,2484,44.8,821,3984,600,71.7,2.875],
    ["9luger","reloadswissrs12",90,"Sierra HP",0,4.5,366,1369,5.1,413,2196,122,25.7,0.541],
    ["9luger","reloadswissrs12",95,"Sierra FMJ",0,4.2,319,958,5.2,399,1985,122,25.9,0.622],
    ["9luger","reloadswissrs20",95,"Sierra FMJ",0,5.2,344,1163,6.9,425,1957,122,25.9,0.585],
    ["9luger","reloadswissrs24",95,"Sierra FMJ",0,6.9,351,1327,8.5,426,2168,122,25.9,0.623],
    ["9luger","reloadswissrs12",100,"H&N HS HP",0,3.5,298,833,4.5,390,2122,150,27.7,0.681],
    ["9luger","reloadswissrs20",100,"H&N HS HP",0,4.9,353,1191,6,415,1968,150,27.7,0.675],
    ["9luger","reloadswissrs12",115,"Sierra FMJ",0,3.5,290,1180,4.3,346,2188,122,27.9,0.481],
    ["9luger","reloadswissrs20",115,"Sierra FMJ",0,4,270,959,5.4,350,1789,122,27.9,0.454],
    ["9luger","reloadswissrs24",115,"Sierra FMJ",0,5.4,262,1042,6.6,337,1793,122,27.9,0.479],
    ["9luger","reloadswissrs20",115,"H&N HS HP",0,4.5,311,1185,6,395,2055,150,28,0.604],
    ["9luger","reloadswissrs12",115,"Campro RN",0,4.2,324,1543,4.9,362,2299,122,29,0.655],
    ["9luger","reloadswissrs20",115,"Campro RN",0,5.4,347,1598,6.2,389,2148,122,29,0.625],
    ["9luger","reloadswissrs24",115,"Campro RN",0,7.3,336,1578,8.2,376,2028,122,29,0.658],
    ["9luger","reloadswissrs12",121,"Campro FCP RN",0,3.7,275,1063,4.5,336,2123,122,29.2,0.538],
    ["9luger","reloadswissrs20",121,"Campro FCP RN",0,4.6,303,1208,5.4,345,1855,122,29.2,0.502],
    ["9luger","reloadswissrs24",121,"Campro FCP RN",0,5.4,248,898,7.1,344,1885,122,29.2,0.531],
    ["9luger","reloadswissrs12",121,"Campro HB RN",0,3.7,290,1305,4.3,330,2017,122,29.2,0.539],
    ["9luger","reloadswissrs20",121,"Campro HB RN",0,4.3,287,1077,5.6,349,1927,122,29.2,0.516],
    ["9luger","reloadswissrs24",121,"Campro HB RN",0,5.4,261,963,7.3,353,1960,122,29.2,0.54],
    ["9luger","reloadswissrs24",123,"S&B FMJ",0,6.8,335,1859,7.9,378,2375,122,30,0.585],
    ["9luger","reloadswissrs12",124,"Campro FCP RN",0,3.4,272,1047,4.2,325,1928,122,29.2,0.665],
    ["9luger","reloadswissrs20",124,"Campro FCP RN",0,4.2,287,1131,5.7,353,1960,122,29.2,0.626],
    ["9luger","reloadswissrs24",124,"Campro FCP RN",0,5.4,260,1027,6.9,340,1867,122,29.2,0.649],
    ["9luger","reloadswissrs12",124,"Alsa Pro FMJ",0,3.5,287,1513,4,316,2157,122,28.7,0.514],
    ["9luger","reloadswissrs20",124,"Alsa Pro FMJ",0,4,285,1104,5.2,338,1831,122,28.7,0.484],
    ["9luger","reloadswissrs24",124,"Alsa Pro FMJ",0,5.9,287,1378,7.1,346,2081,122,28.7,0.515],
    ["9luger","reloadswissrs12",124,"RWS Hexagon",0,2.9,246,858,3.7,311,1794,122,29.2,0.604],
    ["9luger","reloadswissrs20",124,"RWS Hexagon",0,4.2,298,1333,5.4,348,2034,122,29.2,0.574],
    ["9luger","reloadswissrs24",124,"RWS Hexagon",0,5.4,276,1246,6.8,351,2174,122,29.2,0.603],
    ["9luger","reloadswissrs12",124,"Ares CEPRX RNBB",0,3.7,307,1751,4.3,327,2276,122,29.4,0.546],
    ["9luger","reloadswissrs20",124,"Ares CEPRX RNBB",0,4.5,324,1627,5.2,358,2258,122,29.4,0.513],
    ["9luger","reloadswissrs24",124,"Ares CEPRX RNBB",0,6.6,329,1686,7.6,373,2284,122,29.4,0.547],
    ["9luger","reloadswissrs12",125,"Sierra FMJ",0,2.9,256,1175,3.7,313,2255,122,27.7,0.501],
    ["9luger","reloadswissrs20",125,"Sierra FMJ",0,4.2,300,1588,5.2,347,2296,122,27.7,0.47],
    ["9luger","reloadswissrs24",125,"Sierra FMJ",0,5.6,284,1512,6.5,343,2145,122,27.7,0.501],
    ["9luger","reloadswissrs12",125,"H&N Accu Bull HP",0,2.9,256,1355,3.7,307,2130,150,27.7,0.56],
    ["9luger","reloadswissrs20",125,"H&N Accu Bull HP",0,4,285,1363,4.9,341,2068,150,27.7,0.545],
    ["9luger","reloadswissrs12",125,"H&N HS TC",0,2.9,269,1109,3.7,321,2008,150,27.7,0.552],
    ["9luger","reloadswissrs12",147,"Campro FCP RNFP",0,2.8,217,923,3.5,279,2016,122,29.1,0.571],
    ["9luger","reloadswissrs20",147,"Campro FCP RNFP",0,3.5,248,1120,4.8,310,2190,122,29.1,0.546],
    ["9luger","reloadswissrs24",147,"Campro FCP RNFP",0,4.8,236,1083,6.3,315,2067,122,29.1,0.572],
    ["9luger","reloadswissrs20",147,"Ares FC RNFP",0,3.7,279,1545,5.2,307,2073,122,29.5,0.461],
    ["9luger","reloadswissrs24",147,"Ares FC RNFP",0,4.8,259,1410,5.9,310,1979,122,29.5,0.494],
    ["9luger","reloadswissrs20",157,"Geco FN",0,3.4,228,1314,4.2,268,2002,122,29.7,0.442],
    ["40sw","reloadswissrs12",180,"Geco FMJ",0,4.2,251,1321,4.8,288,2046,120,28.4,0.658],
    ["40sw","reloadswissrs20",180,"Geco FMJ",0,5.7,291,1672,6.5,316,2043,120,28.4,0.616],
    ["40sw","reloadswissrs24",180,"Geco FMJ",0,7.1,271,1504,7.9,302,1856,120,28.4,0.648],
    ["40sw","reloadswissrs12",180,"H&N TC",0,4,248,1252,4.5,279,1808,120,28.4,0.617],
    ["40sw","reloadswissrs20",180,"H&N TC",0,5.4,288,1678,5.9,303,1873,120,28.4,0.582],
    ["40sw","reloadswissrs24",180,"H&N TC",0,7.1,282,1623,7.6,305,1937,120,28.4,0.61]];
  const IB_REF_COEF = {"308|reloadswissrs40":[5.585,-0.184,5],
    "308|reloadswissrs50":[4.419,0.582,5],
    "308|reloadswissrs52":[4.085,1.375,5],
    "308|reloadswissrs60":[3.713,2.031,4],
    "308|reloadswissrs62":[3.02,4,2],
    "65cm|reloadswissrs50":[5.452,-0.238,3],
    "65cm|reloadswissrs52":[5.449,-0.539,5],
    "65cm|reloadswissrs60":[4.051,0.418,12],
    "65cm|reloadswissrs62":[3.949,0.719,12],
    "65cm|reloadswissrs70":[3.266,1.703,3],
    "9luger|reloadswissrs12":[44.261,-1.25,15],
    "9luger|reloadswissrs20":[25.081,-0.648,16],
    "9luger|reloadswissrs24":[15.235,-0.32,13],
    "40sw|reloadswissrs12":[43.934,-1.154,2],
    "40sw|reloadswissrs20":[23.534,-0.594,2],
    "40sw|reloadswissrs24":[16.087,-0.484,2]};

  /* Herstellerladedaten (erzeugt von data/build_loaddata.py, nicht von Hand ändern).
     Je Zeile: Kaliber, Pulver, Geschossgewicht gr, Hersteller, Typ, Start gr, v Start m/s, Max gr, v Max m/s, Druck Max bar (0 = nicht angegeben),
     Patronenlänge mm, Testlauf mm, Quelle (Index in IB_LD_SRC), Max gepresst (1), Start g, Max g (wenn die Quelle in Gramm druckt). */
  const IB_LD_SRC = ["Explosia Lovex Reloading Guide 2020 (C.I.P.), Lauf 150 mm", "Vihtavuori Reloading Guide 2025, Testlauf 100 mm"];
  const IB_LD_RAW = [
    ["9luger", "lovexs011", 115, "Ares", "(L) RNBB", 3.09, 310, 3.4, 340, 2280, 28.2, 150, 0, 0, 0.2, 0.22],
    ["9luger", "lovexd032", 115, "Ares", "(L) RNBB", 3.55, 330, 4.09, 350, 2290, 28.2, 150, 0, 0, 0.23, 0.265],
    ["9luger", "lovexs020", 115, "Ares", "(L) RNBB", 4.01, 330, 4.24, 355, 2300, 28.2, 150, 0, 0, 0.26, 0.275],
    ["9luger", "lovexd036", 115, "Ares", "(L) RNBB", 5.09, 335, 5.63, 365, 2310, 28.2, 150, 0, 0, 0.33, 0.365],
    ["9luger", "lovexd0371", 115, "Ares", "(L) RNBB", 6.48, 330, 7.33, 360, 2280, 28.2, 150, 0, 0, 0.42, 0.475],
    ["9luger", "lovexs011", 124, "Ares", "(L) RNBB", 2.78, 290, 3.24, 320, 2340, 28.2, 150, 0, 0, 0.18, 0.21],
    ["9luger", "lovexd032", 124, "Ares", "(L) RNBB", 2.93, 300, 3.78, 330, 2320, 28.2, 150, 0, 0, 0.19, 0.245],
    ["9luger", "lovexs020", 124, "Ares", "(L) RNBB", 3.7, 310, 4.01, 340, 2300, 28.2, 150, 0, 0, 0.24, 0.26],
    ["9luger", "lovexd036", 124, "Ares", "(L) RNBB", 4.78, 300, 5.25, 335, 2290, 28.2, 150, 0, 0, 0.31, 0.34],
    ["9luger", "lovexd0371", 124, "Ares", "(L) RNBB", 6.33, 310, 6.94, 340, 2320, 28.2, 150, 0, 0, 0.41, 0.45],
    ["9luger", "lovexs011", 124, "Sellier & Bellot", "(L) LRN", 3.86, 330, 4.24, 350, 2280, 28.4, 150, 0, 0, 0.25, 0.275],
    ["9luger", "lovexd032", 124, "Sellier & Bellot", "(L) LRN", 4.01, 330, 4.4, 350, 2290, 28.4, 150, 0, 0, 0.26, 0.285],
    ["9luger", "lovexs020", 124, "Sellier & Bellot", "(L) LRN", 4.32, 330, 4.94, 360, 2300, 28.4, 150, 0, 0, 0.28, 0.32],
    ["9luger", "lovexd036", 124, "Sellier & Bellot", "(L) LRN", 5.71, 340, 6.33, 380, 2310, 28.4, 150, 0, 0, 0.37, 0.41],
    ["9luger", "lovexd0371", 124, "Sellier & Bellot", "(L) LRN", 6.94, 340, 7.72, 380, 2280, 28.4, 150, 0, 0, 0.45, 0.5],
    ["9luger", "lovexs011", 127, "Ares", "(L) RNSBBNG", 2.47, 250, 3.09, 290, 2340, 28.4, 150, 0, 0, 0.16, 0.2],
    ["9luger", "lovexd032", 127, "Ares", "(L) RNSBBNG", 2.93, 260, 3.55, 330, 2320, 28.4, 150, 0, 0, 0.19, 0.23],
    ["9luger", "lovexs020", 127, "Ares", "(L) RNSBBNG", 3.86, 320, 4.01, 335, 2300, 28.4, 150, 0, 0, 0.25, 0.26],
    ["9luger", "lovexd036", 127, "Ares", "(L) RNSBBNG", 4.48, 320, 4.94, 330, 2320, 28.4, 150, 0, 0, 0.29, 0.32],
    ["9luger", "lovexd0371", 127, "Ares", "(L) RNSBBNG", 6.33, 310, 6.79, 340, 2320, 28.4, 150, 0, 0, 0.41, 0.44],
    ["9luger", "lovexs011", 153, "Ares", "(L) RNSBBNG", 2.47, 240, 2.93, 270, 2340, 28.4, 150, 0, 0, 0.16, 0.19],
    ["9luger", "lovexd032", 153, "Ares", "(L) RNSBBNG", 2.93, 250, 3.4, 290, 2320, 28.4, 150, 0, 0, 0.19, 0.22],
    ["9luger", "lovexs020", 153, "Ares", "(L) RNSBBNG", 3.4, 270, 3.7, 300, 2350, 28.4, 150, 0, 0, 0.22, 0.24],
    ["9luger", "lovexd036", 153, "Ares", "(L) RNSBBNG", 4.32, 290, 4.78, 310, 2270, 28.4, 150, 0, 0, 0.28, 0.31],
    ["9luger", "lovexd0371", 153, "Ares", "(L) RNSBBNG", 5.86, 295, 6.48, 320, 2320, 28.4, 150, 0, 0, 0.38, 0.42],
    ["9luger", "lovexs011", 100, "Sellier & Bellot", "SP", 4.17, 370, 4.63, 400, 2340, 27.5, 150, 0, 0, 0.27, 0.3],
    ["9luger", "lovexd032", 100, "Sellier & Bellot", "SP", 4.01, 350, 4.63, 400, 2320, 27.5, 150, 0, 0, 0.26, 0.3],
    ["9luger", "lovexs020", 100, "Sellier & Bellot", "SP", 4.94, 370, 5.56, 415, 2290, 27.5, 150, 0, 0, 0.32, 0.36],
    ["9luger", "lovexd036", 100, "Sellier & Bellot", "SP", 6.02, 360, 6.94, 420, 2280, 27.5, 150, 0, 0, 0.39, 0.45],
    ["9luger", "lovexd0371", 100, "Sellier & Bellot", "SP", 7.25, 360, 8.33, 400, 2260, 27.5, 150, 0, 0, 0.47, 0.54],
    ["9luger", "lovexs011", 115, "Sellier & Bellot", "FMJ", 4.01, 350, 4.32, 360, 2350, 29.69, 150, 0, 0, 0.26, 0.28],
    ["9luger", "lovexd032", 115, "Sellier & Bellot", "FMJ", 3.86, 325, 4.32, 375, 2340, 29.69, 150, 0, 0, 0.25, 0.28],
    ["9luger", "lovexs020", 115, "Sellier & Bellot", "FMJ", 5.02, 340, 5.32, 380, 2350, 29.69, 150, 0, 0, 0.325, 0.345],
    ["9luger", "lovexd036", 115, "Sellier & Bellot", "FMJ", 6.02, 340, 7.1, 390, 2330, 29.69, 150, 0, 0, 0.39, 0.46],
    ["9luger", "lovexd0371", 115, "Sellier & Bellot", "FMJ", 7.72, 350, 8.8, 390, 2250, 29.69, 150, 0, 0, 0.5, 0.57],
    ["9luger", "lovexs011", 115, "Sellier & Bellot", "JHP", 3.55, 320, 3.86, 350, 2200, 26.9, 150, 0, 0, 0.23, 0.25],
    ["9luger", "lovexd032", 115, "Sellier & Bellot", "JHP", 3.55, 320, 3.86, 350, 2300, 26.9, 150, 0, 0, 0.23, 0.25],
    ["9luger", "lovexs020", 115, "Sellier & Bellot", "JHP", 4.32, 340, 4.63, 370, 2310, 26.9, 150, 0, 0, 0.28, 0.3],
    ["9luger", "lovexd036", 115, "Sellier & Bellot", "JHP", 5.09, 340, 5.56, 370, 2290, 26.9, 150, 0, 0, 0.33, 0.36],
    ["9luger", "lovexd0371", 115, "Sellier & Bellot", "JHP", 6.17, 320, 6.79, 360, 2340, 26.9, 150, 0, 0, 0.4, 0.44],
    ["9luger", "lovexs011", 124, "Sellier & Bellot", "SP", 4.01, 340, 4.4, 360, 2320, 28.4, 150, 0, 0, 0.26, 0.285],
    ["9luger", "lovexd032", 124, "Sellier & Bellot", "SP", 4.01, 330, 4.4, 355, 2300, 28.4, 150, 0, 0, 0.26, 0.285],
    ["9luger", "lovexs020", 124, "Sellier & Bellot", "SP", 4.48, 340, 5.09, 370, 2310, 28.4, 150, 0, 0, 0.29, 0.33],
    ["9luger", "lovexd036", 124, "Sellier & Bellot", "SP", 5.71, 340, 6.33, 380, 2320, 28.4, 150, 0, 0, 0.37, 0.41],
    ["9luger", "lovexd0371", 124, "Sellier & Bellot", "SP", 6.94, 340, 7.72, 380, 2290, 28.4, 150, 0, 0, 0.45, 0.5],
    ["9luger", "lovexs011", 124, "Sellier & Bellot", "FMJ", 3.86, 325, 4.32, 355, 2290, 29.69, 150, 0, 0, 0.25, 0.28],
    ["9luger", "lovexd032", 124, "Sellier & Bellot", "FMJ", 3.86, 325, 4.17, 350, 2350, 29.69, 150, 0, 0, 0.25, 0.27],
    ["9luger", "lovexs020", 124, "Sellier & Bellot", "FMJ", 4.94, 330, 5.4, 375, 2340, 29.69, 150, 0, 0, 0.32, 0.35],
    ["9luger", "lovexd036", 124, "Sellier & Bellot", "FMJ", 5.86, 340, 6.94, 375, 2320, 29.69, 150, 0, 0, 0.38, 0.45],
    ["9luger", "lovexd0371", 124, "Sellier & Bellot", "FMJ", 7.56, 345, 8.64, 380, 2320, 29.69, 150, 0, 0, 0.49, 0.56],
    ["9luger", "lovexs011", 140, "Sellier & Bellot", "FMJ Subsonic", 2.93, 280, 3.32, 305, 2340, 26.5, 150, 0, 0, 0.19, 0.215],
    ["9luger", "lovexd032", 140, "Sellier & Bellot", "FMJ Subsonic", 3.09, 280, 3.24, 300, 2310, 26.5, 150, 0, 0, 0.2, 0.21],
    ["9luger", "lovexs020", 140, "Sellier & Bellot", "FMJ Subsonic", 3.4, 285, 3.86, 310, 2290, 26.5, 150, 0, 0, 0.22, 0.25],
    ["9luger", "lovexd036", 140, "Sellier & Bellot", "FMJ Subsonic", 4.01, 270, 4.48, 310, 2100, 26.5, 150, 0, 0, 0.26, 0.29],
    ["9luger", "lovexd0371", 140, "Sellier & Bellot", "FMJ Subsonic", 5.09, 280, 5.56, 310, 2240, 26.5, 150, 0, 0, 0.33, 0.36],
    ["9luger", "vihtavuorin310", 90, "Hornady", "HP-XTP", 3.9, 369, 4.2, 384, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 90, "Hornady", "HP-XTP", 4.8, 401, 5.3, 421, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 90, "Hornady", "HP-XTP", 5.6, 420, 6.1, 439, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 90, "Hornady", "HP-XTP", 5.5, 423, 6.2, 452, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 90, "Hornady", "HP-XTP", 6.4, 424, 7.2, 456, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 90, "Hornady", "HP-XTP", 6.4, 437, 7.2, 461, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 100, "H&N", "HP HS", 3.2, 325, 3.9, 373, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 100, "H&N", "HP HS", 4.2, 355, 4.8, 401, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 100, "H&N", "HP HS", 4.9, 370, 5.6, 421, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 100, "H&N", "HP HS", 4.8, 372, 5.7, 426, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 100, "Speer", "HP", 4.7, 373, 5.1, 398, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 100, "Speer", "HP", 5.4, 393, 5.9, 416, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 100, "Speer", "HP", 5.7, 393, 6.4, 429, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 100, "Speer", "HP", 6.4, 398, 7.3, 434, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Barnes", "TAC-XP", 2.8, 264, 3.4, 308, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Barnes", "TAC-XP", 3.5, 279, 4.1, 327, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Barnes", "TAC-XP", 4.2, 291, 4.8, 333, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 115, "Barnes", "TAC-XP", 4.9, 284, 6.3, 343, 0, 28.6, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Berry's", "HB RN TP, verkupfert", 4.1, 319, 4.7, 361, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "Berry's", "HB RN TP, verkupfert", 4.8, 334, 5.7, 384, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Berry's", "HB RN TP, verkupfert", 5.0, 279, 5.8, 388, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Berry's", "HB RN TP, verkupfert", 5.6, 341, 6.7, 396, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 115, "Berry's", "HB RN TP, verkupfert", 7.2, 360, 8.7, 427, 0, 29.0, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin310", 115, "CamPro", "FCP RN", 2.9, 254, 3.4, 294, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "CamPro", "FCP RN", 3.7, 300, 4.3, 347, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "CamPro", "FCP RN", 4.5, 317, 5.1, 366, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "CamPro", "FCP RN", 4.5, 322, 5.4, 380, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "CamPro", "FCP RN", 5.1, 345, 5.9, 391, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "CamPro", "FCP RN", 5.7, 351, 6.6, 402, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 115, "CamPro", "FCP RN", 6.6, 367, 7.9, 430, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Hornady", "HP-XTP", 4.0, 341, 4.5, 362, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "Hornady", "HP-XTP", 4.8, 356, 5.4, 381, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Hornady", "HP-XTP", 5.2, 365, 5.9, 397, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "Hornady", "HP-XTP", 5.9, 373, 6.4, 396, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Hornady", "HP-XTP", 6.0, 370, 6.7, 398, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Lapua", "FMJ-RN", 3.9, 304, 4.5, 341, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "Lapua", "FMJ-RN", 4.5, 328, 5.4, 374, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Lapua", "FMJ-RN", 4.8, 344, 5.4, 372, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "Lapua", "FMJ-RN", 5.4, 344, 6.5, 394, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Lapua", "FMJ-RN", 5.6, 344, 6.5, 393, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Lehigh Defense", "Extreme Penetrator", 2.9, 237, 3.4, 276, 0, 27.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "Lehigh Defense", "Extreme Penetrator", 3.5, 260, 4.0, 297, 0, 27.0, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Lehigh Defense", "Extreme Penetrator", 3.5, 256, 4.2, 304, 0, 27.0, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin350", 115, "Lehigh Defense", "Extreme Penetrator", 4.0, 278, 4.5, 307, 0, 27.0, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Lehigh Defense", "Extreme Penetrator", 4.3, 241, 5.2, 304, 0, 27.0, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin320", 115, "LOS", "RN", 3.7, 308, 4.3, 349, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "LOS", "RN", 4.5, 325, 5.1, 370, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "LOS", "RN", 4.5, 323, 5.4, 379, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "LOS", "RN", 4.8, 324, 5.7, 383, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "LOS", "RN", 5.4, 325, 6.3, 392, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "Sierra", "JHP", 3.4, 280, 4.0, 326, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "Sierra", "JHP", 4.0, 300, 4.9, 359, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "Sierra", "JHP", 4.0, 298, 4.9, 360, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "Sierra", "JHP", 4.9, 312, 5.7, 362, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "UP Bullets", "Brass Solid PCC", 3.1, 238, 3.7, 295, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "UP Bullets", "Brass Solid PCC", 3.7, 253, 4.3, 312, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "UP Bullets", "Brass Solid PCC", 3.9, 263, 4.5, 311, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "UP Bullets", "Brass Solid PCC", 4.2, 274, 4.8, 316, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "UP Bullets", "Brass Solid PCC", 4.6, 261, 5.6, 321, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 115, "UP Bullets", "Brass Solid PCC", 5.6, 287, 6.9, 340, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 115, "X-Treme", "RN HPCB, verkupfert", 3.9, 298, 4.6, 346, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 115, "X-Treme", "RN HPCB, verkupfert", 4.6, 316, 5.4, 364, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 115, "X-Treme", "RN HPCB, verkupfert", 4.6, 315, 5.6, 370, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 115, "X-Treme", "RN HPCB, verkupfert", 5.1, 320, 6.2, 378, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 115, "X-Treme", "RN HPCB, verkupfert", 5.4, 321, 6.5, 378, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 115, "X-Treme", "RN HPCB, verkupfert", 6.5, 335, 7.9, 396, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 120, "Lapua", "CEPP", 3.7, 298, 4.3, 330, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 120, "Lapua", "CEPP", 4.5, 326, 5.1, 360, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 120, "Lapua", "CEPP", 4.5, 326, 5.2, 369, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 120, "Lapua", "CEPP", 5.2, 340, 5.9, 381, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 120, "Lapua", "CEPP", 5.7, 346, 6.5, 390, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 121, "CamPro", "FCP RN", 2.8, 237, 3.2, 289, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 121, "CamPro", "FCP RN", 3.5, 291, 4.2, 326, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 121, "CamPro", "FCP RN", 4.3, 316, 4.9, 358, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 121, "CamPro", "FCP RN", 4.3, 307, 5.1, 362, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 121, "CamPro", "FCP RN", 4.8, 321, 5.6, 373, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 121, "CamPro", "FCP RN", 5.2, 321, 6.3, 379, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 121, "CamPro", "FCP RN", 6.5, 356, 7.3, 403, 0, 28.2, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 124, "Alsa Pro", "FMJ", 2.9, 249, 3.4, 287, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "Alsa Pro", "FMJ", 3.9, 291, 4.5, 328, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 124, "Alsa Pro", "FMJ", 4.5, 304, 5.2, 348, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "Alsa Pro", "FMJ", 4.6, 299, 5.4, 353, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 124, "Alsa Pro", "FMJ", 4.8, 301, 5.9, 362, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "Alsa Pro", "FMJ", 5.6, 311, 6.5, 361, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 124, "Alsa Pro", "FMJ", 6.3, 320, 7.7, 379, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "Berry's", "Hybrid HP, verkupfert", 3.5, 278, 4.3, 329, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 124, "Berry's", "Hybrid HP, verkupfert", 4.2, 288, 4.9, 338, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "Berry's", "Hybrid HP, verkupfert", 4.2, 297, 4.9, 340, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "Berry's", "Hybrid HP, verkupfert", 4.9, 293, 5.9, 347, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 124, "Berry's", "Hybrid HP, verkupfert", 5.9, 311, 7.1, 363, 0, 28.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 124, "CamPro", "FCP RN", 2.6, 212, 3.1, 260, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "CamPro", "FCP RN", 3.5, 281, 4.0, 316, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 124, "CamPro", "FCP RN", 4.2, 308, 4.8, 347, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "CamPro", "FCP RN", 4.3, 313, 4.9, 349, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 124, "CamPro", "FCP RN", 4.6, 318, 5.4, 361, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "CamPro", "FCP RN", 5.2, 319, 6.0, 365, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 124, "CamPro", "FCP RN", 6.2, 332, 7.3, 400, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "Lapua", "FMJ-RN", 3.4, 290, 4.0, 326, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 124, "Lapua", "FMJ-RN", 4.3, 315, 4.9, 359, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "Lapua", "FMJ-RN", 4.5, 331, 5.1, 360, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 124, "Lapua", "FMJ-RN", 4.9, 341, 5.7, 377, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "Lapua", "FMJ-RN", 5.2, 336, 6.2, 379, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "X-Treme", "RN HPCB, verkupfert", 3.7, 279, 4.3, 325, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 124, "X-Treme", "RN HPCB, verkupfert", 4.3, 299, 5.1, 345, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "X-Treme", "RN HPCB, verkupfert", 4.3, 296, 5.1, 346, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 124, "X-Treme", "RN HPCB, verkupfert", 4.8, 305, 5.6, 356, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "X-Treme", "RN HPCB, verkupfert", 5.1, 307, 6.0, 359, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 124, "X-Treme", "RN HPCB, verkupfert", 5.9, 308, 7.4, 372, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 124, "Berry's", "HB RN TP, verkupfert", 3.4, 270, 4.1, 326, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 124, "Berry's", "HB RN TP, verkupfert", 4.1, 300, 4.9, 352, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 124, "Berry's", "HB RN TP, verkupfert", 4.5, 311, 5.2, 358, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 124, "Berry's", "HB RN TP, verkupfert", 4.7, 309, 5.5, 361, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 124, "Berry's", "HB RN TP, verkupfert", 5.8, 328, 6.7, 381, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 125, "H&N", "HP HS", 2.6, 248, 3.2, 288, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 125, "H&N", "HP HS", 3.5, 287, 4.3, 331, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 125, "H&N", "HP HS", 4.3, 313, 5.1, 350, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 125, "H&N", "HP HS", 4.3, 304, 5.1, 348, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 125, "H&N", "HP HS", 4.6, 305, 5.6, 359, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 125, "H&N", "HP HS", 5.2, 307, 6.3, 363, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 125, "H&N", "HP HS", 6.2, 321, 7.3, 374, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 125, "Hornady", "HAP", 2.5, 236, 3.0, 277, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 125, "Hornady", "HAP", 3.2, 261, 3.9, 312, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 125, "Hornady", "HAP", 3.9, 283, 4.5, 327, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 125, "Hornady", "HAP", 3.9, 282, 4.6, 332, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 125, "Hornady", "HAP", 4.6, 289, 5.5, 335, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 125, "Sierra", "JHP", 3.2, 273, 3.8, 316, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 125, "Sierra", "JHP", 3.9, 288, 4.5, 331, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 125, "Sierra", "JHP", 3.7, 281, 4.4, 324, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 125, "Sierra", "JHP", 4.3, 272, 5.2, 328, 0, 26.3, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 135, "CamPro", "FCP RN", 2.3, 173, 2.8, 234, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 135, "CamPro", "FCP RN", 3.1, 239, 3.5, 285, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 135, "CamPro", "FCP RN", 3.7, 276, 4.3, 318, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 135, "CamPro", "FCP RN", 3.7, 269, 4.5, 321, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 135, "CamPro", "FCP RN", 4.0, 277, 4.8, 322, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 135, "CamPro", "FCP RN", 4.5, 277, 5.4, 325, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 135, "CamPro", "FCP RN", 5.4, 307, 6.3, 357, 0, 28.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 135, "X-Treme", "RNFP, verkupfert", 3.0, 246, 3.7, 298, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 135, "X-Treme", "RNFP, verkupfert", 3.5, 270, 4.3, 320, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 135, "X-Treme", "RNFP, verkupfert", 3.7, 277, 4.4, 329, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 135, "X-Treme", "RNFP, verkupfert", 4.3, 286, 5.2, 338, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 135, "X-Treme", "RNFP, verkupfert", 5.1, 295, 6.1, 351, 0, 28.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 140, "Alsa Pro", "RN", 2.3, 223, 2.7, 253, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 140, "Alsa Pro", "RN", 2.9, 247, 3.5, 287, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 140, "Alsa Pro", "RN", 3.5, 267, 4.2, 308, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 140, "Alsa Pro", "RN", 3.5, 274, 4.0, 301, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 140, "Alsa Pro", "RN", 3.9, 272, 4.6, 316, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 140, "Alsa Pro", "RN", 4.2, 271, 4.9, 317, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 145, "H&N", "RN HS", 2.6, 242, 3.3, 279, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 145, "H&N", "RN HS", 3.1, 253, 3.8, 295, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 145, "H&N", "RN HS", 4.0, 283, 4.6, 322, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 145, "H&N", "RN HS", 4.1, 288, 4.7, 322, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 147, "Berry's", "Hybrid HP, verkupfert", 2.8, 235, 3.4, 276, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 147, "Berry's", "Hybrid HP, verkupfert", 3.4, 253, 4.0, 292, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 147, "Berry's", "Hybrid HP, verkupfert", 3.4, 256, 4.0, 293, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 147, "Berry's", "Hybrid HP, verkupfert", 4.0, 252, 4.9, 305, 0, 27.5, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 147, "CamPro", "FCP RNFP", 2.6, 210, 3.1, 253, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 147, "CamPro", "FCP RNFP", 3.2, 242, 3.9, 285, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 147, "CamPro", "FCP RNFP", 3.4, 245, 4.0, 289, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 147, "CamPro", "FCP RNFP", 3.5, 236, 4.3, 296, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 147, "CamPro", "FCP RNFP", 4.2, 252, 4.9, 298, 0, 27.6, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 147, "CamPro", "FCP RNFP", 5.1, 288, 5.9, 323, 0, 27.6, 100, 1, 1, 0, 0],
    ["9luger", "vihtavuorin320", 147, "Hornady", "HP/XTP", 3.1, 239, 3.9, 298, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 147, "Hornady", "HP/XTP", 3.9, 294, 4.3, 315, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 147, "Hornady", "HP/XTP", 3.9, 289, 4.3, 309, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 147, "Hornady", "HP/XTP", 4.5, 302, 5.0, 326, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 147, "Hornady", "HP/XTP", 4.7, 298, 5.1, 321, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin105", 147, "Hornady", "HP/XTP", 6.1, 317, 6.4, 338, 0, 29.0, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin310", 147, "X-Treme", "RN Heavy Plate", 2.3, 209, 2.8, 249, 0, 29.4, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 147, "X-Treme", "RN Heavy Plate", 3.1, 247, 3.7, 289, 0, 29.4, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 147, "X-Treme", "RN Heavy Plate", 3.6, 262, 4.4, 308, 0, 29.4, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 147, "X-Treme", "RN Heavy Plate", 3.8, 263, 4.5, 309, 0, 29.4, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 150, "Lapua", "CEPP", 3.5, 264, 3.8, 283, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 150, "Lapua", "CEPP", 3.8, 275, 4.1, 294, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 150, "Lapua", "CEPP", 4.2, 285, 4.6, 304, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 150, "Lapua", "CEPP", 4.2, 275, 4.7, 298, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin320", 165, "X-Treme", "RN HP, verkupfert", 2.6, 211, 3.1, 250, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin330", 165, "X-Treme", "RN HP, verkupfert", 3.0, 224, 3.5, 264, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin340", 165, "X-Treme", "RN HP, verkupfert", 3.0, 227, 3.6, 265, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin350", 165, "X-Treme", "RN HP, verkupfert", 3.4, 233, 4.0, 275, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n37", 165, "X-Treme", "RN HP, verkupfert", 3.5, 234, 4.3, 277, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuori3n38", 165, "X-Treme", "RN HP, verkupfert", 4.4, 246, 5.4, 299, 0, 28.7, 100, 1, 0, 0, 0],
    ["9luger", "vihtavuorin105", 165, "X-Treme", "RN HP, verkupfert", 5.1, 272, 6.0, 311, 0, 28.7, 100, 1, 0, 0, 0]
  ];

  /* ================= Bausteine ================= */
  const sec = (t, extra) => '<div class="sec-h"><h3>' + esc(t) + '</h3>' + (extra || '') + '</div>';
  /* Aufklappbarer Abschnitt in Detailansichten: alles bis zum nächsten Abschnitt klappt mit ein. foldify() in drawSheet baut daraus <details>. */
  const secF = (t, extra) => '<!--fold:' + esc(t) + '--><summary class="sec-h fold-h"><h3>' + esc(t) + '</h3>' + (extra || '') + '<svg class="fold-ch" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>';
  function foldify(h) {
    if (h.indexOf('<!--fold:') < 0) return h;
    const re = /<div class="sec-h">|<!--fold:[^>]*?-->/g, idx = [];
    let m;
    while ((m = re.exec(h))) idx.push(m.index);
    let out = h.slice(0, idx[0]);
    idx.forEach((s, i) => {
      let seg = h.slice(s, i + 1 < idx.length ? idx[i + 1] : h.length);
      const fm = seg.match(/^<!--fold:([^>]*?)-->/);
      if (!fm) { out += seg; return; }
      seg = seg.slice(fm[0].length);
      const j = seg.indexOf('</summary>') + 10;
      out += '<details class="fold" data-fold="' + fm[1] + '"' + (UI.folds && (UI.folds[fm[1]] || UI.folds['*']) ? ' open' : '') + '>' + seg.slice(0, j) + '<div class="fold-b">' + seg.slice(j) + '</div></details>';
    });
    return out;
  }
  document.addEventListener('toggle', (ev) => { const d = ev.target; if (d && d.matches && d.matches('details.fold')) { UI.folds = UI.folds || {}; UI.folds[d.dataset.fold] = d.open; } }, true);
  const emptyHTML = (icon, title, text, btns) => '<div class="card empty"><div class="ico acc">' + icon + '</div><h4>' + esc(title) + '</h4><p>' + esc(text) + '</p>' + (btns ? '<div class="btns">' + btns + '</div>' : '') + '</div>';
  const segHTML = (key, opts, cls) => '<div class="seg' + (cls ? ' ' + cls : '') + '" role="tablist">' + opts.map((o) => '<button type="button" role="tab" aria-selected="' + (UI[key] === o[0]) + '" data-act="seg:' + key + ':' + o[0] + '">' + esc(o[1]) + '</button>').join('') + '</div>';
  const hbtn = (act, icon, label, acc) => '<button type="button" title="' + esc(label) + '" class="ibtn' + (acc ? ' acc' : '') + '" data-act="' + act + '" aria-label="' + esc(label) + '">' + icon + '</button>';
  const note = (txt, cls) => '<p class="c-sec small-note' + (cls ? ' ' + cls : '') + '">' + esc(txt) + '</p>';
  const progHTML = (v, lvl) => '<div class="prog ' + lvl + '"><i style="width:' + Math.min(100, Math.max(0, Math.round(v * 100))) + '%"></i></div>';

  function optsHTML(opts, val, missing) {
    const sval = String(val == null ? '' : val);
    let found = false;
    const one = (o) => {
      const a = Array.isArray(o) ? o[0] : o, b = Array.isArray(o) ? o[1] : o;
      const sel = String(a) === sval;
      if (sel) found = true;
      return '<option value="' + esc(a) + '"' + (sel ? ' selected' : '') + '>' + esc(b) + '</option>';
    };
    let h = opts.map((o) => (o && o.group ? '<optgroup label="' + esc(o.group) + '">' + o.items.map(one).join('') + '</optgroup>' : one(o))).join('');
    if (!found && sval) h = '<option value="' + esc(sval) + '" selected>' + esc(missing || sval) + '</option>' + h;
    return h;
  }
  const gunOpts = (none) => [['', none || '– keine Waffe –']].concat(live('gun').sort(byName).map((g) => [g.id, g.name]));
  const ammoOpts = () => [['', '– keine Munition –']].concat(live('ammo').sort(byName).map((a) => [a.id, a.name + (a.cal ? ' · ' + a.cal : '')]));
  const loadOpts = () => [['', '– keine –']].concat(live('load').sort((a, b) => loadName(a).localeCompare(loadName(b), 'de')).map((l) => [l.id, loadName(l)]));
  const compOpts = (cat) => [['', '– nicht abbuchen –']].concat(live('comp').filter((c) => c.cat === cat).sort(byName).map((c) => [c.id, c.name + ' (' + fq(compStock(c), compUnit(c)) + ' ' + compUnit(c) + ')']));
  const brassOpts = () => [['', '– keine –']].concat(live('brass').sort(byName).map((b) => [b.id, b.name + ' (' + (+b.loads || 0) + '× geladen)']));
  const magOpts = (gid) => [['', '– ohne Zuordnung –']].concat(live('kit').filter((k) => k.cat === 'Magazin' && k.gid === gid).sort(byName).map((k) => [k.id, k.name]));
  function discOpts() {
    const groups = Object.keys(DISC).map((k) => ({ group: k, items: DISC[k] }));
    const own = (cfg().disc || []).filter(Boolean);
    if (own.length) groups.unshift({ group: 'Eigene', items: own });
    return [['', '– keine –']].concat(groups);
  }

  /* ================= Toast & Dialog ================= */
  let toastTimer = null;
  function toast(msg, btn, fn) {
    const t = $('#toast');
    $('#toast-msg').textContent = msg;
    const b = $('#toast-btn');
    if (btn) { b.hidden = false; b.textContent = btn; b.onclick = () => { t.classList.remove('on'); fn(); }; }
    else { b.hidden = true; b.onclick = null; }
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), btn ? 6000 : 2800);
  }
  let ALERT = null;
  function confirmDlg(o) {
    return new Promise((resolve) => {
      const w = document.createElement('div');
      w.className = 'alert-wrap';
      w.innerHTML = '<div class="alert" role="alertdialog" aria-modal="true" aria-label="' + esc(o.title) + '"><div class="alert-bd"><h4>' + esc(o.title) + '</h4>' +
        (o.msg ? '<p>' + esc(o.msg) + '</p>' : '') +
        (o.input ? (o.pw ? '<input type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" placeholder="' + esc(o.input) + '">' : '<input type="text" autocomplete="off" autocapitalize="characters" placeholder="' + esc(o.input) + '">') : '') +
        '</div><div class="alert-acts">' + (o.cancel === false ? '' : '<button type="button" data-r="0">' + esc(o.cancel || 'Abbrechen') + '</button>') +
        '<button type="button" data-r="1" class="' + (o.danger ? 'danger' : 'b') + '">' + esc(o.ok || 'OK') + '</button></div></div>';
      document.body.appendChild(w);
      pushLayer(w);
      requestAnimationFrame(() => {
        w.classList.add('on');
        (w.querySelector('input') || w.querySelector('button')).focus({ preventScroll: true });
      });
      w.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && ev.target.matches('input') && !ev.isComposing) {
          ev.preventDefault(); w.querySelector('[data-r="1"]').click();
        }
      });
      let closed = false;
      const done = (v) => { if (closed) return; closed = true; ALERT = null; popLayer(w); w.classList.remove('on'); setTimeout(() => w.remove(), 200); resolve(v); };
      w.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-r]');
        if (!b) return;
        if (b.dataset.r === '1') { if (o.onOk) o.onOk(); done(o.input ? (o.pw ? w.querySelector('input').value : w.querySelector('input').value.trim()) : true); }
        else done(o.input ? null : false);
      });
      ALERT = () => done(o.input ? null : false);
    });
  }
  const info = (title, msg) => confirmDlg({ title, msg, cancel: false, ok: 'OK' });

  /* ================= Sheets ================= */
  const SHEETS = [];
  function openSheet(opt) {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap' + (opt.small ? ' small' : '');
    wrap.innerHTML = '<div class="backdrop"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(opt.title) + '">' +
      '<header class="sheet-hd"><div class="grab"></div><div class="sheet-nav">' +
      '<button type="button" class="nav-btn l" data-sheet="left">' + esc((opt.left && opt.left.label) || 'Schließen') + '</button>' +
      '<h2>' + esc(opt.title) + '</h2>' +
      (opt.right ? '<button type="button" class="nav-btn r' + (opt.right.bold ? ' b' : '') + '" data-sheet="right">' + esc(opt.right.label) + '</button>' : '<span></span>') +
      '</div>' + (opt.steps ? '<div class="steps-bar" data-steps></div>' : '') + '</header><div class="sheet-bd"></div></section>';
    document.body.appendChild(wrap);
    const entry = { wrap, opt, el: wrap.querySelector('.sheet-bd') };
    entry.draw = () => { entry.el.innerHTML = foldify(opt.render(entry)); if (opt.mount && !entry.mounted) { entry.mounted = true; opt.mount(entry.el, entry); } };
    entry.setNav = (left, right) => {
      const lb = wrap.querySelector('[data-sheet="left"]'), rb = wrap.querySelector('[data-sheet="right"]');
      if (left != null) lb.textContent = left;
      if (right != null && rb) rb.textContent = right;
    };
    entry.setTitle = (t) => { wrap.querySelector('.sheet-nav h2').textContent = t; };
    SHEETS.push(entry);
    pushLayer(wrap);
    entry.draw();
    sheetDrag(entry);
    wrap.querySelector('[data-sheet="left"]').addEventListener('click', async () => {
      if (opt.left && opt.left.fn) { opt.left.fn(entry); return; }
      if (opt.form && entry.dirty && !(await confirmDlg({ title: 'Eingaben verwerfen?', msg: 'Deine Änderungen sind noch nicht gespeichert.', ok: 'Verwerfen', cancel: 'Weiter bearbeiten', danger: true }))) return;
      closeSheet(entry);
    });
    const rb = wrap.querySelector('[data-sheet="right"]');
    if (rb) rb.addEventListener('click', () => opt.right.fn(entry));
    wrap.querySelector('.backdrop').addEventListener('click', () => { if (!opt.form) closeSheet(entry); });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!SHEETS.includes(entry)) return;
      wrap.classList.add('on');
      if (!wrap.inert && !wrap.contains(document.activeElement)) $('.nav-btn.l', wrap).focus({ preventScroll: true });
    }));
    if (!IS_TOUCH && opt.form) setTimeout(() => { if (wrap.inert || entry.el.contains(document.activeElement)) return; const f = entry.el.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=file]),select,textarea'); if (f) f.focus(); }, 320);
    return entry;
  }
  /* Wischen nach unten schließt ein Blatt wie unter iOS: am Kopf oder, wenn der Inhalt ganz oben steht, im Inhalt.
     Formulare federn nur zurück, damit keine Eingabe verloren geht. Auf breiten Bildschirmen (mittige Dialoge) aus. */
  function sheetDrag(entry) {
    const wrap = entry.wrap, sheet = wrap.querySelector('.sheet'), back = wrap.querySelector('.backdrop'), body = entry.el;
    let y0 = 0, x0 = 0, t0 = 0, dy = 0, mode = 0;
    const wide = () => !!(window.matchMedia && window.matchMedia('(min-width: 760px)').matches);
    wrap.addEventListener('touchstart', (ev) => {
      mode = -1;
      if (wide() || ev.touches.length !== 1 || SHEETS[SHEETS.length - 1] !== entry) return;
      const t = ev.target;
      if (t.closest && t.closest('input,textarea,select,.hscroll,.backdrop,.tgt-stage,.tgt-zoomwrap')) return;
      if (!t.closest('.sheet-hd') && body.scrollTop > 0) return;
      y0 = ev.touches[0].clientY; x0 = ev.touches[0].clientX; t0 = Date.now(); dy = 0; mode = 1;
    }, { passive: true });
    wrap.addEventListener('touchmove', (ev) => {
      if (mode <= 0) return;
      const y = ev.touches[0].clientY, x = ev.touches[0].clientX, d = y - y0;
      if (mode === 1) {
        if (Math.abs(x - x0) > 10 && Math.abs(x - x0) > Math.abs(d)) { mode = -1; return; }
        if (d < -4) { mode = -1; return; }
        if (d < 8) return;
        mode = 2; sheet.style.transition = 'none'; back.style.transition = 'none';
      }
      if (ev.cancelable) ev.preventDefault();
      dy = Math.max(0, d - 8);
      const shown = entry.opt.form ? Math.min(64, dy * 0.3) : dy;
      sheet.style.transform = 'translateY(' + shown + 'px)';
      back.style.opacity = String(Math.max(0.3, 1 - shown / ((sheet.offsetHeight || 700) * 1.2)));
    }, { passive: false });
    const end = () => {
      if (mode !== 2) { mode = 0; return; }
      mode = 0;
      const v = dy / Math.max(1, Date.now() - t0);
      sheet.style.transition = ''; back.style.transition = ''; sheet.style.transform = ''; back.style.opacity = '';
      if (!entry.opt.form && (dy > 110 || (dy > 40 && v > 0.6))) { if (entry.opt.left && entry.opt.left.fn) entry.opt.left.fn(entry); else closeSheet(entry); }
    };
    wrap.addEventListener('touchend', end);
    wrap.addEventListener('touchcancel', end);
  }
  function closeSheet(entry) {
    const e = entry || SHEETS[SHEETS.length - 1];
    if (!e) return;
    const i = SHEETS.indexOf(e);
    if (i < 0) return;
    SHEETS.splice(i, 1);
    e.wrap.classList.remove('on');
    setTimeout(() => e.wrap.remove(), 340);
    popLayer(e.wrap);
  }
  const closeAllSheets = () => { while (SHEETS.length) closeSheet(SHEETS[SHEETS.length - 1]); };
  const gone = (e) => setTimeout(() => closeSheet(e), 0);
  function refreshSheets() {
    SHEETS.forEach((s) => { if (s.opt.live) { const st = s.el.scrollTop; s.draw(); s.el.scrollTop = st; } });
  }
  /* Kurzes Auswahlmenü von unten. */
  function actionSheet(title, items) {
    openSheet({
      title, small: true,
      render: () => '<div class="group">' + items.filter(Boolean).map((it, i) => '<button type="button" class="row" data-ai="' + i + '"><span class="ico ' + (it.cls || 'acc') + '">' + it.icon + '</span><div class="main"><div class="t">' + esc(it.label) + '</div>' + (it.sub ? '<div class="s">' + esc(it.sub) + '</div>' : '') + '</div>' + I.chev + '</button>').join('') + '</div>',
      mount: (root, e) => {
        const list = items.filter(Boolean);
        root.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-ai]');
          if (!b) return;
          closeSheet(e);
          list[+b.dataset.ai].fn();
        });
      }
    });
  }

  /* ================= Formulare ================= */
  let FID = 0;
  function fieldHTML(f, v) {
    const id = 'f' + (++FID);
    const val = v === undefined || v === null ? (f.d == null ? '' : f.d) : v;
    let ctl;
    if (f.type === 'select') {
      ctl = '<select id="' + id + '" data-k="' + f.k + '">' + optsHTML(f.opts, val, f.missing) + '</select>';
    } else if (f.type === 'seg') {
      ctl = '<div class="seg seg-in" role="radiogroup" aria-label="' + esc(f.l) + '">' + f.opts.map((o) => {
        const a = Array.isArray(o) ? o[0] : o, b = Array.isArray(o) ? o[1] : o;
        return '<button type="button" role="radio" aria-checked="' + (String(a) === String(val)) + '" data-segv="' + esc(a) + '">' + esc(b) + '</button>';
      }).join('') + '</div><input type="hidden" data-k="' + f.k + '" value="' + esc(val) + '">';
    } else if (f.type === 'toggle') {
      return '<div class="fld tgl" data-f="' + f.k + '"><label class="tgl-row" for="' + id + '"><span class="tgl-t">' + esc(f.l) + (f.hint ? '<small>' + esc(f.hint) + '</small>' : '') + '</span><span class="switch"><input type="checkbox" id="' + id + '" data-k="' + f.k + '"' + (val === true || val === 'true' ? ' checked' : '') + '><i></i></span></label></div>';
    } else if (f.type === 'textarea') {
      ctl = '<textarea id="' + id + '" data-k="' + f.k + '" rows="' + (f.rows || 3) + '" placeholder="' + esc(f.ph || '') + '"' + (f.mono ? ' spellcheck="false" autocapitalize="off"' : '') + '>' + esc(val) + '</textarea>';
    } else if (f.type === 'date') {
      ctl = '<input id="' + id + '" data-k="' + f.k + '" type="date" value="' + esc(val) + '">';
    } else if (f.type === 'num' || f.type === 'int') {
      ctl = '<input id="' + id + '" data-k="' + f.k + '" data-num="' + f.type + '" type="text" inputmode="' + (f.type === 'int' ? 'numeric' : 'decimal') + '" autocomplete="off" value="' + esc(fmtIn(val)) + '" placeholder="' + esc(f.ph || '') + '">' + (f.unit ? '<span class="unit">' + esc(f.unit) + '</span>' : '');
    } else {
      ctl = '<input id="' + id + '" data-k="' + f.k + '" type="text" autocomplete="off" autocapitalize="sentences" value="' + esc(val) + '" placeholder="' + esc(f.ph || '') + '">' + (f.btn ? '<button type="button" class="in-btn" data-inbtn="' + esc(f.k) + '">' + esc(f.btn) + '</button>' : '');
    }
    const chips = f.chips && f.chips.length ? '<div class="chips">' + f.chips.map((c) => '<button type="button" class="chip-btn" data-fill="' + esc(f.k) + '" data-val="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' : '';
    return '<div class="fld" data-f="' + f.k + '"' + (f.hide ? ' hidden' : '') + '>' + (f.type === 'seg' ? '<label>' : '<label for="' + id + '">') + esc(f.l) + (f.req ? '<i class="req">*</i>' : '') + '</label><div class="ctl">' + ctl + '</div>' + (f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '') + chips + '</div>';
  }
  /* Liest alle Felder mit data-k unter root aus. Liefert {out, bad}. */
  function collectFields(root, fields) {
    const out = {};
    let bad = null;
    $$('[data-k]', root).forEach((inp) => {
      const k = inp.dataset.k;
      if (inp.type === 'checkbox') { out[k] = inp.checked; return; }
      if (inp.dataset.num) {
        const n = parseNum(inp.value, inp.dataset.num === 'int');
        if (Number.isNaN(n) && !bad) bad = { k, msg: inp.dataset.num === 'int' ? 'muss eine ganze Zahl sein' : 'ist keine gültige Zahl' };
        out[k] = Number.isNaN(n) ? null : n;
      } else out[k] = inp.type === 'password' ? inp.value : inp.value.trim();
    });
    if (!bad) {
      for (const f of fields) {
        const v = out[f.k];
        if (f.req && (v === '' || v == null)) { bad = { k: f.k, msg: 'fehlt' }; break; }
        if (f.min != null && typeof v === 'number' && v < f.min) { bad = { k: f.k, msg: 'muss mindestens ' + nd(f.min, 3) + ' sein' }; break; }
        if (f.type === 'date' && v && !validDate(v)) { bad = { k: f.k, msg: 'ist kein gültiges Datum' }; break; }
      }
    }
    return { out, bad };
  }
  function markBad(root, fields, bad) {
    const fld = root.querySelector('[data-f="' + bad.k + '"]');
    const f = fields.find((x) => x.k === bad.k);
    if (fld) {
      fld.classList.add('invalid');
      const input = fld.querySelector('input:not([type="hidden"]), select, textarea, button');
      let msg = fld.querySelector('.field-error');
      if (!msg) { msg = document.createElement('small'); msg.id = 'error-' + (++FID); msg.className = 'field-error'; fld.appendChild(msg); }
      msg.textContent = (f ? f.l : 'Dieses Feld') + ' ' + bad.msg + '.';
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-errormessage', msg.id);
        input.focus({ preventScroll: true });
      }
      fld.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    toast((f ? f.l : 'Ein Feld') + ' ' + bad.msg);
  }
  /* Gemeinsame Bedienlogik für Formulare (Segmente, Chips, Löschen). */
  function wireForm(root, e, o) {
    root.addEventListener('click', (ev) => {
      const sb = ev.target.closest('.seg-in [data-segv]');
      if (sb) {
        const seg = sb.closest('.seg-in');
        $$('[data-segv]', seg).forEach((b) => b.setAttribute('aria-checked', String(b === sb)));
        const hid = seg.parentElement.querySelector('input[type=hidden]');
        hid.value = sb.dataset.segv;
        hid.dispatchEvent(new Event('input', { bubbles: true }));
        hid.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const fb = ev.target.closest('[data-fill]');
      if (fb) {
        const inp = root.querySelector('[data-k="' + fb.dataset.fill + '"]');
        if (inp) { inp.value = fb.dataset.val; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
        return;
      }
      if (o && ev.target.closest('[data-formdel]')) {
        confirmDlg({ title: o.deleteLabel || 'Löschen?', msg: o.deleteMsg || 'Direkt danach kannst du das mit „Rückgängig“ zurückholen.', ok: 'Löschen', danger: true })
          .then((ok) => { if (ok) { closeSheet(e); o.onDelete(); } });
      }
    });
    root.addEventListener('input', (ev) => {
      const f = ev.target.closest('.fld');
      if (f) {
        f.classList.remove('invalid');
        $$('[aria-invalid]', f).forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-errormessage'); });
      }
      e.dirty = true;
    });
  }
  function sectionsHTML(sections, vals) {
    return sections.map((s) =>
      (s.h ? '<div class="fgroup-h">' + esc(s.h) + '</div>' : '') + (s.pre || '') +
      ((s.fields && s.fields.length) || s.html ? '<div class="fgroup">' + (s.fields || []).map((f) => fieldHTML(f, vals[f.k])).join('') + (s.html || '') + '</div>' : '') +
      (s.foot ? '<p class="fgroup-f">' + esc(s.foot) + '</p>' : '')
    ).join('');
  }
  function openForm(o) {
    const fields = [];
    o.sections.forEach((s) => (s.fields || []).forEach((f) => fields.push(f)));
    const vals = o.values || {};
    let busy = false;
    const entry = openSheet({
      title: o.title,
      form: true,
      left: { label: 'Abbrechen' },
      right: { label: o.saveLabel || 'Sichern', bold: true, fn: (e) => submit(e) },
      render: () => (o.intro || '') + sectionsHTML(o.sections, vals) + (o.tail || '') +
        (o.onDelete ? '<div class="del-zone"><button type="button" class="btn danger" data-formdel>' + esc(o.deleteLabel || 'Löschen') + '</button></div>' : ''),
      mount: (root, e) => { wireForm(root, e, o.onDelete ? o : null); if (o.mount) o.mount(root, e); }
    });
    async function submit(e) {
      if (busy) return;
      const root = e.el;
      $$('.fld.invalid', root).forEach((x) => x.classList.remove('invalid'));
      const r = collectFields(root, fields);
      if (r.bad) { markBad(root, fields, r.bad); return; }
      busy = true;
      const submitButton = $('[data-sheet="right"]', e.wrap);
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');
      try { const res = await o.onSave(r.out, root, e); if (res !== false) closeSheet(e); }
      catch (err) { console.error(err); if (!(err && err.sbShown)) toast('Das hat nicht geklappt: ' + (err && err.message ? err.message : err)); }
      finally { busy = false; submitButton.disabled = false; submitButton.removeAttribute('aria-busy'); }
    }
    return entry;
  }

  /* ================= Fotos ================= */
  function readImage(file, max, q) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const draw = (m, qq) => {
            const s = Math.min(1, m / Math.max(img.naturalWidth, img.naturalHeight));
            const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            const cx = c.getContext('2d');
            cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
            cx.drawImage(img, 0, 0, w, h);
            return { data: c.toDataURL('image/jpeg', qq), w, h };
          };
          const big = draw(max || 1600, q || 0.74);
          const th = draw(360, 0.7);
          URL.revokeObjectURL(url);
          resolve({ data: big.data, w: big.w, h: big.h, thumb: th.data });
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht gelesen werden')); };
      img.src = url;
    });
  }
  /* Fügt Fotos über Kamera oder Mediathek hinzu und ruft cb(fotos) auf. */
  function pickPhotos(camera, cb) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    if (camera) inp.setAttribute('capture', 'environment');
    else inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('cancel', () => inp.remove(), { once: true });
    inp.addEventListener('change', async () => {
      const files = Array.from(inp.files || []);
      inp.remove();
      if (!files.length) return;
      const out = [];
      for (const f of files) { try { out.push(await readImage(f)); } catch (e) { toast(e.message || 'Bild konnte nicht gelesen werden'); } }
      if (out.length) cb(out);
    });
    inp.click();
  }
  const photoBtns = (key) => '<div class="photo-btns"><button type="button" class="btn sm" data-pcam="' + esc(key) + '">' + I.camera + 'Kamera</button><button type="button" class="btn sm tint" data-plib="' + esc(key) + '">' + I.image + 'Mediathek</button></div>';
  function thumbsHTML(list, delKey) {
    if (!list.length) return '';
    return '<div class="thumbs">' + list.map((p, i) => '<div class="thumb"><img src="' + esc(p.thumb || p.data) + '" alt="">' + (delKey ? '<button type="button" class="thumb-x" data-pdel="' + esc(delKey) + ':' + i + '" aria-label="Foto entfernen">' + I.x + '</button>' : '') + '</div>').join('') + '</div>';
  }
  /* Gespeicherte Fotos als Leiste mit Vollbildansicht. */
  function photoStrip(list) {
    if (!list.length) return '';
    return '<div class="thumbs">' + list.map((p) => '<button type="button" class="thumb" data-act="viewPhoto:' + esc(p.id) + '" aria-label="Foto ansehen">' + thumbImg(p, 'alt="' + esc(p.kind || 'Foto') + '"') + (p.kind && p.kind !== 'Foto' ? '<span>' + esc(p.kind) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  function viewPhoto(id) {
    const p = G(id);
    if (!p) return;
    const w = document.createElement('div');
    w.className = 'viewer';
    w.innerHTML = '<div class="viewer-bar"><button type="button" class="nav-btn" data-v="close">Fertig</button><span>' + esc([p.kind, fd(p.date)].filter(Boolean).join(' · ')) + '</span><button type="button" class="nav-btn danger" data-v="del">Löschen</button></div>' + phImg(p, 'alt=""') + (p.note ? '<p>' + esc(p.note) + '</p>' : '');
    document.body.appendChild(w);
    pushLayer(w);
    requestAnimationFrame(() => { w.classList.add('on'); $('button', w).focus(); });
    const close = () => { popLayer(w); w.classList.remove('on'); setTimeout(() => w.remove(), 220); };
    w.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-v]');
      if (!b) { if (ev.target === w) close(); return; }
      if (b.dataset.v === 'close') close();
      else confirmDlg({ title: 'Foto löschen?', ok: 'Löschen', danger: true }).then((ok) => { if (ok) { close(); removeRec(id, 'Foto gelöscht'); } });
    });
  }
  function savePhotos(owner, list, kindDefault) {
    if (!list || !list.length) return [];
    return list.map((p) => ({ t: 'photo', id: nid(), owner, kind: p.kind || kindDefault || 'Foto', data: p.data, thumb: p.thumb, w: p.w, h: p.h, date: today() }));
  }

  /* ================= Ansichten ================= */
  const TABS = ['start', 'training', 'waffen', 'lager', 'laden'];
  const TITLES = { start: 'Schützenbuch', training: 'Training', waffen: 'Waffen', lager: 'Lager', laden: 'Wiederladen' };
  const curTab = () => { const h = location.hash.slice(1); return TABS.indexOf(h) >= 0 && !(h === 'laden' && !RL()) ? h : 'start'; };

  const HDR = {
    start: () => hbtn('lockNow', I.lock, 'Sperren') + hbtn('history', I.clock, 'Verlauf') + hbtn('settings', I.gear, 'Einstellungen und Sync'),
    training: () => hbtn('search', I.search, 'Suchen') + (UI.trainSeg === 'lib' ? hbtn('tlNew', I.plus, 'Neu in der Bibliothek', true) : UI.trainSeg === 'groups' ? hbtn('tgtNew', I.plus, 'Scheibe auswerten', true) : hbtn('newSes', I.plus, 'Neuer Termin', true)),
    waffen: () => hbtn('search', I.search, 'Suchen') + (UI.waffenSeg === 'kits' ? hbtn('newKit', I.plus, 'Neue Ausstattung', true) : hbtn('newGun', I.plus, 'Neue Waffe', true)),
    lager: () => hbtn('search', I.search, 'Suchen') + (UI.lagerSeg === 'comp' ? hbtn('newComp', I.plus, 'Neue Komponente', true) : UI.lagerSeg === 'chrono' ? hbtn('newChr', I.plus, 'Neue Chrono-Messung', true) : hbtn('newAmmo', I.plus, 'Neue Munitionssorte', true)),
    laden: () => hbtn('search', I.search, 'Suchen') + (UI.ladenSeg === 'chrono' ? hbtn('newChr', I.plus, 'Neue Chrono-Messung', true) : UI.ladenSeg === 'brass' ? hbtn('newBrass', I.plus, 'Neue Hülsen-Charge', true) : UI.ladenSeg === 'calc' ? hbtn('newCalc', I.plus, 'Neue Rechnung', true) : hbtn('newLoad', I.plus, 'Neue Ladung', true))
  };

  function renderView() {
    const tab = curTab();
    document.body.dataset.tab = tab;
    document.documentElement.classList.toggle('no-reload', !RL());
    if (!RL() && UI.lagerSeg === 'comp') UI.lagerSeg = 'ammo';
    if (RL() && UI.lagerSeg === 'chrono') UI.lagerSeg = 'ammo';
    $('#title').textContent = TITLES[tab];
    $('#hdr-actions').innerHTML = HDR[tab]();
    $('#view').innerHTML = VIEW[tab]();
    if (tab === 'training' && UI.trainSeg === 'list') filterTraining();
    $$('#tabbar a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  }
  function refresh() { MEMO.clear(); renderView(); refreshSheets(); }

  function sesRow(s, monthLabel) {
    const d = pd(s.date);
    const gl = sesGuns(s).map((x) => (G(x.gid) || {}).name).filter(Boolean);
    const extra = [];
    if (runsOf(s).length) extra.push(plural(runsOf(s).length, 'Lauf', 'Läufe'));
    const mal = sum(sesGuns(s), malCount);
    if (mal) extra.push(plural(mal, 'Störung', 'Störungen'));
    const sub = [gl.join(', '), s.place].concat(extra).filter(Boolean).join(' · ');
    return '<button type="button" class="row" data-act="showSes:' + esc(s.id) + '"><div class="dbox"><b>' + (validDate(s.date) ? d.getDate() : '?') + '</b><span>' + (validDate(s.date) ? (monthLabel ? MON[d.getMonth()] : WD[d.getDay()]) : '') + '</span></div>' +
      '<div class="main"><div class="t tf"><span>' + esc(s.disc || s.kind || 'Termin') + '</span>' + (s.kind === 'Match' ? '<span class="chip acc">Match</span>' : '') + (perfData().pbSes.has(s.id) ? '<span class="chip ok ico-chip" title="Bestzeit" aria-label="Bestzeit">' + I.trophy + '</span>' : '') + '</div><div class="s">' + esc(sub || (s.kind || 'Training')) + '</div></div>' +
      '<div class="end"><div class="v">' + n0(sesRounds(s)) + '</div><div class="vs">Schuss</div></div>' + I.chev + '</button>';
  }
  function alertRow(x) {
    let btn = '';
    if (x.kind === 'part') btn = '<button type="button" class="btn sm tint" data-act="svc:' + esc(x.g.id) + ':' + esc(x.p.id) + '">' + I.check + 'Erledigt</button>';
    if (x.kind === 'bat') btn = '<button type="button" class="btn sm tint" data-act="batSwap:' + esc(x.k.id) + '">' + I.check + 'Neu</button>';
    if (x.kind === 'zero') btn = '<button type="button" class="btn sm tint" data-act="zeroNew:' + esc(x.k.id) + '">Eintragen</button>';
    if (x.kind === 'mag') btn = '<button type="button" class="btn sm tint" data-act="magSvc:' + esc(x.k.id) + '">' + I.check + 'Erledigt</button>';
    const open = x.k ? 'showKit:' + esc(x.k.id) : 'showGun:' + esc(x.g.id);
    return '<div class="row"><span class="dot ' + x.lvl + '"></span><div class="main tap" data-act="' + open + '"><div class="t">' + esc(x.title) + '</div><div class="s">' + esc(x.g.name) + ' · ' + esc(x.rest) + '</div></div>' + btn + '</div>';
  }
  const thumbOf = (owner) => { const p = photosOf(owner)[0]; return p ? thumbImg(p, 'class="row-img" alt=""') : ''; };

  const VIEW = {};

  /* ---------- Übersicht ---------- */
  VIEW.start = () => {
    const y = new Date().getFullYear();
    const ss = live('ses');
    const sy = ss.filter((s) => String(s.date || '').startsWith(y + '-'));
    const sorted = ss.slice().sort(bySesDesc);
    const last = sorted.find((s) => validDate(s.date) && daysSince(s.date) >= 0);
    const ry = sum(sy, sesRounds);
    const guns = live('gun');
    const fresh = !guns.length && !ss.length && !live('ammo').length;
    const elapsed = last ? daysSince(last.date) : -1;
    const sinceTxt = !last ? '–' : elapsed === 0 ? 'Heute' : elapsed === 1 ? 'Gestern' : dayMon(last.date);
    const now = new Date();
    const monthKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1);
    const months = Array.from({ length: 12 }, (_, i) => ({ d: new Date(y, now.getMonth() - 11 + i, 1), c: 0, r: 0 }));
    const byMonth = new Map(months.map((m) => [monthKey(m.d), m]));
    for (const s of ss) {
      const m = byMonth.get(String(s.date || '').slice(0, 7));
      if (m) { m.c++; m.r += sesRounds(s); }
    }
    const mx = Math.max(1, ...months.map((m) => m.r));
    const sel = Number.isInteger(UI.chartSel) && UI.chartSel >= 0 && UI.chartSel < 12 ? UI.chartSel : 11;
    const sm = months[sel];
    const chart = '<section class="summary-chart"><div class="summary-caption">Letzte 12 Monate</div>' +
      '<div class="chart-read" aria-live="polite"><b>' + n0(sm.r) + '</b><em>Schuss · ' + plural(sm.c, 'Termin', 'Termine') + '</em><small>' + MONL[sm.d.getMonth()] + ' ' + sm.d.getFullYear() + '</small></div>' +
      '<div class="chart">' + months.map((m, i) => '<button type="button" data-act="chart:' + i + '" aria-pressed="' + (i === sel) +
        '" data-count="' + m.c + '" data-rounds="' + m.r + '" data-month="' + MONL[m.d.getMonth()] + ' ' + m.d.getFullYear() +
        '" aria-label="' + MONL[m.d.getMonth()] + ' ' + m.d.getFullYear() + ', ' + n0(m.r) + ' Schuss, ' + plural(m.c, 'Termin', 'Termine') + '"><span class="col"><i class="' + (m.r ? 'has' : '') + '" style="height:' +
        (m.r ? Math.max(5, Math.round((m.r / mx) * 100)) : 3) + '%"></i></span>' + MON[m.d.getMonth()] + '</button>').join('') + '</div></section>';
    let h = '<div class="wrap dashboard"><div class="summary' + (!ss.length ? ' welcome' : '') + '">' +
      '<section class="annual"><div class="summary-caption">' + I.target + ' Trainingsjahr ' + y + '</div>' +
      '<div class="hero-big">' + n0(ry) + ' <span>Schuss</span></div>' +
      '<div class="hero-stats"><div><b>' + n0(sy.length) + '</b><span>Termine</span></div><div><b>' + (sy.length ? n0(ry / sy.length) : '–') + '</b><span>Ø Schuss</span></div><div><b>' + sinceTxt + '</b><span>Letzter Termin</span></div></div>' +
      '<button type="button" class="btn" data-act="newSes">' + I.plus + ' Termin eintragen</button></section>' +
      (ss.length ? chart : '<div class="welcome-mark" aria-hidden="true">' + I.target + '</div>') + '</div>' +
      '<div class="quick">' + [['maintPick', 'wrench', 'Wartung'], ['newGrp', 'target', 'Trefferbild'], ['newChr', 'gauge', 'Chrono'], ['analytics', 'chart', 'Auswertung']].map(([act, ic, name]) =>
        '<button type="button" data-act="' + act + '">' + I[ic] + '<span>' + name + '</span></button>').join('') + '</div>' +
      '<button type="button" class="search search-btn" data-act="search"><span>' + I.search + '</span><em>Schützenbuch durchsuchen</em><kbd>' + (IS_APPLE ? '⌘ K' : 'Strg K') + '</kbd></button>' +
      '<div class="home-columns"><div>';

    if ((IS_IOS || IS_ANDROID) && !STANDALONE && !UI.hideInstall) {
      const how = IS_IOS ? 'In Safari unten auf Teilen tippen, dann „Zum Home-Bildschirm“.' : window.__bip ? 'Ein Tipp genügt, Chrome legt das Symbol auf den Startbildschirm.' : 'In Chrome oben rechts auf ⋮ tippen, dann „App installieren“ oder „Zum Startbildschirm hinzufügen“.';
      h += '<div class="note plain" style="margin-top:16px"><span class="ico">' + I.phone + '</span><div style="flex:1"><b>Als App installieren</b>' + how + ' Danach startet das Schützenbuch wie jede andere App.' + (window.__bip ? '<div style="margin-top:10px"><button type="button" class="btn sm" data-act="installApp">Installieren</button></div>' : '') + '</div><button type="button" class="xbtn" data-act="hideInstall" aria-label="Hinweis ausblenden">' + I.x + '</button></div>';
    }
    if (fresh) {
      h += sec('Los geht’s') + '<div class="group">' +
        '<button type="button" class="row" data-act="newGun"><span class="ico acc">' + I.wrench + '</span><div class="main"><div class="t">Waffe anlegen</div><div class="s">Assistent mit Plattform, Optik und Wartung</div></div>' + I.chev + '</button>' +
        '<button type="button" class="row" data-act="newAmmo"><span class="ico acc">' + I.box + '</span><div class="main"><div class="t">Munition anlegen</div><div class="s">Mit Bestand und Preis für die Kosten pro Schuss</div></div>' + I.chev + '</button>' +
        '<button type="button" class="row" data-act="newSes"><span class="ico acc">' + I.timer + '</span><div class="main"><div class="t">Ersten Termin eintragen</div><div class="s">Datum, Disziplin, Waffe, Schuss</div></div>' + I.chev + '</button>' +
        '<button type="button" class="row" data-act="settings"><span class="ico">' + I.down + '</span><div class="main"><div class="t">Vorhandene Daten übernehmen</div><div class="s">Sync-Datei oder Backup der alten Version</div></div>' + I.chev + '</button>' +
        '</div>';
    }

    // Hinweise zu Wartung und Ausstattung
    if (guns.length) {
      const al = [];
      guns.forEach((g) => gunAlerts(g).forEach((x) => al.push(x)));
      al.sort((a, b) => b.v - a.v);
      h += sec('Wartung', al.length ? '<button type="button" class="link" data-act="allGuns">Alle Waffen</button>' : '');
      h += al.length
        ? '<div class="group">' + al.slice(0, 3).map(alertRow).join('') + '</div>' + (al.length > 3 ? note('Weitere ' + (al.length - 3) + ' Hinweise bei den Waffen.') : '')
        : '<div class="group"><div class="row"><span class="ico ok">' + I.check + '</span><div class="main"><div class="t">Alles im grünen Bereich</div><div class="s">Keine Wartung fällig</div></div></div></div>';
    }

    h += expHomeRow() + '</div><div>';
    if (fresh) h += sec('Entdecken') + '<div class="group">' +
      '<button type="button" class="row" data-act="goLib"><span class="ico acc">' + I.doc + '</span><div class="main"><div class="t">Trainingsbibliothek</div><div class="s">Pläne und Übungen ansehen</div></div>' + I.chev + '</button>' +
      '<button type="button" class="row" data-act="history"><span class="ico">' + I.clock + '</span><div class="main"><div class="t">Verlauf</div><div class="s">Alle Einträge in zeitlicher Reihenfolge</div></div>' + I.chev + '</button>' +
      '<button type="button" class="row" data-act="expenses"><span class="ico">' + I.euro + '</span><div class="main"><div class="t">Ausgaben</div><div class="s">Kosten erfassen und vergleichen</div></div>' + I.chev + '</button></div>';

    // Vorrat
    const low = live('ammo').filter((a) => +a.min > 0 && ammoStock(a) < +a.min).sort(byName);
    const lowC = RL() ? live('comp').filter((c) => +c.min > 0 && compStock(c) < +c.min).sort(byName) : [];
    if (low.length || lowC.length) {
      h += sec('Vorrat knapp') + '<div class="group">' + low.map((a) => '<button type="button" class="row" data-act="showAmmo:' + esc(a.id) + '"><span class="ico warn">' + I.box + '</span><div class="main"><div class="t">' + esc(a.name) + '</div><div class="s">Minimum ' + n0(a.min) + ' Stk</div></div><div class="end"><div class="v c-bad">' + n0(ammoStock(a)) + '</div><div class="vs">Stk</div></div>' + I.chev + '</button>').join('') +
        lowC.map((c) => { const u = compUnit(c); return '<button type="button" class="row" data-act="showComp:' + esc(c.id) + '"><span class="ico warn">' + I.stack + '</span><div class="main"><div class="t">' + esc(c.name) + '</div><div class="s">' + esc(c.cat) + ' · Minimum ' + fq(c.min, u) + ' ' + u + '</div></div><div class="end"><div class="v c-bad">' + fq(compStock(c), u) + '</div><div class="vs">' + u + '</div></div>' + I.chev + '</button>'; }).join('') + '</div>';
    }
    if (sorted.length) h += sec('Letzte Termine', '<button type="button" class="link" data-act="allSessions">Alle Termine</button>') + '<div class="group">' + sorted.slice(0, 3).map((s) => sesRow(s, true)).join('') + '</div>';
    h += '</div></div>';

    // Leistung: zuletzt trainierte Drills mit Bestzeit
    const pd3 = perfData().drills.slice(0, 2);
    if (pd3.length) h += sec('Leistung', '<button type="button" class="link" data-act="perfOpen">Alle Drills</button>') + '<div class="group">' + pd3.map(drillRow).join('') + '</div>';

    if (Array.from(M.values()).some((r) => r.t !== 'cfg')) {
      const ch = changesSinceExport();
      const lvl = !META.lastExport ? 'bad' : ch ? 'warn' : 'ok';
      /* Sicherung nur zeigen, wenn sie gebraucht wird: nie gesichert, viele Änderungen oder länger als eine Woche her. */
      const due = lvl === 'bad' || (lvl === 'warn' && (ch >= 10 || Date.now() - META.lastExport > 7 * 864e5));
      if (due) h += sec('Sicherung') + '<div class="group"><button type="button" class="row" data-act="settings"><span class="ico ' + lvl + '">' + I.up + '</span><div class="main"><div class="t">' + (META.lastExport ? 'Letzte Sicherung ' + relTime(META.lastExport) : 'Noch nicht gesichert') + '</div><div class="s">' + (ch ? plural(ch, 'Änderung', 'Änderungen') + ' seitdem' : 'Alles gesichert') + '</div></div>' + I.chev + '</button></div>';
    }
    return h + '</div>';
  };

  /* ---------- Training ---------- */
  VIEW.training = () => {
    let h = '<div class="band"><div class="wrap">' + segHTML('trainSeg', [['list', 'Termine'], ['perf', 'Leistung'], ['groups', 'Scheiben'], ['nw', 'Nachweis'], ['lib', 'Bibliothek']], 'fit s5') + '</div></div><div class="wrap">';
    h += UI.trainSeg === 'lib' ? libView() : UI.trainSeg === 'nw' ? nachweisView() : UI.trainSeg === 'groups' ? groupsView() : UI.trainSeg === 'perf' ? perfView() : trainList();
    return h + '</div>';
  };
  // Der Suchtext bleibt nur für die aktuelle Sitzung im Arbeitsspeicher.
  let trainQuery = '', trainYear = '';
  function filterTraining() {
    const field = $('[data-training-filter]');
    if (!field) return;
    const terms = optKey(trainQuery).split(' ').filter(Boolean);
    let count = 0;
    $$('.train-month').forEach((group) => {
      let n = 0, rounds = 0;
      $$('[data-act^="showSes:"]', group).forEach((row) => {
        const s = G(row.dataset.act.slice(8));
        if (!s) return;
        const key = trainQuery ? memo('trainQuery:' + s.id, () => {
          const names = sesGuns(s).map((x) => [(G(x.gid) || {}).name, (G(x.aid) || {}).name].join(' '));
          return optKey([s.place, s.disc, s.kind, s.notes, fd(s.date), ...names].join(' '));
        }) : '';
        const hide = !!((trainYear && !String(s.date || '').startsWith(trainYear + '-')) || !terms.every((t) => key.includes(t)));
        if (row.hidden !== hide) row.hidden = hide;
        if (!row.hidden) { n++; rounds += sesRounds(s); }
      });
      group.hidden = !n;
      $('.meta', group).textContent = n + ' · ' + n0(rounds) + ' Schuss';
      count += n;
    });
    $('[data-no-matches]').hidden = count > 0;
    $('[data-filter-clear]').hidden = !trainQuery && !trainYear && !UI.trainGun;
  }
  $('#view').addEventListener('input', (ev) => {
    if (ev.target.matches('[data-training-filter]')) trainQuery = ev.target.value;
    else if (ev.target.matches('[data-training-year]')) trainYear = ev.target.value;
    else return;
    filterTraining();
  });
  function trainList() {
    const guns = live('gun').sort(byName);
    if (UI.trainGun && !G(UI.trainGun)) UI.trainGun = '';
    let ss = live('ses').sort(bySesDesc);
    let h = '';
    if (ss.length) {
      const years = [...new Set(ss.filter((s) => validDate(s.date)).map((s) => s.date.slice(0, 4)))];
      if (!years.includes(trainYear)) trainYear = '';
      h += '<div class="training-filters"><div class="search"><span>' + I.search + '</span><input type="search" data-training-filter value="' + esc(trainQuery) + '" placeholder="Termine suchen" aria-label="Termine durchsuchen" autocomplete="off"></div>' +
        '<select data-training-year aria-label="Trainingsjahr">' + optsHTML([['', 'Alle Jahre'], ...years.map((y) => [y, y])], trainYear) + '</select></div>' +
        '<button type="button" class="link" data-filter-clear data-act="clearTraining" hidden>Filter zurücksetzen</button>';
    }
    if ((guns.length > 1 || UI.trainGun) && ss.length) {
      h += '<div class="hscroll" style="margin-top:14px">' + [['', 'Alle Waffen']].concat(guns.map((g) => [g.id, g.name])).map((x) => '<button type="button" class="fchip" aria-pressed="' + (UI.trainGun === x[0]) + '" data-act="trainGun:' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
    }
    if (UI.trainGun) ss = ss.filter((s) => sesGuns(s).some((x) => x.gid === UI.trainGun));
    if (!ss.length && UI.trainGun && h) return h + '<p data-no-matches role="status">Keine Termine mit dieser Waffe.</p>';
    if (!ss.length) {
      return h + '<div style="margin-top:16px">' + emptyHTML(I.timer, UI.trainGun ? 'Keine Termine mit dieser Waffe' : 'Noch keine Termine', 'Trag jeden Standbesuch ein. Schusszähler, Wartung und Munitionsbestand rechnen dann automatisch mit.', '<button type="button" class="btn" data-act="newSes">' + I.plus + ' Termin eintragen</button>') + '</div>';
    }
    const groups = [];
    ss.forEach((s) => {
      const k = validDate(s.date) ? s.date.slice(0, 7) : 'ohne';
      let g = groups[groups.length - 1];
      if (!g || g.k !== k) { g = { k, list: [] }; groups.push(g); }
      g.list.push(s);
    });
    groups.forEach((g) => {
      const label = g.k === 'ohne' ? 'Ohne Datum' : MONL[+g.k.slice(5, 7) - 1] + ' ' + g.k.slice(0, 4);
      h += '<div class="train-month">' + sec(label, '<span class="meta">' + g.list.length + ' · ' + n0(sum(g.list, sesRounds)) + ' Schuss</span>') + '<div class="group">' + g.list.map((s) => sesRow(s, false)).join('') + '</div></div>';
    });
    return h + '<p data-no-matches hidden role="status">Keine passenden Termine gefunden.</p>';
  }
  function grpRow(g) {
    const st = grpStats(g);
    const gun = G(g.gid), a = G(g.aid), l = G(g.lid);
    const ph = photosOf(g.id)[0];
    return '<button type="button" class="row" data-act="showGrp:' + esc(g.id) + '">' + (ph ? thumbImg(ph, 'class="row-img" alt=""') : '<span class="ico acc">' + I.target + '</span>') +
      '<div class="main"><div class="t">' + nd(g.size, 1) + ' mm auf ' + nd(g.dist, 0) + ' m</div><div class="s">' + esc([dayMon(g.date), gun ? gun.name : '', a ? a.name : l ? loadName(l) : ''].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="end"><div class="v">' + (st ? nfx(st.moa, 2) : '–') + '</div><div class="vs">MOA</div></div>' + I.chev + '</button>';
  }
  function groupsView() {
    const gs = live('grp').sort(byDateDesc);
    const tg = tgtSectionHTML();
    if (!gs.length) return tg + sec('Streukreis') + '<div class="card c-sec" style="font-size:15px">Für Präzision: Entfernung und Streukreis eintragen. Die App rechnet MOA und mrad aus und vergleicht Munition und Ladungen.</div><div class="btns one"><button type="button" class="btn tint" data-act="newGrp">' + I.target + ' Streukreis eintragen</button></div>';
    let h = tg;
    const best = new Map();
    gs.forEach((g) => { const st = grpStats(g); if (!st) return; const key = g.aid || g.lid || ''; if (!key) return; const e = best.get(key) || { n: 0, s: 0, key }; e.n++; e.s += st.moa; best.set(key, e); });
    if (best.size > 1) {
      const rows = Array.from(best.values()).map((e) => ({ name: G(e.key) ? (G(e.key).t === 'load' ? loadName(G(e.key)) : G(e.key).name) : 'Gelöscht', avg: e.s / e.n, n: e.n })).sort((a, b) => a.avg - b.avg);
      h += sec('Präzision je Munition') + '<div class="group">' + rows.map((r, i) => '<div class="row"><span class="ico ' + (i === 0 ? 'ok' : '') + '">' + I.target + '</span><div class="main"><div class="t">' + esc(r.name) + '</div><div class="s">' + plural(r.n, 'Trefferbild', 'Trefferbilder') + '</div></div><div class="end"><div class="v">' + nfx(r.avg, 2) + '</div><div class="vs">Ø MOA</div></div></div>').join('') + '</div>';
    }
    h += sec('Streukreis', '<button type="button" class="link" data-act="newGrp">Eintragen</button>') + '<div class="group">' + gs.map(grpRow).join('') + '</div>';
    return h;
  }

  /* ---------- Waffen ---------- */
  VIEW.waffen = () => {
    let h = '<div class="band"><div class="wrap">' + segHTML('waffenSeg', [['guns', 'Waffen'], ['kits', 'Ausstattung']]) + '</div></div><div class="wrap">';
    h += UI.waffenSeg === 'kits' ? kitsView() : gunsView();
    return h + '</div>';
  };
  function gunsView() {
    const gs = live('gun').sort(byName);
    if (!gs.length) {
      return '<div style="margin-top:16px">' + emptyHTML(I.wrench, 'Noch keine Waffe', 'Der Assistent fragt Plattform, Angaben, Optik und Pflege ab und legt passende Wartungsintervalle an.', '<button type="button" class="btn" data-act="newGun">' + I.plus + ' Waffe anlegen</button><button type="button" class="btn tint" data-act="quickAR">Schmeisser AR15-9</button>') + '</div>';
    }
    let h = '<div style="height:16px"></div>';
    gs.forEach((g) => {
      const gr = gunRounds(g);
      const ps = partsOf(g).map((p) => ({ p, st: partState(p, gr, gunFrom(g)) })).sort((a, b) => b.st.v - a.st.v);
      const al = gunAlerts(g);
      const bad = al.filter((x) => x.lvl === 'bad').length, warn = al.filter((x) => x.lvl === 'warn').length;
      const chip = bad ? '<span class="chip bad">' + bad + ' fällig</span>' : warn ? '<span class="chip warn">' + warn + ' bald fällig</span>' : ps.length ? '<span class="chip ok">Wartung in Ordnung</span>' : '<span class="chip">Keine Wartungsteile</span>';
      const kits = gunKits(g.id).filter((k) => k.cat !== 'Magazin');
      const ph = photosOf(g.id)[0];
      h += '<button type="button" class="gcard" data-act="showGun:' + esc(g.id) + '"><div class="gc-top">' + (ph ? thumbImg(ph, 'class="gc-img" alt=""') : '') + '<div style="min-width:0;flex:1"><div class="gc-n">' + esc(g.name) + '</div><div class="gc-m">' + esc([g.kind, g.cal].filter(Boolean).join(' · ')) + '</div></div><div class="gc-r"><b>' + n0(gr) + '</b><span>Schuss</span></div></div>' +
        /* Nur der dringendste Wartungspunkt mit Balken, der Rest steht in der Detailansicht. */
        (ps.length ? '<div class="gc-parts">' + ps.slice(0, 1).map((x) => '<div class="gc-p"><span>' + esc(x.p.name) + '</span><span>' + esc(String(x.st.rest).replace(' oder noch ', ' · ')) + '</span>' + progHTML(x.st.v, x.st.lvl) + '</div>').join('') + '</div>' : '') +
        '<div class="gc-foot">' + chip + (ps.length > 1 ? '<span class="gc-more">+' + (ps.length - 1) + ' weitere Punkte</span>' : '') + (kits.length ? '<span class="gc-more">' + kits.map((k) => I[KIT_ICON[k.cat]]).join('') + '</span>' : '') + '</div></button>';
    });
    h += note('Vorbelegte Wartungsintervalle sind Startwerte. Bitte mit den Angaben des Herstellers abgleichen.');
    return h;
  }
  function kitRow(k) {
    const g = kitGun(k);
    const b = batState(k), z = zeroState(k), m = magState(k);
    let chip = '';
    if (z && !z.ok) chip = '<span class="chip warn">Einschießen</span>';
    else if (b && b.lvl !== 'ok') chip = '<span class="chip ' + b.lvl + '">Batterie</span>';
    else if (m && m.lvl !== 'ok') chip = '<span class="chip ' + m.lvl + '">Federn</span>';
    const where = g ? g.name : kitGunId(k) ? 'Waffe gelöscht' : 'Teilekiste';
    return '<button type="button" class="row" data-act="showKit:' + esc(k.id) + '"><span class="ico">' + I[KIT_ICON[k.cat] || 'wrench'] + '</span><div class="main"><div class="t">' + esc(k.name) + '</div><div class="s">' + esc([k.cat === 'Magazin' && +k.qty ? k.qty + '× ' + k.cat : k.cat, where, n0(kitRounds(k)) + ' Schuss'].join(' · ')) + '</div></div>' + chip + I.chev + '</button>';
  }
  function kitsView() {
    const all = live('kit');
    if (!all.length) return '<div style="margin-top:16px">' + emptyHTML(I.scope, 'Noch keine Ausstattung', 'Optiken, Lampen, Baugruppen wie Lauf oder Verschluss und Magazine bekommen einen eigenen Schusszähler. Abgebaute Teile landen in der Teilekiste und behalten ihre Geschichte.', '<button type="button" class="btn" data-act="newKit">' + I.plus + ' Ausstattung anlegen</button>') + '</div>';
    let h = '';
    const bin = binKits();
    h += sec('Teilekiste', '<span class="meta">' + bin.length + '</span>') + (bin.length ? '<div class="group">' + bin.map(kitRow).join('') + '</div>' : '<div class="card c-sec" style="font-size:15px">Leer. Abgebaute Optiken und Teile landen hier mit ihrem Schusszähler.</div>');
    live('gun').sort(byName).forEach((g) => {
      const ks = gunKits(g.id);
      if (ks.length) h += sec(g.name) + '<div class="group">' + ks.map(kitRow).join('') + '</div>';
    });
    return h;
  }

  /* ---------- Lager ---------- */
  VIEW.lager = () => {
    /* Ohne Wiederladen: statt Komponenten die Chrono-Messungen (Power Factor der Fabrikmunition) */
    let h = '<div class="band"><div class="wrap">' + segHTML('lagerSeg', RL() ? [['ammo', 'Munition'], ['comp', 'Komponenten']] : [['ammo', 'Munition'], ['chrono', 'Chrono']]) + '</div></div><div class="wrap">';
    h += UI.lagerSeg === 'comp' ? compView() : UI.lagerSeg === 'chrono' ? chronoView() : ammoView();
    return h + '</div>';
  };
  function ammoView() {
    const as = live('ammo').sort(byName);
    if (!as.length) return '<div style="margin-top:16px">' + emptyHTML(I.box, 'Noch keine Munition', 'Leg deine Sorten mit Bestand und Preis an. Was du bei Terminen verschießt, wird automatisch abgezogen.', '<button type="button" class="btn" data-act="newAmmo">' + I.plus + ' Munition anlegen</button>') + '</div>';
    const byCal = new Map();
    as.forEach((a) => { const k = String(a.cal || '').trim() || 'Ohne Kaliber'; byCal.set(k, (byCal.get(k) || 0) + ammoStock(a)); });
    let h = sec('Bestand nach Kaliber') + '<div class="tiles t2">' + Array.from(byCal).map((x) => '<div class="tile' + (x[1] < 0 ? ' bad' : '') + '"><b>' + n0(x[1]) + '</b><span>' + esc(x[0]) + '</span></div>').join('') + '</div>';
    h += sec('Sorten') + '<div class="group">' + as.map((a) => {
      const st = ammoStock(a), low = +a.min > 0 && st < +a.min, uc = unitCost(a);
      return '<button type="button" class="row" data-act="showAmmo:' + esc(a.id) + '"><div class="main"><div class="t">' + esc(a.name) + '</div><div class="s">' + esc([a.cal, a.kind, uc != null ? eur(uc) + '/Schuss' : ''].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v' + (low || st < 0 ? ' c-bad' : '') + '">' + n0(st) + '</div><div class="vs">' + (low ? 'unter Minimum' : 'Stk') + '</div></div>' + I.chev + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function compView() {
    const cs = live('comp');
    if (!cs.length) return '<div style="margin-top:16px">' + emptyHTML(I.stack, 'Noch keine Komponenten', 'Pulver, Geschosse, Zündhütchen und Hülsen mit Preisen. Beim Laden einer Charge werden sie abgebucht.', '<button type="button" class="btn" data-act="newComp">' + I.plus + ' Komponente anlegen</button>') + '</div>';
    let h = '';
    ['Pulver', 'Geschoss', 'Zündhütchen', 'Hülse'].forEach((cat) => {
      const list = cs.filter((c) => c.cat === cat).sort(byName);
      if (!list.length) return;
      h += sec(cat === 'Geschoss' ? 'Geschosse' : cat === 'Hülse' ? 'Hülsen' : cat) + '<div class="group">' + list.map((c) => {
        const st = compStock(c), u = compUnit(c), uc = unitCost(c);
        const low = +c.min > 0 && st < +c.min;
        return '<button type="button" class="row" data-act="showComp:' + esc(c.id) + '"><div class="main"><div class="t">' + esc(c.name) + '</div><div class="s">' + (uc != null ? eur(uc) + ' pro ' + (u === 'g' ? 'Gramm' : 'Stück') : 'kein Preis hinterlegt') + '</div></div><div class="end"><div class="v' + (st < 0 || low ? ' c-bad' : '') + '">' + fq(st, u) + '</div><div class="vs">' + (low ? 'unter Minimum' : u) + '</div></div>' + I.chev + '</button>';
      }).join('') + '</div>';
    });
    return h;
  }

  /* ---------- Wiederladen ---------- */
  VIEW.laden = () => {
    let h = '<div class="band"><div class="wrap">' + segHTML('ladenSeg', [['loads', 'Ladungen'], ['calc', 'Rechner'], ['chrono', 'Chrono'], ['brass', 'Hülsen']], 'fit') + '</div></div><div class="wrap">';
    if (UI.ladenSeg === 'chrono') h += chronoView();
    else if (UI.ladenSeg === 'brass') h += brassView();
    else if (UI.ladenSeg === 'calc') h += calcView();
    else h += loadsView();
    return h + '</div>';
  };
  /* Sicherheitshinweis: Kernsatz immer sichtbar, Erklärung zum Aufklappen. */
  const safeNote = (t, d) => '<details class="note safe" style="margin-top:16px"><summary><span class="ico">' + I.warn + '</span><b>' + t + '</b>' + svgI('<path d="M6 9l6 6 6-6"/>') + '</summary><p>' + d + '</p></details>';
  const SAFETY = safeNote('Nur nach Herstellerdaten laden, mit der Startladung beginnen', 'Werte ausschließlich aus aktuellen Ladetabellen der Hersteller übernehmen und die Maximalladung nie überschreiten. Der Rechner zeigt Tendenzen, er liefert keine Ladeangaben.');
  function loadsView() {
    const ls = live('load').sort((a, b) => loadName(a).localeCompare(loadName(b), 'de'));
    let h = SAFETY;
    if (!ls.length) return h + '<div style="margin-top:12px">' + emptyHTML(I.bullet, 'Noch keine Ladungen', 'Dokumentiere jede Ladung mit Quelle. Daraus lädst du Chargen, die direkt ins Munitionslager wandern.', '<button type="button" class="btn" data-act="newLoad">' + I.plus + ' Ladung anlegen</button>') + '</div>';
    h += sec('Ladungen') + '<div class="group">' + ls.map((l) => {
      const cls = l.status === 'Freigegeben' ? 'ok' : l.status === 'Verworfen' ? '' : 'warn';
      return '<button type="button" class="row" data-act="showLoad:' + esc(l.id) + '"><div class="main"><div class="t">' + esc(l.cal) + ' · ' + esc(l.bullet) + '</div><div class="s">' + esc([l.gr ? nd(l.gr, 1) + ' gr' : '', [l.powder, l.charge ? nd(l.charge, 2) + ' gr' : ''].filter(Boolean).join(' '), l.oal ? 'OAL ' + nd(l.oal, 2) + ' mm' : ''].filter(Boolean).join(' · ')) + '</div></div><span class="chip ' + cls + '">' + esc(l.status || 'Test') + '</span>' + I.chev + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function chrName(c) { const a = G(c.aid), l = G(c.lid); return a ? a.name : l ? loadName(l) : 'Ohne Zuordnung'; }
  function chronoView() {
    const cs = live('chr').sort(byDateDesc);
    if (!cs.length) return '<div style="margin-top:16px">' + emptyHTML(I.gauge, 'Noch keine Messungen', 'Trag die Geschwindigkeiten einer Serie ein. Die App zeigt v0, Standardabweichung, Extreme Spread und Power Factor.', '<button type="button" class="btn" data-act="newChr">' + I.plus + ' Messung eintragen</button>') + '</div>';
    return sec('Messungen') + '<div class="group">' + cs.map((c) => {
      const s = chrStats(c);
      const fps = c.unit === 'fps';
      return '<button type="button" class="row" data-act="showChr:' + esc(c.id) + '"><div class="dbox"><b>' + (validDate(c.date) ? pd(c.date).getDate() : '?') + '</b><span>' + (validDate(c.date) ? MON[pd(c.date).getMonth()] : '') + '</span></div><div class="main"><div class="t">' + esc(chrName(c)) + '</div><div class="s">' + esc([G(c.gid) ? G(c.gid).name : '', s.n ? s.n + ' Schuss · SD ' + nfx(fps ? s.sdF : s.sd, 1) : 'keine Werte'].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v">' + (s.n ? n0(fps ? s.fps : s.mean) : '–') + '</div><div class="vs">' + (fps ? 'fps' : 'm/s') + (s.pf ? ' · PF ' + nfx(s.pf, 1) : '') + '</div></div>' + I.chev + '</button>';
    }).join('') + '</div>';
  }
  function brassView() {
    const bs = live('brass').sort(byName);
    if (!bs.length) return '<div style="margin-top:16px">' + emptyHTML(I.stack, 'Noch keine Hülsen-Chargen', 'Verfolge, wie oft eine Charge geladen wurde. Beim Laden zählt die App automatisch hoch.', '<button type="button" class="btn" data-act="newBrass">' + I.plus + ' Charge anlegen</button>') + '</div>';
    return sec('Hülsen-Chargen') + '<div class="group">' + bs.map((b) => {
      const loads = +b.loads || 0, max = +b.max || 0;
      const lvl = max ? (loads >= max ? 'bad' : loads >= max * 0.8 ? 'warn' : 'ok') : '';
      return '<button type="button" class="row" data-act="editBrass:' + esc(b.id) + '"><div class="main"><div class="t">' + esc(b.name) + '</div><div class="s">' + esc([b.cal, b.count ? n0(b.count) + ' Stück' : '', max ? 'Grenze ' + max + '×' : ''].filter(Boolean).join(' · ')) + '</div>' + (max ? '<div style="margin-top:8px">' + progHTML(loads / max, lvl) + '</div>' : '') + '</div><div class="end"><div class="v' + (lvl === 'bad' ? ' c-bad' : '') + '">' + loads + '×</div><div class="vs">' + (lvl === 'bad' ? 'aussortieren' : 'geladen') + '</div></div>' + I.chev + '</button>';
    }).join('') + '</div>';
  }

  /* ================= Termine ================= */
  function dueList() {
    const out = [];
    live('gun').forEach((g) => gunAlerts(g).forEach((x) => { if (x.lvl === 'bad') out.push({ x, key: x.kind + '/' + (x.p ? x.p.id : x.k.id) }); }));
    return out;
  }
  const dueSet = () => new Set(dueList().map((d) => d.key));

  function sesForm(s, preset) {
    const isNew = !s;
    const last = live('ses').sort(bySesDesc)[0];
    const guns = live('gun');
    const base = s ? clone(s) : { date: today(), kind: 'Training', disc: last ? last.disc || '' : '', place: last ? last.place || '' : '' };
    let rows = s ? sesGuns(s).map((x) => ({ gid: x.gid || '', aid: x.aid || '', rounds: x.rounds, mid: x.mid || '', mal: clone(malOf(x)) })) : [];
    if (isNew) {
      const lg = last ? sesGuns(last).filter((x) => G(x.gid)) : [];
      if (lg.length) rows = lg.map((x) => ({ gid: x.gid, aid: G(x.aid) ? x.aid : lastAmmoFor(x.gid), rounds: null, mid: G(x.mid) ? x.mid : '', mal: {} }));
      else if (guns.length) { const g = guns.sort(byName)[0]; rows = [{ gid: g.id, aid: lastAmmoFor(g.id), rounds: null, mid: '', mal: {} }]; }
    }
    if (!rows.length) rows = [{ gid: '', aid: '', rounds: null, mid: '', mal: {} }];
    /* Aus der Trainingsbibliothek: Ablauf als Notiz, geplante Schusszahl als Vorschlag */
    if (isNew && preset) { if (preset.notes) base.notes = preset.notes; if (preset.rounds && rows[0]) rows[0].rounds = preset.rounds; }
    const rowHTML = (r) => {
      const mal = r.mal || {};
      const mc = sum(MAL, (m) => +mal[m[0]] || 0);
      const mo = magOpts(r.gid);
      return '<div class="gunrow" data-row><div class="gunrow-h"><span>Waffe</span><button type="button" data-rmrow>Entfernen</button></div>' +
        '<div class="fld"><label>Waffe</label><div class="ctl"><select data-rg aria-label="Waffe">' + optsHTML(gunOpts(), r.gid, '– gelöschte Waffe –') + '</select></div></div>' +
        '<div class="fld"><label>Munition</label><div class="ctl"><select data-ra aria-label="Munition">' + optsHTML(ammoOpts(), r.aid, '– gelöschte Munition –') + '</select></div></div>' +
        '<div class="fld" data-magfld' + (mo.length > 1 ? '' : ' hidden') + '><label>Magazine</label><div class="ctl"><select data-rm aria-label="Magazine">' + optsHTML(mo, r.mid, '– gelöschtes Set –') + '</select></div></div>' +
        '<div class="fld"><label>Schuss</label><div class="ctl"><input data-rr type="text" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="Schuss" value="' + esc(r.rounds == null ? '' : r.rounds) + '"></div>' +
        '<div class="chips">' + [10, 25, 50, 100].map((n) => '<button type="button" class="chip-btn" data-addr="' + n + '">+' + n + '</button>').join('') + '<button type="button" class="chip-btn" data-addr="0">Leeren</button></div><p class="stockhint" data-sh></p></div>' +
        '<details class="mal"' + (mc ? ' open' : '') + '><summary>Störungen <b data-malsum>' + (mc ? mc : 'keine') + '</b></summary><div class="mal-list">' +
        MAL.map((m) => '<div class="mal-r"><span>' + esc(m[1]) + '</span><button type="button" class="cnt" data-malm="' + m[0] + '" aria-label="' + esc(m[1]) + ' weniger">' + I.minus + '</button><b data-malv="' + m[0] + '">' + (+mal[m[0]] || 0) + '</b><button type="button" class="cnt" data-malp="' + m[0] + '" aria-label="' + esc(m[1]) + ' mehr">' + I.plus + '</button></div>').join('') +
        '</div></details></div>';
    };
    openForm({
      title: isNew ? 'Neuer Termin' : 'Termin bearbeiten',
      sections: [
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'kind', l: 'Art', type: 'seg', opts: ['Training', 'Match', 'Vereinsabend'] }] },
        { fields: [{ k: 'disc', l: 'Disziplin', type: 'select', opts: discOpts() }, { k: 'place', l: 'Ort / Stand', ph: 'z. B. Vereinsstand', chips: recentPlaces(4) }] },
        { h: 'Waffen und Munition', html: '<div data-rows>' + rows.map(rowHTML).join('') + '</div><button type="button" class="add-row" data-addrow>' + I.plus + ' Weitere Waffe</button>', foot: 'Die gewählte Munition wird automatisch vom Lagerbestand abgezogen. Störungen zählen in die Zuverlässigkeit der Waffe.' },
        { h: 'Notizen', fields: [{ k: 'score', l: 'Ergebnis / Platzierung', ph: 'optional' }, { k: 'fee', l: 'Kosten', type: 'num', min: 0, unit: '€', chips: Array.from(new Set(live('ses').filter((x) => +x.fee > 0).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((x) => fmtIn(+x.fee)))).slice(0, 3), hint: 'Standgebühr oder Startgeld, zählt in die Ausgaben.' }, { k: 'notes', l: 'Notizen', type: 'textarea', ph: 'Was lief gut, was willst du üben?' }] }
      ],
      values: base,
      onDelete: isNew ? null : () => removeRec(s.id, 'Termin gelöscht'),
      deleteLabel: 'Termin löschen',
      mount(root, e) {
        const box = root.querySelector('[data-rows]');
        const renum = () => {
          const all = $$('[data-row]', box);
          all.forEach((r, i) => { r.querySelector('.gunrow-h span').textContent = 'Waffe ' + (i + 1); r.querySelector('[data-rmrow]').hidden = all.length < 2; });
        };
        const setMags = (row, gid, keep) => {
          const mo = magOpts(gid);
          const sel = row.querySelector('[data-rm]');
          sel.innerHTML = optsHTML(mo, keep || (mo.length === 2 ? mo[1][0] : ''), '– gelöschtes Set –');
          row.querySelector('[data-magfld]').hidden = mo.length < 2;
        };
        /* Bestand je Munitionssorte live anzeigen. Beim Bearbeiten zählt der bisherige Verbrauch dieses Termins zurück. */
        const own = {};
        if (!isNew) sesGuns(s).forEach((x) => { if (x.aid) own[x.aid] = (own[x.aid] || 0) + (+x.rounds || 0); });
        const stockHints = () => {
          const want = {};
          const rs = $$('[data-row]', box);
          rs.forEach((r) => { const a = r.querySelector('[data-ra]').value, n = parseNum(r.querySelector('[data-rr]').value, true); if (a && typeof n === 'number' && n > 0) want[a] = (want[a] || 0) + n; });
          rs.forEach((r) => {
            const el = r.querySelector('[data-sh]'), a = G(r.querySelector('[data-ra]').value);
            if (!a) { el.textContent = ''; el.className = 'stockhint'; return; }
            const st = ammoStock(a) + (own[a.id] || 0), w = want[a.id] || 0, rest = st - w;
            el.className = 'stockhint' + (w && rest < 0 ? ' warn' : '');
            el.textContent = 'Im Lager ' + n0(st) + (w ? (rest < 0 ? ' · ' + n0(-rest) + ' mehr als vorhanden, Bestand wird negativ' : ' · danach ' + n0(rest)) : '');
          });
        };
        renum();
        stockHints();
        root.addEventListener('input', (ev) => { if (ev.target.closest('[data-rr]')) stockHints(); });
        root.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-addrow],[data-rmrow],[data-addr],[data-malm],[data-malp]')) e.dirty = true;
          if (ev.target.closest('[data-addrow]')) { box.insertAdjacentHTML('beforeend', rowHTML({ gid: '', aid: '', rounds: null, mid: '', mal: {} })); renum(); return; }
          const rm = ev.target.closest('[data-rmrow]');
          if (rm) { rm.closest('[data-row]').remove(); renum(); stockHints(); return; }
          const ch = ev.target.closest('[data-addr]');
          if (ch) {
            const inp = ch.closest('.fld').querySelector('[data-rr]');
            const add = +ch.dataset.addr;
            const cur = parseNum(inp.value, true);
            inp.value = add === 0 ? '' : String((typeof cur === 'number' && !Number.isNaN(cur) ? cur : 0) + add);
            ch.closest('.fld').classList.remove('invalid');
            stockHints();
            return;
          }
          const mb = ev.target.closest('[data-malm],[data-malp]');
          if (mb) {
            const k = mb.dataset.malm || mb.dataset.malp;
            const row = mb.closest('[data-row]');
            const v = row.querySelector('[data-malv="' + k + '"]');
            v.textContent = String(Math.max(0, (+v.textContent || 0) + (mb.dataset.malp ? 1 : -1)));
            const tot = sum($$('[data-malv]', row), (x) => +x.textContent || 0);
            row.querySelector('[data-malsum]').textContent = tot ? String(tot) : 'keine';
          }
        });
        root.addEventListener('change', (ev) => {
          if (ev.target.closest('[data-ra]')) { stockHints(); return; }
          const sg = ev.target.closest('[data-rg]');
          if (!sg) return;
          const row = sg.closest('[data-row]');
          const sa = row.querySelector('[data-ra]');
          if (!sa.value && sg.value) { const a = lastAmmoFor(sg.value); if (a) sa.value = a; }
          setMags(row, sg.value, '');
          stockHints();
        });
      },
      onSave(v, root) {
        const out = [];
        let bad = null;
        $$('[data-row]', root).forEach((r) => {
          const gid = r.querySelector('[data-rg]').value;
          const aid = r.querySelector('[data-ra]').value;
          let mid = r.querySelector('[data-rm]').value;
          const rv = parseNum(r.querySelector('[data-rr]').value, true);
          if (Number.isNaN(rv) || (typeof rv === 'number' && rv < 0)) { if (!bad) bad = r; return; }
          const mal = {};
          $$('[data-malv]', r).forEach((x) => { const n = +x.textContent || 0; if (n > 0) mal[x.dataset.malv] = n; });
          if (!mid && gid) { const mo = magOpts(gid); if (mo.length === 2) mid = mo[1][0]; }
          if (gid || aid || rv) out.push({ gid, aid, rounds: rv || 0, mid, mal });
        });
        if (bad) {
          const field = $('[data-rr]', bad);
          field.closest('.fld').classList.add('invalid');
          field.setAttribute('aria-invalid', 'true');
          field.focus();
          toast('Gib eine ganze Schusszahl ab 0 ein.');
          return false;
        }
        const rec = Object.assign(isNew ? { t: 'ses', runs: [] } : clone(s), { date: v.date, kind: v.kind || 'Training', disc: v.disc, place: v.place, score: v.score, fee: v.fee || null, notes: v.notes, guns: out });
        if (isNew && preset && preset.plan) rec.plan = preset.plan;
        const before = isNew ? dueSet() : null;
        return save(rec).then(() => {
          if (!isNew) { toast('Termin aktualisiert'); return; }
          MEMO.clear();
          const now = dueList().filter((d) => !before.has(d.key));
          if (now.length) toast('Gespeichert · Jetzt fällig: ' + now.map((d) => d.x.title + ' (' + d.x.g.name + ')').join(', '), 'Ansehen', () => showGun(now[0].x.g.id));
          else toast('Termin gespeichert');
        });
      }
    });
  }

  function showSes(id) {
    openSheet({
      title: 'Termin', live: true,
      right: { label: 'Bearbeiten', fn: () => { const s = G(id); if (s) sesForm(s); } },
      render: (e) => {
        const s = G(id);
        if (!s) { gone(e); return ''; }
        const runs = runsOf(s);
        const d = pd(s.date);
        const cost = sesCost(s);
        let h = '<div class="sheet-title"><h3>' + esc(s.disc || s.kind || 'Termin') + '</h3><p>' + (validDate(s.date) ? WDL[d.getDay()] + ', ' + fd(s.date) : 'Ohne Datum') + (s.disc && s.disc !== (s.kind || 'Training') ? ' · ' + esc(s.kind || 'Training') : '') + '</p></div>';
        h += '<div class="tiles"><div class="tile"><b>' + n0(sesRounds(s)) + '</b><span>Schuss</span></div><div class="tile"><b>' + (cost != null ? eur(cost) : '–') + '</b><span>Munitionskosten</span></div><div class="tile"><b>' + runs.length + '</b><span>Timer-Läufe</span></div></div>';
        const kv = [['Ort', s.place], ['Ergebnis', s.score], ['Kosten', +s.fee > 0 ? eur(+s.fee) + (s.kind === 'Match' ? ' Startgeld' : ' Standgebühr') : '']].filter((x) => x[1]);
        if (kv.length) h += '<div class="group" style="margin-top:12px">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        const gl = sesGuns(s);
        if (gl.length) {
          h += sec('Waffen und Munition') + '<div class="group">' + gl.map((x) => {
            const g = G(x.gid), a = G(x.aid), m = G(x.mid);
            const mc = malCount(x);
            const malTxt = mc ? MAL.filter((t) => +malOf(x)[t[0]]).map((t) => malOf(x)[t[0]] + '× ' + t[1]).join(', ') : '';
            return '<div class="row"><div class="main"><div class="t">' + esc(g ? g.name : x.gid ? 'Gelöschte Waffe' : 'Ohne Waffe') + '</div><div class="s wrap-t">' + esc([a ? a.name : x.aid ? 'Gelöschte Munition' : 'Keine Munition gewählt', m ? 'Magazin-Set: ' + m.name : ''].filter(Boolean).join(' · ')) + '</div>' + (mc ? '<div class="s wrap-t c-warn">' + esc(malTxt) + '</div>' : '') + '</div><div class="end"><div class="v">' + n0(x.rounds) + '</div><div class="vs">Schuss</div></div></div>';
          }).join('') + '</div>';
        }
        const pl = s.plan ? tlPlan(s.plan) : null;
        if (pl) h += sec('Trainingsplan') + '<div class="group">' + tlPlanRow(pl) + '</div>';
        if (s.notes) h += sec('Notizen') + '<div class="card" style="white-space:pre-wrap;font-size:16px">' + esc(s.notes) + '</div>';
        const gs = live('grp').filter((g) => g.sid === id).sort(byDateDesc);
        const tg = live('tgt').filter((t) => t.sid === id).sort(byDateDesc);
        h += sec('Trefferbilder', gs.length + tg.length ? '<span class="meta">' + (gs.length + tg.length) + '</span>' : '');
        h += gs.length ? '<div class="group">' + gs.map(grpRow).join('') + '</div>' : '';
        if (tg.length) h += '<div class="group" style="margin-top:' + (gs.length ? 10 : 0) + 'px">' + tg.map(tgtRow).join('') + '</div>';
        h += '<div class="btns"><button type="button" class="btn tint" data-act="tgtNewFor:' + esc(id) + '">' + I.camera + ' Scheibe auswerten</button><button type="button" class="btn tint" data-act="newGrpFor:' + esc(id) + '">' + I.target + ' Streukreis</button></div>';
        h += sec('Timer', runs.length ? '<span class="meta">' + plural(runs.length, 'Lauf', 'Läufe') + '</span>' : '');
        h += runs.length ? '<div class="runs">' + runs.map((r, i) => runHTML(r, i, id)).join('') + '</div>' : '<div class="card c-sec" style="font-size:15px">Noch keine Zeiten. Lade den CSV-Export aus der Drills-App oder tippe die Zeiten ein.</div>';
        h += '<div class="btns"><button type="button" class="btn tint" data-act="timerImport:' + esc(id) + '">' + I.doc + ' Timer-Export</button><button type="button" class="btn tint" data-act="manRun:' + esc(id) + '">' + I.timer + ' Eintippen</button></div>';
        return h;
      }
    });
  }
  function runHTML(r, i, sid) {
    const sp = (Array.isArray(r.splits) ? r.splits : []).map(Number).filter((x) => isFinite(x));
    const best = sp.length ? Math.min.apply(null, sp) : null;
    const avg = sp.length ? sum(sp, (x) => x) / sp.length : null;
    const f2 = (v) => (v == null || v === '' || !isFinite(+v) ? '–' : nfx(+v, 2));
    let bestMarked = false;
    const nm = r.name || 'Lauf ' + (i + 1), ses = G(sid), named = runNamed(r), gid = ses ? runGun(ses, r) : '', P = perfData();
    const d = named ? P.byId.get(drillKey(r.name) + '|' + gid) : null, tt = runTime(r), info = [];
    if (d && d.n >= 2 && tt != null) info.push(P.pbRun.has(sid + ':' + i) ? '<span class="chip ok">Bestzeit</span>' : '<span>+' + nfx(tt - d.best.t, 2) + ' s zur Bestzeit</span>');
    if (ses && sesGunIds(ses).length > 1) info.push('<span>' + esc(drillGunName(gid)) + '</span>');
    if (!named) info.push('<span>Ohne Drill-Namen · Name antippen</span>');
    if (d) info.push('<button type="button" class="link" data-act="' + esc(drillAct(d)) + '">Verlauf</button>');
    return '<div class="run"><div class="run-h"><button type="button" class="run-n" data-act="editRun:' + esc(sid) + ':' + i + '" aria-label="' + esc('Lauf bearbeiten: ' + nm) + '"><span class="t">' + esc(nm) + '</span></button><b>' + f2(r.total) + '<small> s</small></b><button type="button" class="x" data-act="delRun:' + esc(sid) + ':' + i + '" aria-label="Lauf löschen">' + I.x + '</button></div>' +
      (info.length ? '<div class="run-s">' + info.join('') + '</div>' : '') +
      '<div class="run-m"><div><b>' + (r.shots == null ? '–' : n0(r.shots)) + '</b><span>Schüsse</span></div><div><b>' + f2(r.first) + '</b><span>1. Schuss</span></div><div><b>' + f2(avg) + '</b><span>Ø Split</span></div><div><b>' + f2(best) + '</b><span>Bester Split</span></div></div>' +
      (sp.length ? '<div class="splits">' + sp.map((x) => { const isB = !bestMarked && x === best; if (isB) bestMarked = true; return '<span' + (isB ? ' class="best"' : '') + '>' + nfx(x, 2) + '</span>'; }).join('') + '</div>' : '') + '</div>';
  }
  function delRun(sid, idx) {
    const s = G(sid);
    if (!s) return;
    const runs = runsOf(s);
    const i = +idx;
    if (!runs[i]) return;
    confirmDlg({ title: 'Lauf löschen?', msg: (runs[i].name || 'Lauf ' + (i + 1)) + ' wird entfernt.', ok: 'Löschen', danger: true }).then((ok) => {
      if (!ok) return;
      const backup = clone(s);
      save(Object.assign(clone(s), { runs: runs.filter((_, k) => k !== i) })).then(() => toast('Lauf gelöscht', 'Rückgängig', () => save(backup)));
    });
  }

  /* ---------- Timer-Import ---------- */
  function parseTime(v) {
    const s = String(v == null ? '' : v).trim().replace(/\s*s(ec)?$/i, '').replace(',', '.');
    if (!s) return null;
    const m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
    if (m) return +m[1] * 60 + +m[2];
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return +s;
    return null;
  }
  function splitCSV(line, d) {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === d) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function parseCSV(text) {
    const lines = String(text || '').replace(/^﻿/, '').split(/\r\n|\n|\r/).filter((l) => l.trim());
    if (!lines.length) return null;
    const first = lines[0];
    const cands = [';', '\t', ','].map((d, i) => [d, first.split(d).length - 1, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]);
    const d = cands[0][1] > 0 ? cands[0][0] : null;
    let rows = lines.map((l) => (d ? splitCSV(l, d) : [l.trim()]));
    const w = Math.max.apply(null, rows.map((r) => r.length));
    rows = rows.map((r) => { while (r.length < w) r.push(''); return r; });
    const hasHead = rows[0].some((c) => c !== '' && parseTime(c) === null);
    const head = hasHead ? rows.shift().map((h, i) => h || 'Spalte ' + (i + 1)) : rows[0].map((_, i) => 'Spalte ' + (i + 1));
    return { head, rows };
  }
  function guessCols(p) {
    const H = p.head.map((h) => String(h).toLowerCase());
    const numeric = H.map((_, i) => {
      const vals = p.rows.map((r) => r[i]).filter((x) => x !== '');
      return vals.length > 0 && vals.filter((x) => parseTime(x) !== null).length >= vals.length * 0.6;
    });
    const pick = (re, ex) => H.findIndex((h, i) => numeric[i] && re.test(h) && !(ex && ex.test(h)));
    let tc = pick(/time|zeit/, /split|par|date|datum|delay|start/);
    if (tc < 0) tc = pick(/split/);
    if (tc < 0) for (let i = H.length - 1; i >= 0; i--) if (numeric[i]) { tc = i; break; }
    if (tc < 0) tc = 0;
    const gc = H.findIndex((h, i) => i !== tc && /string|drill|stage|serie|series|session|lauf|run\b|name|übung|uebung/.test(h) && !/shot|schuss/.test(h));
    return { tc, gc };
  }
  function buildRuns(p, tc, gc, mode, offset) {
    if (mode === 'row') {
      return p.rows.map((r, i) => ({ v: parseTime(r[tc]), name: gc >= 0 && r[gc] ? (/^\d+$/.test(r[gc]) ? p.head[gc] + ' ' + r[gc] : r[gc]) : 'Lauf ' + (offset + i + 1) }))
        .filter((x) => x.v !== null)
        .map((x) => ({ name: String(x.name), shots: null, total: round(x.v, 2), first: null, splits: [] }));
    }
    const groups = new Map();
    p.rows.forEach((r) => {
      const v = parseTime(r[tc]);
      if (v === null) return;
      const key = gc >= 0 ? (r[gc] || '–') : 'Lauf';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(v);
    });
    let n = 0;
    return Array.from(groups).map((x) => {
      n++;
      const v = x[1];
      const cum = mode === 'cum' || (mode === 'auto' && v.length > 1 && v.every((t, i) => i === 0 || t >= v[i - 1]));
      let sp, tot;
      if (cum) { sp = v.map((t, i) => round(i ? t - v[i - 1] : t, 2)); tot = round(v[v.length - 1], 2); }
      else { sp = v.map((t) => round(t, 2)); tot = round(sum(v, (t) => t), 2); }
      const nm = gc >= 0 ? (/^\d+$/.test(String(x[0])) ? p.head[gc] + ' ' + x[0] : String(x[0])) : 'Lauf ' + (offset + n);
      return { name: nm, shots: v.length, total: tot, first: sp[0], splits: sp.slice(1) };
    });
  }
  function timerImport(sid) {
    let runs = [], lastSig = '';
    openSheet({
      title: 'Timer-Export', form: true,
      left: { label: 'Abbrechen' },
      right: {
        label: 'Übernehmen', bold: true, fn: (en) => {
          if (!runs.length) { toast('Noch keine Zeiten erkannt'); return; }
          const s = G(sid);
          if (!s) { closeSheet(en); return; }
          const dn = en.el.querySelector('[data-k="dname"]'), dg = en.el.querySelector('[data-k="dgid"]');
          const name = dn ? dn.value.trim() : '', gid = dg ? dg.value : '';
          const add = runs.map((r) => { const y = Object.assign({}, r); if (name) y.name = name; if (gid) y.gid = gid; return y; });
          const before = pbSnapshot();
          save(Object.assign(clone(s), { runs: runsOf(s).concat(add) })).then((rec) => pbAfterSave(rec, add, before, plural(add.length, 'Lauf', 'Läufe') + ' übernommen'));
          closeSheet(en);
        }
      },
      render: () => '<p class="c-sec" style="font-size:15px;margin:4px 4px 14px">In der Drills-App die Einheit als CSV exportieren und in „Dateien“ sichern. Dann hier die Datei wählen oder den Text einfügen.</p>' +
        '<button type="button" class="btn tint" data-pick>' + I.doc + ' CSV-Datei wählen</button><input type="file" hidden data-file>' +
        '<div class="fgroup-h">Oder Text einfügen</div><div class="fgroup"><div class="fld"><textarea data-csv rows="5" spellcheck="false" autocapitalize="off" aria-label="CSV-Text" placeholder="Shot;Time;Split&#10;1;1,42;1,42&#10;2;1,69;0,27"></textarea></div></div>' +
        '<div data-cfg hidden><div class="fgroup-h">Drill</div><div class="fgroup">' + fieldHTML({ k: 'dname', l: 'Drill-Name für alle Läufe', ph: 'optional, z. B. Fallscheibe', chips: drillChips() }, '') +
        (sesGunIds(G(sid) || {}).length > 1 ? fieldHTML({ k: 'dgid', l: 'Geschossen mit', type: 'select', opts: [['', '– nicht zugeordnet –']].concat(sesGunIds(G(sid)).map((g) => [g, drillGunName(g)])) }, '') : '') +
        '</div><p class="fgroup-f">Leer lassen übernimmt die Namen aus der Datei. Benennen kannst du die Läufe auch später im Termin.</p>' +
        '<div class="fgroup-h">Zuordnung prüfen</div><div class="fgroup">' +
        '<div class="fld"><label>Spalte mit den Zeiten</label><div class="ctl"><select data-tc aria-label="Spalte mit den Zeiten"></select></div></div>' +
        '<div class="fld"><label>Spalte, die Läufe trennt</label><div class="ctl"><select data-gc aria-label="Spalte, die Läufe trennt"></select></div></div>' +
        '<div class="fld"><label>Die Zeiten sind</label><div class="ctl"><select data-mode aria-label="Art der Zeiten"><option value="auto">automatisch erkennen</option><option value="cum">Gesamtzeit bis zu jedem Schuss</option><option value="spl">Einzelzeiten (Splits)</option><option value="row">Jede Zeile ist ein ganzer Lauf</option></select></div></div>' +
        '</div><div data-pv></div></div>',
      mount: (root, en) => {
        wireForm(root, en, null);
        const ta = root.querySelector('[data-csv]'), tc = root.querySelector('[data-tc]'), gc = root.querySelector('[data-gc]'), md = root.querySelector('[data-mode]'), pv = root.querySelector('[data-pv]'), box = root.querySelector('[data-cfg]'), file = root.querySelector('[data-file]'), dn = root.querySelector('[data-k="dname"]');
        const s0 = G(sid);
        const offset = s0 ? runsOf(s0).length : 0;
        const upd = () => {
          const p = parseCSV(ta.value);
          if (!p || !p.rows.length) { box.hidden = true; runs = []; return; }
          box.hidden = false;
          const sig = p.head.join('\u0001') + '|' + p.head.length;
          if (sig !== lastSig) {
            lastSig = sig;
            const g = guessCols(p);
            tc.innerHTML = p.head.map((h, i) => '<option value="' + i + '">' + esc(h) + '</option>').join('');
            tc.value = String(g.tc);
            gc.innerHTML = '<option value="-1">– alles ist ein Lauf –</option>' + p.head.map((h, i) => '<option value="' + i + '">' + esc(h) + '</option>').join('');
            gc.value = String(g.gc);
          }
          runs = buildRuns(p, +tc.value, +gc.value, md.value, offset);
          const prev = p.rows.slice(0, 5);
          const shown = dn && dn.value.trim();
          pv.innerHTML = '<div class="calc"><div><span>Erkannt</span><b>' + plural(runs.length, 'Lauf', 'Läufe') + '</b></div>' + runs.slice(0, 6).map((r) => '<div><span>' + esc(shown || r.name) + '</span><b>' + (r.shots != null ? r.shots + ' Schuss · ' : '') + nfx(r.total, 2) + ' s</b></div>').join('') + (runs.length > 6 ? '<div><span>…</span><b></b></div>' : '') + '</div>' +
            '<div class="pv"><table><thead><tr>' + p.head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + prev.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
        };
        ta.addEventListener('input', upd);
        [tc, gc, md].forEach((x) => x.addEventListener('change', upd));
        if (dn) dn.addEventListener('input', upd);
        root.querySelector('[data-pick]').addEventListener('click', () => { file.value = ''; file.click(); });
        file.addEventListener('change', async () => {
          const f = file.files && file.files[0];
          if (!f) return;
          try { ta.value = await f.text(); lastSig = ''; upd(); }
          catch (e) { toast('Datei konnte nicht gelesen werden'); }
        });
      }
    });
  }
  function manualRun(sid) {
    const s = G(sid);
    if (!s) return;
    const named = runsOf(s).filter(runNamed), lastNamed = named.length ? named[named.length - 1] : null, gids = sesGunIds(s);
    const sections = [
      { fields: [{ k: 'name', l: 'Drill-Name', req: 1, chips: drillChips(), hint: 'Gleicher Name und gleiche Waffe werden unter Training → Leistung verglichen.' }, { k: 'mode', l: 'Eingabe', type: 'seg', opts: [['spl', 'Einzelzeiten'], ['tot', 'Nur Gesamtzeit']] }] },
      { fields: [{ k: 'times', l: 'Zeiten in Sekunden', req: 1, ph: '1,42 0,27 0,25 0,31', hint: 'Einzelzeiten: erster Schuss, dann die Splits. Mit Leerzeichen trennen.' }, { k: 'shots', l: 'Schüsse (nur bei Gesamtzeit)', type: 'int', min: 1 }] }
    ];
    if (gids.length > 1) sections.push({ h: 'Waffe', fields: [{ k: 'gid', l: 'Geschossen mit', type: 'select', opts: [['', '– nicht zugeordnet –']].concat(gids.map((g) => [g, drillGunName(g)])) }] });
    openForm({
      title: 'Zeiten eintippen',
      sections,
      values: { name: lastNamed ? lastNamed.name : 'Lauf ' + (runsOf(s).length + 1), mode: 'spl', gid: lastNamed && lastNamed.gid && gids.indexOf(lastNamed.gid) >= 0 ? lastNamed.gid : '' },
      /* Zahlenfeld mit Ziffernblock: die iPhone-Dezimaltastatur hat keine Leertaste, deshalb trennt ein eigener Knopf die Zeiten. Darunter live Anzahl und Summe. */
      mount(root) {
        const inp = root.querySelector('[data-k="times"]');
        if (!inp) return;
        inp.setAttribute('inputmode', 'decimal');
        const bar = document.createElement('div');
        bar.className = 'chips timekeys';
        bar.innerHTML = '<button type="button" class="chip-btn" data-tk="next">Nächste Zeit →</button><button type="button" class="chip-btn" data-tk="back">Letzte löschen</button>';
        const sum1 = document.createElement('p');
        sum1.className = 'stockhint'; sum1.setAttribute('data-tsum', '');
        inp.closest('.fld').appendChild(bar); inp.closest('.fld').appendChild(sum1);
        const modeOf = () => { const b = root.querySelector('[data-f="mode"] [aria-checked="true"]'); return (b && b.dataset.segv) || 'spl'; };
        const upd = () => {
          const nums = inp.value.split(/[\s;]+/).filter(Boolean).map((t) => parseTime(t));
          if (!nums.length) { sum1.textContent = ''; return; }
          if (nums.some((x) => x === null || x < 0)) { sum1.textContent = 'Nur Zahlen, z. B. 1,42'; return; }
          if (modeOf() === 'tot') { sum1.textContent = 'Gesamtzeit ' + nfx(nums[0], 2) + ' s'; return; }
          const tot = sum(nums, (x) => x);
          sum1.textContent = plural(nums.length, 'Schuss', 'Schuss') + ' · gesamt ' + nfx(tot, 2) + ' s' + (nums.length > 1 ? ' · Ø Split ' + nfx((tot - nums[0]) / (nums.length - 1), 2) + ' s' : '');
        };
        bar.addEventListener('pointerdown', (ev) => { if (ev.target.closest('[data-tk]')) ev.preventDefault(); });
        bar.addEventListener('click', (ev) => {
          const k = ev.target.closest('[data-tk]');
          if (!k) return;
          let t = inp.value.replace(/\s+$/, '');
          if (k.dataset.tk === 'next') { if (t) t += ' '; }
          else t = t.split(/\s+/).slice(0, -1).join(' ') + (t.indexOf(' ') > 0 ? ' ' : '');
          inp.value = t; inp.focus(); upd();
        });
        inp.addEventListener('input', upd);
        root.addEventListener('click', () => setTimeout(upd, 0));
        upd();
      },
      onSave(v) {
        const parts = v.times.split(/[\s;]+/).filter(Boolean);
        const nums = parts.map((t) => parseTime(t));
        if (!nums.length || nums.some((x) => x === null || x < 0)) { toast('Bitte nur Zahlen eingeben, z. B. 1,42 0,27'); return false; }
        let run;
        if (v.mode === 'tot') run = { name: v.name, shots: v.shots || null, total: round(nums[0], 2), first: null, splits: [] };
        else run = { name: v.name, shots: nums.length, total: round(sum(nums, (x) => x), 2), first: round(nums[0], 2), splits: nums.slice(1).map((x) => round(x, 2)) };
        if (gids.length > 1 && v.gid) run.gid = v.gid;
        const cur = G(sid);
        if (!cur) return;
        const before = pbSnapshot();
        return save(Object.assign(clone(cur), { runs: runsOf(cur).concat([run]) })).then((rec) => pbAfterSave(rec, [run], before, 'Lauf gespeichert'));
      }
    });
  }

  /* ---------- Nachweis ---------- */
  function nachweisData() {
    const all = live('ses');
    const years = [];
    all.forEach((s) => { const yy = validDate(s.date) ? +s.date.slice(0, 4) : 0; if (yy && years.indexOf(yy) < 0) years.push(yy); });
    const cy = new Date().getFullYear();
    if (years.indexOf(cy) < 0) years.push(cy);
    years.sort((a, b) => b - a);
    const y = years.indexOf(+UI.nwYear) >= 0 ? +UI.nwYear : years[0];
    const ss = all.filter((s) => String(s.date || '').startsWith(y + '-')).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (+a.c || 0) - (+b.c || 0));
    const days = new Set(ss.map((s) => s.date));
    const kw = new Set(), lw = new Set();
    const perGun = new Map();
    ss.forEach((s) => sesGuns(s).forEach((x) => {
      const g = G(x.gid);
      if (!g) return;
      (g.kind === 'Kurzwaffe' ? kw : lw).add(s.date);
      const e = perGun.get(g.id) || { g, r: 0, d: new Set() };
      e.r += +x.rounds || 0; e.d.add(s.date); perGun.set(g.id, e);
    }));
    return { years, y, ss, days, kw, lw, perGun, rounds: sum(ss, sesRounds) };
  }
  /* Bedürfnis-Check nach § 14 WaffG, nur aus den Terminen in der App, rollierend ab heute.
     Erwerb (Abs. 3 Nr. 2): in den letzten 12 Monaten in jedem ganzen Monat oder 18 Mal insgesamt.
     Besitz (Abs. 4): in den letzten 24 Monaten mit eigener Waffe mindestens einmal alle drei Monate oder 6 Mal in einem geschlossenen 12-Monats-Zeitraum, je Waffengattung. */
  const addMonths = (s, n) => { const d = pd(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return isoDate(d); };
  function beduerfnis() {
    const t = today(), kw = new Set(), lw = new Set(), all = new Set();
    live('ses').forEach((s) => {
      if (!validDate(s.date) || s.date > t) return;
      const gs = sesGuns(s).map((x) => G(x.gid)).filter(Boolean);
      all.add(s.date);
      gs.forEach((g) => (g.kind === 'Kurzwaffe' ? kw : lw).add(s.date));
    });
    const has = (set, a, b) => Array.from(set).some((d) => d > a && d <= b);
    const cnt = (set, a, b) => Array.from(set).filter((d) => d > a && d <= b).length;
    /* Erwerb */
    const f12 = addMonths(t, -12), n12 = cnt(all, f12, t);
    const months = [];
    const d0 = pd(f12); let y = d0.getFullYear(), m = d0.getMonth() + (d0.getDate() > 1 ? 1 : 0);
    for (;;) {
      const ms = new Date(y, m, 1), me = new Date(y, m + 1, 0);
      if (isoDate(me) >= t) break;
      const a = isoDate(ms), e = isoDate(me);
      months.push({ l: MON[ms.getMonth()] + ' ' + String(ms.getFullYear()).slice(2), ok: Array.from(all).some((d) => d >= a && d <= e) });
      m++;
    }
    const mOk = months.filter((x) => x.ok).length;
    const erwerb = { n: n12, months, mOk, ok: n12 >= 18 || (months.length && mOk === months.length) };
    /* Besitz je Gattung */
    const besitz = (set) => {
      const q = [];
      for (let i = 0; i < 8; i++) { const b = addMonths(t, -3 * i), a = addMonths(t, -3 * (i + 1)); q.push(has(set, a, b)); }
      let best = 0;
      for (let i = 0; i <= 12; i++) { const b = addMonths(t, -i), a = addMonths(b, -12); best = Math.max(best, cnt(set, a, b)); }
      const qOk = q.filter(Boolean).length;
      return { qOk, best, n24: cnt(set, addMonths(t, -24), t), ok: qOk === 8 || best >= 6 };
    };
    const guns = live('gun');
    return { erwerb, kw: guns.some((g) => g.kind === 'Kurzwaffe') ? besitz(kw) : null, lw: guns.some((g) => g.kind && g.kind !== 'Kurzwaffe') ? besitz(lw) : null };
  }
  function beduerfnisHTML() {
    const b = beduerfnis(), e = b.erwerb;
    const chip = (ok) => '<span class="chip ' + (ok ? 'ok' : 'warn') + '">' + (ok ? 'erfüllt' : 'offen') + '</span>';
    const row = (t, sub, ok) => '<div class="row"><div class="main"><div class="t">' + esc(t) + '</div><div class="s wrap-t">' + esc(sub) + '</div></div>' + chip(ok) + '</div>';
    const miss = e.months.filter((x) => !x.ok).map((x) => x.l);
    let h = sec('Bedürfnis-Check', '<span class="meta">ab heute</span>') + '<div class="group">';
    h += row('Erwerb · § 14 Abs. 3', e.mOk + ' von ' + e.months.length + ' ganzen Monaten belegt' + (!e.ok && miss.length && miss.length <= 6 ? ' (fehlt: ' + miss.join(', ') + ')' : '') + ' · oder ' + plural(e.n, 'Schießtag', 'Schießtage') + ' von 18 in 12 Monaten' + (!e.ok ? ', noch ' + (18 - e.n) : ''), e.ok);
    [['kw', 'Kurzwaffe'], ['lw', 'Langwaffe']].forEach((x) => {
      const v = b[x[0]];
      if (!v) return;
      h += row('Besitz ' + x[1] + ' · § 14 Abs. 4', v.qOk + ' von 8 Quartalen in 24 Monaten belegt · oder ' + plural(v.best, 'Tag', 'Tage') + ' von 6 im besten 12-Monats-Fenster' + (!v.ok ? ', noch ' + (6 - v.best) : ''), v.ok);
    });
    h += '</div>' + note('Gezählt werden Schießtage aus deinen Terminen, mit eigener Waffe je Gattung (PCC/SL zählt als Langwaffe). Maßgeblich ist die Bescheinigung deines Verbands, und nach zehn Jahren seit der ersten Eintragung genügt für den Besitz die Vereinsmitgliedschaft.');
    return h;
  }
  function nachweisView() {
    const n = nachweisData();
    let h = '<div class="hscroll" style="margin-top:14px">' + n.years.map((yy) => '<button type="button" class="fchip" aria-pressed="' + (yy === n.y) + '" data-act="nwYear:' + yy + '">' + yy + '</button>').join('') + '</div>';
    h += '<div class="tiles t4" style="margin-top:14px"><div class="tile"><b>' + n.days.size + '</b><span>Schießtage</span></div><div class="tile"><b>' + n0(n.rounds) + '</b><span>Schuss</span></div><div class="tile"><b>' + n.kw.size + '</b><span>Tage mit Kurzwaffe</span></div><div class="tile"><b>' + n.lw.size + '</b><span>Tage mit Langwaffe</span></div></div>';
    h += beduerfnisHTML();
    if (!n.ss.length) return h + '<div style="margin-top:16px">' + emptyHTML(I.cal, 'Keine Termine in ' + n.y, 'Sobald du Termine einträgst, entsteht hier deine Jahresliste.', '') + '</div>';
    h += sec('Alle Termine ' + n.y) + '<div class="group">' + n.ss.map((s) => sesRow(s, true)).join('') + '</div>';
    if (n.perGun.size) {
      h += sec('Je Waffe') + '<div class="group">' + Array.from(n.perGun.values()).sort((a, b) => b.r - a.r).map((e) => '<div class="row"><div class="main"><div class="t">' + esc(e.g.name) + '</div><div class="s">' + esc(e.g.kind || '') + ' · ' + plural(e.d.size, 'Tag', 'Tage') + '</div></div><div class="end"><div class="v">' + n0(e.r) + '</div><div class="vs">Schuss</div></div></div>').join('') + '</div>';
    }
    h += '<div class="btns"><button type="button" class="btn" data-act="shareNw">' + I.share + ' Liste teilen</button><button type="button" class="btn tint" data-act="copyNw">' + I.copy + ' Kopieren</button></div>';
    h += note('Die Liste dient deinem Überblick. Für Behörden zählt der Nachweis deines Vereins oder Verbands.');
    return h;
  }
  function nachweisText() {
    const n = nachweisData();
    const lines = ['Schießnachweis ' + n.y, n.days.size + ' Schießtage · ' + n0(n.rounds) + ' Schuss', 'Kurzwaffe: ' + n.kw.size + ' Tage · Langwaffe: ' + n.lw.size + ' Tage', ''];
    n.ss.forEach((s) => {
      const gl = sesGuns(s).map((x) => { const g = G(x.gid); return g ? g.name + ' (' + n0(x.rounds) + ')' : ''; }).filter(Boolean).join(', ');
      lines.push([fd(s.date), s.place, s.disc, gl, n0(sesRounds(s)) + ' Schuss'].filter(Boolean).join(' | '));
    });
    return lines.join('\n');
  }

  /* ================= Trefferbilder ================= */
  function grpForm(g, preset) {
    const isNew = !g;
    const last = live('grp').sort(byDateDesc)[0];
    const base = g ? clone(g) : Object.assign({ date: today(), shots: 5, dist: last ? last.dist : 25, gid: last && G(last.gid) ? last.gid : '', aid: last && G(last.aid) ? last.aid : '' }, preset || {});
    let photos = [];
    openForm({
      title: isNew ? 'Trefferbild' : 'Trefferbild bearbeiten',
      sections: [
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'gid', l: 'Waffe', type: 'select', opts: gunOpts(), missing: '– gelöschte Waffe –' }, { k: 'aid', l: 'Munition', type: 'select', opts: ammoOpts(), missing: '– gelöschte Munition –' }, { k: 'lid', l: 'oder Ladung', type: 'select', opts: loadOpts(), missing: '– gelöschte Ladung –', hide: !RL() && !base.lid }] },
        { h: 'Messung', fields: [{ k: 'dist', l: 'Entfernung', type: 'num', req: 1, min: 1, unit: 'm', chips: ['10', '25', '50', '100'] }, { k: 'shots', l: 'Schüsse in der Gruppe', type: 'int', min: 1 }, { k: 'size', l: 'Streukreis', type: 'num', req: 1, min: 0.1, unit: 'mm', hint: 'Größter Abstand zweier Treffermitten.' }] },
        { h: 'Foto der Scheibe', html: '<div class="fld">' + photoBtns('grp') + '<div data-thumbs></div></div>' },
        { fields: [{ k: 'note', l: 'Notiz', type: 'textarea', ph: 'Haltung, Wind, Auflage …' }] }
      ],
      tail: '<div class="calc" data-gcalc></div>',
      values: base,
      onDelete: isNew ? null : () => removeRec(g.id, 'Trefferbild gelöscht', photosOf(g.id)),
      deleteLabel: 'Trefferbild löschen',
      mount(root, entry) {
        const calc = root.querySelector('[data-gcalc]');
        const upd = () => {
          const dist = parseNum(root.querySelector('[data-k="dist"]').value), size = parseNum(root.querySelector('[data-k="size"]').value);
          const st = typeof dist === 'number' && typeof size === 'number' && !Number.isNaN(dist) && !Number.isNaN(size) ? grpStats({ dist, size }) : null;
          calc.innerHTML = st ? '<div><span>Winkel</span><b>' + nfx(st.moa, 2) + ' MOA · ' + nfx(st.mrad, 2) + ' mrad</b></div><div><span>Auf 100 m entspricht das</span><b>' + nd(st.mrad * 100, 0) + ' mm</b></div>' : '<div><span>Winkel</span><b>Entfernung und Streukreis eingeben</b></div>';
        };
        const thumbs = root.querySelector('[data-thumbs]');
        const draw = () => {
          thumbs.innerHTML = thumbsHTML(photos, 'grp');
          entry.dirty = true;
        };
        root.addEventListener('input', upd);
        root.addEventListener('change', upd);
        root.addEventListener('click', (ev) => {
          const c = ev.target.closest('[data-pcam],[data-plib]');
          if (c) { pickPhotos(!!c.dataset.pcam, (list) => { list.forEach((p) => { p.kind = 'Trefferbild'; photos.push(p); }); draw(); }); return; }
          const d = ev.target.closest('[data-pdel]');
          if (d) { photos.splice(+d.dataset.pdel.split(':')[1], 1); draw(); }
        });
        upd();
      },
      onSave(v) {
        const rec = Object.assign(isNew ? { t: 'grp', id: nid() } : clone(g), { date: v.date, gid: v.gid, aid: v.aid, lid: v.lid, dist: v.dist, shots: v.shots, size: v.size, note: v.note });
        if (preset && preset.sid && isNew) rec.sid = preset.sid;
        const ph = savePhotos(rec.id, photos, 'Trefferbild');
        return save.apply(null, [rec].concat(ph)).then(() => { toast('Trefferbild gespeichert'); if (isNew && !(preset && preset.sid)) showGrp(rec.id); });
      }
    });
  }
  function showGrp(id) {
    openSheet({
      title: 'Trefferbild', live: true,
      right: { label: 'Bearbeiten', fn: () => { const g = G(id); if (g) grpForm(g); } },
      render: (e) => {
        const g = G(id);
        if (!g) { gone(e); return ''; }
        const st = grpStats(g);
        const ph = photosOf(id);
        const gun = G(g.gid), a = G(g.aid), l = G(g.lid), s = G(g.sid);
        let h = '';
        if (ph.length) h += '<button type="button" class="hero-img" data-act="viewPhoto:' + esc(ph[0].id) + '">' + phImg(ph[0], 'alt="Trefferbild"') + '</button>';
        h += '<div class="sheet-title"><h3>' + nd(g.size, 1) + ' mm auf ' + nd(g.dist, 0) + ' m</h3><p>' + esc([fd(g.date), gun ? gun.name : ''].filter(Boolean).join(' · ')) + '</p></div>';
        h += '<div class="tiles"><div class="tile"><b>' + (st ? nfx(st.moa, 2) : '–') + '</b><span>MOA</span></div><div class="tile"><b>' + (st ? nfx(st.mrad, 2) : '–') + '</b><span>mrad</span></div><div class="tile"><b>' + (g.shots ? n0(g.shots) : '–') + '</b><span>Schüsse</span></div></div>';
        const kv = [['Munition', a ? a.name : ''], ['Ladung', l ? loadName(l) : ''], ['Auf 100 m', st ? nd(st.mrad * 100, 0) + ' mm' : '']].filter((x) => x[1]);
        if (kv.length) h += '<div class="group" style="margin-top:12px">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        if (s) h += '<div class="group" style="margin-top:12px">' + sesRow(s, true) + '</div>';
        if (g.note) h += sec('Notiz') + '<div class="card" style="white-space:pre-wrap;font-size:16px">' + esc(g.note) + '</div>';
        h += sec('Fotos') + photoStrip(ph) + photoBtns('owner:' + id);
        return h;
      },
      mount: (root) => wireOwnerPhotos(root, id, 'Trefferbild')
    });
  }
  /* Fotos direkt an einen Eintrag hängen (Detailansichten). */
  function wireOwnerPhotos(root, owner, kind) {
    root.addEventListener('click', (ev) => {
      const c = ev.target.closest('[data-pcam],[data-plib]');
      if (!c) return;
      const key = c.dataset.pcam || c.dataset.plib;
      if (key !== 'owner:' + owner) return;
      pickPhotos(!!c.dataset.pcam, (list) => save.apply(null, savePhotos(owner, list.map((p) => Object.assign(p, { kind: p.kind || kind })), kind)).then(() => toast(plural(list.length, 'Foto', 'Fotos') + ' gespeichert')));
    });
  }

  /* ================= Leistung: Timer-Läufe über alle Termine ================= */
  /* Läufe mit gleichem Drill-Namen und gleicher Waffe werden verglichen: Bestzeit, Form der letzten Läufe und Verlauf.
     Läufe mit Platzhalternamen wie „Lauf 3“ oder „String 1“ zählen erst mit, wenn sie einen Drill-Namen haben.
     Es sind nur die eigenen Zeiten; die App bewertet sie nicht von außen. Kürzere Zeit ist besser. */
  const RUN_GENERIC = /^(?:lauf|run|string|serie|series|stage|durchgang|versuch|spalte|drill|name|nr\.?|nummer)?\s*\d+$/i;
  const drillKey = (name) => String(name == null ? '' : name).toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9äöü]+/g, '');
  const runNamed = (r) => { const n = String((r && r.name) || '').trim(); return !!n && !RUN_GENERIC.test(n) && !!drillKey(n); };
  const runTime = (r) => { const t = +(r && r.total); return t > 0 && isFinite(t) ? t : null; };
  const secs = (v) => nfx(v, 2) + ' s';
  const sesGunIds = (s) => Array.from(new Set(sesGuns(s).map((x) => x.gid).filter(Boolean)));
  /* Waffe eines Laufs: eigene Zuordnung, sonst die einzige Waffe des Termins. */
  function runGun(s, r) {
    if (r && r.gid) return String(r.gid);
    const ids = sesGunIds(s);
    return ids.length === 1 ? ids[0] : '';
  }
  const drillGunName = (gid) => { if (!gid) return 'Waffe nicht zugeordnet'; const g = G(gid); return g ? g.name : 'Gelöschte Waffe'; };
  const drillAct = (d) => 'drill:' + d.k + ':' + d.gid;
  const meanOf = (a) => (a.length ? sum(a, (x) => x) / a.length : null);

  function perfData() {
    return memo('perf', () => {
      const ss = live('ses').sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (+a.c || 0) - (+b.c || 0));
      const map = new Map(), loose = new Map();
      let total = 0;
      ss.forEach((s) => runsOf(s).forEach((r, i) => {
        const t = runTime(r);
        if (t == null) return;
        total++;
        if (!runNamed(r)) { loose.set(s.id, (loose.get(s.id) || 0) + 1); return; }
        const k = drillKey(r.name), gid = runGun(s, r), id = k + '|' + gid;
        let d = map.get(id);
        if (!d) { d = { id, k, gid, name: '', runs: [] }; map.set(id, d); }
        d.name = String(r.name).trim();
        const sp = (Array.isArray(r.splits) ? r.splits : []).map(Number).filter((x) => x > 0 && isFinite(x));
        const f = +r.first;
        d.runs.push({ sid: s.id, i, date: s.date, t, first: f > 0 && isFinite(f) ? f : null, sp, shots: r.shots == null || r.shots === '' || !isFinite(+r.shots) ? null : +r.shots });
      }));
      const goals = cfg().goals || {};
      const drills = Array.from(map.values()).map((d) => drillStats(d, goals[d.id]));
      drills.sort((a, b) => String(b.lastDate || '').localeCompare(String(a.lastDate || '')) || a.name.localeCompare(b.name, 'de'));
      const pbRun = new Set(), pbSes = new Set();
      drills.forEach((d) => { if (d.n >= 2) pbRun.add(d.best.sid + ':' + d.best.i); if (d.sessions.length >= 2) pbSes.add(d.best.sid); });
      return { drills, byId: new Map(drills.map((d) => [d.id, d])), loose, looseN: sum(Array.from(loose.values()), (x) => x), total, pbRun, pbSes };
    });
  }
  function drillStats(d, goal) {
    const rs = d.runs, n = rs.length, ts = rs.map((r) => r.t);
    let best = rs[0], low = Infinity;
    const pbs = [];
    rs.forEach((r, j) => { if (r.t < best.t) best = r; if (j > 0 && r.t < low) pbs.push(r); if (r.t < low) low = r.t; });
    const recent = ts.slice(-Math.min(5, n));
    const m = Math.min(5, Math.floor(n / 2));
    const trend = m >= 3 ? { m, d: meanOf(ts.slice(n - m)) - meanOf(ts.slice(n - 2 * m, n - m)) } : null;
    const last10 = ts.slice(-10), mu = meanOf(last10);
    const sd = last10.length >= 3 ? Math.sqrt(sum(last10, (x) => (x - mu) * (x - mu)) / (last10.length - 1)) : null;
    const firsts = rs.map((r) => r.first).filter((x) => x != null);
    const splits = [].concat.apply([], rs.map((r) => r.sp));
    const shots = rs.map((r) => r.shots).filter((x) => x != null);
    const order = [];
    rs.forEach((r) => { if (order.indexOf(r.sid) < 0) order.push(r.sid); });
    const sessions = order.map((sid) => { const xs = rs.filter((r) => r.sid === sid).map((r) => r.t); return { sid, date: rs.find((r) => r.sid === sid).date, best: Math.min.apply(null, xs), ts: xs }; });
    const g = +goal > 0 && isFinite(+goal) ? +goal : null;
    const hit = g != null ? rs.find((r) => r.t <= g + 1e-9) : null;
    return {
      id: d.id, k: d.k, gid: d.gid, name: d.name, runs: rs, n, best, last: rs[n - 1], lastDate: rs[n - 1].date,
      avg5: meanOf(recent), n5: recent.length, trend, sd, sdN: last10.length,
      firstBest: firsts.length ? Math.min.apply(null, firsts) : null, firstAvg: meanOf(firsts),
      splitBest: splits.length ? Math.min.apply(null, splits) : null, splitAvg: meanOf(splits),
      shotsMin: shots.length ? Math.min.apply(null, shots) : null, shotsMax: shots.length ? Math.max.apply(null, shots) : null,
      sessions, pbs, goal: g, goalHit: !!hit, goalDate: hit ? hit.date : ''
    };
  }
  /* Bekannte Drill-Namen für Auswahl-Chips: zuletzt geschossene zuerst. */
  function drillChips(max) {
    const m = new Map();
    perfData().drills.forEach((d) => {
      const e = m.get(d.k) || { name: d.name, n: 0, last: '' };
      e.n += d.n;
      if (String(d.lastDate || '') >= e.last) { e.last = String(d.lastDate || ''); e.name = d.name; }
      m.set(d.k, e);
    });
    return Array.from(m.values()).sort((a, b) => b.last.localeCompare(a.last) || b.n - a.n).slice(0, max || 8).map((e) => e.name);
  }

  /* ---------- Bestzeit-Meldung nach dem Speichern ---------- */
  function pbSnapshot() { const m = new Map(); perfData().drills.forEach((d) => m.set(d.id, d.best.t)); return m; }
  function pbAfterSave(s, added, before, fallback) {
    const seen = new Map(before), hits = new Map();
    added.forEach((r) => {
      const t = runTime(r);
      if (t == null || !runNamed(r) || !s) return;
      const k = drillKey(r.name), gid = runGun(s, r), id = k + '|' + gid, b = seen.get(id);
      if (b != null && t < b - 1e-9) { const h0 = hits.get(id); hits.set(id, { k, gid, name: String(r.name).trim(), t, old: h0 ? h0.old : b }); }
      if (b == null || t < b) seen.set(id, t);
    });
    const list = Array.from(hits.values());
    if (!list.length) { if (fallback) toast(fallback); return; }
    if (list.length === 1) { const x = list[0]; toast('Neue Bestzeit: ' + x.name + ' ' + secs(x.t) + ' (' + nfx(x.old - x.t, 2) + ' s schneller)', 'Verlauf', () => drillSheet(x.k, x.gid)); return; }
    toast(list.length + ' neue Bestzeiten', 'Ansehen', () => A.perfOpen());
  }

  /* ---------- Diagramme ---------- */
  function sparkSVG(d) {
    const S = d.sessions.slice(-12);
    if (S.length < 2) return '';
    const W = 96, H = 32, P = 3, v = S.map((x) => x.best);
    let lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    if (hi - lo < 1e-6) { lo -= 0.05; hi += 0.05; }
    const X = (i) => round(P + (i * (W - 2 * P)) / (v.length - 1), 1);
    const Y = (t) => round(P + ((t - lo) / (hi - lo)) * (H - 2 * P), 1);
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><polyline points="' + v.map((t, i) => X(i) + ',' + Y(t)).join(' ') + '"/><circle cx="' + X(v.length - 1) + '" cy="' + Y(v[v.length - 1]) + '" r="2.8"/></svg>';
  }
  /* Verlauf je Termin: Linie = bester Lauf des Termins, Punkte = alle Läufe. Schnellere Zeiten stehen oben. */
  function perfChartSVG(d) {
    const S = d.sessions.slice(-20), n = S.length;
    const W = 320, H = 168, L = 42, R = 8, T = 12, B = 24;
    const all = [].concat.apply([], S.map((x) => x.ts)).concat([d.best.t]).concat(d.goal != null ? [d.goal] : []);
    let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (hi - lo < 0.1) { const c = (hi + lo) / 2; lo = c - 0.05; hi = c + 0.05; }
    /* Runde Achsenwerte: Schrittweite so wählen, dass 3 bis 5 Linien entstehen, Grenzen auf den Schritt runden. */
    const span = (hi - lo) * 1.2;
    const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20].find((x) => span / x <= 4) || 50;
    lo = Math.max(0, Math.floor((lo - (hi - lo) * 0.05) / step) * step); hi = Math.ceil((hi + (hi - lo) * 0.05) / step) * step;
    if (hi - lo < step * 2) hi = lo + step * 2;
    const dec = 2; /* Drillzeiten immer mit zwei Nachkommastellen, wie am Timer */
    const X = (i) => round(n === 1 ? (L + W - R) / 2 : L + (i * (W - R - L)) / (n - 1), 1);
    const Y = (v) => round(T + ((v - lo) / (hi - lo)) * (H - T - B), 1);
    const hl = (y, cls) => '<line class="' + cls + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>';
    let h = '';
    for (let v = lo, k = 0; v <= hi + 1e-9 && k < 12; v = lo + ++k * step) { const y = Y(v); h += hl(y, 'grid') + '<text x="' + (L - 6) + '" y="' + round(y + 3.5, 1) + '" text-anchor="end">' + nfx(v, dec) + ' s</text>'; }
    h += hl(Y(d.best.t), 'pbl');
    if (d.goal != null) h += hl(Y(d.goal), 'gl');
    S.forEach((x, i) => x.ts.forEach((t) => { h += '<circle class="pd" cx="' + X(i) + '" cy="' + Y(t) + '" r="2.4"/>'; }));
    if (n > 1) h += '<polyline class="ln" points="' + S.map((x, i) => X(i) + ',' + Y(x.best)).join(' ') + '"/>';
    h += S.map((x, i) => '<circle class="bd" cx="' + X(i) + '" cy="' + Y(x.best) + '" r="3.6"/>').join('');
    const lab = (i, a) => '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="' + a + '">' + esc(dayMon(S[i].date) || '–') + '</text>';
    h += n === 1 ? lab(0, 'middle') : lab(0, 'start') + lab(n - 1, 'end') + (n >= 5 ? lab(Math.floor((n - 1) / 2), 'middle') : '');
    return '<svg class="pchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(d.name + ': bester Lauf je Termin über ' + plural(n, 'Termin', 'Termine') + ', Bestzeit ' + secs(d.best.t)) + '">' + h + '</svg>';
  }
  const trendChip = (tr, short) => (Math.abs(tr.d) < 0.005 ? '<span class="chip">' + (short ? '±0,00 s' : 'gleich schnell') + '</span>' : '<span class="chip ' + (tr.d < 0 ? 'ok' : 'warn') + '"' + (short ? ' title="' + (tr.d < 0 ? 'schneller' : 'langsamer') + ' als die Läufe davor"' : '') + '>' + (short ? (tr.d < 0 ? '−' : '+') + nfx(Math.abs(tr.d), 2) + ' s' : nfx(Math.abs(tr.d), 2) + ' s ' + (tr.d < 0 ? 'schneller' : 'langsamer')) + '</span>');
  const goalChip = (d) => (d.goalHit ? '<span class="chip ok">' + I.check + 'Ziel ' + secs(d.goal) + ' erreicht</span>' : '<span class="chip acc">Ziel ' + secs(d.goal) + ' · noch ' + secs(d.best.t - d.goal) + '</span>');

  /* ---------- Ansichten ---------- */
  function drillCard(d) {
    const chips = [];
    if (d.trend) chips.push(trendChip(d.trend));
    if (d.goal != null) chips.push(goalChip(d));
    return '<button type="button" class="drill" data-act="' + esc(drillAct(d)) + '"><div class="dr-top"><div class="main"><div class="t">' + esc(d.name) + '</div><div class="s">' + esc([drillGunName(d.gid), plural(d.n, 'Lauf', 'Läufe'), dayMon(d.lastDate)].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="dr-pb"><b>' + nfx(d.best.t, 2) + '<small> s</small></b><span>Bestzeit</span></div></div>' +
      '<div class="dr-mid">' + sparkSVG(d) + '<div class="dr-k"><div><b>' + secs(d.last.t) + '</b>zuletzt</div>' + (d.n5 > 1 ? '<div><b>' + secs(d.avg5) + '</b>Ø letzte ' + d.n5 + '</div>' : '') + '</div></div>' +
      (chips.length ? '<div class="dr-chips">' + chips.join('') + '</div>' : '') + '</button>';
  }
  /* Kompakte Zeile für die Übersicht. */
  const drillRow = (d) => '<button type="button" class="row" data-act="' + esc(drillAct(d)) + '"><span class="ico acc">' + I.timer + '</span><div class="main"><div class="t tf"><span>' + esc(d.name) + '</span>' + (d.trend ? trendChip(d.trend, true) : '') + '</div><div class="s">' + esc([drillGunName(d.gid), plural(d.n, 'Lauf', 'Läufe')].join(' · ')) + '</div></div><div class="end"><div class="v">' + secs(d.best.t) + '</div><div class="vs">Bestzeit</div></div>' + I.chev + '</button>';

  function perfView() {
    const P = perfData();
    if (!P.total) return '<div style="margin-top:16px">' + emptyHTML(I.timer, 'Noch keine Zeiten', 'Lade nach dem Training den CSV-Export der Drills-App in einen Termin oder tippe die Zeiten ein. Hier siehst du dann je Drill und Waffe deine Bestzeit, den Verlauf und ob du schneller wirst.', '<button type="button" class="btn" data-act="newSes">' + I.plus + ' Termin eintragen</button>') + '</div>';
    if (UI.perfGun && !P.drills.some((d) => d.gid === UI.perfGun)) UI.perfGun = '';
    const guns = [];
    P.drills.forEach((d) => { const g = G(d.gid); if (g && guns.indexOf(g) < 0) guns.push(g); });
    guns.sort(byName);
    let h = '';
    if (guns.length > 1) h += '<div class="hscroll" style="margin-top:14px">' + [['', 'Alle Waffen']].concat(guns.map((g) => [g.id, g.name])).map((x) => '<button type="button" class="fchip" aria-pressed="' + (UI.perfGun === x[0]) + '" data-act="perfGun:' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
    const ds = UI.perfGun ? P.drills.filter((d) => d.gid === UI.perfGun) : P.drills;
    if (ds.length) {
      const pb30 = sum(ds, (d) => new Set(d.pbs.filter((r) => { const x = daysSince(r.date); return x >= 0 && x <= 30; }).map((r) => r.sid)).size);
      h += '<div class="tiles" style="margin-top:14px"><div class="tile"><b>' + n0(ds.length) + '</b><span>' + (ds.length === 1 ? 'Drill' : 'Drills') + ' mit Zeiten</span></div><div class="tile"><b>' + n0(sum(ds, (d) => d.n)) + '</b><span>Läufe</span></div><div class="tile' + (pb30 ? ' ok' : '') + '"><b>' + n0(pb30) + '</b><span>neue Bestzeiten in 30 Tagen</span></div></div>';
      h += sec('Drills', '<span class="meta">zuletzt trainiert zuerst</span>') + ds.map(drillCard).join('');
    } else {
      h += '<div class="card c-sec" style="margin-top:16px;font-size:15px">Noch kein Lauf hat einen Drill-Namen. Gib deinen Läufen im Termin einen Namen, zum Beispiel „Bill Drill“. Gleiche Namen mit gleicher Waffe vergleicht die App dann hier.</div>';
    }
    if (P.looseN && !UI.perfGun) {
      const list = Array.from(P.loose).map((x) => ({ s: G(x[0]), n: x[1] })).filter((x) => x.s).sort((a, b) => bySesDesc(a.s, b.s));
      h += sec('Ohne Drill-Namen', '<span class="meta">' + plural(P.looseN, 'Lauf', 'Läufe') + '</span>') + '<div class="group">' + list.slice(0, 5).map((x) => '<button type="button" class="row" data-act="showSes:' + esc(x.s.id) + '"><span class="ico">' + I.timer + '</span><div class="main"><div class="t">' + esc(x.s.disc || x.s.kind || 'Termin') + '</div><div class="s">' + esc([fd(x.s.date), plural(x.n, 'Lauf', 'Läufe') + ' ohne Namen'].filter(Boolean).join(' · ')) + '</div></div>' + I.chev + '</button>').join('') + '</div>' +
        note('Öffne den Termin und tippe auf den Namen eines Laufs, um ihn zu benennen. Gleicher Name und gleiche Waffe werden dann hier verglichen.' + (list.length > 5 ? ' Dazu kommen ' + plural(list.length - 5, 'weiterer Termin', 'weitere Termine') + '.' : ''));
    }
    return h;
  }

  function drillSheet(k, gid) {
    let cur = k + '|' + (gid || '');
    openSheet({
      title: 'Drill', live: true,
      right: { label: 'Umbenennen', fn: () => { const d = perfData().byId.get(cur); if (d) drillRename(d, (id) => { cur = id; }); } },
      render: (e) => {
        const d = perfData().byId.get(cur);
        if (!d) { gone(e); return ''; }
        let h = '<div class="sheet-title"><h3>' + esc(d.name) + '</h3><p>' + esc([drillGunName(d.gid), plural(d.n, 'Lauf', 'Läufe'), plural(d.sessions.length, 'Termin', 'Termine')].join(' · ')) + '</p></div>';
        const dl = (x) => esc((dayMon(x) || 'ohne Datum').replace(/ /g, '\u00a0'));
        h += '<div class="tiles"><div class="tile"><b>' + secs(d.best.t) + '</b><span>Bestzeit<br>' + dl(d.best.date) + '</span></div><div class="tile"><b>' + secs(d.avg5) + '</b><span>' + (d.n5 > 1 ? 'Ø der letzten<br>' + d.n5 + ' Läufe' : 'bisher<br>1 Lauf') + '</span></div><div class="tile"><b>' + secs(d.last.t) + '</b><span>zuletzt<br>' + dl(d.last.date) + '</span></div></div>';
        const t2 = [];
        if (d.firstAvg != null) t2.push('<div class="tile"><b>' + secs(d.firstAvg) + '</b><span>Ø 1.\u00a0Schuss<br>bester ' + nfx(d.firstBest, 2) + '</span></div>');
        if (d.splitAvg != null) t2.push('<div class="tile"><b>' + secs(d.splitAvg) + '</b><span>Ø Split<br>bester ' + nfx(d.splitBest, 2) + '</span></div>');
        if (d.sd != null) t2.push('<div class="tile"><b>± ' + secs(d.sd) + '</b><span>Streuung<br>letzte ' + d.sdN + ' Läufe</span></div>');
        if (t2.length) h += '<div class="tiles' + (t2.length === 2 ? ' t2' : '') + '" style="margin-top:10px">' + t2.join('') + '</div>';
        if (d.trend) {
          const a = Math.abs(d.trend.d), m = d.trend.m;
          h += '<div class="card perf-note ' + (a < 0.005 ? '' : d.trend.d < 0 ? 'ok' : 'warn') + '">' + (a < 0.005 ? 'Deine letzten ' + m + ' Läufe waren im Schnitt genauso schnell wie die ' + m + ' davor.' : 'Deine letzten ' + m + ' Läufe waren im Schnitt <b>' + secs(a) + (d.trend.d < 0 ? ' schneller' : ' langsamer') + '</b> als die ' + m + ' davor.') + '</div>';
        } else h += note('Einen Trend zeigt die App ab 6 Läufen. Dann vergleicht sie die letzten mit den vorherigen.');
        if (d.shotsMin != null && d.shotsMax !== d.shotsMin) h += note('Die Schusszahl liegt zwischen ' + d.shotsMin + ' und ' + d.shotsMax + '. Vergleichbar sind nur Läufe mit gleichem Ablauf.', 'c-warn');
        h += sec('Verlauf', '<span class="meta">oben = schneller</span>') + '<div class="card">' + perfChartSVG(d) +
          '<div class="chart-leg"><span><i></i>bester Lauf je Termin</span><span><i class="dot"></i>alle Läufe</span><span><i class="pb"></i>Bestzeit</span>' + (d.goal != null ? '<span><i class="goal"></i>Ziel</span>' : '') + '</div>' +
          (d.sessions.length > 20 ? '<p class="chart-sub">Die letzten 20 von ' + d.sessions.length + ' Terminen</p>' : '') + '</div>';
        h += '<div class="group" style="margin-top:12px"><button type="button" class="row" data-act="drillGoal:' + esc(d.k) + ':' + esc(d.gid) + '"><span class="ico ' + (d.goalHit ? 'ok' : 'acc') + '">' + I.target + '</span><div class="main"><div class="t">Zielzeit</div><div class="s">' +
          esc(d.goal == null ? 'Festlegen und Abstand sehen' : d.goalHit ? 'Erreicht am ' + (fd(d.goalDate) || 'ohne Datum') : 'Noch ' + secs(d.best.t - d.goal) + ' bis zum Ziel') + '</div></div><div class="end"><div class="v">' + (d.goal == null ? '–' : secs(d.goal)) + '</div></div>' + I.chev + '</button></div>';
        const rows = d.runs.slice().reverse();
        h += sec('Alle Läufe', '<span class="meta">neueste zuerst</span>') + '<div class="group">' + rows.slice(0, 60).map((r) => {
          const s = G(r.sid), isB = r === d.best, was = !isB && d.pbs.indexOf(r) >= 0;
          const sub = [r.first != null ? '1. Schuss ' + nfx(r.first, 2) : '', r.sp.length ? 'Ø Split ' + nfx(meanOf(r.sp), 2) : '', r.shots != null && d.shotsMin !== d.shotsMax ? r.shots + ' Schuss' : ''].filter(Boolean).join(' · ');
          return '<button type="button" class="row" data-act="showSes:' + esc(r.sid) + '"><div class="main"><div class="t tf"><span>' + esc(validDate(r.date) ? WD[pd(r.date).getDay()] + ', ' + dayMon(r.date) : 'Ohne Datum') + '</span>' + (isB ? '<span class="chip ok">Bestzeit</span>' : was ? '<span class="chip">war Bestzeit</span>' : '') + '</div>' + (sub ? '<div class="s">' + esc(sub) + '</div>' : '') + '</div>' +
            '<div class="end"><div class="v">' + secs(r.t) + '</div>' + (isB ? '' : '<div class="vs">+' + nfx(r.t - d.best.t, 2) + ' s</div>') + '</div>' + I.chev + '</button>';
        }).join('') + '</div>' + (rows.length > 60 ? note('Ältere Läufe stehen in den einzelnen Terminen.') : '');
        return h;
      }
    });
  }
  function drillGoal(k, gid) {
    const d = perfData().byId.get(k + '|' + (gid || ''));
    if (!d) return;
    openForm({
      title: 'Zielzeit',
      sections: [{ fields: [{ k: 'g', l: 'Ziel für ' + d.name, type: 'num', min: 0, unit: 's', ph: 'leer = kein Ziel' }], foot: 'Gilt für ' + drillGunName(d.gid) + '. Deine Bestzeit: ' + secs(d.best.t) + '.' }],
      values: { g: d.goal },
      onSave(v) {
        const c = clone(cfg());
        const goals = Object.assign({}, c.goals || {});
        if (v.g > 0) goals[d.id] = round(v.g, 2); else delete goals[d.id];
        return save(Object.assign(c, { id: 'cfg', t: 'cfg', goals })).then(() => toast(v.g > 0 ? 'Zielzeit gespeichert' : 'Zielzeit entfernt'));
      }
    });
  }
  /* Benennt alle Läufe dieses Drills um, bei allen Waffen. Gleiche Namen werden dabei zusammengeführt. */
  function drillRename(d, onNew) {
    const hits = live('ses').map((s) => ({ s, n: runsOf(s).filter((r) => runNamed(r) && drillKey(r.name) === d.k).length })).filter((x) => x.n);
    const cnt = sum(hits, (x) => x.n);
    openForm({
      title: 'Drill umbenennen',
      sections: [{ fields: [{ k: 'name', l: 'Neuer Name', req: 1, chips: drillChips().filter((x) => drillKey(x) !== d.k) }], foot: 'Ändert den Namen in ' + plural(cnt, 'Lauf', 'Läufen') + ' aus ' + plural(hits.length, 'Termin', 'Terminen') + ', auch bei anderen Waffen. Heißt ein anderer Drill schon so, werden beide zusammengeführt.' }],
      values: { name: d.name },
      onSave(v) {
        const name = v.name.trim(), nk = drillKey(name);
        if (!runNamed({ name })) { toast('Bitte einen Drill-Namen wie „Bill Drill“ eingeben'); return false; }
        const recs = [], backups = [];
        hits.forEach((x) => {
          const s = G(x.s.id);
          if (!s) return;
          backups.push(clone(s));
          recs.push(Object.assign(clone(s), { runs: runsOf(s).map((r) => (runNamed(r) && drillKey(r.name) === d.k ? Object.assign({}, r, { name }) : r)) }));
        });
        const c = cfg(), goals = Object.assign({}, c.goals || {});
        let moved = false;
        Object.keys(goals).forEach((id) => { const p = id.split('|'); if (p[0] === d.k && nk !== d.k) { const to = nk + '|' + (p[1] || ''); if (goals[to] == null) goals[to] = goals[id]; delete goals[id]; moved = true; } });
        if (moved) { backups.push(clone(c)); recs.push(Object.assign(clone(c), { id: 'cfg', t: 'cfg', goals })); }
        if (!recs.length) return;
        if (onNew) onNew(nk + '|' + d.gid);
        return save.apply(null, recs).then(() => toast(plural(cnt, 'Lauf', 'Läufe') + ' umbenannt', 'Rückgängig', () => { if (onNew) onNew(d.id); save.apply(null, backups); }));
      }
    });
  }

  /* ---------- Lauf im Termin bearbeiten ---------- */
  function editRun(sid, idx) {
    const s = G(sid);
    if (!s) return;
    const i = +idx, r = runsOf(s)[i];
    if (!r) return;
    const n = runsOf(s).length, gids = sesGunIds(s);
    const f1 = [{ k: 'name', l: 'Drill-Name', req: 1, chips: drillChips(), hint: 'Gleicher Name und gleiche Waffe werden unter Training → Leistung verglichen.' }];
    if (n > 1) f1.push({ k: 'all', l: 'Diesen Namen allen ' + n + ' Läufen geben', type: 'toggle', hint: 'Praktisch, wenn du einen Drill mehrmals geschossen hast' });
    const sections = [{ fields: f1 }];
    if (gids.length > 1) sections.push({ h: 'Waffe', fields: [{ k: 'gid', l: 'Geschossen mit', type: 'select', missing: 'Waffe nicht mehr im Termin', opts: [['', '– nicht zugeordnet –']].concat(gids.map((g) => [g, drillGunName(g)])) }], foot: 'Der Termin hat mehrere Waffen. Ordne den Lauf zu, damit er mit der richtigen Waffe verglichen wird.' });
    openForm({
      title: 'Lauf bearbeiten',
      sections,
      values: { name: String(r.name || ''), all: false, gid: r.gid || '' },
      deleteLabel: 'Lauf löschen',
      onDelete: () => {
        const cur = G(sid);
        if (!cur || !runsOf(cur)[i]) return;
        const backup = clone(cur);
        save(Object.assign(clone(cur), { runs: runsOf(cur).filter((_, k) => k !== i) })).then(() => toast('Lauf gelöscht', 'Rückgängig', () => save(backup)));
      },
      onSave(v) {
        const cur = G(sid);
        if (!cur || !runsOf(cur)[i]) return;
        const name = v.name.trim(), before = pbSnapshot(), changed = [];
        const runs = runsOf(cur).map((x, j) => {
          if (j !== i && !v.all) return x;
          const y = Object.assign({}, x, { name });
          if (j === i && gids.length > 1) { if (v.gid) y.gid = v.gid; else delete y.gid; }
          if (name !== x.name || y.gid !== x.gid) changed.push(y);
          return y;
        });
        return save(Object.assign(clone(cur), { runs })).then((rec) => pbAfterSave(rec, changed, before, v.all ? plural(runs.length, 'Lauf', 'Läufe') + ' benannt' : 'Lauf gespeichert'));
      }
    });
  }

  /* ================= Scheibenauswertung per Foto =================
     Zwei Scheiben, Maße in mm, Ursprung oben links der Wertungsfläche (IPSC) bzw. der Scheibe (BDS), y nach unten.
     IPSC-Scheibe (IPSC Regeln, Anhang B2): Wertungsfläche 450 x 570 mm, achteckig, 5 mm Rand ohne Wertung.
       A-Zone 150 x 325 mm, C-Zone 300 x 450 mm, Rest der Wertungsfläche D.
       Ecken der A-Zone oben (y 170) sind in der Zeichnung nicht bemaßt und abgelesen.
       Wertung Minor A 5 / C 3 / D 1, Major A 5 / C 4 / D 2, Miss −10. Berührt ein Loch die Linie, zählt der höhere Wert.
     BDS-Kurzwaffenscheibe (BDS Sporthandbuch Z 9, 25 m Präzision): 550 x 550 mm, Innenzehn 25 mm, Zehn 50 mm,
       Ringe 1–9 je 25 mm breit, Spiegel (Ringe 7–10) 200 mm; Ringe 9–10 weiß, 7–8 schwarz, 1–6 weiß.
       Berührt das Geschoss den Trennkreis zum nächsthöheren Ring sichtbar, zählt der höhere Ring (A 9.02). */
  const TGT_IPSC_OUT = [[150, 0], [300, 0], [450, 190], [450, 380], [300, 570], [150, 570], [0, 380], [0, 190]];
  const TGT_IPSC_C = [[150, 0], [300, 0], [375, 190], [375, 335], [275, 450], [175, 450], [75, 335], [75, 190]];
  const TGT_IPSC_A = [[200, 25], [250, 25], [300, 170], [300, 275], [250, 350], [200, 350], [150, 275], [150, 170]];
  /* Außenkante der Pappe: Wertungsfläche um den 5-mm-Rand nach außen versetzt. */
  function polyOffset(P, d) {
    const n = P.length;
    let cx = 0, cy = 0;
    P.forEach((p) => { cx += p[0] / n; cy += p[1] / n; });
    const lines = P.map((p, i) => {
      const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
      let nx = dy / L, ny = -dx / L;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
      return { px: p[0] + nx * d, py: p[1] + ny * d, dx, dy };
    });
    return P.map((_, i) => {
      const a = lines[(i + n - 1) % n], b = lines[i];
      const den = a.dx * b.dy - a.dy * b.dx;
      const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / den;
      return [a.px + a.dx * t, a.py + a.dy * t];
    });
  }
  const TGT_IPSC_CARD = polyOffset(TGT_IPSC_OUT, 5);
  function inPoly(P, x, y) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i], b = P[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function polyDist(P, x, y) {
    let m = Infinity;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
    return m;
  }
  /* Trifft das Loch (Radius r) die Fläche oder berührt es ihre Linie? */
  const touches = (P, x, y, r) => inPoly(P, x, y) || polyDist(P, x, y) <= r;
  const BDS_C = 275;
  const TGT = {
    ipsc: {
      k: 'ipsc', name: 'IPSC-Scheibe', short: 'IPSC',
      frame: { x0: -20, y0: -20, w: 490, h: 610 },
      /* Ziehpunkte: Ecken der Pappe an der oberen und unteren Kante */
      ref: [TGT_IPSC_CARD[0], TGT_IPSC_CARD[1], TGT_IPSC_CARD[4], TGT_IPSC_CARD[5]],
      refHint: 'die vier Ecken der Pappe oben und unten',
      region: (x, y) => inPoly(TGT_IPSC_OUT, x, y) || polyDist(TGT_IPSC_OUT, x, y) <= 4,
      score(x, y, r) {
        if (touches(TGT_IPSC_A, x, y, r)) return 'A';
        if (touches(TGT_IPSC_C, x, y, r)) return 'C';
        if (touches(TGT_IPSC_OUT, x, y, r)) return 'D';
        return 'M';
      }
    },
    bds: {
      k: 'bds', name: 'BDS-Kurzwaffenscheibe', short: 'BDS',
      frame: { x0: 0, y0: 0, w: 550, h: 550 },
      /* Ziehpunkte: oben, rechts, unten, links am Außenrand des schwarzen Rings (Durchmesser 200 mm) */
      ref: [[BDS_C, BDS_C - 100], [BDS_C + 100, BDS_C], [BDS_C, BDS_C + 100], [BDS_C - 100, BDS_C]],
      refHint: 'oben, rechts, unten und links an den Außenrand des schwarzen Rings',
      region: (x, y) => Math.hypot(x - BDS_C, y - BDS_C) <= 262,
      score(x, y, r) {
        const d = Math.hypot(x - BDS_C, y - BDS_C) - r;
        if (d <= 25) return 10;
        const n = 10 - Math.ceil((d - 25) / 25 - 1e-9);
        return n >= 1 ? n : 0;
      },
      inner: (x, y, r) => Math.hypot(x - BDS_C, y - BDS_C) - r <= 12.5
    }
  };
  /* Geschossdurchmesser in mm aus dem Kaliber der Waffe. */
  const TGT_CALS = [['9,0', '9 mm'], ['9,1', '.38/.357'], ['10,2', '.40/10 mm'], ['11,5', '.45'], ['5,7', '.22']];
  function tgtBd(cal) {
    const c = String(cal || '').toLowerCase();
    if (/\.?22\b|5[,.]6/.test(c)) return 5.7;
    if (/\.?45|11[,.]43/.test(c)) return 11.5;
    if (/\.?40\b|10\s?mm|10[,.]2/.test(c)) return 10.2;
    if (/\.?38|\.?357|9[,.]1/.test(c)) return 9.1;
    return 9;
  }
  /* Wertung einer Auswertung (Treffer in mm). */
  function tgtScore(t) {
    const def = TGT[t.kind] || TGT.ipsc, r = (+t.bd || 9) / 2, hits = Array.isArray(t.hits) ? t.hits : [];
    if (def.k === 'ipsc') {
      const z = { A: 0, C: 0, D: 0, M: 0 };
      hits.forEach((h) => { z[def.score(h[0], h[1], r)]++; });
      const onT = z.A + z.C + z.D, shots = +t.shots > 0 ? Math.max(+t.shots, hits.length) : hits.length;
      const miss = z.M + Math.max(0, shots - hits.length), maj = t.pf === 'major';
      const pts = z.A * 5 + z.C * (maj ? 4 : 3) + z.D * (maj ? 2 : 1) - miss * 10;
      const time = +t.time > 0 ? +t.time : null;
      return { kind: 'ipsc', A: z.A, C: z.C, D: z.D, miss, hits: onT, shots, pts, hf: time ? Math.max(0, pts) / time : null, aPct: onT ? (z.A / onT) * 100 : null, time };
    }
    const rings = hits.map((h) => def.score(h[0], h[1], r));
    const x = hits.filter((h) => def.inner(h[0], h[1], r)).length;
    const shots = +t.shots > 0 ? Math.max(+t.shots, hits.length) : hits.length;
    const s = sum(rings, (v) => v), cnt = new Array(11).fill(0);
    rings.forEach((v) => cnt[v]++);
    cnt[0] += Math.max(0, shots - hits.length);
    return { kind: 'bds', rings, sum: s, x, shots, avg: shots ? s / shots : null, cnt, miss: cnt[0] };
  }
  const tgtZoneOf = (t, h) => (TGT[t.kind] || TGT.ipsc).score(h[0], h[1], (+t.bd || 9) / 2);

  /* ---------- Bildverarbeitung ---------- */
  /* Projektive Abbildung aus vier Punktpaaren (Scheibe in mm → Bild in px). */
  function tgtHomog(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const x = src[i][0], y = src[i][1], X = dst[i][0], Y = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); b.push(X);
      A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b.push(Y);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        if (!f) continue;
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  const hApply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  /* Entzerrt das Foto auf die Scheibe: S Pixel je mm, Ausschnitt frame (mm). */
  function tgtRectify(src, H, fr, S) {
    const W = Math.round(fr.w * S), Hh = Math.round(fr.h * S), out = new Uint8ClampedArray(W * Hh * 4);
    const sd = src.data, sw = src.width, sh = src.height;
    for (let j = 0; j < Hh; j++) {
      const y = fr.y0 + (j + 0.5) / S;
      for (let i = 0; i < W; i++) {
        const x = fr.x0 + (i + 0.5) / S;
        const w = H[6] * x + H[7] * y + H[8];
        const X = (H[0] * x + H[1] * y + H[2]) / w - 0.5, Y = (H[3] * x + H[4] * y + H[5]) / w - 0.5;
        const o = (j * W + i) * 4;
        if (!(X >= 0 && Y >= 0 && X < sw - 1 && Y < sh - 1)) { out[o] = out[o + 1] = out[o + 2] = 128; out[o + 3] = 255; continue; }
        const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * sw + x0) * 4, q = p + sw * 4;
        for (let c = 0; c < 3; c++) {
          const a = sd[p + c] + (sd[p + 4 + c] - sd[p + c]) * fx, bb = sd[q + c] + (sd[q + 4 + c] - sd[q + c]) * fx;
          out[o + c] = a + (bb - a) * fy;
        }
        out[o + 3] = 255;
      }
    }
    return { data: out, width: W, height: Hh };
  }
  function grayOf(img) {
    const n = img.width * img.height, g = new Float32Array(n), d = img.data;
    for (let i = 0; i < n; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return g;
  }
  /* Fensterzählung je Zeile/Spalte für Erosion und Dilatation mit quadratischem Fenster. */
  function morph(bin, W, Hh, r, erode) {
    if (r < 1) return bin;
    /* Am Bildrand zählt nur der Teil des Fensters im Bild. */
    const tmp = new Uint8Array(W * Hh), out = new Uint8Array(W * Hh);
    for (let j = 0; j < Hh; j++) {
      let c = 0;
      const row = j * W;
      for (let i = -r; i < W + r; i++) {
        const a = i + r, b = i - r - 1;
        if (a < W && a >= 0) c += bin[row + a];
        if (b >= 0 && b < W) c -= bin[row + b];
        if (i >= 0 && i < W) {
          if (erode) { const lo = Math.max(0, i - r), hi = Math.min(W - 1, i + r); tmp[row + i] = c === hi - lo + 1 ? 1 : 0; }
          else tmp[row + i] = c > 0 ? 1 : 0;
        }
      }
    }
    for (let i = 0; i < W; i++) {
      let c = 0;
      for (let j = -r; j < Hh + r; j++) {
        const a = j + r, b = j - r - 1;
        if (a < Hh && a >= 0) c += tmp[a * W + i];
        if (b >= 0 && b < Hh) c -= tmp[b * W + i];
        if (j >= 0 && j < Hh) {
          if (erode) { const lo = Math.max(0, j - r), hi = Math.min(Hh - 1, j + r); out[j * W + i] = c === hi - lo + 1 ? 1 : 0; }
          else out[j * W + i] = c > 0 ? 1 : 0;
        }
      }
    }
    return out;
  }
  function ringClass(g, W, Hh, S, fr, th, reg) {
    const N = 180, rin = new Float32Array(N), rout = new Float32Array(N);
    const val = (x, y) => {
      const X = (x - fr.x0) * S - 0.5, Y = (y - fr.y0) * S - 0.5;
      if (!(X >= 0 && Y >= 0 && X < W - 1 && Y < Hh - 1)) return 255;
      const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, o = y0 * W + x0;
      const a = g[o] + (g[o + 1] - g[o]) * fx, b = g[o + W] + (g[o + W + 1] - g[o + W]) * fx;
      return a + (b - a) * fy;
    };
    let bad = 0;
    for (let k = 0; k < N; k++) {
      const c = Math.cos((2 * Math.PI * k) / N), s = Math.sin((2 * Math.PI * k) / N), prof = [];
      for (let r = 20; r <= 130; r += 0.5) prof.push(val(BDS_C + r * c, BDS_C + r * s) < th ? 1 : 0);
      const at = (i) => 20 + i * 0.5, run = (i, v) => { for (let j = i; j < i + 6 && j < prof.length; j++) if (prof[j] !== v) return false; return true; };
      let a = -1, b = -1;
      for (let i = 0; i < prof.length; i++) if (prof[i] === 1 && at(i) >= 30 && at(i) <= 75 && run(i, 1)) { a = i; break; }
      if (a >= 0) for (let i = a + 6; i < prof.length; i++) if (prof[i] === 0 && at(i) >= 75 && run(i, 0)) { b = i; break; }
      if (a < 0 || b < 0) { bad++; rin[k] = NaN; rout[k] = NaN; continue; }
      rin[k] = at(a) - 0.25; rout[k] = at(b) - 0.25;
    }
    if (bad > N * 0.4) return null;
    const med = (arr) => {
      const out = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        const w = [];
        for (let d = -8; d <= 8; d++) { const v = arr[(k + d + N) % N]; if (!Number.isNaN(v)) w.push(v); }
        w.sort((x, y) => x - y);
        out[k] = w.length ? w[(w.length / 2) | 0] : NaN;
      }
      return out;
    };
    const ri = med(rin), ro = med(rout);
    const cls = new Uint8Array(W * Hh);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const q = j * W + i;
      if (!reg[q]) continue;
      const x = fr.x0 + (i + 0.5) / S - BDS_C, y = fr.y0 + (j + 0.5) / S - BDS_C, r = Math.hypot(x, y);
      if (r < 25 || r > 135) continue;
      let k = Math.round(((Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / N)) % N;
      const a = Number.isNaN(ri[k]) ? 50 : ri[k], b = Number.isNaN(ro[k]) ? 100 : ro[k];
      cls[q] = r >= a && r <= b ? 1 : 0;
    }
    return cls;
  }
  function majority(b, m, W, Hh, r) {
    const W1 = W + 1, S = new Int32Array(W1 * (Hh + 1)), out = new Uint8Array(W * Hh);
    for (let j = 0; j < Hh; j++) { let rs = 0; for (let i = 0; i < W; i++) { rs += b[j * W + i]; S[(j + 1) * W1 + i + 1] = S[j * W1 + i + 1] + rs; } }
    for (let j = 0; j < Hh; j++) {
      const y0 = Math.max(0, j - r), y1 = Math.min(Hh, j + r + 1);
      for (let i = 0; i < W; i++) {
        if (!m[j * W + i]) continue;
        const x0 = Math.max(0, i - r), x1 = Math.min(W, i + r + 1);
        const c = S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0];
        out[j * W + i] = c * 2 > (y1 - y0) * (x1 - x0) ? 1 : 0;
      }
    }
    return out;
  }
  const mOpen = (b, W, H, r) => morph(morph(b, W, H, r, true), W, H, r, false);
  const mClose = (b, W, H, r) => morph(morph(b, W, H, r, false), W, H, r, true);
  function otsu(g, mask) {
    const hist = new Float64Array(256);
    let n = 0;
    for (let i = 0; i < g.length; i += 2) if (!mask || mask[i]) { hist[Math.max(0, Math.min(255, g[i] | 0))]++; n++; }
    let sumAll = 0;
    for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let wB = 0, sB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sB += t * hist[t];
      const mB = sB / wB, mF = (sumAll - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = t; }
    }
    return th;
  }
  /* Mittelwert der Umgebung, nur über Pixel derselben Klasse (keine Kanten an Ringgrenzen). */
  function maskedBlur(g, m, W, Hh, r) {
    const W1 = W + 1, S = new Float64Array(W1 * (Hh + 1)), C = new Float64Array(W1 * (Hh + 1)), out = new Float32Array(W * Hh);
    for (let j = 0; j < Hh; j++) {
      let rs = 0, rc = 0;
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (m[k]) { rs += g[k]; rc++; }
        S[(j + 1) * W1 + i + 1] = S[j * W1 + i + 1] + rs;
        C[(j + 1) * W1 + i + 1] = C[j * W1 + i + 1] + rc;
      }
    }
    for (let j = 0; j < Hh; j++) {
      const y0 = Math.max(0, j - r), y1 = Math.min(Hh, j + r + 1);
      for (let i = 0; i < W; i++) {
        const x0 = Math.max(0, i - r), x1 = Math.min(W, i + r + 1);
        const c = C[y1 * W1 + x1] - C[y0 * W1 + x1] - C[y1 * W1 + x0] + C[y0 * W1 + x0];
        out[j * W + i] = c ? (S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0]) / c : g[j * W + i];
      }
    }
    return out;
  }
  function madSigma(diff, mask, cls, want) {
    const v = [];
    for (let i = 0; i < diff.length; i += 3) if (mask[i] && cls[i] === want) v.push(Math.abs(diff[i]));
    if (v.length < 50) return 12;
    v.sort((a, b) => a - b);
    return Math.max(3, v[(v.length / 2) | 0] * 1.4826);
  }
  /* Sucht Einschüsse im entzerrten Bild. Ergebnis: Treffermitten in mm. */
  function tgtDetect(rect, def, fr, S, bd) {
    const W = rect.width, Hh = rect.height, n = W * Hh;
    const rpx = (bd / 2) * S, A1 = Math.PI * rpx * rpx;
    const g0 = grayOf(rect), g = new Float32Array(n);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      let s = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < W && y < Hh) { s += g0[y * W + x]; c++; } }
      g[j * W + i] = s / c;
    }
    const reg = new Uint8Array(n);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) reg[j * W + i] = def.region(fr.x0 + (i + 0.5) / S, fr.y0 + (j + 0.5) / S) ? 1 : 0;
    /* Klassen: 0 hell, 1 dunkel (schwarzer Ring der BDS-Scheibe). Löcher selbst ändern die Klasse nicht. */
    let cls = new Uint8Array(n);
    if (def.k === 'bds') {
      const th = otsu(g, reg);
      for (let i = 0; i < n; i++) cls[i] = reg[i] && g[i] < th ? 1 : 0;
      /* Innen- und Außenkante des schwarzen Rings je Richtung messen; der Median über Nachbarrichtungen
         blendet Löcher an der Kante aus. Notfalls Mehrheitsfilter. */
      cls = ringClass(g, W, Hh, S, fr, th, reg) || majority(cls, reg, W, Hh, Math.max(3, Math.round(rpx * 1.8)));
    }
    const m0 = new Uint8Array(n), m1 = new Uint8Array(n);
    for (let i = 0; i < n; i++) { if (reg[i]) { if (cls[i]) m1[i] = 1; else m0[i] = 1; } }
    const Rb = Math.max(6, Math.round(rpx * 5));
    const b0 = maskedBlur(g, m0, W, Hh, Rb), b1 = def.k === 'bds' ? maskedBlur(g, m1, W, Hh, Rb) : null;
    const diff = new Float32Array(n);
    for (let i = 0; i < n; i++) diff[i] = g[i] - (cls[i] ? b1[i] : b0[i]);
    const s0 = madSigma(diff, reg, cls, 0), s1 = madSigma(diff, reg, cls, 1);
    const T0 = Math.max(16, 4 * s0), T1 = Math.max(16, 4 * s1);
    /* Am Übergang Schwarz/Weiß ist das Bild unscharf: dort keine Suche (schmaler Streifen). */
    let edge = null;
    if (def.k === 'bds') {
      const eb = Math.max(1, Math.round(rpx * 0.25)), a = morph(cls, W, Hh, eb, true), inv = new Uint8Array(n);
      for (let i = 0; i < n; i++) inv[i] = cls[i] ? 0 : 1;
      const b = morph(inv, W, Hh, eb, true);
      edge = new Uint8Array(n);
      for (let i = 0; i < n; i++) edge[i] = a[i] || b[i] ? 0 : 1;
    }
    let cand = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!reg[i] || (edge && edge[i])) continue;
      if (cls[i]) cand[i] = diff[i] > T1 ? 1 : 0;
      else cand[i] = diff[i] < -T0 || (def.k === 'ipsc' && diff[i] > T0 * 1.4) ? 1 : 0;
    }
    cand = mOpen(cand, W, Hh, Math.max(1, Math.round(rpx * 0.35)));
    /* Zusammenhängende Flecken */
    const lab = new Int32Array(n), stack = new Int32Array(n), hits = [], comps = [];
    let L = 0;
    for (let s = 0; s < n; s++) {
      if (!cand[s] || lab[s]) continue;
      L++;
      let sp = 0, area = 0, minx = W, maxx = 0, miny = Hh, maxy = 0;
      const px = [];
      stack[sp++] = s; lab[s] = L;
      while (sp) {
        const k = stack[--sp], x = k % W, y = (k / W) | 0;
        area++; px.push(k);
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0 && cand[k - 1] && !lab[k - 1]) { lab[k - 1] = L; stack[sp++] = k - 1; }
        if (x < W - 1 && cand[k + 1] && !lab[k + 1]) { lab[k + 1] = L; stack[sp++] = k + 1; }
        if (y > 0 && cand[k - W] && !lab[k - W]) { lab[k - W] = L; stack[sp++] = k - W; }
        if (y < Hh - 1 && cand[k + W] && !lab[k + W]) { lab[k + W] = L; stack[sp++] = k + W; }
      }
      if (area < A1 * 0.25) continue;
      const bw = maxx - minx + 1, bh = maxy - miny + 1;
      comps.push({ px, area, bw, bh, fill: area / (bw * bh), asp: Math.max(bw, bh) / Math.min(bw, bh) });
    }
    /* Typische Fläche eines einzelnen Lochs (mit Schmauchrand) aus den runden Flecken dieses Bildes */
    const singles = comps.filter((c) => c.asp < 1.25 && c.fill > 0.62 && c.area < A1 * 4).map((c) => c.area).sort((a, b) => a - b);
    const one = singles.length >= 3 ? Math.max(A1 * 0.6, singles[(singles.length / 2) | 0]) : A1;
    for (const cp of comps) {
      const { px, area, bw, bh, fill, asp } = cp;
      const k = area > one * 1.6 ? Math.min(6, Math.round(area / one)) : 1;
      if (k === 1 && (asp > 2.6 || fill < 0.4)) continue;
      if (k > 1 && (fill < 0.3 || Math.max(bw, bh) > Math.sqrt(one / Math.PI) * 2 * (k + 1.5))) continue;
      if (k === 1) {
        let sx = 0, sy = 0;
        px.forEach((q) => { sx += q % W; sy += (q / W) | 0; });
        hits.push([fr.x0 + (sx / area + 0.5) / S, fr.y0 + (sy / area + 0.5) / S, area]);
        continue;
      }
      /* Überlappende Löcher: k-Means über die Pixel */
      let mx = 0, my = 0;
      px.forEach((q) => { mx += q % W; my += (q / W) | 0; });
      mx /= area; my /= area;
      const cs = [];
      for (let c = 0; c < k; c++) {
        let bq = px[0], bdd = -1;
        px.forEach((q) => {
          const x = q % W, y = (q / W) | 0;
          const d2 = cs.length ? Math.min.apply(null, cs.map((cc) => (cc[0] - x) * (cc[0] - x) + (cc[1] - y) * (cc[1] - y))) : (x - mx) * (x - mx) + (y - my) * (y - my);
          if (d2 > bdd) { bdd = d2; bq = q; }
        });
        cs.push([bq % W, (bq / W) | 0]);
      }
      for (let it = 0; it < 10; it++) {
        const acc = cs.map(() => [0, 0, 0]);
        px.forEach((q) => {
          const x = q % W, y = (q / W) | 0;
          let bi = 0, bd2 = Infinity;
          cs.forEach((c, ci) => { const d2 = (c[0] - x) * (c[0] - x) + (c[1] - y) * (c[1] - y); if (d2 < bd2) { bd2 = d2; bi = ci; } });
          acc[bi][0] += x; acc[bi][1] += y; acc[bi][2]++;
        });
        acc.forEach((a, ci) => { if (a[2]) cs[ci] = [a[0] / a[2], a[1] / a[2]]; });
      }
      cs.forEach((c) => hits.push([fr.x0 + (c[0] + 0.5) / S, fr.y0 + (c[1] + 0.5) / S, A1]));
    }
    /* Höchstens 80 Vorschläge, die deutlichsten zuerst */
    return hits.sort((a, b) => b[2] - a[2]).slice(0, 80).map((h) => [round(h[0], 1), round(h[1], 1)]);
  }
  /* Findet den schwarzen Ring der BDS-Scheibe im Foto und setzt die Ziehpunkte an seinen Rand. */
  function tgtAutoBds(src) {
    const k = Math.min(1, 480 / Math.max(src.width, src.height));
    const W = Math.max(1, Math.round(src.width * k)), Hh = Math.max(1, Math.round(src.height * k)), n = W * Hh;
    const g = new Float32Array(n);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const p = (Math.min(src.height - 1, Math.round((j + 0.5) / k)) * src.width + Math.min(src.width - 1, Math.round((i + 0.5) / k))) * 4;
      g[j * W + i] = 0.299 * src.data[p] + 0.587 * src.data[p + 1] + 0.114 * src.data[p + 2];
    }
    const th = otsu(g, null), dark = new Uint8Array(n);
    for (let i = 0; i < n; i++) dark[i] = g[i] < th ? 1 : 0;
    const lab = new Int32Array(n), st = new Int32Array(n);
    let L = 0, best = null;
    for (let s = 0; s < n; s++) {
      if (!dark[s] || lab[s]) continue;
      L++;
      let sp = 0, area = 0, x0 = W, x1 = 0, y0 = Hh, y1 = 0;
      st[sp++] = s; lab[s] = L;
      while (sp) {
        const q = st[--sp], x = q % W, y = (q / W) | 0;
        area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && dark[q - 1] && !lab[q - 1]) { lab[q - 1] = L; st[sp++] = q - 1; }
        if (x < W - 1 && dark[q + 1] && !lab[q + 1]) { lab[q + 1] = L; st[sp++] = q + 1; }
        if (y > 0 && dark[q - W] && !lab[q - W]) { lab[q - W] = L; st[sp++] = q - W; }
        if (y < Hh - 1 && dark[q + W] && !lab[q + W]) { lab[q + W] = L; st[sp++] = q + W; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (area < n * 0.004 || bw < 12 || bh < 12) continue;
      const asp = bw / bh, fill = area / (bw * bh);
      if (asp < 0.55 || asp > 1.8 || fill < 0.35 || fill > 0.85) continue;
      if (x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === Hh - 1) continue;
      const cx = ((x0 + x1) / 2) | 0, cy = ((y0 + y1) / 2) | 0;
      const ring = !dark[cy * W + cx];
      const sc = area * (ring ? 2 : 1) * (1 - Math.abs(Math.log(asp)) * 0.5) * (Math.abs(fill - 0.59) < 0.15 ? 1.4 : 1);
      if (!best || sc > best.sc) best = { sc, x0, x1, y0, y1 };
    }
    if (!best) return null;
    const f = (v) => v / k;
    const cx = f((best.x0 + best.x1 + 1) / 2), cy = f((best.y0 + best.y1 + 1) / 2);
    return [[cx, f(best.y0)], [f(best.x1 + 1), cy], [cx, f(best.y1 + 1)], [f(best.x0), cy]];
  }
  /* Feinjustierung: verschiebt die vier Punkte so, dass hell und dunkel der Scheibe am besten zum Foto passen.
     BDS: schwarzer Ring gegen die weißen Flächen innen und außen. IPSC: Pappe gegen Hintergrund am Rand. */
  function tgtSamples(def, coarse) {
    const out = [];
    if (def.k === 'bds') {
      for (let a = 0; a < 64; a++) {
        const c = Math.cos((a * Math.PI) / 32), s = Math.sin((a * Math.PI) / 32);
        [52.5, 55, 60, 75, 90, 95, 97.5].forEach((r) => out.push([BDS_C + r * c, BDS_C + r * s, 1]));
        [6, 18, 36, 44, 47.5, 102.5, 105, 110, 118].forEach((r) => out.push([BDS_C + r * c, BDS_C + r * s, 0]));
      }
      return out;
    }
    /* Paare dicht an der Schnittkante, damit das Maximum scharf ist */
    (coarse ? [[-6, 1], [-12, 1], [-20, 1], [6, 0], [12, 0], [20, 0]] : [[-1.2, 1], [-2.5, 1], [-4, 1], [-7, 1], [1.2, 0], [2.5, 0], [4, 0], [7, 0]]).forEach((o) => {
      const P = polyOffset(TGT_IPSC_CARD, o[0]);
      P.forEach((p, i) => {
        const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.round(L / 12));
        for (let k = 0; k < n; k++) out.push([p[0] + ((q[0] - p[0]) * (k + 0.5)) / n, p[1] + ((q[1] - p[1]) * (k + 0.5)) / n, o[1]]);
      });
    });
    return out;
  }
  function tgtRefine(def, src, hp0) {
    const k = Math.min(1, 1400 / Math.max(src.width, src.height));
    const W = Math.max(1, Math.round(src.width * k)), Hh = Math.max(1, Math.round(src.height * k)), g = new Float32Array(W * Hh);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const p = (Math.min(src.height - 1, Math.floor((j + 0.5) / k)) * src.width + Math.min(src.width - 1, Math.floor((i + 0.5) / k))) * 4;
      g[j * W + i] = 0.299 * src.data[p] + 0.587 * src.data[p + 1] + 0.114 * src.data[p + 2];
    }
    let smp = tgtSamples(def, true);
    const val = (x, y) => {
      if (!(x >= 0 && y >= 0 && x < W - 1 && y < Hh - 1)) return null;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = y0 * W + x0;
      const a = g[o] + (g[o + 1] - g[o]) * fx, b = g[o + W] + (g[o + W + 1] - g[o + W]) * fx;
      return a + (b - a) * fy;
    };
    const score = (hp) => {
      const H = tgtHomog(def.ref, hp);
      if (!H) return -1e9;
      let s1 = 0, q1 = 0, n1 = 0, s0 = 0, q0 = 0, n0 = 0;
      for (const p of smp) {
        const w = hApply(H, p[0], p[1]), v = val(w[0], w[1]);
        if (v == null) continue;
        if (p[2]) { s1 += v; q1 += v * v; n1++; } else { s0 += v; q0 += v * v; n0++; }
      }
      if (n1 < smp.length * 0.15 || n0 < smp.length * 0.15) return -1e9;
      const m1 = s1 / n1, m0 = s0 / n0, v1 = q1 / n1 - m1 * m1, v0 = q0 / n0 - m0 * m0;
      const d = def.k === 'bds' ? m0 - m1 : Math.abs(m0 - m1);
      return d / Math.sqrt(Math.max(4, (v0 + v1) / 2));
    };
    let hp = hp0.map((p) => [p[0] * k, p[1] * k]), best = -1e9;
    const spread = Math.max(Math.hypot(hp[0][0] - hp[2][0], hp[0][1] - hp[2][1]), Math.hypot(hp[1][0] - hp[3][0], hp[1][1] - hp[3][1]));
    /* IPSC: erst grob (weiter Fangbereich), dann fein an der Kante. BDS: ein Durchgang. */
    const passes = def.k === 'ipsc' ? [true, false] : [false];
    for (const coarse of passes) {
      smp = tgtSamples(def, coarse);
      best = score(hp);
      let step = Math.max(1, spread * (coarse ? 0.03 : 0.006)), it = 0;
      while (step > 0.15 && it < 600) {
        let moved = false;
        for (let i = 0; i < 4; i++) for (let c = 0; c < 2; c++) for (const sg of [1, -1]) {
          it++;
          const t = hp.map((p) => p.slice());
          t[i][c] += sg * step;
          const sc = score(t);
          if (sc > best + 1e-6) { best = sc; hp = t; moved = true; }
        }
        if (!moved) step /= 2;
      }
    }
    return { hp: hp.map((p) => [p[0] / k, p[1] / k]), score: best };
  }
  /* Startlage der Ziehpunkte, wenn nichts erkannt wurde: Scheibe mittig auf 80 % des Bildes. */
  function tgtDefaultHandles(def, w, h) {
    const box = def.k === 'ipsc' ? { x0: -5, y0: -5, w: 460, h: 580 } : { x0: 0, y0: 0, w: 550, h: 550 };
    const k = Math.min((w * 0.8) / box.w, (h * 0.8) / box.h), ox = (w - box.w * k) / 2 - box.x0 * k, oy = (h - box.h * k) / 2 - box.y0 * k;
    return def.ref.map((p) => [ox + p[0] * k, oy + p[1] * k]);
  }

  /* ---------- Zeichnen ---------- */
  const TGT_ZC = { A: '#16a34a', C: '#f59e0b', D: '#ef4444', M: '#6b7280' };
  const tgtRingColor = (v) => (v >= 10 ? '#16a34a' : v === 9 ? '#65a30d' : v >= 7 ? '#f59e0b' : v >= 1 ? '#ef4444' : '#6b7280');
  /* Linien der Scheibe in mm (für SVG über dem entzerrten Bild). */
  function tgtLinesSVG(def, map, sw) {
    const pts = (P) => P.map((p) => { const q = map(p[0], p[1]); return round(q[0], 1) + ',' + round(q[1], 1); }).join(' ');
    const circ = (r) => { const P = []; for (let a = 0; a < 72; a++) P.push([BDS_C + r * Math.cos((a * Math.PI) / 36), BDS_C + r * Math.sin((a * Math.PI) / 36)]); return P; };
    const line = (P, w, c) => '<polygon points="' + pts(P) + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linejoin="round"/>';
    const both = (P) => line(P, sw * 2.2, 'rgba(0,0,0,.55)') + line(P, sw, '#fff');
    if (def.k === 'ipsc') return both(TGT_IPSC_CARD) + both(TGT_IPSC_OUT) + both(TGT_IPSC_C) + both(TGT_IPSC_A);
    let h = '';
    for (let n = 1; n <= 10; n++) h += both(circ(25 + (10 - n) * 25));
    return h + both(circ(12.5));
  }
  function tgtHitsSVG(t, hits, opt) {
    const def = TGT[t.kind] || TGT.ipsc, r = (+t.bd || 9) / 2, R = Math.max(r, 5.5);
    return hits.map((h, i) => {
      const v = def.score(h[0], h[1], r), c = def.k === 'ipsc' ? TGT_ZC[v] : tgtRingColor(v);
      return '<g data-hit="' + i + '"><circle cx="' + h[0] + '" cy="' + h[1] + '" r="' + round(R, 1) + '" fill="' + c + '" fill-opacity=".28" stroke="' + c + '" stroke-width="2"/>' +
        (opt && opt.labels ? '<text x="' + h[0] + '" y="' + round(h[1] - R - 3, 1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">' + (def.k === 'ipsc' ? v : v) + '</text>' : '') + '</g>';
    }).join('');
  }
  /* Gespeicherte Auswertung: Foto mit Zonen und Treffern. */
  function tgtBoardHTML(t) {
    const ph = photosOf(t.id)[0], fr = t.frame || (TGT[t.kind] || TGT.ipsc).frame, def = TGT[t.kind] || TGT.ipsc;
    if (!ph) return '';
    return '<button type="button" class="tgt-board static" data-act="viewPhoto:' + esc(ph.id) + '" aria-label="Foto der Scheibe öffnen">' + phImg(ph, 'alt="Scheibe"') + '<svg viewBox="' + [fr.x0, fr.y0, fr.w, fr.h].join(' ') + '" preserveAspectRatio="none" aria-hidden="true">' + tgtLinesSVG(def, (x, y) => [x, y], 0.9) + tgtHitsSVG(t, Array.isArray(t.hits) ? t.hits : [], { labels: true }) + '</svg></button>';
  }
  function tgtSumHTML(t) {
    const s = tgtScore(t);
    if (s.kind === 'ipsc') {
      return '<div class="tgt-zones">' + [['A', s.A], ['C', s.C], ['D', s.D], ['Miss', s.miss]].map((z) => '<div style="--zc:' + (TGT_ZC[z[0]] || TGT_ZC.M) + '"><b>' + z[1] + '</b><span>' + z[0] + '</span></div>').join('') + '</div>';
    }
    const parts = [];
    for (let v = 10; v >= 0; v--) if (s.cnt[v]) parts.push('<div style="--zc:' + tgtRingColor(v) + '"><b>' + s.cnt[v] + '×</b><span>' + (v ? v : 'Fehler') + '</span></div>');
    return '<div class="tgt-zones">' + (parts.join('') || '<div><b>0</b><span>Treffer</span></div>') + '</div>';
  }
  function tgtTitle(t) {
    const s = tgtScore(t);
    return s.kind === 'ipsc' ? 'IPSC · ' + s.pts + ' Punkte' : 'BDS · ' + s.sum + ' Ringe';
  }
  function tgtRow(t) {
    const s = tgtScore(t), gun = G(t.gid), ph = photosOf(t.id)[0];
    const end = s.kind === 'ipsc' ? (s.hf != null ? '<div class="v">' + nfx(s.hf, 2) + '</div><div class="vs">Hit Factor</div>' : '<div class="v">' + (s.aPct != null ? n0(s.aPct) + ' %' : '–') + '</div><div class="vs">A-Anteil</div>')
      : '<div class="v">' + (s.avg != null ? nfx(s.avg, 1) : '–') + '</div><div class="vs">Ø Ring</div>';
    const sub = s.kind === 'ipsc' ? s.A + ' A · ' + s.C + ' C · ' + s.D + ' D' + (s.miss ? ' · ' + s.miss + ' Miss' : '') : plural(s.shots, 'Schuss', 'Schuss') + (s.x ? ' · ' + s.x + ' Innenzehner' : '');
    return '<button type="button" class="row" data-act="showTgt:' + esc(t.id) + '">' + (ph ? thumbImg(ph, 'class="row-img" alt=""') : '<span class="ico acc">' + I.target + '</span>') +
      '<div class="main"><div class="t">' + esc(tgtTitle(t)) + '</div><div class="s">' + esc([dayMon(t.date), sub, gun ? gun.name : ''].filter(Boolean).join(' · ')) + '</div></div><div class="end">' + end + '</div>' + I.chev + '</button>';
  }
  /* Kleiner Verlauf: ein Wert je Auswertung, die letzten 20. */
  function tgtChartSVG(list, val, fmt, label) {
    const S = list.slice(-20).filter((t) => val(t) != null), n = S.length;
    if (n < 2) return '';
    const W = 320, H = 150, L = 42, R = 8, T = 12, B = 24, vs = S.map(val);
    let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
    const X = (i) => round(L + (i * (W - R - L)) / (n - 1), 1), Y = (v) => round(T + ((hi - v) / (hi - lo)) * (H - T - B), 1);
    let h = '';
    [hi - pad, (hi + lo) / 2, lo + pad].forEach((v) => { h += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + round(Y(v) + 3.5, 1) + '" text-anchor="end">' + esc(fmt(v)) + '</text>'; });
    h += '<polyline class="ln" points="' + S.map((t, i) => X(i) + ',' + Y(val(t))).join(' ') + '"/>' + S.map((t, i) => '<circle class="bd" cx="' + X(i) + '" cy="' + Y(val(t)) + '" r="3.4"/>').join('');
    h += '<text x="' + X(0) + '" y="' + (H - 6) + '" text-anchor="start">' + esc(dayMon(S[0].date)) + '</text><text x="' + X(n - 1) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(dayMon(S[n - 1].date)) + '</text>';
    return '<svg class="pchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">' + h + '</svg>';
  }
  /* Abschnitt in „Trefferbilder“: Auswertungen mit Statistik. */
  function tgtSectionHTML() {
    const all = live('tgt').sort((a, b) => String(a.date).localeCompare(String(b.date)) || (+a.c || 0) - (+b.c || 0));
    let h = sec('Scheibenauswertung', all.length ? '<span class="meta">' + all.length + '</span>' : '');
    if (!all.length) {
      return h + '<div class="card c-sec" style="font-size:15px">Fotografiere eine IPSC- oder BDS-Scheibe. Die App findet die Einschüsse, du korrigierst per Tippen, und sie zählt A, C und D oder die Ringe.</div><div class="btns one"><button type="button" class="btn" data-act="tgtNew">' + I.camera + ' Scheibe auswerten</button></div>';
    }
    const ip = all.filter((t) => t.kind !== 'bds'), bd = all.filter((t) => t.kind === 'bds');
    if (ip.length) {
      const last = ip.slice(-10).map(tgtScore), ap = last.filter((s) => s.aPct != null), hf = last.filter((s) => s.hf != null);
      h += '<div class="card tgt-stat"><div class="tgt-stat-h">IPSC</div><div class="tiles"><div class="tile"><b>' + (ap.length ? n0(sum(ap, (s) => s.aPct) / ap.length) + ' %' : '–') + '</b><span>Ø A-Anteil</span></div><div class="tile"><b>' + (hf.length ? nfx(sum(hf, (s) => s.hf) / hf.length, 2) : '–') + '</b><span>Ø Hit Factor</span></div><div class="tile"><b>' + n0(sum(last, (s) => s.miss)) + '</b><span>Miss</span></div></div>' +
        tgtChartSVG(ip, (t) => tgtScore(t).aPct, (v) => n0(v) + ' %', 'A-Anteil je Auswertung') + '<p class="chart-sub">' + (ip.length > 10 ? 'Kacheln: die letzten 10 von ' + ip.length + ' Auswertungen.' : plural(ip.length, 'Auswertung', 'Auswertungen') + '.') + (ip.length >= 2 ? ' Verlauf: A-Anteil je Auswertung.' : '') + '</p></div>';
    }
    if (bd.length) {
      const last = bd.slice(-10).map(tgtScore), av = last.filter((s) => s.avg != null), best = bd.map(tgtScore).sort((a, b) => (b.avg || 0) - (a.avg || 0))[0];
      h += '<div class="card tgt-stat"><div class="tgt-stat-h">BDS 25 m Präzision</div><div class="tiles"><div class="tile"><b>' + (av.length ? nfx(sum(av, (s) => s.avg) / av.length, 2) : '–') + '</b><span>Ø Ring je Schuss</span></div><div class="tile"><b>' + (best && best.avg != null ? nfx(best.avg, 2) : '–') + '</b><span>Bester Schnitt</span></div><div class="tile"><b>' + n0(sum(last, (s) => s.x)) + '</b><span>Innenzehner</span></div></div>' +
        tgtChartSVG(bd, (t) => tgtScore(t).avg, (v) => nfx(v, 1), 'Ringschnitt je Auswertung') + '<p class="chart-sub">' + (bd.length > 10 ? 'Kacheln: die letzten 10 von ' + bd.length + ' Auswertungen.' : plural(bd.length, 'Auswertung', 'Auswertungen') + '.') + (bd.length >= 2 ? ' Verlauf: Ringe je Schuss.' : '') + '</p></div>';
    }
    h += '<div class="group" style="margin-top:12px">' + all.slice().reverse().slice(0, 12).map(tgtRow).join('') + '</div>';
    h += '<div class="btns one"><button type="button" class="btn" data-act="tgtNew">' + I.camera + ' Scheibe auswerten</button></div>';
    return h;
  }

  /* ---------- Ablauf: Foto → Ausrichten → Treffer → Speichern ---------- */
  const TGT_S = 2; /* Pixel je mm für die Suche */
  const TGT_SAVE_S = 1.5; /* Pixel je mm für das gespeicherte Bild */
  let TGT_ST = null;
  function tgtNew(preset) {
    preset = preset || {};
    const lastT = live('tgt').sort(byDateDesc)[0];
    const gun = G(preset.gid);
    const st = { kind: preset.kind || (lastT ? lastT.kind : 'ipsc'), bd: gun ? tgtBd(gun.cal) : lastT ? +lastT.bd || 9 : 9, preset, step: 'pick', hits: [], hist: [] };
    TGT_ST = st;
    st.entry = openSheet({
      title: 'Scheibe auswerten',
      left: { label: 'Abbrechen' },
      right: { label: 'Weiter', bold: true, fn: () => { if (st.next) st.next(); } },
      render: () => '<div class="tgt-flow" data-tgt></div>',
      mount: (root, e) => { st.entry = e; st.root = root.querySelector('[data-tgt]'); tgtGo(st, 'pick'); }
    });
    return st;
  }
  function tgtNav(st, right) {
    const rb = st.entry.wrap.querySelector('[data-sheet="right"]');
    if (rb) { rb.style.visibility = right ? 'visible' : 'hidden'; if (right) rb.textContent = right; }
  }
  function tgtGo(st, step) {
    st.step = step;
    st.next = null;
    if (step === 'pick') return tgtPick(st);
    if (step === 'align') return tgtAlign(st);
    if (step === 'mark') return tgtMark(st);
  }
  function tgtPick(st) {
    tgtNav(st, null);
    const kinds = [['ipsc', 'IPSC-Scheibe'], ['bds', 'BDS 25 m Präzision']];
    st.root.innerHTML =
      sec('Scheibe') + '<div class="hscroll">' + kinds.map((k) => '<button type="button" class="fchip" aria-pressed="' + (st.kind === k[0]) + '" data-tk="' + k[0] + '">' + k[1] + '</button>').join('') + '</div>' +
      sec('Geschossdurchmesser') + '<div class="hscroll">' + TGT_CALS.map((c) => '<button type="button" class="fchip" aria-pressed="' + (Math.abs(parseNum(c[0]) - st.bd) < 0.05) + '" data-tb="' + c[0] + '">' + c[1] + '<small>' + c[0] + ' mm</small></button>').join('') + '</div>' +
      note('Der Durchmesser zählt für Linientreffer: Berührt das Loch die Linie, gilt der höhere Wert.') +
      sec('Foto') + '<div class="card tgt-tips"><div>' + I.camera + '<span>Ganze Scheibe aufs Bild, möglichst gerade von vorn.</span></div><div>' + I.light + '<span>Gleichmäßiges Licht, kein Blitz, keine Spiegelung.</span></div><div>' + I.target + '<span>Abgeklebte Löcher stören nicht, die App sucht nur offene Löcher.</span></div></div>' +
      '<div class="btns"><button type="button" class="btn" data-tcam>' + I.camera + ' Kamera</button><button type="button" class="btn tint" data-tlib>' + I.image + ' Mediathek</button></div>';
    st.root.onclick = (ev) => {
      const k = ev.target.closest('[data-tk]');
      if (k) { st.kind = k.dataset.tk; return tgtPick(st); }
      const b = ev.target.closest('[data-tb]');
      if (b) { st.bd = parseNum(b.dataset.tb); return tgtPick(st); }
      const c = ev.target.closest('[data-tcam],[data-tlib]');
      if (c) tgtPickFile(!!c.hasAttribute('data-tcam'), (img) => tgtLoad(st, img));
    };
  }
  function tgtPickFile(camera, cb) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    if (camera) inp.setAttribute('capture', 'environment');
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      const f = (inp.files || [])[0];
      inp.remove();
      if (!f) return;
      try { cb(await readImage(f, 2200, 0.9)); } catch (e) { toast(e.message || 'Bild konnte nicht gelesen werden'); }
    });
    inp.click();
  }
  /* Bild laden, Pixel lesen, Ziehpunkte setzen. */
  function tgtLoad(st, pic) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const cx = c.getContext('2d');
        cx.drawImage(img, 0, 0);
        st.img = img; st.canvas = c;
        st.src = cx.getImageData(0, 0, c.width, c.height);
        const def = TGT[st.kind];
        let auto = def.k === 'bds' ? tgtAutoBds(st.src) : null;
        if (auto) { const r = tgtRefine(def, st.src, auto); if (r.score > 1.5) auto = r.hp; }
        st.auto = !!auto;
        st.hp = auto || tgtDefaultHandles(def, c.width, c.height);
        tgtGo(st, 'align');
        resolve(st);
      };
      img.onerror = () => { toast('Bild konnte nicht gelesen werden'); resolve(st); };
      img.src = pic.data;
    });
  }
  function tgtRefSVG(def) {
    const fr = def.k === 'ipsc' ? { x0: -15, y0: -15, w: 480, h: 600 } : { x0: 60, y0: 60, w: 430, h: 430 };
    let h = tgtLinesSVG(def, (x, y) => [x, y], 3);
    if (def.k === 'bds') h = '<circle cx="275" cy="275" r="100" fill="#111"/><circle cx="275" cy="275" r="50" fill="#fff"/>' + h;
    else h = '<polygon points="' + TGT_IPSC_CARD.map((p) => p.join(',')).join(' ') + '" fill="#c8a679"/>' + h;
    h += def.ref.map((p, i) => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="22" fill="var(--acc)"/><text x="' + p[0] + '" y="' + (p[1] + 9) + '" text-anchor="middle" font-size="26" font-weight="700" fill="#fff">' + (i + 1) + '</text>').join('');
    return '<svg class="tgt-ref" viewBox="' + [fr.x0, fr.y0, fr.w, fr.h].join(' ') + '" aria-hidden="true">' + h + '</svg>';
  }
  function tgtAlign(st) {
    const def = TGT[st.kind];
    tgtNav(st, 'Weiter');
    st.root.innerHTML = '<div class="card tgt-howto">' + tgtRefSVG(def) + '<p>Zieh die Punkte <b>1 bis 4</b> auf ' + esc(def.refHint) + '. Die weißen Linien müssen dann auf den Linien der Scheibe liegen.' + (st.auto ? ' Die Punkte sind schon am erkannten Ring gesetzt, prüf sie kurz.' : '') + '</p></div>' +
      '<div class="tgt-stage" data-stage><canvas></canvas><svg data-ov></svg><div class="tgt-loupe" data-loupe hidden><canvas width="132" height="132"></canvas></div></div>' +
      '<div class="btns"><button type="button" class="btn tint" data-tfit>' + I.sparkle + ' Einpassen</button><button type="button" class="btn" data-tfind>Treffer suchen</button></div>' +
      '<div class="btns"><button type="button" class="btn tint" data-treset>Zurücksetzen</button><button type="button" class="btn tint" data-tback>Anderes Foto</button></div>' +
      note('„Einpassen“ rückt die Punkte nach dem Foto zurecht. Setz sie dafür vorher grob an die richtigen Stellen.');
    const stage = st.root.querySelector('[data-stage]'), cv = stage.querySelector('canvas'), ov = stage.querySelector('[data-ov]'), lp = stage.querySelector('[data-loupe]'), lc = lp.querySelector('canvas');
    const W = st.canvas.width, Hh = st.canvas.height;
    cv.width = Math.min(W, 1400); cv.height = Math.round((Hh * cv.width) / W);
    cv.getContext('2d').drawImage(st.canvas, 0, 0, cv.width, cv.height);
    ov.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    const draw = () => {
      const H = tgtHomog(def.ref, st.hp), u = W / (stage.clientWidth || 360);
      let h = H ? tgtLinesSVG(def, (x, y) => hApply(H, x, y), 1.4 * u) : '';
      h += st.hp.map((p, i) => '<g><circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + 13 * u + '" fill="var(--acc)" fill-opacity=".35" stroke="#fff" stroke-width="' + 2 * u + '"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + 2.2 * u + '" fill="#fff"/><text x="' + p[0] + '" y="' + (p[1] - 17 * u) + '" text-anchor="middle" font-size="' + 15 * u + '" font-weight="700" fill="#fff" stroke="#000" stroke-width="' + 3 * u + '" paint-order="stroke">' + (i + 1) + '</text></g>').join('');
      ov.innerHTML = h;
    };
    const toImg = (ev) => { const r = cv.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * Hh]; };
    const loupe = (p) => {
      const z = 3, s = 132 / z, x = lc.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, 132, 132);
      x.drawImage(st.canvas, p[0] - s / 2, p[1] - s / 2, s, s, 0, 0, 132, 132);
      x.strokeStyle = '#ff3b30'; x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(66, 50); x.lineTo(66, 82); x.moveTo(50, 66); x.lineTo(82, 66); x.stroke();
      const r = cv.getBoundingClientRect();
      lp.style.left = ((p[0] / W) * r.width < r.width / 2 ? r.width - 142 : 10) + 'px';
    };
    let drag = -1;
    ov.addEventListener('pointerdown', (ev) => {
      const p = toImg(ev), u = W / (stage.clientWidth || 360);
      let bi = -1, bd = 34 * u;
      st.hp.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } });
      if (bi < 0) return;
      drag = bi; st.dragOff = [st.hp[bi][0] - p[0], st.hp[bi][1] - p[1]];
      ov.setPointerCapture(ev.pointerId); lp.hidden = false; loupe(st.hp[bi]); ev.preventDefault();
    });
    ov.addEventListener('pointermove', (ev) => {
      if (drag < 0) return;
      const p = toImg(ev);
      st.hp[drag] = [Math.max(0, Math.min(W, p[0] + st.dragOff[0])), Math.max(0, Math.min(Hh, p[1] + st.dragOff[1]))];
      draw(); loupe(st.hp[drag]); ev.preventDefault();
    });
    const up = () => { drag = -1; lp.hidden = true; };
    ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
    st.root.onclick = (ev) => {
      if (ev.target.closest('[data-treset]')) { st.hp = (def.k === 'bds' && tgtAutoBds(st.src)) || tgtDefaultHandles(def, W, Hh); draw(); return; }
      if (ev.target.closest('[data-tfit]')) {
        const r = tgtRefine(def, st.src, st.hp);
        if (r.score > 1.5) { st.hp = r.hp; draw(); toast('Punkte eingepasst'); } else toast('Konnte die Scheibe nicht sicher erkennen. Bitte von Hand setzen.');
        return;
      }
      if (ev.target.closest('[data-tback]')) { tgtGo(st, 'pick'); return; }
      if (ev.target.closest('[data-tfind]')) st.next();
    };
    st.next = () => tgtFind(st);
    st.redraw = draw;
    requestAnimationFrame(draw);
    draw();
  }
  /* Entzerren und Löcher suchen (dauert auf dem Handy einen Moment). */
  function tgtFind(st) {
    const def = TGT[st.kind], H = tgtHomog(def.ref, st.hp);
    if (!H) { toast('Die Punkte liegen ungünstig. Bitte neu setzen.'); return Promise.resolve(st); }
    st.root.insertAdjacentHTML('beforeend', '<div class="tgt-busy" data-busy><div class="spin"></div>Suche Einschüsse …</div>');
    return new Promise((resolve) => setTimeout(() => {
      try {
        st.H = H;
        st.frame = def.frame;
        const rect = tgtRectify(st.src, H, def.frame, TGT_S);
        st.hits = tgtDetect(rect, def, def.frame, TGT_S, st.bd);
        st.found = st.hits.length;
        st.hist = [];
        st.rectSave = tgtRectify(st.src, H, def.frame, TGT_SAVE_S);
        tgtGo(st, 'mark');
      } catch (e) { console.error(e); toast('Auswertung fehlgeschlagen: ' + (e.message || e)); const b = st.root.querySelector('[data-busy]'); if (b) b.remove(); }
      resolve(st);
    }, 30));
  }
  /* Treffer prüfen: Tippen setzt einen Treffer, Tippen auf einen Treffer entfernt ihn. */
  function tgtMark(st) {
    const def = TGT[st.kind], fr = st.frame || def.frame;
    tgtNav(st, st.edit ? 'Sichern' : 'Weiter');
    st.root.innerHTML = '<div class="tgt-sum" data-sum></div>' +
      '<div class="tgt-tools"><button type="button" class="btn sm tint" data-tzoom>' + I.search + (st.zoom ? 'Ganze Scheibe' : 'Vergrößern') + '</button><button type="button" class="btn sm tint" data-tundo' + (st.hist.length ? '' : ' disabled') + '>Rückgängig</button></div>' +
      '<div class="tgt-zoomwrap' + (st.zoom ? ' z' : '') + '" data-zw><div class="tgt-board" data-board><canvas></canvas><svg data-hv viewBox="' + [fr.x0, fr.y0, fr.w, fr.h].join(' ') + '" preserveAspectRatio="none"></svg></div></div>' +
      note((st.found != null ? 'Gefunden: ' + plural(st.found, 'Einschuss', 'Einschüsse') + '. ' : '') + 'Tippe auf ein Loch ohne Markierung, um einen Treffer zu setzen. Tippe auf eine Markierung, um sie zu entfernen.') +
      (st.edit ? '<div class="btns one"><button type="button" class="btn" data-tok>Sichern</button></div>' : '<div class="btns"><button type="button" class="btn tint" data-tre>Neu ausrichten</button><button type="button" class="btn" data-tok>Weiter</button></div>');
    const cv = st.root.querySelector('[data-board] canvas'), sv = st.root.querySelector('[data-hv]');
    cv.width = st.rectSave.width; cv.height = st.rectSave.height;
    cv.getContext('2d').putImageData(new ImageData(st.rectSave.data, st.rectSave.width, st.rectSave.height), 0, 0);
    const t = { kind: st.kind, bd: st.bd, hits: st.hits };
    const draw = () => {
      t.hits = st.hits;
      sv.innerHTML = tgtLinesSVG(def, (x, y) => [x, y], st.zoom ? 0.5 : 0.9) + tgtHitsSVG(t, st.hits, { labels: true });
      st.root.querySelector('[data-sum]').innerHTML = tgtSumHTML(t) + '<p class="tgt-sum-t">' + esc(def.k === 'ipsc' ? plural(st.hits.length, 'Treffer', 'Treffer') + ' markiert' : tgtScore(t).sum + ' Ringe · ' + plural(st.hits.length, 'Treffer', 'Treffer')) + '</p>';
      const u = st.root.querySelector('[data-tundo]'); if (u) u.disabled = !st.hist.length;
    };
    sv.addEventListener('click', (ev) => {
      const r = sv.getBoundingClientRect(), x = fr.x0 + ((ev.clientX - r.left) / r.width) * fr.w, y = fr.y0 + ((ev.clientY - r.top) / r.height) * fr.h;
      const R = Math.max(st.bd / 2, 5.5) + 2;
      let bi = -1, bd = R;
      st.hits.forEach((h, i) => { const d = Math.hypot(h[0] - x, h[1] - y); if (d <= bd) { bd = d; bi = i; } });
      st.hist.push(st.hits.slice());
      if (bi >= 0) st.hits.splice(bi, 1); else st.hits.push([round(x, 1), round(y, 1)]);
      draw();
    });
    st.root.onclick = (ev) => {
      if (ev.target.closest('[data-tzoom]')) { st.zoom = !st.zoom; return tgtMark(st); }
      if (ev.target.closest('[data-tundo]')) { if (st.hist.length) { st.hits = st.hist.pop(); draw(); } return; }
      if (ev.target.closest('[data-tre]')) { if (st.src) tgtGo(st, 'align'); else toast('Für eine gespeicherte Auswertung gibt es kein Originalfoto mehr.'); return; }
      if (ev.target.closest('[data-tok]')) st.next();
    };
    st.next = () => tgtDone(st);
    draw();
  }
  function tgtDone(st) {
    if (st.edit) {
      const t = G(st.edit);
      if (!t) return closeSheet(st.entry);
      return save(Object.assign(clone(t), { hits: st.hits.map((h) => [h[0], h[1]]) })).then(() => { toast('Treffer gespeichert'); closeSheet(st.entry); });
    }
    const c = document.createElement('canvas');
    c.width = st.rectSave.width; c.height = st.rectSave.height;
    c.getContext('2d').putImageData(new ImageData(st.rectSave.data, st.rectSave.width, st.rectSave.height), 0, 0);
    const th = document.createElement('canvas'), k = 360 / Math.max(c.width, c.height);
    th.width = Math.round(c.width * k); th.height = Math.round(c.height * k);
    th.getContext('2d').drawImage(c, 0, 0, th.width, th.height);
    const draft = { kind: st.kind, bd: st.bd, hits: st.hits.map((h) => [h[0], h[1]]), frame: st.frame, photo: { data: c.toDataURL('image/jpeg', 0.82), thumb: th.toDataURL('image/jpeg', 0.7), w: c.width, h: c.height } };
    closeSheet(st.entry);
    return tgtForm(null, Object.assign({}, st.preset || {}, { draft }));
  }
  /* Speichern: Datum, Waffe, Munition, Schüsse, Zeit, Faktor. */
  function tgtForm(t, preset) {
    const isNew = !t;
    const d = isNew ? preset.draft : null;
    const kind = isNew ? d.kind : t.kind;
    const lastT = live('tgt').filter((x) => x.kind === kind).sort(byDateDesc)[0];
    const ses = G((preset && preset.sid) || (t && t.sid));
    const runs = ses ? runsOf(ses).map(runTime).filter((x) => x != null).slice(-4) : [];
    const base = t ? clone(t) : Object.assign({ date: today(), dist: lastT ? lastT.dist : kind === 'bds' ? 25 : 10, gid: lastT && G(lastT.gid) ? lastT.gid : '', aid: lastT && G(lastT.aid) ? lastT.aid : '', pf: lastT ? lastT.pf || 'minor' : 'minor', shots: d.hits.length }, preset || {});
    delete base.draft;
    const fields2 = kind === 'ipsc'
      ? [{ k: 'shots', l: 'Abgegebene Schüsse', type: 'int', min: 0, hint: 'Schüsse ohne Treffer auf der Scheibe zählen als Miss (−10).' }, { k: 'time', l: 'Zeit', type: 'num', min: 0, unit: 's', ph: 'optional, für den Hit Factor', chips: runs.map((x) => nfx(x, 2)) }, { k: 'pf', l: 'Faktor', type: 'seg', opts: [['minor', 'Minor'], ['major', 'Major']] }]
      : [{ k: 'shots', l: 'Abgegebene Schüsse', type: 'int', min: 0, hint: 'Schüsse ohne Treffer zählen als Fehler (0 Ringe).' }];
    const cur = () => Object.assign({ kind, bd: isNew ? d.bd : t.bd, hits: isNew ? d.hits : t.hits }, {});
    openForm({
      title: isNew ? (kind === 'ipsc' ? 'IPSC-Scheibe' : 'BDS-Scheibe') : 'Auswertung bearbeiten',
      sections: [
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'gid', l: 'Waffe', type: 'select', opts: gunOpts(), missing: '– gelöschte Waffe –' }, { k: 'aid', l: 'Munition', type: 'select', opts: ammoOpts(), missing: '– gelöschte Munition –' }, { k: 'dist', l: 'Entfernung', type: 'num', min: 1, unit: 'm', chips: kind === 'bds' ? ['25'] : ['5', '10', '15', '25'] }] },
        { h: 'Wertung', fields: fields2 },
        { fields: [{ k: 'note', l: 'Notiz', type: 'textarea', ph: 'Drill, Haltung, Visier …' }] }
      ],
      tail: '<div class="calc" data-tcalc></div>',
      values: base,
      onDelete: isNew ? null : () => removeRec(t.id, 'Auswertung gelöscht', photosOf(t.id)),
      deleteLabel: 'Auswertung löschen',
      mount(root) {
        const box = root.querySelector('[data-tcalc]');
        const upd = () => {
          const v = collectFields(root, []).out;
          const s = tgtScore(Object.assign(cur(), { shots: v.shots, time: v.time, pf: v.pf }));
          box.innerHTML = s.kind === 'ipsc'
            ? '<div><span>Treffer</span><b>' + s.A + ' A · ' + s.C + ' C · ' + s.D + ' D' + (s.miss ? ' · ' + s.miss + ' Miss' : '') + '</b></div><div><span>Punkte (' + (v.pf === 'major' ? 'Major' : 'Minor') + ')</span><b>' + s.pts + '</b></div><div><span>Hit Factor</span><b>' + (s.hf != null ? nfx(s.hf, 4) : 'Zeit eingeben') + '</b></div>'
            : '<div><span>Ringe</span><b>' + s.sum + ' von ' + s.shots * 10 + '</b></div><div><span>Schnitt je Schuss</span><b>' + (s.avg != null ? nfx(s.avg, 2) : '–') + '</b></div><div><span>Innenzehner</span><b>' + s.x + '</b></div>';
        };
        root.addEventListener('input', upd); root.addEventListener('change', upd); root.addEventListener('click', () => setTimeout(upd, 0));
        upd();
      },
      onSave(v) {
        const rec = Object.assign(isNew ? { t: 'tgt', id: nid(), kind, bd: d.bd, hits: d.hits, frame: d.frame } : clone(t), { date: v.date, gid: v.gid, aid: v.aid, dist: v.dist, shots: v.shots, note: v.note });
        if (kind === 'ipsc') Object.assign(rec, { time: v.time, pf: v.pf || 'minor' });
        if (isNew && preset && preset.sid) rec.sid = preset.sid;
        const ph = isNew ? savePhotos(rec.id, [Object.assign({ kind: 'Trefferbild' }, d.photo)], 'Trefferbild') : [];
        return save.apply(null, [rec].concat(ph)).then(() => { toast('Auswertung gespeichert'); if (isNew && !(preset && preset.sid)) showTgt(rec.id); });
      }
    });
  }
  /* Treffer einer gespeicherten Auswertung nachträglich ändern (auf dem gespeicherten Bild). */
  function tgtEditHits(id) {
    const t = G(id), ph = photosOf(id)[0];
    if (!t || !ph) return;
    const img = new Image();
    img.onload = () => {
      const def = TGT[t.kind] || TGT.ipsc, fr = t.frame || def.frame;
      const c = document.createElement('canvas');
      c.width = Math.round(fr.w * TGT_SAVE_S); c.height = Math.round(fr.h * TGT_SAVE_S);
      const cx = c.getContext('2d');
      cx.drawImage(img, 0, 0, c.width, c.height);
      const st = { kind: t.kind, bd: +t.bd || 9, hits: (Array.isArray(t.hits) ? t.hits : []).filter((h) => Array.isArray(h)).map((h) => [h[0], h[1]]), hist: [], frame: fr, edit: id, rectSave: cx.getImageData(0, 0, c.width, c.height) };
      TGT_ST = st;
      st.entry = openSheet({
        title: 'Treffer bearbeiten', left: { label: 'Abbrechen' }, right: { label: 'Sichern', bold: true, fn: () => { if (st.next) st.next(); } },
        render: () => '<div class="tgt-flow" data-tgt></div>',
        mount: (root, e) => { st.entry = e; st.root = root.querySelector('[data-tgt]'); tgtMark(st); }
      });
    };
    photoData(ph).then((d) => { img.src = d; }).catch(() => toast('Foto konnte nicht geladen werden'));
  }
  function showTgt(id) {
    openSheet({
      title: 'Scheibe', live: true,
      right: { label: 'Bearbeiten', fn: () => { const t = G(id); if (t) tgtForm(t); } },
      render: (e) => {
        const t = G(id);
        if (!t) { gone(e); return ''; }
        const s = tgtScore(t), gun = G(t.gid), a = G(t.aid), ses = G(t.sid);
        let h = tgtBoardHTML(t);
        h += '<div class="sheet-title"><h3>' + esc(tgtTitle(t)) + '</h3><p>' + esc([fd(t.date), (TGT[t.kind] || TGT.ipsc).name, gun ? gun.name : ''].filter(Boolean).join(' · ')) + '</p></div>';
        h += s.kind === 'ipsc'
          ? '<div class="tiles"><div class="tile"><b>' + s.pts + '</b><span>Punkte ' + (t.pf === 'major' ? 'Major' : 'Minor') + '</span></div><div class="tile"><b>' + (s.hf != null ? nfx(s.hf, 4) : '–') + '</b><span>Hit Factor</span></div><div class="tile"><b>' + (s.aPct != null ? n0(s.aPct) + ' %' : '–') + '</b><span>A-Anteil</span></div></div>'
          : '<div class="tiles"><div class="tile"><b>' + s.sum + '</b><span>von ' + s.shots * 10 + ' Ringen</span></div><div class="tile"><b>' + (s.avg != null ? nfx(s.avg, 2) : '–') + '</b><span>Ø je Schuss</span></div><div class="tile"><b>' + s.x + '</b><span>Innenzehner</span></div></div>';
        h += sec('Treffer') + tgtSumHTML(t);
        const kv = [['Munition', a ? a.name : ''], ['Entfernung', t.dist ? nd(t.dist, 0) + ' m' : ''], ['Zeit', t.time ? nfx(+t.time, 2) + ' s' : ''], ['Schüsse', s.shots ? n0(s.shots) : ''], ['Geschoss', nfx(+t.bd || 9, 1) + ' mm']].filter((x) => x[1]);
        h += '<div class="group" style="margin-top:12px">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        if (ses) h += '<div class="group" style="margin-top:12px">' + sesRow(ses, true) + '</div>';
        if (t.note) h += sec('Notiz') + '<div class="card" style="white-space:pre-wrap;font-size:16px">' + esc(t.note) + '</div>';
        h += '<div class="btns one"><button type="button" class="btn tint" data-act="tgtHits:' + esc(id) + '">' + I.target + ' Treffer bearbeiten</button></div>';
        h += note(s.kind === 'ipsc' ? 'Wertung nach IPSC: Minor A 5, C 3, D 1, Major A 5, C 4, D 2, Miss −10. Berührt ein Loch die Linie, zählt der höhere Wert. Alle Treffer auf der Scheibe zählen, nicht nur die zwei besten.' : 'Wertung nach BDS: Berührt das Loch den Trennkreis zum höheren Ring, zählt der höhere Ring. Innenzehner zählen bei Ringgleichheit.');
        return h;
      }
    });
  }

  /* ================= Trainingsbibliothek: Inhalte =================
     Übungen und Pläne in eigenen Worten nach öffentlich beschriebenen Drills und Aussagen der Schützen.
     Richtzeiten aus US-Quellen beziehen sich auf Yards (1 yd = 0,91 m); die Meterangaben sind gerundet. */
  const TL_CATS = [
    ['basis', 'Abzug & Präzision'], ['draw', 'Ziehen & Anschlag'], ['recoil', 'Rückstoß & Doubletten'], ['trans', 'Zielwechsel'],
    ['reload', 'Nachladen & Handhabung'], ['hand', 'Einhändig'], ['move', 'Bewegung & Positionen'], ['test', 'Standards & Tests'],
    ['bds', 'BDS-Disziplinen'], ['dry', 'Trockentraining'], ['own', 'Eigene']
  ];
  const TL_LV = ['', 'Einsteiger', 'Fortgeschritten', 'Wettkampf'];
  /* d: Übung. shots = Schuss je Durchgang, reps = übliche Durchgänge, min = Minuten dafür (Schätzung mit Kleben und Laden) */
  const TL_DRILLS = [
    /* ---------- Abzug & Präzision ---------- */
    { id: 'group', n: 'Gruppenschießen', cat: 'basis', lv: 1, src: 'Klassiker, bei Ben Stoeger als „Group Shooting“', dist: '15–25 m', tgt: '1 Scheibe mit kleinem Spiegel oder Punkt', start: 'Im Anschlag, ohne Zeitdruck', shots: 5, reps: 4, min: 10,
      steps: ['5 Schuss in Ruhe auf denselben Haltepunkt.', 'Jeden Schuss ansagen: Wo stand Korn oder Punkt, als der Schuss brach?', 'Gruppe ansehen, Streukreis messen, Ursache notieren (Abzug, Griff, Atmung).'],
      par: 'Keine Zeit. Ziel: Gruppe wird von Serie zu Serie kleiner und liegt im Haltepunkt.',
      focus: 'Abzug gerade nach hinten, Visier still halten, bis der Schuss gebrochen ist. Auch gut zum Einschießen und zum Prüfen der Munition.', tags: ['BDS', 'IPSC'] },
    { id: 'balldummy', n: 'Ball & Dummy', cat: 'basis', lv: 1, src: 'Klassische Abzugsübung gegen Mucken', dist: '10–25 m', tgt: '1 Scheibe', start: 'Im Anschlag', shots: 10, reps: 2, min: 10, need: 'Exerzierpatronen (Pufferpatronen)',
      steps: ['Ein Partner lädt das Magazin gemischt mit scharfen und Exerzierpatronen, du weißt nicht, wann.', 'Jeden Schuss wie einen echten abziehen.', 'Bei einer Exerzierpatrone: zuckt die Mündung nach unten? Dann ist es Mucken (Rückstoß vorwegnehmen).', 'Nach einem Zucker 10 saubere Trockenabzüge, dann weiter.'],
      par: 'Keine Zeit. Ziel: Bei der Exerzierpatrone bewegt sich nichts außer dem Abzug.',
      focus: 'Macht sichtbar, was im Schuss verborgen bleibt. Allein: Magazin ohne Hinsehen mischen.', tags: ['BDS', 'IPSC'] },
    { id: 'wall', n: 'Wandübung', cat: 'dry', lv: 1, dry: 1, src: 'Trockenübung, verbreitet über George Harris', dist: '2–3 cm vor einer leeren Wand', tgt: 'Helle, leere Wand', start: 'Im Anschlag, Waffe entladen', shots: 0, reps: 20, min: 5,
      steps: ['Waffe entladen und prüfen, Munition aus dem Raum.', 'Mündung 2–3 cm vor die Wand, Visier ausrichten, auf Korn oder Punkt schauen.', 'Abziehen, ohne dass sich das Visier bewegt. Nachhalten.', 'Später einhändig mit starker und schwacher Hand.'],
      par: 'Keine Zeit. Ziel: 20 Abzüge ohne sichtbare Bewegung.',
      focus: 'Ohne Ziel gibt es nichts zu korrigieren, du siehst nur, ob der Abzug die Waffe bewegt.', tags: ['BDS', 'IPSC'] },
    { id: 'coin', n: 'Münze auf dem Schlitten', cat: 'dry', lv: 1, dry: 1, src: 'Trockenübung (Münz- oder Hülsenübung)', dist: 'beliebig', tgt: 'Punkt an der Wand', start: 'Im Anschlag, Waffe entladen', shots: 0, reps: 20, min: 5,
      steps: ['Münze oder leere Hülse vorn auf den Schlitten legen.', 'Zielen und abziehen.', 'Fällt die Münze, hast du gerissen.'],
      par: 'Ziel: Münze bleibt 20-mal liegen, später auch einhändig.',
      focus: 'Bei Schlagbolzenpistolen geht nur der erste Abzug, danach neu spannen.', tags: ['BDS'] },
    /* ---------- Ziehen & Anschlag ---------- */
    { id: 'firstshot', n: 'Erster Schuss aus dem Holster', cat: 'draw', lv: 1, src: 'Übliche Grundübung', dist: '7 yd (6,4 m)', tgt: '1 IPSC-Scheibe', start: 'Holster, Hände entspannt', shots: 1, reps: 10, min: 8,
      steps: ['Auf das Signal ziehen und einen Schuss in A.', 'Holstern, Zeit notieren, wiederholen.'],
      par: '2,0 s gilt als solide, im Wettkampf deutlich darunter.', focus: 'Griff im Holster fertig bauen, Waffe auf kurzem Weg ins Ziel.', timer: 1, tags: ['IPSC'] },
    { id: 'jjdraw', n: 'Ziehen gegen sinkende Zeit (nach JJ Racaza)', cat: 'dry', lv: 2, dry: 1, src: 'JJ Racaza, Trockentraining mit Timer', dist: '24 ft (7,3 m), Zielkreis 15 cm', tgt: 'Kreis 15 cm an der Wand', start: 'Holster, Hände entspannt, Waffe entladen', shots: 0, reps: 50, min: 15,
      steps: ['Par-Zeit am Timer auf 2,0 s stellen (Signal bis Abzug).', 'Ziehen und vor dem zweiten Signal mit ruhigem Visierbild abziehen.', 'Zeit in Schritten senken, bis es nicht mehr sauber geht.', 'Dann etwa 10 % langsamer stellen und viele Wiederholungen in diesem Tempo machen.', 'Später: alles schnell, nur den Abzug bewusst ruhig, Abzugszeitpunkt variieren.'],
      par: 'Racaza kam so von 2 s über 1 s auf etwa 0,7 s, mit sauberem Bild auf 15 cm in rund 7 m.',
      focus: 'Erst sauber, dann schnell. Racaza warnt: Wer im Trockentraining nur auf Tempo geht, trifft später schlecht.', tags: ['IPSC'] },
    { id: 'jjindex', n: 'Griff und Punkt finden (nach JJ Racaza)', cat: 'dry', lv: 1, dry: 1, src: 'JJ Racaza, Trockenkurs', dist: 'beliebig', tgt: 'Punkt an der Wand', start: 'Bereit oder Holster, Waffe entladen', shots: 0, reps: 20, min: 5,
      steps: ['Waffe präsentieren, Punkt in die Mitte, Hände fest zudrücken: Was macht der Punkt?', 'Augen schließen, präsentieren, Augen öffnen: Wo steht der Punkt?', 'Griff so lange anpassen, bis der Punkt ohne Suchen dasteht.'],
      par: 'Ziel: Punkt steht nach dem Öffnen der Augen im Fenster.', focus: 'Erst die Spannung im Griff aufbauen, dann den Punkt suchen. Nicht mit den Augen korrigieren.', tags: ['IPSC'] },
    /* ---------- Rückstoß & Doubletten ---------- */
    { id: 'doubles', n: 'Doubles', cat: 'recoil', lv: 1, src: 'Ben Stoeger, sein wichtigster Live-Drill', dist: '3–25 yd (3–23 m)', tgt: '1 IPSC-Scheibe', start: 'Holster, Hände entspannt', shots: 2, reps: 8, min: 10,
      steps: ['Ziehen und zwei schnelle Schüsse (Doublette) in A.', 'Den zweiten Schuss nicht neu bestätigen, im festen Rhythmus schießen.', 'Hinsehen: Was hat das Visier zwischen den Schüssen gemacht?', 'Stoeger schießt gern vier Doubletten hintereinander.'],
      par: 'Ziehen + 2 Schuss: 3 yd 1,0 s · 5 yd 1,1 · 7 yd 1,2 · 10 yd 1,3 · 15 yd 1,5 · 20 yd 1,8 · 25 yd 2,0 · 50 yd 3,0 s (Stoeger, Skills and Drills Reloaded).',
      focus: 'Keine Leistungsprüfung: Ursache und Wirkung verbinden. Liegen die Splits sauber um 0,20 s, ein paar Meter zurück.', timer: 1, tags: ['IPSC'] },
    { id: 'bill', n: 'Bill Drill', cat: 'recoil', lv: 1, src: 'Bill Wilson', dist: '7 yd (6,4 m)', tgt: '1 IPSC-Scheibe', start: 'Holster, Hände entspannt', shots: 6, reps: 4, min: 8,
      steps: ['Ziehen und 6 Schuss so schnell, wie alle in A bleiben.', 'Zeit und Treffer notieren.'],
      par: 'Alle 6 in A: 3,5–5,0 s solide, 2,5–3,5 s Wettkampf, unter 2,0 s Spitze.',
      focus: 'Griff und Rückstoßkontrolle. Bei Stoeger auch auf weitere Entfernung, dort ist ein C in Ordnung.', timer: 1, tags: ['IPSC'] },
    { id: 'fivebyfive', n: '5×5', cat: 'recoil', lv: 1, src: 'Gila Hayes, über Claude Werner', dist: '5 yd (4,6 m)', tgt: 'Kreis 5 Zoll (13 cm)', start: 'Bereit oder Holster', shots: 5, reps: 5, min: 8,
      steps: ['5 Schuss in den Kreis in höchstens 5 s.', 'Fünfmal, also 25 Schuss.'],
      par: 'Alle 25 im Kreis, jede Serie unter 5 s.', focus: 'Tempo finden, bei dem jeder Schuss noch sitzt.', timer: 1, tags: [] },
    /* ---------- Zielwechsel ---------- */
    { id: 'blake', n: 'Blake Drill', cat: 'trans', lv: 2, src: 'Benannt nach Blake Miguez, bekannt über Ben Stoeger', dist: '5–15 yd (4,6–14 m)', tgt: '3 IPSC-Scheiben nebeneinander (etwa 1 m Abstand ist üblich)', start: 'Holster, Hände entspannt', shots: 6, reps: 6, min: 10,
      steps: ['Ziehen und je 2 Schuss auf jede Scheibe.', 'Die Augen zuerst genau auf die Stelle der nächsten Scheibe, die Waffe folgt.'],
      par: '5 yd 1,8 s · 7 yd 2,0 · 10 yd 2,2 · 15 yd 2,5 s (Stoeger). Treffer: A und knappe C.',
      focus: 'Sehr schnelle Zielwechsel. Stoeger: Schüsse im festen Tempo abgeben und die Arbeit in die Bewegung zwischen den Scheiben legen.', timer: 1, tags: ['IPSC'] },
    { id: 'accel', n: 'Accelerator', cat: 'trans', lv: 2, src: 'Ben Stoeger', dist: '7, 15 und 25 yd (6, 14 und 23 m)', tgt: '3 IPSC-Scheiben auf 7, 15 und 25 yd, seitlich etwa 1 yd versetzt', start: 'Hände entspannt an den Seiten', shots: 12, reps: 3, min: 10,
      steps: ['Je 2 Schuss auf jede Scheibe, Nachladen, wieder je 2.', 'Nah schnell und mit wenig Bestätigung, weit mit klarem Visierbild.'],
      par: '8 s, gewertet mit IPSC-Punkten von 60: 48 bestanden, 54 gut, 60 sauber.',
      focus: 'Gänge wechseln: Sind deine Splits auf der nahen Scheibe genauso langsam wie auf der weiten, stimmt etwas nicht.', timer: 1, tags: ['IPSC'] },
    { id: 'changeup', n: 'Distance Changeup', cat: 'trans', lv: 2, src: 'Ben Stoeger', dist: '5 und 15 yd (4,6 und 14 m)', tgt: '1 Scheibe auf 15 yd, davor 2 Scheiben auf 5 yd, 2 yd auseinander, die weite mittig dahinter', start: 'Hände entspannt an den Seiten', shots: 6, reps: 5, min: 8,
      steps: ['Je 2 Schuss auf jede Scheibe.', 'Reihenfolge wechseln: nah-weit-nah oder von außen nach innen.'],
      par: 'Eigene Bestzeit mit A-Treffern auf der weiten Scheibe.', focus: 'Zwischen leichten und schweren Zielen umschalten, ohne zu stocken.', timer: 1, tags: ['IPSC'] },
    { id: 'elprez', n: 'El Presidente', cat: 'test', lv: 2, src: 'Jeff Cooper', dist: '10 yd (in Europa meist 10 m)', tgt: '3 IPSC-Scheiben, je 1 yd auseinander', start: 'Rücken zu den Scheiben, Hände über den Schultern', shots: 12, reps: 2, min: 8,
      steps: ['Auf das Signal umdrehen und ziehen.', 'Je 2 Schuss auf jede Scheibe.', 'Nachladen.', 'Wieder je 2 Schuss auf jede Scheibe.'],
      par: 'Klassisch 10 s mit allen Treffern in A, Wettkampfschützen unter 7 s.', focus: 'Drehung, Ziehen, Zielwechsel und Nachladen in einem Ablauf.', timer: 1, tags: ['IPSC'] },
    { id: 'eg4', n: '4 Ziele frei, 5 Durchgänge (nach Eric Grauffel)', cat: 'trans', lv: 3, src: 'Eric Grauffel, Trockentraining-Drill', dist: '5–15 m gemischt', tgt: '4 Scheiben in unterschiedlichen Abständen', start: 'Holster', shots: 8, reps: 5, min: 12,
      steps: ['4 Ziele in beliebiger Reihenfolge, Nachladen.', '4 Ziele, Nachladen, 4 Ziele, Nachladen.', '4 Ziele nur starke Hand, Nachladen.', '4 Ziele nur schwache Hand.', 'Bei jedem Lauf eine andere Reihenfolge wählen.'],
      par: 'Keine Zeit vorgegeben. Trocken: je Ziel ein Abzug. Scharf: je Ziel 2 Schuss, also 8 je Abschnitt und 40 für den ganzen Lauf.',
      focus: 'Grauffel schießt nie zweimal gleich: neue Reihenfolge, neue Entscheidungen, kein Auswendiglernen.', timer: 1, tags: ['IPSC'] },
    /* ---------- Nachladen & Handhabung ---------- */
    { id: 'onereload', n: '1-Reload-1', cat: 'reload', lv: 1, src: 'Übliche Wettkampfübung', dist: '7 yd (6,4 m)', tgt: '1 IPSC-Scheibe', start: 'Bereit, Waffe mit nur einer Patrone geladen', shots: 2, reps: 8, min: 8,
      steps: ['Einen Schuss, Waffe bleibt offen.', 'Nachladen.', 'Einen Schuss.'],
      par: 'Beide in A unter 4 s. Fortgeschrittene messen nur den Split über das Nachladen.', focus: 'Blick bleibt am Ziel, das Magazin kommt zur Waffe in Augenhöhe.', timer: 1, tags: ['IPSC'] },
    { id: 'doublereload', n: 'Doublette – Nachladen – Doublette', cat: 'reload', lv: 2, src: 'Ben Stoeger („Four Aces“)', dist: '7–10 yd (6–9 m)', tgt: '1 IPSC-Scheibe', start: 'Holster, Hände entspannt', shots: 4, reps: 6, min: 8,
      steps: ['Ziehen, 2 Schuss.', 'Nachladen.', '2 Schuss.'], par: 'Eigene Bestzeit, alle in A.', focus: 'Misst Ziehen und Nachladen zugleich.', timer: 1, tags: ['IPSC'] },
    /* ---------- Einhändig ---------- */
    { id: 'sho', n: 'Nur starke Hand', cat: 'hand', lv: 2, src: 'Übliche Übung, bei Christian Sailer fester Abschluss jedes Trainings', dist: '7 yd (6,4 m)', tgt: '1 IPSC-Scheibe', start: 'Bereit', shots: 5, reps: 4, min: 8,
      steps: ['Waffe nur in der starken Hand, 5 Schuss.', 'Sailer legt 3–4 Magazine für einhändiges Schießen an das Ende jedes Trainings.'],
      par: '5 Schuss in A in 5 s.', focus: 'Fester Griff, Handgelenk gesperrt. Einhändig entscheidet im Match oft über Platzierungen.', timer: 1, tags: ['IPSC'] },
    { id: 'who', n: 'Nur schwache Hand', cat: 'hand', lv: 2, src: 'Übliche Übung, bei Christian Sailer fester Abschluss', dist: '5–7 m', tgt: '1 IPSC-Scheibe', start: 'Bereit, Waffe in der schwachen Hand', shots: 5, reps: 4, min: 8,
      steps: ['Waffe in die schwache Hand übergeben.', '5 Schuss in A.'], par: 'Erst sauber, dann Zeit messen.', focus: 'Der Treffpunkt wandert oft zur Seite: früh merken und Griff anpassen.', timer: 1, tags: ['IPSC'] },
    /* ---------- Bewegung & Positionen ---------- */
    { id: 'positions', n: 'Positionswechsel mit Abgang', cat: 'move', lv: 2, src: 'Prinzip „Easy Exit / Hard Exit“ nach Ben Stoeger, Aufbau eigen', dist: '7–12 m', tgt: '3 Scheiben, 2 Schießpositionen 4–5 m auseinander', start: 'Position A, Holster', shots: 12, reps: 4, min: 12,
      steps: ['Von A je 2 Schuss auf alle Scheiben.', 'Hard Exit: nach dem letzten Schuss sofort explosiv los.', 'In B schussbereit ankommen, je 2 Schuss.', 'Easy Exit: beim Verlassen von A schon schießen, wenn die Scheiben nah sind.'],
      par: 'Eigene Bestzeit, Treffer zählen mit.', focus: 'Die Zeit liegt im Ein- und Aussteigen der Position, nicht im Laufen dazwischen.', timer: 1, tags: ['IPSC'] },
    { id: 'kneel', n: 'Knien und Liegen', cat: 'move', lv: 2, src: 'Übliche IPSC-Grundtechnik', dist: '10–15 m', tgt: '2 Scheiben, eine teilweise verdeckt', start: 'Stehend, Holster', shots: 4, reps: 4, min: 10,
      steps: ['Ziehen beim Abknien, 2 Schuss je Scheibe.', 'Variante: liegend unter einer Barrikade.'], par: 'Eigene Bestzeit.', focus: 'Waffe zeigt beim Abknien sicher nach vorn, Finger aus dem Abzug.', timer: 1, tags: ['IPSC'] },
    { id: 'coldstart', n: 'Kaltstart wie im Match (nach Christian Sailer)', cat: 'move', lv: 2, src: 'Christian Sailer, IPSC-Weltmeister 2022', dist: 'nach Aufbau', tgt: 'Kleine Stage mit 2–3 Positionen', start: 'Wie im Match', shots: 16, reps: 1, min: 10,
      steps: ['Ablauf planen, im Kopf durchgehen, abgehen wie im Match.', 'Genau einmal schießen.', 'Auswerten: Kam der Griff richtig aus dem Holster? Fanden die Augen die Mitte jedes Ziels? Lief der Plan unbewusst? Wo dachtest du, gingen die Schüsse hin, wo sind sie?'],
      par: 'Ein Lauf. Was nicht klappt, wird Thema des nächsten Trainings.', focus: 'Sailer behandelt die erste Stage des Tages immer wie im Wettkampf.', timer: 1, tags: ['IPSC'] },
    /* ---------- Standards & Tests ---------- */
    { id: 'dottorture', n: 'Dot Torture', cat: 'test', lv: 2, src: 'David Blinder', dist: '3 yd (2,7 m), dann 5 und 7 yd', tgt: '10 Punkte je 2 Zoll (5 cm) Durchmesser', start: 'Holster', shots: 50, reps: 1, min: 25,
      steps: ['Punkt 1: 5 Schuss langsam.', 'Punkt 2: ziehen, 1 Schuss, 5-mal.', 'Punkte 3 und 4: ziehen, je 1 Schuss auf 3 und 4, 4-mal.', 'Punkt 5: ziehen, 5 Schuss nur starke Hand.', 'Punkte 6 und 7: ziehen, je 2 Schuss auf 6 und 7, 4-mal.', 'Punkt 8: aus der Bereithaltung 5 Schuss nur schwache Hand.', 'Punkte 9 und 10: ziehen, 1 Schuss auf 9, Nachladen, 1 Schuss auf 10, 3-mal.'],
      par: 'Keine Zeit. Bestanden nur mit 50 von 50 in den Punkten, dann weiter nach hinten.', focus: 'Lauter kleine Aufgaben, bei denen die Konzentration nachlässt. Ideal mit einer 50er-Packung.', tags: [] },
    { id: 'fast', n: 'F.A.S.T.', cat: 'test', lv: 2, src: 'Todd Louis Green', dist: '7 yd (6,4 m)', tgt: 'Kopf: Karte 3 × 5 Zoll (8 × 13 cm), Körper: Kreis 8 Zoll (20 cm)', start: 'Holster (im Original verdeckt getragen)', shots: 6, reps: 2, min: 6,
      steps: ['Ziehen, 2 Schuss in die kleine Karte.', 'Nachladen aus der offenen Waffe.', '4 Schuss in den Kreis.'],
      par: 'Sauber: unter 10 s Mittelstufe, unter 7 s fortgeschritten, unter 5 s Experte.', focus: 'Präzision, Ziehen und Nachladen unter Druck.', timer: 1, tags: [] },
    { id: 'mozambique', n: 'Mozambique (2 + 1)', cat: 'test', lv: 1, src: 'Jeff Cooper', dist: '7 yd (6,4 m)', tgt: '1 Scheibe mit Kopfzone', start: 'Holster', shots: 3, reps: 6, min: 6,
      steps: ['2 Schuss Körper, 1 Schuss Kopf.'], par: 'Solide 2,5–4,0 s, Spitze unter 1,5 s.', focus: 'Gang wechseln zwischen großem und kleinem Ziel.', timer: 1, tags: [] },
    { id: 'walkback', n: 'Rückwärts-Leiter', cat: 'test', lv: 1, src: 'Übliche Standübung', dist: '3 bis 25 m', tgt: '1 IPSC-Scheibe oder A-Zone', start: 'Bereit', shots: 2, reps: 8, min: 10,
      steps: ['2 Schuss auf 3 m.', 'Nach jedem sauberen Paar ein paar Meter zurück.', 'Die weiteste Entfernung mit allen Treffern in A notieren.'], par: 'Ohne Zeit. Ziel: die Entfernung wächst über die Wochen.', focus: 'Zeigt, ab wann die Präzision bricht.', tags: [] },
    /* ---------- BDS ---------- */
    { id: 'bds_prec', n: 'BDS 25 m Präzision (Simulation)', cat: 'bds', lv: 1, src: 'BDS Sporthandbuch Kurzwaffe', dist: '25 m', tgt: 'BDS-Kurzwaffenscheibe', start: 'Stehend frei', shots: 20, reps: 1, min: 15,
      steps: ['Probe: 3 Minuten, beliebig viele Schüsse auf eine Probescheibe.', 'Serie 1: 10 Schuss in 5 Minuten.', 'Serie 2: 10 Schuss in 5 Minuten.'],
      par: 'Ringe zählen, Schnitt je Schuss notieren. Mit der Scheibenauswertung der App direkt fotografieren.',
      focus: 'Jeder Schuss ein eigener Ablauf: Atmung, Visier, Abzug, Nachhalten. Lieber absetzen als einen schlechten Schuss erzwingen.', tags: ['BDS'] },
    { id: 'bds_int', n: 'BDS Intervall (3/7 s)', cat: 'bds', lv: 2, src: 'BDS Sporthandbuch Kurzwaffe, 25 m Kombi', dist: '25 m', tgt: 'BDS-25m-Intervallscheibe', start: 'Arm mit der Waffe auf 45° gesenkt', shots: 5, reps: 2, min: 8,
      steps: ['Fünfmal: 3 s Schießzeit für genau einen Schuss, dann 7 s Pause.', 'Zwischen den Schüssen Arm wieder auf 45°.', 'Ohne Drehanlage: Timer mit Par 3 s, Partner gibt das Startsignal alle 10 s.'],
      par: 'Ein Schuss je Fenster, Treffer zählen.', focus: 'Anschlag immer gleich: anheben, Punkt fällt ins Ziel, ein Abzug.', timer: 1, tags: ['BDS'] },
    { id: 'bds_zeit', n: 'BDS Zeitserie (20 s und 10 s)', cat: 'bds', lv: 2, src: 'BDS Sporthandbuch Kurzwaffe, 25 m Kombi', dist: '25 m', tgt: 'BDS-25m-Intervallscheibe', start: 'Arm mit der Waffe auf 45° gesenkt', shots: 5, reps: 2, min: 6,
      steps: ['5 Schuss in 20 s.', 'Danach 5 Schuss in 10 s.'], par: 'Alle Treffer innerhalb der Zeit, Ringe zählen.', focus: 'Rhythmus statt Hektik: Bei 10 s bleiben 2 s je Schuss.', timer: 1, tags: ['BDS'] },
    { id: 'bds_fall', n: 'Fallscheiben-Lauf', cat: 'bds', lv: 1, src: 'Nach dem BDS-Fallscheibenschießen', dist: '25 m (Training auch näher)', tgt: '5 Fallplatten nebeneinander', start: 'Arm mit der Waffe auf 45° gesenkt', shots: 5, reps: 6, min: 12,
      steps: ['Auf das Startsignal alle 5 Platten umlegen.', 'Zeit bis zur letzten Platte notieren.', 'Je stehen gelassene Platte 10 s Strafzeit.'],
      par: 'Eigene Bestzeit ohne Strafzeit. Fehlschüsse kosten mehr als Tempo bringt.', focus: 'Blick springt vor der Waffe zur nächsten Platte. Gleichmäßiger Rhythmus statt Hetzen.', timer: 1, tags: ['BDS'] },
    /* ---------- Trocken ---------- */
    { id: 'sailerwarm', n: 'Trocken-Aufwärmen (nach Christian Sailer)', cat: 'dry', lv: 1, dry: 1, src: 'Christian Sailer, IPSC-Weltmeister 2022', dist: 'Sicherheitsbereich am Stand', tgt: 'Punkte an Wand oder Wall', start: 'Waffe entladen', shots: 0, reps: 1, min: 10,
      steps: ['Leicht dehnen: Kniebeugen, Arm- und Hüftkreisen, Ausfallschritte mit Drehung.', 'Griff aufbauen ohne Ziehen, Abzug kräftig durchziehen: Bleibt das Visier mittig?', 'Ziehen dazunehmen, Griff aus dem Holster richtig?', 'Zielwechsel: in jedem Ziel eine Stelle anschauen und warten, bis Punkt oder Korn ruhig ist.', 'Kein Rekordversuch, nur Abläufe wecken.'],
      par: 'Fertig, wenn sich Ziehen, Zielwechsel und Abzug sicher anfühlen.', focus: 'Sailer beginnt jedes Training so, bevor ein scharfer Schuss fällt.', tags: ['IPSC'] },
    { id: 'jjfour', n: 'Die vier Säulen trocken (nach JJ Racaza)', cat: 'dry', lv: 2, dry: 1, src: 'JJ Racaza', dist: 'beliebig, Ziele unterschiedlich weit', tgt: '3–4 kleine Ziele an der Wand', start: 'Holster, Waffe entladen', shots: 0, reps: 1, min: 15,
      steps: ['Ziehen: erst im Stand, dann in eine neue Position.', 'Zielwechsel: ungleich verteilte Ziele, Waffe schnell ins nächste, ruhiges Bild.', 'Nachladen: erst ein Ziel, dann mehrere, dann mit Wechsel zwischen Stehen, Knien, Liegen.', 'Einhändig: mit der starken Hand ziehen, an die schwache übergeben, weite Wechsel.'],
      par: 'Langsam beginnen, glatt werden, dann Tempo.', focus: 'Racaza: Ohne Ruhe nach dem letzten Abzug (Nachhalten) lernt man falsch.', tags: ['IPSC'] },
    { id: 'egdry', n: 'Trockentraining 15 Minuten (nach Eric Grauffel)', cat: 'dry', lv: 2, dry: 1, src: 'Eric Grauffel', dist: 'beliebig', tgt: 'Kleine Ziele an der Wand', start: 'Waffe entladen', shots: 0, reps: 1, min: 15,
      steps: ['Nur wenn kein Stand möglich ist, dann 10–15 Minuten.', 'Alles mischen: Bewegung, Nachladen, Handwechsel.', 'Konzentriert bleiben: lieber kurz und wach als lang und stumpf.'],
      par: 'Keine Zielzeit, Grauffel nutzt im Training keine Par-Zeiten.', focus: 'Keine feste Routine, jedes Mal anders, damit der Kopf mitarbeitet.', tags: ['IPSC'] }
  ];
  /* p: Pläne. Blöcke: { d: Übung, reps, min } oder freier Block { t, shots, min, note } */
  const TL_PLANS = [
    { id: 'p_ipsc60', n: 'IPSC Grundlagen', lv: 1, src: 'Aufbau nach Christian Sailers Struktur', desc: 'Aufwärmen, Kaltstart, Grundlagen-Check, zwei Schwerpunkte, einhändiger Abschluss.',
      blocks: [{ d: 'sailerwarm', reps: 1, min: 8 }, { d: 'elprez', reps: 1, min: 4, note: 'Als Kaltstart: einmal, wie im Match.' }, { d: 'doubles', reps: 12, min: 12, note: '4 Doubletten je 7, 15 und 25 m.' }, { d: 'bill', reps: 3, min: 6 }, { d: 'blake', reps: 4, min: 8 }, { d: 'accel', reps: 2, min: 8 }, { d: 'sho', reps: 2, min: 5 }, { d: 'who', reps: 2, min: 5 }, { t: 'Notizen ins Trainingsbuch', shots: 0, min: 4, note: 'Was geübt, Schusszahl, Thema fürs nächste Mal (wie Sailer).' }] },
    { id: 'p_speed60', n: 'Tempo und Zielwechsel', lv: 2, src: 'Drills von Ben Stoeger, Abschluss nach Eric Grauffel', desc: 'Schnell umschalten zwischen nah und weit, freie Reihenfolgen statt Auswendiglernen.',
      blocks: [{ d: 'sailerwarm', reps: 1, min: 6 }, { d: 'doubles', reps: 6, min: 6 }, { d: 'blake', reps: 6, min: 10 }, { d: 'changeup', reps: 5, min: 8 }, { d: 'accel', reps: 3, min: 10 }, { d: 'eg4', reps: 2, min: 12, note: 'Scharf mit je 2 Schuss pro Ziel, jedes Mal neue Reihenfolge.' }, { d: 'sho', reps: 2, min: 5 }] },
    { id: 'p_bds60', n: 'BDS 25 m Präzision und Kombi', lv: 1, src: 'Ablauf nach BDS-Sporthandbuch, Grundübungen klassisch', desc: 'Abzug sauber machen, dann die Wettkampfserien unter Zeit.',
      blocks: [{ d: 'wall', reps: 20, min: 5 }, { d: 'group', reps: 3, min: 10, note: 'Auf 15 und 25 m.' }, { d: 'balldummy', reps: 1, min: 7 }, { d: 'bds_prec', reps: 1, min: 15 }, { d: 'bds_int', reps: 2, min: 8 }, { d: 'bds_zeit', reps: 2, min: 6 }, { t: 'Scheiben fotografieren und auswerten', shots: 0, min: 5 }] },
    { id: 'p_dot', n: 'Dot Torture plus', lv: 1, src: 'David Blinder, Ergänzungen klassisch', desc: 'Eine 50er-Packung Präzision unter wechselnden Aufgaben, danach zwei Standards.',
      blocks: [{ d: 'wall', reps: 20, min: 5 }, { d: 'dottorture', reps: 1, min: 25 }, { d: 'fivebyfive', reps: 2, min: 6 }, { d: 'mozambique', reps: 3, min: 5 }] },
    { id: 'p_fall45', n: 'Fallscheibe', lv: 1, src: 'Nach BDS-Fallscheibenschießen', desc: 'Erster Schuss, Rhythmus auf Stahl, Wettkampfläufe.',
      blocks: [{ d: 'wall', reps: 20, min: 4 }, { d: 'firstshot', reps: 8, min: 8, note: 'Aus 45°-Haltung statt Holster.' }, { d: 'doubles', reps: 6, min: 6, note: 'Auf Papier, Rhythmus finden.' }, { d: 'bds_fall', reps: 8, min: 20 }, { t: 'Zeiten in die App übernehmen', shots: 0, min: 4 }] },
    { id: 'p_dry15', n: 'Trockentraining kurz', lv: 1, dry: 1, src: 'Nach JJ Racaza und Eric Grauffel', desc: 'Kurz und konzentriert, zu Hause ohne Munition.',
      blocks: [{ d: 'jjindex', reps: 10, min: 3 }, { d: 'jjdraw', reps: 20, min: 5 }, { d: 'jjfour', reps: 1, min: 7 }] }
  ];

  /* ================= Trainingsbibliothek: Ansicht, Pläne, eigene Übungen ================= */
  const tlByN = (a, b) => String(a.n || '').localeCompare(String(b.n || ''), 'de');
  const tlCatName = (k) => (TL_CATS.find((c) => c[0] === k) || TL_CATS[TL_CATS.length - 1])[1];
  const tlShort = (n) => String(n || '').split(' (')[0].trim();
  function tlDrill(id) { return TL_DRILLS.find((d) => d.id === id) || (G(id) && G(id).t === 'tdr' ? G(id) : null); }
  function tlPlan(id) { return TL_PLANS.find((p) => p.id === id) || (G(id) && G(id).t === 'tpl' ? G(id) : null); }
  const tlOwn = (x) => !!(x && x.t);
  function tlAllDrills() { return TL_DRILLS.concat(live('tdr').sort(tlByN)); }
  function tlAllPlans() { return live('tpl').sort(tlByN).concat(TL_PLANS); }
  const tlSteps = (d) => (Array.isArray(d.steps) ? d.steps : String(d.steps || '').split('\n')).map((x) => String(x).trim()).filter(Boolean);
  /* Schuss und Minuten eines Blocks bzw. Plans */
  function tlBlock(b) {
    const d = b.d ? tlDrill(b.d) : null, reps = Math.max(1, +b.reps || 1);
    if (d) return { name: d.n, d, reps, shots: (+d.shots || 0) * reps, per: +d.shots || 0, min: +b.min || (+d.min || 0), note: b.note || '', dry: !!d.dry };
    return { name: b.t || (b.d ? 'Gelöschte Übung' : 'Freier Block'), d: null, reps: 1, shots: +b.shots || 0, per: +b.shots || 0, min: +b.min || 0, note: b.note || '', dry: !(+b.shots > 0) };
  }
  function tlTotals(p) {
    const bl = (Array.isArray(p.blocks) ? p.blocks : []).map(tlBlock);
    const shots = sum(bl, (x) => x.shots), min = sum(bl, (x) => x.min);
    return { bl, shots, min, perHour: min > 0 ? (shots / min) * 60 : null };
  }
  /* Bestzeit aus den Timer-Läufen, wenn ein Lauf so heißt wie die Übung */
  function tlBest(d) {
    if (!d || !d.timer) return null;
    const ks = [drillKey(d.n), drillKey(tlShort(d.n))];
    const ds = perfData().drills.filter((x) => ks.indexOf(x.k) >= 0 && x.best);
    if (!ds.length) return null;
    return ds.sort((a, b) => a.best.t - b.best.t)[0];
  }
  const tlLvDots = (lv) => '<span class="tl-lv" aria-label="' + esc(TL_LV[lv] || '') + '">' + [1, 2, 3].map((i) => '<i class="' + (i <= lv ? 'on' : '') + '"></i>').join('') + '</span>';
  function tlDrillRow(d) {
    const best = tlBest(d);
    const sub = [d.dry ? 'trocken' : plural(+d.shots || 0, 'Schuss', 'Schuss'), d.dist, tlShort(d.src)].filter(Boolean).join(' · ');
    return '<button type="button" class="row" data-act="tlDrill:' + esc(d.id) + '"><span class="ico' + (d.dry ? '' : ' acc') + '">' + (d.dry ? I.timer : I.target) + '</span><div class="main"><div class="t">' + esc(d.n) + '</div><div class="s">' + esc(sub) + '</div></div>' +
      '<div class="end">' + (best ? '<div class="v">' + secs(best.best.t) + '</div><div class="vs">Bestzeit</div>' : tlLvDots(+d.lv || 1)) + '</div>' + I.chev + '</button>';
  }
  function tlPlanRow(p) {
    const t = tlTotals(p);
    return '<button type="button" class="row" data-act="tlPlan:' + esc(p.id) + '"><span class="ico acc">' + I.doc + '</span><div class="main"><div class="t">' + esc(p.n) + '</div><div class="s">' + esc([t.shots ? '≈ ' + plural(t.shots, 'Schuss', 'Schuss') : 'trocken', n0(t.min) + ' min', tlOwn(p) ? 'eigener Plan' : tlShort(p.src)].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="end">' + (t.perHour != null && t.shots ? '<div class="v">' + n0(t.perHour) + '</div><div class="vs">Schuss/Std.</div>' : '<div class="vs">trocken</div>') + '</div>' + I.chev + '</button>';
  }
  function libView() {
    const seg = UI.libSeg === 'drills' ? 'drills' : 'plans';
    let h = '<div class="hscroll" style="margin-top:14px">' + [['plans', 'Trainingspläne'], ['drills', 'Übungen']].map((x) => '<button type="button" class="fchip" aria-pressed="' + (seg === x[0]) + '" data-act="libSeg:' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
    if (seg === 'plans') {
      const own = live('tpl').sort(tlByN);
      if (own.length) h += sec('Eigene Pläne') + '<div class="group">' + own.map(tlPlanRow).join('') + '</div>';
      h += sec('Vorlagen') + '<div class="group">' + TL_PLANS.map(tlPlanRow).join('') + '</div>';
      h += '<div class="btns"><button type="button" class="btn" data-act="tlPlanNew">' + I.plus + ' Eigener Plan</button><button type="button" class="btn tint" data-act="libSeg:drills">Zu den Übungen</button></div>';
      h += note('Schuss und Minuten sind Richtwerte inklusive Kleben und Magazine laden. Ein Plan lässt sich als Termin übernehmen, die Schusszahl wird dabei vorgeschlagen.');
      return h;
    }
    const cat = UI.libCat || 'all';
    const all = tlAllDrills();
    const cats = TL_CATS.filter((c) => all.some((d) => (d.cat || 'own') === c[0]));
    h += '<div class="hscroll" style="margin-top:8px">' + [['all', 'Alle']].concat(cats).map((c) => '<button type="button" class="fchip" aria-pressed="' + (cat === c[0]) + '" data-act="libCat:' + c[0] + '">' + esc(c[1]) + '</button>').join('') + '</div>';
    cats.filter((c) => cat === 'all' || cat === c[0]).forEach((c) => {
      const ds = all.filter((d) => (d.cat || 'own') === c[0]);
      h += sec(c[1], '<span class="meta">' + ds.length + '</span>') + '<div class="group">' + ds.map(tlDrillRow).join('') + '</div>';
    });
    h += '<div class="btns one"><button type="button" class="btn tint" data-act="tlDrillNew">' + I.plus + ' Eigene Übung</button></div>';
    h += note('In eigenen Worten nach öffentlich beschriebenen Drills und Aussagen der Schützen. Richtzeiten aus US-Quellen gelten für Yards (1 yd = 0,91 m). Nennst du einen Timer-Lauf so wie die Übung, zeigt die Bibliothek deine Bestzeit.');
    return h;
  }
  function tlSesNotes(name, blocks) {
    return 'Training: ' + name + '\n' + blocks.map((b, i) => (i + 1) + '. ' + tlShort(b.name) + (b.d ? ' – ' + b.reps + '×' + (b.per ? ' ' + b.per + ' Schuss' : '') : '') + (b.min ? ' (' + n0(b.min) + ' min)' : '')).join('\n');
  }
  function showDrill(id) {
    openSheet({
      title: 'Übung', live: true,
      right: { label: tlOwn(tlDrill(id)) ? 'Bearbeiten' : 'Anpassen', fn: () => tlDrillMenu(id) },
      render: (e) => {
        const d = tlDrill(id);
        if (!d) { gone(e); return ''; }
        const best = tlBest(d), steps = tlSteps(d);
        let h = '<div class="sheet-title"><h3>' + esc(d.n) + '</h3><p>' + esc([tlCatName(d.cat || 'own'), TL_LV[+d.lv || 1], d.src ? 'nach ' + d.src : ''].filter(Boolean).join(' · ')) + '</p></div>';
        h += '<div class="tiles"><div class="tile"><b>' + (d.dry ? '–' : n0(+d.shots || 0)) + '</b><span>' + (d.dry ? 'trocken' : 'Schuss je Durchgang') + '</span></div><div class="tile"><b>' + n0(+d.reps || 1) + '</b><span>Durchgänge</span></div><div class="tile"><b>' + (d.dry ? n0(+d.min || 0) + ' min' : n0((+d.shots || 0) * (+d.reps || 1))) + '</b><span>' + (d.dry ? 'Dauer' : 'Schuss gesamt') + '</span></div></div>';
        const kv = [['Entfernung', d.dist], ['Scheiben', d.tgt], ['Start', d.start], ['Dazu nötig', d.need], ['Dauer', !d.dry && d.min ? 'etwa ' + n0(d.min) + ' min' : '']].filter((x) => x[1]);
        if (kv.length) h += '<div class="group" style="margin-top:12px">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b class="wrap-t">' + esc(x[1]) + '</b></div>').join('') + '</div>';
        if (steps.length) h += sec('Ablauf') + '<ol class="tl-steps">' + steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>';
        if (d.par) h += sec('Ziel und Richtzeit') + '<div class="card tl-card">' + esc(d.par) + '</div>';
        if (d.focus) h += sec('Worauf achten') + '<div class="card tl-card">' + esc(d.focus) + '</div>';
        if (best) h += sec('Deine Bestzeit') + '<div class="group"><button type="button" class="row" data-act="' + esc(drillAct(best)) + '"><span class="ico ok">' + I.trophy + '</span><div class="main"><div class="t">' + secs(best.best.t) + '</div><div class="s">' + esc([best.name, drillGunName(best.gid), plural(best.n, 'Lauf', 'Läufe')].filter(Boolean).join(' · ')) + '</div></div>' + I.chev + '</button></div>';
        else if (d.timer) h += note('Tipp: Nenn den Timer-Lauf „' + tlShort(d.n) + '“, dann erscheint hier deine Bestzeit.');
        h += '<div class="btns"><button type="button" class="btn" data-act="tlDrillSes:' + esc(id) + '">' + I.plus + ' Als Termin</button><button type="button" class="btn tint" data-act="tlAddTo:' + esc(id) + '">Zu Plan hinzufügen</button></div>';
        return h;
      }
    });
  }
  function tlDrillMenu(id) {
    const d = tlDrill(id);
    if (!d) return;
    if (tlOwn(d)) return drillForm(d);
    drillForm(null, d);
  }
  function showPlan(id) {
    openSheet({
      title: 'Trainingsplan', live: true,
      right: { label: tlOwn(tlPlan(id)) ? 'Bearbeiten' : 'Anpassen', fn: () => { const p = tlPlan(id); if (p) planForm(tlOwn(p) ? p : null, tlOwn(p) ? null : p); } },
      render: (e) => {
        const p = tlPlan(id);
        if (!p) { gone(e); return ''; }
        const t = tlTotals(p);
        let h = '<div class="sheet-title"><h3>' + esc(p.n) + '</h3><p>' + esc([tlOwn(p) ? 'Eigener Plan' : 'Vorlage', p.src].filter(Boolean).join(' · ')) + '</p></div>';
        h += '<div class="tiles"><div class="tile"><b>≈ ' + n0(t.shots) + '</b><span>Schuss</span></div><div class="tile"><b>' + n0(t.min) + '</b><span>Minuten</span></div><div class="tile"><b>' + (t.perHour != null && t.shots ? n0(t.perHour) : '–') + '</b><span>Schuss je Stunde</span></div></div>';
        if (p.desc) h += '<p class="tl-desc">' + esc(p.desc) + '</p>';
        h += sec('Ablauf') + '<div class="group">' + t.bl.map((b, i) => {
          const raw = p.blocks[i];
          const sub = b.d ? (b.dry ? 'trocken · ' + n0(b.min) + ' min' : b.reps + ' × ' + b.per + ' = ' + plural(b.shots, 'Schuss', 'Schuss') + ' · ' + n0(b.min) + ' min') : [b.shots ? plural(b.shots, 'Schuss', 'Schuss') : '', b.min ? n0(b.min) + ' min' : ''].filter(Boolean).join(' · ');
          const inner = '<span class="tl-num">' + (i + 1) + '</span><div class="main"><div class="t">' + esc(b.name) + '</div><div class="s wrap-t">' + esc(sub) + (b.note ? '<br>' + esc(b.note) : '') + '</div></div>';
          return b.d ? '<button type="button" class="row" data-act="tlDrill:' + esc(raw.d) + '">' + inner + I.chev + '</button>' : '<div class="row">' + inner + '</div>';
        }).join('') + '</div>';
        h += '<div class="btns one"><button type="button" class="btn" data-act="tlPlanSes:' + esc(id) + '">' + I.plus + ' Termin mit diesem Plan anlegen</button></div>';
        h += note(tlOwn(p) ? 'Schusszahl und Dauer rechnet die App aus den Übungen.' : 'Vorlagen bleiben unverändert. „Anpassen“ legt eine eigene Kopie an, die du frei ändern kannst.');
        if (tlOwn(p)) h += '<div class="btns one"><button type="button" class="btn tint" data-act="tlPlanCopy:' + esc(id) + '">Kopie anlegen</button></div>';
        return h;
      }
    });
  }
  /* Termin aus Plan oder Übung: Notiz mit Ablauf, Schusszahl als Vorschlag */
  function tlStartSes(name, blocks, planId) {
    const shots = sum(blocks, (b) => b.shots);
    closeAllSheets();
    sesForm(null, { notes: tlSesNotes(name, blocks), plan: planId || '', rounds: shots || null });
  }
  function drillForm(d, copy) {
    const isNew = !d;
    const src = d || copy || {};
    const vals = Object.assign({}, src, { steps: tlSteps(src).join('\n'), dry: !!src.dry, timer: src.timer == null ? true : !!src.timer, cat: src.cat || 'own', n: copy ? src.n + ' (eigene)' : src.n || '' });
    openForm({
      title: isNew ? (copy ? 'Übung anpassen' : 'Eigene Übung') : 'Übung bearbeiten',
      sections: [
        { fields: [{ k: 'n', l: 'Name', req: 1, ph: 'z. B. Doubles auf 15 m' }, { k: 'cat', l: 'Bereich', type: 'select', opts: TL_CATS.map((c) => [c[0], c[1]]) }, { k: 'lv', l: 'Stufe', type: 'seg', opts: [['1', 'Einsteiger'], ['2', 'Fortgeschr.'], ['3', 'Wettkampf']] }] },
        { h: 'Aufbau', fields: [{ k: 'dist', l: 'Entfernung', ph: 'z. B. 10 m' }, { k: 'tgt', l: 'Scheiben', ph: 'z. B. 3 IPSC-Scheiben, 1 m auseinander' }, { k: 'start', l: 'Start', ph: 'z. B. Holster, Hände entspannt' }, { k: 'dry', l: 'Trockenübung', type: 'toggle', hint: 'Ohne Munition' }] },
        { h: 'Umfang', fields: [{ k: 'shots', l: 'Schuss je Durchgang', type: 'int', min: 0 }, { k: 'reps', l: 'Durchgänge', type: 'int', min: 1 }, { k: 'min', l: 'Dauer', type: 'int', min: 0, unit: 'min' }] },
        { h: 'Beschreibung', fields: [{ k: 'steps', l: 'Ablauf', type: 'textarea', rows: 5, hint: 'Ein Schritt pro Zeile.' }, { k: 'par', l: 'Ziel und Richtzeit', type: 'textarea', rows: 2 }, { k: 'focus', l: 'Worauf achten', type: 'textarea', rows: 2 }, { k: 'src', l: 'Quelle', ph: 'z. B. Trainer, Buch, Video' }, { k: 'timer', l: 'Mit Timer messen', type: 'toggle', hint: 'Zeigt die Bestzeit, wenn ein Timer-Lauf so heißt.' }] }
      ],
      values: Object.assign(vals, { lv: String(src.lv || 1) }),
      onDelete: isNew ? null : () => removeRec(d.id, 'Übung gelöscht'),
      deleteLabel: 'Übung löschen',
      onSave(v) {
        const rec = Object.assign(isNew ? { t: 'tdr' } : clone(d), { n: v.n, cat: v.cat || 'own', lv: +v.lv || 1, dist: v.dist, tgt: v.tgt, start: v.start, dry: v.dry ? 1 : 0, shots: v.dry ? 0 : v.shots || 0, reps: v.reps || 1, min: v.min || 0, steps: tlSteps(v), par: v.par, focus: v.focus, src: v.src, timer: v.timer ? 1 : 0 });
        return save(rec).then((r) => { toast('Übung gespeichert'); if (isNew) showDrill(r.id); });
      }
    });
  }
  /* Plan bearbeiten: Blöcke aus Übungen oder frei, mit Durchgängen und Minuten */
  function planForm(p, copy) {
    const isNew = !p;
    const src = p || copy || {};
    let blocks = clone(Array.isArray(src.blocks) ? src.blocks : []);
    if (!blocks.length) blocks = [{ d: 'sailerwarm', reps: 1, min: 8 }];
    const drillOpts = () => [['', '– freier Block –']].concat(tlAllDrills().map((d) => [d.id, d.n]));
    openForm({
      title: isNew ? (copy ? 'Plan anpassen' : 'Eigener Plan') : 'Plan bearbeiten',
      sections: [
        { fields: [{ k: 'n', l: 'Name', req: 1, ph: 'z. B. Montagstraining 60 min' }, { k: 'desc', l: 'Beschreibung', type: 'textarea', rows: 2, ph: 'Schwerpunkt, Ziel' }] },
        { h: 'Ablauf', html: '<div data-blocks></div><div class="fld"><button type="button" class="btn sm tint" data-badd>' + I.plus + ' Block hinzufügen</button></div>' }
      ],
      tail: '<div class="calc" data-pcalc></div>',
      values: { n: copy ? src.n + ' (eigene)' : src.n || '', desc: src.desc || '' },
      onDelete: isNew ? null : () => removeRec(p.id, 'Plan gelöscht'),
      deleteLabel: 'Plan löschen',
      mount(root) {
        const host = root.querySelector('[data-blocks]'), calc = root.querySelector('[data-pcalc]');
        const draw = () => {
          host.innerHTML = blocks.map((b, i) => '<div class="tl-blk" data-bi="' + i + '"><div class="tl-blk-h"><span class="tl-num">' + (i + 1) + '</span><select data-bk="d">' + optsHTML(drillOpts(), b.d || '') + '</select></div>' +
            (b.d ? '' : '<input type="text" data-bk="t" placeholder="Bezeichnung, z. B. Pause, Scheiben kleben" value="' + esc(b.t || '') + '">') +
            '<div class="tl-blk-n">' + (b.d ? '<label>Durchgänge<input type="text" inputmode="numeric" data-bk="reps" value="' + esc(fmtIn(b.reps || 1)) + '"></label>' : '<label>Schuss<input type="text" inputmode="numeric" data-bk="shots" value="' + esc(fmtIn(b.shots || 0)) + '"></label>') +
            '<label>Minuten<input type="text" inputmode="decimal" data-bk="min" value="' + esc(fmtIn(b.min || 0)) + '"></label></div>' +
            '<input type="text" data-bk="note" placeholder="Notiz (optional)" value="' + esc(b.note || '') + '">' +
            '<div class="tl-blk-a"><button type="button" class="link" data-bup' + (i ? '' : ' disabled') + '>Nach oben</button><button type="button" class="link danger" data-bdel>Entfernen</button></div></div>').join('');
          upd();
        };
        const upd = () => {
          const t = tlTotals({ blocks });
          calc.innerHTML = '<div><span>Schuss</span><b>≈ ' + n0(t.shots) + '</b></div><div><span>Dauer</span><b>' + n0(t.min) + ' min</b></div><div><span>Schuss je Stunde</span><b>' + (t.perHour != null && t.shots ? n0(t.perHour) : '–') + '</b></div>';
        };
        host.addEventListener('change', (ev) => {
          const el = ev.target.closest('[data-bk]'), bi = ev.target.closest('[data-bi]');
          if (!el || !bi) return;
          const b = blocks[+bi.dataset.bi], k = el.dataset.bk;
          if (k === 'd') { const d = tlDrill(el.value); b.d = el.value; if (d) { b.reps = +d.reps || 1; b.min = +d.min || 0; delete b.t; delete b.shots; } draw(); return; }
          b[k] = ['reps', 'shots', 'min'].indexOf(k) >= 0 ? (Number.isNaN(parseNum(el.value)) ? 0 : parseNum(el.value) || 0) : el.value;
          upd();
        });
        host.addEventListener('input', (ev) => {
          const el = ev.target.closest('[data-bk]'), bi = ev.target.closest('[data-bi]');
          if (!el || !bi || el.tagName === 'SELECT') return;
          const b = blocks[+bi.dataset.bi], k = el.dataset.bk;
          b[k] = ['reps', 'shots', 'min'].indexOf(k) >= 0 ? (Number.isNaN(parseNum(el.value)) ? 0 : parseNum(el.value) || 0) : el.value;
          upd();
        });
        root.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-badd]')) { blocks.push({ d: '', t: '', shots: 0, min: 5 }); draw(); return; }
          const bi = ev.target.closest('[data-bi]');
          if (!bi) return;
          const i = +bi.dataset.bi;
          if (ev.target.closest('[data-bdel]')) { blocks.splice(i, 1); draw(); }
          else if (ev.target.closest('[data-bup]') && i > 0) { const x = blocks[i]; blocks[i] = blocks[i - 1]; blocks[i - 1] = x; draw(); }
        });
        draw();
      },
      onSave(v) {
        const clean = blocks.map((b) => (b.d ? { d: b.d, reps: Math.max(1, Math.round(+b.reps || 1)), min: +b.min || 0, note: String(b.note || '').trim() } : { t: String(b.t || '').trim() || 'Freier Block', shots: Math.max(0, Math.round(+b.shots || 0)), min: +b.min || 0, note: String(b.note || '').trim() }));
        if (!clean.length) { toast('Bitte mindestens einen Block anlegen.'); return false; }
        const rec = Object.assign(isNew ? { t: 'tpl' } : clone(p), { n: v.n, desc: v.desc, blocks: clean, src: isNew && copy ? 'Angepasst aus „' + copy.n + '“' : (p && p.src) || '' });
        return save(rec).then((r) => { toast('Plan gespeichert'); if (isNew) showPlan(r.id); });
      }
    });
  }
  /* Übung einem eigenen Plan anhängen */
  function tlAddTo(drillId) {
    const d = tlDrill(drillId);
    if (!d) return;
    const own = live('tpl').sort(tlByN);
    openSheet({
      title: 'Zu Plan hinzufügen', small: true,
      render: () => '<div class="group" style="margin-top:8px">' + own.map((p) => '<button type="button" class="row" data-tlp="' + esc(p.id) + '"><span class="ico acc">' + I.doc + '</span><div class="main"><div class="t">' + esc(p.n) + '</div><div class="s">' + esc('≈ ' + plural(tlTotals(p).shots, 'Schuss', 'Schuss')) + '</div></div>' + I.plus + '</button>').join('') +
        '<button type="button" class="row" data-tlp="new"><span class="ico">' + I.plus + '</span><div class="main"><div class="t">Neuer Plan</div><div class="s">mit dieser Übung</div></div></button></div>',
      mount: (root, e) => root.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-tlp]');
        if (!b) return;
        closeSheet(e);
        const blk = { d: d.id, reps: +d.reps || 1, min: +d.min || 0 };
        if (b.dataset.tlp === 'new') { planForm(null, { n: d.n, blocks: [blk] }); return; }
        const p = G(b.dataset.tlp);
        if (p) save(Object.assign(clone(p), { blocks: (p.blocks || []).concat([blk]) })).then(() => toast('Zu „' + p.n + '“ hinzugefügt'));
      })
    });
  }
  function tlNewMenu() {
    openSheet({
      title: 'Neu in der Bibliothek', small: true,
      render: () => '<div class="group" style="margin-top:8px"><button type="button" class="row" data-act="tlPlanNew"><span class="ico acc">' + I.doc + '</span><div class="main"><div class="t">Eigener Trainingsplan</div><div class="s">Übungen zusammenstellen, Schuss pro Stunde</div></div>' + I.chev + '</button>' +
        '<button type="button" class="row" data-act="tlDrillNew"><span class="ico acc">' + I.target + '</span><div class="main"><div class="t">Eigene Übung</div><div class="s">Aufbau, Ablauf, Richtzeit</div></div>' + I.chev + '</button></div>'
    });
  }

  /* ================= Waffen ================= */
  const gunDisplayName = (o) => String(o.nick || '').trim() || [o.make, o.model].map((x) => String(x || '').trim()).filter(Boolean).join(' ');
  const ROLE_LABEL = { lube: 'Schmieren', clean: 'Grundreinigung', bore: 'Laufreinigung', part: 'Verschleißteil', bat: 'Batterie' };
  function careParts(profile, start, fresh) {
    const c = CARE[profile] || CARE.std;
    return c.items.map((x) => ({ id: nid(), name: x[1], role: x[0], every: x[2], days: x[3], at: fresh ? start : Math.max(0, start - x[2]), last: fresh ? today() : '' }));
  }

  const GUN_WEIGHT_F = { k: 'weight', l: 'Gewicht (leer)', type: 'num', min: 0, unit: 'g', hint: 'Für die Rückstoß-Näherung bei Ladungen. Eine montierte Optik zählt die App dazu, wenn ihr Gewicht im Katalog steht.' };

  /* ---------- Assistent für neue Waffen ---------- */
  function gunWizard(preset) {
    const pf0 = preset && preset.platform ? platformOf(preset.platform) : null;
    const st = Object.assign({
      step: pf0 ? 1 : 0, platform: pf0 ? pf0.k : '', kind: pf0 ? pf0.kind || 'Kurzwaffe' : 'Kurzwaffe',
      make: '', model: '', nick: '', cal: '', barrel: null, weight: null, cat: null, ported: false, comp: false, serial: '', wbk: '', acquired: '', price: null, value: null, start: 0,
      photos: [], hasOptic: false, opticId: '', optic: { name: '', bat: 'CR2032', batDate: today(), batDays: 365, torque: null, value: null, zeroed: false, zeroDist: null },
      hasLight: false, light: { name: '', bat: 'CR123A', batDate: today(), batDays: 365 },
      care: 'std', parts: pf0 ? pf0.parts.map((x) => ({ name: x[0], every: x[1] })) : [], groups: pf0 ? pf0.groups.filter((x) => x === 'Lauf') : [],
      hasMags: false, magQty: 3, magEvery: 5000, careFresh: true, partsFresh: true
    }, preset || {}, { platform: pf0 ? pf0.k : '' });
    const STEPS = ['Plattform', 'Angaben', 'Optik & Licht', 'Wartung'];
    const F1 = [
      { k: 'make', l: 'Hersteller', ph: 'z. B. CZ, Glock, Schmeisser' }, { k: 'model', l: 'Modell', ph: 'z. B. Shadow 2, 17 Gen5, AR15-9' },
      { k: 'nick', l: 'Anzeigename (optional)', ph: 'z. B. Wettkampf-CZ' }, { k: 'kind', l: 'Waffenart', type: 'seg', opts: KIND_OPTS },
      { k: 'cal', l: 'Kaliber', req: 1, ph: 'z. B. 9 mm Luger', chips: calChips() }, { k: 'barrel', l: 'Lauflänge', type: 'num', min: 0, unit: 'mm', hint: 'Erscheint bei Chrono-Messungen, weil die Lauflänge die Geschwindigkeit beeinflusst.' },
      GUN_WEIGHT_F, { k: 'ported', l: 'Lauf mit Ports', type: 'toggle' }, { k: 'comp', l: 'Kompensator', type: 'toggle' },
      { k: 'start', l: 'Bisher geschossen', type: 'int', min: 0, unit: 'Schuss', hint: '0 bei neuen Waffen, sonst die ungefähre Schusszahl.' },
      { k: 'serial', l: 'Seriennummer', ph: 'optional' }, { k: 'wbk', l: 'WBK-Eintrag', ph: 'z. B. WBK 1, Position 3' }, { k: 'acquired', l: 'Erworben am', type: 'date' },
      { k: 'price', l: 'Kaufpreis', type: 'num', min: 0, unit: '€' }, { k: 'value', l: 'Zeitwert für die Versicherung', type: 'num', min: 0, unit: '€' }
    ];
    const F2o = [{ k: 'o_name', l: 'Optik', req: 1, ph: 'z. B. Holosun HS507C X2', btn: 'Katalog' }, { k: 'o_bat', l: 'Batterie', type: 'select', opts: BATS }, { k: 'o_batDate', l: 'Batterie eingesetzt', type: 'date' }, { k: 'o_batDays', l: 'Batterie wechseln alle', type: 'int', min: 0, unit: 'Tage' }, { k: 'o_torque', l: 'Drehmoment Montage', type: 'num', min: 0, unit: 'Nm', hint: 'Laut Hersteller der Optik oder Montageplatte.' }, { k: 'o_value', l: 'Zeitwert', type: 'num', min: 0, unit: '€' }, { k: 'o_zeroed', l: 'Bereits eingeschossen', type: 'toggle' }, { k: 'o_zeroDist', l: 'Eingeschossen auf', type: 'num', min: 1, unit: 'm' }];
    const F2l = [{ k: 'l_name', l: 'Lampe', req: 1, ph: 'z. B. Streamlight TLR-7 A', btn: 'Katalog' }, { k: 'l_bat', l: 'Batterie', type: 'select', opts: BATS }, { k: 'l_batDate', l: 'Batterie eingesetzt', type: 'date' }, { k: 'l_batDays', l: 'Batterie wechseln alle', type: 'int', min: 0, unit: 'Tage' }];

    const stepBar = (e) => { const b = e.wrap.querySelector('[data-steps]'); b.innerHTML = STEPS.map((_, i) => '<i class="' + (i <= st.step ? 'on' : '') + '"></i>').join(''); };
    const render = (e) => {
      stepBar(e);
      e.setTitle(STEPS[st.step]);
      e.setNav(st.step === 0 ? 'Abbrechen' : 'Zurück', st.step === STEPS.length - 1 ? 'Sichern' : 'Weiter');
      if (st.step === 0) {
        return '<div class="group"><button type="button" class="row" data-gcat><span class="ico acc">' + I.search + '</span><div class="main"><div class="t">Aus dem Katalog wählen</div><div class="s">' + plural(GUNS_DB.length, 'Modell', 'Modelle') + ', Daten werden übernommen</div></div>' + I.chev + '</button></div>' +
          '<div class="fgroup-h" data-manual style="margin-top:20px">Nicht im Katalog? Manuell anlegen</div><p class="c-sec lead">Welche Plattform passt am besten? Danach schlägt die App typische Verschleißteile und Baugruppen vor.</p><div class="pgrid">' +
          PLATFORMS.map((p) => '<button type="button" class="pcard' + (st.platform === p.k ? ' on' : '') + '" data-pf="' + p.k + '"><b>' + esc(p.l) + '</b><span>' + esc(p.s) + '</span></button>').join('') + '</div>';
      }
      if (st.step === 1) {
        const v = Object.assign({}, st);
        const gc = st.cat ? GUNS_BY_ID.get(st.cat.i) : null, gv = gc ? gc.v[st.cat.v] : null;
        return (gc ? '<div class="card" style="margin-bottom:14px;font-size:15px"><b>Aus dem Katalog: ' + esc(gunCatName(gc)) + (gv && gc.v.length > 1 ? ' · ' + esc(gunVarName(gc, gv)) : '') + '</b><p style="margin:6px 0 0;color:var(--sec)">Kaliber, Lauflänge und Gewicht sind übernommen und bleiben änderbar.</p><div class="btns" style="margin-top:10px"><button type="button" class="btn sm tint" data-gsheet>Datenblatt</button><button type="button" class="btn sm tint" data-gunlink>Verknüpfung lösen</button></div></div>' : '') +
          sectionsHTML([{ fields: F1.slice(0, 4) }, { h: 'Technik', fields: F1.slice(4, 10) }, { h: 'Dokumentation', fields: F1.slice(10) }], v) +
          '<div class="fgroup-h">Fotos</div><div class="fgroup"><div class="fld">' + photoBtns('wiz') + '<p class="hint">Waffe, Nahaufnahme der Seriennummer und Kaufbeleg. Die Fotos fließen in die Versicherungsliste.</p><div data-thumbs>' + wizThumbs() + '</div></div></div>';
      }
      if (st.step === 2) {
        const ov = { o_name: st.optic.name, o_bat: st.optic.bat, o_batDate: st.optic.batDate, o_batDays: st.optic.batDays, o_torque: st.optic.torque, o_value: st.optic.value, o_zeroed: st.optic.zeroed, o_zeroDist: st.optic.zeroDist };
        const lv = { l_name: st.light.name, l_bat: st.light.bat, l_batDate: st.light.batDate, l_batDays: st.light.batDays };
        return '<div class="fgroup">' + fieldHTML({ k: 'hasOptic', l: 'Optik montiert', type: 'toggle', hint: 'Rotpunkt, Zielfernrohr oder Holo-Visier' }, st.hasOptic) + '</div>' +
          '<div data-optic' + (st.hasOptic ? '' : ' hidden') + '>' + sectionsHTML([{ fields: F2o }], ov) + note('Batterietypen aus dem Katalog bitte am Gerät prüfen.') + '</div>' +
          '<div class="fgroup" style="margin-top:16px">' + fieldHTML({ k: 'hasLight', l: 'Waffenlicht montiert', type: 'toggle' }, st.hasLight) + '</div>' +
          '<div data-light' + (st.hasLight ? '' : ' hidden') + '>' + sectionsHTML([{ fields: F2l }], lv) + '</div>';
      }
      const pf = platformOf(st.platform) || platformOf('other');
      return '<div class="fgroup-h">Pflegeprofil</div><div class="fgroup"><div class="fld"><div class="seg seg-in" role="radiogroup" aria-label="Pflegeprofil">' + Object.keys(CARE).map((k) => '<button type="button" role="radio" aria-checked="' + (st.care === k) + '" data-care="' + k + '">' + esc(CARE[k].l) + '</button>').join('') + '</div><p class="hint" data-caredesc>' + esc(CARE[st.care].d) + '</p></div></div>' +
        '<div class="fgroup-h">Verschleißteile</div><div class="fgroup" data-partlist>' + partsEditHTML() + '<div class="fld add-part"><div class="ctl"><input type="text" data-newpart placeholder="Eigenes Teil hinzufügen" aria-label="Eigenes Teil"><button type="button" class="in-btn" data-addpart>Hinzufügen</button></div></div></div>' +
        '<p class="fgroup-f">Startwerte, keine Herstellerangaben. Tippe auf eine Zahl, um sie zu ändern.</p>' +
        '<div class="fgroup-h">Baugruppen mit eigenem Schusszähler</div><div class="fgroup"><div class="fld"><div class="chips" style="margin-top:0">' + pf.groups.map((gname) => '<button type="button" class="chip-btn' + (st.groups.indexOf(gname) >= 0 ? ' acc' : '') + '" data-grp="' + esc(gname) + '">' + (st.groups.indexOf(gname) >= 0 ? '✓ ' : '') + esc(gname) + '</button>').join('') + '</div><p class="hint">Getauschte Baugruppen wandern in die Teilekiste und behalten ihre Schusszahl.</p></div></div>' +
        '<div class="fgroup-h">Magazine</div><div class="fgroup">' + fieldHTML({ k: 'hasMags', l: 'Magazine verfolgen', type: 'toggle', hint: 'Zählt Schuss pro Magazin-Set für den Federwechsel.' }, st.hasMags) + '<div data-mags' + (st.hasMags ? '' : ' hidden') + '>' + fieldHTML({ k: 'magQty', l: 'Anzahl Magazine', type: 'int', min: 1 }, st.magQty) + fieldHTML({ k: 'magEvery', l: 'Federn wechseln alle', type: 'int', min: 0, unit: 'Schuss' }, st.magEvery) + '</div></div>' +
        '<div class="fgroup-h">Ausgangszustand</div><div class="fgroup">' + fieldHTML({ k: 'careFresh', l: 'Gerade gereinigt und geschmiert', type: 'toggle', hint: 'Aus: Pflege wird direkt als fällig markiert.' }, st.careFresh) + fieldHTML({ k: 'partsFresh', l: 'Verschleißteile sind neu', type: 'toggle', hint: 'Aus: Federn und Teile zählen ab der bisherigen Schusszahl.' }, st.partsFresh) + '</div>';
    };
    function wizThumbs() { return thumbsHTML(st.photos.map((p) => Object.assign({}, p)), 'wiz') + (st.photos.length ? '<div class="chips">' + st.photos.map((p, i) => '<button type="button" class="chip-btn" data-pkind="' + i + '">' + (i + 1) + ': ' + esc(p.kind) + '</button>').join('') + '</div><p class="hint">Tippe auf einen Eintrag, um die Art zu wechseln (Waffe, Seriennummer, Beleg).</p>' : ''); }
    function partsEditHTML() {
      return st.parts.map((p, i) => '<div class="fld prt"><div class="ctl"><span class="prt-n">' + esc(p.name) + '</span><input type="text" inputmode="numeric" data-pevery="' + i + '" value="' + esc(p.every || '') + '" aria-label="' + esc(p.name) + ' alle Schuss"><span class="unit">Schuss</span><button type="button" class="xbtn" data-prm="' + i + '" aria-label="' + esc(p.name) + ' entfernen">' + I.x + '</button></div></div>').join('');
    }
    function readStep(root) {
      if (st.step === 1) {
        const r = collectFields(root, F1);
        if (r.bad) { markBad(root, F1, r.bad); return false; }
        Object.assign(st, r.out);
        if (!gunDisplayName(st)) { const f = root.querySelector('[data-f="make"]'); f.classList.add('invalid'); f.scrollIntoView({ block: 'center' }); toast('Bitte Hersteller, Modell oder Anzeigename angeben'); return false; }
      }
      if (st.step === 2) {
        st.hasOptic = root.querySelector('[data-k="hasOptic"]').checked;
        st.hasLight = root.querySelector('[data-k="hasLight"]').checked;
        if (st.hasOptic) {
          const box = root.querySelector('[data-optic]');
          const r = collectFields(box, F2o.filter((f) => f.k !== 'o_zeroDist' || box.querySelector('[data-k="o_zeroed"]').checked));
          if (r.bad) { markBad(box, F2o, r.bad); return false; }
          const o = r.out;
          st.optic = { name: o.o_name, bat: o.o_bat, batDate: o.o_batDate, batDays: o.o_batDays, torque: o.o_torque, value: o.o_value, zeroed: o.o_zeroed, zeroDist: o.o_zeroDist };
          if (st.optic.zeroed && !st.optic.zeroDist) { markBad(box, F2o, { k: 'o_zeroDist', msg: 'fehlt' }); return false; }
        }
        if (st.hasLight) {
          const box = root.querySelector('[data-light]');
          const r = collectFields(box, F2l);
          if (r.bad) { markBad(box, F2l, r.bad); return false; }
          st.light = { name: r.out.l_name, bat: r.out.l_bat, batDate: r.out.l_batDate, batDays: r.out.l_batDays };
        }
      }
      if (st.step === 3) {
        let bad = false;
        $$('[data-pevery]', root).forEach((inp) => { const n = parseNum(inp.value, true); if (n == null || Number.isNaN(n) || n < 1) { bad = true; inp.closest('.fld').classList.add('invalid'); } else st.parts[+inp.dataset.pevery].every = n; });
        if (bad) { toast('Bitte für jedes Teil eine Schusszahl angeben'); return false; }
        st.hasMags = root.querySelector('[data-k="hasMags"]').checked;
        if (st.hasMags) {
          const q = parseNum(root.querySelector('[data-k="magQty"]').value, true), ev = parseNum(root.querySelector('[data-k="magEvery"]').value, true);
          if (!(q >= 1)) { toast('Anzahl Magazine fehlt'); return false; }
          st.magQty = q; st.magEvery = Number.isNaN(ev) ? 0 : ev || 0;
        }
        st.careFresh = root.querySelector('[data-k="careFresh"]').checked;
        st.partsFresh = root.querySelector('[data-k="partsFresh"]').checked;
      }
      return true;
    }
    function finish(e) {
      const id = nid();
      const start = +st.start || 0;
      const name = gunDisplayName(st);
      const pf = platformOf(st.platform);
      const parts = careParts(st.care, start, st.careFresh).concat(st.parts.map((p) => ({ id: nid(), name: p.name, role: 'part', every: +p.every || 0, days: 0, at: st.partsFresh ? start : 0, last: st.partsFresh ? today() : '' })));
      const gun = { t: 'gun', id, name, make: st.make, model: st.model, nick: st.nick, platform: st.platform, kind: st.kind || (pf && pf.kind) || 'Kurzwaffe', cal: st.cal, barrel: st.barrel, weight: st.weight, cat: st.cat || null, ported: !!st.ported, comp: !!st.comp, serial: st.serial, wbk: st.wbk, acquired: st.acquired, price: st.price, value: st.value, start, care: st.care, notes: '', parts, log: [{ id: nid(), date: today(), at: start, type: 'add', title: 'Waffe angelegt' }] };
      const recs = [gun];
      const mount = { gid: id, at: start, from: today(), off: null };
      if (st.hasOptic) {
        recs.push({ t: 'kit', id: nid(), cat: 'Optik', name: st.optic.name, bat: st.optic.bat, batDate: st.optic.batDate || today(), batDays: st.optic.batDays || 0, torque: st.optic.torque, torqueDate: st.optic.torque ? today() : '', value: st.optic.value, optId: optIdFor(st.optic.name, st.opticId), base: 0, mounts: [Object.assign({}, mount)], zero: st.optic.zeroed ? [{ id: nid(), date: today(), dist: st.optic.zeroDist, note: 'Beim Anlegen übernommen' }] : [], log: [{ id: nid(), date: today(), type: 'mount', title: 'An ' + name + ' montiert' }] });
      }
      if (st.hasLight) recs.push({ t: 'kit', id: nid(), cat: 'Lampe', name: st.light.name, bat: st.light.bat, batDate: st.light.batDate || today(), batDays: st.light.batDays || 0, base: 0, mounts: [Object.assign({}, mount)], log: [{ id: nid(), date: today(), type: 'mount', title: 'An ' + name + ' montiert' }] });
      st.groups.forEach((gname) => recs.push({ t: 'kit', id: nid(), cat: 'Baugruppe', name: gname + ' – ' + name, base: 0, mounts: [{ gid: id, at: 0, from: st.acquired || today(), off: null }], log: [{ id: nid(), date: today(), type: 'mount', title: 'Original an ' + name }] }));
      if (st.hasMags) recs.push({ t: 'kit', id: nid(), cat: 'Magazin', name: 'Standard-Set', qty: st.magQty, gid: id, every: st.magEvery, at: 0, base: 0, log: [] });
      savePhotos(id, st.photos, 'Waffe').forEach((p) => recs.push(p));
      closeSheet(e);
      save.apply(null, recs).then(() => { toast(name + ' angelegt'); showGun(id); });
    }

    openSheet({
      title: STEPS[st.step], form: true, steps: true,
      left: { label: 'Abbrechen', fn: (e) => { if (st.step === 0) closeSheet(e); else { if (st.step >= 1 && st.step <= 3) readStepSoft(e.el); st.step--; e.draw(); e.el.scrollTop = 0; } } },
      right: { label: 'Weiter', bold: true, fn: (e) => {
        if (st.step === 0) { if (!st.platform) { toast('Bitte eine Plattform wählen'); return; } st.step = 1; e.draw(); e.el.scrollTop = 0; return; }
        if (!readStep(e.el)) return;
        if (st.step === STEPS.length - 1) { finish(e); return; }
        st.step++; e.draw(); e.el.scrollTop = 0;
      } },
      render,
      mount: (root, e) => {
        wireForm(root, e, null);
        root.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-gcat]')) {
            gunCatalog({ k: pf0 ? gunCatKey(pf0.kind) : 'A', pick: (g, v) => applyCat(e, g, v), manual: () => { const m = e.el.querySelector('[data-manual]'); if (m) m.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });
            return;
          }
          if (ev.target.closest('[data-gsheet]')) { gunCatSheet(GUNS_BY_ID.get(st.cat && st.cat.i)); return; }
          if (ev.target.closest('[data-gunlink]')) { readStepSoft(e.el); st.cat = null; e.draw(); toast('Verknüpfung mit dem Katalog gelöst'); return; }
          const pfb = ev.target.closest('[data-pf]');
          if (pfb) {
            const pf = platformOf(pfb.dataset.pf);
            if (st.platform !== pf.k) { st.platform = pf.k; st.kind = pf.kind || st.kind; st.parts = pf.parts.map((x) => ({ name: x[0], every: x[1] })); st.groups = pf.groups.filter((x) => x === 'Lauf'); }
            st.step = 1; e.draw(); e.el.scrollTop = 0; return;
          }
          const c = ev.target.closest('[data-pcam],[data-plib]');
          if (c) { pickPhotos(!!c.dataset.pcam, (list) => { list.forEach((p) => { p.kind = st.photos.length === 0 ? 'Waffe' : st.photos.length === 1 ? 'Seriennummer' : 'Beleg'; st.photos.push(p); }); root.querySelector('[data-thumbs]').innerHTML = wizThumbs(); }); return; }
          const pdl = ev.target.closest('[data-pdel]');
          if (pdl) { st.photos.splice(+pdl.dataset.pdel.split(':')[1], 1); root.querySelector('[data-thumbs]').innerHTML = wizThumbs(); return; }
          const pk = ev.target.closest('[data-pkind]');
          if (pk) { const p = st.photos[+pk.dataset.pkind]; const order = ['Waffe', 'Seriennummer', 'Beleg']; p.kind = order[(order.indexOf(p.kind) + 1) % order.length]; root.querySelector('[data-thumbs]').innerHTML = wizThumbs(); return; }
          const cb = ev.target.closest('[data-care]');
          if (cb) { st.care = cb.dataset.care; $$('[data-care]', root).forEach((b) => b.setAttribute('aria-checked', String(b === cb))); root.querySelector('[data-caredesc]').textContent = CARE[st.care].d; return; }
          const rm = ev.target.closest('[data-prm]');
          if (rm) { syncParts(root); st.parts.splice(+rm.dataset.prm, 1); redrawParts(root); return; }
          if (ev.target.closest('[data-addpart]')) { const inp = root.querySelector('[data-newpart]'); const nm = inp.value.trim(); if (!nm) { toast('Bitte einen Namen eingeben'); return; } syncParts(root); st.parts.push({ name: nm, every: 5000 }); redrawParts(root); return; }
          const gb = ev.target.closest('[data-grp]');
          if (gb) { const n = gb.dataset.grp; const i = st.groups.indexOf(n); if (i >= 0) st.groups.splice(i, 1); else st.groups.push(n); gb.classList.toggle('acc', i < 0); gb.textContent = (i < 0 ? '✓ ' : '') + n; return; }
          const ib = ev.target.closest('[data-inbtn]');
          if (ib) {
            const isOptic = ib.dataset.inbtn === 'o_name';
            if (isOptic) {
              const gc = st.cat ? GUNS_BY_ID.get(st.cat.i) : null;
              opticCatalog({ u: optUseFor(st.kind || (platformOf(st.platform) || {}).kind || 'Kurzwaffe'), gun: gc ? { cat: gc, name: gunDisplayName(st) || gunCatName(gc) } : null, pick: (it) => { st.opticId = it.i; applyOptic(root, { name: 'o_name', bat: 'o_bat', days: 'o_batDays' }, it); } });
              return;
            }
            catalogPick('Lampen-Katalog', LIGHTS, (item) => {
              root.querySelector('[data-k="l_name"]').value = item[0];
              root.querySelector('[data-k="l_bat"]').innerHTML = optsHTML(BATS, item[1]);
            });
          }
        });
        root.addEventListener('change', (ev) => {
          const t = ev.target;
          if (t.dataset && t.dataset.k === 'hasOptic') root.querySelector('[data-optic]').hidden = !t.checked;
          if (t.dataset && t.dataset.k === 'hasLight') root.querySelector('[data-light]').hidden = !t.checked;
          if (t.dataset && t.dataset.k === 'hasMags') root.querySelector('[data-mags]').hidden = !t.checked;
        });
        root.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('[data-newpart]')) { ev.preventDefault(); root.querySelector('[data-addpart]').click(); } });
      }
    });
    /* Katalog-Variante übernehmen: Hersteller, Modell, Art, Plattform, Kaliber, Lauflänge, Gewicht. */
    function applyCat(e, g, v) {
      const pf = platformOf(g.pf) || platformOf('other');
      if (st.platform !== pf.k) { st.platform = pf.k; st.parts = pf.parts.map((x) => ({ name: x[0], every: x[1] })); st.groups = pf.groups.filter((x) => x === 'Lauf'); }
      st.cat = { i: g.i, v: g.v.indexOf(v) };
      st.make = g.b;
      st.model = g.m + (g.v.length > 1 && v.l ? ' ' + v.l : '');
      st.kind = GUN_K_L[g.k];
      st.cal = v.cal;
      st.barrel = v.bl != null ? v.bl : null;
      st.weight = v.w != null ? v.w : null;
      if (g.kp) st.comp = true;
      st.step = 1;
      e.draw();
      e.el.scrollTop = 0;
      toast(gunCatName(g) + ' übernommen');
    }
    function syncParts(root) { $$('[data-pevery]', root).forEach((inp) => { const n = parseNum(inp.value, true); if (typeof n === 'number' && !Number.isNaN(n)) st.parts[+inp.dataset.pevery].every = n; }); }
    function redrawParts(root) { const box = root.querySelector('[data-partlist]'); box.innerHTML = partsEditHTML() + '<div class="fld add-part"><div class="ctl"><input type="text" data-newpart placeholder="Eigenes Teil hinzufügen" aria-label="Eigenes Teil"><button type="button" class="in-btn" data-addpart>Hinzufügen</button></div></div>'; }
    /* Beim Zurückgehen Eingaben ohne Prüfung merken. */
    function readStepSoft(root) {
      if (st.step === 1) { const r = collectFields(root, []); Object.keys(r.out).forEach((k) => { if (r.out[k] !== null && r.out[k] !== undefined) st[k] = r.out[k]; }); }
      if (st.step === 2) {
        st.hasOptic = root.querySelector('[data-k="hasOptic"]').checked;
        st.hasLight = root.querySelector('[data-k="hasLight"]').checked;
        const o = collectFields(root.querySelector('[data-optic]'), []).out, l = collectFields(root.querySelector('[data-light]'), []).out;
        st.optic = { name: o.o_name, bat: o.o_bat, batDate: o.o_batDate, batDays: o.o_batDays, torque: o.o_torque, value: o.o_value, zeroed: o.o_zeroed, zeroDist: o.o_zeroDist };
        st.light = { name: l.l_name, bat: l.l_bat, batDate: l.l_batDate, batDays: l.l_batDays };
      }
      if (st.step === 3) { syncParts(root); }
    }
  }

  /* ---------- Waffe bearbeiten ---------- */
  function gunForm(g) {
    if (!g) { gunWizard(); return; }
    openForm({
      title: 'Waffe bearbeiten',
      sections: [
        { fields: [{ k: 'name', l: 'Anzeigename', req: 1 }, { k: 'make', l: 'Hersteller' }, { k: 'model', l: 'Modell' }, { k: 'platform', l: 'Plattform', type: 'select', opts: [['', '– keine –']].concat(PLATFORMS.map((p) => [p.k, p.l])) }, { k: 'kind', l: 'Waffenart', type: 'seg', opts: KIND_OPTS }] },
        { h: 'Technik', fields: [{ k: 'cal', l: 'Kaliber', chips: calChips() }, { k: 'barrel', l: 'Lauflänge', type: 'num', min: 0, unit: 'mm' }, GUN_WEIGHT_F, { k: 'ported', l: 'Lauf mit Ports', type: 'toggle' }, { k: 'comp', l: 'Kompensator', type: 'toggle' }, { k: 'start', l: 'Bisher geschossen (vor der App)', type: 'int', min: 0, unit: 'Schuss' }] },
        { h: 'Pflege', fields: [{ k: 'care', l: 'Pflegeprofil', type: 'select', opts: Object.keys(CARE).map((k) => [k, CARE[k].l + ' – ' + CARE[k].d]) }], foot: 'Ein anderes Profil passt die Intervalle für Schmieren, Reinigung und Lauf an.' },
        { h: 'Dokumentation', fields: [{ k: 'serial', l: 'Seriennummer' }, { k: 'wbk', l: 'WBK-Eintrag' }, { k: 'acquired', l: 'Erworben am', type: 'date' }, { k: 'price', l: 'Kaufpreis', type: 'num', min: 0, unit: '€' }, { k: 'value', l: 'Zeitwert für die Versicherung', type: 'num', min: 0, unit: '€' }, { k: 'notes', l: 'Notizen', type: 'textarea' }] }
      ],
      values: Object.assign(clone(g), { care: g.care || 'std' }),
      onDelete: () => removeRec(g.id, 'Waffe gelöscht', photosOf(g.id)),
      deleteLabel: 'Waffe löschen',
      deleteMsg: 'Termine bleiben erhalten. Montierte Ausstattung landet in der Teilekiste. Direkt danach kannst du das rückgängig machen.',
      onSave(o) {
        const cur = G(g.id);
        if (!cur) return;
        const n = Object.assign(clone(cur), { name: o.name, make: o.make, model: o.model, platform: o.platform, kind: o.kind || cur.kind, cal: o.cal, barrel: o.barrel, weight: o.weight, ported: o.ported, comp: o.comp, start: o.start || 0, serial: o.serial, wbk: o.wbk, acquired: o.acquired, price: o.price, value: o.value, notes: o.notes });
        if ((o.care || 'std') !== (cur.care || 'std')) {
          const prof = CARE[o.care] || CARE.std;
          const gr = gunRounds(cur);
          let parts = partsOf(n).filter((p) => !isCare(p) || prof.items.some((x) => x[0] === roleOf(p)));
          prof.items.forEach((x) => {
            const ex = parts.find((p) => roleOf(p) === x[0]);
            if (ex) { ex.every = x[2]; ex.days = x[3]; ex.role = x[0]; }
            else parts.unshift({ id: nid(), name: x[1], role: x[0], every: x[2], days: x[3], at: gr, last: today() });
          });
          n.parts = parts;
          n.care = o.care;
        }
        return save(n).then(() => toast('Gespeichert'));
      }
    });
  }

  /* ---------- Detailansicht ---------- */
  function partRowHTML(g, p) {
    const st = partState(p, gunRounds(g), gunFrom(g));
    const due = st.v < 1 ? partDue(g, p) : null;
    return '<div class="prow"><div class="prow-h"><div class="main"><button type="button" class="t" data-act="editPart:' + esc(g.id) + ':' + esc(p.id) + '">' + esc(p.name) + '</button></div><span class="chip ' + st.lvl + '">' + (st.lvl === 'bad' ? 'Fällig' : st.lvl === 'warn' ? 'Bald' : 'OK') + '</span><button type="button" class="btn sm tint" data-act="svc:' + esc(g.id) + ':' + esc(p.id) + '">' + I.check + 'Erledigt</button></div>' + progHTML(st.v, st.lvl) + '<div class="s">' + esc(st.txt) + (due && daysSince(due) >= -730 ? ' · voraussichtlich ' + dayMon(due) : '') + '</div></div>';
  }
  function journalOf(g) {
    const out = glogOf(g).map((l) => Object.assign({}, l));
    partsOf(g).forEach((p) => (Array.isArray(p.log) ? p.log : []).forEach((l) => out.push({ date: l.date, at: l.at, type: 'part', title: p.name + ' erledigt' })));
    return out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (+b.at || 0) - (+a.at || 0));
  }
  const JICON = { add: 'plus', lube: 'drop', clean: 'sparkle', detail: 'wrench', part: 'swap', bat: 'battery', torque: 'torque', job: 'tune', zero: 'scope', mount: 'pin', unmount: 'box', mag: 'mag' };
  function showGun(id) {
    openSheet({
      title: 'Waffe', live: true,
      right: { label: 'Bearbeiten', fn: () => { const g = G(id); if (g) gunForm(g); } },
      render: (e) => {
        const g = G(id);
        if (!g) { gone(e); return ''; }
        const u = gunUse(id), gr = gunRounds(g);
        const pf = platformOf(g.platform);
        const ph = photosOf(id);
        const main = ph.find((p) => p.kind === 'Waffe') || ph[0];
        let h = '';
        if (main) h += '<button type="button" class="hero-img" data-act="viewPhoto:' + esc(main.id) + '">' + phImg(main, 'alt="' + esc(g.name) + '"') + '</button>';
        h += '<div class="sheet-title"><h3>' + esc(g.name) + '</h3><p>' + esc([pf && pf.k !== 'other' ? pf.l : g.kind, g.cal].filter(Boolean).join(' · ')) + '</p></div>';
        h += '<div class="tiles"><div class="tile"><b>' + n0(gr) + '</b><span>Schuss gesamt</span></div><div class="tile"><b>' + n0(u.y) + '</b><span>Schuss ' + new Date().getFullYear() + '</span></div><div class="tile"><b>' + (u.last ? dayMon(u.last) : '–') + '</b><span>Zuletzt benutzt</span></div></div>';
        if (u.off) h += '<p class="fgroup-f">Enthält ' + n0(u.off) + ' Schuss ohne Termin (im Lager als Verbrauch eingetragen).</p>';
        h += '<div class="btns one"><button type="button" class="btn" data-act="maint:' + esc(id) + '">' + I.wrench + ' Wartung eintragen</button></div>';
        const al = gunAlerts(g).filter((x) => x.kind !== 'part');
        if (al.length) h += '<div class="group" style="margin-top:12px">' + al.map(alertRow).join('') + '</div>';
        const care = partsOf(g).filter(isCare), wear = partsOf(g).filter((p) => !isCare(p));
        if (care.length) h += sec('Pflege', '<span class="meta">' + esc((CARE[g.care] || {}).l || '') + '</span>') + '<div class="group">' + care.map((p) => partRowHTML(g, p)).join('') + '</div>';
        const wBad = wear.filter((p) => partState(p, gunRounds(g), gunFrom(g)).v >= 1).length;
        h += secF('Verschleißteile', '<span class="meta' + (wBad ? ' c-bad' : '') + '">' + (wear.length ? (wBad ? wBad + ' fällig' : wear.length + ' · alle ok') : '') + '</span>') + (wear.length ? '<div class="group">' + wear.map((p) => partRowHTML(g, p)).join('') + '</div>' : '<div class="card c-sec" style="font-size:15px">Noch keine Verschleißteile.</div>');
        h += '<div class="btns one"><button type="button" class="btn tint" data-act="addPart:' + esc(id) + '">' + I.plus + ' Wartungsteil hinzufügen</button></div>';
        h += note('Tippe auf einen Namen, um Intervall und Stand zu ändern. Die Prognose nutzt dein Schusstempo der letzten 90 Tage.');
        const ks = gunKits(id);
        h += sec('Ausstattung') + (ks.length ? '<div class="group">' + ks.map(kitRow).join('') + '</div>' : '');
        const gcat = gunCatOf(g);
        if (gcat) {
          const fits = ks.filter((k) => k.cat === 'Optik').map((k) => { const o = k.optId ? OPTICS_BY_ID.get(k.optId) : null; const f = o ? optFit(gcat, o) : null; return '<div class="row"><span class="ico">' + I.scope + '</span><div class="main"><div class="t">' + esc(k.name) + ' ' + (f ? fitChip(f) : '') + '</div><div class="s wrap-t">' + esc(f ? f.s : 'Nicht aus dem Optik-Katalog, deshalb ohne Passt-Hinweis') + '</div></div></div>'; });
          h += secF('Optik-Montage', '<span class="meta">laut Katalog</span>') + '<div class="group"><button type="button" class="row" data-act="gunCatInfo:' + esc(gcat.i) + '"><span class="ico acc">' + I.doc + '</span><div class="main"><div class="t">Datenblatt ' + esc(gunCatName(gcat)) + '</div><div class="s">' + esc(GUN_OPT_L[(gcat.opt || {}).t] || 'Keine Angabe') + '</div></div>' + I.chev + '</button>' + fits.join('') + '<button type="button" class="row" data-act="optFit:' + esc(id) + '"><span class="ico acc">' + I.search + '</span><div class="main"><div class="t">Welche Optik passt?</div><div class="s">Optik-Katalog mit Passt-Hinweis für diese Waffe</div></div>' + I.chev + '</button></div>';
        }
        h += '<div class="btns"><button type="button" class="btn tint" data-act="newKitFor:' + esc(id) + '">' + I.plus + ' Hinzufügen</button>' + (binKits().filter((k) => k.cat !== 'Magazin').length ? '<button type="button" class="btn tint" data-act="mountFromBin:' + esc(id) + '">' + I.box + ' Aus Teilekiste</button>' : '') + '</div>';
        if (u.malRounds > 0) {
          const rate = (u.mal / u.malRounds) * 1000;
          h += secF('Zuverlässigkeit') + '<div class="group"><div class="row"><span class="ico ' + (u.mal ? (rate > 2 ? 'bad' : 'warn') : 'ok') + '">' + (u.mal ? I.warn : I.check) + '</span><div class="main"><div class="t">' + (u.mal ? plural(u.mal, 'Störung', 'Störungen') : 'Keine Störungen') + '</div><div class="s">auf ' + n0(u.malRounds) + ' erfasste Schuss</div></div><div class="end"><div class="v">' + nfx(rate, 1) + '</div><div class="vs">pro 1.000</div></div></div></div>';
        }
        const kv = [['Hersteller', g.make], ['Modell', g.model], ['Lauflänge', g.barrel ? nd(g.barrel, 1) + ' mm' + (g.ported ? ', Ports' : '') + (g.comp ? ', Kompensator' : '') : (g.ported || g.comp ? [g.ported ? 'Ports' : '', g.comp ? 'Kompensator' : ''].filter(Boolean).join(', ') : '')], ['Gewicht', +g.weight ? nd(g.weight, 1) + ' g (leer)' : ''], ['Seriennummer', g.serial], ['WBK', g.wbk], ['Erworben', fd(g.acquired)], ['Kaufpreis', +g.price ? eur(+g.price) : ''], ['Zeitwert', +g.value ? eur(+g.value) : ''], ['Bisher geschossen', +g.start ? n0(g.start) + ' Schuss' : '']].filter((x) => x[1]);
        if (kv.length) h += secF('Angaben') + '<div class="group">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        h += secF('Fotos', ph.length ? '<span class="meta">' + ph.length + '</span>' : '') + photoStrip(ph) + photoBtns('owner:' + id);
        const jl = journalOf(g);
        if (jl.length) h += secF('Wartungsjournal') + '<div class="group">' + jl.slice(0, 15).map((l) => '<div class="row"><span class="ico ' + (l.type === 'add' ? '' : 'ok') + '">' + I[JICON[l.type] || 'check'] + '</span><div class="main"><div class="t wrap-t">' + esc(l.title) + '</div><div class="s wrap-t">' + esc([fd(l.date), l.at != null ? 'bei ' + n0(l.at) + ' Schuss' : '', l.note].filter(Boolean).join(' · ')) + '</div></div></div>').join('') + '</div>';
        const ss = live('ses').filter((s) => sesGuns(s).some((x) => x.gid === id)).sort(bySesDesc);
        if (ss.length) h += secF('Letzte Termine') + '<div class="group">' + ss.slice(0, 5).map((s) => sesRow(s, true)).join('') + '</div>';
        if (g.notes) h += sec('Notizen') + '<div class="card" style="white-space:pre-wrap;font-size:16px">' + esc(g.notes) + '</div>';
        return h;
      },
      mount: (root) => wireOwnerPhotos(root, id, 'Waffe')
    });
  }

  /* ---------- Wartungsteile ---------- */
  function partForm(gid, pid) {
    const g = G(gid);
    if (!g) return;
    const p = pid ? partsOf(g).find((x) => x.id === pid) : null;
    if (pid && !p) return;
    const gr = gunRounds(g);
    openForm({
      title: p ? 'Wartungsteil' : 'Neues Wartungsteil',
      sections: [
        { fields: [{ k: 'name', l: 'Teil oder Aufgabe', req: 1, ph: 'z. B. Schließfeder', chips: p ? null : ['Schließfeder', 'Schlagbolzenfeder', 'Auszieher', 'Abzugsfeder'] }, { k: 'role', l: 'Art', type: 'select', opts: [['part', 'Verschleißteil'], ['lube', 'Pflege: Schmieren'], ['clean', 'Pflege: Grundreinigung'], ['bore', 'Pflege: Laufreinigung']] }] },
        { h: 'Intervall', fields: [{ k: 'every', l: 'Alle … Schuss', type: 'int', min: 0, unit: 'Schuss', ph: 'leer = nicht nach Schuss' }, { k: 'days', l: 'Alle … Tage', type: 'int', min: 0, unit: 'Tage', ph: 'leer = nicht nach Zeit' }], foot: 'Fällig ist, was zuerst erreicht wird.' },
        { h: 'Zuletzt erledigt', fields: [{ k: 'last', l: 'Datum', type: 'date' }, { k: 'at', l: 'Bei Schusszahl', type: 'int', min: 0, unit: 'Schuss', hint: 'Aktueller Zähler: ' + n0(gr) + ' Schuss' }] }
      ],
      values: p ? Object.assign(clone(p), { every: p.every || '', days: p.days || '', role: roleOf(p) === 'bat' ? 'part' : roleOf(p) }) : { last: today(), at: gr, role: 'part' },
      onDelete: p ? () => {
        const cur = G(gid);
        if (!cur) return;
        const backup = clone(cur);
        save(Object.assign(clone(cur), { parts: partsOf(cur).filter((x) => x.id !== pid) })).then(() => toast('Wartungsteil gelöscht', 'Rückgängig', () => save(backup)));
      } : null,
      deleteLabel: 'Wartungsteil löschen',
      onSave(o) {
        if (!o.every && !o.days) { toast('Bitte ein Intervall nach Schuss oder nach Tagen angeben'); return false; }
        const cur = G(gid);
        if (!cur) return;
        const np = Object.assign(p ? clone(p) : { id: nid() }, { name: o.name, role: o.role || 'part', every: o.every || 0, days: o.days || 0, last: o.last || '', at: o.at == null ? gr : o.at });
        const list = partsOf(cur);
        const parts = p ? list.map((x) => (x.id === np.id ? np : x)) : list.concat([np]);
        return save(Object.assign(clone(cur), { parts })).then(() => toast('Gespeichert'));
      }
    });
  }
  /* Ein einzelnes Teil sofort als erledigt markieren. */
  function svc(gid, pid) {
    const g = G(gid);
    if (!g) return;
    const p = partsOf(g).find((x) => x.id === pid);
    if (!p) return;
    const backup = clone(g);
    const gr = gunRounds(g), d = today();
    const role = roleOf(p);
    const parts = partsOf(g).map((x) => (x.id === pid ? Object.assign(clone(x), { at: gr, last: d }) : x));
    const log = glogOf(g).concat([{ id: nid(), date: d, at: gr, type: role === 'part' ? 'part' : role, title: role === 'part' ? p.name + ' getauscht' : p.name + ' erledigt', pids: [pid] }]);
    save(Object.assign(clone(g), { parts, log })).then(() => toast(p.name + ' erledigt', 'Rückgängig', () => save(backup)));
  }

  /* ---------- Wartung eintragen ---------- */
  function maintPick() {
    const gs = live('gun').sort(byName);
    if (!gs.length) { toast('Leg zuerst eine Waffe an'); gunWizard(); return; }
    if (gs.length === 1) { maintSheet(gs[0].id); return; }
    actionSheet('Welche Waffe?', gs.map((g) => ({ icon: I.wrench, label: g.name, sub: n0(gunRounds(g)) + ' Schuss', fn: () => maintSheet(g.id) })));
  }
  function maintSheet(gid) {
    const g = G(gid);
    if (!g) return;
    const ks = gunKits(gid);
    const batKits = ks.filter((k) => k.bat && (k.cat === 'Optik' || k.cat === 'Lampe'));
    const optics = ks.filter((k) => k.cat === 'Optik');
    const mags = ks.filter((k) => k.cat === 'Magazin');
    actionSheet('Wartung: ' + g.name, [
      { icon: I.drop, label: 'Geschmiert', sub: 'Setzt „Schmieren“ zurück', fn: () => maintForm(gid, 'lube') },
      { icon: I.sparkle, label: 'Gereinigt', sub: 'Grundreinigung und Schmieren, optional Lauf', fn: () => maintForm(gid, 'clean') },
      { icon: I.wrench, label: 'Komplettwartung', sub: 'Zerlegt, gereinigt, Teile nach Wahl getauscht', fn: () => maintForm(gid, 'detail') },
      { icon: I.swap, label: 'Teil getauscht', sub: 'Feder, Auszieher oder anderes Verschleißteil', fn: () => maintForm(gid, 'part') },
      batKits.length ? { icon: I.battery, label: 'Batterie gewechselt', sub: batKits.map((k) => k.name).join(', '), fn: () => maintForm(gid, 'bat') } : null,
      optics.length ? { icon: I.torque, label: 'Optik geprüft', sub: 'Drehmoment der Montage kontrolliert', fn: () => maintForm(gid, 'torque') } : null,
      optics.length ? { icon: I.scope, label: 'Eingeschossen', sub: 'Entfernung, Munition, Korrektur', fn: () => (optics.length === 1 ? zeroForm(optics[0].id) : actionSheet('Welche Optik?', optics.map((k) => ({ icon: I.scope, label: k.name, fn: () => zeroForm(k.id) })))) } : null,
      mags.length ? { icon: I.mag, label: 'Magazinfedern getauscht', sub: mags.map((k) => k.name).join(', '), fn: () => (mags.length === 1 ? magSvc(mags[0].id) : actionSheet('Welches Set?', mags.map((k) => ({ icon: I.mag, label: k.name, fn: () => magSvc(k.id) })))) } : null,
      { icon: I.box, label: 'Ausstattung tauschen', sub: 'Optik, Lampe oder Baugruppe ab- oder anbauen', fn: () => swapForm(gid) },
      { icon: I.tune, label: 'Umbau / Tuning', sub: 'Abzug, Federn, Teile – was wurde geändert?', fn: () => maintForm(gid, 'job') }
    ]);
  }
  function maintForm(gid, type) {
    const g = G(gid);
    if (!g) return;
    const parts = partsOf(g);
    const wear = parts.filter((p) => !isCare(p));
    const ks = gunKits(gid);
    const TITLE = { lube: 'Geschmiert', clean: 'Gereinigt', detail: 'Komplettwartung', part: 'Teil getauscht', bat: 'Batterie gewechselt', torque: 'Optik geprüft', job: 'Umbau / Tuning' };
    const sections = [{ fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }] }];
    if (type === 'clean') sections[0].fields.push({ k: 'bore', l: 'Lauf ebenfalls gereinigt', type: 'toggle' });
    if (type === 'part') sections.push({ fields: [{ k: 'pid', l: 'Welches Teil?', type: 'select', req: 1, opts: [['', '– bitte wählen –']].concat(wear.concat(parts.filter(isCare)).map((p) => [p.id, p.name])) }] });
    if (type === 'bat') sections.push({ fields: [{ k: 'kid', l: 'Gerät', type: 'select', req: 1, opts: ks.filter((k) => k.bat).map((k) => [k.id, k.name + ' (' + k.bat + ')']) }] });
    if (type === 'torque') sections.push({ fields: [{ k: 'kid', l: 'Optik', type: 'select', req: 1, opts: ks.filter((k) => k.cat === 'Optik').map((k) => [k.id, k.name]) }, { k: 'torque', l: 'Drehmoment', type: 'num', min: 0, unit: 'Nm' }] });
    if (type === 'job') sections.push({ fields: [{ k: 'title', l: 'Was wurde gemacht?', req: 1, ph: 'z. B. Abzug eingestellt, Federsatz getauscht', chips: ['Abzug eingestellt', 'Federsatz getauscht', 'Neuer Lauf', 'Griffstück bearbeitet'] }] });
    if ((type === 'detail' || type === 'job') && wear.length) sections.push({ h: type === 'detail' ? 'Dabei getauscht' : 'Betroffene Teile zurücksetzen', fields: wear.map((p) => ({ k: 'p_' + p.id, l: p.name, type: 'toggle' })) });
    sections.push({ fields: [{ k: 'note', l: 'Notiz', type: 'textarea', ph: 'optional' }] });
    const infoTxt = { lube: 'Setzt das Intervall „Schmieren“ zurück.', clean: 'Setzt Grundreinigung und Schmieren zurück.', detail: 'Setzt alle Pflegeintervalle zurück und die gewählten Teile.', part: 'Das gewählte Teil zählt ab diesem Datum neu.', bat: 'Die Batterie zählt ab diesem Datum neu.', torque: 'Speichert die Prüfung der Montage.', job: 'Landet im Wartungsjournal der Waffe.' }[type];
    const kv = { date: today(), bore: true };
    if (type === 'torque') { const o = ks.find((k) => k.cat === 'Optik'); if (o) kv.torque = o.torque; }
    openForm({
      title: TITLE[type],
      intro: '<div class="sheet-title"><h3>' + esc(g.name) + '</h3><p>' + esc(infoTxt) + '</p></div>',
      sections, values: kv,
      onSave(v) {
        const cur = G(gid);
        if (!cur) return;
        const at = gunRoundsAt(cur, v.date);
        let roles = [];
        let pids = [];
        let title = TITLE[type];
        const changed = [];
        if (type === 'lube') roles = ['lube'];
        if (type === 'clean') { roles = ['clean', 'lube'].concat(v.bore ? ['bore'] : []); title = v.bore ? 'Gereinigt inkl. Lauf' : 'Gereinigt'; }
        if (type === 'detail') roles = ['lube', 'clean', 'bore'];
        if (type === 'part') { pids = [v.pid]; const p = parts.find((x) => x.id === v.pid); title = (p ? p.name : 'Teil') + (p && isCare(p) ? ' erledigt' : ' getauscht'); }
        if (type === 'detail' || type === 'job') wear.forEach((p) => { if (v['p_' + p.id]) pids.push(p.id); });
        if (type === 'job') title = v.title;
        if (type === 'bat' || type === 'torque') {
          const k = G(v.kid);
          if (!k) return;
          const nk = clone(k);
          if (type === 'bat') { nk.batDate = v.date; title = 'Batterie gewechselt: ' + k.name; }
          else { nk.torqueDate = v.date; if (v.torque != null) nk.torque = v.torque; title = 'Montage geprüft: ' + k.name + (v.torque != null ? ' (' + nd(v.torque, 2) + ' Nm)' : ''); }
          nk.log = kitsLog(k).concat([{ id: nid(), date: v.date, type, title: type === 'bat' ? 'Batterie gewechselt' : 'Drehmoment geprüft', note: v.note }]);
          changed.push(nk);
        }
        const backupG = clone(cur), backups = changed.map((k) => clone(G(k.id)));
        const np = partsOf(cur).map((p) => {
          const hit = roles.indexOf(roleOf(p)) >= 0 || pids.indexOf(p.id) >= 0;
          if (!hit) return p;
          if (validDate(p.last) && p.last > v.date) return p;
          return Object.assign(clone(p), { at, last: v.date });
        });
        const ng = Object.assign(clone(cur), { parts: np, log: glogOf(cur).concat([{ id: nid(), date: v.date, at, type, title, note: v.note, pids }]) });
        return save.apply(null, [ng].concat(changed)).then(() => toast(title, 'Rückgängig', () => save.apply(null, [backupG].concat(backups))));
      }
    });
  }

  /* ================= Ausstattung & Teilekiste ================= */
  function newKit(gid) {
    actionSheet('Neue Ausstattung', [
      { icon: I.scope, label: 'Optik', sub: 'Rotpunkt, Zielfernrohr – mit Batterie und Einschießdaten', fn: () => kitForm(null, { cat: 'Optik', gid }) },
      { icon: I.light, label: 'Waffenlicht', sub: 'Mit Batterie-Erinnerung', fn: () => kitForm(null, { cat: 'Lampe', gid }) },
      { icon: I.wrench, label: 'Baugruppe', sub: 'Lauf, Verschluss, Upper, Griffstück – mit eigenem Schusszähler', fn: () => kitForm(null, { cat: 'Baugruppe', gid }) },
      { icon: I.mag, label: 'Magazin-Set', sub: 'Zählt Schuss für den Federwechsel', fn: () => kitForm(null, { cat: 'Magazin', gid }) }
    ]);
  }
  function catalogPick(title, list, cb) {
    openSheet({
      title, small: false,
      render: () => '<div class="search"><span>' + I.search + '</span><input type="search" data-q placeholder="Hersteller oder Modell suchen" aria-label="Suchen" autocomplete="off"></div><p class="fgroup-f" role="status" data-cnt></p><div class="group" data-list></div>' + note('Batterietyp laut Herstellerangabe. Bitte am Gerät prüfen.'),
      mount: (root, e) => {
        const box = root.querySelector('[data-list]'), cnt = root.querySelector('[data-cnt]'), q = root.querySelector('[data-q]');
        const draw = () => {
          const s = q.value.trim().toLowerCase();
          const hits = list.filter((x) => !s || x[0].toLowerCase().indexOf(s) >= 0);
          cnt.textContent = plural(hits.length, 'Eintrag', 'Einträge');
          box.innerHTML = hits.map((x) => '<button type="button" class="row" data-ci="' + list.indexOf(x) + '"><div class="main"><div class="t">' + esc(x[0]) + '</div><div class="s">' + esc(x[1]) + '</div></div>' + I.chev + '</button>').join('') || '<div class="row"><div class="main c-sec">Nichts gefunden. Trag den Namen einfach selbst ein.</div></div>';
        };
        q.addEventListener('input', draw);
        box.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ci]'); if (!b) return; closeSheet(e); cb(list[+b.dataset.ci]); });
        draw();
      }
    });
  }
  function kitForm(k, preset) {
    const isNew = !k;
    const cat = k ? k.cat : preset.cat;
    const g0 = preset && preset.gid ? G(preset.gid) : null;
    const pf = g0 ? platformOf(g0.platform) : null;
    const where = [['', 'Teilekiste (nicht montiert)']].concat(live('gun').sort(byName).map((g) => [g.id, g.name]));
    let sec1 = [{ k: 'name', l: 'Bezeichnung', req: 1 }];
    if (cat === 'Optik') sec1 = [{ k: 'name', l: 'Optik', req: 1, ph: 'z. B. Holosun HS507C X2', btn: 'Katalog' }, { k: 'serial', l: 'Seriennummer' }];
    if (cat === 'Lampe') sec1 = [{ k: 'name', l: 'Waffenlicht', req: 1, ph: 'z. B. Streamlight TLR-7 A', btn: 'Katalog' }, { k: 'serial', l: 'Seriennummer' }];
    if (cat === 'Baugruppe') sec1 = [{ k: 'name', l: 'Baugruppe', req: 1, ph: 'z. B. Lauf 5", Verschluss', chips: isNew ? (pf ? pf.groups : ['Lauf', 'Verschluss', 'Griffstück', 'Upper']) : null }, { k: 'serial', l: 'Seriennummer' }];
    if (cat === 'Magazin') sec1 = [{ k: 'name', l: 'Name des Sets', req: 1, ph: 'z. B. Wettkampf-Magazine' }, { k: 'qty', l: 'Anzahl Magazine', type: 'int', min: 1 }];
    const sections = [{ fields: sec1 }];
    if (isNew) sections.push({ fields: [{ k: 'gid', l: cat === 'Magazin' ? 'Gehört zu' : 'Montiert an', type: 'select', opts: where }, { k: 'base', l: 'Bisher geschossen', type: 'int', min: 0, unit: 'Schuss', hint: cat === 'Baugruppe' ? 'Bei der Original-Baugruppe die Schusszahl der Waffe.' : 'Schuss, bevor du sie hier erfasst.' }] });
    else if (cat === 'Magazin') sections.push({ fields: [{ k: 'gid', l: 'Gehört zu', type: 'select', opts: where, missing: '– gelöschte Waffe –' }, { k: 'base', l: 'Bisher geschossen', type: 'int', min: 0, unit: 'Schuss' }] });
    else sections.push({ fields: [{ k: 'base', l: 'Schuss vor der Erfassung', type: 'int', min: 0, unit: 'Schuss' }], foot: 'Montieren und Abbauen über die Detailansicht.' });
    if (cat === 'Optik' || cat === 'Lampe') sections.push({ h: 'Batterie', fields: [{ k: 'bat', l: 'Typ', type: 'select', opts: BATS }, { k: 'batDate', l: 'Eingesetzt am', type: 'date' }, { k: 'batDays', l: 'Wechseln alle', type: 'int', min: 0, unit: 'Tage', hint: '0 = keine Erinnerung' }] });
    if (cat === 'Optik') sections.push({ h: 'Montage', fields: [{ k: 'torque', l: 'Drehmoment', type: 'num', min: 0, unit: 'Nm' }, { k: 'torqueDate', l: 'Zuletzt geprüft', type: 'date' }] });
    if (cat === 'Magazin') sections.push({ h: 'Federn', fields: [{ k: 'every', l: 'Wechseln alle', type: 'int', min: 0, unit: 'Schuss je Magazin', hint: 'Angabe je Magazin, wie beim Hersteller. Bei einem Set teilt die App die Schusszahl gleichmäßig auf die Magazine auf. 0 = keine Erinnerung.' }] });
    sections.push({ h: 'Versicherung', fields: [{ k: 'price', l: 'Kaufpreis', type: 'num', min: 0, unit: '€' }, { k: 'bought', l: 'Gekauft am', type: 'date', hint: 'Für die Ausgaben je Jahr. Leer: Datum der Anlage.' }, { k: 'value', l: 'Zeitwert', type: 'num', min: 0, unit: '€' }, { k: 'note', l: 'Notiz', type: 'textarea' }] });
    let optId = k && k.optId ? k.optId : '';
    const vals = k ? clone(k) : { gid: preset.gid || '', base: cat === 'Baugruppe' && g0 ? gunRounds(g0) : 0, qty: 3, every: cat === 'Magazin' ? 5000 : 0, bat: cat === 'Lampe' ? 'CR123A' : 'CR2032', batDate: today(), batDays: 365, torqueDate: today() };
    openForm({
      title: (isNew ? 'Neu: ' : '') + (cat === 'Lampe' ? 'Waffenlicht' : cat === 'Magazin' ? 'Magazin-Set' : cat),
      sections, values: vals,
      onDelete: isNew ? null : () => removeRec(k.id, cat + ' gelöscht', photosOf(k.id)),
      deleteLabel: 'Löschen',
      mount(root) {
        root.addEventListener('click', (ev) => {
          const ib = ev.target.closest('[data-inbtn]');
          if (!ib) return;
          if (cat === 'Optik') {
            const gs = root.querySelector('[data-k="gid"]'), gg = gs ? G(gs.value) : k ? kitGun(k) : null;
            const gc = gunCatOf(gg);
            opticCatalog({ u: optUseFor(gg ? gg.kind : ''), gun: gc ? { cat: gc, name: gg.name } : null, pick: (it) => { optId = it.i; applyOptic(root, { name: 'name', bat: 'bat', days: 'batDays' }, it); } });
            return;
          }
          catalogPick('Lampen-Katalog', LIGHTS, (item) => {
            root.querySelector('[data-k="name"]').value = item[0];
            root.querySelector('[data-k="bat"]').innerHTML = optsHTML(BATS, item[1]);
          });
        });
      },
      onSave(o) {
        if (isNew) {
          const rec = { t: 'kit', id: nid(), cat, name: o.name, serial: o.serial || '', base: o.base || 0, price: o.price, bought: o.bought || '', value: o.value, note: o.note, log: [] };
          if (cat === 'Optik' || cat === 'Lampe') Object.assign(rec, { bat: o.bat, batDate: o.batDate || today(), batDays: o.batDays || 0 });
          if (cat === 'Optik') Object.assign(rec, { torque: o.torque, torqueDate: o.torqueDate, zero: [], optId: optIdFor(o.name, optId) });
          if (cat === 'Magazin') Object.assign(rec, { qty: o.qty || 1, gid: o.gid || '', every: o.every || 0, at: o.base || 0 });
          const recs = [rec];
          if (cat !== 'Magazin') {
            rec.mounts = [];
            const g = G(o.gid);
            if (g) {
              rec.mounts.push({ gid: g.id, at: gunRounds(g), from: today(), off: null });
              rec.log.push({ id: nid(), date: today(), type: 'mount', title: 'An ' + g.name + ' montiert' });
              recs.push(Object.assign(clone(g), { log: glogOf(g).concat([{ id: nid(), date: today(), at: gunRounds(g), type: 'mount', title: cat + ' montiert: ' + o.name }]) }));
            }
          }
          return save.apply(null, recs).then(() => { toast(cat === 'Magazin' ? 'Magazin-Set angelegt' : cat + ' angelegt'); if (cat === 'Optik' && G(o.gid)) toast('Optik angelegt – jetzt einschießen?', 'Eintragen', () => zeroForm(rec.id)); });
        } else {
          const cur = G(k.id);
          if (!cur) return;
          const n = Object.assign(clone(cur), { name: o.name, serial: o.serial || '', base: o.base || 0, price: o.price, bought: o.bought || '', value: o.value, note: o.note });
          if (cat === 'Optik' || cat === 'Lampe') Object.assign(n, { bat: o.bat, batDate: o.batDate, batDays: o.batDays || 0 });
          if (cat === 'Optik') Object.assign(n, { torque: o.torque, torqueDate: o.torqueDate, optId: optIdFor(o.name, optId) });
          if (cat === 'Magazin') Object.assign(n, { qty: o.qty || 1, gid: o.gid || '', every: o.every || 0 });
          return save(n).then(() => toast('Gespeichert'));
        }
      }
    });
  }
  function showKit(id) {
    openSheet({
      title: 'Ausstattung', live: true,
      right: { label: 'Bearbeiten', fn: () => { const k = G(id); if (k) kitForm(k); } },
      render: (e) => {
        const k = G(id);
        if (!k) { gone(e); return ''; }
        const g = kitGun(k), a = kitActive(k);
        const b = batState(k), z = zeroState(k), m = magState(k);
        const ph = photosOf(id);
        let h = '<div class="sheet-title"><h3>' + esc(k.name) + '</h3><p>' + esc([k.cat === 'Lampe' ? 'Waffenlicht' : k.cat, g ? (k.cat === 'Magazin' ? 'für ' : 'an ') + g.name : kitGunId(k) ? 'Waffe gelöscht' : k.cat === 'Magazin' ? 'ohne Waffe' : 'in der Teilekiste'].join(' · ')) + '</p></div>';
        const tiles = ['<div class="tile"><b>' + n0(kitRounds(k)) + '</b><span>Schuss</span></div>'];
        if (b) tiles.push('<div class="tile' + (b.lvl === 'bad' ? ' bad' : '') + '"><b>' + (b.v >= 1 ? 'Fällig' : n0(Math.max(0, (+k.batDays || 0) - Math.max(0, daysSince(k.batDate))))) + '</b><span>' + (b.v >= 1 ? 'Batterie' : 'Tage bis Batterie') + '</span></div>');
        if (k.cat === 'Magazin' && +k.qty > 1) tiles.push('<div class="tile"><b>' + n0(kitRounds(k) / Math.round(+k.qty)) + '</b><span>Schuss je Magazin</span></div>');
        if (m) tiles.push('<div class="tile' + (m.lvl === 'bad' ? ' bad' : '') + '"><b>' + (m.v >= 1 ? 'Fällig' : n0(+k.every - m.since)) + '</b><span>' + (m.v >= 1 ? 'Federn' : m.qty > 1 ? 'je Magazin bis Federn' : 'Schuss bis Federn') + '</span></div>');
        if (a && validDate(a.from)) tiles.push('<div class="tile"><b>' + dayMon(a.from) + '</b><span>montiert seit</span></div>');
        h += '<div class="tiles' + (tiles.length === 2 ? ' t2' : '') + '">' + tiles.slice(0, 3).join('') + '</div>';
        const btns = [];
        if (k.cat === 'Optik') btns.push('<button type="button" class="btn" data-act="zeroNew:' + esc(id) + '">' + I.scope + ' Einschießen eintragen</button>');
        if (b) btns.push('<button type="button" class="btn tint" data-act="batSwap:' + esc(id) + '">' + I.battery + ' Batterie gewechselt</button>');
        if (m) btns.push('<button type="button" class="btn tint" data-act="magSvc:' + esc(id) + '">' + I.mag + ' Federn getauscht</button>');
        if (k.cat !== 'Magazin') btns.push(g ? '<button type="button" class="btn tint" data-act="unmount:' + esc(id) + '">' + I.box + ' Abbauen · in die Teilekiste</button>' : '<button type="button" class="btn tint" data-act="mountPick:' + esc(id) + '">' + I.pin + ' An Waffe montieren</button>');
        h += '<div class="btns one">' + btns.join('') + '</div>';
        if (z) {
          h += sec('Einschießen') + '<div class="group"><div class="row"><span class="ico ' + (z.ok ? 'ok' : 'warn') + '">' + I.scope + '</span><div class="main"><div class="t">' + esc(z.txt) + '</div>' + (z.z ? '<div class="s wrap-t">' + esc(zeroLine(z.z)) + '</div>' : '<div class="s">Trag ein, auf welche Entfernung und mit welcher Munition die Optik passt.</div>') + '</div></div>' +
            zerosOf(k).slice(1, 6).map((x) => '<button type="button" class="row" data-act="zeroEdit:' + esc(id) + ':' + esc(x.id) + '"><div class="main"><div class="t">' + nd(x.dist, 0) + ' m · ' + fd(x.date) + '</div><div class="s wrap-t">' + esc(zeroLine(x)) + '</div></div>' + I.chev + '</button>').join('') + '</div>';
          if (z.z) h += '<div class="btns one"><button type="button" class="btn tint" data-act="zeroEdit:' + esc(id) + ':' + esc(z.z.id) + '">Letzten Eintrag bearbeiten</button></div>';
        }
        const kv = [['Batterie', k.bat === 'keine' ? 'ohne Batterie' : k.bat ? k.bat + (validDate(k.batDate) ? ', eingesetzt ' + fd(k.batDate) : '') : ''], ['Drehmoment', k.torque ? nd(k.torque, 2) + ' Nm' + (validDate(k.torqueDate) ? ', geprüft ' + fd(k.torqueDate) : '') : ''], ['Magazine', k.cat === 'Magazin' && k.qty ? k.qty + ' Stück' : ''], ['Seriennummer', k.serial], ['Kaufpreis', +k.price ? eur(+k.price) : ''], ['Zeitwert', +k.value ? eur(+k.value) : '']].filter((x) => x[1]);
        if (kv.length) h += secF('Angaben') + '<div class="group">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        const od = k.cat === 'Optik' && k.optId ? OPTICS_BY_ID.get(k.optId) : null;
        if (od) h += '<div class="btns one"><button type="button" class="btn tint" data-act="optInfo:' + esc(od.i) + '">' + I.doc + ' Datenblatt aus dem Katalog</button></div>';
        const ms = kitMounts(k).slice().reverse();
        if (ms.length) h += secF('Montiert an') + '<div class="group">' + ms.map((mm) => { const gg = G(mm.gid); const r = (mm.off != null ? +mm.off : gg ? gunRounds(gg) : +mm.at || 0) - (+mm.at || 0); return '<div class="row"><span class="ico">' + I.pin + '</span><div class="main"><div class="t">' + esc(gg ? gg.name : 'Gelöschte Waffe') + '</div><div class="s">' + esc(fd(mm.from) + ' – ' + (mm.off == null ? 'heute' : fd(mm.to))) + '</div></div><div class="end"><div class="v">' + n0(Math.max(0, r)) + '</div><div class="vs">Schuss</div></div></div>'; }).join('') + '</div>';
        const lg = kitsLog(k).slice().sort(byDateDesc);
        if (lg.length) h += secF('Verlauf') + '<div class="group">' + lg.slice(0, 12).map((l) => '<div class="row"><span class="ico ok">' + I[JICON[l.type] || 'check'] + '</span><div class="main"><div class="t wrap-t">' + esc(l.title) + '</div><div class="s wrap-t">' + esc([fd(l.date), l.note].filter(Boolean).join(' · ')) + '</div></div></div>').join('') + '</div>';
        if (k.note) h += sec('Notiz') + '<div class="card" style="white-space:pre-wrap;font-size:16px">' + esc(k.note) + '</div>';
        h += secF('Fotos') + photoStrip(ph) + photoBtns('owner:' + id);
        return h;
      },
      mount: (root) => wireOwnerPhotos(root, id, 'Foto')
    });
  }
  function zeroLine(z) {
    const a = G(z.aid), l = G(z.lid);
    return [a ? a.name : l ? loadName(l) : '', z.gr ? nd(z.gr, 1) + ' gr' : '', z.v0 ? nd(z.v0, 0) + ' m/s' : '', z.note].filter(Boolean).join(' · ');
  }
  function zeroForm(kid, zid) {
    const k = G(kid);
    if (!k) return;
    const z = zid ? zerosOf(k).find((x) => x.id === zid) : null;
    const g = kitGun(k);
    const prev = zerosOf(k)[0];
    const base = z ? clone(z) : { date: today(), dist: prev ? prev.dist : 25, aid: g ? lastAmmoFor(g.id) : '', lid: '' };
    if (!z && base.aid) { const a = G(base.aid); if (a && a.lid && G(a.lid)) base.gr = G(a.lid).gr; }
    openForm({
      title: z ? 'Einschießen bearbeiten' : 'Eingeschossen',
      intro: '<div class="sheet-title"><h3>' + esc(k.name) + '</h3><p>' + esc(g ? 'an ' + g.name : 'nicht montiert') + '</p></div>',
      sections: [
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'dist', l: 'Fleckschuss-Entfernung', type: 'num', req: 1, min: 1, unit: 'm', chips: ['10', '25', '50', '100'] }] },
        { h: 'Munition', fields: [{ k: 'aid', l: 'Munitionssorte', type: 'select', opts: ammoOpts(), missing: '– gelöschte Munition –' }, { k: 'lid', l: 'oder Ladung', type: 'select', opts: loadOpts(), missing: '– gelöschte Ladung –', hide: !RL() && !base.lid }, { k: 'gr', l: 'Geschossgewicht', type: 'num', min: 0, unit: 'gr' }, { k: 'v0', l: 'v0', type: 'num', min: 0, unit: 'm/s' }] },
        { fields: [{ k: 'note', l: 'Korrektur / Notiz', type: 'textarea', ph: 'z. B. 3 Klicks hoch, 1 rechts' }] }
      ],
      values: base,
      onDelete: z ? () => { const cur = G(kid); if (!cur) return; const backup = clone(cur); save(Object.assign(clone(cur), { zero: (cur.zero || []).filter((x) => x.id !== zid) })).then(() => toast('Eintrag gelöscht', 'Rückgängig', () => save(backup))); } : null,
      deleteLabel: 'Eintrag löschen',
      mount(root) {
        const sa = root.querySelector('[data-k="aid"]'), sl = root.querySelector('[data-k="lid"]'), gr = root.querySelector('[data-k="gr"]');
        sl.addEventListener('change', () => { const l = G(sl.value); if (l && l.gr && !gr.value) gr.value = fmtIn(l.gr); });
        sa.addEventListener('change', () => { const a = G(sa.value); if (a && G(a.lid)) { sl.value = a.lid; if (G(a.lid).gr && !gr.value) gr.value = fmtIn(G(a.lid).gr); } });
      },
      onSave(o) {
        const cur = G(kid);
        if (!cur) return;
        const entry = Object.assign(z ? clone(z) : { id: nid() }, { date: o.date, dist: o.dist, aid: o.aid, lid: o.lid, gr: o.gr, v0: o.v0, note: o.note });
        const list = (Array.isArray(cur.zero) ? cur.zero : []).filter((x) => x.id !== entry.id).concat([entry]);
        const nk = Object.assign(clone(cur), { zero: list });
        const recs = [nk];
        if (!z) {
          nk.log = kitsLog(cur).concat([{ id: nid(), date: o.date, type: 'zero', title: 'Eingeschossen auf ' + nd(o.dist, 0) + ' m', note: o.note }]);
          const gg = kitGun(cur);
          if (gg) recs.push(Object.assign(clone(gg), { log: glogOf(gg).concat([{ id: nid(), date: o.date, at: gunRoundsAt(gg, o.date), type: 'zero', title: cur.name + ' eingeschossen auf ' + nd(o.dist, 0) + ' m', note: o.note }]) }));
        }
        return save.apply(null, recs).then(() => toast('Gespeichert'));
      }
    });
  }
  function batSwap(kid) {
    const k = G(kid);
    if (!k) return;
    const backup = clone(k);
    const recs = [Object.assign(clone(k), { batDate: today(), log: kitsLog(k).concat([{ id: nid(), date: today(), type: 'bat', title: 'Batterie gewechselt' + (k.bat ? ' (' + k.bat + ')' : '') }]) })];
    const g = kitGun(k);
    const gb = g ? clone(g) : null;
    if (g) recs.push(Object.assign(clone(g), { log: glogOf(g).concat([{ id: nid(), date: today(), at: gunRounds(g), type: 'bat', title: 'Batterie gewechselt: ' + k.name }]) }));
    save.apply(null, recs).then(() => toast('Batterie gewechselt', 'Rückgängig', () => save.apply(null, [backup].concat(gb ? [gb] : []))));
  }
  function magSvc(kid) {
    const k = G(kid);
    if (!k) return;
    const backup = clone(k);
    save(Object.assign(clone(k), { at: kitRounds(k), last: today(), log: kitsLog(k).concat([{ id: nid(), date: today(), type: 'mag', title: 'Federn getauscht bei ' + n0(kitRounds(k)) + ' Schuss' }]) })).then(() => toast('Magazinfedern getauscht', 'Rückgängig', () => save(backup)));
  }
  /* Montieren und Abbauen: der Schusszähler läuft nur, solange das Teil an einer Waffe ist. */
  function mountRecs(k, gid) {
    const recs = [];
    const nk = clone(k);
    const a = kitActive(nk);
    if (a) {
      const og = G(a.gid);
      a.off = og ? gunRounds(og) : +a.at || 0;
      a.to = today();
      nk.log = kitsLog(nk).concat([{ id: nid(), date: today(), type: 'unmount', title: 'Abgebaut' + (og ? ' von ' + og.name : '') }]);
      if (og) recs.push(Object.assign(clone(og), { log: glogOf(og).concat([{ id: nid(), date: today(), at: gunRounds(og), type: 'unmount', title: k.cat + ' abgebaut: ' + k.name }]) }));
    }
    const g = G(gid);
    if (g) {
      nk.mounts = kitMounts(nk).concat([{ gid, at: gunRounds(g), from: today(), off: null }]);
      nk.log = kitsLog(nk).concat([{ id: nid(), date: today(), type: 'mount', title: 'An ' + g.name + ' montiert' }]);
      const existing = recs.find((r) => r.id === g.id);
      const base = existing || clone(g);
      base.log = glogOf(base).concat([{ id: nid(), date: today(), at: gunRounds(g), type: 'mount', title: k.cat + ' montiert: ' + k.name }]);
      if (!existing) recs.push(base);
    }
    recs.unshift(nk);
    return recs;
  }
  function unmountKit(kid) {
    const k = G(kid);
    if (!k || !kitActive(k)) return;
    const backups = [clone(k)];
    const og = kitGun(k);
    if (og) backups.push(clone(og));
    save.apply(null, mountRecs(k, '')).then(() => toast(k.name + ' liegt in der Teilekiste', 'Rückgängig', () => save.apply(null, backups)));
  }
  function mountKit(kid, gid) {
    const k = G(kid), g = G(gid);
    if (!k || !g) return;
    save.apply(null, mountRecs(k, gid)).then(() => { toast(k.name + ' an ' + g.name + ' montiert'); if (k.cat === 'Optik') toast('Nach dem Montieren neu einschießen?', 'Eintragen', () => zeroForm(kid)); });
  }
  function mountPick(kid) {
    const k = G(kid);
    if (!k) return;
    const gs = live('gun').sort(byName);
    if (!gs.length) { toast('Leg zuerst eine Waffe an'); return; }
    actionSheet(k.name + ' montieren an', gs.map((g) => ({ icon: I.pin, label: g.name, sub: [g.kind, g.cal].filter(Boolean).join(' · '), fn: () => mountKit(kid, g.id) })));
  }
  function mountFromBin(gid) {
    const list = binKits().filter((k) => k.cat !== 'Magazin');
    if (!list.length) { toast('Die Teilekiste ist leer'); return; }
    actionSheet('Aus der Teilekiste', list.map((k) => ({ icon: I[KIT_ICON[k.cat]], label: k.name, sub: k.cat + ' · ' + n0(kitRounds(k)) + ' Schuss', fn: () => mountKit(k.id, gid) })));
  }
  function swapForm(gid) {
    const g = G(gid);
    if (!g) return;
    const on = gunKits(gid).filter((k) => k.cat !== 'Magazin');
    const bin = binKits().filter((k) => k.cat !== 'Magazin');
    if (!on.length && !bin.length) { toast('Noch keine Ausstattung angelegt'); newKit(gid); return; }
    openForm({
      title: 'Ausstattung tauschen',
      intro: '<div class="sheet-title"><h3>' + esc(g.name) + '</h3><p>Abgebautes landet mit seinem Schusszähler in der Teilekiste.</p></div>',
      sections: [{ fields: [{ k: 'off', l: 'Abbauen', type: 'select', opts: [['', '– nichts –']].concat(on.map((k) => [k.id, k.cat + ': ' + k.name])) }, { k: 'onk', l: 'Anbauen', type: 'select', opts: [['', '– nichts –']].concat(bin.map((k) => [k.id, k.cat + ': ' + k.name + ' (' + n0(kitRounds(k)) + ' Schuss)'])) }], foot: 'Neue Teile legst du über „Ausstattung → Hinzufügen“ an.' }],
      values: {},
      onSave(v) {
        if (!v.off && !v.onk) { toast('Bitte etwas auswählen'); return false; }
        let recs = [];
        if (v.off) recs = recs.concat(mountRecs(G(v.off), ''));
        MEMO.clear();
        if (v.onk) {
          const kk = G(v.onk);
          const ng = recs.find((r) => r.id === gid);
          const r2 = mountRecs(kk, gid);
          r2.forEach((r) => { if (r.id === gid && ng) { ng.log = glogOf(ng).concat(glogOf(r).slice(glogOf(G(gid)).length)); } else recs.push(r); });
        }
        return save.apply(null, recs).then(() => toast('Ausstattung getauscht'));
      }
    });
  }

  /* ================= Optik-Katalog ================= */
  /* Die Daten stehen in 05-optics.js (aus Herstellerangaben erzeugt). Hier: Suche, Liste und Datenblatt. */
  const OPT_TYPES = ['Rotpunkt', 'Holo', 'Prisma', 'LPVO', 'ZF', 'Magnifier'];
  const OPT_CHIP_L = { Rotpunkt: 'Rotpunkt', Holo: 'Holo', Prisma: 'Prisma', LPVO: 'LPVO', ZF: 'Zielfernrohr', Magnifier: 'Vergrößerer' };
  const OPT_TYPE_L = { Rotpunkt: 'Rotpunktvisier', Holo: 'Holo-Visier', Prisma: 'Prismenvisier', LPVO: 'LPVO (variabel ab 1×)', ZF: 'Zielfernrohr', Magnifier: 'Vergrößerer (Magnifier)' };
  const OPT_USE_L = { K: 'Kurzwaffe', L: 'Langwaffe', KL: 'Kurz- und Langwaffe' };
  const OPT_PLANE_L = { FFP: 'FFP (erste Bildebene)', SFP: 'SFP (zweite Bildebene)' };
  const OPTICS_BY_ID = new Map();
  const optName = (o) => o.b + ' ' + o.m;
  const optKey = (s) => String(s == null ? '' : s).toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  OPTICS_DB.forEach((o) => {
    OPTICS_BY_ID.set(o.i, o);
    o._n = optKey(optName(o));
    o._nc = o._n.replace(/ /g, '');
    o._q = optKey([optName(o), OPT_CHIP_L[o.t], o.fp, o.dot, o.mag].filter(Boolean).join(' '));
    /* Ohne Leerzeichen je Feld einzeln, damit ein Suchwort nicht über Feldgrenzen hinweg trifft („xr“ in „Osight X“ + „Rotpunkt“). */
    o._cs = [optName(o), OPT_CHIP_L[o.t], o.fp, o.dot, o.mag].filter(Boolean).map((x) => optKey(x).replace(/ /g, ''));
  });
  const optUseCount = (u) => OPTICS_DB.filter((o) => u === 'A' || o.u === 'KL' || o.u === u).length;
  /* Vorauswahl nach Waffenart: Kurzwaffe -> K, Langwaffe -> L, alles andere (z. B. PCC) -> Alle. Umschalten bleibt jederzeit möglich. */
  function optUseFor(kind) { return kind === 'Kurzwaffe' ? 'K' : kind === 'Langwaffe' ? 'L' : 'A'; }
  /* Katalog-ID nur behalten, wenn der Name noch genau dem Katalogeintrag entspricht. */
  function optIdFor(name, id) { const o = id ? OPTICS_BY_ID.get(id) : null; return o && optName(o).toLowerCase() === String(name || '').trim().toLowerCase() ? id : ''; }

  /* Suche: Treffer im Namen zuerst (auch ohne Leer- und Bindestriche, z. B. „micro t2“), dann Treffer in Footprint, Absehen und Typ.
     Einzelne Zeichen („t“, „x“) zählen nur, wenn es keine längeren Suchwörter gibt. */
  function optFilter(st, skip) {
    const qk = optKey(st.q), qc = qk.replace(/ /g, '');
    let toks = qk.split(' ').filter(Boolean);
    const long = toks.filter((t) => t.length > 1);
    if (long.length) toks = long;
    skip = skip || '';
    const out = [];
    OPTICS_DB.forEach((o) => {
      if (st.u === 'K' && o.u === 'L') return;
      if (st.u === 'L' && o.u === 'K') return;
      if (skip.indexOf('t') < 0 && st.t && o.t !== st.t) return;
      if (skip.indexOf('b') < 0 && st.b && o.b !== st.b) return;
      let s = 0;
      if (qc) {
        if (o._nc.indexOf(qc) >= 0) s = 0;
        else if (toks.every((t) => o._n.indexOf(t) >= 0 || o._nc.indexOf(t) >= 0)) s = 1;
        else if (toks.every((t) => o._q.indexOf(t) >= 0 || o._cs.some((c) => c.indexOf(t) >= 0))) s = 2;
        else return;
      }
      out.push([s, o]);
    });
    if (qc) out.sort((a, b) => a[0] - b[0]);
    return out.map((x) => x[1]);
  }
  function optSub(o) {
    if (o.x) return 'Nur Batterietyp erfasst · ' + o.bat;
    return [OPT_CHIP_L[o.t], o.mag, o.w != null ? nd(o.w, 1) + ' g' : (o.wm != null ? nd(o.wm, 1) + ' g mit Montage' : ''), o.bat && o.bat !== 'keine' ? o.bat : ''].filter(Boolean).join(' · ');
  }
  function optDims(o) {
    const v = [o.L, o.B, o.H];
    if (v.every((x) => x != null)) return v.map((x) => nd(x, 1)).join(' × ') + ' mm (L × B × H)';
    const n = ['Länge', 'Breite', 'Höhe'];
    return v.map((x, i) => (x != null ? n[i] + ' ' + nd(x, 1) + ' mm' : '')).filter(Boolean).join(' · ');
  }
  function optSrcHTML(o) {
    if (o.s) return '<a class="link" href="https://' + esc(o.s) + '" target="_blank" rel="noopener noreferrer">' + esc(o.s.replace(/^www\./, '').split('/')[0]) + '</a>';
    if (o.st) return esc(o.st);
    return 'bisheriger Katalog, nicht geprüft';
  }

  function opticHTML(o, canPick, extra) {
    let h = '<div class="sheet-title"><h3>' + esc(optName(o)) + '</h3><p>' + esc([OPT_TYPE_L[o.t], OPT_USE_L[o.u]].join(' · ')) + '</p></div>' + (extra || '');
    const tiles = [];
    /* Kacheln sind schmal: ab 7 Zeichen kleinere Schrift, bei Akku nur „Akku“ und bei zwei Typen nur der erste (die Zeile „Batterie“ darunter nennt alles). */
    const tile = (txt, lab) => ['<b' + (txt.length > 6 ? ' class="sm"' : '') + '>' + esc(txt) + '</b><span>' + lab + '</span>'];
    if (o.w != null) tiles.push(tile(nd(o.w, 1) + ' g', 'Gewicht'));
    if (o.mag && o.mag.length <= 5) tiles.push(tile(o.mag, 'Vergrößerung'));
    else if (o.L != null) tiles.push(tile(nd(o.L, 1) + ' mm', 'Länge'));
    if (o.bat) tiles.push(tile(o.bat === 'keine' ? 'ohne' : o.bat.replace(/^(Akku)\s*\(.*\)$/, '$1').split(' / ')[0], 'Batterie'));
    if (tiles.length) h += '<div class="tiles' + (tiles.length < 3 ? ' t2' : '') + '">' + tiles.map((t) => '<div class="tile">' + t[0] + '</div>').join('') + '</div>';
    if (canPick) h += '<div class="btns one"><button type="button" class="btn" data-opick>' + I.check + ' In meine Ausstattung übernehmen</button></div>';
    if (o.x) {
      h += '<div class="card" style="margin-top:14px;font-size:15px"><b>Nur Name und Batterietyp</b><p style="margin:6px 0 0;color:var(--sec)">Dieser Eintrag stammt aus dem bisherigen Katalog. Die Herstellerseite wurde noch nicht ausgewertet. Gewicht, Maße und Anzugsmoment fehlen deshalb. Batterie bitte am Gerät prüfen.</p></div>';
      h += sec('Quelle') + '<div class="group"><div class="kv"><span>Quelle</span><b>' + optSrcHTML(o) + '</b></div></div>';
      return h;
    }
    const kv = [];
    const add = (l, v, raw) => { if (v != null && v !== '') kv.push('<div class="kv"><span>' + l + '</span><b>' + (raw ? v : esc(v)) + '</b></div>'); };
    add('Gewicht', o.w != null ? nd(o.w, 1) + ' g' : '');
    add('Gewicht mit Montage', o.wm != null ? nd(o.wm, 1) + ' g' : '');
    add('Maße', optDims(o) || o.dt);
    add('Batterie', o.bat === 'keine' ? 'ohne Batterie' : o.bat);
    add('Laufzeit', o.life);
    add('Absehen / Punkt', o.dot);
    add('Vergrößerung', o.mag);
    add('Mittelrohr', o.tube);
    add('Bildebene', OPT_PLANE_L[o.plane] || o.plane);
    add('Verstellung je Klick', o.clk);
    add('Beleuchtung', o.ill);
    add('Augenabstand', o.er);
    add('Sehfeld (auf 100 m)', o.fov);
    add('Fenster / Objektiv', o.win);
    add('Wasserschutz', o.ip);
    add('Footprint / Montage', o.fp);
    h += sec('Technische Daten') + '<div class="group">' + (kv.join('') || '<div class="row"><div class="main c-sec">Der Hersteller nennt keine Daten.</div></div>') + '</div>';
    if (o.tq && o.tq.length) {
      h += sec('Anzugsmoment laut Hersteller') + '<div class="group">' + o.tq.map((t) => '<div class="row"><span class="ico">' + I.torque + '</span><div class="main"><div class="t">' + nd(t[0], 2) + ' Nm' + (t[3] && !/Nm$/.test(t[3]) ? ' · ' + esc(t[3]) : '') + '</div><div class="s wrap-t">' + esc([t[1], t[2]].filter(Boolean).join(' · ')) + '</div></div></div>').join('') + '</div>' +
        note('Das gilt nur für die genannte Verbindung. Für deine Montage zählt die Anleitung der Montage.');
    } else {
      h += sec('Anzugsmoment') + '<div class="group"><div class="row"><span class="ico">' + I.torque + '</span><div class="main"><div class="t">Vom Hersteller nicht angegeben</div><div class="s wrap-t">Bitte in der Anleitung der Optik oder der Montage nachsehen.</div></div></div></div>';
    }
    const notes = [];
    if (o.v) notes.push('Herkunft der Werte: ' + o.v + '.');
    if (o.dn) notes.push(o.dn);
    if (o.n) notes.push(o.n);
    if (o.conv) notes.push('Der Hersteller nennt Zoll, oz, ft oder in-lbs. Die App zeigt mm, g, m und Nm, umgerechnet und gerundet.');
    if (notes.length) h += sec('Hinweise') + '<div class="card" style="font-size:15px">' + notes.map((n, i) => '<p style="margin:0' + (i < notes.length - 1 ? ' 0 8px' : '') + '">' + esc(n) + '</p>').join('') + '</div>';
    h += sec('Quelle') + '<div class="group"><div class="kv"><span>Quelle</span><b>' + optSrcHTML(o) + '</b></div><div class="kv"><span>Stand</span><b>' + OPTICS_ASOF + '</b></div></div>';
    h += note((o.v ? 'Herkunft der Werte steht unter „Hinweise“. ' : 'Angaben laut Hersteller. ') + 'Leere Felder hat der Hersteller nicht genannt. „' + OPT_USE_L[o.u] + '“ ordnet die App nach Bauform zu und ist keine Herstellerangabe.');
    return h;
  }

  function opticSheet(it, ctx) {
    if (!it) return;
    ctx = ctx || {};
    openSheet({
      title: 'Datenblatt', small: false,
      render: () => opticHTML(it, !!ctx.pick, ctx.gun ? fitCardHTML(ctx.gun, it) : ''),
      mount: (root, e) => {
        root.addEventListener('click', (ev) => {
          if (!ev.target.closest('[data-opick]')) return;
          closeSheet(e);
          if (ctx.parent) closeSheet(ctx.parent);
          ctx.pick(it);
        });
      }
    });
  }

  /* Passt-Hinweis für eine Katalog-Waffe (gun = { cat, name }). */
  function fitCardHTML(gun, it) {
    const f = optFit(gun.cat, it);
    if (!f) return '';
    return '<div class="card" style="margin-top:12px;font-size:15px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>An ' + esc(gun.name) + '</b>' + fitChip(f) + '</div><p style="margin:6px 0 0;color:var(--sec)">' + esc(f.s) + '.</p></div>';
  }

  /* Katalog mit Segmenten Kurzwaffe / Langwaffe / Alle. Mit o.pick wird eine Optik übernommen, sonst nur gelesen.
     Mit o.gun ({ cat, name }) zeigt jede Zeile, ob und womit die Optik an diese Waffe passt; o.fitOnly startet mit „Nur passende“. */
  function opticCatalog(o) {
    o = o || {};
    const st = { u: o.u === 'K' || o.u === 'L' ? o.u : 'A', t: '', b: '', q: '', fit: !!(o.gun && o.fitOnly) };
    const fitOf = (x) => (o.gun ? optFit(o.gun.cat, x) : null);
    openSheet({
      title: o.pick ? 'Optik wählen' : 'Optik-Katalog', small: false,
      render: () => '<div class="seg" role="tablist">' + [['K', 'Kurzwaffe'], ['L', 'Langwaffe'], ['A', 'Alle']].map((x) => '<button type="button" role="tab" aria-selected="' + (st.u === x[0]) + '" data-ou="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
        '<div class="search" style="margin-top:10px"><span>' + I.search + '</span><input type="search" data-q placeholder="Modell, Hersteller oder Footprint" aria-label="Optik suchen" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
        (o.gun ? '<p class="fgroup-f" style="margin-top:10px">Passend für ' + esc(o.gun.name) + '</p><div class="hscroll" data-fitbox></div>' : '') +
        '<div class="hscroll" data-ftbox' + (o.gun ? ' style="margin-top:6px"' : '') + '></div><div class="hscroll" data-fbbox style="margin-top:6px"></div>' +
        '<p class="fgroup-f" data-cnt></p><div class="group" data-list></div>' +
        note('Herstellerangaben, Stand ' + OPTICS_ASOF + '. Kurzwaffe und Langwaffe ordnet die App nach Bauform zu, das ist keine Herstellerangabe. LPVO sind variable Zielfernrohre, die bei höchstens 1,5-facher Vergrößerung beginnen. Tippe auf einen Eintrag für das Datenblatt.'),
      mount: (root, e) => {
        const q = root.querySelector('[data-q]'), cnt = root.querySelector('[data-cnt]'), box = root.querySelector('[data-list]');
        const ft = root.querySelector('[data-ftbox]'), fb = root.querySelector('[data-fbbox]'), fitb = root.querySelector('[data-fitbox]');
        const fitFilter = (list) => (st.fit ? list.filter((x) => fitGood(fitOf(x))) : list);
        const chip = (attr, v, label, n, cur) => '<button type="button" class="fchip" aria-pressed="' + (cur === v) + '" data-' + attr + '="' + esc(v) + '">' + esc(label) + '<small>' + n + '</small></button>';
        const setChips = (el, html) => { const sl = el.scrollLeft; el.innerHTML = html; el.scrollLeft = sl; };
        const draw = () => {
          const tBase = fitFilter(optFilter(st, 't'));
          if (st.t && !tBase.some((x) => x.t === st.t)) st.t = '';
          const bBase = fitFilter(optFilter(st, 'b'));
          if (st.b && !bBase.some((x) => x.b === st.b)) st.b = '';
          const all = optFilter(st), hits = fitFilter(all);
          if (fitb) setChips(fitb, '<button type="button" class="fchip" aria-pressed="' + st.fit + '" data-ffit>Nur passende<small>' + all.filter((x) => fitGood(fitOf(x))).length + '</small></button>');
          setChips(ft, chip('ft', '', 'Alle Arten', tBase.length, st.t) + OPT_TYPES.map((t) => [t, tBase.filter((x) => x.t === t).length]).filter((x) => x[1]).map((x) => chip('ft', x[0], OPT_CHIP_L[x[0]], x[1], st.t)).join(''));
          const brands = Array.from(new Set(bBase.map((x) => x.b))).sort((a, b) => a.localeCompare(b, 'de'));
          setChips(fb, chip('fb', '', 'Alle Hersteller', bBase.length, st.b) + brands.map((b) => chip('fb', b, b, bBase.filter((x) => x.b === b).length, st.b)).join(''));
          cnt.textContent = plural(hits.length, 'Optik', 'Optiken') + (st.u === 'K' ? ' für Kurzwaffen' : st.u === 'L' ? ' für Langwaffen' : '') + (st.fit ? ', die laut Quelle direkt, mit Platte oder mit Montage passen' : '');
          const other = !hits.length && st.u !== 'A' ? fitFilter(optFilter(Object.assign({}, st, { u: 'A' }))).length : 0;
          box.innerHTML = hits.map((x) => { const f = fitOf(x); return '<button type="button" class="row" data-oi="' + esc(x.i) + '"><div class="main"><div class="t">' + esc(optName(x)) + '</div><div class="s">' + (f ? fitChip(f) + ' ' : '') + esc(optSub(x)) + '</div></div>' + I.chev + '</button>'; }).join('') ||
            (other ? '<button type="button" class="row" data-ou="A"><div class="main"><div class="t">' + plural(other, 'Treffer', 'Treffer') + ' unter „Alle“</div><div class="s">Tippen, um alle Optiken zu durchsuchen</div></div>' + I.chev + '</button>' : '<div class="row"><div class="main c-sec">Nichts gefunden.' + (o.pick ? ' Trag den Namen einfach selbst ein.' : '') + '</div></div>');
        };
        q.addEventListener('input', () => { st.q = q.value; draw(); });
        root.addEventListener('click', (ev) => {
          const u = ev.target.closest('[data-ou]');
          if (u) { st.u = u.dataset.ou; $$('.seg [data-ou]', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ou === st.u))); draw(); return; }
          if (ev.target.closest('[data-ffit]')) { st.fit = !st.fit; draw(); return; }
          const t = ev.target.closest('[data-ft]');
          if (t) { st.t = st.t === t.dataset.ft ? '' : t.dataset.ft; draw(); return; }
          const b = ev.target.closest('[data-fb]');
          if (b) { st.b = st.b === b.dataset.fb ? '' : b.dataset.fb; draw(); return; }
          const r = ev.target.closest('[data-oi]');
          if (r) opticSheet(OPTICS_BY_ID.get(r.dataset.oi), { pick: o.pick, parent: e, gun: o.gun });
        });
        draw();
      }
    });
  }

  /* Übernimmt eine Katalog-Optik in ein Formular (Name, Batterie, Erinnerung). keys: Feldnamen. */
  function applyOptic(root, keys, it) {
    const f = (k) => root.querySelector('[data-k="' + k + '"]');
    f(keys.name).value = optName(it);
    const sel = f(keys.bat), days = f(keys.days);
    if (it.bat && sel) {
      sel.innerHTML = optsHTML(BATS, it.bat);
      if (days) {
        if (it.bat === 'keine') days.value = '0';
        else if (String(days.value).trim() === '0') days.value = '365';
      }
      if (it.bat === 'keine') toast('Optik ohne Batterie, keine Erinnerung nötig');
    } else if (!it.bat) {
      toast('Batterietyp fehlt im Katalog. Bitte am Gerät prüfen.');
    }
  }

  /* ================= Waffen-Katalog ================= */
  /* Die Daten stehen in 06-guns.js (aus Hersteller- und Händlerangaben erzeugt). Hier: Suche, Liste, Datenblatt mit Varianten
     und der Hinweis, ob und womit eine Optik an eine Katalog-Waffe passt. */
  const GUN_K_L = { K: 'Kurzwaffe', P: 'PCC / SL-Büchse', L: 'Langwaffe' };
  const GUN_OPT_L = { cut: 'Direktmontage', plate: 'Adapterplatten', or: 'Optics Ready', rail: 'Montageschiene', base: 'Montagebasis', none: 'Nicht für Optik vorbereitet', unk: 'Keine Angabe' };
  const FP_L = { RMR: 'Trijicon RMR', RMSc: 'Shield RMSc', DPP: 'Leupold DeltaPoint Pro', RMS: 'Shield RMS', ACRO: 'Aimpoint Acro', K: 'Holosun K', '509T': 'Holosun 509T', 'C-More': 'C-More', 'C-More RTS': 'C-More RTS', 'A-CUT': 'Aimpoint A-CUT', 'CZ Shadow 2': 'CZ Shadow 2', 'Glock Gen6 ORS': 'Glock Gen6 (ORS)', 'Glock MOS': 'Glock MOS', 'Walther PDP 2.0': 'Walther PDP 2.0', ROMEO1PRO: 'SIG Sauer ROMEO1 PRO' };
  const fpL = (k) => FP_L[k] || k;
  const GUNS_BY_ID = new Map();
  const gunCatName = (g) => g.b + ' ' + g.m;
  GUNS_DB.forEach((g) => {
    GUNS_BY_ID.set(g.i, g);
    g._n = optKey(gunCatName(g));
    g._nc = g._n.replace(/ /g, '');
    g._q = optKey([gunCatName(g), g.act, GUN_K_L[g.k]].concat(g.v.map((v) => [v.cal, v.l, v.art].filter(Boolean).join(' '))).join(' '));
  });
  /* Umbenannte Katalog-Einträge: gespeicherte Waffen mit der alten ID finden ihr Datenblatt weiter (3.4.0: Glock 45 Gen6 mit Herstellerwerten) */
  const GUN_ID_ALIAS = { 'glock-45-gen6-or': 'glock-45-gen6' };
  Object.keys(GUN_ID_ALIAS).forEach((a) => { const g = GUNS_BY_ID.get(GUN_ID_ALIAS[a]); if (g && !GUNS_BY_ID.has(a)) GUNS_BY_ID.set(a, g); });
  const gunCatKey = (kind) => (kind === 'Kurzwaffe' ? 'K' : kind === 'Langwaffe' ? 'L' : kind === 'PCC / SL-Büchse' ? 'P' : 'A');
  const gunCatOf = (g) => (g && g.cat && g.cat.i ? GUNS_BY_ID.get(g.cat.i) || null : null);
  const gunCals = (g) => Array.from(new Set(g.v.map((v) => v.cal)));
  function gunRange(vals, unit) {
    const v = vals.filter((x) => x != null);
    if (!v.length) return '';
    const a = Math.min.apply(null, v), b = Math.max.apply(null, v);
    return (a === b ? nd(a, 1) : nd(a, 1) + '–' + nd(b, 1)) + ' ' + unit;
  }
  function gunCatSub(g) {
    const c = gunCals(g);
    return [GUN_K_L[g.k], c.length > 2 ? c.length + ' Kaliber' : c.join(', '), gunRange(g.v.map((v) => v.bl), 'mm Lauf'), gunRange(g.v.map((v) => v.w), 'g')].filter(Boolean).join(' · ');
  }
  function gunVarName(g, v) {
    const many = gunCals(g).length > 1;
    return [v.l, many || !v.l ? v.cal : '', !v.l && v.bl != null ? nd(v.bl, 1) + ' mm' : ''].filter(Boolean).join(' · ') || 'Standard';
  }

  function gunVarTitle(g, v) { return [v.l, gunCals(g).length > 1 ? v.cal : ''].filter(Boolean).join(' · '); }
  function gunVarSpecs(v) {
    const sp = (val, lab) => '<span><b>' + esc(val) + '</b>' + lab + '</span>';
    return [v.bl != null ? sp(nd(v.bl, 1) + ' mm', 'Lauf') : '', v.w != null ? sp(nd(v.w, 1) + ' g', 'Gewicht') : '', v.cap ? sp(v.cap, 'Schuss') : '',
      v.ol != null ? sp(nd(v.ol, 1) + ' mm', 'Länge') : '', v.h != null ? sp(nd(v.h, 1) + ' mm', 'Höhe') : '', v.wd != null ? sp(nd(v.wd, 1) + ' mm', 'Breite') : '', v.tw ? sp(v.tw, 'Drall') : ''].join('');
  }

  /* Suche wie im Optik-Katalog: Treffer im Namen zuerst, dann in Kaliber, Bauart und Artikelnummer. */
  function gunFilter(st, skip) {
    const qk = optKey(st.q), qc = qk.replace(/ /g, '');
    let toks = qk.split(' ').filter(Boolean);
    const long = toks.filter((t) => t.length > 1);
    if (long.length) toks = long;
    const out = [];
    GUNS_DB.forEach((g) => {
      if (st.k !== 'A' && g.k !== st.k) return;
      if ((skip || '').indexOf('b') < 0 && st.b && g.b !== st.b) return;
      let s = 0;
      if (qc) {
        if (g._nc.indexOf(qc) >= 0) s = 0;
        else if (toks.every((t) => g._n.indexOf(t) >= 0 || g._nc.indexOf(t) >= 0)) s = 1;
        else if (toks.every((t) => g._q.indexOf(t) >= 0)) s = 2;
        else return;
      }
      out.push([s, g]);
    });
    if (qc) out.sort((a, b) => a[0] - b[0]);
    return out.map((x) => x[1]);
  }

  /* ---------- Passt eine Optik an diese Waffe? ---------- */
  /* Footprint-Schlüssel aus dem Datenblatt der Optik. Herstellereigene Kürzel (MOJ, VOD, MAG, GIN) zählen, weil Vector Optics
     sie im Katalog ausdrücklich einem Footprint zuordnet; MGT und TEK nur mit ausdrücklicher Angabe. */
  function optFpKeys(o) {
    const f = String(o.fp || ''), k = new Set();
    const add = (key, re) => { if (re.test(f)) k.add(key); };
    add('RMR', /\bRMR\b|\bSRO\b|407C|507C|508T|\bMOJ\b/i);
    add('RMSc', /\bRMSc\b|\bMAG\b/);
    add('DPP', /DeltaPoint|\bDPP\b|RX Pro/);
    add('RMS', /Shield RMS(?!c)|\bRMS\/|\bSMS\b/);
    add('ACRO', /Acro|\bVOD\b/i);
    add('K', /Holosun K\b/);
    add('509T', /509T/);
    add('C-More RTS', /C-More RTS|\bGIN\b/);
    add('A-CUT', /^A-CUT$/);
    add('Glock Gen6 ORS', /Glock Gen6/);
    add('Glock MOS', /Glock MOS(?! \/)/);
    add('CZ Shadow 2', /CZ Shadow 2/);
    add('Walther PDP 2.0', /Walther PDP 2\.0/);
    add('PIC', /Picatinny|Weaver|1913|T1\/T2|Micro T1|LRP|QRP2|TwistMount|FlipMount|Flip-to-Side/i);
    if (/romeo ?1 ?pro/i.test(o.m || '')) k.add('ROMEO1PRO');
    return k;
  }
  /* Woher ein Schlüssel kommt, wenn das Datenblatt nur ein Herstellerkürzel nennt. */
  function fpVia(o, key) {
    const f = String(o.fp || '');
    const m = { RMR: [/\bMOJ\b/, /RMR/, 'MOJ'], ACRO: [/\bVOD\b/, /Acro/i, 'VOD'], RMSc: [/\bMAG\b/, /RMSc/, 'MAG'], 'C-More RTS': [/\bGIN\b/, /C-More/, 'GIN'] }[key];
    return m && m[0].test(f) && !m[1].test(f) ? ' (' + m[2] + ' ordnet Vector Optics dem Footprint ' + fpL(key) + ' zu)' : '';
  }
  /* Ergebnis: lvl ok | plate | mount | check | unk | no, l kurzer Text, s Erklärung mit Quelle. Nur Belegtes, sonst „prüfen“ oder „keine Angabe“. */
  function optFit(gc, o) {
    if (!gc || !o) return null;
    const opt = gc.opt || {}, keys = optFpKeys(o), scope = /^(ZF|LPVO|Magnifier)$/.test(o.t);
    const fpTxt = o.fp ? 'Footprint der Optik: ' + o.fp : 'Den Footprint der Optik nennt ihr Datenblatt nicht';
    if (gc.k === 'K' && (scope || o.u === 'L')) return { lvl: 'no', l: 'Nicht für Kurzwaffen', s: 'Die App ordnet diese Optik den Langwaffen zu' };
    if (scope) {
      if (o.t === 'Magnifier') {
        if (opt.rail) return keys.has('PIC') ? { lvl: 'ok', l: 'Passt auf die Schiene', s: 'Mit der Montage laut Datenblatt der Optik auf die ' + opt.rail + '-Schiene' } : { lvl: 'mount', l: 'Montage nötig', s: 'Montage für die ' + opt.rail + '-Schiene nötig' };
        return { lvl: 'unk', l: 'Keine Angabe', s: 'Eine Schiene nennt die Quelle der Waffe nicht' };
      }
      const ring = o.tube ? 'Ringe oder Montage für ' + o.tube + ' Mittelrohr' : 'Ringe oder Montage passend zum Mittelrohr (im Datenblatt der Optik nicht genannt)';
      if (opt.rail) return { lvl: 'mount', l: 'Mit Ringen', s: ring + ' auf die ' + opt.rail + '-Schiene' };
      if (opt.base) return { lvl: 'mount', l: 'Basis und Ringe', s: 'Montagebasis mit Bohrbild ' + opt.base + ', dazu ' + ring };
      return { lvl: 'unk', l: 'Keine Angabe', s: 'Zur Zielfernrohrmontage an dieser Waffe nennt die Quelle nichts' };
    }
    const cut = (opt.cut || []).filter((k) => keys.has(k));
    if (cut.length) return { lvl: 'ok', l: 'Passt direkt', s: 'Laut Quelle der Waffe Direktmontage für ' + cut.map(fpL).join(', ') + cut.map((k) => fpVia(o, k)).join('') };
    const fam = (opt.fam || []).filter((k) => keys.has(k));
    if (fam.length) return { lvl: 'ok', l: 'Passt direkt', s: 'Laut Datenblatt der Optik Direktmontage für ' + fam.map(fpL).join(', ') };
    const pl = (opt.plates || []).find((p) => p[2].some((k) => keys.has(k)));
    if (pl) return { lvl: 'plate', l: 'Mit Adapterplatte', s: pl[0] + ' (' + pl[1] + ')' + pl[2].filter((k) => keys.has(k)).map((k) => fpVia(o, k)).join('') };
    if (opt.rail) {
      if (keys.has('PIC')) return { lvl: 'ok', l: 'Passt auf die Schiene', s: 'Mit der Picatinny-Montage der Optik auf die ' + opt.rail + '-Schiene' };
      return { lvl: 'mount', l: 'Adapter nötig', s: 'Adapter vom Footprint der Optik auf ' + opt.rail + ' nötig. ' + fpTxt };
    }
    if ((opt.plates || []).some((p) => p[2].indexOf('C-More') >= 0) && keys.has('C-More RTS')) return { lvl: 'check', l: 'Prüfen', s: 'Die Waffe hat eine Platte für C-More. Ob sie zum Footprint C-More RTS passt, sagt die Quelle nicht' };
    if (opt.multi) return { lvl: 'check', l: 'Bohrbild prüfen', s: 'Multi-Dot-Adapterplatte, laut Händler für die meisten Red Dots. ' + fpTxt };
    if (opt.t === 'none') return { lvl: 'no', l: 'Nicht vorbereitet', s: 'Laut Quelle ist die Waffe nicht Optics Ready' };
    if (opt.only) return { lvl: 'no', l: 'Keine Platte', s: 'Für diesen Footprint gibt es laut Quelle keine Platte. ' + fpTxt };
    if (opt.t === 'cut' && (opt.cut || []).length) return { lvl: 'unk', l: 'Keine Angabe', s: 'Direkt passen laut Quelle nur ' + opt.cut.map(fpL).join(', ') + '. ' + fpTxt };
    if (opt.t === 'cut') return { lvl: 'unk', l: 'Keine Angabe', s: 'Die Waffe kommt laut Quelle mit eigener Optiklösung; zu anderen Optiken nennt sie nichts. ' + fpTxt };
    if (opt.t === 'or' || opt.t === 'plate') return { lvl: 'check', l: 'Platte klären', s: 'Optics Ready, aber welche Platte zu dieser Optik passt, nennt die Quelle nicht. ' + fpTxt };
    return { lvl: 'unk', l: 'Keine Angabe', s: 'Zur Optikmontage nennt die Quelle der Waffe nichts' };
  }
  const FIT_CLS = { ok: 'ok', plate: 'ok', mount: 'warn', check: 'warn', unk: '', no: 'bad' };
  const fitChip = (f) => (f ? '<span class="chip ' + FIT_CLS[f.lvl] + '">' + esc(f.l) + '</span>' : '');
  const fitGood = (f) => !!f && (f.lvl === 'ok' || f.lvl === 'plate' || f.lvl === 'mount');

  /* ---------- Datenblatt ---------- */
  function gunLink(s) { return '<a class="link" href="https://' + esc(s) + '" target="_blank" rel="noopener noreferrer">' + esc(s.replace(/^www\./, '').split('/')[0]) + '</a>'; }
  function gunCatHTML(g, canPick) {
    const cals = gunCals(g), bl = gunRange(g.v.map((v) => v.bl), 'mm'), w = gunRange(g.v.map((v) => v.w), 'g');
    let h = '<div class="sheet-title"><h3>' + esc(gunCatName(g)) + '</h3><p>' + esc([GUN_K_L[g.k], g.act, cals.length > 1 ? cals.length + ' Kaliber' : String(cals[0]).replace(/(\d) (mm|x)/, '$1\u00a0$2')].filter(Boolean).join(' · ')) + '</p></div>';
    /* Zwei breite Kacheln, damit Spannen wie „102–127 mm“ nicht abgeschnitten werden; das Kaliber steht in der Unterzeile. */
    const tile = (txt, lab) => '<div class="tile"><b' + (txt.length > 6 ? ' class="sm"' : '') + '>' + esc(txt) + '</b><span>' + lab + '</span></div>';
    const tiles = [];
    if (bl) tiles.push(tile(bl, 'Lauflänge'));
    if (w) tiles.push(tile(w, 'Gewicht'));
    if (tiles.length) h += '<div class="tiles t2">' + tiles.join('') + '</div>';
    if (canPick && g.v.length === 1) h += '<div class="btns one"><button type="button" class="btn" data-gpick="0">' + I.check + ' Übernehmen</button></div>';
    /* Je Variante eine Kopfzeile und die Werte als kleine Kacheln statt einer langen Textzeile. */
    h += sec(g.v.length > 1 ? 'Varianten' : 'Technische Daten', g.v.length > 1 ? '<span class="meta">' + g.v.length + '</span>' : '') + '<div class="group">' + g.v.map((v, i) => {
      const ttl = gunVarTitle(g, v) || (g.v.length > 1 ? 'Variante ' + (i + 1) : '');
      const btn = canPick && g.v.length > 1 ? '<button type="button" class="btn sm tint" data-gpick="' + i + '">Übernehmen</button>' : '';
      const extra = [v.olt ? 'Länge ' + v.olt : '', v.art ? 'Art.-Nr. ' + v.art : ''].filter(Boolean).join(' · ');
      return '<div class="vrow">' + (ttl || btn ? '<div class="vhead"><div class="t">' + esc(ttl) + '</div>' + btn + '</div>' : '') +
        '<div class="specs">' + gunVarSpecs(v) + '</div>' + (extra ? '<div class="s wrap-t">' + esc(extra) + '</div>' : '') + (v.n ? '<div class="s wrap-t">' + esc(v.n) + '.</div>' : '') + '</div>';
    }).join('') + '</div>';
    if (canPick && g.v.length > 1) h += note('Tippe bei deiner Ausführung auf „Übernehmen“. Alles bleibt danach änderbar.');
    const o = g.opt || {};
    const kv = (l, v) => '<div class="kv"><span>' + l + '</span><b>' + esc(v) + '</b></div>';
    const rows = [kv('Schnittstelle', GUN_OPT_L[o.t] || 'Keine Angabe')];
    if (o.cut && o.cut.length) rows.push(kv('Direkt passend', o.cut.map(fpL).join(', ')));
    if (o.rail) rows.push(kv('Schiene', o.rail));
    if (o.base) rows.push(kv('Bohrbild', o.base));
    (o.plates || []).forEach((p) => rows.push('<div class="row"><span class="ico">' + I.pin + '</span><div class="main"><div class="t">' + esc(p[0]) + '</div><div class="s wrap-t">' + esc(p[1]) + '</div></div></div>'));
    if (o.multi) rows.push('<div class="row"><span class="ico">' + I.pin + '</span><div class="main"><div class="t">Multi-Dot-Adapterplatte</div><div class="s wrap-t">Viele Bohrbilder, Bohrbild deiner Optik prüfen</div></div></div>');
    h += sec('Optik-Montage') + '<div class="group">' + rows.join('') + '</div>';
    if (o.d) h += '<div class="card" style="margin-top:10px;font-size:15px"><p style="margin:0">' + esc(o.d) + '.</p></div>';
    h += '<div class="btns one"><button type="button" class="btn tint" data-gfit>' + I.scope + ' Welche Optik passt?</button></div>';
    const notes = [];
    if (g.vv) notes.push('Herkunft der Werte: ' + g.vv + '.');
    if (g.wn) notes.push('Gewicht: ' + g.wn + '.');
    if (g.n) notes.push(g.n + '.');
    if (g.conv) notes.push('Die Quelle nennt Zoll und Pfund. Die App zeigt mm und g, umgerechnet und gerundet.');
    if (notes.length) h += sec('Hinweise') + '<div class="card" style="font-size:15px">' + notes.map((n, i) => '<p style="margin:0' + (i < notes.length - 1 ? ' 0 8px' : '') + '">' + esc(n) + '</p>').join('') + '</div>';
    h += sec('Quelle') + '<div class="group"><div class="kv"><span>Quelle</span><b>' + gunLink(g.s) + '</b></div>' + (g.s2 ? '<div class="kv"><span>Zweite Quelle</span><b>' + gunLink(g.s2) + '</b></div>' : '') + '<div class="kv"><span>Stand</span><b>' + GUNS_ASOF + '</b></div></div>';
    h += note('Werte laut Quelle. Leere Felder nennt die Quelle nicht. „' + GUN_K_L[g.k] + '“ ordnet die App zu, das ist keine Herstellerangabe.');
    return h;
  }
  function gunCatSheet(g, ctx) {
    if (!g) return;
    ctx = ctx || {};
    openSheet({
      title: 'Datenblatt', small: false,
      render: () => gunCatHTML(g, !!ctx.pick),
      mount: (root, e) => {
        root.addEventListener('click', (ev) => {
          const p = ev.target.closest('[data-gpick]');
          if (p && ctx.pick) { const v = g.v[+p.dataset.gpick]; closeSheet(e); if (ctx.parent) closeSheet(ctx.parent); ctx.pick(g, v); return; }
          if (ev.target.closest('[data-gfit]')) opticCatalog({ u: g.k === 'K' ? 'K' : g.k === 'L' ? 'L' : 'A', gun: { cat: g, name: gunCatName(g) }, fitOnly: true });
        });
      }
    });
  }

  /* ---------- Katalog ---------- */
  /* o.k Vorauswahl (K, P, L), o.pick(g, v) übernimmt eine Variante, o.manual() für „Nicht dabei? Manuell anlegen“. */
  function gunCatalog(o) {
    o = o || {};
    const st = { k: ['K', 'P', 'L'].indexOf(o.k) >= 0 ? o.k : 'A', b: '', q: '' };
    openSheet({
      title: o.pick ? 'Waffe wählen' : 'Waffen-Katalog', small: false,
      render: () => '<div class="seg fit" role="tablist">' + [['K', 'Kurzwaffe'], ['P', 'PCC / SL'], ['L', 'Langwaffe'], ['A', 'Alle']].map((x) => '<button type="button" role="tab" aria-selected="' + (st.k === x[0]) + '" data-gk="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
        '<div class="search" style="margin-top:10px"><span>' + I.search + '</span><input type="search" data-q placeholder="Modell, Hersteller oder Kaliber" aria-label="Waffe suchen" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
        '<div class="hscroll" data-fbbox style="margin-top:6px"></div><p class="fgroup-f" data-cnt></p><div class="group" data-list></div>' +
        (o.manual ? '<div class="group" style="margin-top:14px"><button type="button" class="row" data-gmanual><span class="ico">' + I.tune + '</span><div class="main"><div class="t">Nicht dabei? Manuell anlegen</div><div class="s">Plattform wählen und alles selbst eintragen</div></div>' + I.chev + '</button></div>' : '') +
        note('Werte laut Hersteller oder genannter Händlerseite, Stand ' + GUNS_ASOF + '. Der Katalog wächst schrittweise. Tippe auf einen Eintrag für das Datenblatt.'),
      mount: (root, e) => {
        const q = root.querySelector('[data-q]'), cnt = root.querySelector('[data-cnt]'), box = root.querySelector('[data-list]'), fb = root.querySelector('[data-fbbox]');
        const chip = (v, label, n) => '<button type="button" class="fchip" aria-pressed="' + (st.b === v) + '" data-gb="' + esc(v) + '">' + esc(label) + '<small>' + n + '</small></button>';
        const draw = () => {
          const bBase = gunFilter(st, 'b');
          if (st.b && !bBase.some((x) => x.b === st.b)) st.b = '';
          const hits = gunFilter(st);
          const brands = Array.from(new Set(bBase.map((x) => x.b))).sort((a, b) => a.localeCompare(b, 'de'));
          const sl = fb.scrollLeft;
          fb.innerHTML = chip('', 'Alle Hersteller', bBase.length) + brands.map((b) => chip(b, b, bBase.filter((x) => x.b === b).length)).join('');
          fb.scrollLeft = sl;
          cnt.textContent = plural(hits.length, 'Modell', 'Modelle') + (st.k !== 'A' ? ' · ' + GUN_K_L[st.k] : '');
          const other = !hits.length && st.k !== 'A' ? gunFilter(Object.assign({}, st, { k: 'A' })).length : 0;
          box.innerHTML = hits.map((x) => '<button type="button" class="row" data-gi="' + esc(x.i) + '"><div class="main"><div class="t">' + esc(gunCatName(x)) + '</div><div class="s">' + esc(gunCatSub(x)) + '</div></div>' + I.chev + '</button>').join('') ||
            (other ? '<button type="button" class="row" data-gk="A"><div class="main"><div class="t">' + plural(other, 'Treffer', 'Treffer') + ' unter „Alle“</div><div class="s">Tippen, um alle Waffen zu durchsuchen</div></div>' + I.chev + '</button>' : '<div class="row"><div class="main c-sec">Nichts gefunden.' + (o.manual ? ' Leg die Waffe unten manuell an.' : '') + '</div></div>');
        };
        q.addEventListener('input', () => { st.q = q.value; draw(); });
        root.addEventListener('click', (ev) => {
          const k = ev.target.closest('[data-gk]');
          if (k) { st.k = k.dataset.gk; $$('.seg [data-gk]', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.gk === st.k))); draw(); return; }
          const b = ev.target.closest('[data-gb]');
          if (b) { st.b = st.b === b.dataset.gb ? '' : b.dataset.gb; draw(); return; }
          if (ev.target.closest('[data-gmanual]')) { closeSheet(e); o.manual(); return; }
          const r = ev.target.closest('[data-gi]');
          if (r) gunCatSheet(GUNS_BY_ID.get(r.dataset.gi), { pick: o.pick, parent: e });
        });
        draw();
      }
    });
  }

  /* ================= Suche über alles ================= */
  /* Durchsucht die eigenen Einträge und beide Kataloge. Treffer öffnen die gewohnte Detailansicht über data-act. */
  const SEARCH_MAX = 5;
  function searchToks(q) {
    let toks = optKey(q).split(' ').filter(Boolean);
    const long = toks.filter((t) => t.length > 1);
    return long.length ? long : toks;
  }
  /* Treffer im Text hervorheben; toks sind klein geschrieben. */
  function hlHTML(text, toks) {
    const s = String(text == null ? '' : text), low = s.toLowerCase(), on = new Array(s.length).fill(false);
    toks.forEach((t) => { if (!t) return; let i = low.indexOf(t); while (i >= 0) { for (let j = i; j < i + t.length; j++) on[j] = true; i = low.indexOf(t, i + t.length); } });
    let out = '', open = false;
    for (let i = 0; i < s.length; i++) { if (on[i] !== open) { out += on[i] ? '<mark>' : '</mark>'; open = on[i]; } out += esc(s[i]); }
    return out + (open ? '</mark>' : '');
  }
  /* Untertitel so ordnen, dass der Treffer sichtbar bleibt: passende Teile rücken direkt hinter den ersten Teil (meist Datum oder Art). */
  /* Ausschnitt aus einer Notiz rund um den ersten Treffer. */
  function noteSnip(text, toks) {
    const t = String(text || '').replace(/\s+/g, ' ').trim(), low = t.toLowerCase();
    let i = -1;
    toks.some((k) => { i = low.indexOf(k); return i >= 0; });
    if (i < 0) return '';
    let a = Math.max(0, i - 18), b = Math.min(t.length, i + 30);
    if (a > 0) { const sp = t.lastIndexOf(' ', a); a = sp >= 0 ? (i - sp <= 30 ? sp + 1 : a) : (i <= 30 ? 0 : a); }
    if (b < t.length) { const sp = t.indexOf(' ', b); b = sp >= 0 ? (sp - i <= 45 ? sp : b) : (t.length - i <= 45 ? t.length : b); }
    return '„' + (a ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : '') + '“';
  }
  function subFocus(sub, toks) {
    const parts = String(sub || '').split(' · ');
    if (parts.length < 3) return sub;
    const m = (x) => toks.some((t) => t && x.toLowerCase().indexOf(t) >= 0);
    const head = parts[0], rest = parts.slice(1);
    return [head].concat(rest.filter(m), rest.filter((x) => !m(x))).join(' · ');
  }
  function searchGroups(q) {
    const toks = searchToks(q);
    if (!toks.length) return [];
    const hit = (parts) => { const k = optKey(parts.filter(Boolean).join(' ')), kc = k.replace(/ /g, ''); return toks.every((t) => k.indexOf(t) >= 0 || kc.indexOf(t) >= 0); };
    const titleFirst = (list) => list.sort((a, b) => (hit([b.t]) ? 1 : 0) - (hit([a.t]) ? 1 : 0));
    const tokIn = (s) => !!s && toks.some((t) => optKey(s).replace(/ /g, '').indexOf(t) >= 0);
    const nsn = (txt, shown) => (tokIn(txt) && !hit([shown]) ? noteSnip(txt, toks) : '');
    const G2 = [];
    const add = (label, icon, items) => { if (items.length) G2.push({ label, icon, items }); };
    add('Waffen', I.wrench, titleFirst(live('gun').filter((g) => hit([g.name, g.make, g.model, g.nick, g.cal, g.kind, g.serial, g.wbk, g.notes])).map((g) => ({
      t: g.name, s: [g.make || g.model ? [g.make, g.model].filter(Boolean).join(' ') : '', g.cal, tokIn(g.serial) ? 'Seriennummer ' + g.serial : '', tokIn(g.wbk) ? g.wbk : '', nsn(g.notes, g.name + ' ' + g.make + ' ' + g.model + ' ' + g.cal)].filter(Boolean).join(' · '), act: 'showGun:' + g.id }))));
    add('Ausstattung', I.scope, titleFirst(live('kit').filter((k) => hit([k.name, k.cat, k.serial, k.note, (kitGun(k) || {}).name])).map((k) => ({
      t: k.name, s: [k.cat, kitGun(k) ? kitGun(k).name : (k.cat === 'Magazin' && G(k.gid) ? G(k.gid).name : 'Teilekiste'), tokIn(k.serial) ? 'Seriennummer ' + k.serial : ''].filter(Boolean).join(' · '), act: 'showKit:' + k.id }))));
    add('Munition', I.box, titleFirst(live('ammo').filter((a) => hit([a.name, a.cal, a.kind, a.notes])).map((a) => ({
      t: a.name, s: [a.cal, n0(ammoStock(a)) + ' Schuss im Lager', nsn(a.notes, a.name + ' ' + a.cal + ' ' + a.kind)].filter(Boolean).join(' · '), act: 'showAmmo:' + a.id }))));
    if (RL()) add('Komponenten', I.stack, titleFirst(live('comp').filter((c) => hit([c.name, c.cat, c.notes])).map((c) => ({
      t: c.name, s: [c.cat, n0(compStock(c)) + ' im Lager'].filter(Boolean).join(' · '), act: 'showComp:' + c.id }))));
    if (RL()) add('Ladungen', I.bullet, titleFirst(live('load').filter((l) => hit([loadName(l), l.powder, l.primer, l.src, l.status, l.notes])).map((l) => ({
      t: loadName(l), s: [l.powder ? l.powder + (l.charge ? ' ' + nd(l.charge, 2) + ' gr' : '') : '', l.status || 'Test', l.src, nsn(l.notes, [loadName(l), l.powder, l.primer, l.src, l.status].join(' '))].filter(Boolean).join(' · '), act: 'showLoad:' + l.id }))));
    add('Termine', I.timer, live('ses').filter((s) => hit([s.disc, s.kind, s.place, s.notes, fd(s.date), sesGuns(s).map((x) => (G(x.gid) || {}).name).join(' ')])).sort(bySesDesc).map((s) => ({
      t: s.disc || s.kind || 'Termin', s: [fd(s.date), s.place, sesGuns(s).map((x) => (G(x.gid) || {}).name).filter(Boolean).join(', '), n0(sesRounds(s)) + ' Schuss', nsn(s.notes, [s.disc, s.kind, s.place, fd(s.date), sesGuns(s).map((x) => (G(x.gid) || {}).name).join(' ')].join(' '))].filter(Boolean).join(' · '), act: 'showSes:' + s.id })));
    add('Drills', I.timer, perfData().drills.filter((d) => hit([d.name, drillGunName(d.gid)])).map((d) => ({
      t: d.name, s: [drillGunName(d.gid), plural(d.n, 'Lauf', 'Läufe'), 'Bestzeit ' + secs(d.best.t)].join(' · '), act: drillAct(d) })));
    add('Chrono', I.gauge, live('chr').filter((c) => hit([chrName(c), fd(c.date), (G(c.gid) || {}).name])).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map((c) => {
      const st = chrStats(c);
      return { t: chrName(c), s: [fd(c.date), (G(c.gid) || {}).name, st.n ? nfx(st.mean, 1) + ' m/s' : ''].filter(Boolean).join(' · '), act: 'showChr:' + c.id };
    }));
    add('Scheiben', I.target, live('tgt').filter((t) => hit([tgtTitle(t), (TGT[t.kind] || TGT.ipsc).name, fd(t.date), (G(t.gid) || {}).name, (G(t.aid) || {}).name, t.note])).sort(byDateDesc).map((t) => ({
      t: tgtTitle(t), s: [fd(t.date), (G(t.gid) || {}).name].filter(Boolean).join(' · '), act: 'showTgt:' + t.id })));
    add('Trefferbilder', I.target, live('grp').filter((g) => hit([fd(g.date), (G(g.gid) || {}).name, (G(g.aid) || {}).name, G(g.lid) ? loadName(G(g.lid)) : '', g.notes, g.note])).sort(byDateDesc).map((g) => ({
      t: nd(g.size, 1) + ' mm auf ' + nd(g.dist, 0) + ' m', s: [fd(g.date), (G(g.gid) || {}).name, (G(g.aid) || {}).name].filter(Boolean).join(' · '), act: 'showGrp:' + g.id })));
    add('Ausgaben', I.euro, live('exp').filter((e) => hit([e.title, expCat(e.cat)[1], e.note, fd(e.date)])).sort(byDateDesc).map((e) => ({
      t: e.title || expCat(e.cat)[1], s: [fd(e.date), expCat(e.cat)[1], eur(+e.amt)].filter(Boolean).join(' · '), act: 'expEdit:' + e.id })));
    add('Trainingspläne', I.doc, tlAllPlans().filter((p) => hit([p.n, p.desc, p.src])).map((p) => ({ t: p.n, s: '≈ ' + plural(tlTotals(p).shots, 'Schuss', 'Schuss') + ' · ' + n0(tlTotals(p).min) + ' min', act: 'tlPlan:' + p.id })));
    add('Übungen', I.target, tlAllDrills().filter((d) => hit([d.n, d.src, d.focus, tlCatName(d.cat || 'own')])).map((d) => ({ t: d.n, s: [tlCatName(d.cat || 'own'), d.src].filter(Boolean).join(' · '), act: 'tlDrill:' + d.id })));
    add('Optik-Katalog', I.scope, optFilter({ u: 'A', t: '', b: '', q }).map((o) => ({ t: optName(o), s: optSub(o), act: 'optInfo:' + o.i })));
    add('Waffen-Katalog', I.doc, gunFilter({ k: 'A', b: '', q }).map((g) => ({ t: gunCatName(g), s: gunCatSub(g), act: 'gunCatInfo:' + g.i })));
    return G2;
  }
  function searchSheet() {
    const st = { q: '', more: {} };
    openSheet({
      title: 'Suchen', small: false,
      render: () => '<div class="search"><span>' + I.search + '</span><input type="search" data-q placeholder="Schützenbuch durchsuchen" aria-label="Alles durchsuchen" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></div><div data-res></div>',
      mount: (root) => {
        const q = root.querySelector('[data-q]'), box = root.querySelector('[data-res]');
        const draw = () => {
          const toks = searchToks(st.q);
          if (!toks.length) {
            box.innerHTML = '<div class="card c-sec" style="font-size:15px;margin-top:6px">Suche nach einem Namen, einer Seriennummer, einer Notiz oder einem Datum. Auch die Bibliothek und die Kataloge werden durchsucht.</div>';
            return;
          }
          const gs = searchGroups(st.q);
          const n = sum(gs, (g) => g.items.length);
          box.innerHTML = '<p class="fgroup-f" role="status" data-cnt>' + plural(n, 'Treffer', 'Treffer') + '</p>' + (gs.map((g) => {
            const all = st.more[g.label], shown = all ? g.items : g.items.slice(0, SEARCH_MAX);
            return sec(g.label, '<span class="meta">' + g.items.length + '</span>') + '<div class="group">' + shown.map((x) => '<button type="button" class="row" data-act="' + esc(x.act) + '"><span class="ico acc">' + g.icon + '</span><div class="main"><div class="t">' + hlHTML(x.t, toks) + '</div><div class="s clamp2">' + hlHTML(subFocus(x.s, toks), toks) + '</div></div>' + I.chev + '</button>').join('') +
              (g.items.length > shown.length ? '<button type="button" class="row" data-more="' + esc(g.label) + '"><div class="main"><div class="t c-acc">Alle ' + g.items.length + ' anzeigen</div></div></button>' : '') + '</div>';
          }).join('') || '<div class="card c-sec" style="font-size:15px">Nichts gefunden.</div>');
        };
        let timer;
        q.addEventListener('input', () => {
          st.q = q.value; st.more = {}; clearTimeout(timer);
          timer = setTimeout(() => { if (root.isConnected) { root.scrollTop = 0; draw(); } }, 110);
        });
        q.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') q.blur(); });
        root.addEventListener('click', (ev) => { const m = ev.target.closest('[data-more]'); if (m) { st.more[m.dataset.more] = true; draw(); } });
        draw();
        try { q.focus(); } catch (e) { /* ohne Tastatur weiter */ }
      }
    });
  }

  /* ================= Lager ================= */
  function ammoForm(a) {
    const isNew = !a;
    openForm({
      title: isNew ? 'Neue Munition' : 'Munition bearbeiten',
      sections: [
        { fields: [{ k: 'name', l: 'Bezeichnung', req: 1, ph: 'z. B. GECO 124 gr FMJ' }, { k: 'cal', l: 'Kaliber', ph: 'z. B. 9 mm Luger', chips: calChips() }, { k: 'kind', l: 'Art', type: 'seg', opts: ['Fabrik', 'Wiederladung'], hide: !RL() && !(a && a.kind === 'Wiederladung') }] },
        { fields: [{ k: 'min', l: 'Mindestbestand', type: 'int', min: 0, unit: 'Stk', hint: 'Fällt der Bestand darunter, warnt die Übersicht.' }] }
      ].concat(isNew ? [{ h: 'Anfangsbestand', fields: [{ k: 'qty', l: 'Menge', type: 'int', min: 0, unit: 'Stk' }, { k: 'price', l: 'Preis dafür gesamt', type: 'num', min: 0, unit: '€' }], foot: 'Optional. Weitere Käufe trägst du später als Zugang ein.' }] : []),
      values: a ? Object.assign(clone(a), { min: a.min || '' }) : { kind: 'Fabrik' },
      onDelete: isNew ? null : () => delAmmo(a.id),
      deleteLabel: 'Munitionssorte löschen',
      deleteMsg: 'Termine behalten ihre Schusszahlen. Die Sorte verschwindet aus dem Lager.',
      mount(root) {
        if (!isNew) return;
        /* Selbst geladen: Bestand entsteht aus Chargen; der Anfangsbestand ist nur für schon früher geladene Patronen. */
        const qf = root.querySelector('[data-k="qty"]').closest('.fgroup');
        const hd = qf.previousElementSibling, ft = qf.nextElementSibling;
        const kind = () => (root.querySelector('[data-k="kind"]') || {}).value;
        const upd = () => {
          const wl = kind() === 'Wiederladung';
          if (hd && hd.classList.contains('fgroup-h')) hd.textContent = wl ? 'Schon geladene Patronen' : 'Anfangsbestand';
          if (ft && ft.classList.contains('fgroup-f')) ft.textContent = wl ? 'Nur für Patronen, die du schon früher ohne die App geladen hast. Neue Patronen lädst du gleich im nächsten Schritt aus deinen Komponenten: Die App bucht sie ab und rechnet den Preis pro Schuss.' : 'Optional. Weitere Käufe trägst du später als Zugang ein.';
        };
        root.addEventListener('click', () => setTimeout(upd, 0));
        root.addEventListener('change', upd);
        upd();
      },
      onSave(o) {
        if (isNew) {
          const buys = o.qty ? [{ id: nid(), date: today(), qty: o.qty, price: o.price || 0, init: 1 }] : [];
          const wl = (o.kind || 'Fabrik') === 'Wiederladung';
          return save({ t: 'ammo', name: o.name, cal: o.cal, kind: o.kind || 'Fabrik', min: o.min || 0, buys }).then((r) => {
            toast('Munition angelegt');
            /* Selbst geladen ohne Altbestand: direkt die erste Charge aus den Komponenten laden. */
            if (wl && !o.qty) setTimeout(() => batchForm(null, { aid: r.id }), 350);
          });
        } else return save(Object.assign(clone(a), { name: o.name, cal: o.cal, kind: o.kind || 'Fabrik', min: o.min || 0 })).then(() => toast('Gespeichert'));
      }
    });
  }
  function buyForm(id) {
    const o = G(id);
    if (!o) return;
    const isComp = o.t === 'comp';
    const unit = isComp ? compUnit(o) : 'Stk';
    const prev = buysOf(o).filter((b) => !b.corr && !b.bid && +b.qty > 0).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const qChips = Array.from(new Set(prev.map((b) => fmtIn(+b.qty)))).slice(0, 4);
    const shops = Array.from(new Set(live('ammo').concat(live('comp')).flatMap((x) => buysOf(x)).filter((b) => b.shop).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((b) => b.shop))).slice(0, 4);
    const lastPer = (() => { const b = prev.find((x) => +x.price > 0); return b ? b.price / b.qty : null; })();
    const stock = isComp ? compStock(o) : ammoStock(o);
    const per = (x) => (unit === 'g' ? eur(x * 1000) + ' / kg' : (x < 1 ? (x).toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' €' : eur(x)) + ' / Stk');
    openForm({
      title: 'Zugang',
      intro: '<div class="sheet-title"><h3>' + esc(o.name) + '</h3><p>Neuer Kauf oder Lieferung</p></div>',
      sections: [{ fields: [
        { k: 'date', l: 'Datum', type: 'date', req: 1 },
        { k: 'qty', l: 'Menge', type: unit === 'g' ? 'num' : 'int', req: 1, unit: unit === 'g' ? 'g' : 'Stk', chips: qChips },
        { k: 'price', l: 'Preis gesamt', type: 'num', min: 0, unit: '€', hint: 'Mit Versand, wenn die Kosten pro Schuss genau sein sollen.' },
        { k: 'shop', l: 'Händler', ph: 'optional', chips: shops }
      ] }],
      tail: '<div class="calc" data-bcalc></div>',
      values: { date: today() },
      mount(root) {
        const box = root.querySelector('[data-bcalc]');
        const upd = () => {
          const q = parseNum(root.querySelector('[data-k="qty"]').value, unit !== 'g'), pr = parseNum(root.querySelector('[data-k="price"]').value, false);
          const ok = typeof q === 'number' && q > 0;
          let h = '<div><span>Bestand danach</span><b>' + (ok ? fq(stock + q, unit) + ' ' + unit : fq(stock, unit) + ' ' + unit + ' + Menge') + '</b></div>';
          const x = ok && typeof pr === 'number' && pr > 0 ? pr / q : null;
          h += '<div><span>Preis</span><b' + (x && lastPer && x > lastPer * 1.15 ? ' class="warn"' : '') + '>' + (x ? per(x) : '–') + '</b></div>';
          if (lastPer) h += '<div><span>Zuletzt</span><b>' + per(lastPer) + (x ? ' (' + (x >= lastPer ? '+' : '−') + n0(Math.abs(x / lastPer - 1) * 100) + ' %)' : '') + '</b></div>';
          box.innerHTML = h;
        };
        root.addEventListener('input', upd);
        root.addEventListener('click', () => setTimeout(upd, 0));
        upd();
      },
      onSave(v) {
        if (!(v.qty > 0)) { toast('Die Menge muss größer als 0 sein'); return false; }
        const cur = G(id);
        if (!cur) return;
        return save(Object.assign(clone(cur), { buys: buysOf(cur).concat([Object.assign({ id: nid(), date: v.date, qty: v.qty, price: v.price || 0 }, v.shop ? { shop: String(v.shop).trim() } : {})]) })).then(() => toast('+' + fq(v.qty, unit) + ' ' + unit + ' eingebucht'));
      }
    });
  }
  function corrForm(id) {
    const o = G(id);
    if (!o) return;
    const isComp = o.t === 'comp';
    const unit = isComp ? compUnit(o) : 'Stk';
    const cur = isComp ? compStock(o) : ammoStock(o);
    openForm({
      title: 'Bestand korrigieren',
      intro: '<div class="sheet-title"><h3>' + esc(o.name) + '</h3><p>Laut App: ' + fq(cur, unit) + ' ' + unit + '</p></div>',
      sections: [{ fields: [{ k: 'real', l: 'Tatsächlich gezählt', type: unit === 'g' ? 'num' : 'int', req: 1, min: 0, unit }], foot: 'Die Differenz wird als Korrektur gebucht und verändert die Kosten pro Schuss nicht.' + (isComp ? '' : ' Verschossen, aber kein Termin dazu? Nimm „Verbrauch ohne Termin eintragen“, dann zählt es auch bei der Waffe.') }],
      values: {},
      onSave(v) {
        const now = G(id);
        if (!now) return;
        const stock = isComp ? compStock(now) : ammoStock(now);
        const diff = round(v.real - stock, 3);
        if (!diff) { toast('Der Bestand stimmt bereits'); return; }
        return save(Object.assign(clone(now), { buys: buysOf(now).concat([{ id: nid(), date: today(), qty: diff, price: 0, corr: true }]) })).then(() => toast('Bestand auf ' + fq(v.real, unit) + ' ' + unit + ' korrigiert'));
      }
    });
  }
  /* Verbrauch ohne Termin: z. B. wenn nicht mehr bekannt ist, in welchem Training was geschossen wurde. */
  function offForm(id) {
    const a = G(id);
    if (!a) return;
    const st = ammoStock(a);
    let gid = '';
    const last = live('ses').sort(bySesDesc).find((s) => sesGuns(s).some((x) => x.aid === id && G(x.gid)));
    if (last) gid = sesGuns(last).find((x) => x.aid === id && G(x.gid)).gid;
    else { const k = calKey(a.cal), m = k ? live('gun').filter((g) => calKey(g.cal) === k) : []; if (m.length === 1) gid = m[0].id; }
    openForm({
      title: 'Verbrauch eintragen',
      saveLabel: 'Ausbuchen',
      intro: '<div class="sheet-title"><h3>' + esc(a.name) + '</h3><p>Bestand laut App: ' + n0(st) + ' Stk</p></div>',
      sections: [
        { fields: [{ k: 'qty', l: 'Verschossen / verbraucht', type: 'int', req: 1, min: 1, unit: 'Stk' }, { k: 'date', l: 'Datum', type: 'date', req: 1 }] },
        { fields: [{ k: 'gid', l: 'Mit welcher Waffe?', type: 'select', opts: gunOpts('– keiner Waffe zuordnen –') }, { k: 'note', l: 'Notiz', ph: 'z. B. Trainings Okt.–Dez.' }], foot: 'Zieht die Patronen vom Bestand ab und zählt sie bei der Waffe mit (Schusszahl, Wartung). Als Schießtag im Bedürfnis-Nachweis zählt das nicht.' }
      ],
      values: { date: today(), gid },
      async onSave(v) {
        const now = G(id);
        if (!now) return;
        const s = ammoStock(now);
        if (v.qty > s) {
          const ok = await confirmDlg({ title: 'Mehr als im Bestand', msg: 'Laut App sind nur ' + n0(s) + ' Patronen da. Fehlt ein Zugang? Du kannst trotzdem ' + n0(v.qty) + ' ausbuchen, der Bestand wird dann negativ.', ok: 'Trotzdem ausbuchen', cancel: 'Zurück' });
          if (!ok) return false;
        }
        const g = G(v.gid);
        await save(Object.assign(clone(now), { off: offOf(now).concat([{ id: nid(), date: v.date, qty: v.qty, gid: g ? g.id : '', note: (v.note || '').trim() }]) }));
        toast(n0(v.qty) + ' Patronen ausgebucht' + (g ? ' · ' + g.name : ''));
      }
    });
  }
  function delOff(id, oid) {
    const a = G(id);
    const x = a && offOf(a).find((y) => y.id === oid);
    if (!x) return;
    confirmDlg({ title: 'Verbrauch löschen?', msg: fd(x.date) + ': ' + n0(x.qty) + ' Patronen kommen zurück in den Bestand' + (G(x.gid) ? ' und zählen nicht mehr bei ' + G(x.gid).name : '') + '.', ok: 'Löschen', danger: true }).then((ok) => {
      if (!ok) return;
      const backup = clone(a);
      save(Object.assign(clone(a), { off: (Array.isArray(a.off) ? a.off : []).filter((y) => y.id !== oid) })).then(() => toast('Verbrauch gelöscht', 'Rückgängig', () => save(backup)));
    });
  }
  function delBuy(id, bidx) {
    const o = G(id);
    if (!o) return;
    const i = +bidx;
    const b = buysOf(o)[i];
    if (!b) return;
    if (b.bid) {
      const l = live('load').find((x) => (x.batches || []).some((y) => y.id === b.bid));
      if (l) { undoBatch(l.id, b.bid); return; }
    }
    confirmDlg({ title: 'Eintrag löschen?', msg: fd(b.date) + ': ' + (b.qty > 0 ? '+' : '') + fq(b.qty, o.t === 'comp' ? compUnit(o) : 'Stk'), ok: 'Löschen', danger: true }).then((ok) => {
      if (!ok) return;
      const backup = clone(o);
      save(Object.assign(clone(o), { buys: buysOf(o).filter((_, k) => k !== i) })).then(() => toast('Eintrag gelöscht', 'Rückgängig', () => save(backup)));
    });
  }
  function buysListHTML(o, unit) {
    const list = buysOf(o).map((b, i) => ({ b, i })).sort((x, y) => String(y.b.date || '').localeCompare(String(x.b.date || '')) || y.i - x.i);
    if (!list.length) return '<div class="card c-sec" style="font-size:15px">Noch keine Zugänge.</div>';
    return '<div class="group">' + list.map((x) => {
      const b = x.b;
      const label = b.corr ? 'Korrektur' : b.bid ? 'Charge' : b.init ? 'Anfangsbestand' : b.shop || '';
      const per = !b.corr && +b.qty > 0 && +b.price > 0 ? eur(b.price / b.qty) + ' / ' + (unit === 'g' ? 'g' : 'Stk') : '';
      return '<div class="row"><div class="main"><div class="t">' + (b.qty > 0 ? '+' : '') + fq(b.qty, unit) + ' ' + unit + '</div><div class="s">' + esc([fd(b.date), label, per].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v">' + (+b.price ? eur(+b.price) : '') + '</div></div><button type="button" class="xbtn" data-act="delBuy:' + esc(o.id) + ':' + x.i + '" aria-label="Eintrag löschen">' + I.x + '</button></div>';
    }).join('') + '</div>';
  }
  function showAmmo(id) {
    openSheet({
      title: 'Munition', live: true,
      right: { label: 'Bearbeiten', fn: () => { const a = G(id); if (a) ammoForm(a); } },
      render: (e) => {
        const a = G(id);
        if (!a) { gone(e); return ''; }
        const st = ammoStock(a), uc = unitCost(a), low = +a.min > 0 && st < +a.min;
        let h = '<div class="sheet-title"><h3>' + esc(a.name) + '</h3><p>' + esc([a.cal, a.kind].filter(Boolean).join(' · ')) + '</p></div>';
        h += '<div class="tiles"><div class="tile' + (low || st < 0 ? ' bad' : '') + '"><b>' + n0(st) + '</b><span>Bestand' + (+a.min ? ' (min. ' + n0(a.min) + ')' : '') + '</span></div><div class="tile"><b>' + (uc != null ? eur(uc) : '–') + '</b><span>pro Schuss</span></div><div class="tile"><b>' + n0(ammoUsed(a)) + '</b><span>verschossen</span></div></div>';
        const wl = a.kind === 'Wiederladung' && RL();
        h += wl
          ? '<div class="btns"><button type="button" class="btn" data-act="batchAmmo:' + esc(id) + '">' + I.plus + ' Charge laden</button><button type="button" class="btn tint" data-act="corr:' + esc(id) + '">' + I.tune + ' Korrigieren</button></div>'
          : '<div class="btns"><button type="button" class="btn" data-act="buy:' + esc(id) + '">' + I.plus + ' Zugang</button><button type="button" class="btn tint" data-act="corr:' + esc(id) + '">' + I.tune + ' Korrigieren</button></div>';
        h += '<div class="btns one" style="margin-top:10px"><button type="button" class="btn tint" data-act="offAmmo:' + esc(id) + '">' + I.minus + ' Verbrauch ohne Termin eintragen</button></div>';
        if (wl) {
          const bs = buysOf(a).filter((b) => b.bid);
          const tot = sum(bs, (b) => +b.price || 0), qn = sum(bs, (b) => +b.qty || 0);
          if (bs.length) h += '<div class="group" style="margin-top:12px"><div class="kv"><span>Geladen in ' + plural(bs.length, 'Charge', 'Chargen') + '</span><b>' + n0(qn) + ' Patronen</b></div><div class="kv"><span>Komponenten gesamt</span><b>' + (tot ? eur(tot) : '–') + '</b></div></div>';
          else h += note('Tipp: „Charge laden“ bucht Pulver, Geschosse, Zündhütchen und neue Hülsen aus dem Lager ab und rechnet den Preis pro Schuss. Löschst du eine Charge, kommen die Komponenten zurück.');
        }
        const l = G(a.lid);
        if (l) h += sec('Ladung') + '<div class="group"><button type="button" class="row" data-act="showLoad:' + esc(l.id) + '"><span class="ico acc">' + I.bullet + '</span><div class="main"><div class="t">' + esc(loadName(l)) + '</div><div class="s">' + esc([l.powder, l.charge ? nd(l.charge, 2) + ' gr' : ''].filter(Boolean).join(' ')) + '</div></div>' + I.chev + '</button></div>';
        h += wl
          ? sec('Chargen') + buysListHTML(a, 'Stk') + (buysOf(a).some((b) => b.bid) ? '<p class="fgroup-f">✕ löscht eine Charge und bucht ihre Komponenten zurück ins Lager.</p>' : '') + '<div class="group" style="margin-top:8px"><button type="button" class="row" data-act="buy:' + esc(id) + '"><span class="ico acc">' + I.plus + '</span><div class="main"><div class="t">Patronen ohne Komponenten einbuchen</div><div class="s">z. B. schon früher geladen oder geschenkt</div></div>' + I.chev + '</button></div>'
          : secF('Zugänge') + buysListHTML(a, 'Stk');
        const used = [];
        live('ses').forEach((s) => { const r = sum(sesGuns(s).filter((x) => x.aid === id), (x) => x.rounds); if (r) used.push({ s, r, d: s.date, c: +s.c || 0 }); });
        offOf(a).forEach((x) => used.push({ o: x, r: +x.qty, d: x.date, c: 0 }));
        used.sort((x, y) => String(y.d || '').localeCompare(String(x.d || '')) || y.c - x.c);
        const nSes = used.filter((x) => x.s).length, nOff = used.length - nSes;
        if (used.length) h += (nOff ? sec : secF)('Verbrauch', '<span class="meta">' + esc([nSes ? plural(nSes, 'Termin', 'Termine') : '', nOff ? nOff + ' ohne Termin' : ''].filter(Boolean).join(' · ')) + '</span>') + '<div class="group">' + used.slice(0, 15).map((x) => {
          if (x.s) return '<button type="button" class="row" data-act="showSes:' + esc(x.s.id) + '"><div class="main"><div class="t">' + esc(x.s.disc || x.s.kind || 'Termin') + '</div><div class="s">' + fd(x.s.date) + '</div></div><div class="end"><div class="v">−' + n0(x.r) + '</div></div>' + I.chev + '</button>';
          const g = G(x.o.gid);
          return '<div class="row"><div class="main"><div class="t">' + esc(x.o.note || 'Ohne Termin') + '</div><div class="s">' + esc([fd(x.o.date), g ? g.name : 'keine Waffe', x.o.note ? 'ohne Termin' : ''].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v">−' + n0(x.r) + '</div></div><button type="button" class="xbtn" data-act="delOff:' + esc(id) + ':' + esc(x.o.id) + '" aria-label="Verbrauch löschen">' + I.x + '</button></div>';
        }).join('') + '</div>';
        return h;
      }
    });
  }
  function compForm(c) {
    const isNew = !c;
    openForm({
      title: isNew ? 'Neue Komponente' : 'Komponente bearbeiten',
      sections: [
        { fields: [{ k: 'cat', l: 'Typ', type: 'seg', opts: ['Pulver', 'Geschoss', 'Zündhütchen', 'Hülse'] }, { k: 'name', l: 'Bezeichnung', req: 1, ph: 'z. B. Vihtavuori N320' }, { k: 'notes', l: 'Notizen', ph: 'optional' }] },
        { fields: [{ k: 'min', l: 'Mindestbestand (Pulver in Gramm, sonst Stück)', type: 'num', min: 0, hint: 'Fällt der Bestand darunter, warnt die Übersicht. Beim Laden einer Charge siehst du es vorher.' }] }
      ].concat(isNew ? [{ h: 'Anfangsbestand', fields: [{ k: 'qty', l: 'Menge (Pulver in Gramm, sonst Stück)', type: 'num', min: 0 }, { k: 'price', l: 'Preis dafür gesamt', type: 'num', min: 0, unit: '€' }], foot: 'Optional. Weitere Käufe trägst du später als Zugang ein.' }] : []),
      values: c ? Object.assign(clone(c), { min: c.min || '' }) : { cat: 'Pulver' },
      onDelete: isNew ? null : () => removeRec(c.id, 'Komponente gelöscht'),
      deleteLabel: 'Komponente löschen',
      onSave(o) {
        if (isNew) {
          const qty = o.cat === 'Pulver' ? o.qty : o.qty == null ? null : Math.round(o.qty);
          const buys = qty ? [{ id: nid(), date: today(), qty, price: o.price || 0, init: 1 }] : [];
          return save({ t: 'comp', cat: o.cat || 'Pulver', name: o.name, notes: o.notes, min: o.min || 0, buys, use: [] }).then(() => toast('Komponente angelegt'));
        } else return save(Object.assign(clone(c), { cat: o.cat || c.cat, name: o.name, notes: o.notes, min: o.min || 0 })).then(() => toast('Gespeichert'));
      }
    });
  }
  function showComp(id) {
    openSheet({
      title: 'Komponente', live: true,
      right: { label: 'Bearbeiten', fn: () => { const c = G(id); if (c) compForm(c); } },
      render: (e) => {
        const c = G(id);
        if (!c) { gone(e); return ''; }
        const u = compUnit(c), st = compStock(c), uc = unitCost(c);
        let h = '<div class="sheet-title"><h3>' + esc(c.name) + '</h3><p>' + esc(c.cat) + (c.notes ? ' · ' + esc(c.notes) : '') + '</p></div>';
        const clow = +c.min > 0 && st < +c.min;
        h += '<div class="tiles"><div class="tile' + (st < 0 || clow ? ' bad' : '') + '"><b>' + fq(st, u) + '</b><span>Bestand in ' + u + (+c.min ? ' (min. ' + fq(c.min, u) + ')' : '') + '</span></div><div class="tile"><b>' + (uc != null ? eur(uc) : '–') + '</b><span>pro ' + (u === 'g' ? 'Gramm' : 'Stück') + '</span></div><div class="tile"><b>' + fq(sum(usesOf(c), (x) => x.qty), u) + '</b><span>verbraucht</span></div></div>';
        h += '<div class="btns"><button type="button" class="btn" data-act="buy:' + esc(id) + '">' + I.plus + ' Zugang</button><button type="button" class="btn tint" data-act="corr:' + esc(id) + '">' + I.tune + ' Korrigieren</button></div>';
        h += secF('Zugänge') + buysListHTML(c, u);
        const uses = usesOf(c).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        if (uses.length) h += secF('Verbrauch beim Laden') + '<div class="group">' + uses.slice(0, 15).map((x) => {
          const l = G(x.lid), b = l && (l.batches || []).find((y) => y.id === x.bid), a = b && G(b.aid);
          const t = '<div class="main"><div class="t">' + esc(a ? a.name : l ? loadName(l) : 'Ladung gelöscht') + '</div><div class="s">' + esc([fd(x.date), b ? n0(b.qty) + ' Patronen' : ''].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v">−' + fq(x.qty, u) + ' ' + u + '</div></div>';
          return '<div class="row">' + t + (b ? '<button type="button" class="xbtn" data-act="undoBatch:' + esc(l.id) + ':' + esc(b.id) + '" aria-label="Charge löschen, Komponenten zurückbuchen">' + I.x + '</button>' : '') + '</div>';
        }).join('') + '</div>';
        return h;
      }
    });
  }

  /* ================= Wiederladen ================= */
  /* Ladungsformular: Pulverkatalog am Feld Pulver und Auswahl aus den Ladedaten im Tool. */
  function loadFormMount(root) {
    const q = (k) => root.querySelector('[data-k="' + k + '"]');
    const pwf = q('powder'), pb = document.createElement('button');
    pb.type = 'button'; pb.className = 'btn sm tint'; pb.style.margin = '0 16px 12px'; pb.textContent = 'Pulverkatalog öffnen';
    pb.addEventListener('click', () => pwCatalog({ use: (p) => { pwf.value = ibPwLabel(p); pwf.dispatchEvent(new Event('input', { bubbles: true })); } }));
    pwf.closest('.fld').appendChild(pb);
    const box = document.createElement('div');
    box.className = 'ld-box'; box.setAttribute('data-ldbox', '');
    pwf.closest('.fld').appendChild(box);
    let applied = null;
    const val = (k, v) => { const el = q(k); el.value = typeof v === 'number' ? fmtIn(v) : v; return el.value; };
    /* Übernommene Herstellerwerte gelten nur für genau dieses Kaliber, Pulver und Gewicht: ändert sich eins davon, werden sie wieder entfernt. */
    const drop = () => {
      if (!applied) return;
      if (q('cal').value === applied.cal && pwf.value === applied.pw && q('gr').value === applied.gr) return;
      let n = 0;
      Object.keys(applied.set).forEach((k) => { const el = q(k); if (el.value === applied.set[k]) { el.value = ''; n++; } });
      applied = null;
      if (n) toast('Übernommene Ladedaten entfernt, sie passen nicht mehr');
    };
    const remember = (set) => { applied = { cal: q('cal').value, pw: pwf.value, gr: q('gr').value, set }; };
    const redraw = ibLdPicker(box, {
      cal: () => { const k = ibCalFor(q('cal').value); return k ? k.key : ''; },
      pw: () => pwf.value,
      gr: () => { const n = parseNum(q('gr').value, false); return Number.isNaN(n) ? 0 : n || 0; },
      pick: (x) => {
        const set = {};
        set.bullet = val('bullet', x.name); val('gr', x.gr);
        set.charge = val('charge', x.start);
        set.oal = val('oal', x.col);
        set.v0s = val('v0s', x.vS);
        set.src = val('src', ibLdSrcTxt(x));
        remember(set);
        toast('Startladung ' + nd(x.start, x.sg ? 2 : 1) + ' gr eingetragen');
      },
      own: (l) => {
        const set = {};
        set.bullet = val('bullet', l.bullet || ''); val('gr', +l.gr);
        set.charge = val('charge', +l.charge);
        if (+l.oal) set.oal = val('oal', +l.oal);
        set.src = val('src', 'Eigene freigegebene Ladung' + (l.src ? ' (Quelle: ' + l.src + ')' : ''));
        remember(set);
        toast('Eigene Ladung übernommen');
      }
    });
    ['cal', 'gr', 'powder'].forEach((k) => q(k).addEventListener('input', () => { drop(); redraw(); }));
  }
  function loadForm(l) {
    const isNew = !l;
    openForm({
      title: isNew ? 'Neue Ladung' : 'Ladung bearbeiten',
      intro: '<div class="note" style="margin-bottom:14px"><span class="ico">' + I.warn + '</span><div>Nur Werte aus einer aktuellen Ladetabelle des Herstellers eintragen und mit der Startladung beginnen.</div></div>',
      sections: [
        { h: 'Patrone', fields: [{ k: 'cal', l: 'Kaliber', req: 1, ph: '9 mm Luger', chips: isNew ? calChips() : null }, { k: 'bullet', l: 'Geschoss', req: 1, ph: 'Hersteller und Typ' }, { k: 'gr', l: 'Geschossgewicht', type: 'num', req: 1, min: 0.1, unit: 'gr' }] },
        { h: 'Ladung', fields: [{ k: 'powder', l: 'Pulver', req: 1 }, { k: 'charge', l: 'Pulvermenge laut Tabelle', type: 'num', req: 1, min: 0.01, unit: 'gr' }, { k: 'primer', l: 'Zündhütchen' }, { k: 'oal', l: 'Patronenlänge (OAL)', type: 'num', min: 0, unit: 'mm' }, { k: 'v0s', l: 'v0 laut Quelle', type: 'num', min: 0, unit: 'm/s', hint: 'Optional, aus derselben Ladetabelle. Damit rechnet die App den Rückstoß schon vor der ersten Chrono-Messung.' }] },
        { h: 'Herkunft', fields: [{ k: 'src', l: 'Quelle', req: 1, ph: 'Ladetabelle, Ausgabe, Seite', hint: 'Pflichtfeld: woher stammen die Daten?' }, { k: 'status', l: 'Status', type: 'seg', opts: ['Test', 'Freigegeben', 'Verworfen'] }, { k: 'notes', l: 'Notizen', type: 'textarea' }] }
      ],
      values: l ? clone(l) : { status: 'Test' },
      mount: loadFormMount,
      onDelete: isNew ? null : () => removeRec(l.id, 'Ladung gelöscht'),
      deleteLabel: 'Ladung löschen',
      deleteMsg: 'Geladene Munition und Chrono-Messungen bleiben erhalten.',
      onSave(o) {
        const fields = { cal: o.cal, bullet: o.bullet, gr: o.gr, powder: o.powder, charge: o.charge, primer: o.primer, oal: o.oal, v0s: o.v0s, src: o.src, status: o.status || 'Test', notes: o.notes };
        if (isNew) save(Object.assign({ t: 'load', batches: [] }, fields)).then((r) => { toast('Ladung gespeichert'); showLoad(r.id); });
        else save(Object.assign(clone(l), fields)).then(() => toast('Gespeichert'));
      }
    });
  }
  function showLoad(id) {
    openSheet({
      title: 'Ladung', live: true,
      right: { label: 'Bearbeiten', fn: () => { const l = G(id); if (l) loadForm(l); } },
      render: (e) => {
        const l = G(id);
        if (!l) { gone(e); return ''; }
        const cls = l.status === 'Freigegeben' ? 'ok' : l.status === 'Verworfen' ? '' : 'warn';
        let h = '<div class="sheet-title"><h3>' + esc(l.cal) + ' · ' + esc(l.bullet) + '</h3><p><span class="chip ' + cls + '">' + esc(l.status || 'Test') + '</span></p></div>';
        const kv = [['Geschossgewicht', l.gr ? nd(l.gr, 1) + ' gr' : ''], ['Pulver', l.powder], ['Pulvermenge', l.charge ? nd(l.charge, 2) + ' gr (' + nd(l.charge * GR_TO_G, 3) + ' g)' : ''], ['Zündhütchen', l.primer], ['Patronenlänge', l.oal ? nd(l.oal, 2) + ' mm' : ''], ['v0 laut Quelle', +l.v0s ? nd(l.v0s, 1) + ' m/s' : ''], ['Quelle', l.src]].filter((x) => x[1]);
        h += '<div class="group">' + kv.map((x) => '<div class="kv"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>';
        if (l.notes) h += '<div class="card" style="margin-top:12px;white-space:pre-wrap;font-size:16px">' + esc(l.notes) + '</div>';
        h += '<div class="btns"><button type="button" class="btn" data-act="batch:' + esc(id) + '">' + I.plus + ' Charge laden</button><button type="button" class="btn tint" data-act="newChr:' + esc(id) + '">' + I.gauge + ' Chrono</button></div>';
        const ic = G(l.ibc);
        h += ic ? '<div class="group" style="margin-top:12px"><button type="button" class="row" data-act="showCalc:' + esc(ic.id) + '"><span class="ico acc">' + I.gauge + '</span><div class="main"><div class="t">Zur Rechnung</div><div class="s">' + esc('Ladeleiter' + (l.step != null ? ', Stufe ' + (+l.step + 1) : '') + ' · Rechnung, keine Ladeangabe') + '</div></div>' + I.chev + '</button></div>'
          : (ibCalFor(l.cal) ? '<div class="group" style="margin-top:12px"><button type="button" class="row" data-act="calcFromLoad:' + esc(id) + '"><span class="ico acc">' + I.gauge + '</span><div class="main"><div class="t">Im Rechner ansehen</div><div class="s">v0, Druck und Füllgrad rechnerisch</div></div>' + I.chev + '</button></div>' : '');
        const bs = (Array.isArray(l.batches) ? l.batches : []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        if (bs.length) {
          h += sec('Geladene Chargen', '<span class="meta">' + n0(sum(bs, (b) => b.qty)) + ' Patronen</span>') + '<div class="group">' + bs.map((b) => {
            const a = G(b.aid);
            return '<div class="row"><div class="main"><div class="t">' + n0(b.qty) + ' Patronen</div><div class="s">' + fd(b.date) + (a ? ' · ' + esc(a.name) : '') + (+b.cost ? ' · ' + eur(b.cost / b.qty) + ' pro Schuss' : '') + '</div></div><button type="button" class="xbtn" data-act="undoBatch:' + esc(id) + ':' + esc(b.id) + '" aria-label="Charge stornieren">' + I.x + '</button></div>';
          }).join('') + '</div>';
        }
        const ammoIds = live('ammo').filter((a) => a.lid === id).map((a) => a.id);
        const lgs = live('grp').filter((g) => g.lid === id || (g.aid && ammoIds.indexOf(g.aid) >= 0)).sort(byDateDesc);
        if (lgs.length) h += sec('Trefferbilder') + '<div class="group">' + lgs.slice(0, 6).map(grpRow).join('') + '</div>';
        const cs = live('chr').filter((c) => c.lid === id || (c.aid && ammoIds.indexOf(c.aid) >= 0)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        if (cs.length) h += sec('Chrono') + '<div class="group">' + cs.map((c) => { const s = chrStats(c); const f = c.unit === 'fps'; return '<button type="button" class="row" data-act="showChr:' + esc(c.id) + '"><div class="main"><div class="t">' + (s.n ? n0(f ? s.fps : s.mean) + ' ' + (f ? 'fps' : 'm/s') : 'keine Werte') + '</div><div class="s">' + fd(c.date) + (s.n > 1 ? ' · SD ' + nfx(f ? s.sdF : s.sd, 1) : '') + (s.pf ? ' · PF ' + nfx(s.pf, 1) : '') + '</div></div>' + I.chev + '</button>'; }).join('') + '</div>';
        if (+l.charge > 0) {
          const rec = [], seen = new Set();
          cs.forEach((c) => {
            const g = G(c.gid), gm = gunMass(g), st = chrStats(c);
            if (!g || !gm || !st.n) return;
            const rf = recoilFactor(g), r = recoilOf(+c.gr || +l.gr, +l.charge, st.mean, gm.kg, rf.f);
            if (!r) return;
            seen.add(g.id);
            rec.push('<button type="button" class="row" data-act="showChr:' + esc(c.id) + '"><div class="main"><div class="t">' + esc(g.name) + '</div><div class="s">' + esc('v0 ' + nfx(st.mean, 1) + ' m/s, Chrono vom ' + fd(c.date) + ' · ' + nfx(gm.kg, 2) + ' kg') + '</div></div><div class="end"><div class="v">' + nfx(r.e, 1) + ' J</div><div class="vs">' + nfx(r.v, 2) + ' m/s</div></div>' + I.chev + '</button>');
          });
          if (+l.v0s > 0) live('gun').filter((g) => !seen.has(g.id) && calKey(g.cal) && calKey(g.cal) === calKey(l.cal)).sort(byName).forEach((g) => {
            const gm = gunMass(g);
            if (!gm) return;
            const rf = recoilFactor(g), r = recoilOf(+l.gr, +l.charge, +l.v0s, gm.kg, rf.f);
            if (r) rec.push('<div class="row"><div class="main"><div class="t">' + esc(g.name) + '</div><div class="s">' + esc('v0 ' + nd(l.v0s, 1) + ' m/s laut Quelle · ' + nfx(gm.kg, 2) + ' kg') + '</div></div><div class="end"><div class="v">' + nfx(r.e, 1) + ' J</div><div class="vs">' + nfx(r.v, 2) + ' m/s</div></div></div>');
          });
          h += secF('Rückstoß (Näherung)') + (rec.length ? '<div class="group">' + rec.join('') + '</div>' : '<div class="card c-sec" style="font-size:15px">Für den Rückstoß braucht die App das Gewicht der Waffe (Waffe › Bearbeiten) und eine v0: aus einer Chrono-Messung mit dieser Waffe oder als „v0 laut Quelle“ in der Ladung.</div>') +
            note('Freier Rückstoß nach der SAAMI-Formel aus Geschossgewicht, Pulvermenge, v0 und der Masse der Waffe samt Optik aus dem Katalog. Nur eine Näherung aus deinen Einträgen, kein Ladungsvorschlag. Eine Messung antippen zeigt die Rechnung.');
        }
        return h;
      }
    });
  }
  /* Passende Komponente zur Ladung vorschlagen, nur bei eindeutigem Treffer. */
  function compGuess(cat, l) {
    const cs = live('comp').filter((c) => c.cat === cat);
    const nn = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9äöü]+/g, ' ').trim();
    let hits = [];
    if (cat === 'Pulver') { const p = ibPwFor(l.powder); hits = p ? cs.filter((c) => { const q = ibPwFor(c.name); return q && q.id === p.id; }) : []; }
    if (cat === 'Geschoss' && l.bullet) {
      const tok = nn(l.bullet).split(' ').filter(Boolean);
      hits = cs.filter((c) => { const n = ' ' + nn(c.name) + ' '; if (!tok.every((t) => n.indexOf(' ' + t + ' ') >= 0)) return false; const m = n.match(/ (\d{2,3}) ?gr /); return !m || !+l.gr || +m[1] === Math.round(+l.gr); });
    }
    if (cat === 'Zündhütchen' && l.primer) { const t = nn(l.primer); hits = cs.filter((c) => nn(c.name).indexOf(t) >= 0 || t.indexOf(nn(c.name)) >= 0); }
    return hits.length === 1 ? hits[0].id : '';
  }
  /* ---------- Chargen: Komponenten abbuchen, Kosten rechnen, zurückbuchen ---------- */
  const BATCH_COMPS = [['pw', 'Pulver', 'Pulver'], ['bu', 'Geschoss', 'Geschosse'], ['pr', 'Zündhütchen', 'Zündhütchen'], ['hu', 'Hülse', 'Neue Hülsen']];
  /* Bedarf je Komponente für q Patronen: Pulver in Gramm aus der Ladung, sonst 1 Stück pro Patrone. */
  const batchNeed = (l, q) => ({ pw: round(q * (+l.charge || 0) * GR_TO_G, 3), bu: q, pr: q, hu: q });
  const loadOk = (l) => l && +l.charge > 0 && l.status !== 'Verworfen';
  /* Text, was zurückgebucht wird. */
  function batchCompText(b) {
    const n = BATCH_COMPS.filter((x) => G(b[x[0]])).map((x) => x[2]);
    return n.length ? (n.length > 1 ? n.slice(0, -1).join(', ') + ' und ' + n[n.length - 1] : n[0]) : '';
  }
  /* Komponenten für n Patronen einer Charge zurückbuchen. Ganze Charge: Buchungen entfernen. Teil: anteilig kürzen.
     W sammelt die geänderten Datensätze (mehrere Chargen können dieselbe Komponente betreffen). */
  function batchReturn(W, lid, bid, n) {
    const get = (id) => { if (!W.has(id)) { const r = G(id); if (!r) return null; W.set(id, clone(r)); } return W.get(id); };
    const l = get(lid);
    if (!l) return 0;
    const b = (Array.isArray(l.batches) ? l.batches : []).find((x) => x.id === bid);
    if (!b) return 0;
    const q = +b.qty || 0;
    n = Math.min(Math.max(0, Math.floor(n)), q);
    if (!n) return 0;
    const full = n >= q, f = full ? 0 : (q - n) / q;
    live('ammo').forEach((a) => {
      if (!buysOf(a).some((x) => x.bid === bid)) return;
      const x = get(a.id);
      x.buys = full ? buysOf(x).filter((y) => y.bid !== bid) : buysOf(x).map((y) => (y.bid === bid ? Object.assign({}, y, { qty: q - n, price: round((+y.price || 0) * f, 2) }) : y));
    });
    live('comp').forEach((c) => {
      if (!usesOf(c).some((x) => x.bid === bid)) return;
      const x = get(c.id);
      x.use = full ? usesOf(x).filter((y) => y.bid !== bid) : usesOf(x).map((y) => (y.bid === bid ? Object.assign({}, y, { qty: round(y.qty * f, 3) }) : y));
    });
    if (full && G(b.br)) { const br = get(b.br); br.loads = Math.max(0, (+br.loads || 0) - 1); }
    l.batches = full ? l.batches.filter((x) => x.id !== bid) : l.batches.map((x) => (x.id === bid ? Object.assign({}, x, { qty: q - n, cost: round((+x.cost || 0) * f, 2), back: (+x.back || 0) + n }) : x));
    return n;
  }
  /* Wie viele Patronen einer Charge sind laut Lager noch da? (Nie mehr als die Charge, nie mehr als der Bestand der Sorte.) */
  function batchAvail(b) {
    const a = G(b.aid);
    return a ? Math.min(+b.qty || 0, Math.max(0, Math.floor(ammoStock(a)))) : +b.qty || 0;
  }
  /* lid: Ladung (aus „Laden“). opt.aid: Munitionssorte (aus dem Lager), dann wird die Ladung im Formular gewählt. */
  function batchForm(lid, opt) {
    opt = opt || {};
    const pre = opt.aid ? G(opt.aid) : null;
    const usable = live('load').filter(loadOk);
    if (!lid) {
      if (!usable.length) {
        confirmDlg({ title: 'Erst eine Ladung anlegen', msg: 'Wie viel Pulver pro Patrone abgebucht wird, steht in der Ladung (mit Quelle aus der Ladetabelle). Leg sie unter „Laden“ an, dann kannst du hier Chargen laden.', ok: 'Ladung anlegen' }).then((ok) => { if (ok) loadForm(); });
        return;
      }
      const k = pre ? calKey(pre.cal) : '';
      lid = pre && loadOk(G(pre.lid)) ? pre.lid : ((k && usable.find((l) => calKey(l.cal) === k)) || usable[0]).id;
    }
    const l0 = G(lid);
    if (!l0) return;
    if (!(+l0.charge > 0)) { info('Pulvermenge fehlt', 'Trag bei der Ladung zuerst die Pulvermenge laut Tabelle ein.'); return; }
    const wl = live('ammo').filter((a) => a.kind === 'Wiederladung').sort(byName);
    const defAmmo = (l) => (pre ? pre.id : (wl.find((a) => a.lid === l.id) || {}).id || 'new');
    const defs = (l) => { const lc = l.lastComps || {}; const o = {}; BATCH_COMPS.forEach((x) => { o[x[0]] = G(lc[x[0]]) ? lc[x[0]] : x[0] === 'hu' ? '' : compGuess(x[1], l); }); o.br = G(lc.br) ? lc.br : ''; return o; };
    const lopts = usable.slice().sort((a, b) => (pre && calKey(b.cal) === calKey(pre.cal) ? 1 : 0) - (pre && calKey(a.cal) === calKey(pre.cal) ? 1 : 0) || loadName(a).localeCompare(loadName(b), 'de')).map((l) => [l.id, loadName(l) + ' · ' + nd(l.charge, 2) + ' gr' + (l.status === 'Freigegeben' ? '' : ' (' + (l.status || 'Test') + ')')]);
    if (!usable.some((l) => l.id === lid)) lopts.unshift([lid, loadName(l0)]);
    const head = (l) => '<h3>' + esc(loadName(l)) + '</h3><p>' + esc(l.powder) + ' ' + nd(l.charge, 2) + ' gr' + (l.primer ? ' · ' + esc(l.primer) : '') + ' · Quelle: ' + esc(l.src) + '</p>';
    let touched = false;
    openForm({
      title: 'Charge laden',
      saveLabel: 'Einbuchen',
      intro: '<div class="sheet-title" data-lhead>' + head(l0) + '</div>',
      sections: [
        { fields: (opt.aid ? [{ k: 'lid', l: 'Ladung', type: 'select', opts: lopts }] : []).concat([{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'qty', l: 'Anzahl Patronen', type: 'int', req: 1, min: 1, unit: 'Stk', chips: ['50', '100', '200', '500'] }]) },
        { h: 'Ins Lager buchen', fields: [{ k: 'aid', l: 'Munitionssorte', type: 'select', opts: [['new', '+ Neue Sorte aus dieser Ladung']].concat(wl.map((a) => [a.id, a.name])) }] },
        { h: 'Komponenten aus dem Lager', fields: BATCH_COMPS.map((x) => ({ k: x[0], l: x[2], type: 'select', opts: compOpts(x[1]) })).concat([{ k: 'br', l: 'Hülsen-Charge (zählt Ladungen)', type: 'select', opts: brassOpts() }]), foot: 'Was du auswählst, wird abgebucht und in den Preis gerechnet. „Neue Hülsen“ nur bei frischen Hülsen aus dem Lager, wiedergeladene Hülsen kosten nichts. Leer lassen, was du nicht im Lager führst.' }
      ],
      tail: '<div class="calc" data-calc></div>',
      values: Object.assign({ date: today(), qty: '', aid: defAmmo(l0), lid }, defs(l0)),
      mount(root) {
        const box = root.querySelector('[data-calc]');
        const q$ = (k) => root.querySelector('[data-k="' + k + '"]');
        const curL = () => G(q$('lid') ? q$('lid').value : lid) || l0;
        const upd = () => {
          const l = curL();
          const q = parseNum(q$('qty').value, true);
          if (!(q > 0)) { box.innerHTML = '<div><span>Verbrauch und Kosten</span><b>Anzahl eingeben</b></div>'; return; }
          const need = batchNeed(l, q);
          let cost = 0, any = false;
          const missing = [], low = [];
          let h = '';
          BATCH_COMPS.forEach((x) => {
            const c = G(q$(x[0]).value);
            const u = x[0] === 'pw' ? 'g' : 'Stk';
            if (!c) { if (x[0] !== 'hu') h += '<div><span>' + x[2] + '<small>nicht abgebucht</small></span><b class="c-sec">' + fq(need[x[0]], u) + ' ' + u + '</b></div>'; return; }
            const uc = unitCost(c), st = compStock(c);
            if (uc != null) { cost += uc * need[x[0]]; any = true; } else missing.push(x[2]);
            const after = st - need[x[0]];
            if (after < 0) low.push(x[2]);
            h += '<div><span>' + x[2] + '<small' + (after < 0 ? ' class="warn"' : '') + '>' + (after < 0 ? 'fehlen ' + fq(-after, u) : 'danach ' + fq(after, u)) + ' ' + u + '</small></span><b>−' + fq(need[x[0]], u) + ' ' + u + (uc != null ? ' · ' + eur(uc * need[x[0]]) : '') + '</b></div>' +
              (after >= 0 && +c.min > 0 && after < +c.min ? '<div><span></span><b class="warn">danach unter Mindestbestand (' + fq(c.min, u) + ' ' + u + ')</b></div>' : '');
          });
          h += '<div class="sum"><span>Charge gesamt</span><b>' + (any ? eur(cost) : '–') + '</b></div><div><span>Kosten pro Schuss</span><b>' + (any ? eur(cost / q) : '–') + '</b></div>';
          if (missing.length) h += '<div><span></span><b class="warn">ohne Preis: ' + esc(missing.join(', ')) + '</b></div>';
          if (low.length) h += '<div><span></span><b class="warn">Zu wenig im Lager: ' + esc(low.join(', ')) + '</b></div>';
          box.innerHTML = h;
        };
        root.addEventListener('input', upd);
        root.addEventListener('change', (ev) => {
          if (ev.target.matches('[data-k="pw"],[data-k="bu"],[data-k="pr"],[data-k="hu"],[data-k="br"]')) touched = true;
          if (ev.target.matches('[data-k="lid"]')) {
            const l = curL();
            root.querySelector('[data-lhead]').innerHTML = head(l);
            if (!touched) { const d = defs(l); Object.keys(d).forEach((k) => { q$(k).value = d[k]; }); }
            if (!pre) q$('aid').value = defAmmo(l);
          }
          upd();
        });
        upd();
      },
      async onSave(v) {
        const cur = G(v.lid || lid);
        if (!cur || !(+cur.charge > 0)) { toast('Ladung ohne Pulvermenge'); return false; }
        const q = v.qty, bid = nid(), need = batchNeed(cur, q);
        const short = BATCH_COMPS.filter((x) => { const c = G(v[x[0]]); return c && compStock(c) < need[x[0]]; });
        if (short.length) {
          const ok = await confirmDlg({ title: 'Zu wenig im Lager', msg: 'Laut Lager reicht es nicht für ' + n0(q) + ' Patronen: ' + short.map((x) => { const c = G(v[x[0]]), u = compUnit(c); return x[2] + ' (' + fq(compStock(c), u) + ' ' + u + ' da, ' + fq(need[x[0]], u) + ' ' + u + ' nötig)'; }).join(', ') + '. Fehlt ein Zugang? Du kannst trotzdem einbuchen, der Bestand wird dann negativ.', ok: 'Trotzdem einbuchen', cancel: 'Zurück' });
          if (!ok) return false;
        }
        let cost = 0;
        const changed = [];
        BATCH_COMPS.forEach((x) => {
          const c = G(v[x[0]]);
          if (!c) return;
          const n = need[x[0]];
          const uc = unitCost(c);
          if (uc != null) cost += uc * n;
          changed.push(Object.assign(clone(c), { use: usesOf(c).concat([{ id: nid(), bid, date: v.date, qty: n, lid: cur.id }]) }));
        });
        let ammo = v.aid !== 'new' ? G(v.aid) : null;
        ammo = ammo ? clone(ammo) : { t: 'ammo', id: nid(), name: [cur.cal, cur.bullet, cur.gr ? nd(cur.gr, 1) + ' gr' : ''].filter(Boolean).join(' ') + ' (WL)', cal: cur.cal, kind: 'Wiederladung', lid: cur.id, min: 0, buys: [] };
        if (!ammo.lid) ammo.lid = cur.id;
        ammo.buys = buysOf(ammo).concat([{ id: nid(), bid, date: v.date, qty: q, price: round(cost, 2), lid: cur.id }]);
        changed.push(ammo);
        if (G(v.br)) { const b = clone(G(v.br)); b.loads = (+b.loads || 0) + 1; changed.push(b); }
        const nl = clone(cur);
        nl.lastComps = { pw: v.pw, bu: v.bu, pr: v.pr, hu: v.hu, br: v.br };
        nl.batches = (Array.isArray(cur.batches) ? cur.batches : []).concat([{ id: bid, date: v.date, qty: q, aid: ammo.id, pw: v.pw, bu: v.bu, pr: v.pr, hu: v.hu, br: v.br, cost: round(cost, 2) }]);
        changed.push(nl);
        await save.apply(null, changed);
        toast(n0(q) + ' Patronen eingebucht' + (cost ? ' · ' + eur(cost) + ' gesamt, ' + eur(cost / q) + ' pro Schuss' : ''));
      }
    });
  }
  /* Charge löschen: Komponenten zurück ins Lager. Ist schon etwas verschossen, nur für den Rest. */
  function undoBatch(lid, bid) {
    const l = G(lid);
    if (!l) return;
    const b = (Array.isArray(l.batches) ? l.batches : []).find((x) => x.id === bid);
    if (!b) return;
    const q = +b.qty || 0, avail = batchAvail(b), a = G(b.aid), what = batchCompText(b);
    if (!avail) { info('Charge schon verschossen', 'Laut Lager ist von „' + (a ? a.name : 'dieser Sorte') + '“ nichts mehr da, es gibt nichts zurückzubuchen. Stimmt der Bestand nicht, korrigiere ihn zuerst.'); return; }
    const part = avail < q;
    const msg = part
      ? 'Von ' + n0(q) + ' Patronen vom ' + fd(b.date) + ' sind laut Lager noch ' + n0(avail) + ' da. Diese werden ausgebucht' + (what ? ' und ' + what + ' dafür zurückgebucht' : '') + '. Die verschossenen bleiben verbucht.'
      : n0(q) + ' Patronen vom ' + fd(b.date) + ' werden aus dem Lager genommen.' + (what ? ' ' + what + ' kommen zurück in den Bestand.' : ' Komponenten waren keine abgebucht.');
    confirmDlg({ title: part ? 'Rest zurückbuchen?' : 'Charge löschen?', msg, ok: part ? n0(avail) + ' zurückbuchen' : 'Löschen', danger: true }).then((ok) => {
      if (!ok) return;
      const W = new Map();
      batchReturn(W, lid, bid, avail);
      const changed = Array.from(W.values());
      const backups = changed.map((r) => clone(G(r.id)));
      save.apply(null, changed).then(() => toast(part ? n0(avail) + ' Patronen zurückgebucht' : 'Charge gelöscht' + (what ? ', Komponenten zurück' : ''), 'Rückgängig', () => save.apply(null, backups)));
    });
  }
  /* Munitionssorte löschen: bei selbst geladenen Chargen anbieten, die Komponenten der noch vorhandenen Patronen zurückzubuchen. */
  function delAmmo(id) {
    const a = G(id);
    if (!a) return;
    let left = Math.max(0, Math.floor(ammoStock(a)));
    const plan = [];
    buysOf(a).map((b, i) => ({ b, i })).filter((x) => x.b.bid).sort((x, y) => String(y.b.date || '').localeCompare(String(x.b.date || '')) || y.i - x.i).forEach((x) => {
      const l = G(x.b.lid) && (G(x.b.lid).batches || []).some((y) => y.id === x.b.bid) ? G(x.b.lid) : live('load').find((y) => (y.batches || []).some((z) => z.id === x.b.bid));
      const n = Math.min(left, +x.b.qty || 0);
      if (l && n > 0) { plan.push([l.id, x.b.bid, n]); left -= n; }
    });
    if (!plan.length) { removeRec(id, 'Munition gelöscht'); return; }
    const n = sum(plan, (x) => x[2]);
    confirmDlg({ title: 'Komponenten zurückbuchen?', msg: 'Von „' + a.name + '“ sind noch ' + n0(n) + ' selbst geladene Patronen da. Sollen die Komponenten dafür zurück ins Lager? Ja, wenn die Patronen nur geplant waren oder wieder zerlegt wurden.', ok: 'Zurückbuchen', cancel: 'Nein, nur löschen' }).then((ok) => {
      if (!ok) { removeRec(id, 'Munition gelöscht'); return; }
      const W = new Map();
      plan.forEach((x) => batchReturn(W, x[0], x[1], x[2]));
      W.delete(id);
      const changed = Array.from(W.values());
      const backups = changed.map((r) => clone(G(r.id))).concat([clone(a)]);
      save.apply(null, changed.concat([{ id: a.id, t: a.t, c: a.c, del: true }])).then(() => toast('Gelöscht, Komponenten zurückgebucht', 'Rückgängig', () => save.apply(null, backups.map((r) => { const x = clone(r); delete x.del; return x; }))));
    });
  }
  function brassForm(b) {
    const isNew = !b;
    openForm({
      title: isNew ? 'Neue Hülsen-Charge' : 'Hülsen-Charge',
      sections: [
        { fields: [{ k: 'name', l: 'Bezeichnung', req: 1, ph: 'z. B. GECO-Hülsen Los 1' }, { k: 'cal', l: 'Kaliber', chips: isNew ? calChips() : null }, { k: 'count', l: 'Anzahl', type: 'int', min: 0, unit: 'Stk' }] },
        { fields: [{ k: 'loads', l: 'Schon geladen', type: 'int', min: 0, unit: '×' }, { k: 'max', l: 'Aussortieren ab', type: 'int', min: 0, unit: '×', hint: 'Optional. Ab diesem Wert markiert die App die Charge.' }], foot: 'Beim Laden einer Charge zählt die App automatisch hoch.' },
        { fields: [{ k: 'notes', l: 'Notizen', type: 'textarea' }] }
      ],
      values: b ? Object.assign(clone(b), { max: b.max || '' }) : { loads: 0 },
      onDelete: isNew ? null : () => removeRec(b.id, 'Hülsen-Charge gelöscht'),
      deleteLabel: 'Charge löschen',
      onSave(o) {
        const f = { name: o.name, cal: o.cal, count: o.count || 0, loads: o.loads || 0, max: o.max || 0, notes: o.notes };
        return save(Object.assign(isNew ? { t: 'brass' } : clone(b), f)).then(() => toast('Gespeichert'));
      }
    });
  }
  function chrForm(c, lidPreset) {
    const isNew = !c;
    const pre = G(lidPreset);
    const v = c ? Object.assign(clone(c), { vs: (Array.isArray(c.v) ? c.v : []).map((x) => fmtIn(x)).join(' ') }) : { date: today(), unit: 'ms', lid: pre ? pre.id : '', gr: pre ? pre.gr : null, aid: pre ? ((live('ammo').find((a) => a.lid === pre.id) || {}).id || '') : '' };
    /* Neue Messung zu einer Ladung: Waffe vorschlagen, wenn genau eine Waffe dieses Kaliber hat (oder die zuletzt mit der Ladung gemessene). */
    if (isNew && pre && !v.gid) {
      const last = live('chr').filter((x) => x.lid === pre.id && G(x.gid)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
      const k = ibCalFor(pre.cal), gs = live('gun').filter((g) => k && ibCalFor(g.cal) && ibCalFor(g.cal).key === k.key);
      v.gid = last ? last.gid : gs.length === 1 ? gs[0].id : '';
    }
    openForm({
      title: isNew ? 'Chrono-Messung' : 'Messung bearbeiten',
      sections: [
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'gid', l: 'Waffe', type: 'select', opts: gunOpts(), missing: '– gelöschte Waffe –' }] },
        { h: 'Munition', fields: [{ k: 'aid', l: 'Munitionssorte', type: 'select', opts: ammoOpts(), missing: '– gelöschte Munition –' }, { k: 'lid', l: 'oder Ladung', type: 'select', opts: loadOpts(), missing: '– gelöschte Ladung –', hide: !RL() && !v.lid }, { k: 'gr', l: 'Geschossgewicht', type: 'num', min: 0, unit: 'gr', hint: 'Für den Power Factor. Wird aus der Ladung übernommen.' }] },
        { h: 'Messwerte', fields: [{ k: 'unit', l: 'Einheit', type: 'seg', opts: [['ms', 'm/s'], ['fps', 'fps']] }, { k: 'vs', l: 'Geschwindigkeit je Schuss', type: 'textarea', req: 1, rows: 4, ph: '352 355 349 351 356', hint: 'Mit Leerzeichen oder Zeilenumbruch trennen. Komma als Dezimalzeichen ist erlaubt.' }, { k: 'temp', l: 'Temperatur', type: 'num', unit: '°C' }] }
      ],
      values: v,
      onDelete: isNew ? null : () => removeRec(c.id, 'Messung gelöscht'),
      deleteLabel: 'Messung löschen',
      mount(root) {
        const sa = root.querySelector('[data-k="aid"]'), sl = root.querySelector('[data-k="lid"]'), gr = root.querySelector('[data-k="gr"]');
        sl.addEventListener('change', () => { const l = G(sl.value); if (l && l.gr && !gr.value) gr.value = fmtIn(l.gr); });
        sa.addEventListener('change', () => { const a = G(sa.value); if (a && G(a.lid)) { sl.value = a.lid; const l = G(a.lid); if (l.gr && !gr.value) gr.value = fmtIn(l.gr); } });
      },
      onSave(o) {
        const tokens = o.vs.split(/[\s;]+/).filter(Boolean);
        const vals = tokens.map((t) => parseNum(t, false));
        if (!vals.length || vals.some((x) => typeof x !== 'number' || Number.isNaN(x) || x <= 0)) { toast('Bitte nur positive Zahlen eingeben, z. B. 352 355,5 349'); return false; }
        const rec = Object.assign(isNew ? { t: 'chr' } : clone(c), { date: o.date, gid: o.gid, aid: o.aid, lid: o.lid, gr: o.gr, unit: o.unit || 'ms', temp: o.temp, v: vals });
        if (!rec.gr && G(o.lid) && G(o.lid).gr) rec.gr = G(o.lid).gr;
        return save(rec).then((r) => { toast('Messung gespeichert'); if (isNew) showChr(r.id); });
      }
    });
  }
  function showChr(id) {
    openSheet({
      title: 'Chrono', live: true,
      right: { label: 'Bearbeiten', fn: () => { const c = G(id); if (c) chrForm(c); } },
      render: (e) => {
        const c = G(id);
        if (!c) { gone(e); return ''; }
        const s = chrStats(c);
        const g = G(c.gid);
        let h = '<div class="sheet-title"><h3>' + esc(chrName(c)) + '</h3><p>' + esc([fd(c.date), g ? g.name : '', c.temp != null && c.temp !== '' ? nd(c.temp, 1) + ' °C' : ''].filter(Boolean).join(' · ')) + '</p></div>';
        if (!s.n) return h + '<div class="card c-sec">Keine gültigen Messwerte.</div>';
        h += '<div class="tiles t2"><div class="tile"><b>' + nfx(s.mean, 1) + '</b><span>v0 in m/s</span></div><div class="tile"><b>' + n0(s.fps) + '</b><span>v0 in fps</span></div></div>';
        h += '<div class="tiles" style="margin-top:10px"><div class="tile"><b>' + nfx(s.sd, 1) + '</b><span>SD m/s (' + nfx(s.sdF, 1) + ' fps)</span></div><div class="tile"><b>' + nfx(s.es, 1) + '</b><span>ES m/s (' + nfx(s.esF, 1) + ' fps)</span></div><div class="tile"><b>' + (s.pf ? nfx(s.pf, 1) : '–') + '</b><span>Power Factor</span></div></div>';
        if (g && (g.barrel || g.ported || g.comp)) h += '<div class="group" style="margin-top:12px"><div class="kv"><span>Waffe</span><b>' + esc([g.name, g.barrel ? nd(g.barrel, 1) + ' mm Lauf' : '', g.ported ? 'Ports' : '', g.comp ? 'Kompensator' : ''].filter(Boolean).join(' · ')) + '</b></div></div>';
        h += sec('Einzelwerte', '<span class="meta">' + s.n + ' Schuss · ' + (c.unit === 'fps' ? 'fps' : 'm/s') + '</span>') + '<div class="card"><div class="splits" style="margin-top:0">' + s.raw.map((x) => '<span>' + nd(x, 1) + '</span>').join('') + '</div></div>';
        h += '<p class="c-sec" style="font-size:13px;margin:12px 4px 0">Power Factor = Geschossgewicht in grain × v0 in fps ÷ 1000' + (s.gr ? ' (hier ' + nd(s.gr, 1) + ' gr)' : ', Geschossgewicht fehlt') + '.</p>';
        /* IPSC Kurzwaffe: Minor 125 in allen Divisionen, Major 160 (Open) bzw. 170 (Standard, Classic, Revolver). Production und Optics nur Minor. */
        if (s.pf && (!g || g.kind === 'Kurzwaffe')) {
          const lim = [['Minor', 'alle Divisionen', 125], ['Major', 'Open', 160], ['Major', 'Standard, Classic, Revolver', 170]];
          h += sec('IPSC Kurzwaffe', '<span class="meta">Mindest-PF</span>') + '<div class="group">' + lim.map((x) => {
            const d = s.pf - x[2], ok = d >= 0;
            return '<div class="row"><div class="main"><div class="t">' + x[0] + ' ' + x[2] + '</div><div class="s">' + esc(x[1]) + '</div></div><div class="end"><div class="v ' + (ok ? (d < 3 ? 'c-warn' : 'c-ok') : 'c-bad') + '">' + (d >= 0 ? '+' : '−') + nfx(Math.abs(d), 1) + '</div><div class="vs">' + (ok ? (d < 3 ? 'knapp' : 'erreicht') : 'darunter') + '</div></div></div>';
          }).join('') + '</div>' + note('Gewertet wird der Chrono beim Match, nicht dein eigener. Kälte, anderer Chrono oder anderes Los senken v0 oft um einige m/s, unter 3 PF Reserve steht deshalb „knapp“. Für Major in Open gilt zusätzlich ein Mindestgeschossgewicht von 120 gr. Maßgeblich ist das aktuelle IPSC-Regelwerk.');
        }
        const ld = G(c.lid);
        if (ld && +ld.charge > 0) {
          const gm = gunMass(g), grb = +c.gr || +ld.gr;
          const rf = g ? recoilFactor(g) : null, r = gm && grb ? recoilOf(grb, +ld.charge, s.mean, gm.kg, rf.f) : null;
          h += secF('Rückstoß (Näherung)') + (r ? '<div class="tiles t2"><div class="tile"><b>' + nfx(r.e, 1) + ' J</b><span>Rückstoßenergie</span></div><div class="tile"><b>' + nfx(r.v, 2) + ' m/s</b><span>Rückstoßgeschwindigkeit</span></div></div>' +
            recoilNoteHTML(g, gm, rf, 'Grundlage: ' + nd(grb, 1) + ' gr Geschoss und ' + nd(ld.charge, 2) + ' gr Pulver laut Ladung, v0 ' + nfx(s.mean, 1) + ' m/s aus dieser Messung.') :
            '<div class="card c-sec" style="font-size:15px">' + (!g ? 'Wähl in der Messung die Waffe aus, dann rechnet die App den Rückstoß.' : !gm ? 'Trag bei ' + esc(g.name) + ' das Gewicht ein (Waffe › Bearbeiten), dann rechnet die App den Rückstoß.' : 'Für den Rückstoß fehlt das Geschossgewicht.') + '</div>');
        }
        return h;
      }
    });
  }


  /* ================= Ladungsrechner (Innenballistik) ================= */
  /* Stützstellen für Pulver ohne Abgleich: Lebhaftigkeit und Progressivität der Reload-Swiss-Pulver,
     ermittelt am Modell aus den druckgemessenen Herstellerdaten (Median je Pulver), über die Abbrandreihenfolge. */
  let IB_ANCH = [[13, 43.9, -1.25], [62, 24.85, -0.66], [92, 15.63, -0.44], [153, 5.59, -0.18], [175, 4.75, 0.58], [188, 4.33, 1.35], [201, 4.03, 0.53], [205, 3.9, 0.77], [234, 3.27, 1.68]];
  /* Abweichung der Rechnung gegenüber 106 druckgemessenen Herstellerladungen (90 % der Fälle lagen innerhalb).
     vp: Abgleich auf v0+Druck der Maximalladung, v: nur auf v0, none: ohne Abgleich (mit Richtwert-Hülsenvolumen deutlich mehr). */
  let IB_ERR = { vp: { v: 7, p: 24 }, v: { v: 7, p: 25 }, own: { v: 4, p: 25 }, ref: { v: 6, p: 30 }, pw: { v: 8, p: 35 }, none: { v: 11, p: 50 } };

  function ibPrior(pw) {
    const a = IB_ANCH, r = pw ? pw.rank : 150;
    let i = 0;
    while (i < a.length - 2 && r > a[i + 1][0]) i++;
    const p0 = a[i], p1 = a[i + 1], t = (r - p0[0]) / (p1[0] - p0[0]);
    const Ba = Math.exp(Math.log(p0[1]) + t * (Math.log(p1[1]) - Math.log(p0[1])));
    const k = Math.max(-1.5, Math.min(1.5, p0[2] + Math.max(0, Math.min(1, t)) * (p1[2] - p0[2])));
    return { Ba, k };
  }
  /* Geschosslänge schätzen (mm), wenn nicht gemessen. */
  const IB_BTYP = [['fmj', 'Vollmantel rund (FMJ/RN)', 1, 'FMJ'], ['tc', 'Kegelstumpf/Flachkopf (TC/FP)', 0.95, 'TC'], ['hp', 'Hohlspitz (JHP)', 0.97, 'JHP'], ['lead', 'Blei/beschichtet (Coated)', 0.97, 'Coated'], ['plated', 'Galvanisiert (Plated)', 1, 'Plated'],
    ['match', 'Match (HPBT/ELD)', 1.03, 'Match'], ['hunt', 'Jagd/Teilmantel', 0.97, 'Jagd'], ['mono', 'Vollkupfer/monolithisch', 1.12, 'Monolith'], ['sub', 'Subsonic', 1.03, 'Subsonic']];
  const IB_BMAKERS = ['H&N', 'Speer', 'Sierra', 'Hornady', 'Campro', 'Ares', 'RWS', 'Fiocchi', 'Blue Bullets', 'Lapua', 'Berger', 'Barnes', 'Nosler', 'Norma'];
  function ibBlenEst(gr, d, pistol, typ) {
    const di = d / 25.4, kk = gr / (di * di), t = IB_BTYP.find((x) => x[0] === typ);
    const L = (pistol ? 0.05 + 5.5e-4 * kk : 0.25 + 5.4e-4 * kk) * (t ? t[2] : typ === true ? 1.12 : 1);
    return Math.round(L * 25.4 * 10) / 10;
  }
  const ibCal = (c) => IB_CAL_BY[c.cal] || IB_CAL_BY['9luger'];
  const ibPw = (c) => IB_PW_BY[c.pw] || null;
  const ibBlen = (c) => +c.blen > 0 ? +c.blen : ibBlenEst(+c.gr, ibCal(c).d, ibCal(c).pistol, c.btyp || (c.mono ? 'mono' : ''));
  const ibBName = (c) => [c.bmaker, (IB_BTYP.find((x) => x[0] === c.btyp) || [])[3], c.bname].filter(Boolean).join(' ');
  /* Eingaben für das Modell. o: { barrel, col, cap } überschreiben die Werte der Rechnung. */
  function ibInputs(c, gr, o) {
    o = o || {};
    const k = ibCal(c), pw = ibPw(c);
    return {
      d: k.d / 1000, L3: k.L3 / 1000, Vc: (o.cap || +c.cap || k.cap) * IB.CM3_PER_GRH2O * 1e-6,
      Lb: (o.barrel || +c.barrel || k.barrel) / 1000, coal: (o.col || +c.col || k.L6) / 1000, lb: ibBlen(c) / 1000,
      m: +c.gr * IB.GR, w: gr * IB.GR, q: pw ? pw.q : 3900, pistol: k.pistol
    };
  }
  /* Aktiver Abgleich: eigene Messungen, Herstellerdaten oder Schätzung. */
  function ibCoef(c) {
    if (c.useOwn && c.own && c.own.Ba) return { Ba: c.own.Ba, k: c.own.k, how: 'own' };
    if (c.fit && c.fit.Ba) return { Ba: c.fit.Ba, k: c.fit.k, how: c.fit.how };
    const rc = IB_REF_COEF[c.cal + '|' + c.pw];
    if (rc) return { Ba: rc[0], k: rc[1], how: 'ref', n: rc[2] };
    const pw = ibPw(c), p = ibPrior(pw);
    return { Ba: p.Ba, k: p.k, how: pw && IB_ANCH.some((a) => a[0] === pw.rank) && pw.brand === 'Reload Swiss' ? 'pw' : 'none' };
  }
  function ibRun(c, gr, o, trace) {
    const cf = ibCoef(c);
    const key = 'ib|' + c.id + '|' + (c.u || '') + '|' + gr.toFixed(3) + '|' + JSON.stringify(o || {}) + '|' + cf.Ba + '|' + cf.k + (trace ? '|t' : '');
    return memo(key, () => IB.sim(Object.assign(ibInputs(c, gr, o), { Ba: cf.Ba, lam: cf.k, trace: !!trace })));
  }
  const ibBar = (r) => r.pmax / 1e5;
  /* Abgleich an den Herstellerdaten. */
  function ibFit(c) {
    const s = c.src || {}, k = ibCal(c);
    if (!(+s.max > 0 && +s.vMax > 0)) return null;
    const o = { barrel: +s.barrel || k.barrel, col: +s.col || +c.col || k.L6 };
    const P = Object.assign(ibInputs(c, +s.max, o), { tolV: 0.05, tolP: 0.002 });
    if (P.w / 1600 >= IB.geo(P).V0 * 0.98) return { err: 'Die Maximalladung passt mit diesem Hülsenvolumen nicht in die Hülse.' };
    const pr = ibPrior(ibPw(c));
    let f = null, how = 'v';
    if (+s.pMax > 0) { f = IB.fitBaLam(P, +s.vMax, +s.pMax * 1e5); if (f && !f.edge) how = 'vp'; }
    if (!f || f.edge) f = IB.fitBa(P, +s.vMax, f ? f.lam : pr.k);
    if (!f || f.short) return { err: 'Die v0 der Quelle ist mit diesen Angaben nicht erreichbar. Prüf Hülsenvolumen, Lauf- und Patronenlänge.' };
    const out = { Ba: f.Ba, k: f.lam, how, at: today(), vM: f.r.v0, pM: ibBar(f.r) };
    if (+s.start > 0) {
      const r = IB.sim(Object.assign(ibInputs(c, +s.start, o), { Ba: f.Ba, lam: f.lam }));
      if (!r.err) { out.vS = r.v0; out.pS = ibBar(r); }
    }
    return out;
  }
  /* Abgleich an eigenen Chrono-Messungen der Leiter (nur Lebhaftigkeit, Progressivität bleibt). */
  function ibOwnPts(c) {
    const lad = c.ladder;
    if (!lad || !Array.isArray(lad.lids)) return [];
    return lad.lids.map((lid, i) => {
      const l = G(lid);
      if (!l) return null;
      const vs = [];
      live('chr').filter((x) => x.lid === lid && (!c.gid || !x.gid || x.gid === c.gid)).forEach((x) => (Array.isArray(x.v) ? x.v : []).forEach((v) => { if (+v > 0) vs.push(x.unit === 'fps' ? v * 0.3048 : +v); }));
      if (!vs.length) return { i, lid, gr: +l.charge, n: 0 };
      const n = vs.length, mean = vs.reduce((a, b) => a + b, 0) / n;
      const sd = n > 1 ? Math.sqrt(vs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) : 0;
      return { i, lid, gr: +l.charge, n, mean, sd, es: Math.max.apply(null, vs) - Math.min.apply(null, vs) };
    }).filter(Boolean);
  }
  /* Leiterstufen plus einzelne Ladungen mit gleichem Kaliber, Pulver, Geschossgewicht (±1 gr) und Patronenlänge (±0,3 mm). */
  function ibOwnPtsAll(c) {
    const pts = ibOwnPts(c), seen = new Set(pts.map((p) => p.lid));
    live('load').forEach((l) => {
      if (seen.has(l.id) || !(+l.charge > 0)) return;
      const kc = ibCalFor(l.cal), pw = ibPwFor(l.powder);
      if (!kc || kc.key !== c.cal || !pw || pw.id !== c.pw || Math.abs(+l.gr - +c.gr) > 1) return;
      if (+l.oal && +c.col && Math.abs(+l.oal - +c.col) > 0.3) return;
      const vs = [];
      live('chr').filter((x) => x.lid === l.id && (!c.gid || !x.gid || x.gid === c.gid)).forEach((x) => (Array.isArray(x.v) ? x.v : []).forEach((v) => { if (+v > 0) vs.push(x.unit === 'fps' ? v * 0.3048 : +v); }));
      if (!vs.length) return;
      const n = vs.length, mean = vs.reduce((a, b) => a + b, 0) / n;
      const sd = n > 1 ? Math.sqrt(vs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) : 0;
      pts.push({ i: -1, lid: l.id, gr: +l.charge, n, mean, sd, es: Math.max.apply(null, vs) - Math.min.apply(null, vs), single: true });
    });
    return pts;
  }
  function ibFitOwn(c) {
    const pts = ibOwnPtsAll(c).filter((p) => p.n);
    if (pts.length < 2 && !(pts.length === 1 && pts[0].n >= 5)) return null;
    const k = c.fit && c.fit.Ba ? c.fit.k : ibPrior(ibPw(c)).k;
    const err = (lb) => pts.reduce((a, p) => { const r = IB.sim(Object.assign(ibInputs(c, p.gr), { Ba: Math.exp(lb), lam: k })); return a + (r.err ? 1e6 : (r.v0 - p.mean) * (r.v0 - p.mean) * p.n); }, 0);
    let lo = Math.log(0.3), hi = Math.log(3000);
    const gr = (Math.sqrt(5) - 1) / 2;
    let x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo), f1 = err(x1), f2 = err(x2);
    for (let i = 0; i < 40; i++) {
      if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = err(x1); } else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = err(x2); }
    }
    const lb = (lo + hi) / 2, n = pts.reduce((a, p) => a + p.n, 0);
    return { Ba: Math.exp(lb), k, n: pts.length, rms: Math.sqrt(err(lb) / n), at: today() };
  }

  /* ---------- Liste ---------- */
  function calcView() {
    const cs = live('ibc').sort((a, b) => String(b.mod || '').localeCompare(String(a.mod || '')));
    let h = safeNote('Rechnung ist keine Ladeempfehlung', 'Der Rechner zeigt, wie sich v0 und Druck rechnerisch verhalten. Geladen wird nur nach Herstellerdaten: mit der Startladung beginnen, in kleinen Stufen steigern, auf Druckzeichen achten und die Maximalladung nie überschreiten.');
    h += '<div class="group" style="margin-top:12px"><button type="button" class="row" data-act="pwCat"><span class="ico acc">' + I.drop + '</span><div class="main"><div class="t">Pulverkatalog</div><div class="s">' + IB_PW.length + ' Pulver, ' + PW_ORDER.length + ' Hersteller</div></div>' + I.chev + '</button></div>';
    if (!cs.length) return h + '<div style="margin-top:12px">' + emptyHTML(I.gauge, 'Noch keine Rechnung', 'Kaliber, Geschoss, Pulver und die Werte aus der Ladetabelle eintragen. Der Rechner gleicht das Pulver an der Quelle ab und zeigt v0, Spitzendruck, Füllgrad und Abbrand über die ganze Leiter.', '<button type="button" class="btn" data-act="newCalc">' + I.plus + ' Rechnung anlegen</button>') + '</div>';
    h += sec('Rechnungen') + '<div class="group">' + cs.map(calcRow).join('') + '</div>';
    return h + note('Modell nach NATO STANAG 4367 (thermodynamisch, globale Parameter), abgestimmt an druckgemessenen Ladedaten von Reload Swiss.');
  }
  function calcRow(c) {
    const k = ibCal(c), pw = ibPw(c), cf = ibCoef(c), r = +c.charge > 0 ? ibRun(c, +c.charge) : null;
    const pc = r && !r.err ? ibBar(r) / k.pmax : 0;
    const est = cf.how === 'none' || cf.how === 'pw';
    const chip = est ? '<span class="chip warn ico-chip" title="Schätzung ohne Herstellerdaten" aria-label="Schätzung">' + I.warn + '</span>' : '<span class="chip ok ico-chip" title="abgeglichen" aria-label="abgeglichen">' + I.check + '</span>';
    const ok = r && !r.err;
    return '<button type="button" class="row" data-act="showCalc:' + esc(c.id) + '"><span class="ico acc">' + I.gauge + '</span><div class="main"><div class="t tf"><span>' + esc((pw ? ibPwLabel(pw) : 'Pulver?') + (+c.charge ? ' · ' + nd(c.charge, 2) + ' gr' : '')) + '</span>' + chip + '</div><div class="s">' +
      esc(k.name + ' · ' + nd(c.gr, 0) + ' gr' + (ibBName(c) ? ' ' + ibBName(c) : '')) + '</div></div>' +
      (ok ? '<div class="end"><div class="v">' + n0(r.v0) + '</div><div class="vs' + (pc > 1 ? ' c-bad' : pc > 0.9 ? ' c-warn' : '') + '">m/s · ' + n0(pc * 100) + ' %</div></div>' : '') + I.chev + '</button>';
  }

  /* ---------- Formular ---------- */
  function ibPwOpts() {
    const out = [['', '– Pulver wählen –']];
    PW_ORDER.forEach((b) => {
      const items = IB_PW.filter((p) => p.brand === b && !p.shot).sort((x, y) => x.rank - y.rank).map((p) => [p.id, ibPwLabel(p) + (p.old ? ' (läuft aus)' : '')]);
      if (items.length) out.push({ group: b, items });
    });
    return out;
  }
  function calcForm(c, preset) {
    const isNew = !c;
    const sr = (c && c.src) || {};
    const v = c ? Object.assign(clone(c), { sTxt: sr.txt, sStart: sr.start, sVStart: sr.vStart, sPStart: sr.pStart, sMax: sr.max, sVMax: sr.vMax, sPMax: sr.pMax, sBarrel: sr.barrel, sCol: sr.col }) : Object.assign({ cal: '9luger', btyp: 'fmj' }, preset || {});
    if (isNew && !v.gid) {
      const g = live('gun').find((x) => ibCalFor(x.cal) && (!preset || !preset.cal || ibCalFor(x.cal).key === preset.cal));
      if (g) { v.gid = g.id; v.cal = ibCalFor(g.cal).key; if (+g.barrel) v.barrel = +g.barrel; }
    }
    const k0 = IB_CAL_BY[v.cal] || IB_CAL[0];
    if (!v.barrel) v.barrel = k0.barrel;
    const more = !!(c && (+c.cap || +c.blen || sr.txt || +sr.vMax));
    openForm({
      title: isNew ? 'Neue Rechnung' : 'Rechnung bearbeiten',
      sections: [
        { h: 'Waffe', fields: [
          { k: 'gid', l: 'Waffe', type: 'select', opts: gunOpts('– ohne Waffe –'), missing: '– gelöschte Waffe –' },
          { k: 'cal', l: 'Kaliber', type: 'select', req: 1, opts: IB_CAL.map((x) => [x.key, x.name]) },
          { k: 'barrel', l: 'Lauflänge', type: 'num', req: 1, min: 20, unit: 'mm', hint: 'Ab Stoßboden, aus der Waffe übernommen.' }
        ] },
        { h: 'Geschoss', fields: [
          { k: 'bmaker', l: 'Hersteller', ph: 'z. B. Speer', chips: IB_BMAKERS },
          { k: 'btyp', l: 'Typ', type: 'select', opts: IB_BTYP.map((x) => [x[0], x[1]]) },
          { k: 'gr', l: 'Gewicht', type: 'num', req: 1, min: 10, unit: 'gr' }
        ] },
        { h: 'Ladung', fields: [
          { k: 'pw', l: 'Pulver', type: 'select', req: 1, opts: ibPwOpts(), missing: c && ibPw(c) ? ibPwLabel(ibPw(c)) : '' },
          { k: 'charge', l: 'Ladungsgewicht', type: 'num', req: 1, min: 0.1, unit: 'gr' },
          { k: 'col', l: 'Patronenlänge gemessen', type: 'num', req: 1, min: 10, unit: 'mm', hint: 'Fertige Patrone mit dem Messschieber. Daraus ergibt sich die Setztiefe.' }
        ] },
        { pre: '<details class="ib-more"' + (more ? ' open' : '') + '><summary>Genauer rechnen (optional)</summary>', h: 'Messwerte', fields: [
          { k: 'cap', l: 'Hülsenvolumen gemessen', type: 'num', min: 1, unit: 'gr H₂O', ph: nd(k0.cap, 1), hint: 'Größter Einfluss auf den Druck. Abgefeuerte Hülse randvoll Wasser, Gewichtsdifferenz in grain. Leer: Richtwert des Kalibers.' },
          { k: 'blen', l: 'Geschosslänge gemessen', type: 'num', min: 3, unit: 'mm', hint: 'Leer: aus Gewicht und Typ geschätzt.' }
        ] },
        { h: 'Ladetabelle', fields: [
          { k: 'sTxt', l: 'Quelle', ph: 'Hersteller, Ausgabe, Seite' },
          { k: 'sStart', l: 'Startladung', type: 'num', min: 0.1, unit: 'gr' }, { k: 'sVStart', l: 'v0 Startladung', type: 'num', min: 50, unit: 'm/s' }, { k: 'sPStart', l: 'Druck Startladung', type: 'num', min: 50, unit: 'bar' },
          { k: 'sMax', l: 'Maximalladung', type: 'num', min: 0.1, unit: 'gr' }, { k: 'sVMax', l: 'v0 Maximalladung', type: 'num', min: 50, unit: 'm/s' }, { k: 'sPMax', l: 'Druck Maximalladung', type: 'num', min: 50, unit: 'bar' },
          { k: 'sBarrel', l: 'Lauflänge der Quelle', type: 'num', min: 20, unit: 'mm' }, { k: 'sCol', l: 'Patronenlänge der Quelle', type: 'num', min: 10, unit: 'mm' }
        ], foot: 'Mit v0 und Druck der Maximalladung aus deiner Ladetabelle stimmt der Rechner das Pulver genau auf diese Daten ab. Ohne diese Angaben nutzt er die Herstellerdaten im Tool.' }
      ],
      tail: '</details>',
      values: v,
      onDelete: isNew ? null : () => removeRec(c.id, 'Rechnung gelöscht'),
      deleteLabel: 'Rechnung löschen',
      deleteMsg: 'Angelegte Leiter-Ladungen und Chrono-Messungen bleiben erhalten.',
      mount(root) {
        const sc = root.querySelector('[data-k="cal"]'), sg = root.querySelector('[data-k="gid"]'), bar = root.querySelector('[data-k="barrel"]'), cap = root.querySelector('[data-k="cap"]');
        const spw = root.querySelector('[data-k="pw"]');
        if (spw) { const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn sm tint'; bt.style.marginTop = '8px'; bt.textContent = 'Pulverkatalog öffnen'; bt.addEventListener('click', () => pwCatalog({ use: (p) => { if (!Array.from(spw.options).some((o) => o.value === p.id)) { const op = document.createElement('option'); op.value = p.id; op.textContent = ibPwLabel(p); spw.appendChild(op); } spw.value = p.id; spw.dispatchEvent(new Event('change', { bubbles: true })); } })); spw.parentNode.appendChild(bt); }
        const q = (k) => root.querySelector('[data-k="' + k + '"]');
        const box = document.createElement('div');
        box.className = 'ld-box'; box.setAttribute('data-ldbox', '');
        spw.closest('.fld').appendChild(box);
        let applied = null;
        const val = (k, x) => { const el = q(k); el.value = typeof x === 'number' ? fmtIn(x) : x; return el.value; };
        const drop = () => {
          if (!applied) return;
          if (q('cal').value === applied.cal && spw.value === applied.pw && q('gr').value === applied.gr) return;
          let n = 0;
          Object.keys(applied.set).forEach((k) => { const el = q(k); if (el.value === applied.set[k]) { el.value = ''; n++; } });
          applied = null;
          if (n) toast('Übernommene Ladetabelle entfernt, sie passt nicht mehr');
        };
        const redraw = ibLdPicker(box, {
          cal: () => q('cal').value, pw: () => spw.value,
          gr: () => { const n = parseNum(q('gr').value, false); return Number.isNaN(n) ? 0 : n || 0; },
          pick: (x) => {
            const set = {};
            val('bmaker', x.maker); q('btyp').value = x.typ; val('gr', x.gr);
            set.sTxt = val('sTxt', ibLdSrcTxt(x));
            set.sStart = val('sStart', x.start); set.sVStart = val('sVStart', x.vS); set.sPStart = val('sPStart', '');
            set.sMax = val('sMax', x.max); set.sVMax = val('sVMax', x.vM); set.sPMax = val('sPMax', x.pM || '');
            set.sBarrel = val('sBarrel', x.barrel); set.sCol = val('sCol', x.col);
            if (!q('charge').value) set.charge = val('charge', x.start);
            if (!q('col').value) set.col = val('col', x.col);
            applied = { cal: q('cal').value, pw: spw.value, gr: q('gr').value, set };
            toast('Ladetabelle übernommen');
          }
        });
        ['gr'].forEach((k) => q(k).addEventListener('input', () => { drop(); redraw(); }));
        ['cal', 'pw'].forEach((k) => q(k).addEventListener('change', () => { drop(); redraw(); }));
        let auto = !c || !+c.barrel;
        bar.addEventListener('input', () => { auto = false; });
        const gunBarrel = () => { const g = G(sg.value); return g && +g.barrel && ibCalFor(g.cal) && ibCalFor(g.cal).key === sc.value ? +g.barrel : 0; };
        sg.addEventListener('change', () => { const g = G(sg.value); if (g) { const kc = ibCalFor(g.cal); if (kc) sc.value = kc.key; } auto = true; sc.dispatchEvent(new Event('change')); });
        sc.addEventListener('change', () => { const b = IB_CAL_BY[sc.value]; if (!b) return; cap.placeholder = nd(b.cap, 1); if (auto) bar.value = fmtIn(gunBarrel() || b.barrel); });
      },
      onSave(o) {
        const kc = IB_CAL_BY[o.cal];
        if (o.sVMax && !o.sMax) { toast('Zur v0 der Maximalladung fehlt die Maximalladung'); return false; }
        if (o.sStart && o.sMax && o.sStart > o.sMax) { toast('Die Startladung ist größer als die Maximalladung'); return false; }
        if (o.col > kc.L6 + 3 || o.col < kc.L3) { toast('Die Patronenlänge passt nicht zum Kaliber ' + kc.name + ' (' + nd(kc.L3, 2) + ' bis ' + nd(kc.L6, 2) + ' mm laut C.I.P.)'); return false; }
        const rec = Object.assign(isNew ? { t: 'ibc' } : clone(c), {
          cal: o.cal, gid: o.gid, barrel: o.barrel, col: o.col, cap: o.cap, bmaker: o.bmaker, btyp: o.btyp, gr: o.gr, blen: o.blen, mono: o.btyp === 'mono', pw: o.pw, charge: o.charge,
          src: { txt: o.sTxt, start: o.sStart, vStart: o.sVStart, pStart: o.sPStart, max: o.sMax, vMax: o.sVMax, pMax: o.sPMax, barrel: o.sBarrel, col: o.sCol }, mod: new Date().toISOString()
        });
        delete rec.bname;
        const f = ibFit(rec);
        if (f && f.err) { info('Abgleich nicht möglich', f.err + ' Der Rechner nutzt bis dahin die Herstellerdaten im Tool.'); rec.fit = null; } else rec.fit = f;
        rec.own = null; rec.useOwn = false;
        return save(rec).then((r) => { toast(isNew ? 'Rechnung angelegt' : 'Neu gerechnet'); if (isNew) showCalc(r.id); });
      }
    });
  }

  /* ---------- Diagramme ---------- */
  function ibCurve(c, lo, hi) {
    const n = 26, pts = [];
    for (let i = 0; i < n; i++) {
      const gr = lo + (hi - lo) * i / (n - 1), r = ibRun(c, gr);
      if (!r.err) pts.push({ gr, v: r.v0, p: ibBar(r) });
    }
    return pts;
  }
  function ibChartSVG(c, lo, hi, cur, opts) {
    opts = opts || {};
    const k = ibCal(c), s = c.src || {}, pts = ibCurve(c, lo, hi);
    if (pts.length < 2) return '';
    const W = 330, H = 200, L = 40, R = 40, T = 12, B = 28;
    const meas = opts.meas || [];
    const vs = pts.map((p) => p.v).concat(meas.filter((m) => m.n).map((m) => m.mean));
    let v0 = Math.min.apply(null, vs), v1 = Math.max.apply(null, vs);
    const vp = (v1 - v0) * 0.12 || 10; v0 -= vp; v1 += vp;
    const p1 = Math.max(k.pmax * 1.15, Math.max.apply(null, pts.map((p) => p.p)) * 1.05);
    const X = (g) => round(L + (g - lo) / (hi - lo) * (W - L - R), 1);
    const Yv = (v) => round(H - B - (v - v0) / (v1 - v0) * (H - B - T), 1);
    const Yp = (p) => round(H - B - p / p1 * (H - B - T), 1);
    let h = '';
    if (+s.start > 0 && +s.max > 0) h += '<rect class="ib-src" x="' + X(Math.max(lo, +s.start)) + '" y="' + T + '" width="' + Math.max(0, X(Math.min(hi, +s.max)) - X(Math.max(lo, +s.start))) + '" height="' + (H - B - T) + '"/>';
    if (+s.max > 0 && +s.max < hi) h += '<rect class="ib-over" x="' + X(+s.max) + '" y="' + T + '" width="' + (X(hi) - X(+s.max)) + '" height="' + (H - B - T) + '"/>';
    [0, 0.5, 1].forEach((q) => { const y = round(T + q * (H - B - T), 1); h += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>'; });
    [1, 0.5, 0].forEach((q) => { const vv = v0 + q * (v1 - v0), pp = q * p1, y = round(H - B - q * (H - B - T), 1); h += '<text class="ib-tv" x="' + (L - 5) + '" y="' + round(y + 3.5, 1) + '" text-anchor="end">' + n0(vv) + '</text><text class="ib-tp" x="' + (W - R + 5) + '" y="' + round(y + 3.5, 1) + '">' + (pp >= 1000 ? nfx(pp / 1000, 1) + 'k' : n0(pp)) + '</text>'; });
    h += '<line class="ib-pmax" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yp(k.pmax) + '" y2="' + Yp(k.pmax) + '"/>';
    h += '<polyline class="ib-lv" points="' + pts.map((p) => X(p.gr) + ',' + Yv(p.v)).join(' ') + '"/><polyline class="ib-lp" points="' + pts.map((p) => X(p.gr) + ',' + Yp(p.p)).join(' ') + '"/>';
    meas.filter((m) => m.n && m.gr >= lo && m.gr <= hi).forEach((m) => {
      if (m.sd > 0) h += '<line class="ib-eb" x1="' + X(m.gr) + '" x2="' + X(m.gr) + '" y1="' + Yv(m.mean - m.sd) + '" y2="' + Yv(m.mean + m.sd) + '"/>';
      h += '<rect class="ib-meas" x="' + (X(m.gr) - 3.5) + '" y="' + (Yv(m.mean) - 3.5) + '" width="7" height="7"/>';
    });
    if (cur != null && cur >= lo && cur <= hi) {
      const r = ibRun(c, cur);
      if (!r.err) h += '<line class="ib-cur" x1="' + X(cur) + '" x2="' + X(cur) + '" y1="' + T + '" y2="' + (H - B) + '"/><circle class="ib-dv" cx="' + X(cur) + '" cy="' + Yv(r.v0) + '" r="4"/><circle class="ib-dp" cx="' + X(cur) + '" cy="' + Yp(ibBar(r)) + '" r="4"/>';
    }
    const dec = hi - lo < 2 ? 1 : 0;
    [lo, (lo + hi) / 2, hi].forEach((g, i) => { h += '<text x="' + X(g) + '" y="' + (H - 10) + '" text-anchor="' + (i === 0 ? 'start' : i === 2 ? 'end' : 'middle') + '">' + nfx(g, dec + 1) + '</text>'; });
    return '<svg class="ibchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Geschwindigkeit und Spitzendruck über der Ladung von ' + nfx(lo, 2) + ' bis ' + nfx(hi, 2) + ' grain">' + h + '</svg>' +
      '<div class="chart-leg"><span><i class="lv"></i>v0 m/s</span><span><i class="lp"></i>Druck bar</span><span><i class="lm"></i>Pmax C.I.P.</span>' + (+s.start > 0 && +s.max > 0 ? '<span><i class="ls"></i>Quelle</span>' : '') + (meas.some((m) => m.n) ? '<span><i class="lq"></i>gemessen</span>' : '') + '</div>';
  }
  function ibPtSVG(c, gr) {
    const r = ibRun(c, gr, null, true), k = ibCal(c);
    if (r.err || !r.trace || r.trace.length < 4) return '';
    const tr = r.trace, W = 330, H = 150, L = 40, R = 10, T = 10, B = 26;
    const t1 = tr[tr.length - 1][0], p1 = Math.max(k.pmax * 1.1, ibBar(r) * 1.05);
    const X = (t) => round(L + t / t1 * (W - L - R), 1), Y = (p) => round(H - B - p / p1 * (H - B - T), 1);
    let h = '';
    [0, 0.5, 1].forEach((q) => { const y = round(T + q * (H - B - T), 1); h += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (L - 5) + '" y="' + round(y + 3.5, 1) + '" text-anchor="end">' + n0((1 - q) * p1) + '</text>'; });
    h += '<line class="ib-pmax" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(k.pmax) + '" y2="' + Y(k.pmax) + '"/>';
    h += '<polyline class="ib-lp" points="' + tr.map((p) => X(p[0]) + ',' + Y(p[3] / 1e5)).join(' ') + '"/>';
    if (r.tStart) h += '<line class="ib-cur" x1="' + X(r.tStart) + '" x2="' + X(r.tStart) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
    h += '<text x="' + L + '" y="' + (H - 8) + '">0</text><text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end">' + nfx(t1 * 1000, 2) + ' ms</text>';
    return '<svg class="ibchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Druckverlauf über der Zeit bis zum Geschossaustritt">' + h + '</svg>';
  }

  /* ---------- Rechnung anzeigen ---------- */
  function ibRange(c) {
    const s = c.src || {}, ch = +c.charge || 1;
    let lo = +s.start > 0 ? +s.start * 0.9 : ch * 0.8, hi = +s.max > 0 ? +s.max * 1.08 : ch * 1.15;
    if (ch < lo) lo = ch * 0.95;
    if (ch > hi) hi = ch * 1.05;
    return { lo, hi, step: ibCal(c).pistol ? 0.05 : 0.1 };
  }
  function ibResHTML(c, gr) {
    const k = ibCal(c), r = ibRun(c, gr), pw = ibPw(c), cf = ibCoef(c), s = c.src || {};
    if (r.err) return '<div class="card c-sec" style="font-size:15px">' + (r.err === 'voll' ? 'Diese Ladung passt rechnerisch nicht in die Hülse. Hülsenvolumen, Patronen- und Geschosslänge prüfen.' : r.err === 'stuck' ? 'Rechnerisch verlässt das Geschoss den Lauf nicht. Die Ladung ist viel zu klein.' : 'Mit diesen Angaben lässt sich nicht rechnen.') + '</div>';
    const pb = ibBar(r), pc = pb / k.pmax, err = IB_ERR[cf.how === 'own' ? 'v' : cf.how] || IB_ERR.none;
    const fill = (gr * IB.GR) / (pw ? pw.bulk : 900) / r.V0 * 100;
    const E0 = 0.5 * (+c.gr * IB.GR) * r.v0 * r.v0;
    const lvl = pc > 1 ? 'bad' : pc > 0.95 ? 'warn' : 'ok';
    let h = '<div class="tiles t2"><div class="tile"><b>' + n0(r.v0) + ' <small>m/s</small></b><span>v0 · ' + n0(r.v0 / 0.3048) + ' fps</span></div><div class="tile ' + (lvl === 'ok' ? '' : lvl) + '"><b>' + n0(pb) + ' <small>bar</small></b><span>Spitzendruck · ' + n0(pc * 100) + ' % von ' + n0(k.pmax) + '</span></div></div>' +
      '<div class="tiles" style="margin-top:10px"><div class="tile"><b>' + n0(fill) + ' %</b><span>Füllgrad' + (pw && pw.known ? '' : '*') + '</span></div><div class="tile"><b>' + n0(Math.min(1, r.psiEnd) * 100) + ' %</b><span>Abbrand</span></div><div class="tile"><b>' + n0(E0) + ' J</b><span>Energie E0</span></div></div>' +
      '<div class="tiles" style="margin-top:10px"><div class="tile"><b>' + n0(r.pmuz / 1e5) + '</b><span>Mündungsdruck bar</span></div><div class="tile"><b>' + nfx(r.tb * 1000, 2) + '</b><span>Laufzeit ms</span></div><div class="tile"><b>' + (k.pistol ? nfx(+c.gr * r.v0 / 0.3048 / 1000, 1) : nfx(r.seat * 1000, 1)) + '</b><span>' + (k.pistol ? 'Power Factor' : 'Setztiefe mm') + '</span></div></div>';
    h += '<p class="ib-band">' + (cf.how === 'none' || cf.how === 'pw' ? 'Ohne Abgleich ist der Druck sehr unsicher: Abweichungen von ±' + err.p + ' % und mehr sind möglich.' : 'Spanne der Rechnung: v0 etwa ±' + err.v + ' %, Druck etwa ±' + err.p + ' % (' + n0(pb * (1 - err.p / 100)) + ' bis ' + n0(pb * (1 + err.p / 100)) + ' bar)') + '</p>';
    const w = [];
    if (+s.max > 0 && gr > +s.max + 1e-6) w.push(['bad', 'Über der Maximalladung der Quelle (' + nd(s.max, 2) + ' gr). Nur Rechnung, nicht laden.']);
    if (pc > 1) w.push(['bad', 'Rechnerisch über dem C.I.P.-Höchstdruck von ' + n0(k.pmax) + ' bar.']);
    else if (pc > 0.95) w.push(['warn', 'Rechnerisch nahe am C.I.P.-Höchstdruck. Bei der Spanne der Rechnung kann der echte Druck darüber liegen.']);
    if (+s.col > 0 && Math.abs(+c.col - +s.col) >= 0.2) {
      const rs = ibRun(c, gr, { col: +s.col });
      if (!rs.err) w.push(['warn', 'Deine Patronenlänge ' + nd(c.col, 2) + ' mm ist ' + nd(Math.abs(c.col - s.col), 2) + ' mm ' + (+c.col < +s.col ? 'kürzer' : 'länger') + ' als in der Quelle (' + nd(s.col, 2) + ' mm). Rechnerisch ' + (pb >= ibBar(rs) ? '+' : '−') + n0(Math.abs(pb - ibBar(rs))) + ' bar Druck.']);
    }
    if (+c.col > k.L6 + 0.05) w.push(['warn', 'Länger als die C.I.P.-Patronenlänge ' + nd(k.L6, 2) + ' mm. Passung in Magazin und Patronenlager prüfen.']);
    if (fill > 105) w.push(['warn', 'Stark komprimierte Ladung (' + n0(fill) + ' %). Das Geschoss lässt sich eventuell nicht setzen.']);
    if (r.psiEnd < 0.85) w.push(['', 'Nur ' + n0(r.psiEnd * 100) + ' % des Pulvers verbrennen im Lauf. Ein schnelleres Pulver passt eventuell besser.']);
    if (w.length) h += '<div class="ib-warn">' + w.map((x) => '<div class="' + x[0] + '">' + I.warn + '<span>' + esc(x[1]) + '</span></div>').join('') + '</div>';
    return h;
  }
  function ibSensHTML(c, gr) {
    const base = ibRun(c, gr), k = ibCal(c), s = c.src || {}, st = ibRange(c).step;
    if (base.err) return '';
    const rows = [['Ladung +' + nd(st, 2) + ' gr', ibRun(c, gr + st)], ['L6 −0,5 mm', ibRun(c, gr, { col: +c.col - 0.5 })], ['L6 +0,5 mm', ibRun(c, gr, { col: +c.col + 0.5 })],
      ['Hülse −1 gr H₂O', ibRun(c, gr, { cap: (+c.cap || k.cap) - 1 })]];
    if (+s.barrel > 0 && Math.abs(+s.barrel - (+c.barrel || k.barrel)) > 5) rows.push(['Lauf ' + n0(s.barrel) + ' mm', ibRun(c, gr, { barrel: +s.barrel })]);
    const sg = (x, d) => (x >= 0 ? '+' : '−') + nfx(Math.abs(x), d);
    return '<div class="group ib-sens">' + rows.filter((x) => !x[1].err).map((x) => '<div class="kv"><span>' + esc(x[0]) + '</span><b>' + sg(x[1].v0 - base.v0, 0) + ' m/s · ' + sg(ibBar(x[1]) - ibBar(base), 0) + ' bar</b></div>').join('') + '</div>';
  }
  function ibSrcHTML(c) {
    const s = c.src || {}, f = c.fit, cf = ibCoef(c);
    const kv = [];
    if (s.txt) kv.push(['Quelle', s.txt]);
    if (+s.max > 0) kv.push(['Maximalladung', nd(s.max, 2) + ' gr' + (+s.vMax ? ' · ' + n0(s.vMax) + ' m/s' : '') + (+s.pMax ? ' · ' + n0(s.pMax) + ' bar' : '')]);
    if (+s.start > 0) kv.push(['Startladung', nd(s.start, 2) + ' gr' + (+s.vStart ? ' · ' + n0(s.vStart) + ' m/s' : '') + (+s.pStart ? ' · ' + n0(s.pStart) + ' bar' : '')]);
    if (+s.barrel || +s.col) kv.push(['Testlauf · Länge', [+s.barrel ? n0(s.barrel) + ' mm' : '', +s.col ? nd(s.col, 2) + ' mm' : ''].filter(Boolean).join(' · ')]);
    if (f && f.Ba && +s.start > 0 && f.vS) kv.push(['Rechnung Start', n0(f.vS) + ' m/s' + (+s.vStart ? ' (' + ibPct(f.vS, s.vStart) + ')' : '') + ' · ' + n0(f.pS) + ' bar' + (+s.pStart ? ' (' + ibPct(f.pS, s.pStart) + ')' : '')]);
    const how = cf.how === 'vp' ? 'Abgleich auf v0 und Druck der Maximalladung.' : cf.how === 'v' ? 'Abgleich auf die v0 der Maximalladung. Ohne Druckangabe bleibt der Druckverlauf geschätzt.' : cf.how === 'own' ? 'Abgleich auf deine Chrono-Messungen der Leiter mit dieser Waffe.' : cf.how === 'ref' ? 'Abgleich auf ' + plural(cf.n, 'druckgemessene Herstellerladung', 'druckgemessene Herstellerladungen') + ' mit diesem Pulver in diesem Kaliber (' + IB_REF_SRC + '). Das Hülsenvolumen ist ' + (+c.cap ? 'gemessen.' : 'ein Richtwert, gemessen wird es genauer.') : cf.how === 'pw' ? 'Pulverkennwerte aus Herstellerdaten in anderen Kalibern. Für dieses Kaliber gibt es keine Herstellerladung im Tool.' : 'Für dieses Pulver gibt es keine Herstellerdaten im Tool. Die Pulverwerte sind aus der Abbrandreihenfolge geschätzt. Mit v0 und Druck aus deiner Ladetabelle (Genauer rechnen) wird die Rechnung belastbar.';
    return (kv.length ? '<div class="group">' + kv.map((x) => '<div class="kv"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>' : '') + note(how);
  }
  function ibRefHTML(c) {
    const rs = IB_REF.filter((r) => r[0] === c.cal && r[1] === c.pw).sort((a, b) => Math.abs(a[2] - c.gr) - Math.abs(b[2] - c.gr)).slice(0, 4);
    if (!rs.length) return '';
    return secF('Herstellerdaten im Tool') + '<div class="group">' + rs.map((r) => '<div class="row"><div class="main"><div class="t">' + esc(nd(r[2], 0) + ' gr ' + r[3]) + '</div><div class="s">' + esc('Start ' + nd(r[5], 1) + ' gr · ' + n0(r[6]) + ' m/s · ' + n0(r[7]) + ' bar') + '<br>' + esc('Max ' + nd(r[8], 1) + ' gr · ' + n0(r[9]) + ' m/s · ' + n0(r[10]) + ' bar') + '</div></div><div class="end"><div class="vs">L6 ' + nfx(r[12], 1) + ' mm<br>Lauf ' + n0(r[11]) + ' mm</div></div></div>').join('') + '</div>' +
      note(IB_REF_SRC + ', Druck nach C.I.P. gemessen. Diese Werte gelten nur für genau diese Geschosse, Hülsen und Patronenlängen. Zum Laden immer die Ladetabelle für dein Geschoss nehmen.');
  }
  const ibPct = (a, b) => (a >= b ? '+' : '−') + nfx(Math.abs(a / b - 1) * 100, 0) + ' %';
  function ibLadderHTML(c) {
    const lad = c.ladder, s = c.src || {};
    if (!lad || !Array.isArray(lad.lids) || !lad.lids.length) {
      return '<div class="card c-sec" style="font-size:15px">Die Leiter teilt den Bereich von Start- bis Maximalladung deiner Ladetabelle in gleiche Stufen und legt jede Stufe als Test-Ladung im Ladebuch an. Zu jeder Stufe trägst du danach die Chrono-Messung ein.</div><div class="btns"><button type="button" class="btn" data-act="ibLadder:' + esc(c.id) + '">' + I.plus + ' Ladeleiter erstellen</button></div>';
    }
    const pts = ibOwnPts(c), k = ibCal(c);
    const meas = pts.filter((p) => p.n);
    let jumps = new Set();
    for (let i = 1; i < meas.length; i++) {
      const a = meas[i - 1], b = meas[i];
      if (b.gr <= a.gr) continue;
      const ra = ibRun(c, a.gr), rb = ibRun(c, b.gr);
      if (ra.err || rb.err) continue;
      const ms = (b.mean - a.mean) / (b.gr - a.gr), mod = (rb.v0 - ra.v0) / (b.gr - a.gr);
      if (mod > 0 && ms > 1.6 * mod && b.mean - a.mean > 2 * Math.max(a.sd || 0, b.sd || 0, 2)) jumps.add(b.lid);
    }
    let h = '<div class="group">' + pts.map((p) => {
      const l = G(p.lid), r = ibRun(c, p.gr);
      const sub = r.err ? '' : 'Rechnung ' + n0(r.v0) + ' m/s · ' + n0(ibBar(r)) + ' bar';
      const end = p.n ? '<div class="end"><div class="v">' + n0(p.mean) + '</div><div class="vs">' + (p.n > 1 ? 'SD ' + nfx(p.sd, 1) + ' · ' : '') + p.n + ' Sch.</div></div>' : '<div class="end"><div class="vs">ohne Messung</div></div>';
      return '<button type="button" class="row" data-act="' + (l ? 'showLoad:' + esc(p.lid) : 'noop') + '"><div class="dbox"><b>' + (p.i + 1) + '</b><span>Stufe</span></div><div class="main"><div class="t tf"><span>' + nd(p.gr, 2) + ' gr</span>' + (jumps.has(p.lid) ? '<span class="chip warn">Sprung</span>' : '') + '</div><div class="s">' + esc(sub + (p.n && !r.err ? ' · gemessen ' + ibPct(p.mean, r.v0) : '')) + '</div></div>' + end + I.chev + '</button>';
    }).join('') + '</div>';
    if (jumps.size) h += '<div class="ib-warn"><div class="warn">' + I.warn + '<span>Auffälliger Geschwindigkeitssprung zur Stufe davor, stärker als die Rechnung erwartet. Hülsen, Zündhütchen und Auswurf auf Druckzeichen prüfen, bevor du weiter steigerst.</span></div></div>';
    return h;
  }
  /* Eigene Chrono-Messungen: Leiterstufen und passende einzelne Ladungen. */
  function ibOwnHTML(c) {
    const all = ibOwnPtsAll(c).filter((p) => p.n), singles = all.filter((p) => p.single);
    const ok = all.length >= 2 || (all.length === 1 && all[0].n >= 5);
    let h = '';
    if (singles.length) h += '<div class="group">' + singles.map((p) => { const l = G(p.lid), r = ibRun(c, p.gr); return '<button type="button" class="row" data-act="showLoad:' + esc(p.lid) + '"><div class="main"><div class="t">' + esc(nd(p.gr, 2) + ' gr · ' + (l.status || 'Test')) + '</div><div class="s">' + esc(r.err ? '' : 'Rechnung ' + n0(r.v0) + ' m/s · gemessen ' + ibPct(p.mean, r.v0)) + '</div></div><div class="end"><div class="v">' + n0(p.mean) + '</div><div class="vs">' + (p.n > 1 ? 'SD ' + nfx(p.sd, 1) + ' · ' : '') + p.n + ' Sch.</div></div>' + I.chev + '</button>'; }).join('') + '</div>';
    if (ok) {
      h += '<div class="btns"><button type="button" class="btn tint" data-act="ibOwn:' + esc(c.id) + '">' + I.tune + ' Mit meinen Messungen abgleichen</button></div>';
      if (c.own && c.own.Ba) h += '<div class="group" style="margin-top:10px"><div class="kv"><span>Eigener Abgleich</span><b>' + plural(c.own.n, 'Messpunkt', 'Messpunkte') + ' · Rest ±' + nfx(c.own.rms, 1) + ' m/s</b></div><button type="button" class="row" data-act="ibUseOwn:' + esc(c.id) + '"><div class="main"><div class="t">' + (c.useOwn ? 'Rechnung nutzt deine Messungen' : 'Rechnung nutzt die Herstellerdaten') + '</div><div class="s">Antippen zum Umschalten</div></div>' + I.swap + '</button></div>';
    }
    if (!ok) h += note('Ladungen mit gleichem Kaliber, Pulver, Geschossgewicht und Patronenlänge zählen hier mit, sobald du eine Chrono-Messung einträgst. Ab zwei Ladungen (oder einer Reihe mit mindestens 5 Schuss) passt die App die Rechnung an deine Waffe und dein Pulverlos an. Der Chrono misst nur v0: der Druck bleibt eine Rechnung.');
    else h += note('Der Abgleich passt nur die Lebhaftigkeit des Pulvers an. Der Chrono misst v0, nicht den Druck: der angezeigte Druck bleibt eine Rechnung.');
    return h;
  }
  function showCalc(id) {
    let cur = null;
    openSheet({
      title: 'Ladungsrechner', live: true,
      right: { label: 'Bearbeiten', fn: () => { const c = G(id); if (c) calcForm(c); } },
      render: (e) => {
        const c = G(id);
        if (!c) { gone(e); return ''; }
        const k = ibCal(c), pw = ibPw(c), g = G(c.gid), cf = ibCoef(c), rg = ibRange(c), s = c.src || {};
        if (cur == null || cur < rg.lo || cur > rg.hi) cur = +c.charge || (rg.lo + rg.hi) / 2;
        let h = '<div class="sheet-title"><h3>' + esc(k.name + ' · ' + nd(c.gr, 1) + ' gr' + (ibBName(c) ? ' ' + ibBName(c) : '')) + '</h3><p>' + esc([pw ? ibPwLabel(pw) : 'Pulver fehlt', g ? g.name : '', n0(+c.barrel || k.barrel) + ' mm Lauf', nd(c.col, 2) + ' mm'].filter(Boolean).join(' · ')) + '</p>' +
          '<p>' + (cf.how === 'none' || cf.how === 'pw' ? '<span class="chip warn">Schätzung ohne Herstellerdaten</span>' : cf.how === 'own' ? '<span class="chip ok">' + I.check + 'an deinen Messungen abgeglichen</span>' : cf.how === 'ref' ? '<span class="chip ok">' + I.check + 'an Herstellerdaten im Tool abgeglichen</span>' : '<span class="chip ok">' + I.check + 'an deiner Ladetabelle abgeglichen</span>') + '</p></div>';
        h += '<div class="card ib-ctl"><div class="ib-ch"><button type="button" class="xbtn" data-ibstep="-1" aria-label="Weniger Pulver">' + I.minus + '</button><div><b data-ibv>' + nfx(cur, 2) + '</b><span>gr · ' + nfx(cur * GR_TO_G, 3) + ' g</span></div><button type="button" class="xbtn" data-ibstep="1" aria-label="Mehr Pulver">' + I.plus + '</button></div>' +
          '<input type="range" class="ib-rng" data-ibr min="' + rg.lo.toFixed(3) + '" max="' + rg.hi.toFixed(3) + '" step="' + rg.step + '" value="' + cur.toFixed(3) + '" aria-label="Ladung in grain">' +
          (+s.start > 0 && +s.max > 0 ? '<p class="c-sec" style="font-size:13px;margin:6px 2px 0">Quelle: ' + nd(s.start, 2) + ' bis ' + nd(s.max, 2) + ' gr</p>' : '') + '</div>';
        h += '<div data-ibres style="margin-top:12px">' + ibResHTML(c, cur) + '</div>';
        h += sec('Ladung und Druck') + '<div class="card" data-ibchart>' + ibChartSVG(c, rg.lo, rg.hi, cur, { meas: ibOwnPtsAll(c) }) + '</div>';
        h += secF('Was ändert sich?') + '<div data-ibsens>' + ibSensHTML(c, cur) + '</div>' + note('Gegenüber der Rechnung oben: eine Stufe mehr Pulver, Geschoss 0,5 mm tiefer oder weniger tief gesetzt, Hülse mit 1 grain weniger Wasservolumen.');
        h += secF('Druckverlauf') + '<div class="card" data-ibpt>' + ibPtSVG(c, cur) + '</div>' + note('Druck am Stoßboden über der Zeit. Die senkrechte Linie markiert den Bewegungsbeginn des Geschosses.');
        h += secF('Abgleich') + ibSrcHTML(c) + ibRefHTML(c);
        h += sec('Ladeleiter') + ibLadderHTML(c);
        h += sec('Eigene Messungen') + ibOwnHTML(c);
        h += secF('So rechnet das Tool') + note('Pulverlos, Hülsen, Zündhütchen, Temperatur und deine Waffe verändern den echten Druck. Geladen wird nach der Ladetabelle des Herstellers: mit der Startladung beginnen, in kleinen Stufen steigern, auf Druckzeichen achten und die Maximalladung nie überschreiten.');
        h += note('Thermodynamisches Innenballistik-Modell nach Art der NATO STANAG 4367: Noble-Abel-Gasgleichung, Energiebilanz nach Résal, Lagrange-Druckgefälle, Abbrand nach Charbonnier mit Formfunktion, Einpressdruck, Reibung und Wärmeverlust. Pmax und Patronenlängen nach C.I.P. * Schüttdichte als Richtwert, wenn vom Hersteller nicht angegeben.');
        return h;
      },
      mount: (root) => {
        let tmr = null;
        const upd = (persist) => {
          const c = G(id);
          if (!c) return;
          const rg = ibRange(c);
          const vb = root.querySelector('[data-ibv]');
          if (vb) { vb.textContent = nfx(cur, 2); vb.nextElementSibling.textContent = 'gr · ' + nfx(cur * GR_TO_G, 3) + ' g'; }
          const set = (sel, html) => { const el = root.querySelector(sel); if (el) el.innerHTML = html; };
          set('[data-ibres]', ibResHTML(c, cur));
          set('[data-ibchart]', ibChartSVG(c, rg.lo, rg.hi, cur, { meas: ibOwnPtsAll(c) }));
          clearTimeout(tmr);
          tmr = setTimeout(() => {
            const c2 = G(id);
            if (!c2) return;
            set('[data-ibsens]', ibSensHTML(c2, cur));
            set('[data-ibpt]', ibPtSVG(c2, cur));
            if (persist && Math.abs((+c2.charge || 0) - cur) > 1e-6) { const rec = clone(c2); rec.charge = Math.round(cur * 1000) / 1000; save(rec); }
          }, persist ? 250 : 120);
        };
        root.addEventListener('input', (ev) => { if (ev.target.matches('[data-ibr]')) { cur = +ev.target.value; upd(false); } });
        root.addEventListener('change', (ev) => { if (ev.target.matches('[data-ibr]')) { cur = +ev.target.value; upd(true); } });
        root.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-ibstep]');
          if (!b) return;
          const c = G(id);
          if (!c) return;
          const rg = ibRange(c);
          cur = Math.min(rg.hi, Math.max(rg.lo, Math.round((cur + rg.step * +b.dataset.ibstep) / rg.step) * rg.step));
          const r = root.querySelector('[data-ibr]');
          if (r) r.value = cur.toFixed(3);
          upd(true);
        });
      }
    });
  }

  /* ---------- Ladeleiter ---------- */
  function ibLadderForm(id) {
    const c = G(id);
    if (!c) return;
    const s = c.src || {}, k = ibCal(c), pw = ibPw(c);
    const prev = (o) => {
      const n = Math.max(2, Math.min(15, +o.n || 0)), a = +o.start, b = +o.max;
      if (!(a > 0 && b > a)) return [];
      const st = (b - a) / (n - 1);
      return Array.from({ length: n }, (_, i) => Math.round((a + st * i) * 100) / 100);
    };
    openForm({
      title: 'Ladeleiter',
      saveLabel: 'Anlegen',
      intro: '<div class="sheet-title"><h3>' + esc(k.name + ' · ' + nd(c.gr, 1) + ' gr ' + ibBName(c)) + '</h3><p>' + esc((pw ? ibPwLabel(pw) : '') + ' · Patronenlänge ' + nd(c.col, 2) + ' mm') + '</p></div>',
      sections: [
        { h: 'Aus deiner Ladetabelle', fields: [{ k: 'txt', l: 'Quelle', req: 1, ph: 'Hersteller, Ausgabe, Seite' }, { k: 'start', l: 'Startladung', type: 'num', req: 1, min: 0.1, unit: 'gr' }, { k: 'max', l: 'Maximalladung', type: 'num', req: 1, min: 0.1, unit: 'gr' }], foot: 'Die Leiter reicht von der Start- bis zur Maximalladung, nie darüber.' },
        { h: 'Leiter', fields: [{ k: 'n', l: 'Anzahl Stufen', type: 'int', req: 1, min: 2 }, { k: 'per', l: 'Patronen je Stufe', type: 'int', min: 1, unit: 'Stk' }], foot: 'Jede Stufe wird als Test-Ladung mit Quelle im Ladebuch angelegt.' }
      ],
      tail: '<div class="fgroup-h">Vorschau</div><div class="group" data-ibprev></div>',
      values: { txt: s.txt, start: s.start, max: s.max, n: +s.start > 0 && +s.max > +s.start ? Math.max(3, Math.min(8, Math.round((+s.max - +s.start) / (k.pistol ? 0.1 : 0.5)) + 1)) : 5, per: k.pistol ? 10 : 5 },
      mount(root) {
        const draw = () => {
          const o = collectFields(root, []).out, list = prev(o), el = root.querySelector('[data-ibprev]');
          if (!el) return;
          el.innerHTML = list.length ? list.map((gr, i) => { const r = ibRun(c, gr); return '<div class="kv"><span>' + (i + 1) + '. ' + nd(gr, 2) + ' gr</span><b>' + (r.err ? '–' : n0(r.v0) + ' m/s · ' + n0(ibBar(r)) + ' bar') + '</b></div>'; }).join('') : '<div class="kv"><span>Start- und Maximalladung eintragen</span><b>–</b></div>';
        };
        root.addEventListener('input', () => setTimeout(draw, 0));
        draw();
      },
      onSave(o) {
        if (!(o.max > o.start)) { toast('Die Maximalladung muss größer als die Startladung sein'); return false; }
        if (o.max > o.start * 1.6) { toast('Start- und Maximalladung liegen ungewöhnlich weit auseinander. Bitte die Ladetabelle prüfen'); return false; }
        const list = prev(o);
        if (list.length < 2) { toast('Bitte einen gültigen Bereich angeben'); return false; }
        const recs = list.map((gr, i) => {
          const r = ibRun(c, gr);
          return { t: 'load', id: nid(), cal: k.name, bullet: ibBName(c) || nd(c.gr, 1) + ' gr', gr: +c.gr, powder: pw ? ibPwLabel(pw) : '', charge: gr, oal: +c.col, src: o.txt + ' · Leiter Stufe ' + (i + 1) + '/' + list.length, status: 'Test', batches: [], ibc: c.id, step: i,
            notes: 'Ladeleiter ' + (i + 1) + '/' + list.length + (o.per ? ', ' + o.per + ' Patronen' : '') + '. Rechnung: ' + (r.err ? '–' : n0(r.v0) + ' m/s, ' + n0(ibBar(r)) + ' bar') + ' (Modell, keine Ladeangabe).' };
        });
        const rec = clone(c);
        rec.src = Object.assign({}, rec.src || {}, { txt: o.txt, start: o.start, max: o.max });
        rec.ladder = { lids: recs.map((x) => x.id), at: today(), per: o.per || null };
        return save.apply(null, recs.concat([rec])).then(() => toast(plural(list.length, 'Stufe', 'Stufen') + ' im Ladebuch angelegt'));
      }
    });
  }
  function ibOwnFit(id) {
    const c = G(id);
    if (!c) return;
    toast('Rechne …');
    setTimeout(() => {
      const f = ibFitOwn(c);
      if (!f) { info('Zu wenig Messungen', 'Für den Abgleich braucht es mindestens zwei Ladungen mit Chrono-Messung oder eine Reihe mit mindestens 5 Schuss.'); return; }
      const rec = clone(c);
      rec.own = f; rec.useOwn = true; rec.u = nid();
      save(rec).then(() => toast('An deinen Messungen abgeglichen'));
    }, 30);
  }
  function ibToggleOwn(id) {
    const c = G(id);
    if (!c || !c.own) return;
    const rec = clone(c);
    rec.useOwn = !c.useOwn; rec.u = nid();
    save(rec);
  }

  /* ================= Pulverkatalog ================= */
  /* Daten: src/22p-ibpw.js (erzeugt von data/build_powders.py). Alles hier ist nur Anzeige, Rechnen macht 72-ibcalc.js. */
  const PW_ASOF = 'Dezember 2026';
  const PW_ORDER = ['Reload Swiss', 'Vihtavuori', 'Hodgdon', 'IMR', 'Winchester', 'Accurate', 'Ramshot', 'Alliant', 'Norma', 'Lovex', 'Vectan', 'RWS', 'Somchem'];
  const PW_BRAND_NOTE = {
    'Reload Swiss': 'Nitrochemie Wimmis, Schweiz', Vihtavuori: 'Vihtavuori, Finnland', Hodgdon: 'Hodgdon Powder Company, USA', IMR: 'IMR Powder, USA (Hodgdon)', Winchester: 'Winchester Pulver, USA (Hodgdon)',
    Accurate: 'Accurate, USA (Western Powders)', Ramshot: 'Ramshot, USA (Western Powders)', Alliant: 'Alliant Powder, USA', Norma: 'Norma, Schweden', Lovex: 'Lovex, Explosia, Tschechien', Vectan: 'Vectan, Eurenco, Frankreich',
    RWS: 'RWS Rottweil, Deutschland', Somchem: 'Somchem, Rheinmetall Denel, Südafrika'
  };
  const pwName = (p) => (p.brand === 'IMR' || (p.brand === 'Reload Swiss' && /^RS/.test(p.name)) ? p.name : p.brand + ' ' + p.name);
  /* Abbrandbereich nur aus dem Rang abgeleitet (Skala 1 schnell bis 268 langsam), keine Herstellerangabe. */
  function pwBand(p) {
    const r = p.rank;
    return p.shot ? 'Flintenpulver' : r < 30 ? 'sehr schnell' : r < 75 ? 'schnell' : r < 112 ? 'mittelschnell' : r < 150 ? 'mittel' : r < 200 ? 'mittellangsam' : r < 235 ? 'langsam' : 'sehr langsam';
  }
  /* Vihtavuori fertigt laut Hersteller alle Wiederladepulver als einfach gelochte Röhrchen; der Typ im Rechner bleibt davon unberührt. */
  const pwTypeL = (p) => (p.brand === 'Vihtavuori' ? 'Röhrchen, einfach gelocht' : (IB_PW_TYPE[p.typ] || IB_PW_TYPE.E)[0]);
  const pwBulkNote = (p) => (p.bulk ? nd(p.bulk, 0) + ' g/l' : '');
  /* Die drei Pulver mit dem nächsten Abbrandrang je Seite, nur von anderen Herstellern. Kein Ersatz für Ladedaten. */
  function pwNeighbors(p) {
    const all = IB_PW.filter((x) => x.brand !== p.brand && !x.shot === !p.shot).sort((a, b) => a.rank - b.rank);
    const lo = all.filter((x) => x.rank <= p.rank).slice(-3), hi = all.filter((x) => x.rank > p.rank).slice(0, 3);
    return lo.concat(hi);
  }
  function pwFilter(st, skip) {
    const q = ibNorm(st.q);
    return IB_PW.filter((p) => {
      if (skip !== 'b' && st.b && p.brand !== st.b) return false;
      if (st.s === 'F' ? !p.shot : st.s === 'S' ? p.rank >= 112 || p.shot : st.s === 'L' ? p.rank < 112 || p.shot : false) return false;
      if (q && ibNorm(p.brand + p.name + pwName(p) + pwTypeL(p)).indexOf(q) < 0) return false;
      return true;
    }).sort((a, b) => a.rank - b.rank);
  }
  function pwRefCount(p) { return IB_REF.filter((r) => r[1] === p.id).length; }
  function pwHTML(p, ctx) {
    const n = pwRefCount(p), cf = p.brand === 'Reload Swiss' && n;
    let h = '<div class="sheet-title"><h3>' + esc(pwName(p)) + '</h3><p>' + esc([p.brand, pwTypeL(p), pwBand(p)].join(' · ')) + '</p></div>';
    const tile = (txt, lab) => '<div class="tile"><b' + (txt.length > 6 ? ' class="sm"' : '') + '>' + esc(txt) + '</b><span>' + lab + '</span></div>';
    h += '<div class="tiles t2">' + tile(p.r26 ? p.r26 + ' / 177' : (p.est ? '≈ ' : '') + nd(p.rank, 0) + (p.est ? '' : ' / 268'), p.r26 ? 'Platz in der Abbrandtabelle (1 schnell)' : p.est ? 'Abbrandrang, geschätzt' : 'Abbrandrang (1 schnell)') + tile(pwBulkNote(p) || 'k. A.', p.bkKnown ? 'Schüttdichte (Datenblatt)' : 'Schüttdichte (Richtwert)') + '</div>';
    if (ctx && ctx.use) h += '<div class="btns one"><button type="button" class="btn" data-pwuse>' + I.check + ' Übernehmen</button></div>';
    else h += '<div class="btns one"><button type="button" class="btn" data-pwcalc>' + I.gauge + ' Im Rechner verwenden</button></div>';
    const kv = (l, v) => '<div class="kv"><span>' + l + '</span><b>' + esc(v) + '</b></div>';
    h += sec('Daten') + '<div class="group">' + [
      kv('Hersteller', PW_BRAND_NOTE[p.brand] || p.brand), kv('Bauart', pwTypeL(p)), kv('Abbrand', pwBand(p)),
      kv('Explosionswärme', (p.known ? nd(p.q / 1000, 2) + ' MJ/kg (Datenblatt)' : '≈ ' + nd(p.q / 1000, 2) + ' MJ/kg (Richtwert der Bauart)')),
      kv('Ladedaten im Tool', ibLdCount(p.id) ? ibLdCount(p.id) + ' Geschosse' : 'keine'),
      kv('Rechner', cf ? 'druckgemessene Herstellerdaten' : ibLdCount(p.id) ? 'Abgleich über die Ladedaten (v0)' : 'Schätzung ohne Herstellerdaten')
    ].join('') + '</div>';
    const hints = [];
    if (p.shot) hints.push('Flintenpulver. Für Patronen mit Geschoss gibt es dafür meist keine Ladedaten, der Rechner bietet es deshalb nicht an.');
    if (p.old) hints.push('Steht nicht (mehr) in der aktuellen Abbrandtabelle des Herstellers oder läuft aus. Vorhandene Dosen sind weiter nutzbar, Ladedaten bitte aus der passenden Ausgabe nehmen.');
    if (p.est) hints.push('Der Abbrandrang ist geschätzt, aus der herstellerübergreifenden Abbrandtabelle von Reload Swiss und Vihtavuori und den Angaben des Herstellers. Er steht nicht in der Hodgdon-Tabelle 2026.');
    else if (p.interp) hints.push('Der Rang folgt der Reihenfolge der Hodgdon-Abbrandtabelle 2026 und wurde auf die Skala des Rechners umgelegt.');
    else hints.push('Der Rang stammt aus der Burn-Rate-Chart 2025 (loaddata.com, 268 Plätze).');
    h += ibLdPwHTML(p);
    if (hints.length) h += sec('Hinweise') + '<div class="card" style="font-size:15px">' + hints.map((x, i) => '<p style="margin:0' + (i < hints.length - 1 ? ' 0 8px' : '') + '">' + esc(x) + '</p>').join('') + '</div>';
    h += sec('Ähnlicher Abbrand') + '<div class="group">' + pwNeighbors(p).map((x) => '<button type="button" class="row" data-pwn="' + esc(x.id) + '"><div class="main"><div class="t">' + esc(pwName(x)) + '</div><div class="s">' + esc(pwTypeL(x) + ' · ' + pwBand(x)) + '</div></div>' + I.chev + '</button>').join('') + '</div>';
    h += note('Nur zum Einordnen. Der Abbrand zweier Pulver ist nie gleich, Ladedaten dürfen nie von einem Pulver auf ein anderes übertragen werden. Geladen wird nach den Daten des Pulverherstellers für genau dieses Pulver.');
    return h;
  }
  function pwSheet(p, ctx) {
    if (!p) return;
    ctx = ctx || {};
    openSheet({
      title: 'Pulver', small: false,
      render: () => pwHTML(p, ctx),
      mount: (root, e) => {
        root.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-pwuse]')) { closeSheet(e); if (ctx.parent) closeSheet(ctx.parent); ctx.use(p); return; }
          if (ev.target.closest('[data-pwcalc]')) { closeSheet(e); if (ctx.parent) closeSheet(ctx.parent); calcForm(null, { pw: p.id }); return; }
          const nb = ev.target.closest('[data-pwn]');
          if (nb) pwSheet(IB_PW_BY[nb.dataset.pwn], ctx);
        });
      }
    });
  }
  /* o.use(p) übernimmt ein Pulver (Auswahlmodus), sonst reiner Katalog. */
  function pwCatalog(o) {
    o = o || {};
    const st = { b: '', q: '', s: 'A' };
    openSheet({
      title: o.use ? 'Pulver wählen' : 'Pulverkatalog', small: false,
      render: () => '<div class="seg fit" role="tablist">' + [['A', 'Alle'], ['S', 'Schnell'], ['L', 'Langsam'], ['F', 'Flinte']].map((x) => '<button type="button" role="tab" aria-selected="' + (st.s === x[0]) + '" data-ps="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
        '<div class="search" style="margin-top:10px"><span>' + I.search + '</span><input type="search" data-q placeholder="Pulver oder Hersteller" aria-label="Pulver suchen" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
        '<div class="hscroll" data-fbbox style="margin-top:6px"></div><p class="fgroup-f" data-cnt></p><div class="group" data-list></div>' +
        note('Stand ' + PW_ASOF + '. Reihenfolge nach Abbrand, schnell zuerst. „Schnell“ steht für Kurzwaffenpulver, „Langsam“ für Büchsenpulver. Das ordnet die App nach dem Abbrandrang zu, es ist keine Herstellerangabe. Quellen: Abbrandtabelle von Hodgdon 2026, Reload Swiss, Vihtavuori, Explosia, Eurenco und Somchem.'),
      mount: (root, e) => {
        const q = root.querySelector('[data-q]'), cnt = root.querySelector('[data-cnt]'), box = root.querySelector('[data-list]'), fb = root.querySelector('[data-fbbox]');
        const chip = (v, label, n) => '<button type="button" class="fchip" aria-pressed="' + (st.b === v) + '" data-pb="' + esc(v) + '">' + esc(label) + '<small>' + n + '</small></button>';
        const draw = () => {
          const base = pwFilter(st, 'b');
          if (st.b && !base.some((x) => x.brand === st.b)) st.b = '';
          const hits = pwFilter(st);
          const sl = fb.scrollLeft;
          fb.innerHTML = chip('', 'Alle Hersteller', base.length) + PW_ORDER.filter((b) => base.some((x) => x.brand === b)).map((b) => chip(b, b, base.filter((x) => x.brand === b).length)).join('');
          fb.scrollLeft = sl;
          cnt.textContent = plural(hits.length, 'Pulver', 'Pulver');
          box.innerHTML = hits.map((x) => '<button type="button" class="row" data-pi="' + esc(x.id) + '"><div class="main"><div class="t">' + esc(pwName(x)) + '</div><div class="s">' + esc([pwTypeL(x), pwBand(x), x.old ? 'läuft aus' : ''].filter(Boolean).join(' · ')) + '</div></div>' + I.chev + '</button>').join('') ||
            '<div class="row"><div class="main c-sec">Nichts gefunden.</div></div>';
        };
        q.addEventListener('input', () => { st.q = q.value; draw(); });
        root.addEventListener('click', (ev) => {
          const s = ev.target.closest('[data-ps]');
          if (s) { st.s = s.dataset.ps; $$('.seg [data-ps]', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ps === st.s))); draw(); return; }
          const b = ev.target.closest('[data-pb]');
          if (b) { st.b = st.b === b.dataset.pb ? '' : b.dataset.pb; draw(); return; }
          const r = ev.target.closest('[data-pi]');
          if (r) pwSheet(IB_PW_BY[r.dataset.pi], { use: o.use, parent: e });
        });
        draw();
      }
    });
  }

  /* ================= Ladedaten im Tool: Auswahl nach Geschoss ================= */
  /* Reload Swiss (24-ibref.js) und weitere Herstellerdaten (24b-ibld.js) in einer Liste. Nur Anzeige und Übernahme
     gedruckter Herstellerwerte, nichts wird umgerechnet außer Gramm in grain. */
  function ibLdTyp(s) {
    const t = String(s || '');
    if (/subson/i.test(t)) return 'sub';
    if (/\(L\)|LRN|coat|beschicht|blei/i.test(t)) return 'lead';
    if (/TAC-XP|Penetrator|Brass Solid|TTSX|TSX|monolith|Vollkupfer|E-Tip|Hexagon/i.test(t)) return 'mono';
    if (/verkupfert|plated|FCP|HPCB|Heavy Plate|HB RN|Hybrid|\bHS\b/i.test(t)) return 'plated';
    if (/HPBT|ELD|Match|SMK|Scenar|Hybrid Target|BTHP|OTM/i.test(t)) return 'match';
    if (/JHP|XTP|HAP|\bHP\b|Hollow/i.test(t)) return 'hp';
    if (/RNFP|\bFP\b|\bTC\b|FMJ-?FP/i.test(t)) return 'tc';
    if (/\bSP\b|Teilmantel|Soft|Interlock|Oryx|Partition|Accubond|Classic|Evolution/i.test(t)) return 'hunt';
    return 'fmj';
  }
  const IB_LD = (() => {
    const out = [];
    IB_REF.forEach((r) => {
      const sp = String(r[3]).split(' ');
      out.push({ cal: r[0], pw: r[1], gr: r[2], maker: sp[0], type: sp.slice(1).join(' '), name: r[3], mono: !!r[4], start: r[5], vS: r[6], max: r[8], vM: r[9], pM: r[10], barrel: r[11], col: r[12], src: IB_REF_SRC + ', Lauf ' + r[11] + ' mm', comp: false, sg: 0, mg: 0 });
    });
    IB_LD_RAW.forEach((r) => out.push({ cal: r[0], pw: r[1], gr: r[2], maker: r[3], type: r[4], name: r[3] + ' ' + r[4], mono: false, start: r[5], vS: r[6], max: r[7], vM: r[8], pM: r[9], col: r[10], barrel: r[11], src: IB_LD_SRC[r[12]], comp: !!r[13], sg: r[14], mg: r[15] }));
    out.forEach((x) => { x.typ = x.mono ? 'mono' : ibLdTyp(x.name); });
    return out;
  })();
  const ibLdFor = (cal, pw) => IB_LD.filter((x) => x.cal === cal && x.pw === pw);
  const ibLdCount = (pw) => IB_LD.filter((x) => x.pw === pw).length;
  const ibLdTypL = (t) => (IB_BTYP.find((x) => x[0] === t) || [, , , t])[3];
  const ibLdSrcShort = (x) => (/^Explosia/.test(x.src) ? 'Lovex 2020' : /^Vihtavuori/.test(x.src) ? 'Vihtavuori 2025' : 'Reload Swiss 2025') + ', Lauf ' + x.barrel + ' mm';
  const ibLdCharge = (gr, g) => nd(gr, g ? 2 : 1) + ' gr' + (g ? ' (' + nd(g, 3) + ' g)' : '');
  const ibLdSrcTxt = (x) => x.src + ': ' + nd(x.gr, 0) + ' gr ' + x.name + ', Start ' + ibLdCharge(x.start, x.sg) + ', Max ' + ibLdCharge(x.max, x.mg) + (x.comp ? ' (gepresst)' : '') + ', OAL ' + nd(x.col, 2) + ' mm';
  /* Freigegebene eigene Ladungen mit Chrono-Mittelwert. */
  function ibOwnLoads(cal, pw) {
    return live('load').filter((l) => l.status === 'Freigegeben' && +l.charge > 0 && ibCalFor(l.cal) && ibCalFor(l.cal).key === cal && ibPwFor(l.powder) && ibPwFor(l.powder).id === pw).map((l) => {
      const vs = [];
      live('chr').filter((c) => c.lid === l.id).forEach((c) => (Array.isArray(c.v) ? c.v : []).forEach((v) => { if (+v > 0) vs.push(c.unit === 'fps' ? v * 0.3048 : +v); }));
      return { l, n: vs.length, mean: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : 0 };
    });
  }
  /* Auswahlliste in einem Formular. o: { cal(), pw(), gr(), pick(row), own(l) } */
  function ibLdPicker(host, o) {
    const st = { t: '', all: false, key: '' };
    let rows = [];
    const draw = () => {
      const cal = o.cal(), pw = IB_PW_BY[o.pw()] ? o.pw() : (ibPwFor(o.pw()) || {}).id, gr = o.gr();
      if (!cal || !pw) { host.innerHTML = ''; return; }
      const k = IB_CAL_BY[cal], p = IB_PW_BY[pw];
      const key = cal + '|' + pw;
      if (key !== st.key) { st.key = key; st.t = ''; st.all = false; }
      const own = o.own ? ibOwnLoads(cal, pw) : [];
      const all = ibLdFor(cal, pw);
      let h = '';
      if (own.length) {
        h += '<div class="ld-h">Deine Ladedaten (freigegeben)</div><div class="group">' + own.map((x, i) => '<button type="button" class="row" data-ldown="' + i + '"><div class="main"><div class="t">' + esc(nd(x.l.gr, 0) + ' gr ' + (x.l.bullet || '')) + '</div><div class="s">' + esc(nd(x.l.charge, 2) + ' gr · OAL ' + (x.l.oal ? nd(x.l.oal, 2) + ' mm' : '?') + (x.n ? ' · gemessen ' + n0(x.mean) + ' m/s (' + x.n + ' Schuss)' : ' · ohne Chrono')) + '</div></div><span class="chip ok">eigene</span></button>').join('') + '</div>';
      }
      if (!all.length) {
        h += '<p class="c-sec small-note">Für ' + esc(ibPwLabel(p)) + ' in ' + esc(k.name) + ' liegen im Tool keine Herstellerdaten. Start- und Maximalladung aus der Ladetabelle des Pulverherstellers eintragen.</p>';
        host.innerHTML = h; rows = []; st.own = own; return;
      }
      const types = Array.from(new Set(all.map((x) => x.typ)));
      if (st.t && types.indexOf(st.t) < 0) st.t = '';
      let list = all.filter((x) => !st.t || x.typ === st.t);
      list = list.slice().sort((a, b) => (gr > 0 ? Math.abs(a.gr - gr) - Math.abs(b.gr - gr) : 0) || a.gr - b.gr || a.name.localeCompare(b.name));
      const near = gr > 0 ? list.filter((x) => Math.abs(x.gr - gr) / gr <= 0.05).length : 0;
      const max = st.all ? list.length : Math.max(6, near);
      rows = list.slice(0, max);
      h += '<div class="ld-h">Ladedaten im Tool · ' + all.length + ' Geschosse</div>';
      if (types.length > 1) h += '<div class="hscroll ld-chips">' + [['', 'Alle']].concat(types.map((t) => [t, ibLdTypL(t)])).map((x) => '<button type="button" class="fchip" aria-pressed="' + (st.t === x[0]) + '" data-ldt="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
      if (gr > 0 && !near) h += '<p class="c-sec small-note">Kein Geschoss mit ' + esc(nd(gr, 0)) + ' gr (±5 %). Tippst du eine Zeile an, wird auch ihr Gewicht übernommen.</p>';
      h += '<div class="group">' + rows.map((x, i) => '<button type="button" class="row" data-ldi="' + i + '"><div class="main"><div class="t">' + esc(nd(x.gr, 0) + ' gr ' + x.name) + '</div><div class="s wrap-t">' + esc('Start ' + ibLdCharge(x.start, x.sg) + ' · Max ' + ibLdCharge(x.max, x.mg) + (x.comp ? ' gepresst' : '')) + '</div><div class="s wrap-t">' + esc('OAL ' + nd(x.col, 2) + ' mm · ' + ibLdSrcShort(x) + ' · ' + ibLdTypL(x.typ)) + '</div></div>' + I.chev + '</button>').join('') + '</div>';
      if (list.length > rows.length) h += '<button type="button" class="btn sm tint ld-more" data-ldall>Alle ' + list.length + ' zeigen</button>';
      h += '<p class="c-sec small-note">Antippen übernimmt Geschoss, Gewicht, Startladung, Patronenlänge und Quelle. Mit der Startladung beginnen, die Maximalladung nie überschreiten. Die Patronenlänge der Quelle mit deinem Geschoss und Patronenlager prüfen.</p>';
      host.innerHTML = h; st.own = own;
    };
    host.addEventListener('click', (ev) => {
      const t = ev.target.closest('[data-ldt]');
      if (t) { st.t = t.dataset.ldt; draw(); return; }
      if (ev.target.closest('[data-ldall]')) { st.all = true; draw(); return; }
      const r = ev.target.closest('[data-ldi]');
      if (r && rows[+r.dataset.ldi]) { o.pick(rows[+r.dataset.ldi]); draw(); return; }
      const w = ev.target.closest('[data-ldown]');
      if (w && st.own && st.own[+w.dataset.ldown] && o.own) { o.own(st.own[+w.dataset.ldown].l); draw(); }
    });
    draw();
    return draw;
  }
  /* Für das Pulver-Datenblatt: alle Zeilen je Kaliber. */
  function ibLdPwHTML(p) {
    const rows = IB_LD.filter((x) => x.pw === p.id);
    if (!rows.length) return '';
    const cals = Array.from(new Set(rows.map((x) => x.cal)));
    return sec('Ladedaten im Tool', '<span class="meta">' + rows.length + '</span>') + cals.map((cal) => {
      const rs = rows.filter((x) => x.cal === cal).sort((a, b) => a.gr - b.gr || a.name.localeCompare(b.name));
      return '<details class="ld-cal"><summary>' + esc(IB_CAL_BY[cal].name) + '<small>' + rs.length + ' Geschosse</small></summary><div class="group">' + rs.map((x) => '<div class="row"><div class="main"><div class="t">' + esc(nd(x.gr, 0) + ' gr ' + x.name) + '</div><div class="s wrap-t">' + esc('Start ' + ibLdCharge(x.start, x.sg) + ' · Max ' + ibLdCharge(x.max, x.mg) + (x.comp ? ' gepresst' : '') + ' · OAL ' + nd(x.col, 2) + ' mm · ' + ibLdSrcShort(x)) + '</div></div></div>').join('') + '</div></details>';
    }).join('') + note('Quelle: ' + Array.from(new Set(rows.map((x) => x.src))).join('; ') + '. Werte wie gedruckt. Lovex druckt Gramm, die grain-Werte sind daraus umgerechnet.');
  }

  /* ================= Auswertung & Prognose ================= */
  function rangeFrom(r) { return r === '365' ? addDays(today(), -364) : r === 'all' ? '' : addDays(today(), -89); }
  function sessionsIn(from) { return live('ses').filter((s) => validDate(s.date) && s.date <= today() && (!from || s.date >= from)); }
  function forecastItems() {
    const out = [];
    live('gun').forEach((g) => {
      partsOf(g).forEach((p) => { const d = partDue(g, p); if (d) out.push({ date: d, title: p.name, sub: g.name, act: 'showGun:' + g.id, icon: isCare(p) ? I.sparkle : I.swap }); });
      gunKits(g.id).forEach((k) => {
        const b = batState(k); if (b) out.push({ date: b.v >= 1 ? today() : b.due, title: 'Batterie ' + k.name, sub: g.name + (k.bat ? ' · ' + k.bat : ''), act: 'showKit:' + k.id, icon: I.battery });
        const m = magState(k); if (m) { const pace = paceOfGun(g.id); if (m.v >= 1) out.push({ date: today(), title: 'Federn ' + k.name, sub: g.name, act: 'showKit:' + k.id, icon: I.mag }); else if (pace > 0) out.push({ date: addDays(today(), Math.ceil((+k.every - m.since) / pace)), title: 'Federn ' + k.name, sub: g.name + ' · geschätzt', act: 'showKit:' + k.id, icon: I.mag }); }
      });
    });
    return out.filter((x) => daysSince(x.date) >= -730).sort((a, b) => a.date.localeCompare(b.date));
  }
  /* Kosten pro Schuss mit drei Nachkommastellen unter 1 €. */
  const eurS = (x) => (x < 1 ? x.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + '\u00a0€' : eur(x));
  function reloadSavings(ss) {
    const by = new Map();
    ss.forEach((s) => sesGuns(s).forEach((x) => {
      const a = G(x.aid);
      if (!a || a.kind !== 'Wiederladung' || !(+x.rounds > 0) || !a.cal) return;
      const uc = unitCost(a);
      if (uc == null) return;
      const e = by.get(a.cal) || { cal: a.cal, n: 0, c: 0 };
      e.n += +x.rounds; e.c += uc * x.rounds; by.set(a.cal, e);
    }));
    const out = [];
    by.forEach((e) => {
      const fab = live('ammo').filter((a) => a.kind !== 'Wiederladung' && a.cal === e.cal);
      let q = 0, p = 0;
      fab.forEach((a) => buysOf(a).forEach((b) => { if (!b.corr && !b.bid && +b.qty > 0 && +b.price > 0) { q += +b.qty; p += +b.price; } }));
      if (!q) return;
      const fp = p / q, wl = e.c / e.n;
      out.push({ cal: e.cal, n: e.n, wl, fab: fp, save: (fp - wl) * e.n });
    });
    return out.sort((a, b) => b.n - a.n);
  }
  function analytics() {
    openSheet({
      title: 'Auswertung', live: true,
      render: () => {
        const r = UI.anaRange || '90';
        const from = rangeFrom(r);
        const ss = sessionsIn(from);
        const rounds = sum(ss, sesRounds);
        const firstDate = from || (ss.length ? ss.map((s) => s.date).sort()[0] : today());
        const spanDays = Math.max(1, daysSince(firstDate) + 1);
        const perWeek = (rounds / spanDays) * 7;
        let cost = 0, costAny = false;
        ss.forEach((s) => { const c = sesCost(s); if (c != null) { cost += c; costAny = true; } });
        let h = '<div class="hscroll" style="margin-top:4px">' + [['90', '90 Tage'], ['365', '12 Monate'], ['all', 'Gesamt']].map((x) => '<button type="button" class="fchip" aria-pressed="' + (r === x[0]) + '" data-act="anaRange:' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
        h += '<div class="tiles t4" style="margin-top:14px"><div class="tile"><b>' + n0(rounds) + '</b><span>Schuss</span></div><div class="tile"><b>' + n0(ss.length) + '</b><span>Termine</span></div><div class="tile"><b>' + n0(perWeek) + '</b><span>Ø Schuss pro Woche</span></div><div class="tile"><b>' + (costAny ? eur0(cost) : '–') + '</b><span>Munitionskosten</span></div></div>';
        if (!ss.length) return h + '<div style="margin-top:16px">' + emptyHTML(I.chart, 'Noch keine Daten', 'Sobald du Termine einträgst, siehst du hier Verlauf, Verteilung, Kosten und Prognosen.', '') + '</div>';
        // Zeitverlauf
        const buckets = [];
        if (r === '90') {
          const t = pd(today());
          const monday = new Date(t); monday.setDate(t.getDate() - ((t.getDay() + 6) % 7));
          for (let i = 12; i >= 0; i--) { const s0 = new Date(monday); s0.setDate(monday.getDate() - i * 7); const e0 = new Date(s0); e0.setDate(s0.getDate() + 6); buckets.push({ a: isoDate(s0), b: isoDate(e0), l: s0.getDate() + '.' + (s0.getMonth() + 1) + '.' }); }
        } else if (r === '365') {
          const n = new Date();
          for (let i = 11; i >= 0; i--) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1); const e0 = new Date(d.getFullYear(), d.getMonth() + 1, 0); buckets.push({ a: isoDate(d), b: isoDate(e0), l: MON[d.getMonth()] }); }
        } else {
          const y0 = +firstDate.slice(0, 4), y1 = new Date().getFullYear();
          for (let y = Math.max(y0, y1 - 9); y <= y1; y++) buckets.push({ a: y + '-01-01', b: y + '-12-31', l: String(y) });
        }
        buckets.forEach((b) => { b.r = sum(ss.filter((s) => s.date >= b.a && s.date <= b.b), sesRounds); });
        const mx = Math.max.apply(null, [1].concat(buckets.map((b) => b.r)));
        h += sec(r === '90' ? 'Schuss pro Woche' : r === '365' ? 'Schuss pro Monat' : 'Schuss pro Jahr') + '<div class="card"><div class="chart static" style="grid-template-columns:repeat(' + buckets.length + ',minmax(0,1fr))">' + buckets.map((b, bi) => '<div class="cb"><span class="cv">' + (b.r ? (b.r >= 1000 ? nd(b.r / 1000, 1) + 'k' : b.r) : '') + '</span><span class="col"><i class="' + (b.r ? 'has' : '') + '" style="height:' + (b.r ? Math.max(5, Math.round((b.r / mx) * 100)) : 3) + '%"></i></span><span class="cl">' + (buckets.length > 8 && (buckets.length - 1 - bi) % 2 ? '' : esc(b.l)) + '</span></div>').join('') + '</div></div>';
        // Je Waffe
        const pg = new Map(), pc = new Map();
        ss.forEach((s) => sesGuns(s).forEach((x) => {
          const g = G(x.gid);
          const key = g ? g.id : '';
          const e = pg.get(key) || { name: g ? g.name : 'Ohne Waffe', r: 0, mal: 0, mr: 0 };
          e.r += +x.rounds || 0; e.mal += malCount(x); if (x.mal) e.mr += +x.rounds || 0; pg.set(key, e);
          const a = G(x.aid);
          const cal = (a && a.cal) || (g && g.cal) || 'Ohne Kaliber';
          pc.set(cal, (pc.get(cal) || 0) + (+x.rounds || 0));
        }));
        const gl = Array.from(pg.values()).sort((a, b) => b.r - a.r);
        const gmax = Math.max.apply(null, [1].concat(gl.map((x) => x.r)));
        h += sec('Je Waffe') + '<div class="card hbars">' + gl.map((x) => '<div class="hb"><div class="hb-t"><span>' + esc(x.name) + '</span><b>' + n0(x.r) + '</b></div>' + progHTML(x.r / gmax, 'acc') + (x.mr ? '<div class="hb-s">' + (x.mal ? plural(x.mal, 'Störung', 'Störungen') + ' · ' + nfx((x.mal / x.mr) * 1000, 1) + ' pro 1.000 Schuss' : 'keine Störungen') + '</div>' : '') + '</div>').join('') + '</div>';
        const cl = Array.from(pc.entries()).sort((a, b) => b[1] - a[1]);
        const cmax = Math.max.apply(null, [1].concat(cl.map((x) => x[1])));
        if (cl.length > 1) h += sec('Je Kaliber') + '<div class="card hbars">' + cl.map((x) => '<div class="hb"><div class="hb-t"><span>' + esc(x[0]) + '</span><b>' + n0(x[1]) + '</b></div>' + progHTML(x[1] / cmax, 'acc') + '</div>').join('') + '</div>';
        // Kosten pro Monat
        if (costAny) {
          const n = new Date();
          const cm = [];
          for (let i = (r === '90' ? 2 : 11); i >= 0; i--) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1); const k = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-'; let c = 0; live('ses').forEach((s) => { if (String(s.date || '').startsWith(k)) { const x = sesCost(s); if (x != null) c += x; } }); cm.push({ l: MON[d.getMonth()] + (d.getFullYear() !== n.getFullYear() ? ' ' + String(d.getFullYear()).slice(2) : ''), c }); }
          const cmx = Math.max.apply(null, [1].concat(cm.map((x) => x.c)));
          h += sec('Verbrauch pro Monat', '<button type="button" class="link" data-act="expenses">Ausgaben</button>') + '<div class="card hbars">' + cm.map((x) => '<div class="hb"><div class="hb-t"><span>' + x.l + '</span><b>' + eur0(x.c) + '</b></div>' + progHTML(x.c / cmx, 'acc') + '</div>').join('') + '</div>' + note('Berechnet mit dem heutigen Durchschnittspreis je Sorte.');
        }
        // Wiederladen gegen Fabrikmunition, je Kaliber im gewählten Zeitraum
        const sv2 = reloadSavings(ss);
        if (sv2.length && RL()) h += sec('Wiederladen gegen Fabrik') + '<div class="group">' + sv2.map((x) => '<div class="row"><span class="ico acc">' + I.bullet + '</span><div class="main"><div class="t">' + esc(x.cal) + '</div><div class="s wrap-t">' + esc(eurS(x.wl) + ' statt ' + eurS(x.fab) + ' pro Schuss · ' + n0(x.n) + ' Schuss selbst geladen') + '</div></div><div class="end"><div class="v' + (x.save < 0 ? ' c-bad' : '') + '">' + eur0(Math.abs(x.save)) + '</div><div class="vs">' + (x.save >= 0 ? 'gespart' : 'Mehrkosten') + '</div></div></div>').join('') + '</div>' + note('Material laut deinen Chargen gegen den Durchschnittspreis deiner gekauften Fabrikmunition im selben Kaliber. Ohne Presse, Zubehör und Zeit.');
        // Prognose
        const fc = forecastItems().slice(0, 10);
        if (fc.length) h += sec('Als Nächstes fällig') + '<div class="group">' + fc.map((x) => { const d = daysSince(x.date); const when = d >= 0 ? 'fällig' : 'in ' + plural(-d, 'Tag', 'Tagen'); return '<button type="button" class="row" data-act="' + esc(x.act) + '"><span class="ico ' + (d >= 0 ? 'bad' : -d <= 30 ? 'warn' : '') + '">' + x.icon + '</span><div class="main"><div class="t">' + esc(x.title) + '</div><div class="s">' + esc(x.sub) + '</div></div><div class="end"><div class="v">' + (d >= 0 ? 'jetzt' : dayMon(x.date)) + '</div><div class="vs">' + esc(when) + '</div></div>' + I.chev + '</button>'; }).join('') + '</div>' + note('Geschätzt aus deinem Schusstempo der letzten 90 Tage und den Zeitintervallen.');
        // Vorrat
        const from90 = addDays(today(), -89);
        const use90 = new Map();
        sessionsIn(from90).forEach((s) => sesGuns(s).forEach((x) => { const a = G(x.aid); if (a && a.cal) use90.set(a.cal, (use90.get(a.cal) || 0) + (+x.rounds || 0)); }));
        const stockCal = new Map();
        live('ammo').forEach((a) => { if (a.cal) stockCal.set(a.cal, (stockCal.get(a.cal) || 0) + ammoStock(a)); });
        const sv = Array.from(stockCal.entries()).filter((x) => use90.get(x[0]));
        if (sv.length) h += sec('Vorrat reicht noch') + '<div class="group">' + sv.map((x) => { const perDay = use90.get(x[0]) / 90; const days = perDay > 0 ? Math.max(0, x[1]) / perDay : Infinity; const w = days / 7; return '<div class="row"><span class="ico ' + (w < 4 ? 'bad' : w < 10 ? 'warn' : 'ok') + '">' + I.box + '</span><div class="main"><div class="t">' + esc(x[0]) + '</div><div class="s">' + n0(x[1]) + ' Stk auf Lager · ' + n0(perDay * 7) + ' pro Woche</div></div><div class="end"><div class="v">' + (isFinite(w) ? n0(w) : '–') + '</div><div class="vs">Wochen</div></div></div>'; }).join('') + '</div>';
        return h;
      }
    });
  }

  /* ================= Verlauf ================= */
  function historyEvents() {
    const ev = [];
    live('ses').forEach((s) => ev.push({ date: s.date, c: s.c, f: 'train', icon: I.timer, title: s.disc || s.kind || 'Termin', sub: [s.place, n0(sesRounds(s)) + ' Schuss'].filter(Boolean).join(' · '), act: 'showSes:' + s.id }));
    live('tgt').forEach((t) => ev.push({ date: t.date, c: t.c, f: 'train', icon: I.target, title: 'Scheibe: ' + tgtTitle(t), sub: (G(t.gid) || {}).name || '', act: 'showTgt:' + t.id }));
    live('grp').forEach((g) => ev.push({ date: g.date, c: g.c, f: 'train', icon: I.target, title: 'Trefferbild ' + nd(g.size, 1) + ' mm auf ' + nd(g.dist, 0) + ' m', sub: (G(g.gid) || {}).name || '', act: 'showGrp:' + g.id }));
    live('gun').forEach((g) => journalOf(g).forEach((l) => ev.push({ date: l.date, c: 0, f: 'maint', icon: I[JICON[l.type] || 'check'], title: l.title, sub: g.name + (l.note ? ' · ' + l.note : ''), act: 'showGun:' + g.id })));
    live('kit').forEach((k) => kitsLog(k).forEach((l) => { if (l.type === 'mag') ev.push({ date: l.date, c: 0, f: 'maint', icon: I.mag, title: l.title, sub: k.name, act: 'showKit:' + k.id }); }));
    live('load').forEach((l) => (Array.isArray(l.batches) ? l.batches : []).forEach((b) => ev.push({ date: b.date, c: 0, f: 'stock', icon: I.bullet, title: 'Charge geladen: ' + n0(b.qty) + ' Patronen', sub: loadName(l), act: 'showLoad:' + l.id })));
    live('chr').forEach((c) => { const s = chrStats(c); ev.push({ date: c.date, c: c.c, f: 'stock', icon: I.gauge, title: 'Chrono' + (s.n ? ': ' + n0(c.unit === 'fps' ? s.fps : s.mean) + (c.unit === 'fps' ? ' fps' : ' m/s') : ''), sub: chrName(c), act: 'showChr:' + c.id }); });
    live('ammo').forEach((a) => buysOf(a).forEach((b) => { if (!b.bid && !b.corr && +b.qty > 0) ev.push({ date: b.date, c: 0, f: 'stock', icon: I.box, title: '+' + n0(b.qty) + ' ' + a.name, sub: +b.price ? eur(+b.price) : 'Zugang', act: 'showAmmo:' + a.id }); }));
    live('comp').forEach((x) => buysOf(x).forEach((b) => { if (!b.corr && +b.qty > 0) ev.push({ date: b.date, c: 0, f: 'stock', icon: I.stack, title: '+' + fq(b.qty, compUnit(x)) + ' ' + compUnit(x) + ' ' + x.name, sub: +b.price ? eur(+b.price) : 'Zugang', act: 'showComp:' + x.id }); }));
    live('exp').forEach((e) => ev.push({ date: e.date, c: e.c, f: 'exp', icon: expIcon(e.cat), title: (e.title || expCat(e.cat)[1]) + ': ' + eur(+e.amt), sub: expCat(e.cat)[1], act: 'expEdit:' + e.id }));
    return ev.filter((e) => validDate(e.date)).sort((a, b) => b.date.localeCompare(a.date) || (+b.c || 0) - (+a.c || 0));
  }
  function historySheet() {
    let filter = 'all', limit = 120;
    openSheet({
      title: 'Verlauf', live: true,
      render: () => {
        const all = historyEvents().filter((e) => filter === 'all' || e.f === filter);
        let h = '<div class="hscroll" style="margin-top:4px">' + [['all', 'Alles'], ['train', 'Training'], ['maint', 'Wartung'], ['stock', RL() ? 'Lager & Laden' : 'Lager'], ['exp', 'Ausgaben']].map((x) => '<button type="button" class="fchip" aria-pressed="' + (filter === x[0]) + '" data-hf="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
        if (!all.length) return h + '<div style="margin-top:16px">' + emptyHTML(I.clock, 'Noch nichts passiert', 'Hier erscheint alles, was du einträgst: Termine, Wartung, Einkäufe, Chargen und Messungen.', '') + '</div>';
        let cur = '';
        all.slice(0, limit).forEach((e) => {
          const k = e.date.slice(0, 7);
          if (k !== cur) { if (cur) h += '</div>'; cur = k; h += sec(MONL[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4)) + '<div class="group">'; }
          h += '<button type="button" class="row" data-act="' + esc(e.act) + '"><span class="ico">' + e.icon + '</span><div class="main"><div class="t">' + esc(e.title) + '</div><div class="s">' + esc([dayMon(e.date), e.sub].filter(Boolean).join(' · ')) + '</div></div>' + I.chev + '</button>';
        });
        if (cur) h += '</div>';
        if (all.length > limit) h += '<div class="btns one"><button type="button" class="btn tint" data-hmore>Ältere anzeigen</button></div>';
        return h;
      },
      mount: (root, e) => root.addEventListener('click', (ev) => {
        const f = ev.target.closest('[data-hf]');
        if (f) { filter = f.dataset.hf; limit = 120; e.draw(); return; }
        if (ev.target.closest('[data-hmore]')) { limit += 120; e.draw(); }
      })
    });
  }

  /* ================= Fotos ================= */
  function ownerLabel(p) {
    const o = M.get(p.owner);
    if (!o || o.del) return 'Gelöschter Eintrag';
    if (o.t === 'grp') return 'Trefferbild ' + nd(o.size, 1) + ' mm';
    if (o.t === 'tgt') return 'Scheibe ' + tgtTitle(o);
    return o.name || '';
  }
  function gallery() {
    let filter = 'all';
    const F = [['all', 'Alle'], ['Waffe', 'Waffen'], ['Seriennummer', 'Seriennummern'], ['Beleg', 'Belege'], ['Trefferbild', 'Trefferbilder'], ['kit', 'Ausstattung']];
    openSheet({
      title: 'Fotos', live: true,
      render: () => {
        const all = live('photo').sort((a, b) => (+b.c || 0) - (+a.c || 0));
        const list = all.filter((p) => { if (filter === 'all') return true; if (filter === 'kit') { const o = M.get(p.owner); return o && o.t === 'kit'; } return p.kind === filter; });
        let h = '<div class="hscroll" style="margin-top:4px">' + F.map((x) => '<button type="button" class="fchip" aria-pressed="' + (filter === x[0]) + '" data-gf="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
        if (!list.length) return h + '<div style="margin-top:16px">' + emptyHTML(I.image, 'Keine Fotos', 'Fotos fügst du bei Waffen, Ausstattung und Trefferbildern hinzu. Sie landen auch in der Versicherungsliste.', '') + '</div>';
        h += '<div class="gal">' + list.map((p) => '<button type="button" class="gal-i" data-act="viewPhoto:' + esc(p.id) + '">' + thumbImg(p, 'alt="' + esc(p.kind) + '" loading="lazy"') + '<span>' + esc(ownerLabel(p)) + '</span></button>').join('') + '</div>';
        h += note(plural(list.length, 'Foto', 'Fotos') + ' · etwa ' + nd(sum(list, (p) => (+p.sz || String(p.data || '').length) * 0.75) / 1048576, 1) + ' MB');
        return h;
      },
      mount: (root, e) => root.addEventListener('click', (ev) => { const f = ev.target.closest('[data-gf]'); if (f) { filter = f.dataset.gf; e.draw(); } })
    });
  }

  /* ================= Versicherungsliste (PDF) ================= */
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/pdf-lib.min.js';
      s.onload = () => (window.PDFLib ? resolve(window.PDFLib) : reject(new Error('PDF-Modul nicht verfügbar')));
      s.onerror = () => reject(new Error('PDF-Modul konnte nicht geladen werden'));
      document.head.appendChild(s);
    });
  }
  const WA_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  function wa(s) {
    return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').split('').map((ch) => { const c = ch.charCodeAt(0); return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || WA_EXTRA.indexOf(ch) >= 0 ? ch : '?'; }).join('');
  }
  function dataUrlBytes(u) {
    const b64 = String(u).split(',')[1] || '';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function insurancePdf() {
    const guns = live('gun').sort(byName);
    const kits = live('kit').filter((k) => k.cat === 'Optik' || k.cat === 'Lampe' || +k.value || +k.price || k.serial).sort((a, b) => KIT_CATS.indexOf(a.cat) - KIT_CATS.indexOf(b.cat) || byName(a, b));
    if (!guns.length && !kits.length) { info('Noch nichts zu versichern', 'Leg zuerst Waffen und Ausstattung an.'); return; }
    toast('PDF wird erstellt …');
    let lib;
    try { lib = await loadPdfLib(); } catch (e) { info('PDF nicht möglich', e.message); return; }
    const doc = await lib.PDFDocument.create();
    doc.setTitle('Versicherungsliste');
    doc.setCreator('Schützenbuch');
    const font = await doc.embedFont(lib.StandardFonts.Helvetica);
    const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
    const W = 595.28, H = 841.89, MG = 44;
    const ink = lib.rgb(0.07, 0.07, 0.08), grey = lib.rgb(0.42, 0.42, 0.45), line = lib.rgb(0.85, 0.85, 0.87), acc = lib.rgb(0.9, 0.33, 0.12);
    let page, y;
    const fit = (t, f, size, w) => { let s = wa(t); if (f.widthOfTextAtSize(s, size) <= w) return s; while (s.length > 1 && f.widthOfTextAtSize(s + '…', size) > w) s = s.slice(0, -1); return s + '…'; };
    const text = (t, x, yy, o) => { o = o || {}; const f = o.bold ? bold : font, size = o.size || 9; let s = o.w ? fit(t, f, size, o.w) : wa(t); const tx = o.right ? x + o.w - f.widthOfTextAtSize(s, size) : x; page.drawText(s, { x: tx, y: yy, size, font: f, color: o.color || ink }); };
    const newPage = () => { page = doc.addPage([W, H]); y = H - MG; };
    const cols = [{ l: 'Gegenstand', w: 185 }, { l: 'Seriennummer', w: 90 }, { l: 'WBK', w: 72 }, { l: 'Erworben', w: 50 }, { l: 'Kaufpreis', w: 55, r: 1 }, { l: 'Zeitwert', w: 55, r: 1 }];
    const header = () => {
      let x = MG;
      cols.forEach((c) => { text(c.l, x, y, { bold: 1, size: 8, color: grey, w: c.w - 4, right: c.r }); x += c.w; });
      y -= 6; page.drawLine({ start: { x: MG, y }, end: { x: W - MG, y }, thickness: 0.8, color: ink }); y -= 13;
    };
    const row = (vals, sub) => {
      if (y < MG + 50) { newPage(); header(); }
      let x = MG;
      cols.forEach((c, i) => { text(vals[i] || '', x, y, { size: 8.5, w: c.w - 4, right: c.r, bold: i === 0 }); x += c.w; });
      if (sub) { y -= 11; text(sub, MG, y, { size: 7.5, w: cols[0].w + cols[1].w - 4, color: grey }); }
      y -= 6; page.drawLine({ start: { x: MG, y }, end: { x: W - MG, y }, thickness: 0.4, color: line }); y -= 13;
    };
    newPage();
    page.drawRectangle({ x: MG, y: y - 4, width: 28, height: 4, color: acc });
    y -= 30;
    text('Versicherungsliste', MG, y, { bold: 1, size: 22 }); y -= 18;
    text('Stand ' + fd(today()) + ' · erstellt mit dem Schützenbuch', MG, y, { size: 10, color: grey }); y -= 30;
    let sp = 0, sv = 0;
    if (guns.length) {
      text('Waffen', MG, y, { bold: 1, size: 13 }); y -= 18; header();
      guns.forEach((g) => { sp += +g.price || 0; sv += +g.value || 0; row([g.name, g.serial, g.wbk, fd(g.acquired), +g.price ? eur(+g.price) : '', +g.value ? eur(+g.value) : ''], [g.kind, g.cal, [g.make, g.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ')); });
      y -= 10;
    }
    if (kits.length) {
      if (y < MG + 90) newPage();
      text('Ausstattung', MG, y, { bold: 1, size: 13 }); y -= 18; header();
      kits.forEach((k) => { sp += +k.price || 0; sv += +k.value || 0; const g = kitGun(k); row([k.name, k.serial, '', '', +k.price ? eur(+k.price) : '', +k.value ? eur(+k.value) : ''], (k.cat === 'Lampe' ? 'Waffenlicht' : k.cat) + (g ? ' · montiert an ' + g.name : ' · Teilekiste')); });
      y -= 10;
    }
    if (y < MG + 60) newPage();
    page.drawLine({ start: { x: MG, y: y + 6 }, end: { x: W - MG, y: y + 6 }, thickness: 1.2, color: ink });
    y -= 8;
    text('Summe', MG, y, { bold: 1, size: 11 });
    text(eur(sp), MG + 185 + 90 + 72 + 50, y, { bold: 1, size: 9.5, w: 55 - 4, right: 1 });
    text(eur(sv), MG + 185 + 90 + 72 + 50 + 55, y, { bold: 1, size: 9.5, w: 55 - 4, right: 1 });
    y -= 26;
    text('Zeitwerte sind eigene Angaben. Fotos der Gegenstände und Belege folgen auf den nächsten Seiten.', MG, y, { size: 8.5, color: grey });
    // Fotoseiten
    const owners = guns.map((g) => ({ o: g, title: g.name, sub: [g.serial ? 'Seriennummer ' + g.serial : '', g.wbk].filter(Boolean).join(' · ') })).concat(kits.map((k) => ({ o: k, title: k.name, sub: [k.cat, k.serial ? 'Seriennummer ' + k.serial : ''].filter(Boolean).join(' · ') })));
    for (const ow of owners) {
      const ph = [];
      for (const p of photosOf(ow.o.id)) { const d = await photoData(p).catch(() => ''); if (String(d).indexOf('data:image/jpeg') === 0) ph.push(Object.assign({}, p, { data: d })); }
      if (!ph.length) continue;
      newPage();
      text(ow.title, MG, y, { bold: 1, size: 15 }); y -= 16;
      if (ow.sub) { text(ow.sub, MG, y, { size: 9.5, color: grey }); y -= 10; }
      y -= 10;
      const cw = (W - 2 * MG - 14) / 2, ch = 300;
      for (let i = 0; i < ph.length; i++) {
        if (i > 0 && i % 4 === 0) { newPage(); text(ow.title + ' (Fortsetzung)', MG, y, { bold: 1, size: 13 }); y -= 24; }
        const slot = i % 4;
        const top = y - Math.floor(slot / 2) * (ch + 28);
        const x0 = MG + (slot % 2) * (cw + 14);
        try {
          const img = await doc.embedJpg(dataUrlBytes(ph[i].data));
          const s = Math.min(cw / img.width, (ch - 6) / img.height);
          const w = img.width * s, hh = img.height * s;
          page.drawImage(img, { x: x0 + (cw - w) / 2, y: top - hh, width: w, height: hh });
          text(ph[i].kind + (validDate(ph[i].date) ? ' · ' + fd(ph[i].date) : ''), x0, top - hh - 12, { size: 8.5, color: grey, w: cw });
        } catch (e) { console.warn(e); }
      }
    }
    const pages = doc.getPages();
    pages.forEach((p, i) => p.drawText(wa('Seite ' + (i + 1) + ' von ' + pages.length), { x: W - MG - 70, y: 24, size: 8, font, color: grey }));
    const bytes = await doc.save();
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const fname = 'Versicherungsliste ' + today() + '.pdf';
    confirmDlg({ title: 'Versicherungsliste fertig', msg: plural(pages.length, 'Seite', 'Seiten') + ', Summe Zeitwert ' + eur(sv) + '.', ok: IS_TOUCH ? 'Teilen oder sichern' : 'Herunterladen', cancel: 'Schließen', onOk: () => shareFile(blob, fname, 'application/pdf') });
  }
  /* Datei teilen (iPhone/iPad) oder herunterladen (Mac). */
  function shareFile(blob, name, type) {
    let file = null;
    try { file = new File([blob], name, { type }); } catch (e) { file = null; }
    if (IS_TOUCH && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      holdLock();
      return navigator.share({ files: [file] }).then(() => true).catch((e) => {
        if (e && e.name === 'AbortError') return false;
        downloadBlob(blob, name); return true;
      }).finally(() => { if (document.visibilityState === 'visible') Vault.hold = 0; });
    }
    downloadBlob(blob, name);
    return Promise.resolve(true);
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /* ================= Ausgaben ================= */
  /* Sammelt alle Kosten: Kaufpreise von Waffen und Ausstattung, Zugänge von Munition und Komponenten,
     Kosten bei Terminen (Standgebühr, Startgeld) und eigene Ausgaben (Typ 'exp').
     Selbst geladene Munition zählt nicht extra: ihr Material steckt schon in den Komponenten. */
  const EXP_CATS = [
    ['waffe', 'Waffen', 'wrench'], ['kit', 'Ausstattung', 'scope'], ['muni', 'Munition', 'box'], ['comp', 'Komponenten', 'stack'],
    ['wbk', 'Behörde & WBK', 'doc'], ['verein', 'Verein & Verband', 'shield'], ['training', 'Standgebühr & Training', 'timer'],
    ['match', 'Wettkampf & Startgeld', 'target'], ['kurs', 'Lehrgang & Fortbildung', 'sparkle'], ['vers', 'Versicherung', 'shield'],
    ['pflege', 'Pflege & Werkzeug', 'wrench'], ['reise', 'Fahrt & Reise', 'pin'], ['sonst', 'Sonstiges', 'euro']
  ];
  const EXP_OWN = EXP_CATS.slice(4);
  const expCat = (k) => EXP_CATS.find((c) => c[0] === k) || EXP_CATS[EXP_CATS.length - 1];
  const expIcon = (k) => I[expCat(k)[2]] || I.doc;
  /* Alle Posten als flache Liste: { date, cat, amt, t, s, act } */
  function expItems() {
    return memo('expItems', () => {
      const out = [];
      const add = (date, cat, amt, t, s, act) => { const a = +amt; if (a > 0) out.push({ date: validDate(date) ? date : '', cat, amt: a, t, s, act }); };
      /* Ohne Kaufdatum zählt der Preis nur im Gesamtbetrag: das Anlagedatum in der App sagt nichts über das Kaufjahr. */
      live('gun').forEach((g) => add(g.acquired, 'waffe', g.price, g.name, 'Kaufpreis', 'showGun:' + g.id));
      live('kit').forEach((k) => add(k.bought, 'kit', k.price, k.name, k.cat, 'showKit:' + k.id));
      live('ammo').forEach((a) => buysOf(a).forEach((b) => { if (!b.corr && !b.bid) add(b.date, 'muni', b.price, a.name, [n0(+b.qty) + ' Stk', b.init ? 'Anfangsbestand' : b.shop].filter(Boolean).join(' · '), 'showAmmo:' + a.id); }));
      live('comp').forEach((c) => buysOf(c).forEach((b) => { if (!b.corr) add(b.date, 'comp', b.price, c.name, [c.cat, b.init ? 'Anfangsbestand' : b.shop].filter(Boolean).join(' · '), 'showComp:' + c.id); }));
      live('ses').forEach((s) => add(s.date, s.kind === 'Match' ? 'match' : 'training', s.fee, s.disc || s.kind || 'Termin', [s.place, 'beim Termin'].filter(Boolean).join(' · '), 'showSes:' + s.id));
      live('exp').forEach((e) => add(e.date, e.cat || 'sonst', e.amt, e.title || expCat(e.cat)[1], expCat(e.cat)[1], 'expEdit:' + e.id));
      return out.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.amt - a.amt);
    });
  }
  function expSummary(year) {
    const it = expItems(), y = String(year);
    const inY = it.filter((x) => x.date.slice(0, 4) === y);
    const by = new Map();
    inY.forEach((x) => by.set(x.cat, (by.get(x.cat) || 0) + x.amt));
    return { all: sum(it, (x) => x.amt), year: sum(inY, (x) => x.amt), items: inY, by: EXP_CATS.filter((c) => by.has(c[0])).map((c) => ({ k: c[0], l: c[1], v: by.get(c[0]) })).sort((a, b) => b.v - a.v) };
  }
  function expYears() {
    const ys = new Set([new Date().getFullYear()]);
    expItems().forEach((x) => { if (x.date) ys.add(+x.date.slice(0, 4)); });
    return Array.from(ys).sort((a, b) => b - a);
  }
  const EXP_ST = { y: new Date().getFullYear() };
  function expensesSheet() {
    const st = EXP_ST;
    st.y = new Date().getFullYear();
    openSheet({
      title: 'Ausgaben', live: true,
      right: { label: 'Eintragen', fn: () => expForm(null) },
      render: () => {
        const s = expSummary(st.y), ys = expYears();
        let h = '<div class="tiles t2"><div class="tile"><b>' + eur0(s.year) + '</b><span>Ausgaben ' + st.y + '</span></div><div class="tile"><b>' + eur0(s.all) + '</b><span>Gesamt seit Beginn</span></div></div>';
        if (ys.length > 1) h += '<div class="hscroll" style="margin-top:12px">' + ys.map((y) => '<button type="button" class="fchip" aria-pressed="' + (y === st.y) + '" data-ey="' + y + '">' + y + '</button>').join('') + '</div>';
        if (s.by.length) {
          const mx = s.by[0].v;
          h += sec('Nach Bereich', '<span class="meta">' + st.y + '</span>') + '<div class="group">' + s.by.map((c) => '<div class="row exp-r"><span class="ico">' + expIcon(c.k) + '</span><div class="main"><div class="t">' + esc(c.l) + '</div><div class="exp-bar"><i style="width:' + Math.max(2, round((c.v / mx) * 100, 1)) + '%"></i></div></div><div class="end"><div class="v">' + eur0(c.v) + '</div><div class="vs">' + (c.v / s.year < 0.005 ? '< 1' : n0((c.v / s.year) * 100)) + ' %</div></div></div>').join('') + '</div>';
        }
        h += sec('Einträge', '<span class="meta">' + s.items.length + '</span>');
        h += s.items.length ? '<div class="group">' + s.items.map((x) => '<button type="button" class="row" data-act="' + esc(x.act) + '"><span class="ico">' + expIcon(x.cat) + '</span><div class="main"><div class="t">' + esc(x.t) + '</div><div class="s">' + esc([fd(x.date), x.s].filter(Boolean).join(' · ')) + '</div></div><div class="end"><div class="v">' + eur(x.amt) + '</div></div>' + I.chev + '</button>').join('') + '</div>'
          : '<div class="card c-sec" style="font-size:15px">Für ' + st.y + ' ist noch nichts erfasst.</div>';
        const nd0 = expItems().filter((x) => !x.date);
        if (nd0.length) h += sec('Ohne Kaufdatum', '<span class="meta">' + eur0(sum(nd0, (x) => x.amt)) + '</span>') + '<div class="group">' + nd0.map((x) => '<button type="button" class="row" data-act="' + esc(x.act) + '"><span class="ico warn">' + expIcon(x.cat) + '</span><div class="main"><div class="t">' + esc(x.t) + '</div><div class="s">' + esc(x.s) + ' · Datum fehlt</div></div><div class="end"><div class="v">' + eur(x.amt) + '</div></div>' + I.chev + '</button>').join('') + '</div>' + note('Diese Preise zählen nur im Gesamtbetrag. Trag bei der Waffe „Erworben am“ oder bei der Ausstattung „Gekauft am“ ein, dann landen sie im richtigen Jahr.');
        h += '<div class="btns one"><button type="button" class="btn" data-act="expNew">' + I.plus + ' Ausgabe eintragen</button></div>';
        h += note('Gezählt werden Kaufpreise von Waffen und Ausstattung, Zugänge von Munition und Komponenten (mit Preis), Kosten bei Terminen und deine eigenen Einträge. Selbst geladene Munition zählt nicht doppelt, ihr Material steckt in den Komponenten.');
        return h;
      },
      mount: (root) => root.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ey]'); if (b) { st.y = +b.dataset.ey; refresh(); } })
    });
  }
  function expForm(e) {
    const isNew = !e;
    openForm({
      title: isNew ? 'Ausgabe' : 'Ausgabe bearbeiten',
      sections: [
        { fields: [{ k: 'cat', l: 'Bereich', type: 'select', req: 1, opts: EXP_OWN.map((c) => [c[0], c[1]]) }, { k: 'title', l: 'Wofür', ph: 'z. B. WBK-Eintrag, Jahresbeitrag', req: 1, chips: Array.from(new Set(live('exp').sort((a, b) => String(b.date).localeCompare(String(a.date))).map((x) => x.title).filter(Boolean))).slice(0, 4) }] },
        { fields: [{ k: 'date', l: 'Datum', type: 'date', req: 1 }, { k: 'amt', l: 'Betrag', type: 'num', req: 1, min: 0.01, unit: '€' }, { k: 'note', l: 'Notiz', ph: 'optional' }] }
      ],
      values: e ? clone(e) : { date: today(), cat: 'verein' },
      onDelete: isNew ? null : () => removeRec(e.id, 'Ausgabe gelöscht'),
      onSave(v) {
        return save(Object.assign(isNew ? { t: 'exp' } : clone(e), { cat: v.cat, title: String(v.title || '').trim(), date: v.date, amt: v.amt, note: v.note || '' })).then(() => { if (validDate(v.date)) EXP_ST.y = +v.date.slice(0, 4); refresh(); toast('Ausgabe gespeichert'); });
      }
    });
  }
  /* Kompakte Zeile für die Übersicht. */
  function expHomeRow() {
    const y = new Date().getFullYear(), s = expSummary(y);
    if (!s.all) return '';
    const top = s.by[0], same = Math.abs(s.all - s.year) < 0.005;
    const sub = s.year ? (top ? 'Größter Posten: ' + top.l + ' ' + eur0(top.v) : '') : 'In ' + y + ' noch nichts erfasst';
    return sec('Ausgaben', '<button type="button" class="link" data-act="expenses">Alle</button>') + '<div class="group"><button type="button" class="row" data-act="expenses"><span class="ico acc">' + I.euro + '</span><div class="main"><div class="t">' + eur0(s.year) + ' in ' + y + '</div><div class="s">' + esc(sub) + '</div></div>' + (same ? '' : '<div class="end"><div class="v">' + eur0(s.all) + '</div><div class="vs">gesamt</div></div>') + I.chev + '</button></div>';
  }

  /* ================= Einstellungen & Sync ================= */
  function settings() {
    openSheet({
      title: 'Einstellungen', live: true,
      render: () => {
        const ch = changesSinceExport();
        const lvl = !META.lastExport ? 'bad' : ch ? 'warn' : 'ok';
        const withPhotos = META.syncPhotos !== false;
        let h = sec('Darstellung') + themePicker() + sec('Sicherung & Sync');
        h += '<div class="group"><div class="row"><span class="ico ' + lvl + '">' + I.up + '</span><div class="main"><div class="t">' + (META.lastExport ? 'Gesichert ' + relTime(META.lastExport) : 'Noch nie gesichert') + '</div><div class="s wrap-t">' + (ch ? plural(ch, 'Änderung', 'Änderungen') + ' seit der letzten Sicherung' : META.lastExport ? 'Alles gesichert' : 'Sichere jetzt, damit nichts verloren geht') + '</div></div></div>' +
          (META.lastImport ? '<div class="row"><span class="ico">' + I.down + '</span><div class="main"><div class="t">Geladen ' + relTime(META.lastImport) + '</div><div class="s wrap-t">' + esc(META.lastImportInfo || '') + '</div></div></div>' : '') +
          '<button type="button" class="row" data-act="togglePhotos"><span class="ico">' + I.image + '</span><div class="main"><div class="t">Fotos mitsichern</div><div class="s">' + (withPhotos ? 'An – Sync-Datei enthält alle Fotos' : 'Aus – Fotos bleiben auf diesem Gerät') + '</div></div><span class="switch"><input type="checkbox" tabindex="-1" aria-hidden="true" disabled' + (withPhotos ? ' checked' : '') + '><i></i></span></button></div>';
        h += '<div class="btns one"><button type="button" class="btn" data-act="exportData">' + I.up + ' Sync-Datei sichern</button><button type="button" class="btn tint" data-act="importFile">' + I.down + ' Sync-Datei laden</button></div>';
        h += '<details class="sync-help card"><summary>So hältst du deine Geräte aktuell</summary>' +
          '<p>Lade vor dem Bearbeiten die neueste Datei „' + SYNC_NAME + '“ aus ' + CLOUD + '. Die App führt Änderungen zusammen und übernimmt auch Löschungen.</p>' +
          '<p>Sichere danach eine neue Sync-Datei. ' + (IS_ANDROID ? 'Wähle beim Teilen Google Drive und nutze künftig die neueste Kopie.' : IS_IOS ? 'Wähle beim Teilen „In Dateien sichern“ und dann deinen Ordner in iCloud Drive.' : 'Verschiebe die heruntergeladene Datei in deinen gemeinsamen Ordner.') + '</p>' +
          '<p>Wähle auf einem neuen Gerät „Mit Sync-Datei einrichten“ und gib das Passwort der Datei ein.</p></details>';
        h += sec('Übersicht & Berichte') + '<div class="group">' +
          '<button type="button" class="row" data-act="expenses"><span class="ico acc">' + I.euro + '</span><div class="main"><div class="t">Ausgaben</div><div class="s">Gesamt und je Jahr, nach Bereichen</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="analytics"><span class="ico acc">' + I.chart + '</span><div class="main"><div class="t">Auswertung</div><div class="s">Verlauf, Kosten, Prognosen, Vorrat</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="history"><span class="ico acc">' + I.clock + '</span><div class="main"><div class="t">Verlauf</div><div class="s">Alles, was du eingetragen hast</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="gallery"><span class="ico acc">' + I.image + '</span><div class="main"><div class="t">Fotos</div><div class="s">' + plural(live('photo').length, 'Foto', 'Fotos') + '</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="insurance"><span class="ico acc">' + I.shield + '</span><div class="main"><div class="t">Versicherungsliste (PDF)</div><div class="s">Waffen, Ausstattung, Werte, Fotos</div></div>' + I.chev + '</button></div>';
        h += sec('Optik-Katalog') + '<div class="group">' +
          '<button type="button" class="row" data-act="optCat:L"><span class="ico acc">' + I.scope + '</span><div class="main"><div class="t">Optiken für Langwaffen</div><div class="s">' + plural(optUseCount('L'), 'Optik', 'Optiken') + ' · Rotpunkt, Prisma, LPVO, Zielfernrohr</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="optCat:K"><span class="ico acc">' + I.scope + '</span><div class="main"><div class="t">Optiken für Kurzwaffen</div><div class="s">' + plural(optUseCount('K'), 'Optik', 'Optiken') + ' · Rotpunkt und Reflexvisiere</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="optCat:A"><span class="ico">' + I.search + '</span><div class="main"><div class="t">Alle Optiken</div><div class="s">' + plural(OPTICS_DB.length, 'Eintrag', 'Einträge') + ' mit Datenblatt, Stand ' + OPTICS_ASOF + '</div></div>' + I.chev + '</button></div>';
        h += sec('Kataloge') + '<div class="group"><button type="button" class="row" data-act="gunCat"><span class="ico acc">' + I.target + '</span><div class="main"><div class="t">Waffen-Katalog</div><div class="s">' + plural(GUNS_DB.length, 'Modell', 'Modelle') + ' mit Datenblatt und Optik-Montage, Stand ' + GUNS_ASOF + '</div></div>' + I.chev + '</button>' + (RL() ? '<button type="button" class="row" data-act="pwCat"><span class="ico acc">' + I.drop + '</span><div class="main"><div class="t">Pulverkatalog</div><div class="s">' + IB_PW.length + ' Pulver, ' + IB_LD.length + ' Zeilen Herstellerladedaten</div></div>' + I.chev + '</button>' : '') + '</div>';
        h += sec('Daten übernehmen') + '<div class="group"><button type="button" class="row" data-act="importText"><span class="ico">' + I.doc + '</span><div class="main"><div class="t">Aus der alten Schützenbuch-Version</div><div class="s">Backup-Text einfügen</div></div>' + I.chev + '</button></div>';
        h += sec('Sicherheit') + '<div class="group"><div class="row"><span class="ico ok">' + I.shield + '</span><div class="main"><div class="t">Verschlüsselt</div><div class="s wrap-t">AES-256 auf dem Gerät und in der Sync-Datei. Lesbar nur mit deinem Passwort.</div></div></div>' +
          '<button type="button" class="row" data-act="lockAfter"><span class="ico">' + I.clock + '</span><div class="main"><div class="t">Automatisch sperren</div><div class="s">' + esc((LOCK_OPTS.find((o) => o[0] === lockAfter()) || LOCK_OPTS[1])[1]) + ' im Hintergrund, nach 10 Minuten ohne Bedienung</div></div><span class="chip">Ändern</span></button>' +
          (pkAvailable() ? '<button type="button" class="row" data-act="' + (Vault.info && Vault.info.pk ? 'pkOff' : 'pkOn') + '"><span class="ico' + (Vault.info && Vault.info.pk ? ' ok' : '') + '">' + I.shield + '</span><div class="main"><div class="t">Mit ' + esc(PK_NAME) + ' entsperren</div><div class="s wrap-t">' + (Vault.info && Vault.info.pk ? 'An – Passwort bleibt als Rückfallweg' : 'Aus – Passkey statt Passwort beim Öffnen') + '</div></div><span class="switch"><input type="checkbox" tabindex="-1" aria-hidden="true" disabled' + (Vault.info && Vault.info.pk ? ' checked' : '') + '><i></i></span></button>' : '') +
          '<button type="button" class="row" data-act="changePw"><span class="ico">' + I.lock + '</span><div class="main"><div class="t">Passwort ändern</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="lockNow"><span class="ico">' + I.lock + '</span><div class="main"><div class="t">Jetzt sperren</div></div>' + I.chev + '</button></div>';
        h += sec('Bereiche') + '<div class="group"><button type="button" class="row" data-act="toggleReload"><span class="ico">' + I.bullet + '</span><div class="main"><div class="t">Wiederladen</div><div class="s wrap-t">' + (RL() ? 'An – Ladungen, Komponenten, Hülsen, Rechner und Pulverkatalog' : 'Aus – nur Fabrikmunition, Chrono liegt im Lager') + '</div></div><span class="switch"><input type="checkbox" tabindex="-1" aria-hidden="true" disabled' + (RL() ? ' checked' : '') + '><i></i></span></button></div>' +
          note('Ausblenden löscht nichts. Schaltest du es wieder ein, ist alles wieder da.');
        h += sec('Anpassen') + '<div class="group"><button type="button" class="row" data-act="discs"><span class="ico">' + I.timer + '</span><div class="main"><div class="t">Eigene Disziplinen</div><div class="s">' + ((cfg().disc || []).length ? plural((cfg().disc || []).length, 'eigener Eintrag', 'eigene Einträge') : 'Ergänzen, was in der Liste fehlt') + '</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="news"><span class="ico">' + I.sparkle + '</span><div class="main"><div class="t">Neu in dieser Version</div><div class="s">Was sich zuletzt geändert hat</div></div>' + I.chev + '</button>' +
          '<button type="button" class="row" data-act="onboarding"><span class="ico">' + I.sparkle + '</span><div class="main"><div class="t">Einführung ansehen</div><div class="s">Die wichtigsten Funktionen in ' + ['', '', '', '', 'vier', 'fünf', 'sechs', 'sieben'][ONB.length] + ' Schritten</div></div>' + I.chev + '</button></div>';
        let cnt = 0; M.forEach((r) => { if (!r.del && r.t !== 'cfg') cnt++; });
        h += sec('Über die App') + '<div class="group"><div class="kv"><span>Version</span><b>' + VERSION + '</b></div><div class="kv"><span>Einträge auf diesem Gerät</span><b>' + n0(cnt) + '</b></div><div class="kv"><span>Installiert</span><b>' + (STANDALONE ? 'Ja, als App' : 'Nein, im Browser') + '</b></div><div class="kv"><span>Speicher</span><b>' + (Store.ls ? 'Einfacher Speicher' : 'Gerätespeicher (IndexedDB)') + '</b></div></div>';
        h += '<div class="del-zone"><button type="button" class="btn danger" data-act="reset">' + I.trash + ' Alle Daten auf diesem Gerät löschen</button></div>';
        return h;
      }
    });
  }
  /* Sync-Inhalt. Fotos kommen mit vollem Bild in die Datei (aus dem Blob-Speicher geladen), damit jedes Gerät und jede Version sie lesen kann. */
  async function syncPayload() {
    const withPhotos = META.syncPhotos !== false;
    const exported = Date.now();
    const records = [];
    for (const r of Array.from(M.values())) {
      if (r.t !== 'photo') { records.push(r); continue; }
      if (!withPhotos) continue;
      if (r.del || r.data || !r.big) { records.push(r); continue; }
      const o = Object.assign({}, r);
      o.data = await photoData(r, true);
      delete o.big; delete o.sz;
      records.push(o);
    }
    return { app: 'schuetzenbuch', v: 3, exported, device: META.dev, records };
  }
  async function markExported(ts) { META.lastExport = ts; await saveMeta(); refresh(); }
  let exporting = false;
  async function exportData() {
    if (exporting) return;
    exporting = true;
    const buttons = $$('[data-act="exportData"]');
    buttons.forEach((b) => { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    try { await prepareExport(); }
    catch (e) { info('Sicherung fehlgeschlagen', e.message || 'Bitte versuche es erneut.'); }
    finally {
      exporting = false;
      buttons.forEach((b) => { b.disabled = false; b.removeAttribute('aria-busy'); });
    }
  }
  async function prepareExport() {
    const t0 = Date.now();
    const payload = await syncPayload();
    /* Die Sync-Datei ist immer verschlüsselt; lesbar nur mit dem Passwort. */
    const json = await encFile(payload);
    /* Chrome auf Android teilt keine JSON-Dateien, als Text geteilt erscheint Google Drive in der Auswahl. Der Inhalt bleibt dieselbe JSON-Datei. */
    const type = IS_ANDROID ? 'text/plain' : 'application/json';
    const blob = new Blob([json], { type });
    if (IS_TOUCH && Date.now() - t0 > 900) {
      const confirmed = await confirmDlg({ title: 'Sicherung bereit', msg: 'Die verschlüsselte Sync-Datei ist fertig (' + nd(blob.size / 1048576, 1) + ' MB).', ok: 'Sichern', cancel: 'Abbrechen' });
      if (!confirmed) { toast('Sicherung abgebrochen'); return; }
    }
    const ok = await shareFile(blob, SYNC_NAME, type);
    if (!ok) { toast('Sicherung abgebrochen'); return; }
    await markExported(payload.exported);
    toast(IS_TOUCH ? 'Sync-Datei übergeben' : 'Download der Sync-Datei gestartet');
  }
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  /* Vergleich ohne Zeitstempel, Schlüssel sortiert. */
  function canon(o) {
    if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']';
    if (o && typeof o === 'object') return '{' + Object.keys(o).filter((k) => k !== 'u' && k !== 'c' && !(o.t === 'photo' && (k === 'data' || k === 'big' || k === 'sz'))).sort().map((k) => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}';
    return JSON.stringify(o === undefined ? null : o);
  }
  /* Auf beiden Geräten geändert: Felder vom neueren Stand, Listen mit IDs (Käufe, Wartung, Läufe, Nullungen …) vereinigt.
     Was auf einer Seite gelöscht wurde (_x), bleibt gelöscht. */
  function mergeRec(a, b) {
    const newer = (+b.u || 0) >= (+a.u || 0) ? b : a, older = newer === a ? b : a;
    const out = clone(newer);
    const gone = new Set([].concat(Array.isArray(a._x) ? a._x : [], Array.isArray(b._x) ? b._x : []));
    const emptyOrList = (v) => v == null || (Array.isArray(v) && (!v.length || isIdList(v)));
    Object.keys(Object.assign({}, a, b)).forEach((k) => {
      const x = newer[k], y = older[k];
      if (!(isIdList(x) || isIdList(y)) || !emptyOrList(x) || !emptyOrList(y)) return;
      const map = new Map();
      (y || []).forEach((it) => map.set(it.id, it));
      (x || []).forEach((it) => map.set(it.id, it));
      const ids = (x || []).map((it) => it.id);
      (y || []).forEach((it) => { if (ids.indexOf(it.id) < 0) ids.push(it.id); });
      out[k] = ids.filter((id) => !gone.has(id)).map((id) => clone(map.get(id)));
    });
    if (gone.size) out._x = Array.from(gone).slice(-300);
    return out;
  }
  const recLabel = (r) => String(r.name || r.title || r.n || (r.t === 'ses' ? 'Termin ' + fd(r.date) : r.t === 'cfg' ? 'Einstellungen' : r.date ? fd(r.date) : '') || 'Eintrag');
  function mergePayload(text) {
    let d;
    try { d = JSON.parse(String(text || '').replace(/^﻿/, '').trim()); }
    catch (e) { throw new Error('Das ist keine gültige Schützenbuch-Datei.'); }
    if (!d || d.app !== 'schuetzenbuch') throw new Error('Das ist keine Schützenbuch-Datei.');
    const recs = Array.isArray(d.records) ? d.records : Array.isArray(d.data) ? d.data : null;
    if (!recs) throw new Error('In der Datei stehen keine Einträge.');
    const changes = [], merged = [];
    const fileU = new Map();
    let added = 0, updated = 0;
    /* Letzter Abgleich dieses Geräts: was danach hier UND in der Datei geändert wurde, ist ein Konflikt. */
    const since = Math.max(+META.lastImport || 0, +META.lastExport || 0);
    const now = Date.now();
    recs.forEach((r) => {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID_RE.test(r.id) || TYPES.indexOf(r.t) < 0) return;
      const ru = +r.u || 1;
      fileU.set(r.id, ru);
      const loc = M.get(r.id);
      if (!loc) { if (!r.del) added++; changes.push(Object.assign({}, r, { u: ru })); return; }
      const lu = +loc.u || 0;
      if (ru === lu) return;
      if (since && lu > since && ru > since && !loc.del && !r.del && canon(loc) !== canon(r)) {
        const m = mergeRec(loc, Object.assign({}, r, { u: ru }));
        if (canon(m) !== canon(loc)) { m.u = Math.max(now, lu + 1, ru + 1); changes.push(m); merged.push(recLabel(m)); }
        return;
      }
      if (ru > lu) { updated++; changes.push(Object.assign({}, r, { u: ru })); }
    });
    return { changes, added, updated, merged, fileU, v: +d.v || 1, photosIncluded: recs.some((r) => r && r.t === 'photo') };
  }
  /* opts.quiet: ohne Abschlussmeldung (Beispieldaten in der Vorschau). */
  async function doImport(text, opts) {
    const r = mergePayload(await openSyncText(text));
    const prev = r.changes.map((x) => M.get(x.id));
    r.changes.forEach((x) => M.set(x.id, x));
    MEMO.clear();
    if (r.changes.length) await persist(r.changes, prev);
    let localNewer = 0;
    M.forEach((x) => { if (x.t === 'photo' && !r.photosIncluded) return; if (!r.fileU.has(x.id) || (+x.u || 0) > r.fileU.get(x.id)) localNewer++; });
    const parts = [];
    if (r.added) parts.push(r.added + ' neu');
    if (r.updated) parts.push(r.updated + ' aktualisiert');
    if (r.merged.length) parts.push(r.merged.length + ' zusammengeführt');
    let msg = parts.length ? parts.join(', ') : 'Alles war schon aktuell';
    if (r.merged.length) msg += '.\n\nAuf beiden Geräten geändert: ' + r.merged.slice(0, 6).join(', ') + (r.merged.length > 6 ? ' und ' + (r.merged.length - 6) + ' weitere' : '') + '. Listen wie Käufe, Wartung und Läufe sind vereint, bei anderen Feldern gilt der neuere Stand. Bitte kurz prüfen';
    META.lastImport = Date.now();
    META.lastImportInfo = msg;
    await saveMeta();
    refresh();
    if (opts && opts.quiet) return;
    if (localNewer > 0 && r.v >= 2) {
      confirmDlg({ title: 'Geladen', msg: msg + '.\n\nAuf diesem Gerät ' + (localNewer === 1 ? 'gibt es 1 neueren Eintrag, der' : 'gibt es ' + localNewer + ' neuere Einträge, die') + ' in der Datei fehlt' + (localNewer === 1 ? '' : 'en') + '. Jetzt eine neue Sync-Datei sichern?', ok: 'Jetzt sichern', cancel: 'Später', onOk: exportData });
    } else info('Geladen', msg + '.');
  }
  function importFile() {
    const inp = $('#file-in');
    inp.value = '';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try { await doImport(await f.text()); }
      catch (e) { if (!(e && e.sbShown)) info('Laden fehlgeschlagen', e && e.message ? e.message : String(e)); }
    };
    inp.click();
  }
  function importTextForm() {
    openForm({
      title: 'Daten übernehmen',
      saveLabel: 'Übernehmen',
      intro: '<p class="c-sec" style="font-size:15px;margin:4px 4px 14px">In der alten Schützenbuch-Version unter „Nachweis“ auf „Backup kopieren“ tippen. Dann den Text hier einfügen.</p>',
      sections: [{ fields: [{ k: 'j', l: 'Backup-Text', type: 'textarea', rows: 8, req: 1, mono: true, ph: '{"app":"schuetzenbuch",…}' }] }],
      async onSave(v) {
        try { await doImport(v.j); }
        catch (e) { if (!(e && e.sbShown)) info('Übernahme fehlgeschlagen', e && e.message ? e.message : String(e)); return false; }
      }
    });
  }
  function discForm() {
    openForm({
      title: 'Eigene Disziplinen',
      sections: [{ fields: [{ k: 'd', l: 'Eine Disziplin pro Zeile', type: 'textarea', rows: 7 }], foot: 'Sie erscheinen oben in der Auswahl, zusätzlich zu BDS, IPSC, Steel und PRS.' }],
      values: { d: (cfg().disc || []).join('\n') },
      onSave(v) {
        const list = [];
        v.d.split('\n').map((x) => x.trim()).filter(Boolean).forEach((x) => { if (list.indexOf(x) < 0) list.push(x); });
        return save(Object.assign(clone(cfg()), { id: 'cfg', t: 'cfg', disc: list })).then(() => toast('Disziplinen gespeichert'));
      }
    });
  }
  async function resetAll() {
    const val = await confirmDlg({ title: 'Alle Daten löschen?', msg: 'Alles auf diesem Gerät wird gelöscht. Deine Sync-Datei in ' + CLOUD + ' bleibt erhalten.\n\nZum Bestätigen LÖSCHEN eingeben.', input: 'LÖSCHEN', ok: 'Löschen', danger: true });
    if (val == null) return;
    if (val.toUpperCase() !== 'LÖSCHEN') { toast('Nicht gelöscht – Eingabe stimmte nicht'); return; }
    await Store.clearAll();
    pendingClear();
    M.clear();
    MEMO.clear();
    trainQuery = trainYear = '';
    META.lastExport = 0; META.lastImport = 0; META.lastImportInfo = '';
    await saveMeta();
    closeAllSheets();
    refresh();
    toast('Alle Daten auf diesem Gerät gelöscht');
  }
  async function shareText(text) {
    if (navigator.share) {
      try { await navigator.share({ text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(text);
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('Kopiert'); }
    catch (e) {
      openSheet({ title: 'Text', render: () => '<p class="c-sec" style="margin:4px 4px 12px;font-size:15px">Text markieren und kopieren.</p><div class="fgroup"><div class="fld"><textarea rows="14" readonly aria-label="Text">' + esc(text) + '</textarea></div></div>' });
    }
  }

  /* ================= Einführung ================= */
  const ONB = [
    { icon: 'target', t: 'Dein Schießbuch', d: ['Waffen, Training, Munition und Wiederladen an einem Ort.', 'Jeder Termin rechnet Schusszähler, Wartung und Lagerbestand automatisch mit.'] },
    { icon: 'wrench', t: 'Waffen mit Wartungsplan', d: ['Der Assistent fragt Plattform, Angaben, Optik und Pflege ab und legt passende Intervalle an.', 'Optiken, Läufe und Magazine haben eigene Zähler. Abgebautes landet mit seiner Geschichte in der Teilekiste.'] },
    { icon: 'timer', t: 'Training, das zählt', d: ['Termine mit Störungen und Timer-Import aus der Drills-App, dazu Bestzeit und Verlauf je Drill.', 'Scheiben per Foto auswerten: IPSC mit A, C, D und Hit Factor, BDS mit Ringen. Dazu Streukreis in MOA und der Jahresnachweis mit Bedürfnis-Check nach § 14 WaffG.'] },
    { icon: 'gauge', t: 'Lädst du selbst wieder?', ask: 1, d: ['Dann dokumentiert die App jede Ladung mit Quelle und Charge, mit Herstellerladedaten und einem Pulverkatalog. Der Rechner lernt aus deinen Chrono-Messungen.', 'Wenn nicht, blende den Bereich einfach aus. Umstellen kannst du das jederzeit in den Einstellungen.'] },
    { icon: 'chart', t: 'Auswertung und Prognose', d: ['Schuss pro Woche, Kosten pro Monat, Verteilung je Waffe und Kaliber.', 'Die App schätzt aus deinem Tempo, wann Wartung fällig ist und wie lange der Vorrat reicht.'] },
    { icon: 'shield', t: 'Deine Daten gehören dir', d: ['Alles bleibt verschlüsselt auf dem Gerät, ohne Konto, ohne Server und ohne Tracking. Ohne dein Passwort ist nichts lesbar.', 'Über eine verschlüsselte Sync-Datei in ' + CLOUD + ' bleiben ' + DEVICES + ' gleich. Die Versicherungsliste gibt es als PDF.'] }
  ];
  function onboarding() {
    let i = 0;
    const w = document.createElement('div');
    w.className = 'onb';
    const draw = () => {
      const s = ONB[i];
      w.innerHTML = '<div class="onb-card"><div class="onb-tools">' +
        (i ? '<button type="button" data-o="back">Zurück</button>' : '<span></span>') +
        '<button type="button" data-o="skip">Überspringen</button></div>' +
        '<div class="onb-body"><div class="onb-ico">' + I[s.icon] + '</div><h2 tabindex="-1">' + esc(s.t) + '</h2>' + s.d.map((p) => '<p>' + esc(p) + '</p>').join('') + '</div>' +
        '<div class="onb-dots" aria-label="Schritt ' + (i + 1) + ' von ' + ONB.length + '">' + ONB.map((_, k) => '<i class="' + (k === i ? 'on' : '') + '"></i>').join('') + '</div>' +
        (s.ask ? '<button type="button" class="btn onb-next" data-o="next">Ja, ich lade selbst</button><button type="button" class="btn tint onb-alt" data-o="rl0">Nein, ausblenden</button>' :
        '<button type="button" class="btn onb-next" data-o="next">' + (i === ONB.length - 1 ? 'Los geht’s' : 'Weiter') + '</button>') + '</div>';
      $('h2', w).focus({ preventScroll: true });
    };
    const done = () => { META.onboarded = true; saveMeta(); popLayer(w); w.classList.remove('on'); setTimeout(() => w.remove(), 260); };
    w.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-o]');
      if (!b) return;
      if (b.dataset.o === 'back' && i > 0) { i--; draw(); return; }
      if (b.dataset.o === 'skip' || i === ONB.length - 1) { done(); return; }
      if (ONB[i].ask) { const on = b.dataset.o !== 'rl0'; if (on !== RL()) setReload(on).then(() => refresh()); }
      i++; draw();
    });
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Einführung');
    document.body.appendChild(w);
    pushLayer(w);
    draw();
    requestAnimationFrame(() => w.classList.add('on'));
  }

  /* ================= Neu in dieser Version =================
     Nach einem Update erscheint einmal eine kurze Übersicht. Neueste Version zuerst. */
  const CHANGES = [
    { v: '3.30.0', items: [
      { ic: 'sparkle', t: 'Glasoptik und neues App-Symbol', w: 'Einstellungen → Darstellung', d: 'Wähle hell, dunkel oder die Darstellung deines Geräts. Auf breiten Bildschirmen zeigt die Übersicht mehr auf einen Blick.', go: 'settings' },
      { ic: 'search', t: 'Schneller zum Eintrag', w: 'Übersicht und Training', d: 'Durchsuche dein Schützenbuch mit Strg oder ⌘ und K. In der Terminliste kannst du nach Jahr filtern und direkt nach Ort oder Notiz suchen.' }
    ] },
    { v: '3.29.0', items: [
      { ic: 'minus', t: 'Verbrauch ohne Termin', w: 'Lager → Munition → Sorte', d: 'Weißt du nicht mehr, in welchem Training du was geschossen hast? Trag die Menge direkt aus. Sie zählt für den Bestand und die Schusszahl der Waffe (Wartung), aber nicht als Schießtag im Bedürfnis-Nachweis.', ex: 'Beispiel: 422 Patronen GECO mit der CZ ausbuchen, Notiz „Trainings Herbst“.' }
    ] },
    { v: '3.28.0', items: [
      { ic: 'stack', t: 'Selbst geladene Munition aus Komponenten', w: 'Lager → Munition', d: 'Legst du eine Sorte als Wiederladung an, lädst du direkt danach die erste Charge: Ladung wählen, Pulver, Geschosse, Zündhütchen und neue Hülsen aus dem Lager. Die App bucht sie ab und rechnet Kosten für die Charge und pro Schuss.', ex: 'Weitere Chargen über „Charge laden“ in der Sorte. ✕ an einer Charge löscht sie und bucht die Komponenten zurück, bei teils verschossenen nur für den Rest.' },
      { ic: 'box', t: 'Mindestbestand für Komponenten', w: 'Lager → Komponenten → Bearbeiten', d: 'Fällt Pulver, Geschoss oder Zündhütchen darunter, steht es auf der Startseite unter „Vorrat knapp“. Beim Laden einer Charge siehst du es schon vorher.' }
    ] },
    { v: '3.27.0', items: [
      { ic: 'shield', t: 'Speichern abgesichert', w: 'Überall', d: 'Verliert iOS die Verbindung zum Speicher der App (ein bekannter Fehler), verbindet sie sich neu. Klappt das nicht, hält sie die Änderung verschlüsselt fest und trägt sie nach dem Neustart ein. Beim Start zeigt sie dann einen Hinweis statt einer scheinbar leeren App.' },
      { ic: 'swap', t: 'Sync führt besser zusammen', w: 'Einstellungen → Laden', d: 'Hast du denselben Eintrag auf zwei Geräten geändert, gehen Käufe, Wartung oder Läufe nicht mehr verloren. Die App vereint sie und sagt dir, was sie zusammengeführt hat.', ex: 'Beispiel: Kauf am Mac eingebucht, Bestand am Handy korrigiert – nach dem Laden ist beides da.' },
      { ic: 'image', t: 'Schneller Start mit vielen Fotos', w: 'Beim Öffnen', d: 'Fotos liegen jetzt getrennt und werden erst geladen, wenn du sie ansiehst. Mit vielen Trefferbildern startet die App deutlich schneller und braucht weniger Arbeitsspeicher. Beim ersten Start räumt sie dafür einmal um.' }
    ] },
    { v: '3.26.0', items: [
      { ic: 'shield', t: 'Entsperren mit Face ID, Touch ID oder Fingerabdruck', w: 'Einstellungen → Sicherheit', d: 'Die App legt dafür einen Passkey an. Gleich nach diesem Hinweis fragt sie einmal, ob du das nutzen willst. Dein Passwort bleibt gültig, für neue Geräte und die Sync-Datei brauchst du es weiter.', ex: 'Voraussetzung: iPhone/iPad ab iOS 18.4 bzw. Mac ab macOS 15 mit iCloud-Schlüsselbund, oder Android mit Chrome und Google Passwortmanager.', go: 'settings' }
    ] },
    { v: '3.25.0', items: [
      { ic: 'doc', t: 'Trainingsbibliothek', w: 'Training → Bibliothek', d: 'Fertige Trainingspläne und über 30 Übungen nach Profis wie Christian Sailer, Eric Grauffel, JJ Racaza und Ben Stoeger, dazu Grundlagen und BDS-Disziplinen. Jeder Plan zeigt Schuss, Dauer und Schuss pro Stunde.', ex: 'Beispiel: „IPSC Grundlagen“ öffnen und „Termin mit diesem Plan anlegen“ tippen. Ablauf und Schusszahl stehen dann schon im Termin.', go: 'goLib' },
      { ic: 'plus', t: 'Eigene Pläne und Übungen', w: 'Bibliothek → Plus oben rechts', d: 'Übungen zu eigenen Plänen zusammenstellen oder eine Vorlage mit „Anpassen“ kopieren und ändern.', ex: 'Beispiel: Bei einer Übung „Zu Plan hinzufügen“ tippen.' },
      { ic: 'sparkle', t: 'Dieser Hinweis', w: 'Einstellungen → Neu in dieser Version', d: 'Nach jedem Update erscheint diese kurze Übersicht einmal. Später findest du sie in den Einstellungen.' }
    ] },
    { v: '3.24.0', items: [
      { ic: 'lock', t: 'Daten verschlüsselt, App mit Passwort', w: 'Beim Start · Einstellungen → Sicherheit', d: 'Alles liegt verschlüsselt auf dem Gerät, auch die Sync-Datei. Die App sperrt sich im Hintergrund, das Schloss oben auf der Übersicht sperrt sofort.', ex: 'Beispiel: Neues Gerät beim ersten Start mit „Mit Sync-Datei einrichten“ und demselben Passwort einrichten.', go: 'settings' }
    ] },
    { v: '3.23.0', items: [
      { ic: 'camera', t: 'Scheibe per Foto auswerten', w: 'Training → Scheiben', d: 'IPSC (A, C, D, Hit Factor) und BDS 25 m Präzision (Ringe, Innenzehner). Die App findet die Löcher, du korrigierst per Tippen.', go: 'goTgt' },
      { ic: 'bullet', t: 'Wiederladen ausblendbar', w: 'Einstellungen → Bereiche', d: 'Wer nicht selbst lädt, blendet Tab Laden, Komponenten und Pulverkatalog aus. Chrono liegt dann im Lager.' }
    ] }
  ];
  const verNum = (v) => String(v || '0').split('.').map((x) => +x || 0).reduce((a, x) => a * 1000 + x, 0);
  function newsSheet(list) {
    if (!list || !list.length) return;
    openSheet({
      title: 'Was ist neu',
      render: () => '<p class="tl-desc" style="margin-top:6px">' + (list.length === 1 ? 'Das ist neu in Version ' + list[0].v + ':' : 'Seit deinem letzten Update ist Folgendes neu:') + '</p>' + list.map((c) => sec('Version ' + c.v) + '<div class="news">' + c.items.map((x) =>
        '<div class="news-i"><span class="ico acc">' + (I[x.ic] || I.sparkle) + '</span><div><b>' + esc(x.t) + '</b><span class="news-w">' + esc(x.w) + '</span><p>' + esc(x.d) + '</p>' + (x.ex ? '<p class="news-ex">' + esc(x.ex) + '</p>' : '') +
        (x.go ? '<button type="button" class="link" data-act="' + esc(x.go) + '">Ansehen</button>' : '') + '</div></div>').join('') + '</div>').join('') +
        '<div class="btns one"><button type="button" class="btn" data-news-ok>Alles klar</button></div>',
      mount: (root, e) => root.addEventListener('click', (ev) => { if (ev.target.closest('[data-news-ok]')) closeSheet(e); })
    });
  }
  /* Einmal nach einem Update zeigen; bei neuer Installation still merken. */
  function newsCheck() {
    const seen = META.seenVersion;
    if (seen === VERSION) return;
    let hasData = false;
    M.forEach((r) => { if (!r.del && r.t !== 'cfg') hasData = true; });
    META.seenVersion = VERSION;
    saveMeta();
    if (!seen && !hasData) return;
    const list = CHANGES.filter((c) => verNum(c.v) <= verNum(VERSION) && (!seen || verNum(c.v) > verNum(seen))).slice(0, 3);
    if (list.length) setTimeout(() => newsSheet(list), 450);
  }

  /* ================= Aktionen ================= */
  const A = {
    settings, history: historySheet, analytics, gallery, insurance: () => { insurancePdf().catch((e) => { console.error(e); info('PDF nicht möglich', e && e.message ? e.message : String(e)); }); },
    onboarding,
    newSes: () => sesForm(),
    clearTraining: () => { trainYear = trainQuery = UI.trainGun = ''; saveUI(); renderView(); },
    allSessions: () => {
      UI.trainSeg = 'list'; trainYear = trainQuery = UI.trainGun = '';
      saveUI(); location.hash = '#training';
    },
    goLib: () => { closeAllSheets(); UI.trainSeg = 'lib'; UI.libSeg = 'plans'; saveUI(); if (location.hash === '#training') renderView(); else location.hash = '#training'; },
    goTgt: () => { closeAllSheets(); UI.trainSeg = 'groups'; saveUI(); if (location.hash === '#training') renderView(); else location.hash = '#training'; },
    news: () => newsSheet(CHANGES.slice(0, 3)),
    libSeg: (v) => { UI.libSeg = v; saveUI(); renderView(); },
    libCat: (v) => { UI.libCat = v; saveUI(); renderView(); },
    tlDrill: (id) => showDrill(id),
    tlPlan: (id) => showPlan(id),
    tlNew: () => tlNewMenu(),
    tlDrillNew: () => { closeAllSheets(); drillForm(); },
    tlPlanNew: () => { closeAllSheets(); planForm(); },
    tlAddTo: (id) => tlAddTo(id),
    tlPlanCopy: (id) => { const p = tlPlan(id); if (p) planForm(null, p); },
    tlDrillSes: (id) => { const d = tlDrill(id); if (d) tlStartSes(d.n, [tlBlock({ d: id, reps: +d.reps || 1, min: +d.min || 0 })], ''); },
    tlPlanSes: (id) => { const p = tlPlan(id); if (p) tlStartSes(p.n, tlTotals(p).bl, id); },
    editSes: (id) => { const s = G(id); if (s) sesForm(s); },
    showSes, timerImport, manRun: manualRun, delRun, editRun,
    drill: (k, gid) => drillSheet(k, gid || ''),
    drillGoal: (k, gid) => drillGoal(k, gid || ''),
    perfGun: (id) => { UI.perfGun = id || ''; saveUI(); renderView(); },
    perfOpen: () => { UI.trainSeg = 'perf'; saveUI(); if (location.hash === '#training') { closeAllSheets(); MEMO.clear(); renderView(); window.scrollTo(0, 0); } else location.hash = '#training'; },
    newGrp: () => grpForm(),
    newGrpFor: (sid) => { const s = G(sid); if (!s) return; const x = sesGuns(s)[0] || {}; grpForm(null, { sid, date: s.date, gid: G(x.gid) ? x.gid : '', aid: G(x.aid) ? x.aid : '' }); },
    showGrp,
    showTgt,
    tgtNew: () => tgtNew(),
    tgtNewFor: (sid) => { const s = G(sid); if (!s) return; const x = sesGuns(s)[0] || {}; tgtNew({ sid, date: s.date, gid: G(x.gid) ? x.gid : '', aid: G(x.aid) ? x.aid : '' }); },
    tgtHits: (id) => tgtEditHits(id),
    newGun: () => gunWizard(),
    quickAR: () => gunWizard(AR_PRESET),
    showGun,
    addPart: (gid) => partForm(gid),
    editPart: (gid, pid) => partForm(gid, pid),
    svc,
    maint: (gid) => maintSheet(gid),
    maintPick,
    newKit: () => newKit(''),
    newKitFor: (gid) => newKit(gid),
    showKit,
    optCat: (u) => opticCatalog({ u: u === 'K' || u === 'L' ? u : 'A' }),
    optInfo: (id) => opticSheet(OPTICS_BY_ID.get(id)),
    search: () => searchSheet(),
    gunCat: () => gunCatalog({}),
    gunCatInfo: (id) => gunCatSheet(GUNS_BY_ID.get(id)),
    optFit: (gid) => { const g = G(gid), c = gunCatOf(g); if (c) opticCatalog({ u: optUseFor(g.kind), gun: { cat: c, name: g.name }, fitOnly: true }); },
    zeroNew: (kid) => zeroForm(kid),
    zeroEdit: (kid, zid) => zeroForm(kid, zid),
    batSwap, magSvc,
    unmount: (kid) => unmountKit(kid),
    mountPick,
    mountFromBin,
    viewPhoto,
    newAmmo: () => ammoForm(),
    showAmmo, buy: buyForm, corr: corrForm, delBuy, offAmmo: offForm, delOff,
    newComp: () => compForm(),
    showComp,
    newLoad: () => loadForm(),
    pwCat: () => pwCatalog({}),
    newCalc: () => calcForm(),
    showCalc, ibLadder: ibLadderForm, ibOwn: ibOwnFit, ibUseOwn: ibToggleOwn,
    calcFromLoad: (lid) => { const l = G(lid); if (!l) return; const kc = ibCalFor(l.cal), pw = ibPwFor(l.powder); calcForm(null, { cal: kc ? kc.key : '9luger', bmaker: l.bullet, btyp: 'fmj', gr: l.gr, pw: pw ? pw.id : '', charge: l.charge, col: l.oal }); },
    showLoad, batch: (lid) => batchForm(lid), batchAmmo: (aid) => batchForm(null, { aid }), undoBatch,
    newChr: (lid) => chrForm(null, lid),
    showChr,
    newBrass: () => brassForm(),
    editBrass: (id) => { const b = G(id); if (b) brassForm(b); },
    seg: (key, val) => { if (['trainSeg', 'lagerSeg', 'ladenSeg', 'waffenSeg'].indexOf(key) < 0) return; UI[key] = val; saveUI(); MEMO.clear(); renderView(); },
    allGuns: () => { UI.waffenSeg = 'guns'; saveUI(); location.hash = '#waffen'; },
    chart: (i) => {
      const buttons = $$('.summary-chart .chart button');
      const active = buttons[+i];
      if (!active) return;
      UI.chartSel = +i;
      saveUI();
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === active)));
      const readout = $('.summary-chart .chart-read');
      $('b', readout).textContent = n0(active.dataset.rounds);
      $('em', readout).textContent = 'Schuss · ' + plural(+active.dataset.count, 'Termin', 'Termine');
      $('small', readout).textContent = active.dataset.month;
    },
    trainGun: (id) => { UI.trainGun = id || ''; saveUI(); renderView(); },
    nwYear: (y) => { UI.nwYear = +y; saveUI(); renderView(); },
    anaRange: (r) => { UI.anaRange = r; saveUI(); refreshSheets(); },
    shareNw: () => shareText(nachweisText()),
    copyNw: () => copyText(nachweisText()),
    exportData, importFile,
    importText: importTextForm,
    discs: discForm,
    reset: resetAll,
    lockNow: () => lockNow(),
    pkOn: () => pkSetup(),
    pkOff: () => pkRemove(),
    changePw: () => changePasswordForm(),
    lockAfter: () => { const i = LOCK_OPTS.findIndex((o) => o[0] === lockAfter()); META.lockAfter = LOCK_OPTS[(i + 1) % LOCK_OPTS.length][0]; saveMeta(); refreshSheets(); },
    toggleReload: () => { const on = !RL(); setReload(on).then(() => { if (!on && location.hash === '#laden') location.hash = '#start'; refresh(); toast(on ? 'Wiederladen eingeblendet' : 'Wiederladen ausgeblendet'); }); },
    togglePhotos: () => { META.syncPhotos = META.syncPhotos === false; saveMeta(); refreshSheets(); toast(META.syncPhotos ? 'Fotos werden mitgesichert' : 'Fotos bleiben auf diesem Gerät'); },
    expenses: () => expensesSheet(),
    expNew: () => expForm(null),
    expEdit: (id) => { const e = G(id); if (e) expForm(e); },
    hideInstall: () => { UI.hideInstall = true; saveUI(); renderView(); },
    installApp: async () => { const e = window.__bip; if (!e) return; window.__bip = null; try { e.prompt(); await e.userChoice; } catch (err) { /* abgebrochen */ } renderView(); }
  };

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const parts = el.dataset.act.split(':');
    const fn = Object.prototype.hasOwnProperty.call(A, parts[0]) && A[parts[0]];
    if (!fn || !window.__SB.ready) return;
    ev.preventDefault();
    ev.stopPropagation();
    fn.apply(null, parts.slice(1));
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.isComposing || ev.defaultPrevented) return;
    if (ev.target.matches && ev.target.matches('.seg [role="tab"],.seg [role="radio"]') &&
        ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) {
      ev.preventDefault();
      const options = $$('button:not(:disabled)', ev.target.closest('.seg'));
      const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? options.length - 1 :
        (options.indexOf(ev.target) + (ev.key === 'ArrowLeft' ? -1 : 1) + options.length) % options.length;
      const target = options[next];
      target.click();
      const current = target.isConnected ? target : $('.band [aria-selected="true"]');
      if (current) current.focus({ preventScroll: true });
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'k' && window.__SB.ready && !layers.length) {
      ev.preventDefault(); searchSheet(); return;
    }
    if (ev.key === 'Tab' && layers.length) {
      const active = layers[layers.length - 1].el;
      const focusable = $$('button, input, select, textarea, a[href], summary, [tabindex]', active)
        .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
      const idx = focusable.indexOf(document.activeElement);
      if (focusable.length && (idx === -1 || (ev.shiftKey ? idx === 0 : idx === focusable.length - 1))) {
        ev.preventDefault(); focusable[ev.shiftKey ? focusable.length - 1 : 0].focus();
      }
      return;
    }
    if (ev.key !== 'Escape') return;
    if (ALERT) { ALERT(); return; }
    const passkeyCancel = $('.alert-wrap:not([inert]) [data-x]');
    if (passkeyCancel) { passkeyCancel.click(); return; }
    const v = document.querySelector('.viewer.on');
    if (v) { v.querySelector('[data-v="close"]').click(); return; }
    if ($('.onb:not([inert])')) { $('.onb [data-o="skip"]').click(); return; }
    const top = SHEETS[SHEETS.length - 1];
    if (top) { ev.preventDefault(); $('[data-sheet="left"]', top.wrap).click(); }
  });
  $('#tabbar').addEventListener('click', (ev) => {
    const a = ev.target.closest('a[data-tab]');
    if (a && a.dataset.tab === curTab()) {
      ev.preventDefault();
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  });
  /* Android/Chrome: Installationsangebot abfangen und als Knopf im Hinweis anbieten. */
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bip = e; if (window.__SB.ready && !UI.hideInstall) renderView(); });
  window.addEventListener('appinstalled', () => { window.__bip = null; UI.hideInstall = true; saveUI(); if (window.__SB.ready) renderView(); });
  window.addEventListener('hashchange', () => { if (!window.__SB.ready) return; closeAllSheets(); MEMO.clear(); renderView(); window.scrollTo(0, 0); });

  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker:', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Neue Version installiert', 'Neu laden', () => location.reload()); });
  }

  /* Gerätespeicher beim Start nicht erreichbar (iOS-Fehler „Connection to Indexed Database server lost“). */
  function storageErrorScreen(e) {
    const w = lockScreenEl('<div class="lock-ico">' + I.warn + '</div><h2>Speicher nicht erreichbar</h2>' +
      '<p>Die App konnte deine lokalen Daten nicht vollständig öffnen.</p>' +
      '<p>Schließe sie ganz und öffne sie erneut. Lösche keine Browserdaten. Prüfe bei Bedarf deine letzte Sync-Datei auf einem anderen Gerät.</p>' +
      '<button type="button" class="btn" data-retry>Erneut versuchen</button>' +
      '<p class="lock-hint" style="margin-top:14px">' + esc((e && e.cause && (e.cause.name + ': ' + e.cause.message)) || (e && e.message) || '') + '</p>');
    w.querySelector('[data-retry]').addEventListener('click', () => location.reload());
  }
  window.addEventListener('unhandledrejection', (ev) => { if (ev.reason && ev.reason.sbShown) ev.preventDefault(); });
  async function boot() {
    syncLayers();
    registerSW();
    if (!location.hash) history.replaceState(null, '', '#start');
    if (!(window.crypto && crypto.subtle && window.isSecureContext !== false)) {
      $('#view').innerHTML = '<div class="wrap"><p style="padding:24px 4px;font-size:17px">Dieser Browser kann hier nicht verschlüsseln. Bitte die App über https in Safari oder Chrome öffnen.</p></div>';
      return;
    }
    let rows = [], vinfo = null, adopted = null;
    /* Ist der Speicher nicht erreichbar, nicht so tun, als wäre die App leer: sonst sähe es aus wie ein Neustart ohne Daten. */
    try {
      await Store.open();
      META = (await Store.loadMeta()) || {};
      rows = (await Store.allRecords()).filter((r) => r && r.id);
      vinfo = await Store.loadVault();
    } catch (e) { console.error(e); storageErrorScreen(e); return; }
    if (!vinfo && rows.some(isEncRow)) {
      storageErrorScreen(new Error('Die gespeicherten Schlüsseldaten konnten nicht geladen werden.'));
      return;
    }
    /* Automatische Tests setzen ihr Passwort vorab; sonst fragt die App. */
    const testPw = window.__SB_TEST_PW;
    let usedPw = null;
    if (!vinfo) {
      const hasData = rows.some((r) => r.ct || (!r.del && r.t !== 'cfg'));
      if (testPw) { const v = await vaultCreate(testPw); Vault.key = v.key; Vault.info = v.info; await Store.saveVault(v.info); }
      else { const r = await setupScreen(hasData); adopted = r.adopted || null; usedPw = r.pw || null; }
    } else if (testPw) { Vault.key = await vaultOpen(vinfo, testPw); Vault.info = vinfo; }
    else usedPw = (await unlockScreen(vinfo)).pw || null;
    const plain = [];
    const dec = await Promise.all(rows.map((row) => (isEncRow(row) ? decRec(row).catch((e) => { console.error('Eintrag nicht lesbar', row.id, e); return null; }) : Promise.resolve(row))));
    if (dec.some((r) => !r || !r.id)) {
      storageErrorScreen(new Error('Einträge konnten nicht gelesen werden. Die Daten bleiben unverändert.'));
      return;
    }
    dec.forEach((r, i) => { if (r && r.id) { M.set(r.id, r); if (!isEncRow(rows[i])) plain.push(r); } });
    /* Einträge aus älteren Versionen liegen im Klartext: jetzt verschlüsselt neu schreiben. */
    if (plain.length) {
      try { await Store.putRecords(plain); toast(plural(plain.length, 'Eintrag', 'Einträge') + ' verschlüsselt'); }
      catch (e) { console.error(e); toast('Verschlüsseln fehlgeschlagen – ist der Gerätespeicher voll?'); }
    }
    /* Was beim letzten Mal nicht in den Speicher kam, jetzt nachtragen. */
    if (pendingLoad().length) {
      try { const n = await pendingFlush(); if (n) toast(plural(n, 'Änderung', 'Änderungen') + ' nachgetragen'); }
      catch (e) { console.error(e); toast('Zwischengespeicherte Änderungen konnten noch nicht eingetragen werden'); }
    }
    /* Fotos aus älteren Versionen: großes Bild einmalig in den Blob-Speicher verschieben (schnellerer Start). */
    const inline = [];
    M.forEach((r) => { if (isBigPhoto(r)) inline.push(r); });
    if (inline.length) {
      try { for (let i = 0; i < inline.length; i += 20) await Store.putRecords(inline.slice(i, i + 20)); }
      catch (e) { console.error('Fotos verschieben', e); }
      PHOTO_CACHE.clear();
    }
    Store.cleanBlobs().catch((e) => console.error('Bilder aufräumen', e));
    if (!META.dev) { META.dev = nid(); saveMeta(); }
    if (adopted) { try { await doImport(adopted, { quiet: true }); toast('Sync-Datei geladen'); } catch (e) { if (!e.sbShown) info('Laden fehlgeschlagen', e.message || String(e)); } }
    initAutoLock();
    renderView();
    window.__SB.ready = true;
    syncLayers();
    if (!META.onboarded && !live('gun').length && !live('ses').length) onboarding();
    newsCheck();
    pkOffer(usedPw);
    usedPw = null;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  // Für automatische Tests
  window.__SB = { save, beduerfnis, addMonths, addDays, today, gunFrom, IB, ibFit, ibRun, ibPrior, ibOwnPts, ibCoef, IB_PW, IB_CAL, IB_LD, M, UI, META: () => META, parseNum, parseCSV, guessCols, buildRuns, mergePayload, chrStats, partState, partDue, gunRounds, gunRoundsAt, kitRounds, ammoStock, compStock, unitCost, nachweisText, syncPayload, doImport, grpStats, forecastItems, openSyncText, tlTotals, tlPlan, tlDrill, TGT, tgtScore, tgtHomog, hApply, tgtRectify, tgtDetect, tgtAutoBds, tgtNew, tgtLoad, tgtFind, tgtForm, tgtRefine, tgtState: () => TGT_ST, polyOffset, TGT_IPSC_CARD };

  boot();

})();
