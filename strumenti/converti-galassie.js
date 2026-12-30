'use strict';
/**
 * a.l. arcana lucis – strumenti/converti-galassie.js
 * Costruisce data/galassie-extra.json: le galassie che NON sono in OpenNGC (data/oggetti-ngc.json).
 *
 * Fonti, scaricate dal servizio TAP della NASA (HEASARC):
 *   - PGC 2003 (HYPERLEDA I, Paturel et al. 2003, A&A 412, 45): posizione, diametro,
 *     rapporto tra gli assi, angolo di posizione, tipo morfologico;
 *   - UZC (Updated Zwicky Catalog, Falco et al. 1999, PASP 111, 438): velocità
 *     eliocentrica e magnitudine B di Zwicky, quasi solo cielo nord.
 *
 * Entrano le galassie PGC da 0,63′ in su, quelle senza diametro ma con una sigla UGC, CGCG, ESO
 * o MCG (di solito più luminose della magnitudine 15,7) e tutte quelle UZC.
 * Una sigla NGC o IC nel PGC non basta per escluderle: per OpenNGC può indicare altro. CGCG 514-066
 * è "NGC 7326" nel PGC, ma in OpenNGC NGC 7326 è una stella doppia, e la galassia mancava da entrambi.
 * Uso: node strumenti/converti-galassie.js      (serve la rete, circa un minuto)
 */
const fs = require('fs');
const path = require('path');

const TAP = 'https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync';
const OUT = process.env.OUT || path.join(__dirname, '..', 'data', 'galassie-extra.json');
const OPENNGC = path.join(__dirname, '..', 'data', 'oggetti-ngc.json');
const LOG_D_MIN = 0.8;        // log10(diametro in decimi di primo): 0,8 = 0,63′
const LOG_D_FETCH = 0.6;      // si scarica un po' di più, per dare una forma alle UZC piccole
const MATCH_ARCSEC = 30;      // stessa galassia nei due cataloghi
const ROW_CAP = 100000;       // limite di righe del servizio

/** Legge un VOTable con dati BINARY (l'unico formato offerto dal servizio). */
function parseVoTable(xml) {
  const fields = [...xml.matchAll(/<FIELD\b([^>]*?)(\/>|>([\s\S]*?)<\/FIELD>)/g)].map((m) => {
    const at = (k) => (new RegExp(`\\b${k}="([^"]*)"`).exec(m[1]) || [])[1];
    const nul = /<VALUES\b[^>]*\bnull="([^"]*)"/.exec(m[3] || '');
    return { name: at('name'), type: at('datatype'), size: at('arraysize'), nul: nul ? Number(nul[1]) : null };
  });
  const stream = /<STREAM[^>]*encoding="base64"[^>]*>([\s\S]*?)<\/STREAM>/.exec(xml);
  if (!stream || !fields.length) throw new Error('VOTable senza dati BINARY.');
  const b = Buffer.from(stream[1], 'base64');
  const rows = [];
  let p = 0;
  while (p < b.length) {
    const row = {};
    for (const f of fields) {
      let v;
      if (f.type === 'char') {
        let n = f.size ? Number(f.size) : 1;
        if (f.size && f.size.includes('*')) { n = b.readInt32BE(p); p += 4; }
        v = b.toString('latin1', p, p + n).replace(/\0/g, '').trim(); p += n;
      } else if (f.type === 'double') { v = b.readDoubleBE(p); p += 8; }
      else if (f.type === 'float') { v = b.readFloatBE(p); p += 4; }
      else if (f.type === 'int') { v = b.readInt32BE(p); p += 4; }
      else if (f.type === 'short') { v = b.readInt16BE(p); p += 2; }
      else throw new Error(`Tipo VOTable non previsto: ${f.type}`);
      if (typeof v === 'number' && (!Number.isFinite(v) || v === f.nul)) v = null;
      row[f.name] = v;
    }
    rows.push(row);
  }
  return rows;
}

