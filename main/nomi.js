'use strict';
/**
 * Nomi e sigle che la ricerca normale di local-catalog.js non trova: si usa quando quella fallisce,
 * così la posizione di partenza c'è anche senza internet. Nessun file nuovo: le posizioni sono quelle
 * dei cataloghi già inclusi. In ordine:
 *  1. nomi comuni che mancano nei cataloghi (NAMES), ricondotti a una sigla;
 *  2. sigle dei cataloghi inclusi: Collinder, Melotte, Trumpler, Stock, Palomar, Terzan, Abell, HCG, Arp,
 *     UGC, PGC, ESO, MCG, CGCG, HH, resti di supernova, stelle con un nome, HIP;
 *  3. pochi oggetti famosi assenti da tutti i cataloghi (EXTRA), con la posizione J2000;
 *  4. sigle che contengono le coordinate galattiche: PN G080.1-06.5, SNR G65.3+5.7 (precisione 0,1°).
 */
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const rad = Math.PI / 180;

/** Oggetti che nessun catalogo incluso contiene: sigle, posizione J2000 (gradi), tipo. */
const EXTRA = [
  [['PK 80-6.1', 'CRL 2688', 'AFGL 2688', 'RAFGL 2688', 'V1610 Cyg'], 315.5761, 36.6936, 'pA*'],   // Nebulosa Uovo
  [['PK 10+18.2', 'Minkowski 2-9', 'M 2-9', 'PN G010.8+18.0'], 256.4096, -10.1428, 'PN'],
  [['Minkowski 1-92', 'M 1-92'], 294.0787, 29.5472, 'pA*'],
  [['ESO 172-7', 'Nebulosa Boomerang'], 191.1917, -54.5203, 'pA*'],
  [['HD 44179', 'V777 Mon'], 94.9926, -10.6374, 'pA*'],                                            // Rettangolo Rosso
  [['OH 231.8+4.2', 'QX Pup'], 115.5700, -14.7144, 'pA*'],                                         // Calabash
  [['Ou4', 'Outters 4'], 317.95, 59.98, 'PN'],                                                      // Calamaro
  [['WR 134', 'HD 191765'], 302.5593, 36.1757, 'WR*'],
  [['WR 124', 'M1-67', 'Sh2-80'], 287.8789, 16.8610, 'WR*'],
  [['QSO J2237+0305', 'Croce di Einstein'], 340.1258, 3.3584, 'QSO'],
  [['3C 273'], 187.2779, 2.0524, 'QSO'],
  [['PGC 54559'], 229.3105, 21.5853, 'G'],                                                         // Oggetto di Hoag
  [['Simeis 57', 'DWB 111'], 304.03, 43.68, 'HII'],                                                // Elica del Cigno
  [['Cr 399', 'Collinder 399'], 291.35, 20.18, 'OCl'],                                             // Attaccapanni
  [['Rho Ophiuchi', 'ρ Oph', 'LDN 1688'], 246.5, -23.8, 'Cld']
];

