'use strict';

/**
 * a.l. arcana lucis – main/main.js
 *
 * Punto di avvio dell'app Electron (processo principale).
 *  - crea la finestra con le impostazioni di sicurezza raccomandate
 *    (contextIsolation, nessun accesso a Node dall'interfaccia, sandbox);
 *  - conserva le impostazioni dell'utente (percorso di ASTAP, cartella dell'album);
 *  - espone all'interfaccia, tramite IPC, solo le operazioni previste:
 *    apertura foto, plate solving, cataloghi, album, salvataggio delle esportazioni.
 *
 * Sicurezza dei percorsi: l'interfaccia non può far leggere al processo principale
 * file arbitrari. Plate solving e album accettano solo foto aperte dall'utente
 * tramite la finestra di dialogo (elenco "allowedImages").
 */

const { app, BrowserWindow, Menu, ipcMain, dialog, shell, screen } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const astap = require('./astap');
const astrometry = require('./astrometry');
const catalogs = require('./catalogs');
const { openAlbum } = require('./album');
const aggiornamenti = require('./aggiornamenti');

/* ------------------------------------------------------------------ */
/* Impostazioni                                                        */
/* ------------------------------------------------------------------ */

const USER_DATA = path.join(app.getPath('appData'), 'a.l. arcana lucis');
app.setPath('userData', USER_DATA);
bringOldSettings();
app.setName('a.l. arcana lucis');
// Come nell'installatore (package.json, build.appId): così la barra di Windows riconosce l'app.
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('com.arcanalucis.app');

/**
 * Il programma si chiamava ImageLab. Al primo avvio con il nome nuovo si copiano dalla vecchia
 * cartella le impostazioni, i dati dei cataloghi e le preferenze della finestra (Local Storage).
 * La vecchia cartella resta com'è. Le impostazioni si copiano per ultime: se qualcosa si
 * interrompe, al prossimo avvio si riprova.
 */
function bringOldSettings() {
  const old = path.join(app.getPath('appData'), 'ImageLab');
  if (fs.existsSync(path.join(USER_DATA, 'impostazioni.json')) || !fs.existsSync(path.join(old, 'impostazioni.json'))) return;
  try {
    for (const name of ['cache-cataloghi', 'Local Storage', 'impostazioni.json']) {
      const from = path.join(old, name);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(USER_DATA, name), { recursive: true });
    }
  } catch (_) { /* si parte con le impostazioni iniziali */ }
}

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'impostazioni.json');
const CACHE_DIR = () => path.join(app.getPath('userData'), 'cache-cataloghi');

const DEFAULT_SETTINGS = {
  astapPath: null,
  astapDatabaseDir: null,
  albumDir: null,
  // Riserva su astrometry.net: chiave personale e consenso all'invio delle foto.
  astrometryKey: null,
  astrometryEnabled: false
};

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  const tmp = SETTINGS_FILE() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, SETTINGS_FILE());
}

let settings = null;
let album = null;
const allowedImages = new Set();
const tempFiles = new Set();      // FITS temporanei creati per ASTAP, cancellati all'uscita
let astrometryAbort = null;        // ricerca su astrometry.net in corso, annullabile
let analysisAbort = new AbortController(); // analisi in corso: il pulsante "Interrompi" la ferma

/**
 * Registro: invia una riga al pannello "Registro" dell'app.
 * @param {'info'|'warn'|'error'} level
 * @param {string} source chi la scrive (ASTAP, Cataloghi, astrometry.net…)
 */
function logMain(level, source, text) {
  const entry = { t: Date.now(), level, source, text: String(text) };
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('log:entry', entry);
  }
}

/** Impostazioni per l'interfaccia: la chiave di astrometry.net non esce dal processo principale. */
function publicSettings() {
  const { astrometryKey, ...rest } = settings;
  return {
    ...rest,
    version: app.getVersion(),
    albumOpen: !!album,
    astrometryKeySet: !!astrometryKey,
    astrometryKeyHint: astrometryKey ? `…${astrometryKey.slice(-4)}` : null
  };
}

