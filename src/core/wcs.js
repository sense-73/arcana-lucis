/**
 * a.l. arcana lucis – src/core/wcs.js
 *
 * Conversione tra coordinate celesti (RA, Dec in gradi, ICRS/J2000) e pixel
 * della foto, a partire dalla soluzione astrometrica di ASTAP.
 *
 * Proiezione: gnomonica (TAN), la stessa usata da ASTAP, secondo la convenzione
 * FITS WCS (Calabretta & Greisen 2002):
 *   - CRPIX1, CRPIX2: pixel di riferimento (numerazione FITS, il primo pixel vale 1);
 *   - CRVAL1, CRVAL2: RA e Dec del pixel di riferimento, in gradi;
 *   - CD: matrice 2×2 che converte gli scarti in pixel in gradi sul piano tangente.
 *
 * Due sistemi di pixel:
 *   - "FITS": x a destra, y verso l'alto, centro del primo pixel = (1, 1);
 *   - "canvas": quello del browser, x a destra, y verso il basso, (0, 0) è
 *     l'angolo in alto a sinistra dell'immagine; il centro del primo pixel è (0.5, 0.5).
 *
 * Il passaggio tra i due dipende da come ASTAP numera le righe di JPG e PNG:
 * con flipY = true la riga 1 FITS è l'ultima riga dell'immagine (in basso).
 * La convenzione corretta si conferma sui dati reali con chooseYConvention(),
 * che confronta le stelle dei cataloghi con quelle trovate nella foto.
 *
 * Il modulo funziona sia nel browser (window.ALWCS) sia in Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALWCS = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  /** Riporta un angolo nell'intervallo [0, 360). */
  function wrap360(deg) {
    const r = deg % 360;
    return r < 0 ? r + 360 : r;
  }

  /**
   * Distanza angolare tra due punti del cielo, in gradi (formula di haversine,
   * stabile anche per distanze molto piccole).
   */
  function separationDeg(ra1, dec1, ra2, dec2) {
    const p1 = dec1 * D2R;
    const p2 = dec2 * D2R;
    const dp = p2 - p1;
    const dl = (ra2 - ra1) * D2R;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(a))) * R2D;
  }

  /**
   * Angolo di posizione del punto 2 visto dal punto 1, in gradi, misurato da nord
   * verso est (convenzione astronomica).
   */
  function positionAngleDeg(ra1, dec1, ra2, dec2) {
    const p1 = dec1 * D2R;
    const p2 = dec2 * D2R;
    const dl = (ra2 - ra1) * D2R;
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return wrap360(Math.atan2(y, x) * R2D);
  }

  /**
   * Crea un oggetto WCS.
   *
   * @param {Object} solution la proprietà "wcs" restituita da main/astap.js
   *   ({crpix: [x, y], crval: [ra, dec], cd: [[cd11, cd12], [cd21, cd22]]})
   * @param {{width: number, height: number, flipY?: boolean}} image
   *   dimensioni dell'immagine in pixel e convenzione delle righe
   */
  function createWCS(solution, image) {
    if (!solution || !Array.isArray(solution.crpix) || !Array.isArray(solution.crval) ||
        !Array.isArray(solution.cd)) {
      throw new Error('Soluzione astrometrica non valida.');
    }
    if (!(image && image.width > 0 && image.height > 0)) {
      throw new Error('Dimensioni dell\'immagine non valide.');
    }

    const [crpix1, crpix2] = solution.crpix;
    const [ra0deg, dec0deg] = solution.crval;
    const [[cd11, cd12], [cd21, cd22]] = solution.cd;
    const det = cd11 * cd22 - cd12 * cd21;
    if (!Number.isFinite(det) || det === 0) throw new Error('Matrice CD non invertibile.');

    // Inversa della matrice CD.
    const i11 = cd22 / det;
    const i12 = -cd12 / det;
    const i21 = -cd21 / det;
    const i22 = cd11 / det;

    const ra0 = ra0deg * D2R;
    const dec0 = dec0deg * D2R;
    const sinDec0 = Math.sin(dec0);
    const cosDec0 = Math.cos(dec0);

    const width = image.width;
    const height = image.height;
    const flipY = image.flipY !== false; // predefinito: true, da confermare sui dati reali

    /* ---- pixel FITS <-> pixel canvas ---- */

    function fitsToCanvas(fx, fy) {
      return { x: fx - 0.5, y: flipY ? height - fy + 0.5 : fy - 0.5 };
    }

    function canvasToFits(cx, cy) {
      return { x: cx + 0.5, y: flipY ? height - cy + 0.5 : cy + 0.5 };
    }

    /* ---- cielo <-> pixel FITS ---- */

    /**
     * RA/Dec (gradi) → pixel FITS. Restituisce null se il punto è nell'emisfero
     * opposto al centro della proiezione (non rappresentabile).
     */
    function skyToFits(raDeg, decDeg) {
      const dec = decDeg * D2R;
      const dra = raDeg * D2R - ra0;
      const sinDec = Math.sin(dec);
      const cosDec = Math.cos(dec);
      const cosDra = Math.cos(dra);
      const cosc = sinDec0 * sinDec + cosDec0 * cosDec * cosDra;
      if (cosc <= 0) return null;

      const xi = (cosDec * Math.sin(dra)) / cosc * R2D;
      const eta = (cosDec0 * sinDec - sinDec0 * cosDec * cosDra) / cosc * R2D;

      return {
        x: crpix1 + i11 * xi + i12 * eta,
        y: crpix2 + i21 * xi + i22 * eta
      };
    }

    /** Pixel FITS → RA/Dec in gradi. */
    function fitsToSky(fx, fy) {
      const dx = fx - crpix1;
      const dy = fy - crpix2;
      const xi = (cd11 * dx + cd12 * dy) * D2R;
      const eta = (cd21 * dx + cd22 * dy) * D2R;

      const denom = cosDec0 - eta * sinDec0;
      const ra = ra0 + Math.atan2(xi, denom);
      const dec = Math.atan2(sinDec0 + eta * cosDec0, Math.sqrt(xi * xi + denom * denom));
      return { raDeg: wrap360(ra * R2D), decDeg: dec * R2D };
    }

    /* ---- interfaccia per l'app (pixel canvas) ---- */

    /** RA/Dec → pixel canvas, oppure null se non proiettabile. */
    function skyToPixel(raDeg, decDeg) {
      const f = skyToFits(raDeg, decDeg);
      return f ? fitsToCanvas(f.x, f.y) : null;
    }

    /** Pixel canvas → RA/Dec. */
    function pixelToSky(x, y) {
      const f = canvasToFits(x, y);
      return fitsToSky(f.x, f.y);
    }

    /** Vero se il punto del cielo cade dentro l'immagine (con un margine in pixel). */
    function contains(raDeg, decDeg, marginPx = 0) {
      const p = skyToPixel(raDeg, decDeg);
      return !!p && p.x >= -marginPx && p.y >= -marginPx &&
        p.x <= width + marginPx && p.y <= height + marginPx;
    }

    /** Scala media in secondi d'arco per pixel. */
    const scaleArcsecPerPixel = Math.sqrt(Math.abs(det)) * 3600;

    /** Lunghezza in pixel di un angolo in secondi d'arco (scala media). */
    function arcsecToPixels(arcsec) {
      return arcsec / scaleArcsecPerPixel;
    }

    /**
     * Direzioni del nord e dell'est sul canvas in un punto dell'immagine,
     * come vettori unitari {x, y}. Servono per la bussola e per orientare le etichette.
     */
    function compassAt(x, y) {
      const c = pixelToSky(x, y);
      const step = 1 / 60; // 1 primo d'arco
      const north = skyToPixel(c.raDeg, Math.min(90, c.decDeg + step));
      const cosDec = Math.max(1e-6, Math.cos(c.decDeg * D2R));
      const east = skyToPixel(wrap360(c.raDeg + step / cosDec), c.decDeg);
      const unit = (p) => {
        if (!p) return null;
        const vx = p.x - x;
        const vy = p.y - y;
        const n = Math.hypot(vx, vy) || 1;
        return { x: vx / n, y: vy / n };
      };
      return { north: unit(north), east: unit(east) };
    }

    /** Centro, raggio (metà diagonale) e dimensioni del campo, in gradi. */
    function fieldInfo() {
      const center = pixelToSky(width / 2, height / 2);
      const corners = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => pixelToSky(x, y));
      const radiusDeg = Math.max(...corners.map((c) => separationDeg(center.raDeg, center.decDeg, c.raDeg, c.decDeg)));
      const left = pixelToSky(0, height / 2);
      const right = pixelToSky(width, height / 2);
      const top = pixelToSky(width / 2, 0);
      const bottom = pixelToSky(width / 2, height);
      return {
        center,
        radiusDeg,
        widthDeg: separationDeg(left.raDeg, left.decDeg, right.raDeg, right.decDeg),
        heightDeg: separationDeg(top.raDeg, top.decDeg, bottom.raDeg, bottom.decDeg),
        scaleArcsecPerPixel
      };
    }

    return {
      width,
      height,
      flipY,
      scaleArcsecPerPixel,
      mirrored: det > 0,
      skyToPixel,
      pixelToSky,
      skyToFits,
      fitsToSky,
      contains,
      arcsecToPixels,
      compassAt,
      fieldInfo
    };
  }

  /**
   * Sceglie la convenzione delle righe (flipY) confrontando le posizioni previste
   * delle stelle di catalogo con le stelle trovate nella foto.
   *
   * @param {Object} solution soluzione astrometrica
   * @param {{width: number, height: number}} image
   * @param {Array<{raDeg: number, decDeg: number}>} catalogStars stelle note nel campo
   * @param {Array<{x: number, y: number}>} detectedStars centroidi in pixel canvas
   * @param {number} [toleranceArcsec=10] distanza massima per considerare una coppia
   * @returns {{flipY: boolean, matched: number, medianErrorArcsec: number|null,
   *   reliable: boolean}}
   */
  function chooseYConvention(solution, image, catalogStars, detectedStars, toleranceArcsec = 10) {
    const evaluate = (flipY) => {
      const w = createWCS(solution, { ...image, flipY });
      const tolPx = w.arcsecToPixels(toleranceArcsec);
      const errors = [];
      for (const s of catalogStars) {
        const p = w.skyToPixel(s.raDeg, s.decDeg);
        if (!p || p.x < 0 || p.y < 0 || p.x > image.width || p.y > image.height) continue;
        let best = Infinity;
        for (const d of detectedStars) {
          const dist = Math.hypot(d.x - p.x, d.y - p.y);
          if (dist < best) best = dist;
        }
        if (best <= tolPx) errors.push(best * w.scaleArcsecPerPixel);
      }
      errors.sort((a, b) => a - b);
      return {
        flipY,
        matched: errors.length,
        medianErrorArcsec: errors.length ? errors[Math.floor(errors.length / 2)] : null
      };
    };

    const a = evaluate(true);
    const b = evaluate(false);
    const best = a.matched >= b.matched ? a : b;
    const other = best === a ? b : a;
    // Affidabile se almeno 5 coppie e almeno il doppio dell'alternativa.
    const reliable = best.matched >= 5 && best.matched >= 2 * other.matched;
    return { ...best, reliable };
  }

  return {
    separationDeg,
    positionAngleDeg,
    createWCS,
    chooseYConvention
  };
});
