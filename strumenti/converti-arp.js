'use strict';
/**
 * ImageLab – strumenti/converti-arp.js
 *
 * Costruisce data/galassie-arp.json dall'Atlante delle galassie peculiari di Arp (1966),
 * nella versione con le galassie coinvolte e le loro posizioni di Webb (1996):
 * VizieR VII/192, tabella "arplist" (597 galassie per 338 numeri Arp).
 *
 * Download (gratuito; il mirror di Harvard funziona anche quando il CDS è fermo):
 *   https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=VII/192/arplist&-out.max=unlimited&-out.all
 *
 * Uso:
 *   node strumenti/converti-arp.js arplist.tsv
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'galassie-arp.json');

/** Gruppi principali dell'atlante, per intervalli di numero (Arp 1966). */
const GRUPPI = [
  [1, 101, 'spirali peculiari'],
  [102, 145, 'galassie ellittiche e simili'],
  [146, 268, 'galassie né ellittiche né a spirale'],
  [269, 327, 'galassie doppie'],
  [328, 338, 'oggetti che non rientrano nelle altre categorie']
];

function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const head = lines.shift().split('\t').map((h) => h.trim());
  lines.shift(); lines.shift();
  return lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v.trim()])));
}

function sexToDeg(s, hours) {
  const t = String(s).trim();
  const p = t.split(/\s+/).map(Number);
  if (p.length < 2 || p.some((x) => !Number.isFinite(x))) return null;
  const v = Math.abs(p[0]) + p[1] / 60 + (p[2] || 0) / 3600;
  return Math.round((t.startsWith('-') ? -1 : 1) * v * (hours ? 15 : 1) * 1e5) / 1e5;
}

/** "MESSIER 101" → "M101"; "NGC 0019" → "NGC 19"; "UGC 12891" invariato. */
function tidy(n) {
  return String(n).trim().replace(/\s+/g, ' ').replace(/^MESSIER /, 'M').replace(/^(NGC|IC) 0*(\d)/, '$1 $2');
}

function main() {
  const file = process.argv[2];
  if (!file) { console.error('Uso: node strumenti/converti-arp.js arplist.tsv'); process.exit(1); }
  const rows = parseTsv(fs.readFileSync(file, 'utf8'));
  const out = [];
  for (const r of rows) {
    const arp = parseInt(r.Arp, 10);
    const ra = sexToDeg(r.RAJ2000, true); const de = sexToDeg(r.DEJ2000, false);
    if (!arp || ra === null || de === null) continue;
    out.push([arp, tidy(r.Name), ra, de]);
  }
  const json = {
    fonte: 'Arp 1966, Atlas of Peculiar Galaxies; galassie e posizioni da Webb 1996 (VizieR VII/192, tabella arplist)',
    campi: 'galassie: [numero Arp, nome, RA gradi, Dec gradi] · gruppi: [da, a, descrizione]',
    gruppi: GRUPPI,
    galassie: out
  };
  fs.writeFileSync(OUT, JSON.stringify(json));
  console.log(`Scritto ${OUT}: ${out.length} galassie, ${new Set(out.map((g) => g[0])).size} numeri Arp.`);
}

main();
