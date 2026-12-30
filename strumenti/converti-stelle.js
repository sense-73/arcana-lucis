'use strict';

/**
 * a.l. arcana lucis - converti-stelle.js
 *
 * Riduce i cataloghi di stelle di Stellarium (dati Gaia DR3) ai soli dati che servono all'app.
 * Si avvia con converti-stelle.bat, nella stessa cartella dei file .cat. Non modifica l'app e
 * non usa internet; i file .cat restano intatti.
 *
 *   stars_4_1v0_6.cat (magnitudine 10,5-12)  -> stelle-12.bin.gz, un file unico
 *   stars_5_1v0_6.cat (magnitudine 12-13,75) -> stelle-14.pack, diviso in riquadri di cielo,
 *                                               e prova-14.pack, pochi riquadri per le prove
 *
 * Formato delle stelle: "ILS2", lo stesso di data/stelle-gaia.bin.gz (vedi main/local-stars.js).
 * Formato .pack: "ILP1", lunghezza dell'indice (uint32), indice JSON, poi i riquadri, ciascuno un
 * file ILS2 compresso. Nell'indice, per ogni fascia di declinazione, tiles = [inizio, byte, stelle]
 * con l'inizio contato dalla fine dell'indice: cosi' si puo' leggere un riquadro senza il resto.
 *
 * Origine dei .cat: progetto Stellarium, src/core/modules/Star.hpp (struttura Star2, 32 byte).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const HERE = __dirname;
const LOG = path.join(HERE, 'conversione-log.txt');
const SOURCES = {
  4: { md5: 'f5e57f400291d3d0c247ec669b1a4a07', name: 'stars_4_1v0_6.cat' },
  5: { md5: 'eb2834985d5885ac03695084cded6897', name: 'stars_5_1v0_6.cat' }
};
const MAGIC = 0x835f040a;
const REC = 32;          // byte per stella nei file di Stellarium
const OUT = 20;          // byte per stella nel nostro formato, prima della compressione
const BAND = 5;          // gradi: altezza dei riquadri di cielo, e circa la larghezza
const MAS = 3.6e6;       // millesimi di secondo d'arco in un grado

// Riquadri per le prove: AR e Dec in gradi degli oggetti fotografati.
const TRIAL = [[250.42, 36.46], [339.0, 34.1], [289.6, 6.54], [283.4, 33.03], [311.8, 30.9], [312.8, 31.6], [56.8, 24.1], [170.0, 13.2], [85.3, -2.4], [94.3, 22.6]];

fs.writeFileSync(LOG, `Conversione del ${new Date().toLocaleString('it-IT')} - Node.js ${process.version}\r\n`);
function say(t) { console.log(t); fs.appendFileSync(LOG, `${t}\r\n`); }
const nf = (n) => n.toLocaleString('it-IT');
const mb = (n) => `${(n / 1e6).toFixed(1).replace('.', ',')} MB`;

/** Legge e controlla un file di Stellarium: { n, b, at } con at = posizione della prima stella. */
function openSource(file, level) {
  const b = fs.readFileSync(file);
  if (b.length < 28 || b.readUInt32LE(0) !== MAGIC) throw new Error('non e\' un catalogo di stelle di Stellarium. Forse e\' la pagina web al posto del file: scaricalo di nuovo.');
  if (b.readUInt32LE(4) !== 1 || b.readUInt32LE(16) !== level) throw new Error('e\' un catalogo diverso da quello previsto: scarica il file dal link indicato.');
  const zones = 20 * 4 ** level + 1;
  let n = 0;
  for (let i = 0; i < zones; i++) n += b.readUInt32LE(28 + 4 * i);
  const at = 28 + 4 * zones;
  if (b.length !== at + n * REC) throw new Error(`il file e' incompleto (${mb(b.length)} invece di ${mb(at + n * REC)}): scaricalo di nuovo.`);
  if (!process.env.SENZA_MD5 && crypto.createHash('md5').update(b).digest('hex') !== SOURCES[level].md5) throw new Error('il file e\' rovinato (la firma di controllo non torna): scaricalo di nuovo.');
  return { b, n, at };
}

const raOf = (s, i) => { const v = s.b.readInt32LE(s.at + i * REC + 8) / MAS; return ((v % 360) + 360) % 360; };
const deOf = (s, i) => s.b.readInt32LE(s.at + i * REC + 12) / MAS;

/** Divide le stelle in gruppi (groupOf(i) da 0 a groups-1) e le ordina per declinazione in ognuno. */
function arrange(s, groups, groupOf) {
  const start = new Uint32Array(groups + 1); const g = new Uint16Array(s.n);
  for (let i = 0; i < s.n; i++) { g[i] = groupOf(i); start[g[i] + 1]++; }
  for (let k = 0; k < groups; k++) start[k + 1] += start[k];
  const next = start.slice(); const order = new Uint32Array(s.n);
  for (let i = 0; i < s.n; i++) order[next[g[i]]++] = i;
  for (let k = 0; k < groups; k++) order.subarray(start[k], start[k + 1]).sort((a, c) => s.b.readInt32LE(s.at + a * REC + 12) - s.b.readInt32LE(s.at + c * REC + 12));
  return { order, start };
}

