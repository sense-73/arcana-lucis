'use strict';
/**
 * ImageLab – strumenti/converti-openngc.js
 *
 * Estrae da OpenNGC (https://github.com/mattiaverga/OpenNGC, licenza CC-BY-SA 4.0)
 * le nebulose che possono essere regioni HII: tipi "HII" ed "EmN" (sempre) e
 * "Neb" / "Cl+N" (usate dall'app solo se un catalogo di regioni HII le conferma).
 * Scrive data/nebulose-ngc.json (stessa licenza CC-BY-SA 4.0 del database originale).
 *
 * Scrive anche data/oggetti-ngc.json: tutti gli oggetti NGC/IC (galassie, ammassi,
 * nebulose planetarie, resti di supernova…) con posizione, tipo e nome comune.
 * Serve a riconoscere il soggetto della foto e a trovarne la posizione anche
 * senza SIMBAD (es. "M27"), quando ImageLab non ha ancora un modello per quel tipo.
 *
 * Uso:  node strumenti/converti-openngc.js "percorso\NGC.csv" ["percorso\addendum.csv"]
 */
const fs = require('fs');
const path = require('path');

const TYPES = new Set(['HII', 'EmN', 'Neb', 'Cl+N']);

/** Nomi comuni in italiano (traduzioni dei nomi inglesi di OpenNGC). */
const NOMI_IT = {
  'Flame Nebula': 'Nebulosa Fiamma',
  'Great Orion Nebula': 'Grande Nebulosa di Orione',
  'Orion Nebula': 'Nebulosa di Orione',
  "De Mairan's Nebula": 'Nebulosa De Mairan',
  'Eagle Nebula': 'Nebulosa Aquila',
  'Lagoon Nebula': 'Nebulosa Laguna',
  'Trifid Nebula': 'Nebulosa Trifida',
  'Omega Nebula': 'Nebulosa Omega',
  'Swan Nebula': 'Nebulosa Cigno',
  'North America Nebula': 'Nebulosa Nord America',
  'Pelican Nebula': 'Nebulosa Pellicano',
  'Rosette Nebula': 'Nebulosa Rosetta',
  'Heart Nebula': 'Nebulosa Cuore',
  'Soul Nebula': 'Nebulosa Anima',
  'Pacman Nebula': 'Nebulosa Pacman',
  'Elephant\'s Trunk Nebula': 'Nebulosa Proboscide di Elefante',
  'Running Man Nebula': 'Nebulosa Uomo che Corre',
  'Cave Nebula': 'Nebulosa Caverna',
  'Cocoon Nebula': 'Nebulosa Bozzolo',
  'Carina Nebula': 'Nebulosa della Carena',
  'Eta Carinae Nebula': 'Nebulosa di Eta Carinae',
  'Tarantula Nebula': 'Nebulosa Tarantola',
  'Christmas Tree Cluster': 'Ammasso Albero di Natale',
  'Cone Nebula': 'Nebulosa Cono',
  'Tadpole Nebula': 'Nebulosa Girino',
  'Seagull Nebula': 'Nebulosa Gabbiano',
  'Cat\'s Paw Nebula': 'Nebulosa Zampa di Gatto',
  'War and Peace Nebula': 'Nebulosa Guerra e Pace',
  'Prawn Nebula': 'Nebulosa Gambero',
  'Fish Head Nebula': 'Nebulosa Testa di Pesce',
  'Wizard Nebula': 'Nebulosa Mago',
  'Bubble Nebula': 'Nebulosa Bolla',
  'Crescent Nebula': 'Nebulosa Crescente',
  'California Nebula': 'Nebulosa California',
  'Flaming Star Nebula': 'Nebulosa Stella Fiammeggiante',
  'Monkey Head Nebula': 'Nebulosa Testa di Scimmia',
  'Horsehead Nebula': 'Nebulosa Testa di Cavallo',
  'Running Chicken Nebula': 'Nebulosa Gallina che Corre',
  'Statue of Liberty Nebula': 'Nebulosa Statua della Libertà',
  'Little Gem Nebula': 'Piccola Gemma',
  'Thor\'s Helmet': 'Elmo di Thor',
  'Gum Nebula': 'Nebulosa di Gum',
  'the Running Man Nebula': 'Nebulosa Uomo che Corre',
  "Mairan's Nebula": 'Nebulosa De Mairan',
  'the War and Peace Nebula': 'Nebulosa Guerra e Pace',
  'Rosette A': 'Nebulosa Rosetta',
  'Rosette B': 'Nebulosa Rosetta',
  'Iris Nebula': 'Nebulosa Iris',
  'Pencil Nebula': 'Nebulosa Matita',
  'rho Oph Nebula': 'Nebulosa di Rho Ophiuchi',
  'lam Cen Nebula': 'Nebulosa di Lambda Centauri',
  'Maia Nebula': 'Nebulosa di Maia',
  'Merope Nebula': 'Nebulosa di Merope',
  // Altri tipi di oggetto (per riconoscere il soggetto della foto)
  'Dumbbell Nebula': 'Nebulosa Manubrio',
  'Helix Nebula': 'Nebulosa Elica',
  'Ring Nebula': 'Nebulosa Anello',
  'Owl Nebula': 'Nebulosa Gufo',
  "Cat's Eye Nebula": 'Nebulosa Occhio di Gatto',
  'Eskimo Nebula': 'Nebulosa Eschimese',
  'Little Dumbbell Nebula': 'Piccola Nebulosa Manubrio',
  'Saturn Nebula': 'Nebulosa Saturno',
  'Crab Nebula': 'Nebulosa Granchio',
  'Veil Nebula': 'Nebulosa Velo',
  'Eastern Veil Nebula': 'Velo orientale',
  'Western Veil Nebula': 'Velo occidentale',
  "Pickering's Triangle": 'Triangolo di Pickering',
  'Andromeda Galaxy': 'Galassia di Andromeda',
  'Triangulum Galaxy': 'Galassia del Triangolo',
  'Whirlpool Galaxy': 'Galassia Vortice',
  "Bode's Galaxy": 'Galassia di Bode',
  'Cigar Galaxy': 'Galassia Sigaro',
  'Pinwheel Galaxy': 'Galassia Girandola',
  'Sombrero Galaxy': 'Galassia Sombrero',
  'Sunflower Galaxy': 'Galassia Girasole',
  'Black Eye Galaxy': 'Galassia Occhio Nero',
  'Southern Pinwheel Galaxy': 'Galassia Girandola del Sud',
  'Sculptor Galaxy': 'Galassia dello Scultore',
  'Silver Dollar Galaxy': 'Galassia dello Scultore',
  'Needle Galaxy': 'Galassia Ago',
  'Pleiades': 'Pleiadi',
  'Beehive Cluster': 'Ammasso del Presepe',
  'Praesepe': 'Ammasso del Presepe',
  'Double Cluster': 'Doppio Ammasso del Perseo',
  'Wild Duck Cluster': 'Ammasso dell\'Anitra Selvatica',
  'Great Globular Cluster in Hercules': 'Grande Ammasso di Ercole',
  'Hercules Globular Cluster': 'Grande Ammasso di Ercole',
  'Omega Centauri': 'Omega Centauri'
};

