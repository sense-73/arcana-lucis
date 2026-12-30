/**
 * a.l. arcana lucis – esplora.js
 *
 * "Esplora questa foto": i riquadri sotto la foto che aprono le funzioni grafiche
 * (distanze, vista 3D, stelle nel diagramma, tipi di oggetti, spettroscopia, Nerd Lab).
 * Qui si decide che cosa scrivere e quanto spazio usare; che cosa aprire lo decide app.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALEsplora = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const count = (n, one, many) => (n === 1 ? one : `${n.toLocaleString('it-IT')} ${many}`);

  const ICONS = {
    distanze: '<path d="M5 30H59" stroke="#5d6b86" stroke-width="1.5"/><circle cx="8" cy="30" r="4" fill="#ffd166"/><circle cx="27" cy="30" r="2.6" fill="#7cc4ff"/><circle cx="54" cy="30" r="5.5" fill="#b9c4ff"/><path d="M8 22Q31 0 53 21" fill="none" stroke="#7cc4ff" stroke-width="1.5" stroke-dasharray="3 3"/>',
    '3d': '<g fill="none" stroke="#7cc4ff" stroke-width="1.5" stroke-linejoin="round"><path d="M8 12H40V36H8Z"/><path d="M8 12L24 4H56L40 12M56 4V28L40 36"/></g><g fill="#ffd166"><circle cx="18" cy="28" r="2"/><circle cx="29" cy="19" r="2.6"/><circle cx="47" cy="17" r="1.7"/><circle cx="34" cy="30" r="1.5"/></g>',
    stelle: '<path d="M9 4V35H60" fill="none" stroke="#5d6b86" stroke-width="1.5"/><circle cx="16" cy="9" r="3.4" fill="#9fc5ff"/><circle cx="24" cy="15" r="2.8" fill="#cfe0ff"/><circle cx="32" cy="20" r="2.4" fill="#fff4d6"/><circle cx="41" cy="25" r="2" fill="#ffd27a"/><circle cx="51" cy="30" r="1.7" fill="#ff9a5c"/><circle cx="49" cy="11" r="4.2" fill="#ff8a4c"/>',
    galassie: '<g transform="translate(32 20) rotate(-18) scale(1 .55)" fill="none" stroke="#9fb4ff" stroke-width="2.6" stroke-linecap="round"><path d="M5 0C8 12 -14 16 -20 2C-23 -10 -10 -22 6 -22"/><path d="M-5 0C-8 -12 14 -16 20 -2C23 10 10 22 -6 22"/></g><ellipse cx="32" cy="20" rx="6" ry="4.2" fill="#ffe2a0"/>',
    nebulose: '<path d="M14 27C6 24 9 13 18 14C20 5 34 3 38 10C47 6 57 13 53 21C57 29 47 35 40 31C33 38 19 36 14 27Z" fill="#ff5d73" fill-opacity=".25" stroke="#ff7d8f" stroke-width="1.5"/><path d="M22 25C19 18 28 14 33 18C40 15 46 21 41 26C35 31 26 30 22 25Z" fill="#ff7d8f" fill-opacity=".35"/><circle cx="32" cy="22" r="2.6" fill="#cfe0ff"/>',
    ammassi: '<g fill="#cfe0ff"><circle cx="32" cy="20" r="3.4"/><circle cx="24" cy="14" r="2.4"/><circle cx="41" cy="15" r="2.6"/><circle cx="38" cy="27" r="2.2"/><circle cx="25" cy="27" r="1.9"/></g><g fill="#ffd166"><circle cx="16" cy="21" r="1.5"/><circle cx="33" cy="8" r="1.6"/><circle cx="49" cy="22" r="1.5"/><circle cx="31" cy="34" r="1.5"/><circle cx="46" cy="32" r="1.2"/><circle cx="14" cy="10" r="1.2"/></g>',
    lab: '<rect x="4" y="5" width="25" height="30" rx="3" fill="none" stroke="#7cc4ff" stroke-width="1.5"/><path d="M36 5V35H61" fill="none" stroke="#5d6b86" stroke-width="1.5"/><g fill="#cfe0ff"><circle cx="11" cy="12" r="1.8"/><circle cx="23" cy="27" r="1.6"/><circle cx="42" cy="12" r="1.8"/><circle cx="56" cy="10" r="1.6"/></g><g fill="#ffd166"><circle cx="15" cy="19" r="2.2"/><circle cx="20" cy="15" r="2.2"/><circle cx="12" cy="27" r="2.2"/><circle cx="48" cy="25" r="2.2"/><circle cx="52" cy="22" r="2.2"/><circle cx="53" cy="28" r="2.2"/></g>',
    spettro: '<defs><linearGradient id="esp-luce"><stop offset="0" stop-color="#6a4bff"/><stop offset=".25" stop-color="#2f9bff"/><stop offset=".48" stop-color="#3ddc84"/><stop offset=".68" stop-color="#ffe14d"/><stop offset="1" stop-color="#ff3b4e"/></linearGradient></defs><rect x="4" y="9" width="56" height="22" rx="3" fill="url(#esp-luce)"/><path d="M17 9V31M36 9V31M51 9V31" stroke="#0a0e1a" stroke-width="2"/>'
  };
  const TYPES = { galassie: 'Tipi di galassie', nebulose: 'Tipi di nebulose', ammassi: 'Tipi di ammassi' };
  const SHORT = { distanze: 'Distanze', '3d': '3D', stelle: 'Stelle', lab: 'Nerd Lab', tipi: 'Tipi', spettro: 'Spettro' }; // foto strette
  const LIGHTS = { ha: 'H-alfa', o3: '[OIII]', s2: '[SII]' };

  /**
   * I riquadri per questa foto: [{ key, icon, title, text, off, why }]. off: funzione non
   * disponibile, text dice perché in breve e why per esteso.
   * @param {Object} ctx il contesto delle schede (schedaContext in app.js)
   * @param {Object} space SCHEDE.view3d(ctx)
   * @param {Object|null} type l'oggetto principale: { card, name, what }
   * @param {Function} farText da anni luce a testo
   * @param {number|null} lab stelle a disposizione del laboratorio (null: non ancora lette)
   */
  function cards({ ctx, space, type, farText, lab = null }) {
    const out = []; const add = (key, icon, title, text, off = false, why = '') => out.push({ key, icon, title, text, off, why: why || text });
    const near = (ctx.far || []).find((o) => o.ly);
    if (near) add('distanze', 'distanze', 'Distanze', `${near.name} è a circa ${farText(near.ly)}`);
    else add('distanze', 'distanze', 'Distanze', 'Nessuna distanza nota qui: ci sono esempi per orientarsi');
    if (space.ok && !space.box) add('3d', '3d', 'Vista 3D', `Dove si trova ${space.where}, oltre la Via Lattea`);
    else if (space.ok) {
      const parts = [space.S.length && count(space.S.length, 'una stella', 'stelle'), space.objs.length && count(space.objs.length, 'un oggetto', 'oggetti')].filter(Boolean);
      add('3d', '3d', 'Vista 3D', `${capital(parts.join(' e ')) || 'La foto'} in profondità`);
    } else {
      // In breve: "Solo 3 stelle con distanza nota: ne servono 12".
      const min = (/almeno (\d+)/.exec(space.why) || [])[1]; const n = space.S.length;
      const brief = min ? `${n === 0 ? 'Nessuna stella' : n === 1 ? 'Solo una stella' : `Solo ${n} stelle`} con distanza nota: ne servono ${min}` : capital(space.why.replace(/ è a circa .*?, molto oltre/, ' è molto oltre').replace(/\.$/, ''));
      add('3d', '3d', 'Vista 3D', brief, true, `Vista 3D non disponibile: ${space.why}`);
    }
    const stars = ctx.cluster ? ctx.cluster.stars.length : ctx.field ? ctx.field.stars.length : 0;
    if (stars) add('stelle', 'stelle', 'Le stelle della foto', `${capital(count(stars, 'una stella', 'stelle'))}${ctx.cluster ? ` di ${ctx.cluster.short}` : ''} nel diagramma`);
    else add('stelle', 'stelle', 'Le stelle della foto', 'Nessuna stella con distanza nota', true, 'Diagramma non disponibile: nessuna stella di questa foto ha una distanza abbastanza precisa.');
    if (type) add('tipi', type.card, TYPES[type.card], `${type.name}: ${type.what}`);
    const lights = ((ctx.colors && ctx.colors.lights) || []).map((l) => LIGHTS[l]).filter(Boolean);
    add('spettro', 'spettro', 'Spettroscopia', lights.length ? `Le luci di questa foto: ${lights.join(', ')}` : 'Che cosa racconta la luce');
    // Per ultimo: è lo strumento più complesso.
    if (lab === 0) add('lab', 'lab', 'Nerd Lab', 'Nessuna stella del catalogo in questo campo', true, 'Nerd Lab non disponibile: in questo campo non c\'è nessuna stella abbastanza luminosa per il catalogo interno.');
    else add('lab', 'lab', 'Nerd Lab', 'Grafici e tabelle delle stelle');
    return out;
  }

  /** current: il riquadro della scheda aperta. */
  function html(list, current) {
    const off = list.filter((c) => c.off); // nella riga compatta il motivo sta sotto
    return `<h2 class="esp-title">Esplora questa foto</h2><div class="esp-row">${list.map((c) =>
      `<button type="button" class="esp" data-esp="${c.key}"${c.off ? ' aria-disabled="true"' : ''}${c.key === current ? ' aria-current="true"' : ''} title="${esc(c.off ? c.why : c.text)}">` +
      `<svg viewBox="0 0 64 40" aria-hidden="true">${ICONS[c.icon]}</svg><span class="esp-txt"><b>${esc(c.title)}</b><i>${esc(SHORT[c.key])}</i><small>${esc(c.text)}</small></span></button>`).join('')}</div>${off.map((c) => `<p class="esp-why">${esc(c.why)}</p>`).join('')}`;
  }

  /**
   * Riquadri con la frase o riga compatta (icona e nome). Le regole sono due e non dipendono
   * da come si arriva a una misura, quindi a parità di larghezza il risultato è sempre lo stesso:
   *  1. per questa foto in questa finestra le frasi ci stanno, senza togliere troppo alla foto?
   *  2. se sì, compaiono appena la colonna dà a ogni riquadro almeno TILE pixel.
   * --esp è lo spazio riservato ai riquadri: il più alto tra tutte le larghezze possibili,
   * così spostando la linea la foto non cambia misura di colpo.
   */
  const MAX_LOSS = (ratio) => (ratio >= 1.25 ? 0.2 : 0.1); // quanto può perdere la foto: di più se è orizzontale
  const TILE = 114;
  const memo = { key: '', on: false };
  /** row: i riquadri; column: la riga con --esp; tall: altezza della foto senza riquadri; wide: larghezza massima della colonna. */
  function fit(row, column, ratio, tall, wide) {
    const from = row.querySelectorAll('.esp').length * TILE;
    const key = [row.innerHTML.length, row.textContent, ratio.toFixed(3), Math.round(tall), Math.round(wide)].join('|');
    if (key !== memo.key) {
      memo.key = key;
      // Altezza massima in un modo, provando le larghezze da `a` a `b` (misura nascosta, prima del disegno).
      const highest = (small, a, b) => {
        row.classList.toggle('small', small);
        let h = 0;
        for (let x = a; ; x = Math.min(b, x + 20)) { row.style.width = `${x}px`; h = Math.max(h, row.offsetHeight); if (x >= b) break; }
        row.style.width = '';
        return h + 13; // margini e distanza dalla foto
      };
      const low = highest(true, Math.min(320, wide), wide);
      const high = wide >= from ? highest(false, from, wide) : Infinity;
      memo.on = high <= low || (tall - high) >= (tall - low) * (1 - MAX_LOSS(ratio));
      column.style.setProperty('--esp', `${memo.on ? Math.max(low, high) : low}px`);
    }
    row.classList.toggle('small', !(memo.on && row.clientWidth >= from));
  }

  return { cards, html, fit };
});