/** Le stelle indicate da list nel formato ILS2, non compresso. */
function encode(s, list) {
  const n = list.length; const out = Buffer.alloc(8 + n * OUT); out.write('ILS2', 0, 'latin1'); out.writeUInt32LE(n, 4);
  let o = 8;
  const column = (bytes) => { const from = o; o += bytes * n; return (k, v) => { for (let j = 0; j < bytes; j++) { out[from + j * n + k] = v & 255; v = Math.floor(v / 256); } }; };
  const [ra, de, mag, col, plx, err, mx, my] = [3, 3, 2, 2, 3, 1, 3, 3].map(column);
  for (let k = 0; k < n; k++) {
    const p = s.at + list[k] * REC; const bv = s.b.readInt16LE(p + 24) / 1000; const strange = bv < -0.5 || bv > 4.2;
    const dx = s.b.readInt32LE(p + 16); const dy = s.b.readInt32LE(p + 20); const still = dx === 0 && dy === 0;
    ra(k, Math.min(Math.round((raOf(s, list[k]) / 360) * 2 ** 24), 2 ** 24 - 1));
    de(k, Math.round(((deOf(s, list[k]) + 90) / 180) * (2 ** 24 - 1)));
    mag(k, Math.round((s.b.readInt16LE(p + 26) / 1000 + 2) * 100));
    col(k, Math.round((Math.max(-0.5, Math.min(4.2, bv)) + 0.5) * 200));
    plx(k, strange ? 0 : s.b.readUInt16LE(p + 28));
    err(k, Math.min(255, s.b.readUInt16LE(p + 30)));
    mx(k, still ? 0 : Math.round(dx / 100) + 2 ** 23);
    my(k, still ? 0 : Math.round(dy / 100) + 2 ** 23);
  }
  return out;
}

/** Rilegge il nostro formato, come fara' l'app. */
function decode(buf) {
  if (buf.toString('latin1', 0, 4) !== 'ILS2') throw new Error('rilettura non riuscita.');
  const n = buf.readUInt32LE(4); if (buf.length !== 8 + n * OUT) throw new Error('rilettura incompleta.');
  let o = 8; const column = (bytes) => { const from = o; o += bytes * n; return (i) => { let v = 0; for (let j = bytes - 1; j >= 0; j--) v = v * 256 + buf[from + j * n + i]; return v; }; };
  const [ra, de, v, bv, plx, err, mx, my] = [3, 3, 2, 2, 3, 1, 3, 3].map(column); const move = (q) => (q ? (q - 2 ** 23) / 10 : null);
  return { n, get: (i) => ({ ra: (ra(i) / 2 ** 24) * 360, de: (de(i) / (2 ** 24 - 1)) * 180 - 90, v: v(i) / 100 - 2, bv: bv(i) / 200 - 0.5, plx: plx(i) / 100, err: err(i) / 100, mx: move(mx(i)), my: move(my(i)) }) };
}

/** Confronta la rilettura con l'originale, su una stella ogni tante. */
function compare(s, list, read) {
  if (read.n !== list.length) throw new Error('il numero di stelle rilette non torna.');
  const step = Math.max(1, Math.floor(list.length / 500));
  for (let k = 0; k < list.length; k += step) {
    const q = read.get(k); const p = s.at + list[k] * REC; const dra = Math.abs(((q.ra - raOf(s, list[k]) + 540) % 360) - 180);
    const [dx, dy] = [s.b.readInt32LE(p + 16) / 1000, s.b.readInt32LE(p + 20) / 1000];
    if (dra > 3e-5 || Math.abs(q.de - deOf(s, list[k])) > 2e-5 || Math.abs(q.v - s.b.readInt16LE(p + 26) / 1000) > 0.0051 || (q.mx !== null && (Math.abs(q.mx - dx) > 0.051 || Math.abs(q.my - dy) > 0.051))) throw new Error('una stella riletta non corrisponde all\'originale.');
  }
}

/** Prova con stelle vere: le Pleiadi si muovono insieme e sono a circa 7,4 millesimi di parallasse. */
function pleiades(s) {
  const plx = [];
  for (let i = 0; i < s.n; i++) {
    if (Math.abs(deOf(s, i) - 24.1) > 2 || Math.abs(raOf(s, i) - 56.75) > 2.2) continue;
    const p = s.at + i * REC; if (Math.hypot(s.b.readInt32LE(p + 16) / 1000 - 19.9, s.b.readInt32LE(p + 20) / 1000 + 45.5) < 5) plx.push(s.b.readUInt16LE(p + 28) / 100);
  }
  plx.sort((a, b) => a - b); const mid = plx[plx.length >> 1] || 0;
  if (plx.length < 15 || mid < 7 || mid > 7.8) throw new Error(`le stelle delle Pleiadi non tornano (${plx.length} trovate, parallasse ${mid}).`);
  say(`   Prova sulle Pleiadi: ${plx.length} stelle, a circa ${nf(Math.round(326.156 / mid) * 10)} anni luce. Torna.`);
}

