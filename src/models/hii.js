/**
 * a.l. arcana lucis – src/models/hii.js
 *
 * Modello di categoria "Regione HII" (documento "a.l. arcana lucis – Modello Regione HII").
 * Applica le regole R1–R9 a ogni regione HII presente nella foto e produce:
 *  - i livelli da disegnare (in pixel canvas), raggruppati per nome di livello;
 *  - il report in cinque parti, con le varianti previste;
 *  - le fonti usate e una diagnostica di ciò che non è stato possibile verificare.
 *
 * Il modello non interroga direttamente i cataloghi: riceve i dati già raccolti
 * da main/catalogs.js, così resta verificabile e indipendente dalla rete.
 *
 * Soglie numeriche: valori iniziali indicati nel documento del modello, da
 * calibrare sulle foto reali. Sono raccolte in THRESHOLDS.
 *
 * Funziona nel browser (window.ALHII) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALHII = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const PC_TO_LY = 3.26156;

  const THRESHOLDS = {
    minVisiblePx: 5,            // R9: dimensione minima visibile
    minSnr: 3,                  // R9: segnale minimo sopra il fondo, in sigma
    sureRank: 2,                // stella motore: sottotipi di differenza accettati per preferire una distanza compatibile
    distanceMargin: 0.15,       // R1: ... più il 15% della distanza: errori sistematici e profondità del complesso
    distanceMaxRel: 0.12,       // stella con errore oltre il 12%: la misura non decide
    distanceSigmas: 2,          // R1: compatibilità delle distanze
    saturatedFraction: 0.2,     // R4: oltre questa frazione il centro è "saturo"
    maskCellPx: 8,              // R7: lato minimo delle celle della maschera della polvere
    maskCellsPerRadius: 90,     // R3/R4: celle per raggio della nebulosa
    emissionDominance: 1.15,    // R4: OIII prevale se supera H-alfa di questo fattore
    ionizedMinRatio: 0.9,
    emissionRelLevel: 0.15,     // R3: soglia relativa dell'emissione (15% della dinamica della regione)
    redExcessRel: 0.25,         // R3 (RGB): eccesso di rosso ≥ 25% del massimo della regione
    redExcessMin: 0.015,        // R3 (RGB): eccesso di rosso minimo assoluto
    reflectionBlueOverGreen: 1.2, // R3 (RGB): luce riflessa se il blu supera il verde del 20%
    oiiiOverRed: 1.15,          // R4 (SHO/HOO): OIII se supera il rosso del 15%
    strataRatio: 0.85,          // strati separati: distanze mediane dal centro diverse di almeno il 15%
    lineSkyPct: 0.1,            // R4: livello del cielo di ogni canale (decimo percentile della foto)
    lowIonOverOiii: 1.05,       // R4 (SHO/HOO): SII/H-alfa se il rosso supera l'OIII del 5%
    extentSearchFactor: 1.5,
    partialMaxArcmin: 360,      // regioni con il centro fuori dalla foto: al massimo 6° di diametro    // raggio di ricerca = 1,5 × semiasse maggiore del catalogo
    extentCellsAcross: 450,     // celle sul lato maggiore della foto per misurare l'estensione
    extentRel: 0.35,            // gas: eccesso di rosso ≥ 35% del massimo della regione
    extentRedMin: 0.03,         // gas: eccesso di rosso minimo assoluto
    extentBright: 0.75,         // zona molto chiara e non blu: centro della nebulosa (spesso saturo)
    extentMinPart: 0.05,        // parti staccate della regione: almeno il 5% dell'area
    extentBrightPct: 0.9,       // oppure tra le più chiare della regione (10% superiore)
    extentNotBlue: 0.95,        // "non blu": rosso almeno il 95% del blu (esclude la luce riflessa)
    haloArcmin: 6,              // alone escluso attorno a una stella di magnitudine 1,75 (Alnitak)
    haloMaxMag: 3.5,            // aloni solo per le stelle più luminose di questa magnitudine
    outlineGrow: 0.15,          // contorno tratteggiato: +15% della dimensione della regione
    outlineLevel: 0.12,         // livello del campo sfumato su cui si traccia il contorno
    namedPeers: 3,              // stelle principali quasi alla pari nominate nel testo
    labeledStars: 5,            // stelle con il nome sempre visibile (le altre solo con lo zoom)
    sameStarArcsec: 5,          // righe di catalogo entro 5″: la stessa stella visibile
    saturatedLevel: 0.95,       // celle con tutti i canali sopra questo livello: sature, escluse dalle maschere
    dustMinStars: 50,           // R7: stelle minime nella foto per stimare la polvere
    dustDensityRatio: 0.3,      // R7: densità di stelle inferiore a questa frazione della mediana
    defaultRadiusArcmin: 10     // raggio usato se il catalogo non indica la dimensione
  };

  /** Canali che contengono H-alfa e OIII per ogni palette. */
  const PALETTES = {
    rgb: { ha: [0], oiii: [1, 2], label: 'colori naturali' },
    hoo: { ha: [0], oiii: [1, 2], label: 'HOO (H-alfa in rosso, OIII in verde-blu)' },
    soo: { ha: [], oiii: [1, 2], label: 'SII-OIII (SII in rosso, OIII in verde-blu)' },
    sho: { ha: [1], oiii: [2], label: 'SHO / palette Hubble (H-alfa in verde, OIII in blu, SII in rosso)' }
  };

  /* ------------------------------------------------------------------ */
  /* Formattazione                                                       */
  /* ------------------------------------------------------------------ */

  /** Numero in italiano con separatore delle migliaia e cifre significative. */
  function fmt(n, significant = 3) {
    if (!Number.isFinite(n)) return '?';
    const p = Number(n.toPrecision(significant));
    return p.toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: 'always' });
  }

  /* ------------------------------------------------------------------ */
  /* Tipi spettrali e distanze                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Rango di un tipo spettrale: più è basso, più la stella è calda.
   * O3 → 3, O9.5 → 9.5, B0 → 10, B0.5 → 10.5, B2 → 12. null se non riconosciuto.
   */
  function spectralRank(sp) {
    const m = typeof sp === 'string' && sp.trim().match(/^([OB])(\d+(?:\.\d+)?)/);
    if (!m) return null;
    const n = Number(m[2]);
    return m[1] === 'O' ? n : 10 + n;
  }

  /**
   * Temperatura indicativa di un tipo O o B, in kelvin. Tipi O: Martins et al. 2005 (A&A 436, 1049);
   * tipi B: Pecaut & Mamajek 2013. Le giganti e le supergiganti sono un po' meno calde.
   */
  const TEFF = [[3, 44900], [4, 42900], [5, 40900], [6, 38900], [7, 36900], [8, 34900], [9, 32900], [10, 31400], [10.5, 29000], [11, 26000], [12, 20600]];
  function teffOf(sp) {
    const r = spectralRank(sp);
    if (r === null || r > 12) return null;
    let k = 0;
    while (k < TEFF.length - 2 && r > TEFF[k + 1][0]) k++;
    const [a, b] = [TEFF[k], TEFF[k + 1]];
    const t = a[1] + (b[1] - a[1]) * Math.max(0, (r - a[0]) / (b[0] - a[0]));
    const lum = luminosityOf(sp);
    return t - (lum === 'supergigante' ? 2000 : /^gigante/.test(lum) ? 1300 : 0);
  }

  /** Classe di luminosità in parole, '' se il catalogo non la dà o dà un intervallo. */
  function luminosityOf(sp) {
    const m = /^[OB]\d+(?:\.\d+)?\s*(Iab|Ia|Ib|III|II|IV|I|V)(?![IVa-b/-])/.exec(String(sp || '').trim());
    if (!m) return '';
    return { III: 'gigante', II: 'gigante brillante', IV: 'subgigante', V: 'nana' }[m[1]] || 'supergigante';
  }

  /**
   * Stelle calde quasi quanto la principale (compresa): entro un sottotipo per il tipo O, mezzo per il
   * tipo B, dove la radiazione ultravioletta cala molto più in fretta. Con la distanza confermata da
   * Gaia si confrontano solo con altre confermate.
   */
  function peersOf(main, stars) {
    if (!main || main.rank === null) return [];
    const width = main.rank < 10 ? 1 : 0.5;
    return stars.filter((s) => s === main || (s.status === main.status && s.rank <= main.rank + width && (main.rank >= 10 || s.rank < 10)));
  }

  /** Converte una misura di distanza in parsec, oppure null. */
  function toParsec(value, unit) {
    if (!Number.isFinite(value)) return null;
    const u = String(unit || 'pc').trim().toLowerCase();
    if (u === 'pc') return value;
    if (u === 'kpc') return value * 1000;
    if (u === 'mpc') return value * 1e6;
    return null;
  }

  /**
   * Sceglie la distanza della nebulosa tra le misure pubblicate:
   * quella con l'incertezza relativa minore; senza incertezze, la più recente
   * non è determinabile, quindi la distanza resta "senza errore".
   * @returns {{pc: number, errPc: number|null, bibcode: string|null}|null}
   */
  function chooseNebulaDistance(measures) {
    let best = null;
    for (const d of measures || []) {
      const pc = toParsec(d.value, d.unit);
      if (!(pc > 0)) continue;
      const errs = [d.minusErr, d.plusErr].map((e) => toParsec(e, d.unit)).filter((e) => e > 0);
      const errPc = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null;
      const rel = errPc ? errPc / pc : Infinity;
      if (!best || rel < best.rel) best = { pc, errPc, bibcode: d.bibcode || null, method: d.method || null, rel };
    }
    if (!best) return null;
    return { pc: best.pc, errPc: best.errPc, bibcode: best.bibcode, method: best.method };
  }

  /** Distanza di una stella: Gaia geometrica o fotogeometrica; altrimenti la parallasse del catalogo interno. */
  function starDistance(star) {
    const g = star && star.gaiaDistance;
    if (!g) return star && star.plx > 0 && star.plxErr > 0 ? { pc: 1000 / star.plx, sigmaPc: (1000 / star.plx) * (star.plxErr / star.plx), kind: 'plx' } : null;
    for (const kind of ['geo', 'photogeo']) {
      const d = g[kind];
      if (d && d.median > 0 && d.lo > 0 && d.hi > 0) {
        return { pc: d.median, sigmaPc: (d.hi - d.lo) / 2, kind };
      }
    }
    return null;
  }

  /**
   * R1: compatibilità tra la distanza della stella e quella della nebulosa,
   * entro THRESHOLDS.distanceSigmas deviazioni standard combinate più un margine. L'errore
   * della misura della nebulosa è spesso molto più piccolo della sua profondità, e le parallassi
   * delle stelle massicce, quasi sempre doppie, sbagliano più di quanto dichiarano.
   * @returns {'confirmed'|'different'|'uncertain'|'unverified'} compatibile, diversa, misura
   *   della stella troppo incerta, una delle due misure manca
   */
  function distanceStatus(star, nebula) {
    const s = starDistance(star);
    if (!s || !nebula) return 'unverified';
    const sn = nebula.errPc || 0;
    const sigma = Math.sqrt(s.sigmaPc ** 2 + sn ** 2);
    if (!(sigma > 0)) return 'unverified';
    if (s.sigmaPc / s.pc > THRESHOLDS.distanceMaxRel) return 'uncertain';
    return Math.abs(s.pc - nebula.pc) <= THRESHOLDS.distanceSigmas * sigma + THRESHOLDS.distanceMargin * nebula.pc ? 'confirmed' : 'different';
  }

  /* ------------------------------------------------------------------ */
  /* Analisi dell'immagine                                               */
  /* ------------------------------------------------------------------ */

  function channelSum(img, idxs, i) {
    let s = 0;
    for (const c of idxs) s += img.channels[Math.min(c, img.channels.length - 1)][i];
    return s / idxs.length;
  }

  /* ------------------------------------------------------------------ */
  /* Griglie a celle (scala proporzionale alla nebulosa)                 */
  /* ------------------------------------------------------------------ */

  /**
   * Media per cella di una grandezza per pixel, in un quadrato di semilato "half"
   * attorno a (cx, cy). La dimensione delle celle è proporzionale alla nebulosa,
   * così il risultato non dipende dalla risoluzione della foto.
   */
  function cellGrid(img, valueAt, cx, cy, half, cell) {
    const x0 = Math.max(0, Math.floor(cx - half));
    const y0 = Math.max(0, Math.floor(cy - half));
    const x1 = Math.min(img.width, Math.ceil(cx + half));
    const y1 = Math.min(img.height, Math.ceil(cy + half));
    const cols = Math.max(1, Math.ceil((x1 - x0) / cell));
    const rows = Math.max(1, Math.ceil((y1 - y0) / cell));
    const sum = new Float64Array(cols * rows);
    const cnt = new Uint32Array(cols * rows);
    for (let y = y0; y < y1; y++) {
      const row = ((y - y0) / cell) | 0;
      for (let x = x0; x < x1; x++) {
        const k = row * cols + (((x - x0) / cell) | 0);
        sum[k] += valueAt(y * img.width + x);
        cnt[k]++;
      }
    }
    const v = new Float32Array(cols * rows);
    for (let k = 0; k < v.length; k++) v[k] = cnt[k] ? sum[k] / cnt[k] : 0;
    return { x0, y0, cell, cols, rows, v };
  }

  /** Sfocatura a box separabile ripetuta (approssima una gaussiana). */
  function blurGrid(g, radius = 1, passes = 2) {
    if (radius < 1) return g;
    const { cols, rows } = g;
    let a = g.v;
    let b = new Float32Array(a.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let s = 0; let n = 0;
          for (let d = -radius; d <= radius; d++) {
            const xx = x + d;
            if (xx >= 0 && xx < cols) { s += a[y * cols + xx]; n++; }
          }
          b[y * cols + x] = s / n;
        }
      }
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let s = 0; let n = 0;
          for (let d = -radius; d <= radius; d++) {
            const yy = y + d;
            if (yy >= 0 && yy < rows) { s += b[yy * cols + x]; n++; }
          }
          a[y * cols + x] = s / n;
        }
      }
    }
    g.v = a;
    return g;
  }

  /** Valore interpolato della griglia nel punto (x, y) in pixel; null se fuori. */
  function sampleGrid(g, x, y) {
    const fx = (x - g.x0) / g.cell - 0.5;
    const fy = (y - g.y0) / g.cell - 0.5;
    if (fx < 0 || fy < 0 || fx > g.cols - 1 || fy > g.rows - 1) return null;
    const ix = Math.min(g.cols - 2, Math.floor(fx));
    const iy = Math.min(g.rows - 2, Math.floor(fy));
    if (ix < 0 || iy < 0) return g.v[Math.round(fy) * g.cols + Math.round(fx)];
    const tx = fx - ix;
    const ty = fy - iy;
    const v = g.v;
    const c = g.cols;
    return (v[iy * c + ix] * (1 - tx) + v[iy * c + ix + 1] * tx) * (1 - ty) +
      (v[(iy + 1) * c + ix] * (1 - tx) + v[(iy + 1) * c + ix + 1] * tx) * ty;
  }

  /** Percentile di un array (p tra 0 e 1). */
  function percentile(arr, p) {
    const s = Float64Array.from(arr).sort();
    return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
  }

  /* ------------------------------------------------------------------ */
  /* Estensione delle regioni dalla foto                                 */
  /* ------------------------------------------------------------------ */

  /**
   * Dove cercare la regione: 1,5 volte il semiasse maggiore del catalogo.
   * Il catalogo dice cosa è e dove si trova; l'estensione si misura sulla foto.
   */
  function searchRadiusArcmin(region) {
    const major = Number.isFinite(region.majorArcmin) && region.majorArcmin > 0 ? region.majorArcmin
      : Number.isFinite(region.sizeArcmin) && region.sizeArcmin > 0 ? region.sizeArcmin
        : THRESHOLDS.defaultRadiusArcmin * 2;
    return THRESHOLDS.extentSearchFactor * major / 2;
  }

  /** Mediana dei primi n valori di un Float32Array (ordinato sul posto). */
  function medianOf(buf, n) {
    const s = buf.subarray(0, n).sort();
    return n % 2 ? s[(n - 1) >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }

  /** Sfocatura a box veloce (somme mobili), ripetuta: con 3 passate ≈ gaussiana. */
  function boxBlur(v, cols, rows, rad, passes = 3) {
    const a = Float32Array.from(v);
    if (rad < 1) return a;
    const b = new Float32Array(a.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < rows; y++) {
        const o = y * cols;
        let s = 0; let n = 0;
        for (let x = 0; x <= Math.min(cols - 1, rad); x++) { s += a[o + x]; n++; }
        for (let x = 0; x < cols; x++) {
          b[o + x] = s / n;
          const xa = x + rad + 1; const xr = x - rad;
          if (xa < cols) { s += a[o + xa]; n++; }
          if (xr >= 0) { s -= a[o + xr]; n--; }
        }
      }
      for (let x = 0; x < cols; x++) {
        let s = 0; let n = 0;
        for (let y = 0; y <= Math.min(rows - 1, rad); y++) { s += b[y * cols + x]; n++; }
        for (let y = 0; y < rows; y++) {
          a[y * cols + x] = s / n;
          const ya = y + rad + 1; const yr = y - rad;
          if (ya < rows) { s += b[ya * cols + x]; n++; }
          if (yr >= 0) { s -= b[yr * cols + x]; n--; }
        }
      }
    }
    return a;
  }

  /** Mediana 3×3 su una griglia: toglie le stelle più grandi di una cella. */
  function median3(v, cols, rows) {
    const out = new Float32Array(v.length);
    const buf = new Float32Array(9);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx >= 0 && xx < cols) buf[n++] = v[yy * cols + xx];
          }
        }
        out[y * cols + x] = medianOf(buf, n);
      }
    }
    return out;
  }

  /**
   * Griglia della foto intera con le stelle tolte: mediana per cella, mediana 3×3
   * e una leggera sfocatura. Celle di circa 1/450 del lato maggiore.
   */
  /** Nome leggibile di una stella dai nomi grezzi di SIMBAD: "* zet Ori" → "ζ Ori", "V* V380 Ori" → "V380 Ori". */
  function starLabel(name) {
    const t = String(name || '').replace(/^(?:\*\*?|V\*|EM\*)\s+/, '').replace(/\s+/g, ' ').trim();
    const m = /^([a-z]{2,3})\.?\s?(\d{0,2})\s([A-Z][A-Za-z]{2})\b(.*)$/.exec(t);
    const g = m && { alf: 'α', bet: 'β', gam: 'γ', del: 'δ', eps: 'ε', zet: 'ζ', eta: 'η', tet: 'θ', iot: 'ι', kap: 'κ', lam: 'λ', mu: 'μ', nu: 'ν', ksi: 'ξ', omi: 'ο', pi: 'π', rho: 'ρ', sig: 'σ', tau: 'τ', ups: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', ome: 'ω' }[m[1]];
    return g ? `${g}${m[2] ? '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(m[2]) % 10] : ''} ${m[3]}${m[4]}` : t;
  }

  /**
   * Griglia a celle della foto. Le celle fuori dalla foto vera (bande uniformi ai
   * bordi, img.content) copiano il bordo della foto, così sfocature e contorni non
   * vedono un gradino; G.valid dice quali celle sono dentro la foto e G.stat contiene
   * solo le loro luminosità, da usare per le statistiche (cielo, percentili).
   */
  function fieldGrids(img) {
    const W = img.width;
    const H = img.height;
    const box = img.content || { x0: 0, y0: 0, x1: W, y1: H };
    const clampX = (x) => (x < box.x0 ? box.x0 : x >= box.x1 ? box.x1 - 1 : x);
    const clampY = (y) => (y < box.y0 ? box.y0 : y >= box.y1 ? box.y1 - 1 : y);
    const cell = Math.max(2, Math.round(Math.max(W, H) / THRESHOLDS.extentCellsAcross));
    const cols = Math.ceil(W / cell);
    const rows = Math.ceil(H / cell);
    const step = Math.max(1, Math.floor(cell / 4));
    const buf = new Float32Array(64);
    const ch = [0, 1, 2].map((k) => {
      const src = img.channels[Math.min(k, img.channels.length - 1)];
      const v = new Float32Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x0 = c * cell; const y0 = r * cell;
          const x1 = Math.min(W, x0 + cell); const y1 = Math.min(H, y0 + cell);
          let n = 0;
          for (let y = y0; y < y1 && n < 64; y += step) {
            for (let x = x0; x < x1 && n < 64; x += step) buf[n++] = src[clampY(y) * W + clampX(x)];
          }
          v[r * cols + c] = n ? medianOf(buf, n) : 0;
        }
      }
      return boxBlur(median3(v, cols, rows), cols, rows, 2, 2);
    });
    const L = new Float32Array(cols * rows);
    for (let k = 0; k < L.length; k++) L[k] = (ch[0][k] + ch[1][k] + ch[2][k]) / 3;
    const valid = new Uint8Array(cols * rows);
    const stat = { L: [], R: [], G: [], B: [] };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * cell; const y = (r + 0.5) * cell;
        const k = r * cols + c;
        if (x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1) {
          valid[k] = 1;
          stat.L.push(L[k]); stat.R.push(ch[0][k]); stat.G.push(ch[1][k]); stat.B.push(ch[2][k]);
        }
      }
    }
    return { cell, cols, rows, R: ch[0], G: ch[1], B: ch[2], L, valid, stat };
  }

  /** Erosione / dilatazione di una maschera binaria (quadrato di raggio rad). */
  function morph(bits, cols, rows, rad, op) {
    const f = boxBlur(bits, cols, rows, rad, 1);
    const out = new Uint8Array(bits.length);
    for (let k = 0; k < out.length; k++) out[k] = op === 'erode' ? (f[k] > 0.999 ? 1 : 0) : (f[k] > 0.001 ? 1 : 0);
    return out;
  }

  /**
   * Tiene solo le parti della maschera che valgono almeno minFrac dell'area totale.
   * Con near(k) → true/false: una parte staccata si tiene solo se ha almeno una
   * cella "vicina"; la parte più grande si tiene sempre.
   */
  function keepComponents(bits, cols, rows, minFrac, near) {
    const total = bits.reduce((s, b) => s + b, 0);
    const lab = new Int32Array(bits.length).fill(-1);
    const out = new Uint8Array(bits.length);
    const stack = [];
    const comps = [];
    for (let i = 0; i < bits.length; i++) {
      if (!bits[i] || lab[i] >= 0) continue;
      const comp = [];
      lab[i] = i; stack.push(i);
      while (stack.length) {
        const k = stack.pop();
        comp.push(k);
        const x = k % cols; const y = (k - x) / cols;
        const nb = [x > 0 ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, y > 0 ? k - cols : -1, y < rows - 1 ? k + cols : -1];
        for (const j of nb) if (j >= 0 && bits[j] && lab[j] < 0) { lab[j] = i; stack.push(j); }
      }
      comps.push(comp);
    }
    const largest = comps.reduce((m, c) => (c.length > m ? c.length : m), 0);
    for (const comp of comps) {
      if (comp.length < minFrac * total) continue;
      if (near && comp.length < largest && !comp.some(near)) continue;
      for (const k of comp) out[k] = 1;
    }
    return out;
  }

  /** Linee di livello (marching squares) di un campo, chiuse grazie a un bordo a zero. */
  function contours(f, cols, rows, thr) {
    const segs = [];
    const interp = (x1, y1, v1, x2, y2, v2) => {
      const t = (thr - v1) / (v2 - v1);
      return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
    };
    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < cols - 1; x++) {
        const a = f[y * cols + x]; const b = f[y * cols + x + 1];
        const c = f[(y + 1) * cols + x + 1]; const d = f[(y + 1) * cols + x];
        const idx = (a > thr ? 8 : 0) | (b > thr ? 4 : 0) | (c > thr ? 2 : 0) | (d > thr ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const T = () => interp(x, y, a, x + 1, y, b);
        const R = () => interp(x + 1, y, b, x + 1, y + 1, c);
        const B = () => interp(x, y + 1, d, x + 1, y + 1, c);
        const L = () => interp(x, y, a, x, y + 1, d);
        switch (idx) {
          case 1: case 14: segs.push([L(), B()]); break;
          case 2: case 13: segs.push([B(), R()]); break;
          case 3: case 12: segs.push([L(), R()]); break;
          case 4: case 11: segs.push([T(), R()]); break;
          case 5: segs.push([L(), T()], [B(), R()]); break;
          case 6: case 9: segs.push([T(), B()]); break;
          case 7: case 8: segs.push([L(), T()]); break;
          case 10: segs.push([T(), R()], [L(), B()]); break;
          default: break;
        }
      }
    }
    const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
    const adj = new Map();
    segs.forEach((s, i) => {
      for (const p of s) {
        const k = key(p);
        if (!adj.has(k)) adj.set(k, []);
        adj.get(k).push(i);
      }
    });
    const used = new Uint8Array(segs.length);
    const loops = [];
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const pts = [segs[i][0], segs[i][1]];
      let cur = segs[i][1];
      for (;;) {
        const next = (adj.get(key(cur)) || []).find((j) => !used[j]);
        if (next === undefined) break;
        used[next] = 1;
        const s = segs[next];
        cur = key(s[0]) === key(cur) ? s[1] : s[0];
        pts.push(cur);
      }
      loops.push(pts);
    }
    return loops;
  }

  /** Semplificazione di una linea (Ramer–Douglas–Peucker). */
  function simplify(pts, tol) {
    if (pts.length < 4) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = 1; keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i0, i1] = stack.pop();
      const [x0, y0] = pts[i0]; const [x1, y1] = pts[i1];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1e-9;
      let best = -1; let dmax = 0;
      for (let i = i0 + 1; i < i1; i++) {
        const d = Math.abs((y1 - y0) * pts[i][0] - (x1 - x0) * pts[i][1] + x1 * y0 - y1 * x0) / len;
        if (d > dmax) { dmax = d; best = i; }
      }
      if (dmax > tol && best > 0) { keep[best] = 1; stack.push([i0, best], [best, i1]); }
    }
    return pts.filter((_, i) => keep[i]);
  }

  /** Semplificazione di una linea chiusa: si divide nel punto più lontano dall'inizio. */
  function simplifyClosed(pts, tol) {
    if (pts.length < 6) return pts;
    let far = 1; let dmax = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
      if (d > dmax) { dmax = d; far = i; }
    }
    const a = simplify(pts.slice(0, far + 1), tol);
    const b = simplify(pts.slice(far), tol);
    return a.concat(b.slice(1, -1));
  }

  function polygonArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % pts.length];
      s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
  }

  /**
   * R3 – R4 ed estensione: dove sta davvero ogni regione nella foto.
   *  1. Ogni regione cerca il gas entro il suo raggio di ricerca (1,5 × semiasse).
   *  2. Gas = per RGB eccesso di rosso (H-alfa) sopra il 35% del massimo della
   *     regione, oppure zona molto chiara e non blu (centri saturi come la Fiamma),
   *     esclusi gli aloni delle stelle molto luminose (es. Alnitak); per SHO, HOO e
   *     foto in bianco e nero: segnale sopra la soglia della regione.
   *  3. Una zona contesa va alla regione più vicina in proporzione al raggio di ricerca.
   *  4. Contorno: la maschera sfumata di circa il 15% della dimensione della regione
   *     (scelta "C" del mockup); tra due regioni la linea si ferma a metà strada.
   * @param {Array<{c:{x:number,y:number}, R:number}>} list centro e raggio di ricerca in pixel
   * @param {Array<{x:number,y:number,r:number}>} halos aloni da escludere (pixel)
   */
  function regionExtents(img, bg, palette, list, halos, C = {}) {
    const G = fieldGrids(img);
    const { cell, cols, rows } = G;
    const N = cols * rows;
    const mono = img.channels.length < 3;
    const pal = mono ? 'mono' : (palette === 'sho' || palette === 'hoo' || palette === 'soo' ? palette : 'rgb');
    const lumFloor = percentile(G.stat.L, 0.4);
    const sky = bg.map.sky;

    const haloBits = new Uint8Array(N);
    for (const h of halos || []) {
      const rc = h.r / cell;
      const hx = h.x / cell - 0.5; const hy = h.y / cell - 0.5;
      for (let y = Math.max(0, Math.floor(hy - rc)); y <= Math.min(rows - 1, Math.ceil(hy + rc)); y++) {
        for (let x = Math.max(0, Math.floor(hx - rc)); x <= Math.min(cols - 1, Math.ceil(hx + rc)); x++) {
          if ((x - hx) ** 2 + (y - hy) ** 2 <= rc * rc) haloBits[y * cols + x] = 1;
        }
      }
    }

    // Distanza normalizzata (distanza / raggio di ricerca) e territorio di ogni regione.
    const nd = list.map((g) => {
      const a = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        const x = (k % cols + 0.5) * cell; const y = (Math.floor(k / cols) + 0.5) * cell;
        a[k] = Math.hypot(x - g.c.x, y - g.c.y) / Math.max(1, g.R);
      }
      return a;
    });
    const nearest = new Int16Array(N).fill(-1);
    for (let k = 0; k < N; k++) {
      let best = Infinity;
      for (let i = 0; i < list.length; i++) if (nd[i][k] < best) { best = nd[i][k]; nearest[k] = i; }
    }

    const sat = (k) => Math.min(G.R[k], G.G[k], G.B[k]) > THRESHOLDS.saturatedLevel;
    // Cielo di ogni canale: si toglie prima di confrontare le righe, altrimenti un fondo
    // colorato farebbe prevalere una riga che non c'è.
    const skyC = [G.stat.R, G.stat.G, G.stat.B].map((v) => percentile(Float32Array.from(v), THRESHOLDS.lineSkyPct));
    return list.map((g, i) => {
      const inDisk = [];
      // Solo le celle dentro la foto vera: le bande ai bordi non sono cielo né gas.
      for (let k = 0; k < N; k++) if (nd[i][k] <= 1 && nearest[k] === i && G.valid[k]) inDisk.push(k);
      if (!inDisk.length) return null;
      const emis = new Uint8Array(N);
      const refl = new Uint8Array(N);
      if (pal === 'rgb') {
        const ex = Float32Array.from(inDisk, (k) => G.R[k] - (G.G[k] + G.B[k]) / 2);
        const exThr = Math.max(THRESHOLDS.extentRedMin, THRESHOLDS.extentRel * percentile(ex, 0.98));
        const lumsDisk = Float32Array.from(inDisk, (k) => G.L[k]);
        const lumDisk = percentile(lumsDisk, 0.7);
        // Le zone più chiare della regione (10% superiore), se non blu: il centro di
        // una regione HII è spesso quasi bianco nelle foto elaborate (M42, Fiamma).
        const brightThr = Math.min(THRESHOLDS.extentBright, Math.max(lumFloor, percentile(lumsDisk, THRESHOLDS.extentBrightPct)));
        inDisk.forEach((k, j) => {
          const bright = G.L[k] > brightThr && G.R[k] >= G.B[k] * THRESHOLDS.extentNotBlue && !haloBits[k];
          if ((ex[j] > exThr && G.L[k] > lumFloor) || bright) emis[k] = 1;
          else if (G.B[k] > G.G[k] * THRESHOLDS.reflectionBlueOverGreen && G.B[k] > G.R[k] * 1.1 &&
            G.L[k] > Math.max(lumFloor, lumDisk)) refl[k] = 1;
        });
      } else {
        const lums = Float32Array.from(inDisk, (k) => G.L[k]);
        const lo = percentile(lums, 0.05); const hi = percentile(lums, 0.98);
        const thr = Math.max(sky.median + THRESHOLDS.minSnr * sky.sigma, lo + THRESHOLDS.emissionRelLevel * (hi - lo));
        for (const k of inDisk) if (G.L[k] > thr && !haloBits[k]) emis[k] = 1;
      }
      // Pulizia: via i puntini, chiusi i piccoli buchi, tenute le parti grandi.
      let ext = morph(morph(emis, cols, rows, 1, 'erode'), cols, rows, 1, 'dilate');
      ext = morph(morph(ext, cols, rows, 3, 'dilate'), cols, rows, 3, 'erode');
      for (let k = 0; k < N; k++) if (nearest[k] !== i) ext[k] = 0;
      // Parti staccate: almeno il 5% e entro il raggio del catalogo (la nebulosa
      // catalogata); la parte principale resta sempre.
      const rCatCells = (g.rCat || g.R) / cell;
      const gx = g.c.x / cell - 0.5; const gy = g.c.y / cell - 0.5;
      ext = keepComponents(ext, cols, rows, THRESHOLDS.extentMinPart,
        (k) => Math.hypot(k % cols - gx, Math.floor(k / cols) - gy) <= rCatCells);
      let area = 0; let sx = 0; let sy = 0; let rMax = 0;
      for (let k = 0; k < N; k++) {
        if (!ext[k]) continue;
        const x = (k % cols + 0.5) * cell; const y = (Math.floor(k / cols) + 0.5) * cell;
        area++; sx += x; sy += y;
        rMax = Math.max(rMax, Math.hypot(x - g.c.x, y - g.c.y));
      }
      if (!area) return { area: 0, cell };

      // Maschere dei livelli.
      const ha = new Uint8Array(N); const oiii = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        if (!ext[k]) continue;
        if (pal === 'mono') { (C.line === 'oiii' ? oiii : ha)[k] = 1; continue; }
        const r = G.R[k] - skyC[0]; const gr = G.G[k] - skyC[1]; const b = G.B[k] - skyC[2];
        if (pal === 'rgb') {
          ha[k] = 1;
          // RGB con OIII aggiunto: verde e blu oltre il rosso, e verde non molto sotto il blu
          // (la luce riflessa è blu, non verde-azzurra). Solo indicativo.
          if (C.oiiiHint && !sat(k) && gr > 1.15 * r && gr > 0.85 * b) { oiii[k] = 1; ha[k] = 0; }
          continue;
        }
        if (sat(k)) continue;
        // Nella SHO l'idrogeno è nel verde e lo zolfo nel rosso: conta la più forte delle due.
        const O = pal === 'sho' ? b : (gr + b) / 2;
        const low = pal === 'sho' ? Math.max(r, gr) : r;
        if (O > low * THRESHOLDS.oiiiOverRed) oiii[k] = 1;
        else if (low >= O * THRESHOLDS.lowIonOverOiii) ha[k] = 1;
      }
      const reflClean = keepComponents(morph(morph(refl, cols, rows, 1, 'erode'), cols, rows, 1, 'dilate'), cols, rows, 0.05);
      for (let k = 0; k < N; k++) if (ext[k]) reflClean[k] = 0;

      // Contorno allargato: campo sfumato (σ ≈ 0,9 × allargamento) letto alla soglia 0,12.
      const grow = THRESHOLDS.outlineGrow * Math.sqrt(area) * cell;
      const sigma = (grow / cell) * 0.9;
      const rb = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
      let field = boxBlur(ext, cols, rows, rb, 3);
      // Territorio per il contorno: la regione più vicina, ristretto di 2 celle per
      // lasciare spazio tra le linee di due regioni confinanti.
      const terr = new Uint8Array(N);
      for (let k = 0; k < N; k++) terr[k] = nearest[k] === i ? 1 : 0;
      const terrIn = morph(terr, cols, rows, 2, 'erode');
      for (let k = 0; k < N; k++) if (!terrIn[k]) field[k] = 0;
      // Bordo a zero attorno alla griglia, perché le linee si chiudano.
      const pc = cols + 2; const pr = rows + 2;
      const padded = new Float32Array(pc * pr);
      for (let y = 0; y < rows; y++) padded.set(field.subarray(y * cols, (y + 1) * cols), (y + 1) * pc + 1);
      const loopsRaw = contours(padded, pc, pr, THRESHOLDS.outlineLevel)
        .map((l) => simplifyClosed(l, 0.6).map(([x, y]) => [(x - 1 + 0.5) * cell, (y - 1 + 0.5) * cell]));
      const big = loopsRaw.reduce((m, l) => Math.max(m, polygonArea(l)), 0);
      const loops = loopsRaw.filter((l) => l.length >= 4 && polygonArea(l) >= Math.max(0.05 * big, 9 * cell * cell));

      const crop = (bits) => {
        let x0 = cols; let y0 = rows; let x1 = -1; let y1 = -1; let n = 0;
        for (let k = 0; k < N; k++) {
          if (!bits[k]) continue;
          const x = k % cols; const y = Math.floor(k / cols);
          n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        if (!n) return null;
        const w = x1 - x0 + 1; const h = y1 - y0 + 1;
        const m = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = bits[(y0 + y) * cols + x0 + x];
        return { x0: x0 * cell, y0: y0 * cell, cell, cols: w, rows: h, mask: m, cells: n };
      };
      return {
        cell, area, areaPx: area * cell * cell, centroid: { x: sx / area, y: sy / area }, rMax,
        inDiskCells: inDisk.length, loops, pal,
        ha: crop(ha), oiii: crop(oiii), refl: crop(reflClean),
        // Frazione di celle bianche (tutti i canali al massimo) entro rad dal punto:
        // lì i colori non dicono nulla. Un solo canale al massimo (rosso tagliato
        // in una foto elaborata) non è saturazione.
        satFraction: (x, y, rad) => {
          const rc = Math.max(1, rad / cell);
          const hx = x / cell - 0.5; const hy = y / cell - 0.5;
          let n = 0; let k0 = 0;
          for (let yy = Math.max(0, Math.floor(hy - rc)); yy <= Math.min(rows - 1, Math.ceil(hy + rc)); yy++) {
            for (let xx = Math.max(0, Math.floor(hx - rc)); xx <= Math.min(cols - 1, Math.ceil(hx + rc)); xx++) {
              if ((xx - hx) ** 2 + (yy - hy) ** 2 > rc * rc) continue;
              n++;
              if (sat(yy * cols + xx)) k0++;
            }
          }
          return n ? k0 / n : 0;
        },
        inside: (x, y) => {
          const cx = Math.floor(x / cell); const cy = Math.floor(y / cell);
          if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
          return field[cy * cols + cx] >= THRESHOLDS.outlineLevel;
        }
      };
    });
  }

  /**
   * R7: polvere. Una cella è segnalata se ha molte meno stelle di fondo della
   * mediana della foto E se è più scura della mediana delle celle della regione
   * (una zona luminosa con poche stelle è solo un caso statistico, non polvere).
   * Le celle sono dimensionate per contenere in media circa 9 stelle, così il
   * conteggio non è dominato dalle fluttuazioni casuali.
   */
  function dustMask(img, stars, lum, cx, cy, r) {
    if (!stars || stars.length < THRESHOLDS.dustMinStars) return null;
    const cell = Math.max(THRESHOLDS.maskCellPx * 8, Math.round(Math.sqrt((img.width * img.height) / stars.length) * 3));
    const cols = Math.ceil(img.width / cell);
    const rows = Math.ceil(img.height / cell);
    const counts = new Uint16Array(cols * rows);
    for (const s of stars) {
      const c = Math.min(cols - 1, Math.floor(s.x / cell));
      const rr = Math.min(rows - 1, Math.floor(s.y / cell));
      counts[rr * cols + c]++;
    }
    const sorted = Array.from(counts).sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    if (!(med > 0)) return null;

    // Luminosità media di ogni cella della regione (campionata ogni 4 pixel).
    const cellLum = new Float32Array(cols * rows).fill(NaN);
    const inRegion = [];
    for (let rr = 0; rr < rows; rr++) {
      for (let c = 0; c < cols; c++) {
        const px = c * cell + cell / 2;
        const py = rr * cell + cell / 2;
        if ((px - cx) ** 2 + (py - cy) ** 2 > (r * 1.5) ** 2) continue;
        let s = 0;
        let n = 0;
        for (let y = rr * cell; y < Math.min(img.height, (rr + 1) * cell); y += 4) {
          for (let x = c * cell; x < Math.min(img.width, (c + 1) * cell); x += 4) { s += lum[y * img.width + x]; n++; }
        }
        if (n) { cellLum[rr * cols + c] = s / n; inRegion.push(rr * cols + c); }
      }
    }
    if (!inRegion.length) return null;
    const lums = inRegion.map((k) => cellLum[k]).sort((a, b) => a - b);
    const lumMed = lums[lums.length >> 1];

    const mask = new Uint8Array(cols * rows);
    let n = 0;
    for (const k of inRegion) {
      if (counts[k] < THRESHOLDS.dustDensityRatio * med && cellLum[k] < lumMed) { mask[k] = 1; n++; }
    }
    return n ? { x0: 0, y0: 0, cell, cols, rows, mask } : null;
  }

  /** R8: barra di scala con un angolo "tondo" lungo circa un quinto della foto. */
  function scaleBar(wcs) {
    const options = [1, 2, 5, 10, 15, 20, 30, 60, 120]; // primi d'arco
    const target = wcs.width / 5;
    let best = options[0];
    for (const o of options) {
      if (Math.abs(wcs.arcsecToPixels(o * 60) - target) < Math.abs(wcs.arcsecToPixels(best * 60) - target)) best = o;
    }
    return { arcmin: best, lengthPx: wcs.arcsecToPixels(best * 60) };
  }

  /* ------------------------------------------------------------------ */
  /* Testi del report                                                    */
  /* ------------------------------------------------------------------ */

  const NUMBERS = ['', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];

  /** Perché il gas brilla: il caso tipico, oppure la storia verificata di questa regione (NATURE in local-catalog.js). */
  function NATURE_TEXT(n) {
    const lit = 'gas, soprattutto idrogeno, che brilla perché la luce ultravioletta di stelle molto calde lo accende.';
    if (n && n.kind === 'bolla') {
      return `gas, soprattutto idrogeno, acceso da ${n.star}, una stella Wolf-Rayet: una stella massiccia e caldissima, vicina alla fine della sua vita. Il suo vento fortissimo ha spazzato il gas attorno e ha formato una bolla. ` +
        (n.ejecta ? 'Nella bolla c\'è anche materiale perso dalla stella stessa.' : 'La bolla è fatta soprattutto di gas interstellare.');
    }
    if (n && n.kind === 'fuga') return `gas, soprattutto idrogeno, acceso da ${n.star}. La stella non è nata qui: è in fuga ${n.from}, e ora illumina il gas che incontra.`;
    return `${lit} Di solito quelle stelle sono nate proprio lì, dalla stessa nube.`;
  }

  /** Che cosa dicono le distanze di queste stelle, confrontate con quella della nebulosa. */
  function peersDistance(peers) {
    const ok = peers.filter((s) => s.status === 'confirmed').length;
    if (ok === peers.length) return 'Le loro distanze sono compatibili con quella della nebulosa.';
    if (ok) return `${ok === 1 ? 'Per una di loro la distanza misurata è compatibile' : `Per ${NUMBERS[ok] || ok} di loro le distanze misurate sono compatibili`} con quella della nebulosa; per ${peers.length - ok === 1 ? 'l\'altra' : 'le altre'} la misura manca o è troppo incerta.`;
    return 'Non è stato possibile verificare che si trovino alla stessa distanza della nebulosa.';
  }
  /** "La accendono probabilmente soprattutto tre stelle…": quando la più calda non è sola. */
  function peersText(peers) {
    const n = peers.length; const named = peers.slice(0, THRESHOLDS.namedPeers); const rest = n - named.length;
    const temps = peers.map((s) => teffOf(s.spType)).filter(Boolean);
    const kind = peers.every((s) => s.rank < 10) ? 'O' : 'B';
    const t = temps.length ? Math.round(temps.reduce((a, b) => a + b, 0) / temps.length / 1000) * 1000 : 0;
    const ratio = t / 5770; const near = Math.round(ratio);
    const sun = NUMBERS[near] && `${ratio - near < -0.25 ? 'quasi ' : ratio - near > 0.25 ? 'oltre ' : ''}${NUMBERS[near]}`;
    let dwarf = false;
    const lines = named.map((s) => {
      let lum = luminosityOf(s.spType);
      if (lum === 'nana' && !dwarf) { dwarf = true; lum = 'nana, cioè nella fase stabile della sua vita'; }
      return `- ${s.name}, di tipo ${s.spType}${lum ? ` (${lum})` : ''}`;
    });
    if (rest) lines.push(rest === 1 ? '- e un\'altra stella quasi altrettanto calda' : `- e altre ${rest} quasi altrettanto calde`);
    return `La accendono probabilmente soprattutto ${NUMBERS[n] || n} stelle ${kind === 'O' ? 'di tipo O, il più caldo tra le stelle normali' : 'calde di tipo B'}` +
      `${t ? `: circa ${t.toLocaleString('it-IT', { useGrouping: 'always' })} gradi${sun ? `, ${sun} volte il Sole` : ''}` : ''}.\n${lines.join('\n')}\n` +
      'Hanno temperature molto vicine e la loro radiazione ultravioletta si somma. ' +
      peersDistance(peers);
  }

  function shapeText(shape, literature) {
    if (shape && literature) {
      return `${literature.text || 'La forma è un "blister" o champagne flow: una nube densa da un lato e il gas ionizzato che defluisce dal lato opposto.'} ` +
        (shape === 'cavity' ? 'Le frecce mostrano da che parte si apre la cavità, secondo gli studi indicati nelle fonti.'
          : 'Le frecce mostrano la direzione del flusso proiettata sul cielo, come riportata dagli studi indicati nelle fonti.');
    }
    // Forma nota, ma senza una direzione misurata sul cielo: si descrive e non si disegna.
    if (literature && literature.text) return `${literature.text} È quello che dicono gli studi indicati nelle fonti: dalla sola foto non si vede, quindi non è disegnato.`;
    return 'La geometria di questa regione non è ancora nell\'archivio di a.l. arcana lucis, quindi non viene mostrata: ' +
      'dedurla dalla sola foto non è affidabile, perché la prospettiva e l\'elaborazione dell\'immagine ingannano.';
  }

  /** Dove sta l'ossigeno rispetto al gas di bassa energia: distanze mediane dal centro di analisi. */
  function strataOf(ext, ax, ay) {
    const med = (m) => {
      if (!m) return null;
      const d = [];
      for (let k = 0; k < m.mask.length; k++) if (m.mask[k]) d.push(Math.hypot(m.x0 + (k % m.cols + 0.5) * m.cell - ax, m.y0 + (Math.floor(k / m.cols) + 0.5) * m.cell - ay));
      return d.length ? percentile(Float32Array.from(d), 0.5) : null;
    };
    const o = med(ext.oiii); const l = med(ext.ha);
    if (!(o > 0) || !(l > 0)) return null;
    return o < THRESHOLDS.strataRatio * l ? 'interno' : l < THRESHOLDS.strataRatio * o ? 'esterno' : 'misto';
  }

  function buildReport(ctx) {
    const { region, main, excluded, saturated, palette, C, nebulaDist, shape, linear, size, literature,
      others = 0, hidden = 0, peers = [], reflFraction = 0, haFraction = 0, oiiiFound = false, strata = null, partial = false } = ctx;
    const sections = [];

    // 1. Cos'è
    const other = (region.aliases || []).filter((a) => /^(Sh2-|M\d|RCW )/.test(a) && a !== region.name);
    const extra = [region.commonName, other.length ? `nota anche come ${other.join(', ')}` : null].filter(Boolean).join(', ');
    const who0 = extra ? `${region.name} (${extra})` : region.name;
    sections.push({
      key: 'cosa',
      title: 'Cos\'è',
      text: region.candidate
        ? `${who0} è catalogata come probabile regione HII: ${NATURE_TEXT(region.nature)}`
        : `${who0} è una regione HII: ${NATURE_TEXT(region.nature)}`
    });
    // Se gli studi indicano quale stella la accende, lo dice "Chi la accende".
    if (region.homeCluster) sections[0].text += ` Al suo interno c'è l'ammasso ${region.homeCluster}${literature && literature.ionizingStar ? '' : ', le cui stelle più calde la accendono'}.`;
    if (partial) {
      sections[sections.length - 1].text += ' Questa foto ne mostra solo una parte: il centro della regione è fuori dall\'inquadratura, ' +
        'e il contorno tratteggiato segue il gas fino al bordo della foto.';
    }

    // 2. Chi la accende
    let who;
    const ion = literature && literature.ionizingStar;
    if (ion) {
      who = ion.text || `La stella che la accende è ${ion.name}${ion.spType ? `, di tipo ${ion.spType}` : ''}.`;
      who += ' (dagli studi pubblicati su questa regione)';
      if (ion.visible && !main) who += ' La stella è fuori da questa foto.';
    } else if (region.nature && region.nature.kind === 'bolla') {
      who = `La accende ${region.nature.star}${region.nature.hd ? ` (${region.nature.hd})` : ''}, la stella Wolf-Rayet che con il suo vento ha formato la bolla. (dagli studi pubblicati su questa regione)`;
    } else if (peers.length > 1) {
      who = peersText(peers);
    } else if (main) {
      const temp = Number.isFinite(main.teffK) ? ` e a circa ${fmt(main.teffK, 2)} K` : '';
      const certainty = main.givesDistance ? 'La distanza della nebulosa è stata misurata proprio con questa stella.'
        : main.status === 'confirmed'
        ? 'La sua distanza è compatibile con quella della nebulosa.'
        : main.status === 'different' ? 'La sua distanza misurata però è diversa da quella della nebulosa: potrebbe non essere lei.'
          : main.status === 'uncertain' ? 'La misura della sua distanza è troppo incerta per confrontarla con quella della nebulosa.'
            : 'Non è stato possibile verificare che si trovi alla stessa distanza della nebulosa.';
      who = `La stella ${main.name}, di tipo ${main.spType}${temp}, è probabilmente la principale fonte di ` +
        `radiazione ultravioletta: è la più calda tra quelle individuate. ${certainty}`;
    } else {
      who = 'Le stelle che la ionizzano non sono state identificate con certezza nei cataloghi.';
    }
    if (excluded.length) {
      const names = excluded.slice(0, 3).map((s) => s.name).join(', ');
      who += ` ${names} ${excluded.length === 1 ? 'sembra' : 'sembrano'} dentro la nebulosa, ma ${excluded.length === 1 ? 'la sua parallasse indica' : 'le loro parallassi indicano'} ` +
        `una distanza diversa: probabilmente è solo un allineamento prospettico.`;
    }
    if (others > 0) {
      const less = peers.length > 1 ? (others === 1 ? ', che contribuisce meno' : ', che contribuiscono meno') : '';
      who += (peers.length > 1 ? '\n' : ' ') + (others === 1
        ? `Nella regione c'è un'altra stella calda (tipo O o B)${less}. È segnata con un cerchio`
        : `Nella regione ci sono altre ${others} stelle calde (tipi O e B)${less}. Sono segnate con un cerchio`) +
        (hidden > 0 ? `: ingrandisci la foto per ${others === 1 ? 'vederne il nome' : 'vedere tutti i nomi'}.` : '.');
    }
    sections.push({ key: 'motore', title: 'Chi la accende', text: who });

    // 3. Perché ha questi colori
    let colors;
    if (C.mode === 'mono' || C.mode === 'none') {
      colors = C.text + (C.line === 'ha' ? ' È il gas acceso dalle stelle calde.'
        : C.line === 'oiii' ? ' Per ionizzarlo servono stelle molto calde: di solito domina nelle zone più vicine a loro.'
          : C.line === 'sii' ? ' Traccia il gas a bassa ionizzazione, spesso ai bordi, dove comincia la nube fredda.' : '') +
        ' Le zone scure davanti alla nebulosa sono polvere.';
    } else if (C.mode === 'lines') {
      colors = C.text + (C.hasS && !C.hasH ? ' Lo zolfo una volta ionizzato traccia il gas a ionizzazione più bassa, come l\'idrogeno.' : '');
      colors += oiiiFound && haFraction > 0
        ? (strata === 'interno'
          ? ` Si vede la stratificazione della ionizzazione: l'ossigeno, che richiede più energia, domina più vicino ${main ? 'alla stella calda' : 'al centro'}; ${C.lowName} ${C.plural ? 'dominano' : 'domina'} più all'esterno, verso il gas denso. Tra i due c'è una zona di transizione.`
          : ` L'ossigeno, che richiede più energia, di solito domina vicino alle stelle calde. Qui invece ${strata === 'esterno' ? 'prevale più lontano dal centro' : `si trova alla stessa distanza dal centro di ${C.lowName}`}: può dipendere dalla prospettiva, dalla posizione delle stelle o dall'elaborazione dei colori.`)
        : oiiiFound ? ' In questa foto l\'ossigeno prevale quasi ovunque.' : ' In questa foto l\'ossigeno ionizzato non prevale in nessuna zona riconoscibile.';
    } else {
      colors = 'Il rosa-rosso è idrogeno ionizzato (H-alfa): il gas acceso dalle stelle calde.';
      if (reflFraction >= 0.15) {
        colors += ' Le zone blu non sono gas ionizzato: è luce delle stelle riflessa dalla polvere.';
        if (reflFraction > haFraction) colors += ' Qui gran parte della luce è riflessa; la parte ionizzata è più debole.';
      }
      colors += ' Le zone scure sono polvere.' + (C.oiiiHint
        ? ' Il verde-azzurro è in gran parte ossigeno due volte ionizzato (OIII): la sua mappa è solo indicativa, perché è mescolato ai colori naturali.'
        : ' Nelle foto a colori naturali l\'ossigeno ionizzato (OIII) non si distingue in modo affidabile, quindi non viene mappato.');
      if (C.text) colors += ` ${C.text}`;
    }
    if (saturated && (C.mode === 'broad' || C.mode === 'lines')) colors += ' In questa foto il centro è saturo: lì i colori non dicono nulla e sono esclusi dalle mappe.';
    if (!linear && (C.mode === 'broad' || C.mode === 'lines')) colors += ' Su una foto elaborata le mappe di colore sono indicative.';
    sections.push({ key: 'colori', title: 'Perché ha questi colori', text: colors });

    // 4. Forma
    const st = shapeText(shape, literature);
    if (st) sections.push({ key: 'forma', title: 'Che forma ha e perché', text: st });

    // 5. Numeri chiave
    if (nebulaDist) {
      const ly = nebulaDist.pc * PC_TO_LY;
      const errLy = nebulaDist.errPc ? nebulaDist.errPc * PC_TO_LY : null;
      // Sotto l'1% il margine è quello della stella misurata, non della nebulosa: non si scrive accanto alla distanza.
      const tiny = nebulaDist.errPc && nebulaDist.errPc / nebulaDist.pc < 0.01;
      // Il margine si arrotonda come il valore: 7.710 ± 200, non ± 196.
      const pm = (v, e) => { if (!e || tiny) return ''; const step = 10 ** (Math.floor(Math.log10(v)) - 2); return ` ± ${fmt(Math.max(step, Math.round(e / step) * step))}`; };
      let t = `Distanza ${fmt(nebulaDist.pc)}${pm(nebulaDist.pc, nebulaDist.errPc)} parsec, ` +
        `circa ${fmt(ly)}${pm(ly, errLy)} anni luce`;
      if (size && size.diameterLy) t += `; diametro apparente circa ${fmt(size.diameterLy, 2)} anni luce`;
      t += `. La luce che vedi è partita circa ${fmt(ly)} anni fa.`;
      if (nebulaDist.published) t += ` Come è stata misurata: ${nebulaDist.method}.`;
      if (tiny) { const x = (v) => v.toLocaleString('it-IT', { maximumFractionDigits: 1 }); t += ` La misura è di ${x(nebulaDist.pc)} ± ${x(Math.max(0.1, nebulaDist.errPc))} parsec.`; }
      sections.push({ key: 'numeri', title: 'Numeri chiave', text: t });
    } else if (region.disputed) {
      const { lo, hi, how } = region.disputed;
      sections.push({ key: 'numeri', title: 'Numeri chiave', text: `La distanza è discussa: gli studi danno valori tra ${fmt(lo * PC_TO_LY)} e ${fmt(hi * PC_TO_LY)} anni luce, ` +
        `quindi le dimensioni reali non si calcolano. Da dove vengono i valori: ${how}.` });
    }
    return sections;
  }

  /* ------------------------------------------------------------------ */
  /* Analisi di una regione                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Applica il modello a tutte le regioni HII della foto.
   *
   * @param {Object} input
   * @param {Object} input.img immagine (src/core/image.js)
   * @param {Object} input.wcs oggetto WCS (src/core/wcs.js)
   * @param {Object} input.imageLib il modulo src/core/image.js
   * @param {Array} input.regions risultato di catalogs.findHIIRegions
   * @param {Object<string, Array>} input.starsByRegion nome regione → catalogs.hotStarsWithDistances
   * @param {Object<string, Array>} input.distancesByRegion nome regione → catalogs.literatureDistances
   * @param {Array} [input.detectedStars] stelle trovate nella foto (image.detectStars)
   * @param {'rgb'|'hoo'|'sho'|'soo'} [input.palette] disposizione dei canali (palette.js, legacy)
   * @param {Object} [input.colors] che cosa c'è in ogni canale (palette.js, describe)
   * @returns {Array<Object>} un risultato per regione visibile o non visibile
   */
  function analyze(input) {
    const { img, wcs, imageLib } = input;
    const lum = imageLib.luminance(img);
    const map = imageLib.backgroundMap(img, 64, lum);
    const bg = { lum, map };
    const palette = PALETTES[input.palette] ? input.palette : 'rgb';
    const C = input.colors || PAL.describe(PAL.fromLegacy(palette));
    const results = [];
    const pxArcsec = 1 / wcs.arcsecToPixels(1);

    // Estensione di tutte le regioni insieme (le zone contese si dividono).
    // Regioni nella foto: il centro dentro, oppure (primi piani di nebulose grandi,
    // es. la Proboscide di Elefante dentro IC 1396) l'estensione di catalogo che
    // tocca il riquadro della foto.
    const catRadiusPx = (reg) => wcs.arcsecToPixels(((Number.isFinite(reg.majorArcmin) && reg.majorArcmin > 0 ? reg.majorArcmin
      : Number.isFinite(reg.sizeArcmin) && reg.sizeArcmin > 0 ? reg.sizeArcmin : THRESHOLDS.defaultRadiusArcmin * 2) / 2) * 60);
    const touchesImage = (reg) => {
      if (wcs.contains(reg.raDeg, reg.decDeg, 0)) return true;
      // Strutture giganti (oltre 6°: Anello di Barnard, Cigno Sh2-109, Lambda Orionis)
      // solo se il loro centro è nella foto: il catalogo le descrive come cerchi enormi,
      // ma la loro emissione è un arco lontano dal centro.
      const major = Number.isFinite(reg.majorArcmin) && reg.majorArcmin > 0 ? reg.majorArcmin : reg.sizeArcmin;
      if (!(major > 0) || major > THRESHOLDS.partialMaxArcmin) return false;
      const p = wcs.skyToPixel(reg.raDeg, reg.decDeg);
      if (!p) return false;
      const dx = Math.max(0, -p.x, p.x - img.width);
      const dy = Math.max(0, -p.y, p.y - img.height);
      return Math.hypot(dx, dy) <= catRadiusPx(reg);
    };
    const inImage = (input.regions || []).filter(touchesImage);
    const geo = inImage.map((reg) => ({
      c: wcs.skyToPixel(reg.raDeg, reg.decDeg),
      R: wcs.arcsecToPixels(searchRadiusArcmin(reg) * 60),
      rCat: wcs.arcsecToPixels(((Number.isFinite(reg.majorArcmin) && reg.majorArcmin > 0 ? reg.majorArcmin
        : Number.isFinite(reg.sizeArcmin) && reg.sizeArcmin > 0 ? reg.sizeArcmin : THRESHOLDS.defaultRadiusArcmin * 2) / 2) * 60)
    }));
    // Aloni delle stelle molto luminose (catalogo): non sono nebulosa.
    const halos = [];
    const seen = new Set();
    for (const list of Object.values(input.starsByRegion || {})) {
      for (const st of list || []) {
        if (!Number.isFinite(st.vmag) || st.vmag > THRESHOLDS.haloMaxMag || seen.has(st.name)) continue;
        seen.add(st.name);
        const p = wcs.skyToPixel(st.raDeg, st.decDeg);
        if (!p) continue;
        const arcmin = Math.max(1.5, THRESHOLDS.haloArcmin * Math.pow(10, -0.2 * (st.vmag - 1.75)));
        halos.push({ x: p.x, y: p.y, r: wcs.arcsecToPixels(arcmin * 60) });
      }
    }
    const extents = geo.length ? regionExtents(img, bg, palette, geo, halos, C) : [];

    for (const [ri, region] of inImage.entries()) {
      const c = geo[ri].c;
      const ext = extents[ri];
      const sizeKnown = Number.isFinite(region.sizeArcmin) && region.sizeArcmin > 0;
      const radiusArcmin = sizeKnown ? region.sizeArcmin / 2 : THRESHOLDS.defaultRadiusArcmin;
      const rCat = wcs.arcsecToPixels(radiusArcmin * 60);
      // Raggio equivalente dell'area trovata nella foto (per frecce, note, riferimenti).
      const r = ext && ext.area ? Math.max(4, Math.sqrt(ext.areaPx / Math.PI)) : rCat;
      const sources = new Set(region.catalog && region.catalog !== 'SIMBAD' && !Number.isInteger(region.oid) ? [] : ['SIMBAD (CDS)']);
      const diagnostics = [];
      if (!sizeKnown) diagnostics.push('Dimensione non indicata dal catalogo: usato un raggio di ' + THRESHOLDS.defaultRadiusArcmin + '′.');
      region.candidate = /\?/.test(region.otype || '');

      // R9 sulla regione: gas trovato nella foto, con un'area minima.
      const visible = !!(ext && ext.area >= 9 && r >= THRESHOLDS.minVisiblePx);
      const layers = { nome: [], stelle: [], ionizzata: [], strati: [], riflessa: [], forma: [], polvere: [], scala: [] };

      if (!visible) {
        results.push({
          region, visible: false, layers,
          report: [{ key: 'visibilita', title: 'Visibilità',
            text: `${region.name} è in questo campo, ma con questa foto non si vede: ` +
              (rCat < THRESHOLDS.minVisiblePx ? 'è troppo piccola per la risoluzione della foto.' : 'il suo segnale è troppo debole rispetto al fondo cielo.') }],
          sources: Array.from(sources), diagnostics
        });
        continue;
      }

      // Nome e contorno: linea tratteggiata attorno al gas trovato nella foto.
      layers.nome.push({ type: 'outline', paths: ext.loops.map((l) => l.flat()) });
      // Etichetta accanto al punto del contorno più in alto a destra.
      let tip = { x: c.x + r * 0.72, y: c.y - r * 0.72 };
      let bestTip = -Infinity;
      for (const l of ext.loops) for (const [x, y] of l) if (x - y > bestTip) { bestTip = x - y; tip = { x, y }; }
      const kind = region.candidate ? 'Probabile regione HII' : 'Regione HII';
      layers.nome.push({ type: 'label', x: tip.x + 10, y: tip.y, title: region.name,
        subtitle: region.commonName ? `${region.commonName} · ${kind}` : kind });

      // R1 – R2: stelle motore
      const nebulaDist = chooseNebulaDistance((input.distancesByRegion || {})[region.name]);
      // Distanza pubblicata (main/nebula-distances.js), se i cataloghi non ne hanno una: serve per i
      // numeri, la scala e, con il margine di distanceStatus, per il confronto con le stelle.
      const pub = !nebulaDist && region.published;
      const shownDist = nebulaDist || (pub ? { pc: pub.pc, errPc: pub.minus && pub.plus ? (pub.minus + pub.plus) / 2 : null, bibcode: null, method: pub.how, published: true } : null);
      if (region.nature) sources.add(region.nature.ref);
      if (pub) sources.add(`Distanza della nebulosa: ${pub.how}`);
      if (!shownDist && region.disputed) sources.add(`Distanza della nebulosa: ${region.disputed.how}`);
      if (nebulaDist && (nebulaDist.bibcode || nebulaDist.method)) sources.add(`Distanza della nebulosa: ${nebulaDist.bibcode || nebulaDist.method}`);
      if (!shownDist) diagnostics.push('Distanza della nebulosa non disponibile: compatibilità delle stelle non verificabile.');

      const stars = ((input.starsByRegion || {})[region.name] || [])
        .filter((s) => spectralRank(s.spType) !== null && Number.isFinite(s.raDeg) && Number.isFinite(s.decDeg))
        .map((s) => {
          const p = wcs.skyToPixel(s.raDeg, s.decDeg);
          const inside = !!p && ext.inside(p.x, p.y);
          // La distanza della nebulosa viene da questa stella: confrontarle non direbbe niente.
          const givesDistance = !!(pub && pub.stars && pub.stars.includes(s.name));
          return { ...s, name: starLabel(s.name), px: p, inside, givesDistance, status: distanceStatus(s, shownDist), rank: spectralRank(s.spType) };
        })
        .filter((s) => s.inside)
        .sort((a, b) => a.rank - b.rank)
        // La stessa stella visibile può avere più righe nel catalogo (componenti A e B
        // di un sistema, o la stessa stella due volte): una sola, la più calda. Con lo stesso
        // nome vale fino a 1′: i cataloghi vecchi hanno posizioni imprecise (es. HD 37744).
        .filter((s, i, arr) => !arr.slice(0, i).some((o) => Math.hypot(o.px.x - s.px.x, o.px.y - s.px.y) * pxArcsec <= THRESHOLDS.sameStarArcsec ||
          (o.name === s.name && Math.hypot(o.px.x - s.px.x, o.px.y - s.px.y) * pxArcsec <= 60)));
      if (stars.some((s) => s.gaiaDistance)) sources.add('Gaia DR3 – distanze di Bailer-Jones et al. 2021');
      if (stars.some((s) => !s.gaiaDistance && s.plx)) sources.add('Parallassi delle stelle: Gaia DR3 e Hipparcos (catalogo interno)');
      if (stars.some((s) => s.source === 'SIMBAD')) sources.add('SIMBAD (CDS)');
      if (stars.some((s) => s.source === 'Reed')) sources.add('Tipi spettrali: Reed 2003, 2005 (catalogo interno)');
      if (region.catalog && region.catalog !== 'SIMBAD') sources.add(`Regione: catalogo ${region.catalog === 'WISE' ? 'WISE v3.0 (Anderson et al. 2014)' : region.catalog === 'RCW' ? 'RCW (Rodgers et al. 1960)' : region.catalog === 'OpenNGC' ? 'OpenNGC (M. Verga, CC-BY-SA 4.0)' : 'Sharpless (1959)'}`);

      // Stella ionizzante: dalla letteratura quando c'è (la più calda vicina non è
      // sempre quella che accende la nebulosa: es. Alnitak e la Fiamma).
      const ion = region.literature && region.literature.ionizingStar;
      let litStar = null;
      if (ion) {
        sources.add(`Stella ionizzante: ${ion.source}`);
        const p = ion.visible && Number.isFinite(ion.raDeg) ? wcs.skyToPixel(ion.raDeg, ion.decDeg) : null;
        if (p && wcs.contains(ion.raDeg, ion.decDeg, 0)) {
          litStar = { name: ion.name + (ion.catalogName && ion.catalogName !== ion.name ? ` (${ion.catalogName})` : ''), spType: ion.spType,
            raDeg: ion.raDeg, decDeg: ion.decDeg, px: p, status: 'literature', rank: spectralRank(ion.spType) || 0 };
        }
      }
      const usable = stars.filter((s) => !(litStar && Math.hypot(s.px.x - litStar.px.x, s.px.y - litStar.px.y) * pxArcsec <= THRESHOLDS.sameStarArcsec));
      // La più calda; una un po' meno calda ma con la distanza compatibile la supera.
      const near = usable.filter((s) => s.status !== 'different');
      const sure = near.find((s) => s.status === 'confirmed');
      const main = ion ? litStar : ((sure && sure.rank <= near[0].rank + THRESHOLDS.sureRank ? sure : near[0]) || usable[0] || null);
      if (litStar) { usable.unshift(litStar); near.unshift(litStar); }
      const excluded = stars.filter((s) => s.status === 'different' && s !== main);

      // Nome sempre visibile solo per la principale e le più calde (al massimo 5):
      // le altre hanno un cerchio e il nome compare ingrandendo la foto.
      const labeled = new Set([main, ...near.filter((x) => x !== main), ...usable.filter((x) => x !== main && !near.includes(x))].filter(Boolean).slice(0, THRESHOLDS.labeledStars));
      for (const s of usable) {
        const isMain = s === main;
        const show = labeled.has(s);
        layers.stelle.push({ type: 'circle', x: s.px.x, y: s.px.y, r: isMain ? 14 : (show ? 9 : 6), main: isMain,
          status: s.status });
        layers.stelle.push({ type: 'label', x: s.px.x + 18, y: s.px.y - 18, title: `${s.name} · ${s.spType}`,
          subtitle: s.status === 'literature' ? 'stella ionizzante (letteratura)' : s.givesDistance ? 'dà la distanza della nebulosa'
            : { confirmed: 'distanza compatibile', different: 'distanza diversa', uncertain: 'distanza incerta' }[s.status] || 'distanza non verificata',
          zoomOnly: !show });
      }
      const hidden = usable.length - labeled.size;
      const peers = ion ? [] : peersOf(main, usable.filter((s) => s === main || s.status !== 'different'));
      if (peers.length > 1) sources.add(`Temperature indicative dal tipo: ${main.rank < 10 ? 'Martins et al. 2005, A&A 436, 1049' : 'Pecaut & Mamajek 2013, ApJS 208, 9'}`);
      const others = usable.length - (main ? Math.max(1, peers.length) : 0);

      // Centro di analisi: stella principale, altrimenti centro della nebulosa.
      // Saturazione misurata al centro della nebulosa (o sulla stella principale se è dentro):
      // una stella ionizzante fuori dal cerchio, come σ Ori per IC 434, non conta.
      const anchorIn = main && ext.inside(main.px.x, main.px.y);
      const ax = anchorIn ? main.px.x : ext.centroid.x;
      const ay = anchorIn ? main.px.y : ext.centroid.y;

      // R3 – R4: maschere di emissione e saturazione
      const saturated = ext.satFraction(ax, ay, Math.max(4, r * 0.15)) > THRESHOLDS.saturatedFraction;
      if (ext.ha) layers.ionizzata.push({ type: 'mask', ...ext.ha, indicative: !img.linear });
      if (ext.oiii) layers.strati.push({ type: 'mask', ...ext.oiii, indicative: !img.linear });
      // La luce riflessa e la polvere hanno ora un modello proprio (src/models/dust.js),
      // con contorni e nomi: qui non si disegnano più, per non sovrapporre due maschere.
      const reflCells = ext.refl ? ext.refl.cells : 0;
      const haCells = ext.ha ? ext.ha.cells : 0;
      const reflFraction = reflCells + ext.area ? reflCells / (reflCells + ext.area) : 0;
      const haFraction = reflCells + ext.area ? haCells / (reflCells + ext.area) : 0;
      if (saturated) {
        layers.ionizzata.push({ type: 'note', x: ax, y: ay, r: Math.max(4, r * 0.15),
          text: 'Centro saturo: colori non separabili' });
      }

      // R5 – R6: forma e flusso, solo dalla letteratura. Dalla foto non si deducono:
      // in proiezione e su immagini elaborate la stima non è affidabile.
      let shape = null;
      const lit = region.literature || null;
      if (lit && lit.text && lit.source) sources.add(`Geometria: ${lit.source}`);
      if (lit && Number.isFinite(lit.flowPaDeg)) {
        const raC = main ? main.raDeg : region.raDeg;
        const decC = main ? main.decDeg : region.decDeg;
        const dir = skyDirection(wcs, raC, decC, lit.flowPaDeg);
        if (dir) {
          shape = lit.cavity ? 'cavity' : 'blister';
          // La cavità si apre lontano dalle stelle: le frecce partono più in là, così non si
          // confondono con quelle tra le stelle e le nubi scure.
          const from = lit.cavity ? r * 0.6 : 0; const len = lit.cavity ? r * 1.05 : r * 0.6;
          for (const off of [-0.35, 0, 0.35]) {
            const a = dir + off;
            layers.forma.push({ type: 'arrow', x1: ax + Math.cos(a) * from, y1: ay + Math.sin(a) * from, x2: ax + Math.cos(a) * len, y2: ay + Math.sin(a) * len });
          }
          // Etichetta di lato rispetto alla freccia centrale, per non sovrapporla.
          if (lit.cavity) {
            layers.forma.push({ type: 'label', x: ax + Math.cos(dir) * r * 1.2, y: ay + Math.sin(dir) * r * 1.2, both: true, title: 'La cavità si apre di qua', subtitle: `verso ${lit.flowDirection} (letteratura)` });
          } else {
            layers.forma.push({ type: 'label', x: ax + Math.cos(dir) * len * 0.75 - Math.sin(dir) * r * 0.1,
              y: ay + Math.sin(dir) * len * 0.75 + Math.cos(dir) * r * 0.1,
              title: `Flusso del gas verso ${lit.flowDirection || 'l\'esterno'}`,
              subtitle: lit.towardObserver ? 'e soprattutto verso di noi (letteratura)' : 'dalla letteratura' });
          }
          if (!lit.cavity) sources.add('Tenorio-Tagle 1979, modello champagne flow');
        }
      }


      // R8: scala e distanza
      let size = null;
      if (shownDist) {
        const bar = scaleBar(wcs);
        const barLy = shownDist.pc * (bar.arcmin / 60) * (Math.PI / 180) * PC_TO_LY;
        layers.scala.push({ type: 'scalebar', lengthPx: bar.lengthPx, rank: r,
          label: `${bar.arcmin}′ ≈ ${fmt(barLy, 2)} a.l.`,
          subtitle: `Distanza ${fmt(shownDist.pc * PC_TO_LY)} anni luce` });
        if (sizeKnown) {
          size = { diameterLy: shownDist.pc * (region.sizeArcmin / 60) * (Math.PI / 180) * PC_TO_LY };
        }
      }

      const report = buildReport({
        partial: !wcs.contains(region.raDeg, region.decDeg, 0),
        region, main, excluded, saturated, palette, C, nebulaDist: shownDist, shape, literature: lit,
        linear: img.linear, size, others, hidden, peers, reflFraction, haFraction,
        oiiiFound: !!ext.oiii, strata: strataOf(ext, ax, ay)
      });

      // Riferimenti cliccabili nel testo: nome → punto della foto.
      const refs = [{ text: region.name, x: ext.centroid.x, y: ext.centroid.y, r }];
      for (const s of labeled) refs.push({ text: s.name, x: s.px.x, y: s.px.y, r: 40 });

      results.push({ region, visible: true, layers, report, refs, sources: Array.from(sources), diagnostics,
        shape, mainStar: main ? { name: main.name, spType: main.spType, status: main.status } : null,
        mainStars: peers.length > 1 ? peers.map((s) => ({ name: s.name, spType: s.spType, status: s.status })) : null });
    }
    // Una sola stella può accendere due nebulose della foto (Nord America e Pellicano):
    // la seconda non la disegna di nuovo, se è scelta anche la prima.
    const drawn = new Map();
    for (const q of results) {
      if (!q.visible || !q.mainStar || q.mainStar.status !== 'literature') continue;
      const host = drawn.get(q.mainStar.name);
      if (!host) { drawn.set(q.mainStar.name, q.region.name); continue; }
      for (const el of q.layers.stelle) {
        if (el.status === 'literature' || (el.type === 'label' && el.title.startsWith(`${q.mainStar.name} ·`))) el.unless = host;
      }
    }
    return results;
  }

  /**
   * Direzione sulla foto (angolo in radianti, coordinate pixel) corrispondente a un
   * angolo di posizione sul cielo (gradi, dal nord verso est) a partire da (ra, dec).
   * Usa la soluzione astrometrica: vale per qualunque rotazione o ribaltamento.
   */
  function skyDirection(wcs, raDeg, decDeg, paDeg) {
    const d = 0.05;
    const pa = (paDeg * Math.PI) / 180;
    const dec2 = decDeg + d * Math.cos(pa);
    const ra2 = raDeg + (d * Math.sin(pa)) / Math.max(1e-6, Math.cos((decDeg * Math.PI) / 180));
    const p1 = wcs.skyToPixel(raDeg, decDeg);
    const p2 = wcs.skyToPixel(ra2, dec2);
    if (!p1 || !p2) return null;
    return Math.atan2(p2.y - p1.y, p2.x - p1.x);
  }

  return {
    THRESHOLDS,
    PALETTES,
    spectralRank,
    toParsec,
    chooseNebulaDistance,
    starDistance,
    distanceStatus,
    scaleBar,
    searchRadiusArcmin,
    buildReport,
    analyze,
    skyDirection,
    // Strumenti di griglia e contorni, usati anche dal modello delle nebulose a
    // riflessione e oscure (src/models/dust.js).
    helpers: { fieldGrids, boxBlur, morph, keepComponents, contours, simplifyClosed, polygonArea, percentile }
  };
});
