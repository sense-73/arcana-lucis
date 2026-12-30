'use strict';
/**
 * ImageLab – strumenti/converti-planetarie.js
 *
 * Costruisce data/nebulose-planetarie.json unendo quattro cataloghi pubblici,
 * collegati con il nome galattico PN G (es. 060.8-03.6 = M27):
 *
 *  1. Chornay & Walton 2021, A&A 656, A110 (VizieR J/A+A/656/A110/tablea1):
 *     posizioni e raggi dal database HASH (Parker et al. 2016), stato (vera,
 *     probabile, possibile), stella centrale identificata in Gaia EDR3 e distanza
 *     (mediana e percentili 16–84 della distribuzione combinata parallasse + statistica).
 *  2. González-Santamaría et al. 2021, A&A 656, A51 (J/A+A/656/A51 tablea1, tablea2):
 *     classe morfologica HASH (R, E, B, I, A, S), tipo spettrale della stella
 *     centrale (Weidmann et al. 2020), colore Gaia BP−RP, distanza Gaia.
 *  3. Stanghellini & Haywood 2010, ApJ 714, 1096 (J/ApJ/714/1096/table1):
 *     classe morfologica (R, E, B, BC).
 *  4. Acker et al. 1992, Strasbourg-ESO (HEASARC, tabella "plnebulae"): nomi
 *     alternativi, velocità di espansione in [OIII] e [NII], tipo spettrale storico,
 *     distanza statistica (vecchia, usata solo se manca Gaia).
 *
 * Download (tutti gratuiti):
 *   VizieR (mirror CfA): https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=<tabella>&-out.max=unlimited&-out.all
 *   HEASARC TAP: https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync  →  SELECT ... FROM plnebulae (CSV)
 *
 * Uso:
 *   node strumenti/converti-planetarie.js plnebulae.csv cw.tsv gs-tablea1.tsv gs-tablea2.tsv sh2010.tsv
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'nebulose-planetarie.json');

/** Nomi comuni in italiano delle planetarie più fotografate (chiave: nome normalizzato). */
const NOMI_IT = {
  NGC6853: 'Nebulosa Manubrio', NGC6720: 'Nebulosa Anello', NGC650: 'Piccolo Manubrio', NGC3587: 'Nebulosa Civetta',
  NGC7293: 'Nebulosa Elica', NGC6543: 'Nebulosa Occhio di Gatto', NGC7662: 'Nebulosa Palla di Neve Blu',
  NGC2392: 'Nebulosa Eschimese', NGC3242: 'Fantasma di Giove', NGC7009: 'Nebulosa Saturno', NGC6826: 'Nebulosa Occhio Ammiccante',
  NGC246: 'Nebulosa Teschio', NGC1514: 'Nebulosa Sfera di Cristallo', NGC7008: 'Nebulosa Feto', NGC40: 'Nebulosa Papillon',
  NGC6302: 'Nebulosa Insetto', NGC2346: 'Nebulosa Farfalla', NGC6210: 'Nebulosa Tartaruga', NGC1535: 'Occhio di Cleopatra',
  NGC2438: 'Planetaria in M46', NGC6781: 'Nebulosa Fantasma di Neve', NGC2440: 'Nebulosa Bozzolo di Stella', IC418: 'Nebulosa Spirografo',
  IC4406: 'Nebulosa Retina', NGC3132: 'Nebulosa Anello del Sud', NGC6369: 'Piccolo Fantasma', NGC6572: 'Nebulosa Smeraldo',
  NGC7027: 'NGC 7027', JONES1: 'Jones 1', SH2188: 'Nebulosa Girino Planetaria', ABELL21: 'Nebulosa Medusa', NGC1501: 'Nebulosa Ostrica'
};
/** Numeri di Messier delle planetarie. */
const MESSIER = { NGC6853: 'M27', NGC6720: 'M57', NGC650: 'M76', NGC651: 'M76', NGC3587: 'M97' };

