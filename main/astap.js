'use strict';

/**
 * a.l. arcana lucis – main/astap.js
 *
 * Plate solving tramite ASTAP a riga di comando, eseguito nel processo
 * principale di Electron (Node.js).
 *
 * Responsabilità:
 *  - trovare l'eseguibile di ASTAP nei percorsi abituali del sistema operativo;
 *  - lanciare un plate solving su un'immagine (FITS, TIF, PNG, JPG);
 *  - leggere il file .ini prodotto da ASTAP e restituire la soluzione WCS;
 *  - tradurre i codici di errore di ASTAP in messaggi comprensibili.
 *
 * Riferimento: documentazione ufficiale https://www.hnsky.org/astap.htm
 * (sezione "Command line usage").
 *  -f    file immagine
 *  -r    raggio di ricerca in gradi
 *  -fov  altezza del campo in gradi (0 = automatico)
 *  -ra   ascensione retta in ORE
 *  -spd  distanza dal polo sud in gradi (dec + 90)
 *  -z    fattore di riduzione (0 = automatico)
 *  -d    cartella del database stellare
 *  -D    abbreviazione del database (es. d50)
 *  -o    nome base dei file di uscita (.ini, .wcs)
 *  -wcs  scrive il file .wcs in formato FITS conforme
 *
 * Il file .ini contiene sempre PLTSOLVD (T/F). In caso di successo contiene
 * CRPIX1/2, CRVAL1/2, CDELT1/2, CROTA1/2 e la matrice CD1_1, CD1_2, CD2_1, CD2_2.
 * In caso di errore contiene ERROR; può contenere WARNING in entrambi i casi.
 */

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

/** Codici di uscita documentati da ASTAP. */
const EXIT_CODES = {
  0: 'Nessun errore.',
  1: 'Nessuna soluzione trovata. Prova a indicare il nome dell\'oggetto o la dimensione del campo.',
  2: 'Stelle insufficienti nell\'immagine. La foto potrebbe essere priva di stelle (starless) o troppo ritagliata.',
  16: 'Impossibile leggere il file immagine.',
  32: 'Database stellare di ASTAP non trovato. Installa un database (es. D50) nella cartella di ASTAP.',
  33: 'Errore nella lettura del database stellare di ASTAP.',
  34: 'Errore nell\'aggiornamento del file immagine.'
};

/** Formati che la versione a riga di comando di ASTAP accetta. */
const SUPPORTED_EXTENSIONS = ['.fit', '.fits', '.fts', '.tif', '.tiff', '.png', '.jpg', '.jpeg'];

/** Tempo massimo di attesa per un plate solving (ms). */
const DEFAULT_TIMEOUT_MS = 120000;

/**
 * Percorsi candidati dell'eseguibile, per sistema operativo.
 * Le cartelle di installazione sono quelle indicate sul sito di ASTAP
 * (Windows: C:\Program Files\astap; Linux .deb: /opt/astap; macOS: /Applications/ASTAP.app).
 * Il percorso interno al pacchetto macOS e le varianti "astap_cli" sono da
 * verificare su installazioni reali: l'utente può sempre indicare il percorso a mano.
 */
function candidatePaths(platform = process.platform) {
  if (platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    return [
      path.join(programFiles, 'astap', 'astap.exe'),
      path.join(programFiles, 'astap', 'astap_cli.exe'),
      path.join(programFilesX86, 'astap', 'astap.exe'),
      path.join(programFilesX86, 'astap', 'astap_cli.exe')
    ];
  }
  if (platform === 'darwin') {
    return [
      '/Applications/ASTAP.app/Contents/MacOS/astap',
      '/usr/local/bin/astap',
      '/usr/local/bin/astap_cli',
      '/opt/homebrew/bin/astap',
      '/opt/homebrew/bin/astap_cli'
    ];
  }
  return [
    '/opt/astap/astap',
    '/opt/astap/astap_cli',
    '/usr/bin/astap',
    '/usr/bin/astap_cli',
    '/usr/local/bin/astap',
    '/usr/local/bin/astap_cli'
  ];
}

/** Vero se il file esiste ed è un file (non una cartella). */
function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (_) {
    return false;
  }
}

/**
 * Cerca ASTAP nei percorsi abituali.
 * @returns {string|null} il primo percorso trovato, oppure null.
 */
