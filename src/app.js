/**
 * a.l. arcana lucis – src/app.js
 *
 * Logica dell'interfaccia. Collega:
 *  - window.al (preload.js): foto, ASTAP, cataloghi, album, salvataggi;
 *  - ALImage, ALWCS, ALHII: analisi della foto;
 *  - ALOverlays, ALExport: livelli, report ed esportazioni.
 *
 * Flusso di un'analisi:
 *  1. posizione di partenza (metadati della foto oppure nome dell'oggetto);
 *  2. plate solving con ASTAP (saltato se il FITS contiene già una soluzione);
 *  3. regioni HII nel campo (SIMBAD);
 *  4. stelle calde e distanze per ogni regione (SIMBAD, Gaia);
 *  5. verifica dell'orientamento verticale per JPG/PNG;
 *  6. modello "Regione HII" e visualizzazione.
 */
(function () {
  'use strict';

  const api = window.al;

  // Preferenze salvate quando il programma si chiamava ImageLab: si riportano una volta sola.
  try {
    for (const old of Object.keys(localStorage).filter((k) => k.startsWith('imagelab.'))) {
      const k = 'al.' + old.slice(9);
      if (localStorage.getItem(k) === null) localStorage.setItem(k, localStorage.getItem(old));
      localStorage.removeItem(old);
    }
  } catch (_) { /* preferenze non essenziali */ }
  const IMG = window.ALImage;
  const PAL = window.ALPalette;
  const COLORS_UI = window.ALColorsUI;
  const WCS = window.ALWCS;
  const SOLVER = window.ALSolver;
  const CATEGORIE = window.ALCategorie;
  const ALBUM3D = window.ALAlbum3d;
  const HII = window.ALHII;
  const DUST = window.ALDust;
  const GALAXY = window.ALGalaxy;
  const PLANETARY = window.ALPlanetary;
  const STARFORM = window.ALStarForm;
  const SNR = window.ALSNR;
  const STELLE = window.ALStelle;
  const DIST = window.ALDistanze;
  const STUDI = window.ALStudi;
  const ESPLORA = window.ALEsplora;
  const LAB = window.ALLaboratorio;
  const CLUSTERS = window.ALClusters;
  const OV = window.ALOverlays;
  const EX = window.ALExport;
  const VISTE = window.ALViste;
  const ZOOM = window.ALZoom;
  const SCHEDE = window.ALSchede;
  const GRUPPI = window.ALGruppi;

  const $ = (id) => document.getElementById(id);
  const esc = OV.esc;

  /** Numero massimo di regioni analizzate per foto (rispetto per i servizi gratuiti). */
  const MAX_REGIONS = 8;

  /**
   * Altezze del campo (gradi) da provare quando non è indicata, entro l'intervallo del database
   * D50 di ASTAP. Con passi di circa √2 bastano: B33 (1,65°) è stata risolta partendo da 1°.
   * Si comincia da 1° e ci si allarga, così i campi più comuni vengono provati per primi.
   */
  const FOV_SERIES = [1, 1.4, 0.7, 2, 0.5, 2.8, 0.35, 4, 0.25, 5.6, 8];

  /** Raggio di ricerca di ASTAP quando la posizione di partenza è nota (gradi). */
  const SEARCH_RADIUS_WITH_HINT = 5;
  /** Tipi che si chiamano di solito con il numero di Messier (M101, M13). */
  const MESSIER_KINDS = new Set(['galassia', 'planetaria', 'supernova', 'ammasso-aperto', 'ammasso-globulare']);
  const KIND_GROUPS = [['ammasso-aperto', 'Ammassi aperti'], ['ammasso-globulare', 'Ammassi globulari'], ['ammasso-galassie', 'Ammassi di galassie'], ['galassia', 'Galassie'], ['planetaria', 'Nebulose planetarie'], ['protoplanetaria', 'Nebulose protoplanetarie'], ['supernova', 'Resti di supernova'], ['formazione', 'Formazione stellare'], ['hii', 'Regioni HII'], ['riflessione', 'Nebulose a riflessione'], ['oscura', 'Nebulose oscure'], ['stelle', 'Stelle e asterismi']];

  const state = {
    settings: null,
    file: null,          // {path, name, bytes}
    image: null,         // immagine nella rappresentazione di image.js
    displayUrl: null,    // URL dell'immagine visualizzata (JPG/PNG originale, TIFF o FITS convertito)
    solution: null,
    flipY: true,
    orientFromSolver: null, // verifica dell'orientamento già fatta dal risolutore (astrometry.net)
    analysisCount: 0,       // cambia a ogni analisi: il laboratorio riparte da capo
    views: [],              // viste degli approfondimenti da mettere nel PDF, vedi shareViews
    solver: null,           // 'interno' (il riconoscitore interno; nelle analisi salvate prima del 29/12/2026 è 'ImageLab', vedi openFromAlbum), 'ASTAP', 'ASTAP (copia FITS)', 'astrometry.net' o 'FITS'
    wcs: null,
    results: [],
    regionIndex: 0,
    selected: [],     // per ogni regione visibile: spuntata (true) o no
    visibility: OV.defaultVisibility(),
    objectName: '',
    colors: { ...PAL.UNKNOWN }, // come è stata ripresa la foto (src/core/palette.js)
    colorHint: null,            // proposta o avviso dell'analisi preliminare
    starRows: null,             // stelle del catalogo in questo campo, per il laboratorio (openLab)
    photoView: null,            // dove porta il pulsante "Analisi": 'prepare' o 'analysis'
    notes: [],           // diagnostica del plate solving
    catalogNotes: [],    // diagnostica dei cataloghi (rigenerata a ogni interrogazione)
    catalogError: null,  // messaggio se i cataloghi non hanno risposto
    albumId: null,
    albumInfo: null,     // categoria dell'analisi aperta dall'album (anche scelta a mano)
    displayBlob: null,   // FITS e foto ridotte: l'immagine mostrata, da salvare nell'album
    busy: false
  };

  /* ------------------------------------------------------------------ */
  /* Interfaccia di base                                                 */
  /* ------------------------------------------------------------------ */

  function show(view) {
    if (view === 'photo') view = state.photoView || 'start';
    if (view === 'prepare' || view === 'analysis') state.photoView = view;
    $('nav-photo').hidden = !state.photoView;
    const inGuide = !$('view-guide').hidden; // un altro clic su "Approfondimenti" riporta alle copertine
    for (const el of document.querySelectorAll('.view')) el.hidden = el.id !== `view-${view}`;
    for (const b of document.querySelectorAll('.nav-btn')) {
      if (b.dataset.view === view || (b.dataset.view === 'photo' && view === state.photoView)) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    if (view === 'settings') $('btn-more').setAttribute('aria-current', 'page'); // la voce è dentro il Menu
    if (view === 'album') renderAlbum();
    if (view === 'settings') renderSettings();
    if (view === 'guide') renderGuide(inGuide);
  }

  /* ------------------------------------------------------------------ */
  /* Schede di approfondimento (src/schede.js)                           */
  /* ------------------------------------------------------------------ */

  let schedeDrawer = null;
  const isGalaxyKind = (r) => ['galassia', 'ammasso-galassie'].includes(r.kind || 'hii');

  const NEB_TYPE = { hii: 'hii', planetaria: 'pn', supernova: 'snr', riflessione: 'rif', oscura: 'osc' };
  const CLUSTER_TYPE = { 'ammasso-aperto': 'ap', 'ammasso-globulare': 'gl', 'ammasso-galassie': 'ga' };

  /** Stelle della foto misurate da Gaia, per il diagramma (null nelle analisi salvate prima). */
  const fieldStars = () => { const r = state.results.find((x) => x.kind === 'campo'); return r ? r.field : null; };

  /** Che cosa mostrare in "Nella tua foto" per un oggetto del report (null: per tutta la foto). */
  function schedaContext(res) {
    const vis = visibleResults();
    const cl = res ? (res.hr ? res : null) : vis.find((r) => r.hr && r.hr.stars.length);
    const ctx = {};
    if (cl) {
      const reg = cl.region; const short = reg.messier || reg.name;
      ctx.cluster = { short, name: reg.commonName ? `${short} (${reg.commonName})` : short, ageYears: cl.hr.ageYears, stars: cl.hr.stars };
      if (reg.commonName === 'Pleiadi') Object.assign(ctx.cluster, { name: 'M45, le Pleiadi', only: 'le Pleiadi', pleiadi: true });
      else ctx.cluster.only = short;
    }
    if (!cl && fieldStars()) ctx.field = fieldStars();
    if (res && res.mainStar && SCHEDE.parseSpectral(res.mainStar.spType)) ctx.star = res.mainStar;
    const gal = vis.filter((r) => r.kind === 'galassia' && r !== res)
      .sort((a, b) => (b.region.majorArcmin || 0) - (a.region.majorArcmin || 0));
    if (res && res.kind === 'galassia') gal.unshift(res); else ctx.noMain = true;
    ctx.galaxies = gal.map((r) => ({ i: vis.indexOf(r), name: shortName(r), hubble: r.region.hubble,
      vel: Number.isFinite(r.region.velKms) && r.region.velKms !== 0 ? r.region.velKms : null }));
    // Nebulose: prima quella del report, poi le altre dalla più grande.
    const neb = vis.filter((r) => NEB_TYPE[r.kind || 'hii'] && r !== res)
      .sort((a, b) => (b.region.majorArcmin || b.region.sizeArcmin || 0) - (a.region.majorArcmin || a.region.sizeArcmin || 0));
    if (res && NEB_TYPE[res.kind || 'hii']) { neb.unshift(res); ctx.nebulaMain = true; }
    ctx.nebulae = neb.map((r) => ({ i: vis.indexOf(r), name: shortName(r), common: r.region.commonName || '', type: NEB_TYPE[r.kind || 'hii'], candidate: !!r.region.candidate,
      star: r.mainStar && ['hii', 'riflessione'].includes(r.kind || 'hii') ? { name: r.mainStar.name, spType: r.mainStar.spType } : null }));
    // Ammassi: stesso ordine; distanza in anni luce ed età in anni, quando il catalogo le dà.
    const clu = vis.filter((r) => CLUSTER_TYPE[r.kind] && r !== res).sort((a, b) => (b.region.majorArcmin || 0) - (a.region.majorArcmin || 0));
    if (res && CLUSTER_TYPE[res.kind]) { clu.unshift(res); ctx.clusterMain = true; }
    ctx.clusters = clu.map((r) => {
      const o = r.region; const pc = o.distance && o.distance.pc ? o.distance.pc : o.kpc ? o.kpc * 1e3 : o.mpc ? o.mpc * 1e6 : 0;
      return { i: vis.indexOf(r), name: shortName(r), common: o.commonName || '', type: CLUSTER_TYPE[r.kind], ly: pc * 3.26156, years: (o.age && o.age.years) || null };
    });
    // Distanze: gli oggetti nell'ordine del report (prima il suo) e le stelle in profondità.
    const size = state.image ? { width: state.image.width, height: state.image.height } : { width: 1, height: 1 };
    const far = DIST.objects(vis, { name: knownName, ...size }); const me = res ? vis.indexOf(res) : -1;
    const big = (o) => { const g = vis[o.i].region; return g.majorArcmin || g.sizeArcmin || 0; };
    ctx.far = far.sort((a, b) => (b.i === me) - (a.i === me) || big(b) - big(a));
    // Senza stelle misurate la vista in 3D serve comunque, se c'è un oggetto della Via Lattea con una distanza.
    ctx.space = DIST.space(fieldStars(), size) || (state.image && far.some((o) => o.gal || o.ext) ? { w: size.width, h: size.height, stars: [], vague: 0 } : null);
    if (ctx.space) ctx.space.photo = $('stage-image');
    const C = PAL.describe(state.colors);
    ctx.colors = { label: C.label, mode: C.mode, pure: C.mode === 'broad' && C.galaxyColors, starsRgb: !!C.rgbStars,
      lights: C.mode === 'broad' || C.line === 'l' ? [] : [C.hasH && 'ha', C.hasO && 'o3', C.hasS && 's2'].filter(Boolean) };
    return ctx;
  }

  /** Dal diagramma alla foto: ingrandisce e cerchia la stella. */
  function focusHrStar(s) {
    if ($('view-analysis').hidden) show('analysis');
    const r = Math.max(14, state.image.width / 70);
    state.highlight = { x: s.x, y: s.y, r };
    if (state.zoom) state.zoom.focus(s.x, s.y, r * 2.5);
    renderOverlay();
    $('stage').scrollIntoView({ block: 'nearest' });
    clearTimeout(state.highlightTimer);
    state.highlightTimer = setTimeout(() => { state.highlight = null; renderOverlay(); }, 6000);
  }

  /**
   * Dalla scheda alla foto: gli oggetti scelti (indici in visibleResults) restano illuminati
   * con il loro contorno, il resto si attenua. Con [] torna tutto come prima.
   * Restituisce un avviso se qualche oggetto non ha una forma da mostrare.
   */
  function spotPhoto(ids) {
    clearTimeout(state.spotTimer);
    if (!ids.length && !state.spot) return '';
    state.spot = ids.length ? ids : null;
    if (!state.image) return '';
    if (state.spot && state.zoom && state.zoomScale > 1) state.zoom.reset(); // si vedono tutti
    renderOverlay();
    if (!state.spot) return '';
    const vis = visibleResults(); const shown = new Set(spotTargets().map((t) => t.vi));
    const miss = ids.filter((i) => vis[i] && !shown.has(i)).map((i) => shortName(vis[i]));
    return miss.length ? `Senza un contorno da mostrare nella foto: ${miss.join(', ')}.` : '';
  }

  /** Stella nominata in un testo: la foto si attenua attorno a lei per qualche secondo. */
  function spotStar(ref) {
    spotPhoto([{ name: ref.text, circle: { x: ref.x, y: ref.y, r: Math.max(ref.r, state.image.width / 27) } }]);
    $('stage').scrollIntoView({ block: 'nearest' });
    state.spotTimer = setTimeout(() => { spotPhoto([]); markRefs(''); }, 8000);
  }

  /** Dalla sezione "Approfondimenti": apre la foto; l'evidenza si spegne da sola. */
  function spotFromGuide(ids) {
    show('analysis');
    if (schedeDrawer) schedeDrawer.close();
    spotPhoto(ids);
    $('stage').scrollIntoView({ block: 'nearest' });
    state.spotTimer = setTimeout(() => spotPhoto([]), 10000);
  }

  /** Forma di ogni oggetto scelto: il contorno misurato o, se manca, il cerchio di catalogo. */
  function spotTargets() {
    const vis = visibleResults();
    return state.spot.map((vi) => {
      if (typeof vi === 'object') return vi; // una stella: { name, circle }
      const t = photoTargets().find((x) => x.what === 'region' && x.vi === vi);
      if (t || !vis[vi]) return t;
      const c = [...(vis[vi].layers.nome || []), ...(vis[vi].layers.puntini || [])].find((el) => el.type === 'circle');
      return c && { res: vis[vi], vi, circle: { x: c.x, y: c.y, r: c.r } };
    }).filter(Boolean);
  }

  function spotSvg(textScale) {
    const W = state.image.width; const H = state.image.height; const T = spotTargets();
    if (!T.length) return '';
    const f = (x) => Math.round(x * 10) / 10;
    const shape = (t) => (t.polys ? `<path d="${t.polys.map((p) => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`).join('')}"/>`
      : `<circle cx="${f(t.circle.x)}" cy="${f(t.circle.y)}" r="${f(Math.max(t.circle.r, W / 90))}"/>`);
    const all = T.map(shape).join(''); const w = Math.max(2, W / 450) * textScale; const size = (W / 62) * textScale;
    const labels = T.map((t) => {
      const r = t.polys ? 0 : Math.max(t.circle.r, W / 90);
      const ys = t.polys ? t.polys.flat().map((p) => p[1]) : [t.circle.y - r];
      const xs = t.polys ? t.polys.flat().map((p) => p[0]) : [t.circle.x];
      const top = Math.min(...ys); const name = esc(t.name || shortName(t.res)); const half = name.length * size * 0.3;
      const x = Math.min(W - half - size / 2, Math.max(half + size / 2, (Math.min(...xs) + Math.max(...xs)) / 2));
      return `<text x="${f(x)}" y="${f(top > size * 1.6 ? top - size * 0.5 : top + size * 1.4)}" text-anchor="middle" font-size="${f(size)}" font-weight="600" fill="#ffd166" stroke="#05070d" stroke-width="${f(size / 5)}" paint-order="stroke">${name}</text>`;
    }).join('');
    return `<mask id="spot-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${all}</g></mask>` +
      `<g pointer-events="none"><rect width="${W}" height="${H}" fill="#03050b" fill-opacity="0.68" mask="url(#spot-mask)"/>` +
      `<g fill="none" stroke-linejoin="round"><g stroke="#05070d" stroke-width="${f(w * 2.2)}">${all}</g><g stroke="#ffd166" stroke-width="${f(w)}">${all}</g></g>${labels}</g>`;
  }

  /* Viste degli approfondimenti da portare nel PDF o da salvare come immagine (src/report/viste.js) */

  const shareViews = {
    formats: Object.entries(VISTE.FORMATS).map(([f, v]) => [f, v[0]]),
    has: (key) => state.views.some((v) => v.key === key),
    count: () => state.views.length,
    svg: VISTE.fromSvg,
    async toggle(shot) {
      if (this.has(shot.key)) { state.views = state.views.filter((v) => v.key !== shot.key); return; }
      const v = await VISTE.forPdf(shot); if (!this.has(v.key)) state.views.push(v);
    },
    save: (shot, format) => guard(async () => {
      const bytes = await EX.canvasToBytes(await VISTE.compose(shot, format), 'image/png');
      const what = shot.title.replace(/[^\p{L}\p{N} ]/gu, '').trim().replace(/\s+/g, '-').toLowerCase();
      const saved = await api.exportFile({ suggestedName: `${what}-${format}.png`, bytes, filters: [{ name: 'Immagine PNG', extensions: ['png'] }] });
      if (saved) { toast('Immagine salvata.', true); log('info', `Vista salvata come immagine: ${typeof saved === 'string' ? saved : what}`); }
    })
  };

  /** "Salva come immagine" sotto un grafico del report: il primo clic mostra i formati. */
  function graphImage(btn) {
    const cf = btn.closest('.cf');
    if (!btn.dataset.graph) { const s = btn.nextElementSibling; s.hidden = !s.hidden; btn.setAttribute('aria-expanded', String(!s.hidden)); return; }
    if (cf.querySelector('.cf-plot').hidden) { toast('Questa è la tabella: scegli prima un grafico.'); return; }
    const svg = cf.querySelector('.cf-plot svg'); const big = cf.parentNode.querySelector('.cf-big'); const block = cf.closest('.res-block');
    const tab = cf.querySelector('.cf-tabs [aria-pressed="true"]').textContent;
    const res = block && visibleResults()[Number(block.dataset.res)];
    const legend = [...cf.querySelectorAll('.cf-bar span > svg')].map((s) => [s.querySelector('circle').getAttribute('fill'), s.parentNode.textContent]);
    shareViews.save({ kind: 'grafico', edge: true, legend, title: big ? `${res ? knownName(res) : 'Distanza'}: le misure della distanza` : 'Le galassie della foto a confronto',
      line: big ? big.textContent.trim().replace(/\s+(?=\d[\d,]*( ±|\s*parsec))/, ' · ') : tab, take: VISTE.fromSvg(svg) }, btn.dataset.graph);
  }

  /** Prima del PDF: quali viste includere. null se si annulla. */
  async function chooseViews() {
    const kinds = new Set(state.views.map((v) => v.kind)); const ctx = schedaContext(null); const stars = exploreStars(mainTyped()) ? { ...ctx, cluster: null, field: fieldStars() } : ctx;
    const others = (await Promise.all(SCHEDE.photoViews(document.body, ctx, stars, shareViews, VISTE.forPdf))).filter((v) => !kinds.has(v.kind));
    return state.views.length || others.length ? VISTE.choose(state.views, others) : [];
  }

  function openScheda(id, res, select, star = null) {
    if (!schedeDrawer) schedeDrawer = SCHEDE.createDrawer(document.querySelector('.analysis .side'), { onStar: focusHrStar, onSpot: spotPhoto, onChange: markExplore, share: shareViews });
    const ctx = schedaContext(res);
    if (star) ctx.star = star;
    schedeDrawer.open({ id, ctx, select });
  }

  /* Riquadri "Esplora questa foto" sotto la foto (src/esplora.js) */

  const CARD_OF = (kind) => (kind === 'galassia' ? 'galassie' : CLUSTER_TYPE[kind] ? 'ammassi' : NEB_TYPE[kind] ? 'nebulose' : '');

  /** L'oggetto più grande in cielo di cui esiste una scheda sui tipi. */
  function mainTyped() {
    const size = (r) => r.region.majorArcmin || r.region.sizeArcmin || 0;
    return visibleResults().filter((r) => CARD_OF(r.kind || 'hii')).sort((a, b) => size(b) - size(a))[0] || null;
  }

  /** Diagramma: le stelle dell'ammasso solo se è lui il soggetto, altrimenti quelle di tutta la foto (null: scelta normale). */
  function exploreStars(main) {
    return fieldStars() && !(main && main.hr) ? state.results.find((x) => x.kind === 'campo') : null;
  }

  function renderExplore() {
    const row = $('esplora');
    row.hidden = !(state.wcs && state.image);
    if (row.hidden) { document.querySelector('.analysis').style.setProperty('--esp', '0px'); return; }
    const ctx = schedaContext(null); const main = mainTyped(); const own = exploreStars(main);
    if (own) Object.assign(ctx, { cluster: null, field: fieldStars() });
    row.innerHTML = ESPLORA.html(ESPLORA.cards({ ctx, space: SCHEDE.view3d(ctx), farText: SCHEDE.farText, lab: state.starRows ? labStars().length : null,
      type: main && { card: CARD_OF(main.kind || 'hii'), name: knownName(main), what: kindText(main) } }), '');
    markExplore();
    fitExplore();
  }

  function fitExplore() {
    if ($('esplora').hidden || $('view-analysis').hidden) return;
    const row = document.querySelector('.analysis'); const img = $('stage-image');
    const one = window.innerWidth <= 1000; // colonna unica: la pagina scorre, l'altezza non manca
    const wide = one ? $('esplora').parentElement.clientWidth : row.clientWidth - 18 - 18 - 300; // margini, testo al minimo
    ESPLORA.fit($('esplora'), row, img.naturalWidth / img.naturalHeight || 1.5, one ? 1e5 : window.innerHeight - 140, wide);
  }

  /** Il riquadro della scheda aperta resta acceso. */
  function markExplore() {
    const now = schedeDrawer ? schedeDrawer.now() : ''; const key = TIPI.includes(now) ? 'tipi' : now;
    for (const b of $('esplora').querySelectorAll('[data-esp]')) {
      const on = b.dataset.esp === key && (key !== 'tipi' || now === CARD_OF((mainTyped() || {}).kind || 'hii'));
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
  const TIPI = ['galassie', 'nebulose', 'ammassi'];

  function exploreAction(key) {
    if (key === 'lab') { guard(openLab); return; }
    if (key === 'distanze') openScheda('distanze', null, 'quanto');
    else if (key === '3d') openScheda('distanze', null, '3d');
    else if (key === 'stelle') openScheda('stelle', exploreStars(mainTyped()));
    else if (key === 'spettro') openScheda('spettro', null);
    else { const main = mainTyped(); if (main) openScheda(CARD_OF(main.kind || 'hii'), main); }
  }

  /* Nerd Lab, il laboratorio delle stelle (src/laboratorio.js) */

  let lab = null;
  /** Senza una foto analizzata, o senza stelle, la sezione spiega che cosa serve. */
  function labEmpty(why) {
    labPart('lab-empty'); $('lab-why').textContent = why; show('lab');
  }
  function labPart(id) { for (const k of ['lab-root', 'lab-empty', 'lab-guide']) $(k).hidden = k !== id; }

  const saveStarTable = (name, text) => guard(async () => {
    const saved = await api.exportFile({ suggestedName: `${name}-stelle.csv`, bytes: new TextEncoder().encode(text), filters: [{ name: 'Tabella CSV (Excel)', extensions: ['csv'] }] });
    if (saved) { toast('Tabella salvata.', true); log('info', `Tabella del Nerd Lab salvata${typeof saved === 'string' ? `: ${saved}` : ''}`); }
  });

  /* Guida del Nerd Lab (src/nerd-guida.js): da sola alla prima visita, poi con il pulsante "Tutorial". */
  let labGuide = null; let afterGuide = null; let guideSeen = false; // guideSeen: anche se localStorage non funziona
  function labGuideDue() { try { return !guideSeen && localStorage.getItem('al.nerdLabGuida') !== 'vista'; } catch (_) { return !guideSeen; } }
  /** mode: l'esperimento da aprire quando si chiude la guida. */
  function openLabGuide(mode = null) {
    afterGuide = mode; guideSeen = true; try { localStorage.setItem('al.nerdLabGuida', 'vista'); } catch (_) { /* si rivedrà al prossimo avvio */ }
    if (!labGuide) {
      labGuide = window.ALNerdGuida.create($('lab-guide'), {
        onOpen: () => guard(openPhoto), onAlbum: () => show('album'), onClose: () => guard(() => openLab(afterGuide)),
        // Il report PDF è quello della foto aperta: l'esempio non ci entra.
        makeLab: (box, more) => LAB.create(box, { ...more, saveTable: (mode, text) => saveStarTable('esempio-m13', text),
          share: { formats: shareViews.formats, has: () => false, save: shareViews.save, toggle: async () => { toast('È un esempio: con una tua foto, questa vista finisce in fondo al suo report PDF.'); } } })
      });
    }
    labPart('lab-guide'); show('lab'); labGuide.show();
  }

  /* Guida di primo avvio (src/guida-avvio.js): da sola la prima volta, poi con il pulsante "Tutorial" in Inizio. */
  let tour = null; let tourFile = null; let tourDone = null; // la foto di esempio aperta dalla guida, e se è già analizzata
  function tourDue() { try { return localStorage.getItem('al.guidaAvvio') !== 'vista'; } catch (_) { return false; } }
  function openTour() {
    if (state.busy) { toast('C\'è un\'analisi in corso: apri il tutorial quando ha finito.', true); return; }
    try { localStorage.setItem('al.guidaAvvio', 'vista'); } catch (_) { /* si rivedrà solo con il pulsante */ }
    const ready = (what) => !!tourFile && state.file === tourFile && (what === 'open' || tourDone === tourFile);
    if (!tour) {
      tour = window.ALGuidaAvvio.create({
        show, ready, stop: requestCancel, openPhoto: () => guard(openPhoto),
        openExample: async () => {
          await guard(async () => { await openPhoto(api.image.example); prepareColors.set(PAL.make('rgb')); tourFile = state.file; });
          return ready('open');
        },
        analyze: async () => { await analyze(); if (state.photoView === 'analysis') tourDone = tourFile; return ready('done'); }
      });
    }
    tour.start();
  }
  const labStars = () => STELLE.lab({ wcs: state.wcs, img: state.image, rows: state.starRows });
  /** mode: l'esperimento da aprire (vedi laboratorio.js); null: quello lasciato l'ultima volta. */
  async function openLab(mode = null) {
    if (labGuideDue()) { openLabGuide(mode); return; }
    if (!state.wcs || !state.image || state.photoView !== 'analysis') { labEmpty('Per iniziare serve una foto analizzata: aprine una nuova, oppure una già salvata nell\'album.'); return; }
    const field = state.wcs.fieldInfo(); const img = state.image;
    // Analisi aperte dall'album: le stelle non sono salvate, si rileggono dal catalogo interno.
    if (!state.starRows) state.starRows = await api.catalog.labStars(field.center, field.radiusDeg);
    const stars = labStars();
    if (!stars.length) { labEmpty('Nella foto aperta non c\'è nessuna stella abbastanza luminosa per il catalogo interno. Prova con un\'altra foto.'); return; }
    // Raggio: quello di catalogo per gli aperti, sei volte quello di metà della luce per i globulari.
    const clusters = state.results.filter((r) => r.visible && ['ammasso-aperto', 'ammasso-globulare'].includes(r.kind)).map((r) => {
      const g = r.region; const p = state.wcs.skyToPixel(g.raDeg, g.decDeg); const pc = g.distance ? g.distance.pc : g.kpc ? g.kpc * 1000 : null;
      return p && pc ? { name: knownName(r), pc, ebv: g.ebv || 0, age: g.age ? g.age.years : null, x: p.x, y: p.y, r: state.wcs.arcsecToPixels(g.halfArcmin ? g.halfArcmin * 360 : (g.majorArcmin || 10) * 30) } : null;
    }).filter(Boolean).sort((a, b) => b.r - a.r);
    if (!lab) {
      lab = LAB.create($('lab-root'), { share: shareViews, back: () => show('analysis'), help: () => openLabGuide(), saveTable: (mode, text) => saveStarTable(baseName(), text) });
    }
    labPart('lab-root'); show('lab');
    // Stessa foto e stesse stelle: si ritrova il laboratorio com'era.
    await lab.open({ id: `${state.displayUrl}|${state.analysisCount}`, stars, url: state.displayUrl, width: img.width, height: img.height, name: mainTyped() ? knownName(mainTyped()) : state.objectName, clusters });
    if (mode) lab.setMode(mode);
  }

  /** Stella con un nome: il suo punto tra quelle dell'ammasso, altrimenti la famiglia del suo tipo. */
  function openStarDiagram({ diag, host, star, sp }) {
    const cl = host && Number(diag) >= 0 ? visibleResults().find((r) => r.hr && r.region.name === host) : null;
    if (cl) { openScheda('stelle', cl, `@${diag}`); return; }
    const own = visibleResults().find((r) => r.kind === 'stelle') || null;
    const k = star && fieldStars() ? fieldStars().stars.findIndex((s) => s.n === star) : -1;
    if (k >= 0) { openScheda('stelle', own, `@${k}`); return; }
    if (!star) { openScheda('stelle', null); return; } // tutte le stelle della foto
    openScheda('stelle', own, sp.charAt(0), { name: star, spType: sp });
  }

  /** Sezione "Approfondimenti" del menu: copertine e schede (src/guida.js), anche senza una foto aperta. */
  let guide = null;
  function renderGuide(toHome) {
    if (!guide) {
      guide = window.ALGuida.create($('guide-root'), {
        schede: SCHEDE, onStar: focusHrStar, onSpot: spotFromGuide, onLab: (mode) => guard(() => openLab(mode)),
        context: () => (state.wcs && state.photoView === 'analysis' ? schedaContext(null) : {})
      });
    }
    guide.show(toHome);
  }

  let toastTimer = null;
  function toast(message, ok = false) {
    const t = $('toast');
    t.textContent = message;
    t.classList.toggle('ok', ok);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ok ? 3500 : 7000);
  }

  function setChips(chips) {
    $('status-chips').innerHTML = chips.map((c) => `<span class="chip ${c.kind || ''}">${esc(c.text)}</span>`).join('');
  }

  let prepareColors = null; // menu dei colori nella preparazione
  let reportColors = null;  // menu dei colori nel report

  /** Esegue un'azione mostrando gli errori invece di interrompere l'app. */
  async function guard(fn) {
    try {
      await fn();
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      log('error', msg);
      toast(msg);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Registro delle azioni (pannello "Registro", Ctrl+L)                 */
  /* ------------------------------------------------------------------ */

  const LOG_MAX = 3000;
  const LOG_LEVEL = { info: '', warn: 'AVVISO', error: 'ERRORE' };
  const logState = { entries: [], unseen: 0, last: '' };

  const logTime = (t) => new Date(t).toLocaleTimeString('it-IT', { hour12: false });
  const logLine = (e) => `${logTime(e.t)}  ${LOG_LEVEL[e.level] ? LOG_LEVEL[e.level] + '  ' : ''}${e.source ? e.source + ': ' : ''}${e.text}`;

  function logPasses(e) {
    const f = $('log-filter').value;
    return f === 'all' || (f === 'warn' ? e.level !== 'info' : e.level === 'error');
  }

  /**
   * Scrive una riga nel registro.
   * @param {'info'|'warn'|'error'} level
   * @param {string} text
   * @param {string} [source] chi la scrive: a.l. arcana lucis, ASTAP, Cataloghi…
   */
  function log(level, text, source = 'a.l. arcana lucis', t = Date.now(), extra = {}) {
    const key = `${level}|${source}|${text}`;
    if (key === logState.last && !extra.saved) return; // niente righe identiche consecutive
    logState.last = key;
    const e = { t, level, source, text: String(text), ...extra };
    logState.entries.push(e);
    if (logState.entries.length > LOG_MAX) logState.entries.splice(0, logState.entries.length - LOG_MAX);
    if (!$('log-panel').hidden) appendLogRow(e);
    else if (level !== 'info') { logState.unseen++; updateLogBadge(); }
  }

  function logRowHtml(e) {
    return `<div class="log-row ${e.level}${e.saved ? ' saved' : ''}"><span class="log-t">${logTime(e.t)}</span>` +
      `<span class="log-src">${esc(e.source || '')}</span><span class="log-msg">${esc(e.text)}</span></div>`;
  }

  function appendLogRow(e) {
    if (!logPasses(e)) return;
    const list = $('log-list');
    const empty = list.querySelector('.log-empty');
    if (empty) empty.remove();
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.insertAdjacentHTML('beforeend', logRowHtml(e));
    while (list.childElementCount > LOG_MAX) list.firstElementChild.remove();
    if (atEnd) list.scrollTop = list.scrollHeight;
  }

  function renderLog() {
    const list = $('log-list');
    const rows = logState.entries.filter(logPasses);
    list.innerHTML = rows.length ? rows.map(logRowHtml).join('') : '<p class="log-empty">Nessuna riga da mostrare.</p>';
    list.scrollTop = list.scrollHeight;
  }

  function updateLogBadge() {
    for (const b of [$('log-badge'), $('more-badge')]) { // anche accanto a Menu, che di solito è chiuso
      b.hidden = !logState.unseen;
      b.textContent = logState.unseen > 99 ? '99+' : String(logState.unseen);
    }
  }

  /** Menu a discesa in alto (Impostazioni, Registro, Manuale, versione). */
  function toggleMore(open = $('more-panel').hidden) {
    $('more-panel').hidden = !open;
    $('btn-more').setAttribute('aria-expanded', String(open));
  }

  function bindMore() {
    $('btn-more').addEventListener('click', () => toggleMore());
    // Si chiude scegliendo una voce, cliccando altrove, uscendo con la tastiera o con Esc.
    document.addEventListener('click', (e) => { if (!e.target.closest('#nav-more') || e.target.closest('.more-item')) toggleMore(false); }, true);
    $('nav-more').addEventListener('focusout', (e) => { if (e.relatedTarget && !$('nav-more').contains(e.relatedTarget)) toggleMore(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || $('more-panel').hidden) return;
      e.stopPropagation(); toggleMore(false); $('btn-more').focus();
    }, true);
    if (state.settings && state.settings.version) $('app-version').textContent = `a.l. arcana lucis · versione ${state.settings.version}`;
  }

  function toggleLog(open = $('log-panel').hidden) {
    $('log-panel').hidden = !open;
    $('btn-log').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('log-open', open);
    if (open) {
      logState.unseen = 0;
      updateLogBadge();
      renderLog();
    }
  }

  function setLogHeight(h) {
    const v = Math.round(Math.min(window.innerHeight * 0.7, Math.max(120, h)));
    document.documentElement.style.setProperty('--log-h', `${v}px`);
    try { localStorage.setItem('al.logHeight', String(v)); } catch (_) { /* preferenza non essenziale */ }
  }

  /** Testo del registro per Copia e Salva: le righe visibili con il filtro scelto. */
  const logText = () => logState.entries.filter(logPasses).map(logLine).join('\n');

  function bindLog() {
    try {
      const h = Number(localStorage.getItem('al.logHeight'));
      if (h) setLogHeight(h);
    } catch (_) { /* altezza predefinita */ }
    api.log.onEntry((e) => log(e.level, e.text, e.source, e.t));
    $('btn-log').addEventListener('click', () => toggleLog());
    $('log-close').addEventListener('click', () => toggleLog(false));
    $('log-filter').addEventListener('change', renderLog);
    $('log-clear').addEventListener('click', () => { logState.entries = []; logState.last = ''; renderLog(); });
    $('log-copy').addEventListener('click', () => guard(async () => {
      await navigator.clipboard.writeText(logText());
      toast('Registro copiato negli appunti.', true);
    }));
    $('log-save').addEventListener('click', () => guard(async () => {
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
      const bytes = new TextEncoder().encode(logText() + '\n');
      const saved = await api.exportFile({ suggestedName: `arcana-lucis-registro-${stamp}.txt`, bytes,
        filters: [{ name: 'Testo', extensions: ['txt'] }] });
      if (saved) toast('Registro salvato.', true);
    }));
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); toggleLog(); }
      if (e.key === 'Escape' && !$('log-panel').hidden && $('log-panel').contains(document.activeElement)) toggleLog(false);
    });
    // Ridimensionamento: trascinando il bordo superiore o con le frecce.
    const grip = $('log-resize');
    grip.addEventListener('pointerdown', (e) => {
      grip.setPointerCapture(e.pointerId);
      const move = (ev) => setLogHeight(window.innerHeight - ev.clientY);
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('keydown', (e) => {
      const cur = $('log-panel').getBoundingClientRect().height;
      if (e.key === 'ArrowUp') { e.preventDefault(); setLogHeight(cur + 24); }
      if (e.key === 'ArrowDown') { e.preventDefault(); setLogHeight(cur - 24); }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Interruzione dell'analisi                                           */
  /* ------------------------------------------------------------------ */

  let cancelRequested = false;
  /** Lascia respirare l'interfaccia (e il pulsante Interrompi) prima dei calcoli lunghi. */
  const tick = () => new Promise((r) => setTimeout(r, 0));

  function cancelErr() {
    const e = new Error('Analisi interrotta.');
    e.cancelled = true;
    return e;
  }

  function checkCancel() {
    if (cancelRequested) throw cancelErr();
  }

  const isCancel = (e) => !!(e && (e.cancelled || cancelRequested));

  async function requestCancel() {
    if (!state.busy || cancelRequested) return;
    cancelRequested = true;
    const b = $('btn-stop');
    b.disabled = true;
    b.textContent = 'Interruzione…';
    log('warn', 'Interruzione richiesta: fermo il passo in corso.');
    try { await api.analysis.cancel(); } catch (_) { /* il controllo tra un passo e l'altro basta */ }
  }

  /* ------------------------------------------------------------------ */
  /* Apertura della foto                                                 */
  /* ------------------------------------------------------------------ */

  function mimeFor(name) {
    const ext = name.toLowerCase().split('.').pop();
    return ext === 'png' ? 'image/png' : 'image/jpeg';
  }

  /** Copia a 8 bit dei pixel così come sono (TIFF e FITS: il browser non li mostra da sé). */
  function rawDisplayData(image) {
    const n = image.width * image.height;
    const data = new Uint8ClampedArray(n * 4);
    const [r, g, b] = image.channels.length >= 3 ? image.channels : [image.channels[0], image.channels[0], image.channels[0]];
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      data[j] = r[i] * 255; data[j + 1] = g[i] * 255; data[j + 2] = b[i] * 255; data[j + 3] = 255;
    }
    return { width: image.width, height: image.height, data };
  }

  /** Nome del formato per registro e avvisi. */
  function formatLabel(image) {
    return image.format === 'tiff' ? 'TIFF' : image.source === 'raster' ? 'JPG/PNG' : 'FITS';
  }

  /** Avviso sulle misure di colore. */
  function colorChip(image) {
    return { text: `${formatLabel(image)}${image.stretched ? ' schiarito in automatico' : ''}: misure di colore indicative`, kind: 'warn' };
  }

  /**
   * URL visualizzabile: il file originale per JPG/PNG (la versione ridotta, se è molto
   * grande); per TIFF e FITS i pixel usati anche per l'analisi (i FITS non elaborati sono
   * già schiariti da core/image.js).
   */
  async function displayUrlFor(file, image) {
    const picture = image.source === 'raster' && image.format !== 'tiff';
    const small = image.source === 'raster' && image.reduced > 1;
    if (picture && !small) return URL.createObjectURL(new Blob([file.bytes], { type: mimeFor(file.name) }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (picture) {
      // Dal file, così il browser applica il profilo colore della foto.
      const bitmap = await createImageBitmap(new Blob([file.bytes], { type: mimeFor(file.name) }));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, image.width, image.height);
      bitmap.close();
    } else {
      const s = rawDisplayData(image);
      ctx.putImageData(new ImageData(s.data, s.width, s.height), 0, 0);
    }
    const blob = await new Promise((resolve) => (small ? canvas.toBlob(resolve, 'image/jpeg', 0.95) : canvas.toBlob(resolve, 'image/png')));
    if (!blob) throw new Error('La foto è troppo grande per essere mostrata.');
    if (small || image.source === 'fits') state.displayBlob = blob;
    return URL.createObjectURL(blob);
  }

  function setPhotoSources(url) {
    $('prepare-image').src = url;
    $('stage-image').src = url;
  }

  function waitForImage(img) {
    if (img.complete && img.naturalWidth) return Promise.resolve();
    return new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Impossibile mostrare la foto.'));
    });
  }

  /** @param {Object} [rec] analisi salvata nell'album: la foto si apre alle stesse dimensioni. */
  async function loadFile(file, rec) {
    const image = await IMG.openImage(file.name, file.bytes, { width: rec && rec.width });
    state.displayBlob = null;
    if (state.displayUrl) URL.revokeObjectURL(state.displayUrl);
    state.file = file;
    state.image = image;
    state.displayUrl = await displayUrlFor(file, image);
    state.results = [];
    state.starRows = null;
    state.views = [];
    if (rec && rec.source === 'fits' && image.source !== 'fits') {
      // FITS salvato nell'album in versione ridotta: resta un FITS, con i suoi dati.
      Object.assign(image, { source: 'fits', format: undefined, stretched: rec.stretched || null, meta: { ...image.meta, ...(rec.imageMeta || {}) } });
    } else if (rec && rec.reducedFrom) {
      // Foto salvata in versione ridotta: data e dati di ripresa vengono dall'originale.
      image.meta = { ...image.meta, ...(rec.imageMeta || {}) };
      image.reducedFrom = rec.reducedFrom;
    }
    state.netChecked = null;
    state.albumId = null;
    state.albumInfo = null;
    setPhotoSources(state.displayUrl);
    $('file-name').textContent = file.name;
    log('info', `Foto aperta: ${file.name} (${image.width} × ${image.height} pixel, ${formatLabel(image)}${image.meta && image.meta.bitDepth ? ` a ${image.meta.bitDepth} bit` : ''}${image.meta && image.meta.wcs ? ', con soluzione astrometrica' : ''})`);
    if (image.reduced > 1) log('info', `Foto grande (${image.originalWidth} × ${image.originalHeight} pixel): ridotta di ${image.reduced.toLocaleString('it-IT', { maximumFractionDigits: 1 })} volte per l'analisi. Il file originale non cambia.`);
    if (image.stretched) log('info', 'FITS non elaborato: schiarito in automatico, con i colori pareggiati sulle stelle.');
    return image;
  }

  /** Sotto la casella del nome: un avviso e, se ci sono, i nomi da scegliere con un clic. */
  function showNames(text = '', list = []) {
    const box = $('name-help'); box.hidden = !text; box.textContent = text;
    for (const n of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ref'; b.textContent = n.label;
      b.addEventListener('click', () => { $('object-name').value = n.name; showNames(); $('btn-analyze').focus(); });
      box.append(' ', b);
    }
    if (list.length) $('object-name').scrollIntoView({ block: 'center' });
  }

  /** get: da dove viene la foto; di norma la sceglie l'utente. */
  async function openPhoto(get = api.image.open) {
    const file = await get();
    if (!file) return;
    const image = await loadFile(file);
    const m = image.meta;
    showNames();
    $('object-name').value = m.object || m.text.Object || m.text.OBJECT || '';
    if (!$('object-name').value && !m.wcs) {
      const name = await api.catalog.nameFromFile(file.name).catch(() => null);
      if (name && state.file === file) { $('object-name').value = name; showNames(`Preso dal nome del file: se non è giusto, cambialo o cancellalo.`); }
    }
    $('coord-ra').value = '';
    $('coord-dec').value = '';
    $('fov-deg').value = '';
    validateCoordsUi();
    validateFovUi();
    const head = PAL.fromHeader(image.fitsCards, image.channels.length);
    prepareColors.set(head, head ? `Letto dal file: ${PAL.label(head)}.` : '');
    $('progress').innerHTML = '';
    setChips([colorChip(image)]);
    show('prepare');
  }

  /* ------------------------------------------------------------------ */
  /* Coordinate inserite a mano                                          */
  /* ------------------------------------------------------------------ */

  /** Vero se il testo è un numero decimale semplice (es. 83.633 o -5.39). */
  function isPlainNumber(s) {
    return /^[+-]?\d+(?:[.,]\d+)?$/.test(s);
  }

  /**
   * Legge RA e Dec dai campi. RA: ore min sec (05 34 31.9, 05:34:31.9, 05h34m31.9s)
   * oppure gradi decimali (83.633). Dec: gradi primi secondi (+22 00 52) oppure
   * gradi decimali (22.014).
   * @returns {{raDeg: number, decDeg: number}|null|{error: string, field: string}}
   *   null se entrambi i campi sono vuoti
   */
  function readManualCoords() {
    const raText = $('coord-ra').value.trim();
    const decText = $('coord-dec').value.trim();
    if (!raText && !decText) return null;
    if (!raText) return { error: 'Manca la RA.', field: 'coord-ra' };
    if (!decText) return { error: 'Manca la Dec.', field: 'coord-dec' };

    const raDeg = isPlainNumber(raText)
      ? Number(raText.replace(',', '.'))
      : IMG.parseSexagesimalHours(raText);
    if (!Number.isFinite(raDeg) || raDeg < 0 || raDeg >= 360) {
      return { error: 'RA non valida: usa ore minuti secondi (05 34 31.9) oppure gradi da 0 a 360.', field: 'coord-ra' };
    }
    if (!isPlainNumber(raText)) {
      const h = raDeg / 15;
      if (h >= 24) return { error: 'RA non valida: le ore vanno da 0 a 24.', field: 'coord-ra' };
    }

    const decDeg = isPlainNumber(decText)
      ? Number(decText.replace(',', '.'))
      : IMG.parseSexagesimal(decText);
    if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) {
      return { error: 'Dec non valida: usa gradi primi secondi (+22 00 52) oppure gradi da -90 a +90.', field: 'coord-dec' };
    }
    return { raDeg, decDeg };
  }

  /**
   * Legge l'altezza del campo inquadrato.
   * @returns {number|null|{error: string}} gradi, null se vuoto
   */
  function readFov() {
    const t = $('fov-deg').value.trim();
    if (!t) return null;
    const v = isPlainNumber(t) ? Number(t.replace(',', '.')) : NaN;
    if (!Number.isFinite(v) || v < 0.05 || v > 30) {
      return { error: 'Altezza del campo non valida: indica un numero di gradi tra 0.05 e 30 (es. 0.3).' };
    }
    return v;
  }

  function validateFovUi() {
    const r = readFov();
    $('fov-deg').removeAttribute('aria-invalid');
    $('fov-error').textContent = '';
    if (r && r.error) {
      $('fov-deg').setAttribute('aria-invalid', 'true');
      $('fov-error').textContent = r.error;
      return false;
    }
    return true;
  }

  /** Mostra o cancella l'errore dei campi coordinate. Restituisce false se c'è un errore. */
  function validateCoordsUi() {
    const r = readManualCoords();
    for (const id of ['coord-ra', 'coord-dec']) $(id).removeAttribute('aria-invalid');
    $('coords-error').textContent = '';
    if (r && r.error) {
      $(r.field).setAttribute('aria-invalid', 'true');
      $('coords-error').textContent = r.error;
      return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Analisi                                                             */
  /* ------------------------------------------------------------------ */

  const STEPS = [
    ['start', 'Posizione di partenza'],
    ['solve', 'Plate solving'],
    ['regions', 'Regioni HII nel campo'],
    ['stars', 'Stelle calde e distanze'],
    ['orient', 'Verifica dell\'orientamento'],
    ['model', 'Modello "Regione HII"'],
    ['galaxy', 'Galassie'],
    ['cluster', 'Ammassi'],
    ['planetary', 'Nebulose planetarie'],
    ['snr', 'Resti di supernova'],
    ['starform', 'Formazione stellare'],
    ['dust', 'Nebulose a riflessione e oscure'],
    ['names', 'Stelle con un nome'],
    ['field', 'Stelle della foto']
  ];

  function renderProgress() {
    $('progress').innerHTML = STEPS.map(([k, label]) => `<li data-step="${k}">${esc(label)}</li>`).join('');
  }

  /** Frasi del riquadro di avanzamento sotto la foto, per ogni passo. */
  const STEP_PHRASES = {
    start: 'Sto cercando la posizione di partenza…',
    solve: 'Sto riconoscendo le stelle per orientare la foto…',
    regions: 'Sto cercando le regioni HII nel campo…',
    stars: 'Sto cercando le stelle calde e le loro distanze…',
    orient: 'Sto verificando l\'orientamento della foto…',
    model: 'Sto costruendo il report…',
    dust: 'Sto cercando le nebulose a riflessione e oscure…',
    names: 'Sto cercando le stelle con un nome…',
    field: 'Sto cercando le stelle della foto…',
    galaxy: 'Sto analizzando le galassie…',
    cluster: 'Sto cercando gli ammassi di stelle e di galassie…',
    planetary: 'Sto analizzando le nebulose planetarie…',
    snr: 'Sto analizzando i resti di supernova…',
    starform: 'Sto cercando i getti delle stelle in formazione…'
  };

  const stepT0 = {};
  function stepState(key, cls, detail) {
    const li = document.querySelector(`#progress li[data-step="${key}"]`);
    if (!li) return;
    const label = STEPS.find((s) => s[0] === key)[1];
    // Registro: inizio, avanzamento, fine con la durata del passo.
    if (cls === 'running' && li.className !== 'running') stepT0[key] = Date.now();
    const dur = stepT0[key] && cls !== 'running' ? ` (${((Date.now() - stepT0[key]) / 1000).toFixed(1)} s)` : '';
    if (cls === 'running') log('info', `${label}${detail ? `: ${detail}` : ''}…`);
    else if (cls === 'done') log('info', `${label}: ${detail || 'fatto'}${dur}`);
    else if (cls === 'error') log(detail === 'interrotta' ? 'warn' : 'error', `${label}: ${detail || 'errore'}${dur}`);
    li.className = cls;
    li.textContent = detail ? `${label}: ${detail}` : label;
    if (cls === 'running') showProgressPop(STEP_PHRASES[key] || label, detail);
  }

  /** Riquadro centrato sotto la foto con il passo in corso. */
  function showProgressPop(text, detail) {
    const pop = $('progress-pop');
    if (!pop) return;
    $('progress-pop-text').textContent = text;
    $('progress-pop-detail').textContent = detail || '';
    pop.hidden = false;
  }

  function hideProgressPop() {
    const pop = $('progress-pop');
    if (pop) pop.hidden = true;
  }

  /** Raggio di ricerca delle stelle di una regione, in gradi. */
  /** Raggio entro cui cercare le stelle della regione: lo stesso usato per cercarne il gas. */
  function regionRadiusDeg(region) {
    return Math.min(2, HII.searchRadiusArcmin(region) / 60);
  }

  async function analyze() {
    if (state.busy || !state.image) return;
    if (!validateCoordsUi()) {
      $(readManualCoords().field).focus();
      return;
    }
    if (!validateFovUi()) {
      $('fov-deg').focus();
      return;
    }
    state.busy = true;
    state.views = []; // nuova analisi: le distanze possono cambiare
    cancelRequested = false;
    const stop = $('btn-stop');
    stop.disabled = false;
    stop.textContent = 'Interrompi';
    $('btn-analyze').disabled = true;
    renderProgress();
    state.notes = [];
    showNames();
    state.objectName = $('object-name').value.trim();
    state.colors = prepareColors.get();
    state.colorHint = null;
    const img = state.image;
    const meta = img.meta;
    let current = 'start';
    const tStart = Date.now();
    state.analysisLogFrom = tStart;
    try { state.settings = await api.settings.get(); } catch (_) { /* restano le precedenti */ }
    try { await api.analysis.begin(); } catch (_) { /* l'interruzione resta possibile tra un passo e l'altro */ }
    const fovIn = readFov();
    log('info', `— Analisi di ${state.file.name} — oggetto: ${state.objectName || 'non indicato'}, colori: ${PAL.label(state.colors)}, ` +
      `campo: ${fovIn ? fovIn.toFixed(2) + '°' : 'non indicato'}`);

    try {
      // 1. Posizione di partenza
      stepState('start', 'running');
      let hint = {};
      const manual = readManualCoords();
      if (manual) {
        hint = { raDeg: manual.raDeg, decDeg: manual.decDeg };
        stepState('start', 'done', `inserita a mano (RA ${manual.raDeg.toFixed(3)}°, Dec ${manual.decDeg >= 0 ? '+' : ''}${manual.decDeg.toFixed(3)}°)`);
      } else if (Number.isFinite(meta.raDeg) && Number.isFinite(meta.decDeg)) {
        hint = { raDeg: meta.raDeg, decDeg: meta.decDeg };
        stepState('start', 'done', 'dai metadati della foto');
      } else if (state.objectName) {
        let r = null;
        const near = await api.catalog.suggestNames(state.objectName).catch(() => ({ list: [] }));
        const help = near.list.length ? ' Sotto la casella del nome trovi quelli che potresti cercare.' : '';
        try {
          r = await api.catalog.resolveName(state.objectName, !near.incomplete);
        } catch (e) {
          if (isCancel(e)) throw e;
          log('warn', e.message, 'Posizione di partenza');
          if (near.list.length) showNames('Forse cercavi:', near.list);
          if (near.incomplete) throw new Error(`"${state.objectName}" non basta per riconoscere l'oggetto: una sigla PK ha due numeri, come PK 80-6.1.${help}`);
          // Ci si ferma subito: senza posizione la ricerca è lunga e spesso inutile. Resta possibile, ma la sceglie l'utente.
          throw new Error(`"${state.objectName}" non è nei cataloghi interni e SIMBAD non l'ha trovato.${help} Prova con un'altra sigla (per esempio NGC o M), scrivi RA e Dec, ` +
            'oppure lascia vuoto il nome per cercare su tutto il cielo: può richiedere diversi minuti.');
        }
        if (r) {
          hint = { raDeg: r.raDeg, decDeg: r.decDeg };
          stepState('start', 'done', `da "${state.objectName}"`);
        }
      } else {
        stepState('start', 'done', 'nessuna: ricerca su tutto il cielo, più lenta');
        state.notes.push('Senza posizione di partenza il plate solving cerca su tutto il cielo.');
      }

      checkCancel();
      // 2. Plate solving
      current = 'solve';
      stepState('solve', 'running');
      state.orientFromSolver = null;
      if (meta.wcs) {
        state.solution = meta.wcs;
        state.flipY = true;
        state.solver = 'FITS';
        stepState('solve', 'done', 'soluzione già presente nel FITS');
      } else {
        const res = await plateSolve(hint);
        state.solution = res.wcs;
        state.flipY = res.flipY;
        state.solver = res.solver;
        state.orientFromSolver = res.orientCheck || null;
        if (res.warning) state.notes.push(`ASTAP: ${res.warning}`);
      }
      state.wcs = WCS.createWCS(state.solution, { width: img.width, height: img.height, flipY: state.flipY });
      for (const n of state.notes) log('warn', n, 'Plate solving');
      checkCancel();

      // 3–6. Cataloghi e modello (un guasto dei cataloghi non interrompe l'analisi)
      current = 'regions';
      state.netChecked = null;
      await runCatalogsAndModel();
      checkCancel();

      state.regionIndex = 0;
      state.selected = [];
      state.visibility = OV.defaultVisibility();
      state.albumId = null;
      state.albumInfo = null;
      findColorHint();
      await renderAnalysis();
      const nVis = state.results.filter((r) => r.visible).length;
      log('info', `Analisi completata in ${((Date.now() - tStart) / 1000).toFixed(1)} s: ${nVis} ${nVis === 1 ? 'oggetto visibile' : 'oggetti visibili'}.`);
      state.analysisLogTo = Date.now();
      show('analysis');
    } catch (e) {
      if (isCancel(e)) {
        // Interruzione: i passi in corso diventano "interrotta"; i dati inseriti restano.
        for (const li of document.querySelectorAll('#progress li.running')) stepState(li.dataset.step, 'error', 'interrotta');
        log('warn', `Analisi interrotta dall'utente dopo ${((Date.now() - tStart) / 1000).toFixed(1)} s.`);
        toast('Analisi interrotta. Puoi modificare i dati e rilanciarla.', true);
      } else {
        stepState(current, 'error', e.message);
        toast(e.message);
      }
      state.analysisLogTo = Date.now();
    } finally {
      hideProgressPop();
      state.busy = false;
      cancelRequested = false;
      $('btn-analyze').disabled = false;
    }
  }

  /**
   * Plate solving con una o più altezze del campo.
   * Ordine: valore indicato dall'utente; altrimenti la stima da focale e pixel;
   * poi, se manca l'indicazione dell'utente, la serie FOV_SERIES.
   * Senza posizione di partenza si fa un solo tentativo: la ricerca su tutto il
   * cielo ripetuta per ogni campo sarebbe troppo lenta.
   */
  async function solveWithFovAttempts(hint, filePath = state.file.path, label0 = '') {
    const img = state.image;
    const hasHint = Number.isFinite(hint.raDeg) && Number.isFinite(hint.decDeg);
    const fovUser = readFov();
    const fovMeta = IMG.estimateFovDeg(img.meta, img.height);

    let candidates;
    if (fovUser) candidates = [fovUser];
    else {
      candidates = fovMeta ? [fovMeta] : [];
      for (const f of FOV_SERIES) {
        if (!candidates.some((c) => Math.abs(c - f) / f < 0.15)) candidates.push(f);
      }
    }
    if (!hasHint) candidates = [fovUser || fovMeta || 0];

    let res = null;
    for (let i = 0; i < candidates.length; i++) {
      const fov = candidates[i];
      const label = (label0 ? `${label0}, ` : '') + (fov ? `campo ${fov.toFixed(2)}°` : 'campo automatico');
      stepState('solve', 'running', candidates.length > 1 ? `tentativo ${i + 1} di ${candidates.length}, ${label}` : label);
      res = await api.solve(filePath, {
        ...hint,
        fovDeg: fov || undefined,
        radiusDeg: hasHint ? SEARCH_RADIUS_WITH_HINT : undefined
      });
      if (res.cancelled || cancelRequested) throw cancelErr();
      if (res.solved) {
        const via = fovUser ? 'campo indicato' : (fov === fovMeta ? 'campo da focale e pixel' : `campo trovato al tentativo ${i + 1}`);
        stepState('solve', 'done', `${res.wcs.scaleArcsecPerPixel.toFixed(2)}″/pixel (${label0 ? `${label0}, ` : ''}${via})`);
        return res;
      }
      // Solo "nessuna soluzione" (1) giustifica un altro tentativo con un campo diverso;
      // errori come database mancante o file illeggibile si ripeterebbero identici.
      if (res.exitCode !== 1) break;
    }
    let msg = (res && res.error) || 'Plate solving non riuscito.';
    if (candidates.length > 1 && res && res.exitCode === 1) {
      msg = `Nessuna soluzione con ${candidates.length} altezze del campo da ${Math.min(...candidates).toFixed(2)}° a ${Math.max(...candidates).toFixed(2)}°. ` +
        'Controlla la posizione di partenza o indica l\'altezza del campo.';
    } else if (!hasHint && res && res.exitCode === 1) {
      msg += ' Indica il nome dell\'oggetto o le coordinate per aiutare ASTAP.';
    }
    const err = new Error(msg);
    err.exitCode = res ? res.exitCode : null;
    throw err;
  }

  /** La riserva su astrometry.net è attiva (chiave salvata e consenso dato)? */
  function astrometryOn() {
    return !!(state.settings && state.settings.astrometryEnabled && state.settings.astrometryKeySet);
  }

  /**
   * Riconoscimento del campo con le stelle del catalogo interno, senza programmi esterni
   * e senza rete (core/solver.js). Serve una posizione di partenza. Se non trova una
   * soluzione certa restituisce null e si passa ad ASTAP.
   */
  async function solveInternal(hint) {
    if (!Number.isFinite(hint.raDeg) || !Number.isFinite(hint.decDeg)) return null;
    const img = state.image;
    const t0 = Date.now();
    try {
      stepState('solve', 'running', 'riconoscimento delle stelle');
      await tick();
      const found = SOLVER.detect(img);
      const at = { raDeg: hint.raDeg, decDeg: hint.decDeg };
      const options = { width: img.width, height: img.height, ...at, fovDeg: readFov() || IMG.estimateFovDeg(img.meta, img.height) || undefined, pause: async () => { await tick(); checkCancel(); } };
      const wide = async () => SOLVER.solve(found, await api.catalog.starPositions(at, 7), options);
      // Campi stretti (smart telescope, ritagli): servono le stelle più deboli del catalogo di labStars.
      const narrow = async () => {
        const deep = (await api.catalog.labStars(at, 1)).map((s) => [s.ra, s.de, s.v]);
        const faintest = deep.length ? deep[deep.length - 1][2] : 0; // in ordine di luminosità
        log('info', `Campo stretto: confronto con ${deep.length} stelle entro 1°, fino alla magnitudine ${faintest.toFixed(1).replace('.', ',')}${faintest < 12.3 ? ' (manca data/stelle-14.pack: con le stelle più deboli riuscirebbe più spesso)' : ''}.`, 'Riconoscimento');
        return SOLVER.solve(found, deep, { ...options, narrow: true });
      };
      // Si comincia dal campo più probabile; se non va, l'altro.
      const small = options.fovDeg ? options.fovDeg < 0.5 : Math.max(img.width, img.height) <= 1000;
      let res = null;
      for (const attempt of small ? [narrow, wide] : [wide, narrow]) { res = await attempt(); checkCancel(); if (res) break; }
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      if (!res) {
        log('info', `Nessuna soluzione certa in ${sec} s (${found.length} stelle trovate nella foto): si passa ad ASTAP.`, 'Riconoscimento');
        return null;
      }
      const scale = res.wcs.scaleArcsecPerPixel;
      log('info', `Campo riconosciuto in ${sec} s: ${scale.toFixed(2)}″/pixel, altezza ${((scale * img.height) / 3600).toFixed(2)}°, ${res.matched} stelle abbinate, errore tipico ${res.errorPx.toFixed(1)} pixel.`, 'Riconoscimento');
      stepState('solve', 'done', `${scale.toFixed(2)}″/pixel (${res.matched} stelle riconosciute)`);
      return { wcs: res.wcs, warning: null, solver: 'interno', flipY: true };
    } catch (e) {
      if (isCancel(e)) throw e;
      log('warn', `Non riuscito: ${e.message}. Si passa ad ASTAP.`, 'Riconoscimento');
      return null;
    }
  }

  /**
   * Plate solving in quattro tentativi successivi:
   *  1. riconoscimento interno di a.l. arcana lucis (solveInternal);
   *  2. ASTAP sulla foto (con le altezze del campo di solveWithFovAttempts);
   *  3. per JPG/PNG, ASTAP su una copia FITS in scala di grigi (come fa anche SASpro);
   *  4. astrometry.net online, se l'utente l'ha attivato in Impostazioni.
   * Restituisce {wcs, warning, solver, flipY, orientCheck}.
   */
  async function plateSolve(hint) {
    const img = state.image;
    const failures = [];
    let exitCode = null;

    const own = await solveInternal(hint);
    if (own) return own;

    try {
      const r = await solveWithFovAttempts(hint);
      // ASTAP legge il file originale: la soluzione si riporta alla versione ridotta.
      return { ...r, wcs: IMG.scaleWcs(r.wcs, img.reduced), solver: 'ASTAP', flipY: true };
    } catch (e) {
      if (isCancel(e)) throw e;
      failures.push(e.message);
      exitCode = e.exitCode;
    }

    // ASTAP ha letto la foto ma non ha trovato la soluzione (1) o abbastanza stelle (2).
    if (img.source === 'raster' && (exitCode === 1 || exitCode === 2)) {
      try {
        stepState('solve', 'running', 'preparazione della copia FITS');
        await tick();
        checkCancel();
        const fitsPath = await api.image.tempFits(rasterToFits(img));
        const r = await solveWithFovAttempts(hint, fitsPath, 'copia FITS');
        state.notes.push('Plate solving riuscito su una copia FITS in scala di grigi della foto.');
        return { ...r, solver: 'ASTAP (copia FITS)', flipY: true };
      } catch (e) {
        if (isCancel(e)) throw e;
        failures.push(e.message);
      }
    }

    if (astrometryOn()) {
      try {
        return await solveWithAstrometry(hint);
      } catch (e) {
        if (isCancel(e)) throw cancelErr();
        if (e.message && /annullata/.test(e.message)) throw e;
        throw new Error(`ASTAP: ${failures[0]} astrometry.net: ${e.message}`);
      }
    }

    let msg = failures[0] || 'Plate solving non riuscito.';
    if (img.source === 'raster') {
      msg += ' Con le foto elaborate o ridotte ASTAP spesso non basta: puoi attivare la riserva su astrometry.net in Impostazioni, oppure usare una versione meno elaborata della foto.';
    }
    throw new Error(msg);
  }

  /**
   * Copia FITS a 16 bit della luminanza di una foto JPG/PNG, con la prima riga
   * del FITS in basso (convenzione FITS): la soluzione di ASTAP si usa quindi
   * con flipY = true, come per la foto originale.
   */
  function rasterToFits(img) {
    const { width, height } = img;
    const lum = IMG.luminance(img);
    const cards = [
      'SIMPLE  =                    T',
      'BITPIX  =                   16',
      'NAXIS   =                    2',
      `NAXIS1  = ${String(width).padStart(20)}`,
      `NAXIS2  = ${String(height).padStart(20)}`,
      'BZERO   =                32768',
      'BSCALE  =                    1',
      "CREATOR = 'a.l. arcana lucis'",
      'END'
    ];
    const headerLen = Math.ceil((cards.length * 80) / 2880) * 2880;
    const dataLen = Math.ceil((width * height * 2) / 2880) * 2880;
    const out = new Uint8Array(headerLen + dataLen);
    out.fill(32, 0, headerLen);
    cards.forEach((c, i) => { for (let k = 0; k < c.length; k++) out[i * 80 + k] = c.charCodeAt(k); });
    const view = new DataView(out.buffer);
    let pos = headerLen;
    for (let r = 0; r < height; r++) {
      const y = height - 1 - r;
      for (let x = 0; x < width; x++) {
        const v = Math.min(1, Math.max(0, lum[y * width + x] || 0));
        view.setInt16(pos, Math.round(v * 65535) - 32768, false);
        pos += 2;
      }
    }
    return out.buffer;
  }

  /**
   * Plate solving con astrometry.net. L'orientamento verticale si verifica subito
   * con le stelle di riferimento restituite dal servizio, senza attendere SIMBAD.
   */
  async function solveWithAstrometry(hint) {
    const img = state.image;
    const hasHint = Number.isFinite(hint.raDeg) && Number.isFinite(hint.decDeg);
    const fovUser = readFov();
    const fovMeta = IMG.estimateFovDeg(img.meta, img.height);
    stepState('solve', 'running', 'astrometry.net, avvio');
    $('btn-astrometry-cancel').hidden = false;
    const stop = api.astrometry.onProgress(({ detail }) => stepState('solve', 'running', `astrometry.net, ${detail}`));
    let res;
    try {
      res = await api.astrometry.solve(state.file.path, {
        raDeg: hint.raDeg,
        decDeg: hint.decDeg,
        radiusDeg: hasHint ? SEARCH_RADIUS_WITH_HINT : undefined,
        fovDeg: fovUser || fovMeta || undefined,
        fovFromUser: !!fovUser,
        imageHeight: img.height * (img.reduced || 1)
      });
    } finally {
      stop();
      $('btn-astrometry-cancel').hidden = true;
    }
    if (!res.solved) throw new Error(res.error);

    // FITS: la riga 1 è in basso (flipY = true). JPG/PNG: astrometry.net numera le righe
    // dall'alto; si verifica comunque con le sue stelle di riferimento.
    // Un FITS riaperto dall'album è un PNG: conta il file inviato, non l'origine.
    const sentFits = /\.(fits?|fts)$/i.test(state.file.path);
    let flipY = sentFits;
    const solution = IMG.scaleWcs(res.wcs, img.reduced); // riportata alla versione ridotta
    let orientCheck = null;
    if (!sentFits && res.referenceStars && res.referenceStars.length) {
      const detected = IMG.detectStars(img, { maxStars: 600 });
      const check = WCS.chooseYConvention(solution, { width: img.width, height: img.height }, res.referenceStars, detected);
      if (check.reliable) {
        flipY = check.flipY;
        orientCheck = check;
      }
    }
    stepState('solve', 'done', `${solution.scaleArcsecPerPixel.toFixed(2)}″/pixel (astrometry.net)`);
    state.notes.push(`Plate solving eseguito da astrometry.net (lavoro ${res.jobId}) perché ASTAP non ha trovato la soluzione.`);
    return { wcs: solution, warning: null, solver: 'astrometry.net', flipY, orientCheck };
  }

  /**
   * Cataloghi, verifica dell'orientamento e modello. Se i cataloghi non rispondono
   * l'analisi prosegue senza oggetti identificati e lo dichiara (state.catalogError):
   * il plate solving resta valido e si può riprovare più tardi.
   */
  async function runCatalogsAndModel() {
    const img = state.image;
    // Che cosa c'è in ogni canale, e la foto come la devono leggere i modelli.
    const C = PAL.describe(state.colors);
    const mimg = PAL.view(img, C);
    const field = state.wcs.fieldInfo();
    state.catalogError = null;
    state.catalogNotes = [];
    let regions = [];

    // Oggetti noti nella foto (archivio di AstroDashboard PRO): per l'introduzione.
    try {
      const objs = await api.catalog.objects(field.center, field.radiusDeg);
      state.objects = objs.filter((o) => state.wcs.contains(o.raDeg, o.decDeg, 0));
    } catch (_) {
      state.objects = [];
    }
    // Tutti gli oggetti NGC/IC nella foto (OpenNGC): per dire cos'è il soggetto anche
    // quando a.l. arcana lucis non ha ancora un modello per quel tipo (es. M27, planetaria).
    try {
      const ngcObjs = await api.catalog.ngcObjects(field.center, field.radiusDeg);
      state.ngcObjects = ngcObjs.filter((o) => state.wcs.contains(o.raDeg, o.decDeg, 0));
    } catch (_) {
      state.ngcObjects = [];
    }
    const starsByRegion = {};
    const distancesByRegion = {};

    try {
      stepState('regions', 'running');
      const found = await api.catalog.hiiRegions(field.center, Math.min(field.radiusDeg, 30));
      state.catalogNotes.push(...found.notes);
      regions = found.regions
        .filter((r) => Number.isFinite(r.raDeg) && Number.isFinite(r.decDeg) && state.wcs.contains(r.raDeg, r.decDeg, 0))
        .sort((a, b) => (b.sizeArcmin || 0) - (a.sizeArcmin || 0));
      if (regions.length > MAX_REGIONS) {
        state.catalogNotes.push(`Analizzate le ${MAX_REGIONS} regioni HII più grandi su ${regions.length}.`);
        regions = regions.slice(0, MAX_REGIONS);
      }
      stepState('regions', 'done', regions.length ? `${regions.length} regioni HII` : 'nessuna regione HII catalogata');

      stepState('stars', 'running');
      for (const r of regions) {
        checkCancel();
        const hot = await api.catalog.hotStars({ raDeg: r.raDeg, decDeg: r.decDeg }, regionRadiusDeg(r));
        starsByRegion[r.name] = hot.stars;
        for (const n of hot.notes) if (!state.catalogNotes.includes(n)) state.catalogNotes.push(n);
        // Distanze: quelle del catalogo interno (parallassi) più quelle pubblicate in SIMBAD.
        distancesByRegion[r.name] = [...(r.distances || [])];
        if (Number.isInteger(r.oid)) {
          try {
            distancesByRegion[r.name].push(...await api.catalog.distances(r.oid));
          } catch (e) {
            if (isCancel(e)) throw e;
            state.catalogNotes.push(`Distanze pubblicate di ${r.name} non disponibili: ${e.message}`);
          }
        }
      }
      const nStars = Object.values(starsByRegion).reduce((n, a) => n + a.length, 0);
      stepState('stars', 'done', `${nStars} stelle calde`);
    } catch (e) {
      if (isCancel(e)) throw cancelErr();
      state.catalogError = e.message;
      regions = [];
      stepState('regions', 'error', 'cataloghi non raggiungibili');
      stepState('stars', 'error', 'saltato');
    }

    // Orientamento verticale (solo JPG/PNG; per i FITS è certo)
    checkCancel();
    stepState('orient', 'running');
    await tick();
    const detected = IMG.detectStars(img, { maxStars: 600 });
    if (state.solver === 'interno') {
      // La soluzione nasce dalle posizioni delle stelle nella foto: alto e basso sono certi.
      stepState('orient', 'done', 'certo, dalle stelle riconosciute');
    } else if (state.orientFromSolver) {
      stepState('orient', 'done', `confermato con ${state.orientFromSolver.matched} stelle di riferimento di astrometry.net`);
    } else if (img.source === 'raster') {
      const ref = Object.values(starsByRegion).flat()
        .filter((s) => Number.isFinite(s.raDeg) && Number.isFinite(s.decDeg));
      const check = WCS.chooseYConvention(state.solution, { width: img.width, height: img.height }, ref, detected);
      if (check.reliable) {
        if (check.flipY !== state.flipY) {
          state.flipY = check.flipY;
          state.wcs = WCS.createWCS(state.solution, { width: img.width, height: img.height, flipY: state.flipY });
        }
        stepState('orient', 'done', `confermato con ${check.matched} stelle`);
      } else {
        stepState('orient', 'done', 'non verificabile');
        state.catalogNotes.push('Orientamento verticale non verificato: poche stelle di riferimento nel campo.');
      }
    } else {
      stepState('orient', 'done', 'FITS');
    }

    checkCancel();
    stepState('model', 'running');
    await tick();
    checkCancel();
    state.results = HII.analyze({
      img: mimg, wcs: state.wcs, imageLib: IMG, regions, starsByRegion, distancesByRegion,
      detectedStars: detected, palette: C.legacy, colors: C
    });
    stepState('model', 'done', state.catalogError ? 'senza dati dei cataloghi' : undefined);
    // Registro: cosa ha trovato il modello per ogni regione.
    for (const r of state.results) {
      const reg = r.region;
      const nStars = (r.layers.stelle || []).filter((el) => el.type === 'circle').length;
      log('info', `${reg.name}${reg.commonName ? ` (${reg.commonName})` : ''}: ` +
        (r.visible ? `visibile, ${nStars} ${nStars === 1 ? 'stella' : 'stelle'} sulla foto` : 'non visibile nella foto'), 'Modello HII');
    }

    // Galassie: catalogo interno (OpenNGC e galassie vicine UNGC), nessuna richiesta in rete.
    checkCancel();
    stepState('galaxy', 'running');
    await tick();
    let gal = [];
    try {
      gal = await api.catalog.galaxies(field.center, field.radiusDeg);
      checkCancel();
      const res = GALAXY.analyze({ img: mimg, wcs: state.wcs, galaxies: gal, palette: C.legacy, colors: C });
      // Le galassie vanno prima: di solito sono il soggetto della foto.
      state.results = res.concat(state.results);
      stepState('galaxy', 'done', res.length ? `${res.length} ${res.length === 1 ? 'galassia' : 'galassie'}` : 'nessuna');
      for (const r of res) log('info', `${r.region.messier || r.region.name}: ${r.region.hubble || 'tipo non noto'}` +
        `${r.region.distance ? `, ${r.region.distance.mpc} Mpc (${r.region.distance.method})` : ''}`, 'Modello galassia');
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('galaxy', 'error', 'non riuscito');
      log('error', `Galassie: ${e.message}`, 'Modello');
    }

    // Ammassi aperti, globulari e di galassie: catalogo interno (MWSC, Tycho-2, Harris, MCXC).
    checkCancel();
    stepState('cluster', 'running');
    await tick();
    try {
      const clusters = await api.catalog.clusters(field.center, field.radiusDeg);
      checkCancel();
      // Ammassi con la stessa sigla di una regione HII già nel report (M42, M16…): lì le
      // stelle e la distanza sono spiegate dal modello della regione HII.
      const skip = state.results.filter((r) => r.visible && (r.kind || 'hii') === 'hii')
        .flatMap((r) => [r.region.name, r.region.ngcName, ...(r.region.aliases || [])]).filter(Boolean);
      const res = CLUSTERS.analyze({ img: mimg, wcs: state.wcs, clusters, galaxies: gal, skip, palette: C.legacy, colors: C });
      // Vanno prima se sono il soggetto: l'oggetto più grande della foto è un ammasso di
      // stelle, oppure un ammasso di galassie ha il centro nell'inquadratura.
      const subj = photoSubjectNgc();
      const first = res.filter((r) => (r.kind === 'ammasso-galassie' ? state.wcs.contains(r.region.raDeg, r.region.decDeg, 0)
        : subj && ['OCl', 'GCl', 'Cl+N'].includes(subj.type) && sepArcmin(r.region, subj) <= Math.max(5, (subj.majorArcmin || 0) / 4)));
      state.results = first.concat(state.results, res.filter((r) => !first.includes(r)));
      stepState('cluster', 'done', res.length ? `${res.length} ${res.length === 1 ? 'trovato' : 'trovati'}` : 'nessuno');
      for (const r of res) log('info', `${r.region.messier || r.region.name}: ${KIND_WORD[r.kind]}, ${(r.layers.membri || []).filter((el) => el.type === 'circle').length} cerchi sulla foto`, 'Modello ammassi');
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('cluster', 'error', 'non riuscito');
      log('error', `Ammassi: ${e.message}`, 'Modello');
    }

    // Nebulose planetarie: catalogo interno (HASH, Gaia, Acker), nessuna richiesta in rete.
    checkCancel();
    stepState('planetary', 'running');
    await tick();
    try {
      const pn = await api.catalog.planetary(field.center, field.radiusDeg);
      checkCancel();
      const res = PLANETARY.analyze({ img: mimg, wcs: state.wcs, planetary: pn, palette: C.legacy, colors: C });
      const vis = res.filter((r) => r.visible);
      // Come le galassie, le planetarie visibili vanno prima: di solito sono il soggetto.
      state.results = vis.concat(state.results, res.filter((r) => !r.visible));
      stepState('planetary', 'done', vis.length ? `${vis.length} ${vis.length === 1 ? 'visibile' : 'visibili'}` : 'nessuna visibile');
      for (const r of res) {
        log('info', `${r.region.messier || r.region.name}: ${r.visible ? 'visibile' : 'non analizzata'}` +
          (r.diagnostics.length ? ` – ${r.diagnostics.join(' ')}` : ''), 'Modello planetarie');
      }
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('planetary', 'error', 'non riuscito');
      log('error', `Nebulose planetarie: ${e.message}`, 'Modello');
    }

    // Resti di supernova: catalogo interno (Green 2019), nessuna richiesta in rete.
    checkCancel();
    stepState('snr', 'running');
    await tick();
    try {
      const list = await api.catalog.supernovaRemnants(field.center, field.radiusDeg);
      checkCancel();
      const res = SNR.analyze({ img: mimg, wcs: state.wcs, snr: list, palette: C.legacy, colors: C });
      const vis = res.filter((r) => r.visible);
      // Come le planetarie, i resti visibili vanno prima: di solito sono il soggetto.
      state.results = vis.concat(state.results, res.filter((r) => !r.visible));
      stepState('snr', 'done', vis.length ? `${vis.length} ${vis.length === 1 ? 'visibile' : 'visibili'}` : (res.length ? 'nessuno visibile' : 'nessuno nel campo'));
      for (const r of res) {
        log('info', `${r.region.messier || r.region.name}: ${r.visible ? 'visibile' : 'non analizzato'}` +
          (r.diagnostics.length ? ` – ${r.diagnostics.join(' ')}` : ''), 'Modello resti di supernova');
      }
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('snr', 'error', 'non riuscito');
      log('error', `Resti di supernova: ${e.message}`, 'Modello');
    }

    // Formazione stellare: oggetti Herbig-Haro dal catalogo interno (Reipurth 1999).
    checkCancel();
    stepState('starform', 'running');
    await tick();
    try {
      const hh = await api.catalog.herbigHaro(field.center, field.radiusDeg);
      checkCancel();
      // Zone dentro una nebulosa della foto: prendono la sua distanza, più precisa.
      for (const g of hh) {
        const n = g.items.length;
        const zone = { raDeg: g.items.reduce((a, o) => a + o.raDeg, 0) / n, decDeg: g.items.reduce((a, o) => a + o.decDeg, 0) / n, distance: g.distance };
        const host = DIST.hostOf(zone, state.results);
        if (!host) continue;
        const nm = knownName(host.res); const common = host.res.region.commonName;
        const { pc, lo, hi, how } = host.d;
        g.distance = { pc, lo, hi, err: lo && hi ? (hi - lo) / 2 : null, source: how, ref: how, modern: true, near: nm, host: common ? `${nm} (${common})` : nm, catalogPc: g.distance.pc };
        log('info', `${g.region}: è nella zona di ${nm}, usa la sua distanza (${Math.round(pc)} parsec; il catalogo del 1999 ne indicava ${Math.round(g.distance.catalogPc)}).`, 'Modello formazione stellare');
      }
      const res = STARFORM.analyze({ img: mimg, wcs: state.wcs, herbigHaro: hh, palette: C.legacy, colors: C });
      const vis = res.filter((r) => r.visible);
      state.results = state.results.concat(vis, res.filter((r) => !r.visible));
      const nHH = vis.reduce((a, r) => a + (r.layers.getti || []).filter((el) => el.type === 'label').length, 0);
      stepState('starform', 'done', vis.length ? `${nHH} ${nHH === 1 ? 'getto visibile' : 'getti visibili'}` : (res.length ? 'nessun getto visibile' : 'nessuno nel campo'));
      for (const r of res) {
        log('info', `${r.region.name}: ${r.visible ? (r.refs || []).slice(1).map((x) => x.text).join(', ') + ' visibili' : 'nessun oggetto HH visibile'}` +
          (r.diagnostics.length ? ` – ${r.diagnostics.join(' ')}` : ''), 'Modello formazione stellare');
      }
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('starform', 'error', 'non riuscito');
      log('error', `Formazione stellare: ${e.message}`, 'Modello');
    }

    // Nebulose a riflessione e oscure: catalogo interno, nessuna richiesta in rete.
    checkCancel();
    stepState('dust', 'running');
    await tick();
    try {
      const q = await api.catalog.dustNebulae(field.center, field.radiusDeg);
      checkCancel();
      const dust = DUST.analyze({
        img: mimg, wcs: state.wcs, imageLib: IMG, reflection: q.reflection, dark: q.dark, stars: q.stars, palette: C.legacy, colors: C
      });
      state.results = state.results.concat(dust);
      const nR = dust.filter((r) => r.visible && r.kind === 'riflessione').length;
      const nD = dust.filter((r) => r.visible && r.kind === 'oscura').length;
      stepState('dust', 'done', `${nR} a riflessione, ${nD} oscure`);
      for (const r of dust) {
        const reg = r.region;
        log('info', `${reg.name}${reg.commonName ? ` (${reg.commonName})` : ''}: ` +
          (r.visible ? 'visibile' : `non visibile${r.diagnostics.length ? ' – ' + r.diagnostics[0] : ''}`),
          r.kind === 'riflessione' ? 'Modello riflessione' : 'Modello nebulose oscure');
      }
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('dust', 'error', 'non riuscito');
      log('error', `Nebulose a riflessione e oscure: ${e.message}`, 'Modello');
    }

    // Stelle con un nome e asterismi: per ultime, perché completano le etichette già presenti.
    checkCancel();
    stepState('names', 'running');
    await tick();
    try {
      const res = STELLE.analyze({ img: mimg, wcs: state.wcs, results: state.results });
      state.results = state.results.concat(res);
      const names = res.flatMap((r) => r.refs.slice(1).map((x) => x.text));
      stepState('names', 'done', res.length ? `${res[0].layers.nomi.filter((el) => el.type === 'circle').length || 'nessuna nuova'}` : 'nessuna nel campo');
      if (names.length) log('info', `Stelle con un nome: ${names.join(', ')}`, 'Modello stelle');
    } catch (e) {
      if (isCancel(e)) throw e;
      stepState('names', 'error', 'non riuscito');
      log('error', `Stelle con un nome: ${e.message}`, 'Modello');
    }

    // Stelle della foto per il diagramma: catalogo interno, e Gaia via internet se non basta.
    checkCancel();
    try { state.starRows = await api.catalog.labStars(field.center, field.radiusDeg); state.analysisCount++; } catch (e) { state.starRows = null; log('warn', `Stelle per il Nerd Lab: ${e.message}`, 'Cataloghi'); }
    stepState('field', 'running');
    let rows = null; let source = '';
    try {
      ({ rows, source } = await api.catalog.fieldStars(field.center, field.radiusDeg));
      checkCancel();
    } catch (e) {
      if (isCancel(e)) throw e;
      log('warn', `Stelle della foto: non disponibili (${e.message}). Nel diagramma ci sono solo le stelle con un nome.`, 'Cataloghi');
    }
    try {
      const res = STELLE.field({ wcs: state.wcs, img: mimg, rows, source });
      if (res) state.results = state.results.concat(res);
      const n = res ? res.field.stars.length : 0;
      stepState('field', 'done', n ? `${n} nel diagramma${{ interno: ', dal catalogo interno', online: ', da Gaia in rete', ripiego: ', dal catalogo interno (Gaia in rete non risponde)' }[source] || ''}` : rows ? 'nessuna con una distanza affidabile' : 'non disponibili');
      if (res) log('info', `Stelle della foto nel diagramma: ${n}, escluse per la distanza incerta: ${res.field.excluded}`, 'Modello stelle');
    } catch (e) {
      stepState('field', 'error', 'non riuscito');
      log('error', `Stelle della foto: ${e.message}`, 'Modello');
    }
    for (const n of state.catalogNotes) log('warn', n, 'Cataloghi');
  }

  /** Come è stata ripresa la foto: proposta se non è indicato, avviso se la scelta non torna. */
  function findColorHint() {
    const px = (r) => state.wcs.arcsecToPixels(60 * ((r.sizeArcmin || r.majorArcmin || (r.radiusArcsec || 300) / 30) / 2));
    const discs = state.results.filter((r) => r.visible && ['hii', 'planetaria', 'supernova'].includes(r.kind || 'hii')).map((r) => {
      const p = state.wcs.skyToPixel(r.region.raDeg, r.region.decDeg);
      return p && { x: p.x, y: p.y, r: px(r.region) };
    }).filter(Boolean);
    try {
      state.colorHint = PAL.deduce({ img: state.image, colors: state.colors, discs, catalogOk: !state.catalogError, grids: () => HII.helpers.fieldGrids(state.image) });
    } catch (e) {
      state.colorHint = null;
      log('warn', `Analisi preliminare dei colori non riuscita: ${e.message}`);
    }
    if (state.colorHint) log(state.colorHint.kind === 'warn' ? 'warn' : 'info', state.colorHint.text, 'Colori');
  }

  /** Cambia i colori dopo l'analisi: si rifanno i modelli, non il plate solving. */
  async function applyColors(colors) {
    if (state.busy || !state.wcs) return;
    const before = state.colors;
    state.busy = true;
    for (const b of $('color-box').querySelectorAll('button')) b.disabled = true;
    try {
      state.colors = PAL.normalize(colors);
      try { await api.analysis.begin(); } catch (_) { /* nessuna interruzione da ripristinare */ }
      log('info', `— Colori della foto: ${PAL.label(state.colors)}. Rifaccio il report —`);
      await runCatalogsAndModel();
      state.regionIndex = 0;
      state.selected = [];
      findColorHint();
      await renderAnalysis();
      if (state.albumId) {
        await api.album.update(state.albumId, { colors: state.colors, palette: legacyPalette(), results: serializeResults(state.results), selected: selectionFlags(),
          catalogError: state.catalogError, notes: [...state.notes, ...state.catalogNotes], album: albumInfo() });
      }
      toast(`Report aggiornato: ${PAL.label(state.colors)}.`, true);
    } catch (e) {
      state.colors = before;
      renderColorBox();
      throw e;
    } finally {
      hideProgressPop();
      state.busy = false;
    }
  }

  /** Per le versioni precedenti dell'album, che conoscono solo RGB, HOO, SHO e SII-OIII. */
  const legacyPalette = () => (state.colors.comb ? PAL.describe(state.colors).legacy : null);

  /** Riquadro sopra il report: i colori indicati, la proposta e i menu di "Scelgo io". */
  function renderColorBox(open = false) {
    const box = $('color-box');
    const h = state.colorHint;
    let s = `<p class="color-line">Colori della foto: <b>${esc(PAL.label(state.colors))}</b> <button type="button" data-colors="edit">cambia</button></p>`;
    if (h && !open) {
      s += `<div class="color-hint${h.kind === 'warn' ? ' warn' : ''}"><p>${esc(h.text)}</p><div class="hint-actions">` +
        h.options.map((o, i) => `<button type="button" class="btn" data-colors="${i}">${esc(o.label)}</button>`).join('') +
        `<button type="button" class="btn" data-colors="edit">${h.kind === 'warn' ? 'Cambia' : 'Scelgo io'}</button>` +
        (h.kind === 'warn' ? '<button type="button" class="btn" data-colors="ok">Va bene così</button>' : '') + '</div></div>';
    }
    if (open) s += '<div class="color-hint"><div id="colors-edit"></div><div class="hint-actions"><button type="button" class="btn primary" data-colors="apply">Applica</button><button type="button" class="btn" data-colors="close">Annulla</button></div></div>';
    box.innerHTML = s;
    if (open) reportColors = COLORS_UI.mount($('colors-edit'), state.colors);
  }

  function colorAction(a) {
    if (a === 'edit') { renderColorBox(true); return; }
    if (a === 'close') { renderColorBox(); return; }
    if (a === 'ok') { state.colorHint = null; renderColorBox(); return; }
    guard(() => applyColors(a === 'apply' ? reportColors.get() : state.colorHint.options[Number(a)].colors));
  }

  /**
   * Pulsante "Cerca dati aggiornati in rete": interroga SIMBAD e Gaia e rifà i modelli,
   * senza ripetere il plate solving. Se si interrompe, il report resta quello di prima.
   */
  async function retryCatalogs() {
    if (state.busy || !state.wcs) return;
    state.busy = true;
    const b = document.querySelector('[data-action="retry-catalogs"]');
    const line = b && b.closest('p').previousElementSibling;
    const lineText = line && line.textContent;
    if (b) { b.textContent = 'Interrompi la ricerca'; b.dataset.action = 'stop-online'; }
    if (line) line.textContent = 'Interrogo SIMBAD e Gaia… Se i server non rispondono serve circa un minuto.';
    const keep = ['results', 'objects', 'ngcObjects', 'catalogError', 'catalogNotes', 'flipY', 'wcs'].map((k) => [k, state[k]]);
    cancelRequested = false;
    try {
      try { await api.analysis.begin(); } catch (_) { /* nessuna interruzione da ripristinare */ }
      log('info', '— Dati aggiornati in rete: interrogo SIMBAD e Gaia —');
      await api.catalog.reset();
      await api.catalog.online(true);
      try {
        await runCatalogsAndModel();
      } finally {
        await api.catalog.online(false);
      }
      state.netChecked = state.catalogNotes.some((n) => /non raggiungibile/.test(n)) ? 'muti' : 'ok';
      state.regionIndex = 0;
      state.selected = [];
      findColorHint();
      await renderAnalysis();
      if (state.albumId) {
        await api.album.update(state.albumId, {
          results: serializeResults(state.results),
          catalogError: state.catalogError,
          notes: [...state.notes, ...state.catalogNotes],
          album: albumInfo()
        });
      }
      toast(state.catalogError || state.netChecked === 'muti' ? 'SIMBAD o Gaia non rispondono: restano i dati interni. Riprova più tardi.' : 'Dati aggiornati in rete: report rifatto.', !state.catalogError);
    } catch (e) {
      for (const [k, v] of keep) state[k] = v;
      if (b) { b.disabled = false; b.textContent = ONLINE_BUTTON; b.dataset.action = 'retry-catalogs'; }
      if (line) line.textContent = lineText;
      if (!isCancel(e)) throw e;
      log('warn', 'Ricerca in rete interrotta: il report resta quello di prima.');
      toast('Ricerca in rete interrotta: il report non cambia.', true);
    } finally {
      hideProgressPop();
      state.busy = false;
      cancelRequested = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Visualizzazione dell'analisi                                        */
  /* ------------------------------------------------------------------ */

  const ONLINE_BUTTON = 'Cerca dati aggiornati in rete';

  /** In fondo al report: da dove vengono i dati, e il pulsante per i servizi in rete. */
  function onlineHtml() {
    if (state.netChecked === 'ok') return '<p class="sources">Dati dei cataloghi interni, aggiornati con SIMBAD e Gaia.</p>';
    const why = state.netChecked === 'muti' ? 'SIMBAD o Gaia non hanno risposto: restano i dati interni.'
      : 'Questo report usa i cataloghi interni di a.l. arcana lucis. SIMBAD e Gaia possono aggiungere stelle, distanze e altre regioni.';
    return `<p class="sources">${why}</p><p><button type="button" class="btn" data-action="retry-catalogs">${ONLINE_BUTTON}</button></p>`;
  }

  /** Regioni visibili nella foto, nell'ordine del pannello. */
  function visibleResults() {
    return state.results.filter((r) => r.visible);
  }

  /** Spunte valide per le regioni visibili (di partenza: tutte spuntate). */
  function selectionFlags() {
    const n = visibleResults().length;
    if (!Array.isArray(state.selected) || state.selected.length !== n) state.selected = new Array(n).fill(true);
    return state.selected;
  }

  /** Regioni spuntate: si vedono insieme sulla foto, nel report e nelle esportazioni. */
  function selectedResults() {
    const flags = selectionFlags();
    return visibleResults().filter((_, i) => flags[i]);
  }

  /** Senza le stelle con un nome, che accompagnano gli oggetti ma non sono il soggetto della foto. */
  const objectsOnly = (list) => { const o = list.filter((r) => r.kind !== 'stelle'); return o.length ? o : list; };

  /** Prima regione spuntata (per chi lavora su una sola regione). */
  function currentResult() {
    return selectedResults()[0] || null;
  }

  function emptyLayers() {
    const l = {};
    for (const d of OV.LAYER_DEFS) l[d.key] = [];
    return l;
  }

  function renderOverlay() {
    state.photoTargets = null; // la geometria cliccabile dipende dalle regioni scelte
    const img = state.image;
    const svg = $('stage-overlay');
    const sel = selectedResults();
    svg.setAttribute('viewBox', `0 0 ${img.width} ${img.height}`);
    // Con lo zoom le scritte si ridisegnano più piccole: sullo schermo restano leggibili.
    const textScale = 1 / Math.pow(state.zoomScale || 1, 0.85);
    let extra = state.spot ? spotSvg(textScale) : '';
    const hl = state.highlight;
    if (hl) {
      extra += `<circle class="ref-pulse" cx="${hl.x}" cy="${hl.y}" r="${hl.r}" fill="none" stroke="#ffd166" ` +
        `stroke-width="${Math.max(2, img.width / 400) * textScale}"/>`;
    }
    svg.innerHTML = OV.renderInner(sel.length ? EX.mergeLayers(sel) : emptyLayers(), state.visibility, { width: img.width, height: img.height }, { textScale }) + extra;
  }

  /** Lo stesso punto della foto può avere più nomi ("Alnitak", "ζ Ori"): si riconosce dalla posizione. */
  const refKey = (ref) => `${Math.round(ref.x)},${Math.round(ref.y)}`;

  /** Nel testo resta evidenziato il nome dell'oggetto ingrandito ('' = nessuno). */
  function markRefs(key) {
    state.focusKey = key;
    for (const b of $('report').querySelectorAll('button.ref[data-ref]')) {
      const ref = state.refs && state.refs[Number(b.dataset.ref)];
      b.classList.toggle('ref-on', !!key && !!ref && refKey(ref) === key);
    }
  }

  /** Fine dell'evidenza: foto intera, nessun nome acceso. */
  function unfocus() {
    clearTimeout(state.highlightTimer);
    state.highlight = null;
    markRefs('');
    if (state.spot) spotPhoto([]);
    if (state.zoomScale > 1) state.zoom.reset();
    renderOverlay();
  }

  /** Clic su un nome nel report: la foto si ingrandisce sul punto e lo evidenzia. */
  function focusRef(i) {
    const ref = state.refs && state.refs[i];
    if (!ref || !state.zoom) return;
    // Secondo clic sullo stesso nome, mentre è ancora in evidenza: torna la foto intera.
    const key = refKey(ref);
    if (state.focusKey === key && (ref.star ? state.spot : state.zoom.scale() > 1.01)) { unfocus(); return; }
    if (state.spot) spotPhoto([]);
    state.highlight = null;
    markRefs(key);
    if (ref.star) { spotStar(ref); return; }
    state.highlight = { x: ref.x, y: ref.y, r: ref.r };
    state.zoom.focus(ref.x, ref.y, ref.r);
    renderOverlay();
    $('stage').scrollIntoView({ block: 'nearest' });
    clearTimeout(state.highlightTimer);
    state.highlightTimer = setTimeout(() => { state.highlight = null; renderOverlay(); }, 2700);
  }

  /* ------------------------------------------------------------------ */
  /* Clic sulla foto → testo del report                                  */
  /* ------------------------------------------------------------------ */
  //
  // Il contrario dei nomi cliccabili nel report: un clic su un oggetto della foto
  // porta alla sua sezione. Si usa la stessa geometria disegnata sulla foto
  // (contorni, cerchi dei nodi e delle stelle). Regole decise con l'utente:
  //  - oggetti uno dentro l'altro: vince il più piccolo; se due si equivalgono, menu;
  //  - oggetto non scelto nel report: riquadro "Aggiungi al report", niente di automatico;
  //  - si cliccano solo gli oggetti dei livelli accesi.

  const PHOTO_CLICK = {
    minHitScreenPx: 8,    // raggio minimo cliccabile sullo schermo, per oggetti piccoli
    sameSizeRatio: 1.25,  // aree entro questo rapporto = oggetti equivalenti (menu)
    knotPenalty: 4,       // un nodo senza nome cede a un oggetto con nome sovrapposto
    flashMs: 2600
  };

  const KIND_WORD = { stelle: 'stella', 'ammasso-aperto': 'ammasso aperto', 'ammasso-globulare': 'ammasso globulare', 'ammasso-galassie': 'ammasso di galassie', planetaria: 'nebulosa planetaria', protoplanetaria: 'nebulosa protoplanetaria', supernova: 'resto di supernova', formazione: 'getti di stelle in formazione', hii: 'regione HII', riflessione: 'nebulosa a riflessione', oscura: 'nebulosa oscura', galassia: 'galassia' };

  function polyFromFlat(flat) {
    const pts = [];
    for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
    return pts;
  }

  function polyArea(pts) {
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
    return Math.abs(a) / 2;
  }

  function insidePoly(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /** Etichetta di un elemento con questo nome (per sapere livello e sottotitolo). */
  function findLabel(res, text) {
    for (const [layer, els] of Object.entries(res.layers || {})) {
      for (const el of els || []) {
        if (el.type === 'label' && typeof el.title === 'string' && el.title.includes(text)) return { layer, el };
      }
    }
    return null;
  }

  /** Tipo dell'oggetto in parole: "galassia a spirale (SABc)", "regione HII"... */
  function kindText(res) {
    const kind = res.kind || 'hii';
    if (kind === 'galassia' || kind === 'planetaria' || kind === 'supernova') {
      const lab = [...(res.layers.nome || []), ...(res.layers.puntini || [])].find((el) => el.type === 'label' && el.subtitle);
      if (lab) return lab.subtitle.charAt(0).toLowerCase() + lab.subtitle.slice(1);
    }
    return KIND_WORD[kind] || 'oggetto';
  }

  /** Nome più noto, per le distanze: "M42" o "IC 1848" invece della sigla Sharpless. */
  function knownName(res) {
    const reg = res.region;
    if (res.kind === 'supernova' && /^G\d{3}/.test(reg.name) && reg.commonName) return reg.commonName;
    if ((res.kind || 'hii') !== 'hii') return shortName(res);
    return (reg.aliases || []).find((a) => /^M\d+$/.test(a)) || (/^(Sh2|RCW|WISE)/.test(reg.name) && reg.ngcName) || reg.name;
  }

  function shortName(res) {
    const reg = res.region;
    return MESSIER_KINDS.has(reg.kind) && reg.messier ? reg.messier : reg.name;
  }

  /** Oggetti cliccabili: il contorno di ogni regione visibile e i dettagli di quelle scelte. */
  function photoTargets() {
    if (state.photoTargets) return state.photoTargets;
    const out = [];
    const img = state.image;
    const flags = selectionFlags();
    visibleResults().forEach((res, vi) => {
      const selected = !!flags[vi];
      // La regione: i suoi contorni o, se mancano, il cerchio del primo riferimento.
      const outlines = (res.layers.nome || []).filter((el) => el.type === 'outline' && (el.paths || []).length);
      const polys = outlines.flatMap((el) => el.paths.map(polyFromFlat)).filter((p) => p.length >= 3);
      const ref0 = res.kind === 'stelle' ? null : (res.refs || [])[0]; // le stelle si cliccano una per una
      if (polys.length) {
        const all = polys.flat();
        const xs = all.map((p) => p[0]);
        const ys = all.map((p) => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const rr = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
        out.push({ res, vi, selected, what: 'region', layer: 'nome', polys, area: polys.reduce((a, p) => a + polyArea(p), 0),
          ring: { x: cx, y: cy, r: rr }, name: regionTitle(res), sub: kindText(res) });
      } else if (ref0) {
        out.push({ res, vi, selected, what: 'region', layer: 'nome', circle: { x: ref0.x, y: ref0.y, r: ref0.r },
          area: Math.PI * ref0.r * ref0.r, ring: { x: ref0.x, y: ref0.y, r: ref0.r }, name: regionTitle(res), sub: kindText(res) });
      }
      if (!selected) return; // degli oggetti non scelti basta la regione (riquadro "Aggiungi")
      // Stelle di un ammasso: portano al loro punto nel diagramma. Le secondarie solo con lo zoom, quando compaiono (soglia di overlays.js).
      const hr = res.hr ? res.hr.stars : [];
      hr.forEach((s, si) => {
        if (s.zoomOnly && !(1 / Math.pow(state.zoomScale || 1, 0.85) < 0.45)) return;
        const r = img ? Math.max(6, img.width / 150) : 10;
        const reg = res.region;
        out.push({ res, vi, selected, what: 'hr', star: si, layer: 'membri', circle: { x: s.x, y: s.y, r }, area: Math.PI * r * r * 0.5,
          ring: { x: s.x, y: s.y, r }, name: s.n || `Stella di ${reg.messier || reg.name}`, sub: `stella dell'ammasso · ${shortName(res)}` });
      });
      // Dettagli con nome: stelle, regioni HII di una galassia, stella che illumina un bordo.
      (res.refs || []).slice(1).forEach((ref) => {
        if (hr.some((s) => s.n === ref.text)) return; // già nel diagramma
        if (ref.star && (visibleResults().some((x, k) => flags[k] && ref.host && x.region.name === ref.host) || out.some((t) => t.res === res && Math.hypot(t.circle.x - ref.x, t.circle.y - ref.y) < 1))) return; // già cliccabile come membro dell'ammasso, o sigla della stessa stella
        const lab = findLabel(res, ref.text);
        const layer = lab ? lab.layer : 'nome';
        const circ = (res.layers[layer] || []).find((el) => el.type === 'circle' && Math.hypot(el.x - ref.x, el.y - ref.y) <= 3);
        const r = circ ? circ.r : Math.min(ref.r || 20, 30);
        const sub = lab && lab.el.subtitle && !lab.el.subtitle.includes(ref.text) ? lab.el.subtitle : 'dettaglio';
        out.push({ res, vi, selected, what: 'ref', text: ref.text, layer, circle: { x: ref.x, y: ref.y, r },
          area: Math.PI * r * r, ring: { x: ref.x, y: ref.y, r }, name: ref.text, sub: res.kind === 'stelle' ? (sub === 'dettaglio' ? 'stella con un nome' : sub) : `${sub} · ${shortName(res)}` });
      });
      // Nodi di gas ionizzato senza nome (galassie): portano alla sezione sulle regioni HII.
      if ((res.kind || 'hii') === 'galassia' && (res.report || []).some((x) => x.key === 'hii')) {
        for (const el of res.layers.ionizzata || []) {
          if (el.type !== 'circle' || el.main) continue;
          out.push({ res, vi, selected, what: 'section', key: 'hii', layer: 'ionizzata', circle: { x: el.x, y: el.y, r: el.r },
            area: Math.PI * el.r * el.r * PHOTO_CLICK.knotPenalty, ring: { x: el.x, y: el.y, r: el.r },
            name: 'Nodo di gas ionizzato', sub: `regione HII · ${shortName(res)}` });
        }
      }
    });
    state.photoTargets = out;
    return out;
  }

  /** Coordinate dello schermo → pixel della foto (tiene conto dello zoom). */
  function photoPoint(clientX, clientY) {
    const img = $('stage-image');
    const rect = img.getBoundingClientRect();
    if (!rect.width || !img.naturalWidth) return null;
    const k = img.naturalWidth / rect.width;
    return { x: (clientX - rect.left) * k, y: (clientY - rect.top) * k, pxPerScreen: k };
  }

  /** Oggetti sotto il punto, dal più piccolo; con due equivalenti li restituisce entrambi. */
  function targetsAt(clientX, clientY) {
    if (!state.image || !state.results) return [];
    const p = photoPoint(clientX, clientY);
    if (!p) return [];
    const tol = PHOTO_CLICK.minHitScreenPx * p.pxPerScreen;
    const hits = photoTargets().filter((t) => {
      if (t.selected && !state.visibility[t.layer]) return false; // livello spento: non si clicca
      if (t.circle) return Math.hypot(p.x - t.circle.x, p.y - t.circle.y) <= Math.max(t.circle.r, tol);
      return t.polys.some((poly) => insidePoly(poly, p.x, p.y));
    }).sort((a, b) => a.area - b.area);
    if (!hits.length) return [];
    const same = hits.filter((t) => t.area <= hits[0].area * PHOTO_CLICK.sameSizeRatio && t.res !== hits[0].res);
    return [hits[0], ...same];
  }

  function stageBox(clientX, clientY) {
    const r = $('stage').getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top, w: r.width, h: r.height };
  }

  /** Mette un riquadro vicino al punto, senza farlo uscire dalla foto. */
  function placeNear(el, clientX, clientY) {
    const b = stageBox(clientX, clientY);
    el.style.left = '0px';
    el.style.top = '0px';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let x = b.x + 18;
    let y = b.y - h - 10;
    if (x + w > b.w - 6) x = b.x - w - 18;
    if (y < 6) y = b.y + 18;
    el.style.left = `${Math.max(6, Math.min(b.w - w - 6, x))}px`;
    el.style.top = `${Math.max(6, Math.min(b.h - h - 6, y))}px`;
  }

  function photoTip() {
    let tip = $('photo-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'photo-tip';
      tip.className = 'photo-tip zoom-ignore';
      tip.hidden = true;
      $('stage').appendChild(tip);
    }
    return tip;
  }

  function closePhotoPop() {
    const pop = $('photo-pop');
    if (pop) pop.remove();
  }

  function onPhotoHover(clientX, clientY) {
    const tip = photoTip();
    const stage = $('stage');
    const hits = clientX === null || $('photo-pop') ? [] : targetsAt(clientX, clientY);
    stage.classList.toggle('over-target', hits.length > 0);
    if (!hits.length) { tip.hidden = true; return; }
    const t = hits[0];
    const more = hits.length > 1 ? ` · altri ${hits.length - 1} qui` : '';
    tip.innerHTML = `<b>${esc(t.name)}</b><span>${esc(t.sub)}${more} · ${!t.selected ? 'non è nel report' : t.what === 'hr' ? 'clic per il diagramma' : 'clic per il report'}</span>`;
    tip.hidden = false;
    placeNear(tip, clientX, clientY);
  }

  function onPhotoClick(clientX, clientY) {
    closePhotoPop();
    const hits = targetsAt(clientX, clientY);
    if (!hits.length) return;
    photoTip().hidden = true;
    if (hits.length > 1) { showPhotoPop(clientX, clientY, hits, 'pick'); return; }
    openTarget(hits[0], clientX, clientY);
  }

  function openTarget(t, clientX, clientY) {
    if (!t.selected) { showPhotoPop(clientX, clientY, [t], 'add'); return; }
    flashOnPhoto(t.ring);
    if (t.what === 'hr') { openScheda('stelle', t.res, `@${t.star}`); return; }
    showInReport(t);
  }

  /** Riquadro sulla foto: scelta tra oggetti equivalenti, oppure "Aggiungi al report". */
  function showPhotoPop(clientX, clientY, list, mode) {
    const pop = document.createElement('div');
    pop.id = 'photo-pop';
    pop.className = 'photo-pop zoom-ignore';
    state.photoPop = list;
    if (mode === 'add') {
      const t = list[0];
      pop.innerHTML = `<b>${esc(t.name)}</b> · ${esc(t.sub)}<br>Non è nel report.` +
        '<div class="pop-actions"><button type="button" class="btn primary" data-photo-add="0">Aggiungi al report</button>' +
        '<button type="button" class="btn" data-photo-close>Chiudi</button></div>';
    } else {
      pop.innerHTML = '<span class="pop-title">Qui ci sono più oggetti:</span>' +
        list.map((t, i) => `<button type="button" class="pop-pick" data-photo-pick="${i}"><b>${esc(t.name)}</b> <span>${esc(t.sub)}</span></button>`).join('') +
        '<div class="pop-actions"><button type="button" class="btn" data-photo-close>Chiudi</button></div>';
    }
    $('stage').appendChild(pop);
    pop.dataset.cx = String(clientX);
    pop.dataset.cy = String(clientY);
    placeNear(pop, clientX, clientY);
  }

  function photoPopAction(e) {
    const pop = $('photo-pop');
    if (!pop || !pop.contains(e.target)) return false;
    const cx = Number(pop.dataset.cx);
    const cy = Number(pop.dataset.cy);
    const list = state.photoPop || [];
    const add = e.target.closest('[data-photo-add]');
    const pick = e.target.closest('[data-photo-pick]');
    if (e.target.closest('[data-photo-close]')) { closePhotoPop(); return true; }
    if (pick) { closePhotoPop(); const t = list[Number(pick.dataset.photoPick)]; if (t) openTarget(t, cx, cy); return true; }
    if (add) {
      const t = list[Number(add.dataset.photoAdd)];
      closePhotoPop();
      if (!t) return true;
      const flags = selectionFlags();
      flags[t.vi] = true;
      selectionChanged();
      // Dopo l'aggiunta i bersagli sono ricalcolati: si apre la regione appena aggiunta.
      const fresh = photoTargets().find((x) => x.vi === t.vi && x.what === 'region');
      if (fresh) openTarget(fresh, cx, cy);
      return true;
    }
    return true;
  }

  /** Anello sulla foto, senza spostare né ingrandire. */
  function flashOnPhoto(ring) {
    if (!ring) return;
    state.highlight = { x: ring.x, y: ring.y, r: Math.max(ring.r, 12) };
    renderOverlay();
    clearTimeout(state.highlightTimer);
    state.highlightTimer = setTimeout(() => { state.highlight = null; renderOverlay(); }, PHOTO_CLICK.flashMs);
  }

  /** Porta il report alla sezione dell'oggetto e la evidenzia per un momento. */
  function showInReport(t) {
    if (schedeDrawer) schedeDrawer.close(); // la scheda copre il report
    const block = $('report').querySelector(`.res-block[data-res="${t.vi}"]`);
    if (!block) return;
    const group = block.closest('.gr');
    if (group) GRUPPI.reveal(group, t.vi);
    let box = null;
    let word = null;
    if (t.what === 'ref') {
      word = [...block.querySelectorAll('button.ref')].find((b) => b.textContent.trim() === t.text) || null;
      box = word ? word.closest('.section') : null;
    } else if (t.what === 'section') {
      box = block.querySelector(`.section[data-key="${t.key}"]`);
    }
    if (!box) box = block.querySelector('h2.obj') ? block : block.querySelector('.section') || block;
    for (const el of $('report').querySelectorAll('.photo-hit, .photo-hit-word')) el.classList.remove('photo-hit', 'photo-hit-word');
    box.classList.add('photo-hit');
    if (word) word.classList.add('photo-hit-word');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: box === block ? 'start' : 'center', behavior: reduce ? 'auto' : 'smooth' });
    clearTimeout(state.reportHitTimer);
    state.reportHitTimer = setTimeout(() => {
      box.classList.remove('photo-hit');
      if (word) word.classList.remove('photo-hit-word');
    }, PHOTO_CLICK.flashMs);
  }

  function renderLayerButtons() {
    const sel = selectedResults();
    const merged = EX.mergeLayers(sel);
    // Solo i livelli che hanno qualcosa da mostrare per gli oggetti scelti.
    const defs = sel.length ? OV.LAYER_DEFS.filter((d) => OV.hasContent(merged, d.key)) : [];
    $('layer-buttons').innerHTML = defs.length
      ? defs.map((d) =>
        // Nome breve sul pulsante, completo nel suggerimento al passaggio del mouse.
        `<button type="button" class="layer-btn" data-layer="${d.key}" title="${esc(OV.layerName(d, sel).label)}" aria-pressed="${state.visibility[d.key] ? 'true' : 'false'}">` +
        `<span class="layer-dot" data-layer="${d.key}"></span><span>${esc(OV.layerName(d, sel).short)}</span></button>`).join('')
      : `<p class="layer-hint">${sel.length ? 'Nessun livello da mostrare per gli oggetti scelti.' : 'Seleziona un oggetto per vedere i livelli.'}</p>`;
    // Colore di questi livelli dal loro elenco: non serve una regola in styles.css.
    for (const key of ['membri', 'nomi', 'asterismi', 'puntini']) {
      const dot = $('layer-buttons').querySelector(`.layer-dot[data-layer="${key}"]`);
      if (dot) dot.style.background = OV.LAYER_DEFS.find((d) => d.key === key).color;
    }
  }

  /**
   * Soggetto principale della foto tra gli oggetti noti: quello indicato
   * dall'utente se c'è, altrimenti il più grande nel campo.
   */
  const normName = (t) => String(t || '').toUpperCase().replace(/[\s_.-]/g, '');

  /** Separazione in primi tra due punti del cielo. */
  function sepArcmin(a, b) {
    const r = Math.PI / 180;
    const s = Math.sin(((b.decDeg - a.decDeg) * r) / 2) ** 2 +
      Math.cos(a.decDeg * r) * Math.cos(b.decDeg * r) * Math.sin(((b.raDeg - a.raDeg) * r) / 2) ** 2;
    return (2 * Math.asin(Math.min(1, Math.sqrt(s)))) / r * 60;
  }

  /**
   * Oggetto dell'archivio di AstroDashboard PRO che corrisponde a una regione:
   * stesso nome (M42 ↔ Sh2-281, che ha M42 tra i suoi nomi) oppure stessa
   * posizione (centri entro max(5′, 1/4 della dimensione minore)).
   */
  function subjectFor(result) {
    if (!result) return null;
    const reg = result.region;
    const names = new Set([reg.name, reg.ngcName, ...(reg.aliases || [])].filter(Boolean).map(normName));
    const objs = state.objects || [];
    const byName = objs.find((o) => names.has(normName(o.name)));
    if (byName) return byName;
    if (result.kind === 'galassia') return galaxySubject(result, objs);
    return objs.find((o) => {
      const minSize = Math.min(reg.sizeArcmin || 10, o.sizeArcmin || 10);
      return sepArcmin(reg, o) <= Math.max(5, minSize / 4);
    }) || null;
  }

  /**
   * Galassie: vicino a una famosa ce ne sono spesso altre (NGC 7335 è a 4′ da NGC 7331), e la
   * vicinanza da sola darebbe loro il suo nome. L'oggetto dell'archivio va a chi ne porta la sigla;
   * se nessuna la porta, alla galassia più vicina alla sua posizione.
   */
  function galaxySubject(result, objs) {
    const key = (t) => normName(t).replace(/^HCG0+/, 'HCG');
    const namesOf = (r) => [r.region.name, r.region.ngcName, ...(r.region.aliases || [])].filter(Boolean).map(key);
    // "NGC 4038/4039" sono due galassie: NGC 4038 e NGC 4039.
    const idsOf = (o) => { const [a, ...more] = String(o.name || '').split('/'); return [a, ...more.map((n) => a.replace(/\d+\s*$/, n.trim()))].map(key); };
    const has = (r, o) => { const n = namesOf(r); return idsOf(o).some((id) => n.includes(id)); };
    const mine = objs.find((o) => has(result, o));
    if (mine) return mine;
    const others = (state.results || []).filter((r) => r !== result && r.kind === 'galassia');
    return objs.find((o) => {
      const sep = sepArcmin(result.region, o);
      return sep <= Math.max(1, (result.region.majorArcmin || 0) / 4) && !others.some((r) => has(r, o) || sepArcmin(r.region, o) < sep);
    }) || null;
  }

  const objLabel = (o) => (o.commonName ? `${o.commonName} (${o.name})` : o.name);

  /** Tipi di OpenNGC in italiano. */
  const NGC_TYPE_IT = {
    G: 'una galassia', GPair: 'una coppia di galassie', GTrpl: 'un tripletto di galassie', GGroup: 'un gruppo di galassie',
    OCl: 'un ammasso aperto', GCl: 'un ammasso globulare', '*Ass': 'un\'associazione stellare', PN: 'una nebulosa planetaria',
    SNR: 'un resto di supernova', RfN: 'una nebulosa a riflessione', Neb: 'una nebulosa', EmN: 'una nebulosa a emissione',
    HII: 'una regione HII', 'Cl+N': 'un ammasso stellare con nebulosa'
  };
  const NGC_TYPE_PLURAL = {
    G: 'le galassie', GPair: 'le galassie', GTrpl: 'le galassie', GGroup: 'le galassie', OCl: 'gli ammassi aperti',
    GCl: 'gli ammassi globulari', '*Ass': 'le associazioni stellari', PN: 'le nebulose planetarie', SNR: 'i resti di supernova',
    RfN: 'le nebulose a riflessione', Neb: 'le nebulose', EmN: 'le nebulose a emissione', 'Cl+N': 'gli ammassi con nebulosa'
  };

  /**
   * Soggetto della foto quando non c'è una regione HII: l'oggetto con il nome
   * indicato, altrimenti quello che occupa più spazio nella foto (OpenNGC).
   */
  function photoSubjectNgc() {
    const list = state.ngcObjects || [];
    if (!list.length) return null;
    const wanted = normName(state.objectName);
    const byName = wanted && list.find((o) => normName(o.name) === wanted || normName(o.messier) === wanted);
    return byName || list[0];
  }

  /** Oggetto dell'archivio di AstroDashboard PRO con lo stesso nome o nella stessa posizione. */
  function adpFor(o) {
    const objs = state.objects || [];
    const names = new Set([o.name, o.messier].filter(Boolean).map(normName));
    return objs.find((a) => names.has(normName(a.name))) ||
      objs.find((a) => sepArcmin(a, o) <= Math.max(2, (o.majorArcmin || 4) / 4)) || null;
  }

  /** Tipi di OpenNGC che un modello di a.l. arcana lucis sa analizzare. */
  const MODELLED = new Set(['G', 'OCl', 'GCl', 'PN', 'SNR', 'HII', 'RfN']);

  /** Report quando il soggetto non ha un modello, o il modello non è riuscito ad applicarsi. */
  function noModelHtml() {
    const subj = photoSubjectNgc();
    if (!subj) {
      return '<p>Nessuna regione HII catalogata e visibile in questa foto, e nessun oggetto NGC/IC riconosciuto nel campo.</p>';
    }
    const ids = [subj.messier, subj.name].filter(Boolean).join(', ');
    const what = NGC_TYPE_IT[subj.type] || 'un oggetto del catalogo NGC/IC';
    let h = `<p>Questa è ${subj.commonName ? `la ${esc(subj.commonName)} (${esc(ids)})` : esc(ids)}, ${what}.`;
    if (MODELLED.has(subj.type)) h += ' a.l. arcana lucis ha un modello per questo tipo di oggetto, ma in questa foto non è riuscito ad applicarlo: il motivo è nel Registro.</p>';
    else h += ` a.l. arcana lucis per ora analizza gli ammassi di stelle e di galassie, le galassie, le nebulose planetarie, i resti di supernova, i getti delle stelle in formazione, le regioni HII, le nebulose a riflessione e le nebulose oscure: ${NGC_TYPE_PLURAL[subj.type] ? `il modello per ${NGC_TYPE_PLURAL[subj.type]}` : 'il modello per questo tipo di oggetto'} arriverà più avanti.</p>`;
    const adp = adpFor(subj);
    if (adp) {
      h += '<div class="intro">';
      if (adp.description) h += `<p>${esc(adp.description)}</p>`;
      const meta = [adp.type, adp.distance ? `distanza ${adp.distance}` : null, adp.magnitude ? `magnitudine ${adp.magnitude}` : null].filter(Boolean).join(' · ');
      if (meta) h += `<p class="meta">${esc(meta)}</p>`;
      if (adp.tip) h += `<p class="tip"><b>Consiglio per fotografarla:</b> ${esc(adp.tip)}</p>`;
      if (adp.wikipedia && /^https:\/\//.test(adp.wikipedia)) h += `<p><a href="${esc(adp.wikipedia)}" target="_blank" rel="noopener">Approfondisci su Wikipedia</a></p>`;
      h += '<p class="small">Descrizione: archivio di <a href="https://astrodashboardpro.com" target="_blank" rel="noopener">AstroDashboard PRO</a>.</p></div>';
    }
    const others = (state.ngcObjects || []).filter((o) => o !== subj).slice(0, 8);
    if (others.length) h += `<p class="also small">Nella foto anche: ${others.map((o) => esc(o.commonName ? `${o.commonName} (${o.messier || o.name})` : o.messier || o.name)).join(', ')}.</p>`;
    h += '<p class="sources">Fonti: OpenNGC (M. Verga, CC-BY-SA 4.0).</p>';
    return h;
  }

  /** Nome di una regione per titoli ed elenchi: "Sh2-279 · Nebulosa Uomo che Corre". */
  function regionTitle(result) {
    const reg = result.region;
    // Le galassie si chiamano di solito con il numero di Messier (M101, non NGC 5457).
    const nm = MESSIER_KINDS.has(reg.kind) && reg.messier ? reg.messier : reg.name;
    return reg.commonName ? `${nm} · ${reg.commonName}` : nm;
  }

  /** Nome breve di una regione nell'elenco "Nella foto anche": "Grande Nebulosa di Orione (M42)". */
  function regionLabel(result) {
    const reg = result.region;
    const short = (reg.aliases || []).find((a) => /^M\d+$/.test(a)) || reg.name;
    return reg.commonName ? `${reg.commonName} (${short})` : reg.name;
  }

  /**
   * Altri oggetti nella foto: le regioni visibili non scelte e gli oggetti
   * dell'archivio che non corrispondono a nessuna regione.
   */
  function alsoInPhoto(chosen) {
    const list = Array.isArray(chosen) ? chosen : [chosen];
    const visible = visibleResults();
    const items = visible.filter((x) => !list.includes(x) && x.kind !== 'stelle').map(regionLabel);
    const matched = new Set(visible.map(subjectFor).filter(Boolean));
    for (const o of state.objects || []) if (!matched.has(o)) items.push(objLabel(o));
    return items;
  }

  /** Nome breve per i titoli con più oggetti: "Uomo che Corre" non serve, basta il nome comune. */
  function regionShort(result) {
    const reg = result.region;
    if (reg.kind === 'formazione') return reg.own ? reg.name : `oggetti HH di ${reg.name}`;
    return reg.commonName || reg.name;
  }

  function alsoHtml(chosen) {
    const items = alsoInPhoto(chosen);
    return items.length ? `<p class="also small">Nella foto anche: ${items.map(esc).join(', ')}.</p>` : '';
  }

  /** Riferimenti agli oggetti noti (sempre per primi: stessi indici per ogni regione). */
  function objectRefs() {
    const out = [];
    for (const o of state.objects || []) {
      const p = state.wcs && state.wcs.skyToPixel(o.raDeg, o.decDeg);
      if (!p) continue;
      const rr = Math.max(30, state.wcs.arcsecToPixels(((o.sizeArcmin || 10) * 60) / 2));
      out.push({ text: objLabel(o), x: p.x, y: p.y, r: rr });
      if (o.commonName) out.push({ text: o.name, x: p.x, y: p.y, r: rr });
    }
    return out;
  }

  /** Stelle con un nome: cliccabili nei testi di tutti gli oggetti ("Alnitak non è la stella che…"). */
  const starRefs = (except) => state.results.filter((x) => x.kind === 'stelle' && !except.includes(x)).flatMap((x) => x.refs.slice(1));

  /** Riferimenti cliccabili di un risultato: oggetti noti, regione, stelle principali. */
  function refsFor(r) {
    return [...objectRefs(), ...(r && r.refs ? r.refs : []), ...starRefs([r])];
  }

  /** Riferimenti di più regioni insieme (per il report con più oggetti nell'app). */
  function refsForAll(list) {
    return [...objectRefs(), ...list.flatMap((r) => r.refs || []), ...starRefs(list)];
  }

  /** Posizione di un oggetto nella foto dal catalogo (null se il centro è fuori). */
  function placeOf(region) {
    const p = state.wcs.skyToPixel(region.raDeg, region.decDeg);
    if (!p || p.x < 0 || p.y < 0 || p.x >= state.image.width || p.y >= state.image.height) return null;
    const r = state.wcs.arcsecToPixels((region.majorArcmin || region.sizeArcmin || 0) * 30);
    return { x: p.x, y: p.y, r: Math.min(Math.max(30, r), state.image.height / 3) };
  }

  /** Oggetti dello stesso tipo da raccontare insieme (report/gruppi.js), da due in su: [{ kind, items }]. */
  function groupsOf(sel) {
    const f = state.wcs.fieldInfo(); const vis = visibleResults();
    const near = state.wcs.arcsecToPixels(20);
    const stars = vis.filter((x) => x.kind === 'stelle').flatMap((x) => x.refs || []).filter((x) => x.star);
    const o = {
      model: GALAXY, fieldDeg: Math.max(f.widthDeg, f.heightDeg), place: placeOf,
      starName: (ra, dec) => { const p = state.wcs.skyToPixel(ra, dec); const s = p && stars.find((x) => Math.hypot(x.x - p.x, x.y - p.y) <= Math.max(3, near)); return s ? s.text : ''; },
      clusters: vis.filter((x) => x.kind === 'ammasso-aperto').map(({ region: g }) => ({ n: g.messier || g.name, alt: g.commonName || '', ra: g.raDeg, de: g.decDeg, radiusDeg: (g.majorArcmin || 0) / 120, ly: g.distance ? g.distance.pc * 3.26156 : null }))
    };
    return GRUPPI.KINDS.map((kind) => ({ kind, list: sel.filter((x) => (x.kind || 'hii') === kind) })).filter((x) => x.list.length > 1)
      .map(({ kind, list }) => {
        const items = list.map((x) => GRUPPI.describe(x, { ...o, i: vis.indexOf(x) }));
        if (kind === 'galassia') for (const g of GRUPPI.samples(items)) g.crop = cropOf(g.x, g.y);
        return { kind, items };
      });
  }

  /** Ritaglio ingrandito della foto attorno a un punto (36 pixel di lato), come immagine JPG. */
  function cropOf(x, y) {
    const photo = $('stage-image'); const k = photo.naturalWidth / state.image.width;
    if (!photo.complete || !(k > 0)) return '';
    const url = photo.src; const key = `${Math.round(x)},${Math.round(y)}`;
    if (!state.crops || state.crops.url !== url) state.crops = { url, map: new Map() };
    if (!state.crops.map.has(key)) {
      const side = 36 * k; const c = document.createElement('canvas'); c.width = 144; c.height = 144;
      const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photo, x * k - side / 2, y * k - side / 2, side, side, 0, 0, 144, 144);
      state.crops.map.set(key, c.toDataURL('image/jpeg', 0.9));
    }
    return state.crops.map.get(key);
  }

  /**
   * Distanza da scrivere nell'introduzione: la stessa del report, così l'oggetto non ne ha due.
   * Quella dell'archivio (scritta a mano) serve solo se i cataloghi non danno niente.
   */
  function introDistance(result, archive) {
    const d = result && result.region ? DIST.distanceOf(result) : null;
    const it = (x, n) => x.toLocaleString('it-IT', { maximumFractionDigits: n, useGrouping: 'always' });
    // Gli studi non concordano: l'intervallo del report, non il valore singolo dell'archivio.
    const dis = !(d && d.pc > 0) && result && result.region && result.region.disputed;
    if (dis) { const n = (pc) => it(Number((pc * 3.26156).toPrecision(3)), 0); return `distanza discussa, tra ${n(dis.lo)} e ${n(dis.hi)} anni luce`; }
    if (!d || !(d.pc > 0)) return archive ? `distanza ${archive}` : null;
    const ly = d.pc * 3.26156;
    const text = ly >= 1e9 ? `${it(ly / 1e9, 1)} miliardi di anni luce` : ly >= 1e6 ? `${it(ly / 1e6, ly < 1e7 ? 1 : 0)} milioni di anni luce` : `${it(Number(ly.toPrecision(ly < 1000 || d.rough ? 2 : 3)), 0)} anni luce`;
    return `distanza circa ${text}${d.rough ? ' (stima incerta)' : ''}`;
  }

  /** "Questa è la Nebulosa Aquila", "Questo è il Quintetto di Stephan", "Queste sono le Pleiadi". */
  function thisIs(name) {
    if (/^Le /.test(name)) return `Queste sono le ${name.slice(3)}`;
    if (/^Galassie /.test(name)) return `Queste sono le ${name}`;
    if (/^(Elmo|Ammasso) /.test(name)) return `Questo è l'${name}`;
    if (/^(Quintetto|Doppio|Fantasma|Piccolo|Grande Ammasso)/.test(name)) return `Questo è il ${name}`;
    if (/^(M|NGC |IC )\d/.test(name)) return `Questa è ${name}`;
    return `Questa è la ${name}`;
  }

  /** Introduzione: "Questa è la Nebulosa Aquila (M16)", dall'archivio di AstroDashboard PRO. */
  function introHtml(interactive, result = currentResult()) {
    const subj = subjectFor(result);
    if (!subj) return '';
    const refs = interactive ? objectRefs() : null;
    const name = objLabel(subj);
    const title = String(result && result.kind).startsWith('ammasso') ? name : subj.commonName ? thisIs(name) : `Questo è ${name}`;
    const meta = [subj.type, introDistance(result, subj.distance), subj.magnitude ? `magnitudine ${subj.magnitude}` : null]
      .filter(Boolean).join(' · ');
    let h = '<div class="intro">';
    h += `<h3>${EX.linkify(title, refs)}</h3>`;
    if (meta) h += `<p class="meta">${esc(meta)}</p>`;
    if (subj.description) h += `<p>${esc(subj.description)}</p>`;
    if (subj.tip) h += `<p class="tip"><b>Consiglio per fotografarla:</b> ${esc(subj.tip)}</p>`;
    if (subj.wikipedia && /^https:\/\//.test(subj.wikipedia)) {
      h += `<p><a href="${esc(subj.wikipedia)}" target="_blank" rel="noopener">Approfondisci su Wikipedia</a></p>`;
    }
    h += '<p class="small">Descrizione: archivio di <a href="https://astrodashboardpro.com" target="_blank" rel="noopener">AstroDashboard PRO</a>.</p></div>';
    return h;
  }

  /** "Uno studio da leggere" e le ricerche nell'archivio, per gli oggetti scelti e per il soggetto indicato dall'utente, anche se non ha un modello. */
  function studioHtml(paper = false) {
    const sel = selectedResults().filter((r) => !['stelle', 'campo'].includes(r.kind)); const ngc = photoSubjectNgc();
    const wanted = normName(state.objectName); const subj = ngc && (!visibleResults().length || (wanted && [ngc.name, ngc.messier].some((n) => normName(n) === wanted))) ? ngc : null;
    const of = (g) => [g.messier, g.ngcName, g.name, ...(g.aliases || [])].filter(Boolean);
    return STUDI.html(STUDI.choose(sel.map((r) => of(r.region).concat((subjectFor(r) || {}).name || [])).concat(subj ? [of(subj)] : []), state.objectName), paper);
  }

  { const s = new CSSStyleSheet(); s.replaceSync(STUDI.css()); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }

  function renderReport() {
    const sel = selectedResults();
    const r = sel[0] || null;
    // Oggetti non visibili: si cita solo il motivo delle regioni HII (le nebulose oscure
    // e a riflessione non visibili sono molte e restano nel registro).
    const hidden = state.results.filter((x) => !x.visible && (x.report || []).length && (x.kind || 'hii') === 'hii');
    state.refs = refsForAll(sel);
    state.group = [];
    let html = (sel.length ? alsoHtml(sel) : '');
    if (objectsOnly(sel).length === 1) html += introHtml(true, r);
    html += '<h2>Report</h2>';
    html += EX.fieldLine(state.results, SCHEDE.view3d(schedaContext(null)));
    if (state.catalogError) {
      html += '<p>Il plate solving è riuscito, ma i cataloghi astronomici non hanno risposto: gli oggetti nel campo non sono stati identificati. ' +
        'Di solito è un guasto temporaneo dei servizi: riprova più tardi.</p>' +
        '<p><button type="button" class="btn" data-action="retry-catalogs">Cerca in rete</button></p>';
    } else if (!visibleResults().some((x) => x.kind !== 'stelle') && !sel.length) {
      html += noModelHtml();
    } else if (!sel.length) {
      html += '<p>Nessun oggetto scelto: spunta uno o più oggetti nel pannello "Cosa vuoi vedere?".</p>';
    } else {
      // Soggetto della foto senza modello (es. M27, planetaria) e nessuna regione HII:
      // lo si dice prima delle nebulose oscure o a riflessione trovate attorno.
      const subj = photoSubjectNgc();
      const vis = visibleResults();
      if (subj && !['RfN'].includes(subj.type) && !vis.some((r) => (r.kind || 'hii') === 'hii') &&
        !vis.some((r) => sepArcmin(r.region, subj) <= Math.max(3, (subj.majorArcmin || 4) / 2) || (r.region.aliases || []).some((a) => normName(a) === normName(subj.name)))) {
        html += noModelHtml();
      } else if (!vis.some((x) => x.kind !== 'stelle')) {
        html += noModelHtml(); // solo stelle con un nome: nessun oggetto analizzato
      }
      const objRefCount = objectRefs().length;
      let offset = objRefCount;
      const visIdx = visibleResults();
      const groups = groupsOf(sel);
      state.group = groups.flatMap((x) => x.items);
      for (const x of sel) {
        const group = groups.find((y) => y.items[0].i === visIdx.indexOf(x));
        if (group) html += `<div class="gr" data-res="${group.items[0].i}">${GRUPPI.html(group.items)}</div>`;
        const g = state.group.find((y) => y.i === visIdx.indexOf(x));
        // Dove porta "mostra nella foto": il primo riferimento dell'oggetto è l'oggetto stesso.
        let at = offset;
        if (!(x.refs || []).length) { const p = placeOf(x.region); at = p ? state.refs.push({ text: '', ...p }) - 1 : -1; }
        if (g) g.ref = at;
        // Blocco del risultato: serve al clic sulla foto per trovare la sezione giusta.
        html += `<div class="res-block" data-res="${visIdx.indexOf(x)}">`;
        if (sel.length > 1) {
          // "Mostra nella foto": il primo riferimento della regione è la regione stessa.
          html += `<h2 class="obj">${esc(regionTitle(x))}${at < 0 ? '' : ` <button type="button" class="ref obj-focus" data-ref="${at}">mostra nella foto</button>`}</h2>`;
          if (objectsOnly(sel).length > 1) html += introHtml(true, x);
        }
        html += x.report.map((s, i) => x.kind === 'stelle' ? `<div class="section">${EX.starSection(s, i, state.refs)}</div>` : `<div class="section"${s.key ? ` data-key="${esc(s.key)}"` : ''}><h3>${i + 1}. ${esc(s.title)}</h3>${s.dist ? GRUPPI.distance(s.dist, EX.bodyHtml(s.text, state.refs)) : EX.bodyHtml(s.text, state.refs)}</div>`).join('');
        if (x.sources.length) html += `<p class="sources">Fonti: ${x.sources.map(esc).join('; ')}.</p>`;
        html += '</div>';
        offset += (x.refs || []).length;
      }
    }
    html += studioHtml();
    // Un oggetto già riconosciuto con un altro tipo (es. NGC 1432, a riflessione) non è "non visibile".
    const known = new Set(visibleResults().flatMap((x) => [x.region.name, x.region.messier, ...(x.region.aliases || [])]).filter(Boolean).map(normName));
    const missing = hidden.filter((h) => ![h.region.name, ...(h.region.aliases || [])].some((n) => known.has(normName(n))));
    // Le regioni HII senza un nome proprio ("[K98d] 18") stanno in una frase sola.
    const coded = missing.filter((h) => /^\[/.test(h.region.name));
    if (coded.length) {
      const g = visibleResults().find((x) => x.kind === 'galassia' && coded.every((h) => sepArcmin(x.region, h.region) <= (x.region.majorArcmin || 0) * 0.6));
      const n = coded.length;
      html += `<p class="sources">${esc(`${g ? `In ${shortName(g)}` : 'In questo campo'} il catalogo segnala anche ${n === 1 ? 'una regione HII troppo piccola o debole' : `${n} regioni HII troppo piccole o deboli`} per vedersi in questa foto.`)}</p>`;
    }
    for (const h of missing.filter((x) => !coded.includes(x))) {
      html += `<p class="sources">${esc(h.report[0].text)}</p>`;
    }
    const diag = [...state.notes, ...state.catalogNotes, ...(state.catalogError ? [`Dettaglio: ${state.catalogError}`] : []), ...sel.flatMap((x) => x.diagnostics || [])];
    if (!state.catalogError) html += onlineHtml();
    if (diag.length) html += `<div class="diagnostics"><p>${diag.map(esc).join('<br>')}</p></div>`;
    $('report').innerHTML = html;
    // Oggetti raggruppati: le schede complete vanno sotto la loro voce, chiuse.
    for (const box of $('report').querySelectorAll('.gr')) {
      GRUPPI.fill(box, (i) => $('report').querySelector(`.res-block[data-res="${i}"]`));
      SCHEDE.markTerms(box, box.querySelectorAll('.gr-txt'), isGalaxyKind(visibleResults()[Number(box.dataset.res)]));
    }
    // Grafici del report: si possono salvare come immagine (nel PDF ci sono già).
    for (const cf of $('report').querySelectorAll('.cf')) {
      cf.insertAdjacentHTML('beforeend', `<div class="cf-save"><button type="button" class="btn-mini" data-graph="" aria-expanded="false">Salva come immagine</button><span hidden>${shareViews.formats.map(([f, t]) => `<button type="button" class="btn-mini" data-graph="${f}">${t}</button>`).join('')}</span></div>`);
    }
    // Termini tecnici sottolineati: aprono la scheda che li spiega.
    for (const b of $('report').querySelectorAll('.res-block')) {
      SCHEDE.markTerms(b, b.querySelectorAll('.section p, .section li'), isGalaxyKind(visibleResults()[Number(b.dataset.res)]));
    }
    renderExplore();
  }

  /** Pannello "Oggetti nella foto": una casella per regione, più Tutti / Nessuno. */
  function renderRegionPicker() {
    const visible = visibleResults();
    const flags = selectionFlags();
    $('region-picker').hidden = visible.length < 2;
    // Sottogruppi per tipo, ognuno con una casella che sceglie o toglie tutto il gruppo.
    $('region-list').innerHTML = KIND_GROUPS.map(([kind, label]) => {
      const items = visible.map((r, i) => [r, i]).filter(([r]) => (r.kind || 'hii') === kind);
      if (!items.length) return '';
      const all = items.every(([, i]) => flags[i]);
      const some = items.some(([, i]) => flags[i]);
      return '<div class="region-group">' +
        `<label class="region-check group"><input type="checkbox" data-group="${kind}"${all ? ' checked' : ''}${!all && some ? ' data-mixed="1"' : ''}>` +
        `<span>${esc(label)}</span><span class="region-kind">${items.length}</span></label>` +
        items.map(([r, i]) => `<label class="region-check sub"><input type="checkbox" data-region="${i}"${flags[i] ? ' checked' : ''}>` +
          `<span>${esc(regionTitle(r))}</span></label>`).join('') + '</div>';
    }).join('');
    for (const b of $('region-list').querySelectorAll('input[data-mixed]')) b.indeterminate = true;
  }

  function selectionChanged() {
    closePhotoPop();
    if (state.focusKey) unfocus(); // i nomi del testo cambiano
    renderRegionPicker();
    renderLayerButtons();
    renderOverlay();
    renderReport();
    scheduleAlbumUpdate();
  }

  async function renderAnalysis() {
    closePhotoPop();
    if (schedeDrawer) schedeDrawer.reset(); // la scheda parlava dell'analisi precedente
    await waitForImage($('stage-image'));
    const f = state.wcs ? state.wcs.fieldInfo() : null;
    $('stage-caption').textContent = f
      ? `Campo ${f.widthDeg.toFixed(2)}° × ${f.heightDeg.toFixed(2)}°, scala ${f.scaleArcsecPerPixel.toFixed(2)}″/pixel. Colori: ${PAL.label(state.colors)}. ${solverText()}`
      : '';
    // Nuova foto: si riparte dall'immagine intera.
    const zoomKey = state.file ? state.file.path : null;
    if (state.zoomFor !== zoomKey && state.zoom) {
      state.zoomFor = zoomKey;
      state.zoom.reset(true);
    }
    const countKind = (k) => state.results.filter((r) => r.visible && (r.kind || 'hii') === k).length;
    const nH = countKind('hii'); const nR = countKind('riflessione'); const nD = countKind('oscura'); const nG = countKind('galassia');
    const nP = countKind('planetaria'); const nPP = countKind('protoplanetaria');
    const nF = countKind('formazione');
    const nS = countKind('supernova');
    const nA = countKind('ammasso-aperto') + countKind('ammasso-globulare') + countKind('ammasso-galassie');
    const found = [nA ? `Ammassi: ${nA}` : null, nG ? `Galassie: ${nG}` : null, nP ? `Planetarie: ${nP}` : null, nPP ? `Protoplanetarie: ${nPP}` : null, nS ? `Resti di supernova: ${nS}` : null, nF ? `Getti HH: ${nF === 1 ? '1 regione' : `${nF} regioni`}` : null, nH ? `Regioni HII: ${nH}` : null, nR ? `A riflessione: ${nR}` : null, nD ? `Oscure: ${nD}` : null].filter(Boolean);
    setChips([
      { text: 'Plate solving riuscito', kind: 'ok' },
      state.catalogError
        ? { text: 'Cataloghi non raggiungibili', kind: 'warn' }
        : { text: found.length ? found.join(' · ') : 'Nessuna nebulosa analizzata visibile', kind: 'info' },
      colorChip(state.image)
    ]);
    renderRegionPicker();
    renderLayerButtons();
    renderOverlay();
    renderColorBox();
    renderReport();
  }

  function toggleLayer(key) {
    state.visibility[key] = !state.visibility[key];
    renderOverlay(); // le scritte accese si ridispongono
    const b = $('layer-buttons').querySelector(`button[data-layer="${key}"]`);
    if (b) b.setAttribute('aria-pressed', state.visibility[key] ? 'true' : 'false');
    scheduleAlbumUpdate();
  }

  /* ------------------------------------------------------------------ */
  /* Album                                                               */
  /* ------------------------------------------------------------------ */

  /** Prepara i risultati per il salvataggio (le maschere diventano array normali). */
  function serializeResults(results) {
    return JSON.parse(JSON.stringify(results, (k, v) => (v instanceof Uint8Array ? Array.from(v) : v)));
  }

  /** Titolo di report ed esportazioni: gli oggetti spuntati, altrimenti il nome digitato o il file. */
  function analysisTitle() {
    const sel = objectsOnly(selectedResults());
    const subj = !sel.length && !visibleResults().length ? photoSubjectNgc() : null;
    return EX.combinedTitle(sel.map((r) => ({ full: regionTitle(r), short: regionShort(r) })))
      || (subj ? [subj.messier || subj.name, subj.commonName].filter(Boolean).join(' · ') : '')
      || state.objectName || state.file.name;
  }

  /** Nome dei file esportati: le sigle degli oggetti (M42-Sh2-279), al massimo 4. */
  function fileTitle() {
    const sel = objectsOnly(selectedResults());
    if (!sel.length) return analysisTitle();
    const ids = [...new Set(sel.map((r) => (r.region.kind === 'formazione' ? (r.region.own ? r.region.name : `HH ${r.region.name}`)
      : (r.region.aliases || []).find((a) => /^M\d+$/.test(a)) || r.region.name)))];
    if (sel.length === 1) return analysisTitle();
    return ids.length > 4 ? `${ids.slice(0, 4).join('-')}-e-altri-${ids.length - 4}` : ids.join('-');
  }

  async function ensureAlbum() {
    state.settings = await api.settings.get();
    if (state.settings.albumOpen) return true;
    const dir = await api.album.choose();
    if (!dir) return false;
    state.settings = await api.settings.get();
    return true;
  }

  async function saveToAlbum() {
    if (!state.image || !state.solution) return;
    if (!(await ensureAlbum())) return;
    const photo = $('stage-image');
    const thumbnail = await EX.thumbnail(photo);
    const { wcs, ...metaNoWcs } = state.image.meta;
    const analysis = {
      title: analysisTitle(),
      object: state.objectName || null,
      date: state.image.meta.date,
      album: albumInfo(),
      stretched: state.image.stretched || undefined,
      colors: state.colors,
      palette: legacyPalette(),
      source: state.image.source,
      width: state.image.width,
      height: state.image.height,
      reducedFrom: state.displayBlob && state.image.reduced > 1 ? [state.image.originalWidth, state.image.originalHeight] : state.image.reducedFrom,
      imageMeta: metaNoWcs,
      solution: state.solution,
      flipY: state.flipY,
      solver: state.solver,
      objects: state.objects || [],
      ngcObjects: state.ngcObjects || [],
      notes: [...state.notes, ...state.catalogNotes],
      catalogError: state.catalogError,
      results: serializeResults(state.results),
      visibility: state.visibility,
      regionIndex: state.regionIndex,
      selected: selectionFlags(),
      // Registro dell'elaborazione, solo se scelto in Impostazioni.
      log: state.settings && state.settings.saveLogWithAnalysis
        ? logState.entries.filter((e) => !e.saved && e.t >= (state.analysisLogFrom || 0) && e.t <= (state.analysisLogTo || Date.now()))
        : undefined
    };
    // FITS e foto molto grandi: si salva la versione usata per l'analisi, non l'originale.
    const reduced = state.displayBlob ? await state.displayBlob.arrayBuffer() : undefined;
    const entry = await api.album.add({ imagePath: state.file.path, analysis, thumbnail, reduced });
    state.albumId = entry.id;
    state.albumInfo = analysis.album;
    const title = analysis.album.title || entry.title;
    toast(`Salvata nell'album, in "${CATEGORIE.LABELS[analysis.album.category]}": ${title}`, true);
    if (reduced) log('info', `Nell'album c'è la versione usata per l'analisi (${Math.max(1, Math.round(reduced.byteLength / 1e6))} MB), non il file originale, che resta dove si trova.`);
    log('info', `Salvata nell'album: ${title}${analysis.log ? ` (con ${analysis.log.length} righe di registro)` : ''}`);
  }

  let updateTimer = null;
  function scheduleAlbumUpdate() {
    if (!state.albumId) return;
    clearTimeout(updateTimer);
    updateTimer = setTimeout(() => guard(() =>
      api.album.update(state.albumId, { visibility: state.visibility, regionIndex: state.regionIndex, selected: selectionFlags() })), 800);
  }

  /** Categoria, tipo e titolo per l'album; la categoria scelta a mano non cambia più. */
  function albumInfo() {
    const auto = CATEGORIE.classify({ results: state.results, ngcObjects: state.ngcObjects, object: state.objectName, distanceOf: DIST.distanceOf });
    auto.rule = CATEGORIE.RULE;
    return state.albumInfo && state.albumInfo.manual ? { ...auto, category: state.albumInfo.category, manual: true } : auto;
  }

  const albumThumbs = new Map(); // miniature già lette: id → URL
  let albumEntries = [];
  let albumFilter = '';
  let albumBy = 'tipo';
  let albumSize = 178;     // larghezza minima di una miniatura, in pixel
  let albumView = 'mondi'; // 'mondi' (3D, src/album3d.js) o 'mini'
  let album3d = null;
  try { if (localStorage.getItem('album-by') === 'data') albumBy = 'data'; if (localStorage.getItem('album-view') === 'mini') albumView = 'mini'; albumSize = Number(localStorage.getItem('album-size')) || albumSize; } catch (_) { /* facoltativo */ }

  async function renderAlbum() {
    await guard(async () => {
      state.settings = await api.settings.get();
      $('trash').hidden = true;
      if (!state.settings.albumOpen) {
        $('album-empty').hidden = false;
        $('btn-album-first').hidden = false;
        $('album-empty-text').textContent = 'Scegli una cartella del tuo computer dove a.l. arcana lucis salverà le foto analizzate e i loro report.';
        $('album-groups').innerHTML = '';
        $('album-bar').hidden = true;
        $('album-view').hidden = true;
        $('album-3d').hidden = true;
        $('album-path').textContent = '';
        return;
      }
      $('album-path').textContent = state.settings.albumDir;
      const entries = await api.album.list({});
      await classifyOld(entries);
      const ids = new Set(entries.map((e) => e.id));
      for (const [id, url] of albumThumbs) if (!ids.has(id)) { if (url) URL.revokeObjectURL(url); albumThumbs.delete(id); }
      for (const e of entries) {
        if (albumThumbs.has(e.id)) continue;
        let url = '';
        try {
          const bytes = e.hasThumbnail ? await api.album.thumbnail(e.id) : null;
          if (bytes) url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
        } catch (_) { /* miniatura mancante: la scheda resta senza immagine */ }
        albumThumbs.set(e.id, url);
      }
      albumEntries = entries;
      drawAlbum();
    });
  }

  /**
   * Analisi salvate prima delle categorie o delle distanze: si ricavano una volta sola dai dati salvati.
   * Si aggiunge solo la voce "album": foto, risultati e titolo restano come sono.
   */
  async function classifyOld(entries) {
    const old = entries.filter((e) => !e.album || e.album.ly === undefined || e.album.rule !== CATEGORIE.RULE);
    if (!old.length) return;
    log('info', `Album: ricavo categoria e distanza di ${old.length === 1 ? 'un\'analisi salvata' : `${old.length} analisi salvate`}.`);
    for (const e of old) {
      try {
        const rec = await api.album.get(e.id);
        const info = CATEGORIE.classify({ results: rec.results, ngcObjects: rec.ngcObjects, object: rec.object, distanceOf: DIST.distanceOf });
        e.album = e.album && e.album.manual ? { ...e.album, ...info, category: e.album.category, manual: true } : { ...info };
        e.album.rule = CATEGORIE.RULE;
        await api.album.update(e.id, { album: e.album });
      } catch (err) {
        e.album = { category: 'altro', kind: '', also: '', title: '', ly: 0, ...(e.album || {}) };
        log('warn', `Album: categoria di "${e.title}" non ricavata (${err.message}).`);
      }
    }
  }

  const albumDate = (e) => new Date(e.createdAt);
  const albumTitle = (e) => String((e.album && e.album.title) || e.title).split(' · ').map(CATEGORIE.italian).join(' · ');

  /** Scheda: foto piccola che apre l'analisi, nome, data, tipo; il resto è nel menu "⋯". */
  function albumCard(e) {
    const a = e.album; const t = esc(albumTitle(e)); const url = albumThumbs.get(e.id); const d = albumDate(e); const id = esc(e.id);
    const when = Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
    return `<li class="album-card"><button type="button" class="album-photo" data-open="${id}" aria-label="Apri: ${t}">${url ? `<img class="thumb" src="${url}" alt="">` : '<span class="thumb"></span>'}</button>` +
      `<div class="meta"><span class="title" title="${t}">${t}</span><span class="when" title="Analisi del ${when}">${when}</span><span class="sub">${esc(a.kind)}</span></div>` +
      `<div class="album-more"><button type="button" class="btn" data-more="${id}" aria-expanded="false" aria-label="Altre azioni: ${t}">⋯</button>` +
      `<div class="album-menu" hidden><button type="button" class="btn" data-open="${id}">Apri</button>` +
      (a.also ? `<p>Nella foto anche: ${esc(a.also)}.</p>` : '') +
      `<label>Categoria<select data-category="${id}">${Object.entries(CATEGORIE.LABELS).map(([k, n]) => `<option value="${k}"${k === a.category ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` +
      `<button type="button" class="btn" data-remove="${id}">Elimina</button></div></div></li>`;
  }

  /** Apre il menu "⋯" di una scheda (null: li chiude tutti). */
  function toggleAlbumMenu(button) {
    for (const b of $('album-groups').querySelectorAll('[data-more]')) {
      const menu = b.nextElementSibling;
      menu.hidden = b !== button || !menu.hidden;
      b.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) {
        // Con le miniature piccole il menu è più largo della scheda: non deve uscire a sinistra.
        menu.style.right = '';
        const left = menu.getBoundingClientRect().left;
        if (left < 8) menu.style.right = `${left - 8}px`;
        menu.querySelector('button').focus();
      }
    }
  }

  /** Dimensione delle miniature: si applica subito e si ricorda. Sotto i 140 pixel resta solo nome e data. */
  function setAlbumSize(px) {
    const r = $('album-size');
    albumSize = Math.max(Number(r.min), Math.min(Number(r.max), Math.round(px)));
    r.value = albumSize;
    r.setAttribute('aria-valuetext', `${albumSize} pixel`);
    $('album-groups').style.setProperty('--mini', `${albumSize}px`);
    $('album-groups').classList.toggle('small', albumSize < 140);
    try { localStorage.setItem('album-size', String(albumSize)); } catch (_) { /* facoltativo */ }
  }

  /** Cambia vista dell'album e la ricorda per la volta dopo. */
  function setAlbumView(view) {
    albumView = view;
    try { localStorage.setItem('album-view', view); } catch (_) { /* facoltativo */ }
    drawAlbum();
  }

  /** Vista in 3D: i mondi e il viaggio nelle distanze (src/album3d.js). */
  function drawAlbum3d() {
    if (!album3d) {
      album3d = ALBUM3D.create($('album-3d'), {
        labels: CATEGORIE.LABELS, farText: SCHEDE.farText, epoch: SCHEDE.epoch,
        onOpen: (id) => guard(() => openFromAlbum(id)),
        onList: (category, message) => { albumFilter = category || ''; setAlbumView('mini'); if (message) toast(message, true); }
      });
    }
    album3d.show(albumEntries.map((e) => ({ id: e.id, title: albumTitle(e), category: CATEGORIE.LABELS[e.album.category] ? e.album.category : 'altro', url: albumThumbs.get(e.id) || '', ly: e.album.ly || 0 })));
  }

  /** Disegna l'album già letto: in 3D, o in miniature per tipologia o per mese, con filtro e ricerca. */
  function drawAlbum() {
    const in3d = albumView === 'mondi' && albumEntries.length > 0;
    $('album-view').hidden = !albumEntries.length;
    for (const b of $('album-view').querySelectorAll('[data-view3d]')) b.setAttribute('aria-pressed', String((b.dataset.view3d === 'mondi') === in3d));
    $('album-3d').hidden = !in3d;
    $('album-path').hidden = in3d;
    $('album-groups').hidden = in3d;
    if (in3d) { $('album-bar').hidden = true; $('album-empty').hidden = true; $('album-groups').innerHTML = ''; drawAlbum3d(); return; }
    const count = (k) => albumEntries.filter((e) => e.album.category === k).length;
    if (albumFilter && !count(albumFilter)) albumFilter = '';
    $('album-bar').hidden = !albumEntries.length;
    for (const b of $('album-bar').querySelectorAll('[data-by]')) b.setAttribute('aria-pressed', String(b.dataset.by === albumBy));
    $('album-filter').innerHTML = '<span>Mostra</span>' + [['', 'Tutte', albumEntries.length], ...Object.entries(CATEGORIE.LABELS).map(([k, n]) => [k, n, count(k)]).filter((c) => c[2])]
      .map(([k, n, c]) => `<button type="button" class="album-chip" data-filter="${k}" aria-pressed="${k === albumFilter}">${n} (${c})</button>`).join('');

    const q = $('album-search').value.trim().toLowerCase();
    const list = albumEntries.filter((e) => (!albumFilter || e.album.category === albumFilter) &&
      (!q || `${albumTitle(e)} ${e.title} ${e.object || ''}`.toLowerCase().includes(q)));
    const groups = new Map(albumBy === 'tipo' ? Object.values(CATEGORIE.LABELS).map((n) => [n, []]) : []);
    for (const e of list) { // l'elenco arriva già dalla più recente
      const m = albumDate(e).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
      const g = albumBy === 'tipo' ? CATEGORIE.LABELS[e.album.category] || CATEGORIE.LABELS.altro : m[0].toUpperCase() + m.slice(1);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(e);
    }
    $('album-groups').innerHTML = [...groups].filter(([, l]) => l.length)
      .map(([g, l]) => `<h2>${esc(g)}<small>${l.length} foto</small></h2><ul class="album-grid">${l.map(albumCard).join('')}</ul>`).join('');
    $('album-empty').hidden = list.length > 0;
    if (!list.length) {
      $('album-empty-text').textContent = albumEntries.length ? 'Nessuna foto corrisponde alla ricerca.' : 'Nessuna analisi trovata. Apri una foto, analizzala e salvala nell\'album.';
      $('btn-album-first').hidden = true;
    }
  }

  async function setAlbumCategory(id, category) {
    const e = albumEntries.find((x) => x.id === id);
    if (!e || !CATEGORIE.LABELS[category]) return;
    const next = { ...e.album, category, manual: true };
    try {
      await api.album.update(id, { album: next });
    } catch (err) { drawAlbum(); throw err; }
    e.album = next;
    if (state.albumId === id) state.albumInfo = next;
    drawAlbum();
    const s = $('album-groups').querySelector(`[data-more="${id}"]`);
    if (s) s.focus();
    toast(`${albumTitle(e)}: ora è in "${CATEGORIE.LABELS[category]}".`, true);
  }

  /** Il programma si chiamava ImageLab, poi Arcana Lucis: nei testi delle analisi già salvate si mette il nome nuovo. */
  function renamed(v) {
    if (typeof v === 'string') return v.replace(/\b(ImageLab|Arcana Lucis)\b/g, 'a.l. arcana lucis');
    if (Array.isArray(v)) return v.map((x) => (x && typeof x === 'object' && x.report ? { ...x, report: x.report.map((s) => ({ ...s, text: renamed(s.text) })), diagnostics: renamed(x.diagnostics || []) } : renamed(x)));
    return v;
  }

  async function openFromAlbum(id) {
    const rec = await api.album.get(id);
    const file = await api.album.image(id);
    await loadFile(file, rec);
    state.albumId = id;
    state.albumInfo = rec.album || null;
    state.solution = rec.solution;
    state.flipY = rec.flipY !== false;
    state.solver = rec.solver === 'ImageLab' ? 'interno' : rec.solver || null; // vecchio nome del programma
    state.objects = rec.objects || [];
    state.ngcObjects = rec.ngcObjects || [];
    state.orientFromSolver = null;
    state.wcs = WCS.createWCS(rec.solution, { width: rec.width, height: rec.height, flipY: state.flipY });
    state.results = renamed(rec.results || []);
    state.visibility = { ...OV.defaultVisibility(), ...(rec.visibility || {}) };
    state.regionIndex = rec.regionIndex || 0;
    // Analisi salvate prima della selezione multipla: si riapre con la regione che era scelta.
    state.selected = Array.isArray(rec.selected) ? rec.selected
      : (rec.results || []).filter((x) => x.visible).map((_, i) => i === (rec.regionIndex || 0));
    state.objectName = rec.object || '';
    state.colors = rec.colors ? PAL.normalize(rec.colors) : PAL.fromLegacy(rec.palette);
    state.notes = renamed(rec.notes || []);
    state.catalogNotes = [];
    state.catalogError = rec.catalogError || null;
    log('info', `Aperta dall'album: ${rec.title || state.file.name}`);
    if (Array.isArray(rec.log) && rec.log.length) {
      log('info', `— Registro salvato dell'elaborazione del ${new Date(rec.log[0].t).toLocaleString('it-IT')} —`, 'Album');
      for (const e of rec.log) log(e.level, e.text, e.source, e.t, { saved: true });
      log('info', '— Fine del registro salvato —', 'Album');
    }
    findColorHint();
    await renderAnalysis();
    show('analysis');
  }

  async function renderTrash() {
    const items = await api.album.trashList();
    $('trash').hidden = false;
    $('trash-list').innerHTML = items.length
      ? items.map((t) => `<li><span>${esc(t.title || t.id)}</span><button type="button" class="btn" data-restore="${esc(t.id)}">Ripristina</button></li>`).join('')
      : '<li>Il cestino è vuoto.</li>';
    $('btn-empty-trash').hidden = !items.length;
  }

  /* ------------------------------------------------------------------ */
  /* Impostazioni                                                        */
  /* ------------------------------------------------------------------ */

  async function renderSettings() {
    await guard(async () => {
      state.settings = await api.settings.get();
      $('astap-path').textContent = state.settings.astapPath || 'Non configurato';
      $('settings-album-path').textContent = state.settings.albumDir || 'Nessuna cartella';
      $('log-save-with-analysis').checked = !!state.settings.saveLogWithAnalysis;
      renderAstrometrySettings();
    });
  }

  /** Sezione "astrometry.net" delle impostazioni. */
  function renderAstrometrySettings() {
    const s = state.settings || {};
    $('astrometry-key-status').textContent = s.astrometryKeySet
      ? `Chiave salvata (${s.astrometryKeyHint}).`
      : 'Nessuna chiave salvata.';
    $('astrometry-key').value = '';
    $('btn-astrometry-remove').hidden = !s.astrometryKeySet;
    $('astrometry-enabled').checked = !!s.astrometryEnabled;
    $('astrometry-enabled').disabled = !s.astrometryKeySet;
  }

  function updateStartScreen() {
    $('astap-box').hidden = !!(state.settings && state.settings.astapPath);
  }

  /* ------------------------------------------------------------------ */
  /* Esportazioni                                                        */
  /* ------------------------------------------------------------------ */

  function baseName() {
    return fileTitle().replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '-') || 'arcana-lucis';
  }

  async function exportImage() {
    const sel = selectedResults();
    const bytes = await EX.exportImage($('stage-image'), sel.length ? EX.mergeLayers(sel) : emptyLayers(), state.visibility);
    const saved = await api.exportFile({ suggestedName: `${baseName()}-arcana-lucis.png`, bytes,
      filters: [{ name: 'Immagine PNG', extensions: ['png'] }] });
    if (saved) toast('Immagine salvata.', true);
    if (saved) log('info', `Immagine annotata salvato: ${typeof saved === 'string' ? saved : baseName()}`);
  }

  /** Da dove vengono le posizioni (per didascalie ed esportazioni). */
  function solverText() {
    if (state.solver === 'FITS') return 'Posizioni dalla soluzione astrometrica già presente nel FITS.';
    if (state.solver === 'interno') return 'Posizioni dal riconoscimento delle stelle di a.l. arcana lucis (cataloghi Tycho-2 e Gaia DR3).';
    if (state.solver === 'astrometry.net') return 'Posizioni dal plate solving con astrometry.net.';
    return 'Posizioni dal plate solving con ASTAP.';
  }

  async function exportPdf() {
    const sel = selectedResults();
    let intro = '';
    if (state.catalogError) intro = 'Il plate solving è riuscito, ma i cataloghi astronomici non hanno risposto: gli oggetti nel campo non sono stati identificati.';
    else if (!visibleResults().length) intro = noModelHtml().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    else if (!sel.length) intro = 'Nessun oggetto scelto: spunta uno o più oggetti prima di esportare.';
    const views = sel.length ? await chooseViews() : [];
    if (!views) return;
    toast('Preparazione del PDF…', true);
    const html = await EX.buildPdfHtml({
      title: analysisTitle(),
      photo: $('stage-image'),
      results: sel,
      visibility: state.visibility,
      caption: $('stage-caption').textContent,
      // Nel PDF le note restano brevi: senza il dettaglio tecnico dei server.
      notes: [...state.notes, ...state.catalogNotes, ...sel.flatMap((x) => x.diagnostics || [])]
        .map((n) => n.replace(/\s*Servizio \S+ non raggiungibile su nessun server.*$/, '')),
      intro,
      views,
      subtitle: sel.length && alsoInPhoto(sel).length ? `Nella foto anche: ${alsoInPhoto(sel).join(', ')}.` : '',
      groups: groupsOf(sel).map(({ items }) => items.map((g) => ({ g, result: visibleResults()[g.i] }))),
      glossary: SCHEDE.glossary(sel.flatMap((x) => (x.report || []).map((q) => ({ text: q.text, galaxies: isGalaxyKind(x) })))),
      studio: { html: studioHtml(true), css: STUDI.css(true) },
      headFor: (x) => ({ title: regionTitle(x), introHtml: introHtml(false, x) })
    });
    const bytes = await api.exportPdf(html);
    const saved = await api.exportFile({ suggestedName: `${baseName()}-report.pdf`, bytes,
      filters: [{ name: 'Documento PDF', extensions: ['pdf'] }] });
    if (saved) toast('Report PDF salvato.', true);
    if (saved) log('info', `Report PDF salvato: ${typeof saved === 'string' ? saved : baseName()}`);
  }

  async function exportInteractive() {
    const bytes = await EX.exportInteractive({
      title: analysisTitle(),
      photo: $('stage-image'),
      results: state.results,
      visibility: state.visibility,
      note: $('stage-caption').textContent,
      refsFor,
      schede: { source: SCHEDE.source(), context: schedaContext, view3d: SCHEDE.view3d, galaxies: isGalaxyKind },
      selected: selectionFlags(),
      studio: { html: studioHtml(), css: STUDI.css() },
      groups: groupsOf(visibleResults()),
      headFor: (x) => ({ title: regionTitle(x), short: regionShort(x), introHtml: introHtml(true, x) }),
      solver: state.solver === 'FITS' ? null : state.solver === 'interno' ? 'il riconoscitore interno' : (state.solver || 'ASTAP').replace(' (copia FITS)', '')
    });
    const saved = await api.exportFile({ suggestedName: `${baseName()}-report.html`, bytes,
      filters: [{ name: 'Pagina HTML', extensions: ['html'] }] });
    if (saved) toast('Report interattivo salvato.', true);
    if (saved) log('info', `Report interattivo HTML salvato: ${typeof saved === 'string' ? saved : baseName()}`);
  }

  /* ------------------------------------------------------------------ */
  /* Eventi                                                              */
  /* ------------------------------------------------------------------ */

  function bind() {
    GRUPPI.wire($('report'), {
      items: () => state.group || [],
      onPoint: (g) => GRUPPI.ring($('stage-overlay'), g, state.image ? state.image.width : 0, state.zoomScale),
      onShow: (i) => { const g = (state.group || []).find((x) => x.i === i); if (g) focusRef(g.ref); }
    });
    document.addEventListener('click', (e) => {
      if (photoPopAction(e)) return;
      const nav = e.target.closest('[data-view]');
      if (nav) { if (nav.dataset.view === 'lab') guard(openLab); else show(nav.dataset.view); return; }
      const term = e.target.closest('#report .sk-term');
      if (term) { openScheda(term.dataset.card, visibleResults()[Number(term.closest('.res-block, .gr').dataset.res)], term.dataset.sel); return; }
      const graph = e.target.closest('[data-graph]');
      if (graph) { graphImage(graph); return; }
      const col = e.target.closest('[data-colors]');
      if (col) { colorAction(col.dataset.colors); return; }
      const esp = e.target.closest('[data-esp]');
      if (esp) { if (esp.getAttribute('aria-disabled') === 'true') toast(esp.title); else exploreAction(esp.dataset.esp); return; }
      if (e.target.closest('[data-space3d]')) { openScheda('distanze', null, '3d'); return; }
      const diag = e.target.closest('[data-diag]');
      if (diag) { openStarDiagram(diag.dataset); return; }
      const ref = e.target.closest('button.ref[data-ref]');
      if (ref) { focusRef(Number(ref.dataset.ref)); return; }
      const retry = e.target.closest('[data-action="retry-catalogs"]');
      if (retry) { guard(retryCatalogs); return; }
      const halt = e.target.closest('[data-action="stop-online"]');
      if (halt) { halt.disabled = true; requestCancel(); return; }
      const layer = e.target.closest('.layer-btn');
      if (layer && !layer.disabled) { toggleLayer(layer.dataset.layer); return; }
      const more = e.target.closest('[data-more]');
      if (more || !e.target.closest('.album-menu')) toggleAlbumMenu(more);
      if (more) return;
      const open = e.target.closest('[data-open]');
      if (open) { guard(() => openFromAlbum(open.dataset.open)); return; }
      const rem = e.target.closest('[data-remove]');
      if (rem) {
        guard(async () => {
          await api.album.remove(rem.dataset.remove);
          toast('Analisi spostata nel cestino dell\'album.', true);
          await renderAlbum();
        });
        return;
      }
      const res = e.target.closest('[data-restore]');
      if (res) guard(async () => { await api.album.restore(res.dataset.restore); await renderAlbum(); await renderTrash(); });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      closePhotoPop();
      const m = $('album-groups').querySelector('[data-more][aria-expanded="true"]');
      if (m) { toggleAlbumMenu(null); m.focus(); }
    });
    bindLog();
    $('btn-stop').addEventListener('click', () => requestCancel());
    $('log-save-with-analysis').addEventListener('change', (e) => guard(async () => {
      state.settings = await api.settings.setLog({ saveWithAnalysis: e.target.checked });
      toast(e.target.checked ? 'Il registro verrà salvato con le analisi nell\'album.' : 'Il registro non verrà più salvato con le analisi.', true);
    }));
    $('btn-open').addEventListener('click', () => guard(openPhoto));
    $('btn-tour').addEventListener('click', openTour);
    $('btn-manual').addEventListener('click', () => guard(() => api.manual()));
    $('btn-lab-open').addEventListener('click', () => guard(openPhoto));
    $('btn-lab-guide').addEventListener('click', () => openLabGuide());
    $('coord-ra').addEventListener('change', validateCoordsUi);
    $('coord-dec').addEventListener('change', validateCoordsUi);
    $('fov-deg').addEventListener('change', validateFovUi);
    $('prepare-form').addEventListener('submit', (e) => { e.preventDefault(); analyze(); });
    $('region-list').addEventListener('change', (e) => {
      const group = e.target.closest('input[data-group]');
      if (group) {
        const flags = selectionFlags();
        visibleResults().forEach((r, i) => { if ((r.kind || 'hii') === group.dataset.group) flags[i] = group.checked; });
        selectionChanged();
        return;
      }
      const box = e.target.closest('input[data-region]');
      if (!box) return;
      selectionFlags()[Number(box.dataset.region)] = box.checked;
      selectionChanged();
    });
    $('region-all').addEventListener('click', () => { state.selected = selectionFlags().map(() => true); selectionChanged(); });
    $('region-none').addEventListener('click', () => { state.selected = selectionFlags().map(() => false); selectionChanged(); });

    $('btn-save').addEventListener('click', () => guard(saveToAlbum));
    $('btn-export-image').addEventListener('click', () => guard(exportImage));
    $('btn-export-html').addEventListener('click', () => guard(exportInteractive));
    $('btn-export-pdf').addEventListener('click', () => guard(exportPdf));
    // Proporzioni della foto per il riquadro: così sta tutta nella finestra,
    // in larghezza e in altezza, e la sovrapposizione resta allineata.
    $('stage-image').addEventListener('load', () => {
      const img = $('stage-image');
      if (img.naturalWidth && img.naturalHeight) document.querySelector('.analysis').style.setProperty('--ar', String(img.naturalWidth / img.naturalHeight));
      fitExplore();
    });
    // Finestra ridimensionata o linea tra foto e report spostata: lo spazio per i riquadri cambia.
    const sizes = new ResizeObserver(fitExplore);
    sizes.observe(document.querySelector('.analysis')); sizes.observe(document.querySelector('.stage-col'));
    if (ZOOM) {
      state.zoom = ZOOM.attachZoom($('stage'), $('stage-zoomer'), (k) => {
        state.zoomScale = k;
        if (state.focusKey && k <= 1.01 && !state.spot) markRefs(''); // tornata intera con la rotella o il pulsante
        if (state.image && state.results) renderOverlay();
      }, { onClick: onPhotoClick, onHover: onPhotoHover, room: document.querySelector('.stage-fit') });
    }
    // Linea trascinabile tra foto e report, dimensione del testo (report/riquadri.js).
    window.ALRiquadri.attachPanels({
      row: document.querySelector('.analysis'), side: document.querySelector('.analysis .side'), bar: $('text-size'),
      texts: [document.querySelector('.analysis .side'), $('guide-root')], scrollAt: $('report'), minSide: 300, minPhoto: 340
    });

    $('album-search').addEventListener('input', () => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => (albumView === 'mondi' && $('album-search').value.trim() ? setAlbumView('mini') : drawAlbum()), 200); });
    $('album-view').addEventListener('click', (e) => {
      const b = e.target.closest('[data-view3d]');
      if (!b) return;
      if (b.dataset.view3d === 'mondi') $('album-search').value = '';
      if (b.dataset.view3d === 'mondi' && albumView === 'mondi' && album3d) album3d.worlds();
      else setAlbumView(b.dataset.view3d);
    });
    $('album-bar').addEventListener('click', (e) => {
      const b = e.target.closest('.album-chip');
      if (!b) return;
      if (b.dataset.mini) { setAlbumSize(albumSize * (b.dataset.mini === '1' ? 1.2 : 1 / 1.2)); return; }
      if (b.dataset.by) {
        albumBy = b.dataset.by;
        try { localStorage.setItem('album-by', albumBy); } catch (_) { /* facoltativo */ }
        drawAlbum();
      } else {
        albumFilter = b.dataset.filter;
        drawAlbum();
        const again = $('album-filter').querySelector(`[data-filter="${albumFilter}"]`);
        if (again) again.focus();
      }
    });
    $('album-size').addEventListener('input', (e) => setAlbumSize(Number(e.target.value)));
    // Ctrl + rotella sopra le foto: ingrandisce e riduce, come in Esplora file.
    $('album-groups').addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setAlbumSize(albumSize * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0012));
    }, { passive: false });
    setAlbumSize(albumSize);
    $('album-groups').addEventListener('change', (e) => {
      const c = e.target.closest('[data-category]');
      if (c) guard(() => setAlbumCategory(c.dataset.category, c.value));
    });
    $('btn-trash').addEventListener('click', () => guard(async () => { if (albumView === 'mondi') setAlbumView('mini'); await renderTrash(); $('trash').scrollIntoView({ block: 'nearest' }); }));
    $('btn-empty-trash').addEventListener('click', () => guard(async () => {
      const n = await api.album.emptyTrash();
      if (n) toast(`${n} ${n === 1 ? 'analisi eliminata' : 'analisi eliminate'} definitivamente.`, true);
      await renderTrash();
    }));
    const chooseAlbum = () => guard(async () => { if (await api.album.choose()) { await renderAlbum(); await renderSettings(); } });
    $('btn-album-choose').addEventListener('click', chooseAlbum);
    $('btn-album-first').addEventListener('click', chooseAlbum);
    $('btn-settings-album').addEventListener('click', chooseAlbum);

    $('btn-astap-find').addEventListener('click', () => guard(async () => {
      const p = await api.astap.find();
      $('astap-result').textContent = p ? `Trovato: ${p}` : 'ASTAP non trovato nei percorsi abituali. Usa "Sfoglia…".';
      await renderSettings();
      updateStartScreen();
    }));
    $('btn-astap-browse').addEventListener('click', () => guard(async () => {
      const p = await api.astap.browse();
      if (p) $('astap-result').textContent = `Impostato: ${p}`;
      await renderSettings();
      updateStartScreen();
    }));
    $('btn-astap-verify').addEventListener('click', () => guard(async () => {
      $('astap-result').textContent = 'Verifica in corso…';
      try {
        const r = await api.astap.verify();
        $('astap-result').textContent = r.message;
      } catch (e) {
        $('astap-result').textContent = e.message;
      }
    }));

    // astrometry.net
    $('btn-astrometry-save').addEventListener('click', () => guard(async () => {
      const key = $('astrometry-key').value.trim();
      if (!key) { toast('Incolla prima la chiave.'); return; }
      // Salvare la chiave vale come consenso all'invio delle foto, che si può revocare con la casella.
      state.settings = await api.settings.setAstrometry({ key, enabled: true });
      renderAstrometrySettings();
      toast('Chiave salvata: astrometry.net verrà usato quando ASTAP non trova la soluzione.');
    }));
    $('btn-astrometry-remove').addEventListener('click', () => guard(async () => {
      state.settings = await api.settings.setAstrometry({ key: '' });
      renderAstrometrySettings();
    }));
    $('astrometry-enabled').addEventListener('change', (e) => guard(async () => {
      state.settings = await api.settings.setAstrometry({ enabled: e.target.checked });
      renderAstrometrySettings();
    }));
    $('btn-astrometry-cancel').addEventListener('click', () => guard(() => api.astrometry.cancel()));
  }

  /* ------------------------------------------------------------------ */
  /* Avvio                                                               */
  /* ------------------------------------------------------------------ */

  async function init() {
    prepareColors = COLORS_UI.mount($('colors-prepare'), PAL.UNKNOWN);
    bind();
    await guard(async () => { state.settings = await api.settings.get(); });
    bindMore();
    updateStartScreen();
    show('start');
    if (tourDue()) openTour();
  }

  init();
})();
