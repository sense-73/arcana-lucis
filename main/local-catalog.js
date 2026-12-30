'use strict';

/**
 * a.l. arcana lucis – main/local-catalog.js
 *
 * Catalogo interno distribuito con l'app (data/catalogo-al.json), usato
 * per primo e indipendente da qualsiasi servizio online:
 *  - regioni HII: Sharpless (1959), RCW (1960), WISE Catalog of Galactic HII
 *    Regions v3.0 (Anderson et al. 2014 e aggiornamenti), solo le regioni
 *    confermate (tipo K);
 *  - stelle calde O–B2 con tipo spettrale: Reed (2003, 2005).
 * Le fonti complete sono nel file JSON (campo "fonti") e in Impostazioni.
 *
 *  - nebulose NGC/IC: OpenNGC (Verga, CC-BY-SA 4.0), per nomi, posizioni e
 *    dimensioni moderne e per le regioni che gli altri cataloghi non separano
 *    (es. IC 434 dentro Sh2-277).
 * Il file si prepara con lo script dei dati fuori dall'app: qui si legge soltanto.
 */

const fs = require('fs');
const path = require('path');
const { inCone } = require('./local-stars.js');
const extraGalaxies = require('./extra-galaxies.js');
const clusterCatalog = require('./cluster-catalog.js');
const { italian } = require('../src/core/categorie.js');
const nebulaDistances = require('./nebula-distances.js');

const DATA_FILE = path.join(__dirname, '..', 'data', 'catalogo-al.json');
const GEOMETRY_FILE = path.join(__dirname, '..', 'data', 'geometrie.json');
const OBJECTS_FILE = path.join(__dirname, '..', 'data', 'oggetti-adp.json');
const NGC_FILE = path.join(__dirname, '..', 'data', 'nebulose-ngc.json');
const ALL_NGC_FILE = path.join(__dirname, '..', 'data', 'oggetti-ngc.json');
const NEARBY_FILE = path.join(__dirname, '..', 'data', 'galassie-vicine.json');
const DISTANCES_FILE = path.join(__dirname, '..', 'data', 'galassie-distanze.json');
const IDENT_FILE = path.join(__dirname, '..', 'data', 'identificazioni.json');
const DUST_FILE = path.join(__dirname, '..', 'data', 'nebulose-polvere.json');
const PN_FILE = path.join(__dirname, '..', 'data', 'nebulose-planetarie.json');
const ARP_FILE = path.join(__dirname, '..', 'data', 'galassie-arp.json');
const HH_FILE = path.join(__dirname, '..', 'data', 'oggetti-hh.json');
const SNR_FILE = path.join(__dirname, '..', 'data', 'resti-supernova.json');

/** Tipi di OpenNGC le cui dimensioni descrivono una nebulosa (non un ammasso). */
const NGC_NEBULA_TYPES = new Set(['HII', 'EmN', 'Neb']);

/** Traduzioni dei nomi comuni di SIMBAD più noti per le regioni HII. */
const NAMES_IT = {
  'Soul Nebula': 'Nebulosa Anima', 'Heart Nebula': 'Nebulosa Cuore', 'Pacman Nebula': 'Nebulosa Pacman',
  'Elephant Trunk Nebula': 'Nebulosa Proboscide di Elefante', 'Cave Nebula': 'Nebulosa Caverna',
  'Wizard Nebula': 'Nebulosa Mago', 'Fish Head Nebula': 'Nebulosa Testa di Pesce', 'Tadpole Nebula': 'Nebulosa Girino',
  'Flaming Star Nebula': 'Nebulosa Stella Fiammeggiante', 'Monkey Head Nebula': 'Nebulosa Testa di Scimmia',
  'Seagull Nebula': 'Nebulosa Gabbiano', 'Crescent Nebula': 'Nebulosa Crescente', 'Bubble Nebula': 'Nebulosa Bolla',
  'Lambda Orionis Ring': 'Anello di Lambda Orionis', "Barnard's Loop": 'Anello di Barnard', 'Running Chicken Nebula': 'Nebulosa Gallina che Corre',
  'Prawn Nebula': 'Nebulosa Gambero', "Cat's Paw Nebula": 'Nebulosa Zampa di Gatto', 'War and Peace Nebula': 'Nebulosa Guerra e Pace',
  'Statue of Liberty Nebula': 'Nebulosa Statua della Libertà', 'Thor\'s Helmet': 'Elmo di Thor', 'Gum Nebula': 'Nebulosa di Gum',
  'Carina Nebula': 'Nebulosa della Carena', 'Christmas Tree Cluster': 'Ammasso Albero di Natale', 'Cone Nebula': 'Nebulosa Cono'
};

/** Nomi comuni delle nebulose più fotografate che le tabelle dei cataloghi non riportano (chiavi come in normName). */
const NAMES_BY_CODE = {
  SH2101: 'Nebulosa Tulipano', SH2142: 'Nebulosa Mago', SH2155: 'Nebulosa Grotta', SH2184: 'Nebulosa Pacman', SH2298: 'Elmo di Thor',
  SH28: 'Nebulosa Zampa di Gatto', SH2252: 'Nebulosa Testa di Scimmia', SH2236: 'Nebulosa Girini', SH2308: 'Nebulosa Delfino',
  SH2296: 'Nebulosa Gabbiano', SH211: 'Nebulosa Aragosta', SH2264: 'Anello di Lambda Orionis', SH2276: 'Anello di Barnard'
};

/**
 * Voci dei cataloghi di regioni HII che sono altro: planetarie, resti di supernova, nebulose a
 * riflessione. Ognuna è già nel catalogo giusto (controllo di dicembre 2026, per nome e posizione).
 */
const OTHER_KIND = new Map([
  ...['Sh2-6', 'Sh2-176', 'RCW 21', 'RCW 24', 'RCW 44', 'RCW 69', 'RCW 76', 'RCW 90', 'RCW 100', 'RCW 101', 'RCW 124', 'RCW 136', 'RCW 181'].map((n) => [n, 'PN']),
  ...['RCW 37', 'RCW 86', 'RCW 89', 'RCW 103'].map((n) => [n, 'SNR']),
  ...['NGC 1432', 'NGC 2183', 'IC 448', 'IC 4591'].map((n) => [n, 'RNe'])
]);

/**
 * Stessa nebulosa nei cataloghi RCW e Sharpless, con centri troppo lontani per riconoscerla dalla
 * posizione (tabelle di corrispondenza dei due cataloghi). true: posizione e dimensione da RCW,
 * più vicine alla parte luminosa.
 */
const RCW_IS_SHARPLESS = {
  'RCW 7': ['Sh2-302'], 'RCW 11': ['Sh2-308'], 'RCW 16': ['Sh2-311'], 'RCW 127': ['Sh2-8', true], 'RCW 130': ['Sh2-10'], 'RCW 131': ['Sh2-11'],
  'RCW 146': ['Sh2-25'], 'RCW 147': ['Sh2-30'], 'RCW 149': ['Sh2-34'], 'RCW 153': ['Sh2-37'], 'RCW 167': ['Sh2-54'], 'RCW 174': ['Sh2-64']
};

const NAMES_BY_NGC = { 'IC 1848': 'Nebulosa Anima', 'IC 1805': 'Nebulosa Cuore' };

/** Tipi di OpenNGC che sono sempre regioni a emissione. */
const NGC_ALWAYS_HII = new Set(['HII', 'EmN']);
/** Tipi generici ("nebulosa", "ammasso con nebulosa"): HII solo se un catalogo HII lo conferma. */
const NGC_IF_CONFIRMED = new Set(['Neb', 'Cl+N']);
const ARCMIN = 1 / 60;
let objectsCache = null;

/** Tipi WISE inclusi: K = regione HII confermata (righe di ricombinazione o Hα). */
const WISE_TYPES = new Set(['K']);

/**
 * Voci di Sharpless che non sono regioni HII (resti di supernova): non vanno
 * analizzate con il modello "Regione HII". Restano utilizzabili per tradurre
 * un nome in coordinate.
 */
const NOT_HII = new Set([
  'Sh2-244', // M1, Nebulosa del Granchio (resto di supernova)
  'Sh2-240', // Simeis 147 (resto di supernova)
  'Sh2-248', // IC 443 (resto di supernova)
  'Sh2-103', // Cygnus Loop (resto di supernova)
  'Sh2-221', // HB 9 (resto di supernova)
  'Sh2-224', // VRO 42.05.01 (resto di supernova)
  'Sh2-91',  // filamenti del resto di supernova G65.3+5.7
  'Sh2-94',  // filamenti del resto di supernova G65.3+5.7
  'RCW 114'  // resto di supernova G343.0-06.0 (Kim et al. 2010; Shternin et al. 2019)
]);

/**
 * Regioni HII con una storia diversa da quella tipica ("stelle nate lì che accendono la loro nube").
 * Solo casi verificati sulle pubblicazioni. ejecta: nella nebulosa c'è anche materiale perso dalla stella.
 */
const WR_REF = 'Stock & Barlow 2010, MNRAS 409, 1429 (nebulose attorno a stelle Wolf-Rayet)';
const RUN_REF = 'Hoogerwerf et al. 2001, A&A 365, 49 (stelle in fuga)';
const bubble = (star, ejecta, hd = null) => ({ kind: 'bolla', star, ejecta, hd, ref: WR_REF });
const NATURE = {
  NGC2359: bubble('WR 7', false, 'HD 56925'), NGC3199: bubble('WR 18', false, 'HD 89358'), NGC6888: bubble('WR 136', true, 'HD 192163'), SH2308: bubble('WR 6', true, 'HD 50896'),
  RCW58: bubble('WR 40', true, 'HD 96548'), RCW104: bubble('WR 75', true, 'HD 147419'), SH280: bubble('WR 124', true),
  SH2220: { kind: 'fuga', star: 'ξ Persei', from: 'dall\'associazione stellare Perseus OB2', ref: RUN_REF },
  SH227: { kind: 'fuga', star: 'ζ Ophiuchi', from: 'da un gruppo di stelle vicino, che ha lasciato probabilmente quando la sua compagna è esplosa come supernova', ref: RUN_REF },
  SH2229: { kind: 'fuga', star: 'AE Aurigae', from: 'dalla regione della Nebulosa di Orione, che ha lasciato circa due o tre milioni di anni fa', ref: RUN_REF }
};
/** Ammasso dentro la regione, le cui stelle più calde la accendono (chiavi come in normName). */
const HOME_CLUSTER = {
  SH2275: 'NGC 2244', SH2190: 'IC 1805', SH2199: 'IC 1848', SH249: 'NGC 6611', SH245: 'NGC 6618', SH225: 'NGC 6530', SH2131: 'Trumpler 37', SH2184: 'IC 1590',
  SH2234: 'Stock 8', SH2236: 'NGC 1893', SH2237: 'NGC 1931', SH2273: 'NGC 2264', SH2142: 'NGC 7380', SH2281: 'del Trapezio', NGC1976: 'del Trapezio'
};
/** Voci del catalogo del 1992 che non sono planetarie: M 1-67 è la nebulosa della stella Wolf-Rayet WR 124. */
const NOT_PLANETARY = new Set(['M 1-67']);
/** Planetarie con una misura diretta migliore di quella dei cataloghi: Frew et al. 2016, MNRAS 455, 1459, tabella delle distanze per espansione. */
const PN_DISTANCES = {
  'NGC 7027': { pc: 920, lo: 820, hi: 1020, gaia: true, source: 'velocità di espansione della nebulosa, misurata con radiotelescopi (Zijlstra et al. 2008)' },
  'NGC 6302': { pc: 1170, lo: 1030, hi: 1310, gaia: true, source: 'velocità di espansione della nebulosa, misurata su foto riprese a distanza di anni (Meaburn et al. 2008)' }
};
/** Una sola voce per planetaria: alcune sono elencate due volte, a pochi secondi d'arco. Resta quella confermata con la distanza migliore. */
function dropTwins(list) {
  const score = (o) => (o.status === 'A' ? 0 : 4) + (o.distance ? (o.distance.gaia ? 2 : 1) : 0);
  const byKey = new Map();
  for (const o of list) { const k = normName(o.name); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(o); }
  return list.filter((o) => !byKey.get(normName(o.name)).some((x) => x !== o && separationDeg(o.raDeg, o.decDeg, x.raDeg, x.decDeg) * 3600 < 30 &&
    (score(x) > score(o) || (score(x) === score(o) && list.indexOf(x) < list.indexOf(o)))));
}

