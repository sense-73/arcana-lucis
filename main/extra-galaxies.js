'use strict';
/**
 * a.l. arcana lucis – main/extra-galaxies.js
 * Galassie senza sigla NGC/IC (PGC, UGC, CGCG…), da data/galassie-extra.json.
 * Il file si costruisce con strumenti/converti-galassie.js.
 */
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'galassie-extra.json');
const { NOT_GALAXIES } = require('./protoplanetarie.js');
const RAD = Math.PI / 180;
const SAME_ARCMIN = 0.5;      // entro 30″ da una galassia NGC/IC: è la stessa
let cache = null;

function load() {
  if (!cache) {
    try { cache = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { cache = { fonte: '', galassie: [] }; }
  }
  return cache;
}

/** Scarto (est, nord) in primi d'arco dal punto (ra0, dec0): proiezione tangente. */
function offset(ra, dec, ra0, dec0) {
  const da = (ra - ra0) * RAD, d = dec * RAD, d0 = dec0 * RAD;
  const c = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  if (c <= 0) return null;
  return [Math.cos(d) * Math.sin(da) / c / RAD * 60,
    (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / c / RAD * 60];
}

/** Il punto cade su una galassia già nota (o dentro la sua ellisse)? */
function onKnown(k, ra, dec) {
  const o = offset(ra, dec, k.raDeg, k.decDeg);
  if (!o) return false;
  if (Math.hypot(o[0], o[1]) < SAME_ARCMIN) return true;
  const a = (k.majorArcmin || 0) / 2;
  if (!a) return false;
  const b = (k.minorArcmin || k.majorArcmin) / 2, pa = (k.paDeg || 0) * RAD;
  const u = o[0] * Math.sin(pa) + o[1] * Math.cos(pa), v = o[0] * Math.cos(pa) - o[1] * Math.sin(pa);
  return (u / a) ** 2 + (v / b) ** 2 < 1;
}

/**
 * Galassie nel campo, dalla più grande. `known`: galassie OpenNGC già trovate
 * ({raDeg, decDeg, majorArcmin, minorArcmin, paDeg}). Si scartano quelle che cadono
 * dentro una galassia nota: lì PGC elenca spesso pezzi della galassia stessa.
 */
function inField(center, radiusDeg, known = []) {
  const list = load().galassie;
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m][2] < center.decDeg - radiusDeg) lo = m + 1; else hi = m; }
  const out = [];
  for (let i = lo; i < list.length && list[i][2] <= center.decDeg + radiusDeg; i++) {
    const [name, ra, dec, maj, min, pa, hubble, vel, magB, pgc] = list[i];
    if (NOT_GALAXIES.has(name)) continue; // nebulose e ammassi che i vecchi cataloghi danno come galassie
    const o = offset(ra, dec, center.raDeg, center.decDeg);
    if (!o || Math.hypot(o[0], o[1]) > radiusDeg * 60) continue;
    if (known.some((k) => onKnown(k, ra, dec))) continue;
    // PGC scrive "SO" con la lettera O: qui "S0" con lo zero, come OpenNGC.
    const type = hubble ? String(hubble).replace(/SO/g, 'S0') : null;
    out.push({ name, raDeg: ra, decDeg: dec, type: 'G', majorArcmin: maj ?? null, minorArcmin: min ?? null,
      paDeg: pa ?? null, hubble: type, velKms: vel ?? null, magB: magB ?? null,
      aliases: pgc ? [`PGC ${pgc}`] : [], catalog: vel == null ? 'PGC 2003' : maj == null ? 'UZC' : 'PGC 2003 + UZC',
      extra: true });
  }
  return out.sort((a, b) => (b.majorArcmin || 0) - (a.majorArcmin || 0));
}

module.exports = { DATA_FILE, load, inField };
