'use strict';

/**
 * a.l. arcana lucis – main/album.js
 *
 * Album personale delle foto analizzate, salvato in una cartella scelta
 * dall'utente. Eseguito nel processo principale di Electron (Node.js).
 *
 * Struttura della cartella:
 *
 *   <album>/
 *     album.json                  indice: un elemento per analisi (per galleria e filtri)
 *     analisi/<id>/
 *       immagine.<ext>            copia della foto originale (per i FITS e le foto molto
 *                                 grandi: la versione ridotta usata per l'analisi, in PNG o JPG)
 *       miniatura.jpg             miniatura generata dall'interfaccia
 *       analisi.json              soluzione astrometrica, dati dei cataloghi,
 *                                 risultati dei modelli, stato dei livelli
 *     .cestino/<id>/              analisi rimosse (recuperabili, mai cancellate subito)
 *
 * Scelte:
 *  - ogni scrittura è "atomica" (file temporaneo + rinomina), così un'interruzione
 *    non lascia file a metà;
 *  - se album.json è danneggiato o mancante, l'indice si ricostruisce leggendo
 *    le cartelle delle analisi;
 *  - la rimozione sposta l'analisi in .cestino; lo svuotamento è un'azione separata;
 *  - gli identificativi sono controllati, così nessun percorso esce dall'album.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA_VERSION = 1;
const INDEX_FILE = 'album.json';
const ANALYSES_DIR = 'analisi';
const TRASH_DIR = '.cestino';
const ANALYSIS_FILE = 'analisi.json';
const THUMB_FILE = 'miniatura.jpg';
const IMAGE_BASENAME = 'immagine';
const ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.fit', '.fits', '.fts', '.tif', '.tiff'];

/* ------------------------------------------------------------------ */
/* Utilità                                                             */
/* ------------------------------------------------------------------ */

/** Scrive un file in modo atomico: prima un file temporaneo, poi la rinomina. */
function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function writeJson(file, obj) {
  writeAtomic(file, JSON.stringify(obj, null, 2));
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Identificativo leggibile e ordinabile: AAAAMMGG-hhmmss-xxxxxx. */
function newId(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-` +
    `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

function assertId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new Error('Identificativo di analisi non valido.');
}

/** Converte Buffer, Uint8Array o ArrayBuffer in Buffer. */
function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  throw new Error('Dati della miniatura non validi.');
}

/** Riassunto di un'analisi per l'indice (quello che serve a galleria e filtri). */
function summarize(id, analysis) {
  return {
    id,
    title: analysis.title || analysis.object || 'Senza titolo',
    object: analysis.object || null,
    date: analysis.date || null,
    categories: Array.isArray(analysis.categories) ? analysis.categories : [],
    // Categoria, tipo e titolo per la galleria (src/core/categorie.js); null nelle analisi più vecchie.
    album: analysis.album && typeof analysis.album === 'object' ? analysis.album : null,
    imageFile: analysis.imageFile || null,
    hasThumbnail: !!analysis.hasThumbnail,
    createdAt: analysis.createdAt,
    updatedAt: analysis.updatedAt
  };
}

/* ------------------------------------------------------------------ */
/* Album                                                               */
/* ------------------------------------------------------------------ */

/**
 * Apre (o crea) un album nella cartella indicata.
 * @param {string} dir cartella scelta dall'utente
 */
