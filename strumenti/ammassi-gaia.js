'use strict';
/**
 * Arcana Lucis – strumenti/ammassi-gaia.js
 * Aggiorna in data/ammassi.json distanza, arrossamento ed età degli ammassi aperti con
 * le misure basate su Gaia. Posizioni, dimensioni e stelle membri restano quelle di
 * converti-ammassi.js (MWSC e Tycho-2): se si rilancia quello, poi va rilanciato questo.
 *
 *   - Distanza: Hunt & Reffert 2024 (A&A 686, A42), parallassi Gaia DR3 dei membri;
 *     se manca: Cantat-Gaudin et al. 2020 (A&A 640, A1), poi Dias et al. 2021.
 *   - Età e arrossamento: Dias et al. 2021 (MNRAS 504, 356); se mancano: Cantat-Gaudin
 *     et al. 2020, poi Hunt & Reffert 2024. Dias è la fonte più vicina alle età ottenute
 *     con metodi indipendenti (litio, astrosismologia) e ai colori delle stelle membri.
 *   - Ammassi assenti da tutti e tre: resta il valore di MWSC, senza fonte Gaia.
 *
 * Tabelle: raccolta dello Unified Cluster Catalogue (Perren et al. 2023, MNRAS 526,
 * 4107), github.com/ucc23/updt_ucc, sempre nella stessa versione.
 *
 * Uso: node strumenti/ammassi-gaia.js [cartella con i tre file CSV già scaricati]
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'ammassi.json');
const BASE = 'https://raw.githubusercontent.com/ucc23/updt_ucc/579e077d5b78be80d771b060985a0eba5469ef5d/data/databases/';
const RAD = Math.PI / 180;
const DISCORD = 1.2;          // distanze che differiscono di oltre il 20%: si mostra l'intervallo

// H, C, D: le lettere usate anche in main/cluster-catalog.js
const TABLES = {
  H: { file: 'HUNT2024.csv', names: ['Name', 'AllNames'], pc: 'dist50', age: 'logAge50', av: 'AV50' },
  C: { file: 'CANTAT2020.csv', names: ['Cluster'], pc: 'DistPc', age: 'AgeNN', av: 'AVNN' },
  D: { file: 'DIAS2021.csv', names: ['Cluster'], pc: 'Dist', age: 'logage', av: 'Av' }
};

const sep = (a, b) => 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((b.dec - a.dec) * RAD / 2) ** 2 +
  Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.sin((b.ra - a.ra) * RAD / 2) ** 2))) / RAD;
const SHORT = [[/^(MELOTTE|MEL)/, 'MEL'], [/^(COLLINDER|CR)/, 'CR'], [/^(TRUMPLER|TR)(?=\d)/, 'TR'], [/^(VDBERGHHAGEN|BH)/, 'BH'],
  [/^(VANDENBERGH|VDBERGH|VDB)/, 'VDB'], [/^(RUPRECHT|RUP)/, 'RUP']];
const norm = (s) => {
  let k = String(s || '').toUpperCase().replace(/([A-Z])[\s_.-]*0+(?=\d)/g, '$1').replace(/([\s_.-])0+(?=\d)/g, '$1');
  // "ESO 332-08" e "ESO_332_8": il trattino tra due numeri resta, per non fondere le cifre
  k = k.trim().replace(/(\d)[\s_.-]+(?=\d)/g, '$1/').replace(/[\s_.-]/g, '');
  for (const [re, to] of SHORT) k = k.replace(re, to);
  return k;
};

function csv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i].trim()])));
}

const num = (x) => (x === '' || x == null || !Number.isFinite(+x) ? null : +x);

async function table(t, dir) {
  let text;
  if (dir) text = fs.readFileSync(path.join(dir, t.file), 'utf8');
  else {
    const res = await fetch(BASE + t.file);
    if (!res.ok) throw new Error(`${t.file}: risposta ${res.status}`);
    text = await res.text();
  }
  const index = new Map(); const rows = csv(text);
  for (const c of t.names) for (const r of rows) for (const n of r[c].split(',')) if (!index.has(norm(n))) index.set(norm(n), r);
  return { ...t, index, count: rows.length };
}

async function main() {
  const dir = process.argv[2]; const T = {};
  for (const k of Object.keys(TABLES)) { T[k] = await table(TABLES[k], dir); console.log(`${T[k].file}: ${T[k].count} ammassi`); }
  const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const n = { d: {}, a: {} };
  for (const row of data.aperti) {
    const [name, ngc, , ra, dec, diam] = row; const m = {};
    for (const [k, t] of Object.entries(T)) {
      const r = t.index.get(norm(name)) || (ngc && t.index.get(norm(ngc)));
      // Stesso nome ma posizione lontana: è un altro oggetto.
      if (!r || sep({ ra, dec }, { ra: num(r.RA_ICRS), dec: num(r.DE_ICRS) }) * 60 > Math.max(60, diam || 0)) continue;
      const pc = num(r[t.pc]); const age = num(r[t.age]); const av = num(r[t.av]);
      m[k] = { pc: pc > 0 ? pc : null, age, ebv: av == null ? null : Math.max(0, av) / 3.1 };
    }
    const info = {};
    const d = ['H', 'C', 'D'].find((k) => m[k] && m[k].pc);
    if (d) {
      row[7] = Math.round(m[d].pc); info.d = d;
      const all = Object.values(m).map((x) => x.pc).filter(Boolean);
      if (Math.max(...all) / Math.min(...all) > DISCORD) info.dl = [Math.round(Math.min(...all)), Math.round(Math.max(...all))];
    }
    const a = ['D', 'C', 'H'].find((k) => m[k] && m[k].age != null && m[k].ebv != null);
    if (a) {
      row[9] = +m[a].age.toFixed(2); row[8] = +m[a].ebv.toFixed(3); info.a = a;
      const all = Object.values(m).map((x) => x.age).filter((x) => x != null);
      if (all.length > 1) info.al = [+Math.min(...all).toFixed(2), +Math.max(...all).toFixed(2)];
    }
    n.d[d || '-'] = (n.d[d || '-'] || 0) + 1; n.a[a || '-'] = (n.a[a || '-'] || 0) + 1;
    row[12] = info;
  }
  data.fonti.aperti_gaia = 'Hunt & Reffert 2024, A&A 686, A42 (distanze); Dias et al. 2021, MNRAS 504, 356 (età, arrossamento); Cantat-Gaudin et al. 2020, A&A 640, A1';
  if (!data.colonne_aperti.some((c) => /^gaia/.test(c))) data.colonne_aperti.push('gaia {d fonte distanza, a fonte età e arrossamento (H Hunt, C Cantat-Gaudin, D Dias; assente = MWSC), dl distanze discordi, al età minima e massima}');
  // Stesso formato di converti-ammassi.js: una riga per oggetto.
  const block = (k) => `"${k}":[\n${data[k].map((x) => JSON.stringify(x)).join(',\n')}\n]`;
  const lists = ['aperti', 'globulari', 'galassie'];
  const headKeys = Object.keys(data).filter((k) => !lists.includes(k));
  fs.writeFileSync(OUT, `{${headKeys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(data[k])}`).join(',')},\n${lists.map(block).join(',\n')}}\n`);
  console.log(`Ammassi aperti: ${data.aperti.length}. Distanza`, n.d, ' età', n.a);
}

main().catch((e) => { console.error('Non riuscito:', e.message); process.exitCode = 1; });