/**
 * Nomi comuni → voce del catalogo, per trovare la posizione di partenza del
 * plate solving senza SIMBAD. Identificazioni standard tra cataloghi.
 */
const ALIASES = {
  M1: 'Sh2-244', M8: 'Sh2-25', M16: 'Sh2-49', M17: 'Sh2-45', M20: 'Sh2-30',
  M42: 'Sh2-281', M43: 'Sh2-281', NGC1976: 'Sh2-281', NGC1982: 'Sh2-281',
  NGC6523: 'Sh2-25', NGC6611: 'Sh2-49', NGC6618: 'Sh2-45', NGC6514: 'Sh2-30',
  NGC7000: 'Sh2-117', IC1396: 'Sh2-131', NGC2237: 'Sh2-275', NGC2244: 'Sh2-275',
  IC1805: 'Sh2-190', IC1848: 'Sh2-199', NGC281: 'Sh2-184', NGC1499: 'Sh2-220',
  NGC2024: 'Sh2-277', NGC7538: 'Sh2-158', NGC6357: 'Sh2-11', NGC6334: 'Sh2-8'
};

/**
 * Voci della tabella che indicano una parte della regione Sharpless, non la
 * regione intera: M43 (NGC 1982) è una regione HII distinta dentro Sh2-281,
 * NGC 2244 è l'ammasso al centro della Rosetta. Tutte le altre sono lo stesso
 * oggetto (es. NGC 1499 = Sh2-220, Nebulosa California).
 */
const PART_OF = new Set(['M43', 'NGC1982', 'NGC2244']);

let cache = null;

function separationDeg(ra1, dec1, ra2, dec2) {
  const r = Math.PI / 180;
  const s = Math.sin(((dec2 - dec1) * r) / 2) ** 2 +
    Math.cos(dec1 * r) * Math.cos(dec2 * r) * Math.sin(((ra2 - ra1) * r) / 2) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(s)))) / r;
}

/** Normalizza un nome per il confronto: "Sh 2-281" → "SH2281", "M 42" → "M42". */
function normName(s) {
  return String(s || '').toUpperCase().replace(/^SH\s*2\s*-?\s*/, 'SH2').replace(/[\s_\-.]/g, '');
}

/** Legge il catalogo (una volta sola). Restituisce null se il file manca. */
function load() {
  if (cache) return cache;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (_) {
    return null;
  }
  const rc = raw.regioni_colonne;
  const sc = raw.stelle_colonne;
  const pick = (cols, row) => Object.fromEntries(cols.map((c, i) => [c, row[i]]));

  const regions = [];
  const sharplessByNumber = new Map();
  for (const row of raw.regioni) {
    const r = pick(rc, row);
    if (r.catalogo === 'WISE' && !WISE_TYPES.has(r.tipo_wise)) continue;
    const aliases = String(r.identificazioni || '').split(/[;,]/).map((a) => a.trim()).filter(Boolean);
    const entry = {
      oid: null,
      name: r.nome,
      raDeg: r.ra,
      decDeg: r.dec,
      otype: 'HII',
      spType: null,
      sizeArcmin: Number.isFinite(r.diam_max_arcmin) && r.diam_max_arcmin > 0 ? r.diam_max_arcmin : null,
      catalog: r.catalogo,
      aliases,
      notHII: NOT_HII.has(r.nome),
      distances: Number.isFinite(r.dist_pc)
        ? [{ value: r.dist_pc, unit: 'pc', minusErr: r.e_dist_pc, plusErr: r.e_dist_pc,
          method: r.dist_autore ? `parallasse, ${r.dist_autore} (via catalogo WISE v3.0)` : 'parallasse (catalogo WISE v3.0)', bibcode: null }]
        : []
    };
    regions.push(entry);
    if (r.catalogo === 'Sharpless') sharplessByNumber.set(r.nome.replace('Sh2-', ''), entry);
  }

  const ids = loadIdentities();
  const merged = unifyRegions(regions, sharplessByNumber, loadNgc(), ids);
  // Sharpless che sono in realtà nebulose a riflessione (es. Sh2-136, la Nebulosa
  // Fantasma, vdB 141): classificate così dal catalogo DSO di Stellarium e senza
  // controparte nel censimento WISE delle regioni HII (Anderson et al. 2014).
  const nonHii = sharplessNonHii();
  for (const r of merged) {
    if (r.catalog !== 'Sharpless' || !nonHii.has(r.name)) continue;
    if ((r.aliases || []).some((x) => /^WISE /.test(x))) continue;
    r.notHII = true;
    r.notHIIType = nonHii.get(r.name) === 'DN' ? 'DNe' : 'RNe';
  }
  // Voci Sharpless e RCW che sono nebulose planetarie (es. Sh2-274 = Abell 21, Sh2-216): stesso posto e
  // misura simile a una planetaria di catalogo, e nessuna conferma come regione HII nel censimento WISE.
  const planetary = pnCatalog().list;
  for (const r of merged) {
    if (r.notHII || !/^(Sharpless|RCW)$/.test(r.catalog) || (r.aliases || []).some((x) => /^WISE /.test(x))) continue;
    const size = r.sizeArcmin || 0;
    const twin = size && planetary.find((o) => {
      const d = (2 * o.radiusArcsec) / 60;
      return d > 0 && size / d < 4 && size / d > 0.25 && separationDeg(r.raDeg, r.decDeg, o.raDeg, o.decDeg) * 60 < Math.max(1.5, 0.5 * d);
    });
    if (twin) { r.notHII = true; r.notHIIType = 'PN'; }
  }
  for (const r of merged) if (OTHER_KIND.has(r.name)) { r.notHII = true; r.notHIIType = OTHER_KIND.get(r.name); }
  for (const r of merged) {
    const key = [r.name, r.ngcName, ...(r.aliases || [])].filter(Boolean).map(normName).find((k) => NATURE[k]);
    if (key && !r.notHII) r.nature = NATURE[key];
    const home = [r.name, r.ngcName].filter(Boolean).map(normName).find((k) => HOME_CLUSTER[k]);
    if (home && !r.notHII) r.homeCluster = HOME_CLUSTER[home];
  }
  // Regioni HII di altre galassie (NGC 5461 in M101, NGC 604 in M33…): appartengono
  // al modello "Galassia", non a quello delle regioni HII della Via Lattea.
  for (const r of merged) {
    if (r.notHII) continue;
    const host = galaxyHost(r.raDeg, r.decDeg);
    if (host) { r.notHII = true; r.notHIIType = 'HII extragalattica'; r.hostGalaxy = host.messier || host.name; }
  }
  // Nome comune da SIMBAD per le regioni che non ne hanno (es. "Soul Nebula" →
  // "Nebulosa Anima"), in italiano quando la traduzione è nota.
  for (const r of merged) {
    if (r.commonName) continue;
    const en = [r.name, ...r.aliases].map((a) => ids.commonName(a)).find(Boolean);
    if (en) r.commonName = NAMES_IT[en] || en;
  }
  for (const r of merged) if (!r.notHII && NAMES_BY_CODE[normName(r.name)]) r.commonName = NAMES_BY_CODE[normName(r.name)];
  // Nebulose note che le tabelle dei nomi conoscono solo come ammasso centrale.
  for (const r of merged) if (!r.commonName && !r.notHII && NAMES_BY_NGC[r.ngcName]) r.commonName = NAMES_BY_NGC[r.ngcName];
  // Senza un nome comune, il numero NGC o IC: di solito è più conosciuto di quello Sharpless (IC 417 = Sh2-234).
  for (const r of merged) if (!r.commonName && !r.notHII && r.ngcName && r.ngcName !== r.name) r.commonName = r.ngcName;

  // Distanza pubblicata, per le regioni che nei cataloghi non ne hanno una (data/distanze-nebulose.json).
  for (const r of merged) {
    if (r.notHII) continue;
    // Se studi più recenti non concordano, o danno una misura migliore, il valore del catalogo WISE non basta.
    if (r.distances.length) {
      const names = [r.name, r.ngcName, ...r.aliases]; const p = nebulaDistances.published(names);
      if (!nebulaDistances.disputed(names) && !(p && p.replaces)) continue;
      r.distances = [];
    }
    r.published = nebulaDistances.published([r.name, r.ngcName, ...r.aliases]);
    if (!r.published) r.disputed = nebulaDistances.disputed([r.name, r.ngcName, ...r.aliases]);
  }

  // Geometria dalla letteratura (direzione del flusso), per le regioni documentate.
  let geometry = {};
  try {
    geometry = JSON.parse(fs.readFileSync(GEOMETRY_FILE, 'utf8')).regioni || {};
  } catch (_) { /* file facoltativo */ }
  for (const r of merged) {
    const g = geometry[r.name] || r.aliases.map((a) => geometry[a]).find(Boolean);
    if (!g) continue;
    r.literature = {
      commonName: italian(g.nome_comune) || null,
      flowPaDeg: Number.isFinite(g.flusso_pa) ? g.flusso_pa : null,
      flowDirection: g.flusso_direzione || null,
      towardObserver: !!g.verso_osservatore,
      cavity: !!g.cavita,
      text: g.testo || null,
      source: g.fonte || null,
      ionizingStar: g.stella_ionizzante ? {
        name: g.stella_ionizzante.nome,
        hd: g.stella_ionizzante.hd || null,
        spType: g.stella_ionizzante.tipo || null,
        // Stella che non è nel catalogo di Reed: la posizione è scritta nel file dei dati.
        ...(Number.isFinite(g.stella_ionizzante.ra) ? { raDeg: g.stella_ionizzante.ra, decDeg: g.stella_ionizzante.dec } : {}),
        visible: g.stella_ionizzante.visibile !== false,
        text: g.stella_ionizzante.testo || null,
        source: g.stella_ionizzante.fonte || null
      } : null
    };
  }

  const stars = raw.stelle.map((row) => {
    const s = pick(sc, row);
    // Nomi brevi: "HD …" o "BD …" se ci sono, altrimenti il numero del catalogo di Reed
    // (i nomi lunghi tipo "AJ 106, 1906 N6611-584" sono riferimenti bibliografici).
    const clean = String(s.nome).replace(/\s+/g, ' ').trim();
    const short = /^(HD|BD|CD|CPD|HR)\b/.test(clean) || clean.length <= 14 ? clean : `ALS ${s.ALS}`;
    return {
      oid: null,
      name: short,
      raDeg: s.ra,
      decDeg: s.dec,
      otype: '*',
      spType: s.tipo_spettrale,
      vmag: s.V,
      spTypeBibcode: s.bibcode,
      gaiaDr3: null,
      source: 'Reed'
    };
  });

  // Stella ionizzante dalla letteratura: posizione e tipo dal catalogo di Reed (per HD).
  for (const r of merged) {
    const ion = r.literature && r.literature.ionizingStar;
    if (!ion || !ion.hd) continue;
    // Più righe con lo stesso HD (componenti di un sistema): la più luminosa.
    const s = stars.filter((x) => normName(x.name) === normName(ion.hd))
      .sort((a, b) => (a.vmag ?? 99) - (b.vmag ?? 99))[0];
    if (s) Object.assign(ion, { raDeg: s.raDeg, decDeg: s.decDeg, spType: ion.spType || s.spType, catalogName: s.name });
  }

  const byName = new Map();
  for (const r of merged) {
    byName.set(normName(r.name), r);
    for (const a of r.aliases) if (!byName.has(normName(a))) byName.set(normName(a), r);
  }
  for (const s of stars) byName.set(normName(s.name), s);

  cache = { regions: merged, stars, byName, sources: raw.fonti, version: raw.versione };
  return cache;
}

/**
 * Altri nomi delle nebulose secondo SIMBAD (data/identificazioni.json, prodotto da
 * strumenti/costruisci-identificazioni.js). Restituisce una funzione same(a, b):
 * vero se SIMBAD dice che i due nomi indicano lo stesso oggetto. File facoltativo.
 */
