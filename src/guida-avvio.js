/**
 * a.l. arcana lucis – src/guida-avvio.js
 *
 * Guida di primo avvio: Lucia accompagna nella prima analisi vera, con la foto di esempio
 * src/esempio/M13_Enrico_Salis.jpg. Parte da sola la prima volta, poi si richiama con "Tutorial" in Inizio
 * (openTour in app.js). Qui ci sono i passi; come si muovono Lucia e il fumetto è in guida-lucia.js.
 */
(function (root) {
  'use strict';

  /**
   * @param {Object} o {
   *   show(view), openExample(): Promise<boolean>, analyze(): Promise<boolean>, stop(): interrompe l'analisi,
   *   ready(): la foto di esempio è aperta ('open') o già analizzata ('done'), openPhoto() }
   * @returns {{ start: Function }}
   */
  function create(o) {
    /** Se non si apre, il motivo lo dice l'avviso dell'app. */
    const example = async () => (o.ready('open') || await o.openExample() ? '' : 'close');
    async function analyze(waiting) {
      if (o.ready('done')) return '';
      waiting('Riconosco le stelle della foto…'); const t0 = Date.now(); const ok = await o.analyze();
      if (ok) await new Promise((r) => { setTimeout(r, Math.max(0, 900 - (Date.now() - t0))); });
      waiting(''); return ok ? '' : 'stay';
    }
    const steps = [
      { enter: () => o.show('start'), title: 'Ciao, sono Lucia!', next: 'Cominciamo',
        text: 'Sono qui per <b>illuminarti</b>. Facciamo insieme la prima analisi con una foto di esempio: M13, l\'ammasso di Ercole, ripreso da Enrico Salis. Due minuti, il tempo di un light.' },
      { enter: () => o.show('start'), area: ['#btn-open'], side: -1, before: example, title: 'Si parte da qui', next: 'Apri l\'esempio',
        text: 'Premi <b>Apri una foto</b> e scegli un\'immagine JPG, PNG o FITS. Per ora quella di esempio la apro io.' },
      { enter: () => o.show('prepare'), area: ['label[for="object-name"]', '#object-name', '#name-help'], side: 1, title: 'Che cosa hai fotografato?',
        text: 'Scrivi il nome o la sigla dell\'oggetto. Se è nel nome del file, lo trovi <b>già scritto</b>. È come il GoTo della montatura: mi dice dove puntare.' },
      { enter: () => o.show('prepare'), area: ['.prepare-form fieldset:has(#colors-prepare)'], side: 1, at: 'head', title: 'Come l\'hai ripresa?',
        text: 'Accendi la luce che hai raccolto: <b>RGB</b> per i colori naturali, <b>Hα</b> e <b>OIII</b> se hai usato un filtro. Se non lo sai, lascia vuoto.' },
      { enter: () => o.show('prepare'), area: ['#btn-analyze'], side: 1, before: analyze, title: 'Pronti', next: 'Analizza',
        text: 'Inserisci i dati che conosci, poi premi <b>Analizza</b> e si parte!' },
      { enter: () => o.show('analysis'), area: ['#stage', '#view-analysis .zoom-controls'], side: -1, title: 'E luce fu!',
        text: 'L\'analisi rivela ciò che nella foto c\'era già, ma a occhio non si vedeva. Usa il mouse per esplorare e la <b>rotella</b> per ingrandire.' },
      { enter: () => { o.show('analysis'); document.getElementById('filters-box').open = true; }, area: ['#layer-buttons'], side: 1, title: 'Scegli che cosa vedere',
        text: 'Ogni pulsante <b>accende o spegne un livello</b>: nomi, struttura, stelle, gas. Cambiano secondo l\'oggetto.' },
      { enter: () => o.show('analysis'), area: ['#report'], side: 1, title: 'Il report',
        text: 'Racconta che cosa vedi e perché. Le <b>parole tratteggiate</b> si cliccano: mostrano il punto nella foto o aprono una spiegazione.' },
      { enter: () => o.show('analysis'), area: ['#esplora'], side: -1, title: 'Vai più a fondo',
        text: 'Quanto è lontano, la foto in 3D, le stelle, lo spettro. E se hai ancora fame di fotoni, in fondo c\'è il <b>Nerd Lab</b>.' },
      { enter: () => o.show('analysis'), area: ['#view-analysis .actions'], side: 1, title: 'Conserva e condividi',
        text: 'Qui non si butta via niente! <b>Salva nell\'album</b> tiene foto e report. A destra li esporti come immagine, PDF o pagina interattiva.' },
      { enter: () => o.show('settings'), area: ['#view-settings .setting:first-of-type h2', '#astap-path', '#btn-astap-find', '#btn-astap-verify'], side: -1, title: 'E se non la riconosce?',
        text: 'Una nuvola passa per tutti. Quasi sempre l\'app fa da sola; per i casi difficili c\'è <b>ASTAP</b>, un programma gratuito: puoi installarlo anche più avanti, poi premi qui <b>Cerca automaticamente</b>.' },
      { enter: () => o.show('start'), title: 'Adesso tocca a una foto tua', next: 'Apri una foto', last: o.openPhoto,
        text: 'Il mio turno di autoguida finisce qui. Se ti serve ancora un po\' di luce, premi <b>Tutorial</b> in Inizio. Cieli sereni!' }
    ];
    return root.ALGuidaLucia.create({ label: 'Tutorial di Inizio', steps, stop: o.stop });
  }

  root.ALGuidaAvvio = { create };
})(window);
