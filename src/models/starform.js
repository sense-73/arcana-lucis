/**
 * a.l. arcana lucis – src/models/starform.js
 *
 * Modello "Formazione stellare": gli oggetti Herbig-Haro (HH), nodi di gas che
 * brillano perché li colpisce il getto di una stella in formazione (onde d'urto),
 * non perché li illumina una stella calda.
 *
 * Cosa viene dal catalogo (data/oggetti-hh.json, Reipurth 1999, VizieR V/104):
 *  - posizione, regione e stella che lancia il getto;
 *  - distanza: misure moderne per le regioni principali (main/local-catalog.js),
 *    altrimenti la stima del catalogo, dichiarata come tale.
 *
 * Cosa si misura sulla foto, per ogni HH del catalogo:
 *  - un HH è "visibile" se entro ~10″ dalla posizione c'è una macchia compatta in
 *    cui il canale delle righe di bassa energia (H-alfa e [SII]) supera quello
 *    dell'ossigeno di almeno 5 volte il rumore attorno;
 *  - le stelle si scartano col colore: in una stella l'eccesso rosso è una piccola
 *    parte della luce (rapporto 0,2–0,5 nelle prove), in un HH è quasi tutta (≥ 0,85);
 *  - i gruppi estesi (HH 12) si misurano anche contro un fondo più lontano.
 *
 * Nelle foto in bianco e nero gli HH non si distinguono dalle stelle: non si
 * dichiarano visibili. Stesso formato di risultato degli altri modelli.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALStarForm = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const THRESHOLDS = {
    searchArcsec: 10,       // raggio di ricerca attorno alla posizione di catalogo (precisione + moto dei nodi)
    searchMinPx: 4,
    searchMaxPx: 15,
    blurPx: 1.2,            // sfocatura gaussiana prima della misura (rumore dei singoli pixel)
    ringGapPx: 6,           // anello del fondo vicino: da raggio di ricerca + 6 px…
    ringWidthPx: 13,        // …per 13 px
    farInner: 1.6,          // fondo lontano (gruppi estesi): da 1,6 a 2,4 volte il bordo dell'anello vicino
    farOuter: 2.4,
    minSigma: 5,            // eccesso minimo in unità di rumore del fondo
    noiseFloor: 0.002,      // rumore minimo (come in starVisible delle planetarie)
    minRedFraction: 0.85,   // eccesso rosso / aumento di luminosità: stelle 0,2–0,5, HH ≥ 0,85
    typicalKms: 200         // velocità tipica dei nodi per l'esempio sul moto proprio
  };

  const fmt = (x, d = 0) => Number(x).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' }).replace(/^-/, '−');
  /** Due cifre significative: 15.240 → 15.000, 0,143 → 0,14. */
  function sig(x, n = 2) {
    if (!Number.isFinite(x) || x === 0) return fmt(0);
    const p = Math.floor(Math.log10(Math.abs(x))) - n + 1;
    const v = Math.round(x / 10 ** p) * 10 ** p;
    return fmt(v, Math.max(0, -p));
  }
  const PC_TO_LY = 3.2616;
  const AU_PER_LY = 63241;

  /** Canale delle righe di bassa energia (H-alfa, [SII]) e canale dell'ossigeno, secondo la palette. */
  function channels(pal) {
    switch (pal) {
      case 'sho': return { low: (r, g) => (r + g) / 2, high: (r, g, b) => b };
      default: return { low: (r) => r, high: (r, g, b) => (g + b) / 2 };
    }
  }

  function median(a) {
    if (!a.length) return 0;
    const s = Float64Array.from(a).sort();
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /** Finestra quadrata attorno a (cx, cy), sfocata: eccesso rosso e luminosità. */
  function windowAt(img, cx, cy, half, ch) {
    const W = img.width; const H = img.height;
    const box = img.content || { x0: 0, y0: 0, x1: W, y1: H };
    const n = 2 * half + 1;
    const ex = new Float32Array(n * n); const lum = new Float32Array(n * n); const ok = new Uint8Array(n * n);
    const [R, G, B] = img.channels;
    for (let j = 0; j < n; j++) {
      const y = cy - half + j;
      for (let i = 0; i < n; i++) {
        const x = cx - half + i;
        if (x < box.x0 || y < box.y0 || x >= box.x1 || y >= box.y1) continue;
        const k = y * W + x;
        const r = R[k]; const g = G[k]; const b = B[k];
        ex[j * n + i] = ch.low(r, g, b) - ch.high(r, g, b);
        lum[j * n + i] = (r + g + b) / 3;
        ok[j * n + i] = 1;
      }
    }
    // Sfocatura gaussiana separabile, solo sui pixel validi.
    const s = THRESHOLDS.blurPx; const rad = Math.ceil(3 * s);
    const ker = []; for (let d = -rad; d <= rad; d++) ker.push(Math.exp(-(d * d) / (2 * s * s)));
    const blur = (src) => {
      const tmp = new Float32Array(n * n); const out = new Float32Array(n * n);
      for (const [a, b, horiz] of [[src, tmp, true], [tmp, out, false]]) {
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            let sum = 0; let w = 0;
            for (let d = -rad; d <= rad; d++) {
              const ii = horiz ? i + d : i; const jj = horiz ? j : j + d;
              if (ii < 0 || jj < 0 || ii >= n || jj >= n || !ok[jj * n + ii]) continue;
              sum += a[jj * n + ii] * ker[d + rad]; w += ker[d + rad];
            }
            b[j * n + i] = w ? sum / w : 0;
          }
        }
      }
      return out;
    };
    return { n, half, ex: blur(ex), lum: blur(lum), ok };
  }

  /** Misura un HH: eccesso rosso del picco contro il fondo vicino e contro quello lontano. */
  function measure(img, p, searchPx, ch) {
    const inner = searchPx + THRESHOLDS.ringGapPx;
    const outer = inner + THRESHOLDS.ringWidthPx;
    const farIn = Math.round(outer * THRESHOLDS.farInner);
    const farOut = Math.round(outer * THRESHOLDS.farOuter);
    const cx = Math.round(p.x); const cy = Math.round(p.y);
    const w = windowAt(img, cx, cy, farOut, ch);
    const { n, half } = w;
    let best = -Infinity; let bi = -1;
    const near = []; const nearL = []; const far = []; const farL = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (!w.ok[k]) continue;
        const r = Math.hypot(i - half, j - half);
        if (r <= searchPx) { if (w.ex[k] > best) { best = w.ex[k]; bi = k; } }
        else if (r >= inner && r <= outer) { near.push(w.ex[k]); nearL.push(w.lum[k]); }
        else if (r >= farIn && r <= farOut) { far.push(w.ex[k]); farL.push(w.lum[k]); }
      }
    }
    if (bi < 0 || near.length < 20) return null;
    const test = (bg, bgL) => {
      const m = median(bg);
      const mad = 1.4826 * median(bg.map((v) => Math.abs(v - m)));
      const e = best - m;
      const dl = w.lum[bi] - median(bgL);
      return { excess: e, sigma: e / Math.max(mad, THRESHOLDS.noiseFloor), redFraction: dl > 0 ? e / dl : Infinity };
    };
    const a = test(near, nearL);
    const b = far.length >= 40 ? test(far, farL) : null;
    // Esteso: l'anello vicino stesso è più rosso del fondo lontano (gruppi di nodi come HH 12).
    let extended = false;
    if (b) {
      const mf = median(far);
      const madF = 1.4826 * median(far.map((v) => Math.abs(v - mf)));
      extended = median(near) - mf > 3 * Math.max(madF, THRESHOLDS.noiseFloor);
    }
    const pass = (t) => t && t.excess > 0 && t.sigma >= THRESHOLDS.minSigma && t.redFraction >= THRESHOLDS.minRedFraction;
    const chosen = pass(a) ? a : pass(b) ? { ...b, far: true } : a;
    return {
      ...chosen,
      visible: pass(chosen),
      extended,
      x: cx - half + (bi % n),
      y: cy - half + Math.floor(bi / n)
    };
  }

  /** "HH 7–11" per numeri consecutivi, altrimenti "HH 4, 6". */
  function groupName(nums) {
    const s = [...nums].sort((a, b) => a - b);
    if (s.length === 1) return `HH ${s[0]}`;
    if (s.every((v, i) => i === 0 || v === s[i - 1] + 1)) return `HH ${s[0]}–${s[s.length - 1]}`;
    return `HH ${s.join(', ')}`;
  }

  /** Elenco in italiano: "A", "A e B", "A, B e C". */
  const andList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);

  function colorText(C, mono) {
    if (mono) return null;
    switch (C.key) {
      case 'sho': return 'Nella palette SHO lo zolfo ionizzato ([SII], canale rosso) e l\'idrogeno (H-alfa, canale verde) sono entrambi forti negli urti, per questo gli HH appaiono arancio-gialli. Uno zolfo così intenso rispetto all\'idrogeno è la firma degli urti: nel gas acceso dalla luce delle stelle calde (regioni HII) l\'idrogeno domina nettamente.';
      case 'hoo': return 'Nella palette HOO l\'H-alfa è nel canale rosso e l\'ossigeno ([OIII]) nel verde-blu. Gli HH appaiono rossi perché gli urti dei getti di solito non sono abbastanza energetici da ionizzare due volte l\'ossigeno: brillano soprattutto in H-alfa.';
      case 'soo': return 'Nella palette SII-OIII lo zolfo ionizzato ([SII]) è nel canale rosso: gli HH, ricchi di zolfo, appaiono rossi. Uno zolfo così intenso è la firma degli urti: nel gas acceso dalla luce delle stelle calde l\'idrogeno domina e lo zolfo è più debole.';
      case 'hso': case 'hos': case 'quad': return `${C.text} Gli urti dei getti accendono soprattutto le righe di bassa energia, idrogeno e zolfo: per questo qui gli HH appaiono di colore ${C.lowColor}.`;
      default: return 'Gli urti accendono soprattutto la riga dell\'idrogeno (H-alfa) e quelle dello zolfo ionizzato ([SII]) e dell\'ossigeno neutro ([OI]), tutte nel rosso. Per questo nelle foto a colori gli HH sono grumi rossi, ben diversi dall\'azzurro della luce delle stelle riflessa dalla polvere.';
    }
  }

  function analyzeRegion(grp, input) {
    const { img, wcs } = input;
    const mono = !img.channels || img.channels.length < 3;
    const pal = ['sho', 'hoo', 'soo'].includes(input.palette) ? input.palette : 'rgb';
    const ch = channels(pal);
    const box = img.content || { x0: 0, y0: 0, x1: img.width, y1: img.height };
    const searchPx = Math.max(THRESHOLDS.searchMinPx, Math.min(THRESHOLDS.searchMaxPx, Math.round(wcs.arcsecToPixels(THRESHOLDS.searchArcsec))));
    const items = grp.items.map((o) => ({ o, p: wcs.skyToPixel(o.raDeg, o.decDeg) }))
      .filter(({ p }) => p.x >= box.x0 && p.y >= box.y0 && p.x < box.x1 && p.y < box.y1);
    const regionName = grp.region;
    const res = {
      region: { name: regionName, own: !!grp.own, commonName: 'oggetti Herbig-Haro', kind: 'formazione', distance: grp.distance,
        raDeg: null, decDeg: null, hhInField: items.length },
      kind: 'formazione',
      visible: false,
      layers: { nome: [], stelle: [], ionizzata: [], strati: [], getti: [], riflessa: [], forma: [], polvere: [], scala: [] },
      report: [],
      refs: [],
      sources: [
        'Reipurth 1999, General Catalogue of Herbig-Haro Objects, 2nd ed. (VizieR V/104): posizioni, regioni, stelle che lanciano i getti',
        'Herbig 1951, ApJ 113, 697; Haro 1952, ApJ 115, 572 (scoperta)'
      ].concat(grp.distance && grp.distance.modern ? [`Distanza: ${(grp.distance.refs || [grp.distance.ref]).join('; ')}`] : []),
      diagnostics: [],
      shape: null,
      mainStar: null
    };
    if (!items.length) return res;
    if (mono) {
      res.diagnostics.push(`${regionName}: ${input.colors.mode === 'mono' ? 'la foto contiene una sola luce' : 'i colori della foto non sono interpretati'}, quindi gli oggetti HH non si distinguono dalle stelle.`);
      return res;
    }
    const seen = [];
    for (const it of items) {
      const m = measure(img, it.p, searchPx, ch);
      if (m && m.visible) seen.push({ ...it, m });
    }
    if (!seen.length) {
      res.diagnostics.push(`${regionName}: ${items.length === 1 ? 'un oggetto HH nel campo, non si distingue' : `${items.length} oggetti HH nel campo, nessuno si distingue`} in questa foto.`);
      return res;
    }
    res.visible = true;

    // Gruppi: stessa stella che lancia il getto; gli altri uno per uno.
    const bySource = new Map();
    const groups = [];
    for (const s of seen) {
      if (s.o.source) {
        if (!bySource.has(s.o.source)) { const g = { source: s.o.source, members: [] }; bySource.set(s.o.source, g); groups.push(g); }
        bySource.get(s.o.source).members.push(s);
      } else groups.push({ source: null, members: [s] });
    }
    for (const g of groups) {
      g.name = groupName(g.members.map((s) => s.o.num));
      g.x = g.members.reduce((a, s) => a + s.m.x, 0) / g.members.length;
      g.y = g.members.reduce((a, s) => a + s.m.y, 0) / g.members.length;
      // Un HH esteso (anello vicino già più rosso del fondo lontano) occupa almeno l'anello vicino.
      const own = (s) => (s.m.extended ? searchPx + THRESHOLDS.ringGapPx + THRESHOLDS.ringWidthPx : searchPx + 2);
      g.r = Math.max(...g.members.map((s) => Math.hypot(s.m.x - g.x, s.m.y - g.y) + own(s)));
      // Estensione sul cielo (posizioni di catalogo), per le dimensioni nel report.
      let ext = 0;
      for (const a of g.members) for (const b of g.members) ext = Math.max(ext, Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y));
      g.extArcsec = ext / wcs.arcsecToPixels(1);
    }
    groups.sort((a, b) => b.members.length - a.members.length || a.members[0].o.num - b.members[0].o.num);

    // Regione: cerchio che comprende i gruppi visibili.
    const cx = groups.reduce((a, g) => a + g.x, 0) / groups.length;
    const cy = groups.reduce((a, g) => a + g.y, 0) / groups.length;
    const rr = Math.max(...groups.map((g) => Math.hypot(g.x - cx, g.y - cy) + g.r));
    const sky = wcs.pixelToSky(cx, cy);
    res.region.raDeg = sky.raDeg; res.region.decDeg = sky.decDeg;
    res.refs.push({ text: regionName, x: cx, y: cy, r: rr });

    /* ----------------------------- Livelli ----------------------------- */
    // Nessuna etichetta della regione: il nome compare già sulla nebulosa e ogni getto ha la sua.
    for (const g of groups) {
      res.layers.getti.push({ type: 'circle', x: g.x, y: g.y, r: g.r, main: g.members.length > 1 });
      res.layers.getti.push({ type: 'label', x: g.x + g.r + 6, y: g.y + 4, title: g.name, subtitle: g.source ? `getto lanciato da ${g.source}` : undefined });
      res.refs.push({ text: g.name, x: g.x, y: g.y, r: g.r });
    }

    /* ----------------------------- Report ------------------------------ */
    res.report.push({ key: 'cosa', title: 'Getti di stelle in formazione', text:
      'Gli oggetti Herbig-Haro (HH) sono nodi di gas che brillano perché un getto li colpisce, di solito non perché una stella calda li illumina. ' +
      'Una stella in formazione, ancora avvolta nella nube di gas e polvere da cui nasce, lancia due getti opposti lungo l\'asse di rotazione del disco che la circonda, a centinaia di km/s. ' +
      'Dove il getto urta il gas più lento si forma un\'onda d\'urto che scalda il gas e lo fa brillare. ' +
      'I primi furono descritti, indipendentemente, da George Herbig (1951) e Guillermo Haro (1952).' });

    const sourced = groups.filter((g) => g.source);
    const loose = groups.filter((g) => !g.source);
    const parts = sourced.map((g) => `${g.name} (${g.members.length > 1 ? 'nodi del getto' : 'getto'} di ${g.source})`);
    if (loose.length) {
      const names = andList(loose.map((g) => g.name));
      parts.push(sourced.length ? `${names}, di cui il catalogo non indica la stella di origine` : names);
    }
    const nSeen = seen.length;
    const nOther = items.length - nSeen;
    res.report.push({ key: 'foto', title: 'Cosa si vede in questa foto', text:
      `Il catalogo di Reipurth (1999) indica ${items.length === 1 ? 'un oggetto HH' : `${items.length} oggetti HH`}${grp.own ? '' : ` di ${regionName}`} dentro l'inquadratura. ` +
      `In questa foto ${nSeen === 1 ? 'se ne distingue uno' : `se ne distinguono ${nSeen}`} come ${nSeen === 1 ? 'macchia compatta' : 'macchie compatte'} del colore delle righe di urto: ${parts.join('; ')}.` +
      (nOther > 0 ? ` ${nOther === 1 ? 'L\'altro è troppo debole' : `Gli altri ${nOther} sono troppo deboli`} a questa esposizione o ${nOther === 1 ? 'nascosto' : 'nascosti'} dalla polvere.` : '') +
      (sourced.length ? ` ${sourced.length === 1 ? 'La stella che lancia il getto è' : 'Le stelle che lanciano i getti sono'} di solito ancora ${sourced.length === 1 ? 'immersa' : 'immerse'} nella polvere della nube: nella foto si vedono i getti, non le stelle.` : '') });

    const ct = colorText(input.colors, mono);
    if (ct) res.report.push({ key: 'colori', title: 'Perché hanno questo colore', text: ct });

    const d = grp.distance;
    if (d && d.pc) {
      const ly = d.pc * PC_TO_LY;
      const pm = THRESHOLDS.typicalKms / (4.74 * d.pc); // secondi d'arco all'anno
      const px10 = wcs.arcsecToPixels(pm * 10);
      res.report.push({ key: 'moto', title: 'Nodi in movimento', text:
        `I nodi HH si spostano davvero nel cielo. A questa distanza, un nodo che viaggia a ${THRESHOLDS.typicalKms} km/s (valore tipico) si sposta di circa ${sig(pm)}″ all'anno` +
        (px10 >= 0.5 ? `, cioè circa ${sig(px10, 1)} pixel in dieci anni in questa foto.` : '.') +
        ' Confrontando foto della stessa zona riprese a distanza di anni si misura il moto dei getti.' });

      // Il testo dice solo ciò che grafico e tabella (report/gruppi.js, distance) non dicono.
      const pcText = (v) => fmt(v, v % 1 ? 1 : 0); const num = d.err ? ` ± ${pcText(d.err)}` : '';
      const est = (d.stime || []).map(([who, year, pc, err, on], k) => ({ who: `${who}, ${year}`, pc, err, on, used: k === 0 }));
      if (d.host) est.push({ who: d.near || d.host, pc: Math.round(d.pc * 10) / 10, err: d.err ? Math.round(d.err * 10) / 10 : 0, on: d.source, used: true });
      const old = d.modern ? d.catalogPc : null;
      if (old) est.push({ who: 'Catalogo HH, 1999', pc: old, err: 0, on: 'stima senza incertezza', old: true });
      const text = d.what || (d.host ? `${regionName} è nella stessa zona di ${d.host}: vale la distanza della nebulosa.`
        : d.modern ? `Misurata con ${d.source}.` : `È la stima del catalogo HH del 1999${d.uncertain ? ', che la segnala come incerta' : ''}: le misure moderne potrebbero differire.`);
      const how = d.modern ? [d.host ? `Distanza della nebulosa: ${d.source}. È compatibile con la vecchia stima di ${regionName}.` : `La distanza usata è misurata con ${d.source}.${d.note ? ` ${d.note}` : ''}`,
        old ? 'La stima del 1999 non ha un\'incertezza pubblicata.' : ''].filter(Boolean).join(' ') : '';
      res.report.push({ key: 'distanza', title: 'Distanza', text,
        dist: { big: `circa ${sig(ly, d.modern ? 3 : 2)} anni luce`, small: `${pcText(Math.round(d.pc * 10) / 10)}${num} parsec`, est, how } });
      const big = groups.find((g) => g.members.length > 1 && g.extArcsec > 0);
      if (big) {
        const au = big.extArcsec * d.pc;
        res.report.push({ key: 'dimensioni', title: 'Dimensioni', text: `La catena ${big.name} si estende per circa ${sig(big.extArcsec)}″, cioè circa ${sig(au)} volte la distanza tra la Terra e il Sole (${sig(au / AU_PER_LY)} anni luce).` });
      }
    }
    return res;
  }

  /**
   * @param {Object} input { img, wcs, herbigHaro (main/local-catalog.herbigHaro), palette (legacy), colors (palette.js, describe) }
   * @returns {Array} un risultato per ogni regione con oggetti HH dentro la foto
   */
  function analyze(input) {
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    return (input.herbigHaro || [])
      .map((g) => analyzeRegion(g, input))
      .filter((r) => r.region.hhInField > 0)
      .sort((a, b) => (b.visible - a.visible) || (b.region.hhInField - a.region.hhInField));
  }

  return { THRESHOLDS, analyze, measure, channels };
});
