'use strict';

/**
 * a.l. arcana lucis – main/catalogs.js
 *
 * Interrogazioni ai cataloghi astronomici pubblici e gratuiti, eseguite nel
 * processo principale di Electron (Node.js 18+, fetch nativo). Nessun database
 * viene ospitato: i dati si chiedono ai servizi solo quando servono e si salvano
 * in una cache locale sul computer dell'utente.
 *
 * Prima fonte: il catalogo interno (main/local-catalog.js, dati in data/), che
 * funziona anche senza rete. I servizi online lo arricchiscono quando rispondono.
 *
 * Servizi usati:
 *  - SIMBAD TAP: nomi degli oggetti ("M42" → coordinate), oggetti nel campo,
 *    tipi di oggetto, tipi spettrali, identificativi Gaia, distanze pubblicate.
 *    Si provano più server in ordine (Strasburgo, Harvard CfA, IDIA): se uno non
 *    risponde o restituisce un errore HTTP, si passa al successivo, e quello
 *    che ha funzionato viene usato per primo nelle richieste seguenti.
 *  - Distanze di Bailer-Jones et al. 2021 da Gaia EDR3: archivio ESA
 *    (external.gaiaedr3_distance) con il servizio GAVO (gedr3dist.main) come riserva.
 *
 * Responsabilità di questo file: SOLO recuperare i dati. Le decisioni
 * scientifiche (quali stelle sono "motore", compatibilità delle distanze, ecc.)
 * spettano ai modelli di categoria.
 *
 * NOTA DI VERIFICA: i nomi di tabelle e colonne sono raccolti in CONFIG.
 * Quelli segnati "da verificare" non sono stati controllati contro i servizi
 * reali. Prima del primo rilascio eseguire verifySchema(): interroga
 * TAP_SCHEMA di ogni servizio e segnala le colonne mancanti.
 */

const fs = require('fs');
const path = require('path');
const localStars = require('./local-stars.js');
const crypto = require('crypto');
const local = require('./local-catalog');

const USER_AGENT = 'ArcanaLucis/0.1 (app desktop per astrofotografi; https://github.com/)';

const CONFIG = {
  services: {
    // Server SIMBAD in ordine di preferenza (stesso servizio, stesse tabelle).
    simbad: {
      urls: [
        // Indirizzi ufficiali delle copie (pagina "SIMBAD mirrors" del CDS).
        'https://simbad.cds.unistra.fr/simbad/sim-tap/sync',
        'https://simbad.cfa.harvard.edu/simbad/sim-tap/sync',
        'https://simbad.idia.ac.za/simbad/sim-tap/sync'
      ]
    },
    gaiaEsa: {
      urls: ['https://gea.esac.esa.int/tap-server/tap/sync']
    },
    gaiaGavo: {
      urls: ['https://dc.g-vo.org/tap/sync']
    }
  },
  simbad: {
    // Tabella "basic": main_id, ra, dec, otype, sp_type sono documentati.
    // galdim_majaxis (dimensione apparente, arcmin): da verificare.
    basicColumns: ['oid', 'main_id', 'ra', 'dec', 'otype', 'sp_type', 'galdim_majaxis'],
    // Codici del tipo "regione HII": la forma breve "HII" è nella gerarchia
    // ufficiale; "HIIReg" è l'etichetta estesa. Si accettano entrambe.
    hiiOtypes: ['HII', 'HIIReg'],
    // Tabella delle misure di distanza dalla letteratura: da verificare.
    distanceTable: 'mesDistance',
    distanceColumns: ['oidref', 'dist', 'unit', 'minus_err', 'plus_err', 'method', 'bibcode']
  },
  gaiaDistances: {
    // Colonne documentate per il catalogo di Bailer-Jones et al. 2021.
    columns: ['source_id', 'r_med_geo', 'r_lo_geo', 'r_hi_geo',
      'r_med_photogeo', 'r_lo_photogeo', 'r_hi_photogeo'],
    esaTable: 'external.gaiaedr3_distance',
    gavoTable: 'gedr3dist.main'
  },
  timeoutMs: 15000,          // per server: un servizio sano risponde in pochi secondi
  pauseAfterFailureMs: 10 * 60 * 1000, // un server guasto non si interroga per 10 minuti
  pauseAfterOverloadMs: 2 * 60 * 1000,  // un server sovraccarico si riprova dopo 2 minuti
  cacheTtlDays: 30,
  maxIdsPerQuery: 200
};

/* ------------------------------------------------------------------ */
/* Utilità                                                             */
/* ------------------------------------------------------------------ */

