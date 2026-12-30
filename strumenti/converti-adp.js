'use strict';
/**
 * ImageLab – strumenti/converti-adp.js
 *
 * Converte il database degli oggetti di AstroDashboard PRO (database.js) nel file
 * di dati di ImageLab data/oggetti-adp.json. Da rilanciare quando il database di
 * ADP cambia, così le due app restano allineate.
 *
 * Uso (dalla cartella imagelab):
 *   node strumenti/converti-adp.js "percorso\di\AstrodashboardPro\database.js"
 */
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.log('Indica il percorso di database.js di AstroDashboard PRO.');
  process.exit(1);
}
const code = fs.readFileSync(src, 'utf8');
// database.js dichiara "const dsoDatabase = [...]": lo si valuta in un contesto isolato.
const vm = require('vm');
const ctx = {};
vm.runInNewContext(`${code}\n;this.__db = (typeof dsoDatabase !== 'undefined') ? dsoDatabase : null;`, ctx, { timeout: 2000 });
const db = ctx.__db;
if (!Array.isArray(db)) {
  console.log('In database.js non trovo l\'elenco "dsoDatabase".');
  process.exit(1);
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const oggetti = db.map((o) => ({
  id: o.id,
  nome: o.name,
  nome_it: o.it || null,
  nome_en: o.en || null,
  tipo: o.type || null,
  ra: num(o.ra) !== null ? Math.round(num(o.ra) * 15 * 10000) / 10000 : null, // ore → gradi
  dec: num(o.dec),
  dimensione_arcmin: num(o.size),
  magnitudine: o.mag || null,
  distanza: o.dist || null,
  wikipedia: o.link || null,
  descrizione_it: o.desc_it || null,
  descrizione_en: o.desc_en || null,
  consiglio_it: o.tips_it || null
})).filter((o) => o.ra !== null && o.dec !== null);

const out = {
  versione: 1,
  fonte: 'AstroDashboard PRO (database.js), © Enrico Salis. Descrizioni con link a Wikipedia.',
  convertito: new Date().toISOString().slice(0, 10),
  oggetti
};
const dest = path.join(__dirname, '..', 'data', 'oggetti-adp.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 1));
console.log(`Convertiti ${oggetti.length} oggetti in ${dest}`);
