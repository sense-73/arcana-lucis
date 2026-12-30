/**
 * a.l. arcana lucis – src/report/overlays.js
 *
 * Trasforma i livelli prodotti dai modelli (src/models/*.js) in SVG.
 * Le coordinate sono in pixel dell'immagine: l'SVG usa viewBox = dimensioni
 * della foto, quindi resta allineato a qualunque scala di visualizzazione.
 *
 * Lo stesso codice genera l'SVG dell'app e quello del report esportato,
 * così i due risultati sono identici.
 *
 * Tipi di elemento: circle, label, mask, polyline, arrow, note, scalebar.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALOverlays = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Livelli nell'ordine del pannello "Cosa vuoi vedere?" (come nel mockup). */
  const LAYER_DEFS = [
    { key: 'nome', label: 'Nomi e contorni', color: '#ffffff', defaultOn: true },
    { key: 'puntini', label: 'Puntini che sono galassie', color: '#ffd166', defaultOn: true },
    { key: 'stelle', label: 'Stelle motore', color: '#ffd166', defaultOn: true },
    { key: 'membri', label: 'Membri degli ammassi (stelle o galassie)', short: 'Membri', color: '#9fd0ff', defaultOn: true },
    { key: 'ionizzata', label: 'Bassa ionizzazione: idrogeno (Hα), azoto [NII], zolfo [SII]', short: 'Bassa ionizzazione', color: '#ff4d6d', defaultOn: false },
    { key: 'strati', label: 'Alta ionizzazione: ossigeno [OIII]', short: 'Alta ionizzazione', color: '#5fe0d6', defaultOn: false },
    { key: 'sincrotrone', label: 'Luce di sincrotrone della pulsar (schema)', short: 'Sincrotrone', color: '#d7c8ff', defaultOn: true },
    { key: 'getti', label: 'Getti di stelle in formazione (oggetti Herbig-Haro)', short: 'Getti', color: '#ff7eb6', defaultOn: true },
    { key: 'riflessa', label: 'Luce riflessa', color: '#6f9bff', defaultOn: false },
    { key: 'forma', label: 'Forma', color: '#b8c6ff', defaultOn: true },
    { key: 'polvere', label: 'Polvere', color: '#c9a27a', defaultOn: false },
    { key: 'nomi', label: 'Stelle con un nome proprio', short: 'Stelle con un nome', color: '#7fe0ff', defaultOn: true },
    { key: 'asterismi', label: 'Asterismi (figure di stelle, come la Cintura di Orione)', short: 'Asterismi', color: '#7fe0ff', defaultOn: true },
    { key: 'scala', label: 'Scala e distanza', short: 'Scala', color: '#9aa4b8', defaultOn: true }
  ];

  const MASK_STYLE = {
    ionizzata: { fill: '#ff4d6d', opacity: 0.3 },
    riflessa: { fill: '#6f9bff', opacity: 0.32 },
    strati: { fill: '#5fe0d6', opacity: 0.3 },
    polvere: { fill: '#c9a27a', opacity: 0.25 }
  };

  const TEXT = {
    nome: { title: '#ffffff', sub: '#d5dbe8' },
    puntini: { title: '#ffd166', sub: '#f0d68f' },
    stelle: { title: '#ffd166', sub: '#f0d68f' },
    membri: { title: '#dcecff', sub: '#b9d4f2' },
    nucleo: { title: '#ffd166', sub: '#f0d68f' },
    forma: { title: '#c9d3ff', sub: '#b8c6ff' },
    strati: { title: '#5fe0d6', sub: '#5fe0d6' },
    getti: { title: '#ff9cc8', sub: '#ffd0e2' },
    sincrotrone: { title: '#e2d8ff', sub: '#d7c8ff' },
    supernova: { title: '#ffffff', sub: '#ffd2b0' },
    nomi: { title: '#ffffff', sub: '#bfefff' },
    asterismi: { title: '#bfefff', sub: '#bfefff' },
    scala: { title: '#ffffff', sub: '#b8c2d6' },
    riflessa: { title: '#a9c4ff', sub: '#c9d8ff' },
    polvere: { title: '#ffb36b', sub: '#e8c9a4' },
    planetaria: { title: '#ffffff', sub: '#bfe9e4' }
  };

  /** Protegge il testo inserito nell'SVG. */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** Numero con al massimo una cifra decimale (SVG più leggero). */
  function n(v) {
    return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
  }

  /** Dimensioni di testo e tratti proporzionali alla larghezza della foto. */
  /**
   * Dimensioni di testi e linee in unità della foto. textScale < 1 le riduce:
   * con lo zoom si ridisegna con textScale ≈ 1/ingrandimento, così le scritte
   * restano leggibili senza diventare enormi.
   */
  function metrics(size, textScale = 1) {
    const w = size.width;
    const k = Number.isFinite(textScale) && textScale > 0 ? textScale : 1;
    return {
      title: Math.max(12, w / 62) * k,
      sub: Math.max(10, w / 75) * k,
      stroke: Math.max(1.5, w / 600) * k,
      dash: Math.max(4, w / 220) * k
    };
  }

  /**
   * Testo con alone scuro, leggibile su qualunque sfondo. L'alone è una copia del
   * testo disegnata prima, con un contorno spesso: non dipende da "paint-order",
   * che non tutti i programmi di visualizzazione rispettano.
   */
  function haloText(x, y, size, color, content, attrs = '') {
    const sw = n(size / 4);
    const base = `x="${n(x)}" y="${n(y)}" font-size="${n(size)}"${attrs}`;
    return `<text ${base} fill="#05070d" stroke="#05070d" stroke-width="${sw}" stroke-linejoin="round">${esc(content)}</text>` +
      `<text ${base} fill="${color}">${esc(content)}</text>`;
  }

  /** Stima della larghezza di un testo (font di sistema, cifre e lettere medie). */
  function textWidth(content, size) {
    return String(content || '').length * size * 0.58;
  }

  /** Vero se due rettangoli {x0, y0, x1, y1} si sovrappongono. */
  function overlaps(a, b) {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  }

  /**
   * Etichetta su due righe, mantenuta dentro i bordi della foto.
   * "placed" raccoglie i rettangoli delle etichette già disposte: se la nuova ne
   * copre una, viene spostata in basso o in alto di una riga alla volta. Se non c'è
   * posto non si scrive (con tidy): resta il cerchietto, e il nome compare ingrandendo.
   */
  function label(el, layer, size, m, placed) {
    // el.tone: colori di un altro livello (nomi delle nebulose a riflessione e oscure).
    const colors = TEXT[el.tone] || TEXT[layer] || TEXT.nome;
    const w = Math.max(textWidth(el.title, m.title), textWidth(el.subtitle, m.sub));
    // Con el.left = { x, y } (il lato sinistro dell'oggetto) la scritta sta a destra se
    // c'è posto, altrimenti passa a sinistra dell'oggetto, senza coprirlo.
    let anchor = el.anchor || (el.x > size.width * 0.68 ? 'end' : 'start');
    if (el.left) {
      const fitsRight = el.x + w <= size.width - 8;
      const fitsLeft = el.left.x - w >= 8;
      anchor = fitsLeft && (!fitsRight || el.side === 'left') ? 'end' : 'start';
      if (anchor === 'end') el = { ...el, x: el.left.x, y: el.left.y };
    }
    // Il testo intero resta dentro la foto: se sporge a destra o a sinistra si sposta.
    let x = Math.min(Math.max(el.x, 8), size.width - 8);
    if (anchor === 'start' && x + w > size.width - 8) x = Math.max(8, size.width - 8 - w);
    if (anchor === 'end' && x - w < 8) x = Math.min(size.width - 8, 8 + w);
    const h = m.title + (el.subtitle ? m.sub * 1.3 : 0) + m.sub * 0.4;
    const x0 = anchor === 'end' ? x - w : x;
    const clampY = (y) => Math.min(Math.max(y, m.title + 8), size.height - m.sub - 12);
    const boxAt = (y) => ({ x0, x1: x0 + w, y0: y - m.title, y1: y - m.title + h });

    let y = clampY(el.y);
    if (placed) {
      const step = h * 0.55;
      const candidates = [0]; let free = false;
      for (let k = 1; k <= (el.minor ? 3 : 8); k++) candidates.push(k * step, -k * step);
      for (const dy of candidates) {
        const yy = clampY(el.y + dy);
        if (!placed.some((b) => overlaps(b, boxAt(yy)))) { y = yy; free = true; break; }
      }
      // el.both: senza posto da un lato, prova anche dall'altro.
      if (!free && el.both) return label({ ...el, both: false, anchor: anchor === 'end' ? 'start' : 'end' }, layer, size, m, placed);
      if (!free && placed.tidy) return '';
      placed.push(boxAt(y));
    }
    let s = haloText(x, y, m.title, colors.title, el.title, ` text-anchor="${anchor}" font-weight="600"`);
    if (el.subtitle) s += haloText(x, y + m.sub * 1.3, m.sub, colors.sub, el.subtitle, ` text-anchor="${anchor}"`);
    return `<g class="lb"${el.minor ? ' data-minor="1"' : ''}>${s}</g>`;
  }

  let maskSeq = 0;

  /** Maschera a celle: le celle adiacenti di una riga diventano un solo rettangolo. */
  function mask(el, layer) {
    const style = MASK_STYLE[layer] || MASK_STYLE.ionizzata;
    const bits = el.mask;
    // Bordi morbidi: sfocatura proporzionale alla cella (niente scalini a blocchetti).
    maskSeq += 1;
    const id = `il-soft-${maskSeq}`;
    let s = `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${n(el.cell * 0.9)}"/></filter>` +
      `<g fill="${style.fill}" fill-opacity="${style.opacity}" filter="url(#${id})">`;
    for (let r = 0; r < el.rows; r++) {
      let c = 0;
      while (c < el.cols) {
        if (!bits[r * el.cols + c]) { c++; continue; }
        const start = c;
        while (c < el.cols && bits[r * el.cols + c]) c++;
        s += `<rect x="${n(el.x0 + start * el.cell)}" y="${n(el.y0 + r * el.cell)}" width="${n((c - start) * el.cell)}" height="${n(el.cell)}"/>`;
      }
    }
    return s + '</g>';
  }

  function element(el, layer, size, m, placed) {
    const color = (LAYER_DEFS.find((d) => d.key === layer) || LAYER_DEFS[0]).color;
    switch (el.type) {
      case 'circle': {
        const w = el.main ? m.stroke * 1.6 : m.stroke;
        const dash = el.dashed || /^(unverified|uncertain|different)$/.test(el.status) ? ` stroke-dasharray="${n(m.dash * 1.4)} ${n(m.dash)}"` : '';
        const op = el.dashed ? ' stroke-opacity="0.8"' : '';
        const col = /^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : color;
        return `<circle cx="${n(el.x)}" cy="${n(el.y)}" r="${n(el.r)}" fill="none" stroke="${col}" stroke-width="${n(w)}"${dash}${op}/>`;
      }
      case 'label':
        return label(el, layer, size, m, placed);
      case 'glow': {
        // Alone schematico: sfumatura radiale da (cx, cy) ritagliata dal contorno, bordo tratteggiato.
        maskSeq += 1;
        const id = `il-glow-${maskSeq}`;
        const col = /^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : color;
        const d = (el.paths || []).map((f) => {
          if (!f || f.length < 6) return '';
          let p = `M${n(f[0])} ${n(f[1])}`;
          for (let i = 2; i + 1 < f.length; i += 2) p += `L${n(f[i])} ${n(f[i + 1])}`;
          return p + 'Z';
        }).join('');
        if (!d) return '';
        return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(el.cx)}" cy="${n(el.cy)}" r="${n(el.r)}">` +
          `<stop offset="0" stop-color="${col}" stop-opacity="0.6"/><stop offset="0.55" stop-color="${col}" stop-opacity="0.3"/><stop offset="1" stop-color="${col}" stop-opacity="0.06"/></radialGradient></defs>` +
          `<path d="${d}" fill="url(#${id})" stroke="${col}" stroke-opacity="0.85" stroke-width="${n(m.stroke)}" stroke-dasharray="${n(m.dash * 1.4)} ${n(m.dash)}"/>`;
      }
      case 'schema': {
        // Schema stilizzato (tipo di galassia): parti piene semitrasparenti e linee
        // continue. el.parts = [{ pts: [x,y,...], fill: bool, opacity, width, dashed }].
        const col = /^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : color;
        return (el.parts || []).map((part) => {
          const f = part.pts || [];
          if (f.length < 4) return '';
          let d = `M${n(f[0])} ${n(f[1])}`;
          for (let i = 2; i + 1 < f.length; i += 2) d += `L${n(f[i])} ${n(f[i + 1])}`;
          const op = Number.isFinite(part.opacity) ? Math.max(0, Math.min(1, part.opacity)) : 0.85;
          if (part.fill) return `<path d="${d}Z" fill="${col}" fill-opacity="${op}" stroke="${col}" stroke-opacity="${Math.min(1, op + 0.3)}" stroke-width="${n(m.stroke)}"/>`;
          const dash = part.dashed ? ` stroke-dasharray="${n(m.dash * 1.6)} ${n(m.dash)}"` : '';
          return `<path d="${d}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="${n(m.stroke * (part.width || 2.6) + m.stroke * 2)}" stroke-linecap="round" stroke-linejoin="round"${dash}/>` +
            `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${n(m.stroke * (part.width || 2.6))}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
        }).join('');
      }
      case 'outline': {
        // Contorno chiuso, ammorbidito con curve tra i punti medi dei lati.
        const d = (el.paths || []).map((flat) => {
          const pts = [];
          for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
          if (pts.length < 3) return '';
          const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          let s = `M${n(mid(pts[pts.length - 1], pts[0])[0])} ${n(mid(pts[pts.length - 1], pts[0])[1])}`;
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const q = mid(p, pts[(i + 1) % pts.length]);
            s += `Q${n(p[0])} ${n(p[1])} ${n(q[0])} ${n(q[1])}`;
          }
          return s + 'Z';
        }).join('');
        return `<path d="${d}" fill="none" stroke="${/^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : color}" stroke-width="${n(m.stroke * 1.4)}" stroke-opacity="0.9" ` +
          `stroke-dasharray="${n(m.dash * 1.6)} ${n(m.dash)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      case 'mask':
        return mask(el, layer);
      case 'polyline':
        return `<polyline points="${el.points.map((p) => `${n(p.x)},${n(p.y)}`).join(' ')}" fill="none" stroke="#ffffff" stroke-width="${n(m.stroke * 2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      case 'arrow':
        return `<line x1="${n(el.x1)}" y1="${n(el.y1)}" x2="${n(el.x2)}" y2="${n(el.y2)}" stroke="${color}" stroke-width="${n(m.stroke * 1.5)}" marker-end="url(#il-arrow)"/>`;
      case 'note':
        return `<circle cx="${n(el.x)}" cy="${n(el.y)}" r="${n(el.r)}" fill="none" stroke="#5fe0d6" stroke-width="${n(m.stroke)}" stroke-dasharray="${n(m.dash * 1.4)} ${n(m.dash)}"/>` +
          label({ x: el.x - el.r, y: el.y + el.r + m.title * 1.4, title: el.text }, 'strati', size, m, placed);
      case 'scalebar': {
        const pad = m.title * 0.8;
        const boxW = pad * 3 + el.lengthPx + Math.max(textWidth(el.label, m.sub), 0) + pad;
        const boxWsub = pad * 2 + textWidth(el.subtitle, m.sub * 0.9);
        const w = Math.max(boxW, boxWsub);
        const boxH = m.title * 3.2;
        const bx = size.width - w - pad;
        const by = size.height - boxH - pad;
        const lx = bx + pad;
        const ly = by + m.title * 1.1;
        const tick = m.title * 0.4;
        return `<g class="sb" data-rank="${n(el.rank)}"><rect x="${n(bx)}" y="${n(by)}" width="${n(w)}" height="${n(boxH)}" rx="${n(pad / 2)}" fill="#070a12" fill-opacity="0.8"/>` +
          `<line x1="${n(lx)}" y1="${n(ly)}" x2="${n(lx + el.lengthPx)}" y2="${n(ly)}" stroke="#ffffff" stroke-width="${n(m.stroke * 2)}"/>` +
          `<line x1="${n(lx)}" y1="${n(ly - tick)}" x2="${n(lx)}" y2="${n(ly + tick)}" stroke="#ffffff" stroke-width="${n(m.stroke * 1.4)}"/>` +
          `<line x1="${n(lx + el.lengthPx)}" y1="${n(ly - tick)}" x2="${n(lx + el.lengthPx)}" y2="${n(ly + tick)}" stroke="#ffffff" stroke-width="${n(m.stroke * 1.4)}"/>` +
          haloText(lx + el.lengthPx + pad, ly + m.sub * 0.4, m.sub, '#ffffff', el.label, ' font-weight="600"') +
          (el.subtitle ? haloText(lx, ly + m.title * 1.5, m.sub * 0.9, '#b8c2d6', el.subtitle) : '') + '</g>';
      }
      default:
        return '';
    }
  }

  /**
   * Contenuto SVG di un livello, racchiuso in un gruppo con data-layer.
   * Ordine di disegno: maschere sotto, linee e testi sopra.
   */
  function layerGroup(layerKey, elements, size, placed, textScale) {
    const m = metrics(size, textScale);
    const order = { mask: 0, outline: 1, polyline: 1, circle: 2, arrow: 3, note: 4, scalebar: 5, label: 6 };
    // Gli elementi "zoomOnly" (stelle e galassie secondarie) compaiono solo ingrandendo la foto.
    const zoomed = Number.isFinite(textScale) && textScale < 0.45;
    // Nomi degli oggetti secondari (el.minor): da due ingrandimenti in su, e dopo gli altri.
    const whole = !(Number.isFinite(textScale) && textScale < 0.6);
    // Con più nebulose una sola scala, quella della più grande: stanno tutte nello stesso posto.
    const bar = (elements || []).filter((el) => el.type === 'scalebar').sort((a, b) => (b.rank || 0) - (a.rank || 0))[0];
    const sorted = (elements || []).filter((el) => (el.type !== 'scalebar' || el === bar) && (!el.zoomOnly || zoomed) && !(placed.tidy && whole && el.minor && el.type === 'label'))
      .slice().sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9) || (a.minor ? 1 : 0) - (b.minor ? 1 : 0));
    return `<g data-layer="${esc(layerKey)}">${sorted.map((el) => element(el, layerKey, size, m, placed)).join('')}</g>`;
  }

  /** Definizioni comuni (punta delle frecce). */
  function defs() {
    return '<defs><marker id="il-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">' +
      '<path d="M0 0 L10 5 L0 10 Z" fill="#b8c6ff"/></marker></defs>';
  }

  /**
   * Contenuto interno dell'SVG per un insieme di livelli.
   * Ogni livello è un gruppo; quelli spenti hanno l'attributo display="none".
   *
   * @param {Object<string, Array>} layers livelli di una regione (hii.analyze)
   * @param {Object<string, boolean>} visibility livelli accesi
   * @param {{width: number, height: number}} size dimensioni della foto
   * @param {{textScale?: number, tidy?: boolean}} [opts] tidy: i nomi che si coprirebbero non
   *   si scrivono. Il report interattivo passa false: i nomi li sfoltisce la pagina, perché
   *   gli oggetti scelti cambiano lì.
   */
  function renderInner(layers, visibility, size, opts = {}) {
    const placed = [];
    placed.tidy = opts.tidy !== false;
    // Prima i livelli accesi: le scritte di uno spento non tolgono il posto alle altre.
    const groups = {};
    for (const d of [...LAYER_DEFS].sort((a, b) => (visibility[b.key] ? 1 : 0) - (visibility[a.key] ? 1 : 0))) {
      const g = layerGroup(d.key, layers[d.key], size, placed, opts.textScale);
      groups[d.key] = visibility[d.key] ? g : g.replace('<g data-layer=', '<g display="none" data-layer=');
    }
    return defs() + LAYER_DEFS.map((d) => groups[d.key]).join('');
  }

  /** Documento SVG completo (per l'esportazione come immagine). */
  function renderDocument(layers, visibility, size) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${size.height}" width="${size.width}" height="${size.height}">` +
      `<style>text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}</style>` +
      renderInner(layers, visibility, size) + '</svg>';
  }

  /** Visibilità iniziale dei livelli. */
  function defaultVisibility() {
    const v = {};
    for (const d of LAYER_DEFS) v[d.key] = d.defaultOn;
    return v;
  }

  /** Vero se il livello contiene almeno un elemento (altrimenti il pulsante si disattiva). */
  function hasContent(layers, key) {
    return Array.isArray(layers[key]) && layers[key].length > 0;
  }

  /**
   * Nome di un livello per gli oggetti mostrati: { label, short }. Nei globulari "Membri"
   * non sono stelle una per una, ma i cerchi che descrivono com'è fatto l'ammasso.
   */
  function layerName(d, results) {
    if (d.key === 'membri') {
      const used = (results || []).filter((r) => r.layers && (r.layers.membri || []).length);
      const gl = used.filter((r) => r.kind === 'ammasso-globulare').length;
      if (gl && gl === used.length) return { label: 'Struttura dell\'ammasso (nucleo e metà della luce)', short: 'Struttura' };
      if (gl) return { label: 'Membri degli ammassi e struttura dei globulari', short: 'Membri e struttura' };
    }
    return { label: d.label, short: d.short || d.label };
  }

  return { LAYER_DEFS, layerName, esc, renderInner, renderDocument, defaultVisibility, hasContent };
});
