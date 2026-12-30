'use strict';

/**
 * a.l. arcana lucis – main/nebula-distances.js
 *
 * Distanza delle nebulose che non ne hanno una nei cataloghi, senza richieste in rete:
 *  - published(nomi): misura pubblicata, da data/distanze-nebulose.json;
 *  - disputed(nomi): valori estremi, quando gli studi non concordano (stesso file);
 *  - fromStar(...): distanza della stella che illumina una nebulosa a riflessione, dal
 *    catalogo di stelle interno (main/local-stars.js). La nebulosa brilla perché la stella
 *    è vicina, quindi le due distanze sono in pratica la stessa.
 * Se manca una misura affidabile restituiscono null: la distanza non si stima mai.
 */

const fs = require('fs');
const path = require('path');
const { inCone, deepCone } = require('./local-stars.js');

const FILE = path.join(__dirname, '..', 'data', 'distanze-nebulose.json');
const MIN_RATIO = 10;      // parallasse almeno 10 volte il suo errore
const MATCH_DEG = 15 / 3600;
const NEAR_DEG = 12 / 3600; // stella di cui si sa solo il nome: nel catalogo la posizione della nebulosa è la sua
const MATCH_MAG = 0.8;     // stessa stella: anche la luminosità deve tornare
// Entro circa 90 pc non ci sono nubi di polvere (Bolla Locale): lì la stella del catalogo
// è quasi certamente un'altra, davanti alla nebulosa.
const MIN_PC = 90;

const key = (s) => String(s || '').toUpperCase().replace(/^BARNARD\s*/, 'B').replace(/[^A-Z0-9]/g, '');
let table = null;

/** Riga della tabella: prima il nome principale, poi gli altri. */
function row(names) {
  if (!table) {
    table = new Map();
    try {
      for (const r of JSON.parse(fs.readFileSync(FILE, 'utf8')).nebulose) for (const n of r.nomi) table.set(key(n), r.discussa ? { lo: r.discussa[0], hi: r.discussa[1], how: r.come } : { pc: r.pc, minus: r.meno || null, plus: r.piu || null, how: r.come, stars: r.stella || null, replaces: !!r.sostituisce });
    } catch (_) { /* file facoltativo: le distanze restano non note */ }
  }
  const n = names.find((x) => table.has(key(x)));
  return n ? { ...table.get(key(n)) } : null;
}

/** { pc, minus, plus, how, stars, replaces } o null; replaces: vale anche al posto della distanza dei cataloghi; stars: nomi della stella da cui viene la misura, se è una sola. */
function published(names) { const r = row(names); return r && r.pc ? r : null; }

/** { lo, hi, how } in parsec, o null. */
function disputed(names) { const r = row(names); return r && r.lo ? r : null; }

/**
 * Distanza della stella in quella posizione (V facoltativa), stesso formato di published().
 * near: la posizione è quella della nebulosa, perché della stella si conosce solo il nome.
 */
function fromStar({ name, raDeg, decDeg, v = null, near = false }) {
  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg)) return null;
  let s = null;
  try {
    const same = (x) => !Number.isFinite(v) || Math.abs(x.v - v) <= MATCH_MAG;
    // Prima le stelle fino alla 10,5; poi le più deboli. In ordine di luminosità: conta la più luminosa.
    s = near ? deepCone({ raDeg, decDeg }, NEAR_DEG)[0] : inCone({ raDeg, decDeg }, MATCH_DEG).find(same) || deepCone({ raDeg, decDeg }, MATCH_DEG).find(same);
  } catch (_) { return null; }
  if (!s || !(s.plx > 0) || s.plx / s.err < MIN_RATIO) return null;
  const pc = 1000 / s.plx;
  if (pc < MIN_PC) return null;
  return { pc, minus: pc - 1000 / (s.plx + s.err), plus: 1000 / (s.plx - s.err) - pc, how: `parallasse della stella che la illumina, ${name}, misurata da Gaia o Hipparcos` };
}

module.exports = { published, disputed, fromStar };
