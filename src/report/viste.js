/**
 * a.l. arcana lucis – src/report/viste.js
 *
 * Le viste degli approfondimenti fuori dall'app:
 *  - compose(): immagine per i social, con titolo, una frase, il disegno e la firma;
 *  - choose(): finestra che, prima di creare il PDF, chiede quali viste includere.
 *  - fromSvg(): copia di un disegno vettoriale, con gli stili della pagina.
 * Le viste arrivano da src/schede.js: { key, kind, topic, title, line, text, list, read, take }.
 * take(larghezza, altezza, ingrandimento, carattere) ridisegna la vista su una tela nuova (o la promette); l'altezza
 * vale solo per le viste in 3D e per la vita delle stelle, le altre hanno proporzioni proprie.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logo.js'));
  else root.ALViste = factory(root.ALLogo);
})(typeof self !== 'undefined' ? self : this, function (Logo) {
  'use strict';

  /** [nome, larghezza, altezza, larghezza del disegno, margine sopra, margine sotto]. Nelle storie i bordi restano liberi. */
  const FORMATS = {
    verticale: ['Verticale', 1080, 1350, 540, 54, 34],
    quadrato: ['Quadrato', 1080, 1080, 560, 46, 30],
    storia: ['Storia', 1080, 1920, 520, 250, 270],
    orizzontale: ['Orizzontale', 1200, 630, 800, 30, 20]
  };
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const BG = '#0b101c';
  const EDGED = ['come', 'stelle', 'vita', 'nebulose', 'galassie', 'ammassi', 'spettro'];

  function wrap(ctx, text, width, max) {
    const rows = []; let row = '';
    for (const w of text.split(' ')) { const t = row ? `${row} ${w}` : w; if (row && ctx.measureText(t).width > width) { rows.push(row); row = w; } else row = t; }
    if (row) rows.push(row);
    if (rows.length > max) { rows.length = max; rows[max - 1] = rows[max - 1].replace(/[\s,;:.]+$/, '') + '…'; }
    return rows;
  }

  const loadImage = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Impossibile preparare l\'immagine.')); i.src = src; });

  // Proprietà che nella pagina vengono dai fogli di stile: nella copia diventano attributi.
  const PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'opacity', 'font-size', 'font-weight', 'text-anchor', 'paint-order', 'visibility'];
  /** Copia subito il disegno com'è adesso; restituisce take(), che lo ridisegna alla grandezza chiesta. */
  function fromSvg(svg) {
    const scope = svg.closest('.sk') || svg.parentNode; scope.classList.add('sk-still');
    const copy = svg.cloneNode(true); const [a, b] = [[svg, ...svg.querySelectorAll('*')], [copy, ...copy.querySelectorAll('*')]]; const win = svg.ownerDocument.defaultView; const family = win.getComputedStyle(svg).fontFamily; const drop = [];
    a.forEach((e, i) => { if (e.closest('defs')) return; const s = win.getComputedStyle(e); if (s.display === 'none') { drop.push(b[i]); return; } for (const p of PROPS) { const v = s.getPropertyValue(p); if (v) b[i].setAttribute(p, v); } if (e.style.transform) b[i].setAttribute('transform', s.transform); b[i].removeAttribute('style'); b[i].removeAttribute('class'); });
    scope.classList.remove('sk-still'); for (const e of drop) e.remove();
    const [, , w, h] = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number); copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('font-family', family);
    return async (W, tall, D) => {
      const [pw, ph] = [Math.round(W * D), Math.round((W * D * h) / w)]; copy.setAttribute('width', pw); copy.setAttribute('height', ph);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
      try { const i = await loadImage(url); const c = document.createElement('canvas'); c.width = pw; c.height = ph; c.getContext('2d').drawImage(i, 0, 0, pw, ph); return c; } finally { URL.revokeObjectURL(url); }
    };
  }

  /** @returns {Promise<HTMLCanvasElement>} */
  async function compose(shot, format) {
    const [, W, H, ws, top, bottom] = FORMATS[format];
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.fillStyle = shot.kind === '3d' ? '#04060d' : shot.kind === 'mw' ? '#03050b' : BG; x.fillRect(0, 0, W, H);
    const wide = W > H; const pad = wide ? 44 : 56; const big = wide ? 40 : 52; const small = wide ? 25 : 32;
    let y = top; x.textBaseline = 'top';
    x.font = `600 ${big}px ${FONT}`; x.fillStyle = '#ffffff';
    for (const r of wrap(x, shot.title, W - 2 * pad, 2)) { x.fillText(r, pad, y); y += big * 1.2; }
    y += small * 0.25; x.font = `400 ${small}px ${FONT}`; x.fillStyle = '#c4cede';
    for (const r of wrap(x, shot.line, W - 2 * pad, wide ? 1 : 3)) { x.fillText(r, pad, y); y += small * 1.35; }
    if (shot.legend && shot.legend.length) { // colori del grafico
      y += small * 0.3; let lx = pad; x.font = `400 ${Math.round(small * 0.86)}px ${FONT}`;
      for (const [color, name] of shot.legend) { const w = x.measureText(name).width; if (lx > pad && lx + w + small > W - pad) { lx = pad; y += small * 1.25; } x.fillStyle = color; x.beginPath(); x.arc(lx + small * 0.3, y + small * 0.45, small * 0.26, 0, 7); x.fill(); x.fillStyle = '#c4cede'; x.fillText(name, lx + small * 0.8, y); lx += w + small * 1.8; }
      y += small * 1.25;
    }
    y += small * 0.5;
    const h = wide ? 32 : 44; const end = H - bottom - h - small * 0.6; const D = W / ws; const room = end - y;
    // I disegni con scritte fino al bordo si fanno più larghi e si lascia un margine.
    const edge = shot.edge || EDGED.includes(shot.kind) ? pad : 0; const d = await shot.take(edge && shot.kind !== 'vita' ? Math.max(ws, 660) : ws, Math.floor(room / D), D, wide ? 16 : 18);
    const k = Math.min((W - 2 * edge) / d.width, room / d.height); const [dw, dh] = [d.width * k, d.height * k];
    x.imageSmoothingQuality = 'high'; x.drawImage(d, (W - dw) / 2, y + (room - dh) / 2, dw, dh);
    const logo = await loadImage(Logo.uri()); x.font = `600 ${Math.round(h * 0.56)}px ${FONT}`; const name = 'arcana lucis'; const w = h * Logo.RATIO; const X = W - pad - x.measureText(name).width;
    x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.fillText(name, X, H - bottom - h * 0.45); x.drawImage(logo, X - w - h * 0.32, H - bottom - h, w, h);
    return c;
  }

  /** Copia per il PDF: la tela, senza trasparenze, come JPEG. */
  async function forPdf(shot) {
    const d = await shot.take(720, 418, 3, 15); const m = EDGED.includes(shot.kind) ? 48 : 0; const c = document.createElement('canvas'); c.width = d.width + 2 * m; c.height = d.height + 2 * m; const x = c.getContext('2d');
    x.fillStyle = BG; x.fillRect(0, 0, c.width, c.height); x.drawImage(d, m, m);
    const { key, kind, topic, title, text, list, read } = shot;
    return { key, kind, topic, title, text, list, read, url: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height };
  }

  const pages = (n) => (n === 0 ? 'Solo il report' : Math.ceil(n / 2) === 1 ? 'Circa una pagina in più' : `Circa ${Math.ceil(n / 2)} pagine in più`);

  /**
   * Quali viste mettere nel PDF. Restituisce quelle scelte, o null se si annulla.
   * @param {Array} added aggiunte dagli approfondimenti (già spuntate)
   * @param {Array} others viste iniziali che si possono aggiungere
   */
  function choose(added, others) {
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const dlg = el('dialog', 'viste'); dlg.setAttribute('aria-labelledby', 'viste-t'); const t = el('h2', '', 'Cosa mettere nel report PDF'); t.id = 'viste-t';
    dlg.append(t, el('p', 'viste-mut', 'Il report con foto, legenda e testi c\'è sempre.'));
    const checks = []; const say = el('span', 'viste-mut'); const count = () => { say.textContent = pages(checks.filter(([, c]) => c.checked).length); };
    for (const [name, list, on] of [['Le viste che hai aggiunto', added, true], [added.length ? 'Puoi aggiungere anche' : 'Approfondimenti che puoi aggiungere', others, false]]) {
      if (!list.length) continue; dlg.append(el('h3', '', name));
      // Le viste iniziali sono molte: divise per argomento, su due colonne.
      const topics = on ? [''] : [...new Set(list.map((v) => v.topic))];
      for (const topic of topics) {
        const grid = el('div', on ? '' : 'viste-grid'); if (topic) dlg.append(el('h4', '', topic));
        for (const v of on ? list : list.filter((q) => q.topic === topic)) { const l = el('label', 'viste-it'); const c = el('input'); c.type = 'checkbox'; c.checked = on; c.addEventListener('change', count); checks.push([v, c]); const i = el('img'); i.src = v.url; i.alt = ''; const s = el('span'); s.append(el('b', '', v.title)); if (on) s.append(el('small', '', v.topic)); l.append(c, i, s); grid.append(l); }
        dlg.append(grid);
      }
    }
    const foot = el('div', 'viste-foot'); const no = el('button', 'btn', 'Annulla'); const ok = el('button', 'btn primary', 'Crea il PDF'); no.type = ok.type = 'button'; const g = el('span', 'viste-btns'); g.append(no, ok); foot.append(say, g); dlg.append(foot); count();
    return new Promise((resolve) => {
      let out = null; ok.addEventListener('click', () => { out = checks.filter(([, c]) => c.checked).map(([v]) => v); dlg.close(); }); no.addEventListener('click', () => dlg.close());
      dlg.addEventListener('close', () => { dlg.remove(); resolve(out); }); document.body.append(dlg); dlg.showModal(); ok.focus();
    });
  }

  return { FORMATS, compose, forPdf, choose, fromSvg };
});