function findAstap(platform = process.platform) {
  for (const p of candidatePaths(platform)) {
    if (isFile(p)) return p;
  }
  return null;
}

/** Converte un valore letto dal file .ini nel tipo più adatto. */
function parseValue(raw) {
  const v = raw.trim();
  if (v === 'T') return true;
  if (v === 'F') return false;
  if (v !== '' && !Number.isNaN(Number(v))) return Number(v);
  return v;
}

/**
 * Legge il contenuto di un file .ini di ASTAP (righe CHIAVE=VALORE).
 * @param {string} text
 * @returns {Object<string, any>}
 */
function parseIni(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toUpperCase();
    out[key] = parseValue(line.slice(i + 1));
  }
  return out;
}

/**
 * Ricava dalla matrice CD le grandezze utili al report.
 * @param {Object} ini contenuto del file .ini già interpretato
 */
function buildWcs(ini) {
  const required = ['CRPIX1', 'CRPIX2', 'CRVAL1', 'CRVAL2', 'CD1_1', 'CD1_2', 'CD2_1', 'CD2_2'];
  for (const k of required) {
    if (typeof ini[k] !== 'number') {
      throw new Error(`Soluzione incompleta: manca ${k} nel file .ini di ASTAP.`);
    }
  }
  const cd = [[ini.CD1_1, ini.CD1_2], [ini.CD2_1, ini.CD2_2]];
  const det = cd[0][0] * cd[1][1] - cd[0][1] * cd[1][0];
  if (det === 0) throw new Error('Soluzione non valida: matrice CD singolare.');

  // Scala in secondi d'arco per pixel (media dei due assi).
  const scaleArcsecPerPixel = Math.sqrt(Math.abs(det)) * 3600;
  // Immagine specchiata se il determinante è positivo (convenzione FITS: est a sinistra => det < 0).
  const mirrored = det > 0;
  // Angolo di rotazione: direzione del nord rispetto all'asse y dell'immagine, in gradi.
  const rotationDeg = (Math.atan2(cd[0][1], cd[1][1]) * 180) / Math.PI;

  return {
    crpix: [ini.CRPIX1, ini.CRPIX2],
    crval: [ini.CRVAL1, ini.CRVAL2], // gradi: [RA, Dec]
    cd,
    cdelt: [ini.CDELT1 ?? null, ini.CDELT2 ?? null],
    crota: [ini.CROTA1 ?? null, ini.CROTA2 ?? null],
    scaleArcsecPerPixel,
    rotationDeg,
    mirrored
  };
}

/** Rimuove i file temporanei di una risoluzione, ignorando gli errori. */
function cleanup(base) {
  for (const ext of ['.ini', '.wcs', '.log']) {
    try { fs.unlinkSync(base + ext); } catch (_) { /* file assente */ }
  }
}

/**
 * Esegue un plate solving con ASTAP.
 *
 * @param {string} imagePath percorso dell'immagine
 * @param {Object} options
 * @param {string} options.astapPath percorso dell'eseguibile di ASTAP (obbligatorio)
 * @param {number} [options.raDeg] ascensione retta di partenza, in GRADI
 * @param {number} [options.decDeg] declinazione di partenza, in gradi
 * @param {number} [options.radiusDeg] raggio di ricerca in gradi (default 30 con posizione, 180 senza)
 * @param {number} [options.fovDeg] altezza del campo in gradi (0 = automatico)
 * @param {number} [options.downsample] fattore di riduzione (0 = automatico)
 * @param {string} [options.databaseDir] cartella del database stellare
 * @param {string} [options.database] abbreviazione del database, es. 'd50'
 * @param {number} [options.timeoutMs] tempo massimo in millisecondi
 * @param {AbortSignal} [options.signal] interruzione chiesta dall'utente (chiude ASTAP)
 * @returns {Promise<{solved: boolean, wcs: Object|null, warning: string|null,
 *   error: string|null, exitCode: number|null, raw: Object}>}
 */