/** Nome comune (italiano o inglese) → sigla. Il confronto ignora maiuscole, accenti, articoli e "nebulosa", "ammasso"… */
const NAMES = {
  'PK 80-6.1': 'Uovo, Egg, Cygnus Egg', 'ESO 172-7': 'Boomerang', 'HD 44179': 'Rettangolo Rosso, Red Rectangle', 'OH 231.8+4.2': 'Calabash, Zucca, Rotten Egg, Uovo Marcio',
  'M 2-9': 'Farfalla di Minkowski, Minkowski Butterfly, Ali di farfalla, Twin Jet', 'M 1-92': 'Impronta, Minkowski Footprint, Footprint', 'PN G075.5+01.7': 'Bolla di sapone, Soap Bubble',
  'PN G164.8+31.1': 'Jones 1, Jones-Emberson 1, Headphones, Cuffie', 'NGC 7662': 'Blue Snowball', Ou4: 'Calamaro, Squid, Giant Squid, Calamaro gigante',
  'IC 443': 'Medusa, Jellyfish', 'NGC 6960': 'Velo Ovest, Western Veil, Scopa della strega, Witch Broom', 'NGC 6992': 'Velo Est, Eastern Veil',
  'SNR G074.0-08.5': 'Veil, Cygnus Loop, Anello del Cigno', 'NGC 6979': 'Triangolo di Pickering, Pickering Triangle, Pickering', 'SNR G180.0-01.7': 'Spaghetti, Spaghetto', 'SNR G111.7-02.1': 'Cas A',
  'NGC 6543': 'Gatto, Cat Eye', 'NGC 1909': 'Witch Head', 'NGC 2264': 'Cono, Cone', 'NGC 2359': 'Thor, Thor Helmet, Duck, Anatra', 'NGC 281': 'Pac-Man', 'Sh2-261': 'Lower, Lower Nebula', 'NGC 6888': 'WR 136',
  'NGC 7822': 'Cederblad 214, Ced 214', 'IC 1396': 'Proboscide, Elephant Trunk, Proboscide di elefante, Tr 37, Trumpler 37', 'IC 1805': 'Melotte 15, Mel 15', 'NGC 3372': 'Eta Carinae, Eta Car',
  M16: 'Pilastri della creazione, Pillars of Creation', 'NGC 6188': 'Dragone, Dragoni di Ara, Dragons of Ara, Fighting Dragons, Rim', 'NGC 3576': 'Statua della Liberta, Statue of Liberty', 'NGC 6334': 'Zampa di gatto, Cat Paw',
  'NGC 6357': 'Aragosta, Lobster, Guerra e pace', 'Sh2-264': 'Lambda Orionis, Angelfish, Testa di Orione', 'Sh2-276': 'Barnard Loop', 'Sh2-106': 'Celestial Snow Angel',
  'LDN 1235': 'Squalo, Shark, Dark Shark', B150: 'Cavalluccio Marino, Seahorse', 'vdB 141': 'Ghost, Fantasma', 'Rho Ophiuchi': 'Rho Oph, Nube di Rho Ophiuchi',
  M65: 'Tripletto del Leone, Leo Triplet', M86: 'Markarian, Catena di Markarian, Markarian Chain', 'HCG 92': 'Stephan, Quintetto di Stephan', 'NGC 4038': 'Antenne, Antennae', 'NGC 4676': 'Topi, Mice',
  'NGC 4656': 'Mazza da hockey, Hockey Stick', 'NGC 4565': 'Needle', 'IC 342': 'Hidden, Nascosta', 'UGC 1810': 'Rosa, Rose, Arp 273', 'PGC 2248': 'Ruota di carro, Cartwheel', 'PGC 54559': 'Hoag, Oggetto di Hoag, Hoag Object',
  'UGC 10214': 'Girino', 'NGC 5907': 'Scheggia, Splinter, Knife Edge', 'NGC 3628': 'Hamburger', 'QSO J2237+0305': 'Einstein Cross', 'Abell 426': 'Perseo', 'Abell 1656': 'Coma, Chioma',
  'UGC 5470': 'Leo I', 'UGC 6253': 'Leo II', 'Cr 399': 'Attaccapanni, Coathanger, Gruccia, Brocchi, Ammasso di Brocchi', 'NGC 7008': 'Fetus, Feto', 'Simeis 57': 'Propeller, Elica del Cigno',
  'NGC 192': 'HCG 7', 'NGC 529': 'HCG 10', 'NGC 835': 'HCG 16', 'NGC 1741': 'HCG 31', 'NGC 3187': 'HCG 44, Hickson 44', 'NGC 4169': 'HCG 61, Hickson 61', 'NGC 5353': 'HCG 68, Hickson 68', 'NGC 6978': 'HCG 88', 'NGC 7173': 'HCG 90', 'NGC 7549': 'HCG 93',
  Iadi: 'Hyades, Melotte 25, Mel 25', 'Melotte 111': 'Chioma ammasso stellare, Coma Star Cluster', 'NGC 1502': 'Kemble, Cascata di Kemble, Kemble Cascade'
};

