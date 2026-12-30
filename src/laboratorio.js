/**
 * a.l. arcana lucis – src/laboratorio.js
 *
 * Nerd Lab, il laboratorio delle stelle: la foto e un grafico affiancati, con una tabella sotto. Ciò che si
 * sceglie in uno dei tre si accende negli altri: un gruppo di punti circondato nel grafico,
 * una zona della foto, una riga della tabella.
 *
 * Esperimenti: il moto nel cielo (chi fa parte dell'ammasso), il diagramma HR, le giganti e il
 * grafico libero. Le stelle arrivano da STELLE.lab (src/models/stelle.js): luminosità, colore,
 * distanza e moto sono del catalogo, dalla foto viene solo la posizione.
 *
 * Il gruppo dell'ammasso si cerca così (findGroup): tra le stelle con una parallasse compatibile con
 * quella dell'ammasso, il punto più fitto nel piano dei moti, se è molto più fitto dei dintorni.
 * Sono candidate, non membri sicuri. Negli ammassi lontani (FAR_PC) la parallasse di una singola stella
 * è troppo incerta: per le candidate vale la distanza dell'ammasso (atCluster).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALLaboratorio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LY = 3261.56;      // anni luce per una parallasse di 1 mas
  const SUN_MV = 4.83;
  const FEW = 15;          // con meno stelle i grafici sono solo indicativi
  const FAR_PC = 1500;     // oltre, l'errore sulla parallasse (con quello sistematico di Gaia, circa 0,03 mas) supera il 5%
  const MOST = 3000;       // stelle al massimo, le più luminose: di più non si distinguono
  const ROWS = 400;        // righe mostrate nella tabella (il file salvato le ha tutte)
  const GIANT = { bv: 0.75, mv: 3.3 }; // come nel diagramma delle stelle (src/models/stelle.js)

  // Sequenza principale: B−V, temperatura (K), magnitudine assoluta V. Pecaut & Mamajek 2013, ApJS 208, 9 (versione aggiornata in rete).
  const DWARFS = [[-0.323, 41400, -5.35], [-0.315, 35100, -4.5], [-0.301, 31400, -3.9], [-0.278, 26000, -3], [-0.215, 20600, -1.8], [-0.178, 17000, -1.2], [-0.156, 15700, -0.85],
    [-0.109, 12300, 0], [-0.07, 10700, 0.5], [0, 9700, 0.99], [0.07, 8800, 1.35], [0.16, 8100, 2.01], [0.21, 7760, 2.23], [0.295, 7220, 2.57], [0.37, 6820, 2.97], [0.44, 6550, 3.37],
    [0.53, 6180, 4.05], [0.595, 5930, 4.48], [0.65, 5770, 4.8], [0.68, 5660, 4.98], [0.73, 5480, 5.3], [0.816, 5270, 5.78], [0.884, 5100, 6.07], [1.09, 4600, 6.98], [1.15, 4440, 7.28],
    [1.34, 4100, 8.16], [1.42, 3850, 8.8], [1.505, 3560, 10.21], [1.65, 3210, 12.61], [1.83, 3060, 14.15]];
  // Colore del punto secondo B−V, accentuato; e limiti dei tipi spettrali (sequenza principale).
  const RAMP = [[-0.4, 90, 140, 255], [-0.15, 140, 178, 255], [0.12, 205, 220, 255], [0.38, 250, 250, 255], [0.63, 255, 240, 170], [0.79, 255, 214, 95], [1.1, 255, 160, 60], [1.45, 255, 105, 50], [2.1, 255, 55, 35]];
  const TYPES = [['O', -0.4], ['B', -0.3], ['A', 0], ['F', 0.29], ['G', 0.59], ['K', 0.81], ['M', 1.41], ['', 2.4]];

  // Misure scelte da chi usa il laboratorio; null = automatiche. Valgono anche per l'esempio della guida.
  const LIMITS = { split: [0.25, 0.75], height: [220, 1600], scale: [0.6, 1.5] };
  const sizes = { split: null, height: null, scale: null };
  try { const s = JSON.parse(localStorage.getItem('al.nerdLabMisure') || '{}'); for (const k of Object.keys(sizes)) if (Number.isFinite(s[k])) sizes[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], s[k])); } catch (_) { /* restano automatiche */ }
  const keepSizes = () => { try { localStorage.setItem('al.nerdLabMisure', JSON.stringify(sizes)); } catch (_) { /* facoltativo */ } };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const seek = (tab, x) => { let i = 0; while (i < tab.length - 2 && x > tab[i + 1][0]) i++; return i; };
  const read = (tab, x, j) => { const i = seek(tab, x); const [a, b] = [tab[i], tab[i + 1]]; return a[j] + ((b[j] - a[j]) * (x - a[0])) / (b[0] - a[0]); };
  const tempOf = (bv) => read(DWARFS, clamp(bv, -0.323, 1.83), 1);
  const tint = (bv) => { const x = clamp(bv, -0.4, 2.1); return `rgb(${[1, 2, 3].map((j) => Math.round(read(RAMP, x, j))).join(',')})`; };
  const nf = (v, d = 0) => v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
  const round2 = (v) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  /** "da circa 430 a 4700 anni luce"; una sola cifra se gli estremi coincidono. */
  const spanLy = (q) => { const [a, b] = [Math.min(...q), Math.max(...q)].map((v) => nf(round2(v))); return a === b ? `a circa ${a} anni luce` : `da circa ${a} a ${b} anni luce`; };
  const starsN = (n) => (n === 1 ? 'una stella' : `${nf(n)} stelle`);
  const sunLight = (L) => nf(L, L < 0.1 ? 3 : L < 10 ? 1 : 0);

  const AXES = {
    bv: { name: 'Colore (B−V)', short: 'Colore', of: (s) => s.bv, d: 1, from: 'azzurre', to: 'rosse' },
    t: { name: 'Temperatura (K)', short: 'Temperatura', of: (s) => s.t, d: 0, log: true, flip: true, from: 'calde', to: 'fredde' },
    mv: { name: 'Luminosità vera (magnitudine assoluta)', short: 'Luminosità vera', of: (s) => s.mv, d: 0, flip: true },
    v: { name: 'Luminosità apparente (magnitudine)', short: 'Luminosità apparente', of: (s) => s.v, d: 0, flip: true },
    ly: { name: 'Distanza (anni luce)', short: 'Distanza', of: (s) => s.ly, d: 0, log: true },
    pm: { name: 'Moto totale (mas/anno)', short: 'Moto totale', of: (s) => s.pm, d: 0, log: true },
    mx: { name: 'Moto verso est (mas/anno)', short: 'Moto verso est', of: (s) => s.mx, d: 0, flip: true },
    my: { name: 'Moto verso nord (mas/anno)', short: 'Moto verso nord', of: (s) => s.my, d: 0 }
  };

  /** Completa le stelle di STELLE.lab con le grandezze derivate. */
  function prepare(stars) {
    return stars.slice(0, MOST).map((s, i) => measure({ ...s, i, name: s.n || `Stella ${i + 1}`, color: tint(s.bv), t: Math.round(tempOf(s.bv) / 100) * 100, pm: s.mx === null ? null : Math.hypot(s.mx, s.my) }, s.p));
  }
  /** Distanza, luminosità e tipo per la parallasse p (null: non affidabile). */
  function measure(s, p) {
    const mv = p ? s.v + 5 * Math.log10(p) - 10 : null;
    return Object.assign(s, { ly: p ? LY / p : null, mv, L: p ? 10 ** (0.4 * (SUN_MV - mv)) : null, giant: mv !== null && s.bv > GIANT.bv && mv < GIANT.mv });
  }
  /** Le candidate di un ammasso lontano prendono la sua distanza. */
  function atCluster(stars, cl, g) {
    if (cl.pc < FAR_PC) return;
    for (const i of g.set) Object.assign(measure(stars[i], 1000 / cl.pc), { shared: true });
  }

  /**
   * Le candidate dell'ammasso, o null se nel moto non si vede un gruppo netto.
   * @param {Object} cl { pc, x, y, r } distanza e cerchio dell'ammasso nella foto
   * @returns {{ mx, my, R, set: Set<number>, fits: Function }|null}
   */
  function findGroup(stars, cl) {
    const p0 = 1000 / cl.pc; const R = Math.max(cl.pc > 4000 ? 1 : 1.5, 1050 / cl.pc); // circa 5 km/s: comprende anche le stelle doppie
    const fits = (s) => s.q !== null && Math.abs(s.q - p0) < 0.03 + 0.15 * p0 + 4 * s.e; // larga: le più brillanti (Hipparcos) hanno distanze meno precise
    const here = stars.filter((s) => s.pm !== null && fits(s) && Math.hypot(s.x - cl.x, s.y - cl.y) <= cl.r * 1.25);
    const near = (list, c, r) => list.filter((s) => Math.hypot(s.mx - c.mx, s.my - c.my) < r);
    let c = null; let top = 0;
    for (const s of here) { const n = near(here, s, R * 0.6).length; if (n > top) { top = n; c = { mx: s.mx, my: s.my }; } }
    if (!c) return null;
    for (let k = 0; k < 6; k++) { const q = near(here, c, R); if (!q.length) break; c = { mx: median(q.map((s) => s.mx)), my: median(q.map((s) => s.my)) }; }
    const n = near(here, c, R).length; const around = (near(here, c, 3 * R).length - n) / 8; // attese per caso nello stesso cerchio
    if (n < 8 || n - around < 4 * Math.sqrt(around + 1)) return null;
    return { ...c, R, fits, set: new Set(near(here, c, R).map((s) => s.i)) };
  }

  const inPoly = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };

  function ticks(a, b, log) {
    if (log) {
      const out = []; for (let e = Math.floor(Math.log10(a)); e <= Math.log10(b); e++) for (const m of [1, 2, 5]) { const t = m * 10 ** e; if (t > a && t < b) out.push(t); }
      if (out.length >= 3) return out;
    }
    const r = (b - a) / 6; const p = 10 ** Math.floor(Math.log10(r)); const step = [1, 2, 5, 10].map((m) => m * p).find((m) => m >= r); const out = [];
    for (let t = Math.ceil(a / step) * step; t <= b; t += step) out.push(Number(t.toFixed(6)));
    return out;
  }

  /* ------------------------------------------------------------------ */

  /**
   * @param {HTMLElement} box dove costruirlo
   * @param {Object} o { share: viste per PDF e immagini (shareViews in app.js), saveTable(nome, testo), back(),
   *   help(): pulsante "Tutorial"; backText; onChange(): dopo ogni scelta }
   */
  function create(box, o) {
    box.innerHTML = `<div class="lab"><div class="lab-top"><div><h1>Nerd Lab</h1><p class="lab-mut" data-lab="sub"></p></div><div class="lab-row"><span class="lab-zoom" role="group" aria-label="Grandezza di testi e pulsanti"><button type="button" class="btn" data-lab="smaller" aria-label="Rimpicciolisci testi e pulsanti" title="Rimpicciolisci testi e pulsanti">−</button><button type="button" class="btn" data-lab="larger" aria-label="Ingrandisci testi e pulsanti" title="Ingrandisci testi e pulsanti">+</button></span>${o.help ? '<button type="button" class="btn" data-lab="help">Tutorial</button>' : ''}<button type="button" class="btn" data-lab="back">${o.backText || 'Torna all\'analisi'}</button></div></div>
<div class="lab-row" role="group" aria-label="Esperimenti"><span class="lab-mut">Cosa vuoi scoprire?</span><button type="button" class="btn" data-mode="moto"></button><button type="button" class="btn" data-mode="hr">Che stelle sono? (diagramma HR)</button><button type="button" class="btn" data-mode="giganti">Quali sono giganti?</button><button type="button" class="btn" data-mode="libero">Grafico libero</button></div>
<div class="lab-guide" aria-live="polite"><p></p><div class="lab-row"></div></div>
<div class="lab-two"><section><div class="lab-head"><h2 data-lab="ptitle">La tua foto</h2><button type="button" class="btn" data-lab="dim">Attenua le altre stelle</button></div><div class="lab-box"><canvas data-lab="photo" role="img" aria-label="La foto con le stelle del catalogo"></canvas></div><p class="lab-mut">Clicca una stella, oppure trascina per circondare una zona. Con Ctrl aggiungi alla scelta.</p></section><div class="lab-grip" data-grip="split" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Spazio tra foto e grafico" title="Trascina per allargare la foto o il grafico. Doppio clic: misura automatica"></div>
<section><div class="lab-head"><h2 data-lab="title"></h2><div class="lab-row" data-lab="opts"></div></div><div class="lab-box"><canvas data-lab="plot" role="img" aria-label="Grafico delle stelle"></canvas></div><p class="lab-mut" data-lab="note"></p></section><div class="lab-grip" data-grip="height" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="Altezza di foto e grafico" title="Trascina per cambiare l'altezza. Doppio clic: misura automatica"></div></div>
<div class="lab-bar"><span data-lab="count" aria-live="polite"></span><div class="lab-row"><button type="button" class="btn" data-lab="clear">Togli la scelta</button><button type="button" class="btn" data-lab="csv">Salva la tabella</button><button type="button" class="btn" data-lab="img" aria-expanded="false">Salva come immagine</button><button type="button" class="btn primary" data-lab="pdf"></button></div><div class="lab-row lab-sizes" data-lab="sizes" hidden><span class="lab-mut">Formato</span>${o.share.formats.map(([f, t]) => `<button type="button" class="btn" data-size="${f}">${t}</button>`).join('')}</div></div>
<div class="lab-table"><table><thead><tr></tr></thead><tbody></tbody></table></div><p class="lab-mut" data-lab="more"></p>
<p class="lab-mut">Luminosità, colori, distanze e moti vengono da Gaia DR3 (per le stelle più brillanti da Hipparcos), non dalla foto: dalla foto viene la posizione di ogni stella. La temperatura è ricavata dal colore (Pecaut &amp; Mamajek 2013), quindi è indicativa. La polvere tra noi e una stella la fa sembrare più rossa e più debole: qui non è corretta.</p>
<div class="lab-tip" hidden></div></div>`;
    const $ = (k) => box.querySelector(`[data-lab="${k}"]`); const tip = box.querySelector('.lab-tip');
    const photo = $('photo'); const plot = $('plot');
    let D = []; let data = null; let image = null; let scaled = null; let group = null; let cluster = null; let groups = [];
    let sel = new Set(); let hot = -1; let dim = true; let mode = 'moto'; let ax = { x: 'mx', y: 'my' }; let wide = false; let sort = ['v', 1]; let lasso = null; let queued = false;

    /* ---- Intervalli del grafico ---- */

    const known = (k) => D.map(AXES[k].of).filter((v) => v !== null && Number.isFinite(v));
    const isHr = () => ax.y === 'mv' && (ax.x === 'bv' || ax.x === 't');

    /** Piano dei moti: stessa scala in orizzontale e in verticale, sempre con lo zero dentro. */
    function motionWindow(w, h) {
      const xs = known('mx').concat(0); const ys = known('my').concat(0); let c; let half;
      if (group && !wide) { c = [group.mx, group.my]; half = Math.max(6 * group.R, Math.hypot(...c) * 1.15); }
      else {
        const cut = (a, q) => a.slice().sort((x, y) => x - y)[Math.round(q * (a.length - 1))]; const [lo, hi] = wide || D.length < 20 ? [0, 1] : [0.04, 0.96];
        const [x0, x1, y0, y1] = [Math.min(0, cut(xs, lo)), Math.max(0, cut(xs, hi)), Math.min(0, cut(ys, lo)), Math.max(0, cut(ys, hi))];
        c = [(x0 + x1) / 2, (y0 + y1) / 2]; half = Math.max(x1 - x0, y1 - y0, 4) * 0.56;
      }
      const k = Math.min(w, h); return { mx: [c[0] - (half * w) / k, c[0] + (half * w) / k], my: [c[1] - (half * h) / k, c[1] + (half * h) / k] };
    }

    function rangeOf(k) {
      const v = known(k); if (!v.length) return [0.1, 1]; const [a, b] = [Math.min(...v), Math.max(...v)];
      if (isHr()) {
        if (k === 'mv') return [Math.min(-3.2, a - 0.6), Math.max(8.2, b + 0.6)];
        if (k === 'bv') return [Math.min(-0.25, a - 0.08), Math.max(1.85, b + 0.08)];
        return [Math.min(3000, a * 0.95), Math.max(17000, b * 1.08)];
      }
      if (AXES[k].log) return [Math.max(a, 0.05) * 0.85, b * 1.2];
      const m = (b - a) * 0.07 || 1; return [a - m, b + m];
    }

    /* ---- Disegno: le stesse funzioni servono sullo schermo e nelle viste esportate ---- */

    /** place: ricorda dove cade ogni stella (solo sullo schermo). */
    function paintPhoto(c, w, h, place) {
      const [W, H] = [data.width, data.height]; const on = sel.size > 0; const crowd = clamp(Math.sqrt(400 / Math.max(1, D.length)), 0.5, 1);
      const pic = place ? scaled : image; const at = (s) => [(s.x / W) * w, (s.y / H) * h, Math.max(4.5, 13 - s.v * 0.75) * clamp(w / 800, 0.6, 1.4) * crowd];
      c.drawImage(pic, 0, 0, w, h);
      if (on && dim) {
        c.fillStyle = 'rgba(4,6,12,.72)'; c.fillRect(0, 0, w, h);
        for (const i of sel) { const [x, y, r] = at(D[i]); c.save(); c.beginPath(); c.arc(x, y, r * 1.7, 0, 7); c.clip(); c.drawImage(pic, 0, 0, w, h); c.restore(); }
      }
      for (const s of D) {
        const [x, y, r] = at(s); if (place) Object.assign(s, { px: x, py: y }); const chosen = sel.has(s.i); if (!chosen && on && dim) continue;
        c.beginPath(); c.arc(x, y, r, 0, 7); c.strokeStyle = chosen ? '#ffd166' : 'rgba(200,215,240,.55)'; c.lineWidth = chosen ? 1.8 : 1; c.stroke();
      }
      if (place && hot >= 0) { const [x, y, r] = at(D[hot]); c.beginPath(); c.arc(x, y, r + 5, 0, 7); c.strokeStyle = '#7cc4ff'; c.lineWidth = 2.5; c.stroke(); }
    }

    function paintPlot(c, w, h, size, place) {
      const hr = isHr(); const moving = mode === 'moto'; const m = { l: size * 4.6, r: size * 1.1, t: hr ? size * 2.4 : size * 1.1, b: size * 4.1 };
      const win = moving ? motionWindow(w - m.l - m.r, h - m.t - m.b) : null;
      const scale = (k, p, q) => {
        const A = AXES[k]; const [a, b] = win ? win[k] : rangeOf(k); const g = A.log ? Math.log10 : (x) => x;
        return Object.assign((x) => { let u = (g(x) - g(a)) / (g(b) - g(a)); if (A.flip) u = 1 - u; return p + u * (q - p); }, { a, b });
      };
      const X = scale(ax.x, m.l, w - m.r); const Y = scale(ax.y, h - m.b, m.t); const [Ax, Ay] = [AXES[ax.x], AXES[ax.y]];
      const text = (t, x, y, color, align = 'center') => { c.fillStyle = color; c.textAlign = align; c.fillText(t, x, y); };
      const line = (...p) => { c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.stroke(); };
      c.fillStyle = '#0a0e18'; c.fillRect(0, 0, w, h); c.font = `${size}px ${FONT}`; c.lineWidth = 1; c.textBaseline = 'alphabetic';
      const dec = (list, d) => (list.length > 1 && Math.abs(list[1] - list[0]) < 1 ? Math.max(d, 1) : list.some((t) => !Number.isInteger(t)) ? 1 : d);
      const tx = ticks(X.a, X.b, Ax.log); const ty = ticks(Y.a, Y.b, Ay.log); let lastX = -1e9;
      for (const t of tx.slice().sort((a, b) => X(a) - X(b))) { const x = X(t); c.strokeStyle = '#161d2d'; line([x, m.t], [x, h - m.b]); const s = nf(t, dec(tx, Ax.d)); const half = c.measureText(s).width / 2; if (x - half > lastX + 4 && x + half < w) { text(s, x, h - m.b + size * 1.4, '#9aa4b8'); lastX = x + half; } }
      for (const t of ty) { const y = Y(t); c.strokeStyle = '#161d2d'; line([m.l, y], [w - m.r, y]); text(nf(t, dec(ty, Ay.d)), m.l - 7, y + size * 0.35, '#9aa4b8', 'right'); }
      const full = `${Ax.from ? `← ${Ax.from}   ` : ''}${Ax.name}${Ax.to ? `   ${Ax.to} →` : ''}`; text(c.measureText(full).width < w - m.l ? full : Ax.name, (m.l + w - m.r) / 2, h - size * 0.9, '#c7cede');
      c.save(); c.translate(size * 1.15, (m.t + h - m.b) / 2); c.rotate(-Math.PI / 2); text(Ay.name, 0, 0, '#c7cede'); c.restore();
      if (hr) {
        const xo = (bv) => X(ax.x === 'bv' ? bv : tempOf(bv)); c.save(); c.beginPath(); c.rect(m.l, m.t, w - m.l - m.r, h - m.t - m.b); c.clip();
        c.lineCap = c.lineJoin = 'round'; c.strokeStyle = 'rgba(124,196,255,.13)'; c.lineWidth = size * 2.6; line(...DWARFS.map((q) => [xo(q[0]), Y(q[2])])); c.strokeStyle = 'rgba(124,196,255,.6)'; c.lineWidth = 1.5; line(...DWARFS.map((q) => [xo(q[0]), Y(q[2])]));
        c.restore(); text('sequenza principale', Math.min(xo(0.84) + size * 1.4, w - m.r - c.measureText('sequenza principale').width), Y(5.2), '#7cc4ff', 'left');
        TYPES.slice(0, 7).forEach(([k, from], i) => {
          const [a, b] = [xo(from), xo(TYPES[i + 1][1])].map((v) => clamp(v, m.l, w - m.r)); if (b - a < size * 0.8) return; const mid = tint((from + Math.min(1.8, TYPES[i + 1][1])) / 2);
          c.fillStyle = mid; c.fillRect(a + 1, m.t - 7, b - a - 2, 4); text(k, (a + b) / 2, m.t - 11, mid);
        });
      }
      if (moving) { const [x, y] = [X(0), Y(0)]; c.strokeStyle = '#c7cede'; c.lineWidth = 1.5; line([x - 7, y], [x + 7, y]); line([x, y - 7], [x, y + 7]); }
      let out = 0; let none = 0; const on = sel.size > 0; const small = D.length > 1500 ? 2 : D.length > 500 ? 2.6 : 4;
      for (const s of D.filter((q) => !sel.has(q.i)).concat(D.filter((q) => sel.has(q.i)))) {
        const [a, b] = [Ax.of(s), Ay.of(s)]; if (place) s.gx = s.gy = null; if (a === null || b === null) { none++; continue; } if (a < X.a || a > X.b || b < Y.a || b > Y.b) { out++; continue; }
        const [x, y] = [X(a), Y(b)]; if (place) Object.assign(s, { gx: x, gy: y }); const chosen = sel.has(s.i);
        c.globalAlpha = on && !chosen ? 0.32 : 1; c.beginPath(); c.arc(x, y, chosen ? small + 1 : small, 0, 7); c.fillStyle = s.color; c.fill(); if (chosen) { c.strokeStyle = '#ffd166'; c.lineWidth = 1.6; c.stroke(); } c.globalAlpha = 1;
      }
      if (hr) { const at = [clamp(X(ax.x === 'bv' ? 1.6 : 3500), m.l, w - m.r - size * 2.5), Y(1.9)]; c.strokeStyle = '#0a0e18'; c.lineWidth = 4; c.textAlign = 'center'; c.strokeText('giganti', ...at); text('giganti', ...at, '#ffb37a'); }
      if (moving) { // sopra i punti, con un bordo scuro: lì attorno le stelle sono fitte
        const right = X(0) + size * 6 < w - m.r; const at = [X(0) + (right ? 11 : -11), Y(0) - 9]; c.strokeStyle = '#0a0e18'; c.lineWidth = 4; c.textAlign = right ? 'left' : 'right'; c.strokeText('0 = ferma', ...at); text('0 = ferma', ...at, '#c7cede', c.textAlign);
      }
      if (hr) { const [x, y] = [X(ax.x === 'bv' ? 0.65 : 5770), Y(SUN_MV)]; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 6, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); text('Sole', x - 11, y + size * 0.9, '#fff', 'right'); }
      if (place && hot >= 0 && D[hot].gx !== null) { c.beginPath(); c.arc(D[hot].gx, D[hot].gy, 10, 0, 7); c.strokeStyle = '#7cc4ff'; c.lineWidth = 2.5; c.stroke(); }
      return { out, none };
    }

    /* ---- Schermo ---- */

    let FONT = 'system-ui, sans-serif';
    const unit = () => parseFloat(getComputedStyle(box.querySelector('.lab')).fontSize) || 13;

    function fit(cv, w, h) {
      const k = window.devicePixelRatio || 1; Object.assign(cv.style, { width: `${w}px`, height: `${h}px` });
      const [pw, ph] = [Math.round(w * k), Math.round(h * k)]; if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
      const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); return c;
    }

    function paintLasso(c, cv) {
      if (!lasso || lasso.cv !== cv || lasso.p.length < 2) return;
      c.beginPath(); lasso.p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.closePath(); c.fillStyle = 'rgba(255,209,102,.12)'; c.fill(); c.strokeStyle = '#ffd166'; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.stroke(); c.setLineDash([]);
    }

    /** Applica le misure: foto e grafico stanno in due riquadri sempre alti uguali. */
    function arrange(ratio) {
      const lab = box.querySelector('.lab'); const [pb, gb] = box.querySelectorAll('.lab-box');
      const scale = sizes.scale || (window.innerHeight < 620 ? 0.75 : window.innerHeight < 740 ? 0.85 : 1);
      lab.style.setProperty('--lab-k', String(scale)); lab.style.setProperty('--lab-split', `${((sizes.split || 0.52) * 100).toFixed(2)}%`);
      $('smaller').disabled = scale <= LIMITS.scale[0] + 0.01; $('larger').disabled = scale >= LIMITS.scale[1] - 0.01;
      const [room, pw] = [pb.clientWidth, gb.clientWidth]; const free = Math.max(300, window.innerHeight - 60 - 26.8 * unit()); // 26,8 righe di testo e pulsanti attorno
      const H = Math.round(sizes.height || Math.min(free, Math.max(room * ratio, pw * 0.8, 300)));
      pb.style.height = gb.style.height = `${H}px`; return { room, pw, H, scale };
    }

    function draw() {
      if (!image || !box.clientWidth || box.closest('[hidden]')) return;
      const ratio = data.height / data.width; const { room, pw, H } = arrange(ratio);
      const h = Math.round(Math.min(room * ratio, H)); const w = Math.round(h / ratio); const k = window.devicePixelRatio || 1;
      const [sw, sh] = [Math.round(w * k), Math.round(h * k)];
      if (!scaled || scaled.width !== sw || scaled.height !== sh) { scaled = document.createElement('canvas'); scaled.width = sw; scaled.height = sh; const x = scaled.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(image, 0, 0, sw, sh); }
      const a = fit(photo, w, h); paintPhoto(a, w, h, true); paintLasso(a, photo);
      const b = fit(plot, pw, H); const { out, none } = paintPlot(b, pw, H, unit(), true); paintLasso(b, plot);
      const notes = [];
      if (out) notes.push(`${out === 1 ? 'Una stella è' : `${nf(out)} stelle sono`} fuori da questa vista.`);
      if (none) notes.push(`${none === 1 ? 'Una stella manca' : `${nf(none)} stelle mancano`}: ${mode === 'moto' ? 'il moto non è misurato' : 'per questo grafico non hanno una misura abbastanza precisa'}.`);
      const far = D.filter((s) => s.shared).length; if (far && mode !== 'moto') notes.push(`Per le ${far} candidate di ${cluster.name} vale la distanza dell'ammasso: così lontano, la misura di una sola stella è troppo incerta.`);
      if (mode === 'moto') notes.push('mas/anno: millesimi di secondo d\'arco all\'anno.');
      else if (isHr() && D.length) notes.push(`Il catalogo qui arriva alla magnitudine ${nf(Math.max(...D.map((s) => s.v)), 1)}: le stelle più deboli, come le nane rosse, sono le più numerose ma non compaiono.`);
      $('note').textContent = notes.join(' ');
    }
    const redraw = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };

    /* ---- Testi ---- */

    const chosen = () => [...sel].map((i) => D[i]);
    const isGroup = () => { if (!group) return false; const hit = [...sel].filter((i) => group.set.has(i)).length; return hit >= group.set.size * 0.6 && sel.size <= group.set.size * 1.6; };
    /** Stelle alla distanza dell'ammasso ma con un altro moto: le più istruttive. */
    const decoys = () => (group && cluster.pc < FAR_PC ? D.filter((s) => s.p && s.pm !== null && s.e / s.p < 0.03 && !group.set.has(s.i) && Math.abs(LY / s.p / (cluster.pc * 3.26156) - 1) < 0.05 && Math.hypot(s.mx - group.mx, s.my - group.my) > 3 * group.R && Math.hypot(s.x - cluster.x, s.y - cluster.y) < cluster.r) : []);

    /** Il testo dell'esperimento e i pulsanti che lo portano avanti: { html, buttons: [[scritta, azione]] }. */
    function story() {
      const S = chosen(); const few = D.length < FEW ? ` <b>In questa foto ci sono solo ${starsN(D.length)} del catalogo</b>, quindi il grafico è indicativo.` : '';
      if (mode === 'moto') {
        if (!known('mx').length) return { html: 'Per queste stelle il catalogo non ha il moto.', buttons: [] };
        if (isGroup()) {
          const off = S.filter((s) => s.p && !group.fits(s)); const rest = D.filter((s) => !sel.has(s.i) && s.p); const d = cluster.pc * 3.26156; const far = cluster.pc >= FAR_PC;
          const lo = rest.filter((s) => s.ly < d * (far ? 0.5 : 0.9)).length; const hi = far ? 0 : rest.filter((s) => s.ly > d * 1.1).length;
          const side = (n, what) => `${n === 1 ? 'una è' : `${n} sono`} ${far ? 'molto ' : ''}più ${what}`; const bait = decoys().filter((s) => !sel.has(s.i)); const buttons = [['Vedile nel diagramma HR', () => setMode('hr')]];
          let html = `<b>${S.length} stelle si muovono insieme:</b> sono le candidate di ${esc(cluster.name)}, a circa ${nf(round2(d))} anni luce.`;
          if (off.length) { html += ` ${off.length === 1 ? 'Una però ha' : `${off.length} però hanno`} una distanza diversa: probabilmente ${off.length === 1 ? 'è estranea' : 'sono estranee'}.`; buttons.unshift([off.length === 1 ? 'Togli quella estranea' : 'Togli le estranee', () => pick((s) => sel.has(s.i) && !off.includes(s))]); }
          if (lo || hi) html += ` Delle altre, ${[lo && side(lo, lo === 1 ? 'vicina a noi' : 'vicine a noi'), hi && side(hi, hi === 1 ? 'lontana' : 'lontane')].filter(Boolean).join(' e ')}.`;
          if (bait.length) { html += bait.length === 1 ? ` Una inganna: è a ${nf(bait[0].ly)} anni luce, quasi come l'ammasso, ma si muove in un'altra direzione.` : ` ${bait.length} ingannano: sono quasi alla stessa distanza dell'ammasso, ma si muovono in un'altra direzione.`; buttons.push([bait.length === 1 ? 'Mostra quella che inganna' : 'Mostra quelle che ingannano', () => pick((s) => bait.includes(s))]); }
          return { html, buttons };
        }
        if (S.length > 1 && S.length < 40 && S.every((s) => decoys().includes(s))) return { html: `Queste ${S.length} stelle sono quasi alla stessa distanza di ${esc(cluster.name)}, e nella foto stanno tra le sue stelle. Ma nel grafico sono lontane dal gruppo: <b>si muovono in un'altra direzione</b>, quindi con ogni probabilità non ne fanno parte.`, buttons: [['Torna al gruppo', () => pick((s) => group.set.has(s.i))]] };
        if (S.length === 1 && decoys().includes(S[0])) return { html: `Questa ${S[0].giant ? 'gigante' : 'stella'} è a <b>${nf(S[0].ly)} anni luce</b>, quasi come ${esc(cluster.name)}, e nella foto sta tra le sue stelle. Ma nel grafico è lontana dal gruppo: <b>si muove in un'altra direzione</b>, quindi con ogni probabilità non ne fa parte.`, buttons: [['Torna al gruppo', () => pick((s) => group.set.has(s.i))]] };
        if (group) return { html: `Le stelle di un ammasso sono nate insieme e <b>si spostano insieme nel cielo</b>. Ogni punto è una stella: più è lontano dalla crocetta 0, più la stella si sposta. Cerca il gruppetto fitto e circondalo.${few}`, buttons: [['Circondalo per me', () => pick((s) => group.set.has(s.i))]] };
        const fast = D.filter((s) => s.pm !== null).sort((a, b) => b.pm - a.pm).slice(0, 10); const ly = (list) => { const q = list.filter((s) => s.ly).map((s) => s.ly); return q.length > 2 ? round2(median(q)) : null; };
        if (S.length === fast.length && known('pm').length >= 25 && fast.every((s) => sel.has(s.i)) && ly(S) && ly(D)) return { html: `Le ${S.length} stelle che si spostano di più sono a una distanza tipica di <b>${nf(ly(S))} anni luce</b>; per tutte le stelle della foto è di ${nf(ly(D))}. ${ly(S) < ly(D) * 0.7 ? 'È come dal finestrino di un treno: le cose vicine corrono, quelle lontane sembrano quasi ferme.' : 'Qui le più veloci non sono molto più vicine delle altre: si muovono davvero più in fretta.'}`, buttons: [] };
        const why = cluster ? ` Di solito le stelle di un ammasso formano un gruppetto fitto. Qui per ${esc(cluster.name)} non si distingue: ${cluster.pc > 1500 ? 'è così lontano che le sue stelle sono quasi tutte troppo deboli per il catalogo, o si spostano come quelle di fondo' : 'nel catalogo ce ne sono troppo poche, o si spostano come quelle di fondo'}.` : '';
        return { html: `Le stelle non sono ferme: ogni anno si spostano di pochissimo. Ogni punto è una stella, e <b>più è lontano dalla crocetta 0, più si sposta</b>.${why}${few}`, buttons: known('pm').length >= 25 ? [[`Accendi le ${fast.length} più veloci`, () => pick((s) => fast.includes(s))]] : [] };
      }
      const buttons = [];
      if (mode === 'giganti') {
        const all = D.filter((s) => s.giant); if (!all.length) return { html: `Le giganti sono <b>fredde ma molto luminose</b>, quindi starebbero in alto a destra. In questa foto non ce n'è nessuna tra le stelle con una distanza precisa.${few}`, buttons };
        const q = all.map((s) => s.ly); if (!(sel.size === all.length && all.every((s) => sel.has(s.i)))) buttons.push(['Mostra le giganti', () => pick((s) => s.giant)]);
        return { html: `Le giganti sono <b>fredde ma molto luminose</b>, quindi stanno in alto a destra. Qui ${all.length === 1 ? `ce n'è una, a circa ${nf(round2(all[0].ly))} anni luce` : `sono ${all.length}, ${spanLy(q)}`}. Attenzione: molta polvere può far sembrare gigante una stella calda.${few}`, buttons };
      }
      if (mode === 'hr') {
        if (isGroup()) {
          const M = S.filter((s) => s.mv !== null); const g = M.filter((s) => s.giant).length;
          if (g > M.length * 0.8) return { html: `Di ${esc(cluster.name)} qui vediamo <b>${g === M.length ? 'solo le giganti' : 'quasi solo le giganti'}</b>, le sue stelle più luminose. Quelle come il Sole ci sono, e sono molte di più, ma a circa ${nf(round2(cluster.pc * 3.26156))} anni luce sono troppo deboli per il catalogo. La fila che formano è il <b>ramo delle giganti</b>: salendo verso destra le stelle si gonfiano, si raffreddano in superficie e diventano più luminose.`, buttons: [['Torna al moto', () => setMode('moto')]] }; const dev = M.filter((s) => s.bv < 1).map((s) => s.mv - read(DWARFS, clamp(s.bv, -0.32, 1.83), 2)); const mid = dev.length ? median(dev) : 0; const tidy = dev.length > 5 && median(dev.map((x) => Math.abs(x - mid))) < 0.7;
          let html = tidy && Math.abs(mid) < 0.8 ? `Le candidate di ${esc(cluster.name)} <b>seguono la linea in modo ordinato</b>, perché sono nate insieme e sono alla stessa distanza.` : `Le candidate di ${esc(cluster.name)} <b>non cadono sulla linea</b>.${cluster.ebv >= 0.1 ? ' La polvere che le vela le fa sembrare più rosse e più deboli, quindi le sposta.' : ''}`;
          html += g ? ` ${g === 1 ? 'Una è già diventata' : `${g} sono già diventate`} ${g === 1 ? 'gigante' : 'giganti'}: le stelle più massicce invecchiano prima.` : cluster.age && cluster.age < 5e8 ? ' Tra loro non c\'è nessuna gigante rossa: è normale in un ammasso giovane.' : '';
          return { html, buttons: [['Torna al moto', () => setMode('moto')]] };
        }
        if (group) buttons.push([`Accendi le candidate di ${cluster.name}`, () => pick((s) => group.set.has(s.i))]);
        return { html: `In verticale c'è la luminosità vera, in orizzontale il colore, cioè la temperatura. La linea è la <b>sequenza principale</b>, dove stanno le stelle adulte come il Sole. Circonda un gruppo per vedere quali sono nella foto.${few}`, buttons };
      }
      return { html: `Scegli che cosa mettere sui due assi e circonda le stelle che ti interessano.${few}`, buttons };
    }

    const TITLES = () => ({ moto: 'Come si spostano nel cielo', hr: 'Diagramma HR', giganti: 'Diagramma HR', libero: `${AXES[ax.y].short} e ${AXES[ax.x].short.toLowerCase()}` });

    function texts() {
      const { html, buttons } = story(); const g = box.querySelector('.lab-guide'); g.querySelector('p').innerHTML = html; const row = g.querySelector('.lab-row'); row.textContent = ''; row.hidden = !buttons.length;
      for (const [t, f] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = t; b.addEventListener('click', f); row.append(b); }
      for (const b of box.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      box.querySelector('[data-mode="moto"]').textContent = cluster ? 'Quali fanno parte dell\'ammasso?' : 'Quali si spostano di più?';
      $('title').textContent = TITLES()[mode]; $('dim').setAttribute('aria-pressed', String(dim));
      $('count').innerHTML = sel.size ? `<strong>${sel.size === 1 ? 'Una stella scelta' : `${nf(sel.size)} stelle scelte`}</strong> su ${nf(D.length)}` : `${D.length === 1 ? 'Una stella' : `${nf(D.length)} stelle`}, nessuna scelta`;
      $('clear').disabled = !sel.size; const has = o.share.has(key()); const p = $('pdf'); p.textContent = has ? '✓ Nel report PDF' : '+ Aggiungi al report PDF'; p.setAttribute('aria-pressed', String(has)); p.title = has ? 'Clicca per toglierla dal report' : 'Aggiunge foto e grafico, come li vedi adesso, in fondo al PDF';
      if (o.onChange) o.onChange();
    }

    function options() {
      const row = $('opts'); row.textContent = '';
      const button = (t, on, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = t; b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', () => { f(); options(); all(); }); row.append(b); };
      if (mode === 'moto' && groups.length > 1) { // più ammassi nella stessa foto
        const l = document.createElement('label'); l.textContent = 'Ammasso '; const s = document.createElement('select'); groups.forEach(([c], i) => s.add(new Option(c.name, i, false, c === cluster)));
        s.addEventListener('change', () => { [cluster, group] = groups[Number(s.value)]; sel.clear(); all(); }); l.append(s); row.append(l);
      }
      if (mode === 'moto') { button(group ? 'Zoom sul gruppo' : 'Da vicino', !wide, () => { wide = false; }); button('Tutte', wide, () => { wide = true; }); }
      else if (mode === 'libero') for (const k of ['y', 'x']) {
        const l = document.createElement('label'); l.textContent = k === 'y' ? 'In verticale ' : 'In orizzontale '; const s = document.createElement('select'); for (const a of Object.keys(AXES)) s.add(new Option(AXES[a].short, a, false, ax[k] === a));
        s.addEventListener('change', () => { ax = { ...ax, [k]: s.value }; all(); }); l.append(s); row.append(l);
      } else { button('Colore', ax.x === 'bv', () => { ax.x = 'bv'; }); button('Temperatura', ax.x === 't', () => { ax.x = 't'; }); }
    }

    const COLS = [['i', 'Stella', (s) => esc(s.name)], ['v', 'Luminosità apparente (mag)', (s) => nf(s.v, 2)], ['bv', 'Colore B−V', (s) => nf(s.bv, 2)], ['t', 'Temperatura (K, circa)', (s) => nf(s.t)], ['ly', 'Distanza (anni luce)', (s) => (s.ly ? (s.shared ? `≈ ${nf(round2(s.ly))}` : nf(s.ly)) : '—')], ['L', 'Luminosità vera (Sole = 1)', (s) => (s.L ? sunLight(s.L) : '—')], ['pm', 'Moto (mas/anno)', (s) => (s.pm === null ? '—' : nf(s.pm, 1))]];
    const listed = () => { const [k, d] = sort; return (sel.size ? chosen() : D.slice()).sort((a, b) => (a[k] === null ? 1 : b[k] === null ? -1 : (a[k] - b[k]) * d)); };

    function table() {
      box.querySelector('thead tr').innerHTML = COLS.map(([k, t]) => `<th aria-sort="${sort[0] === k ? (sort[1] > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${k}">${t}${sort[0] === k ? (sort[1] > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
      const list = listed(); box.querySelector('tbody').innerHTML = list.slice(0, ROWS).map((s) => `<tr data-i="${s.i}">${COLS.map(([, , f], j) => (j ? `<td>${f(s)}</td>` : `<td><button type="button"><svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${s.color}"/></svg>${f(s)}</button></td>`)).join('')}</tr>`).join('');
      $('more').textContent = list.length > ROWS ? `Qui ci sono le prime ${ROWS} righe. "Salva la tabella" le mette tutte nel file.` : '';
    }

    const all = () => { draw(); table(); texts(); };

    /* ---- Azioni ---- */

    function setMode(m) {
      mode = m; ax = m === 'moto' ? { x: 'mx', y: 'my' } : m === 'libero' ? { x: 'ly', y: 'bv' } : { x: 'bv', y: 'mv' };
      if (m === 'giganti') sel = new Set(D.filter((s) => s.giant).map((s) => s.i));
      options(); all();
    }
    function pick(f, add = false) { const now = D.filter(f).map((s) => s.i); sel = new Set(add ? [...sel, ...now] : now); all(); }

    function over(i, e) {
      if (i !== hot) { hot = i; redraw(); const was = box.querySelector('tr.hot'); if (was) was.classList.remove('hot'); const r = box.querySelector(`tr[data-i="${i}"]`); if (r) r.classList.add('hot'); }
      if (i < 0 || !e) { tip.hidden = true; return; }
      const s = D[i]; tip.innerHTML = `<b>${esc(s.name)}</b><br>${s.ly ? `${s.shared ? `circa ${nf(round2(s.ly))}` : nf(s.ly)} anni luce${s.shared ? ` (${esc(cluster.name)})` : ''}<br>${sunLight(s.L)} volte la luce del Sole<br>` : 'distanza non abbastanza precisa<br>'}circa ${nf(s.t)} K${s.pm === null ? '' : `<br>si sposta di ${nf(s.pm, 1)} mas/anno`}`;
      tip.hidden = false; Object.assign(tip.style, { left: `${Math.min(e.clientX + 16, window.innerWidth - tip.offsetWidth - 8)}px`, top: `${Math.min(e.clientY + 16, window.innerHeight - tip.offsetHeight - 8)}px` });
    }

    function wire(cv, a, b) {
      const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const hit = (q) => { let m = 16; let k = -1; for (const s of D) { if (s[a] === null || s[a] === undefined) continue; const d = Math.hypot(s[a] - q[0], s[b] - q[1]); if (d < m) { m = d; k = s.i; } } return k; };
      cv.addEventListener('pointerdown', (e) => { if (e.button) return; lasso = { cv, p: [at(e)] }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (lasso && lasso.cv === cv) { lasso.p.push(at(e)); tip.hidden = true; redraw(); } else over(hit(at(e)), e); });
      cv.addEventListener('pointerup', (e) => {
        const L = lasso; lasso = null; if (!L) return; const add = e.ctrlKey || e.metaKey || e.shiftKey;
        if (Math.max(...L.p.map((q) => Math.hypot(q[0] - L.p[0][0], q[1] - L.p[0][1]))) >= 6) { pick((s) => s[a] !== null && s[a] !== undefined && inPoly(L.p, s[a], s[b]), add); return; }
        const i = hit(L.p[0]);
        if (i < 0) { if (!add) sel.clear(); } else if (sel.has(i) && (add || sel.size === 1)) sel.delete(i); else sel = new Set(add ? [...sel, i] : [i]);
        all(); over(i, e);
      });
      cv.addEventListener('pointercancel', () => { lasso = null; redraw(); });
      cv.addEventListener('pointerleave', () => { if (!lasso) over(-1); });
    }
    wire(photo, 'px', 'py'); wire(plot, 'gx', 'gy');

    /* ---- Uscita: PDF, immagine, tabella ---- */

    const key = () => { let h = 7; for (const i of [...sel].sort((a, b) => a - b)) h = (h * 31 + i + 1) % 1000000007; return ['lab', mode, ax.x, ax.y, wide, dim, sel.size, h].join('|'); };

    function shot() {
      const saved = { mode, ax: { ...ax }, sel: new Set(sel), wide, dim }; const name = box.querySelector(`[data-mode="${mode}"]`).textContent; const text = printable(plain(story().html));
      const S = sel.size ? chosen() : D; const q = S.filter((s) => s.ly).map((s) => s.ly); const list = [['Stelle', sel.size ? `${nf(sel.size)} scelte su ${nf(D.length)}` : nf(D.length)]];
      if (q.length > 1) list.push(['Distanze', `${spanLy(q)}, metà entro ${nf(round2(median(q)))}`]);
      const names = S.filter((s) => s.n).map((s) => s.n); if (names.length) list.push(['Con un nome', names.slice(0, 12).join(', ')]);
      return { key: key(), kind: 'lab', edge: true, topic: 'Nerd Lab', title: mode === 'libero' ? TITLES().libero : name, line: text.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/)[0], text: [text], list,
        read: `${mode === 'moto' ? 'Nel grafico ogni punto è una stella; la distanza dalla crocetta dice quanto si sposta ogni anno. ' : isHr() ? 'In alto le stelle più luminose, a sinistra le più calde. ' : ''}${sel.size ? 'Nella foto sono accese le stelle scelte. ' : ''}Dati: Gaia DR3 e Hipparcos; la foto dà solo le posizioni.`,
        // La vista può essere disegnata più tardi: si rimette tutto com'era in quel momento.
        take: (W, tall, res, font) => { const now = { mode, ax, sel, wide, dim }; ({ mode, ax, sel, wide, dim } = saved); try { return compose(W, tall, res, font); } finally { ({ mode, ax, sel, wide, dim } = now); } } };
    }
    /** Fuori dall'app non si clicca: via gli inviti ad agire. */
    const printable = (t) => t.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/).filter((p) => !/^(circonda|cerca|scegli)|circondalo/i.test(p)).join(' ');

    function compose(W, tall, res, font) {
      const ratio = data.height / data.width; const gap = 14; const cv = document.createElement('canvas'); let P; let G;
      if (tall > W * 0.66) { tall *= 1.32; /* nelle immagini verticali lo spazio vero è più alto */ const h = Math.min(W * ratio, tall * 0.46); P = [(W - h / ratio) / 2, 0, h / ratio, h]; G = [0, h + gap, W, Math.max(260, tall - h - gap)]; }
      else { const h = Math.min(tall, ((W - gap) * 0.52) * Math.max(ratio, 0.8)); const w = Math.min((W - gap) * 0.55, h / ratio); P = [0, 0, w, w * ratio]; G = [w + gap, 0, W - w - gap, h]; P[1] = (h - P[3]) / 2; }
      cv.width = Math.round(W * res); cv.height = Math.round(Math.max(P[1] + P[3], G[1] + G[3]) * res); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.scale(res, res);
      c.save(); c.translate(P[0], P[1]); c.beginPath(); c.rect(0, 0, P[2], P[3]); c.clip(); paintPhoto(c, P[2], P[3], false); c.restore();
      c.save(); c.translate(G[0], G[1]); paintPlot(c, G[2], G[3], Math.min(font * 0.8, G[2] / 26), false); c.restore();
      return cv;
    }

    /** Testo per Excel in italiano: separatore punto e virgola, decimali con la virgola. */
    function csv() {
      const n = (v, d) => (v === null ? '' : v.toFixed(d).replace('.', ','));
      const head = ['Stella', 'AR (gradi)', 'Dec (gradi)', 'x nella foto (pixel)', 'y nella foto (pixel)', 'Magnitudine V', 'Colore B-V', 'Temperatura (K, circa)', 'Parallasse (mas)', 'Errore parallasse (mas)', 'Distanza (anni luce)', 'Distanza da', 'Magnitudine assoluta V', 'Luminosità (Sole = 1)', 'Moto verso est (mas/anno)', 'Moto verso nord (mas/anno)', 'Gigante'];
      const rows = listed().map((s) => [s.name, n(s.ra, 5), n(s.de, 5), n(s.x, 1), n(s.y, 1), n(s.v, 2), n(s.bv, 2), s.t, n(s.q, 2), n(s.e, 2), n(s.ly, 0), s.ly ? (s.shared ? 'ammasso' : 'parallasse') : '', n(s.mv, 2), n(s.L, 3), n(s.mx, 1), n(s.my, 1), s.giant ? 'sì' : '']);
      return `\ufeff${[head, ...rows].map((r) => r.join(';')).join('\r\n')}\r\n`;
    }

    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); const row = e.target.closest('tr[data-i]');
      if (row) { const i = Number(row.dataset.i); if (e.ctrlKey || e.metaKey || e.shiftKey) { if (sel.has(i) && sel.size > 1) sel.delete(i); else sel.add(i); } else sel = new Set([i]); all(); return; }
      if (!b) return; const d = b.dataset;
      if (d.mode) setMode(d.mode);
      else if (d.sort) { sort = [d.sort, sort[0] === d.sort ? -sort[1] : 1]; table(); }
      else if (d.size) o.share.save(shot(), d.size);
      else if (d.lab === 'back') o.back();
      else if (d.lab === 'help') o.help();
      else if (d.lab === 'smaller' || d.lab === 'larger') {
        const at = Number(box.querySelector('.lab').style.getPropertyValue('--lab-k')) || 1;
        sizes.scale = clamp(Math.round((at + (d.lab === 'larger' ? 0.1 : -0.1)) * 100) / 100, ...LIMITS.scale); keepSizes(); draw();
      }
      else if (d.lab === 'dim') { dim = !dim; all(); }
      else if (d.lab === 'clear') { sel.clear(); all(); }
      else if (d.lab === 'csv') o.saveTable(mode, csv());
      else if (d.lab === 'img') { const s = $('sizes'); s.hidden = !s.hidden; b.setAttribute('aria-expanded', String(!s.hidden)); }
      else if (d.lab === 'pdf') { b.disabled = true; o.share.toggle(shot()).finally(() => { b.disabled = false; texts(); }); }
    });
    box.querySelector('tbody').addEventListener('pointermove', (e) => { const r = e.target.closest('tr'); if (r) over(Number(r.dataset.i)); });
    box.querySelector('tbody').addEventListener('pointerleave', () => over(-1));
    /** Le due maniglie: trascinamento, frecce della tastiera, doppio clic per tornare alla misura automatica. */
    for (const grip of box.querySelectorAll('.lab-grip')) {
      const k = grip.dataset.grip; const two = box.querySelector('.lab-two'); let from = null;
      const now = () => (k === 'split' ? sizes.split || 0.52 : box.querySelector('.lab-box').clientHeight);
      const put = (v) => { sizes[k] = clamp(v, ...LIMITS[k]); redraw(); };
      grip.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); grip.focus({ preventScroll: true }); from = { x: e.clientX, y: e.clientY, v: now() }; grip.setPointerCapture(e.pointerId); });
      grip.addEventListener('pointermove', (e) => { if (from) put(from.v + (k === 'split' ? (e.clientX - from.x) / two.clientWidth : e.clientY - from.y)); });
      for (const end of ['pointerup', 'pointercancel']) grip.addEventListener(end, () => { if (from) { from = null; keepSizes(); } });
      grip.addEventListener('dblclick', () => { sizes[k] = null; keepSizes(); redraw(); });
      grip.addEventListener('keydown', (e) => {
        const d = k === 'split' ? { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key] : { ArrowUp: -20, ArrowDown: 20 }[e.key];
        if (d) { e.preventDefault(); put(now() + d); keepSizes(); }
      });
    }
    window.addEventListener('resize', redraw);

    /** @param {Object} d { id, stars (STELLE.lab), url, width, height, name, clusters: [{ name, pc, ebv, age, x, y, r }] } */
    async function open(d) {
      FONT = getComputedStyle(box).fontFamily;
      if (!data || data.id !== d.id) {
        const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('Impossibile mostrare la foto.')); img.src = d.url; });
        image = img; scaled = null; data = d; D = prepare(d.stars); sel = new Set(); hot = -1; wide = false; sort = ['v', 1]; dim = true;
        // L'ammasso: il primo in cui si vede un gruppo, altrimenti il più grande.
        const found = d.clusters.map((c) => [c, findGroup(D, c)]).sort((a, b) => (b[1] ? b[1].set.size : 0) - (a[1] ? a[1].set.size : 0)); groups = found.filter((q) => q[1]); for (const [c, g] of groups) atCluster(D, c, g); [cluster, group] = found[0] || [null, null];
        $('ptitle').textContent = d.title || 'La tua foto';
        $('sub').textContent = `Laboratorio delle stelle · ${d.name ? `${d.name} · ` : ''}${D.length === 1 ? 'una stella del catalogo' : `${nf(D.length)} stelle del catalogo`} nella foto`;
        $('sizes').hidden = true; setMode('moto');
      } else all();
    }
    // Per la guida (src/nerd-guida.js): a che punto è chi sta provando, e i gesti che può fare al posto suo.
    return {
      open, setMode,
      status: () => ({ mode, chosen: sel.size, group: isGroup(), only: sel.size === 1 ? chosen()[0].name : null }),
      pickGroup: () => { if (group) pick((s) => group.set.has(s.i)); },
      pickNamed: (name) => pick((s) => s.name === name),
      clear: () => { sel.clear(); all(); },
      part: (k) => (/^[[.]/.test(k) ? box.querySelector(k) : $(k))
    };
  }

  return { create, prepare, findGroup, atCluster, tempOf };
});
