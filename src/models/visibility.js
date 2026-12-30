/**
 * a.l. arcana lucis – src/models/visibility.js
 * Una galassia di catalogo si vede davvero nella foto?
 *
 * La posizione e la forma vengono dal catalogo; la foto decide solo se mostrarla.
 * Si confronta la luce dentro l'ellisse con il cielo attorno, e si chiede che
 * l'oggetto sia esteso: una stella debole illumina solo il centro dell'ellisse.
 * Limite: sulle ellissi piccole (meno di circa 20 pixel) una stella brillante che
 * cade proprio lì non si distingue dalla galassia.
 *
 * Funziona nel browser (window.ALVisibility) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALVisibility = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const T = {
    minMajorPx: 10,        // sotto 10 pixel non si distingue da una stella
    sigma: 3,              // pixel acceso: 3 σ sopra il cielo...
    minStep: 0.02,         // ...e almeno il 2% della scala (foto con rumore azzerato)
    core: 0.25,            // zona centrale, in frazione dell'ellisse
    ring: 0.55,            // corona interna: da `core` a `ring`
    minRing: 0.5,          // metà della corona dev'essere accesa
    minMinorPx: 2.5,       // semiasse minore minimo usato nella misura
    shift: 0.15            // errore di posizione tollerato, in frazione dell'asse maggiore
  };

  const median = (a) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };

  /**
   * img: { data, width, height }, luminanza da 0 a 1.
   * e: { x, y, a, b, angle } in pixel; a, b semiassi; angle in radianti dall'asse x
   * verso l'asse y dell'immagine.
   */
  function check(img, e) {
    if (!(e.a * 2 >= T.minMajorPx)) return { visible: false, reason: 'troppo piccola' };
    const { data, width: w, height: h } = img;
    if (e.x < 0 || e.y < 0 || e.x >= w || e.y >= h) return { visible: false, reason: 'fuori dalla foto' };
    const a = e.a, b = Math.max(e.b || e.a, T.minMinorPx), c = Math.cos(e.angle || 0), s = Math.sin(e.angle || 0);

    const each = (cx, cy, k, fn) => {
      const R = Math.ceil(a * k);
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, cy + R); y++) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, cx + R); x++) {
          const dx = x - cx, dy = y - cy;
          fn(data[y * w + x], Math.hypot((dx * c + dy * s) / a, (dy * c - dx * s) / b), Math.hypot(dx, dy) / a);
        }
      }
    };

    // Cielo: corona circolare da 1,5 a 3 volte il semiasse maggiore.
    const sky = [];
    each(e.x, e.y, 3, (v, q, r) => { if (r > 1.5 && r <= 3) sky.push(v); });
    if (sky.length < 30) return { visible: false, reason: 'cielo non misurabile' };
    const bg = median(sky), sigma = 1.4826 * median(sky.map((v) => Math.abs(v - bg)));
    const limit = bg + Math.max(T.sigma * sigma, T.minStep);

    // Piccoli spostamenti attorno alla posizione di catalogo: si tiene il migliore.
    const step = Math.max(1, a * 2 * T.shift / 2);
    let best = { ring: -1, core: 0 };
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      let nr = 0, lr = 0, nc = 0, lc = 0;
      each(e.x + i * step, e.y + j * step, T.ring, (v, q) => {
        if (q <= T.core) { nc++; if (v > limit) lc++; } else if (q <= T.ring) { nr++; if (v > limit) lr++; }
      });
      const ring = nr ? lr / nr : 0, core = nc ? lc / nc : 1;
      if (core >= 0.5 && ring > best.ring) best = { ring, core };
    }
    const visible = best.ring >= T.minRing;
    return { visible, ring: Math.max(0, best.ring), sky: bg, sigma, reason: visible ? null : 'non si vede nella foto' };
  }

  return { check, THRESHOLDS: T };
});
