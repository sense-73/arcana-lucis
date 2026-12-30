'use strict';

/**
 * a.l. arcana lucis – main/preload.js
 *
 * Ponte tra l'interfaccia (src/) e il processo principale (main/).
 * Espone in window.al solo le operazioni previste, una per canale IPC.
 * L'interfaccia non ha accesso a Node né al file system.
 *
 * Ogni funzione restituisce i dati, oppure lancia un errore con il messaggio
 * in italiano preparato dal processo principale.
 */

const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (!res || !res.ok) throw new Error(res && res.error ? res.error : 'Errore sconosciuto.');
  return res.data;
}

contextBridge.exposeInMainWorld('al', {
  settings: {
    get: () => call('settings:get'),
    setAstrometry: (params) => call('settings:astrometry', params),
    setLog: (params) => call('settings:log', params)
  },
  analysis: {
    begin: () => call('analysis:begin'),
    cancel: () => call('analysis:cancel')
  },
  log: {
    /** Righe del registro scritte dai processi (ASTAP, cataloghi…); restituisce la funzione per smettere di ascoltare. */
    onEntry: (cb) => {
      const listener = (event, entry) => cb(entry);
      ipcRenderer.on('log:entry', listener);
      return () => ipcRenderer.removeListener('log:entry', listener);
    }
  },
  astap: {
    find: () => call('astap:find'),
    browse: () => call('astap:browse'),
    verify: () => call('astap:verify')
  },
  image: {
    open: () => call('image:open'),
    /** Foto di esempio della guida di primo avvio, inclusa nell'app. */
    example: () => call('image:example'),
    tempFits: (bytes) => call('image:tempFits', bytes)
  },
  /** Apre il manuale in una finestra a parte. */
  manual: () => call('manual:open'),
  solve: (imagePath, opts) => call('solve', imagePath, opts),
  astrometry: {
    solve: (imagePath, opts) => call('astrometry:solve', imagePath, opts),
    cancel: () => call('astrometry:cancel'),
    /** Avanzamento della ricerca; restituisce la funzione per smettere di ascoltare. */
    onProgress: (cb) => {
      const listener = (event, info) => cb(info);
      ipcRenderer.on('astrometry:progress', listener);
      return () => ipcRenderer.removeListener('astrometry:progress', listener);
    }
  },
  catalog: {
    resolveName: (name, online = true) => call('catalog:resolveName', name, online),
    /** Nomi simili a quello che non si trova: { incomplete, list: [{ name, label }] }. */
    suggestNames: (name) => call('catalog:suggestNames', name),
    /** Nome dell'oggetto scritto nel nome del file, o null. */
    nameFromFile: (file) => call('catalog:nameFromFile', file),
    hiiRegions: (center, radiusDeg) => call('catalog:hiiRegions', center, radiusDeg),
    hotStars: (center, radiusDeg) => call('catalog:hotStars', center, radiusDeg),
    distances: (oid) => call('catalog:distances', oid),
    fieldStars: (center, radiusDeg) => call('catalog:fieldStars', center, radiusDeg),
    /** Stelle del laboratorio: catalogo interno, anche le più deboli. */
    labStars: (center, radiusDeg) => call('catalog:labStars', center, radiusDeg),
    /** Posizioni delle stelle per riconoscere il campo (catalogo interno, senza rete). */
    starPositions: (center, radiusDeg) => call('catalog:starPositions', center, radiusDeg),
    /** Accende o spegne le richieste in rete a SIMBAD e Gaia (di norma spente). */
    online: (on) => call('catalog:online', on),
    reset: () => call('catalog:reset'),
    objects: (center, radiusDeg) => call('catalog:objects', center, radiusDeg),
    ngcObjects: (center, radiusDeg) => call('catalog:ngcObjects', center, radiusDeg),
    dustNebulae: (center, radiusDeg) => call('catalog:dustNebulae', center, radiusDeg),
    galaxies: (center, radiusDeg) => call('catalog:galaxies', center, radiusDeg),
    clusters: (center, radiusDeg) => call('catalog:clusters', center, radiusDeg),
    planetary: (center, radiusDeg) => call('catalog:planetary', center, radiusDeg),
    herbigHaro: (center, radiusDeg) => call('catalog:herbigHaro', center, radiusDeg),
    supernovaRemnants: (center, radiusDeg) => call('catalog:supernovaRemnants', center, radiusDeg)
  },
  album: {
    choose: () => call('album:choose'),
    list: (filter) => call('album:list', filter),
    categories: () => call('album:categories'),
    add: (params) => call('album:add', params),
    get: (id) => call('album:get', id),
    thumbnail: (id) => call('album:thumbnail', id),
    image: (id) => call('album:image', id),
    update: (id, patch) => call('album:update', id, patch),
    remove: (id) => call('album:remove', id),
    trashList: () => call('album:trashList'),
    restore: (id) => call('album:restore', id),
    emptyTrash: () => call('album:emptyTrash')
  },
  exportFile: (params) => call('export:save', params),
  exportPdf: (html) => call('export:pdf', html)
});
