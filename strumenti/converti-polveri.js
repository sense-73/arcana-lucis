'use strict';
/**
 * ImageLab – strumenti/converti-polveri.js
 * Costruisce data/nebulose-polvere.json: nebulose a riflessione e nebulose oscure.
 *
 * Fonti (tutte pubbliche):
 *  - catalogo DSO di Stellarium (nebulae/default/catalog.txt e names.dat, versione 3.x,
 *    github.com/Stellarium/stellarium): posizioni, dimensioni e numeri incrociati di
 *    Barnard (B), Lynds (LDN), van den Bergh (vdB), NGC, IC, LBN, Cederblad;
 *  - Lynds, "Catalogue of Dark Nebulae" (1962, ApJS 7, 1), versione HEASARC "ldn":
 *    area e opacità (1–6) delle nubi, rimandi a Barnard;
 *  - Magakian, "Merged catalogue of reflection nebulae" (2003, A&A 399, 141),
 *    versione HEASARC "refnebulae": stella illuminante (numero HD).
 * Le due tabelle HEASARC si scaricano in CSV dal servizio TAP della NASA
 * (https://heasarc.gsfc.nasa.gov/xamin/vo/tap, "SELECT * FROM ldn" e
 * "SELECT * FROM refnebulae").
 *
 * Uso:
 *   node strumenti/converti-polveri.js catalog.txt names.dat ldn.csv refnebulae.csv
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'nebulose-polvere.json');
const NGC_FILE = path.join(__dirname, '..', 'data', 'oggetti-ngc.json');

/** Nomi comuni in italiano (gli altri restano come nel catalogo). */
const NOMI_IT = {
  'Horsehead Nebula': 'Nebulosa Testa di Cavallo',
  'Witch Head Nebula': 'Nebulosa Testa di Strega',
  'Iris Nebula': 'Nebulosa Iris',
  'Pipe Nebula': 'Nebulosa della Pipa',
  'Snake Nebula': 'Nebulosa Serpente',
  'Dark Horse Nebula': 'Nebulosa Cavallo Scuro',
  'Coalsack Nebula': 'Sacco di Carbone',
  'Cocoon Nebula': 'Nebulosa Bozzolo',
  'Elephant\'s Trunk Nebula': 'Nebulosa Proboscide di Elefante',
  'Ghost Nebula': 'Nebulosa Fantasma',
  'Blue Horsehead Nebula': 'Nebulosa Testa di Cavallo Blu',
  'E Nebula': 'Nebulosa E',
  'Fish on the Platter Nebula': 'Nebulosa Pesce nel Piatto',
  'Wolf\'s Cave': 'Grotta del Lupo',
  'Merope Nebula': 'Nebulosa di Merope',
  'Maia Nebula': 'Nebulosa di Maia',
  'Flying Bat Nebula': 'Nebulosa Pipistrello',
  'Seagull Nebula': 'Nebulosa Gabbiano',
  'Thor\'s Helmet': 'Elmo di Thor',
  'Running Chicken Nebula': 'Nebulosa Gallina che Corre',
  'Parrot\'s Head Nebula': 'Nebulosa Testa di Pappagallo',
  'Gecko Nebula': 'Nebulosa Geco',
  'Shark Nebula': 'Nebulosa Squalo',
  'Bat Nebula': 'Nebulosa Pipistrello',
  'Rho Ophiuchi Nebula': 'Nebulosa di Rho Ophiuchi',
  'Antares Nebula': 'Nebulosa di Antares',
  'Angel Nebula': 'Nebulosa Angelo',
  'Ghost of Cassiopeia': 'Fantasma di Cassiopea',
  'Fetus Nebula': 'Nebulosa Feto',
  'Dragon\'s Egg Nebula': 'Nebulosa Uovo di Drago',
  'Black Cloud': 'Nube Nera'
};

/** Nomi comuni che il catalogo di Stellarium non riporta (fonte indicata a fianco). */
const NOMI_EXTRA = {
  'vdB 141': 'Nebulosa Fantasma' // Ghost Nebula, Sh2-136 (Wikipedia; APOD 26/10/2020)
};

