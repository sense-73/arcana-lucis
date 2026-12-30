'use strict';
/**
 * a.l. arcana lucis – main/cluster-catalog.js
 * Ammassi aperti, ammassi globulari e ammassi di galassie, da data/ammassi.json
 * (costruito con strumenti/converti-ammassi.js e strumenti/ammassi-gaia.js, che dà agli
 * ammassi aperti distanza ed età basate su Gaia). Nessuna richiesta in rete.
 */
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'ammassi.json');
const RAD = Math.PI / 180;
const C_KMS = 299792.458;
const H0 = 70;
let cache = null;

/** Nomi comuni in italiano. */
const COMMON = {
  M45: 'Pleiadi', M44: 'Presepe', M7: 'Ammasso di Tolomeo', M6: 'Ammasso Farfalla', M11: 'Ammasso dell\'Anitra Selvatica',
  M13: 'Ammasso di Ercole', 'NGC 869': 'Doppio Ammasso, h Persei', 'NGC 884': 'Doppio Ammasso, chi Persei',
  'NGC 457': 'Ammasso della Civetta', 'NGC 7789': 'Rosa di Carolina', 'Melotte 20': 'Ammasso di Alfa Persei',
  'Melotte 111': 'Chioma di Berenice', 'NGC 104': '47 Tucanae', 'NGC 5139': 'Omega Centauri'
};

/** Fonti basate su Gaia di distanza ed età (lettere usate in data/ammassi.json). */
const GAIA_SOURCES = {
  H: { method: 'parallasse Gaia delle sue stelle', ref: 'Hunt & Reffert 2024, A&A 686, A42 (Gaia DR3)' },
  C: { method: 'luce e i colori delle sue stelle (Gaia)', ref: 'Cantat-Gaudin et al. 2020, A&A 640, A1 (Gaia DR2)' },
  D: { method: 'luce e i colori delle sue stelle (Gaia)', ref: 'Dias et al. 2021, MNRAS 504, 356 (Gaia DR2)' }
};

/** Valori dalla letteratura, più precisi del catalogo (verificati sulle pubblicazioni). */
const LITERATURE = {
  M42: { distance: { pc: 388, err: 5, method: 'parallasse radio (VLBI)', ref: 'Kounkel et al. 2017, ApJ 834, 142' } },
  M45: {
    distance: { pc: 136.2, err: 1.2, method: 'parallasse radio (VLBI)', ref: 'Melis et al. 2014, Science 345, 1029' },
    age: { years: 125e6, ref: 'Barrado 2016, arXiv:1606.09448' },
    note: { title: 'La nube azzurra non è la loro culla',
      text: 'Le stelle si muovono rispetto alla nube a circa 11 km/s: non è il gas da cui sono nate, ma una nube che l\'ammasso sta attraversando per caso. È azzurra perché la polvere riflette la luce delle stelle calde.',
      ref: 'Bally & White 1986 (incontro casuale); NASA/ESA, IC 349 (velocità)' }
  }
};

/** Ammassi di galassie: nome italiano e, per i vicini, distanza misurata senza il redshift. */
const GALAXY_CLUSTERS = [
  { ra: 187.697, dec: 12.337, it: 'Ammasso della Vergine', of: 'della Vergine', mpc: 16.5, ref: 'Mei et al. 2007, ApJ 655, 144' },
  { ra: 54.616, dec: -35.448, it: 'Ammasso della Fornace', of: 'della Fornace', mpc: 20.0, ref: 'Blakeslee et al. 2009, ApJ 694, 556' },
  { ra: 194.930, dec: 27.939, it: 'Ammasso della Chioma', of: 'della Chioma', abell: 'Abell 1656', coma: true },
  { ra: 49.947, dec: 41.513, it: 'Ammasso di Perseo', of: 'di Perseo' }
];

function sep(ra1, dec1, ra2, dec2) {
  const s = Math.sin((dec2 - dec1) * RAD / 2) ** 2 + Math.cos(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.sin((ra2 - ra1) * RAD / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(s))) / RAD;
}

