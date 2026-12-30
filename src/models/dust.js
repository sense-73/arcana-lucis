/**
 * a.l. arcana lucis – src/models/dust.js
 *
 * Modello delle nebulose a riflessione e delle nebulose oscure.
 *
 * Nebulosa a riflessione: polvere che diffonde la luce di una stella vicina, troppo
 * fredda per ionizzare il gas (Hubble 1922; van den Bergh 1966). Nella foto a colori
 * naturali si riconosce dall'eccesso di blu: la polvere diffonde il blu più del rosso.
 *
 * Nebulosa oscura: nube di polvere che nasconde ciò che sta dietro. Si misura in due
 * modi: è più scura del fondo che la circonda (quando il fondo è una nebulosa
 * luminosa) e ha meno stelle di fondo (conteggi stellari, Wolf 1923).
 *
 * Come il modello HII, non interroga i cataloghi: riceve gli oggetti già trovati
 * (main/local-catalog.js, data/nebulose-polvere.json) e produce per ognuno livelli,
 * report, fonti e diagnostica nello stesso formato di src/models/hii.js.
 *
 * Funziona nel browser (window.ALDust) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./hii.js'));
  } else {
    root.ALDust = factory(root.ALHII);
  }
})(typeof self !== 'undefined' ? self : this, function (HII) {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const { fieldGrids, boxBlur, morph, keepComponents, contours, simplifyClosed, polygonArea, percentile } = HII.helpers;

  const THRESHOLDS = {
    // Nebulose a riflessione (foto RGB)
    reflDefaultArcmin: 5,        // dimensione quando il catalogo non la indica
    reflSearchFactor: 2.2,       // ricerca entro 2,2 volte il raggio di catalogo
    reflSkySigma: 5,             // nebulosità: almeno 5 σ sopra il cielo
    reflRelBright: 0.25,         // ... e oltre un quarto del picco locale sopra il cielo
    reflEmissionRatio: 1.5,      // rosso > 1,5 × media di verde e blu: gas ionizzato, escluso
    reflMinCells: 9,
    reflMinDiamArcmin: 1.5,      // sotto 1,5′ è quasi sempre l'alone di una stella
    // Nebulose oscure
    darkCompactArcmin: 20,       // fino a 20′: sagoma scura sul fondo; oltre: nube estesa
    darkSearchFactor: 2.2,
    darkContrast: 0.75,          // sagoma: al massimo il 75% della luminosità dei dintorni
    darkBgPct: 0.7,              // ... davanti a un fondo almeno al 70° percentile della foto
    darkAnnPct: 0.85,            // fondo: 85° percentile della luminosità nell'anello attorno
    darkBgSigma: 10,             // l'anello attorno alla sagoma: mediana oltre 10 σ sopra il cielo
    darkMinContrast: 0.4,        // la sagoma deve essere almeno il 40% più scura dei dintorni
    darkEdge: 0.65,              // bordo della sagoma: al 65% tra nucleo scuro e fondo
    darkSmooth: 0,               // sfumatura della luminosità (celle) per le sagome
    compactOutlineGrow: 0.12,    // contorno delle sagome appena fuori dal bordo vero
    darkDensityRatio: 0.5,       // nube estesa: meno della metà della densità di riferimento
    darkRefPct: 0.75,            // riferimento: 75° percentile della densità (cielo meno oscurato)
    darkMaxRatio: 0.6,           // la nube si cita solo se ha almeno il 40% di stelle in meno
    darkLumPct: 0.45,            // ... e più scura del 45° percentile della foto
    darkMinStarsExpected: 8,     // stelle attese minime per citare il conteggio
    darkMaxObjects: 12,
    maxDiameterArcmin: 360,      // oltre 6°, solo con il centro nella foto
    // Stella che illumina il bordo
    rimRatio: 1.25,              // bordo verso la stella almeno il 25% più luminoso
    rimStarMaxDeg: 2,
    rimUvDex: 0.5,           // luce ultravioletta sulla nube: al massimo 0,5 in logaritmo (3 volte) sotto la più intensa
    saturated: 0.95,
    outlineGrow: 0.15,
    outlineLevel: 0.12
  };

  const fmtPct = (x) => `${Math.round(x * 100)}%`;

  /** Nomi propri delle stelle più citate (Bayer), per i testi e le etichette. */
  const STAR_NAMES = {
    'HD 37468': 'σ Ori', 'HD 37742': 'ζ Ori', 'HD 37022': 'θ¹ Ori C', 'HD 36861': 'λ Ori', 'HD 37128': 'ε Ori',
    'HD 36486': 'δ Ori', 'HD 23480': 'Merope', 'HD 23302': 'Elettra', 'HD 23408': 'Maia', 'HD 23630': 'Alcione',
    'HD 148478': 'Antares', 'HD 147933': 'ρ Oph', 'HD 206267': 'HD 206267', 'HD 34085': 'Rigel', 'BD+08 1427': 'R Monocerotis'
  };
  const starName = (s) => (STAR_NAMES[s.name] && STAR_NAMES[s.name] !== s.name ? `${STAR_NAMES[s.name]} (${s.name})` : s.name);
  const starShort = (s) => STAR_NAMES[s.name] || s.name;
  const fmt1 = (x) => (Math.round(x * 10) / 10).toLocaleString('it-IT');

  /** Tipo spettrale: lettera e sottoclasse ("B1.5 V" → {cls:'B', sub:1.5}). */
  function spClass(sp) {
    const m = /^([OBAFGKM])\s*(\d+(?:\.\d+)?)?/i.exec(String(sp || '').trim());
    return m ? { cls: m[1].toUpperCase(), sub: m[2] ? parseFloat(m[2]) : 5 } : null;
  }

  /** Nome per i testi: "B33 (Nebulosa Testa di Cavallo, LDN 1730)". */
  function displayName(o) {
    const extra = [o.commonName, ...(o.aliases || []).filter((a) => !/^\[M2003\]/.test(a)).slice(0, 2)].filter(Boolean);
    return extra.length ? `${o.name} (${extra.join(', ')})` : o.name;
  }

  /** Contorno morbido di una maschera di celle (come per le regioni HII). */
  function outlineOf(bits, G, terr, growFactor = THRESHOLDS.outlineGrow) {
    const { cell, cols, rows } = G;
    const N = cols * rows;
    let area = 0;
    for (let k = 0; k < N; k++) area += bits[k];
    if (!area) return [];
    const grow = growFactor * Math.sqrt(area) * cell;
    const sigma = (grow / cell) * 0.9;
    const rb = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
    const field = boxBlur(bits, cols, rows, rb, 3);
    if (terr) {
      const t = morph(terr, cols, rows, 2, 'erode');
      for (let k = 0; k < N; k++) if (!t[k]) field[k] = 0;
    }
    const pc = cols + 2; const pr = rows + 2;
    const padded = new Float32Array(pc * pr);
    for (let y = 0; y < rows; y++) padded.set(field.subarray(y * cols, (y + 1) * cols), (y + 1) * pc + 1);
    const raw = contours(padded, pc, pr, THRESHOLDS.outlineLevel)
      .map((l) => simplifyClosed(l, 0.6).map(([x, y]) => [(x - 1 + 0.5) * cell, (y - 1 + 0.5) * cell]));
    const big = raw.reduce((m, l) => Math.max(m, polygonArea(l)), 0);
    return raw.filter((l) => l.length >= 4 && polygonArea(l) >= Math.max(0.05 * big, 9 * cell * cell));
  }

  /** Ritaglio della maschera per il livello (stesso formato di hii.js). */
  function cropMask(bits, G) {
    const { cell, cols, rows } = G;
    let x0 = cols; let y0 = rows; let x1 = -1; let y1 = -1; let n = 0;
    for (let k = 0; k < bits.length; k++) {
      if (!bits[k]) continue;
      const x = k % cols; const y = Math.floor(k / cols);
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (!n) return null;
    const w = x1 - x0 + 1; const h = y1 - y0 + 1;
    const m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = bits[(y0 + y) * cols + x0 + x];
    return { x0: x0 * cell, y0: y0 * cell, cell, cols: w, rows: h, mask: m, cells: n };
  }

  /**
   * Livello del cielo e suo rumore sulla griglia senza stelle: 25° percentile e
   * deviazione robusta (MAD × 1,4826) delle celle più scure della metà.
   */
  function skyLevel(G) {
    // Solo le celle dentro la foto vera: le bande uniformi ai bordi non sono cielo.
    const S = G.stat ? G.stat.L : G.L;
    const level = percentile(S, 0.25);
    const med = percentile(S, 0.5);
    const dev = [];
    for (let k = 0; k < S.length; k++) if (S[k] <= med) dev.push(Math.abs(S[k] - level));
    return { level, sigma: Math.max(1e-4, 1.4826 * percentile(dev, 0.5)) };
  }

  /** Punto più in alto a destra del contorno, per l'etichetta. */
  function labelPoint(loops, fallback) {
    let best = null;
    for (const l of loops) for (const [x, y] of l) if (!best || x - y > best.x - best.y) best = { x, y };
    return best || fallback;
  }

  function stats(bits, G) {
    let area = 0; let sx = 0; let sy = 0;
    for (let k = 0; k < bits.length; k++) {
      if (!bits[k]) continue;
      area++; sx += (k % G.cols + 0.5) * G.cell; sy += (Math.floor(k / G.cols) + 0.5) * G.cell;
    }
    return { area, centroid: area ? { x: sx / area, y: sy / area } : null };
  }

  /** L'oggetto tocca la foto? Centro dentro, oppure il cerchio di catalogo entra nel rettangolo. */
  function touches(o, c, rPx, img, wcs) {
    if (wcs.contains(o.raDeg, o.decDeg, 0)) return true;
    if (!(o.majorArcmin > 0) || o.majorArcmin > THRESHOLDS.maxDiameterArcmin) return false;
    const dx = Math.max(0, -c.x, c.x - img.width); const dy = Math.max(0, -c.y, c.y - img.height);
    return Math.hypot(dx, dy) < rPx;
  }

  /* ------------------------------------------------------------------ */
  /* Nebulose a riflessione                                              */
  /* ------------------------------------------------------------------ */

  /** Perché i colori di questa foto non separano la luce riflessa. */
  const why = (C) => (C.mode === 'lines' ? 'Foto in banda stretta' : C.mode === 'mono' ? 'Foto con una sola luce' : C.key ? 'Palette con le righe mescolate' : 'Non è indicato come è stata ripresa la foto');

  function analyzeReflection(input, G, base) {
    const { img, wcs, colors: C } = input;
    const pxPerArcmin = wcs.arcsecToPixels(60);
    const { cell, cols, rows } = G;
    const N = cols * rows;
    const rgb = img.channels.length >= 3 && C.reflection;
    const list = [];
    for (const o of input.reflection || []) {
      const c = wcs.skyToPixel(o.raDeg, o.decDeg);
      if (!c) continue;
      const known = o.majorArcmin > 0;
      const rCat = ((known ? o.majorArcmin : THRESHOLDS.reflDefaultArcmin) / 2) * pxPerArcmin;
      const R = Math.max(rCat * THRESHOLDS.reflSearchFactor, 6 * cell);
      if (!touches(o, c, rCat, img, wcs)) continue;
      list.push({ o, c, rCat, R, known });
    }
    if (!list.length) return [];

    // Territorio: ogni cella alla nebulosa più vicina in proporzione al raggio di ricerca.
    const owner = new Int16Array(N).fill(-1);
    const nd = new Float32Array(N).fill(Infinity);
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      for (let k = 0; k < N; k++) {
        const d = Math.hypot((k % cols + 0.5) * cell - g.c.x, (Math.floor(k / cols) + 0.5) * cell - g.c.y) / g.R;
        if (d <= 1 && d < nd[k] && G.valid[k]) { nd[k] = d; owner[k] = i; }
      }
    }
    const sky = skyLevel(G);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const { o, c, rCat } = list[i];
      const disk = [];
      for (let k = 0; k < N; k++) if (owner[k] === i) disk.push(k);
      const res = base(o, 'riflessione');
      if (!rgb) {
        res.visible = !!disk.length && wcs.contains(o.raDeg, o.decDeg, 0);
        res.layers.nome.push({ type: 'circle', x: c.x, y: c.y, r: rCat, dashed: true });
        res.layers.nome.push({ type: 'label', x: c.x + rCat * 0.7, y: c.y - rCat * 0.7, title: o.name, subtitle: 'Nebulosa a riflessione', tone: 'riflessa' });
        res.report = reflectionReport(o, input, null, c, illuminatingStar(o, input, wcs));
        res.diagnostics.push(`${why(C)}: la luce riflessa non si distingue dal gas, quindi la forma non viene misurata.`);
        out.push(res);
        continue;
      }
      // Nebulosità: più luminosa del cielo (oltre il rumore e oltre un quarto del picco
      // locale), di qualunque colore, tolte le zone rosse del gas ionizzato. Il colore
      // non decide: le nebulose a riflessione illuminate da stelle fredde o arrossate
      // dalla polvere sono giallo-brune (vdB 141), non blu.
      const peak = percentile(Float32Array.from(disk, (k) => G.L[k]), 0.99);
      const thrL = Math.max(sky.level + THRESHOLDS.reflSkySigma * sky.sigma, sky.level + THRESHOLDS.reflRelBright * (peak - sky.level));
      let bits = new Uint8Array(N);
      for (const k of disk) {
        const sat = Math.min(G.R[k], G.G[k], G.B[k]) > THRESHOLDS.saturated;
        // Gas ionizzato: rosso forte e blu almeno quanto il verde (rosa-magenta di Hα+Hβ).
        // Il giallo-bruno della luce riflessa arrossata ha invece il verde sopra il blu.
        const emission = G.R[k] > THRESHOLDS.reflEmissionRatio * (G.G[k] + G.B[k]) / 2 && G.B[k] >= G.G[k] * 0.95;
        if (!sat && !emission && G.L[k] > thrL) bits[k] = 1;
      }
      bits = morph(morph(bits, cols, rows, 1, 'erode'), cols, rows, 1, 'dilate');
      bits = morph(morph(bits, cols, rows, 2, 'dilate'), cols, rows, 2, 'erode');
      for (let k = 0; k < N; k++) if (owner[k] !== i) bits[k] = 0;
      const gx = c.x / cell - 0.5; const gy = c.y / cell - 0.5; const rc = rCat / cell;
      const near = (k) => Math.hypot(k % cols - gx, Math.floor(k / cols) - gy) <= Math.max(rc, 3);
      bits = keepComponents(bits, cols, rows, 0.05, near);
      // La parte principale deve toccare il cerchio di catalogo: altrimenti è un'altra cosa.
      let touchesCat = false;
      for (let k = 0; k < N && !touchesCat; k++) if (bits[k] && near(k)) touchesCat = true;
      const st = stats(bits, G);
      // Troppo piccola: di solito è l'alone di una stella luminosa, non la nebulosa.
      const diam0 = (2 * Math.sqrt((st.area * cell * cell) / Math.PI)) / pxPerArcmin;
      if (!touchesCat || st.area < THRESHOLDS.reflMinCells || diam0 < THRESHOLDS.reflMinDiamArcmin) {
        res.visible = false;
        res.diagnostics.push('Nessuna nebulosità riconoscibile attorno alla posizione di catalogo.');
        out.push(res);
        continue;
      }
      // Misure: quanto il blu supera il rosso dentro il contorno, e la dimensione.
      let sB = 0; let sR = 0;
      for (let k = 0; k < N; k++) if (bits[k]) { sB += G.B[k]; sR += G.R[k]; }
      const blueExcess = sR > 0 ? sB / sR - 1 : null;
      const diamArcmin = (2 * Math.sqrt((st.area * cell * cell) / Math.PI)) / pxPerArcmin;
      const loops = outlineOf(bits, G, Uint8Array.from(owner, (v) => (v === i ? 1 : 0)));
      res.visible = true;
      res.layers.riflessa.push({ type: 'mask', ...cropMask(bits, G), indicative: !img.linear });
      if (loops.length) res.layers.nome.push({ type: 'outline', paths: loops.map((l) => l.flat()), color: '#8fb4ff' });
      const lp = labelPoint(loops, { x: c.x, y: c.y });
      const star = illuminatingStar(o, input, wcs);
      // La stella illuminante è nel sottotitolo del nome: un'etichetta in più accanto
      // alla stella finirebbe spostata lontano quando gli oggetti sono tanti.
      const sub = star && star.px ? `Nebulosa a riflessione · ${star.name}` : 'Nebulosa a riflessione';
      res.layers.nome.push({ type: 'label', x: lp.x + 10, y: lp.y, title: o.name, subtitle: sub, tone: 'riflessa' });
      if (star && star.px) {
        res.layers.stelle.push({ type: 'circle', x: star.px.x, y: star.px.y, r: 14, main: true });
        res.refs.push({ text: star.name, x: star.px.x, y: star.px.y, r: 40 });
        res.mainStar = { name: star.name, spType: star.spType || null, status: 'catalog' };
      }
      res.refs.unshift({ text: o.name, x: st.centroid.x, y: st.centroid.y, r: Math.sqrt(st.area) * cell });
      res.report = reflectionReport(o, input, { blueExcess, diamArcmin, partial: !wcs.contains(o.raDeg, o.decDeg, 0), linear: img.linear }, c, star);
      out.push(res);
    }
    return out;
  }

  /**
   * Stella illuminante: quella indicata da Magakian (HD o BD/CD). Tipo e posizione dal
   * catalogo delle stelle calde (Reed) se c'è; altrimenti dal catalogo di Skiff, che ha
   * anche le stelle B fredde, A, F, G, K (es. BD+30 549 per NGC 1333).
   */
  function illuminatingStar(o, input, wcs) {
    if (!o.hd && !o.dm) return null;
    const name = o.hd ? `HD ${o.hd}` : o.dm;
    const s = (input.stars || []).find((x) => x.name === name);
    const ra = s ? s.raDeg : o.starRaDeg; const dec = s ? s.decDeg : o.starDecDeg;
    const spType = (s && s.spType) || o.starSp || null;
    const spSource = s && s.spType ? 'reed' : o.starSp ? 'skiff' : null;
    if (!Number.isFinite(ra)) return { name, spType, spSource, spRef: o.starSpRef || null, px: null, known: false };
    const p = wcs.skyToPixel(ra, dec);
    const inside = p && p.x >= 0 && p.y >= 0 && p.x < input.img.width && p.y < input.img.height;
    return { name, spType, spSource, spRef: o.starSpRef || null, px: inside ? p : null, known: true };
  }

  /** Distanza pubblicata o della stella che illumina la nebulosa (main/nebula-distances.js). */
  function distanceSection(o) {
    const d = o.published;
    if (o.disputed) {
      const n = (pc) => Number(Math.round(pc * 3.26156).toPrecision(3)).toLocaleString('it-IT', { useGrouping: 'always' });
      return [{ key: 'numeri', title: 'Quanto è lontana', text: `La distanza è discussa: gli studi danno valori tra ${n(o.disputed.lo)} e ${n(o.disputed.hi)} anni luce. Da dove vengono i valori: ${o.disputed.how}.` }];
    }
    if (!d || !(d.pc > 0)) return [];
    const ly = Number(Math.round(d.pc * 3.26156).toPrecision(3)).toLocaleString('it-IT', { useGrouping: 'always' });
    return [{ key: 'numeri', title: 'Quanto è lontana', text: `Circa ${ly} anni luce: la luce che vedi è partita circa ${ly} anni fa. Come è stata misurata: ${d.how}.` }];
  }

  /** "1980AJ.....85.1638T" → "1980". */
  const bibYear = (b) => (/^\d{4}/.test(String(b || '')) ? String(b).slice(0, 4) : null);

  function reflectionReport(o, input, m, c, star) {
    const sections = [];
    let what = `${displayName(o)} è una nebulosa a riflessione: una nube di polvere che non produce luce propria, ` +
      'ma diffonde quella di una stella vicina.';
    if (m && m.partial) what += ' Questa foto ne mostra solo una parte: il suo centro è fuori dall\'inquadratura.';
    sections.push({ key: 'cosa', title: 'Cos\'è', text: what });

    let who;
    if (!star) {
      who = 'La stella che la illumina non è indicata nei cataloghi interni di a.l. arcana lucis.';
    } else {
      const sp = spClass(star.spType);
      who = `Secondo il catalogo di Magakian (2003) la illumina ${starName(star)}` + (star.spType ? `, una stella di tipo ${star.spType}` : '');
      if (star.spType && star.spSource === 'skiff') {
        const y = bibYear(star.spRef);
        who += ` (classificazione${y ? ' del ' + y : ''} raccolta nel catalogo di Skiff).`;
      } else who += '.';
      if (!star.spType) who += ' Il suo tipo spettrale non è nei cataloghi interni.';
      if (star.known && !star.px) who += ' La stella è fuori da questa foto.';
      if (sp) {
        if (sp.cls === 'O' || (sp.cls === 'B' && sp.sub <= 1)) {
          who += ' È abbastanza calda da ionizzare anche un po\' di idrogeno: vicino alla stella può esserci una piccola zona rossa di gas ionizzato.';
        } else {
          who += ' Non è abbastanza calda da ionizzare l\'idrogeno attorno a sé: per questo la nube non brilla di rosso, ma rimanda solo la luce della stella.';
        }
      }
      who += ' (Il legame tra il tipo della stella e il tipo di nebulosa è stato descritto da Hubble nel 1922.)';
    }
    sections.push({ key: 'chi', title: 'Chi la illumina', text: who });

    let col; let colTitle = 'Perché ha questo colore';
    if (!m) {
      col = `${why(input.colors)}: la luce riflessa non si distingue dal gas ionizzato, quindi a.l. arcana lucis segna solo la posizione del catalogo.`;
    } else if (Number.isFinite(m.blueExcess) && m.blueExcess > 0.05) {
      colTitle = 'Perché è blu';
      col = 'È blu perché la polvere diffonde la luce blu più di quella rossa: è lo stesso motivo per cui il cielo di giorno è azzurro.' +
        ` Nella foto, dentro il contorno, il blu supera il rosso del ${fmtPct(m.blueExcess)}.`;
    } else if (Number.isFinite(m.blueExcess)) {
      colTitle = 'Perché non è blu';
      const spc = star && spClass(star.spType);
      const hot = spc && (spc.cls === 'O' || spc.cls === 'B');
      col = 'La luce riflessa ha il colore della stella che la illumina, solo un po\' spostato verso il blu dalla diffusione. ' +
        (hot
          ? `Qui la stella è azzurra (tipo ${star.spType}), ma il blu non prevale: dentro il contorno si mescola la luce rosa del gas ionizzato vicino, oppure altra polvere davanti ne assorbe il blu.`
          : 'Se la stella è fredda (gialla o arancione), o se la luce attraversa altra polvere che ne assorbe il blu, la nebulosa appare giallo-bruna invece che azzurra.') +
        (m.blueExcess < -0.05 ? ` Nella foto, dentro il contorno, il rosso supera il blu del ${fmtPct(1 / (1 + m.blueExcess) - 1)}.` : ' Nella foto, dentro il contorno, rosso e blu sono quasi uguali.');
      if (/^vdB /.test(o.name) || (o.aliases || []).some((a) => /^vdB /.test(a))) {
        col += ' Anche van den Bergh (1966) classificava il colore delle nebulose del suo catalogo: non sono tutte blu.';
      }
    }
    if (m && input.colors.text) col += ` ${input.colors.text}`;
    if (m && !m.linear) col += ' Su una foto elaborata i colori dipendono anche dall\'elaborazione: il valore è indicativo.';
    sections.push({ key: 'colori', title: colTitle, text: col });

    if (m) {
      let size = `Nella foto la nebulosa ha un diametro equivalente di circa ${fmt1(m.diamArcmin)}′`;
      size += o.majorArcmin > 0 ? `; il catalogo indica ${fmt1(o.majorArcmin)}′${o.minorArcmin > 0 ? ' × ' + fmt1(o.minorArcmin) + '′' : ''}.` : '; il catalogo non ne indica la dimensione.';
      sections.push({ key: 'dimensioni', title: 'Dimensioni', text: size });
    }
    sections.push(...distanceSection(o));
    return sections;
  }

  /* ------------------------------------------------------------------ */
  /* Nebulose oscure                                                     */
  /* ------------------------------------------------------------------ */

  /** Densità di stelle per cella grossa (circa 6 stelle per cella in media). */
  function starDensity(img, stars) {
    if (!stars || stars.length < 60) return null;
    const cell = Math.max(16, Math.round(Math.sqrt((img.width * img.height) / stars.length) * 2.5));
    const cols = Math.ceil(img.width / cell); const rows = Math.ceil(img.height / cell);
    const cnt = new Float32Array(cols * rows);
    for (const s of stars) cnt[Math.min(rows - 1, Math.floor(s.y / cell)) * cols + Math.min(cols - 1, Math.floor(s.x / cell))]++;
    const sm = boxBlur(cnt, cols, rows, 1, 2);
    // Riferimento: le zone più ricche di stelle (75° percentile). La mediana non va bene
    // quando la nube copre metà della foto, come Orione B nella foto della Testa di Cavallo.
    // Solo le celle dentro la foto vera: nelle bande ai bordi non ci sono stelle.
    const box = img.content || { x0: 0, y0: 0, x1: img.width, y1: img.height };
    const inside = [];
    for (let k = 0; k < sm.length; k++) {
      const x = (k % cols + 0.5) * cell; const y = (Math.floor(k / cols) + 0.5) * cell;
      if (x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1) inside.push(sm[k]);
    }
    const ref = percentile(inside.length ? inside : sm, THRESHOLDS.darkRefPct);
    return ref > 0 ? { cell, cols, rows, cnt, sm, ref } : null;
  }

  /** Densità interpolata (bilineare) nel punto: bordi morbidi invece dei quadretti delle celle. */
  function densityAt(d, x, y) {
    const fx = Math.min(d.cols - 1, Math.max(0, x / d.cell - 0.5)); const fy = Math.min(d.rows - 1, Math.max(0, y / d.cell - 0.5));
    const x0 = Math.floor(fx); const y0 = Math.floor(fy); const x1 = Math.min(d.cols - 1, x0 + 1); const y1 = Math.min(d.rows - 1, y0 + 1);
    const tx = fx - x0; const ty = fy - y0;
    const v = (xx, yy) => d.sm[yy * d.cols + xx];
    return (v(x0, y0) * (1 - tx) + v(x1, y0) * tx) * (1 - ty) + (v(x0, y1) * (1 - tx) + v(x1, y1) * tx) * ty;
  }

  /** Stelle per pixel² dentro una maschera e in un anello attorno (conteggi veri, non smussati). */
  function countRatio(bits, G, stars, ring) {
    let aIn = 0; let aOut = 0;
    for (let k = 0; k < bits.length; k++) { if (bits[k]) aIn++; else if (ring[k]) aOut++; }
    if (!aIn || !aOut) return null;
    const cellOf = (s) => Math.min(G.rows - 1, Math.floor(s.y / G.cell)) * G.cols + Math.min(G.cols - 1, Math.floor(s.x / G.cell));
    let nIn = 0; let nOut = 0;
    for (const s of stars) { const k = cellOf(s); if (bits[k]) nIn++; else if (ring[k]) nOut++; }
    const dOut = nOut / aOut;
    const expected = dOut * aIn;
    if (expected < THRESHOLDS.darkMinStarsExpected || nOut < 10) return { ratio: null, expected };
    return { ratio: (nIn / aIn) / dOut, expected, nIn };
  }

  function ringOf(bits, G, rad) {
    const d = morph(bits, G.cols, G.rows, rad, 'dilate');
    for (let k = 0; k < d.length; k++) if (bits[k] || !G.valid[k]) d[k] = 0; // anello solo dentro la foto
    return d;
  }

  /** Fotoni ionizzanti al secondo, in logaritmo, per tipo spettrale (O: Martins et al. 2005; B: valori indicativi). */
  function uvLog({ cls, sub }) {
    const T = cls === 'O' ? [[3, 49.6], [4, 49.4], [5, 49.2], [6, 49.0], [7, 48.7], [8, 48.4], [9, 48.0], [10, 47.5]] : [[0, 47.4], [1, 45.8], [2, 44.8]];
    const x = Math.min(T[T.length - 1][0], Math.max(T[0][0], sub)); const i = Math.min(T.length - 2, Math.floor(x - T[0][0]));
    return T[i][1] + (x - T[i][0]) * (T[i + 1][1] - T[i][1]);
  }

  /**
   * Da dove arriva la luce sul bordo: per ogni stella calda (O–B2) entro 2° si confronta
   * il bordo rivolto verso di lei con quello opposto; vince la stella con il rapporto
   * più alto, tra quelle abbastanza potenti e vicine da poterla illuminare.
   * Stelle a meno di 2′ tra loro (un sistema multiplo come σ Ori) hanno la stessa direzione e
   * il bordo non le distingue: tra queste conta la più calda, poi la più luminosa.
   */
  function rimLight(bits, G, input, wcs, center) {
    const st = stats(bits, G);
    if (!st.centroid) return null;
    const ring = ringOf(bits, G, 3);
    const cand = (input.stars || []).filter((s) => {
      const sp = spClass(s.spType);
      if (!sp || !(sp.cls === 'O' || (sp.cls === 'B' && sp.sub <= 2))) return false;
      const sepDeg = Math.hypot((s.raDeg - center.ra) * Math.cos(center.dec * Math.PI / 180), s.decDeg - center.dec);
      return sepDeg <= THRESHOLDS.rimStarMaxDeg;
    });
    const lits = []; let top = -Infinity; // intensità ultravioletta che arriva alla nube, in logaritmo: potenza della stella e distanza sul cielo
    const heat = (s) => { const c = spClass(s.spType); return (c.cls === 'O' ? 0 : 10) + c.sub + (Number.isFinite(s.vmag) ? s.vmag : 20) / 1000; };
    const near = (a, b) => Math.hypot((a.raDeg - b.raDeg) * Math.cos(center.dec * Math.PI / 180), a.decDeg - b.decDeg) <= 2 / 60;
    for (const s of cand) {
      const p = wcs.skyToPixel(s.raDeg, s.decDeg);
      if (!p) continue;
      const ux = p.x - st.centroid.x; const uy = p.y - st.centroid.y; const un = Math.hypot(ux, uy) || 1;
      let sTo = 0; let nTo = 0; let sAway = 0; let nAway = 0;
      for (let k = 0; k < ring.length; k++) {
        if (!ring[k]) continue;
        const dx = (k % G.cols + 0.5) * G.cell - st.centroid.x; const dy = (Math.floor(k / G.cols) + 0.5) * G.cell - st.centroid.y;
        const dot = (dx * ux + dy * uy) / ((Math.hypot(dx, dy) * un) || 1);
        if (dot > 0.5) { sTo += G.L[k]; nTo++; } else if (dot < -0.5) { sAway += G.L[k]; nAway++; }
      }
      if (nTo < 3 || nAway < 3) continue;
      const ratio = (sTo / nTo) / Math.max(1e-6, sAway / nAway);
      const uv = uvLog(spClass(s.spType)) - 2 * Math.log10(Math.max(un, G.cell));
      top = Math.max(top, uv);
      lits.push({ star: s, ratio, lit: ratio >= THRESHOLDS.rimRatio, px: p, uv, inside: p.x >= 0 && p.y >= 0 && p.x < input.img.width && p.y < input.img.height });
    }
    // Solo le stelle che possono davvero illuminare la nube: almeno un terzo della più intensa.
    // Tra queste decide la foto. Se il bordo chiaro è da un'altra parte, non si indica nessuna stella.
    let best = lits.filter((q) => q.uv >= top - THRESHOLDS.rimUvDex).sort((a, b) => b.ratio - a.ratio)[0] || null;
    if (best) {
      const main = cand.filter((s) => near(s, best.star)).sort((a, b) => heat(a) - heat(b))[0];
      const p = main !== best.star && wcs.skyToPixel(main.raDeg, main.decDeg);
      if (p) best = { ...best, star: main, px: p, inside: p.x >= 0 && p.y >= 0 && p.x < input.img.width && p.y < input.img.height };
    }
    return best;
  }

  function analyzeDark(input, G, base) {
    const { img, wcs } = input;
    const pxPerArcmin = wcs.arcsecToPixels(60);
    const { cell, cols, rows } = G;
    const N = cols * rows;
    const stars = input.densityStars || [];
    const dens = starDensity(img, stars);
    // Luminosità della foto senza stelle, leggermente sfumata.
    const Ls = THRESHOLDS.darkSmooth > 0 ? boxBlur(G.L, cols, rows, THRESHOLDS.darkSmooth, 2) : G.L;
    const lumPct = percentile(Ls.filter((v, k) => G.valid[k]), THRESHOLDS.darkLumPct);
    const skyD = skyLevel(G);

    const list = [];
    for (const o of input.dark || []) {
      const c = wcs.skyToPixel(o.raDeg, o.decDeg);
      if (!c) continue;
      const rCat = Math.max(1.5, (o.majorArcmin || 5) / 2) * pxPerArcmin;
      if (!touches(o, c, rCat, img, wcs)) continue;
      list.push({ o, c, rCat, compact: (o.majorArcmin || 5) <= THRESHOLDS.darkCompactArcmin });
    }
    list.sort((a, b) => (b.o.majorArcmin || 0) - (a.o.majorArcmin || 0));
    const extended = list.filter((g) => !g.compact);
    // Territorio delle nubi estese: la più vicina in proporzione al raggio.
    const owner = new Int16Array(N).fill(-1);
    {
      const nd = new Float32Array(N).fill(Infinity);
      extended.forEach((g, i) => {
        for (let k = 0; k < N; k++) {
          const d = Math.hypot((k % cols + 0.5) * cell - g.c.x, (Math.floor(k / cols) + 0.5) * cell - g.c.y) / (g.rCat * 1.2);
          if (d <= 1 && d < nd[k] && G.valid[k]) { nd[k] = d; owner[k] = i; }
        }
      });
    }

    const out = [];
    for (const g of list) {
      const { o, c, rCat } = g;
      const res = base(o, 'oscura');
      let bits = new Uint8Array(N);
      let contrast = null;
      // Nube più grande della foto, o che contiene altre nebulose oscure (es. B33 dentro
      // LDN 1630): niente contorno. Il conteggio delle stelle riconosce solo l'angolo più
      // vuoto, e il gas luminoso nasconde le stelle deboli: sulla foto della Testa di Cavallo
      // il bordo trovato cambiava con le soglie e non era quello vero. La nube resta nel
      // report solo se è certo che c'è: il suo centro o una delle nebulose che contiene
      // cadono nella foto.
      const holds = !g.compact && list.some((p) => p !== g && (o.contains || []).includes(p.o.name) && wcs.contains(p.o.raDeg, p.o.decDeg, 0));
      if (holds || (!g.compact && 2 * rCat > Math.min(img.width, img.height))) {
        const centered = wcs.contains(o.raDeg, o.decDeg, 0);
        res.visible = holds || centered;
        res.diagnostics.push('Nube troppo grande per questa foto, o con altre nebulose oscure al suo interno: il contorno non è misurabile e non viene disegnato.');
        if (res.visible) res.report = darkReport(o, { wide: true, partial: !centered }, input);
        out.push(res);
        continue;
      }
      if (g.compact) {
        // Sagoma: celle molto più scure dei dintorni, vicino alla posizione di catalogo.
        const R = rCat * THRESHOLDS.darkSearchFactor; const R2 = R * 1.7;
        const ann = [];
        for (let k = 0; k < N; k++) {
          const d = Math.hypot((k % cols + 0.5) * cell - c.x, (Math.floor(k / cols) + 0.5) * cell - c.y);
          if (d > R && d <= R2 && G.valid[k]) ann.push(Ls[k]);
        }
        const bgLum = ann.length ? percentile(ann, THRESHOLDS.darkAnnPct) : 0;
        const bgMed = ann.length ? percentile(ann, 0.5) : 0;
        // Serve un fondo luminoso vero tutto attorno (una nebulosa dietro): l'anello deve
        // essere, nella sua metà, ben sopra il cielo. Una zona di cielo buio accanto a una
        // nebulosa luminosa non è una sagoma.
        if (bgLum > percentile(G.stat.L, THRESHOLDS.darkBgPct) && bgMed > skyD.level + THRESHOLDS.darkBgSigma * skyD.sigma) {
          // Soglia a metà strada tra il nucleo scuro e il fondo (come la "mezza altezza"
          // di un profilo): segue il bordo della sagoma, non solo la sua parte più nera.
          const inR = [];
          for (let k = 0; k < N; k++) {
            const d = Math.hypot((k % cols + 0.5) * cell - c.x, (Math.floor(k / cols) + 0.5) * cell - c.y);
            if (d <= R && G.valid[k]) inR.push(k);
          }
          const core = percentile(Float32Array.from(inR, (k) => Ls[k]), 0.1);
          const thrDark = Math.min(THRESHOLDS.darkContrast * bgLum, core + THRESHOLDS.darkEdge * (bgLum - core));
          if (core < THRESHOLDS.darkContrast * bgLum) for (const k of inR) if (Ls[k] < thrDark) bits[k] = 1;
          // Niente apertura morfologica: toglierebbe le parti sottili (il muso del cavallo).
          // Si chiudono solo i buchi; i frammenti piccoli li toglie keepComponents.
          bits = morph(morph(bits, cols, rows, 1, 'dilate'), cols, rows, 1, 'erode');
          const gx = c.x / cell - 0.5; const gy = c.y / cell - 0.5; const rc = rCat / cell;
          bits = keepComponents(bits, cols, rows, 0.15, (k) => Math.hypot(k % cols - gx, Math.floor(k / cols) - gy) <= Math.max(rc, 3));
          let sIn = 0; let nIn = 0; let nearCenter = false;
          for (let k = 0; k < N; k++) {
            if (!bits[k]) continue;
            sIn += Ls[k]; nIn++;
            if (Math.hypot(k % cols - gx, Math.floor(k / cols) - gy) <= Math.max(rc * 0.75, 3)) nearCenter = true;
          }
          // Una macchia scura lontana dalla posizione del catalogo non è quella nebulosa.
          if (!nearCenter) bits.fill(0);
          else if (nIn) contrast = 1 - (sIn / nIn) / bgLum;
          // Sagoma poco marcata: non basta per dire che è quella nube.
          if (!(contrast >= THRESHOLDS.darkMinContrast)) { bits.fill(0); contrast = null; }
        }
      } else if (dens) {
        // Nube estesa: poche stelle di fondo e zona scura, dentro l'estensione di catalogo.
        const i = extended.indexOf(g);
        for (let k = 0; k < N; k++) {
          if (owner[k] !== i) continue;
          const x = (k % cols + 0.5) * cell; const y = (Math.floor(k / cols) + 0.5) * cell;
          if (densityAt(dens, x, y) < THRESHOLDS.darkDensityRatio * dens.ref && Ls[k] < lumPct) bits[k] = 1;
        }
        bits = morph(morph(bits, cols, rows, 2, 'erode'), cols, rows, 2, 'dilate');
        bits = morph(morph(bits, cols, rows, 4, 'dilate'), cols, rows, 4, 'erode');
        for (let k = 0; k < N; k++) if (owner[k] !== i) bits[k] = 0;
        bits = keepComponents(bits, cols, rows, 0.08);
      }
      const st = stats(bits, G);
      const minCells = g.compact ? 9 : Math.max(9, 0.01 * N);
      if (st.area < minCells) {
        res.visible = false;
        res.diagnostics.push(g.compact ? 'Nessuna sagoma scura riconoscibile sul fondo.' : (dens ? 'Nessuna zona con meno stelle e più scura riconoscibile.' : 'Troppo poche stelle nella foto per contarle.'));
        out.push(res);
        continue;
      }
      // Confronto delle stelle: per le sagome, con l'anello attorno; per le nubi estese,
      // con il cielo scuro fuori dalla nube (le nebulose luminose nascondono le stelle deboli).
      let ring;
      if (g.compact) ring = ringOf(bits, G, Math.max(3, Math.round(Math.sqrt(st.area) * 0.4)));
      else {
        const lum60 = percentile(Ls.filter((v, k) => G.valid[k]), 0.6);
        ring = new Uint8Array(N);
        for (let k = 0; k < N; k++) if (!bits[k] && Ls[k] < lum60 && G.valid[k]) ring[k] = 1;
      }
      const counts = countRatio(bits, G, stars, ring);
      const noDeficit = counts && Number.isFinite(counts.ratio) && counts.ratio > 0.8;
      if ((g.compact && noDeficit) || (!g.compact && !(counts && Number.isFinite(counts.ratio) && counts.ratio <= THRESHOLDS.darkMaxRatio))) {
        res.visible = false;
        res.diagnostics.push('Le stelle di fondo non diminuiscono abbastanza per riconoscere la nube.');
        out.push(res);
        continue;
      }
      // Il bordo illuminato si misura solo sulle sagome: il bordo di una nube estesa
      // tagliata dalla foto non ha una direzione affidabile.
      const rim = g.compact ? rimLight(bits, G, input, wcs, { ra: o.raDeg, dec: o.decDeg }) : null;
      const loops = g.compact ? outlineOf(bits, G, null, THRESHOLDS.compactOutlineGrow)
        : outlineOf(bits, G, Uint8Array.from(owner, (v) => (v === extended.indexOf(g) ? 1 : 0)));
      res.visible = true;
      res.layers.polvere.push({ type: 'mask', ...cropMask(bits, G) });
      if (loops.length) res.layers.nome.push({ type: 'outline', paths: loops.map((l) => l.flat()), color: g.compact ? '#ffb36b' : '#d9b48a' });
      const lp = labelPoint(loops, { x: c.x, y: c.y });
      res.layers.nome.push({ type: 'label', x: lp.x + 10, y: lp.y, title: o.name, subtitle: 'Nebulosa oscura', tone: 'polvere' });
      if (g.compact && rim && rim.lit && rim.inside) {
        const st2 = st.centroid;
        const len = Math.hypot(rim.px.x - st2.x, rim.px.y - st2.y);
        const f = Math.max(0, 1 - (Math.sqrt(st.area) * cell * 0.6) / Math.max(1, len));
        res.layers.forma.push({ type: 'arrow', x1: rim.px.x, y1: rim.px.y, x2: rim.px.x + (st2.x - rim.px.x) * f, y2: rim.px.y + (st2.y - rim.px.y) * f });
        // Scritta a metà della freccia: la stella ha già la sua etichetta nel modello HII.
        const mx = (rim.px.x + st2.x) / 2; const my = (rim.px.y + st2.y) / 2;
        res.layers.forma.push({ type: 'label', x: mx + 12, y: my, title: `luce di ${starShort(rim.star)}`, subtitle: `sul bordo di ${o.name}` });
        res.refs.push({ text: starShort(rim.star), x: rim.px.x, y: rim.px.y, r: 40 });
      }
      res.refs.unshift({ text: o.name, x: st.centroid.x, y: st.centroid.y, r: Math.sqrt(st.area) * cell });
      const diamArcmin = (2 * Math.sqrt((st.area * cell * cell) / Math.PI)) / pxPerArcmin;
      res.report = darkReport(o, { compact: g.compact, contrast, counts, rim, diamArcmin, partial: !wcs.contains(o.raDeg, o.decDeg, 0) }, input);
      out.push(res);
    }
    // Troppe nubi (foto della Via Lattea): si tengono le visibili più grandi.
    const vis = out.filter((r) => r.visible);
    if (vis.length > THRESHOLDS.darkMaxObjects) {
      const keep = new Set(vis.slice(0, THRESHOLDS.darkMaxObjects));
      return out.filter((r) => !r.visible || keep.has(r));
    }
    return out;
  }

  function darkReport(o, m, input) {
    const sections = [];
    let what = `${displayName(o)} è una nebulosa oscura: una nube fredda di polvere e gas che blocca la luce di ciò che sta dietro.`;
    const inside = (input.dark || []).find((d) => d !== o && (d.contains || []).includes(o.name));
    if (inside) what += ` Fa parte della nube più grande ${inside.name}.`;
    if ((o.contains || []).length) what += ` Contiene ${o.contains.join(', ')}.`;
    if (m.partial) what += ' Questa foto ne mostra solo una parte: il centro della nube è fuori dall\'inquadratura.';
    sections.push({ key: 'cosa', title: 'Cos\'è', text: what });

    if (m.wide) {
      sections.push({ key: 'contorno', title: 'Perché non c\'è un contorno',
        text: 'Una nube oscura si riconosce perché nasconde le stelle che ha dietro. Per disegnarne il bordo servirebbe vedere bene anche il cielo libero tutto attorno, e qui la nube occupa troppo spazio. Dove c\'è gas luminoso, inoltre, le stelle deboli non si distinguono. Il contorno non sarebbe affidabile, quindi a.l. arcana lucis non lo disegna.' });
      sections.push({ key: 'catalogo', title: 'Dimensioni e opacità',
        text: `Il catalogo indica ${fmt1(o.majorArcmin || 0)}′.${Number.isFinite(o.opacity) ? ` Opacità secondo Lynds (1962): ${o.opacity} su 6, dove 6 è la più opaca.` : ''}` });
      sections.push(...distanceSection(o));
      return sections;
    }

    const how = [];
    if (Number.isFinite(m.contrast) && m.contrast > 0) {
      how.push(`Si vede in controluce, davanti a un fondo luminoso: dentro il contorno la foto è più scura del ${fmtPct(m.contrast)} rispetto ai dintorni.`);
    }
    if (m.counts && Number.isFinite(m.counts.ratio)) {
      const fewer = 1 - m.counts.ratio;
      how.push(fewer > 0.1
        ? `Dentro il contorno ci sono il ${fmtPct(fewer)} di stelle in meno che nei dintorni: la polvere nasconde quelle che stanno dietro (metodo dei conteggi stellari, Wolf 1923).`
        : 'Il numero di stelle dentro il contorno è simile a quello dei dintorni: qui la nube è sottile, oppure molte stelle sono davanti a lei.');
    } else if (m.counts) {
      how.push('La zona è troppo piccola per contare le stelle di fondo in modo affidabile.');
    }
    if (!how.length) how.push('Nella foto è una zona più scura e con meno stelle dei dintorni.');
    if (input.colors.ir) how.push('Attenzione: questa foto contiene luce infrarossa, che attraversa la polvere meglio della luce visibile. La nube può sembrare più sottile di quanto è, e mostrare stelle che nel visibile restano nascoste.');
    sections.push({ key: 'come', title: 'Come si riconosce', text: how.join(' ') });

    if (m.rim) {
      const s = m.rim.star;
      const nm = starName(s) + (s.spType ? `, di tipo ${s.spType},` : '');
      sections.push({
        key: 'luce', title: 'Da dove arriva la luce',
        text: m.rim.lit
          ? `Il bordo rivolto verso ${nm} è più luminoso del lato opposto (+${fmtPct(m.rim.ratio - 1)}): la radiazione della stella colpisce la superficie della nube e la fa risaltare.` +
            (m.rim.inside ? '' : ' La stella è fuori da questa foto.')
          : 'Nessuno dei bordi rivolti verso le stelle calde vicine è più luminoso degli altri: la luce non arriva da una direzione precisa.'
      });
    }

    let cat = `Nella foto la nube ha un diametro equivalente di circa ${fmt1(m.diamArcmin)}′; il catalogo indica ${fmt1(o.majorArcmin || 0)}′.`;
    if (Number.isFinite(o.opacity)) cat += ` Opacità secondo Lynds (1962): ${o.opacity} su 6, dove 6 è la più opaca.`;
    sections.push({ key: 'catalogo', title: 'Dimensioni e opacità', text: cat });
    sections.push(...distanceSection(o));
    return sections;
  }

  /* ------------------------------------------------------------------ */

  /**
   * @param {Object} input
   * @param {Object} input.img, input.wcs, input.imageLib
   * @param {Array} input.reflection nebulose a riflessione nel campo (local-catalog)
   * @param {Array} input.dark nebulose oscure nel campo (local-catalog)
   * @param {Array} input.stars stelle calde del catalogo interno (Reed), anche fuori dalla foto
   * @param {Array} [input.densityStars] stelle trovate nella foto, per i conteggi
   * @param {Object} [input.colors] che cosa c'è in ogni canale (palette.js, describe)
   */
  function analyze(input) {
    const { img, imageLib } = input;
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    if (!input.densityStars && imageLib) input.densityStars = imageLib.detectStars(img, { maxStars: 6000 });
    const G = fieldGrids(img);
    const base = (o, kind) => ({
      region: { ...o, kind },
      kind,
      visible: false,
      layers: { nome: [], stelle: [], ionizzata: [], strati: [], riflessa: [], forma: [], polvere: [], scala: [] },
      report: [],
      refs: [],
      sources: kind === 'riflessione'
        ? ['Stellarium DSO 3.x (posizioni e dimensioni)', 'van den Bergh 1966, AJ 71, 990', 'Magakian 2003, A&A 399, 141 (stelle illuminanti)', 'Reed 2003 e Skiff 2009–2016, VizieR B/mk (tipi spettrali)']
        : ['Stellarium DSO 3.x (posizioni e dimensioni)', 'Barnard 1927', 'Lynds 1962, ApJS 7, 1 (opacità)', 'Reed 2003 (stelle calde)'],
      diagnostics: [],
      shape: null,
      mainStar: null
    });
    return [...analyzeReflection(input, G, base), ...analyzeDark(input, G, base)];
  }

  return { THRESHOLDS, analyze, spClass };
});
