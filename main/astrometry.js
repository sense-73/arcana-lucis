'use strict';

/**
 * a.l. arcana lucis – main/astrometry.js
 *
 * Plate solving di riserva con il servizio online di astrometry.net
 * (nova.astrometry.net), usato quando ASTAP non trova la soluzione.
 * Serve la chiave personale dell'utente (gratuita: si trova nel profilo del sito).
 *
 * Interfaccia del servizio (documentazione: astrometry.net/doc/net/api.html):
 *   POST api/login                {apikey}            -> {status, session}
 *   POST api/upload  (multipart)  request-json + file -> {status, subid}
 *   GET  api/submissions/SUBID                        -> {jobs, job_calibrations, ...}
 *   GET  api/jobs/JOBID                               -> {status: solving|success|failure}
 *   GET  wcs_file/JOBID                               -> intestazione FITS con la soluzione
 *   GET  rdls_file/JOBID                              -> stelle di riferimento (tabella FITS)
 *
 * Le foto vengono caricate come NON pubbliche e senza permessi d'uso commerciale
 * o di modifica.
 *
 * Il risultato ha la stessa forma di astap.solve(), più:
 *   solver: 'astrometry.net', jobId, referenceStars [{raDeg, decDeg}]
 * Le stelle di riferimento servono a verificare l'orientamento verticale
 * anche quando SIMBAD non risponde.
 */

const fs = require('fs');
const path = require('path');
const { buildWcs } = require('./astap');

const CONFIG = {
  baseUrl: 'https://nova.astrometry.net',
  requestTimeoutMs: 30000,      // singola richiesta (login, stato, download)
  uploadTimeoutMs: 180000,      // caricamento della foto
  pollIntervalMs: 5000,
  totalTimeoutMs: 8 * 60 * 1000 // limite complessivo, coda compresa
};

const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.fit': 'application/fits', '.fits': 'application/fits', '.fts': 'application/fits'
};

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
});

function abortError() {
  const e = new Error('Ricerca su astrometry.net annullata.');
  e.aborted = true;
  return e;
}

/** Messaggio leggibile per un errore di rete. */
function networkMessage(e) {
  if (e && e.aborted) return e.message;
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'nessuna risposta in tempo';
  const code = e && e.cause && e.cause.code;
  return code ? `errore di rete (${code})` : `errore di rete (${(e && e.message) || e})`;
}

/**
 * Richiesta HTTP con limite di tempo. Restituisce la Response;
 * gli errori di rete diventano errori con messaggio in italiano.
 */
async function request(url, options, timeoutMs, outerSignal) {
  const signals = [AbortSignal.timeout(timeoutMs)];
  if (outerSignal) signals.push(outerSignal);
  try {
    return await fetch(url, { ...options, signal: AbortSignal.any(signals) });
  } catch (e) {
    if (outerSignal && outerSignal.aborted) throw abortError();
    const err = new Error(`astrometry.net non raggiungibile: ${networkMessage(e)}.`);
    err.unavailable = true;
    throw err;
  }
}

async function requestJson(url, options, timeoutMs, signal) {
  const res = await request(url, options, timeoutMs, signal);
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`astrometry.net ha risposto con un errore (HTTP ${res.status}).`);
    err.unavailable = res.status >= 500 || res.status === 429;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch (_) {
    const err = new Error('Risposta di astrometry.net non leggibile (forse il servizio è in manutenzione).');
    err.unavailable = true;
    throw err;
  }
}

