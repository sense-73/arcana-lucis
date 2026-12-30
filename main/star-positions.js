'use strict';

/**
 * a.l. arcana lucis – main/star-positions.js
 *
 * Posizioni di circa 2,4 milioni di stelle (fino a circa V 12,5), usate solo per
 * riconoscere il campo della foto (src/core/solver.js). Distanze e colori vengono
 * invece da main/local-stars.js.
 *
 * File: data/stelle-posizioni.bin.gz. Fonte: catalogo Tycho-2 (Høg et al. 2000,
 * A&A 355, L27) nella versione di KStars, più le stelle luminose del catalogo interno.
 * Il cielo è diviso in celle di circa 1°: per ogni cella numero di stelle, poi per
 * ogni stella x, y (16 bit dentro la cella) e magnitudine (V + 2) × 15 (8 bit),
 * dalla più luminosa alla più debole.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FILE = path.join(__dirname, '..', 'data', 'stelle-posizioni.bin.gz');
const RAD = Math.PI / 180;
let cat = null;

function load() {
  if (cat) return cat;
  const b = zlib.gunzipSync(fs.readFileSync(FILE));
  if (b.toString('latin1', 0, 4) !== 'TYC1') throw new Error('Catalogo delle posizioni non valido.');
  const n = b.readUInt32LE(4); const cells = b.readUInt32LE(8);
  const u16 = (off, len) => new Uint16Array(b.buffer.slice(b.byteOffset + off, b.byteOffset + off + len * 2));
  const count = u16(12, cells); const x = u16(12 + cells * 2, n); const y = u16(12 + cells * 2 + n * 2, n); const q = b.subarray(12 + cells * 2 + n * 4);
  const width = []; const first = []; let c = 0;
  for (let i = 0; i < 180; i++) { first.push(c); width.push(Math.max(1, Math.round(360 * Math.cos((i - 89.5) * RAD)))); c += width[i]; }
  const start = new Uint32Array(cells + 1); for (let i = 0; i < cells; i++) start[i + 1] = start[i] + count[i];
  cat = { x, y, q, width, first, start };
  return cat;
}

/** Stelle entro radiusDeg dal centro, dalla più luminosa: [[ra, dec, v], …], al massimo max. */
function around(center, radiusDeg, max = 4000) {
  const k = load(); const out = []; const { raDeg, decDeg } = center;
  const cosR = Math.cos(radiusDeg * RAD); const sd = Math.sin(decDeg * RAD); const cd = Math.cos(decDeg * RAD);
  const b0 = Math.max(0, Math.floor(decDeg - radiusDeg + 90)); const b1 = Math.min(179, Math.floor(decDeg + radiusDeg + 90));
  for (let b = b0; b <= b1; b++) {
    const w = k.width[b]; const top = Math.min(89.9, Math.max(Math.abs(b - 90), Math.abs(b - 89)));
    const span = Math.min(180, radiusDeg / Math.cos(top * RAD)); const all = span * 2 >= 360 - 720 / w;
    const from = all ? 0 : Math.floor(((raDeg - span) / 360) * w); const to = all ? w - 1 : Math.floor(((raDeg + span) / 360) * w);
    for (let i = from; i <= to; i++) {
      const cell = ((i % w) + w) % w;
      for (let s = k.start[k.first[b] + cell]; s < k.start[k.first[b] + cell + 1]; s++) {
        const ra = ((cell + k.x[s] / 65535) / w) * 360; const de = b - 90 + k.y[s] / 65535;
        if (sd * Math.sin(de * RAD) + cd * Math.cos(de * RAD) * Math.cos((ra - raDeg) * RAD) >= cosR) out.push([ra, de, k.q[s] / 15 - 2]);
      }
    }
  }
  return out.sort((p, q) => p[2] - q[2]).slice(0, max);
}

module.exports = { around };
