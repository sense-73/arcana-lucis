/**
 * a.l. arcana lucis – src/core/solver.js
 *
 * Riconosce il campo della foto dalla sola posizione delle stelle, senza programmi
 * esterni e senza rete. La luminosità non si usa: l'elaborazione della foto la altera.
 *
 *  - detect(img): stelle della foto, dalla più luminosa, [{ x, y, flux }] in pixel canvas;
 *  - await solve(stars, catalog, { width, height, raDeg, decDeg, fovDeg, pause, narrow }): soluzione, oppure null.
 *    catalog: [[ra, dec, v], …] attorno alla posizione di partenza (main/star-positions.js).
 *
 * Metodo: triangoli di stelle con le stesse proporzioni nella foto e nel catalogo danno
 * scala e rotazione; si controlla poi quante altre stelle cadono al posto previsto. La
 * soluzione si accetta solo se la probabilità che sia un caso è trascurabile.
 *
 * narrow: campi stretti, da circa 0,07° a 0,8°, con un catalogo più profondo (main/local-stars.js). Lì le stelle
 * note sono poche, ma sono anche le più luminose della foto: si confrontano solo con quelle.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALSolver = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const RAD = Math.PI / 180;
  const MAX_SIDE = 3000;     // le foto più grandi si riducono, solo per trovare le stelle
  const PHOTO_STARS = 50;    // stelle della foto usate per i triangoli
  const RADII = [1, 1.5, 0.7, 2.2, 0.5, 3.2, 0.35, 4.5, 0.25, 6.5]; // raggi del campo provati, in gradi
  const NARROW = { radii: [0.12, 0.18, 0.25, 0.08, 0.35, 0.5], grid: [[0.18, 0.4], [0.12, 0.3]], fov: [0.05, 1.2], maxMs: 8000 };
  const RATIO_TOL = 0.0025;  // tolleranza sulle proporzioni dei triangoli
  const MAX_LOG_P = -25;     // logaritmo della probabilità che la coincidenza sia un caso

  /** Stelle della foto: zone compatte più chiare del fondo locale. */
  function detect(img) {
    const f = Math.max(1, Math.ceil(Math.max(img.width, img.height) / MAX_SIDE));
    const w = Math.floor(img.width / f); const h = Math.floor(img.height / f); const lum = new Float32Array(w * h); const nc = img.channels.length;
    for (const ch of img.channels) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += ch[(y * f + j) * img.width + x * f + i]; lum[y * w + x] += s / (f * f * nc); }
    // Fondo: mediana su una griglia, poi interpolata.
    const C = 40; const gw = Math.ceil(w / C); const gh = Math.ceil(h / C); const med = new Float32Array(gw * gh); const dev = [];
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const v = []; const x1 = Math.min(w, gx * C + C + 16); const y1 = Math.min(h, gy * C + C + 16);
      for (let y = Math.max(0, gy * C - 16); y < y1; y += 3) for (let x = Math.max(0, gx * C - 16); x < x1; x += 3) v.push(lum[y * w + x]);
      v.sort((a, b) => a - b); med[gy * gw + gx] = v[v.length >> 1]; dev.push(v[v.length >> 1] - v[Math.floor(v.length * 0.16)]);
    }
    dev.sort((a, b) => a - b); const sigma = Math.max(1e-7, dev[dev.length >> 1]);
    const at = (x, y) => { const u = Math.max(0, Math.min(gw - 1.001, x / C - 0.5)); const v = Math.max(0, Math.min(gh - 1.001, y / C - 0.5)); const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const i1 = Math.min(gw - 1, i + 1); const j1 = Math.min(gh - 1, j + 1); return (med[j * gw + i] * (1 - a) + med[j * gw + i1] * a) * (1 - b) + (med[j1 * gw + i] * (1 - a) + med[j1 * gw + i1] * a) * b; };
    const d = lum; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] -= at(x, y);
    // Soglia: si parte alta (solo stelle nette) e si abbassa finché ce ne sono abbastanza.
    let best = []; const seen = new Uint8Array(w * h); const stack = new Int32Array(w * h);
    for (let t = 0.24; ; t *= 0.6) {
      const low = Math.max(t, 5 * sigma); const out = []; seen.fill(0);
      for (let p0 = 0; p0 < d.length; p0++) {
        if (seen[p0] || !(d[p0] > low)) continue;
        let n = 0; let top = 0; let s = 0; let sx = 0; let sy = 0; let x0 = w; let x1 = 0; let y0 = h; let y1 = 0; stack[top++] = p0; seen[p0] = 1;
        while (top) {
          const p = stack[--top]; const x = p % w; const y = (p - x) / w; const v = d[p]; n++; s += v; sx += v * x; sy += v * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (x > 0 && !seen[p - 1] && d[p - 1] > low) { seen[p - 1] = 1; stack[top++] = p - 1; } if (x < w - 1 && !seen[p + 1] && d[p + 1] > low) { seen[p + 1] = 1; stack[top++] = p + 1; }
          if (y > 0 && !seen[p - w] && d[p - w] > low) { seen[p - w] = 1; stack[top++] = p - w; } if (y < h - 1 && !seen[p + w] && d[p + w] > low) { seen[p + w] = 1; stack[top++] = p + w; }
        }
        const bw = x1 - x0 + 1; const bh = y1 - y0 + 1;
        if (n < 4 || n > 2500 || Math.max(bw, bh) > 2.2 * Math.min(bw, bh) || n < 0.4 * bw * bh) continue; // non è una stella isolata
        out.push({ x: (sx / s + 0.5) * f, y: (sy / s + 0.5) * f, flux: s });
      }
      if (out.length > best.length) best = out;
      if (out.length >= 400 || low > t) break;
    }
    return best.sort((a, b) => b.flux - a.flux).slice(0, 3000);
  }

  /** Triangoli tra i primi n punti: indici ordinati per lato opposto decrescente e due proporzioni. */
  function triangles(P, n, each) {
    const m = Math.min(n, P.length); const D = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) for (let c = b + 1; c < m; c++) {
      const s = [[D(b, c), a], [D(a, c), b], [D(a, b), c]].sort((p, q) => q[0] - p[0]);
      const u = s[1][0] / s[0][0]; const v = s[2][0] / s[0][0];
      if (v > 0.15 && u < 0.985) each(s[0][1], s[1][1], s[2][1], u, v);
    }
  }

  /** Proiezione gnomonica attorno a un centro, in gradi: [verso est, verso nord]. */
  function project(cat, ra0, dec0) {
    const sd = Math.sin(dec0 * RAD); const cd = Math.cos(dec0 * RAD);
    return cat.map(([ra, de]) => { const a = (ra - ra0) * RAD; const d = de * RAD; const k = sd * Math.sin(d) + cd * Math.cos(d) * Math.cos(a); return [Math.cos(d) * Math.sin(a) / k / RAD, (cd * Math.sin(d) - sd * Math.cos(d) * Math.cos(a)) / k / RAD]; });
  }

  /** Ricerca veloce della stella della foto più vicina. */
  function finder(P, cell) {
    const g = new Map(); const key = (i, j) => i * 100003 + j;
    P.forEach((p, i) => { const k = key(Math.floor(p[0] / cell), Math.floor(p[1] / cell)); if (g.has(k)) g.get(k).push(i); else g.set(k, [i]); });
    return (x, y, r) => { let b = -1; let bd = r; let n = 0; const i = Math.floor(x / cell); const j = Math.floor(y / cell); for (let a = i - 1; a <= i + 1; a++) for (let c = j - 1; c <= j + 1; c++) for (const q of g.get(key(a, c)) || []) { n++; const d = Math.hypot(P[q][0] - x, P[q][1] - y); if (d < bd) { bd = d; b = q; } } return [b, bd, n]; };
  }

  /** Minimi quadrati: x = c0·a + c1·b + c2. */
  function fit(rows, vals) {
    const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    rows.forEach((r, i) => { const q = [r[0], r[1], 1]; for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) M[a][b] += q[a] * q[b]; M[a][3] += q[a] * vals[i]; } });
    for (let a = 0; a < 3; a++) { let p = a; for (let i = a + 1; i < 3; i++) if (Math.abs(M[i][a]) > Math.abs(M[p][a])) p = i; [M[a], M[p]] = [M[p], M[a]]; if (Math.abs(M[a][a]) < 1e-12) return null; for (let i = 0; i < 3; i++) if (i !== a) { const k = M[i][a] / M[a][a]; for (let j = a; j < 4; j++) M[i][j] -= k * M[a][j]; } }
    return M.map((r, i) => r[3] / r[i]);
  }

  const logC = (n, k) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };

  async function solve(stars, catalog, o) {
    const { width: W, height: H, raDeg, decDeg } = o; const tol = Math.max(3, Math.max(W, H) * 0.0022);
    const P = stars.map((s) => [s.x, H - s.y]); // y verso l'alto, come nei FITS
    if (P.length < 8 || catalog.length < 8) return null;
    const Z = project(catalog, raDeg, decDeg);
    const table = new Map(); const bin = (u, v) => Math.floor(u / RATIO_TOL) * 1000 + Math.floor(v / RATIO_TOL);
    triangles(P, PHOTO_STARS, (a, b, c, u, v) => { const k = bin(u, v); const t = [a, b, c, u, v]; if (table.has(k)) table.get(k).push(t); else table.set(k, [t]); });
    const cell = Math.max(24, tol * 1.01); const cellArea = 9 * cell * cell; const hit = tol * tol * Math.PI;
    let tried = 0; let best = null;

    /** Quante stelle previste ci sono davvero, e quanto è improbabile che sia un caso. */
    const check = (T, list, look, strong) => {
      let n = 0; let g = 0; let lp = 0; const pairs = [];
      for (const i of list) {
        const x = T[0] * Z[i][0] + T[1] * Z[i][1] + T[2]; const y = T[3] * Z[i][0] + T[4] * Z[i][1] + T[5];
        if (x < 0 || y < 0 || x > W || y > H) continue; n++; const [q, , near] = look(x, y, tol);
        if (q >= 0) { g++; lp += Math.log(Math.min(0.9, near * hit / cellArea + 1e-4)); pairs.push([i, q]); }
        if (n >= strong) break;
      }
      return { n, g, lp: lp + logC(n, g), pairs };
    };

    const N = o.narrow ? NARROW : null; const base = N ? N.radii : RADII; const [fovMin, fovMax] = N ? N.fov : [0.15, 12];
    const radii = o.fovDeg ? [o.fovDeg * 0.5 * Math.hypot(1, W / H)].concat(base) : base;
    // Prima attorno alla posizione indicata; poi nei dintorni, perché chi fotografa una parte di una
    // nebulosa grande può essere anche a qualche grado dal suo centro. Con i campi più piccoli ci si
    // ferma prima: i punti da provare diventerebbero troppi.
    const places = radii.map((R) => [0, 0, R]);
    if (N) for (const [R, far] of N.grid) for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const x = (i + (j % 2 ? 0.5 : 0)) * R * 0.8; const y = j * R * 0.7; const q = Math.hypot(x, y); if (q > 0 && q <= far) places.push([x, y, R]); }
    if (N) places.splice(radii.length, Infinity, ...places.slice(radii.length).sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1])));
    else for (const [R, far] of [[0.7, 1.6], [0.45, 1.6], [0.3, 1.6], [0.7, 3.2], [0.45, 3.2]]) for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const x = (i + (j % 2 ? 0.5 : 0)) * R; const y = j * R * 0.866; const q = Math.hypot(x, y); if (q > 0 && q <= far && (far < 2 || q > 1.6)) places.push([x, y, R]); }
    const t0 = Date.now(); let last = t0;
    for (const [cx, cy, R] of places) {
      if (Date.now() - t0 > (o.maxMs || (N ? N.maxMs : 9000))) break; // quando la foto è davvero lì, bastano uno o due secondi
      if (o.pause && Date.now() - last > 200) { await o.pause(); last = Date.now(); } // la finestra resta attiva, si può annullare
      const inR = []; for (let i = 0; i < Z.length && inR.length < 600; i++) if (Math.abs(Z[i][0] - cx) < R && Math.hypot(Z[i][0] - cx, Z[i][1] - cy) < R) inR.push(i);
      if (inR.length < 6) continue; const Q = inR.slice(0, 26).map((i) => Z[i]);
      const look = finder(P.slice(0, N ? Math.max(30, Math.min(P.length, inR.length * 3)) : Math.max(150, Math.min(P.length, inR.length * 5))), cell); const list = inR.slice(0, 60);
      triangles(Q, 26, (a, b, c, u, v) => {
        if (best && best.lp < 4 * MAX_LOG_P) return;
        for (let du = -1; du <= 1; du++) for (let dv = -1; dv <= 1; dv++) for (const t of table.get(bin(u + du * RATIO_TOL, v + dv * RATIO_TOL)) || []) {
          if (Math.abs(t[3] - u) > RATIO_TOL || Math.abs(t[4] - v) > RATIO_TOL) continue;
          const [A, B, D] = [Q[a], Q[b], Q[c]]; const [p, q, r] = [P[t[0]], P[t[1]], P[t[2]]];
          for (const m of [1, -1]) { // cielo dritto o specchiato
            const zx = (B[0] - A[0]) * m; const zy = B[1] - A[1]; const px = q[0] - p[0]; const py = q[1] - p[1]; const n2 = zx * zx + zy * zy; const re = (px * zx + py * zy) / n2; const im = (py * zx - px * zy) / n2; const s = Math.hypot(re, im); const fov = H / s;
            if (fov < fovMin || fov > fovMax) continue;
            const T = [re * m, -im, 0, im * m, re, 0]; T[2] = p[0] - T[0] * A[0] - T[1] * A[1]; T[5] = p[1] - T[3] * A[0] - T[4] * A[1];
            if (Math.hypot(T[0] * D[0] + T[1] * D[1] + T[2] - r[0], T[3] * D[0] + T[4] * D[1] + T[5] - r[1]) > tol) continue;
            tried++; const k = check(T, list, look, 60); if (k.g >= 6 && (!best || k.lp < best.lp)) best = { ...k, T };
          }
        }
      });
      if (best && best.lp + Math.log(tried + 1) < MAX_LOG_P) break;
    }
    if (!best || best.lp + Math.log(tried + 1) >= MAX_LOG_P) return null;

    // Affinamento con tutte le stelle del catalogo dentro la foto.
    const all = Z.map((_, i) => i); let { T, pairs } = best; const inside = all.filter((i) => { const x = T[0] * Z[i][0] + T[1] * Z[i][1] + T[2]; const y = T[3] * Z[i][0] + T[4] * Z[i][1] + T[5]; return x >= 0 && y >= 0 && x <= W && y <= H; }).length;
    const look = finder(P.slice(0, N ? Math.max(30, inside * 3) : Math.max(150, inside * 5)), cell);
    for (let k = 0; k < 5; k++) {
      const a = fit(pairs.map(([i]) => Z[i]), pairs.map(([, q]) => P[q][0])); const b = fit(pairs.map(([i]) => Z[i]), pairs.map(([, q]) => P[q][1])); if (!a || !b) return null; T = [...a, ...b];
      const e = check(T, all, look, 400); const err = e.pairs.map(([i, q]) => Math.hypot(T[0] * Z[i][0] + T[1] * Z[i][1] + T[2] - P[q][0], T[3] * Z[i][0] + T[4] * Z[i][1] + T[5] - P[q][1])); const md = err.slice().sort((x, y) => x - y)[err.length >> 1];
      const keep = e.pairs.filter((_, i) => err[i] <= Math.max(0.6, (k < 2 ? 2 : 3) * md)); if (keep.length < 6) break; pairs = keep; best = { ...e, T, md };
    }
    const det = T[0] * T[4] - T[1] * T[3]; const skew = Math.abs(Math.hypot(T[0], T[3]) / Math.hypot(T[1], T[4]) - 1); if (!det || skew > 0.03) return null;
    const cd = [[T[4] / det, -T[1] / det], [-T[3] / det, T[0] / det]]; const scale = Math.sqrt(Math.abs(1 / det)) * 3600;
    return { matched: pairs.length, expected: best.n, errorPx: best.md, wcs: { crpix: [T[2] + 0.5, T[5] + 0.5], crval: [raDeg, decDeg], cd, cdelt: [null, null], crota: [null, null],
      scaleArcsecPerPixel: scale, rotationDeg: Math.atan2(cd[0][1], cd[1][1]) / RAD, mirrored: 1 / det > 0 } };
  }

  return { detect, solve };
});
