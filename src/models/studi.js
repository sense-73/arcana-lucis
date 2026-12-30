/**
 * a.l. arcana lucis – src/models/studi.js
 *
 * "Uno studio da leggere": per gli oggetti più fotografati, un articolo scientifico leggibile gratis e che cosa
 * ha scoperto, in due frasi; per tutti gli altri, la ricerca nell'archivio SciX della NASA (ha sostituito ADS nel novembre 2026).
 *
 * Per aggiungere un oggetto: una voce in STUDI. names: tutte le sigle con cui può comparire; say: solo ciò che
 * l'articolo dice davvero; arxiv: numero della copia gratuita. L'ordine conta: se nella foto ce n'è più di uno, vale il primo.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALStudi = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MNRAS = 'Monthly Notices of the Royal Astronomical Society'; const APJ = 'The Astrophysical Journal'; const AA = 'Astronomy & Astrophysics';

  const STUDI = [
    { names: ['M42', 'NGC 1976', 'Sh2-281'], by: 'Pabst', year: 2019, in: 'Nature', arxiv: '1901.04221', title: 'Disruption of the Orion molecular core 1 by wind from the massive star θ¹ Orionis C',
      say: 'Il vento della stella più potente del Trapezio, θ¹ Orionis C, ha gonfiato una bolla larga circa 13 anni luce. Il guscio di gas che la circonda pesa come 2.600 Soli e si allarga a 13 km al secondo.' },
    { names: ['B33', 'Barnard 33', 'IC 434', 'Sh2-277'], by: 'Abergel', year: 2024, in: AA, arxiv: '2404.15816', title: 'JWST observations of the Horsehead photon-dominated region. I. First results from multi-band near- and mid-infrared imaging',
      say: 'Il telescopio Webb ha ripreso il bordo della Testa di Cavallo nei minimi dettagli. La luce della stella σ Orionis la sta consumando: gli autori stimano che possa resistere ancora da uno a tre milioni di anni.' },
    { names: ['M31', 'NGC 224'], by: 'Sawala', year: 2025, in: 'Nature Astronomy', arxiv: '2408.00064', title: 'No certainty of a Milky Way–Andromeda collision',
      say: 'Si dice spesso che tra circa cinque miliardi di anni Andromeda si scontrerà con la Via Lattea. Con le misure più recenti non è affatto certo: la probabilità che le due galassie non si fondano nei prossimi 10 miliardi di anni è vicina al 50%.' },
    { names: ['M45', 'Melotte 22', 'NGC 1432', 'NGC 1435'], by: 'Melis', year: 2014, in: 'Science', arxiv: '1408.6544', title: 'A VLBI resolution of the Pleiades distance controversy',
      say: 'Per anni due misure della distanza delle Pleiadi non sono andate d\'accordo. Con una rete di radiotelescopi gli autori hanno trovato circa 444 anni luce: a sbagliare era il satellite Hipparcos, che le metteva a circa 390.' },
    { names: ['M16', 'NGC 6611', 'IC 4703', 'Sh2-49'], by: 'McLeod', year: 2015, in: MNRAS, arxiv: '1504.03323', title: 'The Pillars of Creation revisited with MUSE: gas kinematics and high-mass stellar feedback traced by optical spectroscopy',
      say: 'I Pilastri della Creazione si stanno consumando: la luce delle stelle vicine ne porta via, ogni milione di anni, una massa pari a 70 Soli. Di questo passo dureranno ancora circa tre milioni di anni.' },
    { names: ['M8', 'NGC 6523', 'NGC 6530', 'Sh2-25'], by: 'Wright', year: 2019, in: MNRAS, arxiv: '1903.12176', title: 'The Gaia-ESO Survey: asymmetric expansion of the Lagoon Nebula cluster NGC 6530 from GES and Gaia DR2',
      say: 'Seguendo circa 900 stelle dell\'ammasso al centro della Laguna, gli autori trovano che si sta allargando, ma quasi solo in una direzione. Le stelle si muovono troppo in fretta perché la gravità le tenga insieme: probabilmente l\'ammasso si disperderà.' },
    { names: ['M20', 'NGC 6514', 'Sh2-30'], by: 'Torii', year: 2011, in: APJ, arxiv: '1106.3603', title: 'Molecular clouds in the Trifid nebula M20: possible evidence for a cloud-cloud collision in triggering the formation of the first generation stars',
      say: 'La stella che illumina la Trifida potrebbe essere nata da uno scontro. Gli autori hanno trovato due nubi di gas che si muovono a velocità diverse, con circa 8 km al secondo di differenza: secondo loro si sono scontrate circa un milione di anni fa.' },
    { names: ['M17', 'NGC 6618', 'Sh2-45'], by: 'Stoop', year: 2024, in: AA, arxiv: '2311.04174', title: 'The early evolution of young massive clusters. II. The kinematic history of NGC 6618/M 17',
      say: 'Nel cuore della nebulosa c\'è un ammasso con meno di un milione di anni, eppure alcune delle sue stelle più massicce sono già in fuga. Gli autori ne hanno trovate sei, le più veloci a 70 km al secondo.' },
    { names: ['NGC 2244', 'NGC 2237', 'NGC 2238', 'NGC 2239', 'NGC 2246', 'Sh2-275'], by: 'Wareing', year: 2018, in: MNRAS, arxiv: '1802.04828', title: 'A new mechanical stellar wind feedback model for the Rosette Nebula',
      say: 'La cavità al centro della Rosetta sembra troppo giovane rispetto alle stelle che l\'hanno scavata con il loro vento. Una simulazione risolve il problema: i conti tornano se la nube di partenza era sottile come un foglio.' },
    { names: ['NGC 7000', 'IC 5070', 'IC 5067', 'Sh2-117'], by: 'Kuhn', year: 2020, in: APJ, arxiv: '2006.08622', title: 'The formation of a stellar association in the NGC 7000/IC 5070 complex: results from kinematic analysis of stars and gas',
      say: 'Le giovani stelle della Nord America e del Pellicano formano almeno sei gruppi, ognuno legato alla sua nube. Lo scenario più probabile, secondo gli autori, è che siano nate mentre una grande nube crollava sotto il proprio peso.' },
    { names: ['NGC 6960', 'NGC 6992', 'NGC 6995', 'NGC 6974', 'NGC 6979', 'IC 1340', 'Sh2-103', 'Cygnus Loop', 'G74.0-08.5', 'G74.0-8.5'], by: 'Fesen', year: 2018, in: MNRAS, arxiv: '1809.01713', title: 'The Cygnus Loop\'s distance, properties, and environment driven morphology',
      say: 'Si pensava che la stella, prima di esplodere, avesse scavato una cavità attorno a sé. Secondo gli autori non è così: la forma del Velo dipende dalle nubi che l\'onda dell\'esplosione ha incontrato sulla sua strada.' },
    { names: ['IC 1805', 'Sh2-190'], by: 'Lim', year: 2020, in: APJ, arxiv: '2006.15262', title: 'The origin of a distributed stellar population in the star-forming region W4',
      say: 'Attorno all\'ammasso al centro della Cuore ci sono stelle che si allontanano in tutte le direzioni. Una simulazione mostra come può essere successo: l\'ammasso si è contratto per circa due milioni di anni, poi una parte delle sue stelle è scappata.' },
    { names: ['IC 1848', 'Sh2-199'], by: 'Koenig', year: 2008, in: APJ, arxiv: '0808.3284', title: 'Clustered and triggered star formation in W5: observations with Spitzer',
      say: 'Nell\'Anima si vedono almeno due generazioni di stelle: le più vecchie nelle cavità già svuotate, le più giovani ancora vicino alle nubi. È possibile che le prime abbiano fatto nascere le seconde.' },
    { names: ['IC 1396', 'IC 1396A', 'Trumpler 37', 'Sh2-131'], by: 'Getman', year: 2012, in: MNRAS, arxiv: '1208.1471', title: 'The Elephant Trunk Nebula and the Trumpler 37 cluster: contribution of triggered star formation to the total population of an H II region',
      say: 'Nella Proboscide di Elefante e attorno gli autori hanno contato oltre 250 stelle giovani, il doppio di quelle note. Secondo loro più di 140 sono nate perché la radiazione della stella centrale ha compresso la nube.' },
    { names: ['NGC 6888', 'Sh2-105'], by: 'Toalá', year: 2016, in: MNRAS, arxiv: '1512.01000', title: 'X-ray emission from the Wolf-Rayet bubble NGC 6888 – II. XMM–Newton EPIC observations',
      say: 'Dentro la Crescente c\'è gas caldissimo, da 1,4 a 8 milioni di gradi, che si vede solo nei raggi X. Non riempie la nebulosa in modo uniforme: si concentra in tre zone, due ai lati opposti del guscio e una dove il gas trabocca.' },
    { names: ['NGC 7293'], by: 'Su', year: 2007, in: 'The Astrophysical Journal Letters', arxiv: 'astro-ph/0702296', title: 'A debris disk around the central star of the Helix Nebula?',
      say: 'Attorno alla stella al centro dell\'Elica c\'è un disco di polvere. Potrebbe venire da comete e piccoli corpi ghiacciati, simili a quelli oltre Nettuno, sopravvissuti alla morte della stella e poi andati in pezzi.' },
    { names: ['M27', 'NGC 6853'], by: 'Benedict', year: 2009, in: 'The Astronomical Journal', arxiv: '0909.4281', title: 'Astrometry with the Hubble Space Telescope: trigonometric parallaxes of planetary nebula nuclei NGC 6853, NGC 7293, Abell 31, and DeHt 5',
      say: 'Con Hubble gli autori hanno misurato la distanza di quattro stelle al centro di nebulose planetarie, compresa quella del Manubrio. Da lì hanno stimato quanto pesano: poco più di metà del Sole. Il resto è stato perso nello spazio.' },
    { names: ['M57', 'NGC 6720'], by: 'Wesson', year: 2024, in: MNRAS, arxiv: '2308.09027', title: 'JWST observations of the Ring Nebula (NGC 6720): I. Imaging of the rings, globules, and arcs',
      say: 'Il telescopio Webb ha visto nell\'Anello circa 20.000 grumi di gas denso e una decina di archi regolari. Gli archi fanno pensare a una compagna nascosta: al centro ci sarebbero tre stelle, non una.' },
    { names: ['M1', 'NGC 1952', 'Sh2-244', 'G184.6-05.8', 'G184.6-5.8'], by: 'Temim', year: 2024, in: 'The Astrophysical Journal Letters', arxiv: '2406.00172', title: 'Dissecting the Crab Nebula with JWST: pulsar wind, dusty filaments, and Ni/Fe abundance constraints on the explosion mechanism',
      say: 'Il telescopio Webb ha mostrato che la polvere del Granchio sta nei filamenti più interni e densi. Dalle quantità di nichel e ferro gli autori deducono che a esplodere, nel 1054, fu probabilmente una delle stelle meno massicce tra quelle che finiscono in supernova.' },
    { names: ['M51', 'NGC 5194', 'NGC 5195'], by: 'Dobbs', year: 2010, in: MNRAS, arxiv: '0912.1201', title: 'Simulations of the grand design galaxy M51: a case study for analysing tidally induced spiral structure',
      say: 'Una simulazione riproduce molto bene i bracci del Vortice, fino ai dettagli. A crearli è l\'incontro con la piccola galassia compagna: non sono una struttura fissa, e con il tempo si avvolgono.' },
    { names: ['M81', 'NGC 3031'], by: 'de Blok', year: 2018, in: APJ, arxiv: '1808.02840', title: 'A high-resolution mosaic of the neutral hydrogen in the M81 triplet',
      say: 'Nella foto M81, M82 e NGC 3077 sembrano separate. Le onde radio mostrano invece nubi e scie di idrogeno che la gravità ha strappato mentre le tre galassie si attirano a vicenda.' },
    { names: ['M82', 'NGC 3034'], by: 'Bolatto', year: 2024, in: APJ, arxiv: '2401.16648', title: 'JWST observations of starbursts: polycyclic aromatic hydrocarbon emission at the base of the M 82 galactic wind',
      say: 'Il telescopio Webb ha ripreso la base del vento che esce dal centro del Sigaro. Ci sono pennacchi di grandi molecole di carbonio che seguono da vicino il gas ionizzato, lo stesso gas dei filamenti rossi che si fotografano in Hα.' },
    { names: ['M101', 'NGC 5457'], by: 'Hiramatsu', year: 2023, in: 'The Astrophysical Journal Letters', arxiv: '2307.03165', title: 'From discovery to the first month of the Type II supernova 2023ixf: high and variable mass loss in the final year before explosion',
      say: 'Nel 2023 in M101 è esplosa una stella, la supernova 2023ixf, scoperta entro un giorno dalla sua prima luce. Circa un anno prima di esplodere aveva già perso molta materia: forse fino a una massa pari a quella del Sole.' },
    { names: ['M33', 'NGC 598'], by: 'Corbelli', year: 2014, in: AA, arxiv: '1409.2665', title: 'Dynamical signatures of a ΛCDM-halo and the distribution of the baryons in M 33',
      say: 'Anche molto lontano dal centro la galassia del Triangolo gira a 120–130 km al secondo. Per spiegarlo serve un grande alone di materia oscura: stelle e gas sarebbero solo circa il 2% del totale.' },
    { names: ['M104', 'NGC 4594'], by: 'Cohen', year: 2020, in: APJ, arxiv: '2001.01670', title: 'The strikingly metal-rich halo of the Sombrero galaxy',
      say: 'Le stelle più esterne delle grandi galassie sono di solito povere di elementi pesanti. Quelle del Sombrero invece ne sono ricche, più che in ogni altra galassia massiccia studiata fino ad allora: la sua storia è ancora da capire.' },
    { names: ['M13', 'NGC 6205'], by: 'Dixon', year: 2019, in: 'The Astronomical Journal', arxiv: '1903.00350', title: 'Observations of the ultraviolet-bright star Barnard 29 in the globular cluster M13 (NGC 6205)',
      say: 'In M13 c\'è una stella azzurra che spicca tra le giganti rosse: Barnard 29. Misurandone la luce, gli autori trovano che ha circa 21.400 gradi e solo metà della massa del Sole: è una stella vecchia, in una delle ultime fasi della sua vita.' },
    { names: ['NGC 7023'], by: 'Berné', year: 2012, in: 'PNAS', arxiv: '1111.0839', title: 'Formation of buckminsterfullerene (C₆₀) in interstellar space',
      say: 'Nell\'Iris gli autori hanno trovato fullereni, molecole di 60 atomi di carbonio con la forma di un pallone da calcio. Secondo loro nascono da molecole più grandi, che la luce ultravioletta della stella smonta e ripiega.' },
    { names: ['NGC 1499', 'Sh2-220'], by: 'Lada', year: 2009, in: APJ, arxiv: '0908.0646', title: 'The California Molecular Cloud',
      say: 'La nebulosa sta sul bordo di una nube scura enorme, riconosciuta solo con questo studio. Ha circa 100.000 volte la massa del Sole, come la nube di Orione, ma molte meno stelle giovani: pochissimo del suo gas è abbastanza denso.' },
    { names: ['NGC 281', 'IC 1590', 'Sh2-184'], by: 'Sato', year: 2008, in: 'Publications of the Astronomical Society of Japan', arxiv: '0806.4635', title: 'Distance to NGC 281 in a Galactic fragmenting superbubble: parallax measurements with VERA',
      say: 'La Pacman fa parte di una bolla gigantesca, larga circa 2.100 anni luce, che si espande a 20 km al secondo da circa 20 milioni di anni.' },
    { names: ['M78', 'NGC 2068', 'NGC 2064', 'NGC 2067', 'NGC 2071'], by: 'Stutz', year: 2013, in: APJ, arxiv: '1302.1203', title: 'A Herschel and APEX census of the reddest sources in Orion: searching for the youngest protostars',
      say: 'Con un telescopio sensibile al calore gli autori hanno cercato le stelle più giovani di Orione, ancora avvolte nel gas da cui crescono. Sono molto più frequenti nella parte di nube in cui si trova M78, e alcune stanno proprio accanto alla nebulosa.' }
  ];

  const norm = (t) => String(t || '').toUpperCase().replace(/^MESSIER/, 'M').replace(/[\s_.\-–−]/g, '');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const INDEX = new Map(STUDI.flatMap((s, i) => s.names.map((n) => [norm(n), i])));

  /** Sigle che l'archivio conosce, dalla più usata negli articoli. */
  const KNOWN = [/^M ?\d+$/, /^NGC ?\d+[A-Z]?$/, /^IC ?\d+[A-Z]?$/, /^(B|Barnard) ?\d+$/, /^Sh ?2-\d+$/, /^HCG ?\d+$/, /^Arp ?\d+$/, /^(Abell|ACO) ?\d+$/, /^UGC ?\d+$/, /^LDN ?\d+$/, /^LBN ?\d+$/, /^vdB ?\d+$/i, /^(RCW|Gum|Ced|Mrk|Cr|Tr|Stock|HH) ?\d+[a-z]?$/, /^(Collinder|Trumpler|Melotte|Berkeley) ?\d+$/, /^PGC ?\d+$/];
  const rank = (n) => { const i = KNOWN.findIndex((r) => r.test(n)); return i < 0 ? KNOWN.length : i; };
  /** Le forme in cui una sigla compare negli articoli: B33 è "Barnard 33", LDN 1630 anche "L1630". */
  function forms(n) {
    const d = (n.match(/\d+[A-Za-z]?$/) || [''])[0];
    if (/^(B|Barnard) ?\d/.test(n)) return [`Barnard ${d}`]; if (/^LDN/.test(n)) return [`LDN ${d}`, `L${d}`]; if (/^Sh/.test(n)) return [`Sh2-${d}`, `Sh 2-${d}`]; if (/^HCG/.test(n)) return [`HCG ${d}`, `Hickson ${d}`];
    if (/^M ?\d/.test(n)) return [`M${d}`, `Messier ${d}`]; return [n.replace(/^([A-Za-z]+) ?(\d)/, '$1 $2')];
  }
  /** Ricerca nell'archivio, gli studi più citati per primi. */
  function search(names) {
    const q = `collection:astronomy abs:(${[...new Set(names.flatMap(forms))].map((n) => `"${n}"`).join(' OR ')})`;
    return `https://scixplorer.org/search?q=${encodeURIComponent(q).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))}&sort=citation_count+desc`;
  }
  const page = (s) => `arxiv.org/abs/${s.arxiv}`;

  /**
   * @param {string[][]} objects le sigle di ogni oggetto, dal più importante
   * @param {string} wanted nome scritto dall'utente: se ha uno studio, vale quello
   * @returns {{ study: Object|null, links: [string, string][] }} links: sigla da mostrare e indirizzo
   */
  function choose(objects, wanted = '') {
    const at = (l) => l.map((n) => INDEX.get(norm(n))).filter((i) => i !== undefined); const found = objects.flatMap(at).sort((a, b) => a - b); const mine = INDEX.get(norm(wanted));
    const pick = mine !== undefined && found.includes(mine) ? mine : found[0]; const about = (l) => pick !== undefined && at(l).includes(pick);
    // Prima l'oggetto dello studio: con la sigla scritta dall'utente, se è una delle sue (B33 invece di IC 434).
    const first = pick === mine && mine !== undefined && !objects.some((l) => l.some((n) => norm(n) === norm(wanted))) ? [[STUDI[pick].names.find((n) => norm(n) === norm(wanted))]] : [];
    const named = (l) => (l.some((n) => norm(n) === norm(wanted)) ? 0 : 1);
    const links = []; const seen = new Set();
    for (const l of first.concat(objects.filter(about).sort((a, b) => named(a) - named(b)), objects.filter((l) => !about(l)))) {
      const good = [...new Set(l)].filter((n) => rank(n) < KNOWN.length).sort((a, b) => rank(a) - rank(b)); if (!good.length || seen.has(norm(good[0])) || links.length >= 6) continue;
      good.forEach((n) => seen.add(norm(n))); links.push([good[0], search(good.slice(0, 2))]);
    }
    return { study: STUDI[pick] || null, links };
  }

  /** @param {boolean} [paper] per il PDF: indirizzo scritto, niente ricerca nell'archivio */
  function html({ study: s, links }, paper = false) {
    const out = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`; let h = '';
    if (s) h += `<div class="studio"><h3>Uno studio da leggere</h3><p>${esc(s.say)}</p><p class="studio-t">${esc(s.title)}</p><p class="small">${esc(s.by)} e altri, ${s.year} · ${esc(s.in)}</p><p class="small">${paper ? `Gratis, in inglese: ${out(`https://${page(s)}`, page(s))}` : `${out(`https://${page(s)}`, 'Leggi l\'articolo')} gratis, in inglese`}</p></div>`;
    if (!paper && links.length) h += `<p class="studio-l">${s ? 'Altri' : 'Cerca gli'} studi su ${links.map(([n, u]) => out(u, n)).join(', ')} (archivio NASA SciX, in inglese)</p>`;
    return h;
  }

  const css = (white) => (white
    ? '.studio{break-inside:avoid;margin:10px 0 6px;padding:8px 12px;border:1px solid #cfd6e4;border-radius:6px;background:#f3f6fb}.studio h3{margin:0 0 3px;color:#8a5a00}.studio .studio-t{margin-top:4px;font-style:italic}.studio a{color:#2a5bc4}'
    : '.studio{margin:16px 0 10px;padding:12px 15px;border:1px solid #33405e;border-radius:10px;background:#111a2d}.studio h3{margin:0 0 5px;color:#ffd166}.studio p{margin:0}.studio .studio-t{margin-top:8px;font-style:italic;color:#c7cede}.studio a{display:inline-block;margin:8px 6px 0 0;padding:4px 12px;border:1px solid #5b9ddb;border-radius:8px;background:#1f4069;color:#fff;text-decoration:none}.studio a:hover{background:#27507f}.studio-l{color:#aeb8cc}.studio-l a{color:#7cc4ff}');

  return { STUDI, choose, html, css, search };
});