async function requestBytes(url, timeoutMs, signal) {
  const res = await request(url, {}, timeoutMs, signal);
  if (!res.ok) throw new Error(`Download da astrometry.net non riuscito (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Modulo "request-json" previsto dall'interfaccia di astrometry.net. */
function jsonForm(obj) {
  return new URLSearchParams({ 'request-json': JSON.stringify(obj) });
}

/* ------------------------------------------------------------------ */
/* FITS: intestazione e tabelle binarie (solo quanto serve qui)        */
/* ------------------------------------------------------------------ */

function parseFitsValue(raw) {
  const s = raw.trim();
  if (s.startsWith("'")) {
    const m = s.match(/^'((?:[^']|'')*)'/);
    return m ? m[1].replace(/''/g, "'").trim() : '';
  }
  const v = s.split('/')[0].trim();
  if (v === 'T') return true;
  if (v === 'F') return false;
  const n = Number(v.replace(/D/i, 'E'));
  return Number.isFinite(n) ? n : v;
}

/** Legge un'unità FITS (HDU) a partire da offset; restituisce {cards, dataOffset}. */
function readHeader(bytes, offset = 0) {
  const cards = {};
  let off = offset;
  for (;;) {
    if (off + 2880 > bytes.length) throw new Error('File FITS di astrometry.net incompleto.');
    let end = false;
    for (let i = 0; i < 36; i++) {
      const card = Buffer.from(bytes.subarray(off + i * 80, off + i * 80 + 80)).toString('latin1');
      const key = card.slice(0, 8).trim();
      if (key === 'END') { end = true; break; }
      if (key && card.slice(8, 10) === '= ') cards[key] = parseFitsValue(card.slice(10));
    }
    off += 2880;
    if (end) break;
  }
  return { cards, dataOffset: off };
}

/** Dimensione in byte dei dati di un'unità FITS, arrotondata ai blocchi da 2880. */
function dataBytes(c) {
  const naxis = c.NAXIS || 0;
  if (!naxis) return 0;
  let n = Math.abs(c.BITPIX) / 8;
  for (let i = 1; i <= naxis; i++) n *= c['NAXIS' + i] || 0;
  n += c.PCOUNT || 0;
  return Math.ceil(n / 2880) * 2880;
}

const TFORM_BYTES = { L: 1, X: 1 / 8, B: 1, I: 2, J: 4, K: 8, A: 1, E: 4, D: 8, C: 8, M: 16, P: 8, Q: 16 };

/** Estrae RA e Dec (gradi) dalla prima tabella binaria di un file FITS. */
function readRaDecTable(bytes) {
  const primary = readHeader(bytes, 0);
  let off = primary.dataOffset + dataBytes(primary.cards);
  while (off + 2880 <= bytes.length) {
    const { cards, dataOffset } = readHeader(bytes, off);
    if (cards.XTENSION === 'BINTABLE') {
      const nFields = cards.TFIELDS || 0;
      const rowBytes = cards.NAXIS1;
      const rows = cards.NAXIS2;
      const cols = {};
      let colOff = 0;
      for (let i = 1; i <= nFields; i++) {
        const m = String(cards['TFORM' + i] || '').trim().match(/^(\d*)([A-Z])/);
        if (!m) throw new Error('Tabella di astrometry.net non riconosciuta.');
        const repeat = m[1] === '' ? 1 : Number(m[1]);
        const type = m[2];
        const name = String(cards['TTYPE' + i] || '').trim().toUpperCase();
        cols[name] = { offset: colOff, type };
        colOff += Math.ceil(repeat * (TFORM_BYTES[type] || 0));
      }
      const ra = cols.RA;
      const dec = cols.DEC;
      if (!ra || !dec) return [];
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const get = (pos, type) => (type === 'D' ? view.getFloat64(pos, false) : view.getFloat32(pos, false));
      if (!/[DE]/.test(ra.type) || !/[DE]/.test(dec.type)) return [];
      const out = [];
      for (let r = 0; r < rows; r++) {
        const base = dataOffset + r * rowBytes;
        if (base + rowBytes > bytes.length) break;
        const raDeg = get(base + ra.offset, ra.type);
        const decDeg = get(base + dec.offset, dec.type);
        if (Number.isFinite(raDeg) && Number.isFinite(decDeg)) out.push({ raDeg, decDeg });
      }
      return out;
    }
    off = dataOffset + dataBytes(cards);
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Plate solving                                                       */
/* ------------------------------------------------------------------ */

async function login(apiKey, signal) {
  const res = await requestJson(`${CONFIG.baseUrl}/api/login`,
    { method: 'POST', body: jsonForm({ apikey: apiKey }) }, CONFIG.requestTimeoutMs, signal);
  if (res.status !== 'success' || !res.session) {
    const err = new Error('Chiave di astrometry.net non accettata: controllala in Impostazioni.');
    err.badKey = true;
    throw err;
  }
  return res.session;
}

/** Parametri di caricamento: privacy, posizione e scala quando sono note. */
function uploadParams(session, opts, imageHeight) {
  const p = {
    session,
    publicly_visible: 'n',
    allow_commercial_use: 'n',
    allow_modifications: 'n'
  };
  if (Number.isFinite(opts.raDeg) && Number.isFinite(opts.decDeg)) {
    p.center_ra = opts.raDeg;
    p.center_dec = opts.decDeg;
    p.radius = Number.isFinite(opts.radiusDeg) ? opts.radiusDeg : 5;
  }
  if (Number.isFinite(opts.fovDeg) && opts.fovDeg > 0 && imageHeight > 0) {
    // L'altezza del campo diventa una scala in secondi d'arco per pixel, con un margine ampio.
    p.scale_units = 'arcsecperpix';
    p.scale_type = 'ev';
    p.scale_est = (opts.fovDeg * 3600) / imageHeight;
    p.scale_err = opts.fovFromUser ? 25 : 50;
  }
  return p;
}

/**
 * Plate solving su astrometry.net.
 *
 * @param {string} imagePath
 * @param {object} opts {apiKey, raDeg, decDeg, radiusDeg, fovDeg, fovFromUser,
 *                       imageHeight, onProgress(fase, dettaglio), signal}
 */
async function solve(imagePath, opts = {}) {
  const { apiKey, onProgress = () => {}, signal } = opts;
  if (!apiKey) throw new Error('Manca la chiave di astrometry.net (Impostazioni).');
  const deadline = Date.now() + CONFIG.totalTimeoutMs;
  const ext = path.extname(imagePath).toLowerCase();
  const bytes = fs.readFileSync(imagePath);

  onProgress('login', 'collegamento');
  const session = await login(apiKey, signal);

  onProgress('upload', `invio della foto (${(bytes.length / 1048576).toFixed(1)} MB)`);
  const form = new FormData();
  form.append('request-json', JSON.stringify(uploadParams(session, opts, opts.imageHeight)));
  form.append('file', new Blob([bytes], { type: MIME[ext] || 'application/octet-stream' }), path.basename(imagePath));
  const up = await requestJson(`${CONFIG.baseUrl}/api/upload`, { method: 'POST', body: form }, CONFIG.uploadTimeoutMs, signal);
  if (up.status !== 'success' || !up.subid) {
    throw new Error(`astrometry.net ha rifiutato la foto${up.errormessage ? `: ${up.errormessage}` : '.'}`);
  }
  const subid = up.subid;

  let jobId = null;
  const started = Date.now();
  for (;;) {
    if (Date.now() > deadline) {
      throw new Error(`astrometry.net non ha completato la ricerca in ${CONFIG.totalTimeoutMs / 60000} minuti (richiesta ${subid}). Riprova più tardi.`);
    }
    await sleep(CONFIG.pollIntervalMs, signal);
    const minutes = Math.floor((Date.now() - started) / 60000);
    const elapsed = minutes ? ` da ${minutes} min` : '';
    if (!jobId) {
      const sub = await requestJson(`${CONFIG.baseUrl}/api/submissions/${subid}`, {}, CONFIG.requestTimeoutMs, signal);
      const jobs = (sub.jobs || []).filter((j) => j != null);
      if (!jobs.length) { onProgress('queue', `in coda${elapsed}`); continue; }
      jobId = jobs[jobs.length - 1];
    }
    const job = await requestJson(`${CONFIG.baseUrl}/api/jobs/${jobId}`, {}, CONFIG.requestTimeoutMs, signal);
    if (job.status === 'success') break;
    if (job.status === 'failure') {
      return {
        solved: false,
        solver: 'astrometry.net',
        jobId,
        error: 'Nessuna soluzione trovata nemmeno da astrometry.net. Prova con una versione meno elaborata della foto (per esempio lo stack prima dello stretch).'
      };
    }
    onProgress('solving', `ricerca in corso${elapsed}`);
  }

  onProgress('download', 'lettura del risultato');
  const wcsBytes = await requestBytes(`${CONFIG.baseUrl}/wcs_file/${jobId}`, CONFIG.requestTimeoutMs, signal);
  const { cards } = readHeader(wcsBytes, 0);
  if (cards.CTYPE1 && !/TAN/.test(String(cards.CTYPE1))) {
    throw new Error(`Soluzione di astrometry.net in una proiezione non supportata (${cards.CTYPE1}).`);
  }
  const wcs = buildWcs(cards);

  let referenceStars = [];
  try {
    referenceStars = readRaDecTable(await requestBytes(`${CONFIG.baseUrl}/rdls_file/${jobId}`, CONFIG.requestTimeoutMs, signal));
  } catch (_) { /* facoltative: senza, l'orientamento si verifica con i cataloghi */ }

  return { solved: true, solver: 'astrometry.net', jobId, wcs, referenceStars, warning: null };
}

module.exports = { CONFIG, solve, readHeader, readRaDecTable, uploadParams };