async function query(adql) {
  const res = await fetch(TAP, { method: 'POST',
    body: new URLSearchParams({ REQUEST: 'doQuery', LANG: 'ADQL', QUERY: adql }) });
  const text = await res.text();
  if (!res.ok || !/QUERY_STATUS" value="OK"/.test(text)) throw new Error('Risposta non valida da HEASARC: ' + text.slice(0, 600));
  const rows = parseVoTable(text);
  if (rows.length >= ROW_CAP) throw new Error('Risposta troncata: servono fasce più strette.');
  return rows;
}

const num = (s) => (s === '' || s == null || !Number.isFinite(Number(s)) ? null : Number(s));
const NGC_IC = /^\(?(NGC|IC)\s*\d/i;

/** "CGCG272-18" → "CGCG 272-018", "UGC1234" → "UGC 1234", "MCG9-23-025" → "MCG +09-23-025". */
function pretty(s) {
  let m;
  if ((m = /^UGC(\d+)([A-Z]?)$/.exec(s))) return `UGC ${+m[1]}${m[2]}`;
  if ((m = /^CGCG(\d+)-(\d+)$/.exec(s))) return `CGCG ${m[1].padStart(3, '0')}-${m[2].padStart(3, '0')}`;
  if ((m = /^ESO(\d+)-(\d+)$/.exec(s))) return `ESO ${m[1].padStart(3, '0')}-${m[2].padStart(3, '0')}`;
  if ((m = /^MCG([+-]?)(\d+)-(\d+)-(\d+)$/.exec(s))) {
    return `MCG ${m[1] || '+'}${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}-${m[4].padStart(3, '0')}`;
  }
  return null;
}
function bestName(pgc, alts) {
  const names = alts.map(pretty).filter(Boolean);
  for (const p of ['UGC', 'CGCG', 'ESO', 'MCG']) {
    const n = names.find((x) => x.startsWith(p + ' '));
    if (n) return n;
  }
  return pgc;
}

const RAD = Math.PI / 180;
function sepArcsec(a, b) {
  const dRa = ((a.ra - b.ra + 540) % 360 - 180) * Math.cos((a.dec + b.dec) / 2 * RAD);
  return Math.hypot(dRa, a.dec - b.dec) * 3600;
}

/**
 * Galassie e nomi di OpenNGC. covers(g, sigla): la galassia PGC è già lì? Sì entro 30″ da una galassia,
 * o entro 60″ se la sigla è la stessa: nei gruppi stretti (NGC 3647) le vicine sono galassie diverse.
 */
function openNgc() {
  const raw = JSON.parse(fs.readFileSync(OPENNGC, 'utf8')).oggetti;
  const names = new Set(raw.map((o) => o[0].replace(/\s/g, '')));
  const grid = new Map();
  for (const o of raw) {
    if (!/^G(Pair|Trpl|Group)?$/.test(o[1])) continue;
    const k = Math.floor(o[3] * 2);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ ra: o[2], dec: o[3], name: o[0].replace(/\s/g, ''), tol: Math.max(MATCH_ARCSEC, (o[4] || 0) * 18) });
  }
  return {
    known: (n) => names.has(n),
    covers: (g, code) => { const k = Math.floor(g.dec * 2); for (let i = k - 1; i <= k + 1; i++) for (const o of grid.get(i) || []) if (sepArcsec(g, o) < (code && code === o.name ? Math.max(60, o.tol) : o.tol)) return true; return false; }
  };
}

