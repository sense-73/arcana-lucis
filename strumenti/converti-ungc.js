'use strict';
/**
 * ImageLab – strumenti/converti-ungc.js
 * Costruisce data/galassie-vicine.json dal catalogo "Updated Nearby Galaxy Catalog"
 * (Karachentsev, Makarov & Kaisina 2013, AJ 145, 101): 869 galassie entro circa
 * 11 Mpc, con distanze misurate senza il redshift (Cefeidi, punta del ramo delle
 * giganti rosse, Tully-Fisher…), diametro lineare e inclinazione.
 *
 * Il CSV si scarica dal servizio TAP della NASA (HEASARC, tabella "neargalcat"):
 *   https://heasarc.gsfc.nasa.gov/xamin/vo/tap  →  SELECT * FROM neargalcat
 *
 * Uso: node strumenti/converti-ungc.js neargalcat.csv
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'galassie-vicine.json');

/** Metodi di distanza del catalogo, in italiano. */
const METODI = {
  Cep: 'Cefeidi', TRGB: 'punta del ramo delle giganti rosse (TRGB)', SBF: 'fluttuazioni di brillanza superficiale',
  TF: 'relazione di Tully-Fisher', BS: 'stelle più luminose', mem: 'appartenenza a un gruppo', h: 'velocità (legge di Hubble)',
  "h'": 'velocità (legge di Hubble)', HB: 'ramo orizzontale', RR: 'stelle RR Lyrae', SN: 'supernova', CMD: 'diagramma colore-magnitudine',
  geom: 'metodo geometrico', PNLF: 'nebulose planetarie', FP: 'piano fondamentale', txt: 'vedi note del catalogo'
};

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const split = (l) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true;
      else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines.shift());
  return lines.map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v])));
}

function main() {
  const src = process.argv[2];
  if (!src) { console.log('Uso: node strumenti/converti-ungc.js neargalcat.csv'); process.exitCode = 1; return; }
  const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  const rows = parseCsv(fs.readFileSync(src, 'utf8'));
  const out = rows.map((r) => [
    r.name.trim(), num(r.ra), num(r.dec), num(r.distance), r.distance_method.trim() || null,
    num(r.linear_diameter), num(r.inclination), num(r.major_axis), num(r.radial_velocity), (r.neighbor_galaxy_name || '').trim() || null
  ]).filter((r) => r[1] !== null && r[2] !== null && r[3] !== null);
  fs.writeFileSync(OUT, JSON.stringify({
    descrizione: 'Galassie vicine (entro circa 11 Mpc) con distanza misurata senza il redshift.',
    fonte: 'Karachentsev, Makarov & Kaisina 2013, AJ 145, 101 (Updated Nearby Galaxy Catalog), versione HEASARC "neargalcat"',
    creato: new Date().toISOString().slice(0, 10),
    metodi: METODI,
    colonne: ['nome', 'ra', 'dec', 'distanza_mpc', 'metodo', 'diametro_kpc', 'inclinazione', 'asse_magg_arcmin', 'vel_kms', 'vicina_dominante'],
    galassie: out
  }));
  console.log(`Scritto ${OUT}: ${out.length} galassie, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB.`);
}

main();
