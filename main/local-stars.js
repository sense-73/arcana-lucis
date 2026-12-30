'use strict';

/**
 * a.l. arcana lucis – main/local-stars.js
 *
 * Catalogo di stelle distribuito con l'app (data/stelle-gaia.bin.gz): circa 581.000
 * stelle di tutto il cielo fino alla magnitudine V 10,5, con luminosità, colore B−V,
 * parallasse, errore e moto proprio. Serve al laboratorio (src/laboratorio.js) e al diagramma "Tipi di stelle" senza dipendere dagli
 * archivi online, che spesso non rispondono.
 *
 * Tre file, uno più profondo dell'altro. inCone usa solo il primo (serve anche a riconoscere singole
 * stelle dei cataloghi: con stelle più deboli attorno gli abbinamenti cambierebbero); deepCone li usa tutti:
 *  - data/stelle-gaia.bin.gz  fino alla magnitudine 10,5;
 *  - data/stelle-12.bin.gz    da 10,5 a 12, 1,7 milioni di stelle;
 *  - data/stelle-14.pack      da 12 a 13,75, 8 milioni, facoltativo: diviso in riquadri di cielo di 5°, si
 *    leggono solo quelli del campo. "ILP1", lunghezza dell'indice, indice JSON con [inizio, byte, stelle] per
 *    riquadro, poi i riquadri compressi. Creato con strumenti/converti-stelle.js.
 *
 * Dati: Gaia DR3 (ESA/Gaia/DPAC) e, per le stelle più brillanti, Hipparcos, nella
 * versione preparata dal progetto Stellarium (stars/hip_gaia3, stars_4 e stars_5).
 *
 * Formato delle stelle (dopo gunzip): "ILS2", numero di stelle (uint32), poi una colonna dopo
 * l'altra, ogni valore diviso in piani di byte (prima tutti i byte bassi):
 * AR 3 byte (360° = 2^24), Dec 3 (−90…+90 = 0…2^24−1), (V+2)·100 2, (B−V+0,5)·200 2,
 * parallasse·100 mas 3 (0 = non misurata), errore·100 mas 1, moto proprio in AR·cos(Dec) e in
 * Dec, ciascuno (mas/anno)·10 + 2^23 su 3 byte (0 = non misurato). Ordine: declinazione crescente.
 * "ILS1" (fino al 29/12/2026) è lo stesso senza il moto: si legge ancora.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DATA = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA, 'stelle-gaia.bin.gz');
const FILE_12 = path.join(DATA, 'stelle-12.bin.gz');
const PACK_14 = path.join(DATA, 'stelle-14.pack');
const KEEP_TILES = 12; // riquadri tenuti in memoria
const rad = Math.PI / 180;

const loaded = new Map();
function load(file) {
  if (!loaded.has(file)) loaded.set(file, parse(zlib.gunzipSync(fs.readFileSync(file))));
  return loaded.get(file);
}

/** Colonne di un gruppo di stelle. plainRa: il moto in AR del file non è ancora moltiplicato per cos(Dec). */
function parse(b, plainRa = false) {
  const kind = b.toString('latin1', 0, 4); const moving = kind === 'ILS2';
  if (!moving && kind !== 'ILS1') throw new Error('Catalogo di stelle interno non valido.');
  const n = b.readUInt32LE(4);
  if (b.length !== 8 + n * (moving ? 20 : 14)) throw new Error('Catalogo di stelle interno incompleto.');
  let o = 8;
  const column = (bytes) => { const at = o; o += bytes * n; return (i) => { let v = 0; for (let k = bytes - 1; k >= 0; k--) v = v * 256 + b[at + k * n + i]; return v; }; };
  return { n, plainRa, ra: column(3), de: column(3), v: column(2), bv: column(2), plx: column(3), err: column(1), mx: moving ? column(3) : null, my: moving ? column(3) : null };
}