const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’\-]/g, ' ').replace(/[^a-z0-9.+ ]/g, ' ')
  .replace(/\b(il|lo|la|le|gli|i|l|the|di|del|della|dello|dell|delle|dei|d|s|grande|nebulosa|nebula|galassia|galassie|galaxy|galaxies|ammasso|cluster|resto|supernova)\b/g, ' ').replace(/\s+/g, ' ').trim();

const PREFIX = [[/^(COLLINDER|CR|COL)(?=\d)/, 'CR'], [/^(MELOTTE|MEL)(?=\d)/, 'MEL'], [/^(TRUMPLER|TR)(?=\d)/, 'TR'], [/^(PALOMAR|PAL)(?=\d)/, 'PAL'], [/^(TERZAN|TER)(?=\d)/, 'TER'],
  [/^(RUPRECHT|RUP)(?=\d)/, 'RUP'], [/^(ABELL|ACO)(?=\d)/, 'A'], [/^(HICKSON|HCG)(?=\d)/, 'HCG'], [/^(HERBIGHARO|HH)(?=\d)/, 'HH'], [/^(MINKOWSKI)(?=\d)/, 'M'], [/^SNRG(?=\d)/, 'G'], [/^PN(G?)(?=\d)/, 'PNG'],
  [/^HUBBLE(?=\d)/, 'HB'], [/^(CEDERBLAD|CED)(?=\d)/, 'CED'], [/^(LEDA|PGC)(?=\d)/, 'PGC']];
/** Sigla per il confronto: senza spazi né zeri iniziali, con il trattino ("M 2-9" non è M29). */
function key(s) {
  let k = String(s || '').toUpperCase().replace(/[−–]/g, '-').replace(/[\s_]/g, '').replace(/^HERBIG-HARO/, 'HH').replace(/^([A-Z]{2,})-(?=\d)/, (m, p) => (/^(MCG|FP|PHR)$/.test(p) ? m : p));
  for (const [re, to] of PREFIX) k = k.replace(re, to);
  return k.replace(/(^|[^\d.])0+(?=\d)/g, '$1');
}