/** Tipi di OpenNGC esclusi da oggetti-ngc.json: duplicati, stelle, oggetti inesistenti. */
const SKIP_ALL = new Set(['Dup', '*', '**', 'NonEx', 'Other', 'Nova', 'Type']);

/**
 * Nomi di OpenNGC che non sono il nome della nebulosa: "Orion B" per IC 434 è la
 * nube molecolare, non la regione HII. Non si mostrano.
 */
const NOMI_DA_IGNORARE = new Set(['Orion B', 'omi Per Cloud', 'Lower Sword', 'Upper Sword', 'Sculptor Filament']);

/** Nomi comuni che OpenNGC non riporta o riporta in modo fuorviante, per oggetto. */
const NOMI_OGGETTO = {
  NGC5457: 'Galassia Girandola', // M101, Pinwheel Galaxy
  NGC0253: 'Galassia dello Scultore' // Sculptor Galaxy
};

function sexToDeg(s, hours) {
  if (!s) return null;
  const m = String(s).trim().match(/^([+-]?)(\d+):(\d+):([\d.]+)$/);
  if (!m) return null;
  const v = Number(m[2]) + Number(m[3]) / 60 + Number(m[4]) / 3600;
  return (m[1] === '-' ? -1 : 1) * v * (hours ? 15 : 1);
}

/** "NGC2024" → "NGC 2024", "IC0434" → "IC 434". */
function prettyName(n) {
  const m = String(n).match(/^(NGC|IC|Mel)0*(\d+)(.*)$/);
  return m ? `${m[1]} ${m[2]}${m[3] ? ' ' + m[3].trim() : ''}` : n;
}