/**
 * Immagine di prova per il pulsante "Verifica" di ASTAP: va distribuita con l'app
 * in assets/, con coordinate del centro note. Da aggiungere prima del primo rilascio.
 */
const VERIFY_SAMPLE = {
  file: 'verifica-astap.jpg',
  raDeg: null,   // da compilare con le coordinate reali dell'immagine di prova
  decDeg: null,
  fovDeg: null
};

/* ------------------------------------------------------------------ */
/* Finestra                                                            */
/* ------------------------------------------------------------------ */

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#070a12',
    title: 'a.l. arcana lucis',
    // Il formato .ico, con tutte le misure dentro, lo legge solo Windows.
    ...(process.platform === 'win32' ? { icon: path.join(__dirname, '..', 'src', 'icona.ico') } : {}),
    // Si mostra solo quando è pronta, già ingrandita al massimo (niente sfarfallio).
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Nessuna navigazione o finestra esterna dentro l'app: i link si aprono nel browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
    // Riserva: se il sistema non ha ingrandito la finestra, occupa l'area utile dello schermo.
    setTimeout(() => {
      if (!win.isDestroyed() && !win.isMaximized()) win.setBounds(screen.getDisplayMatching(win.getBounds()).workArea);
    }, 300);
  });
  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  return win;
}

/** Contatto pubblico per le segnalazioni, scritto nel manuale. */
const CONTACT = 'astrodashboardpro@gmail.com';
let manualWindow = null;

/** Manuale: una pagina dell'app (src/manuale/manuale.html) in una finestra a parte, senza rete e senza codice. */
function openManual(owner) {
  if (manualWindow && !manualWindow.isDestroyed()) {
    if (manualWindow.isMinimized()) manualWindow.restore();
    manualWindow.focus();
    return;
  }
  const area = screen.getDisplayMatching(owner.getBounds()).workArea;
  const width = Math.min(960, area.width); const height = Math.min(1000, area.height);
  const win = new BrowserWindow({
    width, height, x: area.x + area.width - width, y: area.y + Math.round((area.height - height) / 2),
    minWidth: 380, minHeight: 400,
    backgroundColor: '#0b101c',
    title: 'Manuale di a.l. arcana lucis',
    ...(process.platform === 'win32' ? { icon: path.join(__dirname, '..', 'src', 'icona.ico') } : {}),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, javascript: false }
  });
  manualWindow = win;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url) || url.split('?')[0] === `mailto:${CONTACT}`) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Il manuale si chiude insieme all'app, altrimenti la terrebbe in vita.
  const close = () => { if (!win.isDestroyed()) win.close(); };
  owner.once('closed', close);
  win.once('closed', () => { owner.removeListener('closed', close); manualWindow = null; });
  win.loadFile(path.join(__dirname, '..', 'src', 'manuale', 'manuale.html'));
}

/* ------------------------------------------------------------------ */
/* Gestori IPC                                                         */
/* ------------------------------------------------------------------ */

/** Registra un gestore che restituisce sempre {ok, data} oppure {ok: false, error}. */
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return { ok: true, data: await fn(event, ...args) };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  });
}

function requireAlbum() {
  if (!album) throw new Error('Nessun album aperto. Scegli una cartella per l\'album.');
  return album;
}

function requireAllowedImage(p) {
  const resolved = path.resolve(String(p || ''));
  if (!allowedImages.has(resolved)) throw new Error('Foto non aperta tramite a.l. arcana lucis.');
  return resolved;
}