function load() {
  if (cache) return cache;
  let raw;
  try { raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (_) { return { open: [], globular: [], galaxies: [], sources: {} }; }
  const open = raw.aperti.map(([name, ngc, messier, ra, dec, diam, rad, pc, ebv, logAge, purity, stars, gaia]) => {
    const lit = LITERATURE[messier || name] || {};
    // Un file di prima dell'aggiornamento Gaia non ha l'ultima colonna: resta tutto da MWSC.
    const g = gaia || {}; const gd = GAIA_SOURCES[g.d]; const ga = GAIA_SOURCES[g.a];
    const old = !!gaia;
    return {
      kind: 'ammasso-aperto', name, messier: messier || null, aliases: [messier, ngc].filter(Boolean),
      commonName: COMMON[messier] || COMMON[name] || null, raDeg: ra, decDeg: dec,
      majorArcmin: diam || rad * 2, sizeArcmin: diam || rad * 2,
      distance: lit.distance || (pc ? { pc, err: null, method: gd ? gd.method : null, ref: gd ? gd.ref : null, range: g.dl || null, unconfirmed: old && !gd } : null),
      ebv: ebv || 0, age: lit.age || (logAge ? { years: 10 ** logAge, ref: ga ? ga.ref : null, catalog: true, range: g.al ? g.al.map((x) => 10 ** x) : null, unconfirmed: old && !ga } : null), note: lit.note || null,
      purity, stars: stars.map(([sra, sdec, v, bv, sn]) => ({ raDeg: sra, decDeg: sdec, v, bv, name: sn || null }))
    };
  });
  const globular = raw.globulari.map(([name, messier, alt, ra, dec, kpc, rgc, feh, v, rc, rh, cc]) => ({
    kind: 'ammasso-globulare', name, messier: messier || null, aliases: [messier, alt].filter(Boolean),
    commonName: COMMON[messier] || COMMON[name] || null, raDeg: ra, decDeg: dec, majorArcmin: rh * 2, sizeArcmin: rh * 2,
    kpc, galcenKpc: rgc, feh, v, coreArcmin: rc, halfArcmin: rh, collapsed: !!cc
  }));
  const galaxies = raw.galassie.map(([mcxc, abell, other, ra, dec, z, m500, r500]) => {
    const k = GALAXY_CLUSTERS.find((x) => sep(x.ra, x.dec, ra, dec) < 0.05) || {};
    const mpc = k.mpc || (z >= 0.01 ? z * C_KMS / H0 : null);
    const ab = abell || k.abell || null;
    // Dispersione delle velocità attesa dalla massa (σ ∝ M^1/3, circa 1000 km/s a 7·10¹⁴ masse solari).
    const sigma = 1000 * Math.cbrt(m500 / 7e14);
    return {
      kind: 'ammasso-galassie', name: k.it || ab || other || mcxc, of: k.of || null, messier: null, commonName: null,
      aliases: [k.it ? ab : null, mcxc].filter(Boolean), raDeg: ra, decDeg: dec, z, velKms: z * C_KMS, mpc,
      measured: !!k.mpc, distRef: k.ref || null, coma: !!k.coma, m500, r500Mpc: r500, sigmaKms: sigma,
      r500Deg: mpc ? r500 / mpc / RAD : null
    };
  }).filter((g) => g.r500Deg);
  cache = { open, globular, galaxies, sources: raw.fonti };
  return cache;
}

const settled = new Map();
/**
 * Ammasso con una distanza del 2013 mai confermata da Gaia, che coincide con una nebulosa di distanza nota
 * (NGC 2071, IC 446): sono stelle ancora nella loro nube, quindi vale la distanza della nebulosa. La vecchia
 * età si toglie, perché dipendeva dalla vecchia distanza.
 */
function settle(c) {
  if (!c.distance || !c.distance.unconfirmed) return c;
  if (!settled.has(c.name)) {
    const local = require('./local-catalog.js'); const plain = (s) => String(s).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const known = require('./nebula-distances.js').published([c.name]);
    const neb = known ? { name: c.name, published: known } : local.dustNebulae({ raDeg: c.raDeg, decDeg: c.decDeg }, 0.1).reflection
      .find((n) => n.published && [n.name, ...n.aliases].some((a) => plain(a).startsWith(plain(c.name)) && !/^\d/.test(plain(a).slice(plain(c.name).length))));
    settled.set(c.name, neb ? { ...c, age: null, distance: { pc: neb.published.pc, err: null, method: null, ref: null, range: null, host: c.name, how: neb.published.how } } : c);
  }
  return settled.get(c.name);
}

/** Ammassi che possono toccare il campo. Le stelle membri vanno solo con il loro ammasso. */
function clustersInField(center, radiusDeg) {
  const c = load();
  const near = (o, ext) => sep(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg + ext;
  return {
    open: c.open.filter((o) => near(o, Math.min(3, o.majorArcmin / 120))).map(settle),
    globular: c.globular.filter((o) => near(o, 0)),
    galaxies: c.galaxies.filter((o) => near(o, Math.min(8, 2 * o.r500Deg))),
    sources: c.sources
  };
}

/**
 * Ammasso di galassie VICINO (con distanza misurata) di cui la galassia fa parte: entro
 * 2 volte R500 e con velocità compatibile. Verso l'alto il limite è più stretto (2σ
 * invece di 3σ), perché dietro la Vergine ci sono gruppi più lontani e più veloci.
 */
function nearbyClusterOf(g) {
  if (!Number.isFinite(g.velKms)) return null;
  return load().galaxies.find((k) => k.measured && sep(k.raDeg, k.decDeg, g.raDeg, g.decDeg) <= 2 * k.r500Deg &&
    g.velKms - k.velKms <= 2 * k.sigmaKms && k.velKms - g.velKms <= 3 * k.sigmaKms) || null;
}

module.exports = { DATA_FILE, load, clustersInField, nearbyClusterOf };