function openAlbum(dir) {
  if (typeof dir !== 'string' || !dir) throw new Error('Cartella dell\'album non indicata.');
  const root = path.resolve(dir);
  const analysesDir = path.join(root, ANALYSES_DIR);
  const trashDir = path.join(root, TRASH_DIR);
  const indexFile = path.join(root, INDEX_FILE);

  fs.mkdirSync(analysesDir, { recursive: true });

  const dirOf = (id) => { assertId(id); return path.join(analysesDir, id); };

  /** Ricostruisce l'indice leggendo tutte le cartelle delle analisi. */
  function rebuildIndex() {
    const entries = [];
    for (const name of fs.readdirSync(analysesDir)) {
      if (!ID_PATTERN.test(name)) continue;
      try {
        entries.push(summarize(name, readJson(path.join(analysesDir, name, ANALYSIS_FILE))));
      } catch (_) {
        // Cartella incompleta o danneggiata: si ignora, senza cancellare nulla.
      }
    }
    entries.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const index = { schema: SCHEMA_VERSION, entries };
    writeJson(indexFile, index);
    return index;
  }

  function loadIndex() {
    try {
      const index = readJson(indexFile);
      if (index && Array.isArray(index.entries)) return index;
    } catch (_) { /* assente o danneggiato */ }
    return rebuildIndex();
  }

  /** Inserisce o sostituisce una voce dell'indice (mai duplicati). */
  function upsert(index, entry) {
    const i = index.entries.findIndex((e) => e.id === entry.id);
    if (i >= 0) index.entries[i] = entry; else index.entries.push(entry);
  }

  function saveIndex(index) {
    index.entries.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    writeJson(indexFile, index);
  }

  /**
   * Elenco delle analisi, dalla più recente.
   * @param {{category?: string, search?: string}} [filter]
   */
  function list(filter = {}) {
    const q = (filter.search || '').trim().toLowerCase();
    return loadIndex().entries.filter((e) =>
      (!filter.category || e.categories.includes(filter.category)) &&
      (!q || `${e.title} ${e.object || ''}`.toLowerCase().includes(q)));
  }

  /** Categorie presenti nell'album con il numero di analisi per ciascuna. */
  function categories() {
    const counts = {};
    for (const e of loadIndex().entries) for (const c of e.categories) counts[c] = (counts[c] || 0) + 1;
    return counts;
  }

  /**
   * Aggiunge un'analisi all'album.
   * @param {Object} params
   * @param {string} params.imagePath percorso della foto originale (viene copiata)
   * @param {Object} params.analysis dati dell'analisi (soluzione, cataloghi, risultati, livelli)
   * @param {Buffer|Uint8Array|ArrayBuffer} [params.thumbnail] miniatura JPEG
   * @param {Buffer|Uint8Array|ArrayBuffer} [params.reduced] immagine PNG o JPG da salvare al
   *   posto della foto originale (FITS e foto molto grandi)
   * @returns {Object} la voce dell'indice
   */
  function add({ imagePath, analysis, thumbnail, reduced }) {
    if (!analysis || typeof analysis !== 'object') throw new Error('Dati dell\'analisi mancanti.');
    const ext = path.extname(imagePath || '').toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(ext)) throw new Error('Formato della foto non supportato dall\'album.');
    if (!fs.existsSync(imagePath)) throw new Error('Foto originale non trovata.');

    const small = reduced ? toBuffer(reduced) : null;
    const smallExt = !small ? '' : small.toString('latin1', 1, 4) === 'PNG' ? '.png' : small[0] === 0xff && small[1] === 0xd8 ? '.jpg' : null;
    if (smallExt === null) throw new Error('Versione ridotta della foto non valida.');

    const id = newId();
    const folder = dirOf(id);
    fs.mkdirSync(folder);
    try {
      const imageFile = IMAGE_BASENAME + (smallExt || ext);
      if (small) writeAtomic(path.join(folder, imageFile), small);
      else fs.copyFileSync(imagePath, path.join(folder, imageFile));
      if (thumbnail) writeAtomic(path.join(folder, THUMB_FILE), toBuffer(thumbnail));

      const now = new Date().toISOString();
      const record = {
        ...analysis,
        schema: SCHEMA_VERSION,
        id,
        originalFileName: path.basename(imagePath),
        imageFile,
        hasThumbnail: !!thumbnail,
        createdAt: now,
        updatedAt: now
      };
      writeJson(path.join(folder, ANALYSIS_FILE), record);

      const index = loadIndex();
      const entry = summarize(id, record);
      upsert(index, entry);
      saveIndex(index);
      return entry;
    } catch (e) {
      // Un'aggiunta fallita non deve lasciare cartelle a metà.
      fs.rmSync(folder, { recursive: true, force: true });
      throw e;
    }
  }

  /** Legge un'analisi completa. */
  function get(id) {
    const folder = dirOf(id);
    const file = path.join(folder, ANALYSIS_FILE);
    if (!fs.existsSync(file)) throw new Error('Analisi non trovata nell\'album.');
    return readJson(file);
  }

  /** Percorsi dei file di un'analisi (foto e miniatura), per mostrarli o esportarli. */
  function files(id) {
    const record = get(id);
    const folder = dirOf(id);
    return {
      image: path.join(folder, record.imageFile),
      thumbnail: record.hasThumbnail ? path.join(folder, THUMB_FILE) : null
    };
  }

  /**
   * Aggiorna un'analisi (per esempio lo stato dei livelli o il titolo).
   * Campi protetti (id, schema, file, date di creazione) non sono modificabili.
   */
  function update(id, patch) {
    const record = get(id);
    const protectedKeys = ['id', 'schema', 'imageFile', 'originalFileName', 'createdAt', 'hasThumbnail'];
    const clean = { ...patch };
    for (const k of protectedKeys) delete clean[k];
    const updated = { ...record, ...clean, updatedAt: new Date().toISOString() };
    writeJson(path.join(dirOf(id), ANALYSIS_FILE), updated);

    const index = loadIndex();
    const entry = summarize(id, updated);
    upsert(index, entry);
    saveIndex(index);
    return entry;
  }

  /** Sposta un'analisi nel cestino dell'album (recuperabile). */
  function remove(id) {
    const folder = dirOf(id);
    if (!fs.existsSync(folder)) throw new Error('Analisi non trovata nell\'album.');
    fs.mkdirSync(trashDir, { recursive: true });
    fs.renameSync(folder, path.join(trashDir, id));
    const index = loadIndex();
    index.entries = index.entries.filter((e) => e.id !== id);
    saveIndex(index);
  }

  /** Elenco delle analisi nel cestino. */
  function trashList() {
    if (!fs.existsSync(trashDir)) return [];
    return fs.readdirSync(trashDir).filter((n) => ID_PATTERN.test(n)).map((id) => {
      try { return summarize(id, readJson(path.join(trashDir, id, ANALYSIS_FILE))); } catch (_) { return { id }; }
    });
  }

  /** Ripristina un'analisi dal cestino. */
  function restore(id) {
    assertId(id);
    const from = path.join(trashDir, id);
    if (!fs.existsSync(from)) throw new Error('Analisi non trovata nel cestino.');
    fs.renameSync(from, dirOf(id));
    const index = loadIndex();
    upsert(index, summarize(id, readJson(path.join(dirOf(id), ANALYSIS_FILE))));
    saveIndex(index);
  }

  /**
   * Svuota il cestino in modo definitivo. L'interfaccia deve chiedere conferma
   * all'utente prima di chiamarla, indicando quante analisi verranno eliminate.
   * @returns {number} analisi eliminate
   */
  function emptyTrash() {
    if (!fs.existsSync(trashDir)) return 0;
    let n = 0;
    for (const name of fs.readdirSync(trashDir)) {
      if (!ID_PATTERN.test(name)) continue;
      fs.rmSync(path.join(trashDir, name), { recursive: true, force: true });
      n++;
    }
    return n;
  }

  return {
    root,
    list,
    categories,
    add,
    get,
    files,
    update,
    remove,
    trashList,
    restore,
    emptyTrash,
    rebuildIndex
  };
}

module.exports = { SCHEMA_VERSION, openAlbum };
