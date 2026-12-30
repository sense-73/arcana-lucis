/**
 * a.l. arcana lucis – src/models/snr.js
 *
 * Modello dei resti di supernova: ciò che resta dell'esplosione di una stella.
 * Il catalogo di Green (data/resti-supernova.json) dà il tipo, che cambia la fisica:
 *  - a guscio (S): l'onda d'urto dell'esplosione avanza nel gas interstellare; dietro
 *    l'urto il gas compresso si raffredda e brilla (H-alfa, [SII], [OIII] negli urti più veloci);
 *  - a riempimento centrale (F): dentro c'è una pulsar che riempie la nebulosa di luce di
 *    sincrotrone; i filamenti sono il materiale della stella acceso da quella luce;
 *  - composito (C): le due cose insieme, ma la luce della pulsar occupa solo una parte: in luce
 *    visibile si vedono quasi solo i filamenti dell'onda d'urto, quindi niente livello "Sincrotrone".
 *
 * Cosa si misura sulla foto (ritaglio attorno al resto):
 *  - il contorno della nebulosa e la sua estensione;
 *  - dove dominano idrogeno e zolfo (bassa ionizzazione) e dove l'ossigeno [OIII],
 *    letti secondo la palette, e a che distanza dal centro;
 *  - se la pulsar (quando nota) si distingue nel suo punto.
 *
 * La luce di sincrotrone NON si misura dai colori: nelle foto a banda stretta ogni filtro
 * ne lascia passare un poco e i canali si elaborano separatamente. Il livello "Sincrotrone"
 * è uno schema, solo per i resti a riempimento centrale: riempie il contorno misurato ed è più intenso verso la pulsar.
 *
 * Strumenti di griglia condivisi con src/models/planetary.js. Stesso formato di risultato.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./hii.js'), require('./planetary.js'));
  } else {
    root.ALSNR = factory(root.ALHII, root.ALPlanetary);
  }
})(typeof self !== 'undefined' ? self : this, function (HII, PN) {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const { percentile } = HII.helpers;
  const { localGrid, grow, moments, outline, cropMask, channels, cellX, cellY } = PN.tools;

  const THRESHOLDS = {
    minRadiusPx: 8,         // sotto 8 pixel di raggio il resto è troppo piccolo per una mappa
    boxFactor: 1.6,         // ritaglio: 1,6 volte il raggio di catalogo attorno al centro
    cellsAcross: 200,
    partialCells: 300,      // foto di una parte: celle sul lato maggiore
    partialMinFrac: 0.01,   // filamenti: almeno l'1% della foto
    partialKeep: 0.03,      // parti staccate: almeno il 3% della più grande
    skyRho: 1.3,            // cielo: celle oltre 1,3 raggi di catalogo
    minContrastSigma: 8,
    shellSigma: 5,
    shellFrac: 0.06,        // soglia del contorno: 6% del picco sopra il cielo (filamenti deboli inclusi)
    maxRho: 1.6,
    edgeRho: 1.35,          // oltre 1,35 raggi di catalogo la luce è di altre nebulose
    outFrac: 0.04,          // quanta luce collegata può stare là fuori prima di separarla
    foreign: 0.3,           // una sporgenza che per oltre il 30% sta là fuori è un'altra nebulosa
    haloCells: 6,           // stella luminosa: almeno 6 celle sature vicine,
    haloSize: 0.03,         //   larga almeno il 3% del raggio del resto
    haloRho: 0.9,           //   e fuori dal resto: dentro si toglierebbe luce alla nebulosa
    lowOverHigh: 1.25,      // idrogeno e zolfo: canale "basso" > 1,25 × canale OIII
    highOverLow: 0.9,       // ossigeno: canale OIII ≥ 0,9 × canale "basso"
    colorSigma: 3,
    strataDiff: 0.08,       // differenza di raggio mediano per dire "più esterno"
    strataMinFrac: 0.05,
    starSigma: 5
  };

  const fmt = (x, d = 0) => Number(x).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' }).replace(/^-/, '−');
  function sig(x, n = 2) {
    if (!Number.isFinite(x) || x === 0) return fmt(0);
    const p = Math.floor(Math.log10(Math.abs(x))) - n + 1;
    const v = Math.round(x / 10 ** p) * 10 ** p;
    return fmt(v, Math.max(0, -p));
  }
  const pct = (x) => `${Math.round(x * 100)}%`;
  /** "nel 27%", "nell'82%" (8, 11, 18, 80–89 si leggono con vocale). */
  const nelPct = (x) => { const v = Math.round(x * 100); return (v === 8 || v === 11 || v === 18 || (v >= 80 && v <= 89)) ? `nell'${v}%` : `nel ${v}%`; };
  const PC_TO_LY = 3.2616;
  const PC_KM = 3.0857e13;
  const YEAR_S = 3.156e7;

  /** Chi osservò le supernove storiche (solo i casi documentati). */
  const HISTORY = {
    1006: 'la stella più luminosa mai registrata, osservata in Cina, in Giappone, nel mondo arabo e in Europa',
    1054: 'vista e registrata dagli astronomi cinesi',
    1572: 'osservata e descritta da Tycho Brahe',
    1604: 'osservata e descritta da Giovanni Keplero'
  };

  /** La stella si distingue nel punto indicato? Picco entro 2,5 px contro l'anello 4–8 px. */
  function starVisible(img, p) {
    const W = img.width; const H = img.height;
    const lum = (x, y) => { let s = 0; for (const ch of img.channels) s += ch[y * W + x]; return s / img.channels.length; };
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

  function paletteLines(C) {
    switch (C.key) {
      case 'sho': return { low: 'zolfo e idrogeno (arancio nella palette SHO: [SII] rosso più H-alfa verde)', lowPlural: true, high: 'l\'ossigeno [OIII] (blu nella palette SHO)' };
      case 'hoo': return { low: 'l\'idrogeno H-alfa (rosso nella palette HOO)', lowPlural: false, high: 'l\'ossigeno [OIII] (verde-blu nella palette HOO)' };
      case 'soo': return { low: 'lo zolfo [SII] (rosso nella palette SII-OIII)', lowPlural: false, high: 'l\'ossigeno [OIII] (verde-blu nella palette SII-OIII)' };
      case 'hso': case 'hos': case 'quad': return { low: `${C.lowName} (${C.lowColor} in questa foto)`, lowPlural: true, high: `l\'ossigeno [OIII] (${C.highColor} in questa foto)` };
      default: return { low: 'idrogeno e zolfo (rossi)', lowPlural: true, high: 'l\'ossigeno [OIII] (verde-azzurro)' };
    }
  }

  /** Le parti collegate più estese (via stelle, aloni e puntini isolati). */
  function largeParts(bits, G) {
    const done = new Uint8Array(bits.length); const parts = [];
    for (let k = 0; k < bits.length; k++) {
      if (!bits[k] || done[k]) continue;
      const p = grow(bits, G, [k]); let n = 0;
      for (let j = k; j < p.length; j++) if (p[j]) { done[j] = 1; n++; }
      if (n >= 12) parts.push({ p, n });
    }
    const max = parts.reduce((m, q) => Math.max(m, q.n), 0);
    const out = new Uint8Array(bits.length);
    for (const q of parts) if (q.n >= THRESHOLDS.partialKeep * max) for (let j = 0; j < out.length; j++) if (q.p[j]) out[j] = 1;
    return out;
  }

  /**
   * Toglie dalla luminosità l'alone delle stelle molto luminose (saturate) lontane dal centro:
   * l'alone è rotondo, quindi in ogni anello attorno alla stella si toglie la luce comune a
   * tutto l'anello. Restituisce la luminosità corretta e le celle coperte dalle stelle.
   */
  function withoutHalos(G, rho, sky, sigma, rCells) {
    const L = Float32Array.from(G.L); const star = new Uint8Array(L.length); const done = new Uint8Array(L.length); let n = 0;
    for (let k = 0; k < L.length; k++) {
      if (!G.sat[k] || done[k]) continue;
      const part = grow(G.sat, G, [k]); let c = 0; let sx = 0; let sy = 0;
      for (let j = k; j < L.length; j++) if (part[j]) { done[j] = 1; c++; sx += j % G.cols; sy += Math.floor(j / G.cols); }
      sx /= c; sy /= c;
      const own = Math.sqrt(c / Math.PI);
      if (c < THRESHOLDS.haloCells || own > 0.2 * rCells || own < THRESHOLDS.haloSize * rCells || rho[Math.round(sy) * G.cols + Math.round(sx)] < THRESHOLDS.haloRho) continue;
      const R = Math.ceil(0.7 * rCells); const rings = Array.from({ length: R + 1 }, () => []);
      for (let y = Math.max(0, Math.floor(sy - R)); y <= Math.min(G.rows - 1, sy + R); y++) {
        for (let x = Math.max(0, Math.floor(sx - R)); x <= Math.min(G.cols - 1, sx + R); x++) {
          const q = Math.round(Math.hypot(x - sx, y - sy)); const j = y * G.cols + x;
          if (q <= R && G.valid[j]) rings[q].push(j);
        }
      }
      let last = Infinity; n++;
      for (let q = 0; q <= R; q++) {
        if (!rings[q].length) break;
        const common = Math.min(last, percentile(rings[q].map((j) => G.L[j]), 0.3) - sky);
        if (q > own * 1.5 && common < 2 * sigma) break;
        last = common;
        for (const j of rings[q]) { if (q <= own * 1.6 + 1) star[j] = 1; else L[j] -= common; }
      }
    }
    return { L, star, n };
  }

  /** Riempie i vuoti interni di una maschera: resta solo il bordo esterno. */
  function filled(bits, G) {
    const no = bits.map((b) => (b ? 0 : 1)); const edge = [];
    for (let k = 0; k < no.length; k++) { const x = k % G.cols; if (no[k] && (x === 0 || x === G.cols - 1 || k < G.cols || k >= no.length - G.cols)) edge.push(k); }
    const out = grow(no, G, edge);
    return out.map((b) => (b ? 0 : 1));
  }

  function analyzeOne(o, input, base) {
    const { img, wcs } = input;
    const res = base(o);
    const title = o.messier || o.name;
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    const rPx = wcs.arcsecToPixels(o.radiusArcsec);
    if (!c) return res;
    if (rPx < THRESHOLDS.minRadiusPx) {
      res.diagnostics.push(`${title}: troppo piccolo in questa foto (raggio ${fmt(rPx, 1)} pixel).`);
      return res;
    }
    const box = img.content || { x0: 0, y0: 0, x1: img.width, y1: img.height };
    const tooBig = rPx > 0.75 * Math.hypot(box.x1 - box.x0, box.y1 - box.y0);
    // Foto di una parte: solo per i resti con filamenti visibili noti (o.filaments), perché
    // gli altri resti grandi si vedono quasi solo in radio e la nebulosa nella foto può essere altro.
    const partial = !!o.filaments && (tooBig || !wcs.contains(o.raDeg, o.decDeg, 0));
    if (tooBig && !partial) {
      res.diagnostics.push(`${title}: molto più grande della foto (${fmt(o.majorArcmin)}′), si vede solo una parte: mappa non ancora disponibile.`);
      return res;
    }
    // Area da misurare: attorno al resto oppure, se la foto ne mostra solo una parte, tutta la foto.
    const hb = Math.max(THRESHOLDS.boxFactor * rPx, rPx + 25);
    const x0 = partial ? 0 : Math.max(0, Math.floor(c.x - hb)); const y0 = partial ? 0 : Math.max(0, Math.floor(c.y - hb));
    const x1 = partial ? img.width : Math.min(img.width, Math.ceil(c.x + hb)); const y1 = partial ? img.height : Math.min(img.height, Math.ceil(c.y + hb));
    const cell = Math.max(1, Math.round(partial ? Math.max(img.width, img.height) / THRESHOLDS.partialCells : (2 * hb) / THRESHOLDS.cellsAcross));
    const G = localGrid(img, x0, y0, x1, y1, cell);
    const N = G.cols * G.rows;
    const rho = new Float32Array(N);
    for (let k = 0; k < N; k++) rho[k] = Math.hypot(cellX(G, k) - c.x, cellY(G, k) - c.y) / rPx;

    let skyIdx = [];
    for (let k = 0; k < N; k++) if ((partial || rho[k] > THRESHOLDS.skyRho) && G.valid[k]) skyIdx.push(k);
    if (skyIdx.length < 30) {
      res.diagnostics.push(`${title}: il resto riempie la foto, il cielo non si misura.`);
      return res;
    }
    const pick = (arr) => skyIdx.map((k) => arr[k]);
    const sky = percentile(pick(G.L), 0.3);
    const skyMed = percentile(pick(G.L), 0.5);
    const sigma = Math.max(1e-4, 1.4826 * percentile(pick(G.L).filter((v) => v <= skyMed).map((v) => Math.abs(v - sky)), 0.5));
    const skyC = [percentile(pick(G.R), 0.3), percentile(pick(G.G), 0.3), percentile(pick(G.B), 0.3)];
    const inner = [];
    for (let k = 0; k < N; k++) if (rho[k] < 1 && G.valid[k]) inner.push(G.L[k]);
    const peak = percentile(inner, 0.98);
    if (!inner.length || (peak - sky) / sigma < THRESHOLDS.minContrastSigma) {
      res.diagnostics.push(`${title}: non si distingue dal cielo in questa foto.`);
      return res;
    }

    // Contorno: luce collegata al centro sopra la soglia.
    const halo = partial ? { L: G.L, star: new Uint8Array(N), n: 0 } : withoutHalos(G, rho, sky, sigma, rPx / cell);
    const seeds = []; for (let k = 0; k < N; k++) if (rho[k] < 0.5) seeds.push(k);
    const thr = sky + Math.max(THRESHOLDS.shellSigma * sigma, THRESHOLDS.shellFrac * (peak - sky));
    const lit = (max) => { const m = new Uint8Array(N); for (let k = 0; k < N; k++) if (halo.L[k] > thr && !halo.star[k] && G.valid[k] && rho[k] < max) m[k] = 1; return m; };
    // Con una parte sola non c'è un centro da cui partire: si tengono i filamenti più estesi.
    let shell = partial ? largeParts(lit(THRESHOLDS.maxRho), G) : grow(lit(THRESHOLDS.maxRho), G, seeds);
    // Se la luce collegata continua ben oltre le misure di catalogo, si confonde con quella di altre
    // nebulose: si tolgono le sporgenze che proseguono là fuori. Il contorno resta indicativo e il report lo dice.
    let mixed = false;
    if (!partial) {
      let n = 0; let out = 0;
      for (let k = 0; k < N; k++) if (shell[k]) { n++; if (rho[k] > THRESHOLDS.edgeRho) out++; }
      mixed = out > THRESHOLDS.outFrac * n;
    }
    if (mixed) {
      const all = grow(lit(Infinity), G, seeds); const beyond = new Uint8Array(N);
      for (let k = 0; k < N; k++) if (all[k] && rho[k] > 1) beyond[k] = 1;
      const done = new Uint8Array(N); shell = new Uint8Array(N); let cut = 0;
      for (let k = 0; k < N; k++) {
        if (all[k] && rho[k] <= 1) shell[k] = 1;
        if (!beyond[k] || done[k]) continue;
        const part = grow(beyond, G, [k]); let n = 0; let out = 0;
        for (let j = k; j < N; j++) if (part[j]) { done[j] = 1; n++; if (rho[j] > THRESHOLDS.edgeRho) out++; }
        if (out > THRESHOLDS.foreign * n) { cut++; continue; }
        for (let j = k; j < N; j++) if (part[j] && rho[j] <= THRESHOLDS.edgeRho) shell[j] = 1;
      }
      shell = filled(grow(shell, G, seeds), G);
      res.diagnostics.push(`${title}: la luce continua oltre le misure di catalogo, ${cut === 1 ? 'tolta una sporgenza' : `tolte ${cut} sporgenze`}; contorno indicativo.`);
    }
    if (halo.n) res.diagnostics.push(`${title}: tolto l'alone di ${halo.n} ${halo.n === 1 ? 'stella luminosa' : 'stelle luminose'}.`);
    const shellCells = shell.reduce((s, b) => s + b, 0);
    if (shellCells < (partial ? THRESHOLDS.partialMinFrac * N : 12)) {
      res.diagnostics.push(`${title}: la nebulosa non si distingue in questa foto.`);
      return res;
    }
    res.visible = true;
    const E = moments(shell, G);
    const loops = outline(shell, G);
    const measuredArcmin = (2 * E.a * o.radiusArcsec) / rPx / 60;

    // Bassa e alta ionizzazione (non nelle foto monocromatiche).
    const mono = img.channels.length < 3;
    const pal = mono ? 'mono' : (['sho', 'hoo', 'soo'].includes(input.palette) ? input.palette : 'rgb');
    const ch = channels(pal);
    const low = new Uint8Array(N); const high = new Uint8Array(N);
    let strata = null;
    if (!mono) {
      const rhoE = (k) => {
        if (partial) return rho[k]; // distanza dal centro vero del resto, fuori dalla foto
        const dx = cellX(G, k) - E.x; const dy = cellY(G, k) - E.y;
        const u = dx * Math.cos(E.ang) + dy * Math.sin(E.ang); const v = -dx * Math.sin(E.ang) + dy * Math.cos(E.ang);
        return Math.hypot(u / E.a, v / E.b);
      };
      const rl = []; const rh = [];
      const floor = THRESHOLDS.colorSigma * sigma;
      for (let k = 0; k < N; k++) {
        if (!shell[k] || G.sat[k]) continue;
        const r = G.R[k] - skyC[0]; const g = G.G[k] - skyC[1]; const b = G.B[k] - skyC[2];
        const lo = ch.low(r, g, b); const hi = ch.high(r, g, b);
        if (lo > THRESHOLDS.lowOverHigh * hi && lo > floor) { low[k] = 1; rl.push(rhoE(k)); } else if (hi >= THRESHOLDS.highOverLow * lo && hi > floor) { high[k] = 1; rh.push(rhoE(k)); }
      }
      strata = { fl: rl.length / shellCells, fh: rh.length / shellCells,
        lowMed: rl.length ? percentile(rl, 0.5) : null, highMed: rh.length ? percentile(rh, 0.5) : null };
      if (strata.fl >= THRESHOLDS.strataMinFrac && strata.fh >= THRESHOLDS.strataMinFrac) {
        const d = strata.highMed - strata.lowMed;
        strata.verdict = d >= THRESHOLDS.strataDiff ? 'ossigeno-esterno' : d <= -THRESHOLDS.strataDiff ? 'ossigeno-interno' : 'misto';
      } else strata.verdict = 'poco';
      res.diagnostics.push(`${title}: bassa ionizzazione ${pct(strata.fl)} (raggio ${strata.lowMed ? fmt(strata.lowMed, 2) : '–'}), OIII ${pct(strata.fh)} (raggio ${strata.highMed ? fmt(strata.highMed, 2) : '–'}).`);
    }

    // Pulsar (solo se nota dalla letteratura).
    const ps = o.pulsar;
    const psP = ps ? wcs.skyToPixel(ps.raDeg, ps.decDeg) : null;
    const psIn = psP && psP.x >= box.x0 && psP.y >= box.y0 && psP.x < box.x1 && psP.y < box.y1;
    const psSeen = psIn ? starVisible(img, psP) : null;
    const filledByPulsar = o.snrType === 'F'; // la luce della pulsar riempie tutta la nebulosa

    /* ----------------------------- Livelli ----------------------------- */
    const flat = loops.map((l) => l.flat());
    res.layers.nome.push({ type: 'outline', paths: flat, color: '#e8ecf6' });
    let top = null;
    for (const l of loops) for (const [x, y] of l) if (!top || x - y > top[0] - top[1]) top = [x, y];
    top = top || [c.x + rPx, c.y - rPx];
    res.layers.nome.push({ type: 'label', x: top[0] + 10, y: top[1], title: `${title}${o.commonName ? ' · ' + o.commonName : ''}`,
      subtitle: `resto di supernova${o.snrTypeText ? ` ${o.snrTypeText}${o.snrTypeUncertain ? ' (tipo incerto)' : ''}` : ''}`, tone: 'supernova' });
    const lowMask = cropMask(low, G); const highMask = cropMask(high, G);
    if (lowMask) res.layers.ionizzata.push({ type: 'mask', ...lowMask, indicative: !img.linear });
    if (highMask) res.layers.strati.push({ type: 'mask', ...highMask, indicative: !img.linear });
    if (filledByPulsar && flat.length) {
      // Schema: alone che riempie il contorno, più intenso verso la pulsar (o il centro).
      const cx = psIn ? psP.x : E.x; const cy = psIn ? psP.y : E.y;
      let far = 0;
      for (const l of loops) for (const [x, y] of l) far = Math.max(far, Math.hypot(x - cx, y - cy));
      res.layers.sincrotrone.push({ type: 'glow', paths: [flat.reduce((a, b) => (b.length > a.length ? b : a))], cx, cy, r: far, color: '#d7c8ff' });
      let lb = null;
      for (const l of loops) for (const [x, y] of l) if (!lb || x + y > lb[0] + lb[1]) lb = [x, y];
      if (lb) res.layers.sincrotrone.push({ type: 'label', x: lb[0] + 8, y: lb[1], title: 'luce di sincrotrone (schema)', subtitle: 'più intensa verso la pulsar' });
    }
    if (psIn) {
      res.layers.stelle.push({ type: 'circle', x: psP.x, y: psP.y, r: Math.max(6, Math.min(12, rPx * 0.04)), main: true, status: psSeen ? undefined : 'unverified' });
      res.layers.stelle.push({ type: 'label', x: psP.x + 14, y: psP.y + 10, title: 'pulsar', subtitle: `stella di neutroni, ${ps.perSecond} giri al secondo` });
    }
    res.refs.push({ text: title, x: E.x, y: E.y, r: E.a });
    // Parti con un nome proprio dentro la foto (es. NGC 6960, il Velo Ovest).
    const named = (o.parts || []).filter((q) => wcs.contains(q.raDeg, q.decDeg, 0)).map((q) => ({ ...q, p: wcs.skyToPixel(q.raDeg, q.decDeg) }));
    for (const q of named) {
      res.layers.nome.push({ type: 'label', x: q.p.x, y: q.p.y, title: q.name, subtitle: q.label, tone: 'supernova' });
      res.refs.push({ text: q.name, x: q.p.x, y: q.p.y, r: Math.min(img.width, img.height) * 0.15 });
    }
    if (psIn) res.refs.push({ text: ps.name, x: psP.x, y: psP.y, r: 12 });

    /* ----------------------------- Report ------------------------------ */
    const C = input.colors;
    const lines = paletteLines(C);
    const lowWord = C.hasH && !C.hasS && C.mode === 'lines' ? 'l\'idrogeno' : C.hasS && !C.hasH && C.mode === 'lines' ? 'lo zolfo' : 'idrogeno e zolfo';
    const now = new Date().getFullYear();
    const area = partial ? 'della parte inquadrata' : 'della nebulosa';
    let cosa = 'Un resto di supernova è ciò che rimane dell\'esplosione di una stella: il materiale espulso, che parte a migliaia di km/s e poi rallenta, e il gas interstellare che incontra.';
    if (o.year && !o.yearUncertain) {
      cosa += ` ${title} è il resto della supernova del ${o.year}${HISTORY[o.year] ? `, ${HISTORY[o.year]}` : ''}.`;
    } else if (o.year) {
      cosa += ` Il catalogo lo associa alla supernova del ${o.year}, ma l'associazione è discussa.`;
    }
    if (o.snrType === 'F') cosa += ' Il catalogo di Green lo classifica «a riempimento centrale»: la luce non viene solo dal bordo ma da tutta la nebulosa, che riceve energia da una pulsar, la stella di neutroni rimasta dall\'esplosione.';
    else if (o.snrType === 'S') cosa += ' Il catalogo di Green lo classifica «a guscio»: si vede soprattutto il bordo, dove l\'onda d\'urto dell\'esplosione avanza nel gas interstellare.';
    else if (o.snrType === 'C') cosa += ' Il catalogo di Green lo classifica «composito»: oltre al guscio dell\'onda d\'urto c\'è, in una zona interna, luce prodotta da una stella di neutroni.';
    if (o.age) cosa += ` La stella è esplosa ${o.age.text} (${o.age.ref}).`;
    if (partial) {
      cosa += ` Questa foto ne mostra solo una parte: il resto intero è molto più grande dell'inquadratura (${fmt(o.majorArcmin)}′ × ${fmt(o.minorArcmin)}′, circa ${fmt(o.majorArcmin / 31, 0)} volte il diametro della Luna piena).`;
      if (named.length) cosa += ` Qui c'è ${named.map((q) => `${q.name}, ${q.label}`).join(' e ')}.`;
    }
    if (o.snrTypeUncertain) cosa += ' La classificazione è indicata come incerta.';
    res.report.push({ key: 'cosa', title: 'Cos\'è', text: cosa });

    if (o.snrType === 'C') {
      res.report.push({ key: 'sincrotrone', title: 'La stella di neutroni', text: `${o.compact ? o.compact.text
        : 'Un resto composito contiene di solito una stella di neutroni, il nucleo rimasto della stella esplosa. Le particelle che lancia producono luce di sincrotrone solo in una zona limitata, che si osserva soprattutto nelle onde radio e nei raggi X.'} ` +
        'Quello che vedi in questa foto è un\'altra cosa: sono i filamenti di gas accesi dall\'onda d\'urto.' });
      if (o.compact) res.sources.push(o.compact.ref);
    }
    if (filledByPulsar) {
      let t = ps
        ? `Al centro c'è una pulsar (${ps.name}), la stella di neutroni rimasta dall'esplosione: un oggetto di una ventina di km che ruota circa ${ps.perSecond} volte al secondo.`
        : 'In un resto di questo tipo l\'energia viene da una pulsar, la stella di neutroni rimasta dall\'esplosione. I dati interni di a.l. arcana lucis non ne indicano una precisa.';
      t += ' La pulsar lancia elettroni quasi alla velocità della luce che, spiraleggiando nel campo magnetico, emettono luce di sincrotrone: una luce continua, senza le righe dei singoli elementi, che riempie la nebulosa.';
      t += ' Il livello «Sincrotrone» è uno schema: riempie il contorno misurato ed è più intenso verso la pulsar. Dai colori non si separa in modo affidabile, perché ogni filtro ne lascia passare un poco e i canali vengono elaborati separatamente.';
      if (psIn) t += psSeen ? ` Nella foto la pulsar si distingue come una debole stellina nel punto indicato.` : ' Nel punto della pulsar non si distingue una stellina in questa foto.';
      res.report.push({ key: 'sincrotrone', title: 'La luce diffusa: la pulsar', text: t });
    }

    if (strata && strata.fl >= THRESHOLDS.strataMinFrac) {
      const share = `In questa foto ${lines.low} ${lines.lowPlural ? 'dominano' : 'domina'} ${nelPct(strata.fl)} ${area}.`;
      const t = o.filamentText ? `${o.filamentText} ${share}`
        : o.year && !o.yearUncertain && !filledByPulsar ? `I filamenti segnano l'onda d'urto che avanza nel gas. Questo è un resto giovane: l'urto è velocissimo e in molti punti il gas non ha ancora avuto il tempo di raffreddarsi, quindi brilla in modo diverso dai resti più vecchi e lo zolfo può essere debole. ${share}`
        : filledByPulsar && !ps ? `I filamenti sono materiale della stella esplosa o gas interstellare: in un resto di questo tipo possono essere accesi dalla luce della nebulosa della pulsar oppure dall'onda d'urto, e dalla foto non si distingue. ${share}`
        : filledByPulsar
        ? `I filamenti sono gli strati esterni della stella esplosa, spazzati e accesi dalla luce della nebulosa della pulsar, non da urti. ${share}`
        : `L'onda d'urto avanza nel gas a centinaia di km/s; dietro l'urto il gas compresso si raffredda e brilla nelle righe dell'idrogeno e dello zolfo. Uno zolfo intenso rispetto all'idrogeno ([SII]/H-alfa oltre circa 0,4) è la firma degli urti e distingue i resti di supernova dalle regioni HII, dove il gas è acceso dalla luce delle stelle. ${share}`;
      res.report.push({ key: 'filamenti', title: o.filamentText || (filledByPulsar && ps) ? 'I filamenti: la stella esplosa' : filledByPulsar ? 'I filamenti' : 'I filamenti: onde d\'urto', text: t });
    }

    if (strata && strata.fh >= THRESHOLDS.strataMinFrac) {
      let t = `${lines.high.charAt(0).toUpperCase()}${lines.high.slice(1)} domina ${nelPct(strata.fh)} ${area}`;
      if (strata.verdict === 'ossigeno-esterno') {
        t += `, più verso l'esterno (a ${fmt(strata.highMed, 2)} del raggio, contro ${fmt(strata.lowMed, 2)} per ${lowWord}).`;
        t += filledByPulsar && !ps ? '' : filledByPulsar
          ? ' È la «pelle» della nebulosa: la bolla della pulsar spinge un\'onda d\'urto di circa 150 km/s nel materiale espulso più esterno, e il gas che si raffredda dietro l\'urto brilla in [OIII] (Sankrit & Hester 1997).'
          : ' L\'ossigeno due volte ionizzato richiede urti più veloci di quelli che accendono solo idrogeno e zolfo.';
      } else if (strata.verdict === 'ossigeno-interno') {
        t += `, più verso l'interno (a ${fmt(strata.highMed, 2)} del raggio, contro ${fmt(strata.lowMed, 2)} per ${lowWord}).`;
      } else {
        t += `, mescolato ${{ 'l\'idrogeno': 'all\'idrogeno', 'lo zolfo': 'allo zolfo' }[lowWord] || 'a idrogeno e zolfo'} senza una separazione netta.`;
      }
      res.report.push({ key: 'ossigeno', title: 'L\'ossigeno', text: t });
    }

    if (mono) res.report.push({ key: 'colori', title: 'Che cosa mostra questa foto', text: `${C.text} Idrogeno, zolfo e ossigeno qui non si possono separare.` });
    else if (C.mode === 'broad' && C.text) res.report.push({ key: 'colori', title: 'Come è fatta questa foto', text: C.text });

    let dim = `Il catalogo di Green dà ${fmt(o.majorArcmin)}′ × ${fmt(o.minorArcmin)}′; ${partial ? 'la foto è troppo piccola per misurarlo tutto.' : `nella foto la nebulosa misura circa ${sig(measuredArcmin)}′ sull'asse maggiore.`}`;
    if (mixed) dim += ' Il contorno è indicativo: qui la luce del resto si confonde con quella di altre nebulose.';
    const d = o.distance;
    if (d) {
      const ly = d.pc * PC_TO_LY;
      const pcOf = (am) => (am * 60 / 206265) * d.pc;
      dim += ` A circa ${sig(ly)} anni luce (${fmt(d.pc)} parsec; ${d.source}, ${d.ref}) corrispondono a circa ${fmt(Math.round(pcOf(o.majorArcmin) * PC_TO_LY))} × ${fmt(Math.round(pcOf(o.minorArcmin) * PC_TO_LY))} anni luce.`;
      if (o.year && !o.yearUncertain) {
        const age = now - o.year;
        const rKm = (pcOf((o.majorArcmin + o.minorArcmin) / 2) / 2) * PC_KM;
        dim += ` In ${fmt(age)} anni il gas si è allontanato dal centro a una velocità media di circa ${sig(rKm / (age * YEAR_S))} km/s.`;
      }
    } else if (o.disputed) {
      dim += ` La distanza è discussa: gli studi danno valori tra ${sig(o.disputed.lo * PC_TO_LY)} e ${sig(o.disputed.hi * PC_TO_LY)} anni luce, quindi le dimensioni reali non si calcolano.`;
    } else {
      dim += ' La distanza non è nel catalogo interno di a.l. arcana lucis: le dimensioni reali non si calcolano.';
    }
    res.report.push({ key: 'dimensioni', title: 'Dimensioni', text: dim });

    if (filledByPulsar && ps && strata && strata.verdict === 'ossigeno-esterno') res.sources.push('Sankrit & Hester 1997, ApJ 491, 796 (bordo di [OIII])');
    if (d) res.sources.push(`Distanza: ${d.ref}`);
    return res;
  }

  /** Il cerchio del resto arriva dentro la foto? (centro fuori dall'inquadratura) */
  function touches(o, { img, wcs }) {
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    if (!c) return false;
    const dx = Math.max(0, -c.x, c.x - img.width); const dy = Math.max(0, -c.y, c.y - img.height);
    return Math.hypot(dx, dy) < wcs.arcsecToPixels(o.radiusArcsec);
  }

  /**
   * @param {Object} input { img, wcs, snr (main/local-catalog.supernovaRemnants), palette (legacy), colors (palette.js, describe) }
   * @returns {Array} un risultato per ogni resto con il centro nella foto, o di cui la foto mostra una parte
   */
  function analyze(input) {
    const { wcs } = input;
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    const base = (o) => ({
      region: { ...o, kind: 'supernova' },
      kind: 'supernova',
      visible: false,
      layers: { nome: [], stelle: [], ionizzata: [], strati: [], sincrotrone: [], getti: [], riflessa: [], forma: [], polvere: [], scala: [] },
      report: [],
      refs: [],
      sources: ['Green 2019, J. Astrophys. Astron. 40, 36 (catalogo dei resti di supernova, VizieR VII/284)'],
      diagnostics: [],
      shape: null,
      mainStar: null
    });
    return (input.snr || [])
      .filter((o) => wcs.contains(o.raDeg, o.decDeg, 0) || (o.filaments && touches(o, input)))
      .map((o) => analyzeOne(o, input, base))
      .sort((a, b) => (b.visible - a.visible) || (b.region.majorArcmin - a.region.majorArcmin));
  }

  return { THRESHOLDS, analyze };
});
