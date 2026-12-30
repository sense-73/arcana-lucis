/**
 * a.l. arcana lucis – src/models/planetary.js
 *
 * Modello delle nebulose planetarie: il gas espulso da una stella di massa
 * piccola o intermedia alla fine della sua vita, acceso dall'ultravioletto del
 * nucleo rimasto (la stella centrale, sulla strada per diventare nana bianca).
 *
 * Cosa si misura sulla foto (ritaglio attorno alla nebulosa, a risoluzione piena):
 *  - il guscio luminoso: contorno, assi e rapporto tra gli assi;
 *  - gli strati di ionizzazione: dove domina l'ossigeno due volte ionizzato
 *    ([OIII], serve luce oltre 35,1 eV) e dove dominano idrogeno, azoto e zolfo
 *    (ioni di bassa energia), letti secondo la palette dichiarata;
 *  - l'alone: luce debole oltre 1,3 volte il raggio di catalogo, collegata al guscio;
 *  - la stella centrale: se si distingue nel punto indicato da Gaia.
 *
 * Cosa viene dai cataloghi (data/nebulose-planetarie.json):
 *  - raggio HASH (Parker et al. 2016) via Chornay & Walton 2021, distanza dalla
 *    parallasse Gaia EDR3 della stella centrale;
 *  - classe morfologica HASH (González-Santamaría et al. 2021) o di Stanghellini &
 *    Haywood 2010: lo schema del livello "Forma" segue il catalogo, non la foto;
 *  - tipo spettrale della stella centrale (Weidmann et al. 2020);
 *  - velocità di espansione [OIII] e [NII] (Acker et al. 1992), per l'età cinematica.
 *
 * Stesso formato di risultato di src/models/hii.js. Funziona nel browser
 * (window.ALPlanetary) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./hii.js'));
  } else {
    root.ALPlanetary = factory(root.ALHII);
  }
})(typeof self !== 'undefined' ? self : this, function (HII) {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const { boxBlur, contours, simplifyClosed, polygonArea, percentile } = HII.helpers;

  const THRESHOLDS = {
    minRadiusPx: 4,           // sotto 4 pixel di raggio la nebulosa è un punto: non si analizza
    boxFactor: 3.2,           // ritaglio: 3,2 volte il raggio di catalogo attorno al centro
    boxMinArcsec: 90,         // ... e almeno 90″, per cercare l'alone delle planetarie piccole
    cellsAcross: 240,         // celle sul lato del ritaglio
    skyRho: 2.6,              // cielo: oltre 2,6 raggi di catalogo
    minContrastSigma: 8,      // la nebulosa deve superare il cielo di almeno 8 σ
    shellSigma: 5,            // guscio: almeno 5 σ sopra il cielo...
    shellFrac: 0.15,          // ... e oltre il 15% del picco sopra il cielo
    coreFracs: [0.5, 0.6, 0.7, 0.8, 0.85, 0.9], // parte luminosa (cintura delle bipolari): si sceglie la soglia
                              // in cui è più allungata; nelle foto HDR la clessidra emerge solo all'80–90%
    coreMinFrac: 0.03,        // la zona luminosa deve coprire almeno il 3% del guscio
    extentSigma: 6,           // estensione complessiva (lobi deboli): 6 σ...
    extentFrac: 0.05,         // ... e oltre il 5% del picco, entro 1,4 raggi di catalogo
    minShellCells: 6,
    lowOverHigh: 1.25,        // ioni di bassa energia: canale "basso" > 1,25 × canale OIII
    highOverLow: 0.9,         // OIII: canale OIII ≥ 0,9 × canale "basso"
    colorSigma: 3,
    strataDiff: 0.08,         // differenza di raggio mediano per dire "stratificata"
    strataMinFrac: 0.05,
    haloRho: 1.3,             // alone: oltre 1,3 raggi di catalogo
    haloSigma: 4,
    haloFrac: 0.025,          // ... e oltre il 2,5% del picco: le chiazze del fondo restano fuori
    haloMinFrac: 0.15,        // almeno il 15% dell'area del guscio
    haloMinExtent: 1.45,      // e che arrivi almeno a 1,45 raggi (90° percentile)
    haloMinExcessFrac: 0.05,  // luminosità media almeno il 5% del picco sopra il cielo...
    haloMinExcessSigma: 15,   // ... e almeno 15 σ: sotto, sono aloni di elaborazione o fondo
    haloEdgeFrac: 0.3,        // se il 30% dell'"alone" tocca il bordo del ritaglio è fondo nebuloso
    starSigma: 5,             // stella centrale: picco 5 σ sopra l'anello attorno
    bipolarAngleTol: 25,      // cintura equatoriale e asse dei lobi perpendicolari entro ±25°
    bipolarMaxQ: 0.9,         // la nebulosa intera deve essere allungata
    bipolarCoreMaxQ: 0.8,     // e la parte luminosa centrale ancora di più
    saturated: 0.95,
    pcToLy: 3.2616,
    kmsPcToYr: 977792         // 1 pc / (1 km/s) in anni
  };

  const MORPH_IT = {
    R: 'rotonda', E: 'ellittica', B: 'bipolare', BC: 'bipolare con nucleo', I: 'irregolare', A: 'asimmetrica', S: 'quasi stellare'
  };
  const MORPH_SRC = { hash: 'HASH', sh: 'Stanghellini & Haywood 2010' };

  /**
   * Bipolari il cui orientamento 3D è discusso in letteratura (chiave: PN G).
   * Lo schema resta orientato con la regola fisica (parte luminosa densa = cintura),
   * ma il report avverte e dà le fonti dell'interpretazione alternativa.
   */
  const ORIENTATION_NOTES = {
    '060.8-03.6': {
      text: ' Attenzione: per M27 l\'orientamento non è stabilito in modo definitivo. Lo schema segue la lettura fisica: lungo la barra luminosa ' +
        'il gas è denso e a grumi (Lagrois et al. 2015 trovano la nebulosa "limitata dalla radiazione" lungo l\'asse minore), quindi è materia equatoriale, ' +
        'mentre le "orecchie" più tenui e ricche di ossigeno, dove il gas è rado, sono i lobi; è anche la descrizione di M27 come sferoide allungato visto dal suo equatore. ' +
        'Altri autori descrivono però la barra stessa come un "papillon" bipolare (l\'idrogeno molecolare osservato da Kastner et al. 1996), con i lobi lungo la barra: ' +
        'in quel caso lo schema andrebbe ruotato di 90°.',
      sources: ['Lagrois et al. 2015, MNRAS 448, 1584 (asse minore limitato dalla radiazione)', 'Kastner et al. 1996, ApJ 462, 777 (idrogeno molecolare a papillon)',
        'Meaburn et al. 2005, RMxAA 41, 109 (cinematica)']
    }
  };

  // Separatore delle migliaia anche a 4 cifre (1.270) e segno meno tipografico.
  const fmt = (x, d = 0) => Number(x).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' }).replace(/^-/, '−');
  const fmtPct = (x) => `${Math.round(x * 100)}%`;
  /** Le percentuali che si leggono con vocale (8, 11, 18, 80–89) vogliono "l'": "l'82%", "dall'82%". */
  const vowel = (x) => { const n = Math.round(x * 100); return n === 8 || n === 11 || n === 18 || (n >= 80 && n <= 89); };
  const ilPct = (x) => (vowel(x) ? `l'${fmtPct(x)}` : `il ${fmtPct(x)}`);
  const dalPct = (x) => (vowel(x) ? `dall'${fmtPct(x)}` : `dal ${fmtPct(x)}`);
  /** Due o tre cifre significative: 1265 → 1.270, 13.917 → 14.000. */
  function sig(x, n = 2) {
    if (!(x > 0)) return x;
    const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - (n - 1));
    return Math.round(x / p) * p;
  }

  /* ------------------------------------------------------------------ */
  /* Ritaglio a celle                                                    */
  /* ------------------------------------------------------------------ */

  function median3(v, cols, rows) {
    const out = new Float32Array(v.length);
    const b = new Float32Array(9);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx >= 0 && xx < cols) b[n++] = v[yy * cols + xx];
          }
        }
        const s = Array.from(b.subarray(0, n)).sort((p, q) => p - q);
        out[y * cols + x] = s[n >> 1];
      }
    }
    return out;
  }

  /**
   * Griglia di un ritaglio: per ogni cella la mediana di 16 campioni per canale,
   * poi un filtro mediano 3×3 che toglie quasi tutte le stelle.
   */
  function localGrid(img, x0, y0, x1, y1, cell) {
    const W = img.width;
    // Le celle nelle bande uniformi ai bordi (img.content) copiano il bordo della foto
    // e sono segnate come non valide: non entrano nelle statistiche né nelle maschere.
    const box = img.content || { x0: 0, y0: 0, x1: W, y1: img.height };
    const clampX = (x) => (x < box.x0 ? box.x0 : x >= box.x1 ? box.x1 - 1 : x);
    const clampY = (y) => (y < box.y0 ? box.y0 : y >= box.y1 ? box.y1 - 1 : y);
    const cols = Math.max(1, Math.ceil((x1 - x0) / cell));
    const rows = Math.max(1, Math.ceil((y1 - y0) / cell));
    const step = Math.max(1, Math.floor(cell / 4));
    const buf = [];
    const sat = new Uint8Array(cols * rows);
    const chans = [0, 1, 2].map((k) => {
      const src = img.channels[Math.min(k, img.channels.length - 1)];
      const v = new Float32Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx0 = x0 + c * cell; const cy0 = y0 + r * cell;
          const cx1 = Math.min(x1, cx0 + cell); const cy1 = Math.min(y1, cy0 + cell);
          buf.length = 0;
          for (let y = cy0; y < cy1 && buf.length < 16; y += step) {
            for (let x = cx0; x < cx1 && buf.length < 16; x += step) {
              const val = src[clampY(y) * W + clampX(x)];
              buf.push(val);
              if (val >= THRESHOLDS.saturated) sat[r * cols + c] = 1;
            }
          }
          buf.sort((p, q) => p - q);
          v[r * cols + c] = buf.length ? buf[buf.length >> 1] : 0;
        }
      }
      return boxBlur(median3(v, cols, rows), cols, rows, 1, 1);
    });
    const L = new Float32Array(cols * rows);
    for (let k = 0; k < L.length; k++) L[k] = (chans[0][k] + chans[1][k] + chans[2][k]) / 3;
    const valid = new Uint8Array(cols * rows);
    for (let k = 0; k < valid.length; k++) {
      const x = x0 + (k % cols + 0.5) * cell; const y = y0 + (Math.floor(k / cols) + 0.5) * cell;
      valid[k] = x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1 ? 1 : 0;
    }
    return { x0, y0, cell, cols, rows, R: chans[0], G: chans[1], B: chans[2], L, sat, valid };
  }

  const cellX = (G, k) => G.x0 + (k % G.cols + 0.5) * G.cell;
  const cellY = (G, k) => G.y0 + (Math.floor(k / G.cols) + 0.5) * G.cell;

  /** Componente collegata (8 vicini) che parte dalle celle seme. */
  function grow(bits, G, seeds) {
    const out = new Uint8Array(bits.length);
    const stack = [];
    for (const s of seeds) if (bits[s] && !out[s]) { out[s] = 1; stack.push(s); }
    while (stack.length) {
      const k = stack.pop();
      const x = k % G.cols; const y = Math.floor(k / G.cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= G.cols || yy >= G.rows) continue;
          const n = yy * G.cols + xx;
          if (bits[n] && !out[n]) { out[n] = 1; stack.push(n); }
        }
      }
    }
    return out;
  }

  /** Ellisse dei momenti di una maschera (semiassi in pixel, angolo in radianti). */
  function moments(bits, G) {
    let n = 0; let sx = 0; let sy = 0;
    for (let k = 0; k < bits.length; k++) if (bits[k]) { n++; sx += cellX(G, k); sy += cellY(G, k); }
    if (n < 6) return null;
    const x0 = sx / n; const y0 = sy / n;
    let cxx = 0; let cyy = 0; let cxy = 0;
    for (let k = 0; k < bits.length; k++) {
      if (!bits[k]) continue;
      const dx = cellX(G, k) - x0; const dy = cellY(G, k) - y0;
      cxx += dx * dx; cyy += dy * dy; cxy += dx * dy;
    }
    cxx /= n; cyy /= n; cxy /= n;
    const tr = (cxx + cyy) / 2; const det = Math.sqrt(Math.max(0, ((cxx - cyy) / 2) ** 2 + cxy * cxy));
    const l1 = tr + det; const l2 = Math.max(1e-9, tr - det);
    return { x: x0, y: y0, a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(l2), ang: 0.5 * Math.atan2(2 * cxy, cxx - cyy), cells: n };
  }

  /** Contorno morbido di una maschera di celle, in pixel della foto. */
  function outline(bits, G) {
    const { cols, rows, cell } = G;
    const field = boxBlur(bits, cols, rows, 1, 2);
    const pc = cols + 2; const pr = rows + 2;
    const padded = new Float32Array(pc * pr);
    for (let y = 0; y < rows; y++) padded.set(field.subarray(y * cols, (y + 1) * cols), (y + 1) * pc + 1);
    const raw = contours(padded, pc, pr, 0.5)
      .map((l) => simplifyClosed(l, 0.6).map(([x, y]) => [G.x0 + (x - 1 + 0.5) * cell, G.y0 + (y - 1 + 0.5) * cell]));
    const big = raw.reduce((m, l) => Math.max(m, polygonArea(l)), 0);
    return raw.filter((l) => l.length >= 4 && polygonArea(l) >= 0.05 * big);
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
    return { x0: G.x0 + x0 * cell, y0: G.y0 + y0 * cell, cell, cols: w, rows: h, mask: m, cells: n };
  }

  /** Angolo tra due direzioni (assi, senza verso), in gradi tra 0 e 90. */
  function axisAngle(a, b) {
    let d = Math.abs(((a - b) * 180) / Math.PI) % 180;
    if (d > 90) d = 180 - d;
    return d;
  }

  /* ------------------------------------------------------------------ */
  /* Palette: quali canali sono "bassa ionizzazione" e quali OIII        */
  /* ------------------------------------------------------------------ */

  function channels(pal) {
    switch (pal) {
      case 'sho': return { low: (r, g) => (r + g) / 2, high: (r, g, b) => b, lowName: 'zolfo e idrogeno', highName: 'ossigeno' };
      case 'soo': return { low: (r) => r, high: (r, g, b) => (g + b) / 2, lowName: 'zolfo', highName: 'ossigeno' };
      case 'hoo': return { low: (r) => r, high: (r, g, b) => (g + b) / 2, lowName: 'idrogeno', highName: 'ossigeno' };
      default: return { low: (r) => r, high: (r, g, b) => (g + b) / 2, lowName: 'idrogeno e azoto', highName: 'ossigeno' };
    }
  }

  function paletteText(C) {
    switch (C.key) {
      case 'sho': return 'La foto usa la palette SHO (Hubble): rosso = zolfo ionizzato (SII), verde = idrogeno (H-alfa), blu = ossigeno due volte ionizzato (OIII).';
      case 'soo': return 'La foto usa la palette SII-OIII: il rosso è zolfo ionizzato (SII), il verde-azzurro è ossigeno due volte ionizzato (OIII).';
      case 'hoo': return 'La foto usa la palette HOO: il rosso è idrogeno (H-alfa; con i filtri più larghi anche azoto, [NII]), il verde-azzurro è ossigeno due volte ionizzato (OIII).';
      case 'hso': case 'hos': case 'quad': return C.text;
      default:
        return 'Nella foto a colori naturali il verde-azzurro viene soprattutto dall\'ossigeno due volte ionizzato (riga [OIII] a 500,7 nm), ' +
          'il rosso dall\'idrogeno (H-alfa) e dall\'azoto ([NII]).' + (C.text ? ` ${C.text}` : '');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Stella centrale                                                     */
  /* ------------------------------------------------------------------ */

  /** La stella si distingue nel punto indicato? Picco entro 2,5 px contro l'anello 4–8 px. */
  function starVisible(img, p) {
    const W = img.width; const H = img.height;
    const lum = (x, y) => {
      let s = 0;
      for (const ch of img.channels) s += ch[y * W + x];
      return s / img.channels.length;
    };
    let peak = -1; const ring = [];
    for (let dy = -8; dy <= 8; dy++) {
      for (let dx = -8; dx <= 8; dx++) {
        const x = Math.round(p.x) + dx; const y = Math.round(p.y) + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const r = Math.hypot(dx, dy);
        const v = lum(x, y);
        if (r <= 2.5) peak = Math.max(peak, v);
        else if (r >= 4 && r <= 8) ring.push(v);
      }
    }
    if (peak < 0 || ring.length < 10) return null;
    const med = percentile(ring, 0.5);
    const mad = 1.4826 * percentile(ring.map((v) => Math.abs(v - med)), 0.5);
    return peak - med > THRESHOLDS.starSigma * Math.max(mad, 0.002);
  }

  /** Testo sul tipo spettrale (Weidmann et al. 2020; temperatura delle nane bianche: indice = 50400 / T). */
  function starKind(sp) {
    const s = String(sp || '').trim();
    const wd = /^D[ABOQZC]{0,4}\s*(\d*\.?\d+)?/.exec(s);
    if (wd && /^D[ABOQZC]/.test(s)) {
      const idx = wd[1] ? parseFloat(wd[1]) : null;
      const t = idx ? sig(50400 / idx, 2) : null;
      return { short: `nana bianca ${s}`, text: `una nana bianca molto calda (tipo spettrale ${s}${t ? `, circa ${fmt(t)} K dall'indice di temperatura` : ''})`, hot: true };
    }
    if (/^\[?W[CON]/.test(s) || /^WC/.test(s)) {
      return { short: `stella Wolf-Rayet ${s}`, text: `una stella di tipo Wolf-Rayet (${s}): ha perso l'idrogeno in superficie e soffia un vento veloce ricco di carbonio e ossigeno`, hot: true };
    }
    if (/PG ?1159/.test(s)) return { short: 'stella PG 1159', text: `una stella di tipo PG 1159 (${s}), senza idrogeno in superficie, tra le più calde conosciute (oltre 75.000 K)`, hot: true };
    if (/^wels/.test(s)) return { short: 'stella wels', text: `una stella calda con righe di emissione deboli (tipo ${s})`, hot: true };
    if (/^sd[OB]/.test(s)) return { short: `subnana ${s}`, text: `una subnana calda (tipo ${s})`, hot: true };
    if (/O/.test(s.split(/[\s+]/)[0])) return { short: `stella ${s}`, text: `una stella molto calda di tipo O (${s}), che si sta contraendo verso lo stadio di nana bianca`, hot: true };
    return s ? { short: `stella ${s}`, text: `una stella di tipo spettrale ${s}`, hot: false } : null;
  }

  /* ------------------------------------------------------------------ */
  /* Schemi del livello "Forma"                                          */
  /* ------------------------------------------------------------------ */

  /** Punto a distanza s lungo l'asse (angolo ang) e t di traverso, dal centro c. */
  function along(c, ang, s, t) {
    return [c.x + Math.cos(ang) * s - Math.sin(ang) * t, c.y + Math.sin(ang) * s + Math.cos(ang) * t];
  }

  /** Schema bipolare: due lobi, la cintura equatoriale (toro), l'asse con le frecce. */
  function bipolarSchema(c, axisAng, L, Wd, waistLen) {
    const lobes = [];
    for (const sgn of [1, -1]) {
      const top = []; const bottom = [];
      for (let k = 0; k <= 60; k++) {
        const th = (Math.PI * k) / 60;
        const s = (sgn * L * (1 - Math.cos(th))) / 2;
        const r = Wd * Math.sin(th) * Math.sqrt(0.35 + 0.65 * (1 - Math.cos(th)) / 2);
        top.push(along(c, axisAng, s, r)); bottom.unshift(along(c, axisAng, s, -r));
      }
      lobes.push({ pts: [...top, ...bottom].flat(), fill: true, opacity: 0.2 });
    }
    const waist = [];
    for (let k = 0; k < 48; k++) {
      const t = (2 * Math.PI * k) / 48;
      waist.push(...along(c, axisAng, 0.12 * waistLen * Math.sin(t), waistLen * Math.cos(t)));
    }
    const axis = [...along(c, axisAng, -L * 1.1, 0), ...along(c, axisAng, L * 1.1, 0)];
    const els = [
      { type: 'schema', color: '#8fb4ff', parts: lobes },
      { type: 'schema', color: '#ffaa6e', parts: [{ pts: waist, fill: true, opacity: 0.35 }] },
      { type: 'schema', color: '#eef2ff', parts: [{ pts: axis, fill: false, opacity: 0.8, width: 1, dashed: true }] }
    ];
    for (const sgn of [1, -1]) {
      const [x1, y1] = along(c, axisAng, sgn * L * 0.95, 0);
      const [x2, y2] = along(c, axisAng, sgn * L * 1.16, 0);
      els.push({ type: 'arrow', x1, y1, x2, y2 });
    }
    return els;
  }

  /** Schema rotondo o ellittico: il guscio come ellisse con i due assi. */
  function ellipseSchema(c, ang, a, b) {
    const ring = [];
    for (let k = 0; k <= 72; k++) {
      const t = (2 * Math.PI * k) / 72;
      ring.push(...along(c, ang, a * Math.cos(t), b * Math.sin(t)));
    }
    const parts = [{ pts: ring, fill: true, opacity: 0.12 }];
    if (b < a * 0.95) {
      parts.push({ pts: [...along(c, ang, -a, 0), ...along(c, ang, a, 0)], fill: false, opacity: 0.8, width: 1, dashed: true });
      parts.push({ pts: [...along(c, ang, 0, -b), ...along(c, ang, 0, b)], fill: false, opacity: 0.8, width: 1, dashed: true });
    }
    return [{ type: 'schema', color: '#b8c6ff', parts }];
  }

  /* ------------------------------------------------------------------ */
  /* Una planetaria                                                      */
  /* ------------------------------------------------------------------ */

  function analyzeOne(o, input, base) {
    const { img, wcs } = input;
    const res = base(o);
    const title = o.messier || o.name;
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    const rPx = wcs.arcsecToPixels(o.radiusArcsec);
    if (rPx < THRESHOLDS.minRadiusPx) {
      res.diagnostics.push(`${title}: troppo piccola in questa foto (raggio ${fmt(o.radiusArcsec, 1)}″ = ${fmt(rPx, 1)} pixel).`);
      return res;
    }
    const hb = Math.min(Math.max(img.width, img.height) / 2,
      Math.max(THRESHOLDS.boxFactor * rPx, wcs.arcsecToPixels(THRESHOLDS.boxMinArcsec), rPx + 25));
    const x0 = Math.max(0, Math.floor(c.x - hb)); const y0 = Math.max(0, Math.floor(c.y - hb));
    const x1 = Math.min(img.width, Math.ceil(c.x + hb)); const y1 = Math.min(img.height, Math.ceil(c.y + hb));
    const cell = Math.max(1, Math.round((2 * hb) / THRESHOLDS.cellsAcross));
    const G = localGrid(img, x0, y0, x1, y1, cell);
    const N = G.cols * G.rows;
    const rho = new Float32Array(N);
    for (let k = 0; k < N; k++) rho[k] = Math.hypot(cellX(G, k) - c.x, cellY(G, k) - c.y) / rPx;

    // Cielo: celle lontane dalla nebulosa.
    let skyIdx = [];
    for (let k = 0; k < N; k++) if (rho[k] > THRESHOLDS.skyRho && G.valid[k]) skyIdx.push(k);
    if (skyIdx.length < 30) { skyIdx = []; for (let k = 0; k < N; k++) if (rho[k] > 2 && G.valid[k]) skyIdx.push(k); }
    if (skyIdx.length < 30) {
      res.diagnostics.push(`${title}: la nebulosa riempie la foto, il cielo non si misura.`);
      return res;
    }
    const pick = (arr) => skyIdx.map((k) => arr[k]);
    const sky = percentile(pick(G.L), 0.3);
    const skyMed = percentile(pick(G.L), 0.5);
    const dev = pick(G.L).filter((v) => v <= skyMed).map((v) => Math.abs(v - sky));
    const sigma = Math.max(1e-4, 1.4826 * percentile(dev, 0.5));
    const skyC = [percentile(pick(G.R), 0.3), percentile(pick(G.G), 0.3), percentile(pick(G.B), 0.3)];
    const inner = [];
    for (let k = 0; k < N; k++) if (rho[k] < 1 && G.valid[k]) inner.push(G.L[k]);
    const peak = percentile(inner, 0.98);
    if (!inner.length || (peak - sky) / sigma < THRESHOLDS.minContrastSigma) {
      res.diagnostics.push(`${title}: non si distingue dal cielo in questa foto.`);
      return res;
    }

    // Guscio luminoso: la parte collegata al centro sopra la soglia.
    const thr = sky + Math.max(THRESHOLDS.shellSigma * sigma, THRESHOLDS.shellFrac * (peak - sky));
    const above = new Uint8Array(N);
    const seeds = [];
    for (let k = 0; k < N; k++) {
      if (G.L[k] > thr && G.valid[k]) above[k] = 1;
      if (rho[k] < 0.6) seeds.push(k);
    }
    const shell = grow(above, G, seeds);
    const shellCells = shell.reduce((s, b) => s + b, 0);
    if (shellCells < THRESHOLDS.minShellCells) {
      res.diagnostics.push(`${title}: il guscio non si distingue in questa foto.`);
      return res;
    }
    res.visible = true;
    const E = moments(shell, G);
    const loops = outline(shell, G);
    const measuredDiamArcsec = (2 * E.a * o.radiusArcsec) / rPx;
    if (o.proto) return protoReport(o, res, { loops, E, measuredDiamArcsec, title, c, rPx });

    // Parte più luminosa e estensione complessiva (orientamento delle bipolari).
    const extBits = new Uint8Array(N);
    let core = null;
    for (const fr of THRESHOLDS.coreFracs) {
      const bits = new Uint8Array(N);
      for (let k = 0; k < N; k++) if (G.L[k] > sky + fr * (peak - sky) && G.valid[k]) bits[k] = 1;
      const m = moments(grow(bits, G, seeds), G);
      if (!m || m.cells < THRESHOLDS.coreMinFrac * shellCells) continue;
      m.frac = fr;
      if (!core || m.b / m.a < core.b / core.a) core = m;
    }
    for (let k = 0; k < N; k++) {
      if (G.L[k] > sky + Math.max(THRESHOLDS.extentSigma * sigma, THRESHOLDS.extentFrac * (peak - sky)) && rho[k] < 1.4 && G.valid[k]) extBits[k] = 1;
    }
    const ext = moments(grow(extBits, G, seeds), G);

    // Strati di ionizzazione (non nelle foto monocromatiche).
    const mono = img.channels.length < 3;
    const pal = mono ? 'mono' : (['sho', 'hoo', 'soo'].includes(input.palette) ? input.palette : 'rgb');
    const C = input.colors;
    const ch = { ...channels(pal), ...(C.key === 'quad' ? { lowName: 'idrogeno e zolfo' } : {}) };
    const many = / e /.test(ch.lowName);
    const low = new Uint8Array(N); const high = new Uint8Array(N);
    let strata = null;
    if (!mono) {
      const rhoE = (k) => {
        const dx = cellX(G, k) - E.x; const dy = cellY(G, k) - E.y;
        const u = dx * Math.cos(E.ang) + dy * Math.sin(E.ang); const v = -dx * Math.sin(E.ang) + dy * Math.cos(E.ang);
        return Math.hypot(u / E.a, v / E.b);
      };
      const rl = []; const rh = [];
      for (let k = 0; k < N; k++) {
        if (!shell[k] || G.sat[k]) continue;
        const r = G.R[k] - skyC[0]; const g = G.G[k] - skyC[1]; const b = G.B[k] - skyC[2];
        const lo = ch.low(r, g, b); const hi = ch.high(r, g, b);
        const floor = THRESHOLDS.colorSigma * sigma;
        if (lo > THRESHOLDS.lowOverHigh * hi && lo > floor) { low[k] = 1; rl.push(rhoE(k)); } else if (hi >= THRESHOLDS.highOverLow * lo && hi > floor) { high[k] = 1; rh.push(rhoE(k)); }
      }
      const fl = rl.length / shellCells; const fh = rh.length / shellCells;
      strata = { fl, fh, low: rl.length ? { med: percentile(rl, 0.5), p25: percentile(rl, 0.25), p75: percentile(rl, 0.75) } : null,
        high: rh.length ? { med: percentile(rh, 0.5), p25: percentile(rh, 0.25), p75: percentile(rh, 0.75) } : null };
      if (fl >= THRESHOLDS.strataMinFrac && fh >= THRESHOLDS.strataMinFrac) {
        const d = strata.low.med - strata.high.med;
        strata.verdict = d >= THRESHOLDS.strataDiff ? 'esterno' : d <= -THRESHOLDS.strataDiff ? 'inverso' : 'misto';
      } else strata.verdict = fh > fl ? 'solo-alta' : fl > 0 ? 'solo-bassa' : 'nessuno';
    }

    // Alone: luce debole collegata al guscio, oltre 1,3 raggi di catalogo.
    const faint = new Uint8Array(N);
    const haloThr = sky + Math.max(THRESHOLDS.haloSigma * sigma, THRESHOLDS.haloFrac * (peak - sky));
    for (let k = 0; k < N; k++) if (G.L[k] > haloThr && G.valid[k]) faint[k] = 1;
    const connected = grow(faint, G, Array.from(shell.keys()).filter((k) => shell[k]));
    const halo = new Uint8Array(N);
    const haloRho = []; let haloEdge = 0;
    for (let k = 0; k < N; k++) {
      if (!connected[k] || shell[k] || rho[k] < THRESHOLDS.haloRho) continue;
      halo[k] = 1; haloRho.push(rho[k]);
      const x = k % G.cols; const y = Math.floor(k / G.cols);
      const atEdge = (dx, dy) => { const xx = x + dx; const yy = y + dy; return xx < 0 || yy < 0 || xx >= G.cols || yy >= G.rows || !G.valid[yy * G.cols + xx]; };
      if (atEdge(-1, 0) || atEdge(1, 0) || atEdge(0, -1) || atEdge(0, 1) || rho[k] > THRESHOLDS.boxFactor * 0.9) haloEdge++;
    }
    let haloInfo = { found: false };
    if (haloRho.length >= Math.max(8, THRESHOLDS.haloMinFrac * shellCells)) {
      const extent = percentile(haloRho, 0.9);
      let ex = 0; for (let k = 0; k < N; k++) if (halo[k]) ex += G.L[k] - sky;
      ex /= haloRho.length;
      res.diagnostics.push(`${title}: luce oltre il guscio ${haloRho.length} celle, in media ${fmt(ex / sigma, 1)} σ = ${fmt((100 * ex) / (peak - sky), 1)}% del picco, al bordo ${fmtPct(haloEdge / haloRho.length)}.`);
      const strong = ex >= THRESHOLDS.haloMinExcessFrac * (peak - sky) && ex >= THRESHOLDS.haloMinExcessSigma * sigma;
      if (!strong) haloInfo = { found: false, faint: true };
      else if (haloEdge / haloRho.length >= THRESHOLDS.haloEdgeFrac) haloInfo = { found: false, background: true };
      else if (extent >= THRESHOLDS.haloMinExtent) haloInfo = { found: true, extent, frac: haloRho.length / shellCells };
    }

    // Stella centrale.
    const cs = o.centralStar || {};
    const csP = Number.isFinite(cs.raDeg) ? wcs.skyToPixel(cs.raDeg, cs.decDeg) : null;
    const csSeen = csP && csP.x >= 0 && csP.y >= 0 && csP.x < img.width && csP.y < img.height ? starVisible(img, csP) : null;
    const kind = starKind(cs.spType);

    /* ----------------------------- Livelli ----------------------------- */
    const morph = o.morphHash || o.morphSH || null;
    const morphSrc = o.morphHash ? 'hash' : o.morphSH ? 'sh' : null;
    const morphLabel = morph ? `${MORPH_IT[morph]}, ${MORPH_SRC[morphSrc] === 'HASH' ? 'HASH' : 'S&H 2010'}` : null;
    res.layers.nome.push({ type: 'outline', paths: loops.map((l) => l.flat()), color: '#e8ecf6' });
    let top = null;
    for (const l of loops) for (const [x, y] of l) if (!top || x - y > top[0] - top[1]) top = [x, y];
    top = top || [c.x + rPx, c.y - rPx];
    res.layers.nome.push({ type: 'label', x: top[0] + 10, y: top[1], title: `${title}${o.commonName ? ' · ' + o.commonName : ''}`,
      subtitle: `nebulosa planetaria${morphLabel ? ` (${morphLabel})` : ''}`, tone: 'planetaria' });
    if (haloInfo.found) {
      const hl = outline(halo.map((v, k) => (v || shell[k] ? 1 : 0)), G);
      res.layers.nome.push({ type: 'outline', paths: hl.map((l) => l.flat()), color: '#ffb347' });
      let ht = null;
      for (const l of hl) for (const [x, y] of l) if (!ht || x + y > ht[0] + ht[1]) ht = [x, y];
      if (ht) res.layers.nome.push({ type: 'label', x: ht[0] + 8, y: ht[1], title: 'alone esterno', subtitle: `fino a ${fmt(haloInfo.extent, 1)} volte il raggio di catalogo` });
    }
    if (csP) {
      res.layers.stelle.push({ type: 'circle', x: csP.x, y: csP.y, r: Math.max(6, Math.min(14, rPx * 0.08)), main: true, status: csSeen ? undefined : 'unverified' });
      res.layers.stelle.push({ type: 'label', x: csP.x + 14, y: csP.y + 10, title: 'stella centrale', subtitle: kind ? kind.short : (csSeen ? 'visibile nella foto' : 'non si distingue') });
    }
    const lowMask = cropMask(low, G); const highMask = cropMask(high, G);
    if (lowMask) res.layers.ionizzata.push({ type: 'mask', ...lowMask, indicative: !img.linear });
    if (highMask) res.layers.strati.push({ type: 'mask', ...highMask, indicative: !img.linear });

    // Schema della forma: dal catalogo; orientamento dalla foto.
    let schemaNote = '';
    const center = { x: E.x, y: E.y };
    // Asse dei lobi: il guscio, oppure l'estensione complessiva se è più allungata
    // (nelle foto con molta luce diffusa l'estensione è quasi rotonda e non dà direzioni).
    const axisE = ext && ext.b / ext.a < E.b / E.a ? ext : E;
    if (morph === 'B' || morph === 'BC') {
      const ok = core && axisE.b / axisE.a < THRESHOLDS.bipolarMaxQ && core.b / core.a < THRESHOLDS.bipolarCoreMaxQ &&
        Math.abs(axisAngle(core.ang, axisE.ang) - 90) <= THRESHOLDS.bipolarAngleTol;
      if (ok) {
        // Lobi non più lunghi del raggio di catalogo: nelle foto molto profonde il guscio
        // misurato comprende anche l'alone interno.
        const k = Math.min(1, rPx / axisE.a);
        res.layers.forma.push(...bipolarSchema(center, axisE.ang, axisE.a * 0.95 * k, axisE.b * 0.95 * k, Math.min(core.a, rPx)));
        const [lx, ly] = along(center, axisE.ang + Math.PI / 2, core.a * 1.05, 0);
        res.layers.forma.push({ type: 'label', x: lx + 10, y: ly, title: 'cintura equatoriale', subtitle: 'anello di gas denso attorno alla stella' });
        const [px, py] = along(center, axisE.ang, axisE.a * 0.7 * k, axisE.b * 0.45 * k);
        res.layers.forma.push({ type: 'label', x: px + 10, y: py, title: 'lobo polare', subtitle: 'gas che esce lungo l\'asse' });
        const disputed = ORIENTATION_NOTES[o.png];
        schemaNote = ` Nel livello "Forma" c'è lo schema di una bipolare: una cintura equatoriale di gas denso attorno alla stella frena il gas sull'equatore, che può uscire liberamente solo verso i due poli e forma i lobi. ` +
          `La classe viene dal catalogo, l'orientamento dalla foto: la parte luminosa centrale (la cintura) e il guscio sono allungati quasi ad angolo retto (${fmt(axisAngle(core.ang, axisE.ang))}°), come la cintura e l'asse dei lobi. Le proporzioni dello schema sono rappresentative.` +
          (disputed ? disputed.text : '');
        if (disputed) res.sources.push(...disputed.sources);
        res.orientationDisputed = !!disputed;
      } else {
        schemaNote = ' In questa foto l\'orientamento dei lobi non si determina con sicurezza (la parte luminosa centrale e il guscio non sono allungati quasi ad angolo retto), quindi il livello "Forma" non disegna lo schema.';
      }
    } else if (morph === 'R' || morph === 'E') {
      res.layers.forma.push(...ellipseSchema(center, E.ang, E.a, E.b));
      schemaNote = ` Nel livello "Forma" il guscio è disegnato come ${morph === 'R' ? 'un cerchio' : 'un\'ellisse con i suoi assi'}, con le misure della foto.`;
    }
    if (res.layers.forma.length) {
      const [sx, sy] = [E.x - E.a * 0.9, E.y + Math.max(E.a, E.b) * 1.15];
      res.layers.forma.push({ type: 'label', x: sx, y: sy, title: `schema: nebulosa ${MORPH_IT[morph]}`,
        subtitle: morph === 'B' || morph === 'BC'
          ? (res.orientationDisputed ? 'classe da catalogo · orientamento discusso: vedi il report' : 'classe da catalogo · orientamento misurato sulla foto')
          : 'classe da catalogo · misure della foto' });
    }

    /* ----------------------------- Report ------------------------------ */
    const names = [o.commonName, o.messier ? o.name : null].filter(Boolean);
    const q = E.b / E.a;
    let what = `${title}${names.length ? ` (${names.join(', ')})` : ''} ${o.status === 'A' ? 'è indicata come nebulosa planetaria in un catalogo del 1992, ma non compare nell\'elenco moderno usato da a.l. arcana lucis: potrebbe non esserlo. Una planetaria è' : 'è una nebulosa planetaria:'} il gas che una stella di massa simile al Sole, o poco più grande, ha espulso alla fine della sua vita. ` +
      'Il nome è storico: nei primi telescopi sembravano i dischi dei pianeti.';
    if (morph) {
      what += ` ${morphSrc === 'hash' ? 'Il catalogo HASH' : 'Il catalogo di Stanghellini & Haywood 2010'} la classifica ${MORPH_IT[morph]}.`;
      if (o.morphHash && o.morphSH && o.morphHash.charAt(0) !== o.morphSH.charAt(0)) {
        what += ` Stanghellini & Haywood 2010 la classificano invece ${MORPH_IT[o.morphSH]}: la classe dipende dalla profondità delle immagini usate, perché lobi deboli o visti di fronte possono far sembrare ellittica una bipolare.`;
      }
    } else {
      what += ' I cataloghi interni non ne indicano la classe morfologica.';
    }
    what += ` Nella foto il guscio luminoso misura ${fmt(1 / q, 2)} : 1 tra gli assi (${fmt(measuredDiamArcsec / 60, 1)}′ sul lato lungo; il catalogo HASH indica ${fmt((o.radiusArcsec * 2) / 60, 1)}′).`;
    what += schemaNote;
    if (o.status === 'L') what += ' HASH la considera una planetaria probabile, non ancora confermata.';
    res.report.push({ key: 'cosa', title: 'Cos\'è', text: what });

    let star;
    if (csP || kind) {
      // Un tipo spettrale freddo è quello di una compagna: non può accendere il gas.
      const cold = !!kind && !kind.hot;
      star = cold ? `Il catalogo indica al centro ${kind.text}: è troppo fredda per accendere il gas. Probabilmente è una compagna, e il nucleo caldissimo rimasto della planetaria è lì accanto, nascosto dalla sua luce.`
        : `La stella centrale è il nucleo rimasto della stella: ${kind ? kind.text : 'il suo tipo spettrale non è nei cataloghi interni'}.`;
      const mags = [Number.isFinite(cs.gmag) ? `magnitudine G ${fmt(cs.gmag, 1)} (Gaia)` : null, Number.isFinite(cs.vmag) ? `magnitudine V ${fmt(cs.vmag, 1)}` : null].filter(Boolean);
      if (mags.length) star += ` Ha ${mags[0]}.`;
      if (Number.isFinite(cs.bprp) && !cold) {
        star += cs.bprp < -0.3 ? ` Il colore Gaia è molto blu (BP−RP ${fmt(cs.bprp, 2)}), come ci si aspetta da una stella così calda.`
          : cs.bprp > 0.3 ? ` Il colore Gaia (BP−RP ${fmt(cs.bprp, 2)}) è più rosso di quanto ci si aspetti da una stella così calda: di solito è l'effetto della polvere interstellare lungo la linea di vista.` : '';
      }
      if (!cold) star += ' Emette soprattutto ultravioletto: è questa luce che ionizza il gas e lo fa brillare.';
      if (csP) star += csSeen ? ' Nella foto si vede, nel punto indicato da Gaia (cerchio giallo).' : ' Nella foto non si distingue dal gas attorno: il cerchio tratteggiato indica dove si trova secondo Gaia.';
    } else {
      star = 'La stella centrale non è identificata nei cataloghi interni.';
    }
    res.report.push({ key: 'stella', title: 'La stella centrale', text: star });

    let colors = mono ? `${C.text} Gli strati di ionizzazione non si possono separare.` : paletteText(C);
    if (strata) {
      const hiTxt = strata.high ? dalPct(strata.high.p25) : '';
      if (strata.verdict === 'esterno') {
        colors += ` Si vede la stratificazione della ionizzazione: l'ossigeno due volte ionizzato, che richiede fotoni con più di 35 eV, riempie l'interno vicino alla stella (${hiTxt} del raggio del guscio in su); ` +
          `${ch.lowName} ${many ? 'dominano' : 'domina'} più all'esterno (tra ${ilPct(strata.low.p25)} e ${ilPct(strata.low.p75)}), dove la luce ultravioletta più energetica è già stata assorbita.`;
      } else if (strata.verdict === 'inverso') {
        colors += ` Qui ${ch.lowName} ${many ? 'dominano' : 'domina'} più all'interno dell'ossigeno: non è la stratificazione tipica, e su una foto elaborata può dipendere dall'elaborazione dei colori.`;
      } else if (strata.verdict === 'misto') {
        colors += ` Ossigeno e ${ch.lowName} occupano le stesse zone del guscio: a questa risoluzione gli strati non si separano.`;
      } else if (strata.verdict === 'solo-alta') {
        colors += ` Il guscio è dominato dall'ossigeno ionizzato (${fmtPct(strata.fh)} dell'area): la stella è abbastanza calda da ionizzarlo quasi ovunque.`;
      } else if (strata.verdict === 'solo-bassa') {
        colors += ` Il guscio è dominato da ${ch.lowName} (${fmtPct(strata.fl)} dell'area).`;
      }
    }
    if (!img.linear && !mono) colors += ' Su una foto elaborata le mappe di colore sono indicative.';
    res.report.push({ key: 'colori', title: 'Perché ha questi colori', text: colors });

    const d = o.distance;
    let rPc = null;
    let dist;
    if (d && d.pc) {
      rPc = (o.radiusArcsec / 206265) * d.pc;
      const ly = sig(d.pc * THRESHOLDS.pcToLy, d.gaia ? 3 : 2);
      dist = `${d.gaia ? 'Circa' : 'Stima incerta: circa'} ${fmt(ly)} anni luce (${fmt(d.pc)} pc${d.lo && d.hi ? `, tra ${fmt(d.lo)} e ${fmt(d.hi)}` : ''}), ${d.gaia ? 'dalla' : 'da una'} ${d.source}.`;
      if (!d.gaia) dist += ' È un valore del 1992, che può essere sbagliato anche di molto: per questa stella Gaia non ha una parallasse affidabile.';
      const across = Number((2 * rPc * THRESHOLDS.pcToLy).toPrecision(2));   // sig() arrotonda agli interi
      dist += ` Con ${fmt((o.radiusArcsec * 2) / 60, 1)}′ di diametro, il guscio misura circa ${fmt(across, across < 0.1 ? 2 : across < 10 ? 1 : 0)} anni luce${d.gaia ? '' : ', con la stessa incertezza'}.`;
    } else {
      dist = 'La distanza non è nei cataloghi interni, quindi non si calcolano le dimensioni reali.';
    }
    res.report.push({ key: 'distanza', title: 'Quanto è lontana e quanto è grande', text: dist });

    const v = o.expansion || {};
    const vel = v.nii || v.oiii;
    if (rPc && vel) {
      const age = sig((rPc / vel) * THRESHOLDS.kmsPcToYr, 2);
      let ageTxt = v.nii
        ? `Il gas esterno (azoto, [NII]) si allontana dalla stella a ${fmt(v.nii, 1)} km/s`
        : `Il gas (ossigeno, [OIII]) si allontana dalla stella a ${fmt(v.oiii, 1)} km/s; la velocità dell'azoto, che descrive meglio il bordo, non è nel catalogo`;
      ageTxt += `: per arrivare fino al bordo gli sono serviti circa ${fmt(age)} anni. È l'età cinematica, una stima: la velocità non è stata costante, e per questo l'età vera è di solito maggiore (Schönberner et al. 2005).`;
      if (!d.gaia) ageTxt += ' La distanza usata è incerta, e così l\'età.';
      res.report.push({ key: 'eta', title: 'Da quanto tempo si espande', text: ageTxt });
    }

    let haloTxt;
    if (haloInfo.found) {
      haloTxt = `Attorno al guscio c'è un alone debole che arriva a circa ${fmt(haloInfo.extent, 1)} volte il raggio di catalogo (contorno arancione): di solito è gas espulso prima, più lentamente, quando la stella era una gigante rossa.`;
    } else if (haloInfo.faint) {
      haloTxt = `Oltre il guscio c'è solo luce molto debole (meno del ${fmtPct(THRESHOLDS.haloMinExcessFrac)} della luminosità del guscio): non basta per distinguere un alone vero da un alone dovuto all'elaborazione.`;
    } else if (haloInfo.background) {
      haloTxt = 'Attorno al guscio c\'è luce diffusa fino al bordo del riquadro analizzato: è fondo nebuloso o elaborazione, non un alone misurabile.';
    } else {
      haloTxt = `In questa foto non si vede un alone oltre ${fmt(THRESHOLDS.haloRho, 1)} volte il raggio di catalogo. Molte planetarie ne hanno uno, ma è molto debole: serve tanta integrazione.`;
    }
    res.report.push({ key: 'alone', title: 'L\'alone', text: haloTxt });

    res.refs.push({ text: title, x: E.x, y: E.y, r: Math.max(20, E.a) });
    if (csP) res.refs.push({ text: 'stella centrale', x: csP.x, y: csP.y, r: 20 });
    res.shape = { axisRatio: q, measuredDiamArcsec };
    res.mainStar = kind ? { name: 'stella centrale', spType: cs.spType, status: csSeen ? 'ok' : 'unverified' } : null;
    res.diagnostics.push(`${title}: cielo ${fmt(sky, 4)} ± ${fmt(sigma, 4)}, picco ${fmt(peak, 3)}, cella ${cell} px, guscio ${shellCells} celle` +
      (strata ? `, strati ${strata.verdict} (OIII ${fmtPct(strata.fh)}, bassa ${fmtPct(strata.fl)})` : '') +
      (core ? `, assi: centro ${fmt(((core.ang * 180) / Math.PI + 360) % 180)}° (soglia ${fmtPct(core.frac)}, assi ${fmt(core.b / core.a, 2)}), guscio ${fmt(((E.ang * 180) / Math.PI + 360) % 180)}°` +
        (ext ? `, estensione ${fmt(((ext.ang * 180) / Math.PI + 360) % 180)}° (assi ${fmt(ext.b / ext.a, 2)})` : '') : '') + '.');
    return res;
  }

  /**
   * Nebulosa protoplanetaria (dati in main/protoplanetarie.js): la stella non ionizza ancora il gas, quindi niente
   * strati di ionizzazione né alone. Il contorno viene dalla foto, il resto dagli studi.
   */
  function protoReport(o, res, { loops, E, measuredDiamArcsec, title, c, rPx }) {
    const ly = (pc, n = 2) => fmt(sig(pc * THRESHOLDS.pcToLy, n));
    res.layers.nome.push({ type: 'outline', paths: loops.map((l) => l.flat()), color: '#e8ecf6' });
    let top = null;
    for (const l of loops) for (const [x, y] of l) if (!top || x - y > top[0] - top[1]) top = [x, y];
    top = top || [c.x + rPx, c.y - rPx];
    res.layers.nome.push({ type: 'label', x: top[0] + 10, y: top[1], title: `${title} · ${o.commonName}`, subtitle: 'nebulosa protoplanetaria', tone: 'planetaria' });
    const p = o.proto;
    res.report.push({ key: 'cosa', title: 'Cos\'è', text: `${title} (${o.commonName}) è una nebulosa protoplanetaria: il gas e la polvere che una stella simile al Sole, o poco più grande, ha appena espulso alla fine della sua vita. Sta per diventare una nebulosa planetaria. ` +
      `È una fase molto breve, circa mille anni, quindi se ne conoscono poche. ${p.looks}` });
    res.report.push({ key: 'stella', title: 'La stella centrale', text: p.star });
    res.report.push({ key: 'colori', title: 'Perché ha questi colori', text: `Una planetaria brilla perché la sua stella caldissima ionizza il gas. Qui invece vediamo soprattutto la luce della stella riflessa dalla polvere, come in una nebulosa a riflessione.${p.light ? ` ${p.light}` : ''}` });
    const d = o.distance; const width = (pc) => { const w = (2 * o.radiusArcsec / 206265) * pc * THRESHOLDS.pcToLy; return fmt(Number(w.toPrecision(1)), w < 0.1 ? 2 : w < 1 ? 1 : 0); };
    let dist;
    if (d) dist = `${d.rough ? 'Stima incerta: circa' : 'Circa'} ${ly(d.pc)} anni luce${d.lo ? ` (tra ${ly(d.lo)} e ${ly(d.hi)})` : ''}. Da dove viene il valore: ${d.source}. È larga circa ${width(d.pc)} anni luce.`;
    else dist = `La distanza è discussa: gli studi danno valori tra ${ly(o.disputed.lo)} e ${ly(o.disputed.hi)} anni luce. Da dove vengono i valori: ${o.disputed.how}. Quindi la nebulosa è larga tra ${width(o.disputed.lo)} e ${width(o.disputed.hi)} anni luce.`;
    if (p.age) dist += ` ${p.age}`;
    res.report.push({ key: 'distanza', title: 'Quanto è lontana e quanto è grande', text: dist });
    res.sources = [...p.sources];
    res.refs.push({ text: title, x: E.x, y: E.y, r: Math.max(20, E.a) });
    res.shape = { axisRatio: E.b / E.a, measuredDiamArcsec };
    return res;
  }

  /**
   * @param {Object} input { img, wcs, planetary (main/local-catalog.planetaryNebulae), palette (legacy), colors (palette.js, describe) }
   * @returns {Array} un risultato per ogni planetaria con il centro nella foto
   */
  function analyze(input) {
    const { wcs } = input;
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    const base = (o) => ({
      region: { ...o, kind: o.proto ? 'protoplanetaria' : 'planetaria' },
      kind: o.proto ? 'protoplanetaria' : 'planetaria',
      visible: false,
      layers: { nome: [], stelle: [], ionizzata: [], strati: [], riflessa: [], forma: [], polvere: [], scala: [] },
      report: [],
      refs: [],
      sources: [
        'HASH (Parker et al. 2016) tramite Chornay & Walton 2021, A&A 656, A110 (posizione, raggio, distanza Gaia EDR3)',
        'González-Santamaría et al. 2021, A&A 656, A51 (classe morfologica HASH, colore Gaia)',
        'Stanghellini & Haywood 2010, ApJ 714, 1096 (classe morfologica)',
        'Weidmann et al. 2020 (tipi spettrali delle stelle centrali)',
        'Acker et al. 1992, Strasbourg-ESO (velocità di espansione)'
      ],
      diagnostics: [],
      shape: null,
      mainStar: null
    });
    return (input.planetary || [])
      .filter((o) => wcs.contains(o.raDeg, o.decDeg, 0))
      .map((o) => analyzeOne(o, input, base))
      .sort((a, b) => (b.visible - a.visible) || (b.region.radiusArcsec - a.region.radiusArcsec));
  }

  // Strumenti condivisi con il modello dei resti di supernova (src/models/snr.js).
  const tools = { localGrid, grow, moments, outline, cropMask, channels, cellX, cellY };

  return { THRESHOLDS, analyze, starKind, tools };
});
