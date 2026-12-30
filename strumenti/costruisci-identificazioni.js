'use strict';
/**
 * ImageLab – strumenti/costruisci-identificazioni.js
 *
 * Costruisce data/identificazioni.json: per ogni nebulosa del catalogo interno
 * (Sharpless, RCW, nebulose NGC/IC di OpenNGC) gli altri nomi con cui SIMBAD
 * conosce lo stesso oggetto. Esempio: "Sh2-220" → NGC 1499, LBN 756,
 * "California Nebula". ImageLab usa questi legami per non mostrare la stessa
 * nebulosa due volte sotto codici diversi.
 *
 * Si lancia una volta sola, con la rete, dalla cartella imagelab:
 *     node strumenti\costruisci-identificazioni.js
 *
 * Usa gli stessi server SIMBAD dell'app (CDS, Harvard, IDIA), uno dopo l'altro.
 * Se si interrompe, rilanciandolo riparte dalle richieste già fatte (memoria
 * nella cartella strumenti\.cache-identificazioni).
 */

const fs = require('fs');
const path = require('path');
const catalogs = require('../main/catalogs');

const ROOT = path.join(__dirname, '..');
const CATALOG = path.join(ROOT, 'data', 'catalogo-imagelab.json');
const NGC = path.join(ROOT, 'data', 'nebulose-ngc.json');
const OUT = path.join(ROOT, 'data', 'identificazioni.json');
const CACHE = path.join(__dirname, '.cache-identificazioni');
const BATCH = 40;

/** Nomi SIMBAD che ci interessano: cataloghi di nebulose e nomi comuni. */
const KEEP = /^(SH 2-|Sh 2-|RCW |NGC |IC |M |LBN |NAME |\[ABB2014\] WISE |Ced |vdB |LDN |Barnard |B )/i;

const adqlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Nome nel formato del catalogo interno → nome come lo scrive SIMBAD. */
function toSimbad(name) {
  const sh = name.match(/^Sh2-(\d+)$/);
  if (sh) return `Sh 2-${sh[1]}`;
  return name;
}

/** Nome SIMBAD → formato del catalogo interno ("SH 2-220" → "Sh2-220", "M  42" → "M42"). */
function fromSimbad(id) {
  const s = String(id).replace(/\s+/g, ' ').trim();
  let m = s.match(/^SH 2-(\d+)/i);
  if (m) return `Sh2-${Number(m[1])}`;
  m = s.match(/^M (\d+)$/);
  if (m) return `M${m[1]}`;
  m = s.match(/^(NGC|IC) (\d+)(.*)$/);
  if (m) return `${m[1]} ${Number(m[2])}${m[3].trim() ? ' ' + m[3].trim() : ''}`;
  m = s.match(/^\[ABB2014\] (WISE .+)$/);
  if (m) return m[1];
  m = s.match(/^NAME (.+)$/);
  if (m) return `NAME ${m[1]}`;
  return s;
}

function namesToQuery() {
  const cat = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
  const iCat = cat.regioni_colonne.indexOf('catalogo');
  const names = new Set();
  for (const r of cat.regioni) {
    if (r[iCat] === 'Sharpless' || r[iCat] === 'RCW') names.add(r[0]);
  }
  try {
    const ngc = JSON.parse(fs.readFileSync(NGC, 'utf8'));
    for (const o of ngc.oggetti) names.add(o[0]);
  } catch (_) {
    console.log('Attenzione: data/nebulose-ngc.json non trovato, salto le nebulose NGC/IC.');
  }
  return [...names];
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  catalogs.setHooks({ log: (level, text) => { if (level !== 'info') console.log(`  ${text}`); } });
  const names = namesToQuery();
  console.log(`Nebulose da cercare in SIMBAD: ${names.length} (gruppi da ${BATCH}).`);

  // Prova iniziale su una nebulosa nota, nei due sensi (NGC → Sharpless e
  // Sharpless → NGC), per accorgersi subito se SIMBAD non capisce i nomi.
  for (const [ask, expect] of [['NGC 1499', 'Sh2-220'], ['Sh 2-220', 'NGC 1499']]) {
    const probe = await catalogs.tapQuery('simbad',
      `SELECT i2.id FROM ident AS i1 JOIN ident AS i2 ON i1.oidref = i2.oidref WHERE i1.id = ${adqlString(ask)}`,
      { cacheDir: CACHE, ttlDays: 3650 });
    const got = probe.map((r) => fromSimbad(r.id));
    if (!got.includes(expect)) {
      console.log(`Prova su ${ask} non riuscita: SIMBAD non ha restituito ${expect}. Risposta: ${got.join(', ') || '(vuota)'}`);
      console.log('Mandami questo messaggio: va corretto lo strumento.');
      process.exitCode = 1;
      return;
    }
    console.log(`Prova riuscita: ${ask} = ${got.filter((n) => n !== fromSimbad(ask) && /^(Sh2-|M\d|NGC |IC |LBN |NAME )/.test(n)).join(', ')}`);
  }

  const result = {};
  let done = 0;
  for (let i = 0; i < names.length; i += BATCH) {
    const part = names.slice(i, i + BATCH);
    const where = part.map((n) => `i1.id = ${adqlString(toSimbad(n))}`).join(' OR ');
    const adql = `SELECT i1.id AS q, i2.id AS other FROM ident AS i1 JOIN ident AS i2 ON i1.oidref = i2.oidref WHERE ${where}`;
    let rows;
    try {
      rows = await catalogs.tapQuery('simbad', adql, { cacheDir: CACHE, ttlDays: 3650 });
    } catch (e) {
      console.log(`Gruppo ${i / BATCH + 1}: errore (${e.message}). Rilancia lo strumento: ripartirà da qui.`);
      process.exitCode = 1;
      return;
    }
    for (const r of rows) {
      const q = fromSimbad(r.q);
      const other = String(r.other || '').replace(/\s+/g, ' ').trim();
      if (!KEEP.test(other)) continue;
      const o = fromSimbad(other);
      if (o === q) continue;
      // La chiave è il nome del catalogo interno a cui corrisponde la riga.
      const key = part.find((n) => fromSimbad(toSimbad(n)) === q) || q;
      (result[key] = result[key] || new Set()).add(o);
    }
    done += part.length;
    process.stdout.write(`\r  ${done}/${names.length} nebulose…`);
  }
  process.stdout.write('\n');

  const out = {
    descrizione: 'Altri nomi delle nebulose del catalogo interno secondo SIMBAD (tabella ident). ' +
      'Prodotto da strumenti/costruisci-identificazioni.js.',
    fonte: 'SIMBAD, CDS Strasbourg (Wenger et al. 2000, A&AS 143, 9)',
    creato: new Date().toISOString().slice(0, 10),
    nomi: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, [...v].sort()]))
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  const n = Object.keys(out.nomi).length;
  console.log(`Fatto: ${n} nebulose con altri nomi, scritte in ${OUT}`);
  console.log(`Esempio: Sh2-220 → ${(out.nomi['Sh2-220'] || []).join(', ') || '(nessuno)'}`);
}

main().catch((e) => {
  console.error('Errore:', e.message);
  process.exitCode = 1;
});
