'use strict';
/**
 * a.l. arcana lucis – strumenti/converti-ammassi.js
 * Costruisce data/ammassi.json: ammassi aperti (con le stelle membri), ammassi
 * globulari e ammassi di galassie. Fonti, dal servizio TAP della NASA (HEASARC):
 *   - MWSC, Milky Way Star Clusters (Kharchenko et al. 2013, A&A 558, A53):
 *     posizione, raggi, moto proprio, distanza, arrossamento, età;
 *   - Tycho-2 (Høg et al. 2000, A&A 355, L27): stelle fino a V ≈ 11,8;
 *   - Harris 1996 (AJ 112, 1487), edizione 2010: globulari della Via Lattea;
 *   - MCXC (Piffaretti et al. 2011, A&A 534, A109): ammassi di galassie in raggi X.
 *
 * Stelle membri: stelle di Tycho-2 nella parte centrale dell'ammasso (raggio r1 di
 * MWSC) con moto proprio entro 5 mas/anno da quello dell'ammasso. La stessa conta in
 * una corona attorno all'ammasso dice quante sarebbero lì per caso: l'elenco si tiene
 * solo se almeno 8 stelle su 10 sono dell'ammasso.
 *
 * Uso: node strumenti/converti-ammassi.js       (serve la rete, circa 5 minuti)
 */
const fs = require('fs');
const path = require('path');
const { query } = require('./converti-galassie.js');

const DATA = path.join(__dirname, '..', 'data');
const OUT = path.join(DATA, 'ammassi.json');
const VT_MAX = 11.8;
const PM_CUT = 5;            // mas/anno: circa 2 volte l'errore di Tycho-2
const PURITY_MIN = 0.8;
const MEMBERS_MIN = 8;
const Z_MAX = 0.1;           // ammassi di galassie oltre z = 0,1: fuori dalla portata di queste foto
const RAD = Math.PI / 180;
// Voci di MWSC che non sono ammassi aperti: asterismi, doppioni, inesistenti, globulari.
const NOT_OPEN = new Set(['ast', 'dub', 'non', 'glo']);
const NOT_OPEN_BROAD = new Set(['g', 's']);

const sep = (a, b) => 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((b.dec - a.dec) * RAD / 2) ** 2 +
  Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.sin((b.ra - a.ra) * RAD / 2) ** 2))) / RAD;
const r = (x, n) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(n));
// "Melotte 22" e "Mel022" → "MEL22"
const norm = (s) => String(s || '').toUpperCase().replace(/[\s_\-.]/g, '').replace(/^MELOTTE/, 'MEL').replace(/^COLLINDER/, 'CR').replace(/^([A-Z]+)0+/, '$1');

/**
 * Pleiadi con un nome proprio (posizioni J2000). Alcione ed Elettra non hanno il moto
 * proprio in Tycho-2, perché sono troppo brillanti, ma sono membri certi: si aggiungono.
 */
const STAR_NAMES = { 'Melotte 22': [['Alcione', 56.8712, 24.1051], ['Atlante', 57.2906, 24.0534], ['Elettra', 56.2189, 24.1133],
  ['Maia', 56.4567, 24.3678], ['Merope', 56.5816, 23.9484], ['Taigeta', 56.3021, 24.4673], ['Pleione', 57.2967, 24.1367],
  ['Celeno', 56.2009, 24.2895], ['Asterope', 56.4770, 24.5545]] };

async function tycho() {
  const bands = [];
  for (let d = -90; d < 90; d += 3) {
    const rows = await query(`SELECT ra,dec,vt_mag,bt_mag,pm_ra,pm_dec FROM tycho2 WHERE dec>=${d} AND dec<${d === 87 ? 90.1 : d + 3} AND vt_mag<${VT_MAX}`);
    bands.push(rows.sort((a, b) => a.dec - b.dec));
    process.stdout.write('.');
  }
  console.log('');
  return bands.flat();
}