/** Le stelle di c entro radiusDeg dal centro, nell'ordine del file. */
function cone(c, center, radiusDeg) {
  const deg = (raw) => (raw / (2 ** 24 - 1)) * 180 - 90;
  const first = (value) => { let a = 0; let z = c.n; while (a < z) { const m = (a + z) >> 1; if (deg(c.de(m)) < value) a = m + 1; else z = m; } return a; };
  const end = first(center.decDeg + radiusDeg);
  const [s0, c0, cosR] = [Math.sin(center.decDeg * rad), Math.cos(center.decDeg * rad), Math.cos(radiusDeg * rad)];
  const motion = (col, i, k = 1) => { const v = col ? col(i) : 0; return v ? Math.round((v - 2 ** 23) * k) / 10 : null; };
  const out = [];
  for (let i = first(center.decDeg - radiusDeg); i < end; i++) {
    const de = deg(c.de(i));
    const ra = (c.ra(i) / 2 ** 24) * 360;
    if (s0 * Math.sin(de * rad) + c0 * Math.cos(de * rad) * Math.cos((ra - center.raDeg) * rad) < cosR) continue;
    const plx = c.plx(i) / 100;
    out.push({ ra, de, v: c.v(i) / 100 - 2, bv: c.bv(i) / 200 - 0.5, plx: plx || null, err: plx ? Math.max(0.01, c.err(i) / 100) : null, mx: motion(c.mx, i, c.plainRa ? Math.cos(de * rad) : 1), my: motion(c.my, i) });
  }
  return out;
}

/** Stelle fino alla magnitudine 10,5 entro radiusDeg dal centro, dalla più luminosa: [{ ra, de, v, bv, plx, err, mx, my }]; moto in mas/anno, null se manca. */
function inCone(center, radiusDeg, max = 2000) {
  return cone(load(FILE), center, radiusDeg).sort((a, b) => a.v - b.v).slice(0, max);
}

/* ---- Catalogo a riquadri ---- */

let pack = null;
function openPack() {
  if (pack) return pack;
  if (!fs.existsSync(PACK_14)) return null; // si cerca ogni volta: può essere aggiunto ad app aperta
  const fd = fs.openSync(PACK_14, 'r');
  try {
    const head = Buffer.alloc(8); fs.readSync(fd, head, 0, 8, 0);
    if (head.toString('latin1', 0, 4) !== 'ILP1') throw new Error('stelle-14.pack non è valido.');
    const text = Buffer.alloc(head.readUInt32LE(4)); fs.readSync(fd, text, 0, text.length, 8);
    pack = { fd, base: 8 + text.length, index: JSON.parse(text.toString('utf8')), tiles: new Map() };
  } catch (e) { fs.closeSync(fd); throw e; }
  return pack;
}

/** I riquadri che toccano il cerchio, ciascuno come [fascia, casella]. */
function tilesAround(index, center, radiusDeg) {
  const out = []; const h = index.bandDeg;
  const far = Math.abs(center.decDeg) + radiusDeg >= 90; // il cerchio comprende il polo: tutte le AR
  const half = far ? 180 : Math.asin(Math.min(1, Math.sin(radiusDeg * rad) / Math.cos(center.decDeg * rad))) / rad;
  index.bands.forEach((band, k) => {
    const low = -90 + k * h; if (low > center.decDeg + radiusDeg || low + h < center.decDeg - radiusDeg) return;
    const w = 360 / band.cells;
    for (let j = 0; j < band.cells; j++) if (Math.abs((((j + 0.5) * w - center.raDeg + 540) % 360) - 180) <= w / 2 + half) out.push([k, j]);
  });
  return out;
}

function tile(p, k, j) {
  const [from, size] = p.index.bands[k].tiles[j]; if (!size) return null;
  const key = `${k}/${j}`; let t = p.tiles.get(key);
  if (!t) {
    const z = Buffer.alloc(size); fs.readSync(p.fd, z, 0, size, p.base + from); t = parse(zlib.gunzipSync(z), p.index.version === 1);
    if (p.tiles.size >= KEEP_TILES) p.tiles.delete(p.tiles.keys().next().value);
    p.tiles.set(key, t);
  }
  return t;
}

/** Come inCone, con tutte le stelle disponibili: fino alla magnitudine 12, o 13,75 se c'è stelle-14.pack. Un file che manca o è rovinato non ferma gli altri. */
function deepCone(center, radiusDeg, max = 6000, warn = () => {}) {
  let out = cone(load(FILE), center, radiusDeg);
  try { out = out.concat(cone(load(FILE_12), center, radiusDeg)); } catch (e) { warn(`Stelle tra 10,5 e 12: ${e.message}`); return out.sort((a, b) => a.v - b.v).slice(0, max); }
  if (out.length < max) {
    try {
      const p = openPack();
      if (p) for (const [k, j] of tilesAround(p.index, center, radiusDeg)) { const t = tile(p, k, j); if (t) out = out.concat(cone(t, center, radiusDeg)); }
    } catch (e) { warn(`Stelle oltre la magnitudine 12: ${e.message}`); }
  }
  return out.sort((a, b) => a.v - b.v).slice(0, max);
}

module.exports = { inCone, deepCone };
