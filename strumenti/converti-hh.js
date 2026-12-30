/**
 * ImageLab – strumenti/converti-hh.js
 *
 * Converte il General Catalogue of Herbig-Haro Objects (Reipurth 1999,
 * VizieR V/104/catalog) in data/oggetti-hh.json.
 *
 * File di partenza (tabella TSV di VizieR, tutte le colonne):
 *   https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=V/104/catalog&-out.max=unlimited&-out.all
 * salvato per esempio come hh.tsv.
 *
 * Uso:  node strumenti/converti-hh.js hh.tsv
 *
 * Colonne usate: HH (numero), Name (altro nome), Source (stella che lancia il
 * getto), Region (regione), Dist e u_Dist (distanza in pc dal catalogo, "?" se
 * incerta), _RA.icrs e _DE.icrs (posizione J2000 calcolata da VizieR dalle
 * coordinate B1950 del catalogo).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const input = process.argv[2];
if (!input) {
  console.error('Uso: node strumenti/converti-hh.js hh.tsv');
  process.exit(1);
}

/** Lettere greche scritte da VizieR come {alpha}, {sigma}… */
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι',
  kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
  phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω' };
const greek = (t) => t.replace(/\{([a-z]+)\}/g, (m, g) => GREEK[g] || m);

/** Nomi delle regioni in italiano, dove il catalogo usa abbreviazioni. */
const REGIONI = { 'Cor.Austr.': 'Corona Australe', 'Gum Nebula': 'Nebulosa di Gum', Taurus: 'Toro', Perseus: 'Perseo',
  Ophiuchus: 'Ofiuco', Orion: 'Orione', Aquila: 'Aquila', Cygnus: 'Cigno', Cassiopeia: 'Cassiopea', Vela: 'Vele',
  Circinus: 'Compasso', Serpens: 'Serpente', Cepheus: 'Cefeo', Monoceros: 'Unicorno', Lupus: 'Lupo', Chamaeleon: 'Camaleonte',
  Musca: 'Mosca', Carina: 'Carena', Centaurus: 'Centauro', Scorpius: 'Scorpione', Sagittarius: 'Sagittario', Auriga: 'Auriga',
  Lacerta: 'Lucertola', Vulpecula: 'Volpetta', Pegasus: 'Pegaso', Andromeda: 'Andromeda', Puppis: 'Poppa' };

/** "03 26 02.5" → gradi; hours=true per l'ascensione retta. */
function sex(v, hours) {
  const t = String(v || '').trim();
  const p = t.split(/\s+/);
  if (p.length < 2) return null;
  const x = Math.abs(Number(p[0])) + Number(p[1]) / 60 + (p.length > 2 ? Number(p[2]) : 0) / 3600;
  if (!Number.isFinite(x)) return null;
  return (t.startsWith('-') ? -x : x) * (hours ? 15 : 1);
}

const lines = fs.readFileSync(input, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
const head = lines[0].split('\t').map((h) => h.trim());
const col = (name) => {
  const i = head.indexOf(name);
  if (i < 0) throw new Error(`Colonna "${name}" assente: scarica la tabella con -out.all.`);
  return i;
};
const C = { hh: col('HH'), name: col('Name'), src: col('Source'), reg: col('Region'), d: col('Dist'), ud: col('u_Dist'), ra: col('_RA.icrs'), de: col('_DE.icrs') };

const out = [];
let skipped = 0;
// Le prime due righe dopo l'intestazione sono unità e trattini.
for (const line of lines.slice(3)) {
  const f = line.split('\t');
  const hh = Number(f[C.hh]);
  const ra = sex(f[C.ra], true);
  const de = sex(f[C.de], false);
  if (!Number.isFinite(hh) || ra === null || de === null) { skipped++; continue; }
  const o = { n: hh, ra: Math.round(ra * 1e5) / 1e5, de: Math.round(de * 1e5) / 1e5 };
  const name = greek(String(f[C.name] || '').trim());
  const src = greek(String(f[C.src] || '').trim());
  const reg = greek(String(f[C.reg] || '').trim());
  const d = Number(String(f[C.d] || '').trim());
  if (name) o.a = name;
  if (src) o.s = src;
  if (reg) o.g = REGIONI[reg] || reg;
  if (Number.isFinite(d) && d > 0) {
    o.d = d;
    if (String(f[C.ud] || '').trim() === '?') o.du = 1;
  }
  out.push(o);
}
out.sort((a, b) => a.n - b.n);

const dest = path.join(__dirname, '..', 'data', 'oggetti-hh.json');
fs.writeFileSync(dest, JSON.stringify({
  fonte: 'Reipurth 1999, General Catalogue of Herbig-Haro Objects, 2nd ed. (VizieR V/104); posizioni J2000 calcolate da VizieR dalle coordinate B1950.',
  hh: out
}));
console.log(`Scritti ${out.length} oggetti Herbig-Haro in ${dest} (${skipped} righe senza posizione saltate).`);
