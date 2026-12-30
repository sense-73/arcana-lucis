/**
 * a.l. arcana lucis – src/nerd-guida.js
 *
 * Guida del Nerd Lab: Lucia (src/guida-lucia.js) accompagna in un esempio su M13, fatto con il laboratorio
 * vero (src/laboratorio.js); alla fine si può aprire la pagina che spiega grafici e tabella.
 * Parte da sola alla prima visita, poi si richiama con il pulsante "Tutorial" (openLab e openLabGuide in app.js).
 * Foto e stelle dell'esempio sono in src/nerd-guida-dati.js.
 */
(function (root) {
  'use strict';

  /* Disegni dei quattro grafici: schemi, non dati veri. */
  function drawings() {
    let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const C = ['#9dbdff', '#dbe6ff', '#fffdf2', '#ffeb9c', '#ffb050', '#ff5a36'];
    const dot = (x, y, c, r = 2.6, o = 1) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${c}" fill-opacity="${o}"/>`;
    const text = (x, y, t, c = '#9aa4b8', a = 'start') => `<text x="${x}" y="${y}" fill="${c}" font-size="11.5" text-anchor="${a}">${t}</text>`;
    const many = (n, f) => Array.from({ length: n }, f).join('');
    const axes = '<path d="M30 12V150H310" fill="none" stroke="#3a4660"/>';
    const loop = (shape) => `<${shape} fill="none" stroke="#ffd166" stroke-width="1.8" stroke-dasharray="5 4"/>`;
    const svg = (s) => `<svg viewBox="0 0 320 175" aria-hidden="true">${axes}${s}</svg>`;
    const sequence = many(60, () => { const u = rnd(); return dot(45 + u * 235 + rnd() * 7, 28 + u ** 0.8 * 112 + rnd() * 9, C[Math.min(5, Math.floor(u * 6))], 2.2); });
    const giants = () => many(20, () => { const u = rnd(); return dot(205 + u * 70, 62 - u * 28 + rnd() * 9, u < 0.5 ? C[4] : C[5], 3); });
    const heat = text(40, 168, '← calde') + text(306, 168, 'fredde →', undefined, 'end');
    return [
      svg(many(34, () => dot(120 + (rnd() - 0.5) * 170, 70 + (rnd() - 0.5) * 110, C[Math.floor(rnd() * 6)], 2.4, 0.55)) + many(34, () => dot(235 + (rnd() + rnd() - 1) * 15, 112 + (rnd() + rnd() - 1) * 15, C[2 + Math.floor(rnd() * 3)]))
        + loop('circle cx="235" cy="112" r="24"') + '<path d="M113 60h14M120 53v14" stroke="#fff" stroke-width="1.5"/>' + text(131, 56, '0 = ferma') + text(170, 168, 'moto verso est', undefined, 'middle')),
      svg(sequence + giants() + '<circle cx="191" cy="105" r="5.5" fill="none" stroke="#fff" stroke-width="1.4"/>' + text(183, 124, 'Sole', '#fff', 'end') + text(238, 30, 'giganti', '#ffb37a', 'middle') + heat),
      svg(`<g opacity=".28">${sequence}</g>${giants()}${loop('ellipse cx="243" cy="54" rx="54" ry="27" transform="rotate(-20 243 54)"')}${heat}`),
      svg(many(40, () => dot(60 + rnd() * 240, 25 + rnd() * 115, C[Math.floor(rnd() * 6)], 2.4, 0.5)) + many(38, () => { const u = rnd(); return dot(128 + (rnd() + rnd() - 1) * 5, 30 + u * 108, C[5 - Math.floor(u * 6)]); })
        + loop('ellipse cx="128" cy="84" rx="14" ry="64"') + text(170, 168, 'distanza', undefined, 'middle'))
    ];
  }

  // [titolo, come si legge, che cosa cercare]
  const CHARTS = [
    ['Quali fanno parte dell\'ammasso?', 'Ogni punto è una stella. La crocetta è lo zero: più un punto è lontano da lì, più la stella si sposta nel cielo.', 'Cerca: un gruppetto fitto. Sono stelle che viaggiano insieme.'],
    ['Che stelle sono? (diagramma HR)', 'In alto le più luminose, a sinistra le più calde. La fascia in diagonale è la sequenza principale, dove stanno le stelle adulte come il Sole.', 'Cerca: dove si stacca dalla fascia. Racconta l\'età dell\'ammasso.'],
    ['Quali sono giganti?', 'Una stella fredda ma molto luminosa può essere solo enorme. Per questo le giganti stanno in alto a destra.', 'Cerca: le arancioni accese nella foto. Spesso sono tra le più lontane.'],
    ['Grafico libero', 'Scegli tu che cosa mettere sui due assi. Per iniziare prova distanza e colore.', 'Cerca: una colonna di punti. Sono stelle tutte alla stessa distanza.']
  ];
  const COLUMNS = [
    ['Luminosità apparente', 'Quanto brilla la stella vista da qui, in magnitudini. <b>Più il numero è piccolo, più è luminosa.</b> A occhio nudo si arriva a circa 6.'],
    ['Colore B−V', 'Intorno a 0 è bianco-azzurra, a 0,65 è gialla come il Sole, sopra 1 è arancione o rossa.'],
    ['Temperatura', 'Quella della superficie, ricavata dal colore. È indicativa. Il Sole è a circa 5800 K.'],
    ['Distanza', 'In anni luce. Il segno <b>≈</b> vuol dire che vale quella dell\'ammasso, perché la misura della singola stella è troppo incerta.'],
    ['Luminosità vera', 'Quanta luce emette davvero, rispetto al Sole. Una stella può sembrare debole solo perché è lontana.'],
    ['Moto', 'Quanto si sposta nel cielo in un anno, in millesimi di secondo d\'arco (mas). Uno solo è piccolissimo: è la grandezza di una moneta da 1 euro vista da circa 4800 km.']
  ];
  const LIMITS = [
    '<b>Vedi solo le stelle abbastanza luminose per il catalogo.</b> Nei campi lontani restano fuori quasi tutte quelle come il Sole.',
    '<b>La polvere inganna.</b> Fa sembrare le stelle più rosse e più deboli di come sono.',
    '<b>"Candidata" non vuol dire "sicura".</b> Stesso moto e distanza compatibile sono ottimi indizi, ma qualche estranea può sempre infilarsi.'
  ];

  /**
   * @param {HTMLElement} el dove costruirla
   * @param {Object} o { makeLab(box, opzioni): crea un laboratorio; onOpen(): apri una foto; onAlbum(); onClose() }
   * @returns {{ show: Function }} show() fa partire l'esempio
   */
  function create(el, o) {
    const DATA = root.ALNerdGuidaDati; const pics = drawings();
    el.innerHTML = `<div class="ng-page" hidden>
<div class="ng-hero"><div class="ng-lucia"></div><div><h1 tabindex="-1">Nerd Lab</h1><p>Il laboratorio delle stelle. Da una parte c'è la foto, dall'altra un grafico: circondi un gruppo di stelle in uno e si accende nell'altro. Se è la prima volta, provalo con me su un ammasso vero. Bastano due minuti.</p>
<div class="lab-row"><button type="button" class="btn primary" data-ng="example">Prova con l'esempio: M13</button><button type="button" class="btn" data-ng="open">Apri una foto</button><button type="button" class="btn" data-ng="album">Apri l'album</button><button type="button" class="btn" data-ng="close">Chiudi il tutorial</button></div></div></div>
<h2>Che cosa puoi scoprire</h2><p class="ng-lead">I quattro esperimenti e come si leggono i loro grafici</p><div class="ng-cards">${CHARTS.map(([t, how, find], i) => `<article>${pics[i]}<h3>${t}</h3><p>${how}</p><p>${find}</p></article>`).join('')}</div>
<h2>Che cosa dicono i numeri della tabella</h2><dl>${COLUMNS.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>
<h2>Tre cose da ricordare</h2><ul>${LIMITS.map((t) => `<li>${t}</li>`).join('')}</ul>
<div class="lab-row ng-end"><button type="button" class="btn" data-ng="close">Chiudi il tutorial</button><span class="ng-lead">La ritrovi con il pulsante "Tutorial" del Nerd Lab.</span></div></div>
<div class="ng-example" hidden></div>`;
    const page = el.querySelector('.ng-page'); const demo = el.querySelector('.ng-example');
    let lab = null;

    const P = (k) => `.ng-example ${k}`; const PHOTO = P('.lab-box:has([data-lab="photo"])'); const PLOT = P('.lab-box:has([data-lab="plot"])'); const HR = P('[data-mode="hr"]');
    const mode = (m) => { if (lab.status().mode !== m) lab.setMode(m); };
    const steps = [
      { title: 'Benvenuto nel Nerd Lab!', next: 'Cominciamo', enter: () => { lab.clear(); mode('moto'); },
        text: 'Qui le stelle si studiano sul serio. Proviamo insieme con <b>M13</b>: bastano due minuti.' },
      { title: 'Foto e grafico', area: [PHOTO, PLOT], side: 1, live: true, enter: () => { lab.clear(); mode('moto'); },
        text: 'Ogni cerchietto nella foto è anche un puntino nel grafico. <b>Passa il mouse</b> su uno dei due e guarda l\'altro.' },
      { live: true, enter: () => mode('moto'),
        now: () => (lab.status().group ? { title: 'Presa!', area: [PHOTO], side: -1, done: true, text: 'Si sono accese al centro della foto: sono le <b>candidate di M13</b>. Le altre sono quasi tutte molto più vicine a noi.' }
          : { title: 'Chi viaggia insieme?', area: [PLOT], side: 1, done: false, help: () => lab.pickGroup(), text: 'Vedi il gruppetto fitto? Sono stelle che si spostano tutte insieme. <b>Trascina il mouse tutto intorno</b> per circondarle.' }) },
      { live: true, enter: () => { if (!lab.status().group) lab.pickGroup(); },
        now: () => {
          const s = lab.status(); const title = 'Che stelle sono?';
          if (s.mode !== 'hr') return { title, area: [HR], side: -1, done: false, help: () => lab.setMode('hr'), text: 'Premi <b>diagramma HR</b>.' };
          if (s.only === 'Barnard 29') return { title: 'Trovata!', area: [PHOTO], side: -1, text: 'È <b>Barnard 29</b>, circa 21.000 gradi: una stella vecchia che ha perso gli strati esterni.' };
          return { title, area: [PLOT], side: 1, help: () => lab.pickNamed('Barnard 29'), text: 'Quelle in alto a destra sono <b>giganti</b>. Il puntino azzurro tutto solo a sinistra? <b>Cliccalo</b>.' };
        } },
      { title: 'Porta tutto con te', area: [P('.lab-bar')], side: 1, live: true,
        text: 'La <b>tabella</b> per Excel, un\'<b>immagine</b> per i social o, con una foto tua, tutto in fondo al <b>report PDF</b>.' },
      { title: 'Adesso tocca a te', next: 'Apri una foto', last: o.onOpen, more: ['Come si leggono', reading],
        text: 'Apri una tua foto, oppure leggi <b>come funzionano i grafici</b>. Cieli sereni!' }
    ];
    const tour = root.ALGuidaLucia.create({ label: 'Tutorial del Nerd Lab', steps, closed: o.onClose });

    async function show() {
      page.hidden = true; demo.hidden = false; el.closest('main').scrollTop = 0;
      if (!lab) lab = o.makeLab(demo, { back: show, onChange: () => tour.refresh() });
      await lab.open({ ...DATA.example, title: 'M13' }); tour.start();
    }
    /** La pagina che spiega i grafici e i numeri. */
    function reading() {
      const box = el.querySelector('.ng-lucia'); if (!box.firstChild) box.append(root.ALLucia.create());
      demo.hidden = true; page.hidden = false; el.closest('main').scrollTop = 0; el.querySelector('h1').focus({ preventScroll: true });
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ng]'); if (!b) return;
      ({ example: show, open: o.onOpen, album: o.onAlbum, close: o.onClose })[b.dataset.ng]();
    });
    return { show };
  }

  root.ALNerdGuida = { create };
})(window);