function main() {
  const src = process.argv[2];
  if (!src) { console.error('Uso: node strumenti/converti-openngc.js "percorso\\NGC.csv"'); process.exit(1); }
  const lines = fs.readFileSync(src, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(';');
  const col = (n) => head.indexOf(n);
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const out = [];
  const senzaTraduzione = new Set();
  for (const line of lines.slice(1)) {
    const f = line.split(';');
    const tipo = f[col('Type')];
    if (!TYPES.has(tipo)) continue;
    const ra = sexToDeg(f[col('RA')], true);
    const dec = sexToDeg(f[col('Dec')], false);
    if (!Number.isFinite(ra) || !Number.isFinite(dec)) continue;
    const comuni = String(f[col('Common names')] || '').split(',').map((s) => s.trim())
      .filter((c) => c && !NOMI_DA_IGNORARE.has(c));
    const it = comuni.map((c) => NOMI_IT[c]).find(Boolean) || null;
    if (comuni.length && !it) comuni.forEach((c) => senzaTraduzione.add(c));
    const m = f[col('M')];
    out.push([
      prettyName(f[col('Name')]), tipo, +ra.toFixed(5), +dec.toFixed(5),
      num(f[col('MajAx')]), num(f[col('MinAx')]), num(f[col('PosAng')]),
      m ? `M${Number(m)}` : null, it, comuni[0] || null,
      String(f[col('Identifiers')] || '').split(',').map((s) => s.trim()).filter(Boolean)
    ]);
  }
  const data = {
    fonte: 'OpenNGC, Mattia Verga (https://github.com/mattiaverga/OpenNGC)',
    licenza: 'CC-BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)',
    creato: new Date().toISOString().slice(0, 10),
    colonne: ['nome', 'tipo', 'ra', 'dec', 'asse_magg_arcmin', 'asse_min_arcmin', 'angolo_pos', 'messier', 'nome_it', 'nome_en', 'identificativi'],
    oggetti: out
  };
  const dest = path.join(__dirname, '..', 'data', 'nebulose-ngc.json');
  fs.writeFileSync(dest, JSON.stringify(data));
  console.log(`${out.length} nebulose scritte in ${dest}`);

  // Tutti gli oggetti (anche dal file addendum di OpenNGC: M40, M45…).
  const all = [];
  const files = [src, process.argv[3]].filter(Boolean);
  for (const file of files) {
    const ls = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    const h = ls[0].split(';');
    const k = (n) => h.indexOf(n);
    for (const line of ls.slice(1)) {
      const f = line.split(';');
      const tipo = f[k('Type')];
      if (!tipo || SKIP_ALL.has(tipo)) continue;
      const ra = sexToDeg(f[k('RA')], true);
      const dec = sexToDeg(f[k('Dec')], false);
      if (!Number.isFinite(ra) || !Number.isFinite(dec)) continue;
      const comuni = String(f[k('Common names')] || '').split(',').map((x) => x.trim())
        .filter((c) => c && !NOMI_DA_IGNORARE.has(c));
      const nome = NOMI_OGGETTO[f[k('Name')]] || comuni.map((c) => NOMI_IT[c]).find(Boolean) || comuni[0] || null;
      const m = f[k('M')];
      const maj = Number(f[k('MajAx')]);
      // Galassie: asse minore, angolo di posizione, tipo di Hubble, velocità radiale,
      // redshift e magnitudini (per il modello "Galassia").
      const n2 = (c) => { const v = Number(f[k(c)]); return f[k(c)] !== '' && Number.isFinite(v) ? v : null; };
      const gal = /^G/.test(tipo)
        ? [n2('MinAx'), n2('PosAng'), String(f[k('Hubble')] || '').trim() || null, n2('RadVel'), n2('Redshift'), n2('V-Mag'), n2('B-Mag')]
        : null;
      all.push([prettyName(f[k('Name')]), tipo, +ra.toFixed(4), +dec.toFixed(4), maj > 0 ? maj : null, m ? `M${Number(m)}` : null, nome, gal]);
    }
  }
  const dest2 = path.join(__dirname, '..', 'data', 'oggetti-ngc.json');
  fs.writeFileSync(dest2, JSON.stringify({
    fonte: data.fonte, licenza: data.licenza, creato: data.creato,
    colonne: ['nome', 'tipo', 'ra', 'dec', 'asse_magg_arcmin', 'messier', 'nome_comune', 'galassia'],
    galassia: ['asse_min_arcmin', 'angolo_pos', 'hubble', 'vel_kms', 'redshift', 'mag_v', 'mag_b'],
    oggetti: all
  }));
  console.log(`${all.length} oggetti NGC/IC scritti in ${dest2}`);
  if (senzaTraduzione.size) console.log('Nomi comuni senza traduzione (restano in inglese):', [...senzaTraduzione].join(' | '));
}

main();