function loadIdentities() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(IDENT_FILE, 'utf8'));
  } catch (_) {
    return { same: () => false, others: () => [], commonName: () => null };
  }
  const map = new Map();
  const link = (a, b) => {
    const ka = normName(a); const kb = normName(b);
    if (!map.has(ka)) map.set(ka, new Set());
    if (!map.has(kb)) map.set(kb, new Set());
    map.get(ka).add(kb);
    map.get(kb).add(ka);
  };
  for (const [name, others] of Object.entries(raw.nomi || {})) {
    for (const o of others) if (!/^NAME /.test(o)) link(name, o);
  }
  // Nomi comuni di SIMBAD ("NAME Soul Nebula"), per le regioni senza nome comune.
  const common = new Map();
  for (const [name, others] of Object.entries(raw.nomi || {})) {
    const n = others.find((o) => /^NAME /.test(o));
    if (n) common.set(normName(name), n.replace(/^NAME /, ''));
  }
  return {
    same: (a, b) => !!(map.get(normName(a)) && map.get(normName(a)).has(normName(b))),
    others: (a) => [...(map.get(normName(a)) || [])],
    commonName: (a) => common.get(normName(a)) || null
  };
}

/** Nebulose di OpenNGC che possono essere regioni HII (file facoltativo). */
function loadNgc() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(NGC_FILE, 'utf8'));
  } catch (_) {
    return [];
  }
  const cols = raw.colonne;
  return raw.oggetti.map((row) => {
    const o = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
    const maj = Number(o.asse_magg_arcmin);
    const min = Number(o.asse_min_arcmin);
    // Diametro del cerchio: media geometrica degli assi (l'orientamento spesso manca).
    const size = maj > 0 ? (min > 0 ? Math.sqrt(maj * min) : maj) : null;
    return {
      name: o.nome, type: o.tipo, raDeg: o.ra, decDeg: o.dec,
      sizeArcmin: size ? Math.round(size * 10) / 10 : null,
      majorArcmin: maj > 0 ? maj : null,
      messier: o.messier, commonName: o.nome_it || o.nome_en || null,
      identifiers: o.identificativi || []
    };
  });
}

/**
 * Stessa nebulosa? Centri vicini rispetto alla più piccola delle due:
 * entro max(5′, 1/4 del diametro minore).
 */
function sameNebula(a, b) {
  const da = a.sizeArcmin || 10;
  const db = b.sizeArcmin || 10;
  const sep = separationDeg(a.raDeg, a.decDeg, b.raDeg, b.decDeg);
  return sep <= Math.max(5 * ARCMIN, (0.25 * Math.min(da, db)) * ARCMIN);
}

/**
 * Unisce le voci dei diversi cataloghi che descrivono la stessa nebulosa.
 *
 * Regole (verificate su Fiamma/IC 434, M42/M43, M16):
 * 1. Il catalogo WISE dichiara le corrispondenze ("S277;NGC2024"): sono i legami
 *    espliciti tra una voce Sharpless e una nebulosa NGC/IC.
 * 2. Se la nebulosa NGC/IC coincide con la voce Sharpless (stessa posizione), la
 *    voce Sharpless resta e prende il nome NGC/IC e il nome comune.
 * 3. Se non coincide (es. Sh2-277: Sharpless 1959 la centra sulla Testa di Cavallo
 *    con 2° di diametro; la Fiamma è 37′ più a nord, 30′), la nebulosa NGC/IC
 *    diventa la regione con posizione e dimensione moderne e prende il nome
 *    Sharpless; la voce Sharpless, se nessuna nebulosa la conferma, non si usa.
 * 4. Le nebulose NGC/IC di tipo HII o EmN senza legami: si fondono con una voce
 *    Sharpless/RCW/WISE nella stessa posizione, altrimenti sono regioni a sé.
 *    Quelle di tipo generico (Neb, Cl+N) si usano solo se confermate da un legame.
 * 5. Le altre voci WISE con un numero Sharpless si fondono con quella voce, come prima.
 */
function unifyRegions(regions, sharplessByNumber, ngc, ids = { same: () => false, others: () => [] }) {
  const ngcByKey = new Map(ngc.map((n) => [normName(n.name), n]));
  const regionByKey = new Map(regions.map((r) => [normName(r.name), r]));
  const isPart = (n) => PART_OF.has(normName(n.name)) || (n.messier && PART_OF.has(n.messier));
  const sharplessOf = new Map(); // nebulosa NGC → voce Sharpless (legame esplicito)
  const wiseOf = new Map();      // nebulosa NGC → voce WISE che la nomina
  for (const r of regions) {
    if (r.catalog !== 'WISE') continue;
    const sNum = r.aliases.map((a) => (a.match(/^S(\d{1,3})$/) || [])[1]).find(Boolean);
    for (const a of r.aliases) {
      const n = ngcByKey.get(normName(a.replace(/^(NGC|IC)\s*/, '$1 ')));
      if (!n) continue;
      if (!wiseOf.has(n) || (r.sizeArcmin || 0) > (wiseOf.get(n).sizeArcmin || 0)) wiseOf.set(n, r);
      if (sNum && sharplessByNumber.has(sNum)) sharplessOf.set(n, sharplessByNumber.get(sNum));
    }
  }
  // Legami dalla tabella dei nomi (M43 → Sh2-281 significa "fa parte di", non "è"):
  // servono solo a riconoscere la stessa nebulosa, non a darle il nome Sharpless.
  const aliasOnly = new Set(); // "fa parte di": niente nome Sharpless, regione a sé
  const identity = new Set();  // "è lo stesso oggetto": una sola regione
  for (const n of ngc) {
    const own = ALIASES[normName(n.name)] ? normName(n.name) : (n.messier && ALIASES[n.messier] ? n.messier : null);
    if (own && !sharplessOf.has(n)) {
      const sh = sharplessByNumber.get(ALIASES[own].replace('Sh2-', ''));
      if (!sh) continue;
      sharplessOf.set(n, sh);
      const part = PART_OF.has(own) || PART_OF.has(normName(n.name)) || (n.messier && PART_OF.has(n.messier));
      if (part) aliasOnly.add(n); else identity.add(n);
    }
  }
  // Legami da SIMBAD (data/identificazioni.json): stesso oggetto con codici diversi.
  const wiseToSharpless = new Map(); // voce WISE → voce Sharpless (stesso oggetto)
  const rcwToSharpless = new Map();  // voce RCW → voce Sharpless (stesso oggetto)
  for (const sh of sharplessByNumber.values()) {
    for (const other of ids.others(sh.name)) {
      const n = ngcByKey.get(other);
      if (n && !sharplessOf.has(n) && !isPart(n)) { sharplessOf.set(n, sh); identity.add(n); continue; }
      const r = regionByKey.get(other);
      if (!r || r === sh) continue;
      if (r.catalog === 'WISE' && !wiseToSharpless.has(r)) wiseToSharpless.set(r, sh);
      if (r.catalog === 'RCW' && !rcwToSharpless.has(r)) rcwToSharpless.set(r, sh);
    }
  }
  for (const n of ngc) {
    for (const other of ids.others(n.name)) {
      const r = regionByKey.get(other);
      if (r && r.catalog === 'WISE' && !wiseOf.has(n)) wiseOf.set(n, r);
    }
  }

  const addNames = (target, n) => {
    for (const a of [n.name, n.messier]) if (a && !target.aliases.includes(a) && a !== target.name) target.aliases.push(a);
    if (!target.commonName && n.commonName) target.commonName = n.commonName;
    if (!target.ngcName) target.ngcName = n.name;
  };
  const used = new Set();        // voci WISE assorbite
  const superseded = new Set();  // voci Sharpless sostituite da una nebulosa moderna
  const confirmedBy = new Map(); // voce Sharpless → c'è una nebulosa NGC che coincide
  const out = [];

  // Regole 1–3: legami espliciti.
  const linked = ngc.filter((n) => sharplessOf.has(n) || wiseOf.has(n));
  for (const n of linked) {
    const sh = sharplessOf.get(n);
    if (sh && sameNebula(sh, n)) {
      addNames(sh, n);
      confirmedBy.set(sh, true);
      n.done = true;
    }
  }
  for (const n of linked) {
    if (n.done) continue;
    const sh = sharplessOf.get(n);
    const w = wiseOf.get(n);
    if (sh && identity.has(n)) {
      // Stesso oggetto per la tabella dei nomi, ma centri dei cataloghi lontani
      // (es. Sh2-220 = NGC 1499, Nebulosa California: 35′ tra i due centri):
      // una sola regione con il nome Sharpless e centro e dimensioni moderne di OpenNGC.
      // Le dimensioni di OpenNGC si usano solo se descrivono la nebulosa: per un
      // ammasso (es. IC 1848, l'ammasso al centro dell'Anima, 40′ × 10′) restano
      // posizione e dimensioni di Sharpless.
      if (NGC_NEBULA_TYPES.has(n.type)) {
        Object.assign(sh, {
          raDeg: n.raDeg, decDeg: n.decDeg,
          sizeArcmin: n.sizeArcmin || sh.sizeArcmin,
          majorArcmin: n.majorArcmin || sh.majorArcmin || sh.sizeArcmin
        });
      }
      addNames(sh, n);
      confirmedBy.set(sh, true);
      if (w) { if (!sh.aliases.includes(w.name)) sh.aliases.push(w.name); used.add(w); }
      n.done = true;
      continue;
    }
    const entry = {
      oid: null, name: n.name, raDeg: n.raDeg, decDeg: n.decDeg, otype: 'HII', spType: null,
      sizeArcmin: n.sizeArcmin || (w && w.sizeArcmin) || null, majorArcmin: n.majorArcmin || (w && w.sizeArcmin) || null,
      catalog: 'OpenNGC', aliases: [],
      notHII: false, distances: w ? w.distances.map((d) => ({ ...d })) : [], commonName: n.commonName, ngcName: n.name
    };
    if (n.messier) entry.aliases.push(n.messier);
    if (sh && !aliasOnly.has(n)) {
      entry.aliases.push(sh.name);
      if (!entry.distances.length && sh.distances.length) entry.distances = sh.distances.map((d) => ({ ...d }));
      // La voce Sharpless non si usa più se nessuna nebulosa la conferma e la contiene.
      if (!confirmedBy.has(sh) && separationDeg(sh.raDeg, sh.decDeg, n.raDeg, n.decDeg) * 60 <= (sh.sizeArcmin || 0) / 2) superseded.add(sh);
    }
    if (w) { entry.aliases.push(w.name); used.add(w); }
    n.done = true;
    out.push(entry);
  }

  // Regola 5 e voci di catalogo.
  for (const r of regions) {
    if (used.has(r) || superseded.has(r)) continue;
    if (r.catalog === 'WISE') {
      const sNum = r.aliases.map((a) => (a.match(/^S(\d{1,3})$/) || [])[1]).find(Boolean);
      const sh = (sNum && sharplessByNumber.get(sNum)) || wiseToSharpless.get(r);
      if (sh && !superseded.has(sh)) {
        if (!sh.distances.length && r.distances.length) sh.distances = r.distances;
        sh.aliases.push(r.name);
        continue;
      }
    }
    out.push(r);
  }

  // Regola 6: una voce RCW nella stessa posizione di una voce Sharpless è la stessa
  // nebulosa (es. RCW 165 = Sh2-49 = M16): si tiene Sharpless, con il nome RCW.
  for (let i = out.length - 1; i >= 0; i--) {
    const r = out[i];
    if (r.catalog !== 'RCW') continue;
    const sh = (rcwToSharpless.has(r) && out.includes(rcwToSharpless.get(r)) && rcwToSharpless.get(r)) ||
      out.find((x) => x.catalog === 'Sharpless' && !x.notHII && sameNebula(x, r) &&
        Math.max(x.sizeArcmin || 10, r.sizeArcmin || 10) / Math.min(x.sizeArcmin || 10, r.sizeArcmin || 10) <= 3);
    if (!sh) continue;
    sh.aliases.push(r.name);
    if (!sh.distances.length && r.distances.length) sh.distances = r.distances;
    out.splice(i, 1);
  }

  // Regola 4: nebulose HII/EmN senza legami.
  for (const n of ngc) {
    if (n.done || !NGC_ALWAYS_HII.has(n.type)) continue;
    const twin = out.find((r) => !r.notHII && (r.catalog !== 'OpenNGC') && sameNebula(r, n));
    if (twin) { addNames(twin, n); continue; }
    out.push({
      oid: null, name: n.name, raDeg: n.raDeg, decDeg: n.decDeg, otype: 'HII', spType: null,
      sizeArcmin: n.sizeArcmin, majorArcmin: n.majorArcmin, catalog: 'OpenNGC', aliases: n.messier ? [n.messier] : [],
      notHII: false, distances: [], commonName: n.commonName, ngcName: n.name
    });
  }

  // Regola 7: le nebulose NGC/IC non usate come regioni (tipi generici non confermati,
  // es. NGC 1977 "Running Man" dentro Sh2-279) danno solo il nome comune alla regione
  // HII nella stessa posizione, se questa non ne ha già uno.
  for (const n of ngc) {
    if (n.done || !n.commonName) continue;
    const twin = out.find((r) => !r.notHII && !r.commonName && sameNebula(r, n));
    if (!twin) continue;
    twin.commonName = n.commonName;
    if (!twin.aliases.includes(n.name)) twin.aliases.push(n.name);
  }

  // Regola 8: una voce che esiste solo nel catalogo WISE (nessun nome Sharpless,
  // RCW, NGC o IC), con il centro dentro una regione catalogata almeno due volte
  // più grande, è una parte di quella regione (es. i pezzi WISE dentro l'Anima):
  // diventa un suo nome secondario, senza contorno proprio. È anche ciò che fanno
  // Stellarium e PixInsight, che non mostrano i pezzi WISE.
  const named = out.filter((r) => r.catalog !== 'WISE' && !r.notHII);
  for (let i = out.length - 1; i >= 0; i--) {
    const w = out[i];
    if (w.catalog !== 'WISE' || w.aliases.some((a) => /^(S\d|NGC|IC)/.test(a))) continue;
    const host = partHost(w, named);
    if (!host) continue;
    host.aliases.push(w.name);
    if (!host.distances.length && w.distances.length) host.distances = w.distances.map((d) => ({ ...d }));
    out.splice(i, 1);
  }

  // Regola 9: una voce WISE con quasi lo stesso centro e una dimensione simile a quella di
  // una nebulosa Sharpless, RCW, NGC o IC è la stessa nebulosa vista nell'infrarosso, anche
  // se il catalogo non lo dichiara (es. WISE G190.095+00.516 = Sh2-252): diventa un suo nome
  // secondario. Separate, le due si dividerebbero la foto con un contorno che non esiste.
  for (let i = out.length - 1; i >= 0; i--) {
    const w = out[i];
    if (w.catalog !== 'WISE') continue;
    const host = sameExtent(w, named);
    if (!host) continue;
    if (!host.aliases.includes(w.name)) host.aliases.push(w.name);
    if (!host.distances.length && w.distances.length) host.distances = w.distances.map((d) => ({ ...d }));
    out.splice(i, 1);
  }

  // Regola 10: corrispondenze sicure tra RCW e Sharpless. Per ultima: prima le due voci devono
  // avere raccolto ognuna i propri pezzi WISE, altrimenti tornerebbero regioni separate.
  for (const [rcw, [code, fromRcw]] of Object.entries(RCW_IS_SHARPLESS)) {
    const r = out.find((x) => x.name === rcw); const sh = out.find((x) => x.name === code);
    if (!r || !sh) continue;
    for (const n of [r.name, ...r.aliases]) if (!sh.aliases.includes(n)) sh.aliases.push(n);
    if (!sh.distances.length && r.distances.length) sh.distances = r.distances;
    if (fromRcw) Object.assign(sh, { raDeg: r.raDeg, decDeg: r.decDeg, sizeArcmin: r.sizeArcmin, majorArcmin: r.majorArcmin || r.sizeArcmin });
    out.splice(out.indexOf(r), 1);
  }
  return out;
}

