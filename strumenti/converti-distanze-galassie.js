'use strict';
/**
 * Arcana Lucis – strumenti/converti-distanze-galassie.js
 * Costruisce data/galassie-distanze.json: distanze misurate delle galassie entro circa
 * 50 Mpc (160 milioni di anni luce) e membri dell'ammasso della Vergine. Così vicino la
 * velocità non basta: i moti locali contano quanto l'espansione dell'universo.
 *
 * Fonte: 50 Mpc Galaxy Catalog (Ohlson et al. 2024, AJ 167, 31), github.com/davidohlson/50MGC,
 * sempre nella stessa versione. Raccoglie:
 *   - Karachentsev et al., catalogo delle galassie del Volume Locale (aggiornato);
 *   - Mei et al. 2007 (ApJ 655, 144) e Cantiello et al. 2018 (ApJ 856, 126): fluttuazioni
 *     di brillanza superficiale;
 *   - misure pubblicate riportate da NED-D (Cefeidi, supernovae, SBF, TRGB);
 *   - Extended Virgo Cluster Catalog (Kim et al. 2014, ApJS 215, 22): membri dell'ammasso
 *     senza una misura propria, che prendono la distanza media.
 * Non si usano le stime dalla velocità (CF3-Z, NAM, h), quelle di HyperLeda e le misure
 * con errore oltre il 25%.
 *
 * Uso: node strumenti/converti-distanze-galassie.js [catalog.fits già scaricato]
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'data', 'galassie-distanze.json');
const URL_FITS = 'https://raw.githubusercontent.com/davidohlson/50MGC/eb23288a37fa2fead42362ae9d3f29cf9150e3c0/data/catalog.fits';
const RAD = Math.PI / 180;
const M87 = { ra: 187.706, dec: 12.391 };
const VIRGO_MPC = 16.5; const VIRGO_DEPTH = 4.5; const VIRGO_DEG = 9; const ZONE_DEG = 12;
/** Membri dell'ammasso che il catalogo lascia alla sola velocità. */
const MEMBERS = { NGC4303: 'M61: 17,0 Mpc, Anand et al. 2021, MNRAS 501, 3621', NGC4522: 'Kenney et al. 2004, AJ 127, 3361' };
/** Indicatore del catalogo → metodo. Le ultime tre righe sono metodi meno precisi. */
const METHOD = {
  SBF: 'S', Cepheids: 'C', Cep: 'C', SNIa: 'N', SN: 'N', TRGB: 'G', TRG: 'G', RR: 'R', HB: 'H', CMD: 'D', geom: 'E', GCLF: 'L',
  TF: 'T', BTF: 'T',
  mem: 'M',
  BS: 'B', BT: 'B'
};
const MAX_ERR = 0.25;
/**
 * Misure più recenti dalle nebulose planetarie: [Mpc, errore]. Per NGC 1433 e NGC 1512 la
 * distanza dalle giganti rosse del catalogo è circa la metà ed è messa in dubbio dall'articolo.
 */
const NEWER = { NGC1433: [18.94, 0.56], NGC1512: [17.93, 0.88], NGC1566: [16.84, 1.29], NGC1672: [15.8, 1.68] };
/** NGC 3384 è compagna di M105 (11,3 Mpc): i 9,4 Mpc del catalogo le separerebbero, resta la misura di UNGC. */
const SKIP = new Set(['NGC3384']);

const sep = (a, b) => 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((b.dec - a.dec) * RAD / 2) ** 2 +
  Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.sin((b.ra - a.ra) * RAD / 2) ** 2))) / RAD;

/** Prima tabella binaria di un file FITS: solo le colonne chieste. */
function readTable(buf, wanted) {
  let pos = 0;
  const header = () => {
    const h = {};
    for (;;) {
      const block = buf.toString('latin1', pos, pos + 2880); pos += 2880;
      for (let i = 0; i < 36; i++) {
        const card = block.slice(i * 80, i * 80 + 80); const key = card.slice(0, 8).trim();
        if (key === 'END') return h;
        if (card[8] !== '=') continue;
        const raw = card.slice(10).trim();
        h[key] = raw[0] === "'" ? raw.slice(1, raw.indexOf("'", 1)).trim() : raw.split('/')[0].trim();
      }
    }
  };
  let h = header();
  const size = (x) => { let n = Number(x.NAXIS) ? Math.abs(Number(x.BITPIX)) / 8 : 0; for (let i = 1; i <= Number(x.NAXIS); i++) n *= Number(x[`NAXIS${i}`]); return Math.ceil((n + Number(x.PCOUNT || 0)) / 2880) * 2880; };
  while (h.XTENSION !== 'BINTABLE') { pos += size(h); h = header(); }
  const BYTES = { L: 1, B: 1, A: 1, I: 2, J: 4, E: 4, K: 8, D: 8 }; const cols = {}; let off = 0;
  for (let i = 1; i <= Number(h.TFIELDS); i++) {
    const [, rep, type] = /^(\d*)([A-Z])/.exec(h[`TFORM${i}`]); const n = rep === '' ? 1 : Number(rep);
    if (!BYTES[type]) throw new Error(`colonna di tipo ${type} non prevista`);
    cols[h[`TTYPE${i}`]] = { off, type, n }; off += BYTES[type] * n;
  }
  const width = Number(h.NAXIS1); if (off !== width) throw new Error('larghezza delle righe non coerente');
  const get = { D: (p) => buf.readDoubleBE(p), E: (p) => buf.readFloatBE(p), J: (p) => buf.readInt32BE(p), I: (p) => buf.readInt16BE(p), K: (p) => Number(buf.readBigInt64BE(p)) };
  const rows = [];
  for (let r = 0; r < Number(h.NAXIS2); r++) {
    const o = {};
    for (const w of wanted) { const c = cols[w]; if (!c) throw new Error(`manca la colonna ${w}`); const p = pos + r * width + c.off; o[w] = c.type === 'A' ? buf.toString('latin1', p, p + c.n).replace(/\0/g, '').trim() : get[c.type](p); }
    rows.push(o);
  }
  return rows;
}

