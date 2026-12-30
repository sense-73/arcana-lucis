/**
 * ImageLab – strumenti/converti-snr.js
 *
 * Converte il catalogo dei resti di supernova galattici di Green (2019,
 * VizieR VII/284) in data/resti-supernova.json.
 *
 * File di partenza (tabella TSV di VizieR, tutte le colonne):
 *   https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=VII/284&-out.max=unlimited&-out.all
 * salvato per esempio come green.tsv.
 *
 * Uso:  node strumenti/converti-snr.js green.tsv
 *
 * Colonne usate: SNR (nome galattico, es. G184.6-05.8), RAJ2000 e DEJ2000
 * (il catalogo le arrotonda al secondo di tempo e al primo d'arco), MajDiam e
 * MinDiam (primi d'arco), type (S = a guscio, F = a riempimento centrale,
 * C = composito, "?" se incerto), Names (altri nomi).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const input = process.argv[2];
if (!input) {
  console.error('Uso: node strumenti/converti-snr.js green.tsv');
  process.exit(1);
}

/** Nomi comuni in italiano, Messier e anno della supernova storica. */
const EXTRA = {
  'G184.6-05.8': { c: 'Nebulosa Granchio', m: 'M1' },
  'G074.0-08.5': { c: 'Cappio del Cigno (Velo)' },
  'G189.1+03.0': { c: 'Nebulosa Medusa' },
  'G180.0-01.7': { c: 'Simeis 147' },
  'G205.5+00.5': { c: 'Nebulosa dell\'Unicorno' },
  'G263.9-03.3': { c: 'Resto di supernova delle Vele' },
  'G111.7-02.1': { c: 'Cassiopea A' },
  'G120.1+01.4': { c: 'Supernova di Tycho' },
  'G004.5+06.8': { c: 'Supernova di Keplero' },
  'G330.0+15.0': { c: 'Anello del Lupo' }
};

function hms(v) {
  const p = String(v || '').trim().split(/\s+/).map(Number);
  if (p.length < 2 || p.some((x) => !Number.isFinite(x))) return null;
  return (p[0] + p[1] / 60 + (p[2] || 0) / 3600) * 15;
}
function dms(v) {
  const t = String(v || '').trim();
  const p = t.split(/\s+/).map((x) => Math.abs(Number(x)));
  if (p.length < 2 || p.some((x) => !Number.isFinite(x))) return null;
  const d = p[0] + p[1] / 60 + (p[2] || 0) / 3600;
  return t.startsWith('-') ? -d : d;
}

const lines = fs.readFileSync(input, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
const head = lines[0].split('\t').map((h) => h.trim());
const col = (name) => {
  const i = head.indexOf(name);
  if (i < 0) throw new Error(`Colonna "${name}" assente: scarica la tabella con -out.all.`);
  return i;
};
const C = { g: col('SNR'), ra: col('RAJ2000'), de: col('DEJ2000'), maj: col('MajDiam'), min: col('MinDiam'), t: col('type'), n: col('Names') };

const out = [];
let skipped = 0;
for (const line of lines.slice(3)) {
  const f = line.split('\t');
  const g = String(f[C.g] || '').trim();
  const ra = hms(f[C.ra]);
  const de = dms(f[C.de]);
  const maj = Number(String(f[C.maj] || '').trim());
  if (!g || ra === null || de === null || !(maj > 0)) { skipped++; continue; }
  const min = Number(String(f[C.min] || '').trim());
  const type = String(f[C.t] || '').trim();
  const names = String(f[C.n] || '').trim().replace(/^\((.*)\)$/, '$1');
  const o = { g, ra: Math.round(ra * 1e4) / 1e4, de: Math.round(de * 1e4) / 1e4, d1: maj, d2: min > 0 ? min : maj };
  if (/^[SFC]/.test(type)) o.t = type[0];
  if (type.includes('?')) o.tu = 1;
  if (names) o.a = names.split(/,\s*/);
  const year = (names.match(/SN ?(\d{3,4})/) || [])[1];
  if (year) o.y = Number(year);
  // 3C58 e SN 1181: associazione discussa in letteratura (età del resto molto maggiore).
  if (o.y === 1181) o.yu = 1;
  if (EXTRA[g]) Object.assign(o, EXTRA[g]);
  out.push(o);
}

const dest = path.join(__dirname, '..', 'data', 'resti-supernova.json');
fs.writeFileSync(dest, JSON.stringify({
  fonte: 'Green D.A. 2019, J. Astrophys. Astron. 40, 36: catalogo dei resti di supernova galattici (VizieR VII/284). Coordinate arrotondate al secondo di tempo e al primo d\'arco.',
  snr: out
}));
console.log(`Scritti ${out.length} resti di supernova in ${dest} (${skipped} righe saltate).`);