/**
 * Nebulosa con un nome che coincide con una voce WISE: centri entro un quarto del diametro
 * minore e dimensioni entro un fattore 3. Regola controllata su tutto il catalogo (dicembre
 * 2026: 15 voci). Se più d'una: prima le Sharpless, poi quella con il centro più vicino.
 */
function sameExtent(w, named) {
  let best = null; let bestRank = Infinity;
  for (const r of named) {
    const a = 2 * extentArcmin(r); const b = 2 * extentArcmin(w);
    if (!(r.majorArcmin || r.sizeArcmin) || !w.sizeArcmin || Math.max(a, b) > 3 * Math.min(a, b)) continue;
    const sep = separationDeg(r.raDeg, r.decDeg, w.raDeg, w.decDeg) * 60;
    if (sep > 0.25 * Math.min(a, b)) continue;
    const rank = sep + (r.catalog === 'Sharpless' ? 0 : 1e4);
    if (rank < bestRank) { best = r; bestRank = rank; }
  }
  return best;
}

/** Estensione di catalogo di una regione in primi (semiasse maggiore). */
function extentArcmin(r) {
  return ((r.majorArcmin || r.sizeArcmin || 10)) / 2;
}

/**
 * Regione catalogata che contiene un pezzo WISE: centro del pezzo dentro la sua
 * estensione e pezzo almeno due volte più piccolo. Se più d'una, la più piccola.
 */
function partHost(piece, named) {
  const size = piece.sizeArcmin || 10;
  let best = null;
  for (const r of named) {
    const ext = extentArcmin(r);
    if (size > ext) continue; // il pezzo deve essere al massimo metà del diametro
    // Sharpless e RCW danno diametri stimati a occhio su lastre del 1959–60: margine del 20%.
    const margin = r.catalog === 'Sharpless' || r.catalog === 'RCW' ? 1.2 : 1;
    if (separationDeg(r.raDeg, r.decDeg, piece.raDeg, piece.decDeg) * 60 > ext * margin) continue;
    if (!best || extentArcmin(r) < extentArcmin(best)) best = r;
  }
  return best;
}

/** Il catalogo interno è presente? */
function available() {
  return !!load();
}

/**
 * Regioni HII entro un cerchio (centro della regione dentro il cerchio).
 * Le voci che non sono regioni HII (resti di supernova) sono escluse.
 */
function hiiRegions(center, radiusDeg) {
  const c = load();
  if (!c) return [];
  // Anche le regioni grandi con il centro fuori dal cerchio, se la loro estensione
  // lo tocca (es. un primo piano della Proboscide di Elefante dentro IC 1396).
  return c.regions
    .filter((r) => !r.notHII &&
      separationDeg(center.raDeg, center.decDeg, r.raDeg, r.decDeg) <= radiusDeg + Math.min(4, extentArcmin(r) / 60))
    .map((r) => ({ ...r, aliases: [...r.aliases], distances: r.distances.map((d) => ({ ...d })),
      literature: r.literature ? { ...r.literature, ionizingStar: r.literature.ionizingStar ? { ...r.literature.ionizingStar } : null } : null }));
}

/** Parallasse della stella dal catalogo interno (Gaia DR3 o Hipparcos): stessa posizione e stessa luminosità. */
function withParallax(s) {
  try {
    const cos = Math.cos((s.decDeg * Math.PI) / 180); const far = (x) => Math.hypot((x.ra - s.raDeg) * cos, x.de - s.decDeg);
    const x = inCone(s, 15 / 3600).filter((q) => Number.isFinite(s.vmag) && Math.abs(q.v - s.vmag) < 0.8).sort((a, b) => far(a) - far(b))[0];
    if (x && x.plx > 0) return { ...s, plx: x.plx, plxErr: x.err };
  } catch (_) { /* catalogo di stelle assente: la distanza resta non nota */ }
  return { ...s };
}

/** Stelle O–B2 entro un cerchio. */
function hotStars(center, radiusDeg) {
  const c = load();
  if (!c) return [];
  return c.stars
    .filter((s) => separationDeg(center.raDeg, center.decDeg, s.raDeg, s.decDeg) <= radiusDeg)
    .map(withParallax);
}

/**
 * Posizione di un oggetto dal nome ("M42", "Sh2-292", "RCW 38", "HD 37022").
 * @returns {{name: string, raDeg: number, decDeg: number, otype: string, source: string}|null}
 */
function resolveCode(name) {
  const c = load();
  if (!c) return null;
  const key = normName(name);
  const target = c.byName.get(key) || (ALIASES[key] && c.byName.get(normName(ALIASES[key])));
  if (!target) {
    // Altri tipi di oggetto (es. "M27", nebulosa planetaria): da OpenNGC.
    const o = allNgc().byName.get(key);
    if (o) return { name: o.name, raDeg: o.raDeg, decDeg: o.decDeg, otype: o.type, source: 'OpenNGC' };
    // Nebulose oscure e a riflessione (es. "B33", "vdB 142", "LDN 1622").
    const dn = dustCatalog().byName.get(key);
    if (!dn) {
      // Nebulose planetarie che OpenNGC non ha (es. "Abell 39", "Jones 1").
      const pn = pnCatalog().byName.get(key);
      if (pn) return { name: pn.name, raDeg: pn.raDeg, decDeg: pn.decDeg, otype: 'PN', source: 'catalogo interno' };
    }
    return dn ? { name: dn.name, raDeg: dn.raDeg, decDeg: dn.decDeg, otype: dn.catalog === 'oscura' ? 'DNe' : 'RNe', source: 'catalogo interno' } : null;
  }
  return { name: target.name, raDeg: target.raDeg, decDeg: target.decDeg, otype: target.notHII ? (target.notHIIType || 'SNR') : target.otype, source: 'catalogo interno' };
}

/** Catalogo Caldwell (P. Moore, 1995): il primo è C1. Numerati da nord a sud. */
const CALDWELL = (
  '188 40 4236 7023 IC_342 6543 2403 559 Sh2-155 663 7635 6946 457 869 6826 7243 147 185 IC_5146 7000 4449 7662 891 1275 2419 4244 6888 752 5005 7331 ' +
  'IC_405 4631 6992 6960 4889 4559 6885 4565 2392 3626 Iadi 7006 7814 7479 5248 2261 6934 2775 2237 2244 IC_1613 4697 3115 2506 7009 246 6822 2360 3242 ' +
  '4038 4039 247 7293 2362 253 5694 1097 6729 6302 300 2477 55 1851 3132 6124 6231 5128 6541 3201 5139 6352 6193 4945 5286 IC_2391 6397 1261 5823 6087 ' +
  '2867 3532 3372 6752 4755 6025 2516 3766 4609 Sacco_di_Carbone IC_2944 6744 IC_2602 2070 362 4833 104 6101 4372 3195'
).split(' ').map((x) => (/^\d+$/.test(x) ? `NGC ${x}` : x.replace(/_/g, ' ')));

/** Oggetti Caldwell o molto noti che i cataloghi interni non hanno: posizione J2000 del centro. */
const EXTRA_POSITIONS = {
  'NGC 6885': [302.99, 26.48, 'OCl'], Iadi: [66.75, 15.87, 'OCl'], 'Sacco di Carbone': [192.5, -62.5, 'DNe']
};

/** Nome comune per il confronto: senza accenti, maiuscole, punteggiatura e articoli. */
function plainName(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, ' ').replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(il|lo|la|le|gli|i|l|the|di|del|della|dello|dell|delle|dei|d|s)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
const shortName = (p) => p.replace(/\b(grande|nebulosa|nebula|galassia|galassie|galaxy|galaxies|ammasso|cluster|resto|supernova)\b/g, ' ').replace(/\s+/g, ' ').trim();

let commonCache = null;

/**
 * Oggetto con questo nome comune, in italiano o in inglese ("Nebulosa Velo", "velo",
 * "Whirlpool Galaxy"). Il nome senza "nebulosa", "galassia"… vale solo se indica un unico
 * oggetto: "bozzolo" è sia una nebulosa sia una galassia, quindi non basta.
 */
