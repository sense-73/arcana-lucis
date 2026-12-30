/**
 * a.l. arcana lucis – src/core/palette.js
 *
 * Come è stata ripresa la foto e che cosa c'è in ogni canale.
 *  - LIGHTS, FILTERS, COMBOS: luci raccolte, filtri (elenco di AstroDashboard PRO) e combinazioni;
 *  - describe(colors): per i modelli, quale luce c'è in ogni canale e che cosa si può dire;
 *  - view(img, C): l'immagine da dare ai modelli. Quando i colori non si interpretano
 *    ("Non lo so", palette dinamiche, un solo filtro) è la sola luminosità;
 *  - deduce(): analisi preliminare. Propone o avvisa, non decide mai da sola.
 *
 * colors = { tipo: 'rgb'|'nb'|'no', comb, stelle: 'rgb'|'nb'|'no', luci: [...], filtro }
 * Funziona nel browser (window.ALPalette) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALPalette = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIGHTS = ['RGB', 'L', 'IR', 'Hα', 'OIII', 'SII'];
  const HO = ['Hα', 'OIII']; const SO = ['SII', 'OIII']; const HOS = ['Hα', 'OIII', 'SII'];

  /** [gruppo, luci, combinazione naturale, modelli] */
  const FILTERS = [
    ['Dual band Hα + OIII', HO, 'hoo', ['Optolong L-eXtreme', 'Optolong L-Ultimate', 'Optolong L-eNhance', 'Antlia ALP-T', 'IDAS NBZ', 'Altair DualBand Ultra', 'Svbony SV220', 'Askar ColourMagic C1', 'Askar ColourMagic D1', 'Askar ColourMagic E1', 'Altro dual band Hα + OIII']],
    ['Dual band SII + OIII', SO, 'soo', ['Optolong L-Synergy', 'Antlia ALP-T SII+OIII', 'Altair DualBand Ultra OIII+SII', 'Altair DualBand OIII+SII', 'Svbony SV220 SII+OIII', 'Askar ColourMagic C2', 'Askar ColourMagic D2', 'Askar ColourMagic E2', 'Altro dual band SII + OIII']],
    ['Due dual band insieme', HOS, 'sho', ['Hα-OIII più SII-OIII']],
    ['Quad band a righe', HOS, 'quad', ['Altair QuadBand', 'Triad Ultra']],
    ['Antinquinamento a banda larga', ['RGB'], 'rgb', ['Optolong L-Quad Enhance', 'Antlia Quad Band', 'Optolong L-Pro', 'IDAS LPS-D1']]
  ];

  const rgbCh = ['rosso', 'verde', 'blu'];
  /** key, tipo, nome, luci necessarie, contenuto dei canali (null: non si legge) */
  const COMBOS = [
    { key: 'rgb', tipo: 'rgb', name: 'RGB', need: ['RGB'], ch: rgbCh },
    { key: 'lrgb', tipo: 'rgb', name: 'LRGB', need: ['RGB', 'L'], ch: rgbCh },
    { key: 'rgbha', tipo: 'rgb', name: 'RGB + Hα', need: ['RGB', 'Hα'], ch: ['rosso + Hα', 'verde', 'blu'] },
    { key: 'rgbhoo', tipo: 'rgb', name: 'RGB + HaOIII', need: ['RGB', ...HO], ch: ['rosso + Hα', 'verde + OIII', 'blu + OIII'] },
    { key: 'rgbsoo', tipo: 'rgb', name: 'RGB + SIIOIII', need: ['RGB', ...SO], ch: ['rosso + SII', 'verde + OIII', 'blu + OIII'] },
    { key: 'rgbsho', tipo: 'rgb', name: 'RGB + SHO', need: ['RGB', ...HOS], ch: ['rosso + Hα + SII', 'verde + OIII', 'blu + OIII'] },
    { key: 'rgbir', tipo: 'rgb', name: 'RGB + IR (nel rosso)', need: ['RGB', 'IR'], ch: ['rosso + IR', 'verde', 'blu'] },
    { key: 'irrgb', tipo: 'rgb', name: 'RGB + IR (come luminanza)', need: ['RGB', 'IR'], ch: rgbCh },
    { key: 'l', tipo: 'rgb', name: 'Solo luminanza (grigio)', need: ['L'], ch: ['L', 'L', 'L'] },
    { key: 'hoo', tipo: 'nb', name: 'HOO', need: HO, ch: ['Hα', 'OIII', 'OIII'] },
    { key: 'soo', tipo: 'nb', name: 'SOO', need: SO, ch: ['SII', 'OIII', 'OIII'] },
    { key: 'sho', tipo: 'nb', name: 'SHO (Hubble)', need: HOS, ch: ['SII', 'Hα', 'OIII'] },
    { key: 'hso', tipo: 'nb', name: 'HSO', need: HOS, ch: ['Hα', 'SII', 'OIII'] },
    { key: 'hos', tipo: 'nb', name: 'HOS', need: HOS, ch: ['Hα', 'OIII', 'SII'] },
    { key: 'quad', tipo: 'nb', name: 'Quad band (colori della camera)', need: HOS, ch: ['Hα + SII', 'OIII + Hβ', 'OIII + Hβ'] },
    { key: 'sim', tipo: 'nb', name: 'Hubble simulata (da Hα e OIII)', need: HO, ch: null },
    { key: 'din', tipo: 'nb', name: 'Palette dinamica (es. Foraxx)', need: HO, ch: null },
    { key: 'ha', tipo: 'nb', name: 'Solo Hα (grigio)', need: ['Hα'], ch: ['Hα', 'Hα', 'Hα'] },
    { key: 'oiii', tipo: 'nb', name: 'Solo OIII (grigio)', need: ['OIII'], ch: ['OIII', 'OIII', 'OIII'] },
    { key: 'sii', tipo: 'nb', name: 'Solo SII (grigio)', need: ['SII'], ch: ['SII', 'SII', 'SII'] }
  ];
  const MONO = { l: 'la luminanza, cioè tutta la luce visibile', ha: 'l\'idrogeno (H-alfa)', oiii: 'l\'ossigeno due volte ionizzato (OIII)', sii: 'lo zolfo ionizzato (SII)' };
  const byKey = (k) => COMBOS.find((c) => c.key === k) || null;
  const UNKNOWN = { tipo: 'no', comb: null, stelle: 'nb', luci: [], filtro: '' };

  /** Una scelta completa dalla sola combinazione. */
  function make(key, stelle) {
    const c = byKey(key);
    if (!c) return { ...UNKNOWN };
    const luci = c.need.slice();
    if (c.tipo === 'nb' && stelle === 'rgb' && !luci.includes('RGB')) luci.push('RGB');
    return { tipo: c.tipo, comb: key, stelle: c.tipo === 'rgb' ? 'rgb' : stelle || 'nb', luci, filtro: '' };
  }

  function normalize(x) {
    const c = x && byKey(x.comb);
    if (!c || x.tipo !== c.tipo) return { ...UNKNOWN, luci: (x && Array.isArray(x.luci) ? x.luci : []).filter((l) => LIGHTS.includes(l)) };
    return { tipo: c.tipo, comb: c.key, stelle: c.tipo === 'rgb' ? 'rgb' : ['rgb', 'nb', 'no'].includes(x.stelle) ? x.stelle : 'nb',
      luci: LIGHTS.filter((l) => (x.luci || []).includes(l) || c.need.includes(l)), filtro: x.filtro || '' };
  }

  /** Analisi salvate prima di questa versione: 'rgb', 'hoo', 'sho', 'soo' o niente. */
  const fromLegacy = (p) => (['rgb', 'hoo', 'sho', 'soo'].includes(p) ? make(p) : { ...UNKNOWN });

  function label(colors) {
    const x = normalize(colors); const c = byKey(x.comb);
    if (!c) return 'non indicati';
    return c.name + (x.tipo === 'nb' && x.stelle !== 'nb' ? (x.stelle === 'rgb' ? ', stelle RGB' : ', senza stelle') : '');
  }

  /**
   * legacy: la disposizione dei canali che i modelli conoscono (hoo: riga bassa nel rosso, OIII in
   * verde e blu; sho: SII, H-alfa, OIII). order: come riordinare i canali per arrivarci.
   */
  const LINES = {
    hoo: { legacy: 'hoo', lowName: 'l\'idrogeno', plural: false, lowColor: 'rosso', highColor: 'verde-blu', text: 'Questa foto è una HOO: il rosso è idrogeno (H-alfa), il verde e il blu sono ossigeno due volte ionizzato (OIII).' },
    soo: { legacy: 'soo', lowName: 'lo zolfo', plural: false, lowColor: 'rosso', highColor: 'verde-blu', text: 'Questa foto è una SII-OIII: il rosso è zolfo ionizzato (SII), il verde e il blu sono ossigeno due volte ionizzato (OIII). L\'idrogeno non è stato ripreso.' },
    sho: { legacy: 'sho', lowName: 'zolfo e idrogeno', plural: true, lowColor: 'dorato o arancio', highColor: 'blu', text: 'Questa foto usa la palette SHO (Hubble). I colori sono falsi: zolfo (SII) nel rosso, idrogeno (H-alfa) nel verde, ossigeno due volte ionizzato (OIII) nel blu.' },
    hso: { legacy: 'sho', order: [1, 0, 2], lowName: 'idrogeno e zolfo', plural: true, lowColor: 'arancio-rosso', highColor: 'blu', text: 'Questa foto usa la palette HSO. I colori sono falsi: idrogeno (H-alfa) nel rosso, zolfo (SII) nel verde, ossigeno due volte ionizzato (OIII) nel blu.' },
    hos: { legacy: 'sho', order: [2, 0, 1], lowName: 'idrogeno e zolfo', plural: true, lowColor: 'rosso-magenta', highColor: 'verde', text: 'Questa foto usa la palette HOS. I colori sono falsi: idrogeno (H-alfa) nel rosso, ossigeno due volte ionizzato (OIII) nel verde, zolfo (SII) nel blu.' },
    quad: { legacy: 'hoo', lowName: 'idrogeno e zolfo', plural: true, lowColor: 'rosso', highColor: 'verde-blu', text: 'Questa foto è ripresa con un filtro quad band: nel rosso ci sono insieme idrogeno (H-alfa) e zolfo (SII), nel verde e nel blu ossigeno (OIII) e idrogeno H-beta.' }
  };

  /**
   * Che cosa possono leggere i modelli.
   * mode: 'broad' colori naturali; 'lines' una riga per canale; 'mono' una sola luce; 'none' colori non interpretati.
   */
  function describe(colors) {
    const x = normalize(colors); const c = byKey(x.comb); const k = x.comb;
    const base = { key: k, label: label(x), starless: x.tipo === 'nb' && x.stelle === 'no', starColors: x.tipo === 'rgb' && k !== 'l' || (x.tipo === 'nb' && x.stelle === 'rgb'),
      rgbStars: x.tipo === 'nb' && x.stelle === 'rgb', galaxyColors: false, reflection: false, oiiiHint: false, ir: false, hasH: false, hasS: false, hasO: false, line: null, legacy: 'rgb' };
    if (!c) return { ...base, mode: 'none', text: 'Non è indicato come è stata ripresa la foto, quindi a.l. arcana lucis non ne interpreta i colori.' };
    const has = { hasH: c.need.includes('Hα'), hasS: c.need.includes('SII'), hasO: c.need.includes('OIII') };
    if (k === 'sim') return { ...base, ...has, mode: 'none', text: 'Questa foto ha colori in stile Hubble ottenuti rimescolando solo idrogeno (H-alfa) e ossigeno (OIII): lo zolfo non è stato ripreso, e dai colori i due gas non si separano in modo affidabile.' };
    if (k === 'din') return { ...base, ...has, mode: 'none', text: 'Questa foto usa una palette dinamica, che mescola le righe in modo diverso da punto a punto: dai colori i gas non si separano.' };
    if (MONO[k]) return { ...base, ...has, mode: 'mono', line: k, text: `Questa foto contiene una sola luce, ${MONO[k]}: mostra dov'è più intensa, non i colori.` };
    if (LINES[k]) return { ...base, ...has, ...LINES[k], mode: 'lines' };
    // Colori naturali, eventualmente con righe o infrarosso aggiunti.
    const extra = {
      rgbha: 'Al rosso è stata aggiunta la luce dell\'idrogeno (H-alfa): le regioni HII risaltano più che in natura.',
      rgbhoo: 'Ai colori naturali sono state aggiunte le luci dell\'idrogeno (H-alfa, nel rosso) e dell\'ossigeno (OIII, nel verde e nel blu): le nebulose risaltano più che in natura.',
      rgbsoo: 'Ai colori naturali sono state aggiunte le luci dello zolfo (SII, nel rosso) e dell\'ossigeno (OIII, nel verde e nel blu): le nebulose risaltano più che in natura.',
      rgbsho: 'Ai colori naturali sono state aggiunte le luci di idrogeno e zolfo (entrambi nel rosso, quindi non separabili) e dell\'ossigeno (OIII, nel verde e nel blu).',
      rgbir: 'Al rosso è stata aggiunta luce infrarossa, che l\'occhio non vede: i rapporti tra i colori non sono naturali.',
      irrgb: 'La luminosità viene in parte dall\'infrarosso, che l\'occhio non vede: i colori restano indicativi.'
    }[k] || '';
    const pure = k === 'rgb' || k === 'lrgb';
    return { ...base, ...has, mode: 'broad', galaxyColors: pure, reflection: true, oiiiHint: ['rgbhoo', 'rgbsoo', 'rgbsho'].includes(k), ir: k === 'rgbir' || k === 'irrgb', text: extra,
      lp: /L-Quad|Quad Band|L-Pro|LPS/.test(x.filtro) };
  }

  /** Immagine per i modelli: canali nell'ordine che conoscono, oppure la sola luminosità se i colori non si interpretano. */
  function view(img, C) {
    if (img.channels.length < 3) return img;
    if (C.order) return { ...img, channels: C.order.map((i) => img.channels[i]) };
    if (C.mode === 'broad' || C.mode === 'lines') return img;
    const [r, g, b] = img.channels; const l = new Float32Array(r.length);
    for (let i = 0; i < l.length; i++) l[i] = (r[i] + g[i] + b[i]) / 3;
    return { ...img, channels: [l] };
  }

  /** Che cosa potrà dire il report: [[true|false, testo], …] (per il riquadro delle scelte). */
  function canSay(colors) {
    const C = describe(colors); const o = [[true, 'Nomi, forme, distanze, età']];
    if (C.mode === 'none') o.push([false, C.key ? 'Mappe dei singoli gas' : 'Colori e mappe dei gas: non interpretati']);
    else if (C.mode === 'mono') { o.push([C.line !== 'l', C.line === 'l' ? 'Mappe dei gas' : `Mappa di ${byKey(C.key).ch[0]}`]); o.push([false, 'Colori']); } else if (C.mode === 'lines') {
      const low = [C.hasH && 'Hα', C.hasS && 'SII'].filter(Boolean).join(' e ');
      o.push([true, `Mappa di ${low}${C.hasH && C.hasS ? ' insieme' : ''}`], [true, C.key === 'quad' ? 'Mappa di OIII e Hβ insieme' : 'Mappa di OIII']);
      if (!C.hasH) o.push([false, 'Idrogeno: non è in questa combinazione']);
      if (!C.hasS) o.push([false, 'Zolfo: non è in questa combinazione']);
    } else {
      o.push([true, 'Regioni HII, luce riflessa e polvere']);
      o.push([C.galaxyColors, C.galaxyColors ? `Colori misurati delle galassie${C.lp ? ', solo indicativi per il filtro' : ''}` : 'Colori misurati delle galassie: la luce aggiunta li altera']);
      if (C.oiiiHint) o.push([true, 'Zone di OIII, solo indicative']);
      if (C.ir) o.push([true, 'Avviso: l\'infrarosso attraversa meglio la polvere']);
    }
    if (C.mode === 'lines' || C.mode === 'none' && C.key) o.push([false, 'Luce riflessa e colori delle galassie']);
    if (C.key && C.mode !== 'mono') o.push([C.starColors, C.starless ? 'Colori delle stelle: sono state tolte' : 'Colori naturali delle stelle']);
    return o;
  }

  /* ---------------------- Analisi preliminare ----------------------- */

  const T = { grayDiff: 1.6 / 255, gold: 0.12, pink: -0.1, minCells: 60, nebSigma: 8, nebMin: 0.05, bright: 0.93, warm: 1.15 };

  /** I tre canali sono uguali? (al 99° percentile, su un campione) */
  function isGray(img) {
    if (img.channels.length < 3) return true;
    const [r, g, b] = img.channels; const step = Math.max(1, Math.floor(r.length / 100000)); let bad = 0; let n = 0;
    for (let i = 0; i < r.length; i += step) { n++; if (Math.max(Math.abs(r[i] - g[i]), Math.abs(g[i] - b[i])) > T.grayDiff) bad++; }
    return bad < 0.01 * n;
  }

  /** Filtro scritto nell'intestazione di un FITS a un canale. */
  function fromHeader(cards, planes) {
    const f = cards && typeof cards.FILTER === 'string' ? cards.FILTER.toUpperCase().replace(/[\s_-]/g, '') : '';
    if (!f || planes >= 3) return null;
    if (/^(H|HA|HALPHA|HΑ)(\d*NM)?$/.test(f)) return make('ha');
    if (/^(O|O3|OIII)(\d*NM)?$/.test(f)) return make('oiii');
    if (/^(S|S2|SII)(\d*NM)?$/.test(f)) return make('sii');
    if (/^(L|LUM|LUMINANCE|LUMINANZA|CLEAR)$/.test(f)) return make('l');
    return null;
  }

  /**
   * Colore del gas "caldo" (dove il rosso supera il blu) dentro le nebulose a emissione
   * del catalogo: mediana di (verde − blu) / rosso, a cielo sottratto. Rosa-rosso: negativo
   * (idrogeno in RGB o HOO). Dorato: positivo (stile Hubble).
   */
  function gasHue(G, discs) {
    const q = (a, p) => { const s = Float32Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
    const S = G.stat; const sky = [q(S.R, 0.25), q(S.G, 0.25), q(S.B, 0.25)]; const l0 = q(S.L, 0.25); const med = q(S.L, 0.5);
    const sg = 1.4826 * q(S.L.filter((v) => v <= med).map((v) => Math.abs(v - l0)), 0.5) + 0.003;
    const min = l0 + Math.max(T.nebSigma * sg, T.nebMin); const v = [];
    for (let k = 0; k < G.L.length; k++) {
      if (!G.valid[k] || !(G.L[k] > min) || G.L[k] > T.bright) continue;
      const x = (k % G.cols + 0.5) * G.cell; const y = (Math.floor(k / G.cols) + 0.5) * G.cell;
      if (!discs.some((d) => Math.hypot(x - d.x, y - d.y) <= d.r)) continue;
      const r = G.R[k] - sky[0]; const b = G.B[k] - sky[2];
      if (r > T.warm * b && r > 0.02) v.push((G.G[k] - sky[1] - b) / r);
    }
    return { cells: v.length, hue: v.length ? q(v, 0.5) : null };
  }

  const opt = (text, key, stelle) => ({ label: text, colors: make(key, stelle) });

  /**
   * @param {Object} p { img, colors, discs: [{x,y,r}] nebulose a emissione del catalogo, grids: () => fieldGrids(img) }
   * @returns {{kind: 'propose'|'ask'|'warn', text: string, options: Array}|null}
   */
  function deduce({ img, colors, discs = [], grids, catalogOk = true }) {
    const C = describe(colors); const known = C.mode !== 'none' || !!C.key;
    const gray = isGray(img);
    if (!known) {
      const h = fromHeader(img.fitsCards, img.channels.length);
      if (h) return { kind: 'propose', text: `Il file indica il filtro usato: ${label(h)}. È giusto?`, options: [{ label: 'Sì', colors: h }] };
      if (gray) return { kind: 'ask', text: 'La foto è in grigio: contiene una sola luce. Quale filtro hai usato?', options: [opt('Luminanza', 'l'), opt('Hα', 'ha'), opt('OIII', 'oiii'), opt('SII', 'sii')] };
      if (!catalogOk) return { kind: 'ask', text: 'Come è composta la foto? Senza i cataloghi a.l. arcana lucis non può proporre una risposta.', options: [opt('RGB', 'rgb'), opt('HOO', 'hoo'), opt('SHO', 'sho')] };
      if (!discs.length) return { kind: 'propose', text: 'Sembra una foto a colori naturali: nel campo non ci sono nebulose a emissione, quelle che di solito si riprendono a banda stretta. È giusto?', options: [opt('Sì, RGB', 'rgb')] };
      const m = gasHue(grids(), discs);
      if (m.cells >= T.minCells && m.hue >= T.gold) return { kind: 'ask', hue: m.hue, text: 'Sembra una foto in stile Hubble: il gas della nebulosa è dorato, mentre in natura è rosa-rosso. Hai ripreso anche lo zolfo (SII)?', options: [opt('Sì, SHO', 'sho'), opt('No, solo Hα e OIII', 'sim')] };
      if (m.cells >= T.minCells && m.hue <= T.pink) return { kind: 'ask', hue: m.hue, text: 'Il gas della nebulosa è rosa-rosso: può essere una foto a colori naturali oppure una HOO, e dai colori non si distinguono. Che filtro hai usato?', options: [opt('Nessuno (RGB)', 'rgb'), opt('Idrogeno-ossigeno (HOO)', 'hoo'), opt('Zolfo-ossigeno (SOO)', 'soo')] };
      return { kind: 'ask', hue: m.hue, text: 'Nel campo c\'è una nebulosa a emissione, ma dai colori non si capisce come è stata ripresa la foto. Com\'è composta?', options: [opt('RGB', 'rgb'), opt('HOO', 'hoo'), opt('SHO', 'sho')] };
    }
    if (gray && C.mode !== 'mono') return { kind: 'warn', text: `Hai indicato ${C.label}, ma i tre canali della foto sono identici: sembra una foto in grigio.`, options: [] };
    if (!gray && C.mode === 'mono') return { kind: 'warn', text: `Hai indicato ${C.label}, ma la foto è a colori.`, options: [] };
    if (discs.length && ['broad', 'lines'].includes(C.mode)) {
      const m = gasHue(grids(), discs);
      if (m.cells >= T.minCells) {
        if (m.hue >= 2 * T.gold && (C.mode === 'broad' || C.key === 'hoo' || C.key === 'soo')) return { kind: 'warn', hue: m.hue, text: `Hai indicato ${C.label}, ma il gas della nebulosa è dorato, come nelle foto in stile Hubble. Se la scelta è sbagliata, le spiegazioni dei colori lo saranno.`, options: [] };
        if (m.hue <= 2 * T.pink && C.key === 'sho') return { kind: 'warn', hue: m.hue, text: 'Hai indicato SHO, ma il gas della nebulosa è rosa-rosso, come nelle foto HOO o a colori naturali. Controlla la scelta.', options: [] };
      }
    }
    return null;
  }

  return { LIGHTS, FILTERS, COMBOS, UNKNOWN, make, normalize, fromLegacy, label, describe, view, canSay, isGray, fromHeader, gasHue, deduce, byKey };
});