function near(stars, c, rad) {
  let lo = 0, hi = stars.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (stars[m].dec < c.dec - rad) lo = m + 1; else hi = m; }
  const out = [];
  for (let i = lo; i < stars.length && stars[i].dec <= c.dec + rad; i++) if (sep(c, stars[i]) <= rad) out.push(stars[i]);
  return out;
}

function members(stars, c) {
  const r1 = c.r1, rIn = Math.max(c.r2, r1) * 1.2, rOut = Math.sqrt(rIn * rIn + Math.max(3 * r1 * r1, 0.6));
  const named = (s) => (STAR_NAMES[c.name] || []).find(([, ra, dec]) => sep(s, { ra, dec }) < 0.002);
  const moves = (s) => named(s) || (s.pm_ra != null && s.pm_dec != null && Math.hypot(s.pm_ra - c.pmRa, s.pm_dec - c.pmDec) <= PM_CUT);
  const all = near(stars, c, rOut).filter(moves);
  const inside = all.filter((s) => sep(c, s) <= r1);
  const ring = all.filter((s) => sep(c, s) > rIn).length;
  if (inside.length < MEMBERS_MIN) return null;
  const purity = 1 - (ring / (rOut * rOut - rIn * rIn)) * r1 * r1 / inside.length;
  if (purity < PURITY_MIN) return null;
  return { purity, stars: inside.sort((a, b) => a.vt_mag - b.vt_mag)
    // Da Tycho a Johnson (ESA 1997): V = VT − 0,090 (BT − VT); B − V = 0,850 (BT − VT)
    .map((s) => { const k = s.bt_mag != null ? s.bt_mag - s.vt_mag : null;
      return [r(s.ra, 4), r(s.dec, 4), r(s.vt_mag - 0.09 * (k || 0), 1), k == null ? null : r(0.85 * k, 2), ...(named(s) ? [named(s)[0]] : [])]; }) };
}