/** Legge una foto e la ammette alle operazioni successive (plate solving, album). */
function readImage(p) {
  allowedImages.add(p);
  const buf = fs.readFileSync(p);
  return { path: p, name: path.basename(p), bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
}

/** Servizi in rete (SIMBAD, Gaia): solo quando l'utente li chiede, vedi 'catalog:online'. */
let catalogOnline = false;

function catalogOpts() {
  return { cacheDir: CACHE_DIR(), online: catalogOnline };
}

function registerHandlers() {
  catalogs.setHooks({
    log: (level, text) => logMain(level, 'Cataloghi', text),
    signal: () => analysisAbort.signal
  });

  /* Analisi: inizio e interruzione */
  handle('analysis:begin', () => {
    analysisAbort = new AbortController();
    return true;
  });
  handle('analysis:cancel', () => {
    analysisAbort.abort();
    if (astrometryAbort) astrometryAbort.abort();
    logMain('warn', 'a.l. arcana lucis', 'Interruzione: chiusi i processi e le richieste in corso.');
    return true;
  });

  /* Impostazioni */
  handle('settings:get', () => publicSettings());

  /** Registro salvato insieme all'analisi nell'album (facoltativo). */
  handle('settings:log', (event, { saveWithAnalysis } = {}) => {
    if (typeof saveWithAnalysis === 'boolean') settings.saveLogWithAnalysis = saveWithAnalysis;
    saveSettings(settings);
    return publicSettings();
  });

  /**
   * Riserva su astrometry.net. key: stringa = nuova chiave, '' = rimuovi, assente = invariata.
   * enabled: consenso all'invio delle foto al servizio.
   */
  handle('settings:astrometry', (event, { key, enabled } = {}) => {
    if (typeof key === 'string') {
      const k = key.trim();
      if (k && !/^[A-Za-z0-9]{8,64}$/.test(k)) throw new Error('La chiave non sembra valida: copiala di nuovo dal tuo profilo su nova.astrometry.net.');
      settings.astrometryKey = k || null;
    }
    if (typeof enabled === 'boolean') settings.astrometryEnabled = enabled;
    if (!settings.astrometryKey) settings.astrometryEnabled = false;
    saveSettings(settings);
    return publicSettings();
  });

  /* ASTAP */
  handle('astap:find', () => {
    const found = astap.findAstap();
    if (found) { settings.astapPath = found; saveSettings(settings); }
    return found;
  });

  handle('astap:browse', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win, {
      title: 'Dove si trova l\'eseguibile di ASTAP?',
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return null;
    settings.astapPath = res.filePaths[0];
    saveSettings(settings);
    return settings.astapPath;
  });

  handle('astap:verify', async () => {
    if (!settings.astapPath) throw new Error('Indica prima dove si trova ASTAP.');
    const sample = path.join(__dirname, '..', 'assets', VERIFY_SAMPLE.file);
    if (!fs.existsSync(sample) || VERIFY_SAMPLE.raDeg === null) {
      throw new Error('Immagine di prova non ancora inclusa nell\'app.');
    }
    return astap.verify(settings.astapPath, { imagePath: sample, ...VERIFY_SAMPLE });
  });

  /* Foto */
  handle('image:open', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win, {
      title: 'Apri una foto',
      properties: ['openFile'],
      filters: [{ name: 'Foto astronomiche', extensions: ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'fit', 'fits', 'fts'] }]
    });
    if (res.canceled || !res.filePaths.length) return null;
    return readImage(path.resolve(res.filePaths[0]));
  });

  /** Manuale, in una finestra a parte. */
  handle('manual:open', (event) => openManual(BrowserWindow.fromWebContents(event.sender)));

  /** Foto di esempio della guida di primo avvio (src/guida-avvio.js). */
  handle('image:example', () => readImage(path.join(__dirname, '..', 'src', 'esempio', 'M13_Enrico_Salis.jpg')));

  /**
   * Copia in FITS (scala di grigi, 16 bit) preparata dall'interfaccia, per un
   * tentativo aggiuntivo di ASTAP. Resta utilizzabile solo da a.l. arcana lucis e viene
   * cancellata all'uscita.
   */
  handle('image:tempFits', (event, bytes) => {
    const buf = Buffer.from(bytes);
    if (buf.length < 2880 || buf.subarray(0, 9).toString('latin1') !== 'SIMPLE  =') {
      throw new Error('Copia FITS non valida.');
    }
    const p = path.join(os.tmpdir(), `al-${process.pid}-${Date.now()}.fits`);
    fs.writeFileSync(p, buf);
    tempFiles.add(p);
    allowedImages.add(path.resolve(p));
    return p;
  });

  /* Plate solving */
  handle('astrometry:solve', async (event, imagePath, opts = {}) => {
    const p = requireAllowedImage(imagePath);
    if (!settings.astrometryKey || !settings.astrometryEnabled) {
      throw new Error('La riserva su astrometry.net non è attiva (Impostazioni).');
    }
    if (astrometryAbort) astrometryAbort.abort();
    const controller = new AbortController();
    astrometryAbort = controller;
    const sender = event.sender;
    // Anche "Interrompi" ferma la ricerca su astrometry.net.
    const stopAll = () => controller.abort();
    const outer = analysisAbort.signal;
    outer.addEventListener('abort', stopAll, { once: true });
    logMain('info', 'astrometry.net', `invio della foto ${path.basename(p)}`);
    let lastDetail = '';
    try {
      return await astrometry.solve(p, {
        apiKey: settings.astrometryKey,
        raDeg: opts.raDeg,
        decDeg: opts.decDeg,
        radiusDeg: opts.radiusDeg,
        fovDeg: opts.fovDeg,
        fovFromUser: !!opts.fovFromUser,
        imageHeight: opts.imageHeight,
        signal: controller.signal,
        onProgress: (phase, detail) => {
          if (!sender.isDestroyed()) sender.send('astrometry:progress', { phase, detail });
          if (detail && detail !== lastDetail) { lastDetail = detail; logMain('info', 'astrometry.net', detail); }
        }
      });
    } finally {
      outer.removeEventListener('abort', stopAll);
      if (astrometryAbort === controller) astrometryAbort = null;
    }
  });

  handle('astrometry:cancel', () => {
    if (astrometryAbort) astrometryAbort.abort();
    return true;
  });

  handle('solve', async (event, imagePath, opts = {}) => {
    const p = requireAllowedImage(imagePath);
    if (!settings.astapPath) throw new Error('ASTAP non configurato. Apri Impostazioni › ASTAP.');
    const hasPos = Number.isFinite(opts.raDeg) && Number.isFinite(opts.decDeg);
    logMain('info', 'ASTAP', `avvio su ${path.basename(p)}: ` +
      (hasPos ? `partenza RA ${opts.raDeg.toFixed(3)}°, Dec ${opts.decDeg.toFixed(3)}°, raggio ${opts.radiusDeg ?? 30}°` : 'ricerca su tutto il cielo') +
      `, campo ${Number.isFinite(opts.fovDeg) ? opts.fovDeg.toFixed(2) + '°' : 'automatico'}`);
    const t0 = Date.now();
    const res = await astap.solve(p, {
      astapPath: settings.astapPath,
      databaseDir: settings.astapDatabaseDir || undefined,
      raDeg: opts.raDeg,
      decDeg: opts.decDeg,
      fovDeg: opts.fovDeg,
      radiusDeg: opts.radiusDeg,
      signal: analysisAbort.signal
    });
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    if (res.solved) logMain('info', 'ASTAP', `risolto in ${sec} s: ${res.wcs.scaleArcsecPerPixel.toFixed(2)}″/pixel`);
    else if (res.cancelled) logMain('warn', 'ASTAP', `interrotto dopo ${sec} s`);
    else logMain('warn', 'ASTAP', `nessuna soluzione dopo ${sec} s: ${res.error}${res.exitCode !== null ? ` (codice ${res.exitCode})` : ''}`);
    if (res.warning) logMain('warn', 'ASTAP', res.warning);
    return res;
  });

  /* Cataloghi */
  handle('catalog:resolveName', (event, name, online) => catalogs.resolveName(name, { ...catalogOpts(), online: true, localOnly: online === false }));
  handle('catalog:suggestNames', (event, name) => require('./local-catalog').suggestNames(name));
  handle('catalog:nameFromFile', (event, file) => require('./local-catalog').nameFromFile(file));
  handle('catalog:online', (event, on) => { catalogOnline = on === true; return catalogOnline; });
  handle('catalog:hiiRegions', (event, center, radiusDeg) => catalogs.hiiRegionsInField(center, radiusDeg, catalogOpts()));
  handle('catalog:hotStars', (event, center, radiusDeg) => catalogs.hotStarsInField(center, radiusDeg, catalogOpts()));
  handle('catalog:distances', (event, oid) => catalogs.literatureDistances(oid, catalogOpts()));
  handle('catalog:fieldStars', (event, center, radiusDeg) => catalogs.fieldStars(center, radiusDeg, catalogOpts()));
  handle('catalog:labStars', (event, center, radiusDeg) => catalogs.labStars(center, radiusDeg));
  handle('catalog:starPositions', (event, center, radiusDeg) => require('./star-positions').around(center, radiusDeg, 60000));
  handle('catalog:reset', () => { catalogs.resetPauses(); return true; });
  handle('catalog:objects', (event, center, radiusDeg) => require('./local-catalog').objectsInField(center, radiusDeg));
  handle('catalog:ngcObjects', (event, center, radiusDeg) => require('./local-catalog').ngcObjectsInField(center, radiusDeg));
  handle('catalog:dustNebulae', (event, center, radiusDeg) => require('./local-catalog').dustNebulae(center, radiusDeg));
  handle('catalog:galaxies', (event, center, radiusDeg) => require('./local-catalog').galaxiesInField(center, radiusDeg));
  handle('catalog:clusters', (event, center, radiusDeg) => require('./cluster-catalog').clustersInField(center, radiusDeg));
  handle('catalog:planetary', (event, center, radiusDeg) => require('./local-catalog').planetaryNebulae(center, radiusDeg));
  handle('catalog:herbigHaro', (event, center, radiusDeg) => require('./local-catalog').herbigHaro(center, radiusDeg));
  handle('catalog:supernovaRemnants', (event, center, radiusDeg) => require('./local-catalog').supernovaRemnants(center, radiusDeg));

  /* Album */
  handle('album:choose', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showOpenDialog(win, {
      title: 'Scegli la cartella dell\'album',
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths.length) return null;
    album = openAlbum(res.filePaths[0]);
    settings.albumDir = album.root;
    saveSettings(settings);
    return album.root;
  });
  handle('album:list', (event, filter) => requireAlbum().list(filter || {}));
  handle('album:categories', () => requireAlbum().categories());
  handle('album:add', (event, { imagePath, analysis, thumbnail, reduced }) =>
    requireAlbum().add({ imagePath: requireAllowedImage(imagePath), analysis, thumbnail, reduced }));
  handle('album:get', (event, id) => requireAlbum().get(id));
  handle('album:thumbnail', (event, id) => {
    const f = requireAlbum().files(id);
    if (!f.thumbnail) return null;
    const buf = fs.readFileSync(f.thumbnail);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });
  handle('album:image', (event, id) => {
    const f = requireAlbum().files(id);
    allowedImages.add(path.resolve(f.image)); // riapribile per una nuova analisi
    const buf = fs.readFileSync(f.image);
    return { path: f.image, name: path.basename(f.image),
      bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  });
  handle('album:update', (event, id, patch) => requireAlbum().update(id, patch));
  handle('album:remove', (event, id) => requireAlbum().remove(id));
  handle('album:trashList', () => requireAlbum().trashList());
  handle('album:restore', (event, id) => requireAlbum().restore(id));
  handle('album:emptyTrash', async (event) => {
    const a = requireAlbum();
    const n = a.trashList().length;
    if (!n) return 0;
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Annulla', 'Elimina definitivamente'],
      defaultId: 0,
      cancelId: 0,
      title: 'Svuota il cestino',
      message: `Eliminare definitivamente ${n} ${n === 1 ? 'analisi' : 'analisi'} dal cestino?`,
      detail: 'Le foto copiate nell\'album e i risultati verranno cancellati. L\'operazione non si può annullare.'
    });
    return res.response === 1 ? a.emptyTrash() : 0;
  });

  /* Esportazioni */
  handle('export:save', async (event, { suggestedName, bytes, filters }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const res = await dialog.showSaveDialog(win, {
      title: 'Salva',
      defaultPath: suggestedName,
      filters: filters || []
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, Buffer.from(bytes));
    return res.filePath;
  });

  /**
   * Report PDF: la pagina HTML preparata dall'interfaccia (immagini incorporate,
   * nessun contenuto esterno) viene caricata in una finestra nascosta, senza
   * JavaScript, e stampata in PDF A4 da Chromium. Restituisce i byte del PDF.
   */
  handle('export:pdf', async (event, html) => {
    if (typeof html !== 'string' || !html.startsWith('<!doctype html>')) throw new Error('Pagina del report non valida.');
    if (html.length > 120 * 1024 * 1024) throw new Error('Report troppo grande per il PDF.');
    const tmp = path.join(os.tmpdir(), `al-report-${process.pid}-${Date.now()}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    const win = new BrowserWindow({
      show: false,
      width: 1000,
      height: 1400,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false }
    });
    try {
      await win.loadFile(tmp);
      const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
      return new Uint8Array(pdf);
    } finally {
      win.destroy();
      try { fs.unlinkSync(tmp); } catch (_) { /* già rimosso */ }
    }
  });
}

/* ------------------------------------------------------------------ */
/* Avvio                                                               */
/* ------------------------------------------------------------------ */

/**
 * Tastiera delle finestre: zoom con Ctrl + e Ctrl −, Ctrl 0 per tornare al 100%, F11 schermo intero.
 * Sostituisce il menu automatico di Electron, che era in inglese e con "Reload" faceva perdere
 * l'analisi non salvata. Copia, incolla e annulla funzionano già da soli.
 */
function bindKeys(win) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.alt) return;
    const wc = win.webContents; const ctrl = input.control || input.meta;
    if (input.key === 'F11') { if (!input.isAutoRepeat) win.setFullScreen(!win.isFullScreen()); }
    else if (ctrl && (input.key === '+' || input.key === '=')) wc.setZoomLevel(Math.min(5, wc.getZoomLevel() + 0.5));
    else if (ctrl && (input.key === '-' || input.key === '_')) wc.setZoomLevel(Math.max(-3, wc.getZoomLevel() - 0.5));
    else if (ctrl && input.key === '0') wc.setZoomLevel(0);
    else if (!app.isPackaged && input.key === 'F12') wc.toggleDevTools(); // solo durante lo sviluppo
    else return;
    event.preventDefault();
  });
}

app.whenReady().then(() => {
  if (process.platform !== 'darwin') { // su Mac il menu sta fuori dalla finestra e serve per copia e incolla
    Menu.setApplicationMenu(null);
    app.on('browser-window-created', (_e, win) => bindKeys(win));
  }
  settings = loadSettings();

  // Primo avvio: si prova a trovare ASTAP nei percorsi abituali.
  if (!settings.astapPath || !fs.existsSync(settings.astapPath)) {
    settings.astapPath = astap.findAstap();
    saveSettings(settings);
  }

  // Riapre l'ultimo album, se la cartella esiste ancora.
  if (settings.albumDir && fs.existsSync(settings.albumDir)) {
    try { album = openAlbum(settings.albumDir); } catch (_) { album = null; }
  }

  registerHandlers();
  const win = createWindow();
  aggiornamenti.start({ win, log: (level, text) => logMain(level, 'Aggiornamenti', text) });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  for (const f of tempFiles) { try { fs.unlinkSync(f); } catch (_) { /* già rimosso */ } }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
