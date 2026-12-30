'use strict';
/**
 * ImageLab – strumenti/scarica-tipi-spettrali.js
 *
 * Aggiunge a data/nebulose-polvere.json il tipo spettrale delle stelle che illuminano
 * le nebulose a riflessione (quelle indicate da Magakian 2003 con un numero HD o BD/CD),
 * prendendolo dal catalogo di Skiff dei tipi spettrali (VizieR B/mk, "Catalogue of
 * Stellar Spectral Classifications", Skiff 2009–2016). Il catalogo Reed 2003, già usato
 * da ImageLab, contiene solo le stelle O e B più calde: senza questo passo le stelle B
 * fredde e A (per esempio BD+30 549, che illumina NGC 1333) restano senza tipo.
 *
 * Per ogni stella il catalogo di Skiff ha più classificazioni (una per articolo). Si
 * sceglie la più recente fra quelle con la classe di luminosità (I–V, classificazione
 * MK completa); se nessuna la ha, la più recente in assoluto.
 *
 * Campi aggiunti a ogni nebulosa trovata:
 *   sp   tipo spettrale     spb  articolo (bibcode)     smag magnitudine (Skiff)
 *   sra / sde  posizione della stella in gradi (J2000)
 *
 * Uso (serve la rete; il mirror VizieR di Harvard funziona anche quando il CDS è fermo):
 *   node strumenti/scarica-tipi-spettrali.js [https://vizier.cfa.harvard.edu]
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'nebulose-polvere.json');
const SERVER = (process.argv[2] || 'https://vizier.cfa.harvard.edu').replace(/\/$/, '');
const PARALLEL = 3;

const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');

function sexToDeg(s, hours) {
  const p = String(s).trim().split(/\s+/).map(Number);
  if (p.length < 3 || p.some((x) => !Number.isFinite(x))) return null;
  const sign = /^-/.test(String(s).trim()) ? -1 : 1;
  const v = Math.abs(p[0]) + p[1] / 60 + p[2] / 3600;
  return Math.round(sign * v * (hours ? 15 : 1) * 1e5) / 1e5;
}

/** Righe TSV di VizieR: commenti "#", intestazione, unità, trattini, dati. */
function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  if (lines.length < 3) return [];
  const head = lines.shift().split('\t').map((h) => h.trim());
  lines.shift(); lines.shift();
  return lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v.trim()])));
}

const year = (bib) => parseInt(String(bib).slice(0, 4), 10) || 0;
const hasLumClass = (sp) => /(^|[^A-Z])(Ia|Ib|I|II|III|IV|V)(?![A-Za-z])/.test(String(sp).replace(/^[OBAFGKM]\d*(\.\d+)?/, ''));

async function lookup(name) {
  // "BD+30 549" → "BD+30*549": lo spazio nei nomi di Skiff può essere multiplo.
  const pattern = name.trim().replace(/\s+/g, '*');
  const url = `${SERVER}/viz-bin/asu-tsv?-source=B/mk/mktypes&Name=${encodeURIComponent(pattern)}` +
    '&-out=Name,Mag,SpType,Bibcode,RAJ2000,DEJ2000&-out.max=200';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Solo tipi spettrali veri (lettera di classe in testa): Skiff riporta anche note come "cont".
  const isType = (sp) => /^(sd|esd|g|d|c)?\(?[OBAFGKM]\d?|^\[?W[NCRO]|^D[ABOQZC]|^C[\d-]|^S\d/.test(String(sp).trim());
  const rows = parseTsv(await res.text()).filter((r) => norm(r.Name) === norm(name) && r.SpType && isType(r.SpType));
  if (!rows.length) return null;
  rows.sort((a, b) => (hasLumClass(b.SpType) - hasLumClass(a.SpType)) || (year(b.Bibcode) - year(a.Bibcode)));
  const best = rows[0];
  return {
    sp: best.SpType.replace(/\s+/g, ' ').trim(), spb: best.Bibcode,
    smag: Number.isFinite(parseFloat(best.Mag)) ? parseFloat(best.Mag) : null,
    sra: sexToDeg(best.RAJ2000, true), sde: sexToDeg(best.DEJ2000, false), n: rows.length
  };
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const todo = raw.riflessione.filter((o) => o.hd || o.dm);
  console.log(`Stelle illuminanti da cercare: ${todo.length} (server ${SERVER})`);
  let found = 0; let missing = []; let failed = [];
  let i = 0;
  async function worker() {
    while (i < todo.length) {
      const o = todo[i++];
      const name = o.hd ? `HD ${o.hd}` : o.dm;
      try {
        const r = await lookup(name);
        if (r) {
          Object.assign(o, { sp: r.sp, spb: r.spb, smag: r.smag, sra: r.sra, sde: r.sde });
          found++;
        } else {
          missing.push(name);
        }
      } catch (e) {
        failed.push(`${name} (${e.message})`);
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (failed.length > todo.length / 2) {
    console.error(`Troppi errori di rete (${failed.length}): il file non è stato modificato.`);
    process.exit(1);
  }
  const src = 'Skiff 2009–2016, VizieR B/mk (tipi spettrali delle stelle illuminanti)';
  if (Array.isArray(raw.fonti)) { if (!raw.fonti.includes(src)) raw.fonti.push(src); }
  else if (typeof raw.fonti === 'string' && !raw.fonti.includes('B/mk')) raw.fonti += `; ${src}`;
  fs.writeFileSync(FILE, JSON.stringify(raw));
  console.log(`Trovate ${found} su ${todo.length}. Non nel catalogo di Skiff: ${missing.length}` +
    (missing.length ? ` (${missing.slice(0, 15).join(', ')}${missing.length > 15 ? ', …' : ''})` : '') + '.');
  if (failed.length) console.log(`Errori di rete: ${failed.length} (${failed.slice(0, 5).join('; ')}). Rilancia lo strumento per completare.`);
}

main();
