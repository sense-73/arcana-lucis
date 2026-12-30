/**
 * a.l. arcana lucis – src/core/image.js
 *
 * Apertura delle immagini e prime analisi sui pixel.
 *
 * Responsabilità:
 *  - aprire JPG e PNG (tramite le funzioni del browser), FITS e TIFF non compressi
 *    (lettori interni);
 *  - leggere i metadati utili: data e ora, coordinate di puntamento, nome
 *    dell'oggetto, focale, dimensione dei pixel, eventuale soluzione WCS già presente;
 *  - stimare fondo cielo e rumore;
 *  - individuare le stelle (centroidi), usate per confermare la convenzione
 *    delle righe in wcs.js e per il controllo di visibilità;
 *  - misurare una zona (luminosità, saturazione) per le regole del modello;
 *  - produrre un'immagine visualizzabile da un FITS lineare (stiramento automatico).
 *
 * Rappresentazione comune di un'immagine:
 *   {
 *     width, height,
 *     channels: [Float32Array, ...]  // 1 (mono) o 3 (R, G, B), valori 0..1,
 *                                    // righe dall'alto verso il basso (come il canvas)
 *     linear: boolean,               // true per i FITS non elaborati
 *     source: 'fits' | 'raster',      // i TIFF sono 'raster' (foto elaborate), con format: 'tiff'
 *     meta: { ... }                  // vedi emptyMeta()
 *   }
 *
 * Il modulo funziona nel browser (window.ALImage) e in Node per le prove;
 * l'apertura di JPG e PNG richiede le funzioni del browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALImage = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Metadati                                                            */
  /* ------------------------------------------------------------------ */

  function emptyMeta() {
    return {
      object: null,          // nome dell'oggetto, se indicato nel file
      date: null,            // stringa ISO
      dateIsUtc: false,      // EXIF registra l'ora locale della fotocamera, senza fuso
      raDeg: null,           // puntamento approssimativo (non la soluzione astrometrica)
      decDeg: null,
      focalLengthMm: null,
      pixelSizeUm: null,
      instrument: null,
      exposureS: null,
      wcs: null,             // soluzione già presente nel FITS, nel formato di main/astap.js
      text: {}               // altri testi trovati (EXIF, PNG)
    };
  }

  /** "05 35 17.3" (ore) → gradi. */
  function parseSexagesimalHours(s) {
    const v = parseSexagesimal(s);
    return v === null ? null : v * 15;
  }

  /** "-05 23 28" oppure "-05:23:28" → gradi (o ore, a seconda dell'uso). */
  function parseSexagesimal(s) {
    if (typeof s !== 'string') return null;
    const m = s.trim().match(/^([+-]?)(\d+(?:\.\d+)?)[\s:hd°]+(\d+(?:\.\d+)?)?[\s:m']*(\d+(?:\.\d+)?)?/i);
    if (!m) return null;
    const sign = m[1] === '-' ? -1 : 1;
    const v = Number(m[2]) + (Number(m[3] || 0) / 60) + (Number(m[4] || 0) / 3600);
    return Number.isFinite(v) ? sign * v : null;
  }

  /**
   * Stima l'altezza del campo in gradi dalla focale e dai pixel.
   * Utile come suggerimento per ASTAP (opzione -fov).
   */
  function estimateFovDeg(meta, heightPx) {
    if (!(meta && meta.focalLengthMm > 0 && meta.pixelSizeUm > 0 && heightPx > 0)) return null;
    const arcsecPerPixel = (206.265 * meta.pixelSizeUm) / meta.focalLengthMm;
    return (arcsecPerPixel * heightPx) / 3600;
  }

  /* ------------------------------------------------------------------ */
  /* EXIF (JPG)                                                          */
  /* ------------------------------------------------------------------ */

  const EXIF_TAGS = {
    0x010e: 'ImageDescription',
    0x010f: 'Make',
    0x0110: 'Model',
    0x0131: 'Software',
    0x0132: 'DateTime',
    0x8769: 'ExifIFD',
    0x829a: 'ExposureTime',
    0x9003: 'DateTimeOriginal',
    0x920a: 'FocalLength'
  };

  /** Legge i tag EXIF essenziali da un JPEG. Restituisce {} se assenti. */
  function readExif(bytes) {
    const out = {};
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.byteLength < 4 || dv.getUint16(0) !== 0xffd8) return out;

    let off = 2;
    while (off + 4 <= dv.byteLength) {
      const marker = dv.getUint16(off);
      const len = dv.getUint16(off + 2);
      if ((marker & 0xff00) !== 0xff00 || len < 2) break;
      if (marker === 0xffe1 && off + 10 <= dv.byteLength &&
          dv.getUint32(off + 4) === 0x45786966 && dv.getUint16(off + 8) === 0) { // "Exif\0\0"
        parseTiff(dv, off + 10, out);
        break;
      }
      if (marker === 0xffda) break; // inizio dei dati dell'immagine
      off += 2 + len;
    }
    return out;
  }

  function parseTiff(dv, tiff, out) {
    if (tiff + 8 > dv.byteLength) return;
    const order = dv.getUint16(tiff);
    const le = order === 0x4949; // "II" = little endian
    if (!le && order !== 0x4d4d) return;
    const u16 = (o) => dv.getUint16(o, le);
    const u32 = (o) => dv.getUint32(o, le);

    const readIfd = (ifdOff) => {
      const start = tiff + ifdOff;
      if (start + 2 > dv.byteLength) return;
      const n = u16(start);
      for (let i = 0; i < n; i++) {
        const e = start + 2 + i * 12;
        if (e + 12 > dv.byteLength) return;
        const tag = u16(e);
        const type = u16(e + 2);
        const count = u32(e + 4);
        const name = EXIF_TAGS[tag];
        if (!name) continue;
        const valOff = (type === 2 && count > 4) || (type === 5) ? tiff + u32(e + 8) : e + 8;
        if (name === 'ExifIFD') { readIfd(u32(e + 8)); continue; }
        if (type === 2) { // ASCII
          let s = '';
          for (let k = 0; k < count - 1 && valOff + k < dv.byteLength; k++) s += String.fromCharCode(dv.getUint8(valOff + k));
          out[name] = s.trim();
        } else if (type === 5 && valOff + 8 <= dv.byteLength) { // RATIONAL
          const den = u32(valOff + 4);
          out[name] = den ? u32(valOff) / den : null;
        } else if (type === 3) {
          out[name] = u16(e + 8);
        } else if (type === 4) {
          out[name] = u32(e + 8);
        }
      }
    };
    readIfd(u32(tiff + 4));
  }

  /** "2025:12:14 22:31:05" → "2025-12-14T22:31:05" (ora locale, senza fuso). */
  function exifDateToIso(s) {
    const m = typeof s === 'string' && s.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
  }

  /* ------------------------------------------------------------------ */
  /* Testi PNG (tEXt, iTXt)                                              */
  /* ------------------------------------------------------------------ */

  function readPngText(bytes) {
    const out = {};
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || sig.some((b, i) => bytes[i] !== b)) return out;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const latin1 = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += String.fromCharCode(bytes[i]); return s; };
    const utf8 = (a, b) => (typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-8').decode(bytes.subarray(a, b)) : latin1(a, b));

    let off = 8;
    while (off + 8 <= bytes.length) {
      const len = dv.getUint32(off);
      const type = latin1(off + 4, off + 8);
      const data = off + 8;
      if (data + len > bytes.length) break;
      if (type === 'tEXt') {
        const z = bytes.indexOf(0, data);
        if (z > data && z < data + len) out[latin1(data, z)] = latin1(z + 1, data + len);
      } else if (type === 'iTXt') {
        const z = bytes.indexOf(0, data);
        if (z > data && z < data + len && bytes[z + 1] === 0) { // solo testo non compresso
          const z2 = bytes.indexOf(0, z + 3);
          const z3 = z2 >= 0 ? bytes.indexOf(0, z2 + 1) : -1;
          if (z3 >= 0 && z3 < data + len) out[latin1(data, z)] = utf8(z3 + 1, data + len);
        }
      } else if (type === 'IEND') {
        break;
      }
      off = data + len + 4; // salta il CRC
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* FITS                                                                */
  /* ------------------------------------------------------------------ */

  /** Legge l'intestazione FITS; restituisce {cards, dataOffset}. */
  function readFitsHeader(bytes) {
    const cards = {};
    let off = 0;
    for (;;) {
      if (off + 2880 > bytes.length) throw new Error('File FITS incompleto o non valido.');
      let end = false;
      for (let i = 0; i < 36; i++) {
        let card = '';
        for (let k = 0; k < 80; k++) card += String.fromCharCode(bytes[off + i * 80 + k]);
        const key = card.slice(0, 8).trim();
        if (key === 'END') { end = true; break; }
        if (card.slice(8, 10) !== '= ' || !key) continue;
        cards[key] = parseFitsValue(card.slice(10));
      }
      off += 2880;
      if (end) break;
    }
    if (cards.SIMPLE !== true) throw new Error('Il file non è un FITS valido.');
    return { cards, dataOffset: off };
  }

  function parseFitsValue(raw) {
    const s = raw.trim();
    if (s.startsWith("'")) {
      const m = s.match(/^'((?:[^']|'')*)'/);
      return m ? m[1].replace(/''/g, "'").trim() : '';
    }
    const v = s.split('/')[0].trim();
    if (v === 'T') return true;
    if (v === 'F') return false;
    const n = Number(v.replace(/D/i, 'E'));
    return Number.isFinite(n) ? n : v;
  }

  /** Converte le parole chiave WCS di un FITS nel formato di main/astap.js. */
  function wcsFromFitsCards(c) {
    if (typeof c.CRVAL1 !== 'number' || typeof c.CRVAL2 !== 'number' ||
        typeof c.CRPIX1 !== 'number' || typeof c.CRPIX2 !== 'number') return null;
    const ctype1 = String(c.CTYPE1 || '');
    if (ctype1 && !/TAN/.test(ctype1)) return null; // solo proiezione gnomonica
    const isNum = (x) => typeof x === 'number';
    let cd;
    if ([c.CD1_1, c.CD1_2, c.CD2_1, c.CD2_2].some(isNum)) {
      // Forma CD: i termini assenti valgono 0.
      cd = [[c.CD1_1 || 0, c.CD1_2 || 0], [c.CD2_1 || 0, c.CD2_2 || 0]];
    } else if ([c.PC1_1, c.PC1_2, c.PC2_1, c.PC2_2].some(isNum)) {
      // Forma PC + CDELT: CDi_j = CDELTi · PCi_j (PC assente: matrice identità).
      const d1 = isNum(c.CDELT1) ? c.CDELT1 : 1;
      const d2 = isNum(c.CDELT2) ? c.CDELT2 : 1;
      const pc11 = isNum(c.PC1_1) ? c.PC1_1 : 1;
      const pc12 = isNum(c.PC1_2) ? c.PC1_2 : 0;
      const pc21 = isNum(c.PC2_1) ? c.PC2_1 : 0;
      const pc22 = isNum(c.PC2_2) ? c.PC2_2 : 1;
      cd = [[d1 * pc11, d1 * pc12], [d2 * pc21, d2 * pc22]];
    } else if (isNum(c.CDELT1) && isNum(c.CDELT2)) {
      // Forma CDELT + CROTA2 (convenzione AIPS).
      const rot = ((typeof c.CROTA2 === 'number' ? c.CROTA2 : 0) * Math.PI) / 180;
      cd = [
        [c.CDELT1 * Math.cos(rot), -c.CDELT2 * Math.sin(rot)],
        [c.CDELT1 * Math.sin(rot), c.CDELT2 * Math.cos(rot)]
      ];
    } else {
      return null;
    }
    return { crpix: [c.CRPIX1, c.CRPIX2], crval: [c.CRVAL1, c.CRVAL2], cd };
  }

  function metaFromFitsCards(c) {
    const meta = emptyMeta();
    meta.object = typeof c.OBJECT === 'string' && c.OBJECT ? c.OBJECT : null;
    if (typeof c['DATE-OBS'] === 'string' && c['DATE-OBS']) {
      meta.date = c['DATE-OBS'];
      meta.dateIsUtc = true; // la convenzione FITS prevede UTC
    }
    if (typeof c.RA === 'number' && typeof c.DEC === 'number') {
      meta.raDeg = c.RA;
      meta.decDeg = c.DEC;
    } else {
      meta.raDeg = parseSexagesimalHours(c.OBJCTRA);
      meta.decDeg = parseSexagesimal(c.OBJCTDEC);
    }
    meta.focalLengthMm = typeof c.FOCALLEN === 'number' ? c.FOCALLEN : null;
    meta.pixelSizeUm = typeof c.XPIXSZ === 'number' ? c.XPIXSZ : null;
    meta.instrument = [c.TELESCOP, c.INSTRUME].filter((x) => typeof x === 'string' && x).join(' · ') || null;
    meta.exposureS = typeof c.EXPTIME === 'number' ? c.EXPTIME : (typeof c.EXPOSURE === 'number' ? c.EXPOSURE : null);
    meta.wcs = wcsFromFitsCards(c);
    return meta;
  }

  const MAX_SIDE = 4800; // oltre questo lato le foto si riducono (i FITS di un fattore intero)

  /**
   * Soluzione astrometrica dell'immagine originale riportata a quella ridotta di f volte
   * (per i FITS f è intero: medie di f × f pixel a partire dalla prima riga e colonna).
   */
  function scaleWcs(w, f) {
    if (!w || !(f > 1)) return w;
    const k = (v) => (typeof v === 'number' ? v * f : v);
    const out = { ...w, crpix: w.crpix.map((p) => (p - 0.5) / f + 0.5), cd: w.cd.map((r) => r.map(k)) };
    if (w.cdelt) out.cdelt = w.cdelt.map(k);
    if (w.scaleArcsecPerPixel) out.scaleArcsecPerPixel = k(w.scaleArcsecPerPixel);
    return out;
  }

  /**
   * Legge un file FITS (immagine 2D mono o 3D a colori, primo HDU). Le immagini grandi
   * si riducono durante la lettura, con la media dei pixel: "reduced" è il fattore.
   * @param {ArrayBuffer|Uint8Array} buffer
   * @param {{width?: number}} [opts] larghezza voluta (analisi già salvate nell'album)
   */
  function readFits(buffer, opts = {}) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const { cards, dataOffset } = readFitsHeader(bytes);

    const bitpix = cards.BITPIX;
    const naxis = cards.NAXIS;
    const width = cards.NAXIS1;
    const height = cards.NAXIS2;
    const planes = naxis >= 3 ? cards.NAXIS3 : 1;
    if (!(naxis === 2 || naxis === 3) || !(width > 0 && height > 0)) {
      throw new Error('Il FITS non contiene un\'immagine bidimensionale.');
    }
    if (!(planes === 1 || planes === 3)) throw new Error('Sono supportati solo FITS mono o a tre canali.');

    const bytesPer = Math.abs(bitpix) / 8;
    const n = width * height;
    if (dataOffset + n * planes * bytesPer > bytes.length) throw new Error('Dati FITS incompleti.');

    const bzero = typeof cards.BZERO === 'number' ? cards.BZERO : 0;
    const bscale = typeof cards.BSCALE === 'number' ? cards.BSCALE : 1;
    const dv = new DataView(bytes.buffer, bytes.byteOffset + dataOffset, n * planes * bytesPer);
    const read = {
      8: (o) => dv.getUint8(o),
      16: (o) => dv.getInt16(o, false),
      32: (o) => dv.getInt32(o, false),
      '-32': (o) => dv.getFloat32(o, false),
      '-64': (o) => dv.getFloat64(o, false)
    }[bitpix];
    if (!read) throw new Error(`BITPIX ${bitpix} non supportato.`);

    const f = opts.width ? Math.max(1, Math.round(width / opts.width)) : Math.ceil(Math.max(width, height) / MAX_SIDE);
    const W = Math.floor(width / f);
    const H = Math.floor(height / f);
    const channels = [];
    let gMin = Infinity;
    let gMax = -Infinity;
    for (let p = 0; p < planes; p++) {
      const ch = new Float32Array(W * H);
      const sum = new Float64Array(W);
      for (let oy = 0; oy < H; oy++) {
        sum.fill(0);
        for (let j = 0; j < f; j++) {
          let src = (p * n + (oy * f + j) * width) * bytesPer;
          for (let ox = 0; ox < W; ox++) {
            for (let i = 0; i < f; i++, src += bytesPer) {
              const v = read(src);
              if (Number.isFinite(v)) sum[ox] += bzero + bscale * v;
            }
          }
        }
        // Nel FITS la prima riga è in basso: si capovolge per avere le righe dall'alto.
        const row = (H - 1 - oy) * W;
        for (let ox = 0; ox < W; ox++) {
          const v = sum[ox] / (f * f);
          ch[row + ox] = v;
          if (v < gMin) gMin = v;
          if (v > gMax) gMax = v;
        }
      }
      channels.push(ch);
    }

    // Normalizzazione 0..1 con lo stesso intervallo per tutti i canali (rapporti di colore preservati).
    const range = gMax - gMin || 1;
    for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] = (ch[i] - gMin) / range;

    const meta = metaFromFitsCards(cards);
    meta.text = { BITPIX: String(bitpix) };
    meta.wcs = scaleWcs(meta.wcs, f);
    if (meta.pixelSizeUm) meta.pixelSizeUm *= f;
    return { width: W, height: H, channels, linear: true, source: 'fits', meta, fitsCards: cards, reduced: f, originalWidth: width, originalHeight: height };
  }

  /**
   * Schiarisce un FITS non elaborato, così la foto e la ricerca di nebulose e galassie
   * usano la stessa immagine. Modifica i canali e restituisce true; se l'immagine è già
   * elaborata la lascia com'è e restituisce false.
   *  - fondo cielo: mediana delle zone più scure, canale per canale;
   *  - colori: i canali si pareggiano in modo che le stelle siano in media bianche;
   *  - curva: unica per tutti i canali, abbastanza dolce da non bruciare le nebulose.
   */
  function autoStretch(img) {
    const { width: W, height: H, channels: ch } = img; const nc = ch.length; const T = 48; const tiles = [];
    const med = (a, q = 0.5) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
    for (let ty = 0; ty + T <= H; ty += T) for (let tx = 0; tx + T <= W; tx += T) {
      const v = ch.map(() => []); let empty = 0;
      for (let y = ty; y < ty + T; y += 3) for (let x = tx; x < tx + T; x += 3) { let z = true; for (let c = 0; c < nc; c++) { const q = ch[c][y * W + x]; v[c].push(q); if (q !== 0) z = false; } if (z) empty++; }
      if (empty > 12) continue; // bordo nero dello stack
      const m = v.map((a) => med(a)); tiles.push({ m, d: v.map((a, c) => 1.4826 * med(a.map((q) => Math.abs(q - m[c])))) });
    }
    if (tiles.length < 20) return false;
    // Prima dell'elaborazione quasi tutti i pixel sono vicini al fondo: solo i centri delle
    // stelle sono chiari. Se lo è anche lo 0,5% della foto, l'immagine è già elaborata.
    const G0 = ch[nc > 1 ? 1 : 0]; const some = []; for (let i = 0; i < G0.length; i += 17) if (G0[i] !== 0) some.push(G0[i]);
    if (med(some, 0.995) - med(some, 0.2) > 0.18) return false;
    // Fondo: il 10% più scuro delle zone. Ogni canale conta in proporzione al proprio livello.
    const mid = ch.map((_, c) => med(tiles.map((t) => t.m[c])) || 1e-9);
    for (const t of tiles) t.l = t.m.reduce((s, v, c) => s + v / mid[c], 0);
    const dark = tiles.slice().sort((a, b) => a.l - b.l).slice(Math.floor(tiles.length * 0.02), Math.max(10, Math.floor(tiles.length * 0.12)));
    const sky = ch.map((_, c) => med(dark.map((t) => t.m[c]))); const noise = ch.map((_, c) => med(dark.map((t) => t.d[c])) || 1e-7);

    // Pareggio dei colori sulle stelle: segnale oltre l'anello che le circonda.
    const gain = ch.map(() => 1);
    if (nc === 3) {
      const ratio = [[], []]; const G = ch[1]; const R = 8;
      for (let y = R; y < H - R; y += 1) for (let x = R; x < W - R; x++) {
        const i = y * W + x; const v = G[i]; if (!(v - sky[1] > 25 * noise[1]) || v > 0.7) continue;
        if (v < G[i - 1] || v <= G[i + 1] || v < G[i - W] || v <= G[i + W]) continue;
        const s = ch.map((a) => { const ring = Math.max(a[i - R], a[i + R], a[i - R * W], a[i + R * W]); return a[i] + a[i - 1] + a[i + 1] + a[i - W] + a[i + W] - 5 * ring; });
        if (s[1] < 60 * noise[1] || s[0] <= 0 || s[2] <= 0) continue;
        ratio[0].push(s[0] / s[1]); ratio[1].push(s[2] / s[1]); if (ratio[0].length > 20000) break;
      }
      if (ratio[0].length >= 30) { gain[0] = Math.max(0.3, Math.min(3.5, 1 / med(ratio[0]))); gain[2] = Math.max(0.3, Math.min(3.5, 1 / med(ratio[1]))); }
    }

    const sig = noise.reduce((s, v, c) => s + v * gain[c], 0) / nc;
    const bright = Math.max(...ch.map((_, c) => med(tiles.map((t) => (t.m[c] - sky[c]) * gain[c]), 0.97)));
    const m = Math.max(mtf(0.1, Math.min(0.5, 2.8 * sig)), bright > 0 ? mtf(0.55, Math.min(0.9, bright)) : 0, 1e-5);
    const x0 = mtf(1 - m, 0.09); // il cielo diventa grigio scuro (9%)
    ch.forEach((a, c) => { for (let i = 0; i < a.length; i++) a[i] = a[i] === 0 ? 0 : mtf(m, (a[i] - sky[c]) * gain[c] + x0); });
    img.linear = false; img.stretched = { m, gain };
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* JPG / PNG (browser)                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * Dimensioni a cui ridurre una foto JPG, PNG o TIFF.
   * @param {number} [wanted] larghezza di un'analisi già salvata: si usa quella
   * @returns {{ width, height, f }} f = 1: resta com'è
   */
  function targetSize(width, height, wanted) {
    const f = wanted ? Math.max(1, width / wanted) : Math.max(1, Math.max(width, height) / MAX_SIDE);
    return f > 1 ? { width: Math.round(width / f), height: Math.round(height / f), f } : { width, height, f: 1 };
  }

  /** Riduce un canale con la media dei pixel, pesata sull'area che ognuno copre. */
  function shrink(a, W, H, w, h) {
    const kx = W / w; const ky = H / h; const mid = new Float32Array(w * H); const out = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      const s = x * kx; const e = Math.min(W, s + kx); const i1 = Math.min(W, Math.ceil(e - 1e-9));
      for (let i = Math.floor(s); i < i1; i++) { const p = (Math.min(e, i + 1) - Math.max(s, i)) / (e - s); for (let y = 0; y < H; y++) mid[y * w + x] += a[y * W + i] * p; }
    }
    for (let y = 0; y < h; y++) {
      const s = y * ky; const e = Math.min(H, s + ky); const j1 = Math.min(H, Math.ceil(e - 1e-9));
      for (let j = Math.floor(s); j < j1; j++) { const p = (Math.min(e, j + 1) - Math.max(s, j)) / (e - s); for (let x = 0; x < w; x++) out[y * w + x] += mid[j * w + x] * p; }
    }
    return out;
  }

  /**
   * Apre un JPG o un PNG. Richiede createImageBitmap e OffscreenCanvas (Electron).
   * @param {ArrayBuffer} buffer
   * @param {'image/jpeg'|'image/png'} mime
   * @param {{width?: number}} [opts] larghezza voluta (analisi già salvate nell'album)
   */
  async function readRaster(buffer, mime, opts = {}) {
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
      throw new Error('Apertura di JPG e PNG disponibile solo nell\'app.');
    }
    const bytes = new Uint8Array(buffer);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }), {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none'
    });
    const original = { width: bitmap.width, height: bitmap.height };
    const { width, height, f } = targetSize(original.width, original.height, opts.width);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, width, height).data;

    const n = width * height;
    const r = new Float32Array(n);
    const g = new Float32Array(n);
    const b = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      r[i] = rgba[j] / 255;
      g[i] = rgba[j + 1] / 255;
      b[i] = rgba[j + 2] / 255;
    }

    const meta = emptyMeta();
    if (mime === 'image/jpeg') {
      const exif = readExif(bytes);
      meta.text = exif;
      meta.date = exifDateToIso(exif.DateTimeOriginal || exif.DateTime);
      meta.dateIsUtc = false;
      meta.focalLengthMm = typeof exif.FocalLength === 'number' ? exif.FocalLength : null;
      meta.exposureS = typeof exif.ExposureTime === 'number' ? exif.ExposureTime : null;
      meta.instrument = [exif.Make, exif.Model].filter(Boolean).join(' ') || null;
    } else {
      meta.text = readPngText(bytes);
    }
    return { width, height, channels: [r, g, b], linear: false, source: 'raster', meta, reduced: f, originalWidth: original.width, originalHeight: original.height };
  }

  /* ------------------------------------------------------------------ */
  /* TIFF non compressi (lettore interno)                                */
  /* ------------------------------------------------------------------ */

  /**
   * Apre un TIFF non compresso (Compression = 1), come quelli esportati da
   * PixInsight, Siril, Photoshop e Lightroom: 8, 16 o 32 bit interi, 32 o 64 bit in
   * virgola mobile; RGB o monocromatico; a strisce o a riquadri; pixel interlacciati
   * o per piani. Legge solo la prima immagine del file.
   * È trattato come una foto elaborata (come JPG e PNG): i valori vanno da 0 a 1;
   * se un TIFF in virgola mobile supera 1, si divide per il massimo.
   * @param {ArrayBuffer} buffer
   */
  function readTiff(buffer) {
    const dv = new DataView(buffer);
    if (dv.byteLength < 8) throw new Error('File TIFF troppo corto.');
    const order = dv.getUint16(0);
    const le = order === 0x4949;
    if (!le && order !== 0x4d4d) throw new Error('Non è un file TIFF.');
    const u16 = (o) => dv.getUint16(o, le);
    const u32 = (o) => dv.getUint32(o, le);
    if (u16(2) !== 42) throw new Error(u16(2) === 43 ? 'TIFF di tipo BigTIFF non supportato.' : 'Non è un file TIFF.');

    // Tag della prima immagine: valori singoli o elenchi.
    const ifd = u32(4);
    if (ifd + 2 > dv.byteLength) throw new Error('File TIFF danneggiato.');
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
    const tags = {};
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > dv.byteLength) break;
      const tag = u16(e); const type = u16(e + 2); const count = u32(e + 4);
      const size = (SIZE[type] || 1) * count;
      const at = size <= 4 ? e + 8 : u32(e + 8);
      if (type !== 3 && type !== 4 && type !== 16) continue; // servono solo SHORT, LONG (e LONG8)
      if (at + size > dv.byteLength) continue;
      const vals = [];
      for (let k = 0; k < count; k++) vals.push(type === 3 ? u16(at + 2 * k) : u32(at + (type === 16 ? 8 : 4) * k));
      tags[tag] = vals;
    }
    const one = (t, def) => (tags[t] ? tags[t][0] : def);
    const width = one(256, 0); const height = one(257, 0);
    if (!width || !height) throw new Error('TIFF senza dimensioni.');
    const compression = one(259, 1);
    if (compression !== 1) {
      const names = { 5: 'LZW', 7: 'JPEG', 8: 'ZIP/Deflate', 32946: 'ZIP/Deflate', 32773: 'PackBits' };
      throw new Error(`TIFF compresso (${names[compression] || 'compressione ' + compression}): per ora a.l. arcana lucis legge solo i TIFF non compressi. ` +
        'Salvalo di nuovo senza compressione, oppure in PNG o FITS.');
    }
    const spp = one(277, 1);
    const bits = one(258, 8);
    const fmt = one(339, 1); // 1 intero senza segno, 2 intero con segno, 3 virgola mobile
    const photometric = one(262, spp >= 3 ? 2 : 1);
    const planar = one(284, 1);
    if (![1, 2, 3].includes(fmt) || !((fmt === 3 && (bits === 32 || bits === 64)) || (fmt !== 3 && [8, 16, 32].includes(bits)))) {
      throw new Error(`TIFF a ${bits} bit (formato ${fmt}) non supportato.`);
    }
    if (photometric === 3) throw new Error('TIFF a colori indicizzati (palette) non supportato.');
    if (spp >= 3 && photometric !== 2) throw new Error('TIFF a colori non RGB (per esempio CMYK o Lab) non supportato.');
    const nCh = spp >= 3 ? 3 : 1; // canali alfa e extra ignorati
    const bps = bits / 8;

    // Pezzi del file: strisce oppure riquadri.
    const tiled = !!tags[324];
    const offsets = tiled ? tags[324] : tags[273];
    if (!offsets) throw new Error('TIFF senza dati dell\'immagine.');
    const tw = tiled ? one(322, 0) : width;
    const th = tiled ? one(323, 0) : Math.min(height, one(278, height));
    const across = Math.ceil(width / tw);
    const down = Math.ceil(height / th);
    const perPlane = across * down;

    const npix = width * height;
    const ch = Array.from({ length: nCh }, () => new Float32Array(npix));
    const read = (o) => {
      if (fmt === 3) return bits === 32 ? dv.getFloat32(o, le) : dv.getFloat64(o, le);
      if (bits === 8) return fmt === 2 ? dv.getInt8(o) : dv.getUint8(o);
      if (bits === 16) return fmt === 2 ? dv.getInt16(o, le) : dv.getUint16(o, le);
      return fmt === 2 ? dv.getInt32(o, le) : dv.getUint32(o, le);
    };
    const planes = planar === 2 ? nCh : 1;
    for (let p = 0; p < planes; p++) {
      for (let t = 0; t < perPlane; t++) {
        const base = offsets[p * perPlane + t];
        if (base === undefined) throw new Error('TIFF incompleto.');
        const x0 = (t % across) * tw; const y0 = Math.floor(t / across) * th;
        const rowSamples = tw * (planar === 2 ? 1 : spp);
        for (let y = 0; y < th; y++) {
          const yy = y0 + y;
          if (yy >= height) break;
          const rowOff = base + y * rowSamples * bps;
          for (let x = 0; x < tw; x++) {
            const xx = x0 + x;
            if (xx >= width) break;
            const i = yy * width + xx;
            if (planar === 2) {
              if (p < nCh) ch[p][i] = read(rowOff + x * bps);
            } else {
              const o = rowOff + x * spp * bps;
              if (o + nCh * bps > dv.byteLength) throw new Error('TIFF danneggiato: dati più corti del previsto.');
              for (let c = 0; c < nCh; c++) ch[c][i] = read(o + c * bps);
            }
          }
        }
      }
    }

    // Valori da 0 a 1.
    let scale;
    if (fmt === 3) {
      let mx = 0;
      for (const a of ch) for (let i = 0; i < npix; i++) if (a[i] > mx && Number.isFinite(a[i])) mx = a[i];
      scale = mx > 1 ? 1 / mx : 1;
    } else {
      scale = 1 / (fmt === 2 ? 2 ** (bits - 1) - 1 : 2 ** bits - 1);
    }
    for (const a of ch) {
      for (let i = 0; i < npix; i++) {
        const v = a[i] * scale;
        a[i] = v > 0 ? (v < 1 ? v : 1) : 0;
      }
    }
    if (photometric === 0) for (const a of ch) for (let i = 0; i < npix; i++) a[i] = 1 - a[i]; // bianco = 0

    const meta = emptyMeta();
    const exif = {};
    parseTiff(dv, 0, exif);
    meta.text = exif;
    meta.date = exifDateToIso(exif.DateTimeOriginal || exif.DateTime);
    meta.dateIsUtc = false;
    meta.focalLengthMm = typeof exif.FocalLength === 'number' ? exif.FocalLength : null;
    meta.exposureS = typeof exif.ExposureTime === 'number' ? exif.ExposureTime : null;
    meta.instrument = [exif.Make, exif.Model].filter(Boolean).join(' ') || null;
    meta.bitDepth = bits;
    const channels = nCh === 3 ? ch : [ch[0]];
    return { width, height, channels, linear: false, source: 'raster', format: 'tiff', meta };
  }

  /**
   * Apre un file a partire dal nome e dal contenuto.
   * @param {string} fileName
   * @param {ArrayBuffer} buffer
   * @param {{width?: number}} [opts] larghezza voluta (analisi già salvate nell'album)
   */
  async function openImage(fileName, buffer, opts = {}) {
    const ext = String(fileName).toLowerCase().split('.').pop();
    let img;
    if (['fit', 'fits', 'fts'].includes(ext)) { img = readFits(buffer, opts); autoStretch(img); img.linear = false; }
    else if (['jpg', 'jpeg'].includes(ext)) img = await readRaster(buffer, 'image/jpeg', opts);
    else if (ext === 'png') img = await readRaster(buffer, 'image/png', opts);
    else if (ext === 'tif' || ext === 'tiff') {
      img = readTiff(buffer);
      const t = targetSize(img.width, img.height, opts.width);
      if (t.f > 1) {
        const [W, H] = [img.width, img.height];
        for (let c = 0; c < img.channels.length; c++) img.channels[c] = shrink(img.channels[c], W, H, t.width, t.height);
        Object.assign(img, { width: t.width, height: t.height, reduced: t.f, originalWidth: W, originalHeight: H });
      }
    }
    else throw new Error(`Formato .${ext} non supportato. Usa JPG, PNG, TIFF o FITS.`);
    img.content = contentBox(img);
    return img;
  }

  /**
   * Riquadro della foto vera, senza le bande uniformi ai bordi (cornici nere o bianche
   * aggiunte in esportazione). Una riga o colonna di bordo è "banda" se tutti i suoi
   * pixel hanno lo stesso colore del primo, entro 1,5/255. Restituisce null se non ci
   * sono bande, altrimenti { x0, y0, x1, y1 } (x1, y1 esclusi).
   * Le bande falsano il fondo cielo: in una foto con il 39% di nero ai lati il
   * 25° percentile della luminosità è 0, non il cielo.
   */
  function contentBox(img) {
    const W = img.width; const H = img.height;
    const ch = img.channels;
    const tol = 1.5 / 255;
    const stepY = Math.max(1, Math.floor(H / 400)); const stepX = Math.max(1, Math.floor(W / 400));
    const uniform = (x0, y0, dx, dy, n, step, ref) => {
      for (let i = 0; i < n; i += step) {
        const k = (y0 + dy * i) * W + (x0 + dx * i);
        for (let c = 0; c < ch.length; c++) if (Math.abs(ch[c][k] - ref[c]) > tol) return false;
      }
      return true;
    };
    const colOk = (x, ref) => uniform(x, 0, 0, 1, H, stepY, ref);
    const rowOk = (y, ref) => uniform(0, y, 1, 0, W, stepX, ref);
    const px = (x, y) => ch.map((a) => a[y * W + x]);
    let x0 = 0; let x1 = W; let y0 = 0; let y1 = H;
    const refL = px(0, 0); const refR = px(W - 1, H - 1);
    while (x0 < W / 2 && colOk(x0, refL)) x0++;
    while (x1 > W / 2 && colOk(x1 - 1, refR)) x1--;
    while (y0 < H / 2 && rowOk(y0, refL)) y0++;
    while (y1 > H / 2 && rowOk(y1 - 1, refR)) y1--;
    // Bande di uno o due pixel sono comuni e innocue: si considerano solo da 3 pixel in su.
    if (x0 < 3) x0 = 0; if (W - x1 < 3) x1 = W; if (y0 < 3) y0 = 0; if (H - y1 < 3) y1 = H;
    if (x0 === 0 && y0 === 0 && x1 === W && y1 === H) return null;
    if (x1 - x0 < W * 0.2 || y1 - y0 < H * 0.2) return null; // foto quasi tutta uniforme: meglio non toccare
    return { x0, y0, x1, y1 };
  }

  /* ------------------------------------------------------------------ */
  /* Statistiche                                                         */
  /* ------------------------------------------------------------------ */

  /** Luminanza (media dei canali, oppure il canale unico). */
  function luminance(img) {
    if (img.channels.length === 1) return img.channels[0];
    const [r, g, b] = img.channels;
    const n = r.length;
    const l = new Float32Array(n);
    for (let i = 0; i < n; i++) l[i] = (r[i] + g[i] + b[i]) / 3;
    return l;
  }

  function median(arr) {
    if (!arr.length) return 0;
    const a = Float32Array.from(arr).sort();
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /**
   * Fondo e rumore con taglio iterativo a 3 sigma su un campione di pixel.
   * sigma è stimato dalla MAD (1.4826 · MAD), robusta rispetto a stelle e nebulose.
   */
  function robustStats(values) {
    let sample = values;
    let med = 0;
    let sigma = 0;
    for (let it = 0; it < 4; it++) {
      med = median(sample);
      const dev = new Float32Array(sample.length);
      for (let i = 0; i < sample.length; i++) dev[i] = Math.abs(sample[i] - med);
      sigma = 1.4826 * median(dev);
      if (sigma === 0) break;
      const kept = [];
      for (let i = 0; i < sample.length; i++) if (Math.abs(sample[i] - med) <= 3 * sigma) kept.push(sample[i]);
      if (kept.length === sample.length || kept.length < 10) break;
      sample = kept;
    }
    return { median: med, sigma };
  }

  /** Campiona al massimo maxSamples pixel in modo regolare. */
  function sampleValues(lum, maxSamples = 200000) {
    const step = Math.max(1, Math.floor(lum.length / maxSamples));
    const out = new Float32Array(Math.ceil(lum.length / step));
    for (let i = 0, k = 0; i < lum.length; i += step, k++) out[k] = lum[i];
    return out;
  }

  /**
   * Mappa del fondo cielo a tasselli: per ogni tassello mediana e sigma robusti.
   * Necessaria perché sulle nebulose il "fondo" cambia molto da zona a zona.
   */
  function backgroundMap(img, tile = 64, lum = luminance(img)) {
    const { width, height } = img;
    const nx = Math.ceil(width / tile);
    const ny = Math.ceil(height / tile);
    const med = new Float32Array(nx * ny);
    const sig = new Float32Array(nx * ny);
    for (let ty = 0; ty < ny; ty++) {
      for (let tx = 0; tx < nx; tx++) {
        const vals = [];
        const x1 = Math.min(width, (tx + 1) * tile);
        const y1 = Math.min(height, (ty + 1) * tile);
        for (let y = ty * tile; y < y1; y += 2) {
          for (let x = tx * tile; x < x1; x += 2) vals.push(lum[y * width + x]);
        }
        const s = robustStats(vals);
        med[ty * nx + tx] = s.median;
        sig[ty * nx + tx] = s.sigma;
      }
    }
    const global = robustStats(sampleValues(lum));

    // Rumore minimo possibile: nei file a 8 bit il cielo scuro può risultare
    // perfettamente piatto (sigma misurato = 0); il rumore reale non è mai inferiore
    // a quello di quantizzazione, 1/(255·√12) del fondo scala.
    const floor = img.source === 'raster' ? 1 / (255 * Math.sqrt(12)) : 1e-6;

    // Cielo vero: le statistiche globali sono falsate quando una nebulosa occupa
    // gran parte della foto. Si usa il 20% dei tasselli più scuri: mediana dei loro
    // livelli come fondo e mediana dei loro sigma come rumore.
    const order = Array.from(med.keys()).sort((a, b) => med[a] - med[b]);
    const darkest = order.slice(0, Math.max(1, Math.round(order.length * 0.2)));
    const sky = {
      median: median(darkest.map((k) => med[k])),
      sigma: Math.max(floor, median(darkest.map((k) => Math.max(sig[k], floor))))
    };

    return {
      tile, nx, ny, median: med, sigma: sig, global, sky,
      at(x, y) {
        const tx = Math.min(nx - 1, Math.max(0, Math.floor(x / tile)));
        const ty = Math.min(ny - 1, Math.max(0, Math.floor(y / tile)));
        const k = ty * nx + tx;
        return { median: med[k], sigma: Math.max(sig[k], floor) };
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Stelle                                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Individua le stelle: massimi locali sopra fondo + k·sigma, con centroide
   * pesato sul flusso. Scarta le strutture troppo estese (nodi di nebulosa).
   *
   * @param {Object} img immagine nella rappresentazione comune
   * @param {{k?: number, maxStars?: number, radius?: number, bg?: Object}} [opts]
   * @returns {Array<{x: number, y: number, flux: number, peak: number, saturated: boolean}>}
   *   coordinate canvas (centro del primo pixel = 0.5), ordinate per flusso decrescente
   */
  function detectStars(img, opts = {}) {
    const k = opts.k ?? 5;
    const maxStars = opts.maxStars ?? 300;
    const radius = opts.radius ?? 3;
    const { width, height } = img;
    const lum = opts.lum || luminance(img);
    const bg = opts.bg || backgroundMap(img, 64, lum);
    const found = [];

    for (let y = radius; y < height - radius; y++) {
      for (let x = radius; x < width - radius; x++) {
        const v = lum[y * width + x];
        const b = bg.at(x, y);
        if (!(b.sigma > 0) || v < b.median + k * b.sigma) continue;

        // Massimo locale nella finestra 5×5.
        let isMax = true;
        for (let dy = -2; dy <= 2 && isMax; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if ((dx || dy) && lum[(y + dy) * width + x + dx] > v) { isMax = false; break; }
          }
        }
        if (!isMax) continue;

        // Centroide e verifica di compattezza: il bordo della finestra deve essere
        // tornato vicino al fondo, altrimenti è una struttura estesa.
        let sum = 0;
        let sx = 0;
        let sy = 0;
        let edge = 0;
        let edgeN = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const w = Math.max(0, lum[(y + dy) * width + x + dx] - b.median);
            sum += w;
            sx += w * dx;
            sy += w * dy;
            if (Math.max(Math.abs(dx), Math.abs(dy)) === radius) { edge += w; edgeN++; }
          }
        }
        const peak = v - b.median;
        if (sum <= 0 || edge / edgeN > 0.5 * peak) continue;

        found.push({
          x: x + 0.5 + sx / sum,
          y: y + 0.5 + sy / sum,
          flux: sum,
          peak: v,
          saturated: v >= 0.98
        });
      }
    }
    found.sort((a, b) => b.flux - a.flux);
    return found.slice(0, maxStars);
  }

  /* ------------------------------------------------------------------ */
  /* Misure di una zona                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Statistiche dentro un cerchio (coordinate canvas): media per canale,
   * frazione di pixel saturi, segnale sopra il fondo in unità di sigma.
   * Usata dalle regole R4 (saturazione) e R9 (visibilità) del modello.
   */
  function regionStats(img, cx, cy, r, opts = {}) {
    const { width, height } = img;
    const lum = opts.lum || luminance(img);
    const bg = opts.bg || backgroundMap(img, 64, lum);
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(height - 1, Math.ceil(cy + r));
    const sums = img.channels.map(() => 0);
    let n = 0;
    let sat = 0;
    let lsum = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
        const i = y * width + x;
        img.channels.forEach((ch, c) => { sums[c] += ch[i]; });
        if (img.channels.some((ch) => ch[i] >= 0.98)) sat++;
        lsum += lum[i];
        n++;
      }
    }
    if (!n) return null;
    const mean = sums.map((s) => s / n);
    const lmean = lsum / n;
    const g = bg.sky;
    return {
      pixels: n,
      mean,                       // media per canale (0..1)
      saturatedFraction: sat / n,
      snr: g.sigma > 0 ? (lmean - g.median) / g.sigma : null
    };
  }

  /* ------------------------------------------------------------------ */
  /* Schiarimento dei FITS                                               */
  /* ------------------------------------------------------------------ */

  /** Funzione di trasferimento dei mezzitoni (MTF), m ∈ (0, 1). */
  function mtf(m, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return ((m - 1) * x) / ((2 * m - 1) * x - m);
  }

  return {
    emptyMeta,
    parseSexagesimal,
    parseSexagesimalHours,
    estimateFovDeg,
    readExif,
    exifDateToIso,
    readTiff,
    contentBox,
    readPngText,
    readFits,
    scaleWcs,
    targetSize,
    shrink,
    autoStretch,
    readRaster,
    openImage,
    luminance,
    robustStats,
    backgroundMap,
    detectStars,
    regionStats,
    mtf
  };
});