const norm = (s) => String(s || '').toUpperCase().replace(/^PN\s*G/, '').replace(/[\s_]/g, '');
/** "NGC  650-51" → "NGC 650-51"; "M 27" → "M27". */
const tidy = (s) => String(s || '').trim().replace(/\s+/g, ' ').replace(/^M (\d+)$/, 'M$1');
/** Chiave dei nomi: "NGC 650/1" e "NGC 650-51" → "NGC650". */
const nameKey = (s) => tidy(s).toUpperCase().replace(/\s/g, '').replace(/^(NGC|IC)0*(\d+).*$/, '$1$2').replace(/^ABELL?(\d+)/, 'ABELL$1').replace(/^A(\d+)$/, 'ABELL$1');
const num = (v) => { const x = parseFloat(String(v).trim()); return Number.isFinite(x) ? x : null; };
const r4 = (x) => (x === null ? null : Math.round(x * 1e5) / 1e5);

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

/** TSV di VizieR: commenti "#", intestazione, riga delle unità, riga di trattini, dati. */
function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const head = lines.shift().split('\t').map((h) => h.trim());
  lines.shift(); lines.shift();
  return lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v.trim()])));
}

function main() {
  const [acker, cw, gs1, gs2, sh] = process.argv.slice(2);
  if (!sh) {
    console.error('Uso: node strumenti/converti-planetarie.js plnebulae.csv cw.tsv gs-tablea1.tsv gs-tablea2.tsv sh2010.tsv');
    process.exit(1);
  }
  const A = parseCsv(fs.readFileSync(acker, 'utf8'));
  const CW = parseTsv(fs.readFileSync(cw, 'utf8'));
  const G1 = parseTsv(fs.readFileSync(gs1, 'utf8'));
  const G2 = parseTsv(fs.readFileSync(gs2, 'utf8'));
  const SH = parseTsv(fs.readFileSync(sh, 'utf8'));

  const byPng = new Map();
  const get = (png) => {
    const k = norm(png);
    if (!byPng.has(k)) byPng.set(k, { g: k, names: [] });
    return byPng.get(k);
  };

  // 1. HASH tramite Chornay & Walton: posizione, raggio, stato, stella centrale, distanza.
  for (const r of CW) {
    if (!r.PNG || !/^[TL]$/.test(r.pnStat)) continue; // solo planetarie vere (T) o probabili (L)
    const o = get(r.PNG);
    const rel = num(r.Rel);
    if (o.cwRel !== undefined && !(rel > o.cwRel)) continue; // più righe: la stella con l'identificazione più affidabile
    o.cwRel = rel;
    if (r.Name) o.names.unshift(tidy(r.Name));
    o.ra = num(r.pnRAdeg); o.de = num(r.pnDEdeg);
    o.r = num(r.pnRad);
    o.st = r.pnStat;
    if (rel !== null && rel >= 0.5) {
      o.cs = { ra: r4(num(r.RA_ICRS)), de: r4(num(r.DE_ICRS)), G: num(r.Gmag) };
      const pc = num(r.rcomb);
      if (pc) o.d = { pc: Math.round(pc), lo: Math.round(num(r.b_rcomb)), hi: Math.round(num(r.B_rcomb)), s: 'cw' };
    }
  }

  // 2. González-Santamaría et al. 2021: colore, tipo spettrale, morfologia HASH, distanza Gaia.
  for (const r of G1) {
    if (!r.PNG) continue;
    const o = byPng.get(norm(r.PNG));
    if (!o) continue;
    if (r.Group !== 'A' && o.gsGroup === 'A') continue;
    o.gsGroup = r.Group;
    const c = num(r['BP-RP']);
    if (o.cs && c !== null) o.cs.bprp = c;
    if (r.OName) o.names.push(tidy(r.OName));
  }
  for (const r of G2) {
    if (!r.PNG) continue;
    const o = byPng.get(norm(r.PNG));
    if (!o) continue;
    if (r.Morph) o.mh = r.Morph;
    if (r.SpType) { o.cs = o.cs || {}; o.cs.sp = r.SpType; o.cs.spSrc = 'w20'; }
    const pc = num(r.Dist);
    if (!o.d && pc) o.d = { pc, lo: num(r.b_Dist), hi: num(r.B_Dist), s: 'gs' };
  }

  // 3. Stanghellini & Haywood 2010: morfologia ("?" = non classificata).
  for (const r of SH) {
    if (!r.PNG) continue;
    const o = byPng.get(norm(r.PNG));
    if (o && r.Morph && r.Morph !== '?') o.ms = r.Morph;
  }

  // 4. Acker et al. 1992: nomi, velocità di espansione, tipo spettrale e distanza storici.
  let ackerOnly = 0;
  for (const r of A) {
    if (!r.pn_name) continue;
    let o = byPng.get(norm(r.pn_name));
    if (!o) {
      // Planetaria assente da HASH (o solo "possibile"): la si tiene solo se ha un diametro.
      if (!(num(r.opt_diameter) > 0)) continue;
      o = get(r.pn_name);
      o.ra = num(r.ra); o.de = num(r.dec); o.r = num(r.opt_diameter) / 2; o.st = 'A';
      ackerOnly++;
    }
    o.names.push(...[r.name, r.alt_name_1, r.alt_name_2, r.alt_name_3].filter(Boolean).map(tidy));
    const vo = num(r.exp_velocity_1); const vn = num(r.exp_velocity_2);
    if (vo || vn) o.v = { o: vo, n: vn };
    if (r.spect_type_1 && !(o.cs && o.cs.sp)) { o.cs = o.cs || {}; o.cs.sp = tidy(r.spect_type_1); o.cs.spSrc = 'a92'; }
    if (r.vmag_cstar && o.cs && !Number.isFinite(o.cs.G)) o.cs.V = num(r.vmag_cstar);
    const sd = num(r.statdist_1) || num(r.distance_1);
    if (!o.d && sd) o.d = { pc: Math.round(sd * 1000), s: 'a92' };
  }

  const out = [];
  for (const o of byPng.values()) {
    if (!Number.isFinite(o.ra) || !Number.isFinite(o.de) || !(o.r > 0)) continue;
    const names = [];
    for (const n of o.names) if (n && !names.some((x) => nameKey(x) === nameKey(n))) names.push(n);
    const keys = names.map(nameKey);
    const messier = keys.map((k) => MESSIER[k]).find(Boolean) || names.find((n) => /^M\d+$/.test(n)) || null;
    const main = names.find((n) => /^(NGC|IC) /.test(n)) || names[0] || `PN G${o.g}`;
    const aliases = [messier, ...names.filter((n) => n !== main && !/^M\d+$/.test(n)), `PN G${o.g}`].filter(Boolean);
    const common = keys.map((k) => NOMI_IT[k]).find(Boolean) || null;
    const e = { g: o.g, n: main, a: aliases.slice(0, 6), ra: r4(o.ra), de: r4(o.de), r: Math.round(o.r * 10) / 10, st: o.st };
    if (common && common !== main) e.c = common;
    if (o.cs && (o.cs.ra || o.cs.sp)) e.cs = o.cs;
    if (o.d) e.d = o.d;
    if (o.v) e.v = o.v;
    if (o.mh) e.mh = o.mh;
    if (o.ms) e.ms = o.ms;
    out.push(e);
  }
  out.sort((a, b) => a.ra - b.ra);
  const json = {
    fonte: 'Chornay & Walton 2021 (A&A 656, A110; HASH, Parker et al. 2016); González-Santamaría et al. 2021 (A&A 656, A51); ' +
      'Stanghellini & Haywood 2010 (ApJ 714, 1096); Acker et al. 1992 (Strasbourg-ESO, HEASARC "plnebulae")',
    campi: 'g PN G · n nome · a altri nomi · c nome comune · ra/de gradi · r raggio (″) · st stato HASH (T vera, L probabile; A solo Acker) · ' +
      'cs stella centrale {ra,de,G,bprp,sp,spSrc} · d distanza pc {pc,lo,hi,s: cw|gs|a92} · v espansione km/s {o [OIII], n [NII]} · ' +
      'mh morfologia HASH · ms morfologia Stanghellini & Haywood 2010',
    planetarie: out
  };
  fs.writeFileSync(OUT, JSON.stringify(json));
  const n = (f) => out.filter(f).length;
  console.log(`Scritto ${OUT}: ${out.length} planetarie (${ackerOnly} solo da Acker 1992).`);
  console.log(`  con distanza Gaia ${n((e) => e.d && e.d.s !== 'a92')}, con classe HASH ${n((e) => e.mh)}, con classe S&H 2010 ${n((e) => e.ms)}, ` +
    `con una classe ${n((e) => e.mh || e.ms)}, con velocità di espansione ${n((e) => e.v)}.`);
}

main();
