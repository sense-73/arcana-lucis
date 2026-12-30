'use strict';

/**
 * a.l. arcana lucis – main/aggiornamenti.js
 *
 * Aggiornamenti dell'app installata. All'avvio controlla se è uscita una versione nuova,
 * lo dice all'utente e, solo se lui accetta, la scarica e la installa.
 *
 * La pagina GitHub da cui scaricare è in package.json, alla voce build.publish: l'installatore
 * la scrive nel file app-update.yml accanto all'app, e questo modulo si attiva solo se lo trova.
 * È sempre spento durante lo sviluppo e nella versione del Microsoft Store, dove agli
 * aggiornamenti pensa lo Store.
 *
 * Nessun dato dell'utente viene inviato: si legge solo il numero dell'ultima versione.
 */

const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

/** Attesa dopo l'avvio, per non rallentare l'apertura (millisecondi). */
const DELAY = 4000;

function enabled() {
  return app.isPackaged && !process.windowsStore &&
    fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));
}

/** Note della versione in testo semplice, al massimo qualche riga. */
function plainNotes(notes) {
  const text = (Array.isArray(notes) ? notes.map((n) => n.note || '').join('\n') : String(notes || ''))
    .replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'')
    .replace(/\n\s*\n+/g, '\n').trim();
  return text.length > 600 ? `${text.slice(0, 600).trim()}…` : text;
}

/**
 * @param {{win: Electron.BrowserWindow, log: (level: string, text: string) => void}} opts
 */
function start({ win, log }) {
  if (!enabled()) return;
  setTimeout(() => {
    check({ win, log }).catch((e) => log('info', `Controllo non riuscito, l'app funziona lo stesso: ${e.message.split('\n')[0]}`));
  }, DELAY);
}

async function check({ win, log }) {
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false;
  autoUpdater.logger = null;
  // La libreria aggiungerebbe alla richiesta un codice casuale, unico per ogni installazione: se ne manda uno uguale per tutti.
  autoUpdater.requestHeaders = { 'x-user-staging-id': '0' };
  autoUpdater.on('error', () => { /* gli errori arrivano già da checkForUpdates e downloadUpdate */ });

  const res = await autoUpdater.checkForUpdates();
  if (!res || !res.isUpdateAvailable) { log('info', `Versione ${app.getVersion()}: è la più recente.`); return; }
  const { version, releaseNotes } = res.updateInfo;
  log('info', `È disponibile la versione ${version}.`);
  if (win.isDestroyed()) return;

  const notes = plainNotes(releaseNotes);
  const ask = await dialog.showMessageBox(win, {
    type: 'info',
    title: 'Aggiornamento',
    message: `È disponibile la versione ${version} di a.l. arcana lucis`,
    detail: `${notes ? `${notes}\n\n` : ''}Album e impostazioni restano al loro posto.`,
    buttons: ['Aggiorna', 'Più tardi'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  });
  if (ask.response !== 0) return;

  const progress = (p) => { if (!win.isDestroyed()) win.setProgressBar(p.percent / 100); };
  autoUpdater.on('download-progress', progress);
  log('info', `Scarico la versione ${version}…`);
  // Va deciso prima di scaricare: la libreria prepara l'installazione alla chiusura solo a fine download.
  autoUpdater.autoInstallOnAppQuit = true;
  try {
    await autoUpdater.downloadUpdate();
  } catch (e) {
    log('warn', `Download non riuscito: ${e.message.split('\n')[0]}`);
    if (!win.isDestroyed()) {
      await dialog.showMessageBox(win, { type: 'warning', title: 'Aggiornamento', buttons: ['Chiudi'],
        message: 'Aggiornamento non scaricato', detail: 'Puoi continuare a usare l\'app: ci riproverà al prossimo avvio.' });
    }
    return;
  } finally {
    autoUpdater.removeListener('download-progress', progress);
    if (!win.isDestroyed()) win.setProgressBar(-1);
  }

  if (win.isDestroyed()) return;
  // Intanto l'utente può aver iniziato un'analisi: si riavvia solo quando lo dice lui.
  const ready = await dialog.showMessageBox(win, {
    type: 'info',
    title: 'Aggiornamento',
    message: `La versione ${version} è pronta`,
    detail: 'Per installarla l\'app si chiude e si riapre. Se hai un\'analisi non salvata nell\'album, salvala prima.',
    buttons: ['Riavvia ora', 'Alla chiusura'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  });
  if (ready.response === 0) autoUpdater.quitAndInstall(true, true);
  else log('info', `La versione ${version} si installerà alla chiusura.`);
}

module.exports = { start, plainNotes };
