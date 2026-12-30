/**
 * a.l. arcana lucis – src/report/gruppi.js
 *
 * Report raggruppato: quando sono scelti più oggetti dello stesso tipo, la spiegazione
 * comune si scrive una volta sola, poi il confronto e i dati di ognuno in schede brevi o
 * in tabella. Tipi: KINDS (galassie, nebulose, ammassi stellari).
 *  - describe(): i dati essenziali di un oggetto, dal risultato del modello. Le misure
 *    fatte sulla foto si leggono dal testo del report, così funziona anche con le analisi
 *    già salvate nell'album: se cambiano le frasi dei modelli vanno aggiornate anche qui;
 *  - html(): il testo del gruppo. Le schede complete vanno nei contenitori [data-slot];
 *  - fill(): sposta le schede complete nei loro contenitori;
 *  - wire(): apre le righe, evidenzia nella foto ciò che si indica nel testo;
 *  - reveal(): apre la scheda di un oggetto (clic sulla foto);
 *  - source(): il codice di questo modulo, per il report interattivo HTML.
 *
 * Come schede.js, tutto il modulo sta nella funzione qui sotto, senza dipendenze.
 */
(function (root, factory) {
  const api = factory();
  api.source = () => `(${factory.toString()})()`;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ALGruppi = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RULES = {
    mainFrac: 0.03,   // principale: almeno il 3% del lato lungo della foto (le Messier sempre)
    mainMax: 6,       // al massimo tante principali (Messier a parte)
    allMain: 3,       // fino a 3 galassie: tutte principali, niente tabella
    points: 24,       // galassie nel grafico del confronto: le più grandi in cielo (la tabella le ha tutte)
    binsFrom: 11,     // da 11 galassie in su la tabella si divide per distanza
    allSeen: 6,       // con dei puntini nel campo: fino a 6 riconoscibili, tutte con la scheda
    pics: 8           // ritagli ingranditi dei puntini, dal più vicino al più lontano
  };
  const LY_PER_PC = 3.26156;

  const esc = (t) => String(t === null || t === undefined ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('it-IT', { useGrouping: 'always' });
  const cell = (v) => Math.round(v).toLocaleString('it-IT', { useGrouping: 'always' }); // in tabella: 9.400, incolonnato
  const round2 = (x) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);
  /** "27 milioni", "1,5 miliardi", "160.000". */
  const amount = (ly) => (ly >= 1e9 ? `${num(ly / 1e9, 1)} miliardi` : ly >= 1e6 ? `${num(ly / 1e6, ly < 1e7 ? 1 : 0)} ${num(ly / 1e6, ly < 1e7 ? 1 : 0) === '1' ? 'milione' : 'milioni'}` : num(round2(ly)));
  const lyText = (ly) => `${amount(ly)}${ly >= 1e6 ? ' di' : ''} anni luce`;
  const short = (ly) => (!ly ? '–' : ly >= 1e9 ? `${num(ly / 1e9, 1)} mld` : ly >= 1e6 ? `${num(ly / 1e6, ly < 1e7 ? 1 : 0)} mln` : num(round2(ly)));

  /* ------------------------------------------------------------------ */
  /* Dati di una galassia                                                */
  /* ------------------------------------------------------------------ */

  function family(t, type) {
    if (/^(GPair|GTrpl|GGroup)$/.test(type || '')) return 'multipla';
    if (!t) return '';
    if (/^E|^cD/.test(t)) return 'E';
    if (/^S0|^SA?B?0/.test(t)) return 'S0';
    if (/^I|^Sm|^Im/.test(t)) return 'I';
    return /^S/.test(t) ? 'S' : '';
  }

  /**
   * Galassia.
   * @param {Object} r risultato del modello (kind 'galassia')
   * @param {Object} o
   * @param {number} o.i indice dell'oggetto nella foto
   * @param {Object} o.model src/models/galaxy.js (distanza e inclinazione)
   * @param {number} [o.fieldDeg] lato lungo della foto, in gradi
   * @param {number} [o.scale] scala della foto del report rispetto all'originale
   */
  function describeGalaxy(r, { i, model, fieldDeg = 0, scale = 1 }) {
    const g = r.region; const t = String(g.hubble || '').trim();
    const text = (key) => ((r.report || []).find((s) => s.key === key) || {}).text || '';
    const what = text('cosa'); const col = text('colori'); const hii = text('hii');
    const d = model.distanceOf(g);
    const raw = d ? d.mpc * 1e6 * LY_PER_PC : null;
    const ly = d && !d.measured ? round2(raw) : raw; // dalla velocità: ±20%, oltre due cifre non ha senso
    const fam = family(t, g.type);
    const q = g.minorArcmin && g.majorArcmin ? g.minorArcmin / g.majorArcmin : null;
    const ref = (r.refs || [])[0] || { x: 0, y: 0, r: 0 };
    const facts = [];
    if (/centro è più giallo del disco\./.test(col)) facts.push('Il centro è più giallo del disco: di solito è perché lì dominano le stelle vecchie.');
    else if (/^.*Il disco è più rosso del centro/.test(col)) facts.push('Nella foto il disco è più rosso del centro.');
    else if (/colori simili/.test(col)) facts.push('Nella foto centro e disco hanno colori simili.');
    const knots = (/ci sono (\d+) nodi rosa/.exec(hii) || [])[1] || (/c'è un nodo rosa/.test(hii) ? 1 : 0);
    if (knots) facts.push(`${knots === 1 ? 'Si distingue un nodo rosa: è una regione HII' : `Si distinguono ${knots} nodi rosa: sono regioni HII`}, dove nascono stelle.`);
    if (g.arp) facts.push(`È nell'Atlante delle galassie peculiari di Arp (Arp ${g.arp.num}).`);
    return {
      kind: 'galassia', i, n: g.messier || g.name, alt: [g.messier ? g.name : '', g.commonName || ''].filter(Boolean).join(', '),
      messier: !!g.messier, t, fam, type: g.type || '', v: Number.isFinite(g.velKms) ? g.velKms : null,
      ly, lo: d && d.rough ? round2(d.lo * 1e6 * LY_PER_PC) : null, hi: d && d.rough ? round2(d.hi * 1e6 * LY_PER_PC) : null,
      how: !d ? '' : d.cluster ? 'ammasso' : d.measured ? 'misurata' : 'hubble', method: (d && d.measured && !d.cluster && d.method) || '',
      cl: (g.cluster && g.cluster.of) || '', diam: d && g.majorArcmin > 0 ? (g.majorArcmin / 60) * (Math.PI / 180) * raw : null,
      arms: (/La lettera finale indica ([^.]+)\./.exec(what) || [])[1] || '', shape: (/\(E\d+: ([^)]+)\)/.exec(what) || [])[1] || '',
      inc: fam === 'S' || fam === 'S0' ? (q ? model.inclination(q) : null) : null,
      a: g.majorArcmin || 0, frac: fieldDeg ? (g.majorArcmin || 0) / 60 / fieldDeg : 0, ra: g.raDeg, de: g.decDeg,
      x: ref.x * scale, y: ref.y * scale, r: ref.r * scale, facts, src: r.sources || [],
      seen: r.seen || 'forma', chance: Number.isFinite(r.seenChance) ? r.seenChance : null
    };
  }

  /** Nome del tipo: "spirale Sb", "barrata SBc", "ellittica". */
  function kindName(g) {
    if (g.fam === 'multipla') return { GPair: 'coppia', GTrpl: 'tripletto', GGroup: 'gruppo' }[g.type];
    if (g.fam === 'S') return `${/^SB/.test(g.t) ? 'barrata' : 'spirale'} ${g.t}`;
    return { E: 'ellittica', S0: 'lenticolare', I: 'irregolare' }[g.fam] || 'tipo ignoto';
  }

  /**
   * Divide le galassie che si riconoscono in principali e altre, e tiene a parte quelle che
   * nella foto sembrano stelle (dots), non si vedono (none), stanno sul bordo (edge) o in mezzo
   * a stelle troppo fitte (dense). L'ordine è quello del report: dalla più grande in cielo.
   */
  function split(items) {
    const all = [...items].sort((a, b) => b.a - a.a); const of = (s) => all.filter((g) => g.seen === s);
    const out = { dots: of('puntino'), none: of('no'), edge: of('bordo'), dense: of('fitto') };
    const shape = all.filter((g) => !g.seen || g.seen === 'forma');
    if (shape.length <= (shape.length < all.length ? RULES.allSeen : RULES.allMain)) return { main: shape, rest: [], ...out };
    let left = RULES.mainMax;
    const main = shape.filter((g) => g.messier || (g.frac >= RULES.mainFrac && left-- > 0));
    return { main, rest: shape.filter((g) => !main.includes(g)), ...out };
  }

  /** I puntini da mostrare ingranditi: pochi, distribuiti dal più vicino al più lontano. */
  function samples(items) {
    const dots = items.filter((g) => g.seen === 'puntino').sort((a, b) => (a.ly || Infinity) - (b.ly || Infinity));
    if (dots.length <= RULES.pics) return dots;
    const known = dots.filter((g) => g.ly); const from = known.length >= RULES.pics ? known : dots;
    return Array.from({ length: RULES.pics }, (_, k) => from[Math.round(k * (from.length - 1) / (RULES.pics - 1))]);
  }

  /** Che cosa c'era sulla Terra quando la luce è partita. Vicino ai confini tra le epoche non si dice. */
  function earthThen(ly) {
    const m = ly / 1e6;
    return m > 5000 ? 'la Terra non esisteva ancora' : m > 800 && m < 4000 ? 'sulla Terra non c\'erano ancora né piante né animali'
      : m > 560 && m <= 800 ? 'sulla terraferma non c\'erano ancora piante' : m > 290 && m < 430 ? 'sulla Terra non c\'erano ancora i dinosauri'
        : m > 80 && m < 195 ? 'sulla Terra vivevano i dinosauri' : '';
  }

  /** Quanto fidarsi dei puntini, dalla prova su punti presi a caso nella stessa foto. */
  function chanceText(dots) {
    const c = (dots.find((g) => g.chance !== null) || {}).chance;
    if (!Number.isFinite(c)) return '';
    const n = Math.round(c * 100); const one = dots.length === 1;
    const start = `Per controllo si guardano anche punti presi a caso in questa foto: c'è luce in ${n < 1 ? 'meno di 1 caso' : n === 1 ? 'circa 1 caso' : `circa ${n} casi`} su 100. `;
    return start + (n < 2 ? `È quindi molto probabile che ${one ? 'questo puntino sia davvero la galassia' : 'questi puntini siano davvero le galassie'}.`
      : one ? 'Questo puntino è quindi probabilmente la galassia, ma potrebbe essere una stella che si trova lì per caso.' : 'Questi puntini sono quindi probabilmente galassie, ma qualcuno potrebbe essere una stella che si trova lì per caso.');
  }

  /* ------------------------------------------------------------------ */
  /* Confronto                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Gli ammassi pubblicati (Vergine, Fornace…) con almeno due galassie nella foto. Altri legami non
   * si deducono: velocità simili da sole non bastano a dire che due galassie stanno insieme.
   */
  function clustersOf(all) {
    return [...new Set(all.map((g) => g.cl).filter(Boolean))].map((cl) => ({ cl, members: all.filter((g) => g.cl === cl) })).filter((x) => x.members.length > 1);
  }

  function clusterText({ cl, members }, main, name) {
    const names = (a) => list(a.map(name)); const big = members.filter((g) => main.includes(g)); const d = members.find((g) => g.how === 'ammasso');
    const who = members.length <= 4 ? names(members) : `${members.length} galassie${big.length ? `, tra cui ${names(big.slice(0, 4))},` : ''}`;
    return `${who} fanno parte dell'ammasso ${esc(cl)}${d ? `, a circa ${lyText(d.ly)}` : ''}.`;
  }

  /* ------------------------------------------------------------------ */
  /* Testi                                                               */
  /* ------------------------------------------------------------------ */

  const FAMILIES = [
    ['S', 'spirale', 'spirali', 'un disco di stelle, gas e polvere con bracci attorno a un rigonfiamento di stelle vecchie', 'dischi di stelle, gas e polvere con bracci attorno a un rigonfiamento di stelle vecchie'],
    ['E', 'ellittica', 'ellittiche', 'un grande insieme di stelle vecchie, senza disco né bracci', 'grandi insiemi di stelle vecchie, senza disco né bracci'],
    ['I', 'irregolare', 'irregolari', 'senza una forma definita, spesso piccola e ricca di gas', null],
    ['S0', 'lenticolare', 'lenticolari', 'ha il disco come le spirali, ma non i bracci', null]
  ];

  function whatText(all, main, name) {
    const p = []; const other = [];
    for (const [fam, one, many, d1, dn] of FAMILIES) {
      const m = all.filter((g) => g.fam === fam);
      if (!m.length) continue;
      const big = m.filter((g) => main.includes(g));
      const n = m.length <= 3 ? list(m.map(name)) : `${m.length}${big.length ? `, tra cui ${list(big.map(name))}` : ''}`;
      let s = m.length === 1 ? `${name(m[0])} è una galassia ${fam === 'S' ? 'a ' : ''}<b>${one}</b>: ${d1}.`
        : dn ? `Le <b>${many}</b> (${n}) sono ${dn}.`
          : fam === 'I' ? `Le <b>${many}</b> (${n}) non hanno una forma definita: spesso sono piccole e ricche di gas.` : `Le <b>${many}</b> (${n}) hanno il disco ma non i bracci.`;
      if (fam === 'S') {
        if (m.some((g) => /^S(AB|A|B)?[a-d]/.test(g.t))) s += ' La lettera del tipo dice quanto sono aperti i bracci: da <b>a</b>, stretti, a <b>d</b>, molto aperti.';
        const bar = m.some((g) => /^SB/.test(g.t)); const weak = m.some((g) => /^SAB/.test(g.t));
        if (bar) s += ` La <b>B</b> indica una barra di stelle al centro${weak ? '; <b>AB</b>, una barra debole' : ''}.`;
        else if (weak) s += ' La sigla <b>AB</b> indica una barra debole di stelle al centro.';
        p.push(s);
      } else other.push(s);
    }
    const multi = all.filter((g) => g.fam === 'multipla'); const none = all.filter((g) => !g.fam);
    if (multi.length) other.push(multi.length <= 3 ? `${list(multi.map((g) => `${name(g)} (${kindName(g)})`))} ${multi.length === 1 ? 'è formata' : 'sono formate'} da più galassie vicine in cielo.` : `${multi.length} voci sono coppie o gruppi di galassie vicine in cielo.`);
    if (none.length) other.push(`Di ${none.length <= 3 ? list(none.map(name)) : none.length} il catalogo non indica il tipo.`);
    if (other.length) p.push(other.join(' '));
    return p;
  }

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function cardText(g) {
    const kind = g.fam === 'S' ? `Spirale${/^SB/.test(g.t) ? ' barrata' : /^SAB/.test(g.t) ? ' con una barra debole' : ''} (${g.t})`
      : g.fam === 'E' ? `Ellittica${g.t === 'E' ? '' : ` (${g.t})`}` : g.fam === 'multipla' ? cap(kindName(g)) : g.fam ? `${cap(kindName(g))} (${g.t})` : 'Il catalogo non ne indica il tipo';
    let a = `${kind}${g.arms ? `, con ${g.arms}` : g.shape ? `: ${g.shape}` : ''}.`;
    if (Number.isFinite(g.inc) && g.inc !== null) a += ` La vediamo ${g.inc < 30 ? 'quasi di faccia' : g.inc > 75 ? 'quasi di taglio' : 'di sbieco'}: inclinazione di circa ${num(g.inc)}°.`;
    let b;
    if (!g.ly) b = 'Con i dati interni la distanza non si può stimare.';
    else {
      const unit = g.lo && (g.lo < 1e6 || g.hi >= 1e9);
      b = g.lo ? `Distanza tra ${unit ? lyText(g.lo) : num(g.lo / 1e6, g.lo < 1e7 ? 1 : 0)} e ${lyText(g.hi)}: la stima è molto incerta.`
        : `Distanza di circa ${lyText(g.ly)}${g.how === 'ammasso' ? `, la media dell'ammasso ${g.cl}` : g.method ? ` (${g.method})` : ''}.`;
      if (g.diam) b += ` Diametro di circa ${lyText(g.diam)}.`;
    }
    return [a, b];
  }

  // Frasi generali che il modello ripete per ogni galassia: nel PDF si scrivono una volta sola.
  const GENERAL = [
    /Su una foto elaborata i colori dipendono anche dall'elaborazione: i valori sono indicativi\./,
    /Il filtro antinquinamento taglia parte dello spettro: i rapporti tra i colori sono solo indicativi\./,
    /La misura dipende da come è stata elaborata la foto \([^)]*\): è un'indicazione, non una scomposizione fisica del profilo di luce\./,
    /Arp raccolse 338 galassie e sistemi [^.]*\./
  ];

  /**
   * Sezioni proprie di ogni principale per il PDF. Le frasi generali vanno in fondo al
   * gruppo; le sezioni uguali per più galassie si scrivono una volta, dicendo per quali.
   */
  function ownSections(main, reports) {
    const common = [];
    const rows = main.map((g) => (reports[g.i] || []).filter((s) => !['cosa', 'distanza', 'campo'].includes(s.key)).map((s) => {
      let text = s.text;
      for (const re of GENERAL) {
        const m = re.exec(text);
        if (m) { if (!common.includes(m[0])) common.push(m[0]); text = text.replace(m[0], '').replace(/ {2,}/g, ' ').trim(); }
      }
      return { title: s.title, text };
    }).filter((s) => s.text));
    const shared = [];
    rows.flat().forEach((s) => {
      if (shared.some((x) => x.text === s.text)) return;
      const who = main.filter((g, k) => rows[k].some((x) => x.text === s.text));
      if (who.length > 1) shared.push({ ...s, who });
    });
    return { common, shared, rows: rows.map((l) => l.filter((s) => !shared.some((x) => x.text === s.text))) };
  }

  function methodText(all, name) {
    const hub = all.filter((g) => g.how === 'hubble'); const mes = all.filter((g) => g.how === 'misurata');
    const out = [];
    if (hub.length) {
      out.push(`${mes.length || all.some((g) => g.how === 'ammasso') ? 'Per le altre galassie la' : 'La'} distanza viene dalla velocità di allontanamento (legge di Hubble, H₀ = 70 km/s/Mpc), con un'incertezza di circa il 20%${hub.some((g) => g.lo) ? '; per le galassie vicine è molto maggiore, perché i moti locali pesano di più' : ''}.`);
    }
    if (mes.length) out.unshift(`${mes.length <= 4 ? `La distanza di ${list(mes.map(name))} è` : `La distanza di ${mes.length} galassie è`} misurata con metodi più precisi della sola velocità.`);
    if (all.some((g) => g.how === 'ammasso')) out.unshift('Per le galassie di un ammasso si usa la distanza media dell\'ammasso: ognuna può essere alcuni milioni di anni luce più vicina o più lontana.');
    return out.join(' ');
  }
  const tiltText = (all) => (all.some((g) => g.inc !== null) ? 'L\'inclinazione viene dal rapporto tra gli assi (formula di Hubble del 1926).' : '');

  /* ------------------------------------------------------------------ */
  /* Grafico del confronto e tabella                                     */
  /* ------------------------------------------------------------------ */

  const FAM = { S: ['Spirale', '#6bb6ff', '#2a6fc9'], E: ['Ellittica', '#ffc561', '#b87a00'], S0: ['Lenticolare', '#ff7eb0', '#c43a74'], I: ['Irregolare', '#7fe0b0', '#1c8a58'], '': ['Tipo non indicato', '#b9c4da', '#6b7488'] };
  const famOf = (g) => (FAM[g.fam] ? g.fam : '');
  const BOX = { w: 580, h: 226, x0: 46, x1: 562, y0: 14, y1: 182 };
  const sureText = (g) => (g.how === 'misurata' ? 'misurata' : g.how === 'ammasso' ? "media dell'ammasso" : g.lo ? 'molto incerta' : '');

  function niceTicks(lo, hi, n) {
    const raw = (hi - lo) / n; const p = 10 ** Math.floor(Math.log10(raw)); const step = [1, 2, 3, 5, 10].map((k) => k * p).find((k) => k >= raw);
    const out = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    return out;
  }

  /** Le viste del grafico: ognuna con i punti { g, x, y, r }, gli assi e che cosa misura. */
  function viewsOf(points) {
    const { x0, x1, y0, y1 } = BOX; const top = Math.max(...points.map((g) => g.a || 0.1));
    const R = (g) => 3.4 + 4.2 * Math.sqrt((g.a || 0.1) / top);
    // Su una riga i punti vicini si impilano; colonna piena (ammassi: stessa distanza): si prosegue di fianco.
    const pile = (list2, X) => {
      const used = [];
      for (const g of [...list2].sort((a, b) => b.a - a.a)) {
        const r = R(g); let x = 0; let y = 0; const base = y1 - r - 3;
        const busy = () => used.some((u) => Math.hypot(u.x - x, u.y - y) < u.r + r + 1.6);
        for (let k = 0; k < 60; k++) {
          x = X(g) + Math.ceil(k / 2) * (k % 2 ? 9 : -9); y = base;
          while (y > y0 + r && busy()) y -= 1;
          if (y > y0 + r) break;
        }
        used.push({ g, x, y, r });
      }
      return used;
    };
    const out = [];
    const far = points.filter((g) => g.ly);
    if (far.length > 1) {
      let lo = Math.min(...far.map((g) => g.ly)) / 1.3; let hi = Math.max(...far.map((g) => g.ly)) * 1.3;
      if (hi / lo < 5) { const k = Math.sqrt(5 / (hi / lo)); lo /= k; hi *= k; }
      const X = (v) => x0 + (Math.log(v / lo) / Math.log(hi / lo)) * (x1 - x0); const ticks = []; let last = -99;
      for (let e = Math.floor(Math.log10(lo)); e <= Math.log10(hi); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= lo && v <= hi && X(v) - last > 62) { last = X(v); ticks.push([last, short(v)]); } }
      out.push({ key: 'd', title: 'Distanza', unit: 'anni luce da noi', ticks, dots: pile(far, (g) => X(g.ly)) });
    }
    const fast = points.filter((g) => g.v !== null);
    if (fast.length > 1) {
      const vs = fast.map((g) => g.v); const lo = Math.min(0, ...vs) * 1.15; const hi = Math.max(100, ...vs) * 1.08;
      const X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0); const kms = (v) => cell(v);
      out.push({ key: 'v', title: 'Velocità', unit: `velocità di allontanamento da noi (km/s)${lo < 0 ? '; negativa: si avvicina' : ''}`, ticks: niceTicks(lo, hi, 5).map((v) => [X(v), kms(v)]), dots: pile(fast, (g) => X(g.v)) });
      const ref = points[0]; const sep = (g) => Math.hypot((g.ra - ref.ra) * Math.cos((g.de + ref.de) / 2 * Math.PI / 180), g.de - ref.de) * 60;
      const far2 = Math.max(...fast.map(sep)); const deg = far2 > 90; const k = deg ? 60 : 1; const w = far2 / k || 1;
      const SX = (v) => x0 + 22 + (v / (w * 1.08)) * (x1 - x0 - 22); const SY = (v) => y1 - 10 - ((v - lo) / (hi - lo)) * (y1 - y0 - 12);
      out.push({ key: 'p', title: 'Posizione + velocità', unit: `distanza in cielo da ${ref.n} (${deg ? 'gradi' : "primi d'arco"})`, ticks: niceTicks(0, w * 1.08, 5).map((v) => [SX(v), `${num(v, v % 1 ? 1 : 0)}${deg ? '°' : '′'}`]),
        rows: niceTicks(lo, hi, 4).map((v) => [SY(v), kms(v)]), dots: fast.map((g) => ({ g, x: SX(sep(g) / k), y: SY(g.v), r: R(g) })) });
    }
    return out;
  }

  /**
   * Posto per i nomi: accanto al punto, se non copre altri punti o altri nomi. Con reach più grande
   * (nel PDF, dove non si può passare sopra ai punti) il nome può stare più lontano, con una linea.
   */
  function placeNames(dots, reach, fs) {
    const taken = dots.map((d) => [d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1]); const out = new Map();
    const hit = (b) => b[0] < 4 || b[2] > BOX.w - 2 || b[1] < 1 || b[3] > BOX.y1 - 1 || taken.some((q) => b[0] < q[2] && q[0] < b[2] && b[1] < q[3] && q[1] < b[3]);
    // Prima i punti isolati, che hanno un posto solo attorno; nei mucchi si usa quello che resta.
    const room = new Map(dots.map((d) => [d, Math.min(999, ...dots.filter((q) => q !== d).map((q) => Math.hypot(q.x - d.x, q.y - d.y) - q.r))]));
    for (const d of [...dots].sort((a, b) => room.get(b) - room.get(a))) {
      const w = d.g.n.length * fs * 0.64; let done = null;
      for (let far = d.r + 4; !done && far <= Math.max(d.r + 4, reach); far += 7) {
        const turns = far > d.r + 4 ? [90, 60, 120, 40, 140, 20, 160, 0, 180] : [90, 0, 180, 45, 135, -45, -135];
        for (const t of turns) {
          const c = Math.cos(t * Math.PI / 180); const q = -Math.sin(t * Math.PI / 180); const px = d.x + c * far; const py = d.y + q * far;
          const at = Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end'; const left = at === 'middle' ? px - w / 2 : at === 'start' ? px : px - w;
          const base = Math.abs(c) < 0.3 ? (q < 0 ? py : py + fs * 0.8) : py + fs * 0.35; const b = [left - 1, base - fs * 0.95, left + w + 1, base + fs * 0.3];
          if (!hit(b)) { done = { x: px - d.x, y: base - d.y, at, line: far > d.r + 12 ? [c * (d.r + 1), q * (d.r + 1), c * (far - 2), q * (far - 2)] : null }; taken.push(b); break; }
        }
      }
      if (done) out.set(d.g, done);
    }
    return out;
  }

  const f1 = (v) => v.toFixed(1);
  function axes(v, ink) {
    const { w, h, x0, x1, y1 } = BOX;
    return (v.rows || []).map(([y, t]) => `<path d="M${x0} ${f1(y)}H${x1}" stroke="${ink.grid}"/><text x="${x0 - 4}" y="${f1(y + 3.5)}" text-anchor="end" font-size="10" fill="${ink.text}">${t}</text>`).join('') +
      (v.rows ? `<text x="2" y="9" font-size="10" fill="${ink.text}">km/s</text>` : '') + `<path d="M${x0} ${y1}H${x1}" stroke="${ink.line}"/>` +
      v.ticks.map(([x, t]) => `<path d="M${f1(x)} ${y1}v4" stroke="${ink.line}"/><text x="${f1(x)}" y="${y1 + 15}" text-anchor="middle" font-size="10.5" fill="${ink.text}">${t}</text>`).join('') +
      `<text x="${(x0 + x1) / 2}" y="${h - 9}" text-anchor="middle" font-size="10.5" fill="${ink.text}">${esc(v.unit)}</text>`;
  }

  /**
   * Il confronto tra le galassie: grafico con le sue viste, tabella e distanze non note.
   * @param {Object} [one] quando la tabella è l'unica del gruppo: { main, rest }. Ha anche il diametro, e
   *   una riga apre la scheda completa (qui sotto per le piccole; per le principali, la loro scheda più in basso)
   */
  function compareBox(all, print, one) {
    // Una coppia o un gruppo già presente galassia per galassia non è un punto in più.
    const inside = (m, g) => g !== m && g.fam !== 'multipla' && Math.hypot((g.ra - m.ra) * Math.cos(m.de * Math.PI / 180), g.de - m.de) * 120 <= m.a;
    const own = all.filter((g) => g.fam !== 'multipla' || all.filter((x) => inside(g, x)).length < 2).sort((a, b) => b.a - a.a);
    const known = own.filter((g) => g.ly || g.v !== null); const points = known.slice(0, RULES.points); const views = viewsOf(points.length ? points : own);
    const lost = own.filter((g) => !g.ly); const blind = lost.length && lost.every((g) => g.v === null);
    const lostText = lost.length ? `<p class="gr-sub">Distanza${blind ? ' e velocità' : ''} non not${blind ? 'e' : 'a'}: ${lost.length <= 6 ? lost.map((g) => esc(g.n)).join(', ') : `${lost.length} galassie`}.</p>` : '';
    if (!views.length) return lostText;
    const ink = print ? { grid: '#e4e8f0', line: '#8a93a6', text: '#5a6377', name: '#1a1f2b', edge: '#ffffff' } : { grid: '#1c2438', line: '#3a4660', text: '#9aa4b8', name: '#e8ecf6', edge: '#0d1220' };
    const color = (g) => FAM[famOf(g)][print ? 2 : 1];
    const fams = Object.keys(FAM).filter((k) => points.some((g) => famOf(g) === k)); const defs = `<defs>${fams.map((k) => `<radialGradient id="cf-${k || 'n'}"><stop offset="0" stop-color="${FAM[k][print ? 2 : 1]}" stop-opacity="${print ? 0.28 : 0.5}"/><stop offset="1" stop-color="${FAM[k][print ? 2 : 1]}" stop-opacity="0"/></radialGradient>`).join('')}</defs>`;
    const mark = (g, r) => `<circle class="cf-glow" r="${f1(r * 3.1)}" fill="url(#cf-${famOf(g) || 'n'})"/><circle class="cf-dot" r="${f1(r)}" fill="${color(g)}" stroke="${ink.edge}"/><circle r="${f1(r * 0.38)}" fill="#ffffff" fill-opacity=".75" class="cf-glow"/>`;
    const legend = fams.map((k) => `<span><svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${FAM[k][print ? 2 : 1]}"/></svg>${FAM[k][0]}</span>`).join('');
    const more = known.length > points.length ? `<p class="gr-sub">Nel grafico ci sono le ${points.length} più grandi in cielo${print ? '' : '; nella tabella tutte'}.</p>` : '';
    const dist = (g) => (g.ly ? `${short(g.ly)}${sureText(g) ? `<small>${sureText(g)}</small>` : ''}` : '–');
    const near1 = (a, b) => (a.ly || Infinity) - (b.ly || Infinity) || (a.v || 0) - (b.v || 0);
    const rows = (one ? own.concat(one.rest.filter((g) => !own.includes(g))) : print ? points : own).slice().sort(near1);
    const line = (g) => `<span>${esc(g.n)}</span><span>${esc(cap(kindName(g)))}</span><span class="num">${g.v === null ? '–' : cell(g.v)}</span><span class="num">${dist(g)}</span>${one ? `<span class="num">${g.diam ? cell(round2(g.diam)) : '–'}</span>` : ''}`;
    const k = `gr-row ${one ? 'gr-kg' : 'gr-k4'}`; const head = (t, u) => `<span class="num">${t}<small>${u}</small></span>`;
    const row = (g) => (print ? `<div class="${k}">${line(g)}</div>`
      : !one ? `<button type="button" class="${k}" data-gr="${g.i}" data-gr-show="${g.i}" title="Mostra nella foto">${line(g)}</button>`
        : one.main.includes(g) ? `<button type="button" class="${k}" data-gr="${g.i}" data-gr-card="${g.i}">${line(g)}</button>`
          : `<button type="button" class="${k}" data-gr="${g.i}" data-gr-open="${g.i}" aria-expanded="false">${line(g)}</button><div class="gr-slot" data-slot="${g.i}" hidden></div>`);
    const grid = `<div class="gr-table"><div class="${k} gr-cols"><span>Nome</span><span>Tipo</span>${head('Velocità', 'km/s')}${head('Distanza', 'anni luce')}${one ? head('Diametro', 'anni luce') : ''}</div>${rows.map(row).join('')}</div>${one && !print ? '<p class="gr-sub">Un clic su una riga apre la scheda completa.</p>' : ''}`;
    if (print) {
      const pics = views.filter((v) => v.key !== 'v' || views.length === 1).map((v) => {
        const at = placeNames(v.dots, 130, 10); const y0 = v.rows ? 0 : Math.max(0, Math.min(...v.dots.map((d) => d.y + Math.min(-d.r, at.get(d.g) ? at.get(d.g).y - 10 : 0))) - 10);
        return `<div><b>${v.title}</b><svg viewBox="0 ${f1(y0)} ${BOX.w} ${f1(BOX.h - y0)}">${defs}${axes(v, ink)}${v.dots.map(({ g, x, y, r }) => { const n = at.get(g); return `<g transform="translate(${f1(x)} ${f1(y)})">${n && n.line ? `<path d="M${n.line.slice(0, 2).map(f1).join(' ')}L${n.line.slice(2).map(f1).join(' ')}" stroke="${ink.line}" stroke-width=".7"/>` : ''}${mark(g, r)}${n ? `<text x="${f1(n.x)}" y="${f1(n.y)}" text-anchor="${n.at}" font-size="10" fill="${ink.name}">${esc(g.n)}</text>` : ''}</g>`; }).join('')}</svg></div>`;
      }).join('');
      return `<div class="cf cf-print"><div class="cf-two">${pics}</div><p class="cf-bar">${legend}<span>Punto più grande: più grande in cielo.</span></p>${more}${grid}${lostText}</div>`;
    }
    // Un solo disegno: cambiando vista i punti si spostano. Posizioni e nomi di ogni vista stanno negli attributi.
    const put = new Map(points.map((g) => [g, []]));
    views.forEach((v, k) => { const at = placeNames(v.dots, 0, 11); for (const { g, x, y, r } of v.dots) { const n = at.get(g); put.get(g)[k] = { r, p: `${f1(x)} ${f1(y)}`, n: n ? `${f1(n.x)} ${f1(n.y)} ${n.at}` : '' }; } });
    const dots = points.filter((g) => put.get(g).some(Boolean)).map((g) => {
      const l = put.get(g); const a = l[0]; const any = l.find(Boolean); const t = a && a.n ? a.n.split(' ') : ['0', '0', 'middle'];
      return `<g class="cf-p${a ? '' : ' cf-off'}" data-gr="${g.i}" tabindex="0" role="button" aria-label="${tipText(g).replace(/<[^>]*>/g, '')}" transform="translate(${(a || any).p})" ${l.map((q, k) => (q ? `data-p${k}="${q.p}" data-n${k}="${q.n}"` : '')).join(' ')}>` +
        `${mark(g, any.r)}<circle r="${f1(Math.max(6, any.r))}" fill="transparent"/><text x="${t[0]}" y="${t[1]}" text-anchor="${t[2]}" font-size="11" fill="${ink.name}"${a && a.n ? '' : ' visibility="hidden"'}>${esc(g.n)}</text></g>`;
    }).join('');
    const tabs = [...views.map((v) => v.title), 'Tabella'].map((t, k) => `<button type="button" data-cf="${k}" aria-pressed="${k === 0}">${t}</button>`).join('');
    return `<div class="cf"><div class="cf-tabs">${tabs}</div><div class="cf-box"><div class="cf-plot"><svg viewBox="0 0 ${BOX.w} ${BOX.h}" role="group" aria-label="Galassie a confronto">${defs}${views.map((v, k) => `<g class="cf-ax" data-ax="${k}"${k ? ' display="none"' : ''}>${axes(v, ink)}</g>`).join('')}${dots}</svg>` +
      `<div class="cf-bar">${legend}<span class="cf-tip" data-tip="1">${tipText(null)}</span></div></div><div class="cf-table" hidden>${grid}</div></div>${more}${lostText}</div>`;
  }

  const tipText = (g) => (g ? [`<b>${esc(g.n)}</b>`, esc(cap(kindName(g))), g.v === null ? '' : `${cell(g.v)} km/s`, g.ly ? `circa ${lyText(g.ly)}${sureText(g) ? ` (${sureText(g)})` : ''}` : 'distanza non nota'].filter(Boolean).join(' · ')
    : 'Passa su un punto per nome e dati; un clic lo mostra nella foto.');

  /**
   * Sezione "Distanza" con più stime a confronto (models/starform.js): valore usato, testo, grafico o tabella, metodo.
   * @param {Object} d { big, small, est: [{ who, pc, err, on, used, old }], how }
   * @param {string} body testo della sezione, già in HTML
   */
  function distance(d, body, print) {
    const top = `<p class="cf-big">${esc(d.big)} <small>${esc(d.small)}</small></p>${body}`;
    const why = !d.how ? '' : print ? `<p class="small">${esc(d.how)}</p>` : `<details class="cf-how"><summary>Come lo sappiamo</summary><p>${esc(d.how)}</p></details>`;
    if (d.est.length < 2) return top + why;
    const ten = (v) => cell(Math.round(v / 10) * 10); const pc = (e) => `${num(e.pc, e.pc % 1 ? 1 : 0)}${e.err ? ` ± ${num(e.err, e.err % 1 ? 1 : 0)}` : ''}`; const ly = (v) => v * LY_PER_PC;
    const W = 580; const [x0, x1] = [16, 564]; const step = 40; const y1 = 14 + d.est.length * step; const H = y1 + 40;
    let lo = Math.min(...d.est.map((e) => ly(e.pc - e.err))); let hi = Math.max(...d.est.map((e) => ly(e.pc + e.err))); const pad = Math.max((hi - lo) * 0.12, hi * 0.03); lo -= pad; hi += pad;
    const X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
    const ink = print ? { grid: '#e4e8f0', line: '#8a93a6', text: '#5a6377', name: '#1a1f2b', edge: '#ffffff' } : { grid: '#1c2438', line: '#3a4660', text: '#9aa4b8', name: '#e8ecf6', edge: '#0d1220' };
    const tint = (e) => (e.used ? (print ? ['#b87a00', 'u'] : ['#ffd166', 'u']) : e.old ? (print ? ['#6b7488', 'o'] : ['#8b95ab', 'o']) : (print ? ['#2a6fc9', 'm'] : ['#6bb6ff', 'm']));
    const defs = [...new Map(d.est.map((e) => [tint(e)[1], tint(e)[0]]))].map(([k, c]) => `<radialGradient id="cd-${k}"><stop offset="0" stop-color="${c}" stop-opacity="${print ? 0.28 : 0.5}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
    const ticks = niceTicks(lo, hi, 5).filter((v) => X(v) > x0 + 12 && X(v) < x1 - 12);
    const rows = d.est.map((e, i) => {
      const [c, id] = tint(e); const x = X(ly(e.pc)); const r = e.used ? 6.5 : 5; const say = `${e.who} · circa ${ten(ly(e.pc))} anni luce (${pc(e)} parsec) · ${e.on}`;
      return `<g class="cf-d" transform="translate(0 ${14 + i * step})"${print ? '' : ` tabindex="0" role="img" aria-label="${esc(say)}" data-say="${esc(say)}"`}><rect x="0" y="0" width="${W}" height="${step}" fill="transparent"/><text x="${x0}" y="10" font-size="11.5" fill="${e.used ? c : ink.name}">${esc(e.who)}${e.used ? ' (usata qui)' : ''}</text>` +
        (e.err ? `<rect x="${f1(X(ly(e.pc - e.err)))}" y="21" width="${f1(X(ly(e.pc + e.err)) - X(ly(e.pc - e.err)))}" height="8" rx="4" fill="${c}" fill-opacity=".3"/>` : '') +
        `<circle cx="${f1(x)}" cy="25" r="${r * 2.8}" fill="url(#cd-${id})"/><circle cx="${f1(x)}" cy="25" r="${r}" fill="${c}" stroke="${ink.edge}"/><circle cx="${f1(x)}" cy="25" r="${f1(r * 0.38)}" fill="#ffffff" fill-opacity=".8"/></g>`;
    }).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Stime della distanza a confronto"><defs>${defs}</defs><g class="cf-ax" data-ax="0">${ticks.map((v) => `<path d="M${f1(X(v))} 12V${y1}" stroke="${ink.grid}"/><text x="${f1(X(v))}" y="${y1 + 15}" text-anchor="middle" font-size="10.5" fill="${ink.text}">${cell(v)}</text>`).join('')}<path d="M${x0} ${y1}H${x1}" stroke="${ink.line}"/><text x="${W / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="${ink.text}">anni luce da noi</text></g>${rows}</svg>`;
    const line = (e) => `<div class="gr-row gr-kd"><span>${esc(e.who)}${e.used ? ' (usata qui)' : ''}<small>${esc(e.on)}</small></span><span class="num">${pc(e)}</span><span class="num">${ten(ly(e.pc))}</span></div>`;
    const grid = `<div class="gr-table"><div class="gr-row gr-kd gr-cols"><span>Stima</span><span class="num">Parsec</span><span class="num">Anni luce</span></div>${d.est.map(line).join('')}</div>`;
    if (print) return `${top}<div class="cf cf-print"><div class="cf-two"><div>${svg}</div></div>${grid}</div>${why}`;
    return `${top}<div class="cf"><div class="cf-tabs"><button type="button" data-cf="0" aria-pressed="true">Grafico</button><button type="button" data-cf="1" aria-pressed="false">Tabella</button></div><div class="cf-box"><div class="cf-plot">${svg}<div class="cf-bar"><span class="cf-tip">${DIST_TIP}</span></div></div><div class="cf-table" hidden>${grid}</div></div></div>${why}`;
  }
  const DIST_TIP = 'Passa su una stima per i dati. La barra è l\'incertezza, dove è pubblicata.';

  /** Cambia vista: i punti vanno al loro nuovo posto; quelli senza dato in quella vista spariscono. */
  function setView(box, k) {
    const views = box.querySelectorAll('.cf-ax'); const isTable = k >= views.length;
    for (const b of box.querySelectorAll('[data-cf]')) b.setAttribute('aria-pressed', String(Number(b.dataset.cf) === k));
    box.querySelector('.cf-plot').hidden = isTable; box.querySelector('.cf-table').hidden = !isTable;
    if (isTable) return;
    for (const a of views) { if (Number(a.dataset.ax) === k) a.removeAttribute('display'); else a.setAttribute('display', 'none'); }
    for (const p of box.querySelectorAll('.cf-p')) {
      const at = p.getAttribute(`data-p${k}`); p.classList.toggle('cf-off', !at);
      if (!at) continue;
      const [x, y] = at.split(' '); p.style.transform = `translate(${x}px, ${y}px)`;
      const t = p.querySelector('text'); const n = (p.getAttribute(`data-n${k}`) || '').split(' ');
      if (n.length < 3) t.setAttribute('visibility', 'hidden');
      else { t.removeAttribute('visibility'); t.setAttribute('x', n[0]); t.setAttribute('y', n[1]); t.setAttribute('text-anchor', n[2]); }
    }
  }

  /** Gruppi della tabella: prima gli ammassi pubblicati, poi per distanza. */
  function bins(rest, groups) {
    const by = (a, b) => (a.ly || Infinity) - (b.ly || Infinity) || b.a - a.a;
    if (rest.length < RULES.binsFrom) return [{ title: '', rows: [...rest].sort(by) }];
    const out = []; const used = new Set();
    for (const { cl, members } of groups) {
      const rows = members.filter((g) => rest.includes(g)).sort(by);
      if (!rows.length) continue;
      rows.forEach((g) => used.add(g));
      out.push({ title: `Nell'ammasso ${cl}`, rows });
    }
    const known = rest.filter((g) => !used.has(g) && g.ly).sort(by);
    // Due tagli, dove il salto è grande e i gruppi vengono equilibrati (almeno tre per parte).
    const cuts = [];
    if (known.length >= 9) {
      const jumps = known.slice(1).map((g, k) => ({ at: k + 1, j: Math.log(g.ly / known[k].ly) * Math.sqrt(Math.min(k + 1, known.length - k - 1)) })).sort((a, b) => b.j - a.j);
      for (const { at } of jumps) if (cuts.length < 2 && [0, known.length, ...cuts].every((c) => Math.abs(c - at) >= 3)) cuts.push(at);
    }
    const edges = [0, ...cuts.sort((a, b) => a - b), known.length];
    const down = (v) => { const p = v >= 1e9 ? 1e8 : v >= 2e7 ? 1e7 : 1e6; return Math.max(p, Math.floor(v / p) * p); };
    const up = (v) => { const p = v >= 1e9 ? 1e8 : v >= 2e7 ? 1e7 : 1e6; return (v >= 1e9 ? Math.round(v / p) : Math.ceil(v / p - 1e-6)) * p; };
    for (let k = 0; k + 1 < edges.length; k++) {
      const rows = known.slice(edges[k], edges[k + 1]);
      if (!rows.length) continue;
      const a = down(rows[0].ly); const b = up(rows[rows.length - 1].ly);
      const same = a < 1e9 === b < 1e9;
      out.push({ title: rows.length === 1 ? `A circa ${lyText(rows[0].ly)}` : `Da ${same ? num(a / (a >= 1e9 ? 1e9 : 1e6), 1) : amount(a)} a ${lyText(b)}`, rows });
    }
    const none = rest.filter((g) => !used.has(g) && !g.ly);
    if (none.length) out.push({ title: 'Distanza non nota', rows: none });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Il gruppo                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * @param {Array} items descrizioni di describe(), almeno due
   * @param {{print?: boolean, reports?: Object, intros?: Object}} [o]
   *   print: per il PDF, senza pulsanti; reports: le sezioni del modello per indice;
   *   intros: presentazioni già pronte (HTML) per indice
   */
  function galaxies(items, { print = false, reports = {}, intros = {} } = {}) {
    const { main, rest, dots, none, edge, dense } = split(items); const apart = dots.length + none.length + edge.length + dense.length;
    // I testi generali parlano di quello che c'è nella foto; se non si vede niente, di tutte.
    const lit = [...rest, ...dots]; const small = main.length + lit.length ? lit : [...none, ...edge, ...dense];
    const all = [...main, ...small];
    const name = (g) => (print ? esc(g.n) : `<button type="button" class="ref" data-gr-show="${g.i}" title="Mostra nella foto">${esc(g.n)}</button>`);
    const plain = (g) => esc(g.n);
    const groups2 = clustersOf(all); const cmp = { p: groups2.map((x) => clusterText(x, main, name)), groups: groups2 };
    // Poche galassie e nessun puntino: basta la tabella del confronto. Altrimenti quelle in fondo dividono per distanza e per come si vedono.
    const single = !dots.length && rest.length < RULES.binsFrom; const chart = compareBox(all, print, single ? { main, rest } : null);
    const merged = single && chart.includes('gr-table');
    const own = print ? ownSections(main, reports) : null;
    const para = (t) => `<p class="gr-txt">${t}</p>`;
    const pl = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`); const shapes = main.length + rest.length;
    const count = apart ? `${items.length} scelte: ${list([shapes && pl(shapes, 'si riconosce', 'si riconoscono'), dots.length && pl(dots.length, 'sembra una stella', 'sembrano stelle'), none.length && pl(none.length, 'non si vede', 'non si vedono'), edge.length && pl(edge.length, 'è sul bordo', 'sono sul bordo'), dense.length && pl(dense.length, 'non è verificabile', 'non sono verificabili')].filter(Boolean))}` : !rest.length ? `${all.length} galassie scelte` : !main.length ? `${all.length} scelte, tutte piccole in questa foto` : `${all.length} scelte: ${main.length === 1 ? '1 principale' : `${main.length} principali`} e ${rest.length === 1 ? "1 più piccola" : `${rest.length} più piccole`}`;
    let h = `<h2 class="gr-h">Galassie</h2><p class="gr-sub">${count}</p>`;
    h += `<h3>Che cosa sono</h3>${whatText(all, main, plain).map(para).join('')}`;
    const how1 = methodText(items, plain);
    if (chart || cmp.p.length) h += `<h3>A confronto</h3>${cmp.p.map(para).join('')}${chart}`;
    if (chart && how1 && !print) h += `<details class="cf-how"><summary>Come lo sappiamo</summary>${para(how1)}</details>`;
    if (main.length) {
      h += `<h3>${apart ? `Si riconoscono (${shapes})` : rest.length ? 'Le principali' : 'Una per una'}</h3>`;
      h += main.map((g, k) => {
        const lines = cardText(g).concat(print || !g.facts.length ? [] : [g.facts.join(' ')]);
        return `<div class="gr-card" data-card-of="${g.i}"><div class="gr-head"><b>${esc(g.n)}${g.alt ? ` <span>${esc(g.alt)}</span>` : ''}</b>` +
          (print ? '' : `<button type="button" class="ref" data-gr-show="${g.i}">mostra nella foto</button>`) + '</div>' +
          (print ? intros[g.i] || '' : '') + lines.map((t) => `<p>${esc(t)}</p>`).join('') +
          (print ? own.rows[k].map((s) => `<p><b>${esc(s.title)}.</b> ${esc(s.text)}</p>`).join('')
            : `<button type="button" class="gr-more" data-gr-open="${g.i}" aria-expanded="false">Scheda completa</button><div class="gr-slot" data-slot="${g.i}" hidden></div>`) + '</div>';
      }).join('');
      if (own) h += own.shared.map((x) => para(`<b>${esc(x.title)} (${list(x.who.map(plain))}).</b> ${esc(x.text)}`)).join('');
    }
    const open = print ? '' : ' Un clic su una riga apre la scheda completa.';
    {
      const cols = [['Nome', (g) => esc(g.n)], ['Tipo', (g) => esc(kindName(g))], ['Distanza', (g) => short(g.ly), 1], ['Diametro', (g) => (g.diam ? cell(round2(g.diam)) : '–'), 1]];
      const tables = (groups, first) => groups.map((b, k) => (!b.title ? table(cols, b.rows, print)
        : print ? `<h4>${esc(b.title)} (${b.rows.length})</h4>${table(cols, b.rows, print)}`
          : `<details class="gr-bin"${k || !first ? '' : ' open'}><summary><b>${esc(b.title)}</b><span>${b.rows.length}</span></summary>${table(cols, b.rows, print)}</details>`)).join('');
      if (rest.length && merged) {
        if (!print) h += `<p class="gr-txt"><button type="button" class="ref" data-cf-open>${main.length ? (rest.length === 1 ? "Un'altra galassia" : `Altre ${rest.length} galassie`) : `${rest.length} galassie`}: apri la tabella</button></p>`;
      } else if (rest.length) {
        const groups = bins(rest, cmp.groups);
        h += `<h3>${main.length ? (rest.length === 1 ? "L'altra" : `Le altre ${rest.length}`) : apart ? `Si riconoscono (${rest.length})` : 'Una per una'}${groups.length > 1 ? ', per distanza' : ''}</h3>`;
        h += `${tables(groups, true)}<p class="gr-sub">Distanza e diametro sono in anni luce.${open}</p>`;
      }
      // Sezione chiusa; nel PDF aperta.
      const fold = (title, n, body) => (print ? `<h3>${title}${/\d/.test(title) ? '' : ` (${n})`}</h3>${body}` : `<details class="gr-bin gr-fold"><summary><b>${title}</b><span>${n}</span></summary>${body}</details>`);
      const byLy = (l) => [...l].sort((a, b) => (a.ly || Infinity) - (b.ly || Infinity) || b.a - a.a);
      if (dots.length) {
        const n = dots.length; const one = n === 1; const groups = bins(dots, cmp.groups);
        h += `<h3>${one ? 'Sembra una stella, ma probabilmente è una galassia' : `Sembrano stelle, ma probabilmente sono galassie (${n})`}</h3>`;
        h += para(one ? 'In questo punto la foto registra luce, ma la galassia occupa pochi pixel: a occhio si confonde con una stella. La posizione viene dal catalogo.'
          : 'In questi punti la foto registra luce, ma le galassie sono così lontane o piccole che occupano pochi pixel: a occhio si confondono con le stelle. Le posizioni vengono dal catalogo.');
        const pics = byLy(dots.filter((g) => g.crop));
        if (pics.length) {
          h += `<div class="gr-pics">${pics.map((g) => { const body = `<img src="${esc(g.crop)}" alt="Ritaglio ingrandito attorno a ${esc(g.n)}"><b>${esc(g.n)}</b><small>${g.ly ? short(g.ly) : 'distanza non nota'}</small>`; return print ? `<div>${body}</div>` : `<button type="button" data-gr="${g.i}" data-gr-show="${g.i}" title="Mostra nella foto">${body}</button>`; }).join('')}</div>`;
          h += `<p class="gr-sub">Ritagli ingranditi della foto, con la galassia al centro${pics.some((g) => g.ly) ? '; le distanze sono in anni luce' : ''}.${print ? '' : ' Un clic la mostra nella foto.'}</p>`;
        }
        const far = byLy(dots.filter((g) => g.ly)).pop(); const then = far ? earthThen(far.ly) : '';
        if (then) h += para(`La luce di ${name(far)}${one ? '' : ', la più lontana,'} è partita circa ${amount(far.ly)}${far.ly >= 1e6 ? ' di' : ''} anni fa: ${then}.`);
        const c = chanceText(dots); if (c) h += para(c);
        h += fold(one ? 'I suoi dati' : `${n === 2 ? 'Entrambe' : `Tutte e ${n}`}${groups.length > 1 ? ', per distanza' : ''}`, n, `${tables(groups, false)}<p class="gr-sub">Distanza e diametro sono in anni luce.${open}</p>`);
      }
      const flat = (l) => table(cols, byLy(l), print);
      if (none.length) h += fold(none.length === 1 ? 'Nel campo, ma non si vede' : 'Nel campo, ma non si vedono', none.length, `${para(`${none.length === 1 ? 'In questo punto' : 'In questi punti'} la foto non ha più luce del cielo attorno.`)}${flat(none)}`);
      if (edge.length) h += fold(edge.length === 1 ? 'Sul bordo, non verificabile' : 'Sul bordo, non verificabili', edge.length, `${para(edge.length === 1 ? 'È troppo vicina al bordo della foto per dire se si vede.' : 'Sono troppo vicine al bordo della foto per dire se si vedono.')}${flat(edge)}`);
      if (dense.length) h += fold(dense.length === 1 ? 'Tra stelle troppo fitte, non verificabile' : 'Tra stelle troppo fitte, non verificabili', dense.length, `${para('Qui le stelle sono così fitte che non si può dire se si vede anche la galassia.')}${flat(dense)}`);
    }
    const how = [chart && !print ? '' : how1, tiltText(items), ...(own ? own.common.map(esc) : [])].filter(Boolean);
    if (how.length) h += `<h3>Come sono state misurate</h3>${how.map(para).join('')}`;
    const src = [...new Set(items.flatMap((g) => g.src))].filter(Boolean);
    if (src.length) h += `<p class="gr-sub">Fonti: ${src.map((s) => esc(s.replace(/\.$/, ''))).join('; ')}.</p>`;
    return h;
  }

  /* ------------------------------------------------------------------ */
  /* Nebulose e ammassi stellari                                         */
  /* ------------------------------------------------------------------ */

  const sig3 = (x) => Number((x >= 100 ? Math.round(x) : Number(x)).toPrecision(3)); // come nei testi dei modelli
  const plainNum = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const near = (ly) => (ly >= 1e6 ? lyText(ly) : `${num(sig3(ly))} anni luce`);
  const NUMBERS = ['', '', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];
  const allOf = (n, f) => (n === 2 ? (f ? 'Entrambe' : 'Entrambi') : `${f ? 'Tutte' : 'Tutti'} e ${NUMBERS[n] || n}`);
  const angle = (a, b) => Math.hypot((a.ra - b.ra) * Math.cos((a.de + b.de) / 2 * Math.PI / 180), a.de - b.de);
  const sentences = (t) => String(t || '').split(/(?<=[.!?])\s+(?=[A-ZÈÀ]|a\.l\. arcana)/).map((s) => s.trim()).filter(Boolean);
  /** Le frasi presenti in tutti i testi. */
  const commonOf = (texts) => (texts.length < 2 ? [] : sentences(texts[0]).filter((s) => texts.every((t) => sentences(t).includes(s))));

  const HOT = [[1e7, 'tipo O, azzurre'], [3e8, 'tipo B, azzurre'], [1e9, 'tipo A, bianche'], [3e9, 'tipo F, bianco-gialle'], [Infinity, 'come il Sole o più fredde']];
  const ageText = (y) => (y >= 1e9 ? `${num(y / 1e9, 1)} ${num(y / 1e9, 1) === '1' ? 'miliardo' : 'miliardi'} di anni` : `${num(Number((y / 1e6).toPrecision(2)), 1)} ${num(y / 1e6, 1) === '1' ? 'milione' : 'milioni'} di anni`);
  const ageShort = (y) => (!y ? '–' : y >= 1e9 ? `${num(y / 1e9, 1)} mld` : `${num(Number((y / 1e6).toPrecision(2)), 1)} mln`);
  const ageTip = (g) => `${esc(g.n)}: ${g.age ? `circa ${ageText(g.age)}` : 'età non nota'}`;

  /**
   * Nebulosa o ammasso.
   * @param {Object} r risultato del modello
   * @param {Object} o
   * @param {Function} [o.starName] (ra, dec) → nome proprio della stella in quel punto, o ''
   * @param {Function} [o.place] region → { x, y, r } nella foto, per chi non ha riferimenti propri
   * @param {Array} [o.clusters] ammassi aperti della foto: { n, alt, ra, de, radiusDeg, ly }
   */
  function describeOther(r, { i, scale = 1, starName = () => '', place = () => null, clusters = [] }) {
    const g = r.region; const kind = r.kind || 'hii';
    const text = (key) => ((r.report || []).find((s) => s.key === key) || {}).text || '';
    const find = (re, t) => (re.exec(t) || [])[1] || '';
    const ref = (r.refs || [])[0] || place(g);
    const n = /^(ammasso|planetaria)/.test(kind) && g.messier ? g.messier : g.name;
    const o = {
      kind, i, n, alt: g.commonName || (n !== g.name ? g.name : ''), a: g.majorArcmin || g.sizeArcmin || (g.halfArcmin || 0) * 2 || (g.radiusArcsec || 0) / 30,
      ra: g.raDeg, de: g.decDeg, x: ref ? ref.x * scale : null, y: ref ? ref.y * scale : null, r: ref ? ref.r * scale : 0,
      ly: g.published && g.published.pc ? g.published.pc * LY_PER_PC : null, how: (g.published && g.published.how) || '', src: r.sources || []
    };
    if (kind === 'oscura') {
      const how = text('come'); const rim = text('luce'); const cat = text('catalogo');
      const m = /Il bordo rivolto verso (.+?)(?:, di tipo ([^,]+),)? è più luminoso/.exec(rim);
      return { ...o, diam: plainNum(find(/diametro equivalente di circa ([\d.,]+)′/, cat)) || 0, op: Number.isFinite(g.opacity) ? g.opacity : null,
        dark: find(/più scura del (\d+\s?%)/, how), fewer: find(/ci sono il (\d+\s?%) di stelle in meno/, how), tiny: /troppo piccola per contare/.test(how), ir: /luce infrarossa/.test(how),
        star: m ? m[1] : '', sp: (m && m[2]) || '', out: /fuori da questa foto/.test(rim), wide: !!text('contorno'), inside: find(/nube più grande ([^.]+)\./, text('cosa')) };
    }
    if (kind === 'riflessione') {
      const who = text('chi'); const col = text('colori');
      const hd = g.hd ? `HD ${g.hd}` : g.dm || find(/\(2003\) la illumina ([^,.]+)/, who);
      const inside = clusters.find((c) => Math.hypot((c.ra - o.ra) * Math.cos(o.de * Math.PI / 180), c.de - o.de) <= c.radiusDeg * 1.2 && (!o.ly || !c.ly || Math.abs(o.ly - c.ly) <= 0.2 * c.ly));
      return { ...o, hd, star: hd && Number.isFinite(g.starRaDeg) ? starName(g.starRaDeg, g.starDecDeg) : '', sp: find(/una stella di tipo ([^\s(,]+?)\.?(?=[\s(,]|$)/, who) || g.starSp || '',
        blue: find(/il blu supera il rosso del (\d+\s?%)/, col), red: find(/il rosso supera il blu del (\d+\s?%)/, col), even: /rosso e blu sono quasi uguali/.test(col),
        blind: /segna solo la posizione/.test(col) ? col.split(':')[0] : '', edited: /foto elaborata/.test(col), inside: inside ? { n: inside.n, alt: inside.alt, ly: inside.ly } : null };
    }
    if (kind === 'hii') {
      const who = text('motore'); const numbers = text('numeri'); const form = text('forma');
      const m = /La stella (.+?), di tipo ([^,]+?)(?: e a circa [^,]+? K)?, è probabilmente/.exec(who);
      const d = /circa ([\d.,]+)(?: ± ([\d.,]+))? anni luce/.exec(numbers);
      return { ...o, probable: !!g.candidate, nature: g.nature || null, ly: d ? plainNum(d[1]) : null, err: d && d[2] ? plainNum(d[2]) : 0, lyText: d ? `${d[1]}${d[2] ? ` ± ${d[2]}` : ''}` : '',
        how: find(/Come è stata misurata: (.+)\.$/, numbers), diam: find(/diametro apparente circa ([\d.,]+) anni luce/, numbers),
        star: r.mainStar && !/\(dagli studi/.test(who) ? r.mainStar.name : m ? m[1] : '', sp: r.mainStar ? r.mainStar.spType : m ? m[2] : '', peers: r.mainStars || [], sure: /(?:è|sono) compatibil[ei] con quella della nebulosa\./.test(who), gives: /misurata proprio con questa stella\./.test(who), debated: find(/La distanza è discussa: gli studi danno valori (tra .+? anni luce)/, numbers), some: /di loro (?:la distanza misurata|le distanze misurate)/.test(who), home: g.homeCluster || '', study: /\(dagli studi pubblicati/.test(who) ? who.split(' (dagli studi')[0].replace(/\.?$/, '.') : '',
        colors: text('colori'), form: /La geometria di questa regione non è ancora/.test(form) ? '' : sentences(form)[0] || '' };
    }
    if (kind === 'ammasso-aperto') {
      const pc = g.distance ? g.distance.pc : null; const ly = pc ? pc * LY_PER_PC : null; const age = g.age ? g.age.years : null;
      return { ...o, ly, age, how: '', diam: ly ? ly * (g.majorArcmin / 60) * Math.PI / 180 : null, hot: age ? HOT.find((h) => age < h[0])[1] : '', members: Number(find(/^(\d+) stelle della foto/, text('membri'))) || 0 };
    }
    if (kind === 'ammasso-globulare') {
      const ly = g.kpc ? g.kpc * 1000 * LY_PER_PC : null;
      return { ...o, ly, how: '', half: ly ? ly * (g.halfArcmin / 60) * Math.PI / 180 : null, metal: Number.isFinite(g.feh) ? 100 * 10 ** g.feh : null, collapsed: !!g.collapsed };
    }
    // Planetarie
    const d = text('distanza');
    const pnLy = g.distance && g.distance.pc ? g.distance.pc * LY_PER_PC : null;
    // Le stime del 1992 si arrotondano a due cifre, come nel testo della scheda.
    return { ...o, doubt: g.status === 'A', ly: pnLy && g.distance.gaia === false ? Number(pnLy.toPrecision(2)) : pnLy, how: '', rough: /^Stima incerta|stima vecchia e incerta/.test(d), shape: find(/la classifica ([^.]+)\./, text('cosa')),
      diam: find(/il guscio misura circa ([\d.,]+) anni luce/, d), years: find(/serviti circa ([\d.,]+) anni/, text('eta')) };
  }

  /** "Il più vicino è A, a circa X; il più lontano è B, a circa Y." */
  function extremes(all, name, f) {
    const k = all.filter((g) => g.ly).sort((a, b) => a.ly - b.ly);
    if (k.length < 2 || k[k.length - 1].ly / k[0].ly < 1.1) return '';
    const [a, b] = f ? ['La', 'lontana'] : ['Il', 'lontano'];
    return `${a} più ${f ? 'vicina' : 'vicino'} è ${name(k[0])}, a circa ${near(k[0].ly)}; ${a.toLowerCase()} più ${b} è ${name(k[k.length - 1])}, a circa ${near(k[k.length - 1].ly)}.`;
  }

  /** Oggetti a distanze simili e vicini tra loro nello spazio. Solo i dati: che siano la stessa nube può dirlo solo uno studio. */
  function complexText(all, name) {
    const known = all.filter((g) => g.ly).sort((a, b) => b.a - a.a); const used = new Set(); const out = [];
    for (const seed of known) {
      if (used.has(seed)) continue;
      const m = known.filter((g) => !used.has(g) && (g === seed || (Math.abs(g.ly - seed.ly) <= Math.max(0.1 * seed.ly, (g.err || 0) + (seed.err || 0)) && angle(g, seed) * Math.PI / 180 * seed.ly <= 500)));
      if (m.length < 2) continue;
      m.forEach((g) => used.add(g));
      const lo = Math.min(...m.map((g) => g.ly)); const hi = Math.max(...m.map((g) => g.ly)); const mid = Number(((lo + hi) / 2).toPrecision(2));
      const same = m.length === 2 && m[0].err && m[1].err && Math.abs(m[0].ly - m[1].ly) <= m[0].err + m[1].err;
      let t = `${m.length <= 5 ? list(m.map(name)) : `${m.length} di queste`} sono ${same ? `alla stessa distanza, entro le incertezze di misura: circa ${num(mid)} anni luce` : num(sig3(lo)) === num(sig3(hi)) ? `alla stessa distanza, circa ${near(lo)}` : `a distanze simili, da ${num(sig3(lo))} a ${near(hi)}`}`;
      if (m.length === 2) {
        const deg = angle(m[0], m[1]); const apart = Number((deg * Math.PI / 180 * lo).toPrecision(2));
        t += `. In cielo ${m[0].kind === 'ammasso-aperto' ? 'li' : 'le'} separano ${deg >= 1 ? `${num(deg, 1)}°` : `${num(deg * 60)}′`}, cioè almeno ${num(apart)} anni luce`;
      }
      out.push({ m, t: `${t}.` });
    }
    return out;
  }

  /** Come sono state misurate le distanze: un metodo per frase, con i nomi se sono diversi. */
  function howText(all) {
    const by = new Map();
    for (const g of all) if (g.how) { const k = /^parallasse della stella che la illumina/.test(g.how) ? 'stella' : g.how; by.set(k, [...(by.get(k) || []), g]); }
    return [...by].map(([k, m]) => {
      const who = m.length === all.length ? '' : ` di ${list(m.map((g) => esc(g.n)))}`;
      return k === 'stella' ? `La distanza${who} è quella della stella che ${m.length > 1 || !who ? 'le' : 'la'} illumina, dalla parallasse di Gaia o Hipparcos.` : `Distanza${who}: ${esc(k)}.`;
    }).join(' ');
  }

  function ageStrip(all, print) {
    const k = all.filter((g) => g.age).sort((a, b) => a.age - b.age);
    if (k.length < 2 || k[k.length - 1].age / k[0].age < 1.5) return '';
    const lo = Math.min(5e6, k[0].age / 1.5); const hi = Math.max(1e9, k[k.length - 1].age * 1.5);
    const X = (v) => 20 + Math.log(v / lo) / Math.log(hi / lo) * 420;
    const ink = print ? { t: '#1a1f2b', m: '#5a6377', dot: '#c98a00', e: '#ffffff' } : { t: '#e8ecf4', m: '#9aa4b8', dot: '#ffd166', e: '#070a12' };
    const at = (v) => Math.min(1, Math.max(0, (X(v) - 20) / 420)).toFixed(3);
    const id = `gr-age-${print ? 'p' : 's'}`;
    let h = `<defs><linearGradient id="${id}"><stop offset="0" stop-color="#8fb4ff"/><stop offset="${at(1e8)}" stop-color="#b9d0ff"/><stop offset="${at(6e8)}" stop-color="#eef3ff"/><stop offset="1" stop-color="#ffe9b8"/></linearGradient></defs>` +
      `<rect x="20" y="56" width="420" height="7" rx="3.5" fill="url(#${id})"/>`;
    for (let e = Math.floor(Math.log10(lo)); e <= Math.log10(hi); e++) for (const m of [1, 3]) { const v = m * 10 ** e; if (v >= lo && v <= hi) h += `<text x="${X(v).toFixed(1)}" y="80" text-anchor="middle" font-size="11" fill="${ink.m}">${ageShort(v)}</text>`; }
    // Nomi sopra i punti: se due si toccano, il secondo sale di una riga.
    const rows = []; const labels = k.length <= 8;
    let top = 40;
    for (const g of k) {
      const x = X(g.age); const w = g.n.length * 7.2;
      if (labels) {
        const tx = Math.min(Math.max(x, w / 2), 460 - w / 2); let row = 0;
        while (rows.some((q) => q.row === row && Math.abs(q.x - tx) < (q.w + w) / 2 + 6)) row++;
        rows.push({ x: tx, w, row }); const y = 42 - row * 17; top = Math.min(top, y - 14);
        if (row) h += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y + 4}" y2="52" stroke="${ink.m}" stroke-opacity=".5"/>`;
        h += `<text x="${tx.toFixed(1)}" y="${y}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${ink.t}">${esc(g.n)}</text>`;
      }
      h += `<circle${print ? '' : ` data-gr="${g.i}"`} cx="${x.toFixed(1)}" cy="59.5" r="6.5" fill="${ink.dot}" stroke="${ink.e}" stroke-width="2"/>`;
    }
    return `<div class="gr-strip"><svg viewBox="0 ${top} 460 ${84 - top}" role="img" aria-label="Età degli ammassi">${h}</svg><p class="gr-tip"${print ? '' : ' data-tip="1"'}>Età in anni: a sinistra i giovani, dove restano le stelle azzurre; a destra i vecchi, dove sono sparite.</p></div>`;
  }

  const dash = (v) => v || '–';
  const named = (g) => `${esc(g.n)}${g.alt ? `<small>${esc(g.alt)}</small>` : ''}`;
  const opacity = (n) => (n === null ? '–' : `<span class="gr-op">${[1, 2, 3, 4, 5, 6].map((k) => `<i${k <= n ? ' class="on"' : ''}></i>`).join('')} ${n}</span>`);

  /**
   * Un tipo di oggetto: titolo; f: femminile; what, compare, how: frasi (HTML);
   * cols: colonne [titolo, cella, numerica]; cards: schede brevi al posto della tabella.
   */
  const KINDS = {
    galassia: null, // galaxies()
    oscura: {
      title: 'Nebulose oscure', f: true,
      what: (all) => [`Sono nubi fredde di polvere e gas che bloccano la luce di ciò che sta dietro.${all.every((g) => g.dark) ? ' Qui si vedono in controluce, davanti a un fondo luminoso.' : ''}`],
      compare(all, name) {
        const p = []; let s = '';
        const d = all.filter((g) => g.diam).sort((a, b) => b.diam - a.diam);
        if (d.length > 1) s += `La più estesa nella foto è ${name(d[0])}.`;
        const op = all.filter((g) => g.op !== null).sort((a, b) => b.op - a.op);
        if (op.length > 1 && op[0].op > op[op.length - 1].op) {
          const hi = op.filter((g) => g.op === op[0].op); const lo = op.filter((g) => g.op === op[op.length - 1].op);
          s += `${s ? ' ' : ''}${hi.length === 1 ? 'La più opaca è' : 'Le più opache sono'} ${list(hi.map(name))}; ${lo.length === 1 ? 'la meno opaca è' : 'le meno opache sono'} ${list(lo.map(name))}.`;
        }
        if (s) p.push(s);
        const big = new Map(); all.filter((g) => g.inside).forEach((g) => big.set(g.inside, [...(big.get(g.inside) || []), g]));
        for (const [b, m] of big) p.push(`${list(m.map(name))} ${m.length === 1 ? 'fa' : 'fanno'} parte della nube più grande ${esc(b)}.`);
        const wide = all.filter((g) => g.wide);
        if (wide.length) p.push(`${list(wide.map(name))} ${wide.length === 1 ? 'occupa' : 'occupano'} troppo spazio nella foto: attorno non c'è abbastanza cielo libero per disegnarne il bordo in modo affidabile.`);
        const lit = all.filter((g) => g.star);
        if (lit.length > 1) {
          p.push(`${lit.length === all.length ? allOf(all.length, true) : list(lit.map(name))} hanno un bordo più luminoso, dal lato di una stella calda: la sua radiazione colpisce la superficie della nube e la fa risaltare.`);
          const by = new Map(); lit.forEach((g) => by.set(g.star, [...(by.get(g.star) || []), g]));
          for (const [star, m] of by) if (m.length > 1 && m.length < lit.length) p.push(`Per ${list(m.map(name))} la stella è la stessa: ${esc(star)}.`);
        }
        return p;
      },
      cols: [['Nome', named], ['Diametro', (g) => (g.diam ? `${num(g.diam, 1)}′` : g.a ? `${num(g.a, 1)}′<small>catalogo</small>` : '–'), 1], ['Opacità', (g) => opacity(g.op), 0, (g) => g.op !== null],
        ['Nella foto', (g) => (g.dark ? `${esc(g.dark)} più scura` : g.fewer ? `${esc(g.fewer)} di stelle in meno` : '–')],
        ['Bordo luminoso verso', (g) => (g.star ? `${esc(g.star)}${g.sp || g.out ? `<small>${[g.sp ? `tipo ${esc(g.sp)}` : '', g.out ? 'fuori dalla foto' : ''].filter(Boolean).join(', ')}</small>` : ''}` : '–'), 0, (g) => g.star]],
      how(all) {
        const t = [];
        if (all.some((g) => g.diam)) t.push(`Il diametro${all.some((g) => g.dark) ? ' e il contrasto con i dintorni vengono' : ' viene'} dalla foto.`);
        if (all.some((g) => g.fewer)) t.push('Dove ci sono meno stelle che nei dintorni, la polvere nasconde quelle che stanno dietro (conteggi stellari, Wolf 1923).');
        if (all.some((g) => g.op !== null)) t.push('L\'opacità è quella di Lynds (1962), da 1 a 6, dove 6 è la più opaca.');
        const tiny = all.filter((g) => g.tiny);
        if (tiny.length) t.push(`${tiny.length === all.length ? 'Queste nubi sono' : `${list(tiny.map((g) => esc(g.n)))} ${tiny.length === 1 ? 'è' : 'sono'}`} troppo ${tiny.length === 1 ? 'piccola' : 'piccole'} per contare le stelle di fondo in modo affidabile.`);
        if (all.some((g) => g.ir)) t.push('Questa foto contiene luce infrarossa, che attraversa la polvere meglio della luce visibile: le nubi possono sembrare più sottili di quanto sono.');
        return [t.join(' '), all.filter((g) => g.ly).map((g) => `${esc(g.n)} è a circa ${near(g.ly)}${g.how ? `: ${esc(g.how)}` : ''}.`).join(' ')];
      }
    },
    riflessione: {
      title: 'Nebulose a riflessione', f: true,
      what(all) {
        let s = 'Sono nubi di polvere che non producono luce propria: diffondono quella di una stella vicina.';
        if (all.some((g) => g.blue)) s += ' La polvere diffonde la luce blu più di quella rossa, come fa l\'aria con il cielo di giorno: per questo di solito sono azzurre.';
        if (all.some((g) => g.red || g.even)) s += ' Se la stella è fredda, o se altra polvere davanti assorbe il blu, possono essere bianche o giallo-brune.';
        return [s];
      },
      compare(all, name) {
        const p = []; const differ = (m) => m.every((g) => g.hd) && new Set(m.map((g) => g.hd)).size === m.length;
        // Prima chi sta in un ammasso della foto (es. le Pleiadi), poi le altre.
        const done = new Set();
        for (const n of new Set(all.map((g) => g.inside && g.inside.n).filter(Boolean))) {
          const m = all.filter((g) => g.inside && g.inside.n === n); const c = m[0].inside;
          if (m.length === 1 && m[0].n === n) continue; // NGC 2071: la nebulosa e il suo ammasso hanno lo stesso nome
          m.forEach((g) => done.add(g));
          p.push(`${m.length === all.length ? allOf(m.length, true) : list(m.map(name))} ${m.length === 1 ? 'è' : 'sono'} nella zona dell'ammasso ${esc(c.n)}${c.alt ? ` (${esc(c.alt.split(',')[0])})` : ''}${c.ly ? `, a circa ${near(c.ly)}` : ''}${m.length > 1 && differ(m) ? ', e ognuna è illuminata da una stella diversa' : ''}.`);
        }
        const free = all.filter((g) => !done.has(g));
        if (free.length > 1) {
          const x = complexText(free, name);
          p.push(...x.map((y) => y.t));
          if (!x.length && !done.size) p.push(extremes(free, name, true));
          if (!done.size && differ(free)) p.push('Ognuna è illuminata da una stella diversa.');
        }
        const by = new Map(); all.filter((g) => g.hd).forEach((g) => by.set(g.hd, [...(by.get(g.hd) || []), g]));
        for (const [hd, m] of by) if (m.length > 1) p.push(`${list(m.map(name))} sono illuminate dalla stessa stella, ${esc(m[0].star || hd)}.`);
        return p;
      },
      cols: [['Nome', named], ['La illumina', (g) => (g.hd ? `${esc(g.star || g.hd)}<small>${[g.star ? esc(g.hd) : '', g.sp ? `tipo ${esc(g.sp)}` : ''].filter(Boolean).join(', ')}</small>` : 'non indicata')],
        ['Distanza', (g) => (g.ly ? cell(sig3(g.ly)) : '–'), 1, (g) => g.ly],
        ['Colore', (g) => (g.blue ? `blu +${esc(g.blue)}` : g.red ? `rosso +${esc(g.red)}` : g.even ? 'neutro' : '–'), 1, (g) => g.blue || g.red || g.even]],
      unit: (all) => (all.some((g) => g.ly) ? 'La distanza è in anni luce.' : ''),
      how(all) {
        const blind = all.find((g) => g.blind);
        return [howText(all), `${all.some((g) => g.blue || g.red) ? 'Il colore dice di quanto il blu supera il rosso, o il contrario, dentro il contorno.' : ''}${all.some((g) => g.edited) ? ' Su una foto elaborata dipende anche dall\'elaborazione: il valore è indicativo.' : ''}`.trim(),
          blind ? `${esc(blind.blind)}, quindi a.l. arcana lucis non misura il colore della luce riflessa.` : ''];
      }
    },
    hii: {
      title: 'Regioni HII', f: true, cards: 4,
      what: (all) => [`Sono nubi di gas, soprattutto idrogeno, che brillano perché la luce ultravioletta di stelle molto calde le accende. Di solito quelle stelle sono nate proprio lì.${all.filter((g) => g.nature).map((g) => (g.nature.kind === 'bolla' ? ` ${esc(g.n)} è invece una bolla spinta dal vento di ${esc(g.nature.star)}, una stella Wolf-Rayet vicina alla fine della sua vita.` : ` ${esc(g.nature.star)}, che accende ${esc(g.n)}, è invece una stella in fuga nata altrove.`)).join('')}${all.some((g) => g.probable) ? ` ${list(all.filter((g) => g.probable).map((g) => esc(g.n)))} ${all.filter((g) => g.probable).length === 1 ? 'è catalogata' : 'sono catalogate'} solo come ${all.filter((g) => g.probable).length === 1 ? 'probabile' : 'probabili'}.` : ''}`],
      compare(all, name) { const x = complexText(all, name); return x.length ? x.map((y) => y.t) : [extremes(all, name, true)]; },
      card(g) {
        const top = g.peers.slice(0, 3).map((s) => `${s.name} (${s.spType})`);
        if (g.peers.length > 3) top.push(`altre ${g.peers.length - 3}`);
        const who = g.study || (top.length > 1 ? `La accendono probabilmente soprattutto ${top.slice(0, -1).join(', ')} e ${top[top.length - 1]}, che hanno temperature molto vicine. ${g.sure ? 'Le loro distanze sono compatibili con quella della nebulosa.' : g.some ? 'Almeno per alcune la distanza è compatibile con quella della nebulosa.' : 'Non è verificato che siano alla stessa distanza della nebulosa.'}` : g.star ? `La accende probabilmente ${g.star}, di tipo ${g.sp}, la più calda tra le stelle individuate. ${g.gives ? 'La distanza della nebulosa è stata misurata proprio con questa stella.' : g.sure ? 'La sua distanza è compatibile con quella della nebulosa.' : 'Non è verificato che sia alla stessa distanza della nebulosa.'}`
          : 'Le stelle che la accendono non sono identificate con certezza nei cataloghi.');
        return [g.home ? `Al suo interno c'è l'ammasso ${g.home}${g.study ? '' : ', le cui stelle più calde la accendono'}.` : '', who, g.lyText ? `Distanza di circa ${g.lyText} anni luce.${g.diam ? ` Diametro di circa ${g.diam} anni luce.` : ''}` : g.debated ? `La distanza è discussa: gli studi danno valori ${g.debated}.` : 'La distanza non è nota.', g.form].filter(Boolean);
      },
      cols: [['Nome', named], ['La accende', (g) => (g.peers.length > 1 ? `${g.peers.slice(0, 3).map((s) => esc(s.name)).join(', ')}<small>${g.peers.length > 3 ? `e altre ${g.peers.length - 3}, ` : ''}tipi ${g.peers.slice(0, 3).map((s) => esc(s.spType)).join(', ')}</small>` : g.star ? `${esc(g.star)}<small>tipo ${esc(g.sp)}</small>` : g.study ? 'vedi la scheda' : 'non identificata')], ['Distanza', (g) => (g.ly ? cell(g.ly) : '–'), 1], ['Diametro', (g) => dash(esc(g.diam)), 1]],
      unit: () => 'Distanza e diametro sono in anni luce.',
      own: ['colori'],
      colors: (all) => commonOf(all.map((g) => g.colors)).filter((s) => !/^Non è indicato/.test(s) && !(/^Le zone scure davanti/.test(s) && all.some((g) => /^Non è indicato/.test(g.colors)))),
      how: (all) => [howText(all), all.some((g) => /^Non è indicato/.test(g.colors)) ? 'Non è indicato come è stata ripresa la foto, quindi a.l. arcana lucis non ne interpreta i colori.' : '',
        all.some((g) => !g.form) ? `La forma nello spazio${all.every((g) => !g.form) ? '' : ` di ${list(all.filter((g) => !g.form).map((g) => esc(g.n)))}`} non viene mostrata: dedurla dalla sola foto non è affidabile.` : '']
    },
    'ammasso-aperto': {
      title: 'Ammassi aperti', f: false,
      what: (all) => ['Sono gruppi di stelle nate insieme dalla stessa nube. La loro gravità è debole: con il tempo si disperdono lungo la Galassia.',
        all.some((g) => g.age) ? 'Le stelle più massicce sono le più calde e finiscono l\'idrogeno per prime: guardando quali mancano si capisce l\'età.' : ''],
      compare(all, name) {
        const p = []; const k = all.filter((g) => g.age).sort((a, b) => a.age - b.age);
        if (k.length > 1) {
          const [a, b] = [k[0], k[k.length - 1]];
          if (b.age / a.age >= 1.5) p.push(`Il più giovane è ${name(a)}, circa ${ageText(a.age)}; il più vecchio è ${name(b)}, circa ${ageText(b.age)}.`);
        }
        // Coppia di ammassi vicini tra loro nello spazio, dal più grande in cielo.
        const d = all.filter((g) => g.ly).sort((a, b) => b.a - a.a); let pair = null;
        for (const a of d) for (const b of d) if (!pair && a !== b && Math.abs(a.ly - b.ly) <= 0.1 * Math.max(a.ly, b.ly)) pair = [a, b];
        if (pair) {
          const [a, b] = [...pair].sort((x, y) => (x.age || 0) - (y.age || 0)); const lo = Math.min(a.ly, b.ly); const hi = Math.max(a.ly, b.ly);
          const ratio = a.age && b.age ? b.age / a.age : 0;
          const from = num(sig3(lo)) === num(sig3(hi)) ? `circa ${near(lo)}` : `da ${num(sig3(lo))} a ${near(hi)}`;
          p.push(ratio && ratio < 1.6 ? `${list([a, b].map(name))} hanno età simili e distanze simili, ${from}.`
            : `${list([a, b].map(name))} sono a distanze simili, ${from}${ratio >= 2 ? `, ma ${name(b)} è circa ${num(ratio)} volte più vecchio` : ''}.`);
        }
        const x = extremes(all, name, false);
        if (x && !(pair && all.length === 2)) p.push(x);
        return p;
      },
      strip: ageStrip,
      cols: [['Nome', named], ['Età', (g) => ageShort(g.age), 1, (g) => g.age], ['Distanza', (g) => (g.ly ? cell(sig3(g.ly)) : '–'), 1], ['Diametro', (g) => (g.diam ? cell(Number(g.diam.toPrecision(g.diam < 10 ? 1 : 2))) : '–'), 1], ['Stelle più calde rimaste', (g) => dash(esc(g.hot)), 0, (g) => g.hot]],
      unit: () => 'Distanza e diametro sono in anni luce.',
      extra: ['nota'],
      how(all) {
        const no = all.filter((g) => !g.members); const yes = all.filter((g) => g.members);
        return ['Età e distanza vengono dai cataloghi, non dai colori della foto.',
          yes.length ? `Nella foto si riconoscono, perché si muovono insieme, ${list(yes.map((g) => `${g.members} stelle di ${esc(g.n)}`))}.` : '',
          no.length ? `Per ${!yes.length ? (no.length === 2 ? 'nessuno dei due' : `nessuno dei ${NUMBERS[no.length] || no.length}`) : list(no.map((g) => esc(g.n)))}${!yes.length ? ' si' : ' non si'} distinguono con sicurezza le stelle dell'ammasso da quelle di fondo, quindi non sono segnate.` : ''];
      }
    },
    'ammasso-globulare': {
      title: 'Ammassi globulari', f: false,
      what: () => ['Sono sfere di stelle molto vecchie, da decine di migliaia a milioni, legate dalla gravità. Quasi tutti sono tra gli oggetti più antichi della Galassia: in genere hanno tra 11 e 12,5 miliardi di anni.',
        'Nei continui incontri ravvicinati le stelle più massicce scendono verso il centro e le più leggere si allontanano: per questo il centro è così fitto.'],
      compare(all, name) {
        const c = all.filter((g) => g.collapsed);
        return [extremes(all, name, false), c.length ? `In ${list(c.map(name))} il processo è andato fino in fondo: il nucleo è collassato.` : ''];
      },
      cols: [['Nome', named], ['Distanza', (g) => (g.ly ? cell(sig3(g.ly)) : '–'), 1], ['Metà della luce entro', (g) => (g.half ? cell(Number(g.half.toPrecision(2))) : '–'), 1], ['Metalli', (g) => (g.metal === null ? '–' : `${num(g.metal, g.metal < 10 ? 1 : 0)}%`), 1]],
      unit: () => 'Distanza e raggio sono in anni luce; i metalli sono in percentuale di quelli del Sole.',
      how: () => ['Distanze, raggi e metalli vengono dal catalogo di Harris. Pochi metalli vogliono dire che l\'ammasso si formò quando poche generazioni di stelle avevano arricchito il gas.']
    },
    planetaria: {
      title: 'Nebulose planetarie', f: true,
      what: (all) => { const d = all.filter((g) => g.doubt); return ['Sono il gas che una stella di massa simile al Sole, o poco più grande, ha espulso alla fine della sua vita. Il nucleo rimasto della stella emette ultravioletto e lo fa brillare.', 'Il nome è storico: nei primi telescopi sembravano i dischi dei pianeti.',
        d.length ? `${list(d.map((g) => esc(g.n)))} ${d.length === 1 ? 'è indicata come planetaria solo' : 'sono indicate come planetarie solo'} in un catalogo del 1992 e non nell'elenco moderno: ${d.length === 1 ? 'potrebbe' : 'potrebbero'} non esserlo.` : '']; },
      compare: (all, name) => [extremes(all, name, true)],
      cols: [['Nome', named], ['Forma', (g) => dash(esc(g.shape))], ['Distanza', (g) => (g.ly ? `${cell(sig3(g.ly))}${g.rough ? '<small>incerta</small>' : ''}` : '–'), 1], ['Diametro', (g) => dash(esc(g.diam)), 1], ['Si espande da', (g) => (g.years ? `${esc(g.years)} anni` : '–'), 1, (g) => g.years]],
      unit: () => 'Distanza e diametro sono in anni luce.',
      how: (all) => [all.some((g) => g.years) ? 'Il tempo di espansione è una stima dalla velocità del gas: l\'età vera è di solito maggiore.' : '']
    }
  };

  /** Righe della tabella. cols: [titolo, cella, numerica, serve?]; le colonne vuote per tutti si tolgono. */
  function table(cols, rows, print) {
    const use = cols.filter((c) => !c[3] || rows.some(c[3]));
    const cells = (f) => use.map((c) => `<span${c[2] ? ' class="num"' : ''}>${f(c)}</span>`).join('');
    const k = `gr-row gr-k${Math.min(5, Math.max(3, use.length))}`;
    return `<div class="gr-table"><div class="${k} gr-cols">${cells((c) => esc(c[0]))}</div>${rows.map((g) => (print ? `<div class="${k}">${cells((c) => c[1](g))}</div>`
      : `<button type="button" class="${k}" data-gr="${g.i}" data-gr-open="${g.i}" aria-expanded="false">${cells((c) => c[1](g))}</button><div class="gr-slot" data-slot="${g.i}" hidden></div>`)).join('')}</div>`;
  }

  function others(items, { print = false, reports = {}, intros = {} } = {}) {
    const K = KINDS[items[0].kind]; const all = [...items].sort((a, b) => (items[0].kind === 'oscura' ? (b.diam || b.a) - (a.diam || a.a) : b.a - a.a));
    const name = (g) => (print || g.x === null ? esc(g.n) : `<button type="button" class="ref" data-gr-show="${g.i}" title="Mostra nella foto">${esc(g.n)}</button>`);
    const paras = (l) => l.filter(Boolean).map((t) => `<p class="gr-txt">${t}</p>`).join('');
    let h = `<h2 class="gr-h">${K.title}</h2><p class="gr-sub">${all.length} ${K.f ? 'scelte' : 'scelti'}</p><h3>Che cosa sono</h3>${paras(K.what(all))}`;
    const cmp = paras(K.compare(all, name)); const strip2 = K.strip ? K.strip(all, print) : '';
    if (cmp || strip2) h += `<h3>A confronto</h3>${cmp}${strip2}`;
    const colors = K.colors ? K.colors(all) : [];
    if (colors.length) h += `<h3>${K.f ? 'Perché hanno questi colori' : 'I colori'}</h3>${paras([colors.map(esc).join(' ')])}`;
    // Schede brevi per le più grandi in cielo, tabella per le altre.
    const cards = K.cards ? (all.length <= K.cards ? all : all.slice(0, K.cards)) : []; const rest = all.filter((g) => !cards.includes(g));
    const each = K.f ? 'Una per una' : 'Uno per uno';
    if (cards.length) {
      h += `<h3>${rest.length ? 'Le più grandi' : each}</h3>` + cards.map((g) => {
        const own = print ? (reports[g.i] || []).filter((s) => (K.own || []).includes(s.key)).map((s) => ({ title: s.title, text: sentences(s.text).filter((x) => !colors.includes(x) && !/^(Non è indicato|Le zone scure davanti)/.test(x)).join(' ') })).filter((s) => s.text) : [];
        return `<div class="gr-card" data-card-of="${g.i}"><div class="gr-head"><b>${esc(g.n)}${g.alt ? ` <span>${esc(g.alt)}</span>` : ''}</b>${print || g.x === null ? '' : `<button type="button" class="ref" data-gr-show="${g.i}">mostra nella foto</button>`}</div>` +
          (print ? intros[g.i] || '' : '') + K.card(g).map((t) => `<p>${esc(t)}</p>`).join('') + own.map((s) => `<p><b>${esc(s.title)}.</b> ${esc(s.text)}</p>`).join('') +
          (print ? '' : `<button type="button" class="gr-more" data-gr-open="${g.i}" aria-expanded="false">Scheda completa</button><div class="gr-slot" data-slot="${g.i}" hidden></div>`) + '</div>';
      }).join('');
    }
    if (rest.length) {
      h += `<h3>${cards.length ? (rest.length === 1 ? "L'altra" : `Le altre ${rest.length}`) : each}</h3>${table(K.cols, rest, print)}` +
        `<p class="gr-sub">${[K.unit ? K.unit(rest) : '', print ? '' : 'Un clic su una riga apre la scheda completa.'].filter(Boolean).join(' ')}</p>`;
    }
    // Nel PDF la scheda completa non c'è: presentazioni e note proprie si scrivono qui.
    if (print) for (const g of rest) h += `${intros[g.i] || ''}${paras((reports[g.i] || []).filter((s) => (K.extra || []).includes(s.key)).map((s) => `<b>${esc(g.n)}. ${esc(s.title)}.</b> ${esc(s.text)}`))}`;
    const how = paras(K.how(all));
    if (how) h += `<h3>Come sono ${K.f ? 'state misurate' : 'stati misurati'}</h3>${how}`;
    const src = [...new Set(all.flatMap((g) => g.src))].filter((s) => s && !/^Distanza della nebulosa:/.test(s)); // già detto sopra
    return h + (src.length ? `<p class="gr-sub">Fonti: ${src.map((s) => esc(s.replace(/\.$/, ''))).join('; ')}.</p>` : '');
  }

  /** Dati essenziali di un oggetto; null se il suo tipo non si raggruppa. */
  function describe(r, o) {
    const kind = r.kind || 'hii';
    return kind === 'galassia' ? describeGalaxy(r, o) : KINDS[kind] ? describeOther(r, o) : null;
  }

  /** Il testo del gruppo: items sono descrizioni dello stesso tipo, almeno due. */
  const html = (items, o) => (items[0].kind === 'galassia' ? galaxies(items, o) : others(items, o));

  /** Oggetti del gruppo che nel PDF hanno la pagina di dettaglio. */
  const details = (items) => (items[0].kind === 'galassia' ? split(items).main : [...items].sort((a, b) => b.a - a.a).slice(0, 6));

  /** Mette le schede complete, già pronte nella pagina, nei contenitori del gruppo. */
  function fill(box, blockOf) {
    for (const slot of box.querySelectorAll('[data-slot]')) { const b = blockOf(Number(slot.dataset.slot)); if (b) slot.append(b); }
  }

  function toggle(btn, open) {
    const box = btn.closest('.gr'); const slot = box.querySelector(`[data-slot="${btn.dataset.grOpen}"]`);
    if (!slot) return;
    btn.setAttribute('aria-expanded', String(open)); slot.hidden = !open;
    if (btn.classList.contains('gr-more')) btn.textContent = open ? 'Chiudi la scheda' : 'Scheda completa';
  }

  /** Apre la scheda completa di un oggetto. */
  function reveal(box, i) {
    const btn = box.querySelector(`[data-gr-open="${i}"]`);
    if (!btn) return;
    const cf = btn.closest('.cf'); if (cf) setView(cf, cf.querySelectorAll('.cf-ax').length); // la tabella del confronto è una vista: va aperta
    for (let bin = btn.closest('details'); bin; bin = bin.parentElement.closest('details')) bin.open = true;
    toggle(btn, true);
  }

  /** Cerchio sulla foto attorno all'oggetto indicato nel testo (null: lo toglie). */
  function ring(svg, g, width, zoom = 1) {
    for (const old of svg.querySelectorAll('.gr-ring, .gr-name')) old.remove();
    if (!g) return;
    const c = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const set = { class: 'gr-ring', cx: g.x, cy: g.y, r: Math.max(g.r, width / 90), fill: 'none', stroke: '#ffd166', 'stroke-width': 3, 'vector-effect': 'non-scaling-stroke' };
    for (const [k, v] of Object.entries(set)) c.setAttribute(k, v);
    svg.append(c);
    // Il nome, se sulla foto non è già scritto (oggetti secondari o senza posto).
    if ([...svg.parentNode.querySelectorAll('g.lb text')].some((t) => t.textContent === g.n && t.getClientRects().length)) return;
    const size = Math.max(12, width / 62) / Math.pow(zoom || 1, 0.85); const left = g.x > width * 0.68; const r = Number(c.getAttribute('r'));
    for (const color of ['#05070d', '#ffd166']) {
      const t = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'text');
      const a = { class: 'gr-name', x: g.x + (left ? -1 : 1) * (r + size * 0.4), y: g.y + size * 0.35, 'text-anchor': left ? 'end' : 'start', 'font-size': size, 'font-weight': 600, fill: color };
      if (color === '#05070d') Object.assign(a, { stroke: color, 'stroke-width': size / 3, 'stroke-linejoin': 'round' });
      for (const [k, v] of Object.entries(a)) t.setAttribute(k, v);
      t.textContent = g.n; svg.append(t);
    }
  }

  /**
   * Comportamento del gruppo. Si collega una volta sola al contenitore del report.
   * @param {Element} root
   * @param {{items: Function, onPoint: Function, onShow: Function}} o
   *   items(): le descrizioni correnti; onPoint(g|null): oggetto indicato; onShow(i): portala in vista
   */
  function wire(root, { items, onPoint, onShow }) {
    let cur = null; let lastTip = null;
    const point = (e) => {
      const t = e && e.target.closest ? e.target.closest('.gr [data-gr], .gr [data-card-of]') : null;
      const i = t ? Number(t.dataset.gr || t.dataset.cardOf) : null;
      if (i === cur) return;
      cur = i;
      const g = i === null ? null : items().find((x) => x.i === i) || null;
      for (const c of root.querySelectorAll('circle[data-gr], .cf-p')) c.classList.toggle('on', Number(c.dataset.gr) === i);
      const cf = t && t.closest('.cf-plot'); for (const c of root.querySelectorAll('.cf-plot')) c.classList.toggle('cf-pick', c === cf);
      // La riga sotto la linea dice che cosa si sta indicando; poi torna com'era.
      if (lastTip) { lastTip.el.textContent = lastTip.was; lastTip = null; }
      const tip = g ? t.closest('.gr').querySelector('[data-tip]') : null;
      if (tip) {
        lastTip = { el: tip, was: tip.textContent };
        tip.textContent = ''; tip.insertAdjacentHTML('beforeend', g.kind === 'galassia' ? tipText(g) : ageTip(g));
      }
      onPoint(g && g.x !== null ? g : null);
    };
    root.addEventListener('mouseover', point);
    root.addEventListener('focusin', point);
    root.addEventListener('mouseleave', () => point(null));
    // Stime della distanza: i dati della riga sotto il puntatore.
    const say = (e) => { const plot = e.target.closest && e.target.closest('.cf-plot'); if (!plot || !plot.querySelector('.cf-d')) return; const t = e.target.closest('.cf-d'); plot.querySelector('.cf-tip').textContent = t && !/out|leave/.test(e.type) ? t.dataset.say : DIST_TIP; };
    for (const k of ['mouseover', 'mouseout', 'focusin', 'focusout', 'click']) root.addEventListener(k, say);
    root.addEventListener('keydown', (e) => {
      const p = (e.key === 'Enter' || e.key === ' ') && e.target.closest('.cf-p');
      if (p) { e.preventDefault(); onShow(Number(p.dataset.gr)); }
    });
    root.addEventListener('click', (e) => {
      const view = e.target.closest('[data-cf]');
      if (view) { setView(view.closest('.cf'), Number(view.dataset.cf)); return; }
      const all = e.target.closest('[data-cf-open]');
      if (all) { const cf = all.closest('.gr').querySelector('.cf'); setView(cf, cf.querySelectorAll('.cf-ax').length); cf.scrollIntoView({ block: 'start' }); return; }
      const card = e.target.closest('[data-gr-card]');
      if (card) { const c = card.closest('.gr').querySelector(`.gr-card[data-card-of="${card.dataset.grCard}"]`); const more = c && c.querySelector('[data-gr-open]'); if (more) toggle(more, true); if (c) c.scrollIntoView({ block: 'start' }); return; }
      const show = e.target.closest('[data-gr-show], circle[data-gr], .cf-p');
      if (show) { onShow(Number(show.dataset.grShow || show.dataset.gr)); return; }
      const btn = e.target.closest('[data-gr-open]');
      if (btn) toggle(btn, btn.getAttribute('aria-expanded') !== 'true');
    });
  }

  // Colonne della tabella: quante sono (gr-k3...) decide le larghezze.
  const PICS = '.gr-pics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-items:start;margin:6px 0}.gr-pics img{display:block;width:100%;aspect-ratio:1;border-radius:7px}.gr-pics b,.gr-pics small{display:block;font-weight:400}';
  const GRID = '.gr-k3{grid-template-columns:1.2fr 1.5fr .9fr}.gr-k4{grid-template-columns:1.2fr 1.3fr .8fr .9fr}.gr-k5{grid-template-columns:1.15fr .85fr .95fr .95fr 1.35fr}.gr-kg{grid-template-columns:1.2fr 1.15fr .8fr 1fr .9fr}.gr-row .num{text-align:right;font-variant-numeric:tabular-nums}';

  /** Stili del report interattivo e del PDF; nel programma sono in styles.css. */
  const css = (print) => (print ? `
.gr h3,.gr h4,.gr h2{break-after:avoid}.gr h4{font-size:9.5pt;margin:8px 0 2px}.gr-sub,.gr-tip{font-size:8.5pt;color:#5a6377}.gr-card{break-inside:avoid;border:1px solid #d5d9e2;border-radius:4px;padding:6px 9px;margin:0 0 6px}
.gr-head span{font-weight:400;color:#5a6377;font-size:9pt}.gr-strip{break-inside:avoid;margin:6px 0}.gr-strip svg{width:120mm;display:block}
.gr-row{display:grid;gap:8px;font-size:8.8pt;padding:1.5px 4px;break-inside:avoid}.gr-row:nth-child(even){background:#f3f5f9}.gr-row small{display:block;color:#5a6377}.gr-op i{display:inline-block;width:6px;height:6px;margin-right:2px;border:.5px solid #8a93a6}.gr-op i.on{background:#7a5a30;border-color:#7a5a30}${GRID}.gr-cols{color:#5a6377;border-bottom:1px solid #d5d9e2}${PICS}p.cf-big.cf-big.cf-big{margin:1mm 0;font-size:12.5pt;font-weight:600}.cf-big small{margin-left:2mm;font-size:9pt;font-weight:400;color:#5a6377}.gr-kd{grid-template-columns:2fr .9fr .9fr}.cf-two>div{break-inside:avoid;margin:4px 0 8px}.cf-two svg{display:block;width:150mm}.cf-two b{font-size:9pt}.cf-bar{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:8.5pt;color:#5a6377;margin:4px 0}.cf-bar svg{margin-right:4px}.gr-pics{max-width:120mm}.gr-pics>div{break-inside:avoid;font-size:8.5pt}.gr-pics small{color:#5a6377}`
    : `
.gr{font-size:calc(15px*var(--tz,1))}.gr h2.gr-h{font-size:1.2em;margin:14px 0 0;padding-top:10px;border-top:1px solid #1c2333}.gr h3{font-size:1em;margin:1.3em 0 .35em}.gr p{margin:0 0 .5em}.gr-sub,.gr-tip{font-size:.85em;color:#9aa4b8}
.gr .gr-card{background:#151c2c;border:1px solid #1c2333;border-radius:10px;padding:10px 12px;margin:0 0 8px}.gr .gr-card:hover{border-color:#ffd166}.gr-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:3px}.gr-head span{font-weight:400;color:#9aa4b8;font-size:.85em}.gr-head button.ref{font-size:.85em;white-space:nowrap}
.gr button.gr-more{display:inline;min-height:0;padding:2px 0;border:0;background:none;color:#7cc4ff;font-size:.85em}
.gr-bin{border-top:1px solid #1c2333}.gr-bin summary{cursor:pointer;display:flex;gap:8px;padding:9px 2px;list-style:none}.gr-bin summary::-webkit-details-marker{display:none}.gr-bin summary::before{content:"▸";color:#7cc4ff}.gr-bin[open]>summary::before{content:"▾"}.gr-bin summary b{flex:1;font-weight:600}.gr-bin summary span{color:#9aa4b8}
.gr .gr-row,.cf .gr-row{display:grid;gap:8px;width:100%;min-height:0;padding:5px 6px;border:0;border-radius:6px;background:none;color:#c7cede;font-size:.88em;text-align:left}.gr button.gr-row:hover,.gr button.gr-row[aria-expanded=true]{background:#151c2c;color:#fff}.gr-row small{display:block;color:#9aa4b8;font-size:.9em}.gr-op{white-space:nowrap}.gr-op i{display:inline-block;width:.45em;height:.6em;margin-right:2px;border-radius:2px;background:#273149}.gr-op i.on{background:#e0bf98}${GRID}.gr .gr-cols,.cf .gr-cols{color:#9aa4b8;font-size:.82em}
.gr-slot{padding:9px 12px;margin:4px 0 10px;border-left:3px solid #ffd166}.gr-card .gr-slot{margin:8px 0 0}.gr .gr-slot h3{margin:.2em 0 .3em}.gr-slot[hidden]{display:none}.gr-slot h2.obj{display:none}
.gr-strip{margin:8px 0}.gr-strip svg{display:block;width:100%;max-width:560px;overflow:visible}.gr-strip circle{cursor:pointer}.gr-strip circle.on{fill:#ffd166}.gr-tip{min-height:1.5em}
.gr-fold>summary{border-radius:6px}.gr-fold>:not(summary){margin-left:10px}${PICS}
.cf{margin:8px 0}.cf-tabs{display:flex;flex-wrap:wrap;gap:2px;width:fit-content;max-width:100%;padding:3px;margin-bottom:8px;border:1px solid #1c2333;border-radius:9px;background:#111827}.cf .cf-tabs button{min-height:0;padding:4px 11px;border:0;border-radius:6px;background:none;color:#9aa4b8;font:inherit;font-size:.9em;cursor:pointer}.cf .cf-tabs button[aria-pressed=true]{background:#26345a;color:#fff}
.cf-box{max-width:660px;border:1px solid #1c2333;border-radius:12px;background:#0d1220;overflow:hidden}.cf-plot svg[role=group]{display:block;width:100%}.cf-plot[hidden],.cf-table[hidden]{display:none}.cf-table{padding:6px 8px}
.cf-p{cursor:pointer;outline:none;transition:transform .7s cubic-bezier(.4,0,.2,1),opacity .3s}.cf-glow{pointer-events:none}.cf-p text{pointer-events:none}.cf-off{opacity:0;pointer-events:none}.cf-pick .cf-p:not(.on){opacity:.2}.cf-pick .cf-off:not(.on){opacity:0}.cf-p:focus-visible .cf-dot,.cf-p.on .cf-dot{stroke:#fff;stroke-width:1.6}
.cf-bar{display:flex;flex-wrap:wrap;gap:3px 14px;align-items:center;padding:8px 12px;border-top:1px solid #1c2333;color:#9aa4b8;font-size:.88em}.cf-bar svg{margin-right:6px;vertical-align:-1px}.cf-tip{flex:1 1 100%;min-height:1.5em}.cf-tip b{color:#fff;font-weight:600}.cf+.cf-how{margin:6px 0 10px}.cf-how summary{cursor:pointer;color:#7cc4ff}.cf-how p{margin-top:6px}.cf .gr-sub{margin-top:6px}
@media(prefers-reduced-motion:reduce){.cf-p{transition:none}}
p.cf-big.cf-big.cf-big{margin:2px 0 6px;font-size:1.35em;font-weight:600}.cf-big.cf-big.cf-big small{margin-left:6px;font-size:.7em;font-weight:400;opacity:.75}.cf-d{outline:none;transition:opacity .25s}.cf-plot:has(.cf-d:hover) .cf-d:not(:hover){opacity:.3}.gr-kd{grid-template-columns:2fr .9fr .9fr}
.cf-box{container-type:inline-size}@container (max-width:490px){.cf-ax text,.cf-d text{font-size:15px}.cf-p>circle{transform:scale(1.4)}.cf-p text{font-size:16px;display:none}.cf-p.on text{display:block}}
.gr .gr-pics button{display:block;min-width:0;min-height:0;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:.85em;text-align:left;cursor:pointer}.gr-pics img{border:1px solid #3a4660}.gr-pics button:hover img{border-color:#ffd166}.gr-pics small{color:#9aa4b8;font-size:.92em}`);

  return { RULES, KINDS: Object.keys(KINDS), describe, details, samples, html, distance, fill, reveal, wire, ring, css };
});