/** Numero finito o null. */
function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Racchiude una stringa ADQL tra apici, raddoppiando gli apici interni. */
function adqlString(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

/** Controlla che una coppia di coordinate sia valida. */
function assertCoords(raDeg, decDeg) {
  if (!Number.isFinite(raDeg) || !Number.isFinite(decDeg) ||
      raDeg < 0 || raDeg >= 360 || decDeg < -90 || decDeg > 90) {
    throw new Error('Coordinate non valide.');
  }
}

/** Condizione ADQL "punto dentro il cerchio". */
function coneCondition(raDeg, decDeg, radiusDeg) {
  assertCoords(raDeg, decDeg);
  if (!(radiusDeg > 0 && radiusDeg <= 30)) throw new Error('Raggio di ricerca non valido.');
  return `CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', ${raDeg}, ${decDeg}, ${radiusDeg})) = 1`;
}

/** Divide un elenco in blocchi di dimensione massima n. */
function chunk(list, n) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/**
 * Interpreta un testo CSV (RFC 4180: campi tra virgolette, virgolette raddoppiate,
 * a capo dentro i campi) in un array di oggetti con le intestazioni come chiavi.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const o = {};
    header.forEach((h, i) => { o[h] = r[i] !== undefined ? r[i] : ''; });
    return o;
  });
}

/* ------------------------------------------------------------------ */
/* Cache locale                                                        */
/* ------------------------------------------------------------------ */

function cacheKey(parts) {
  return crypto.createHash('sha1').update(parts.join('\u0000')).digest('hex');
}

function cacheRead(cacheDir, key, ttlDays) {
  if (!cacheDir) return null;
  try {
    const entry = JSON.parse(fs.readFileSync(path.join(cacheDir, key + '.json'), 'utf8'));
    const ageDays = (Date.now() - entry.savedAt) / 86400000;
    return ageDays <= ttlDays ? entry.data : null;
  } catch (_) {
    return null;
  }
}

function cacheWrite(cacheDir, key, data) {
  if (!cacheDir) return;
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, key + '.json'), JSON.stringify({ savedAt: Date.now(), data }));
  } catch (_) {
    // La cache è un aiuto, non un requisito: un errore di scrittura non blocca l'analisi.
  }
}

/* ------------------------------------------------------------------ */
/* Richieste HTTP                                                      */
/* ------------------------------------------------------------------ */

/**
 * Collegamenti con l'app: registro delle azioni e interruzione dell'analisi.
 * hooks.log(level, text) scrive nel pannello "Registro"; hooks.signal() restituisce
 * l'AbortSignal dell'analisi in corso.
 */
const hooks = { log: null, signal: null };

function setHooks(h) {
  Object.assign(hooks, h || {});
}

function hlog(level, text) {
  try { if (hooks.log) hooks.log(level, text); } catch (_) { /* il registro non deve fermare i cataloghi */ }
}

function isCancelled() {
  const s = hooks.signal && hooks.signal();
  return !!(s && s.aborted);
}

function cancelError() {
  const e = new Error('Analisi interrotta.');
  e.cancelled = true;
  return e;
}

/** Errore di rete con il codice tecnico, per messaggi diagnosticabili. */
function networkError(e) {
  const codes = [];
  let c = e && e.cause;
  while (c) { if (c.code) codes.push(c.code); c = c.cause; }
  return new Error(codes.length ? `${e.message} (${codes.join(', ')})` : e.message);
}

/** Richiesta HTTP con tempo massimo. Restituisce {status, ok, text}; lancia solo per errori di rete. */
async function httpText(url, init = {}, timeoutMs = CONFIG.timeoutMs) {
  if (isCancelled()) throw cancelError();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // L'interruzione dell'analisi chiude subito anche la richiesta in corso.
  const outer = hooks.signal && hooks.signal();
  const onAbort = () => controller.abort();
  if (outer) outer.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...(init.headers || {}) },
      signal: controller.signal
    });
    const text = await res.text();
    return { status: res.status, ok: res.ok, text };
  } catch (e) {
    if (isCancelled()) throw cancelError();
    if (e.name === 'AbortError') throw new Error('nessuna risposta in tempo');
    throw networkError(e);
  } finally {
    clearTimeout(timer);
    if (outer) outer.removeEventListener('abort', onAbort);
  }
}

/** Server preferito per ogni servizio: l'ultimo che ha risposto correttamente. */
const preferredUrl = {};

/**
 * Server in pausa dopo un guasto: url → {until, reason}. Finché la pausa dura
 * il server non viene interrogato, così non si aspetta il timeout a ogni richiesta.
 */
const pausedUntil = {};

function pauseServer(url, reason, ms = CONFIG.pauseAfterFailureMs) {
  pausedUntil[url] = { until: Date.now() + ms, reason };
}

/** Messaggi con cui i servizi TAP segnalano un sovraccarico momentaneo. */
const OVERLOAD_RE = /too busy|no connection available|overload|try (again )?later|temporarily unavailable/i;

function isPaused(url) {
  const p = pausedUntil[url];
  if (!p) return false;
  if (Date.now() >= p.until) { delete pausedUntil[url]; return false; }
  return true;
}