function read(file) { try { return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')); } catch (_) { return null; } }

let cache = null;
function index() {
  if (cache) return cache;
  const codes = new Map(); const pk = new Map(); const names = new Map(); const shown = new Map();
  const addPk = (k, o) => pk.set(k, pk.has(k) ? null : o);
  const add = (n, o) => { const k = key(n); if (k && !codes.has(k)) codes.set(k, o); };
  const put = (list, name, ra, de, type) => { if (!Number.isFinite(ra) || !Number.isFinite(de)) return; const o = { name, raDeg: ra, decDeg: de, otype: type }; for (const n of list) if (n) add(n, o); };
  for (const [list, ra, de, type] of EXTRA) {
    put(list, list[0], ra, de, type);
    for (const n of list) { const m = key(n).match(/^PK(\d+)([+-])(\d+)/); if (m) addPk(m[1] + m[2] + m[3], { name: list[0], raDeg: ra, decDeg: de, otype: type }); }
  }
  const cl = require('./cluster-catalog.js').load();
  for (const [list, type] of [[cl.open, 'OCl'], [cl.globular, 'GCl'], [cl.galaxies, 'ClG']]) for (const c of list) put([c.name, ...c.aliases], c.name, c.raDeg, c.decDeg, type);
  for (const s of (read('resti-supernova.json') || {}).snr || []) put([s.g, ...(s.a || [])], s.c || s.g, s.ra, s.de, 'SNR');
  for (const p of (read('nebulose-planetarie.json') || {}).planetarie || []) {
    put([p.n, `PN G${p.g}`, ...(p.a || [])], p.n, p.ra, p.de, 'PN');
    // Numero PK (Perek e Kohoutek 1967): longitudine e latitudine galattiche troncate al grado. Vale solo se è una sola.
    const m = String(p.g).match(/^(\d+)\.\d+([+-])(\d+)/); if (m) addPk(`${+m[1]}${m[2]}${+m[3]}`, { name: p.n, raDeg: p.ra, decDeg: p.de, otype: 'PN' });
  }
  for (const h of (read('oggetti-hh.json') || {}).hh || []) put([`HH ${h.n}`], `HH ${h.n}`, h.ra, h.de, 'HH');
  for (const g of (read('galassie-arp.json') || {}).galassie || []) put([`Arp ${g[0]}`], `Arp ${g[0]}`, g[2], g[3], 'G');
  for (const [n, , ra, de] of (read('oggetti-ngc.json') || {}).oggetti || []) if (!/^(NGC|IC)/.test(n)) put([n], n, ra, de, null);
  for (const [n, ra, de] of (read('galassie-vicine.json') || {}).galassie || []) put([n], n, ra, de, 'G');
  for (const g of (read('galassie-extra.json') || {}).galassie || []) put([g[0], g[9] ? `PGC ${g[9]}` : null], g[0], g[1], g[2], 'G');
  try {
    for (const s of require('../src/models/stelle.js').NOMI || []) { put([`HIP ${s[3]}`], s[0], s[4], s[5], '*'); if (!names.has(plain(s[0]))) names.set(plain(s[0]), { raDeg: s[4], decDeg: s[5], name: s[0], otype: '*' }); }
  } catch (_) { /* elenco facoltativo */ }
  for (const [code, list] of Object.entries(NAMES)) for (const n of list.split(',')) { names.set(plain(n), code); shown.set(plain(n), [n.trim(), code]); }
  cache = { codes, pk, names, shown };
  return cache;
}

/** Coordinate galattiche → equatoriali J2000 (gradi). */
function fromGalactic(l, b) {
  const x = Math.cos(b * rad) * Math.cos(l * rad); const y = Math.cos(b * rad) * Math.sin(l * rad); const z = Math.sin(b * rad);
  const X = -0.0548755604 * x + 0.4941094279 * y - 0.8676661490 * z;
  const Y = -0.8734370902 * x - 0.4448296300 * y - 0.1980763734 * z;
  const Z = -0.4838350155 * x + 0.7469822445 * y + 0.4559837762 * z;
  return { raDeg: (Math.atan2(Y, X) / rad + 360) % 360, decDeg: Math.asin(Z) / rad };
}

/**
 * @param {string} name testo scritto dall'utente
 * @param {(code: string) => object|null} byCode ricerca normale per sigla (local-catalog.js)
 * @returns {{name: string, raDeg: number, decDeg: number, otype: string|null, source: string}|null}
 */
function find(name, byCode) {
  const { codes, pk, names } = index();
  const done = (o) => (o ? { name: o.name, raDeg: o.raDeg, decDeg: o.decDeg, otype: o.otype || null, source: 'catalogo interno' } : null);
  const code = names.get(plain(name));
  if (code) return done(typeof code === 'string' ? codes.get(key(code)) || byCode(code) : code);
  const k = key(name);
  if (codes.has(k)) return done(codes.get(k));
  const p = k.match(/^PK(\d+)([+-])(\d+)(?:\.\d+)?$/);
  if (p) return done(pk.get(`${+p[1]}${p[2]}${+p[3]}`));
  const g = k.match(/^(?:PNG|SNRG|G|GAL)(\d{1,3}\.\d+)([+-]\d{1,2}\.\d+)$/);
  if (g && +g[1] < 360) return done({ name: String(name).trim(), ...fromGalactic(+g[1], +g[2]) });
  return null;
}

/** Quante lettere cambiano tra due parole (distanza di Levenshtein), fino a `max`. */
function edits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/**
 * Proposte per un nome che non si trova, al massimo sei: una sigla PK a metà ("pk 80" → PK 80-6.1) o un nome comune
 * scritto in parte o con un errore ("Medussa" → Medusa).
 * @param {string} name testo scritto dall'utente
 * @param {Array} common [nome semplificato, oggetto] dei nomi comuni di local-catalog.js
 * @returns {{ incomplete: boolean, list: {name: string, label: string}[] }} incomplete: sigla a metà, inutile chiederla in rete
 */
function suggest(name, common = []) {
  const { pk, shown } = index();
  const p = key(name).match(/^PK(\d+)(?:([+-])(\d*)(?:\.\d*)?)?$/);
  if (p) {
    const list = [];
    for (const [k, o] of pk) {
      const m = k.match(/^(\d+)([+-])(\d+)$/); if (!m || +m[1] !== +p[1] || (p[2] && m[2] !== p[2])) continue;
      const own = o && /^PK/.test(o.name) ? o.name : `PK ${k}`; const known = o && [...shown.values()].find(([, c]) => c === o.name);
      if (o) list.push({ name: own, label: known ? `${own} (${known[0]})` : own === o.name ? own : `${own} (${o.name})` });
    }
    return { incomplete: !p[3], list: list.slice(0, 6) };
  }
  const q = plain(name); if (q.length < 3 || /^\D{0,4}\d/.test(q)) return { incomplete: false, list: [] };
  const found = new Map(); const max = q.length > 6 ? 2 : 1;
  const look = (n, text, code) => {
    const s = plain(n); if (s.length < 3) return;
    const cost = s.startsWith(q) || s.split(' ').includes(q) ? 0.5 : edits(q, s, max); if (cost > max) return;
    if (!found.has(code) || found.get(code)[0] > cost) found.set(code, [cost, text]);
  };
  for (const [n, code] of shown.values()) look(n, n, code);
  for (const [n, o] of common) look(n, o.commonName || o.name, o.messier || o.name);
  return { incomplete: false, list: [...found].sort((a, b) => a[1][0] - b[1][0]).slice(0, 6).map(([code, [, text]]) => ({ name: code, label: text === code ? code : `${text} (${code})` })) };
}

const CONSTELLATIONS = /^(cigno|cygnus|perseo|perseus|coma|chioma|leone|saturno|markarian)$/i; // da sole indicano la zona, non l'oggetto
const FILE_CODES = /(?:^|[^a-z0-9])(ngc|ic|m|messier|sh\s?2|pk|ugc|pgc|arp|abell|hcg|vdb|ldn|lbn|melotte|mel|collinder|cr|stock)[\s_-]*(\d+(?:[+-]\d+(?:\.\d+)?)?)(?![0-9])/gi;
/**
 * Nome dell'oggetto dal nome del file: "PK 80-6.1 01072022.png" → "PK 80-6.1", "M31_RGB_finale.tif" → "M31".
 * Solo se i cataloghi lo trovano; le stelle non contano ("Atlas" è anche una cometa) e C o B da soli nemmeno ("C11" è un telescopio).
 */
function fromFile(file, resolve) {
  const base = String(file || '').replace(/\.[a-z0-9]{2,5}$/i, '');
  for (const [, prefix, number] of base.matchAll(FILE_CODES)) {
    const isPk = /^pk$/i.test(prefix); const n = isPk ? number : number.replace(/[+-].*$/, '');
    if (/^(m|messier)$/i.test(prefix) && +n > 110) continue;
    const code = /^sh/i.test(prefix) ? `Sh2-${n}` : /^(m|messier)$/i.test(prefix) ? `M${n}` : `${prefix.length < 5 ? prefix.toUpperCase().replace('VDB', 'vdB') : prefix[0].toUpperCase() + prefix.slice(1).toLowerCase()} ${n}`;
    if (resolve(code)) return code;
  }
  const words = base.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^\p{L}'’]+/u).filter((w) => w.length > 1);
  for (let size = Math.min(5, words.length); size > 0; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const text = words.slice(i, i + size).join(' '); if (plain(text).length < 4 || (size === 1 && CONSTELLATIONS.test(text))) continue;
      const r = resolve(text); if (r && r.otype !== '*') return text;
    }
  }
  return null;
}

module.exports = { find, suggest, fromFile };