async function main() {
  let buf;
  if (process.argv[2]) buf = fs.readFileSync(process.argv[2]);
  else { const res = await fetch(URL_FITS); if (!res.ok) throw new Error(`catalog.fits: risposta ${res.status}`); buf = Buffer.from(await res.arrayBuffer()); }
  const all = readTable(buf, ['objname', 'ra', 'dec', 'bestdist', 'bestdist_error', 'bestdist_method', 'zind_indicator', 'zind_dist']);
  const out = []; const count = {};
  for (const g of all) {
    const s = sep(g, M87); const how = g.bestdist_method; let code = null; let src = null; let mpc = g.bestdist; let err = g.bestdist_error;
    if (MEMBERS[g.objname] || (how === 'EVCC' && s <= ZONE_DEG)) { code = 'A'; src = 'E'; }
    else if (how === 'Mei' || how === 'Cantiello') { code = 'S'; src = how[0]; }
    else if (how === 'NED-D' || how === 'Karachentsev') { code = METHOD[g.zind_indicator] || null; src = how[0]; }
    // Cefeidi e giganti rosse senza errore indicato: il catalogo ripiega sulla velocità, ma la misura c'è.
    else if (how === 'CF3-Z' && /^(Cepheids|TRGB)$/.test(g.zind_indicator) && g.zind_dist > 0) { code = METHOD[g.zind_indicator]; src = 'N'; mpc = g.zind_dist; err = null; }
    if (NEWER[g.objname]) { code = 'P'; src = 'P'; [mpc, err] = NEWER[g.objname]; }
    if (SKIP.has(g.objname) || !code || !(mpc > 0) || (code !== 'A' && err > MAX_ERR * mpc)) continue;
    mpc = code === 'A' ? null : +mpc.toFixed(mpc < 1 ? 3 : 2);
    const member = code === 'A' || (s <= VIRGO_DEG && Math.abs(mpc - VIRGO_MPC) <= VIRGO_DEPTH) ? 1 : 0;
    out.push([g.objname.replace(/^(NGC|IC)0*(\d)/, '$1 $2'), +g.ra.toFixed(4), +g.dec.toFixed(4), mpc, mpc && err > 0 ? +err.toFixed(mpc < 1 ? 3 : 2) : null, code, member, src]);
    count[code] = (count[code] || 0) + 1;
  }
  const head = {
    descrizione: 'Galassie vicine: distanza misurata, oppure appartenenza all\'ammasso della Vergine.',
    fonte: '50 Mpc Galaxy Catalog, Ohlson et al. 2024, AJ 167, 31',
    metodi: {
      S: 'fluttuazioni di brillanza superficiale', C: 'Cefeidi', N: 'supernova', G: 'punta del ramo delle giganti rosse (TRGB)', R: 'stelle RR Lyrae',
      H: 'ramo orizzontale', D: 'diagramma colore-magnitudine', E: 'metodo geometrico', L: 'luminosità dei suoi ammassi globulari', P: 'luminosità delle sue nebulose planetarie',
      T: 'relazione di Tully-Fisher', M: 'appartenenza a un gruppo', B: 'stelle più luminose', A: 'membro dell\'ammasso della Vergine'
    },
    meno_precisi: 'TMB',
    fonti: {
      P: 'Scheuermann et al. 2022, MNRAS 511, 6087',
      M: 'Mei et al. 2007, ApJ 655, 144', C: 'Cantiello et al. 2018, ApJ 856, 126', N: 'misure pubblicate, archivio NED-D',
      K: 'Karachentsev et al., catalogo delle galassie del Volume Locale', E: 'Extended Virgo Cluster Catalog, Kim et al. 2014, ApJS 215, 22'
    },
    colonne: ['nome', 'ra', 'dec', 'distanza_mpc (null: quella media dell\'ammasso)', 'errore_mpc', 'metodo', 'membro della Vergine', 'fonte']
  };
  fs.writeFileSync(OUT, `${JSON.stringify(head).slice(0, -1)},\n"galassie":[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`);
  console.log(`${OUT}: ${out.length} galassie`, count);
}

main().catch((e) => { console.error('Non riuscito:', e.message); process.exitCode = 1; });