function parseCsv(text) {
  const rows = [];
  let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift();
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const sep = (a, b) => {
  const r = Math.PI / 180;
  const s = Math.sin((b.dec - a.dec) * r / 2) ** 2 + Math.cos(a.dec * r) * Math.cos(b.dec * r) * Math.sin((b.ra - a.ra) * r / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(s))) / r * 60;
};

function main() {
  const [catFile, namesFile, ldnFile, refFile] = process.argv.slice(2);
  if (!refFile) {
    console.log('Uso: node strumenti/converti-polveri.js catalog.txt names.dat ldn.csv refnebulae.csv');
    process.exitCode = 1;
    return;
  }

  // Nomi propri di Stellarium: "B    33              _("Horsehead Nebula")".
  const proper = new Map();
  for (const line of fs.readFileSync(namesFile, 'utf8').split('\n')) {
    if (line.startsWith('#') || line.length < 22) continue;
    const pre = line.slice(0, 5).trim(); const id = line.slice(5, 20).trim();
    const m = line.slice(20).match(/_\("([^"]+)"\)/);
    if (m && !proper.has(`${pre} ${id}`)) proper.set(`${pre} ${id}`, m[1]);
  }
  const ngcIt = new Map();
  try {
    const ngc = JSON.parse(fs.readFileSync(NGC_FILE, 'utf8'));
    for (const o of ngc.oggetti || ngc) if (o.nome_comune) ngcIt.set(o.nome, o.nome_comune);
  } catch (_) { /* senza nomi comuni NGC */ }
  const commonName = (ids) => {
    for (const id of ids) if (NOMI_EXTRA[id]) return NOMI_EXTRA[id];
    for (const id of ids) if (ngcIt.has(id)) return ngcIt.get(id);
    for (const id of ids) {
      const key = id.replace(/^vdB /, 'VdB ').replace(/^B(\d)/, 'B $1').replace(/^M(\d)/, 'M $1');
      const p = proper.get(key.replace(/^(\S+) (.*)$/, (m0, a, b) => `${a} ${b}`));
      // Solo i nomi noti e tradotti: Stellarium ha anche soprannomi poco usati.
      if (p && NOMI_IT[p]) return NOMI_IT[p];
    }
    return null;
  };

  const rows = fs.readFileSync(catFile, 'utf8').split('\n')
    .filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const g = (r, i) => (r[i - 1] || '').trim();
  const idsOf = (r) => {
    const out = [];
    const add = (col, pre) => { const v = g(r, col); if (v && v !== '0') out.push(pre + v); };
    add(19, 'M'); add(17, 'NGC '); add(18, 'IC '); add(23, 'vdB '); add(21, 'B'); add(25, 'LDN '); add(26, 'LBN '); add(31, 'Ced '); add(22, 'Sh2-');
    return out;
  };

  // ---- Nebulose oscure ----
  const ldn = parseCsv(fs.readFileSync(ldnFile, 'utf8'));
  const ldnByNum = new Map(ldn.map((x) => [x.name.replace(/^LDN\s*/, ''), x]));
  const dark = [];
  const usedLdn = new Set();
  for (const r of rows) {
    const t = g(r, 6);
    const b = g(r, 21); const l = g(r, 25);
    const isB = b && b !== '0'; const isL = l && l !== '0';
    if (!isB && !isL) continue;
    if (!isB && !['DN', 'MoC', 'CGb'].includes(t)) continue;
    const ids = idsOf(r).filter((x) => /^(B|LDN )/.test(x));
    const name = isB ? `B${b}` : `LDN ${l}`;
    const h = isL ? ldnByNum.get(l) : null;
    if (isL) usedLdn.add(l);
    let maj = num(g(r, 8)); const min = num(g(r, 9));
    if (!maj && h && num(h.cloud_area) > 0) maj = 2 * Math.sqrt(num(h.cloud_area) / Math.PI) * 60;
    dark.push({
      n: name, a: ids.filter((x) => x !== name), ra: round(num(g(r, 2)), 4), de: round(num(g(r, 3)), 4),
      M: round(maj || 5, 1), m: round(min || 0, 1), op: h ? num(h.opacity) || null : null,
      c: commonName([name, ...ids])
    });
  }
  // Nubi di Lynds che Stellarium non elenca (es. LDN 1630, Orione B): dimensione dall'area.
  for (const h of ldn) {
    const k = h.name.replace(/^LDN\s*/, '');
    if (usedLdn.has(k) || !/^\d+$/.test(k)) continue;
    const area = num(h.cloud_area);
    const bIds = (h.barnard_ids || '').split(/[ ,]+/).filter(Boolean).map((x) => `B${x}`);
    dark.push({
      n: `LDN ${k}`, a: [], ra: round(num(h.ra), 4), de: round(num(h.dec), 4),
      M: round(area > 0 ? 2 * Math.sqrt(area / Math.PI) * 60 : 5, 1), m: 0, op: num(h.opacity) || null,
      con: bIds.length ? bIds : undefined, c: null
    });
  }

  // ---- Nebulose a riflessione ----
  const ref = parseCsv(fs.readFileSync(refFile, 'utf8')).map((x) => ({
    ...x, ra: num(x.ra), dec: num(x.dec),
    vdb: (x.vdb_name || '').replace(/^VDB\s*/i, '').trim(),
    ngcic: (x.ngc_ic_names || '').split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => s.replace(/^N(\d)/, 'NGC $1').replace(/^I(\d)/, 'IC $1')),
    hd: /^\d+$/.test((x.hd_numbers || '').trim()) ? x.hd_numbers.trim() : null,
    // Stella senza numero HD: nome Durchmusterung ("67o1300" → "BD+67 1300"; a sud di −22° CD).
    dm: (() => {
      const m = /^([+-]?)(\d+)o(\d+)$/.exec((x.dm_numbers || '').trim());
      if (!m) return null;
      const dec = parseInt(m[2], 10) * (m[1] === '-' ? -1 : 1);
      return `${dec < -22 ? 'CD' : 'BD'}${m[1] === '-' ? '-' : '+'}${String(m[2]).padStart(2, '0')} ${m[3]}`;
    })()
  }));
  const refl = [];
  const usedRef = new Set();
  for (const r of rows) {
    const t = g(r, 6); const v = g(r, 23);
    const isV = v && v !== '0';
    if (!(t === 'RN' || (isV && ['BN', 'C+N', 'RN'].includes(t)))) continue;
    const ids = idsOf(r).filter((x) => !/^(B|LDN )/.test(x));
    const ra = num(g(r, 2)); const dec = num(g(r, 3));
    const mag = ref.find((x) => !usedRef.has(x) && ((isV && x.vdb.toLowerCase() === v.toLowerCase()) || x.ngcic.some((n) => ids.includes(n))))
      || ref.find((x) => !usedRef.has(x) && sep(x, { ra, dec }) <= 1.5);
    if (mag) usedRef.add(mag);
    const name = ids.find((x) => /^NGC /.test(x)) || ids.find((x) => /^IC /.test(x)) || ids.find((x) => /^vdB /.test(x)) ||
      ids[0] || (mag ? mag.name : null);
    if (!name) continue;
    const aliases = ids.filter((x) => x !== name);
    if (mag) aliases.push(mag.name);
    refl.push({
      n: name, a: aliases, ra: round(ra, 4), de: round(dec, 4), M: round(num(g(r, 8)) || 0, 1), m: round(num(g(r, 9)) || 0, 1),
      pa: num(g(r, 10)) || 0, hd: mag ? mag.hd : null, dm: mag && !mag.hd ? mag.dm : null, c: commonName([name, ...ids])
    });
  }
  // Stesso oggetto in due righe di Stellarium (es. vdB 141 e Sh2-136, la Nebulosa
  // Fantasma): entro 1,5′ si uniscono, tenendo il nome più noto e tutti gli altri.
  const rank = (n) => (/^NGC /.test(n) ? 0 : /^IC /.test(n) ? 1 : /^vdB /.test(n) ? 2 : /^Sh2-/.test(n) ? 3 : 4);
  for (let i = 0; i < refl.length; i++) {
    for (let j = i + 1; j < refl.length; j++) {
      const a = refl[i]; const b = refl[j];
      if (!a || !b || sep({ ra: a.ra, dec: a.de }, { ra: b.ra, dec: b.de }) > 1.5) continue;
      const names = [a.n, ...a.a, b.n, ...b.a].filter((x, k, arr) => arr.indexOf(x) === k);
      const main = names.filter((x) => !/^\[M2003\]/.test(x)).sort((x, y) => rank(x) - rank(y))[0] || a.n;
      refl[i] = { ...a, n: main, a: names.filter((x) => x !== main), M: Math.max(a.M, b.M), m: Math.max(a.m, b.m),
        hd: a.hd || b.hd, dm: a.dm || b.dm, c: a.c || b.c || commonName(names) };
      refl[j] = null;
    }
  }
  for (let i = refl.length - 1; i >= 0; i--) if (!refl[i]) refl.splice(i, 1);

  // Oggetti di Sharpless che Stellarium classifica come nebulose a riflessione (RN) o
  // oscure (DN; non "BN", generico: Sh2-279 è HII): ImageLab non li tratta come regioni HII se non hanno nemmeno una
  // controparte nel censimento WISE delle regioni HII (controllo in local-catalog.js).
  const sharplessNonHii = rows.filter((r) => g(r, 22) && g(r, 22) !== '0' && ['RN', 'DN'].includes(g(r, 6)))
    .map((r) => ({ n: `Sh2-${g(r, 22)}`, t: g(r, 6) }));

  // Nebulose di Magakian con un nome noto e non già elencate.
  for (const x of ref) {
    if (usedRef.has(x)) continue;
    const ids = [...x.ngcic, x.vdb ? `vdB ${x.vdb}` : null, x.ced_name ? `Ced ${x.ced_name.replace(/^Ced\s*/, '')}` : null].filter(Boolean);
    if (!ids.length) continue;
    refl.push({ n: ids[0], a: [...ids.slice(1), x.name], ra: round(x.ra, 4), de: round(x.dec, 4), M: 0, m: 0, pa: 0, hd: x.hd, dm: x.hd ? null : x.dm, c: commonName(ids) });
  }

  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && !v.length)));
  const out = {
    descrizione: 'Nebulose a riflessione e nebulose oscure per ImageLab. n nome, a altri nomi, ra/de gradi J2000, ' +
      'M/m assi in primi (M 0 = dimensione non nota), pa angolo, hd stella illuminante (HD), dm stella illuminante senza HD (BD/CD), op opacità di Lynds (1–6), ' +
      'con nebulose di Barnard contenute nella nube, c nome comune.',
    fonti: [
      'Catalogo DSO di Stellarium 3.x (github.com/Stellarium/stellarium, GPL-2.0): posizioni, dimensioni, nomi incrociati e nomi propri',
      'Lynds 1962, ApJS 7, 1 (HEASARC "ldn"): area e opacità delle nubi oscure',
      'Magakian 2003, A&A 399, 141 (HEASARC "refnebulae"): stelle illuminanti delle nebulose a riflessione',
      'Barnard 1927 e van den Bergh 1966, AJ 71, 990 (tramite Stellarium)'
    ],
    creato: new Date().toISOString().slice(0, 10),
    sharpless_non_hii: sharplessNonHii,
    riflessione: refl.map(clean),
    oscure: dark.map(clean)
  };
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`Scritto ${OUT}: ${refl.length} nebulose a riflessione, ${dark.length} nebulose oscure, ` +
    `${(fs.statSync(OUT).size / 1024).toFixed(0)} KB.`);
}

main();