async function main() {
  const ngcFile = JSON.parse(fs.readFileSync(path.join(DATA, 'oggetti-ngc.json'), 'utf8'));
  const ngc = ngcFile.oggetti.filter((o) => ['OCl', 'Cl+N', '*Ass', 'GCl'].includes(o[1]))
    .map((o) => ({ name: o[0], type: o[1], ra: o[2], dec: o[3], maj: o[4], messier: o[5] }));
  const byName = new Map(ngc.map((o) => [norm(o.name), o]));
  const nearest = (c, types, tol) => ngc.filter((o) => types.includes(o.type) && (tol < 0.06 || !/^(NGC|IC)/.test(o.name)) && Math.abs(o.dec - c.dec) < tol && sep(c, o) < tol)
    .sort((a, b) => sep(c, a) - sep(c, b))[0];

  // Ammassi aperti
  const mw = await query('SELECT name,broad_type,cluster_type,ra,dec,central_radius,cluster_radius,pm_ra,pm_dec,distance,e_bv,log_age FROM mwsc');
  const stars = await tycho();
  console.log(`MWSC ${mw.length}, stelle Tycho-2 ${stars.length}`);
  const open = [];
  for (const m of mw) {
    if (NOT_OPEN.has(m.cluster_type) || NOT_OPEN_BROAD.has(m.broad_type)) continue;
    const c = { name: m.name, ra: m.ra, dec: m.dec, r1: m.central_radius, r2: m.cluster_radius, pmRa: m.pm_ra, pmDec: m.pm_dec };
    // Le sigle di OpenNGC valgono solo con lo stesso nome; Melotte 22 = M45 per posizione.
    const n = byName.get(norm(m.name)) || (/^(NGC|IC)/.test(m.name) ? null : nearest(c, ['OCl'], 0.1));
    const mem = members(stars, c);
    if (!n && !mem) continue;      // ammassi deboli senza sigla e senza membri riconoscibili
    open.push([m.name, n && norm(n.name) !== norm(m.name) ? n.name : null, n ? n.messier : null, r(m.ra, 4), r(m.dec, 4),
      n && n.maj ? n.maj : null, r(m.central_radius * 60, 1), r(m.distance, 0), r(m.e_bv, 3), r(m.log_age, 2),
      mem ? r(mem.purity, 2) : null, mem ? mem.stars : []]);
  }

  // Globulari
  const gc = await query('SELECT name,alt_name,ra,dec,helio_distance,galcen_distance,metallicity,vmag,core_radius,half_light_radius,core_collapse_flag FROM globclust');
  const globular = gc.filter((g) => g.half_light_radius).map((g) => {
    const n = byName.get(norm(g.name)) || nearest(g, ['GCl'], 0.05);
    return [g.name, n ? n.messier : null, g.alt_name && !/^M ?\d+$/.test(g.alt_name) ? g.alt_name : null, r(g.ra, 4), r(g.dec, 4),
      g.helio_distance, g.galcen_distance, g.metallicity == null ? null : r(g.metallicity, 2), r(g.vmag, 2), r(g.core_radius, 2), r(g.half_light_radius, 2), /c/i.test(g.core_collapse_flag || '') ? 1 : 0];
  });

  // Ammassi di galassie
  const mc = await query(`SELECT name,alt_name,other_names,ra,dec,redshift,mass_500,radius_500 FROM mcxc WHERE redshift<${Z_MAX}`);
  const galaxies = mc.map((g) => {
    const names = `${g.other_names || ''},${g.alt_name || ''}`;
    const abell = /\b(?:ABELL|A)\s*(\d{1,4})\b/i.exec(names);
    const other = (g.other_names || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean)[0] || g.alt_name;
    return [g.name, abell ? `Abell ${+abell[1]}` : null, other || null, r(g.ra, 4), r(g.dec, 4), r(g.redshift, 4), +g.mass_500.toPrecision(3), r(g.radius_500, 3)];
  });

  const out = {
    fonti: { aperti: 'MWSC (Kharchenko et al. 2013, A&A 558, A53)', stelle: 'Tycho-2 (Høg et al. 2000, A&A 355, L27)',
      globulari: 'Harris 1996, AJ 112, 1487 (edizione 2010)', galassie: 'MCXC (Piffaretti et al. 2011, A&A 534, A109)' },
    colonne_aperti: ['nome', 'nome_ngc', 'messier', 'ra', 'dec', 'diametro_arcmin', 'raggio_centrale_arcmin', 'dist_pc', 'e_bv', 'log_eta', 'purezza', 'stelle [ra, dec, V, B-V, nome]'],
    colonne_globulari: ['nome', 'messier', 'altro_nome', 'ra', 'dec', 'dist_kpc', 'dist_centro_kpc', 'fe_h', 'V', 'raggio_nucleo_arcmin', 'raggio_meta_luce_arcmin', 'nucleo_collassato'],
    colonne_galassie: ['nome', 'abell', 'altro_nome', 'ra', 'dec', 'redshift', 'massa_500_msole', 'raggio_500_mpc'],
    aperti: open, globulari: globular, galassie: galaxies
  };
  const rows = (a) => '[\n' + a.map((x) => JSON.stringify(x)).join(',\n') + '\n]';
  const { aperti, globulari, galassie, ...head } = out;
  fs.writeFileSync(OUT, JSON.stringify(head).slice(0, -1) + `,\n"aperti":${rows(open)},\n"globulari":${rows(globular)},\n"galassie":${rows(galaxies)}}\n`);
  const wm = open.filter((o) => o[11].length);
  console.log(`${OUT}: ${open.length} aperti (${wm.length} con membri, ${wm.reduce((s, o) => s + o[11].length, 0)} stelle), ${globular.length} globulari, ${galaxies.length} ammassi di galassie, ${(fs.statSync(OUT).size / 1e6).toFixed(2)} MB`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
