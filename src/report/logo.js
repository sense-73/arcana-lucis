/**
 * a.l. arcana lucis – src/report/logo.js
 *
 * Logo di a.l. arcana lucis, dal disegno di Enrico (arcanalucis_logo.svg): la "a" è la
 * sorgente con una stella dentro, la luce si apre nei colori dello spettro e arriva alla
 * "l", il sensore. Il disegno sta solo qui: lo usano l'app (immagini con data-logo in
 * index.html), le intestazioni dei report e la firma sull'immagine esportata.
 * L'icona della finestra è un file a parte (src/icona.ico), semplificata per le misure piccole.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.ALLogo = factory();
    if (root.document) root.document.querySelectorAll('img[data-logo]').forEach((i) => { i.src = root.ALLogo.uri(); });
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STAR = 'm 128.56755,32.12651 -0.32866,5.532479 a 1.8875135,1.8875135 0 0 0 -1.52704,1.527038 l -5.53248,0.328663 5.53248,0.328662 a 1.8875135,1.8875135 0 0 0 1.52704,1.526521 l 0.32866,5.532479 0.32866,-5.532479 a 1.8875135,1.8875135 0 0 0 1.52652,-1.526521 l 5.53248,-0.328662 -5.52989,-0.328663 a 1.8875135,1.8875135 0 0 0 -1.52911,-1.529622 z';
  const LETTER_A = 'm 128.50296,25.757904 a 13.756598,13.756598 0 0 0 -13.75679,13.756784 13.756598,13.756598 0 0 0 13.75679,13.756269 13.756598,13.756598 0 0 0 9.42526,-3.77703 v 1.7048 c 0,1.14803 0.9242,2.07223 2.07223,2.07223 h 0.31574 c 1.14803,0 2.07222,-0.9242 2.07222,-2.07223 V 27.830129 c 0,-1.148028 -0.92419,-2.072225 -2.07222,-2.072225 h -0.31574 c -1.14803,0 -2.07223,0.924197 -2.07223,2.072225 v 1.669666 a 13.756598,13.756598 0 0 0 -9.42526,-3.741891 z m 0,4.35529 a 9.4014473,9.4014473 0 0 1 9.40149,9.401494 9.4014473,9.4014473 0 0 1 -9.40149,9.401489 9.4014473,9.4014473 0 0 1 -9.4015,-9.401489 9.4014473,9.4014473 0 0 1 9.4015,-9.401494 z';
  const ELLE = 'x="166.043" y="10.142" width="4.461" height="43.129" rx="2.14"';

  /** Raggi: colore e i due estremi. */
  const RAYS = [
    ['#ff0000', 142.122, 33.178, 166.296, 12.147],
    ['#ff7f2a', 142.160, 34.660, 166.147, 18.710],
    ['#ffd42a', 142.172, 36.227, 166.272, 25.275],
    ['#66ff00', 142.209, 37.654, 166.098, 31.888],
    ['#2ad4ff', 142.196, 39.270, 165.999, 38.503],
    ['#5599ff', 142.170, 40.802, 166.222, 45.017],
    ['#9955ff', 142.254, 42.347, 166.372, 51.581]
  ];
  const SPECTRUM = [0, 0.177, 0.339, 0.49, 0.654, 0.82, 1];
  /** Sul bianco giallo, verde e azzurro si vedrebbero poco: tinte più intense. */
  const ON_WHITE = { '#ffd42a': '#e6a800', '#66ff00': '#3fae00', '#2ad4ff': '#0fa5d6' };

  /** Larghezza diviso altezza. */
  const RATIO = 56.66 / 44.93;

  /** @param {boolean} [white] true: versione con lettere scure, per il fondo bianco del PDF */
  function svg(white) {
    const ink = white ? '#1c2333' : '#ffffff';
    const tint = (c) => (white && ON_WHITE[c]) || c;
    const stops = RAYS.map((r, i) => `<stop offset="${SPECTRUM[i]}" stop-color="${r[0]}"/>`).join('');
    const rays = RAYS.map(([c, x1, y1, x2, y2]) => `<path d="M${x1} ${y1} ${x2} ${y2}" stroke="${tint(c)}" stroke-width=".6"/>`).join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="114.746 9.24 56.66 44.93" width="566.6" height="449.3">' +
      `<defs><linearGradient id="s" x1="0" y1="10.6" x2="0" y2="53" gradientUnits="userSpaceOnUse">${stops}</linearGradient></defs>` +
      `<path d="${STAR}" fill="${tint('#ffd42a')}"/>${rays}<path d="${LETTER_A}" fill="${ink}"/>` +
      `<rect ${ELLE} fill="${white ? '#ffffff' : '#1c1f24'}"/>` +
      `<rect ${ELLE} fill="url(#s)" fill-opacity="${white ? 0.9 : 0.484}" stroke="${ink}" stroke-width="1.803"/></svg>`;
  }

  /** Il logo come indirizzo data:, per un'immagine. */
  function uri(white) {
    return 'data:image/svg+xml,' + encodeURIComponent(svg(white)).replace(/'/g, '%27');
  }

  return { svg, uri, RATIO };
});
