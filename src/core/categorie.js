/**
 * a.l. arcana lucis – src/core/categorie.js
 *
 * Categoria di una foto nell'album, dal suo soggetto principale.
 *
 *  - classify({ results, ngcObjects, object, distanceOf }) → { category, kind, also, title, ly }
 *      category: 'nebulose', 'ammassi', 'galassie' o 'altro'; kind: tipo del soggetto;
 *      ly: distanza del soggetto in anni luce, 0 se non è nota (distanceOf: models/distanze.js);
 *      also: che cos'altro c'è nella foto; title: nome del soggetto ('' se non si sa).
 *  - LABELS: nomi delle categorie, nell'ordine dell'album.
 *  - italian(name): nome comune in italiano, se la traduzione è nota (usato anche da main/local-catalog.js).
 *
 * Soggetto: l'oggetto scritto dall'utente, se è tra quelli trovati; altrimenti il più grande tra quelli
 * con un nome proprio o una sigla Messier (se non è molto più piccolo degli altri); altrimenti il più grande.
 * Le nebulose oscure, a riflessione e gli altri oggetti di contorno contano solo se non c'è altro.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALCategorie = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const LABELS = { nebulose: 'Nebulose', ammassi: 'Ammassi di stelle', galassie: 'Galassie', altro: 'Altro' };

  // tipo: [categoria, singolare, plurale, genere femminile, è di contorno]
  const KINDS = {
    planetaria: ['nebulose', 'nebulosa planetaria', 'nebulose planetarie', true],
    protoplanetaria: ['nebulose', 'nebulosa protoplanetaria', 'nebulose protoplanetarie', true],
    supernova: ['nebulose', 'resto di supernova', 'resti di supernova', false],
    galassia: ['galassie', 'galassia', 'galassie', true],
    'ammasso-globulare': ['ammassi', 'ammasso globulare', 'ammassi globulari', false],
    hii: ['nebulose', 'regione HII', 'regioni HII', true],
    'ammasso-aperto': ['ammassi', 'ammasso aperto', 'ammassi aperti', false],
    riflessione: ['nebulose', 'nebulosa a riflessione', 'nebulose a riflessione', true, true],
    oscura: ['nebulose', 'nebulosa oscura', 'nebulose oscure', true, true],
    'ammasso-galassie': ['galassie', 'ammasso di galassie', 'ammassi di galassie', false, true],
    formazione: ['nebulose', 'zona di formazione stellare', 'zone di formazione stellare', true, true]
  };
  const ORDER = Object.keys(KINDS);

  /** Tipi di OpenNGC, per le foto senza un modello che si applichi. */
  const NGC = { G: 'galassia', GPair: 'galassia', GTrpl: 'galassia', GGroup: 'ammasso-galassie', OCl: 'ammasso-aperto', GCl: 'ammasso-globulare', '*Ass': 'ammasso-aperto',
    'Cl+N': 'hii', HII: 'hii', EmN: 'hii', Neb: 'hii', RfN: 'riflessione', PN: 'planetaria', SNR: 'supernova', DrkN: 'oscura' };

  /** Nomi comuni che OpenNGC dà solo in inglese. Quelli assenti restano come sono. */
  const ITALIAN = {
    'Cocoon Galaxy': 'Galassia Bozzolo', 'Whale Galaxy': 'Galassia Balena', 'Hockey Stick Galaxies': 'Galassie Mazza da Hockey', 'Hockey Stick Galaxy': 'Galassia Mazza da Hockey',
    'Needle Galaxy': 'Galassia Ago', 'Sombrero Galaxy': 'Galassia Sombrero', 'Whirlpool Galaxy': 'Galassia Vortice', 'Pinwheel Galaxy': 'Galassia Girandola', 'Southern Pinwheel Galaxy': 'Galassia Girandola del Sud',
    'Sunflower Galaxy': 'Galassia Girasole', 'Black Eye Galaxy': 'Galassia Occhio Nero', 'Andromeda Galaxy': 'Galassia di Andromeda', 'Triangulum Galaxy': 'Galassia del Triangolo',
    "Bode's Galaxy": 'Galassia di Bode', "Bode's Nebula": 'Galassia di Bode', 'Cigar Galaxy': 'Galassia Sigaro', 'Sculptor Galaxy': 'Galassia dello Scultore', 'Silver Coin Galaxy': "Galassia Moneta d'Argento",
    'Fireworks Galaxy': "Galassia Fuochi d'Artificio", 'Antennae Galaxies': 'Galassie Antenne', 'Antennae Galaxy': 'Galassie Antenne', 'Siamese Twins': 'Gemelli Siamesi', 'Butterfly Galaxies': 'Galassie Farfalla',
    'Splinter Galaxy': 'Galassia Scheggia', 'Knife Edge Galaxy': 'Galassia Lama di Coltello', 'Silver Sliver Galaxy': "Galassia Scheggia d'Argento", 'Mice Galaxies': 'Galassie Topi', 'Spindle Galaxy': 'Galassia Fuso'
  };
  const italian = (name) => ITALIAN[String(name || '').replace(/^the /i, '')] || name;

  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const norm = (s) => String(s || '').toUpperCase().replace(/^SH\s*2\s*-?\s*/, 'SH2').replace(/^MESSIER\s*/, 'M').replace(/[\s_\-.]/g, '');
  const kindOf = (r) => r.kind || 'hii';
  const size = (o) => o.sizeArcmin || o.majorArcmin || (o.radiusArcsec ? o.radiusArcsec / 30 : 0);

  /** "M45 · Pleiadi", "IC 1848 · Nebulosa Anima": il nome più noto. */
  function titleOf(r) {
    const o = r.region; const m = o.messier || (o.aliases || []).find((a) => /^M\d+$/.test(a));
    const name = m || (kindOf(r) === 'hii' && /^(Sh2|RCW|WISE)/.test(o.name) && o.ngcName) || o.name;
    if (/^G\d{3}/.test(name) && o.commonName) return o.commonName; // resti di supernova: G074.0-08.5 non dice niente
    return o.commonName && kindOf(r) !== 'formazione' ? `${name} · ${o.commonName}` : name;
  }

  /** Ha un nome proprio (Nebulosa Medusa) o una sigla Messier. */
  const famous = (o) => !!(o.commonName || o.messier || (o.aliases || []).some((a) => /^M\d+$/.test(a)));
  const NAMED = 0.25; // un oggetto con un nome dà il titolo se è grande almeno un quarto del più esteso
  const RULE = 2;     // cambia con le regole di scelta: le voci già salvate si ricalcolano una volta

  function classify({ results, ngcObjects, object, distanceOf }) {
    const all = (results || []).filter((r) => r.visible && KINDS[kindOf(r)] && r.region);
    const wanted = norm(object);
    const names = (o) => [o.name, o.messier, o.ngcName, o.commonName, ...(o.aliases || [])].filter(Boolean).map(norm);
    let subject = wanted ? all.filter((r) => names(r.region).includes(wanted)).sort((a, b) => ORDER.indexOf(kindOf(a)) - ORDER.indexOf(kindOf(b)))[0] : null;
    if (!subject) {
      const ngc = (ngcObjects || []); const o = wanted && ngc.find((x) => names(x).includes(wanted));
      // L'oggetto scritto è nella foto, ma nessun modello lo ha analizzato: vale il catalogo.
      if (o && NGC[o.type]) return fromNgc(o, all);
      const big = (l) => {
        const s = l.slice().sort((a, b) => size(b.region) - size(a.region)); const known = s.find((r) => famous(r.region));
        return known && size(known.region) >= NAMED * size(s[0].region) ? known : s[0];
      };
      subject = big(all.filter((r) => !KINDS[kindOf(r)][4])) || big(all);
      if (!subject) { const x = ngc.find((q) => NGC[q.type]); return x ? fromNgc(x, all) : { ly: 0, category: 'altro', kind: '', also: '', title: String(object || '') }; }
    }
    const k = KINDS[kindOf(subject)]; const d = distanceOf ? distanceOf(subject) : null;
    return { ly: d && d.pc > 0 ? Math.round(d.pc * 3.26156) : 0, category: k[0], kind: cap(k[1]), also: alsoText(all.filter((r) => r !== subject), kindOf(subject)), title: titleOf(subject) };
  }

  function fromNgc(o, all) {
    const kind = NGC[o.type]; const k = KINDS[kind];
    return { ly: 0, category: k[0], kind: o.type === 'Cl+N' ? 'Ammasso con nebulosa' : cap(k[1]), also: alsoText(all, kind), title: [o.messier || o.name, o.commonName].filter(Boolean).join(' · ') };
  }

  /** "un ammasso aperto e 5 nebulose a riflessione": al massimo tre tipi. */
  function alsoText(others, main) {
    const n = {}; for (const r of others) n[kindOf(r)] = (n[kindOf(r)] || 0) + 1;
    const l = ORDER.filter((k) => n[k]).slice(0, 3).map((k) => {
      const [, one, many, fem] = KINDS[k]; const same = k === main;
      return n[k] === 1 ? `${fem ? "un'altra ".slice(0, same ? 9 : 0) || 'una ' : same ? 'un altro ' : 'un '}${one}` : `${same ? (fem ? 'altre ' : 'altri ') : ''}${n[k]} ${many}`;
    });
    return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;
  }

  return { classify, LABELS, RULE, italian };
});
