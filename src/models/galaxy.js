/**
 * a.l. arcana lucis – src/models/galaxy.js
 *
 * Modello "Galassia". Per ogni galassia NGC/IC nella foto (OpenNGC), e per quelle
 * senza sigla NGC/IC (PGC 2003 e UZC) che nella foto si vedono davvero:
 *  - contorno: l'ellisse del catalogo (assi e angolo di posizione di OpenNGC);
 *  - tipo morfologico di Hubble spiegato in parole semplici;
 *  - distanza: misurata senza il redshift (Cefeidi, TRGB… dal catalogo delle galassie
 *    vicine UNGC, Karachentsev et al. 2013) oppure dalla velocità con la legge di
 *    Hubble, solo dove la velocità è abbastanza alta da rendere trascurabili i moti locali;
 *  - diametro reale dalla distanza e dalla dimensione in cielo;
 *  - inclinazione dal rapporto tra gli assi (Hubble 1926, spessore intrinseco 0,2);
 *  - colori misurati sulla foto: nucleo e disco, a cielo sottratto;
 *  - nodi rosa di gas ionizzato (regioni HII della galassia), confrontati con quelli
 *    elencati in OpenNGC;
 *  - le altre galassie nel campo: compagne (velocità simile) o sullo sfondo.
 *
 * Funziona nel browser (window.ALGalaxy) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./hii.js'));
  } else {
    root.ALGalaxy = factory(root.ALHII);
  }
})(typeof self !== 'undefined' ? self : this, function (HII) {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const { fieldGrids, boxBlur, morph, percentile } = HII.helpers;

  const THRESHOLDS = {
    measurePixels: 80,        // colori e nodi solo per galassie di almeno 80 pixel
    q0: 0.2,                  // spessore intrinseco del disco (Hubble 1926)
    hubbleMinVel: 1500,       // sopra 1500 km/s la legge di Hubble è affidabile (±20% circa)
    hubbleRoughVel: 400,      // tra 400 e 1500 km/s: stima molto incerta
    peculiarKms: 300,         // moti locali tipici
    H0: 70,                   // km/s/Mpc
    knotRedOverGreen: 1.25,   // nodo rosa: rosso oltre 1,25 volte il verde...
    knotBlueOverGreen: 0.95,  // ...e blu almeno quanto il verde (Hα + Hβ)
    knotSigma: 3,             // nodo: 3 σ (rumore locale del disco) sopra la luce attorno
    knotOnDiskSigma: 3,       // ...e su un disco visibile (non nel cielo buio):
    knotOnDiskFrac: 0.08,     //    luce del disco oltre l'8% del picco della galassia
    knotMinExcess: 0.012,     // rosso sopra il verde di almeno 0,012 (scala 0–1)...
    knotColorSigma: 3,        // ...e oltre 3 volte il rumore di colore locale
    knotScales: [5, 15],      // raggi del fondo locale (pixel a mezza risoluzione)
    // Secondo criterio, "magenta": nelle foto a colori le regioni HII sono rosa-magenta
    // (Hα nel rosso, Hβ e [OIII] nel blu). Nei bracci molto strutturati (M51) un nodo è
    // appena più luminoso del braccio attorno: conta soprattutto il colore.
    knotMagSigma: 3,          // indice (R+B)/2 − G: 3 volte il rumore di colore locale...
    knotMagMinExcess: 0.008,  // ...almeno 0,008 (scala 0–1)...
    knotMagSkySigma: 8,       // ...e 8 volte il rumore di colore del cielo della foto
    knotMagLumSigma: 1,       // basta 1 σ di luce sopra i dintorni (non 3)
    knotMagBlueOverGreen: 0.8,
    knotDiskBlueRel: 1.0,     // solo dove il disco è almeno blu quanto la sua mediana (B/R):
                              // niente nodi nel disco interno giallo (M81) né sugli involucri
    knotColorWide: 25,        // raggio della scala ampia per il colore del disco (mezza risoluzione)
    knotSearchRho: 1.3,       // i nodi si cercano fino a 1,3 volte l'ellisse di catalogo (D25):
                              // i bracci esterni con regioni HII vanno spesso oltre (M81)
    diskSigma: 5,             // disco visibile: oltre 5 σ sopra il cielo...
    diskFrac: 0.02,           // ...e oltre il 2% del picco della galassia
    centralMinColor: 0.05,    // zona centrale solo se il disco è più azzurro del centro
    centralColorFrac: 0.2,    // colore: entro il 20% della distanza dal centro verso il disco
    centralBrightFrac: 0.45,  // luce: oltre il 45% del picco
    knotMatchArcsec: 20,
    groupKms: 400,
    // Galassie senza sigla NGC/IC: si mostrano solo se si vedono nella foto.
    visMinMajorPx: 10,        // sotto 10 pixel non si distinguono da una stella
    visMinMinorPx: 5,         // asse minore minimo usato nella misura
    visSigma: 3,              // pixel acceso: 3 σ sopra il cielo attorno...
    visMinStep: 0.02,         // ...e almeno il 2% della scala (JPG/PNG con rumore azzerato)
    visCore: 0.25,            // zona centrale, in frazione dell'ellisse
    visRing: 0.55,            // corona interna: da visCore a visRing...
    visMinRing: 0.5,          // ...accesa per almeno metà: l'oggetto dev'essere esteso
    visShift: 0.15,           // errore di posizione tollerato (frazione dell'asse maggiore)
    visNominalArcmin: 0.5,    // dimensione usata nella misura se il catalogo non la dà
    visThinRatio: 0.3,        // ...provata anche sottile (di taglio), ruotata in...
    visThinAngles: 8,         // ...8 direzioni
    visMax: 30,               // al massimo 30 galassie in più per foto, le più grandi
    dotSnr: 8,                // puntino: luce 8 σ sopra il cielo attorno...
    dotStep: 0.03,            // ...e almeno il 3% della scala (JPG/PNG)
    dotTolArcsec: 5,          // errore di posizione tollerato (almeno 2 pixel, al massimo 4)
    dotSamples: 2000,         // punti di prova: quanti hanno luce per caso in questa foto
    dotMaxChance: 0.25,       // oltre, le stelle sono troppo fitte per dire qualcosa
    dotMaxPx: 40              // galassie più grandi di così non sono mai "puntini"
  };

  const LY_PER_PC = 3.2616;
  const fmt0 = (x) => Math.round(x).toLocaleString('it-IT', { useGrouping: 'always' });
  const fmt1 = (x) => (Math.round(x * 10) / 10).toLocaleString('it-IT');
  const fmt2 = (x) => (Math.round(x * 100) / 100).toLocaleString('it-IT');
  // Due cifre significative: 211 → 210, 168.421 → 170.000
  const round2 = (x) => { if (!(x > 0)) return x; const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };

  /** Anni luce in forma leggibile: "21 milioni di anni luce", "145.000 anni luce". */
  function lyText(pc) {
    const ly = pc * LY_PER_PC;
    if (ly >= 1e9) return `${fmt1(ly / 1e9)} miliardi di anni luce`;
    if (ly >= 1e6) return `${ly < 1e7 ? fmt1(ly / 1e6) : fmt0(ly / 1e6)} milioni di anni luce`;
    return `${fmt0(round2(ly))} anni luce`;
  }

  /** Distanze ricavate dalla velocità (±20%): due cifre, le altre non hanno senso. */
  const lyRound = (pc) => lyText(round2(pc * LY_PER_PC) / LY_PER_PC);

  /** Tipo di Hubble in italiano: [titolo breve, spiegazione]. */
  function hubbleText(h) {
    const t = String(h || '').trim();
    if (!t) return ['Galassia', 'Il catalogo non ne indica il tipo morfologico.'];
    if (/^E/.test(t)) {
      const n = parseInt(t.slice(1), 10);
      return ['Galassia ellittica', `Una galassia ellittica${Number.isFinite(n) ? ` (E${n}: ${n === 0 ? 'quasi rotonda' : 'schiacciata, ' + n + '0% più corta in una direzione'})` : ''}: un grande insieme di stelle, di solito vecchie, con poco gas e poche stelle in formazione, senza bracci.`];
    }
    if (/^S0/.test(t) || /^SA?B?0/.test(t)) return ['Galassia lenticolare', 'Una galassia lenticolare (S0): ha un disco come le spirali, ma senza bracci; di solito ha poco gas e stelle soprattutto vecchie.'];
    if (/^I|^Irr|^Sm|^Im/.test(t)) return ['Galassia irregolare', `Una galassia irregolare (${t}): senza una forma definita, spesso piccola e ricca di gas, con stelle giovani sparse.`];
    const m = /^S(AB|A|B)?([abcd]{1,2})?/.exec(t);
    if (m) {
      const bar = m[1] === 'B' ? 'barrata' : m[1] === 'AB' ? 'con una barra debole' : null;
      const arms = { a: 'bracci stretti e avvolti, rigonfiamento centrale grande', ab: 'bracci abbastanza avvolti, rigonfiamento centrale grande', b: 'bracci di apertura media, rigonfiamento centrale medio', bc: 'bracci di apertura media, rigonfiamento centrale piccolo', c: 'bracci ampi e aperti, rigonfiamento centrale piccolo', cd: 'bracci molto aperti e frammentati, rigonfiamento quasi assente', d: 'bracci molto aperti e frammentati, rigonfiamento quasi assente' }[m[2]] || null;
      const title = `Galassia a spirale${bar === 'barrata' ? ' barrata' : ''}`;
      let txt = `Una galassia a spirale${bar ? ' ' + bar : ''} di tipo ${t}: un disco di stelle, gas e polvere con bracci a spirale attorno a un rigonfiamento centrale di stelle vecchie.`;
      if (arms) txt += ` La lettera finale indica ${arms}.`;
      if (bar === 'barrata') txt += ' Al centro una barra di stelle collega il nucleo ai bracci.';
      if (/\?/.test(t)) txt += ' Il punto interrogativo del catalogo indica che la classificazione è incerta.';
      return [title, txt];
    }
    return ['Galassia', `Una galassia di tipo ${t}.`];
  }

  /** Distanza in megaparsec con metodo e affidabilità. */
  function distanceOf(g) {
    if (g.distance && Number.isFinite(g.distance.mpc)) {
      return { mpc: g.distance.mpc, measured: true, cluster: !!g.distance.cluster, method: g.distance.methodIt, source: g.distance.source, incl: g.distance.incl, diamKpc: g.distance.diamKpc };
    }
    const v = g.velKms;
    if (Number.isFinite(v) && v >= THRESHOLDS.hubbleMinVel) return { mpc: v / THRESHOLDS.H0, measured: false, hubble: true, v };
    if (Number.isFinite(v) && v >= THRESHOLDS.hubbleRoughVel) {
      return { mpc: v / THRESHOLDS.H0, measured: false, hubble: true, rough: true, v,
        lo: Math.max(0.5, (v - THRESHOLDS.peculiarKms) / THRESHOLDS.H0), hi: (v + THRESHOLDS.peculiarKms) / THRESHOLDS.H0 };
    }
    return null;
  }

  /** Inclinazione (gradi) dal rapporto tra gli assi: cos²i = (q² − q0²)/(1 − q0²). */
  function inclination(q) {
    if (!(q > 0 && q <= 1)) return null;
    const q0 = THRESHOLDS.q0;
    const c2 = Math.max(0, Math.min(1, (q * q - q0 * q0) / (1 - q0 * q0)));
    return Math.acos(Math.sqrt(c2)) * 180 / Math.PI;
  }

  /** Punti dell'ellisse di catalogo in pixel (tiene conto di rotazione e specchiatura della foto). */
  function ellipsePixels(g, wcs, scale = 1, n = 72) {
    const a = (g.majorArcmin / 2) * scale; const b = ((g.minorArcmin || g.majorArcmin) / 2) * scale;
    const pa = (g.paDeg || 0) * Math.PI / 180; const cd = Math.cos(g.decDeg * Math.PI / 180);
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n;
      const u = a * Math.cos(t); const v = b * Math.sin(t);
      const north = u * Math.cos(pa) - v * Math.sin(pa); const east = u * Math.sin(pa) + v * Math.cos(pa);
      const p = wcs.skyToPixel(g.raDeg + east / 60 / cd, g.decDeg + north / 60);
      if (p) pts.push([p.x, p.y]);
    }
    return pts;
  }

  /** Raggio normalizzato nell'ellisse (0 centro, 1 bordo) per un punto in pixel. */
  function makeRho(g, wcs) {
    const c = wcs.skyToPixel(g.raDeg, g.decDeg);
    const pts = ellipsePixels(g, wcs, 1, 4); // estremi degli assi: 0 e 2 maggiore, 1 e 3 minore
    const ax = [(pts[0][0] - c.x), (pts[0][1] - c.y)]; const bx = [(pts[1][0] - c.x), (pts[1][1] - c.y)];
    const la = Math.hypot(ax[0], ax[1]) || 1; const lb = Math.hypot(bx[0], bx[1]) || 1;
    const ua = [ax[0] / la, ax[1] / la]; const ub = [bx[0] / lb, bx[1] / lb];
    return { c, la, lb, rho: (x, y) => {
      const dx = x - c.x; const dy = y - c.y;
      const u = (dx * ua[0] + dy * ua[1]) / la; const v = (dx * ub[0] + dy * ub[1]) / lb;
      return Math.sqrt(u * u + v * v);
    } };
  }

  /**
   * Una galassia di catalogo si vede nella foto? Posizione e forma vengono dal catalogo;
   * la foto decide solo se mostrarla: luce dentro l'ellisse confrontata con il cielo
   * attorno, su un oggetto esteso (una stella debole accende solo il centro).
   * Limite: sulle ellissi piccole (meno di circa 20 pixel) una stella brillante che cade
   * proprio lì non si distingue dalla galassia.
   */
  function isVisible(g, input) {
    if (g.majorArcmin > 0) return shapeOf(g, input) === true;
    if (shapeOf(g, input) === true) return true;
    // Senza dimensioni nel catalogo può essere vista di taglio: si prova anche una forma sottile.
    const T = THRESHOLDS; const n = T.visThinAngles;
    for (let k = 0; k < n; k++) {
      if (shapeOf({ ...g, majorArcmin: T.visNominalArcmin, minorArcmin: T.visNominalArcmin * T.visThinRatio, paDeg: 180 * k / n }, input) === true) return true;
    }
    return false;
  }

  /** Come isVisible, ma null quando non c'è abbastanza cielo attorno per dirlo. */
  function shapeOf(g, input) {
    const { img, wcs } = input;
    const T = THRESHOLDS;
    const pxPerArcmin = wcs.arcsecToPixels(60);
    const major = g.majorArcmin > 0 ? g.majorArcmin : T.visNominalArcmin;
    if (major * pxPerArcmin < T.visMinMajorPx) return false;
    const minor = Math.min(major, Math.max(g.minorArcmin || major, T.visMinMinorPx / pxPerArcmin));
    const geo = makeRho({ ...g, majorArcmin: major, minorArcmin: minor }, wcs);
    const W = img.width; const H = img.height; const ch = img.channels; const a = geo.la;
    const st = Math.max(1, Math.floor(a / 40)); // galassie grandi: si campiona
    const each = (cx, cy, R, fn) => {
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, cy + R); y += st) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, cx + R); x += st) {
          let v = 0; for (let i = 0; i < ch.length; i++) v += ch[i][y * W + x];
          fn(v / ch.length, x, y);
        }
      }
    };
    // Cielo locale: corona circolare da 1,5 a 3 volte il semiasse maggiore.
    const skyPix = [];
    each(geo.c.x, geo.c.y, 3 * a, (v, x, y) => {
      const r = Math.hypot(x + 0.5 - geo.c.x, y + 0.5 - geo.c.y) / a;
      if (r > 1.5 && r <= 3) skyPix.push(v);
    });
    if (skyPix.length < 30) return null;
    const bg = percentile(Float32Array.from(skyPix), 0.5);
    const sigma = 1.4826 * percentile(Float32Array.from(skyPix, (v) => Math.abs(v - bg)), 0.5);
    // Sui dati lineari (FITS) i valori sono piccolissimi: conta solo il rumore.
    const limit = bg + Math.max(T.visSigma * sigma, img.linear ? 1e-6 : T.visMinStep);
    const step = Math.max(1, a * T.visShift);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const dx = i * step; const dy = j * step;
      let nr = 0; let lr = 0; let nc = 0; let lc = 0;
      each(geo.c.x + dx, geo.c.y + dy, a * T.visRing + 1, (v, x, y) => {
        const q = geo.rho(x + 0.5 - dx, y + 0.5 - dy);
        if (q <= T.visCore) { nc++; if (v > limit) lc++; } else if (q <= T.visRing) { nr++; if (v > limit) lr++; }
      });
      if (nr && lr / nr >= T.visMinRing && (!nc || lc / nc >= 0.5)) return true;
    }
    return false;
  }

  /**
   * C'è luce in questo punto? Il quadratino 3×3 più luminoso vicino alla posizione,
   * confrontato con la corona di cielo tra 8 e 14 pixel. Una stella e una galassia
   * piccola danno la stessa risposta: dice solo se la foto registra qualcosa.
   * @returns {boolean|null} null: troppo vicino al bordo della foto
   */
  function lightAt(img, x, y, tol) {
    const W = img.width; const ch = img.channels; const cx = Math.floor(x); const cy = Math.floor(y);
    if (cx < 14 || cy < 14 || cx >= W - 14 || cy >= img.height - 14) return null;
    const at = (px, py) => { const k = py * W + px; return ch.length > 2 ? 0.2126 * ch[0][k] + 0.7152 * ch[1][k] + 0.0722 * ch[2][k] : ch[0][k]; };
    const ring = [];
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) {
      const r = Math.hypot(i, j); if (r >= 8 && r <= 14) ring.push(at(cx + i, cy + j));
    }
    const bg = percentile(Float32Array.from(ring), 0.5);
    const sigma = Math.max(img.linear ? 1e-7 : 0.004, 1.4826 * percentile(Float32Array.from(ring, (v) => Math.abs(v - bg)), 0.5));
    let best = -Infinity;
    for (let j = -tol; j <= tol; j++) for (let i = -tol; i <= tol; i++) {
      let s = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += at(cx + i + a, cy + j + b);
      if (s / 9 > best) best = s / 9;
    }
    return best - bg > THRESHOLDS.dotSnr * sigma && (img.linear || best - bg > THRESHOLDS.dotStep);
  }

  /** Quanti punti presi a caso nella foto hanno luce: con che frequenza un puntino è un caso. */
  function chanceOf(img, tol) {
    let n = 0; let lit = 0;
    for (let k = 1; k <= THRESHOLDS.dotSamples; k++) {
      // Punti ben distribuiti e sempre gli stessi: a parità di foto il risultato non cambia.
      const v = lightAt(img, 14 + ((k * 0.7548776662) % 1) * (img.width - 28), 14 + ((k * 0.5698402910) % 1) * (img.height - 28), tol);
      if (v !== null) { n++; if (v) lit++; }
    }
    return n ? lit / n : 0;
  }

  /**
   * Il catalogo propone, la foto conferma: ogni galassia riceve in "seen" che cosa si vede.
   * 'forma' si riconosce; 'puntino' c'è luce ma occupa pochi pixel, come una stella;
   * 'no' non c'è luce; 'bordo' troppo vicina al bordo; 'fitto' stelle troppo fitte per dirlo.
   * @returns {Map} galassia → { seen, chance }
   */
  function seenIn(all, input) {
    const { img, wcs } = input; const T = THRESHOLDS;
    const tol = Math.min(4, Math.max(2, Math.round(wcs.arcsecToPixels(T.dotTolArcsec))));
    let chance = null; const out = new Map();
    for (const g of all) {
      const shape = g.extra ? true : shapeOf(g, input); // le "extra" sono già passate da isVisible
      const big = (g.majorArcmin || 0) * wcs.arcsecToPixels(60) >= T.dotMaxPx;
      let seen = 'forma';
      // Una galassia grande senza cielo attorno (riempie la foto) non si può smentire.
      if (!shape && !(big && shape === null)) {
        const p = wcs.skyToPixel(g.raDeg, g.decDeg); const light = lightAt(img, p.x, p.y, tol);
        if (chance === null) chance = chanceOf(img, tol);
        seen = light === null ? 'bordo' : light && big ? 'forma' : chance > T.dotMaxChance ? 'fitto' : light ? 'puntino' : 'no';
      }
      out.set(g, { seen });
    }
    for (const v of out.values()) v.chance = chance;
    return out;
  }

  /** Per il report della singola galassia: che cosa si vede in quel punto. */
  function seenText(seen, majPx) {
    const px = Math.max(1, Math.round(majPx));
    if (seen === 'puntino') return `In questo punto la foto registra luce, ma la galassia ${majPx ? `occupa solo ${px === 1 ? 'un pixel' : `circa ${px} pixel`}` : 'è molto piccola'}: a occhio si confonde con una stella. La posizione viene dal catalogo; dalla sola foto non si può escludere che lì ci sia invece una stella.`;
    if (seen === 'no') return 'Nella foto non si vede: in questo punto non c\'è più luce che nel cielo attorno. La posizione viene dal catalogo.';
    if (seen === 'bordo') return 'È troppo vicina al bordo della foto per verificare se si vede. La posizione viene dal catalogo.';
    if (seen === 'fitto') return 'Qui le stelle sono così fitte che non si può dire se la galassia si vede. La posizione viene dal catalogo.';
    return '';
  }

  function skyRGB(G) {
    // Solo le celle dentro la foto vera (G.stat): le bande uniformi ai bordi non sono cielo.
    const S = G.stat || G;
    const lvl = (arr) => percentile(arr, 0.25);
    const level = lvl(S.L); const med = percentile(S.L, 0.5);
    const dev = [];
    for (let k = 0; k < S.L.length; k++) if (S.L[k] <= med) dev.push(Math.abs(S.L[k] - level));
    return { R: lvl(S.R), G: lvl(S.G), B: lvl(S.B), L: level, sigma: Math.max(1e-4, 1.4826 * percentile(dev, 0.5)) };
  }

  /** Colori (cielo sottratto) di nucleo e disco e nodi rosa di gas ionizzato. */
  function measure(g, input, G, sky, geo) {
    const { cell, cols, rows } = G;
    const N = cols * rows;
    const rhoC = new Float32Array(N);
    for (let k = 0; k < N; k++) rhoC[k] = geo.rho((k % cols + 0.5) * cell, (Math.floor(k / cols) + 0.5) * cell);
    const coreR = Math.max(0.05, (2.5 * cell) / geo.la);
    const acc = (cond) => {
      let r = 0; let gg = 0; let b = 0; let n = 0; let sat = 0;
      for (let k = 0; k < N; k++) {
        if (!cond(k)) continue;
        if (Math.min(G.R[k], G.G[k], G.B[k]) > 0.95) sat++;
        r += G.R[k] - sky.R; gg += G.G[k] - sky.G; b += G.B[k] - sky.B; n++;
      }
      return n ? { r: r / n, g: gg / n, b: b / n, n, sat: sat / n } : null;
    };
    const core = acc((k) => rhoC[k] <= coreR);
    const disk = acc((k) => rhoC[k] >= 0.25 && rhoC[k] <= 0.7 && G.L[k] > sky.L + 5 * sky.sigma);
    // Nodi rosa, a mezza risoluzione (i nodi sono piccoli): sopra la luce del disco
    // attorno (sfumata), su un disco visibile, con il colore del gas ionizzato a cielo
    // sottratto. Si scartano i nuclei bianchi delle stelle.
    const early = /^(E|S0|dE|dS0)/.test(String(g.hubble || ''));
    // Ogni nodo va alla galassia di cui è più "dentro" (ellisse normalizzata più piccola):
    // dove due galassie si sovrappongono (M51 e NGC 5195) non si conta due volte.
    const others = (input.geos || []).filter((o) => o.g !== g);
    const knots = findKnots(input.img, sky, geo, { magenta: !early })
      .filter((kn) => others.every((o) => o.geo.rho(kn.x, kn.y) >= geo.rho(kn.x, kn.y)));
    // Punto del disco più azzurro (per l'indicazione "stelle giovani").
    let blue = null;
    for (let k = 0; k < N; k++) {
      if (rhoC[k] < 0.3 || rhoC[k] > 0.55 || !(G.L[k] > sky.L + 8 * sky.sigma)) continue;
      const r = G.R[k] - sky.R; const b = G.B[k] - sky.B;
      if (r > 0 && (!blue || b / r > blue.br)) blue = { br: b / r, x: (k % cols + 0.5) * cell, y: (Math.floor(k / cols) + 0.5) * cell };
    }
    return { core, disk, knots, blue };
  }

  /**
   * Nodi rosa di gas ionizzato, a mezza risoluzione e su due scale: i nodi piccoli
   * (fondo locale su ~10 pixel) e i grandi complessi come NGC 604 in M33 (fondo su
   * ~30 pixel), che sulla scala piccola sembrerebbero solo "disco".
   * Il colore si giudica sulla luce IN PIÙ rispetto al disco attorno, e sia la soglia
   * di luce sia quella di colore si misurano sul rumore locale: così funziona sia su
   * foto molto saturate (M101) sia su foto dai colori tenui (M33).
   */
  function findKnots(img, sky, geo, opts = {}) {
    const W = img.width; const H = img.height; const st = 2;
    const w = Math.floor(W / st); const h = Math.floor(H / st);
    const N = w * h;
    const [R0, G0, B0] = img.channels;
    const R = new Float32Array(N); const Gc = new Float32Array(N); const B = new Float32Array(N); const L = new Float32Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0; let g = 0; let b = 0;
      for (let dy = 0; dy < st; dy++) for (let dx = 0; dx < st; dx++) { const i = (y * st + dy) * W + x * st + dx; r += R0[i]; g += G0[i]; b += B0[i]; }
      const k = y * w + x; R[k] = r / 4; Gc[k] = g / 4; B[k] = b / 4; L[k] = (R[k] + Gc[k] + B[k]) / 3;
    }
    // Luce del disco su scala ampia: i nodi devono stare sopra un disco ben visibile.
    const wide = boxBlur(L, w, h, 15, 2);
    const wR = boxBlur(R, w, h, THRESHOLDS.knotColorWide, 2); const wB = boxBlur(B, w, h, THRESHOLDS.knotColorWide, 2);
    const inside = new Uint8Array(N);
    let peak = 0;
    for (let k = 0; k < N; k++) {
      const x = (k % w + 0.5) * st; const y = (Math.floor(k / w) + 0.5) * st;
      const r = geo.rho(x, y);
      if (r <= THRESHOLDS.knotSearchRho) inside[k] = 1;
      if (r <= 1 && wide[k] > peak) peak = wide[k];
    }
    const diskMin = sky.L + Math.max(THRESHOLDS.knotOnDiskSigma * sky.sigma, THRESHOLDS.knotOnDiskFrac * (peak - sky.L));
    // Colore tipico del disco su scala ampia: mediana di B/R (cielo sottratto).
    const brs = [];
    for (let k = 0; k < N; k += 7) {
      if (!inside[k] || !(wide[k] > diskMin)) continue;
      const rr = wR[k] - sky.R;
      if (rr > 0) brs.push((wB[k] - sky.B) / rr);
    }
    const brMin = THRESHOLDS.knotDiskBlueRel * (brs.length ? percentile(brs, 0.5) : 0);
    const bits = new Uint8Array(N);
    for (const rad of THRESHOLDS.knotScales) {
      const lL = boxBlur(L, w, h, rad, 2);
      const lR = boxBlur(R, w, h, rad, 2); const lG = boxBlur(Gc, w, h, rad, 2); const lB = boxBlur(B, w, h, rad, 2);
      const devL = new Float32Array(N); const devC = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        devL[k] = Math.abs(L[k] - lL[k]);
        devC[k] = Math.abs((R[k] - lR[k]) - (Gc[k] - lG[k]));
      }
      const nL = boxBlur(devL, w, h, rad * 2 + 2, 2); const nC = boxBlur(devC, w, h, rad * 2 + 2, 2);
      // Rumore dell'indice magenta: locale e nel cielo della foto (fuori dai dischi).
      const devM = new Float32Array(N);
      for (let k = 0; k < N; k++) devM[k] = Math.abs(((R[k] - lR[k]) + (B[k] - lB[k])) / 2 - (Gc[k] - lG[k]));
      const nM = boxBlur(devM, w, h, rad * 2 + 2, 2);
      const skyDev = [];
      for (let k = 0; k < N; k += 5) if (!(wide[k] > diskMin)) skyDev.push(devM[k]);
      const magSkyFloor = THRESHOLDS.knotMagSkySigma * (skyDev.length ? 1.4826 * percentile(skyDev, 0.5) : 0);
      for (let k = 0; k < N; k++) {
        if (!inside[k] || !(wide[k] > diskMin)) continue;
        const eR = R[k] - lR[k]; const eG = Gc[k] - lG[k]; const eB = B[k] - lB[k];
        const sigL = Math.max(sky.sigma, 1.25 * nL[k]);
        const minColor = Math.max(THRESHOLDS.knotMinExcess, THRESHOLDS.knotColorSigma * 1.25 * nC[k]);
        // Criterio 1 (invariato): rosso nettamente sopra il verde e 3 σ di luce.
        if (eR - Math.max(eG, 0) > minColor && eR > THRESHOLDS.knotRedOverGreen * Math.max(eG, 0) &&
          eB >= THRESHOLDS.knotBlueOverGreen * eG && L[k] - lL[k] > THRESHOLDS.knotSigma * sigL) { bits[k] = 1; continue; }
        // Criterio 2, magenta: solo dove il disco è blu almeno quanto la sua mediana,
        // e non nelle ellittiche e lenticolari (lì il gas che forma stelle è raro).
        if (opts.magenta === false || (wB[k] - sky.B) < brMin * (wR[k] - sky.R)) continue;
        const eM = (eR + eB) / 2 - eG;
        if (eM > Math.max(THRESHOLDS.knotMagMinExcess, magSkyFloor, THRESHOLDS.knotMagSigma * 1.25 * nM[k]) &&
          eR > 0 && eB >= THRESHOLDS.knotMagBlueOverGreen * eG && L[k] - lL[k] > THRESHOLDS.knotMagLumSigma * sigL) bits[k] = 1;
      }
    }
    const seen = new Uint8Array(N); const out = [];
    for (let k0 = 0; k0 < N; k0++) {
      if (!bits[k0] || seen[k0]) continue;
      const stack = [k0]; seen[k0] = 1; let n = 0; let sx = 0; let sy = 0; let sw = 0; let white = 0;
      while (stack.length) {
        const k = stack.pop(); n++;
        const x = k % w; const y = Math.floor(k / w);
        if (Math.min(R[k], Gc[k], B[k]) > 0.8) white++;
        const wt = L[k]; sx += (x + 0.5) * st * wt; sy += (y + 0.5) * st * wt; sw += wt;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const kk = yy * w + xx;
          if (bits[kk] && !seen[kk]) { seen[kk] = 1; stack.push(kk); }
        }
      }
      // Almeno 3 pixel; scartati i piccoli con il centro bianco (stelle). Un grande
      // complesso con il cuore bianco e saturo, come NGC 604, resta.
      const starLike = white > 0 && n <= 12;
      if (n >= 3 && !starLike) out.push({ x: sx / sw, y: sy / sw, cells: n, cellPx: st });
    }
    return out;
  }

  /** Ellisse dei momenti di una maschera di celle: centro, semiassi (pixel), angolo (radianti, nella foto). */
  function momentEllipse(bits, G) {
    let n = 0; let sx = 0; let sy = 0;
    for (let k = 0; k < bits.length; k++) if (bits[k]) { n++; sx += (k % G.cols + 0.5) * G.cell; sy += (Math.floor(k / G.cols) + 0.5) * G.cell; }
    if (n < 6) return null;
    const x0 = sx / n; const y0 = sy / n;
    let cxx = 0; let cyy = 0; let cxy = 0;
    for (let k = 0; k < bits.length; k++) {
      if (!bits[k]) continue;
      const dx = (k % G.cols + 0.5) * G.cell - x0; const dy = (Math.floor(k / G.cols) + 0.5) * G.cell - y0;
      cxx += dx * dx; cyy += dy * dy; cxy += dx * dy;
    }
    cxx /= n; cyy /= n; cxy /= n;
    const tr = (cxx + cyy) / 2; const det = Math.sqrt(Math.max(0, ((cxx - cyy) / 2) ** 2 + cxy * cxy));
    const l1 = tr + det; const l2 = Math.max(1e-9, tr - det);
    // Per un'ellisse piena il semiasse è il doppio della deviazione standard.
    return { x: x0, y: y0, a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(l2), ang: 0.5 * Math.atan2(2 * cxy, cxx - cyy), cells: n };
  }

  function ellipsePath(e, n = 72) {
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n; const u = e.a * Math.cos(t); const v = e.b * Math.sin(t);
      pts.push(e.x + u * Math.cos(e.ang) - v * Math.sin(e.ang), e.y + u * Math.sin(e.ang) + v * Math.cos(e.ang));
    }
    return pts;
  }

  /** Componente connessa che contiene la cella k0. */
  function componentAt(bits, G, k0) {
    const out = new Uint8Array(bits.length);
    if (!bits[k0]) return out;
    const stack = [k0]; out[k0] = 1;
    while (stack.length) {
      const k = stack.pop(); const x = k % G.cols; const y = Math.floor(k / G.cols);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= G.cols || yy >= G.rows) continue;
        const kk = yy * G.cols + xx;
        if (bits[kk] && !out[kk]) { out[kk] = 1; stack.push(kk); }
      }
    }
    return out;
  }

  /**
   * Struttura misurata sulla foto: disco visibile (dove la luce supera il cielo) e
   * zona centrale dominata da stelle vecchie (gialla e luminosa). Su JPG/PNG elaborati
   * la zona centrale dipende dallo stretch: è "come appare in questa foto", non una
   * scomposizione fisica rigonfiamento/disco (che richiede dati lineari).
   */
  function structure(g, G, sky, geo) {
    const { cell, cols, rows } = G;
    const N = cols * rows;
    const Ls = boxBlur(G.L, cols, rows, 1, 2);
    const kc = Math.min(rows - 1, Math.max(0, Math.floor(geo.c.y / cell))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(geo.c.x / cell)));
    let peak = 0;
    for (let k = 0; k < N; k++) if (geo.rho((k % cols + 0.5) * cell, (Math.floor(k / cols) + 0.5) * cell) <= 1 && Ls[k] > peak) peak = Ls[k];
    const thrDisk = sky.L + Math.max(THRESHOLDS.diskSigma * sky.sigma, THRESHOLDS.diskFrac * (peak - sky.L));
    let disk = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (geo.rho((k % cols + 0.5) * cell, (Math.floor(k / cols) + 0.5) * cell) <= 1.5 && Ls[k] > thrDisk) disk[k] = 1;
    }
    disk = morph(morph(disk, cols, rows, 2, 'dilate'), cols, rows, 2, 'erode');
    disk = componentAt(disk, G, kc);
    const D = momentEllipse(disk, G);
    if (!D) return null;
    let border = false;
    for (let k = 0; k < N && !border; k++) {
      if (!disk[k]) continue;
      const x = k % cols; const y = Math.floor(k / cols);
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) border = true;
    }
    // Colore blu/rosso a cielo sottratto e raggio nell'ellisse del disco misurato.
    const rhoD = (k) => {
      const dx = (k % cols + 0.5) * cell - D.x; const dy = (Math.floor(k / cols) + 0.5) * cell - D.y;
      const u = (dx * Math.cos(D.ang) + dy * Math.sin(D.ang)) / D.a; const v = (-dx * Math.sin(D.ang) + dy * Math.cos(D.ang)) / D.b;
      return Math.hypot(u, v);
    };
    const br = (k) => { const r = G.R[k] - sky.R; return r > 0.01 ? (G.B[k] - sky.B) / r : null; };
    const near = []; const outer = [];
    for (let k = 0; k < N; k++) {
      if (!disk[k]) continue;
      const v = br(k); if (v === null) continue;
      const rr = rhoD(k);
      if (Math.hypot((k % cols) - (kc % cols), Math.floor(k / cols) - Math.floor(kc / cols)) <= 2) near.push(v);
      else if (rr > 0.5 && rr < 0.9) outer.push(v);
    }
    const coreBR = near.length ? percentile(Float32Array.from(near), 0.5) : null;
    const diskBR = outer.length ? percentile(Float32Array.from(outer), 0.5) : null;
    let C = null;
    if (coreBR !== null && diskBR !== null && diskBR > coreBR + THRESHOLDS.centralMinColor) {
      const thrBR = coreBR + THRESHOLDS.centralColorFrac * (diskBR - coreBR);
      const thrL = sky.L + THRESHOLDS.centralBrightFrac * (peak - sky.L);
      let cen = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        if (!disk[k] || rhoD(k) > 0.6 || !(Ls[k] > thrL)) continue;
        const v = br(k);
        if (v !== null && v < thrBR) cen[k] = 1;
      }
      cen = morph(morph(cen, cols, rows, 1, 'dilate'), cols, rows, 1, 'erode');
      cen = componentAt(cen, G, kc);
      C = momentEllipse(cen, G);
    }
    return { disk: D, central: C, border, coreBR, diskBR };
  }

  /**
   * Schema stilizzato del tipo di Hubble (livello "Forma"), come nel "diapason" di
   * Hubble: tutto viene dal CATALOGO (tipo, assi, angolo di posizione, centro), niente
   * dall'analisi della foto. Le proporzioni sono rappresentative del tipo:
   * rigonfiamento grande e bracci stretti nelle Sa, piccolo e bracci aperti nelle Sc
   * (Hubble 1926; Kennicutt 1981, AJ 86, 1847). Il verso dei bracci non è nei
   * cataloghi: il disegno usa sempre lo stesso verso.
   */
  const SCHEMA_STAGE = {
    a: { bulge: 0.34, pitch: 8 }, ab: { bulge: 0.28, pitch: 10 }, b: { bulge: 0.22, pitch: 13 },
    bc: { bulge: 0.17, pitch: 16 }, c: { bulge: 0.12, pitch: 20 }, cd: { bulge: 0.09, pitch: 24 }, d: { bulge: 0.06, pitch: 28 }
  };
  const SCHEMA_COLORS = { S: '#ff5fc8', SAB: '#ffb347', SB: '#ffd84a', S0: '#e8ecf6', E: '#8fd3ff' };

  function typeSchema(g, wcs) {
    const hub = String(g.hubble || '').trim();
    if (!(g.majorArcmin > 0) || !hub) return null;
    const a = g.majorArcmin / 2; const b = (g.minorArcmin || g.majorArcmin) / 2;
    const pa = (g.paDeg || 0) * Math.PI / 180; const cd = Math.cos(g.decDeg * Math.PI / 180);
    // (u, v) nel piano della galassia, raggio 1 = bordo dell'ellisse di catalogo
    const P = (u, v) => {
      const U = u * a; const V = v * b;
      const north = U * Math.cos(pa) - V * Math.sin(pa); const east = U * Math.sin(pa) + V * Math.cos(pa);
      const p = wcs.skyToPixel(g.raDeg + east / 60 / cd, g.decDeg + north / 60);
      return p ? [p.x, p.y] : null;
    };
    const ring = (r, rv = r, n = 64) => {
      const out = [];
      for (let k = 0; k < n; k++) { const t = (2 * Math.PI * k) / n; const p = P(r * Math.cos(t), rv * Math.sin(t)); if (p) out.push(...p); }
      return out;
    };
    if (/^E/.test(hub)) {
      return { color: SCHEMA_COLORS.E, label: 'ellittica', parts: [{ pts: ring(0.9), fill: true, opacity: 0.22 }, { pts: ring(0.45), fill: true, opacity: 0.3 }] };
    }
    if (/^S0|^SA?B?0/.test(hub)) {
      return { color: SCHEMA_COLORS.S0, label: 'lenticolare', parts: [{ pts: ring(0.9), fill: true, opacity: 0.12 }, { pts: ring(0.35), fill: true, opacity: 0.35 }] };
    }
    const m = /^S(AB|A|B)?([a-d]{1,2})/.exec(hub);
    if (!m || /^Sm/.test(hub)) return null; // irregolari: nessuna struttura regolare da disegnare
    const fam = m[1] === 'B' ? 'SB' : m[1] === 'AB' ? 'SAB' : 'S';
    const stage = SCHEMA_STAGE[m[2]] || SCHEMA_STAGE.b;
    const parts = [{ pts: ring(stage.bulge), fill: true, opacity: 0.25 }];
    let r0 = stage.bulge;
    if (fam !== 'S') {
      const lb = fam === 'SB' ? Math.max(0.32, stage.bulge + 0.15) : Math.max(0.24, stage.bulge + 0.08);
      const w = fam === 'SB' ? 0.06 : 0.045;
      const bar = [P(-lb, -w), P(lb, -w), P(lb, w), P(-lb, w)].filter(Boolean).flat();
      parts.push({ pts: bar, fill: true, opacity: fam === 'SB' ? 0.6 : 0.4 });
      r0 = lb;
    }
    // Due bracci a spirale logaritmica r = r0·e^(φ·tan(pitch)), fino al bordo dell'ellisse.
    const k = Math.tan(stage.pitch * Math.PI / 180);
    const phiMax = Math.log(0.95 / r0) / k;
    for (const start of [0, Math.PI]) {
      const pts = [];
      for (let i = 0; i <= 160; i++) {
        const ph = (phiMax * i) / 160; const r = r0 * Math.exp(k * ph);
        const p = P(r * Math.cos(start + ph), r * Math.sin(start + ph)); if (p) pts.push(...p);
      }
      parts.push({ pts, fill: false, opacity: 0.85, width: 2.6 });
    }
    const famName = fam === 'SB' ? 'spirale barrata' : fam === 'SAB' ? 'spirale con barra debole' : 'spirale normale';
    return { color: SCHEMA_COLORS[fam], label: famName, parts, pitch: stage.pitch };
  }

  function analyzeOne(g, input, G, sky, all, { seen, chance }) {
    const { img, wcs } = input;
    const pxPerArcmin = wcs.arcsecToPixels(60);
    const majPx = (g.majorArcmin || 0) * pxPerArcmin;
    const geo = makeRho(g, wcs);
    const [title, typeText] = hubbleText(g.hubble);
    const layers = { nome: [], stelle: [], ionizzata: [], strati: [], riflessa: [], forma: [], polvere: [], scala: [] };
    const res = {
      region: { ...g, kind: 'galassia' }, kind: 'galassia', visible: true, layers, report: [], refs: [],
      sources: [!g.extra ? 'OpenNGC (Verga, CC-BY-SA 4.0): tipo, assi, velocità'
        : [/PGC/.test(g.catalog) ? 'PGC 2003 (Paturel et al. 2003, A&A 412, 45): tipo e assi' : '',
          /UZC/.test(g.catalog) ? 'UZC (Falco et al. 1999, PASP 111, 438): velocità' : ''].filter(Boolean).join('; ')], diagnostics: [], shape: null, mainStar: null, seen, seenChance: chance
    };
    const name = g.messier || g.name;
    const loop = ellipsePixels(g, wcs);
    // Sulla foto si segna solo quello che c'è: i puntini hanno un livello loro.
    const mark = seen === 'puntino' ? (res.layers.puntini = []) : seen === 'forma' ? res.layers.nome : [];
    if (seen === 'puntino') mark.push({ type: 'circle', x: geo.c.x, y: geo.c.y, r: Math.max(10, img.width / 150) });
    else if (majPx >= 12 && loop.length) mark.push({ type: 'outline', paths: [loop.flat()], color: '#e8ecf6' });
    else mark.push({ type: 'circle', x: geo.c.x, y: geo.c.y, r: Math.max(10, g.majorArcmin > 0 ? 0 : THRESHOLDS.visNominalArcmin / 2 * pxPerArcmin), dashed: true }); // senza misure in catalogo: cerchio che la contiene
    const top = loop.reduce((b, p) => (!b || p[0] - p[1] > b[0] - b[1] ? p : b), null) || [geo.c.x, geo.c.y];
    // Punto in alto a sinistra: la scritta va lì se a destra non c'è posto.
    const topL = loop.reduce((b, p) => (!b || p[0] + p[1] < b[0] + b[1] ? p : b), null) || [geo.c.x, geo.c.y];
    const gap = seen === 'puntino' ? Math.max(16, img.width / 150 + 6) : majPx >= 12 ? 8 : 16; // galassie piccole: fuori dal cerchietto
    mark.push({ type: 'label', x: top[0] + gap, y: top[1], left: { x: topL[0] - gap, y: topL[1] }, title: name, subtitle: `${title}${g.hubble ? ' (' + g.hubble + ')' : ''}${g.arp ? ' · Arp ' + g.arp.num : ''}` });
    res.refs.push({ text: name, x: geo.c.x, y: geo.c.y, r: Math.max(20, majPx / 2) });
    // Schema stilizzato del tipo (livello "Forma"), solo dal catalogo.
    const schema = majPx >= 40 && seen === 'forma' ? typeSchema(g, wcs) : null;
    if (schema) {
      res.layers.forma.push({ type: 'schema', color: schema.color, parts: schema.parts });
      const lp = loop.length ? loop.reduce((b, p) => (!b || p[1] > b[1] ? p : b), null) : [geo.c.x, geo.c.y];
      res.layers.forma.push({ type: 'label', x: lp[0] - 40, y: lp[1] + 18, title: `schema: ${schema.label} ${g.hubble}`,
        subtitle: 'dal tipo di catalogo, non dalla foto' });
    }

    const full = g.messier ? `${g.messier}${g.commonName ? ' (' + g.commonName + ', ' + g.name + ')' : ' (' + g.name + ')'}` : `${g.name}${g.commonName ? ' (' + g.commonName + ')' : g.extra && g.aliases && g.aliases.length ? ' (' + g.aliases[0] + ')' : ''}`;
    const q = g.minorArcmin && g.majorArcmin ? g.minorArcmin / g.majorArcmin : null;
    const disky = /^S|^I|^Sm/.test(String(g.hubble || ''));
    let what = `${full}. ${typeText}`;
    // Inclinazione solo per i dischi regolari: nelle irregolari (Sm, Im) il rapporto tra
    // gli assi dipende dalla forma, non dall'angolo di vista.
    const regularDisk = /^S/.test(String(g.hubble || '')) && !/^Sm/.test(String(g.hubble || ''));
    const inc = regularDisk && q ? inclination(q) : null;
    if (inc !== null) {
      const view = inc < 30 ? 'quasi di faccia' : inc > 75 ? 'quasi di taglio' : 'di sbieco';
      what += ` La vediamo ${view}: dal rapporto tra gli assi (${fmt1(g.minorArcmin)}′ su ${fmt1(g.majorArcmin)}′) l'inclinazione è circa ${fmt0(inc)}° (formula di Hubble del 1926, con dischi spessi un quinto del diametro).`;
    }
    if (schema) what += ` Nel livello "Forma" c'è lo schema stilizzato del tipo ${g.hubble}: è disegnato dal catalogo (tipo, assi e orientamento), con proporzioni rappresentative del tipo, non ricavato dalla foto; il verso dei bracci non è nei cataloghi ed è disegnato sempre uguale.`;
    res.report.push({ key: 'cosa', title: 'Cos\'è', text: what });
    if (seen !== 'forma') res.report.push({ key: 'vista', title: 'Come si vede in questa foto', text: seenText(seen, majPx) });

    // Distanza e dimensioni
    const d = distanceOf(g);
    let dist;
    if (!d) {
      dist = 'Con i dati interni la distanza non si può stimare: la galassia non è nel catalogo delle galassie vicine e la sua velocità ' +
        (Number.isFinite(g.velKms) ? `(${fmt0(g.velKms)} km/s) è troppo bassa: a queste velocità i moti locali contano quanto l'espansione dell'universo.` : 'non è nota.');
    } else if (d.measured) {
      dist = d.cluster
        ? `Circa ${lyText(d.mpc * 1e6)} (${fmt2(d.mpc)} Mpc): è la distanza media dell'ammasso ${g.cluster.of}, di cui fa parte. Questa galassia può essere alcuni milioni di anni luce più vicina o più lontana.`
        : `Circa ${lyText(d.mpc * 1e6)} (${fmt2(d.mpc)} Mpc), distanza misurata con il metodo: ${d.method}.`;
      res.sources.push(d.source || 'Karachentsev et al. 2013, AJ 145, 101 (UNGC)');
      if (Number.isFinite(g.velKms) && g.velKms < THRESHOLDS.hubbleMinVel) {
        dist += ` La sua velocità (${fmt0(g.velKms)} km/s) da sola non basterebbe: ${d.cluster ? 'dentro un ammasso le galassie si muovono anche a centinaia di km/s l\'una rispetto all\'altra' : 'così vicino i moti locali contano quanto l\'espansione dell\'universo'}.`;
      }
    } else if (d.rough) {
      dist = `Dalla velocità (${fmt0(d.v)} km/s) e dalla legge di Hubble (H₀ = ${THRESHOLDS.H0} km/s/Mpc) risulterebbe circa ${lyRound(d.mpc * 1e6)}, ` +
        `ma la stima è molto incerta: con moti locali tipici di ±${THRESHOLDS.peculiarKms} km/s può stare tra ${lyRound(d.lo * 1e6)} e ${lyRound(d.hi * 1e6)}.`;
    } else {
      dist = `Circa ${lyRound(d.mpc * 1e6)} (${fmt0(d.mpc)} Mpc), dalla velocità di allontanamento (${fmt0(d.v)} km/s) e dalla legge di Hubble con H₀ = ${THRESHOLDS.H0} km/s/Mpc; incertezza di circa il 20%.`;
    }
    if (d && !d.measured && g.nearCluster) dist += ` Attenzione: è nella direzione dell'ammasso ${g.nearCluster.of}. Se ne facesse parte, la velocità ingannerebbe e sarebbe a circa ${lyText(g.nearCluster.mpc * 1e6)}.`;
    if (d && g.majorArcmin > 0) {
      const diamPc = (g.majorArcmin / 60) * (Math.PI / 180) * d.mpc * 1e6;
      dist += ` Con ${fmt1(g.majorArcmin)}′ di diametro in cielo, il disco misura circa ${lyText(diamPc)}${d.rough ? ' (con la stessa incertezza)' : ''}.`;
    }
    res.report.push({ key: 'distanza', title: 'Quanto è lontana e quanto è grande', text: dist });

    // Colori e regioni HII misurati sulla foto
    const C = input.colors;
    const rgb = img.channels.length >= 3 && C.mode === 'broad';
    if (majPx >= THRESHOLDS.measurePixels && rgb && seen === 'forma') {
      const m = measure(g, input, G, sky, geo);
      const br = (x) => (x && x.r > 0 ? x.b / x.r : null);
      const bc = br(m.core); const bd = br(m.disk);
      let col = '';
      if (m.core && m.core.sat > 0.5) col += 'Il nucleo è saturo nella foto, quindi il suo colore non si può misurare. ';
      else if (bc !== null) col += `Il nucleo ha un rapporto blu/rosso di ${fmt2(bc)}`;
      if (bd !== null) col += `${bc !== null && !(m.core && m.core.sat > 0.5) ? ', il disco' : 'Il disco ha un rapporto blu/rosso'} di ${fmt2(bd)}. `;
      else if (bc !== null && !(m.core && m.core.sat > 0.5)) col += '. ';
      if (bc !== null && bd !== null && !(m.core.sat > 0.5)) {
        if (bd > bc * 1.1) {
          col += 'Il centro è più giallo del disco. Di solito è perché al centro dominano stelle vecchie e fredde, mentre nel disco brillano stelle giovani, calde e azzurre; anche la polvere può arrossare il centro.';
        } else if (bd < bc * 0.9) {
          col += 'Il disco è più rosso del centro: di solito è polvere che arrossa la luce, o una foto con il bilanciamento del colore diverso.';
        } else {
          col += /^S(?!0)|^I/.test(String(g.hubble || ''))
            ? 'Centro e disco qui hanno colori simili. Nelle spirali di solito il centro è più giallo: la polvere, l\'inclinazione o l\'elaborazione possono nascondere la differenza.'
            : 'Centro e disco hanno colori simili, come accade spesso nelle ellittiche e nelle lenticolari: può voler dire che le stelle hanno età simili in tutta la galassia.';
        }
      }
      if (C.lp) col += ' Il filtro antinquinamento taglia parte dello spettro: i rapporti tra i colori sono solo indicativi.';
      if (!img.linear) col += ' Su una foto elaborata i colori dipendono anche dall\'elaborazione: i valori sono indicativi.';
      // Con righe o infrarosso aggiunti i rapporti tra i canali non sono più quelli delle stelle.
      if (!C.galaxyColors) col = `${C.text} Per questo a.l. arcana lucis non misura i colori del nucleo e del disco. In generale il centro delle spirali è giallo, per le stelle vecchie, e il disco azzurro, per quelle nate da poco.`;
      res.report.push({ key: 'colori', title: 'Perché ha questi colori', text: col.trim() });

      // Struttura: disco visibile e zona centrale di stelle vecchie, nel livello "Forma".
      const S = C.galaxyColors ? structure(g, G, sky, geo) : null;
      if (S) {
        const arcmin = (px) => px / pxPerArcmin;
        let st = '';
        const dA = 2 * arcmin(S.disk.a); const dB = 2 * arcmin(S.disk.b);
        const what = /^E|^I|^Sm|^Im/.test(String(g.hubble || '')) ? 'La galassia visibile' : 'Il disco visibile';
        st += S.border
          ? `${what} esce dalla foto: misura almeno ${fmt1(dA)}′ (catalogo ${fmt1(g.majorArcmin)}′).`
          : `${what} misura circa ${fmt1(dA)}′ × ${fmt1(dB)}′ (catalogo ${fmt1(g.majorArcmin)}′ × ${fmt1(g.minorArcmin || g.majorArcmin)}′).`;
        if (S.central) {
          const frac = S.central.a / S.disk.a;
          st += ` In questa foto la zona centrale gialla, dominata da stelle vecchie, arriva a circa il ${fmt0(frac * 100)}% del raggio del disco`;
          const stage = (/^S(?:AB|A|B)?([a-d]{1,2})/.exec(String(g.hubble || '')) || [])[1] || '';
          const early = stage === 'a' || stage === 'ab'; const late = /^(c|cd|d)$/.test(stage);
          st += early ? ': un rigonfiamento grande, come nelle spirali di tipo Sa–Sab.' : late ? ': un rigonfiamento piccolo, come nelle spirali di tipo Sc–Sd, dove i bracci dominano la luce.' : '.';
          st += ' La misura dipende da come è stata elaborata la foto (lo stretch allarga o restringe la zona gialla): è un\'indicazione, non una scomposizione fisica del profilo di luce.';
          // Barra: la zona centrale ruotata rispetto al disco e allungata.
          const hub = String(g.hubble || '');
          if (/^S(B|AB)/.test(hub)) {
            const diskRound = S.disk.b / S.disk.a > 0.9;
            let dAng = Math.abs((((S.central.ang - S.disk.ang) * 180 / Math.PI) % 180 + 270) % 180 - 90);
            const elong = S.central.b / S.central.a < 0.8;
            if (diskRound) st += ` Il catalogo indica una barra${/^SAB/.test(hub) ? ' debole' : ''}: il disco qui è quasi rotondo, quindi conta solo la forma della zona centrale, che ${elong ? 'è allungata, come ci si aspetta da una barra' : 'non è allungata: in questa foto la barra non si distingue'}.`;
            else st += ` Il catalogo indica una barra${/^SAB/.test(hub) ? ' debole' : ''}: la zona centrale è ruotata di ${fmt0(dAng)}° rispetto al disco${dAng > 15 && elong ? ', come ci si aspetta da una barra' : '; in questa foto la barra non si distingue con sicurezza'}.`;
          }
        } else if (S.coreBR !== null && S.diskBR !== null) {
          const spiral = /^S(?!0)/.test(String(g.hubble || '')) && !/^S0/.test(String(g.hubble || ''));
          st += spiral
            ? ' In questa foto il centro non è più giallo del disco, quindi la zona di stelle vecchie non si distingue dal colore. Nelle spirali di solito lo è: qui può dipendere dall\'elaborazione o da un centro saturo.'
            : ' Il colore è quasi lo stesso dal centro al bordo: nessuna zona centrale distinta di stelle più vecchie, come è normale nelle ellittiche e nelle lenticolari.';
        }
        res.report.push({ key: 'struttura', title: 'Struttura', text: st });
      }

      if (disky || m.knots.length) {
        const tol = wcs.arcsecToPixels(THRESHOLDS.knotMatchArcsec);
        const named = [];
        for (const h of g.hii || []) {
          const p = wcs.skyToPixel(h.raDeg, h.decDeg);
          if (!p || p.x < 0 || p.y < 0 || p.x >= img.width || p.y >= img.height) continue;
          const k = m.knots.find((kn) => Math.hypot(kn.x - p.x, kn.y - p.y) <= tol);
          named.push({ ...h, p, seen: !!k });
        }
        for (const kn of m.knots) res.layers.ionizzata.push({ type: 'circle', x: kn.x, y: kn.y, r: Math.max(5, Math.sqrt(kn.cells) * kn.cellPx * 1.2) });
        for (const h of named) {
          res.layers.ionizzata.push({ type: 'circle', x: h.p.x, y: h.p.y, r: Math.max(9, (h.majorArcmin || 0.3) * pxPerArcmin / 2 + 4), main: true, dashed: !h.seen });
          res.layers.ionizzata.push({ type: 'label', x: h.p.x + 12, y: h.p.y - 6, title: h.name, subtitle: 'regione HII' });
          res.refs.push({ text: h.name, x: h.p.x, y: h.p.y, r: 30 });
        }
        let hiiTxt;
        if (m.knots.length) {
          hiiTxt = `Nella foto ${m.knots.length === 1 ? 'c\'è un nodo rosa' : `ci sono ${m.knots.length} nodi rosa`} di gas ionizzato sopra la luce del disco: ${m.knots.length === 1 ? 'è una regione HII, una nube' : 'sono regioni HII, nubi'} dove si stanno formando stelle adesso, come la Nebulosa di Orione nella nostra Galassia ma ${m.knots.length === 1 ? 'vista' : 'viste'} da lontanissimo.`;
        } else {
          hiiTxt = 'Nella foto non si distinguono nodi rosa di gas ionizzato: la risoluzione o il segnale non bastano, oppure la galassia forma poche stelle.';
        }
        if (named.length) {
          const seen = named.filter((h) => h.seen).map((h) => h.name);
          const notSeen = named.filter((h) => !h.seen).map((h) => h.name);
          if (seen.length) hiiTxt += ` ${seen.length === 1 ? 'Una è' : seen.length + ' sono'} nel catalogo NGC/IC: ${seen.join(', ')}.`;
          if (notSeen.length) hiiTxt += ` Nel catalogo ci sono anche ${notSeen.join(', ')}, che qui non risultano come nodi rosa distinti (cerchio tratteggiato).`;
        }
        if (m.knots.length && d && d.measured) {
          // parsec per pixel = distanza × (secondi d'arco per pixel, in radianti)
          const pcPerPx = d.mpc * 1e6 * (1 / wcs.arcsecToPixels(1)) * Math.PI / (180 * 3600);
          hiiTxt += ` A questa distanza un pixel della foto corrisponde a circa ${fmt0(round2(pcPerPx * LY_PER_PC))} anni luce: i nodi visibili sono complessi di formazione stellare grandi centinaia di anni luce.`;
        }
        res.report.push({ key: 'hii', title: 'Le sue regioni HII', text: hiiTxt });
      }
    } else if (!rgb && majPx >= THRESHOLDS.measurePixels && seen === 'forma') {
      res.diagnostics.push(`${C.mode === 'none' && !C.key ? 'Non è indicato come è stata ripresa la foto' : 'La foto non è a colori naturali'}: colori e regioni HII della galassia non vengono misurati.`);
    }

    // Altre galassie nel campo (solo nel report della galassia principale)
    if (all[0] === g && all.length > 1) {
      const items = [];
      for (const o of all.slice(1, 13)) {
        const on = o.messier || o.name;
        const ty = hubbleText(o.hubble)[0].toLowerCase();
        let rel = '';
        const dv = Number.isFinite(o.velKms) && Number.isFinite(g.velKms) ? o.velKms - g.velKms : null;
        if (g.cluster && o.cluster && g.cluster.name === o.cluster.name) rel = `${fmt0(o.velKms)} km/s: fa parte anche lei dell'ammasso ${o.cluster.of}`;
        else if (dv !== null && Math.abs(dv) <= THRESHOLDS.groupKms) rel = `velocità simile (${fmt0(o.velKms)} km/s)`; // da sola non dice se sono legate
        else if (dv !== null && dv > 1000) {
          const od = distanceOf(o);
          rel = `molto più veloce (${fmt0(o.velKms)} km/s): è sullo sfondo${od && !od.rough ? ', a circa ' + (od.measured ? lyText : lyRound)(od.mpc * 1e6) : ''}`;
        } else if (Number.isFinite(o.velKms)) rel = `velocità ${fmt0(o.velKms)} km/s`;
        else rel = 'velocità non nota';
        items.push(`${on}${o.hubble ? ' (' + ty + ', ' + o.hubble + ')' : ' (' + ty + ')'}: ${rel}`);
      }
      res.report.push({ key: 'campo', title: 'Nel campo', text: items.join('. ') + '.' });
    }

    if (g.arp) arpSection(g, input, all, res);
    return res;
  }

  /**
   * Galassie dell'Atlante di Arp (1966): cosa vuol dire "peculiare" e, se la compagna
   * dello stesso numero Arp è nella foto ed è alla stessa distanza (velocità entro
   * THRESHOLDS.groupKms), cosa fa l'interazione. Senza compagna legata nella foto non
   * si parla di interazione.
   */
  function arpSection(g, input, all, res) {
    const a = g.arp;
    const name = g.messier || g.name;
    const nm = (o) => o.messier || o.name;
    const key = (n) => String(n).toUpperCase().replace(/\s+/g, '').replace(/^(NGC|IC)0*/, '$1');
    const companions = all.filter((o) => o !== g && o.arp && o.arp.num === a.num);
    const others = a.members.filter((m) => key(m) !== key(g.name) && key(m) !== key(g.messier || '') &&
      !companions.some((o) => key(o.name) === key(m) || key(o.messier || '') === key(m)));
    let txt = companions.length
      ? `${[name, ...companions.map(nm)].join(' e ')} formano Arp ${a.num}`
      : `${name} è Arp ${a.num}`;
    txt += ` nell'Atlante delle galassie peculiari di Halton Arp (1966)${a.group ? `, nel gruppo delle ${a.group.text} (Arp ${a.group.from}–${a.group.to})` : ''}. ` +
      'Arp raccolse 338 galassie e sistemi che non rientravano nella classificazione di Hubble, per studiarne le forme insolite senza saperne la causa: ' +
      'oggi sappiamo che per molti la causa è un incontro gravitazionale con un\'altra galassia.';
    if (others.length && !companions.length) txt += ` Nell'atlante con lei c'è anche ${others.join(', ')}, fuori da questa foto.`;
    const linked = companions.filter((o) => Number.isFinite(o.velKms) && Number.isFinite(g.velKms) && Math.abs(o.velKms - g.velKms) <= THRESHOLDS.groupKms);
    const unknown = companions.filter((o) => !(Number.isFinite(o.velKms) && Number.isFinite(g.velKms)));
    const far = companions.filter((o) => !linked.includes(o) && !unknown.includes(o));
    if (linked.length) {
      const c = linked[0];
      txt += ` Qui la compagna è nella foto e ha una velocità simile (${fmt0(c.velKms)} km/s contro ${fmt0(g.velKms)} km/s): le due galassie sono molto probabilmente alla stessa distanza e si attraggono. ` +
        'Le forze di marea stirano i dischi e possono tirare fuori ponti e code di stelle e gas; il gas compresso accende ondate di formazione stellare.';
      if ((res.report || []).some((s) => s.key === 'hii')) txt += ' I nodi di gas ionizzato trovati nella sezione sulle regioni HII sono la traccia di questa formazione stellare.';
      // Linea tra le due, dal bordo di una al bordo dell'altra (disegnata una volta sola: dalla più grande).
      if ((g.majorArcmin || 0) >= (c.majorArcmin || 0)) {
        const p1 = input.wcs.skyToPixel(g.raDeg, g.decDeg); const p2 = input.wcs.skyToPixel(c.raDeg, c.decDeg);
        if (p1 && p2) {
          const px = input.wcs.arcsecToPixels(60);
          const d = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
          const r1 = ((g.majorArcmin + (g.minorArcmin || g.majorArcmin)) / 4) * px * 0.8;
          const r2 = ((c.majorArcmin + (c.minorArcmin || c.majorArcmin)) / 4) * px * 0.8;
          if (d > r1 + r2 + 4) {
            const ux = (p2.x - p1.x) / d; const uy = (p2.y - p1.y) / d;
            const a1 = [p1.x + ux * r1, p1.y + uy * r1]; const a2 = [p2.x - ux * r2, p2.y - uy * r2];
            res.layers.nome.push({ type: 'schema', color: '#ffc878', parts: [{ pts: [...a1, ...a2], fill: false, opacity: 0.9, width: 1.2, dashed: true }] });
            // Etichetta di lato rispetto alla linea (verso destra), non sopra le galassie.
            let nx = -uy; let ny = ux;
            if (nx < 0) { nx = -nx; ny = -ny; }
            const off = Math.max(r1, r2) * 0.9 + 14;
            res.layers.nome.push({ type: 'label', x: (a1[0] + a2[0]) / 2 + nx * off, y: (a1[1] + a2[1]) / 2 + ny * off, title: 'coppia interagente',
              subtitle: `Arp ${a.num} · velocità entro ${THRESHOLDS.groupKms} km/s` });
          }
        }
      }
    } else if (unknown.length) {
      txt += ` ${unknown.map(nm).join(', ')} è nella foto, ma senza la velocità di entrambe non si può dire se è davvero vicina o se è solo allineata per prospettiva.`;
    } else if (far.length) {
      txt += ` ${far.map(nm).join(', ')} è nella foto ma ha una velocità molto diversa: è solo allineata per prospettiva, non legata.`;
    } else {
      txt += ' In questa foto non c\'è una compagna dell\'atlante: il report non attribuisce la forma a un\'interazione specifica.';
    }
    res.report.push({ key: 'arp', title: `Una galassia peculiare (Arp ${a.num})`, text: txt });
    res.sources.push('Arp 1966, Atlas of Peculiar Galaxies (galassie e posizioni da Webb 1996, VizieR VII/192)');
  }

  /**
   * @param {Object} input { img, wcs, galaxies (main/local-catalog.galaxiesInField), colors (palette.js, describe) }
   */
  function analyze(input) {
    const { img, wcs } = input;
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    const pxPerArcmin = wcs.arcsecToPixels(60);
    const inImg = (g) => {
      const p = wcs.skyToPixel(g.raDeg, g.decDeg);
      return p && p.x >= 0 && p.y >= 0 && p.x < img.width && p.y < img.height;
    };
    // Prima le NGC/IC, poi le altre, ognuna dalla più grande: la galassia principale
    // resta quella NGC/IC, se c'è.
    const found = (input.galaxies || []).filter(inImg)
      .sort((a, b) => (a.extra ? 1 : 0) - (b.extra ? 1 : 0) || (b.majorArcmin || 0) - (a.majorArcmin || 0));
    const extras = found.filter((g) => g.extra && isVisible(g, input));
    const all = found.filter((g) => !g.extra).concat(extras.slice(0, THRESHOLDS.visMax));
    if (!all.length) return [];
    const G = fieldGrids(img);
    const sky = skyRGB(G);
    // Ogni galassia visibile ha un suo risultato (elenco "Oggetti nella foto" e report);
    // per le piccole (sotto THRESHOLDS.measurePixels) solo tipo, distanza e dimensioni,
    // senza misure di colore. La principale ha in più la sezione "Nel campo".
    const out = [];
    input.geos = all.map((g) => ({ g, geo: makeRho(g, wcs) }));
    const seen = seenIn(all, input);
    for (const g of all) out.push(analyzeOne(g, input, G, sky, all, seen.get(g)));
    if (extras.length > THRESHOLDS.visMax) {
      out[0].diagnostics.push(`Nella foto si vedono altre ${extras.length - THRESHOLDS.visMax} galassie piccole senza sigla NGC/IC, non elencate: si mostrano le ${THRESHOLDS.visMax} più grandi.`);
    }
    return out;
  }

  return { THRESHOLDS, analyze, isVisible, hubbleText, inclination, distanceOf };
});
