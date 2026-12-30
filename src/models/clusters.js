/**
 * a.l. arcana lucis – src/models/clusters.js
 *
 * Modelli "Ammasso aperto", "Ammasso globulare" e "Ammasso di galassie".
 *  - Aperti: stelle membri dal moto proprio (Tycho-2), stelle calde e giganti, età e
 *    distanza da cataloghi basati su Gaia, da MWSC se mancano, o dalla letteratura;
 *  - Globulari: nucleo e raggio che contiene metà della luce (Harris 2010);
 *  - Ammassi di galassie: membri dalla velocità, tipi, raggio R500 (MCXC).
 * Età, distanze e tipi vengono dai cataloghi: la foto decide solo che cosa si vede.
 *
 * Funziona nel browser (window.ALClusters) e in Node per le prove.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hii.js'), require('./galaxy.js'));
  else root.ALClusters = factory(root.ALHII, root.ALGalaxy);
})(typeof self !== 'undefined' ? self : this, function (HII, GALAXY) {
  'use strict';

  const PAL = typeof module === 'object' && module.exports ? require('../core/palette.js') : self.ALPalette;

  const T = {
    minMembersSeen: 8,        // ammasso aperto con il centro fuori dalla foto: almeno 8 membri visibili
    minRadiusPx: 12,          // ammassi più piccoli non si distinguono
    crowded: 25,              // oltre 25 membri: subito solo i principali, gli altri ingrandendo
    starStep: 0.06,           // stella visibile: almeno il 6% della scala sopra i dintorni
    giantBV: 0.75, giantMV: 2, // gigante: colore freddo e luminosità ben sopra la sequenza principale
    minGalaxies: 5,           // ammasso di galassie: almeno 5 galassie con la velocità giusta
    sureMajorPx: 40,          // sotto 40 pixel si controlla che la galassia si veda davvero
    minForSigma: 20,          // dispersione delle velocità: almeno 20 galassie
    minForTypes: 8,
    windowSigmas: 3,
    maxR500: 2                // si considera anche la periferia, fino a 2 volte R500
  };
  const COLORS = { hot: '#7fb0ff', giant: '#ff9a5c', other: '#ffffff', early: '#ffc06a', late: '#7fb0ff', no: '#8b93a7', ring: '#ffd166' };
  const LY = 3.26156;
  const RAD = Math.PI / 180;
  const it = (x, d = 0) => x.toLocaleString('it-IT', { maximumFractionDigits: d, useGrouping: 'always' });
  const sig = (x, n = 2) => Number(x.toPrecision(n));
  const lyText = (pc) => { const ly = pc * LY; return ly >= 1e6 ? `${it(sig(ly / 1e6))} milioni di anni luce` : `${it(ly < 100 ? sig(ly) : sig(ly, ly < 1000 ? 2 : 3))} anni luce`; };
  const ageText = (y, d = 2) => (y >= 1e9 ? `${it(sig(y / 1e9, d), 1)} miliardi di anni` : `${it(sig(y / 1e6, d), 1)} milioni di anni`).replace(/^1 miliardi/, '1 miliardo').replace(/^1 milioni/, '1 milione');
  const emptyLayers = () => ({ nome: [], stelle: [], membri: [], ionizzata: [], strati: [], riflessa: [], forma: [], polvere: [], scala: [] });
  const inside = (p, img) => p && p.x >= 0 && p.y >= 0 && p.x < img.width && p.y < img.height;
  const labelOf = (o) => o.messier || o.name;
  const fullName = (o) => [labelOf(o), [o.commonName, ...[o.name, ...o.aliases].filter((a) => a !== labelOf(o))].filter(Boolean).join(', ')]
    .filter(Boolean).join(' (') + (o.commonName || o.aliases.some((a) => a !== labelOf(o)) || o.name !== labelOf(o) ? ')' : '');

  /** Cerchio sul cielo in pixel (tiene conto della soluzione astrometrica). */
  function skyCircle(o, radiusArcmin, wcs, n = 96) {
    const out = [];
    for (let k = 0; k < n; k++) {
      const t = 2 * Math.PI * k / n;
      const p = wcs.skyToPixel(o.raDeg + radiusArcmin / 60 * Math.sin(t) / Math.cos(o.decDeg * RAD), o.decDeg + radiusArcmin / 60 * Math.cos(t));
      if (p) out.push([p.x, p.y]);
    }
    return out;
  }

  /** Contorno e nome. Se il contorno esce dalla foto, il nome va nell'angolo più libero da `busy`. */
  function nameAndRing(res, o, radiusArcmin, subtitle, img, wcs, busy) {
    const ring = skyCircle(o, radiusArcmin, wcs);
    const seen = ring.filter(([x, y]) => inside({ x, y }, img));
    if (seen.length) res.layers.nome.push({ type: 'outline', paths: [ring.flat()], color: '#e8ecf6' });
    const corners = [[0.015, 0.04], [0.015, 0.93], [0.985, 0.04], [0.985, 0.93]].map(([u, v]) => ({ x: img.width * u, y: img.height * v }));
    const room = (k) => Math.min(...busy.map((p) => Math.hypot((k.x < img.width / 2 ? Math.max(0, p.x - img.width * 0.3) : Math.max(0, img.width * 0.7 - p.x)), p.y - k.y) - (p.r || 0)));
    let at = busy.length ? corners.reduce((b, k) => (room(k) > room(b) + 1 ? k : b)) : corners[0];
    let left = null;
    if (seen.length === ring.length) {
      const pick = (f) => ring.reduce((b, p) => (!b || f(p) > f(b) ? p : b), null);
      const a = pick(([x, y]) => x - y); const b = pick(([x, y]) => -x - y);
      at = { x: a[0] + 8, y: a[1] }; left = { x: b[0] - 8, y: b[1] };
    }
    res.layers.nome.push({ type: 'label', ...at, ...(left ? { left } : {}), title: labelOf(o) + (o.messier && o.commonName ? ` · ${o.commonName}` : ''), subtitle });
  }

  function result(o, sources) {
    return { region: { ...o, stars: undefined }, kind: o.kind, visible: true, layers: emptyLayers(), report: [], refs: [], sources, diagnostics: [], shape: null, mainStar: null };
  }

  /* ---------------- Ammassi aperti ---------------- */

  /** La stella si vede nella foto? Picco vicino alla posizione, sopra i dintorni. */
  function starSeen(img, p, tol) {
    const W = img.width; const ch = img.channels; const R = Math.ceil(tol);
    const at = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= img.height) return null; let v = 0; for (const c of ch) v += c[y * W + x]; return v / ch.length; };
    const x0 = Math.round(p.x); const y0 = Math.round(p.y); let peak = 0; const ring = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const v = at(x0 + dx, y0 + dy); if (v !== null && v > peak) peak = v; }
    for (let k = 0; k < 24; k++) { const v = at(Math.round(p.x + 5 * R * Math.cos(k * RAD * 15)), Math.round(p.y + 5 * R * Math.sin(k * RAD * 15))); if (v !== null) ring.push(v); }
    ring.sort((a, b) => a - b);
    const bg = ring[ring.length >> 1] || 0;
    return img.linear ? peak > bg * 1.5 : peak - bg > T.starStep;
  }

  /** Intervallo tra due valori: "da 130 a 310 milioni di anni", con l'unità una volta sola se è la stessa. */
  const span = (a, b) => { const unit = (x) => x.replace(/^\S+ /, ''); return `da ${unit(a) === unit(b) ? a.split(' ')[0] : a} a ${b}`; };
  const OLD_VALUE = 'Questo valore viene da un catalogo del 2013 e non è confermato dalle misure di Gaia: è indicativo. ';
  const typeOfBV = (bv) => (bv < 0 ? 'B' : bv < 0.3 ? 'A' : bv < 0.58 ? 'F' : 'G');

  function analyzeOpen(o, input) {
    const { img, wcs } = input;
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    const radPx = wcs.arcsecToPixels(o.majorArcmin * 30);
    const tol = Math.max(3, wcs.arcsecToPixels(4));
    const dm = o.distance ? 5 * Math.log10(o.distance.pc / 10) + 3.1 * o.ebv : null;
    const stars = o.stars.map((s) => ({ ...s, p: wcs.skyToPixel(s.raDeg, s.decDeg) })).filter((s) => inside(s.p, img) && starSeen(img, s.p, tol))
      .map((s) => {
        const bv0 = s.bv === null ? null : s.bv - o.ebv;
        const giant = bv0 !== null && dm !== null && bv0 > T.giantBV && s.v - dm < T.giantMV;
        return { ...s, bv0, giant, hot: bv0 !== null && !giant && bv0 < 0.3 };
      });
    if (!(inside(c, img) ? radPx >= T.minRadiusPx : stars.length >= T.minMembersSeen)) return null;

    const res = result(o, ['MWSC (Kharchenko et al. 2013, A&A 558, A53)' + ': dimensioni, moto' + (o.distance && !o.distance.ref && !o.distance.host ? ', distanza' : '') + (o.age && !o.age.ref ? ', età' : '')]);
    nameAndRing(res, o, o.majorArcmin / 2, 'Ammasso aperto', img, wcs, stars.filter((s) => s.name || s.giant).map((s) => s.p));
    const cx = inside(c, img) ? c : { x: img.width / 2, y: img.height / 2 };
    res.refs.push({ text: labelOf(o), x: cx.x, y: cx.y, r: Math.min(radPx, Math.min(img.width, img.height) / 2) });

    // Cerchi: subito i principali (con nome, giganti, più brillanti), gli altri con lo zoom.
    const rank = (s) => (s.name ? -100 : 0) + (s.giant ? -50 : 0) + s.v;
    const order = stars.slice().sort((a, b) => rank(a) - rank(b));
    const main = new Set(order.length > T.crowded ? order.slice(0, T.crowded) : order);
    const unit = img.width / 1000; const vMin = Math.min(...stars.map((s) => s.v));
    for (const s of stars) {
      res.layers.membri.push({ type: 'circle', x: s.p.x, y: s.p.y, r: unit * Math.max(4, 11 - 1.1 * (s.v - vMin)), color: s.giant ? COLORS.giant : s.hot ? COLORS.hot : COLORS.other, zoomOnly: !main.has(s) });
    }
    // Per il diagramma temperatura-luminosità (src/schede.js): colore senza arrossamento e
    // magnitudine assoluta delle stelle che si vedono nella foto.
    if (dm !== null) {
      res.hr = { ageYears: o.age ? o.age.years : null,
        stars: stars.filter((s) => s.bv0 !== null).map((s) => ({ bv: Math.round(s.bv0 * 1000) / 1000, mv: Math.round((s.v - dm) * 100) / 100, n: s.name || null, g: s.giant || undefined, x: Math.round(s.p.x * 10) / 10, y: Math.round(s.p.y * 10) / 10, zoomOnly: !main.has(s) || undefined })) };
    }
    const named = stars.filter((s) => s.name);
    const tag = (s, title, subtitle) => res.layers.membri.push({ type: 'label', x: s.p.x + unit * 14, y: s.p.y - unit * 6, left: { x: s.p.x - unit * 14, y: s.p.y - unit * 6 }, title, subtitle });
    for (const s of named) { tag(s, s.name); res.refs.push({ text: s.name, x: s.p.x, y: s.p.y, r: unit * 20 }); }
    const giants = stars.filter((s) => s.giant); const hot = stars.filter((s) => s.hot);
    if (!named.length) {
      if (giants.length) tag(giants[0], 'gigante rossa', 'ha finito l\'idrogeno nel nucleo');
      if (hot.length) tag(hot[0], `stella calda di tipo ${typeOfBV(hot[0].bv0)}`, 'dal colore di catalogo');
    }

    const add = (key, title, text) => res.report.push({ key, title, text });
    add('cosa', 'Cos\'è', `${fullName(o)}. Un ammasso aperto: stelle nate insieme dalla stessa nube e tenute vicine dalla loro gravità, che è debole. Con il tempo l'ammasso si disperde lungo la Galassia.`);
    if (stars.length) {
      const chance = Math.round((1 - o.purity) * stars.length);
      add('membri', 'Chi ne fa parte', `${stars.length} stelle della foto si spostano in cielo nella stessa direzione e alla stessa velocità: per questo sappiamo che sono dell'ammasso. ` +
        (chance ? (chance === 1 ? 'Una potrebbe essere lì per caso. ' : `Circa ${chance} di queste potrebbero essere lì per caso. `) : '') +
        'Il catalogo usato arriva alle stelle di magnitudine 11,8: le più deboli ci sono, ma qui non sono segnate.' +
        (main.size < stars.length ? ` Subito vedi cerchiate le ${main.size} principali; ingrandendo la foto compaiono le altre.` : ''));
      res.sources.push('Tycho-2 (Høg et al. 2000, A&A 355, L27): moti e colori delle stelle');
    } else {
      add('membri', 'Chi ne fa parte', 'Con i cataloghi interni non si possono distinguere con sicurezza le stelle dell\'ammasso da quelle allineate per caso: il suo moto è troppo simile a quello delle stelle di fondo. Per questo non sono segnate.');
    }
    if (o.age) {
      const y = o.age.years;
      const r = o.age.range; const wide = r && r[1] / r[0] >= 1.3;
      let t = `Circa ${ageText(y, o.age.ref && !o.age.catalog ? 3 : 2)}${wide ? `: le stime basate sui dati Gaia vanno ${span(ageText(r[0], 2), ageText(r[1], 2))}` : ''}. ${o.age.unconfirmed ? OLD_VALUE : ''}Le stelle più massicce sono le più calde e consumano l'idrogeno per prime: guardando quali mancano si capisce l'età. `;
      t += y < 1e7 ? 'Qui è passato così poco tempo che possono esserci ancora stelle di tipo O, le più calde.'
        : y < 3e8 ? 'Qui quelle di tipo O non ci sono più, mentre restano molte stelle azzurre di tipo B.'
          : y < 1e9 ? 'Qui quelle di tipo O e quasi tutte le B hanno già finito l\'idrogeno: le più calde rimaste sono in genere di tipo A.'
            : y < 3e9 ? 'Qui sono scomparse anche quasi tutte quelle di tipo A: restano soprattutto stelle di tipo F e più fredde.'
              : 'Qui restano solo stelle simili al Sole o più fredde, oltre alle giganti.';
      if (giants.length) t += giants.length === 1 ? ' Una stella segnata in arancione è già diventata una gigante rossa.' : ` Le ${giants.length} stelle segnate in arancione sono già diventate giganti rosse.`;
      else if (stars.length && y < 1e8) t += ' Tra i membri riconosciuti non c\'è nessuna gigante rossa, come ci si aspetta in un ammasso giovane.';
      add('eta', 'Quanto è vecchio, e come si capisce', t + ' L\'età viene dal catalogo, non dai colori della foto, che dipendono dall\'elaborazione.');
      if (o.age.ref) res.sources.push(`Età: ${o.age.ref}`);
    }
    if (o.distance) {
      const pc = o.distance.pc;
      add('distanza', 'Quanto è lontano e quanto è grande', `Circa ${lyText(pc)} (${it(pc)} pc)${o.distance.method ? `, misurata con la ${o.distance.method}` : ''}. ` +
        (o.distance.host ? `È la distanza della nebulosa ${o.distance.host}, in cui si trovano queste stelle. Come è stata misurata: ${o.distance.how}. ` : '') +
        (o.distance.range ? `Le misure non sono d'accordo tra loro: vanno ${span(lyText(o.distance.range[0]), lyText(o.distance.range[1]))}. ` : '') +
        (o.distance.unconfirmed ? OLD_VALUE : '') +
        `In cielo copre circa ${it(o.majorArcmin)}′: a questa distanza sono circa ${lyText(pc * o.majorArcmin / 60 * RAD)}.`);
      if (o.distance.ref) res.sources.push(`Distanza: ${o.distance.ref}`);
    }
    if (o.note) { add('nota', o.note.title, o.note.text); res.sources.push(o.note.ref); }
    return res;
  }

  /* ---------------- Ammassi globulari ---------------- */

  function analyzeGlobular(o, input) {
    const { img, wcs } = input;
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    const hPx = wcs.arcsecToPixels(o.halfArcmin * 60); const cPx = wcs.arcsecToPixels(o.coreArcmin * 60);
    if (!inside(c, img) || hPx < T.minRadiusPx / 2 || !GALAXY.isVisible({ raDeg: o.raDeg, decDeg: o.decDeg, majorArcmin: o.halfArcmin * 2 }, input)) return null;
    const pc = o.kpc * 1000; const size = (arcmin) => lyText(pc * arcmin / 60 * RAD);
    const res = result(o, ['Harris 1996, AJ 112, 1487 (edizione 2010): distanza, raggi, metalli']);
    nameAndRing(res, o, o.halfArcmin, 'Ammasso globulare', img, wcs, []);
    const k = Math.SQRT1_2 * hPx;
    res.layers.membri.push({ type: 'label', x: c.x + k + 10, y: c.y + k + 10, left: { x: c.x - k - 10, y: c.y + k + 10 }, tone: 'nome', title: 'metà della luce', subtitle: `raggio ${it(o.halfArcmin, 1)}′ · ${size(o.halfArcmin)}` });
    if (cPx >= 4) {
      res.layers.membri.push({ type: 'circle', x: c.x, y: c.y, r: cPx, color: COLORS.ring, main: true });
      if (cPx >= 12) {
        // La scritta sta fuori dal cerchio tratteggiato: una linea la unisce al nucleo.
        const left = c.x - hPx > img.width * 0.24; const s = left ? -1 : 1;
        res.layers.membri.push({ type: 'schema', color: COLORS.ring, parts: [{ pts: [c.x + s * cPx, c.y, c.x + s * (hPx + 6), c.y], width: 1 }] });
        res.layers.membri.push({ type: 'label', x: c.x + hPx + 10, y: c.y, left: { x: c.x - hPx - 10, y: c.y }, side: left ? 'left' : '', tone: 'nucleo', title: 'nucleo', subtitle: `raggio ${it(o.coreArcmin, 1)}′ · ${size(o.coreArcmin)}` });
      }
    }
    res.refs.push({ text: labelOf(o), x: c.x, y: c.y, r: Math.max(20, hPx * 1.3) });

    const add = (key, title, text) => res.report.push({ key, title, text });
    add('cosa', 'Cos\'è', `${fullName(o)}. Un ammasso globulare: da decine di migliaia a milioni di stelle molto vecchie, legate dalla gravità in una sfera. Quasi tutti sono tra gli oggetti più antichi della Galassia.`);
    add('centro', 'Perché è così fitto al centro', (cPx >= 4 ? `Il cerchio giallo è il nucleo, la parte più fitta: ${size(o.coreArcmin)} di raggio. ` : '') +
      `Il cerchio tratteggiato, di ${size(o.halfArcmin)} di raggio, racchiude metà della luce di tutto l'ammasso. L'altra metà è sparsa in una zona molto più grande. ` +
      'Nei continui incontri ravvicinati le stelle si scambiano energia: le più massicce rallentano e scendono verso il centro, le più leggere si allontanano.' +
      (o.collapsed ? ' Qui il processo è andato fino in fondo: il nucleo è collassato e la densità continua a crescere fino al centro.' : ''));
    const C = input.colors;
    let col = C.starColors ? 'Le stelle più brillanti e arancioni sono giganti rosse. '
      : `${C.mode === 'none' && !C.key ? 'Non è indicato come è stata ripresa la foto' : 'In questa foto i colori delle stelle non sono quelli naturali'}, quindi a.l. arcana lucis non li interpreta. In una foto a colori naturali le stelle più brillanti sono arancioni: sono giganti rosse. `;
    if (o.feh !== null) {
      col += o.feh > -0.8 ? 'In un ammasso ricco di metalli come questo anche le stelle che bruciano elio nel nucleo sono in genere rossastre.'
        : 'Se ne vedi di azzurre, non sono giovani: sono quasi sempre stelle vecchie che bruciano elio nel nucleo (ramo orizzontale).';
    }
    add('colori', 'Stelle arancioni e azzurre', col + (img.linear || !C.starColors ? '' : ' Su una foto elaborata i colori sono indicativi.'));
    if (o.feh !== null) {
      const pct = 100 * 10 ** o.feh;
      const age = o.feh <= -1.7 ? 'circa 12,5 miliardi di anni' : o.feh >= -1 ? 'circa 11 miliardi di anni' : 'tra circa 11 e 12,5 miliardi di anni';
      add('eta', o.feh > -0.8 ? 'Quanto è antico' : 'Un fossile della Galassia', `Contiene circa il ${it(sig(pct, pct < 10 ? 1 : 2), 1)}% dei metalli del Sole ([Fe/H] = ${it(o.feh, 2).replace('-', '−')})${o.feh > -0.8 ? '. Per un globulare sono molti: si formò in una zona dove molte stelle avevano già arricchito il gas.' : ': si formò quando poche generazioni di stelle avevano arricchito il gas.'} ` +
        `I globulari con una composizione simile hanno in media ${age}, con un'incertezza di 1,5–2 miliardi.`);
      res.sources.push('Età tipiche: VandenBerg et al. 2013, ApJ 775, 134');
    }
    add('distanza', 'Quanto è lontano', `Circa ${lyText(pc)} (${it(o.kpc, 1)} kpc) da noi${o.galcenKpc ? ` e ${lyText(o.galcenKpc * 1000)} dal centro della Galassia` : ''}.`);
    return res;
  }

  /* ---------------- Ammassi di galassie ---------------- */

  function analyzeGalaxies(o, input, shown) {
    const { img, wcs } = input;
    const sepDeg = (g) => Math.hypot((((g.raDeg - o.raDeg + 540) % 360) - 180) * Math.cos(o.decDeg * RAD), g.decDeg - o.decDeg);
    const near = shown.filter((g) => sepDeg(g) <= T.maxR500 * o.r500Deg);
    const withV = near.filter((g) => Number.isFinite(g.velKms));
    const mem = withV.filter((g) => Math.abs(g.velKms - o.velKms) <= T.windowSigmas * o.sigmaKms);
    if (mem.length < T.minGalaxies) return null;
    const c = wcs.skyToPixel(o.raDeg, o.decDeg);
    const centre = inside(c, img);
    const isEarly = (g) => /^E|^S0|^SA?B?0/.test(g.hubble || '');
    const what = o.m500 >= 1e14 ? 'Ammasso di galassie' : 'Gruppo ricco di galassie';
    const res = result(o, ['MCXC (Piffaretti et al. 2011, A&A 534, A109): centro, redshift, massa', 'Tipi e velocità delle galassie: OpenNGC, PGC 2003, UZC']);
    const px = (g) => Math.max(img.width / 160, wcs.arcsecToPixels((g.majorArcmin || 0.4) * 30) + img.width / 400);
    nameAndRing(res, o, o.r500Deg * 60, centre ? what : `${what} · qui se ne vede la periferia`, img, wcs, near.map((g) => ({ ...wcs.skyToPixel(g.raDeg, g.decDeg), r: px(g) })));
    const order = mem.slice().sort((a, b) => (b.majorArcmin || 0) - (a.majorArcmin || 0));
    const mainSet = new Set(order.length > T.crowded ? order.slice(0, T.crowded) : order);
    for (const g of mem) { const p = wcs.skyToPixel(g.raDeg, g.decDeg); res.layers.membri.push({ type: 'circle', x: p.x, y: p.y, r: px(g), color: isEarly(g) ? COLORS.early : COLORS.late, zoomOnly: !mainSet.has(g) }); }
    const out = withV.filter((g) => !mem.includes(g));
    for (const g of out) { const p = wcs.skyToPixel(g.raDeg, g.decDeg); res.layers.membri.push({ type: 'circle', x: p.x, y: p.y, r: px(g), color: COLORS.no, dashed: true }); }
    const at = centre ? c : { x: img.width / 2, y: img.height / 2 };
    res.refs.push({ text: o.name, x: at.x, y: at.y, r: Math.min(img.width, img.height) / 2.2 });

    const add = (key, title, text) => res.report.push({ key, title, text });
    add('cosa', 'Cos\'è', `${fullName(o)}. ${o.m500 >= 1e14 ? 'Un ammasso di galassie: galassie tenute insieme dalla gravità. Gli ammassi sono le strutture legate più grandi dell\'universo.' : 'Un gruppo ricco di galassie, tenute insieme dalla gravità: più piccolo di un vero ammasso.'}` +
      (centre ? '' : ' Il suo centro è fuori da questa foto, che ne mostra la periferia.'));
    const unk = near.length - withV.length;
    add('membri', 'Chi ne fa parte', `${mem.length} galassie della foto hanno la velocità dell'ammasso (circa ${it(sig(o.velKms))} km/s, con differenze dovute ai loro moti interni).` +
      (out.length ? ` ${out.length === 1 ? 'Una ha' : out.length + ' hanno'} una velocità troppo diversa: ${out.length === 1 ? 'è allineata' : 'sono allineate'} per caso, davanti o dietro (cerchio grigio tratteggiato).` : '') +
      (unk ? ` Per ${unk === 1 ? 'un\'altra' : 'altre ' + unk} la velocità non è nei cataloghi interni.` : '') +
      (mainSet.size < mem.length ? ` Subito vedi cerchiate le ${mainSet.size} più grandi; ingrandendo la foto compaiono le altre.` : ''));
    const typed = mem.filter((g) => g.hubble);
    if (typed.length >= T.minForTypes) {
      const e = typed.filter(isEarly).length; const f = e / typed.length;
      add('tipi', 'Che galassie sono, e perché', `${e} su ${typed.length} di tipo noto sono ellittiche o lenticolari (arancione), le altre sono spirali o irregolari (azzurro). ` +
        (f >= 0.6 ? 'Negli ammassi è normale: il gas caldo che riempie lo spazio tra le galassie strappa alle spirali il gas freddo, e gli incontri ne cambiano la forma. Senza gas freddo non nascono più stelle.'
          : 'Al centro degli ammassi dominano le ellittiche e le lenticolari; le spirali, ancora ricche di gas freddo, resistono soprattutto verso la periferia o negli ammassi ancora in formazione.'));
    }
    let mass = `La massa totale entro il raggio R500${centre ? ' (linea tratteggiata)' : ''} è circa ${it(sig(o.m500 / 1e12))} mila miliardi di volte quella del Sole. Negli ammassi di solito le stelle ne sono solo pochi centesimi e il gas caldo circa un decimo: il resto è materia oscura.`;
    if (mem.length >= T.minForSigma) {
      const mu = mem.reduce((s, g) => s + g.velKms, 0) / mem.length;
      const sd = Math.sqrt(mem.reduce((s, g) => s + (g.velKms - mu) ** 2, 0) / (mem.length - 1));
      mass += ` Si capisce anche dai moti: le velocità delle galassie qui variano di circa ${it(Math.round(sd / 50) * 50)} km/s attorno alla media, troppo perché bastino le stelle a trattenerle.`;
    }
    if (o.coma) { mass += ' Fu proprio studiando questo ammasso che Fritz Zwicky, nel 1933, parlò di materia oscura.'; res.sources.push('Zwicky 1933, Helvetica Physica Acta 6, 110'); }
    add('massa', 'La massa che non si vede', mass);
    add('distanza', 'Quanto è lontano', o.measured
      ? `Circa ${lyText(o.mpc * 1e6)} (${it(o.mpc, 1)} Mpc), distanza misurata dalle sue galassie ellittiche. Per ammassi così vicini la velocità da sola non basta.`
      : `Circa ${lyText(o.mpc * 1e6)} (${it(sig(o.mpc))} Mpc), dal redshift ${it(o.z, 4)} e dalla legge di Hubble con H₀ = 70 km/s/Mpc.`);
    if (o.distRef) res.sources.push(`Distanza: ${o.distRef}`);
    return res;
  }

  /**
   * @param {Object} input { img, wcs, clusters (main/cluster-catalog.clustersInField),
   *   galaxies (main/local-catalog.galaxiesInField), skip: Set di sigle già spiegate da un altro modello }
   */
  function analyze(input) {
    const { img, wcs, clusters } = input;
    input.colors = input.colors || PAL.describe(PAL.fromLegacy(input.palette || 'rgb'));
    const key = (n) => String(n || '').toUpperCase().replace(/[\s_.-]/g, '');
    const skip = new Set([...(input.skip || [])].map(key));
    const free = (o) => ![o.name, ...o.aliases].some((n) => skip.has(key(n)));
    const out = [];
    // Foto senza stelle (starless): gli ammassi di stelle non si possono riconoscere.
    const starless = input.colors.starless;
    if (!starless) for (const o of (clusters.globular || []).filter(free)) out.push(analyzeGlobular(o, input));
    if (!starless) for (const o of (clusters.open || []).filter(free)) out.push(analyzeOpen(o, input));
    if ((clusters.galaxies || []).length) {
      const shown = (input.galaxies || []).filter((g) => inside(wcs.skyToPixel(g.raDeg, g.decDeg), img) && (g.messier || (g.majorArcmin || 0) * wcs.arcsecToPixels(60) >= T.sureMajorPx || GALAXY.isVisible(g, input)));
      const res = clusters.galaxies.map((o) => analyzeGalaxies(o, input, shown)).filter(Boolean);
      // Più ammassi sovrapposti: si tiene quello con più membri nella foto.
      res.sort((a, b) => b.layers.membri.length - a.layers.membri.length);
      if (res.length) out.push(res[0]);
    }
    return out.filter(Boolean);
  }

  return { THRESHOLDS: T, analyze };
});
