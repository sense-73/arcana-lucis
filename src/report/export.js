/**
 * a.l. arcana lucis – src/report/export.js
 *
 * Esportazioni del report (eseguite nell'interfaccia, nel browser di Electron):
 *  - immagine PNG con i livelli scelti, alla risoluzione originale della foto;
 *  - report interattivo: un unico file HTML autonomo (foto incorporata, livelli
 *    attivabili, zoom, testo del report e fonti), apribile offline in qualsiasi browser;
 *  - report da stampare: pagina HTML per il PDF (immagine annotata, legenda,
 *    testo, fonti), trasformata in PDF dal processo principale;
 *  - miniatura JPEG per l'album.
 *
 * Il file HTML esportato non carica nulla dall'esterno: la sua politica di
 * sicurezza (CSP) vieta ogni connessione di rete.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./overlays.js'), require('./zoom.js'), require('./riquadri.js'), require('./gruppi.js'), require('./logo.js'));
  } else {
    root.ALExport = factory(root.ALOverlays, root.ALZoom, root.ALRiquadri, root.ALGruppi, root.ALLogo);
  }
})(typeof self !== 'undefined' ? self : this, function (Overlays, Zoom, Riquadri, Gruppi, Logo) {
  'use strict';

  const esc = Overlays.esc;

  /* ------------------------------------------------------------------ */
  /* Utilità del browser                                                 */
  /* ------------------------------------------------------------------ */

  function canvasToBytes(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error('Impossibile generare l\'immagine.'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, type, quality);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Impossibile caricare l\'immagine.'));
      img.src = src;
    });
  }

  /** Converte byte in base64 a blocchi (evita limiti sulla lunghezza degli argomenti). */
  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  /* ------------------------------------------------------------------ */
  /* Immagine PNG                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Foto + livelli in un PNG alla risoluzione originale, con la firma in basso a sinistra.
   * @param {HTMLImageElement} photo foto già visualizzata (anche FITS stirato)
   * @param {Object} layers livelli della regione
   * @param {Object<string, boolean>} visibility livelli accesi
   * @returns {Promise<Uint8Array>}
   */
  async function exportImage(photo, layers, visibility) {
    const canvas = await annotatedCanvas(photo, layers, visibility);
    await sign(canvas);
    return canvasToBytes(canvas, 'image/png');
  }

  /** Firma: logo e nome, piccoli, in basso a sinistra (a destra c'è la barra della scala). */
  async function sign(canvas) {
    const ctx = canvas.getContext('2d');
    const h = Math.max(16, Math.min(canvas.width, canvas.height) * 0.042);
    const w = h * Logo.RATIO;
    const pad = h * 0.6;
    const y = canvas.height - pad - h;
    const logo = await loadImage(Logo.uri());
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.shadowColor = '#000000';
    ctx.shadowBlur = h * 0.18;
    ctx.drawImage(logo, pad, y, w, h);
    ctx.font = `600 ${(h * 0.58).toFixed(1)}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText('arcana lucis', pad + w + h * 0.34, y + h * 0.56);
    ctx.restore();
  }

  /**
   * Foto con i livelli disegnati sopra, eventualmente ridotta (maxSide) e con le
   * scritte ridimensionate (textScale).
   */
  async function annotatedCanvas(photo, layers, visibility, { maxSide = Infinity, textScale = 1 } = {}) {
    const kk = Math.min(1, maxSide / Math.max(photo.naturalWidth, photo.naturalHeight));
    const size = { width: Math.round(photo.naturalWidth * kk), height: Math.round(photo.naturalHeight * kk) };
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(photo, 0, 0, size.width, size.height);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${size.height}" width="${size.width}" height="${size.height}">` +
      '<style>text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}</style>' +
      Overlays.renderInner(scaleLayers(layers, kk), visibility, size, { textScale }) + '</svg>';
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const overlay = await loadImage(url);
      ctx.drawImage(overlay, 0, 0, size.width, size.height);
    } finally {
      URL.revokeObjectURL(url);
    }
    return canvas;
  }

  /* ------------------------------------------------------------------ */
  /* Miniatura per l'album                                               */
  /* ------------------------------------------------------------------ */

  async function thumbnail(photo, maxSide = 480) {
    const k = Math.min(1, maxSide / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(photo.naturalWidth * k);
    canvas.height = Math.round(photo.naturalHeight * k);
    canvas.getContext('2d').drawImage(photo, 0, 0, canvas.width, canvas.height);
    return canvasToBytes(canvas, 'image/jpeg', 0.85);
  }

  /** Foto in JPEG di qualità alta, da incorporare nel report interattivo. */
  async function photoForReport(photo, maxSide = 3000) {
    const k = Math.min(1, maxSide / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(photo.naturalWidth * k);
    canvas.height = Math.round(photo.naturalHeight * k);
    canvas.getContext('2d').drawImage(photo, 0, 0, canvas.width, canvas.height);
    return { bytes: await canvasToBytes(canvas, 'image/jpeg', 0.9), scale: k, width: canvas.width, height: canvas.height };
  }

  /* ------------------------------------------------------------------ */
  /* Report interattivo (HTML autonomo)                                  */
  /* ------------------------------------------------------------------ */

  /** Riscala le coordinate dei livelli quando la foto incorporata è ridotta. */
  function scaleLayers(layers, k) {
    if (k === 1) return layers;
    const sx = (v) => v * k;
    const out = {};
    for (const [key, list] of Object.entries(layers)) {
      out[key] = (list || []).map((el) => {
        const e = { ...el };
        for (const f of ['x', 'y', 'r', 'x1', 'y1', 'x2', 'y2', 'x0', 'y0', 'cx', 'cy', 'cell', 'lengthPx']) {
          if (Number.isFinite(e[f])) e[f] = sx(e[f]);
        }
        if (Array.isArray(e.points)) e.points = e.points.map((p) => ({ x: sx(p.x), y: sx(p.y) }));
        if (Array.isArray(e.paths)) e.paths = e.paths.map((flat) => flat.map(sx));
        if (Array.isArray(e.parts)) e.parts = e.parts.map((q) => ({ ...q, pts: (q.pts || []).map(sx) }));
        if (e.left) e.left = { x: sx(e.left.x), y: sx(e.left.y) };
        return e;
      });
    }
    return out;
  }

  /** Sposta le coordinate dei livelli nel sistema di un ritaglio con angolo (dx, dy). */
  function shiftLayers(layers, dx, dy) {
    const out = {};
    for (const [key, list] of Object.entries(layers)) {
      out[key] = (list || []).map((el) => {
        const e = { ...el };
        for (const f of ['x', 'x1', 'x2', 'x0', 'cx']) if (Number.isFinite(e[f])) e[f] -= dx;
        for (const f of ['y', 'y1', 'y2', 'y0', 'cy']) if (Number.isFinite(e[f])) e[f] -= dy;
        if (Array.isArray(e.points)) e.points = e.points.map((p) => ({ x: p.x - dx, y: p.y - dy }));
        if (Array.isArray(e.paths)) e.paths = e.paths.map((flat) => flat.map((v, i) => v - (i % 2 ? dy : dx)));
        if (Array.isArray(e.parts)) e.parts = e.parts.map((q) => ({ ...q, pts: (q.pts || []).map((v, i) => v - (i % 2 ? dy : dx)) }));
        if (e.left) e.left = { x: e.left.x - dx, y: e.left.y - dy };
        return e;
      });
    }
    return out;
  }

  /**
   * Testo con i nomi dei riferimenti trasformati in pulsanti (data-ref = indice
   * nell'elenco): un clic porta la foto su quel punto. Senza refs: testo semplice.
   */
  function linkify(text, refs) {
    const safe = esc(text);
    const list = (refs || []).map((ref, i) => ({ i, key: esc(ref.text), star: ref.star }))
      .filter((ref) => ref.key && ref.key.length >= 2)
      .sort((a, b) => b.key.length - a.key.length);
    if (!list.length) return safe;
    const re = new RegExp(list.map((ref) => {
      const key = ref.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return ref.star ? `(?<![\\p{L}\\d])${key}(?![\\p{L}\\d])` : key; // i nomi delle stelle sono corti: solo parole intere
    }).join('|'), 'gu');
    return safe.replace(re, (m) => {
      const ref = list.find((x) => x.star && x.key === m) || list.find((x) => x.key === m);
      return `<button type="button" class="ref" data-ref="${ref.i}" title="Mostra nella foto">${m}</button>`;
    });
  }

  /**
   * Oggetti secondari: quando dello stesso tipo sono più di 6, sulla foto intera si scrive
   * il nome solo delle Messier e dei 6 più grandi (almeno un quarto del più grande).
   * Le galassie che sembrano stelle (dot) sono sempre secondarie: resta il cerchietto.
   * list: [{ i, kind, a, messier, dot }] → indici i. Copiata anche nel report interattivo.
   */
  function minorOf(list) {
    var out = [];
    list.forEach(function (x) {
      var same = list.filter(function (y) { return y.kind === x.kind; }).sort(function (p, q) { return q.a - p.a; });
      if (x.dot || x.kind !== 'stelle' && same.length > 6 && !x.messier && (same.indexOf(x) >= 6 || x.a < same[0].a / 4)) out.push(x.i);
    });
    return out;
  }
  const minorInfo = (r, i) => ({ i, kind: r.seen && r.seen !== 'forma' ? r.seen : r.kind || 'hii', a: r.region.majorArcmin || r.region.sizeArcmin || 0, messier: !!r.region.messier, dot: r.seen === 'puntino' });

  /** Livelli di più regioni sovrapposti in un unico disegno. */
  function mergeLayers(results) {
    const out = {};
    const minor = new Set(minorOf((results || []).map(minorInfo)));
    // Elementi con "unless": già disegnati da un altro oggetto, quando è scelto anche lui.
    const names = new Set((results || []).map((r) => r.region.name));
    for (const [i, r] of (results || []).entries()) {
      for (const [k, v] of Object.entries(r.layers || {})) (out[k] = out[k] || []).push(...v.filter((el) => !el.unless || !names.has(el.unless)).map((el) => (minor.has(i) && el.type === 'label' ? { ...el, minor: true } : el)));
    }
    return out;
  }

  /**
   * Titolo per più oggetti: 1 → il suo titolo completo; 2–3 → i nomi brevi
   * ("A, B e C"); 4 o più → "A e altri N".
   */
  function combinedTitle(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0].full;
    const s = items.map((x) => x.short);
    if (s.length <= 3) return s.slice(0, -1).join(', ') + ' e ' + s[s.length - 1];
    return s[0] + ' e altri ' + (s.length - 1);
  }

  /** "mostra nella foto" e "guarda nel diagramma" accanto a una stella (senza tipo: solo il primo). */
  function starLinks(st, refs) {
    const i = refs.findIndex((x) => x.star && x.text === st.name);
    return (i >= 0 ? ` <button type="button" class="ref obj-focus" data-ref="${i}">mostra nella foto</button>` : '') +
      (st.sp || st.hr >= 0 ? ` <button type="button" class="ref obj-focus" data-diag="${st.hr}" data-host="${esc(st.host)}" data-star="${esc(st.name)}" data-sp="${esc(st.sp)}">guarda nel diagramma</button>` : '');
  }

  /** Titolo e testo di una sezione sulle stelle con un nome, con i collegamenti. */
  function starSection(s, i, refs) {
    const h = `<h3>${i + 1}. ${linkify(s.title, refs)}${s.star ? starLinks(s.star, refs) : ''}</h3>`;
    if (!s.stars) return `${h}<p>${linkify(s.text, refs)}</p>`;
    return h + s.stars.map((st) => `<p>${linkify(st.text, refs)}${starLinks(st, refs)}</p>`).join('') +
      (s.more > 0 ? `<p>${s.more === 1 ? "C'è un'altra stella più debole" : `Ci sono altre ${s.more} stelle più deboli`}.</p>` : '');
  }

  /** Riga in testa al report: porta al diagramma con le stelle della foto (se c'è un ammasso basta il suo). */
  // space: SCHEDE.view3d(), dice se la foto si può vedere in 3D e, se no, perché.
  // Senza la foto in profondità si apre la mappa della Via Lattea.
  const in3d = (space) => (space.box === false ? 'Guarda in 3D dove si trova' : 'Guarda la foto in 3D');
  function fieldLine(results, space = null) {
    const f = results.find((r) => r.kind === 'campo');
    if (!f) return space && space.ok ? '<p class="small"><button type="button" class="ref ref-3d" data-space3d="1">' + in3d(space) + '</button></p>' : '';
    const cluster = results.some((r) => r.visible && r.hr && r.hr.stars.length); // il suo diagramma si apre dal report
    if (cluster && !(space && space.ok)) return '';
    const n = f.field.stars.length;
    // Ammassi globulari: le stelle misurate sono quasi tutte davanti, non dell'ammasso.
    const far = results.filter((r) => r.visible && r.kind === 'ammasso-globulare' && r.region.kpc).map((r) => {
      const near = f.field.stars.filter((s) => s.ly && s.ly < r.region.kpc * 3261.56 * 0.6).length; const name = esc(r.region.messier || r.region.name);
      return !near ? '' : near === n ? ` ${n === 1 ? 'È' : 'Sono tutte'} davanti a ${name}, molto più ${n === 1 ? 'vicina' : 'vicine'} a noi: non ${n === 1 ? 'fa' : 'fanno'} parte dell'ammasso.`
        : ` ${near === 1 ? 'Una è' : `${near} sono`} davanti a ${name} e non ${near === 1 ? 'fa' : 'fanno'} parte dell'ammasso; ${n - near === 1 ? "l'altra ha" : `le altre ${n - near} hanno`} una distanza troppo grande per dirlo dalla sola parallasse.`;
    }).join('');
    return `<p class="small">${n === 1 ? 'Una stella' : `${n} stelle`} di questa foto ${n === 1 ? 'ha' : 'hanno'} colore, luminosità e distanza misurati: ${cluster ? '' : '<button type="button" class="ref" data-diag="-1" data-host="" data-star="" data-sp="">guarda nel diagramma</button>'}${space && space.ok ? ' <button type="button" class="ref ref-3d" data-space3d="1">' + in3d(space) + '</button>' : ''}${far ? `${space && space.ok ? '' : '.'}${far}` : ''}${space && !space.ok ? `${far ? '' : '.'} La vista in 3D non è disponibile: ${esc(space.why)}` : ''}</p>`;
  }

  /** Corpo del PDF: un blocco per oggetto; da due dello stesso tipo in su, un gruppo solo. */
  function pdfBody(results, heads, groups) {
    const done = new Set();
    return results.map((r, i) => {
      const group = groups.find((x) => x.some((y) => y.result === r));
      if (!group) return `<div class="obj"><h2>${esc(heads[i].title)}</h2>${heads[i].introHtml || ''}${reportHtml(r)}</div>`;
      if (done.has(group)) return '';
      done.add(group);
      return `<div class="obj gr">${Gruppi.html(group.map((x) => x.g), {
        print: true,
        reports: Object.fromEntries(group.map((x) => [x.g.i, x.result.report || []])),
        intros: Object.fromEntries(group.map((x) => [x.g.i, heads[results.indexOf(x.result)].introHtml || '']))
      })}</div>`;
    }).join('');
  }

  /** Testo di una sezione: le righe a capo diventano capoversi, quelle con "- " un elenco. */
  function bodyHtml(text, refs) {
    const lines = String(text || '').split('\n').filter(Boolean);
    if (lines.length < 2) return `<p>${linkify(text, refs)}</p>`;
    let h = ''; let open = false;
    for (const l of lines) {
      const item = l.startsWith('- ');
      if (item !== open) { h += item ? '<ul class="rep-list">' : '</ul>'; open = item; }
      h += item ? `<li>${linkify(l.slice(2), refs)}</li>` : `<p>${linkify(l, refs)}</p>`;
    }
    return h + (open ? '</ul>' : '');
  }

  /** Un oggetto ha la sezione con le stime della distanza a confronto (Gruppi.distance)? */
  const hasDist = (results) => results.some((r) => (r.report || []).some((s) => s.dist));

  function reportHtml(r, refs) {
    const sections = (r.report || []).map((s, i) => (r.kind === 'stelle' && refs) ? `<section>${starSection(s, i, refs)}</section>` :
      `<section><h3>${i + 1}. ${esc(s.title)}</h3>${s.dist ? Gruppi.distance(s.dist, bodyHtml(s.text, refs), !refs) : bodyHtml(s.text, refs)}</section>`).join('');
    const sources = (r.sources || []).length
      ? `<p class="small">Fonti: ${(r.sources || []).map(esc).join('; ')}.</p>` : '';
    return sections + sources;
  }

  /**
   * Costruisce il report interattivo.
   * @param {Object} p
   * @param {string} p.title titolo (es. nome del file o dell'oggetto)
   * @param {HTMLImageElement} p.photo foto visualizzata
   * @param {Array} p.results risultati del modello, uno per regione (solo visibili)
   * @param {Object<string, boolean>} p.visibility livelli accesi all'apertura
   * @param {string} [p.note] nota sotto la foto
   * @returns {Promise<Uint8Array>} il file HTML in UTF-8
   */
  async function exportInteractive({ title, photo, results, visibility, note, solver, refsFor, headFor, selected = null, schede = null, groups = [], studio = { html: '', css: '' } }) {
    const ph = await photoForReport(photo);
    const size = { width: ph.width, height: ph.height };
    const dataUrl = 'data:image/jpeg;base64,' + bytesToBase64(ph.bytes);
    const visible = results.filter((r) => r.visible);

    // Per ogni regione: livelli a scritte normali e una versione a scritte ridotte
    // per lo zoom (si sceglie in base all'ingrandimento, senza ricalcolare nulla).
    const zoomSteps = [1, 2, 4, 8];
    // Stelle con un nome: una versione per quando l'oggetto che le segna già è spuntato, una per quando non lo è.
    const versions = visible.flatMap((r, i) => {
      const host = [...new Set(Object.values(r.layers).flat().map((el) => el.unless).filter(Boolean))].map((n) => visible.findIndex((x) => x.region.name === n)).filter((k) => k >= 0);
      if (!host.length) return [{ r, i, cond: '' }];
      const keep = (set) => ({ ...r, layers: Object.fromEntries(Object.entries(r.layers).map(([k, v]) => [k, v.filter((el) => !el.unless || !set.includes(el.unless))])) });
      const all = []; // tutte le combinazioni di oggetti spuntati (di solito uno solo)
      const use = host.slice(0, 4);
      for (let b = 0; b < 1 << use.length; b++) all.push({ r: keep(use.filter((_, j) => (b >> j) & 1).map((k) => visible[k].region.name)), i, cond: ` data-when="${use.map((k, j) => `${k}:${(b >> j) & 1}`).join(',')}"` });
      return all;
    });
    const svgs = versions.map(({ r, i, cond }) => zoomSteps.map((z) =>
      `<svg class="ov" data-region="${i}"${cond} data-zoom="${z}" viewBox="0 0 ${size.width} ${size.height}" aria-hidden="true"${i || z !== 1 ? ' style="display:none"' : ''}>` +
      Overlays.renderInner(scaleLayers(r.layers, ph.scale), visibility, size, { textScale: 1 / Math.pow(z, 0.85), tidy: false }) + '</svg>').join('')).join('');

    // Riferimenti cliccabili, in pixel della foto ridotta del report.
    const refsList = visible.map((r) => (refsFor ? refsFor(r) : []).map((x) =>
      ({ x: x.x * ph.scale, y: x.y * ph.scale, r: x.r * ph.scale })));
    // Schede di approfondimento: il modulo e, per ogni oggetto, che cosa c'è nella foto.
    const scale1 = (v) => Math.round(v * ph.scale * 10) / 10;
    const ctxList = schede ? visible.map((r) => {
      const { field: _, space: __, ...c } = schede.context(r); // le stelle della foto sono uguali per tutti: si scrivono una volta sola
      return { galaxy: schede.galaxies(r), ctx: c.cluster ? { ...c, cluster: { ...c.cluster, stars: c.cluster.stars.map((s) => ({ ...s, x: scale1(s.x), y: scale1(s.y) })) } } : c };
    }) : [];
    const campo = schede ? results.find((r) => r.kind === 'campo') : null;
    const fieldData = campo ? { ...campo.field, stars: campo.field.stars.map((s) => ({ ...s, x: scale1(s.x), y: scale1(s.y) })) } : null;
    const ctx0 = schede ? schede.context(null) : {}; const inSpace = ctx0.space || null;
    const spaceData = inSpace ? { ...inSpace, photo: undefined, w: scale1(inSpace.w), h: scale1(inSpace.h) } : null;
    const safeJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
    const on = visible.map((_, i) => (Array.isArray(selected) ? !!selected[i] : true));
    const heads = visible.map((r) => (headFor ? headFor(r) : { title: r.region.name, short: r.region.name, introHtml: '' }));
    // Una sezione per oggetto: titolo, introduzione, report. Si vedono quelle spuntate.
    const reports = visible.map((r, i) =>
      `<div class="rep" data-region="${i}"${on[i] ? '' : ' hidden'}>` +
      (visible.length > 1 ? `<h2 class="obj">${esc(heads[i].title)}</h2>` : '') +
      `${heads[i].introHtml || ''}${reportHtml(r, refsFor ? refsFor(r) : null)}</div>`);
    // Oggetti raggruppati: il gruppo si ricompone nella pagina a ogni scelta, prima del primo del suo tipo.
    const group = groups.flatMap((x) => x.items);
    for (const x of groups) { const first = Math.min(...x.items.map((g) => g.i)); reports[first] = `<div class="gr" data-kind="${x.kind}" hidden></div>${reports[first]}`; }
    const pageTitle = combinedTitle(heads.filter((_, i) => on[i] && !(visible[i].kind === 'stelle' && visible.some((x, j) => on[j] && x.kind !== 'stelle'))).map((h) => ({ full: h.title, short: h.short || h.title }))) || title;
    const picker = visible.length > 1
      ? `<div class="pick"><div class="pick-head"><span class="small">Oggetti nella foto</span>` +
        `<span><button type="button" class="mini" data-all="1">Tutti</button> <button type="button" class="mini" data-all="0">Nessuno</button></span></div>` +
        visible.map((r, i) => `<label class="chk"><input type="checkbox" data-region="${i}"${on[i] ? ' checked' : ''}> ${esc(heads[i].title)}</label>`).join('') +
        '</div>'
      : '';

    const buttons = Overlays.LAYER_DEFS.map((d) =>
      `<button type="button" data-layer="${d.key}" aria-pressed="${visibility[d.key] ? 'true' : 'false'}">` +
      `<span class="dot" style="background:${d.color}"></span>${esc(Overlays.layerName(d, visible).label)}</button>`).join('');

    // Schermi piccoli: telefono in verticale o in orizzontale.
    const PHONE = '(max-width:760px),(max-height:500px) and (pointer:coarse)';
    const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(pageTitle)} · a.l. arcana lucis</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#070a12;color:#e8ecf4;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:15px;line-height:1.5}
header{padding:14px 20px;border-bottom:1px solid #1c2333;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
header b{font-size:18px}header span{color:#9aa4b8;font-size:13px}header img{height:22px;margin:0 9px 0 5px;vertical-align:-5px}
.wrap{display:flex;flex-wrap:wrap;gap:20px;padding:20px}
.stage{flex:999 1 560px;min-width:0}
.pic{position:relative;line-height:0;border-radius:12px;overflow:hidden;background:#04060c;outline:none}
.pic.zoomed{cursor:grab}.pic.dragging{cursor:grabbing}
.zoomer{position:relative}
.pic img{width:100%;height:auto;display:block;user-select:none;-webkit-user-drag:none}
button.ref{display:inline;min-height:0;padding:0 2px;border:0;border-bottom:1px dashed #7cc4ff;border-radius:2px;background:none;color:#cfe7ff;font:inherit;cursor:pointer}
.rep-line button.ref-3d{margin:2px 4px;padding:2px 12px;border:1px solid #ffd166;border-radius:14px;color:#ffd166}.rep-line button.ref-3d:hover{background:#ffd16626}
button.ref:hover{background:#7cc4ff22}button.ref.ref-on{background:#ffd16626;border-bottom:1px solid #ffd166;color:#ffd166}
.rep button.obj-focus{margin-left:8px;font-size:12px;font-weight:400}
@keyframes pulse{0%{opacity:1}100%{opacity:.15}}
svg.hl{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
svg.hl text{font-family:inherit}svg.hl circle:not(.gr-ring){animation:pulse .65s ease-in-out 4 alternate}
.intro{padding:12px 14px;border:1px solid #1c2333;border-radius:10px;background:#0d1220}
.intro h3{font-size:17px;margin:0 0 4px}.intro p{margin:0 0 6px}.intro a{color:#7cc4ff}
.ov{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.zoom-controls{position:absolute;top:10px;right:10px;display:flex;gap:6px;line-height:1;z-index:2}
.zoom-controls button{min-height:36px;min-width:36px;justify-content:center;padding:4px;background:#070a12cc;color:#e8ecf4;border-color:#3a4660;font-size:18px}
.hint{color:#9aa4b8;font-size:12px;margin:6px 0 0}
.note{color:#9aa4b8;font-size:13px;margin:8px 0 0}
aside{flex:1 1 400px;max-width:460px;display:flex;flex-direction:column;gap:16px}
h2{font-size:19px;margin:0}h3{font-size:14px;margin:0 0 4px}
p{margin:0;color:#c7cede}section{margin-bottom:12px}ul.rep-list{margin:6px 0;padding-left:20px;color:#c7cede}ul.rep-list+p+p{margin-top:6px}
.small{font-size:12px;color:#9aa4b8}.also{margin:0 0 10px}
.pick{display:flex;flex-direction:column;gap:6px}.pick-head{display:flex;justify-content:space-between;align-items:center}
label.chk{display:flex;gap:8px;align-items:center;min-height:32px;color:#e8ecf4;cursor:pointer}
button.mini{display:inline;min-height:0;padding:4px 10px;font-size:12px}
h2.obj{font-size:16px;margin:14px 0 6px;padding-top:10px;border-top:1px solid #1c2333}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
button{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid #1c2333;background:transparent;color:#9aa4b8;font:inherit;text-align:left;cursor:pointer}
button[aria-pressed="true"]{background:#151c2c;border-color:#3a4660;color:#e8ecf4}
button:focus-visible,select:focus-visible{outline:2px solid #7cc4ff;outline-offset:2px}
.dot{width:10px;height:10px;border-radius:99px;flex-shrink:0}
select{min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid #3a4660;background:#0d1220;color:#e8ecf4;font:inherit}
.rep{font-size:calc(15px*var(--tz,1))}.rep h3{font-size:calc(14px*var(--tz,1))}.rep .small{font-size:calc(12px*var(--tz,1))}.rep .intro h3{font-size:calc(17px*var(--tz,1))}.rep h2.obj{font-size:calc(16px*var(--tz,1))}
${studio.css}
.rep-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
.text-size{display:flex;gap:4px}.text-size button{justify-content:center;min-width:34px;min-height:30px;padding:2px 8px;font-size:13px}.text-size button:hover{border-color:#9aa4b8;color:#e8ecf4}.text-size button:disabled{opacity:.4;cursor:default}
.split-line{display:none}
@media (min-width:1060px){
.wrap{flex-wrap:nowrap}
${group.length ? `.stage{position:sticky;top:20px;align-self:flex-start}.pic{max-width:calc((100vh - 120px)*${(size.width / size.height).toFixed(4)});margin:0 auto}` : ''}
.wrap.split-set .stage{flex:1 1 0}.wrap.split-set aside{flex:0 0 clamp(300px,var(--side),min(100% - 340px,760px*var(--tz,1) + 72px));max-width:none}
.split-line{display:block;flex:0 0 20px;margin:0 -20px;position:relative;z-index:5;cursor:col-resize;touch-action:none;outline:none}
.split-line::before{content:"";position:absolute;top:0;bottom:0;left:50%;width:1px;background:#1c2333}
.split-line i{position:sticky;top:45vh;display:block;width:4px;height:40px;margin:0 auto;border-radius:4px;background:#3a4660}
.split-line:hover::before,.split-line:focus-visible::before,.split-drag .split-line::before{width:2px;background:#ffd166}
.split-line:hover i,.split-line:focus-visible i,.split-drag .split-line i{background:#ffd166}
}
.choose summary{display:flex;justify-content:space-between;align-items:center;gap:12px;list-style:none;pointer-events:none}.choose summary::-webkit-details-marker{display:none}.choose summary span{display:none}
.choose-in{display:flex;flex-direction:column;gap:16px;margin-top:16px}
.hint.touch,.back-to{display:none}
@media (pointer:coarse){.hint.mouse{display:none}.hint.touch{display:block}}
@media ${PHONE}{
header{padding:12px 14px}.wrap{padding:14px;gap:16px}.stage,aside{flex:1 1 100%;max-width:none;width:100%}
.pic{max-width:calc((100vh - 120px)*${(size.width / size.height).toFixed(4)});margin:0 auto}
.zoom-controls{position:static;justify-content:flex-end;margin-top:8px}.zoom-controls button{min-width:46px;min-height:42px}
.hint,.note{font-size:13px}.rep .small,.small{font-size:calc(13px*var(--tz,1))}.rep{line-height:1.65}
.choose{border:1px solid #1c2333;border-radius:10px;padding:0 14px}.choose summary{pointer-events:auto;cursor:pointer;min-height:48px}.choose summary span{display:inline;color:#7cc4ff;font-size:13px}.choose h2{font-size:16px}.choose-in{margin:4px 0 14px}
label.chk{min-height:42px}label.chk input{width:20px;height:20px}button.mini{min-height:38px;padding:6px 14px;font-size:14px}.text-size button{min-width:42px;min-height:38px}
.rep button.ref,.rep .sk-term{padding-top:3px;padding-bottom:3px}
.back-to.on{display:block;position:fixed;left:50%;bottom:16px;z-index:40;transform:translateX(-50%);min-height:46px;padding:10px 20px;border-color:#ffd166;border-radius:24px;background:#151c2c;color:#ffd166;font-weight:600;white-space:nowrap}
}
${group.length || hasDist(visible) ? Gruppi.css(false) : ''}
.split-drag,.split-drag *{cursor:col-resize!important;user-select:none!important}
footer{padding:12px 20px 24px;color:#9aa4b8;font-size:12px}
</style>
</head>
<body>
<header><b id="ttl">${esc(pageTitle)}</b><span>Report generato con <img src="${Logo.uri()}" alt="a.l.">arcana lucis</span></header>
<div class="wrap">
<div class="stage"><div class="pic" id="pic"><div class="zoomer" id="zoomer"><img src="${dataUrl}" alt="${esc(pageTitle)}">${svgs}<svg class="hl" id="hl" viewBox="0 0 ${size.width} ${size.height}" aria-hidden="true"></svg></div></div>${note ? `<p class="note">${esc(note)}</p>` : ''}<p class="hint mouse">Rotella del mouse per ingrandire, trascina per spostarti, doppio clic per tornare all'intera foto.</p><p class="hint touch">Allarga con due dita per ingrandire: compaiono altri nomi e dettagli. Un doppio tocco torna all'intera foto.</p></div>
<aside>
<details class="choose" id="choose" open><summary tabindex="-1"><h2>Cosa vuoi vedere?</h2><span id="choose-n"></span></summary><div class="choose-in">
${picker}
<div class="grid">${buttons}</div>
</div></details>
<div class="rep-head"><h2>Report</h2><div id="text-size"></div></div>
<div class="rep-line">${schede ? fieldLine(results, schede.view3d(ctx0)) : ''}</div>
${reports.join('')}
${studio.html ? `<div class="rep">${studio.html}</div>` : ''}
</aside>
</div>
<button type="button" class="back-to" id="back-to"></button>
<footer>I dati vengono da cataloghi astronomici professionali (le fonti sono indicate nel report); le posizioni sulla foto dal plate solving${solver ? ` con ${esc(solver)}` : ''}. Le forme sono indicate come "compatibili", non come misure.</footer>
<script>
(function(){
  var phone=window.matchMedia('${PHONE}');
  var vis=${JSON.stringify(visibility)};
  function apply(){
    document.querySelectorAll('svg.ov g[data-layer]').forEach(function(g){
      var on=vis[g.getAttribute('data-layer')];
      if(on){g.removeAttribute('display');}else{g.setAttribute('display','none');}
    });
    document.querySelectorAll('button[data-layer]').forEach(function(b){
      b.setAttribute('aria-pressed', vis[b.getAttribute('data-layer')]?'true':'false');
    });
    phoneLabels();
  }
  document.querySelectorAll('button[data-layer]').forEach(function(b){
    b.addEventListener('click',function(){var k=b.getAttribute('data-layer');vis[k]=!vis[k];apply();});
  });
  var heads=${JSON.stringify(heads.map((h, i) => ({ full: h.title, short: h.short || h.title, stars: visible[i].kind === 'stelle' })))};
  var combinedTitle=${combinedTitle.toString()};
  var region='0', zoomLevel='1', steps=${JSON.stringify(zoomSteps)};
  // Oggetti spuntati: si vedono insieme sulla foto e nel report.
  var on=${JSON.stringify(on)};
  function showSvgs(){
    document.querySelectorAll('svg.ov').forEach(function(el){
      var when=el.getAttribute('data-when'),fits=!when||when.split(',').every(function(w){w=w.split(':');return !!on[Number(w[0])]===(w[1]==='1');});
      el.style.display=(fits&&on[Number(el.getAttribute('data-region'))]&&el.getAttribute('data-zoom')===zoomLevel)?'':'none';
    });
    phoneLabels();
  }
  // Telefono: scritte a grandezza leggibile sullo schermo. A foto intera solo i nomi, e se
  // due si coprono ne resta uno; ingrandendo compaiono gli altri e la seconda riga.
  var wasPhone=false;
  // Computer: i nomi che si coprono si spostano di poco o si nascondono; quelli degli oggetti
  // secondari compaiono ingrandendo.
  var minorOf=${minorOf.toString()},info=${safeJson(visible.map(minorInfo))};
  function tidyLabels(){
    // Una sola scala: quella della nebulosa più grande tra gli oggetti scelti.
    var bars=Array.prototype.slice.call(document.querySelectorAll('svg.ov g.sb')).filter(function(g){return g.closest('svg').style.display!=='none';});
    var top=bars.slice().sort(function(p,q){return q.getAttribute('data-rank')-p.getAttribute('data-rank');})[0];
    bars.forEach(function(g){g.style.display=g===top?'':'none';});
    var minor=minorOf(info.filter(function(x){return on[x.i];})),all=[];
    document.querySelectorAll('svg.ov').forEach(function(svg){
      if(svg.style.display==='none')return;
      var i=Number(svg.getAttribute('data-region')),small=minor.indexOf(i)>=0;
      svg.querySelectorAll('g[data-layer]').forEach(function(g){
        if(g.getAttribute('display')==='none')return;
        var nome=g.getAttribute('data-layer')==='nome';
        g.querySelectorAll('g.lb').forEach(function(el){
          el.style.display='';el.removeAttribute('transform');
          if(small&&zoomLevel==='1'){el.style.display='none';return;}
          all.push({el:el,small:small,rank:(small?1e6:0)+(nome?0:1e5)-info[i].a});
        });
      });
    });
    if(phone.matches)return;
    all.sort(function(p,q){return p.rank-q.rank;});
    all.forEach(function(x){if(!x.el._b||!x.el._b.width)x.el._b=x.el.getBBox();});
    var taken=[];
    all.forEach(function(x){
      var b=x.el._b,step=b.height*.55,ok=false;
      for(var j=0;j<=(x.small?6:16)&&!ok;j++){
        var dy=Math.ceil(j/2)*(j%2?step:-step),y=b.y+dy;
        if(y<0||y+b.height>${size.height})continue;
        if(!taken.some(function(q){return b.x<q[2]&&q[0]<b.x+b.width&&y<q[3]&&q[1]<y+b.height;})){
          ok=true;taken.push([b.x,y,b.x+b.width,y+b.height]);if(dy)x.el.setAttribute('transform','translate(0 '+dy+')');
        }
      }
      if(!ok)x.el.style.display='none';
    });
  }
  function phoneLabels(){
    tidyLabels();
    if(!phone.matches&&!wasPhone)return;
    wasPhone=phone.matches;
    var pic=document.getElementById('pic'),k=zoomApi?zoomApi.scale():1,u=1/((pic.clientWidth||1)/${size.width}*k),taken=[];
    function set(t,fs,x,y,show){t.setAttribute('font-size',fs);t.setAttribute('x',x);t.setAttribute('y',y);if(t.hasAttribute('stroke-width'))t.setAttribute('stroke-width',fs/4);t.style.display=show?'':'none';}
    document.querySelectorAll('svg.ov').forEach(function(svg){
      if(svg.style.display==='none')return;
      svg.querySelectorAll('g[data-layer]').forEach(function(g){
        if(g.getAttribute('display')==='none')return;
        var ts=Array.prototype.slice.call(g.querySelectorAll('text')).filter(function(t){var l=t.closest('g.lb,g.sb');return !l||l.style.display!=='none';});
        ts.forEach(function(t){if(!t._o)t._o={x:Number(t.getAttribute('x')),y:Number(t.getAttribute('y')),fs:Number(t.getAttribute('font-size'))};});
        for(var i=0;i<ts.length;i+=2){
          var a=ts[i],b=ts[i+1],anc=a.getAttribute('text-anchor');
          if(!wasPhone){[a,b].forEach(function(t){set(t,t._o.fs,t._o.x,t._o.y,true);});continue;}
          if(!anc){[a,b].forEach(function(t){set(t,Math.max(t._o.fs,11*u),t._o.x,t._o.y,true);});continue;} // barra di scala
          var s1=ts[i+2],s2=ts[i+3],sub=s1&&s1.getAttribute('font-weight')!=='600'&&s1.getAttribute('text-anchor')===anc&&s1._o.x===a._o.x&&s1._o.y>a._o.y,more=sub&&k>1.8;
          var fs=12.5*u,fs2=11.5*u,pad=4*u,y=a._o.y,x=a._o.x;
          set(a,fs,x,y,true);set(b,fs,x,y,true);if(sub){set(s1,fs2,x,y,more);set(s2,fs2,x,y,more);}
          var w=Math.max(b.getComputedTextLength(),more?s2.getComputedTextLength():0),h=fs*1.15+(more?fs2*1.25:0);
          var x0=anc==='end'?x-w:x,shift=Math.max(0,pad-x0)-Math.max(0,x0+w+pad-${size.width});x+=shift;x0+=shift;
          var ok=false,tries=[0,.6,-.6,1.2,-1.2,1.8,-1.8];
          for(var j=0;j<tries.length&&!ok;j++){
            var yy=Math.min(Math.max(a._o.y+tries[j]*h,fs+pad),${size.height}-pad-(h-fs*1.15)),r=[x0,yy-fs,x0+w,yy-fs+h];
            if(!taken.some(function(q){return r[0]<q[2]&&q[0]<r[2]&&r[1]<q[3]&&q[1]<r[3];})){ok=true;y=yy;taken.push(r);}
          }
          set(a,fs,x,y,ok);set(b,fs,x,y,ok);if(sub){set(s1,fs2,x,y+fs2*1.25,ok&&more);set(s2,fs2,x,y+fs2*1.25,ok&&more);i+=2;}
        }
      });
    });
  }
  // Da due oggetti dello stesso tipo in su: spiegazione comune, confronto, schede brevi e tabella.
  var GR=${group.length || hasDist(visible) ? Gruppi.source().replace(/<\/(script)/gi, '<\\/$1') : 'null'},grAll=${safeJson(group.map((g) => ({ ...g, x: scale1(g.x), y: scale1(g.y), r: scale1(g.r) })))},grOn=[],grKey={};
  function repOf(i){return document.querySelector('div.rep[data-region="'+i+'"]');}
  function regroup(){
    if(!GR)return;
    grOn=[];
    document.querySelectorAll('.gr[data-kind]').forEach(function(box){
      var kind=box.getAttribute('data-kind'),all=grAll.filter(function(g){return g.kind===kind;}),sel=all.filter(function(g){return on[g.i];});if(sel.length<2)sel=[];
      grOn=grOn.concat(sel);
      var key=sel.map(function(g){return g.i;}).join();if(key===grKey[kind])return;
      grKey[kind]=key;
      var after=box;all.forEach(function(g){var el=repOf(g.i);after.parentNode.insertBefore(el,after.nextSibling);after=el;}); // le schede tornano al loro posto
      box.hidden=!sel.length;box.innerHTML=sel.length?GR.html(sel):'';
      GR.fill(box,repOf);
      if(SK&&sel.length)SK.markTerms(box,box.querySelectorAll('.gr-txt'),ctxs[sel[0].i].galaxy);
    });
  }
  function update(){
    document.querySelectorAll('div.rep').forEach(function(el){el.hidden=!on[Number(el.getAttribute('data-region'))];});
    regroup();
    document.querySelectorAll('input[data-region]').forEach(function(c){c.checked=!!on[Number(c.getAttribute('data-region'))];});
    var sel=heads.filter(function(h,i){return on[i];}),obj=sel.filter(function(h){return !h.stars;}); // le stelle con un nome non sono il soggetto
    document.getElementById('choose-n').textContent=(heads.length>1?sel.length+' di '+heads.length:'')+(document.getElementById('choose').open?' ▴':' ▾');
    var t=combinedTitle(obj.length?obj:sel)||${JSON.stringify(title)};
    document.getElementById('ttl').textContent=t;document.title=t+' · a.l. arcana lucis';
    showSvgs();
  }
  document.querySelectorAll('input[data-region]').forEach(function(c){
    c.addEventListener('change',function(){on[Number(c.getAttribute('data-region'))]=c.checked;update();});
  });
  document.querySelectorAll('button[data-all]').forEach(function(b){
    b.addEventListener('click',function(){var v=b.getAttribute('data-all')==='1';on=on.map(function(){return v;});update();});
  });
  var refs=${JSON.stringify(refsList)}, zoomApi=null, hlTimer=null, focusKey='';
  // Oggetto ingrandito da un nome nel testo: il nome resta evidenziato, un secondo clic torna alla foto intera.
  function markRef(key){
    focusKey=key;
    document.querySelectorAll('button.ref[data-ref]').forEach(function(b){
      var x=refOf(b);b.classList.toggle('ref-on',!!key&&!!x&&keyOf(x)===key);
    });
  }
  function keyOf(x){return Math.round(x.x)+','+Math.round(x.y);}
  function refOf(b){var box=b.closest('div.rep');var list=refs[Number(box?box.getAttribute('data-region'):0)]||refs[0]||[];return list[Number(b.getAttribute('data-ref'))];}
  var attachZoom=${Zoom ? Zoom.attachZoom.toString() : 'null'};
  if(attachZoom){zoomApi=attachZoom(document.getElementById('pic'),document.getElementById('zoomer'),function(k){
    var best=steps[0];steps.forEach(function(z){if(z<=k*1.2)best=z;});
    zoomLevel=String(best);showSvgs();if(k<=1.01&&focusKey)markRef('');
  });}
  var attachPanels=${Riquadri ? Riquadri.attachPanels.toString() : 'null'};
  if(attachPanels){
    var side=document.querySelector('aside');
    attachPanels({row:document.querySelector('.wrap'),side:side,texts:[side],bar:document.getElementById('text-size'),scrollAt:side,minSide:300,minPhoto:340});
  }
  // Telefono: comandi sotto la foto, elenco degli oggetti chiuso, e un pulsante per tornare dove si leggeva.
  var choose=document.getElementById('choose'),backTo=document.getElementById('back-to'),goBack=null;
  function layout(){
    var bar=document.querySelector('.zoom-controls'),pic=document.getElementById('pic');
    if(bar){if(phone.matches)pic.parentNode.insertBefore(bar,pic.nextSibling);else pic.appendChild(bar);}
    choose.open=!phone.matches;choose.firstElementChild.tabIndex=phone.matches?0:-1;
    if(!phone.matches)leave(null);
    phoneLabels();
  }
  /** Sul telefono la foto e il testo non stanno insieme sullo schermo. */
  function leave(text,back){goBack=back||null;backTo.classList.toggle('on',!!text);backTo.textContent=text||'';}
  function showPhoto(text,back){
    if(phone.matches){var y=window.scrollY;window.scrollTo(0,Math.max(0,document.getElementById('pic').getBoundingClientRect().top+y-12));leave(text,function(){window.scrollTo(0,y);if(back)back();});}
    else document.getElementById('pic').scrollIntoView({block:'nearest'});
  }
  backTo.addEventListener('click',function(){var f=goBack;leave(null);if(f)f();});
  choose.addEventListener('toggle',update);
  if(phone.addEventListener)phone.addEventListener('change',layout);
  window.addEventListener('resize',function(){setTimeout(phoneLabels,150);});
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button.ref[data-ref]');if(b)showRef(refOf(b));
  });
  function showRef(ref){
    if(!ref)return;
    if(zoomApi&&focusKey===keyOf(ref)&&zoomApi.scale()>1.01&&!phone.matches){zoomApi.reset();markRef('');document.getElementById('hl').innerHTML='';return;}
    if(zoomApi)zoomApi.focus(ref.x,ref.y,ref.r);
    markRef(keyOf(ref));
    var hl=document.getElementById('hl');
    hl.innerHTML='<circle cx="'+ref.x+'" cy="'+ref.y+'" r="'+ref.r+'" fill="none" stroke="#ffd166" stroke-width="'+(phone.matches?0.5:Math.max(2,${size.width}/500))+'" vector-effect="non-scaling-stroke"/>';
    clearTimeout(hlTimer);hlTimer=setTimeout(function(){hl.innerHTML='';},2700);
    showPhoto('← Torna al testo');
  }
  if(GR)GR.wire(document.querySelector('aside'),{items:function(){return grOn;},onPoint:function(g){GR.ring(document.getElementById('hl'),g,${size.width},zoomApi?zoomApi.scale():1);},onShow:function(i){showRef(grAll.find(function(g){return g.i===i;}));}});
  var SK=${schede ? schede.source.replace(/<\/(script)/gi, '<\\/$1') : 'null'}, ctxs=${safeJson(ctxList)}, names=${safeJson(visible.map((r) => r.region.name))}, field=${safeJson(fieldData)}, space=${safeJson(spaceData)};
  apply();
  update();
  layout();
  // Senza un ammasso il diagramma mostra le stelle della foto.
  if(space)space.photo=document.querySelector('#zoomer img');
  function withField(c,extra){var o=Object.assign({},c,extra||{});if(field&&!o.cluster)o.field=field;if(space)o.space=space;return o;}
  if(SK){
    var panel=SK.createDrawer(document.querySelector('aside'),{fontSize:'calc(14px*var(--tz,1))',onStar:function(s){
      var r=Math.max(12,${size.width}/70),hl=document.getElementById('hl');
      if(zoomApi)zoomApi.focus(s.x,s.y,r*2.5);
      hl.innerHTML='<circle cx="'+s.x+'" cy="'+s.y+'" r="'+r+'" fill="none" stroke="#ffd166" stroke-width="'+Math.max(0.5,${size.width}/4000)+'" vector-effect="non-scaling-stroke"/>';
      clearTimeout(hlTimer);hlTimer=setTimeout(function(){hl.innerHTML='';},6000);
      if(phone.matches)panel.close(); // il pannello coprirebbe la foto
      showPhoto('← Torna al diagramma',function(){panel.resume();});
    }});
    document.querySelectorAll('div.rep').forEach(function(el){
      var c=ctxs[Number(el.getAttribute('data-region'))];
      SK.markTerms(el,el.querySelectorAll('section p,section li'),c.galaxy);
      el.addEventListener('click',function(e){
        var g=e.target.closest('[data-diag]');
        if(g){ // stella con un nome: il suo punto tra quelle dell'ammasso, o la famiglia del suo tipo
          var n=names.indexOf(g.getAttribute('data-host')),hr=Number(g.getAttribute('data-diag')),sp=g.getAttribute('data-sp');
          if(n>=0&&hr>=0&&ctxs[n].ctx.cluster){panel.open({id:'stelle',ctx:withField(ctxs[n].ctx),select:'@'+hr});return;}
          var nm=g.getAttribute('data-star'),fi=-1;if(field)field.stars.forEach(function(s,i){if(s.n===nm)fi=i;});
          panel.open({id:'stelle',ctx:withField(c.ctx,{cluster:null,star:{name:nm,spType:sp}}),select:fi>=0?'@'+fi:sp.charAt(0)});return;
        }
        var b=e.target.closest('.sk-term');if(b)panel.open({id:b.getAttribute('data-card'),ctx:withField(c.ctx),select:b.getAttribute('data-sel')});});
    });
    document.querySelectorAll('.gr[data-kind]').forEach(function(box){box.addEventListener('click',function(e){
      var b=e.target.closest('.gr-txt .sk-term'),g=grOn.find(function(x){return x.kind===box.getAttribute('data-kind');});
      if(b&&g)panel.open({id:b.getAttribute('data-card'),ctx:withField(ctxs[g.i].ctx),select:b.getAttribute('data-sel')});
    });});
    var in3d=document.querySelector('.rep-line [data-space3d]');
    if(in3d)in3d.addEventListener('click',function(){panel.open({id:'distanze',ctx:withField({far:${safeJson(ctx0.far || [])}}),select:'3d'});});
    var line=document.querySelector('.rep-line [data-diag]');
    if(line)line.addEventListener('click',function(){panel.open({id:'stelle',ctx:withField(ctxs[0]?ctxs[0].ctx:{},{cluster:null,star:null})});});
  }
})();
</script>
</body>
</html>`;
    return new TextEncoder().encode(html);
  }

  /* ------------------------------------------------------------------ */
  /* Report da stampare (PDF)                                            */
  /* ------------------------------------------------------------------ */

  const LEGEND = {
    nome: 'Nome dal catalogo; linea tratteggiata attorno al gas trovato nella foto (arancione: alone delle nebulose planetarie).',
    stelle: 'Stelle calde che ionizzano il gas. Il cerchio più grande è la principale; tratteggiato se la distanza non è verificata. Nelle planetarie: la stella centrale (tratteggiata se nella foto non si distingue).',
    membri: 'Ammassi aperti: stelle che si muovono insieme (azzurro: calde, arancione: giganti rosse, bianco: le altre). Globulari: cerchio giallo, il nucleo; cerchio bianco tratteggiato, metà della luce dell\'ammasso. Ammassi di galassie: arancione ellittiche e lenticolari, azzurro spirali e altre, grigio tratteggiato quelle estranee.',
    ionizzata: 'Gas a bassa ionizzazione (bastano fotoni da 10–15 eV): idrogeno (H-alfa); nelle planetarie anche azoto ([NII]); nelle foto SHO e SII-OIII anche zolfo ([SII]).',
    strati: 'Gas ad alta ionizzazione: ossigeno due volte ionizzato ([OIII], servono fotoni oltre 35 eV), vicino alle stelle calde e alla stella centrale delle planetarie.',
    sincrotrone: 'Resti di supernova con una pulsar: schema della luce di sincrotrone (elettroni velocissimi nel campo magnetico). Riempie il contorno misurato ed è più intensa verso la pulsar; non è misurata dai colori.',
    getti: 'Oggetti Herbig-Haro: gas acceso dall\'urto dei getti di stelle in formazione, non dalla luce di una stella calda. Cerchio più spesso: più nodi dello stesso getto. Solo quelli che si distinguono nella foto.',
    riflessa: 'Luce delle stelle riflessa dalla polvere (non è gas ionizzato).',
    forma: 'Forma: per le regioni HII la forma compatibile (sfera di Strömgren o flusso a ventaglio); per le galassie lo schema stilizzato del tipo di Hubble, dal catalogo; per le nebulose planetarie lo schema della classe morfologica (HASH o Stanghellini & Haywood 2010).',
    polvere: 'Nebulose oscure: polvere che nasconde le stelle di fondo o si staglia su un fondo luminoso.',
    nomi: 'Stelle con un nome proprio approvato dall\'Unione Astronomica Internazionale. Posizioni dal catalogo, non misurate sulla foto.',
    asterismi: 'Figure riconoscibili di stelle. Linea continua: stelle nella foto; freccia tratteggiata: la stella vicina è fuori dalla foto.',
    puntini: 'Galassie così piccole nella foto da sembrare stelle: la posizione viene dal catalogo e in quel punto la foto registra luce.',
    scala: 'Barra di scala alla distanza della nebulosa.'
  };

  /** Riquadro attorno al contorno della regione, se la regione occupa poco della foto. */
  // Pagine di dettaglio del PDF: larghezza utile A4 (182 mm), risoluzione minima,
  // grandezza dei nomi sulla pagina e lato massimo del ritaglio incorporato.
  const DETAIL_PAGE_PT = 516;
  const DETAIL_DPI = 150;
  const DETAIL_TITLE_PT = 9;
  const DETAIL_MAX_PX = 2400;
  const DETAIL_MAX_WIDEN = 1.6;

  function detailBox(layers, width, height) {
    let c = [...(layers.nome || []), ...(layers.puntini || [])].find((el) => el.type === 'circle');
    const o = (layers.nome || []).find((el) => el.type === 'outline');
    if (!c && o) {
      // Riquadro attorno al contorno: centro e semidiagonale dell'ingombro.
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (const flat of o.paths || []) {
        for (let i = 0; i + 1 < flat.length; i += 2) {
          x0 = Math.min(x0, flat[i]); x1 = Math.max(x1, flat[i]);
          y0 = Math.min(y0, flat[i + 1]); y1 = Math.max(y1, flat[i + 1]);
        }
      }
      if (Number.isFinite(x0)) c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2.6 };
    }
    if (!c) return null;
    const side = Math.min(Math.max(c.r * 2.6, Math.min(width, height) * 0.25), Math.min(width, height));
    if (side > Math.min(width, height) * 0.6) return null;
    const x = Math.min(Math.max(c.x - side / 2, 0), width - side);
    const y = Math.min(Math.max(c.y - side / 2, 0), height - side);
    return { x, y, side };
  }

  /**
   * Pagina HTML (A4) del report da stampare in PDF.
   * @param {Object} p
   * @param {string} p.title
   * @param {HTMLImageElement} p.photo
   * @param {Object|null} p.result risultato della regione mostrata (null se nessuna)
   * @param {Object<string, boolean>} p.visibility livelli accesi
   * @param {string} [p.caption] campo e scala
   * @param {string[]} [p.notes] note e avvisi
   * @param {string} [p.intro] testo al posto del report (es. cataloghi non raggiungibili)
   * @param {{ html, css }} [p.studio] "Uno studio da leggere" (src/models/studi.js)
   * @returns {Promise<string>}
   */
  async function buildPdfHtml({ title, photo, results = [], visibility, caption, notes = [], intro = '', subtitle = '', headFor, glossary = [], groups = [], views = [], studio = { html: '', css: '' } }) {
    const layers = mergeLayers(results);
    const heads = results.map((r) => (headFor ? headFor(r) : { title: r.region.name, introHtml: '' }));
    const full = await annotatedCanvas(photo, layers, visibility, { maxSide: 2400 });
    const fullUrl = 'data:image/jpeg;base64,' + bytesToBase64(await canvasToBytes(full, 'image/jpeg', 0.9));

    // Pagina di dettaglio per ogni oggetto piccolo rispetto alla foto.
    // Qualità: il ritaglio non viene mai stampato sotto DETAIL_DPI punti per pollice.
    // Se l'oggetto è piccolo il riquadro si allarga attorno a lui (al massimo di
    // DETAIL_MAX_WIDEN volte, così resta un dettaglio); se i pixel non bastano per
    // tutta la pagina, il dettaglio si stampa più piccolo invece di sgranarsi.
    // Nel ritaglio c'è solo la foto: contorni e scritte sono ridisegnati sopra in
    // vettoriale, con caratteri di grandezza fissa sulla pagina.
    const details = [];
    const W = photo.naturalWidth; const H = photo.naturalHeight; const minDim = Math.min(W, H);
    // Oggetti raggruppati: pagina di dettaglio solo per i principali.
    const small = new Set(groups.flatMap((l) => { const big = Gruppi.details(l.map((x) => x.g)); return l.filter((x) => !big.includes(x.g)).map((x) => x.result); }));
    for (const [i, r] of results.entries()) {
      if (small.has(r)) continue;
      const box = detailBox(r.layers, W, H);
      if (!box) continue;
      const wantPx = Math.round(DETAIL_PAGE_PT / 72 * DETAIL_DPI);
      const side = Math.round(Math.min(minDim, Math.max(box.side, Math.min(wantPx, box.side * DETAIL_MAX_WIDEN))));
      const cx = box.x + box.side / 2; const cy = box.y + box.side / 2;
      const x = Math.round(Math.min(Math.max(cx - side / 2, 0), W - side));
      const y = Math.round(Math.min(Math.max(cy - side / 2, 0), H - side));
      const printPt = Math.min(DETAIL_PAGE_PT, side / DETAIL_DPI * 72);
      const out = Math.min(DETAIL_MAX_PX, side);
      const crop = document.createElement('canvas');
      crop.width = out;
      crop.height = out;
      const cctx = crop.getContext('2d');
      cctx.imageSmoothingQuality = 'high';
      cctx.drawImage(photo, x, y, side, side, 0, 0, out, out);
      // Titoli a DETAIL_TITLE_PT punti sulla pagina, qualunque sia l'ingrandimento.
      // Le annotazioni si ridisegnano con il ritaglio come "foto": le etichette
      // vengono tenute dentro i suoi bordi invece di uscire tagliate.
      const titleUnits = Math.max(12, side / 62);
      const textScale = DETAIL_TITLE_PT * side / (printPt * titleUnits);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" preserveAspectRatio="none">` +
        Overlays.renderInner(shiftLayers(r.layers, x, y), visibility, { width: side, height: side }, { textScale }) + '</svg>';
      // Ingrandimento sulla pagina rispetto alla foto intera (stampata larga DETAIL_PAGE_PT).
      const zoomRatio = (printPt / side) / (DETAIL_PAGE_PT / Math.max(W, H));
      const zoom = zoomRatio >= 1.05 ? zoomRatio : null;
      details.push({
        title: heads[i].title,
        url: 'data:image/jpeg;base64,' + bytesToBase64(await canvasToBytes(crop, 'image/jpeg', 0.92)),
        svg,
        printPt,
        note: `Ritaglio di ${side} × ${side} pixel della foto originale` + (zoom ? `, ingrandito ${zoom.toFixed(1).replace('.', ',')} volte rispetto alla foto intera.` : '.') +
          (printPt < DETAIL_PAGE_PT - 1 ? ' Stampato più piccolo per non perdere nitidezza: la foto non ha abbastanza pixel per tutta la pagina.' : '')
      });
    }

    const legend = Overlays.LAYER_DEFS
      .filter((d) => visibility[d.key] && Overlays.hasContent(layers, d.key))
      .map((d) => `<li><span class="dot" style="background:${d.color}"></span><span><b>${esc(Overlays.layerName(d, results).label)}.</b> ${esc(LEGEND[d.key] || '')}</span></li>`).join('');
    // Un solo oggetto: come prima. Più oggetti: un blocco per oggetto.
    const single = results.length === 1;
    const body = !results.length ? `<p>${esc(intro)}</p>`
      : single ? reportHtml(results[0])
        : pdfBody(results, heads, groups);
    const date = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

    return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${esc(title)} · a.l. arcana lucis</title>
<style>
@page{size:A4;margin:14mm 14mm 16mm}
*{box-sizing:border-box}
body{margin:0;color:#1a1f2b;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:10.5pt;line-height:1.45}
header{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.5px solid #1a1f2b;padding-bottom:6px;margin-bottom:10px}
h1{font-size:18pt;margin:0}header span{color:#5a6377;font-size:9pt}header img{height:6mm;margin-right:2.5mm;vertical-align:-1.4mm}
figure{margin:0 0 8px}figure img{width:100%;display:block;border-radius:4px}
figcaption{color:#5a6377;font-size:8.5pt;margin-top:4px}
h2{font-size:12.5pt;margin:12px 0 6px}h3{font-size:10.5pt;margin:8px 0 2px}
p{margin:0 0 4px}section{break-inside:avoid}ul.rep-list{margin:2px 0 4px;padding-left:16px}
ul.legend{list-style:none;padding:0;margin:4px 0 8px;columns:2;column-gap:18px;font-size:8.8pt}
ul.legend li{break-inside:avoid;margin:0 0 4px;display:flex;gap:6px;align-items:baseline}
.dot{display:inline-block;width:9px;height:9px;border-radius:9px;flex-shrink:0;border:1px solid #1a1f2b55;position:relative;top:1px}
.small{font-size:8.5pt;color:#5a6377}
.notes{margin-top:10px;padding:6px 8px;border-left:3px solid #c9a227;background:#faf6e8;font-size:8.5pt;color:#4a4330}
.detail{break-before:page}
.frame{position:relative;margin:0 auto 4px;border-radius:4px;overflow:hidden}
.frame img,.frame svg{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.frame text{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.views{break-before:page}.view{break-inside:avoid;margin:0 0 4mm}.view h2{margin:0 0 5px}.view img{display:block;margin:0 auto 6px;max-width:150mm;max-height:78mm;border-radius:4px}.view p{margin:0 0 3px;font-size:9.5pt}.view .small{font-size:8.5pt}.view-list{columns:2;column-gap:16px;font-size:8.5pt;margin:0 0 4px;padding:0;list-style:none}.view-list li{break-inside:avoid}
.also{margin:-4px 0 8px;font-size:9pt;color:#5a6377}
.obj{border-top:1px solid #d5d9e2;margin-top:10px;padding-top:2px}.obj>h2{font-size:13.5pt;margin:8px 0 4px}
.intro{margin:0 0 8px;padding:6px 10px;border-left:3px solid #3a6fd8;background:#f1f5fd}.intro h3{font-size:12pt;margin:0 0 3px}.intro a{color:#2a5bc4}
${groups.length || hasDist(results) ? Gruppi.css(true) : ''}
${studio.css}
footer{margin-top:12px;border-top:1px solid #d5d9e2;padding-top:6px;font-size:8pt;color:#5a6377}
</style>
</head>
<body>
<header><h1>${esc(title)}</h1><span><img src="${Logo.uri(true)}" alt="a.l.">arcana lucis · ${esc(date)}</span></header>
${subtitle ? `<p class="also">${esc(subtitle)}</p>` : ''}
<figure><img src="${fullUrl}" alt="${esc(title)} con le annotazioni">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>
${single ? heads[0].introHtml || '' : ''}
${legend ? `<h2>Legenda</h2><ul class="legend">${legend}</ul>` : ''}
<h2>Report</h2>
${body}
${studio.html}
${glossary.length ? `<h2>Glossario</h2><ul class="legend">${glossary.map(([t, d]) => `<li><span><b>${esc(t)}.</b> ${esc(d)}</span></li>`).join('')}</ul>` : ''}
${notes.length ? `<div class="notes">${[...new Set(notes)].map(esc).join('<br>')}</div>` : ''}
${details.map((d) => `<div class="detail"><h2>Dettaglio: ${esc(d.title)}</h2><div class="frame" style="width:${d.printPt.toFixed(1)}pt;height:${d.printPt.toFixed(1)}pt"><img src="${d.url}" alt="Dettaglio di ${esc(d.title)}">${d.svg}</div><p class="small">${esc(d.note)}</p></div>`).join('')}
<footer>Report generato con a.l. arcana lucis. I dati vengono da cataloghi astronomici professionali (fonti indicate sopra). Le forme sono indicate come "compatibili", non come misure; su foto JPG/PNG elaborate le mappe di colore sono indicative.</footer>
${views.length ? `<div class="views"><header><h1>Approfondimenti</h1><span><img src="${Logo.uri(true)}" alt="a.l.">arcana lucis · ${esc(date)}</span></header>${views.map((v) => `<div class="view"><h2>${esc(v.title)}</h2><img src="${v.url}" alt="${esc(v.title)}">${v.list.length ? `<ul class="view-list">${v.list.map(([a, b]) => `<li><b>${esc(a)}</b>: ${esc(b)}</li>`).join('')}</ul>` : ''}${v.text.map((t) => `<p>${esc(t)}</p>`).join('')}${v.read ? `<p class="small"><b>Come si legge.</b> ${esc(v.read)}</p>` : ''}</div>`).join('')}</div>` : ''}
</body>
</html>`;
  }

  return { exportImage, canvasToBytes, annotatedCanvas, thumbnail, exportInteractive, buildPdfHtml, detailBox, scaleLayers, bytesToBase64, linkify, bodyHtml, starSection, fieldLine, mergeLayers, combinedTitle };
});