function solve(imagePath, options = {}) {
  return new Promise((resolve) => {
    const fail = (error, exitCode = null, raw = {}) =>
      resolve({ solved: false, wcs: null, warning: raw.WARNING || null, error, exitCode, raw });

    const { astapPath } = options;
    if (!astapPath || !isFile(astapPath)) {
      return fail('ASTAP non trovato. Indica il percorso dell\'eseguibile in Impostazioni › ASTAP.');
    }
    if (!isFile(imagePath)) {
      return fail('File immagine non trovato.');
    }
    const ext = path.extname(imagePath).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.includes(ext)) {
      return fail(`Formato ${ext || 'sconosciuto'} non supportato da ASTAP. Usa FITS, TIF, PNG o JPG.`);
    }

    const hasPosition = Number.isFinite(options.raDeg) && Number.isFinite(options.decDeg);
    const radius = Number.isFinite(options.radiusDeg) ? options.radiusDeg : (hasPosition ? 30 : 180);

    const base = path.join(os.tmpdir(), `al-${crypto.randomBytes(6).toString('hex')}`);
    const args = ['-f', imagePath, '-r', String(radius), '-o', base, '-wcs'];

    if (hasPosition) {
      args.push('-ra', String(options.raDeg / 15)); // ASTAP vuole l'ascensione retta in ore
      args.push('-spd', String(options.decDeg + 90)); // distanza dal polo sud
    }
    args.push('-fov', String(Number.isFinite(options.fovDeg) ? options.fovDeg : 0));
    args.push('-z', String(Number.isFinite(options.downsample) ? options.downsample : 0));
    if (options.databaseDir) args.push('-d', options.databaseDir);
    if (options.database) args.push('-D', options.database);

    execFile(
      astapPath,
      args,
      { timeout: options.timeoutMs || DEFAULT_TIMEOUT_MS, windowsHide: true, signal: options.signal },
      (err) => {
        const exitCode = err && typeof err.code === 'number' ? err.code : (err ? null : 0);

        // Interruzione chiesta dall'utente: ASTAP è stato chiuso.
        if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) {
          cleanup(base);
          return resolve({ solved: false, wcs: null, warning: null, error: 'Analisi interrotta.', exitCode: null, raw: {}, cancelled: true });
        }

        if (err && err.killed) {
          cleanup(base);
          return fail('Il plate solving ha superato il tempo massimo. Indica il nome dell\'oggetto per velocizzarlo.', exitCode);
        }
        if (err && err.code === 'ENOENT') {
          cleanup(base);
          return fail('Impossibile avviare ASTAP: controlla il percorso in Impostazioni › ASTAP.');
        }

        let ini = {};
        try {
          ini = parseIni(fs.readFileSync(base + '.ini', 'utf8'));
        } catch (_) {
          cleanup(base);
          const msg = exitCode !== null && EXIT_CODES[exitCode]
            ? EXIT_CODES[exitCode]
            : 'ASTAP non ha prodotto alcun risultato.';
          return fail(msg, exitCode);
        }

        if (ini.PLTSOLVD !== true) {
          cleanup(base);
          const msg = (exitCode !== null && exitCode !== 0 && EXIT_CODES[exitCode])
            || (typeof ini.ERROR === 'string' && ini.ERROR)
            || EXIT_CODES[1];
          return fail(msg, exitCode, ini);
        }

        try {
          const wcs = buildWcs(ini);
          cleanup(base);
          resolve({
            solved: true,
            wcs,
            warning: typeof ini.WARNING === 'string' ? ini.WARNING : null,
            error: null,
            exitCode: exitCode ?? 0,
            raw: ini
          });
        } catch (e) {
          cleanup(base);
          fail(e.message, exitCode, ini);
        }
      }
    );
  });
}

/**
 * Verifica che ASTAP e il database funzionino, risolvendo un'immagine di prova
 * con posizione nota (usata dal pulsante "Verifica" nelle impostazioni).
 *
 * @param {string} astapPath
 * @param {{imagePath: string, raDeg: number, decDeg: number, fovDeg?: number}} sample
 * @returns {Promise<{ok: boolean, message: string}>}
 */
async function verify(astapPath, sample) {
  const result = await solve(sample.imagePath, {
    astapPath,
    raDeg: sample.raDeg,
    decDeg: sample.decDeg,
    radiusDeg: 10,
    fovDeg: sample.fovDeg ?? 0
  });
  if (result.solved) {
    return {
      ok: true,
      message: `ASTAP funziona correttamente (scala ${result.wcs.scaleArcsecPerPixel.toFixed(2)}″/pixel).`
    };
  }
  return { ok: false, message: result.error };
}

module.exports = {
  EXIT_CODES,
  SUPPORTED_EXTENSIONS,
  candidatePaths,
  findAstap,
  parseIni,
  buildWcs,
  solve,
  verify
};