function byCommonName(name) {
  if (!commonCache) {
    const full = new Map(); const short = new Map();
    const add = (common, o) => {
      for (const n of String(common || '').split(/,|\//)) {
        const p = plainName(n); if (p.length < 3) continue;
        if (!full.has(p)) full.set(p, o);
        const s = shortName(p); if (s.length < 3) continue;
        if (!short.has(s)) short.set(s, o);
        else { const q = short.get(s); if (q && separationDeg(q.raDeg, q.decDeg, o.raDeg, o.decDeg) > 3) short.set(s, null); }
      }
    };
    const c = load();
    const clusters = require('./cluster-catalog.js').load();
    // Prima gli oggetti interi (regioni, resti di supernova, ammassi), poi le singole voci NGC.
    for (const r of c ? c.regions : []) add(r.commonName, r);
    for (const r of snrCatalog().list) add(r.commonName, r);
    for (const r of [...clusters.open, ...clusters.globular]) add(r.commonName, r);
    for (const o of allNgc().list) add(o.commonName, o);
    for (const o of new Set(pnCatalog().byName.values())) add(o.commonName, o);
    for (const o of [...dustCatalog().reflection, ...dustCatalog().dark]) add(o.commonName, o);
    try {
      for (const o of JSON.parse(fs.readFileSync(OBJECTS_FILE, 'utf8')).oggetti || []) { const x = { name: o.nome, commonName: o.nome_it, raDeg: o.ra, decDeg: o.dec, otype: o.tipo }; add(o.nome_it, x); add(o.nome_en, x); }
    } catch (_) { /* file facoltativo */ }
    commonCache = { full, short };
  }
  const p = plainName(name);
  return commonCache.full.get(p) || commonCache.short.get(shortName(p)) || null;
}

/** Nome dell'oggetto → posizione, solo dai cataloghi interni: sigla, numero Caldwell o nome comune; poi le altre sigle di nomi.js. */
function resolveName(name) {
  const text = String(name || '').trim();
  if (!text) return null;
  const others = () => require('./nomi.js').find(text, (code) => (code === text ? null : resolveName(code)));
  if (/^m(?:inkowski)?\s*[1-4]\s*-\s*\d+$/i.test(text)) return others(); // planetarie di Minkowski: "M 2-9" non è M29
  const m = text.match(/^c(?:aldwell)?[\s.\-_]*0*(\d{1,3})$/i);
  const wanted = m && CALDWELL[m[1] - 1] ? CALDWELL[m[1] - 1] : text.replace(/^barnard\s*(?=\d+$)/i, 'B').replace(/^m\s*102$/i, 'NGC 5866');
  const hit = resolveCode(wanted);
  if (hit) return hit;
  const extra = EXTRA_POSITIONS[wanted];
  if (extra) return { name: wanted, raDeg: extra[0], decDeg: extra[1], otype: extra[2], source: 'catalogo interno' };
  const o = byCommonName(text);
  return o && Number.isFinite(o.raDeg) && Number.isFinite(o.decDeg) ? { name: o.name, raDeg: o.raDeg, decDeg: o.decDeg, otype: o.otype || o.type || null, source: 'catalogo interno' } : others();
}

/** Nomi simili o sigle complete da proporre quando `name` non si trova: vedi nomi.js, suggest. */
function suggestNames(name) {
  byCommonName('');
  const extra = [];
  for (const [p, o] of commonCache.full) extra.push([p, o]);
  const res = require('./nomi.js').suggest(name, extra); const seen = [];
  // Lo stesso oggetto può avere due sigle (IC 443 e G189.1+03.0): si propone una volta.
  return { ...res, list: res.list.filter((n) => { const r = resolveName(n.name); if (!r || seen.some((q) => separationDeg(q.raDeg, q.decDeg, r.raDeg, r.decDeg) < 0.3)) return false; seen.push(r); return true; }) };
}

/** Nome dell'oggetto scritto nel nome del file, se c'è: vedi nomi.js, fromFile. */
const nameFromFile = (file) => require('./nomi.js').fromFile(file, resolveName);

let dustCache = null;

/** Nomi Sharpless che il catalogo delle polveri indica come non HII (Stellarium: RN/BN/DN). */
function sharplessNonHii() {
  try {
    const raw = JSON.parse(fs.readFileSync(DUST_FILE, 'utf8'));
    return new Map((raw.sharpless_non_hii || []).map((x) => [x.n, x.t]));
  } catch (_) {
    return new Map();
  }
}

/** Diametri sbagliati nel catalogo delle polveri (210′ e 150′), in primi d'arco: valori di OpenNGC. */
const DUST_SIZES = { 'NGC 3503': 3, 'NGC 2327': 1 };

/** Nebulose a riflessione e oscure (data/nebulose-polvere.json), caricate una volta. */
function dustCatalog() {
  if (dustCache) return dustCache;
  const conv = (o) => ({
    name: o.n, aliases: o.a || [], commonName: o.c || (o.n === 'NGC 2261' ? 'Nebulosa Variabile di Hubble' : null), raDeg: o.ra, decDeg: o.de,
    majorArcmin: DUST_SIZES[o.n] || o.M || 0, minorArcmin: DUST_SIZES[o.n] || o.m || 0, paDeg: o.pa || 0,
    sizeArcmin: DUST_SIZES[o.n] || o.M || 0, hd: o.hd || null, dm: o.dm || null, opacity: Number.isFinite(o.op) ? o.op : null, contains: o.con || [],
    // Stella illuminante dal catalogo di Skiff (strumenti/scarica-tipi-spettrali.js)
    starSp: o.sp || null, starSpRef: o.spb || null, starMag: Number.isFinite(o.smag) ? o.smag : null,
    starRaDeg: Number.isFinite(o.sra) ? o.sra : null, starDecDeg: Number.isFinite(o.sde) ? o.sde : null
  });
  try {
    const raw = JSON.parse(fs.readFileSync(DUST_FILE, 'utf8'));
    const reflection = raw.riflessione.map((o) => ({ ...conv(o), catalog: 'riflessione' }));
    const dark = raw.oscure.map((o) => ({ ...conv(o), catalog: 'oscura' }));
    const byName = new Map();
    for (const o of [...reflection, ...dark]) for (const n of [o.name, ...o.aliases]) if (!byName.has(normName(n))) byName.set(normName(n), o);
    dustCache = { reflection, dark, byName };
  } catch (_) {
    dustCache = { reflection: [], dark: [], byName: new Map() };
  }
  return dustCache;
}

/**
 * Nebulose a riflessione e oscure che possono toccare il campo (centro entro il
 * raggio più la loro estensione, al massimo 4°), con le stelle calde del catalogo
 * interno fino a 2° oltre il campo: servono per la stella che le illumina.
 */
function dustNebulae(center, radiusDeg) {
  const d = dustCatalog();
  const near = (o) => separationDeg(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg + Math.min(4, (o.majorArcmin || 5) / 120);
  // Stelle: una sola riga per nome (Reed ha a volte due righe), la più luminosa.
  const byName = new Map();
  for (const s of hotStars(center, radiusDeg + 2)) {
    const old = byName.get(s.name);
    if (!old || (Number.isFinite(s.vmag) && !(old.vmag <= s.vmag))) byName.set(s.name, s);
  }
  // Distanza pubblicata; altrimenti, per quelle a riflessione, quella della stella che le illumina.
  const withDistance = (o) => {
    const known = nebulaDistances.published([o.name, ...o.aliases]); const debated = !known && nebulaDistances.disputed([o.name, ...o.aliases]);
    const name = o.hd ? `HD ${o.hd}` : o.dm; const s = name && byName.get(name);
    const at = Number.isFinite(o.starRaDeg) ? { raDeg: o.starRaDeg, decDeg: o.starDecDeg } : s ? { raDeg: s.raDeg, decDeg: s.decDeg } : { raDeg: o.raDeg, decDeg: o.decDeg, near: true };
    const star = !known && !debated && o.catalog === 'riflessione' && name && nebulaDistances.fromStar({ name, ...at, v: o.starMag ?? (s ? s.vmag : null) });
    return { ...o, published: known || star, disputed: debated || null };
  };
  return { reflection: d.reflection.filter(near).map(withDistance), dark: d.dark.filter(near).map(withDistance), stars: Array.from(byName.values()) };
}

let pnCache = null;

/**
 * Nebulose planetarie (data/nebulose-planetarie.json, da strumenti/converti-planetarie.js):
 * HASH tramite Chornay & Walton 2021, González-Santamaría et al. 2021,
 * Stanghellini & Haywood 2010, Acker et al. 1992. Caricate una volta.
 */
function pnCatalog() {
  if (pnCache) return pnCache;
  const MORPH = { R: 'R', E: 'E', B: 'B', BC: 'BC', I: 'I', A: 'A', S: 'S' };
  const DIST_SRC = {
    cw: 'parallasse Gaia della stella centrale (Chornay & Walton 2021)',
    gs: 'parallasse Gaia della stella centrale (González-Santamaría et al. 2021)',
    a92: 'stima statistica (Acker et al. 1992)'
  };
  try {
    const raw = JSON.parse(fs.readFileSync(PN_FILE, 'utf8'));
    const list = dropTwins(raw.planetarie.filter((o) => !NOT_PLANETARY.has(o.n)).map((o) => ({
      name: o.n,
      aliases: o.a || [],
      messier: (o.a || []).find((a) => /^M\d+$/.test(a)) || null,
      commonName: o.c || null,
      png: o.g,
      raDeg: o.ra,
      decDeg: o.de,
      radiusArcsec: o.r,
      majorArcmin: (o.r * 2) / 60,
      status: o.st,
      centralStar: o.cs ? {
        raDeg: Number.isFinite(o.cs.ra) ? o.cs.ra : null, decDeg: Number.isFinite(o.cs.de) ? o.cs.de : null,
        gmag: Number.isFinite(o.cs.G) ? o.cs.G : null, vmag: Number.isFinite(o.cs.V) ? o.cs.V : null,
        bprp: Number.isFinite(o.cs.bprp) ? o.cs.bprp : null, spType: o.cs.sp || null,
        spSource: o.cs.spSrc === 'w20' ? 'Weidmann et al. 2020' : o.cs.spSrc === 'a92' ? 'Acker et al. 1992' : null
      } : null,
      distance: PN_DISTANCES[o.n] ? { ...PN_DISTANCES[o.n] } : o.d ? { pc: o.d.pc, lo: o.d.lo || null, hi: o.d.hi || null, gaia: o.d.s !== 'a92', source: DIST_SRC[o.d.s] || '' } : null,
      expansion: o.v ? { oiii: o.v.o || null, nii: o.v.n || null } : null,
      morphHash: MORPH[o.mh] || null,
      morphSH: MORPH[o.ms] || null,
      catalog: 'planetaria'
    })));
    const byName = new Map();
    for (const o of list) for (const n of [o.name, ...o.aliases]) if (!byName.has(normName(n))) byName.set(normName(n), o);
    pnCache = { list, byName, source: raw.fonte };
  } catch (_) {
    pnCache = { list: [], byName: new Map(), source: '' };
  }
  return pnCache;
}

/** Nebulose planetarie che possono toccare il campo (centro entro il raggio più la loro estensione), e le protoplanetarie (con `proto`). */
function planetaryNebulae(center, radiusDeg) {
  return [...pnCatalog().list, ...require('./protoplanetarie.js').list()].filter((o) =>
    separationDeg(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg + Math.min(1, (o.radiusArcsec * 3) / 3600));
}

let snrCache = null;

/**
 * Dati dalla letteratura per i resti di supernova principali (solo valori verificati
 * sulle pubblicazioni): pulsar al centro e distanza.
 */
const SNR_EXTRA = {
  'G184.6-05.8': {
    pulsar: { name: 'PSR B0531+21', raDeg: 83.633221, decDeg: 22.014461, perSecond: 30 },
    distance: { pc: 1900, lo: 1720, hi: 2120, source: 'parallasse radio (VLBI) della pulsar', ref: 'Lin et al. 2023, ApJ' }
  },
  // Distanze controllate su almeno due studi (dicembre 2026). lo e hi comprendono i valori degli studi più affidabili.
  'G189.1+03.0': { compact: { text: 'Vicino al bordo sud c\'è una stella di neutroni, CXOU J061705.3+222127, probabilmente il nucleo rimasto della stella esplosa: il legame è discusso. Attorno ha una piccola nebulosa a forma di cometa, che brilla per la luce di sincrotrone e si osserva nei raggi X e nelle onde radio.', ref: 'Swartz et al. 2015, ApJ 808, 84 (stella di neutroni di IC 443)' },
    distance: { pc: 1800, lo: 1640, hi: 1900, source: 'polvere attorno al resto, che oscura le stelle più lontane tra quelle misurate da Gaia', ref: 'Zhao et al. 2020, ApJ 891, 137; Yu et al. 2019, MNRAS 488, 3129' } },
  'G180.0-01.7': { distance: { pc: 1370, lo: 1300, hi: 1470, source: 'gas del resto che assorbe la luce delle stelle più lontane tra quelle misurate da Gaia', ref: 'Kochanek et al. 2024, ApJ' } },
  'G263.9-03.3': { distance: { pc: 287, lo: 270, hi: 306, source: 'parallasse radio (VLBI) della pulsar', ref: 'Dodson et al. 2003, ApJ 596, 1137' } },
  'G111.7-02.1': { filamentText: 'I filamenti più luminosi sono soprattutto pezzi della stella esplosa, ricchi di ossigeno e zolfo, che brillano dove vengono investiti da un\'onda d\'urto.', distance: { pc: 3330, lo: 3230, hi: 3430, source: 'velocità dei suoi filamenti, confrontata con quanto si spostano sul cielo', ref: 'Alarie et al. 2014, MNRAS' } },
  'G327.6+14.6': { distance: { pc: 2180, lo: 2100, hi: 2260, source: 'velocità dei suoi filamenti, confrontata con quanto si spostano sul cielo', ref: 'Winkler et al. 2003, ApJ' } },
  'G132.7+01.3': { distance: { pc: 1950, lo: 1700, hi: 1990, source: 'urto con le nubi vicine alla regione W3, di cui si conosce la distanza', ref: 'Zhou et al. 2016' } },
  'G109.1-01.0': { distance: { pc: 3050, lo: 2790, hi: 3200, source: 'polvere e nubi di gas attorno al resto, con le stelle misurate da Gaia', ref: 'arXiv:2603.20881 (2026)' } },
  'G089.0+04.7': { distance: { pc: 2000, lo: 1700, hi: 2600, source: 'polvere attorno al resto, che oscura le stelle più lontane tra quelle misurate da Gaia', ref: 'Shan et al. 2018, ApJS 238, 35; Zhao et al. 2020, ApJ 891, 137' } },
  'G156.2+05.7': { distance: { pc: 600, lo: 450, hi: 880, source: 'polvere e nubi di gas attorno al resto, con le stelle misurate da Gaia', ref: 'arXiv:2603.20881 (2026)' } },
  // Gli studi danno valori lontani tra loro: si dice l'intervallo (parsec) e non si calcola niente.
  'G065.3+05.7': { disputed: { lo: 770, hi: 1510 } }, // Boumis et al. 2004; Zhao et al. 2020
  'G078.2+02.1': { disputed: { lo: 980, hi: 2600 } }, // Zhao et al. 2020 e valori precedenti citati lì
  'G116.9+00.2': { disputed: { lo: 1600, hi: 4300 } }, // valori citati in Zhao et al. 2020
  'G119.5+10.2': { disputed: { lo: 460, hi: 1400 } }, // arXiv:2506.15460; valore precedente 1,4 ± 0,3 kpc
  'G166.0+04.3': { disputed: { lo: 1000, hi: 3440 } }, // Arias et al. 2019; arXiv:2603.20881
  'G205.5+00.5': { disputed: { lo: 930, hi: 1980 } }, // Yu et al. 2019; Zhao et al. 2018
  // filaments: resto con filamenti ben visibili anche in luce visibile, molto più grande di una foto
  // tipica: si analizza anche una foto che ne mostra una parte. Da attivare solo dopo averlo provato
  // su una foto vera: senza il centro, il modello non distingue il resto da altre nebulose nel campo.
  'G074.0-08.5': {
    commonName: 'Nebulosa Velo',
    filaments: true,
    distance: { pc: 725, lo: 710, hi: 740, source: 'parallassi Gaia di stelle dentro o dietro il resto', ref: 'Fesen et al. 2021, MNRAS' },
    age: { text: 'tra 10.000 e 20.000 anni fa', ref: 'stima riportata da Fesen et al. 2018' },
    parts: [
      { name: 'NGC 6960', label: 'il Velo Ovest', raDeg: 311.4924, decDeg: 30.5951 },
      { name: 'NGC 6992', label: 'il Velo Est', raDeg: 314.0795, decDeg: 31.7428 },
      { name: 'NGC 6995', label: 'la parte sud del Velo Est', raDeg: 314.2948, decDeg: 31.2352 },
      { name: 'NGC 6979', label: 'i filamenti a nord del centro', raDeg: 312.6167, decDeg: 32.0259 }
    ]
  }
};

/** "G74.0-8.5" e "G074.0-08.5" sono lo stesso resto: si confrontano senza zeri iniziali. */
const greenKey = (g) => String(g || '').replace(/\s/g, '').replace(/^G0*/, 'G').replace(/([+-])0+(?=\d)/, '$1');
const SNR_EXTRA_BY_KEY = new Map(Object.entries(SNR_EXTRA).map(([k, v]) => [greenKey(k), v]));
const snrExtra = (g) => SNR_EXTRA_BY_KEY.get(greenKey(g)) || {};

const SNR_TYPES = { S: 'a guscio', F: 'a riempimento centrale', C: 'composito' };

/** Resti di supernova (data/resti-supernova.json, da strumenti/converti-snr.js), caricati una volta. */
function snrCatalog() {
  if (snrCache) return snrCache;
  try {
    const raw = JSON.parse(fs.readFileSync(SNR_FILE, 'utf8'));
    const list = raw.snr.map((o) => ({
      name: o.c && o.m ? o.m : o.g,
      green: o.g,
      aliases: [...new Set([o.g, ...(o.a || []), ...(snrExtra(o.g).parts || []).map((q) => q.name)])],
      messier: o.m || null,
      commonName: snrExtra(o.g).commonName || o.c || null,
      raDeg: o.ra,
      decDeg: o.de,
      majorArcmin: o.d1,
      minorArcmin: o.d2,
      radiusArcsec: (o.d1 * 60) / 2,
      snrType: o.t || null,
      snrTypeText: o.t ? SNR_TYPES[o.t] : null,
      snrTypeUncertain: !!o.tu,
      year: o.y || null,
      yearUncertain: !!o.yu,
      pulsar: snrExtra(o.g).pulsar || null,
      distance: snrExtra(o.g).distance || null,
      disputed: snrExtra(o.g).disputed || null,
      compact: snrExtra(o.g).compact || null,
      filamentText: snrExtra(o.g).filamentText || '',
      filaments: !!snrExtra(o.g).filaments,
      age: snrExtra(o.g).age || null,
      parts: snrExtra(o.g).parts || [],
      catalog: 'snr'
    }));
    snrCache = { list, source: raw.fonte };
  } catch (_) {
    snrCache = { list: [], source: '' };
  }
  return snrCache;
}

/** Resti di supernova che possono toccare il campo (centro entro il raggio più la loro estensione). */
function supernovaRemnants(center, radiusDeg) {
  return snrCatalog().list.filter((o) =>
    separationDeg(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg + o.majorArcmin / 120);
}

let hhCache = null;

/**
 * Distanze moderne delle regioni di formazione stellare, al posto di quelle del
 * catalogo HH (stime del 1999). Solo valori verificati sulle pubblicazioni.
 * stime: le misure da confrontare nel report, la prima è quella usata:
 *   [chi, anno, pc, errore o 0, su che cosa si basa].
 */
const DZIB = { source: 'le parallassi radio (VLBA) delle sue stelle giovani', ref: 'Dzib et al. 2026, A&A 708, A299' };
const ORION_REFS = [DZIB.ref, 'Großschedl et al. 2021, A&A 647, A91', 'Kounkel et al. 2017, ApJ 834, 142'];
const ORION_NOTE = 'È la misura radio più recente e aggiorna quella del 2017, che secondo gli stessi autori dichiarava un\'incertezza troppo piccola. Per Gaia la barra è la dispersione tra le distanze delle singole stelle.';
const ORION_B_SUD = { pc: 403, err: 5, ...DZIB, refs: ORION_REFS, note: ORION_NOTE,
  stime: [['Radiotelescopi', 2026, 403, 5, '8 stelle giovani di NGC 2024'], ['Gaia', 2021, 391, 31, '57 stelle giovani di NGC 2023 e NGC 2024'], ['Radiotelescopi', 2017, 423, 15, 'stelle giovani di NGC 2024']] };
const ORION_B_NORD = { pc: 405, err: 16, ...DZIB, refs: ORION_REFS, note: ORION_NOTE,
  stime: [['Radiotelescopi', 2026, 405, 16, '3 stelle giovani di NGC 2068'], ['Gaia', 2021, 430, 31, '74 stelle giovani di NGC 2068 e NGC 2071'], ['Radiotelescopi', 2017, 388, 10, 'stelle giovani di NGC 2068']] };
const ORION_NEBULA = { pc: 388.5, err: 1.7, ...DZIB, refs: ORION_REFS, note: ORION_NOTE,
  stime: [['Radiotelescopi', 2026, 388.5, 1.7, '21 stelle giovani dell\'ammasso della Nebulosa di Orione'], ['Gaia', 2021, 405, 23, '186 stelle giovani di OMC-1'], ['Radiotelescopi', 2017, 388, 5, 'stelle giovani dell\'ammasso della Nebulosa di Orione']] };
const gaia = (pc, err, ref, on, source = 'le parallassi Gaia delle sue stelle giovani') => ({ pc, err, source, ref, stime: [['Gaia', Number(ref.match(/ (20\d\d)/)[1]), pc, err, on]] });
const ORION_A_NORD = gaia(393, 25, 'Großschedl et al. 2018, A&A 619, A106', '483 stelle giovani della parte nord di Orione A');
const dust = (pc, err) => gaia(pc, err, 'Zucker et al. 2020, A&A 633, A51', 'stelle davanti e dietro la nube', 'le stelle davanti e dietro la nube di polvere, con le parallassi Gaia');
const CHA = 'Galli et al. 2021, A&A 646, A46';
const HH_DISTANCES = {
  M42: ORION_NEBULA,
  'NGC 1976': ORION_NEBULA,
  'NGC 1333': { pc: 293, err: 22, source: 'le parallassi Gaia delle sue stelle giovani', ref: 'Ortiz-León et al. 2018, ApJ 865, 73', stime: [['Gaia', 2018, 293, 22, 'stelle giovani di NGC 1333']] },
  // L1641 (Orione A) si allontana da noi andando verso sud: vale la parte più vicina ai getti nella foto.
  L1641: { parts: [
    { raDeg: 84, decDeg: -6.6, ...ORION_A_NORD, what: 'L1641 è la lunga nube molecolare a sud della Nebulosa di Orione. Qui vale la misura della sua parte nord, quella nella foto.' },
    { raDeg: 85.65, decDeg: -8.2, pc: 438, err: 12, ...DZIB, refs: ORION_REFS, note: ORION_NOTE, what: 'L1641 è la lunga nube molecolare a sud della Nebulosa di Orione. Qui vale la misura della sua parte sud, quella nella foto.',
      stime: [['Radiotelescopi', 2026, 438, 12, '2 stelle giovani'], ['Gaia', 2021, 429, 43, '69 stelle giovani della parte sud'], ['Radiotelescopi', 2017, 428, 10, 'stelle giovani della parte sud']] }] },
  'NGC 1977': ORION_A_NORD, 'OMC 2/3': ORION_A_NORD, 'OMC-3': ORION_A_NORD, 'OMC 3': ORION_A_NORD,
  // L1630 (Orion B) è lunga alcuni gradi: vale la parte più vicina ai getti nella foto.
  L1630: { parts: [
    { raDeg: 85.43, decDeg: -1.9, ...ORION_B_SUD, what: 'L1630 è la grande nube molecolare che contiene la Nebulosa Fiamma. Qui vale la misura della sua parte sud, quella nella foto.' },
    { raDeg: 86.69, decDeg: 0.08, ...ORION_B_NORD, what: 'L1630 è la grande nube molecolare che contiene M78. Qui vale la misura della sua parte nord, quella nella foto.' }] },
  'NGC 2023': { ...ORION_B_SUD, what: 'NGC 2023 è nella parte sud della grande nube L1630, accanto alla Nebulosa Fiamma: qui vale la misura di quella zona.' },
  'NGC 2068': ORION_B_NORD,
  'σ Ori': { pc: 387.5, err: 1.3, source: 'l\'orbita della stella tripla σ Orionis', ref: 'Schaefer et al. 2016, AJ 152, 213', stime: [['Telescopi collegati', 2016, 387.5, 1.3, 'orbita di σ Orionis']] },
  'NGC 2264': gaia(703, 5, 'Maíz Apellániz et al. 2022, A&A 657, A131', 'stelle del suo ammasso'),
  'NGC 6611': gaia(1697, 31, 'Maíz Apellániz et al. 2022, A&A 657, A131', 'stelle del suo ammasso'),
  M8: gaia(1234, 16, 'Maíz Apellániz et al. 2022, A&A 657, A131', 'stelle del suo ammasso'),
  M20: gaia(1420, 90, 'Méndez-Delgado et al. 2022, MNRAS 510, 4436', 'la stella che accende la nebulosa', 'la parallasse Gaia della stella che accende la nebulosa'),
  'NGC 7129': gaia(910, 4, 'Froebrich et al. 2024, arXiv:2401.16883', 'stelle del suo ammasso'),
  'IC 348': { pc: 321, err: 10, source: 'le parallassi radio (VLBA) delle sue stelle giovani', ref: 'Ortiz-León et al. 2018, ApJ 865, 73', stime: [['Radiotelescopi', 2018, 321, 10, 'stelle giovani di IC 348'], ['Gaia', 2018, 320, 26, 'stelle giovani di IC 348']] },
  'Corona Australe': gaia(149.4, 0.4, 'Galli et al. 2020, A&A 634, A98', '313 stelle giovani della nube'),
  'Cha I': { parts: [{ raDeg: 167.5, decDeg: -76.4, ...gaia(191.4, 0.8, CHA, 'stelle giovani della parte nord') }, { raDeg: 166.4, decDeg: -77.5, ...gaia(186.7, 1, CHA, 'stelle giovani della parte sud') }] },
  'Cha II': gaia(197.5, 1, CHA, 'stelle giovani della nube'),
  L1251: dust(351, 20), L1622: dust(418, 26), 'Barnard 1': dust(282, 29), B5: dust(282, 29), B18: dust(147, 13), B35: dust(409, 15), 'λ Ori': dust(409, 15),
  Ofiuco: { pc: 137.3, err: 1.2, source: 'le parallassi radio (VLBA) delle sue stelle giovani', ref: 'Ortiz-León et al. 2017, ApJ 834, 141', stime: [['Radiotelescopi', 2017, 137.3, 1.2, 'stelle giovani della nube']] }
};

/** Getti con una misura migliore di quella della loro regione, per numero. */
const HH_OWN = {
  39: { ...gaia(719, 16, 'Maíz Apellániz 2019 (in Lightfoot e Scholz 2025, arXiv:2505.01760)', 'stelle del vicino ammasso NGC 2264', 'le parallassi Gaia delle stelle del vicino ammasso NGC 2264, nello stesso complesso di nubi'),
    what: 'Il getto parte da R Monocerotis, la stella che illumina NGC 2261: vale la distanza di quella nebulosa.' }
};

/**
 * Regioni che nel catalogo del 1999 hanno solo il nome di una costellazione: lì dentro ci sono zone lontane tra loro,
 * a distanze diverse. Si dividono per distanza e prendono il nome dei getti ("HH 39", "HH 214 e HH 425").
 */
const CONSTELLATIONS = new Set(['Unicorno', 'Aquila', 'Orione', 'Vele', 'Compasso', 'Norma 1', 'Poppa', 'Carena', 'Cassiopea', 'Volpetta', 'Sagittario', 'Cefeo', 'Cigno', 'Perseo', 'Auriga', 'Gemini', 'Lucertola', 'Camelopardalis']);
const hhNames = (items) => { const n = items.map((o) => o.name); return n.length < 3 ? n.join(' e ') : `${n[0]}, ${n[1]} e ${n.length > 3 ? `altri ${n.length - 2}` : n[2]}`; };

/** Oggetti Herbig-Haro (data/oggetti-hh.json, da strumenti/converti-hh.js), caricati una volta. */
function hhCatalog() {
  if (hhCache) return hhCache;
  try {
    const raw = JSON.parse(fs.readFileSync(HH_FILE, 'utf8'));
    const list = raw.hh.map((o) => ({
      num: o.n,
      name: `HH ${o.n}`,
      altName: o.a || null,
      source: o.s || null,
      region: o.g || null,
      raDeg: o.ra,
      decDeg: o.de,
      catalogDistancePc: Number.isFinite(o.d) ? o.d : null,
      catalogDistanceUncertain: !!o.du
    }));
    hhCache = { list, source: raw.fonte };
  } catch (_) {
    hhCache = { list: [], source: '' };
  }
  return hhCache;
}

/**
 * Oggetti Herbig-Haro nel campo, raggruppati per regione:
 * [{ region, items: [...], distance: { pc, err, source, modern } | null }].
 */
function herbigHaro(center, radiusDeg) {
  const inField = hhCatalog().list.filter((o) => separationDeg(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg);
  const groups = new Map();
  for (const o of inField) {
    const key = !o.region || CONSTELLATIONS.has(o.region) ? `*${o.catalogDistancePc}` : o.region;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  return [...groups.entries()].map(([key, items]) => {
    items.sort((a, b) => a.num - b.num);
    const own = key[0] === '*'; const region = own ? hhNames(items) : key;
    let modern = own ? items.map((o) => HH_OWN[o.num]).find(Boolean) : HH_DISTANCES[region];
    if (modern && modern.parts) {
      const at = (k) => items.reduce((a, o) => a + o[k], 0) / items.length; const [ra, de] = [at('raDeg'), at('decDeg')];
      modern = [...modern.parts].sort((a, b) => separationDeg(ra, de, a.raDeg, a.decDeg) - separationDeg(ra, de, b.raDeg, b.decDeg))[0];
    }
    const cat = items.find((o) => o.catalogDistancePc);
    const distance = modern
      ? { pc: modern.pc, err: modern.err, source: modern.source, ref: modern.ref, modern: true, catalogPc: cat ? cat.catalogDistancePc : null,
        refs: modern.refs || [modern.ref], note: modern.note || '', what: modern.what || '', stime: modern.stime, partOf: region === 'L1630' || region === 'L1641' || region === 'Cha I' }
      : cat ? { pc: cat.catalogDistancePc, err: null, source: 'stima riportata nel catalogo di Reipurth (1999)', modern: false, uncertain: cat.catalogDistanceUncertain }
        : null;
    return { region, own, items, distance };
  });
}

let allNgcCache = null;

/**
 * Velocità sbagliate in OpenNGC (km/s). Dove non c'è un valore affidabile si toglie:
 * meglio nessuna distanza che una inventata.
 */
const VELOCITY_FIXES = {
  'NGC 4365': 1221,   // OpenNGC: -66. 50 Mpc Galaxy Catalog (Ohlson et al. 2024)
  'IC 3418': 176,     // OpenNGC: 25662. Kenney et al. 2014, ApJ 780, 119
  // Confronto con UZC, ZCAT, RC3, 2MRS e 6dFGS: qui almeno due misure indipendenti concordano tra
  // loro e nessuna con OpenNGC. Valore di 2MRS (Huchra et al. 2012) o, se manca, di 6dFGS o RC3.
  'IC 954':     10276,   // OpenNGC: 8865. UZC 10220, ZCAT 10276, RC3 10276, 2MRS 10276
  'IC 1221':     5439,   // OpenNGC: 52025. UZC 5479, ZCAT 5479, RC3 5439, 2MRS 5439
  'IC 1746':     5199,   // OpenNGC: 2529. UZC 5201, ZCAT 5282, 2MRS 5199
  'IC 4254':    15375,   // OpenNGC: 2306. ZCAT 15328, 6dFGS 15375
  'IC 4839':     5547,   // OpenNGC: 2720. ZCAT 5579, RC3 5579, 2MRS 5547, 6dFGS 5547
  'IC 5337':    16485,   // OpenNGC: 17981. UZC 16562, ZCAT 16485, 2MRS 16485
  'IC 5339':    12432,   // OpenNGC: 13101. ZCAT 12328, RC3 12328, 2MRS 12432, 6dFGS 12432
  'NGC 3119':    8825,   // OpenNGC: 171. UZC 8878, RC3 9053, 2MRS 8825
  'NGC 3690A':   3064,   // OpenNGC: 300. UZC 3064, ZCAT 3115, RC3 3132, 2MRS 3064
  'NGC 4335':    4622,   // OpenNGC: -111. UZC 4629, ZCAT 4615, RC3 4595, 2MRS 4622
  'NGC 6251':    7408,   // OpenNGC: 5936. UZC 7374, ZCAT 7400, 2MRS 7408
  'NGC 7318A':   6630,   // OpenNGC: 781. UZC 6671, ZCAT 6630, RC3 6663, 2MRS 6630
  'NGC 7320C':   5985,   // OpenNGC: 6520. RC3 6000, RC3-HI 5985
};

/** Tutti gli oggetti NGC/IC di OpenNGC (galassie, ammassi, planetarie…), file facoltativo. */
function allNgc() {
  if (allNgcCache) return allNgcCache;
  let list = [];
  try {
    const raw = JSON.parse(fs.readFileSync(ALL_NGC_FILE, 'utf8'));
    const cols = raw.colonne;
    list = raw.oggetti.map((row) => {
      const o = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
      const g = Array.isArray(o.galassia) ? o.galassia.slice() : null;
      if (g && o.nome in VELOCITY_FIXES) { const v = VELOCITY_FIXES[o.nome]; g[3] = v; g[4] = v === null ? null : v / 299792.458; }
      return { name: o.nome, type: o.tipo, raDeg: o.ra, decDeg: o.dec, majorArcmin: o.asse_magg_arcmin,
        messier: o.messier, commonName: italian(o.nome_comune),
        ...(g ? { minorArcmin: g[0], paDeg: g[1], hubble: g[2], velKms: g[3], redshift: g[4], vmag: g[5], bmag: g[6] } : {}) };
    });
  } catch (_) { /* senza file: solo regioni HII */ }
  const byName = new Map();
  for (const o of list) {
    byName.set(normName(o.name), o);
    if (o.messier) byName.set(normName(o.messier), o);
  }
  allNgcCache = { list, byName };
  return allNgcCache;
}

/** Oltre questa differenza (Mpc) dalla distanza media una galassia non si dice membro dell'ammasso. */
const CLUSTER_DEPTH_MPC = 4.5;

/** Metodi del catalogo UNGC (2013) che danno una misura diretta. */
const DIRECT_METHODS = new Set(['Cep', 'TRGB', 'SBF', 'SN', 'RR', 'HB', 'CMD', 'geom', 'PNLF']);

/**
 * La misura di galassie-distanze.json sostituisce quella di UNGC? Sì, perché è più recente,
 * tranne quando è di un metodo meno preciso, o quando la vecchia è delle Cefeidi e le due
 * vanno d'accordo entro il 10%.
 */
function isBetter(listed, old, weak) {
  if (!old || !(old.mpc > 0)) return true;
  if (DIRECT_METHODS.has(old.method) && weak.includes(listed.code)) return false;
  return !(old.method === 'Cep' && Math.abs(listed.mpc / old.mpc - 1) < 0.1);
}

/** Voce della galassia in galassie-distanze.json: per nome, altrimenti la più vicina entro mezzo primo. */
function measuredEntry(measured, g) {
  if (!measured) return null;
  const named = measured.byName.get(normName(g.name));
  if (named) return named;
  let best = null; let min = 0.5 / 60;
  const list = measured.list; let lo = 0; let hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].decDeg < g.decDeg - 0.5 / 60) lo = m + 1; else hi = m; }
  for (let i = lo; i < list.length && list[i].decDeg <= g.decDeg + 0.5 / 60; i++) {
    const o = list[i];
    const s = separationDeg(o.raDeg, o.decDeg, g.raDeg, g.decDeg);
    if (s <= min) { min = s; best = o; }
  }
  return best;
}

/**
 * Oggetti NGC/IC di ogni tipo con il centro in un cerchio, dal più grande:
 * per dire cos'è il soggetto della foto anche senza un modello per quel tipo.
 */
function ngcObjectsInField(center, radiusDeg) {
  return allNgc().list
    .filter((o) => separationDeg(center.raDeg, center.decDeg, o.raDeg, o.decDeg) <= radiusDeg)
    .sort((a, b) => (b.majorArcmin || 0) - (a.majorArcmin || 0))
    .map((o) => ({ ...o }));
}

/**
 * Regione HII del catalogo interno che porta questo nome, anche come nome
 * secondario: "[ABB2014] WISE G159.957-12.738" (nome SIMBAD) → Sh2-220, perché
 * quella voce WISE è già fusa nella Nebulosa California. Il prefisso tra
 * parentesi quadre (la sigla dell'articolo, usata da SIMBAD) non conta.
 * @returns {object|null} copia della regione, o null
 */
function regionByName(name) {
  const c = load();
  if (!c || !name) return null;
  const plain = String(name).replace(/^\[[^\]]*\]\s*/, '');
  const r = c.byName.get(normName(plain)) || c.byName.get(normName(name));
  if (!r || r.notHII || !c.regions.includes(r)) return null;
  return { ...r, aliases: [...r.aliases], distances: r.distances.map((d) => ({ ...d })),
    literature: r.literature ? { ...r.literature, ionizingStar: r.literature.ionizingStar ? { ...r.literature.ionizingStar } : null } : null };
}

/**
 * Oggetti noti (archivio di AstroDashboard PRO) presenti in un cerchio: per
 * l'introduzione del report ("Questa è la Nebulosa Aquila").
 */
function objectsInField(center, radiusDeg) {
  if (!objectsCache) {
    try {
      objectsCache = JSON.parse(fs.readFileSync(OBJECTS_FILE, 'utf8')).oggetti || [];
    } catch (_) {
      objectsCache = [];
    }
  }
  return objectsCache
    .filter((o) => separationDeg(center.raDeg, center.decDeg, o.ra, o.dec) <= radiusDeg + (o.dimensione_arcmin || 0) / 120)
    .map((o) => ({
      id: o.id,
      name: o.nome,
      commonName: o.nome_it || o.nome_en || null,
      type: o.tipo,
      raDeg: o.ra,
      decDeg: o.dec,
      sizeArcmin: o.dimensione_arcmin,
      magnitude: o.magnitudine,
      distance: o.distanza,
      wikipedia: o.wikipedia,
      description: o.descrizione_it || o.descrizione_en || null,
      tip: o.consiglio_it || null
    }));
}

/* ---------------- Galassie ---------------- */

const GALAXY_TYPES = /^G(Pair|Trpl|Group)?$/;
let galaxyCache = null;

/**
 * Coppie e gruppi già elencati galassia per galassia: NGC 7318 è l'insieme di NGC 7318 A e B, e
 * contarlo farebbe risultare una galassia in più. Restano i singoli componenti (A, B… o NED01, NED02…).
 */
function wholeOfListed(list) {
  const parts = new Map();
  for (const g of list) {
    const m = /^((?:NGC|IC)\d+)(?:NED\d+|[A-F])$/.exec(normName(g.name));
    if (m && g.majorArcmin > 0) parts.set(m[1], (parts.get(m[1]) || 0) + 1);
  }
  return new Set(list.filter((g) => /^G(Pair|Trpl|Group)$/.test(g.type)).map((g) => normName(g.name)).filter((n) => parts.get(n) >= 2));
}

/** Galassie di OpenNGC (con assi e angolo) e distanze delle galassie vicine (UNGC). */
function galaxyData() {
  if (galaxyCache) return galaxyCache;
  const all = allNgc().list.filter((o) => GALAXY_TYPES.test(o.type));
  const whole = wholeOfListed(all);
  const galaxies = all.filter((g) => !whole.has(normName(g.name)));
  let nearby = [];
  let methods = {};
  let nearbySource = null;
  try {
    const raw = JSON.parse(fs.readFileSync(NEARBY_FILE, 'utf8'));
    methods = raw.metodi || {};
    nearbySource = raw.fonte;
    nearby = raw.galassie.map((r) => ({ name: r[0], raDeg: r[1], decDeg: r[2], distMpc: r[3], method: r[4],
      diamKpc: r[5], incl: r[6], majorArcmin: r[7], velKms: r[8], neighbor: r[9] }));
  } catch (_) { /* senza file: distanze solo dal redshift */ }
  // Distanze misurate entro circa 50 Mpc e membri dell'ammasso della Vergine, galassia per galassia.
  let measured = null;
  try {
    const raw = JSON.parse(fs.readFileSync(DISTANCES_FILE, 'utf8'));
    if (!raw.fonti) throw new Error('formato precedente');
    measured = { source: raw.fonte, methods: raw.metodi, refs: raw.fonti, weak: raw.meno_precisi || '',
      list: raw.galassie.map((r) => ({ name: r[0], raDeg: r[1], decDeg: r[2], mpc: r[3], err: r[4], code: r[5], member: !!r[6], src: r[7] })) };
    measured.byName = new Map(measured.list.map((o) => [normName(o.name), o]));
    measured.list.sort((a, b) => a.decDeg - b.decDeg);
  } catch (_) { /* senza file: solo la regola sulla velocità */ }
  galaxyCache = { galaxies, nearby, methods, nearbySource, measured };
  return galaxyCache;
}

let arpCache = null;

/** Atlante di Arp (data/galassie-arp.json, da strumenti/converti-arp.js), caricato una volta. */
function arpData() {
  if (arpCache) return arpCache;
  try {
    const raw = JSON.parse(fs.readFileSync(ARP_FILE, 'utf8'));
    const list = raw.galassie.map((r) => ({ arp: r[0], name: r[1], raDeg: r[2], decDeg: r[3] }));
    arpCache = { list, groups: raw.gruppi || [], source: raw.fonte };
  } catch (_) {
    arpCache = { list: [], groups: [], source: '' };
  }
  return arpCache;
}

/**
 * Numero Arp di una galassia: la voce dell'atlante entro max(1′, 1/4 del diametro)
 * dal centro di catalogo. Con il numero, il gruppo dell'atlante e gli altri membri.
 * `known`: altre galassie; una voce dell'atlante più vicina a una di loro non conta.
 */
function arpOf(g, known = []) {
  const d = arpData();
  const tol = Math.max(1, (g.majorArcmin || 0) / 4);
  let best = null; let bestSep = Infinity;
  for (const a of d.list) {
    const sep = separationDeg(a.raDeg, a.decDeg, g.raDeg, g.decDeg) * 60;
    if (sep <= tol && sep < bestSep && !known.some((k) => separationDeg(a.raDeg, a.decDeg, k.raDeg, k.decDeg) * 60 < sep)) { best = a; bestSep = sep; }
  }
  if (!best) return null;
  const grp = d.groups.find(([lo, hi]) => best.arp >= lo && best.arp <= hi);
  return {
    num: best.arp,
    group: grp ? { from: grp[0], to: grp[1], text: grp[2] } : null,
    members: d.list.filter((a) => a.arp === best.arp).map((a) => a.name),
    source: d.source
  };
}

/** Il punto (gradi) è dentro l'ellisse di catalogo della galassia? */
function insideGalaxy(g, raDeg, decDeg, grow = 1) {
  if (!(g.majorArcmin > 0)) return false;
  const e = (raDeg - g.raDeg) * Math.cos(g.decDeg * Math.PI / 180) * 60;
  const n = (decDeg - g.decDeg) * 60;
  const pa = (g.paDeg || 0) * Math.PI / 180;
  const u = n * Math.cos(pa) + e * Math.sin(pa);
  const v = -n * Math.sin(pa) + e * Math.cos(pa);
  const a = (g.majorArcmin / 2) * grow; const b = ((g.minorArcmin || g.majorArcmin) / 2) * grow;
  return (u / a) ** 2 + (v / b) ** 2 <= 1;
}

/**
 * Galassia che contiene il punto (la più piccola, se sono più d'una), tra quelle
 * di almeno 1,5′: serve a riconoscere le regioni HII di altre galassie (M101, M33…).
 */
function galaxyHost(raDeg, decDeg) {
  let best = null;
  for (const g of galaxyData().galaxies) {
    if (!(g.majorArcmin >= 1.5) || Math.abs(g.decDeg - decDeg) > g.majorArcmin / 120 + 0.01) continue;
    if (insideGalaxy(g, raDeg, decDeg) && (!best || g.majorArcmin < best.majorArcmin)) best = g;
  }
  return best;
}

/**
 * Galassie nel campo, con la distanza misurata se la galassia è nel catalogo delle
 * galassie vicine (UNGC, entro 1,5′) e le regioni HII di OpenNGC che contiene.
 * Dopo quelle NGC/IC vengono le galassie senza sigla NGC/IC (PGC, UGC, CGCG…), con
 * `extra: true`: il modello "Galassia" le mostra solo se si vedono nella foto.
 */
function galaxiesInField(center, radiusDeg) {
  const d = galaxyData();
  const out = [];
  const hiiAll = allNgc().list.filter((o) => o.type === 'HII');
  for (const g of d.galaxies) {
    const ext = Math.min(2, (g.majorArcmin || 0) / 120);
    if (separationDeg(center.raDeg, center.decDeg, g.raDeg, g.decDeg) > radiusDeg + ext) continue;
    const near = d.nearby.find((n) => separationDeg(n.raDeg, n.decDeg, g.raDeg, g.decDeg) * 60 <= Math.max(1.5, (g.majorArcmin || 0) * 0.1));
    const hii = g.majorArcmin >= 1.5 ? hiiAll.filter((h) => insideGalaxy(g, h.raDeg, h.decDeg, 1.1))
      .map((h) => ({ name: h.name, raDeg: h.raDeg, decDeg: h.decDeg, majorArcmin: h.majorArcmin })) : [];
    out.push({
      ...g,
      aliases: g.messier ? [g.messier] : [],
      catalog: 'OpenNGC',
      distance: near ? { mpc: near.distMpc, method: near.method, methodIt: d.methods[near.method] || near.method,
        diamKpc: near.diamKpc, incl: near.incl, neighbor: near.neighbor, ungcName: near.name, source: d.nearbySource } : null,
      hii,
      arp: arpOf(g)
    });
  }
  out.sort((a, b) => (b.majorArcmin || 0) - (a.majorArcmin || 0));
  const known = out.slice();
  for (const g of extraGalaxies.inField(center, radiusDeg, known)) {
    // Posizioni PGC precise: per la distanza misurata basta mezzo primo.
    const near = d.nearby.find((n) => separationDeg(n.raDeg, n.decDeg, g.raDeg, g.decDeg) * 60 <= 0.5);
    out.push({
      ...g,
      velKms: g.velKms ?? (near && Number.isFinite(near.velKms) ? near.velKms : null),
      distance: near ? { mpc: near.distMpc, method: near.method, methodIt: d.methods[near.method] || near.method,
        diamKpc: near.diamKpc, incl: near.incl, neighbor: near.neighbor, ungcName: near.name, source: d.nearbySource } : null,
      hii: [],
      arp: arpOf(g, known)
    });
  }
  // Galassie degli ammassi vicini (Vergine, Fornace): lì la velocità non dà la distanza,
  // perché i moti dentro l'ammasso contano troppo. Si usa quella misurata dell'ammasso.
  const virgoCluster = clusterCatalog.load().galaxies.find((k) => k.of === 'della Vergine');
  for (const g of out) {
    const listed = measuredEntry(d.measured, g);
    if (listed && listed.mpc && isBetter(listed, g.distance, d.measured.weak)) {
      const old = g.distance;
      g.distance = { mpc: listed.mpc, err: listed.err, method: listed.code, methodIt: d.measured.methods[listed.code], source: listed.src === 'P' ? d.measured.refs.P : `${d.measured.refs[listed.src]} (in ${d.measured.source})`,
        ...(old ? { incl: old.incl, neighbor: old.neighbor, ungcName: old.ungcName, diamKpc: old.diamKpc ? old.diamKpc * listed.mpc / old.mpc : old.diamKpc } : {}) };
    }
    const k = listed && listed.member ? virgoCluster : clusterCatalog.nearbyClusterOf(g);
    if (!k) {
      // Velocità al limite e nessun catalogo che la classifichi: può essere un membro veloce o una galassia dietro.
      if (virgoCluster && !g.distance && Number.isFinite(g.velKms) && separationDeg(virgoCluster.raDeg, virgoCluster.decDeg, g.raDeg, g.decDeg) <= 2 * virgoCluster.r500Deg &&
        g.velKms > virgoCluster.velKms && g.velKms - virgoCluster.velKms <= 3 * virgoCluster.sigmaKms) g.nearCluster = { of: virgoCluster.of, mpc: virgoCluster.mpc };
      continue;
    }
    // Distanza misurata molto diversa da quella dell'ammasso: è davanti o dietro, non ne fa parte.
    if (g.distance && Math.abs(g.distance.mpc - k.mpc) > CLUSTER_DEPTH_MPC) continue;
    g.cluster = { name: k.name, of: k.of };
    if (!g.distance) g.distance = { mpc: k.mpc, method: 'ammasso', methodIt: `distanza media dell'ammasso ${k.of}`, cluster: true, source: `Distanza dell'ammasso ${k.of}: ${k.distRef}` };
  }
  return out;
}

module.exports = { DATA_FILE, available, load, hiiRegions, hotStars, dustNebulae, planetaryNebulae, herbigHaro, supernovaRemnants, galaxiesInField, galaxyHost, resolveName, suggestNames, nameFromFile, regionByName, objectsInField, ngcObjectsInField,
  isPieceOf: (piece) => { const c = load(); return c ? partHost(piece, c.regions.filter((r) => r.catalog !== 'WISE' && !r.notHII)) : null; },
  separationDeg, normName };
