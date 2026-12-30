/**
 * a.l. arcana lucis – src/models/distanze.js
 *
 * Distanze degli oggetti della foto e stelle in profondità, per l'argomento "Distanze"
 * (src/schede.js). Non misura niente: riordina le distanze che gli altri modelli prendono
 * dai cataloghi. Se un oggetto non ha una distanza resta in elenco con ly = 0, mai stimata qui.
 *
 *  - objects(results, { name, width, height }) → [{ i, name, common, kind, ly, lo, hi, key, how, rough, u, v, r }]
 *      i: posizione in results; ly, lo, hi: anni luce; u, v, r: posto nella foto, da 0 a 1;
 *      key: metodo ('par' parallasse, 'can' stelle campione, 'sup' supernove, 'red' redshift, '' altro);
 *      how: come è stata misurata, secondo il catalogo;
 *      gal: posto nella Via Lattea in anni luce, dal Sole: [verso il centro, verso la rotazione, verso il nord galattico], o null;
 *      shape: contorno nella foto, [[u, v, u, v, …], …] da 0 a 1 ([] se non c'è).
 *  - hostOf({ raDeg, decDeg, distance }, results) → la regione HII della foto che contiene una zona
 *      di formazione stellare senza una misura moderna sua: ne prende la distanza;
 *  - space(field, { width, height }) → { stars: [[u, v, ly, B−V, Mv, nome]], w, h, vague } oppure null
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hii.js'), require('./galaxy.js'));
  else root.ALDistanze = factory(root.ALHII, root.ALGalaxy);
})(typeof self !== 'undefined' ? self : this, (HII, GALAXY) => {
  'use strict';

  const LY = 3.26156;

  /** Metodo dalla descrizione del catalogo: nel dubbio nessuno, non si indovina. */
  function methodKey(text) {
    const t = String(text || '').toLowerCase();
    if (/parallass|vlbi/.test(t)) return 'par';
    if (/supernov/.test(t)) return 'sup';
    if (/cefeid|rr lyr|gigant|punta del ramo|ramo orizzontale|stelle (?:più )?(?:brillanti|luminose)/.test(t)) return 'can';
    if (/redshift|hubble/.test(t)) return 'red';
    return '';
  }

  /** Distanza pubblicata o presa dalla stella illuminante (main/nebula-distances.js). */
  const fromPublished = (p) => (p && p.pc > 0 ? { pc: p.pc, lo: p.minus ? p.pc - p.minus : null, hi: p.plus ? p.pc + p.plus : null, how: p.how, key: methodKey(p.how) } : null);

  /** Contorno di un oggetto in frazioni della foto: al massimo 6 anelli di 90 punti. */
  function shapeOf(res, width, height) {
    const out = ((res.layers || {}).nome || []).find((el) => el.type === 'outline' && el.paths && el.paths.length); if (!out) return [];
    return out.paths.filter((p) => p.length >= 6).sort((a, b) => b.length - a.length).slice(0, 6).map((p) => {
      const n = p.length / 2; const step = Math.max(1, Math.ceil(n / 90)); const q = [];
      for (let i = 0; i < n; i += step) q.push(Math.round(p[2 * i] / width * 1e4) / 1e4, Math.round(p[2 * i + 1] / height * 1e4) / 1e4);
      return q;
    });
  }

  /** { pc, lo, hi, how, key, rough } per un risultato, o null se i cataloghi non danno la distanza. */
  function distanceOf(res) {
    const o = res.region; const kind = res.kind || 'hii';
    if (kind === 'galassia') {
      const d = GALAXY.distanceOf(o); if (!d) return null;
      if (d.measured) return { pc: d.mpc * 1e6, how: d.method, key: d.cluster ? '' : methodKey(d.method) };
      const two = (mpc) => mpc && Number((mpc * 1e6 * LY).toPrecision(2)) / LY; // ±20%: due cifre, come nel report (report/gruppi.js)
      return { pc: two(d.mpc), lo: two(d.lo), hi: two(d.hi), how: 'velocità di allontanamento e legge di Hubble', key: 'red', rough: !!d.rough };
    }
    if (kind === 'ammasso-galassie') {
      if (!(o.mpc > 0)) return null;
      return o.measured ? { pc: o.mpc * 1e6, how: 'luce delle sue galassie ellittiche', key: '' } : { pc: o.mpc * 1e6, how: 'redshift e legge di Hubble', key: 'red' };
    }
    if (kind === 'ammasso-globulare') return o.kpc > 0 ? { pc: o.kpc * 1e3, how: 'luminosità delle sue stelle del ramo orizzontale, come le RR Lyrae', key: 'can' } : null;
    if (kind === 'ammasso-aperto') {
      const d = o.distance; if (!d || !(d.pc > 0)) return null;
      return { pc: d.pc, lo: d.err ? d.pc - d.err : null, hi: d.err ? d.pc + d.err : null, how: d.method || d.how || 'luminosità e colore delle sue stelle, confrontati con i modelli', key: d.method || d.how ? methodKey(d.method || d.how) : 'can' };
    }
    if (kind === 'hii') {
      const d = HII.chooseNebulaDistance(o.distances); if (!d) return fromPublished(o.published);
      return { pc: d.pc, lo: d.errPc ? d.pc - d.errPc : null, hi: d.errPc ? d.pc + d.errPc : null, how: d.method || 'misura pubblicata, metodo non indicato nel catalogo', key: methodKey(d.method) };
    }
    const d = o.distance; if (!d || !(d.pc > 0)) return fromPublished(o.published);
    return { pc: d.pc, lo: d.lo || (d.err ? d.pc - d.err : null), hi: d.hi || (d.err ? d.pc + d.err : null), how: d.source || '', key: methodKey(d.source), rough: d.gaia === false || !!d.uncertain || !!d.rough };
  }

  /** Da ascensione retta, declinazione (gradi, J2000) e distanza al sistema della Galassia, con il Sole nell'origine. */
  function galactic(ra, dec, ly) {
    const R = Math.PI / 180; const a = ra * R; const d = dec * R; const v = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
    return [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]].map((m) => Math.round(ly * (m[0] * v[0] + m[1] * v[1] + m[2] * v[2])));
  }

  /** Separazione sul cielo in gradi. */
  function separation(a, b) {
    const R = Math.PI / 180; const s = Math.sin((b.decDeg - a.decDeg) * R / 2) ** 2 + Math.cos(a.decDeg * R) * Math.cos(b.decDeg * R) * Math.sin((b.raDeg - a.raDeg) * R / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(s))) / R;
  }

  /**
   * Nebulosa che contiene una zona di formazione stellare (es. IC1848A nella Nebulosa Anima).
   * Servono tutte e tre le condizioni: la zona non ha una misura moderna sua; cade dentro la
   * nebulosa; la vecchia stima del suo catalogo è compatibile con la distanza della nebulosa.
   * Nel dubbio null: le due distanze restano separate.
   * @returns {{ res, d }|null} d: distanza della nebulosa, come in distanceOf
   */
  function hostOf(zone, results) {
    const z = zone.distance; if (!z || !(z.pc > 0) || z.modern || !Number.isFinite(zone.raDeg) || !Number.isFinite(zone.decDeg)) return null;
    const size = (r) => r.region.sizeArcmin || r.region.majorArcmin || 0;
    const res = results.filter((r) => r.visible !== false && (r.kind || 'hii') === 'hii' && Number.isFinite(r.region.raDeg) && separation(zone, r.region) * 60 <= size(r) / 2)
      .sort((a, b) => size(a) - size(b)).find((r) => { const d = distanceOf(r); return d && z.pc / d.pc > 0.6 && z.pc / d.pc < 1.6; });
    return res ? { res, d: distanceOf(res) } : null;
  }

  function objects(results, { name, width, height }) {
    const out = [];
    results.forEach((res, i) => {
      if (res.kind === 'stelle' || res.kind === 'campo') return;
      // Una zona dentro una nebulosa della foto non è un oggetto a parte: sarebbe un doppione.
      if (res.kind === 'formazione' && ((res.region.distance && (res.region.distance.host || res.region.distance.partOf)) || hostOf(res.region, results))) return;
      const d = distanceOf(res); const ring = ((res.layers || {}).nome || []).find((el) => el.type === 'circle'); const p = (res.refs || [])[0] || ring; const c = ring || p;
      const round = (v) => (v > 0 ? Math.round(v * LY) : null);
      const nm = name(res); const common = res.region.commonName || '';
      out.push({ i, name: nm, common: common === nm ? '' : common, kind: res.kind || 'hii', ly: d ? round(d.pc) || 0 : 0, lo: d ? round(d.lo) : null, hi: d ? round(d.hi) : null,
        debated: !d && res.region.disputed ? [round(res.region.disputed.lo), round(res.region.disputed.hi)] : null, key: d ? d.key : '', how: d ? d.how : '', rough: !!(d && d.rough),
        u: p ? Math.round(p.x / width * 1000) / 1000 : null, v: p ? Math.round(p.y / height * 1000) / 1000 : null, r: c ? Math.round(Math.min(0.5, c.r / width) * 1000) / 1000 : 0, shape: d ? shapeOf(res, width, height) : [],
        gal: d && d.pc < 9e4 && !/^(galassia|ammasso-galassie)$/.test(res.kind) && Number.isFinite(res.region.raDeg) && Number.isFinite(res.region.decDeg) ? galactic(res.region.raDeg, res.region.decDeg, d.pc * LY) : null });
      // Oltre la Via Lattea: stesse coordinate, per la mappa vista da fuori.
      const o = out[out.length - 1]; o.ext = !o.gal && o.ly > 0 && Number.isFinite(res.region.raDeg) && Number.isFinite(res.region.decDeg) ? galactic(res.region.raDeg, res.region.decDeg, o.ly) : null;
    });
    return out;
  }

  function space(field, { width, height }) {
    if (!field) return null;
    // Le stelle prese da Hipparcos perché troppo brillanti per Gaia (u) hanno distanze meno precise.
    const good = field.stars.filter((s) => s.ly > 0 && s.u === undefined);
    return { w: width, h: height, vague: field.stars.length - good.length,
      stars: good.map((s) => [Math.round(s.x / width * 1e4) / 1e4, Math.round(s.y / height * 1e4) / 1e4, s.ly, Math.round(s.bv * 100) / 100, Math.round(s.mv * 10) / 10, s.n || 0]) };
  }

  return { objects, space, distanceOf, hostOf, methodKey };
});