async function main() {
  const pgc = [];
  const ngc = openNgc();
  const add = (r) => {
    const logD = num(r.apparent_diam), logR = num(r.log_axis_ratio), pa = num(r.position_angle);
    const maj = logD == null ? null : 10 ** logD / 10;
    const alts = [r.alt_name_1, r.alt_name_2, r.alt_name_3, r.alt_name_4].map((x) => (x || '').trim());
    const g = { ra: num(r.ra), dec: num(r.dec), logD, maj, min: logR == null || maj == null ? null : maj / 10 ** logR,
      pa: pa == null || pa < 0 || pa > 180 ? null : pa, type: r.morph_type || null, pgcName: r.name, name: bestName(r.name, alts) };
    const code = alts.find((a) => NGC_IC.test(a));
    g.ngc = !!code && ngc.covers(g, code.replace(/[^A-Z0-9]/g, ''));
    // Sigla che OpenNGC non usa (es. IC 5269B): non crea confusione, è il nome più conosciuto.
    if (code && !g.ngc && /^(NGC|IC)\d+[A-Z]?$/.test(code) && !ngc.known(code)) g.name = code.replace(/^(NGC|IC)/, '$1 ');
    pgc.push(g);
  };
  const edges = [-90.1, -45, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 90.1];
  for (let i = 0; i + 1 < edges.length; i++) {
    const rows = await query('SELECT name,ra,dec,morph_type,apparent_diam,log_axis_ratio,position_angle,' +
      `alt_name_1,alt_name_2,alt_name_3,alt_name_4 FROM pgc2003 WHERE apparent_diam>=${LOG_D_FETCH} ` +
      `AND dec>=${edges[i]} AND dec<${edges[i + 1]}`);
    console.log(`PGC ${edges[i]}…${edges[i + 1]}°: ${rows.length}`);
    rows.forEach(add);
  }
  // Senza diametro, ma con una sigla di un catalogo di galassie luminose. Le sigle tra parentesi o
  // con "!" sono dubbie. Se entro 30″ c'è già una galassia con il diametro, è la stessa.
  const like = ['UGC', 'CGCG', 'ESO', 'MCG'].flatMap((c) => [1, 2, 3, 4].map((i) => `alt_name_${i} LIKE '${c}%'`)).join(' OR ');
  const bare = (await query('SELECT name,ra,dec,object_type,morph_type,apparent_diam,log_axis_ratio,position_angle,' +
    `alt_name_1,alt_name_2,alt_name_3,alt_name_4 FROM pgc2003 WHERE apparent_diam IS NULL AND (${like})`))
    .filter((r) => /^(G|M)$/.test(r.object_type));
  const sized = new Map();
  for (const g of pgc) { const k = Math.floor(g.dec * 10); if (!sized.has(k)) sized.set(k, []); sized.get(k).push(g); }
  const before = pgc.length;
  for (const r of bare) {
    const o = { ra: num(r.ra), dec: num(r.dec) }; const k = Math.floor(o.dec * 10);
    if ([k - 1, k, k + 1].some((i) => (sized.get(i) || []).some((g) => sepArcsec(g, o) < MATCH_ARCSEC))) continue;
    add(r); const g = pgc[pgc.length - 1]; g.named = g.name !== r.name; g.ngc = g.ngc || ngc.covers(g);
  }
  console.log(`PGC senza diametro, con sigla: ${pgc.length - before}`);
  const uzc = (await query('SELECT ra,dec,bmag,radial_velocity,zncat_name,alt_name FROM uzc'))
    .map((r) => ({ ra: num(r.ra), dec: num(r.dec), b: num(r.bmag), v: num(r.radial_velocity),
      zn: r.zncat_name, alt: r.alt_name }));
  console.log(`UZC: ${uzc.length}`);

  // Ogni galassia UZC va alla PGC più vicina, entro 30″.
  const grid = new Map();
  for (const g of pgc) {
    const k = Math.floor(g.dec * 10);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(g);
  }
  let orphan = 0;
  const extra = [];
  for (const u of uzc) {
    const k = Math.floor(u.dec * 10);
    let best = null, d = MATCH_ARCSEC;
    for (let i = k - 1; i <= k + 1; i++) for (const g of grid.get(i) || []) {
      const s = Math.abs(g.dec - u.dec) * 3600 > d ? Infinity : sepArcsec(g, u);
      if (s < d) { d = s; best = g; }
    }
    if (best) { if (!best.uzc || d < best.uzcSep) { best.uzc = u; best.uzcSep = d; } } else {
      orphan++;
      if (!NGC_IC.test(u.alt)) extra.push({ ...u, name: `Zwicky ${u.zn}`, uzc: u });
    }
  }
  console.log(`UZC senza corrispondenza PGC: ${orphan}`);

  const r = (x, n) => (x == null ? null : +x.toFixed(n));
  const out = pgc.filter((g) => !g.ngc && (g.logD >= LOG_D_MIN || g.uzc || g.named)).concat(extra)
    .sort((a, b) => a.dec - b.dec)
    .map((g) => [g.name, r(g.ra, 4), r(g.dec, 4), r(g.maj, 2), r(g.min, 2), g.pa ?? null, g.type || null,
      g.uzc ? g.uzc.v : null, g.uzc ? r(g.uzc.b, 1) : null,
      g.pgcName && g.pgcName !== g.name ? +g.pgcName.replace(/\D/g, '') : null]);
  const trim = (x) => { while (x[x.length - 1] == null) x.pop(); return x; };   // i null finali si omettono
  const json = { fonte: 'PGC 2003 (Paturel et al. 2003, A&A 412, 45); velocità e magnitudini B: UZC (Falco et al. 1999, PASP 111, 438)',
    colonne: ['nome', 'ra', 'dec', 'asse_magg_arcmin', 'asse_min_arcmin', 'angolo_pos', 'hubble', 'vel_kms', 'mag_b', 'pgc'] };
  // Una riga per galassia, ordinate per declinazione (la ricerca nel campo usa l'ordine).
  fs.writeFileSync(OUT, JSON.stringify(json).slice(0, -1) + ',"galassie":[\n' +
    out.map((x) => JSON.stringify(trim(x))).join(',\n') + '\n]}\n');
  console.log(`${OUT}: ${out.length} galassie, ${out.filter((x) => x[7] != null).length} con velocità, ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB`);
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { query };   // usato anche da converti-ammassi.js