/** Annulla tutte le pause (pulsante "Riprova i cataloghi"). */
function resetPauses() {
  for (const k of Object.keys(pausedUntil)) delete pausedUntil[k];
}

/**
 * Esegue una query ADQL su un servizio TAP sincrono e restituisce le righe.
 *
 * @param {string} serviceKey chiave in CONFIG.services
 * @param {string} adql
 * @param {{cacheDir?: string, ttlDays?: number, timeoutMs?: number, online?: boolean}} [opts]
 *   online: false = nessuna richiesta in rete, solo le risposte già salvate su questo computer
 * @returns {Promise<Object[]>}
 */
async function tapQuery(serviceKey, adql, opts = {}) {
  const service = CONFIG.services[serviceKey];
  if (!service) throw new Error(`Servizio sconosciuto: ${serviceKey}`);

  const key = cacheKey([serviceKey, adql]);
  const cached = cacheRead(opts.cacheDir, key, opts.ttlDays ?? CONFIG.cacheTtlDays);
  if (cached) {
    hlog('info', `${serviceKey}: ${cached.length} righe dalla memoria locale (richiesta già fatta di recente)`);
    return cached;
  }
  if (opts.online === false) {
    const e = new Error('Servizi online non interrogati.');
    e.offline = true;
    throw e;
  }

  const body = new URLSearchParams({
    REQUEST: 'doQuery',
    LANG: 'ADQL',
    FORMAT: 'csv',
    QUERY: adql
  });

  // Ordine dei server: prima quello che ha funzionato l'ultima volta.
  const urls = service.urls.slice();
  const pref = preferredUrl[serviceKey];
  if (pref && urls.includes(pref)) urls.sort((a, b) => (a === pref ? -1 : b === pref ? 1 : 0));

  const failures = [];
  let text = null;
  let t0 = Date.now();
  let usedHost = '';
  for (const url of urls) {
    if (isCancelled()) throw cancelError();
    const host = new URL(url).host;
    if (isPaused(url)) {
      const p = pausedUntil[url];
      const min = Math.ceil((p.until - Date.now()) / 60000);
      failures.push(`${host}: in pausa per ${min} min dopo l'errore "${p.reason}"`);
      hlog('warn', `${serviceKey} ${host}: in pausa per ${min} min ("${p.reason}"), salto al server successivo`);
      continue;
    }
    let res;
    t0 = Date.now();
    hlog('info', `${serviceKey}: richiesta a ${host}…`);
    try {
      res = await httpText(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      }, opts.timeoutMs);
    } catch (e) {
      if (e.cancelled) throw e;
      failures.push(`${host}: ${e.message}`);
      hlog('warn', `${serviceKey} ${host}: ${e.message}, provo il server successivo`);
      pauseServer(url, e.message);
      continue; // server irraggiungibile: si prova il successivo
    }

    if (/^\s*<\?xml|<VOTABLE/i.test(res.text)) {
      const m = res.text.match(/<INFO[^>]*name="QUERY_STATUS"[^>]*value="ERROR"[^>]*>([\s\S]*?)<\/INFO>/i);
      const detail = m ? m[1].trim() : '';
      // Server sovraccarico (es. "TAP service too busy! No connection available"):
      // non è un errore della query, quindi pausa breve e si prova il server successivo.
      if (OVERLOAD_RE.test(detail)) {
        failures.push(`${host}: server sovraccarico`);
        hlog('warn', `${serviceKey} ${host}: server sovraccarico, provo il server successivo`);
        pauseServer(url, 'server sovraccarico', CONFIG.pauseAfterOverloadMs);
        continue;
      }
      // Errore nella query (QUERY_STATUS=ERROR): non dipende dal server,
      // quindi non si provano gli altri.
      hlog('error', `${serviceKey} ${host}: errore nella richiesta (${detail || 'risposta non valida'})`);
      throw new Error(`Errore da ${serviceKey}: ${detail || 'risposta non valida'}`);
    }
    if (!res.ok) {
      failures.push(`${host}: HTTP ${res.status}`);
      hlog('warn', `${serviceKey} ${host}: HTTP ${res.status}, provo il server successivo`);
      pauseServer(url, `HTTP ${res.status}`);
      continue; // server con problemi (es. 404, 5xx): si prova il successivo
    }
    preferredUrl[serviceKey] = url;
    text = res.text;
    usedHost = host;
    break;
  }
  if (text === null) {
    hlog('error', `${serviceKey}: nessun server ha risposto`);
    const err = new Error(`Servizio ${serviceKey} non raggiungibile su nessun server (${failures.join('; ')}).`);
    err.unavailable = true;
    throw err;
  }

  const rows = parseCsv(text);
  hlog('info', `${serviceKey} (${usedHost}): ${rows.length} righe in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  cacheWrite(opts.cacheDir, key, rows);
  return rows;
}

/* ------------------------------------------------------------------ */
/* Risoluzione dei nomi (SIMBAD)                                       */
/* ------------------------------------------------------------------ */

/**
 * Converte il nome di un oggetto in coordinate J2000, tramite SIMBAD.
 * SIMBAD normalizza da solo l'identificativo quando si confronta ident.id con
 * "=" (per esempio "m1" diventa "M 1"; guida ADQL di SIMBAD, funzione normId).
 * @param {string} name es. "M42", "NGC 2244", "Sh2-292"
 * @returns {Promise<{name: string, raDeg: number, decDeg: number, otype: string|null}>}
 */
async function resolveName(name, opts = {}) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Indica il nome di un oggetto.');
  if (clean.length > 80) throw new Error('Nome dell\'oggetto troppo lungo.');

  const fromLocal = local.resolveName(clean);
  if (fromLocal) return fromLocal;
  if (opts.localOnly) throw new Error(`"${clean}" non è una sigla completa.`);

  const adql = 'SELECT TOP 1 basic.main_id, basic.ra, basic.dec, basic.otype ' +
    `FROM ident JOIN basic ON ident.oidref = basic.oid WHERE id = ${adqlString(clean)}`;
  const rows = await tapQuery('simbad', adql, opts);
  const r = rows[0];
  const ra = r ? num(r.ra) : null;
  const dec = r ? num(r.dec) : null;
  if (ra === null || dec === null) {
    throw new Error(`"${clean}" non trovato in SIMBAD. Controlla il nome oppure inserisci RA e Dec a mano.`);
  }
  return { name: r.main_id || clean, raDeg: ra, decDeg: dec, otype: r.otype || null };
}

/* ------------------------------------------------------------------ */
/* SIMBAD                                                              */
/* ------------------------------------------------------------------ */

function mapBasicRow(r) {
  return {
    oid: num(r.oid),
    name: r.main_id,
    raDeg: num(r.ra),
    decDeg: num(r.dec),
    otype: r.otype || null,
    spType: r.sp_type || null,
    sizeArcmin: num(r.galdim_majaxis)
  };
}

/**
 * Regioni HII nel campo (tipo confermato da SIMBAD).
 * @param {{raDeg: number, decDeg: number}} center centro del campo
 * @param {number} radiusDeg raggio del campo (metà della diagonale)
 */
async function findHIIRegions(center, radiusDeg, opts = {}) {
  const cols = CONFIG.simbad.basicColumns.join(', ');
  const types = CONFIG.simbad.hiiOtypes.map(adqlString).join(', ');
  const adql = `SELECT ${cols} FROM basic WHERE ${coneCondition(center.raDeg, center.decDeg, radiusDeg)} ` +
    `AND otype IN (${types})`;
  const rows = await tapQuery('simbad', adql, opts);
  return rows.map(mapBasicRow);
}

/** Vero per i tipi spettrali O e B0–B2 (es. "O7V", "B0.5V", "B2IV"). */
function isHotStarSpType(sp) {
  if (!sp) return false;
  const s = sp.trim();
  return /^O\d/.test(s) || /^B[0-2](?![0-9])/.test(s);
}

/**
 * Stelle calde (O, B0–B2) entro un cerchio, con il loro identificativo Gaia DR3.
 * Il filtro preciso sul tipo spettrale si applica qui, dopo la query, perché
 * i tipi spettrali hanno forme molto varie.
 */
async function findHotStars(center, radiusDeg, opts = {}) {
  const cols = CONFIG.simbad.basicColumns.join(', ');
  const adql = `SELECT ${cols} FROM basic WHERE ${coneCondition(center.raDeg, center.decDeg, radiusDeg)} ` +
    `AND (sp_type LIKE 'O%' OR sp_type LIKE 'B0%' OR sp_type LIKE 'B1%' OR sp_type LIKE 'B2%')`;
  const stars = (await tapQuery('simbad', adql, opts)).map(mapBasicRow).filter((s) => isHotStarSpType(s.spType));
  if (!stars.length) return [];

  const gaiaIds = await gaiaIdsForOids(stars.map((s) => s.oid), opts);
  return stars.map((s) => ({ ...s, gaiaDr3: gaiaIds.get(s.oid) || null }));
}

/**
 * Identificativi "Gaia DR3 …" per un elenco di oid SIMBAD.
 * @returns {Promise<Map<number, string>>} oid → source_id (come stringa: supera 2^53)
 */
async function gaiaIdsForOids(oids, opts = {}) {
  const out = new Map();
  const valid = oids.filter((o) => Number.isInteger(o));
  for (const part of chunk(valid, CONFIG.maxIdsPerQuery)) {
    const adql = `SELECT oidref, id FROM ident WHERE oidref IN (${part.join(', ')}) AND id LIKE 'Gaia DR3 %'`;
    for (const r of await tapQuery('simbad', adql, opts)) {
      const m = String(r.id).match(/^Gaia DR3\s+(\d+)$/);
      if (m) out.set(num(r.oidref), m[1]);
    }
  }
  return out;
}

/**
 * Tutti i nomi SIMBAD di un elenco di oggetti (tabella ident).
 * @returns {Promise<Map<number, string[]>>} oid → nomi
 */
async function identifiersForOids(oids, opts = {}) {
  const out = new Map();
  const valid = oids.filter((o) => Number.isInteger(o));
  for (const part of chunk(valid, CONFIG.maxIdsPerQuery)) {
    const adql = `SELECT oidref, id FROM ident WHERE oidref IN (${part.join(', ')})`;
    for (const r of await tapQuery('simbad', adql, opts)) {
      const k = num(r.oidref);
      if (!out.has(k)) out.set(k, []);
      out.get(k).push(String(r.id).replace(/\s+/g, ' ').trim());
    }
  }
  return out;
}

/**
 * Misure di distanza pubblicate per un oggetto SIMBAD (es. una nebulosa).
 * Restituisce tutte le misure: la scelta spetta al modello.
 */
async function literatureDistances(oid, opts = {}) {
  if (!Number.isInteger(oid)) return [];
  const { distanceTable, distanceColumns } = CONFIG.simbad;
  const adql = `SELECT ${distanceColumns.join(', ')} FROM ${distanceTable} WHERE oidref = ${oid}`;
  let rows;
  try {
    rows = await tapQuery('simbad', adql, opts);
  } catch (e) {
    if (e.offline) return [];
    throw e;
  }
  return rows.map((r) => ({
    value: num(r.dist),
    unit: r.unit || null,
    minusErr: num(r.minus_err),
    plusErr: num(r.plus_err),
    method: r.method || null,
    bibcode: r.bibcode || null
  })).filter((d) => d.value !== null);
}

/* ------------------------------------------------------------------ */
/* Distanze Gaia (Bailer-Jones et al. 2021)                            */
/* ------------------------------------------------------------------ */

function mapDistanceRow(r) {
  return {
    sourceId: String(r.source_id),
    geo: { median: num(r.r_med_geo), lo: num(r.r_lo_geo), hi: num(r.r_hi_geo) },
    photogeo: { median: num(r.r_med_photogeo), lo: num(r.r_lo_photogeo), hi: num(r.r_hi_photogeo) },
    unit: 'pc'
  };
}

/**
 * Distanze geometriche e fotogeometriche per un elenco di source_id Gaia DR3.
 * Prova l'archivio ESA; se non risponde, usa il servizio GAVO.
 * @param {string[]} sourceIds
 * @returns {Promise<Map<string, Object>>}
 */
async function gaiaDistances(sourceIds, opts = {}) {
  const out = new Map();
  const valid = sourceIds.filter((id) => /^\d+$/.test(String(id)));
  const cols = CONFIG.gaiaDistances.columns.join(', ');

  for (const part of chunk(valid, CONFIG.maxIdsPerQuery)) {
    const list = part.join(', ');
    let rows;
    try {
      rows = await tapQuery('gaiaEsa',
        `SELECT ${cols} FROM ${CONFIG.gaiaDistances.esaTable} WHERE source_id IN (${list})`, opts);
    } catch (_) {
      rows = await tapQuery('gaiaGavo',
        `SELECT ${cols} FROM ${CONFIG.gaiaDistances.gavoTable} WHERE source_id IN (${list})`, opts);
    }
    for (const r of rows) out.set(String(r.source_id), mapDistanceRow(r));
  }
  return out;
}

/**
 * Stelle calde entro un cerchio, complete di distanza Gaia quando disponibile.
 */
async function hotStarsWithDistances(center, radiusDeg, opts = {}) {
  const stars = await findHotStars(center, radiusDeg, opts);
  const ids = stars.map((s) => s.gaiaDr3).filter(Boolean);
  const dist = ids.length ? await gaiaDistances(ids, opts) : new Map();
  return stars.map((s) => ({ ...s, gaiaDistance: s.gaiaDr3 ? dist.get(s.gaiaDr3) || null : null }));
}

/* ------------------------------------------------------------------ */
/* Catalogo interno + servizi online                                   */
/* ------------------------------------------------------------------ */

const ARCSEC = 1 / 3600;

/**
 * Regioni HII nel campo: catalogo interno, arricchito con SIMBAD se risponde
 * (nome principale, oid per le distanze pubblicate, regioni non presenti nel
 * catalogo interno). Se SIMBAD non risponde si usa solo il catalogo interno.
 * @returns {Promise<{regions: Array, notes: string[]}>}
 */
async function hiiRegionsInField(center, radiusDeg, opts = {}) {
  if (!local.available()) opts = { ...opts, online: true }; // senza catalogo interno resta solo la rete
  const notes = [];
  const regions = local.hiiRegions(center, radiusDeg);
  if (!local.available()) notes.push('Catalogo interno non trovato (cartella data): si usano solo i servizi online.');

  let simbad = null;
  try {
    simbad = await findHIIRegions(center, radiusDeg, opts);
  } catch (e) {
    if (!local.available()) throw e;
    if (!e.offline) notes.push(`SIMBAD non raggiungibile: regioni HII dal catalogo interno (Sharpless, RCW, WISE, OpenNGC). ${e.message}`);
  }

  // Per gli oggetti SIMBAD con un nome sconosciuto al catalogo interno: tutti i loro
  // altri nomi (una sola richiesta). Se uno è noto, è la stessa regione.
  const unknown = (simbad || []).filter((s) => !local.regionByName(s.name)).map((s) => s.oid);
  let otherNames = new Map();
  if (unknown.length) {
    try {
      otherNames = await identifiersForOids(unknown, opts);
    } catch (e) {
      if (e.cancelled) throw e;
      if (!e.offline) notes.push(`Altri nomi degli oggetti SIMBAD non disponibili: ${e.message}`);
    }
  }
  const addLocal = (known) => {
    let m = regions.find((r) => r.name === known.name);
    if (!m) { m = known; regions.push(known); }
    return m;
  };

  for (const s of simbad || []) {
    if (!Number.isFinite(s.raDeg) || !Number.isFinite(s.decDeg)) continue;
    // Regioni HII di altre galassie (NGC 5461 in M101…): le tratta il modello "Galassia".
    if (local.galaxyHost && local.galaxyHost(s.raDeg, s.decDeg)) continue;
    // 1. Stesso nome: SIMBAD chiama "[ABB2014] WISE G159.957-12.738" la voce WISE
    //    che il catalogo interno ha già fuso in Sh2-220 (Nebulosa California).
    //    Si cercano il nome principale e poi gli altri nomi dell'oggetto.
    let match = null;
    const known = local.regionByName(s.name) ||
      (otherNames.get(s.oid) || []).map((n) => local.regionByName(n)).find(Boolean);
    if (known) {
      // Se il centro della regione nota è fuori dal cerchio cercato, si usa comunque
      // la regione intera del catalogo interno, non il pezzo con il nome di SIMBAD.
      match = addLocal(known);
    }
    // 1b. Un pezzo WISE sconosciuto dentro una regione catalogata più grande ne è una parte.
    if (!match && /\bWISE G/.test(s.name)) {
      const host = local.isPieceOf({ raDeg: s.raDeg, decDeg: s.decDeg, sizeArcmin: s.sizeArcmin });
      if (host) match = addLocal(local.regionByName(host.name) || host);
    }
    // 2. Altrimenti stessa nebulosa se i centri distano meno di 3′ o di un quarto della dimensione.
    if (!match) {
      match = regions.find((r) => {
        const size = Math.max(r.sizeArcmin || 0, s.sizeArcmin || 0);
        return local.separationDeg(r.raDeg, r.decDeg, s.raDeg, s.decDeg) <= Math.max(3, size / 4) / 60;
      });
    }
    if (match) {
      // Il nome resta quello del catalogo interno (coerente tra una foto e l'altra):
      // il nome SIMBAD si aggiunge agli altri nomi, l'identificativo serve per le distanze.
      if (s.name && s.name !== match.name && !match.aliases.includes(s.name)) match.aliases.push(s.name);
      if (!match.oid) match.oid = s.oid;
      if (!match.sizeArcmin && s.sizeArcmin) match.sizeArcmin = s.sizeArcmin;
    } else {
      regions.push({ ...s, catalog: 'SIMBAD', aliases: [], distances: [] });
    }
  }
  return { regions, notes };
}

/**
 * Stelle calde (O–B2) in un cerchio: catalogo interno di Reed, più SIMBAD se
 * risponde (tipi spettrali più recenti e identificativi Gaia). Le stelle senza
 * identificativo Gaia si associano a Gaia DR3 per posizione, per avere la distanza.
 * @returns {Promise<{stars: Array, notes: string[]}>}
 */
async function hotStarsInField(center, radiusDeg, opts = {}) {
  if (!local.available()) opts = { ...opts, online: true }; // senza catalogo interno resta solo la rete
  const notes = [];
  const stars = local.hotStars(center, radiusDeg);

  let simbad = null;
  try {
    simbad = await findHotStars(center, radiusDeg, opts);
  } catch (e) {
    if (!local.available()) throw e;
  }
  for (const s of simbad || []) {
    const i = stars.findIndex((l) => local.separationDeg(l.raDeg, l.decDeg, s.raDeg, s.decDeg) <= 3 * ARCSEC);
    if (i >= 0) stars[i] = { ...stars[i], ...s, vmag: stars[i].vmag, source: 'SIMBAD' };
    else stars.push({ ...s, source: 'SIMBAD' });
  }

  // Distanze Gaia: per identificativo (stelle di SIMBAD) o per posizione (catalogo interno).
  let dist = new Map();
  const ids = stars.map((s) => s.gaiaDr3).filter(Boolean);
  try {
    if (ids.length) dist = await gaiaDistances(ids, opts);
  } catch (e) {
    if (!e.offline) notes.push(`Distanze Gaia non disponibili: ${e.message}`);
  }
  const withoutId = stars.filter((s) => !s.gaiaDr3);
  if (withoutId.length) {
    try {
      const matches = await gaiaMatchByPosition(center, radiusDeg, withoutId, opts);
      for (const s of withoutId) {
        const m = matches.get(s.name);
        if (m) { s.gaiaDr3 = m.sourceId; dist.set(m.sourceId, m.distance); }
      }
    } catch (e) {
      if (!e.offline) notes.push(`Distanze Gaia non disponibili: ${e.message}`);
    }
  }
  return {
    stars: stars.map((s) => ({ ...s, gaiaDistance: s.gaiaDr3 ? dist.get(s.gaiaDr3) || null : null })),
    notes: [...new Set(notes)]
  };
}

/**
 * Associa stelle (posizione J2000, magnitudine V) alle sorgenti Gaia DR3 con
 * distanza di Bailer-Jones: la sorgente più vicina entro 3″, con magnitudine G
 * compatibile (|G − V| < 1,5) quando V è nota.
 * Archivio ESA, con GAVO come riserva (tabelle gaia.dr3lite e gedr3dist.main:
 * da verificare con verifySchema).
 * @returns {Promise<Map<string, {sourceId: string, distance: Object}>>} nome stella → corrispondenza
 */
async function gaiaMatchByPosition(center, radiusDeg, stars, opts = {}) {
  assertCoords(center.raDeg, center.decDeg);
  const r = Math.min(Math.max(radiusDeg, 0.01), 2);
  const cols = CONFIG.gaiaDistances.columns.slice(1).map((c) => `d.${c}`).join(', ');
  const where = `CONTAINS(POINT('ICRS', g.ra, g.dec), CIRCLE('ICRS', ${center.raDeg}, ${center.decDeg}, ${r})) = 1 ` +
    'AND g.phot_g_mean_mag < 13.5';
  let rows;
  try {
    rows = await tapQuery('gaiaEsa', `SELECT g.source_id, g.ra, g.dec, g.phot_g_mean_mag, ${cols} ` +
      `FROM gaiadr3.gaia_source AS g JOIN ${CONFIG.gaiaDistances.esaTable} AS d ON g.source_id = d.source_id WHERE ${where}`, opts);
  } catch (_) {
    rows = await tapQuery('gaiaGavo', `SELECT g.source_id, g.ra, g.dec, g.phot_g_mean_mag, ${cols} ` +
      `FROM gaia.dr3lite AS g JOIN ${CONFIG.gaiaDistances.gavoTable} AS d ON g.source_id = d.source_id WHERE ${where}`, opts);
  }
  const sources = rows.map((row) => ({ ra: num(row.ra), dec: num(row.dec), g: num(row.phot_g_mean_mag), row }))
    .filter((x) => x.ra !== null && x.dec !== null);
  const out = new Map();
  for (const s of stars) {
    let best = null;
    for (const x of sources) {
      const sep = local.separationDeg(s.raDeg, s.decDeg, x.ra, x.dec);
      if (sep > 3 * ARCSEC) continue;
      if (Number.isFinite(s.vmag) && x.g !== null && Math.abs(x.g - s.vmag) >= 1.5) continue;
      if (!best || sep < best.sep) best = { sep, x };
    }
    if (best) out.set(s.name, { sourceId: String(best.x.row.source_id), distance: mapDistanceRow(best.x.row) });
  }
  return out;
}

/**
 * Quante stelle ci sono in media per grado quadrato fino a una magnitudine G (tutto il cielo).
 * Serve solo a chiedere un numero ragionevole di stelle: poche nei campi larghi, deboli in quelli stretti.
 */
const STARS_PER_SQDEG = [[7, 0.4], [8, 1.1], [9, 3], [10, 8], [11, 22], [12, 56], [13, 140], [14, 320], [15, 700], [16, 1400], [17, 2800]];

/** Con almeno tante stelle affidabili nel catalogo interno, internet non serve. */
const ENOUGH_LOCAL_STARS = 40;

/**
 * Stelle del campo per il diagramma: prima il catalogo interno (main/local-stars.js), sempre
 * disponibile; se nel campo ne trova poche (campi stretti) si aggiungono le stelle più deboli, sempre
 * interne; Gaia via internet solo se non bastano ancora. Se Gaia non risponde restano quelle interne. source: 'interno', 'online' oppure 'ripiego'.
 */
async function fieldStars(center, radiusDeg, opts = {}) {
  let local = [];
  try {
    local = localStars.inCone(center, radiusDeg);
  } catch (e) {
    hlog('warn', `Catalogo di stelle interno: ${e.message}`);
  }
  const enough = () => local.filter((s) => s.plx && s.plx / s.err >= 10).length >= ENOUGH_LOCAL_STARS;
  if (enough()) return { rows: local, source: 'interno' };
  local = labStars(center, radiusDeg);
  if (enough()) return { rows: local, source: 'interno' };
  try {
    return { rows: await fieldStarsOnline(center, radiusDeg, opts), source: 'online' };
  } catch (e) {
    if (e.offline) return { rows: local, source: 'interno' };
    if (e.cancelled || !local.length) throw e;
    return { rows: local, source: 'ripiego' };
  }
}

/** Tutte le stelle interne del campo, anche le più deboli, per il laboratorio (src/laboratorio.js). */
function labStars(center, radiusDeg) {
  return localStars.deepCone(center, radiusDeg, 6000, (t) => hlog('warn', t));
}

/**
 * Stelle più luminose del campo con posizione, magnitudini, parallasse e moto di Gaia DR3,
 * per il diagramma "Le stelle della tua foto" e per il laboratorio. Il filtro sulla qualità spetta al modello.
 * Archivio ESA, con GAVO come riserva. TOP: l'archivio ESA tronca le risposte a 2000 righe.
 */
async function fieldStarsOnline(center, radiusDeg, opts = {}) {
  const r = Math.min(Math.max(radiusDeg, 0.02), 30);
  const need = 900 / (Math.PI * r * r);
  const mag = (STARS_PER_SQDEG.find(([, n]) => n >= need) || STARS_PER_SQDEG[STARS_PER_SQDEG.length - 1])[0];
  const query = (table) => 'SELECT TOP 1200 ra, dec, parallax, parallax_error, pmra, pmdec, phot_g_mean_mag, phot_bp_mean_mag, phot_rp_mean_mag ' +
    `FROM ${table} WHERE ${coneCondition(center.raDeg, center.decDeg, r)} AND phot_g_mean_mag < ${mag} ORDER BY phot_g_mean_mag`;
  const o = { timeoutMs: 10000, ...opts };
  let rows;
  try {
    rows = await tapQuery('gaiaEsa', query('gaiadr3.gaia_source'), o);
  } catch (e) {
    if (e.cancelled) throw e;
    rows = await tapQuery('gaiaGavo', query('gaia.dr3lite'), o);
  }
  return rows.map((x) => ({ ra: num(x.ra), de: num(x.dec), plx: num(x.parallax), err: num(x.parallax_error), mx: num(x.pmra), my: num(x.pmdec), g: num(x.phot_g_mean_mag), bp: num(x.phot_bp_mean_mag), rp: num(x.phot_rp_mean_mag) }))
    .filter((x) => x.ra !== null && x.de !== null && x.g !== null);
}

/* ------------------------------------------------------------------ */
/* Verifica dello schema (sviluppo)                                    */
/* ------------------------------------------------------------------ */

/**
 * Controlla che tabelle e colonne usate in CONFIG esistano davvero nei servizi.
 * Da eseguire durante lo sviluppo, non dagli utenti.
 * @returns {Promise<Array<{service: string, table: string, missing: string[], error?: string}>>}
 */
async function verifySchema(opts = {}) {
  const checks = [
    { service: 'simbad', table: 'basic', columns: CONFIG.simbad.basicColumns },
    { service: 'simbad', table: 'ident', columns: ['oidref', 'id'] },
    { service: 'simbad', table: CONFIG.simbad.distanceTable, columns: CONFIG.simbad.distanceColumns },
    { service: 'gaiaEsa', table: CONFIG.gaiaDistances.esaTable, columns: CONFIG.gaiaDistances.columns },
    { service: 'gaiaGavo', table: CONFIG.gaiaDistances.gavoTable, columns: CONFIG.gaiaDistances.columns }
  ];
  const report = [];
  for (const c of checks) {
    try {
      const rows = await tapQuery(c.service,
        `SELECT column_name FROM TAP_SCHEMA.columns WHERE table_name = ${adqlString(c.table)}`,
        { ...opts, cacheDir: null });
      const present = new Set(rows.map((r) => String(r.column_name).toLowerCase()));
      report.push({ service: c.service, table: c.table,
        missing: c.columns.filter((col) => !present.has(col.toLowerCase())) });
    } catch (e) {
      report.push({ service: c.service, table: c.table, missing: [], error: e.message });
    }
  }
  return report;
}

module.exports = {
  CONFIG,
  setHooks,
  resetPauses,
  parseCsv,
  isHotStarSpType,
  tapQuery,
  resolveName,
  findHIIRegions,
  findHotStars,
  gaiaIdsForOids,
  literatureDistances,
  gaiaDistances,
  hotStarsWithDistances,
  hiiRegionsInField,
  hotStarsInField,
  gaiaMatchByPosition,
  fieldStars,
  labStars,
  verifySchema
};