function makeSingle(s) {
  const { order } = arrange(s, 1800, (i) => Math.min(1799, Math.floor((deOf(s, i) + 90) * 10)));
  const raw = encode(s, order); compare(s, order, decode(raw));
  say('   Comprimo...');
  const z = zlib.gzipSync(raw, { level: 9 }); if (!zlib.gunzipSync(z).equals(raw)) throw new Error('compressione non riuscita.');
  fs.writeFileSync(path.join(HERE, 'stelle-12.bin.gz'), z); say(`   Creato stelle-12.bin.gz: ${nf(s.n)} stelle, ${mb(z.length)}`);
}

function makePack(s) {
  const bands = []; let total = 0;
  for (let k = 0; k < 180 / BAND; k++) { const cells = Math.max(1, Math.round((360 * Math.cos(((-90 + (k + 0.5) * BAND) * Math.PI) / 180)) / BAND)); bands.push({ from: total, cells }); total += cells; }
  const tileAt = (ra, de) => { const b = bands[Math.max(0, Math.min(bands.length - 1, Math.floor((de + 90) / BAND)))]; return b.from + Math.min(b.cells - 1, Math.floor((ra / 360) * b.cells)); };
  const { order, start } = arrange(s, total, (i) => tileAt(raOf(s, i), deOf(s, i)));
  const parts = [];
  for (let t = 0; t < total; t++) {
    const list = order.subarray(start[t], start[t + 1]); const raw = encode(s, list); compare(s, list, decode(raw)); parts.push(zlib.gzipSync(raw, { level: 9 }));
    if (t % 200 === 199) say(`   Riquadri di cielo: ${t + 1} di ${total}`);
  }
  const wanted = new Set(TRIAL.map(([ra, de]) => tileAt(ra, de)));
  for (const [name, keep] of [['stelle-14.pack', () => true], ['prova-14.pack', (t) => wanted.has(t)]]) {
    let at = 0; let stars = 0;
    const tiles = parts.map((z, t) => { if (!keep(t)) return [0, 0, 0]; const row = [at, z.length, start[t + 1] - start[t]]; at += z.length; stars += row[2]; return row; });
    const index = Buffer.from(JSON.stringify({ version: 1, source: 'Gaia DR3 (ESA/Gaia/DPAC), da Stellarium stars_5_1v0_6', epoch: 2016, bandDeg: BAND, stars, bands: bands.map((b) => ({ cells: b.cells, tiles: tiles.slice(b.from, b.from + b.cells) })) }), 'utf8');
    const head = Buffer.alloc(8); head.write('ILP1', 0, 'latin1'); head.writeUInt32LE(index.length, 4);
    const file = path.join(HERE, name); const fd = fs.openSync(file, 'w');
    try { for (const x of [head, index, ...parts.filter((_, t) => keep(t))]) { let done = 0; while (done < x.length) done += fs.writeSync(fd, x, done); } } finally { fs.closeSync(fd); }
    // Rilettura di alcuni riquadri dal file finito, come fara' l'app.
    const rd = fs.openSync(file, 'r');
    try {
      for (let t = 0; t < total; t++) {
        const [from, size, count] = tiles[t]; if (!size || (keep(t + 1) && t % 50)) continue; const z = Buffer.alloc(size); fs.readSync(rd, z, 0, size, 8 + index.length + from);
        const back = decode(zlib.gunzipSync(z)); if (back.n !== count) throw new Error('un riquadro riletto non torna.'); compare(s, order.subarray(start[t], start[t + 1]), back);
      }
    } finally { fs.closeSync(rd); }
    say(`   Creato ${name}: ${nf(stars)} stelle, ${mb(fs.statSync(file).size)}${name === 'stelle-14.pack' ? `, ${nf(total)} riquadri` : ', solo per le prove'}`);
  }
}

let done = 0; let failed = 0;
for (const [level, make] of [[4, makeSingle], [5, makePack]]) {
  const found = fs.readdirSync(HERE).find((f) => new RegExp(`^stars_${level}_.*\\.cat$`, 'i').test(f));
  say('');
  if (!found) { say(`${SOURCES[level].name}: non c'e' in questa cartella, lo salto.`); continue; }
  say(`${found}: controllo...`);
  try { const s = openSource(path.join(HERE, found), level); say(`   File integro: ${nf(s.n)} stelle.`); pleiades(s); make(s); done++; } catch (e) { failed++; say(`   ERRORE: ${e.message}`); }
}
say('');
if (failed) say('Qualcosa non e\' andato: manda a Claude il file conversione-log.txt.');
else if (!done) say('Nessun catalogo trovato: metti qui i file .cat scaricati e riprova.');
else say('FATTO. I file .cat non servono piu\': puoi tenerli o cancellarli.');
process.exitCode = failed || !done ? 1 : 0;
