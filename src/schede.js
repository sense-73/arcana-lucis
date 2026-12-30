/**
 * a.l. arcana lucis – src/schede.js
 *
 * Schede di approfondimento: concetti dati per scontati nel report ("stella di tipo B",
 * "galassia Sb") spiegati con uno schema, la parte "Nella tua foto" e le fonti.
 *  - markTerms(): sottolinea i termini nel report (il primo per tipo, in ogni oggetto);
 *  - createDrawer(): la scheda che esce da destra e copre il report, con la linguetta;
 *  - render(): la stessa scheda dentro una pagina (sezione "Approfondimenti");
 *  - glossary(): i termini usati, per il PDF;
 *  - source(): il codice di questo modulo, per il report interattivo HTML.
 *
 * Tutto il modulo sta nella funzione qui sotto, senza dipendenze: l'esportazione la copia
 * com'è dentro la pagina HTML. Gli stili passano da un foglio costruito (adoptedStyleSheets),
 * ammesso dalla politica di sicurezza dell'app che vieta gli stili scritti nella pagina.
 *
 * Contesto (ctx), tutto facoltativo:
 *  { cluster: { name, only, ageYears, pleiadi, stars: [{ bv, mv, n, g, x, y }] },
 *    star: { name, spType }, galaxies: [{ name, hubble }], noMain,   la prima galassia è quella
 *    del report, salvo noMain (ammassi di galassie, sezione "Approfondimenti")
 *    nebulae: [{ name, common, type: hii|pn|snr|rif|osc, candidate, star }], nebulaMain,   la prima è
 *    quella del report solo con nebulaMain
 *    clusters: [{ name, common, type: ap|gl|ga, ly, years }], clusterMain,   come per le nebulose
 *    In galaxies, nebulae e clusters, i è l'indice dell'oggetto nella foto (per onSpot).
 *    colors: { label, mode, pure, lights, starsRgb } }   come è stata ripresa la foto
 */
(function (root, factory) {
  const api = factory();
  api.source = () => `(${factory.toString()})()`;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ALSchede = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (t) => String(t === null || t === undefined ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const it = (x) => String(x).replace('.', ',');
  const andList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);
  let uid = 0;

  /** Numeri casuali ripetibili: lo schema è sempre uguale. */
  function random(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  /* ------------------------------------------------------------------ */
  /* Viste da portare nel PDF o da salvare come immagine                  */
  /* ------------------------------------------------------------------ */
  // share, facoltativo (lo passa solo l'app): { formats, has(chiave), count(), toggle(vista), save(vista, formato),
  // svg(disegno) }. Una vista è { key, kind, topic, title, line, text, list, read, take }, vedi src/report/viste.js.

  const shareHtml = (share) => (share ? `<div class="sk-row sk-share"><button type="button" class="sk-btn sk-add" data-share="pdf"></button><button type="button" class="sk-btn" data-share="img" aria-expanded="false">Salva come immagine</button><span class="sk-mut" aria-live="polite"></span></div><div class="sk-row sk-sizes" role="group" aria-label="Formato dell'immagine" hidden><span class="sk-mut">Formato</span>${share.formats.map(([f, t]) => `<button type="button" class="sk-btn" data-size="${f}">${t}</button>`).join('')}</div>` : '');

  /** Pulsanti di shareHtml: info() li aggiorna, click(pulsante) dice se il clic era per loro. key e shot: la vista di adesso. */
  function sharing(box, share, key, shot) {
    if (!share) return { info: () => {}, click: () => false };
    function info() {
      const b = box.querySelector('[data-share="pdf"]'); if (!b) return; const has = share.has(key()); const n = share.count();
      b.textContent = has ? '✓ Nel report PDF' : '+ Aggiungi al report PDF'; b.setAttribute('aria-pressed', String(has)); b.title = has ? 'Clicca per toglierla dal report' : 'Aggiunge questa vista, com\'è adesso, in fondo al PDF';
      box.querySelector('.sk-share .sk-mut').textContent = n ? `Nel report: ${n === 1 ? 'un approfondimento' : `${n} approfondimenti`}` : '';
    }
    function click(b) {
      const d = b.dataset;
      if (d.share === 'pdf') share.toggle(shot()).then(info);
      else if (d.share === 'img') { const s = box.querySelector('.sk-sizes'); s.hidden = !s.hidden; b.setAttribute('aria-expanded', String(!s.hidden)); }
      else if (d.size) share.save(shot(), d.size);
      else return false;
      return true;
    }
    return { info, click };
  }

  /** Una tela provvisoria dentro la scheda, così eredita il carattere. res: ingrandimento, tall: altezza voluta. */
  function onCopy(box, { res, tall = 0, font }, paint) {
    const c = box.ownerDocument.createElement('canvas'); Object.assign(c, { res, tall }); c.className = 'sk-copy'; c.style.fontSize = `${font}px`; box.append(c);
    try { paint(c); } finally { c.remove(); } return c;
  }

  /** Su carta non si clicca: via le frasi che spiegano come usare il disegno. */
  const printable = (t) => t.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/).filter((p) => !/(^|[^\p{L}])(clicca|gira la|trascina|premi|muovi|cursore|rotella|scegliendo)(?!\p{L})/iu.test(p)).join(' ');
  const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const dotted = (t) => (/[.!?…]$/.test(t) ? t : `${t}.`);

  const CSS = `
.sk-term{display:inline;min-height:0;padding:0;border:0;border-bottom:1px dotted #ffd166;border-radius:0;background:none;color:inherit;font:inherit;text-align:inherit;cursor:pointer}
.sk-term:hover{background:#ffd16622}
.sk-term:focus-visible,.sk :focus-visible,.sk-tab:focus-visible{outline:2px solid #7cc4ff;outline-offset:2px}
.sk{color:#e8ecf4;font-size:calc(12px*var(--tz,1));line-height:1.45;text-align:left}
.sk [hidden],.sk-drawer[hidden]{display:none!important}
.sk p{margin:0 0 8px;color:#e8ecf4;font-size:inherit}
.sk h2:focus-visible{outline:none}.sk h2{font-size:1.15em;margin:0 0 6px;color:#fff;border:0;padding:0}
.sk .sk-mut{color:#9aa4b8}
.sk .sk-lab{color:#9aa4b8;margin:0 0 4px}
.sk svg{display:block;width:100%;height:auto;margin:0 0 6px}
.sk svg text{fill:#c7cede;font-family:inherit;font-size:17px}
.sk svg text.w{fill:#fff}.sk svg text.y{fill:#ffd166}.sk svg text.d{fill:#2a0500}.sk svg text.big{font-size:20px;fill:#e8ecf4}.sk svg text.sm{font-size:15px}.sk svg text.zn{fill:#e8ecf4}
.sk [data-t]{cursor:pointer}.sk svg [data-t]:focus{outline:none}
.sk svg [data-t]:focus-visible text{text-decoration:underline}.sk svg [data-t]:focus-visible .hit{stroke:#7cc4ff}
.sk svg [data-t][aria-pressed="true"] text{text-decoration:underline}
.sk .it{transition:opacity .25s}.sk .dim{opacity:.13}
.sk svg.only .it:not(.mine),.sk svg.none .own{display:none}
.sk-line{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-height:28px;margin:0 0 10px}
.sk-line b{color:#fff;font-size:1.1em}
.sk-btn{display:inline-block;min-height:26px;padding:3px 10px;border:1px solid #3a4660;border-radius:6px;background:transparent;color:#cfe7ff;font:inherit;text-align:center;cursor:pointer}
.sk-btn:hover{border-color:#9aa4b8}
.sk-btn[aria-pressed="true"]{background:#1f3a5c;border-color:#7cc4ff;color:#fff}
.sk-row{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 10px}
.sk-cnt{display:flex;gap:2px;height:26px;margin:0 0 6px;border-radius:6px;overflow:hidden}
.sk-cnt button{display:block;min-width:26px;min-height:0;padding:0 2px;border:0;border-radius:0;color:#0b0f1a;font:inherit;font-weight:600;text-align:center;white-space:nowrap;overflow:hidden;cursor:pointer}
.sk-deep{margin-top:14px}
.sk-text{font-size:1.06em;line-height:1.6}
.sk-text h3{font-size:1.12em;line-height:1.35;margin:20px 0 6px;color:#fff}
.sk-text p,.sk-text li{color:#d5dbe8}
.sk-text b{color:#fff}
.sk-text ul{margin:0 0 10px;padding-left:18px}.sk-text li{margin:0 0 5px}
.sk-text .see{display:block;color:#9aa4b8}
.sk-text [data-k]{margin-left:-11px;padding-left:8px;border-left:3px solid transparent}
.sk-text li[data-k]{margin-left:0;padding-left:0;border-left:0}
.sk-text p.now{border-left-color:#ffd166;background:#ffd1660f}.sk-text li.now{color:#fff;background:#ffd1661c}
.sk .neb .it{transition:none}.sk .neb .dim{opacity:.38}.sk .neb .ring{fill:none;stroke:#2c3552;stroke-width:1.5}
.sk .neb .it[aria-pressed="true"] .ring{stroke:#ffd166;stroke-width:3}.sk svg .neb .it[aria-pressed="true"] text{fill:#ffd166;text-decoration:none}
.sk-how{display:flex;gap:6px;margin:0 0 10px}.sk-how span{flex:1 1 0;min-width:0;padding:6px 8px;border-radius:6px;background:#151c2c;color:#fff}.sk-how i{align-self:center;color:#ffd166;font-style:normal}
.sk-dl{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:0 0 12px}.sk-dl dt{color:#9aa4b8;margin:0}.sk-dl dd{margin:0;color:#e8ecf4}
.sk [data-w]{opacity:.14;transition:opacity .25s}.sk [data-w].on{opacity:1}
.sk-btn[data-chip][aria-pressed="true"]{border-color:#ffd166;color:#ffd166}.sk-spot:empty{display:none}
.sk-hint{margin:0 0 12px;color:#9aa4b8}.sk-page .sk-hint{text-align:center;margin-bottom:18px}
.sk-tabs{display:flex;justify-content:center;margin:0 0 12px;border-bottom:1px solid #27324a}
.sk .sk-tabs button{display:block;min-height:0;margin:0 0 -1px;padding:5px 24px;border:0;border-bottom:3px solid transparent;border-radius:0;background:none;color:#9aa4b8;font:inherit;font-size:1.1em;text-align:center;cursor:pointer}
.sk .sk-tabs button:hover{color:#e8ecf4}.sk .sk-tabs button[aria-pressed="true"]{border-color:#ffd166;color:#ffd166}
.sk-key{margin:0 0 16px;padding:9px 13px;border:1px solid #27324a;border-radius:10px;background:#0d1322}
.sk-key b,.sk-key dt{color:#ffd166;font-weight:600}.sk-key dl{display:grid;grid-template-columns:auto 1fr;gap:3px 13px;margin:4px 0 0}.sk-key dt{white-space:nowrap}.sk-key dd{margin:0;color:#d5dbe8}
.sk .sk-step{margin:0 0 7px;text-align:center;color:#c7cede}
.sk-mass{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;margin:0 0 16px}.sk-mass .sk-btn{padding:5px 13px;border-radius:8px;line-height:1.3}
.sk-mass small,.sk-way small{display:block;font-size:.88em;color:#9aa4b8;line-height:1.35}.sk-mass .sk-btn[aria-pressed="true"]{border-color:#ffd166;background:none;color:#ffd166}
.sk-life{container-type:inline-size;margin:0 0 14px}.sk-way{display:flex;align-items:flex-start;justify-content:center}
.sk .sk-way button{display:block;flex:1 1 0;min-width:0;max-width:170px;min-height:0;padding:0;border:0;border-radius:12px;background:none;color:inherit;font:inherit;text-align:center;cursor:pointer}
.sk-way canvas{box-sizing:border-box;display:block;width:100%;max-width:150px;height:auto;margin:0 auto 4px;border:2px solid transparent;border-radius:12px}
.sk-way button:hover canvas{border-color:#3a4660}.sk-way button[aria-pressed="true"] canvas{border-color:#ffd166}
.sk-way b{display:block;color:#fff;font-weight:600;line-height:1.3}.sk-way button[aria-pressed="true"] b{color:#ffd166}
.sk-way i{flex:0 0 14px;margin-top:46px;text-align:center;font-style:normal;color:#7b88a6;font-size:18px;line-height:1.4}.sk-way i::before{content:"→"}
@container (max-width:500px){.sk-way{flex-direction:column;align-items:stretch}.sk .sk-way button{display:flex;align-items:center;gap:12px;flex:none;max-width:none;text-align:left}.sk-way canvas{flex:none;width:76px;margin:0}.sk-way i{flex:none;width:76px;margin:0;line-height:1.1}.sk-way i::before{content:"↓"}}
.sk-fig{margin:14px 0 18px;padding:14px;border:1px solid #27324a;border-radius:12px;background:#0b101c}.sk .sk-fig h4{margin:0 0 8px;color:#fff;font-size:1.08em;font-weight:600;text-align:center}
.sk-fig canvas{display:block;width:100%;height:auto;border-radius:10px}.sk .sk-leg{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 14px;margin:0 0 9px;font-size:.92em}
.sk-leg i{display:inline-block;width:11px;height:11px;margin-right:5px;border-radius:50%;vertical-align:-1px}.sk-leg .f-p{background:#ff7a4d}.sk-leg .f-n{background:#7fa6e8}.sk-leg .f-e{background:#ffe08a}.sk-leg .f-v{background:#9fe8d8}.sk-leg .f-g{color:#ffe08a}
.sk .sk-say{min-height:4.6em;margin:0 0 9px;color:#d5dbe8;text-align:center}.sk-say b{display:block;color:#ffd166}.sk .sk-tall{min-height:6.9em}.sk-row.sk-mid{justify-content:center}.sk .sk-main{border-color:#ffd166;color:#ffd166}.sk-fig .sk-btn:disabled{opacity:.4;cursor:default}
.sk .sk-cen{text-align:center}.sk-onion{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:0 0 12px}.sk-onion>svg{flex:1 1 230px;min-width:0;max-width:320px;height:auto;margin:0 auto}.sk-onion .lay{cursor:pointer}.sk-lays{flex:1 1 230px;min-width:0}
.sk .sk-lays button{display:grid;grid-template-columns:14px 1fr auto;gap:9px;align-items:center;width:100%;min-height:0;padding:4px 9px;border:1px solid transparent;border-radius:8px;background:none;color:#e8ecf4;font:inherit;text-align:left;cursor:pointer}
.sk .sk-lays button:hover{background:#151d30}.sk .sk-lays button[aria-pressed="true"]{border-color:#ffd166;color:#ffd166}.sk-lays small{color:#9aa4b8;font-size:.92em}.sk-lays svg{width:14px;height:14px}
.sk-times{border-collapse:collapse;margin:0 0 12px}.sk-times th,.sk-times td{padding:4px 22px 4px 0;border-bottom:1px solid #27324a;text-align:left}.sk-times th{color:#9aa4b8;font-weight:400}
.sk-now{margin:0 0 12px;padding-top:11px;border-top:1px solid #27324a}.sk .sk-now h3{margin:0 0 4px;color:#fff;font-size:1.15em}
.sk .sk-link{display:inline;min-height:0;padding:0;border:0;border-bottom:1px solid #7cc4ff80;border-radius:0;background:none;color:#7cc4ff;font:inherit;text-align:inherit;cursor:pointer}.sk .sk-link:hover{background:#7cc4ff22}
.sk .sk-back{position:sticky;top:6px;z-index:2;margin:0 0 10px;border-color:#7cc4ff80;background:#0d1322;color:#7cc4ff}
.sk-far{display:block;width:100%;margin:0 0 10px}.sk-pick{max-width:100%;appearance:auto}.sk-pick option{background:#10162a;color:#e8ecf4}.sk-absent{flex-basis:100%;margin:0}.sk-looks{display:flex;gap:4px;margin-bottom:4px}.sk .sk-btn.sk-go{border-color:#ffd166;color:#ffd166}.sk-ref{align-self:center;margin:0 2px 0 8px}.sk-slide-row{display:flex;align-items:center;gap:12px;margin:0 0 12px}.sk-slide-row[hidden]{display:none}.sk-slide-row.sk-wide span,.sk-par .sk-slide-row span{min-width:8.6em}.sk-slide-row output{flex:none;min-width:3.6em;text-align:right;color:#ffd166;font-variant-numeric:tabular-nums}.sk-slide-row output[hidden]{display:none}.sk-par[hidden]{display:none}.sk .sk-par-say{margin:0 0 8px;min-height:1.5em}.sk-par-say b,.sk-par-sum b{color:#ffd166;font-weight:600}.sk-formula{display:flex;flex-wrap:wrap;gap:8px 26px;align-items:center;justify-content:space-between;margin:10px 0 12px;padding:10px 14px;border:1px solid #27324a;border-radius:10px;background:#121a2b}.sk-formula span{display:inline-flex;flex-direction:column;vertical-align:middle;text-align:center}.sk-formula i{padding:0 8px;font-style:normal}.sk-formula i:first-child{border-bottom:1px solid #e8ecf4}.sk-slide-row span{flex:none}.sk-slide-row input{flex:1;min-width:0;height:28px;accent-color:#ffd166}.sk .sk-now p{margin:0 0 6px}.sk .sk-key p{margin:3px 0 0;color:#d5dbe8}
.sk-row[hidden]{display:none}.sk-share{align-items:center}.sk .sk-add{background:#1f4069;border-color:#5b9ddb;color:#fff}.sk .sk-add[aria-pressed="true"]{background:#14382c;border-color:#3fae7d;color:#c9f5df}.sk-sizes{align-items:center}.sk-still *{transition:none!important}.sk-copy{position:fixed;left:-9999px;top:0;pointer-events:none}.sk-off{position:fixed;left:-3000px;top:0;width:640px;font-size:14px}.sk-spec{position:relative;margin:0 0 10px}.sk-spec canvas,.sk-zoom canvas{display:block;width:100%}.sk .sk-zoom p{margin:4px 0 10px}.sk-lead{min-height:2.9em}
.sk .sk-lb{position:absolute;display:block;min-height:0;padding:2px 6px;border:0;border-radius:6px;background:none;color:#c7cede;font:inherit;white-space:nowrap;cursor:pointer;text-decoration:underline dotted #7b88a6;text-underline-offset:3px}.sk .sk-lb:hover{color:#fff}.sk .sk-lb[aria-pressed="true"]{background:#ffd16626;color:#ffd166}
.sk-page{max-width:620px;font-size:calc(13px*var(--tz,1))}
.sk-host{position:relative}
.sk-host.sk-has{padding-right:34px}
.sk-drawer{position:absolute;inset:0;z-index:4;overflow:clip;pointer-events:none;line-height:1.45}
.sk-slide{position:sticky;top:0;display:flex;height:100%;max-height:100vh;transform:translateX(calc(100% - 25px));transition:transform .28s ease}
.sk-drawer.on .sk-slide{transform:none;background:#0b101c;pointer-events:auto}
.sk-in{flex:1 1 0;min-width:0;visibility:hidden;border-left:1px solid #3a4660;background:#0b101c;transition:visibility .28s}
.sk-drawer.on .sk-in{visibility:visible;pointer-events:auto}
.sk-box{box-sizing:border-box;container-type:inline-size;height:100%;overflow-y:auto;padding:4px 16px 14px;outline:none}
.sk-box>*{max-width:calc(760px*var(--tz,1))}.sk-box svg{max-width:100%}
@container (max-width:430px){.sk svg text{font-size:21px}.sk svg text.big{font-size:23px}.sk svg text.sm{font-size:16px}.sk svg text.ax{font-size:17px}.sk svg .fine{display:none}}
.sk-tab{pointer-events:auto;flex:none;align-self:center;display:block;width:25px;min-height:0;padding:12px 3px;border:1px solid #3a4660;border-right:0;border-radius:8px 0 0 8px;background:#151c2c;color:#ffd166;font:inherit;font-size:12px;line-height:1.3;writing-mode:vertical-rl;text-align:center;cursor:pointer}
.sk-tab:hover{border-color:#ffd166}
@media (max-width:1000px){.sk-drawer{position:fixed;z-index:45;left:auto;width:min(420px,100vw)}.sk-box{padding-top:12px}}
@media (max-width:760px),(max-height:500px) and (pointer:coarse){.sk-drawer{width:100%}.sk-box{overscroll-behavior:contain;padding-bottom:40px}.sk-drawer.on .sk-slide{flex-direction:column}.sk-drawer.on .sk-tab{align-self:stretch;width:auto;padding:12px 16px;border:0;border-bottom:1px solid #3a4660;border-radius:0;writing-mode:horizontal-tb;font-size:15px;text-align:right}.sk-drawer.on .sk-in{min-height:0;border-left:0}.sk .sk-btn{min-height:40px;padding:6px 14px}.sk-cnt{height:36px}.sk .sk-tabs button{padding:10px 15px;white-space:nowrap}}
@media (prefers-reduced-motion:reduce){.sk .it,.sk-in,.sk-slide{transition:none}}`;

  function installCss(doc) {
    if (doc.__skCss) return;
    doc.__skCss = true;
    try {
      const s = new doc.defaultView.CSSStyleSheet();
      s.replaceSync(CSS);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, s];
    } catch (_) {
      const el = doc.createElement('style'); el.textContent = CSS; doc.head.append(el);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tipi di stelle                                                      */
  /* ------------------------------------------------------------------ */

  // Ascissa: colonna del tipo spettrale più il sottotipo (B5 = 1,5; G2 = 4,2), cioè la temperatura.
  const CLASSES = 'OBAFGKM';
  // [temperatura, colore] in breve; CLASS_LONG serve al glossario del PDF.
  const CLASS_TEXT = { O: ['oltre 30.000 K', 'azzurre'], B: ['10.000–30.000 K', 'bianco-azzurre'], A: ['7.500–10.000 K', 'bianche'], F: ['6.000–7.500 K', 'bianco-gialle'], G: ['5.200–6.000 K', 'gialle, come il Sole'], K: ['3.700–5.200 K', 'arancioni'], M: ['sotto 3.700 K', 'rosse'] };
  const CLASS_LONG = {
    O: 'oltre 30.000 K. Azzurre, rarissime, vivono pochi milioni di anni. Accendono le grandi regioni HII.',
    B: 'da 10.000 a 30.000 K. Bianco-azzurre e molto luminose, come Rigel.',
    A: 'da 7.500 a 10.000 K. Bianche, come Sirio e Vega.',
    F: 'da 6.000 a 7.500 K. Bianco-giallastre, come Procione.',
    G: 'da 5.200 a 6.000 K. Giallastre. Il Sole è una G2.',
    K: 'da 3.700 a 5.200 K. Arancioni. Possono essere nane più piccole del Sole o giganti come Arturo.',
    M: 'sotto i 3.700 K. Rossastre. Le nane M sono le stelle più comuni, ma sono così deboli che a occhio nudo non se ne vedono.'
  };
  const ZONE_SHORT = { SP: 'trasformano idrogeno in elio', RG: 'gonfie, fredde e luminose', SG: 'massicce, verso la fine della vita', WD: 'nuclei rimasti, grandi come la Terra' };
  const ZONE_TEXT = {
    SP: ['Sequenza principale', 'la fascia delle stelle che trasformano idrogeno in elio nel nucleo. Il Sole è qui.'],
    RG: ['Giganti', 'hanno finito l\'idrogeno nel nucleo e si sono gonfiate. Fredde in superficie, ma enormi e quindi luminose.'],
    SG: ['Supergiganti', 'stelle massicce verso la fine della vita. Alcune esploderanno come supernove.'],
    WD: ['Nane bianche', 'il nucleo rimasto di stelle come il Sole. Grandi circa come la Terra, quindi deboli anche quando sono calde.']
  };
  // Nome, colonna (tipo spettrale), magnitudine assoluta visuale, descrizione, raggio (Sole = 1), zona.
  const FAMOUS = [
    ['Naos', 0.4, -6.2, 'supergigante O4', 13.5, 'SG'], ['Rigel', 1.8, -7.8, 'supergigante B8', 74, 'SG'],
    ['Betelgeuse', 6.2, -5.9, 'supergigante M2, variabile', 760, 'SG'], ['Aldebaran', 5.5, -0.6, 'gigante K5', 45, 'RG'],
    ['Arturo', 5.15, -0.3, 'gigante K1,5', 25, 'RG'], ['Sirio', 2.1, 1.4, 'sequenza principale, A1', 1.7, 'SP'],
    ['Procione', 3.5, 2.7, 'sta lasciando la sequenza principale, F5', 2, 'SP'], ['Sole', 4.2, 4.83, 'sequenza principale, G2', 1, 'SP'],
    ['61 Cygni A', 5.5, 7.5, 'nana arancione, K5', 0.67, 'SP'], ['Proxima', 6.55, 15.6, 'nana rossa, M5,5', 0.15, 'SP'],
    ['Sirio B', 1.15, 11.2, 'nana bianca', 0.008, 'WD']
  ];
  const FAMOUS_LABEL = { Naos: [1, -14], Rigel: [1, 5], Betelgeuse: [0, 6], Aldebaran: [1, 5], Arturo: [0, 36], Sirio: [-1, 24], Procione: [1, -13], Sole: [1, -14], '61 Cygni A': [1, 26], Proxima: [-1, 4], 'Sirio B': [-1, -4] };

  // Limiti di colore (B−V) tra i tipi, per le stelle di sequenza principale; per le giganti la
  // stessa temperatura corrisponde a colori un po' diversi.
  const DWARF_BV = [[-0.4, 0], [-0.3, 1], [0, 2], [0.3, 3], [0.58, 4], [0.81, 5], [1.4, 6], [2.1, 7]];
  const GIANT_BV = [[0.65, 4], [0.86, 4.5], [0.94, 4.8], [1, 5], [1.16, 5.2], [1.5, 5.5], [1.57, 6], [1.65, 6.6]];
  function interp(tab, x) {
    let i = 0;
    while (i < tab.length - 2 && x > tab[i + 1][0]) i++;
    const u = (x - tab[i][0]) / (tab[i + 1][0] - tab[i][0]);
    return tab[i][1] + (tab[i + 1][1] - tab[i][1]) * u;
  }
  const columnOf = (s) => Math.max(0.05, Math.min(6.95, interp(s.g ? GIANT_BV : DWARF_BV, s.bv)));
  const classAt = (u) => CLASSES[Math.min(6, Math.floor(u))];
  // Sequenza principale: magnitudine assoluta visuale e raggio per colonna (valori tipici).
  const MS_MV = [[0, -6], [0.5, -5.5], [1, -4], [1.5, -1.1], [2, 0.9], [2.5, 1.9], [3, 2.7], [3.5, 3.5], [4, 4.4], [4.5, 5.1], [5, 5.9], [5.5, 7.3], [6, 8.8], [6.3, 11], [6.6, 15.8], [7, 18]];
  const MS_R = [[0, 13], [1, 7], [1.5, 3.6], [2, 2.1], [3, 1.6], [4, 1.1], [5, 0.85], [6, 0.58], [6.3, 0.3], [6.6, 0.15], [7, 0.1]];
  // Colori accentuati per colonna.
  const RAMP = [[0, 90, 140, 255], [1.5, 140, 178, 255], [2.4, 205, 220, 255], [3.3, 250, 250, 255], [4.2, 255, 240, 170], [4.9, 255, 214, 95], [5.5, 255, 160, 60], [6.1, 255, 105, 50], [7, 255, 55, 35]];
  function tint(u, white = 0) {
    let i = 0;
    while (i < RAMP.length - 2 && u > RAMP[i + 1][0]) i++;
    const k = Math.max(0, Math.min(1, (u - RAMP[i][0]) / (RAMP[i + 1][0] - RAMP[i][0])));
    return `rgb(${[1, 2, 3].map((j) => { const v = RAMP[i][j] + (RAMP[i + 1][j] - RAMP[i][j]) * k; return Math.round(v + (255 - v) * white); })})`;
  }

  /** "O6.5III", "B0.5V", "K5" → colonna; null se non è un tipo da O a M. */
  function parseSpectral(t) {
    const m = /^\s*([OBAFGKM])(\d(?:\.\d)?)?/.exec(String(t || ''));
    return m ? { cls: m[1], u: CLASSES.indexOf(m[1]) + (m[2] ? Number(m[2]) / 10 : 0.5) } : null;
  }

  const countBy = (list, f) => list.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
  const starsN = (n) => `${n} ${n === 1 ? 'stella' : 'stelle'}`;

  /**
   * "Approfondisci" delle stelle: un testo da leggere di seguito, ogni concetto prepara il
   * successivo. data-k lega i paragrafi alle voci del diagramma. Testo approvato da Enrico.
   */
  const STAR_TEXT = `
<h3>1. Perché le stelle hanno colori diversi</h3>
<p>Se scaldi un pezzo di ferro, prima diventa rosso, poi arancione, poi quasi bianco. Con le stelle succede lo stesso: il colore dice quanto è calda la superficie. Le rosse sono le più "fredde", intorno ai 3.000 gradi. Il Sole è a circa 5.500. Le azzurre superano i 10.000.</p>
<p>Gli astronomi le dividono in sette famiglie, dalla più calda alla più fredda: <b>O, B, A, F, G, K, M</b>. Le lettere non sono iniziali di nulla: vengono da un vecchio catalogo in ordine alfabetico, riordinato quando si capì che contava la temperatura. A distinguerle sono le <button type="button" class="sk-link" data-to="spettro" data-sel="star">righe scure della loro luce</button>.</p>
<p>Nel diagramma le temperature sono in kelvin (K): a questi valori sono quasi uguali ai gradi Celsius.</p>
<h3>2. Le sette famiglie</h3>
<p>Durata e frequenza valgono per le stelle nella fase adulta, spiegata al punto 4.</p>
<p data-k="O"><b>O, azzurre, oltre 30.000 gradi.</b> Le più calde, luminose e rare: circa una stella ogni tre milioni. Bruciano così in fretta da durare solo 3 o 4 milioni di anni. Perciò dove ne vedi una, lì sono nate stelle da poco. <span class="see">Da cercare: la più brillante del Trapezio, che accende la <button type="button" class="sk-link" data-to="nebulose" data-sel="hii">Nebulosa di Orione</button>.</span></p>
<p data-k="B"><b>B, bianco-azzurre, da 10.000 a 30.000 gradi.</b> Ancora molto luminose e poco comuni, una su 800 circa. Vivono da una decina a qualche centinaio di milioni di anni, secondo la massa. <span class="see">Da cercare: Rigel, Spica e <button type="button" class="sk-link" data-to="ammassi" data-sel="ap">le Pleiadi</button> più brillanti.</span></p>
<p data-k="A"><b>A, bianche, da 7.500 a 10.000 gradi.</b> Arrivano a mezzo miliardo di anni, le più leggere a un miliardo e mezzo. Molte delle stelle che spiccano a occhio nudo sono di questo tipo. <span class="see">Da cercare: Sirio e Vega.</span></p>
<p data-k="F"><b>F, bianco-gialle, da 6.000 a 7.500 gradi.</b> Poco più calde e massicce del Sole, durano fra 3 e 5 miliardi di anni. <span class="see">Da cercare: Procione e la Polare.</span></p>
<p data-k="G"><b>G, giallastre, da 5.200 a 6.000 gradi.</b> La famiglia del Sole, che in tutto vivrà circa 10 miliardi di anni ed è a metà strada. <span class="see">Da cercare: il Sole, naturalmente, e Alfa Centauri A.</span></p>
<p data-k="K"><b>K, arancioni, da 3.700 a 5.200 gradi.</b> Più piccole e tranquille del Sole, resistono da 15 a 35 miliardi di anni: più dell'età dell'universo, che ne ha 13,8. <span class="see">Da cercare: 61 Cygni. Anche Arturo e Aldebaran sono K, ma giganti: lo vediamo tra poco.</span></p>
<p data-k="M"><b>M, rosse, sotto i 3.700 gradi.</b> Le più comuni: tre stelle su quattro. Eppure nessuna nana rossa si vede a occhio nudo, tanto sono deboli. Consumano così poco che possono durare centinaia di miliardi di anni. <span class="see">Da cercare: Proxima Centauri, con il telescopio.</span></p>
<h3>3. Nane, giganti e supergiganti</h3>
<p>Il colore dice quanto una stella è calda, <b>non quanto è grande</b>. Proxima e Betelgeuse sono tutte e due rosse, ma Proxima è larga un settimo del Sole e Betelgeuse circa 760 volte il Sole.</p>
<p>Per questo alla lettera si aggiungono un numero e una cifra romana. Il Sole è <b>G2 V</b>:</p>
<ul><li><b>G</b> è la famiglia;</li><li><b>2</b> è la posizione nella famiglia: 0 la più calda, 9 la più fredda;</li><li><b>V</b> è la taglia: V stella normale, detta anche nana, III gigante, I supergigante.</li></ul>
<h3>4. La massa decide tutto</h3>
<p>Una stella brilla perché nel suo centro trasforma idrogeno in elio. Più è massiccia, più il centro è caldo e compresso, e più in fretta consuma. Ha più carburante, ma lo spreca: per questo le più grosse muoiono per prime.</p>
<p data-k="RG">Finito l'idrogeno nel centro, la stella si gonfia, la superficie si raffredda e diventa una <b>gigante</b>. Il seguito dipende ancora dalla massa:</p>
<ul><li data-k="WD"><b>Stelle come il Sole:</b> perdono gli strati esterni e lasciano una <b>nana bianca</b>, grande circa come la Terra.</li><li data-k="SG"><b>Stelle oltre circa 8 volte il Sole:</b> diventano <b>supergiganti</b> e in genere esplodono come <b>supernove</b>.</li></ul>
<p>Tutta la storia, dalla nascita a ciò che resta, è nella scheda <button type="button" class="sk-link" data-tab="vita">Vita</button>.</p>
<h3>5. Come leggere il diagramma</h3>
<p>A sinistra ci sono le stelle calde, a destra le fredde. In alto le luminose, in basso le deboli.</p>
<ul><li data-k="SP"><b>La fascia diagonale</b> è la sequenza principale: le stelle adulte, che bruciano idrogeno.</li><li><b>In alto a destra</b> ci sono le giganti. Sono fredde ma luminose, e c'è un solo modo per riuscirci: essere enormi.</li><li><b>In basso a sinistra</b> ci sono le nane bianche: calde ma deboli, quindi minuscole.</li></ul>`;

  // Oltre questa età (anni) anche le stelle più leggere della famiglia si sono spente.
  const GONE_AFTER = [['O', 2e7], ['B', 4.5e8], ['A', 2.5e9]];

  /** Il testo di "Approfondisci", con l'ultima parte scritta per la foto. */
  /** Anni luce arrotondati a due cifre: la misura non permette di più. */
  const lightYears = (ly) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, ly))) - 1); return (Math.round(ly / p) * p).toLocaleString('it-IT', { useGrouping: ly >= 1000 }); };
  const DUST_NOTE = 'La polvere tra noi e una stella ne arrossa la luce: anche nel catalogo può sembrare più fredda di com\'è.';

  function starText({ cl, fd, n, age, ageIt, gi, odd, total, star }) {
    let last = '';
    if (fd) {
      const parts = CLASSES.split('').filter((c) => n[c]).map((c) => `${n[c]} di tipo ${c}`);
      last += `<p>${total === 1 ? 'Nel diagramma c\'è una sola stella della tua foto' : `Nel diagramma ci sono ${total} stelle della tua foto`}${total === 1 ? `, di tipo ${CLASSES.split('').find((c) => n[c])}` : `: ${andList(parts)}`}. ${fd.gaia ? 'Sono le più brillanti tra quelle con una distanza affidabile.' : ''}</p>` +
        (total === 1 ? '' : '<p>Non sono nate insieme, come invece quelle di un ammasso: alcune sono vicine, altre lontanissime. Il diagramma non dice quindi un\'età comune, ma mostra un campione della Via Lattea.</p>') +
        (gi ? `<p>${gi === 1 ? 'Una è una gigante' : `${gi} sono giganti`}. Sono rare, ma si vedono da molto lontano: per questo in una foto ce ne sono più di quante ci si aspetti. Alle nane M succede il contrario: sono le più comuni, ma quasi tutte troppo deboli. Dove la polvere è molta, qualche stella calda arrossata può finire per errore tra le giganti.</p>` : '');
    }
    if (cl) {
      const parts = CLASSES.split('').filter((c) => n[c]).map((c) => `${n[c]} di tipo ${c}`);
      last += `<p>Le stelle di un ammasso sono nate insieme, quindi sono coetanee. Nella tua foto, con un colore misurato, ${total === 1 ? 'ce n\'è una sola' : `ce ne sono ${total}`}: ${andList(parts)}.</p>`;
      const gone = age ? GONE_AFTER.filter(([c, t]) => !n[c] && age > t).map(([c]) => c) : [];
      const late = age ? GONE_AFTER.filter(([c, t]) => n[c] && age > t).map(([c]) => c) : [];
      if (gone.length) {
        last += `<p>${gone.length === 1 ? `Le ${gone[0]}` : `Le stelle ${andList(gone)}`} mancano: a ${ageIt} di anni si sono già spente.${gone.length === 1 && n.B && !late.includes('B') ? ' Le B più leggere invece resistono ancora.' : ''} È così che si data un ammasso: <b>si guarda quali stelle non ci sono più</b>.</p>`;
      } else if (age && age <= 2e7) {
        last += `<p>L'ammasso ha circa ${ageIt} di anni: per una stella è pochissimo. ${n.O ? 'Per questo ci sono ancora stelle O, le prime a spegnersi.' : 'Le O però sono così rare che in molti ammassi non ce n\'è nessuna.'}</p>`;
      }
      if (late.length) last += `<p>Ci sono però stelle di tipo ${andList(late)}, che a questa età dovrebbero essersi spente. Possono essere stelle ringiovanite, che hanno preso materia da una compagna o si sono fuse con lei; oppure stelle estranee, allineate per caso.</p>`;
      if (gi) last += `<p>${gi === 1 ? 'Una è già diventata una gigante' : `${gi} sono già diventate giganti`}: ${gi === 1 ? 'ha' : 'hanno'} finito l'idrogeno nel centro.</p>`;
      if ((n.K || 0) + (n.M || 0) - gi < total * 0.3) last += '<p>Le nane K e M sembrano poche, ma non lo sono: quasi tutte sono troppo deboli per il catalogo, che si ferma alla magnitudine 11,8.</p>';
      if (odd) last += `<p>${odd === 1 ? 'Una stella fredda sta' : `${odd} stelle fredde stanno`} sopra la fascia, fuori posto: il colore può essere misurato male, oppure sono allineate per caso con l'ammasso.</p>`;
    }
    if (!cl && star) {
      const p = parseSpectral(star.spType); const sub = /^\s*[OBAFGKM](\d(?:\.\d)?)/.exec(star.spType);
      const lum = /(?:^|[^IVX])(IV|V|I{1,3})(?![IVX])/.exec(String(star.spType).replace(/^\s*[OBAFGKM][\d.]*/, ' '));
      const sizeName = lum && { I: 'supergigante', II: 'gigante brillante', III: 'gigante', IV: 'sottogigante, a metà tra normale e gigante', V: 'stella normale' }[lum[1]];
      last += `<p>La stella citata nel report è ${esc(star.name)}, di tipo <b>${esc(star.spType)}</b>. Vuol dire:</p><ul><li><b>${p.cls}</b> è la famiglia;</li>` +
        (sub ? `<li><b>${it(sub[1])}</b> è la posizione nella famiglia, da 0 (la più calda) a 9;</li>` : '') + (sizeName ? `<li><b>${lum[1]}</b> è la taglia: ${sizeName}.</li>` : '') + '</ul>' +
        (p.cls === 'O' ? '<p>Una stella così calda emette moltissima luce ultravioletta: è quella che accende il gas delle nebulose.</p>' : '');
    }
    return `<div class="sk-text">${STAR_TEXT}${last ? `<h3>6. Che cosa raccontano le stelle della tua foto</h3>${last}` : ''}` +
      `<h3>Due avvertenze</h3><p>I tipi vengono dai cataloghi, non dai colori della foto, che dipendono dall'elaborazione. Nel diagramma le grandezze sono compresse, e le stelline senza nome${cl ? ' e senza cerchio' : ''} sono esempi, non dati.</p></div>`;
  }

  function starCard(ctx) {
    const id = `sk${++uid}`;
    const cl = ctx.cluster && ctx.cluster.stars && ctx.cluster.stars.length ? ctx.cluster : null;
    // Senza un ammasso: le stelle della foto misurate da Gaia (src/models/stelle.js), che non sono nate insieme.
    const fd = !cl && ctx.field && ctx.field.stars.length ? ctx.field : null; const own = cl || fd;
    const mine = own ? own.stars.map((s, i) => { const u = Number.isFinite(s.u) ? s.u : columnOf(s); return { ...s, i, u, cls: classAt(u), z: s.z || (s.g ? 'RG' : 'SP') }; }) : [];
    const cited = !cl && ctx.star ? parseSpectral(ctx.star.spType) : null;
    const px = (u) => 70 + u * 80; const py = (m) => 54 + ((m + 9.5) / 27) * 420;
    const size = (r) => 1.6 + 3.4 * Math.pow(r, 0.41);
    const defs = {}; const rnd = random(11); const jit = () => rnd() + rnd() - 1;
    const grad = (u) => { const k = `${id}c${Math.round(u * 5)}`;
      if (!defs[k]) defs[k] = `<radialGradient id="${k}"><stop offset="0" stop-color="${tint(u, 0.75)}"/><stop offset=".6" stop-color="${tint(u, 0.15)}"/><stop offset="1" stop-color="${tint(u)}"/></radialGradient>` +
        `<radialGradient id="${k}h"><stop offset=".3" stop-color="${tint(u)}" stop-opacity=".5"/><stop offset="1" stop-color="${tint(u)}" stop-opacity="0"/></radialGradient>`;
      return k; };
    const dot = (u, m, r, halo = 2) => { const k = grad(u); const c = `cx="${px(u).toFixed(1)}" cy="${py(m).toFixed(1)}"`;
      return `<circle ${c} r="${(r * halo).toFixed(1)}" fill="url(#${k}h)"/><circle ${c} r="${r.toFixed(1)}" fill="url(#${k})"/>`; };
    const item = (u, z, body, cls = '', extra = '') => `<g class="it ${cls}" data-c="${classAt(u)}" data-z="${z}"${extra}>${body}</g>`;
    const zone = (t, x, y, rot, body = '') => `<g data-t="${t}" role="button" tabindex="0" aria-pressed="false" aria-label="${ZONE_TEXT[t][0]}">${body}<text class="zn" x="${x}" y="${y}" text-anchor="middle"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${ZONE_TEXT[t][0]}</text></g>`;

    let ms = ''; for (let i = 0; i < 150; i++) { const u = 0.25 + 6.33 * (i / 149); ms += item(u, 'SP', dot(u, interp(MS_MV, u) + jit() * 0.6, size(interp(MS_R, u)) * 0.62)); }
    let rg = ''; for (let i = 0; i < 34; i++) { const u = 4.75 + 1.45 * rnd(); rg += item(u, 'RG', dot(u, 1.2 - (u - 4.75) * 1.3 + jit() * 0.8, 3 + (u - 4.75) * 2.6)); }
    let wd = ''; for (let i = 0; i < 34; i++) { const u = 1.1 + 2.8 * rnd(); wd += item(u, 'WD', dot(u, 10.9 + (u - 1.1) * 1.1 + jit() * 0.6, 1.5)); }

    let g = `<path d="M70 46V474H640" fill="none" stroke="#5a6a8c"/>`;
    for (const [m, l] of [[-7.67, '100.000'], [-2.67, '1.000'], [2.33, '10'], [4.83, '1'], [9.83, '0,01'], [14.83, '0,0001']]) g += `<path d="M66 ${py(m).toFixed(1)}H640" stroke="#26304a" stroke-width=".7"/><text class="sm" x="62" y="${(py(m) + 4).toFixed(1)}" text-anchor="end">${l}</text>`;
    g += '<rect class="band" y="42" width="80" height="432" x="0" fill="none" fill-opacity=".16"/>';
    g += zone('SP', 300, 302, 31, ms) + zone('RG', 420, 178, 0, rg) + zone('SG', 400, 92) + zone('WD', 215, 432, 0, wd);
    // Stelle famose, con il nome.
    g += FAMOUS.map(([n, u, m, , r, z]) => { const R = size(r); const x = px(u); const y = py(m); const [dx, dy] = FAMOUS_LABEL[n];
      return item(u, z, dot(u, m, R, R > 30 ? 1.35 : 1.7) + (n === 'Sole' ? `<circle cx="${x}" cy="${y.toFixed(1)}" r="${R + 3}" fill="none" stroke="#fff" stroke-width="1.5"/>` : '') +
        `<circle cx="${x}" cy="${y.toFixed(1)}" r="${Math.max(R, 11).toFixed(1)}" fill="transparent"/><text class="${n === 'Betelgeuse' ? 'd' : 'w'}${['Procione', '61 Cygni A', 'Arturo', 'Sirio B'].includes(n) ? ' fine' : ''}" x="${(x + dx * (R + 7)).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle'}">${n}</text>`,
      n === 'Sole' ? 'sun' : '', ` data-t="*${n}" role="button" tabindex="0" aria-pressed="false" aria-label="${n}"`); }).join('');
    // Stelle della foto: cerchiate di giallo. Raggio indicativo da luminosità e temperatura.
    if (mine.length) {
      const top = mine.filter((s) => s.n).sort((a, b) => a.mv - b.mv)[0];
      const crowd = !!fd && mine.length > 60; // tante stelle: punti piccoli e senza alone, altrimenti si fondono
      g += '<g class="own">' + mine.slice().sort((a, b) => a.mv - b.mv).map((s) => {
        const T = 5772 / Math.max(2800, 4600 * (1 / (0.92 * s.bv + 1.7) + 1 / (0.92 * s.bv + 0.62)));
        const r = Math.max(2.4, Math.min(10, size(Math.sqrt(Math.pow(10, (4.83 - s.mv) / 2.5)) * T * T) * 0.75)) * (crowd && !s.n ? 0.5 : 1); const x = px(s.u).toFixed(1); const y = py(s.mv).toFixed(1);
        const name = s.n || (cl ? `Stella di ${cl.name}` : 'Stella della tua foto');
        return item(s.u, s.z, (crowd && !s.n ? `<circle cx="${x}" cy="${y}" r="${(r + 0.5).toFixed(1)}" fill="${tint(s.u)}" stroke="#ffd166" stroke-width=".9"/>` : dot(s.u, s.mv, r) + `<circle cx="${x}" cy="${y}" r="${(r + 1.6).toFixed(1)}" fill="none" stroke="#ffd166"/>`) + `<circle class="pick" cx="${x}" cy="${y}" r="${(r + (crowd ? 4 : 9)).toFixed(1)}" fill="none" stroke="none"/><title>${esc(name)}</title>`,
          'mine', ` data-t="@${s.i}" role="button"${s.n ? ' tabindex="0"' : ''} aria-pressed="false" aria-label="${esc(name)}"`); }).join('') +
        (top ? `<g class="it mine" data-c="${top.cls}" data-z="${top.z}"><text class="y" x="${(px(top.u) + 16).toFixed(1)}" y="${(py(top.mv) + 4).toFixed(1)}">${esc(top.n)}</text></g>` : '') + '</g>';
    }
    g += CLASSES.split('').map((c, i) => `<g data-t="${c}" role="button" tabindex="0" aria-pressed="false" aria-label="Tipo ${c}"><rect class="hit" x="${72 + i * 80}" y="4" width="76" height="34" rx="6" fill="#141b2c" stroke="#3a4660"/><circle cx="${95 + i * 80}" cy="21" r="8" fill="${tint([0.2, 1.4, 2.4, 3.4, 4.3, 5.4, 6.5][i])}"/><text class="big" x="${118 + i * 80}" y="26" text-anchor="middle">${c}</text></g>`).join('');
    g += '<text x="70" y="498">← più calde</text><text x="640" y="498" text-anchor="end">più fredde →</text><text class="ax" transform="translate(14 262) rotate(-90)" text-anchor="middle">Luminosità (Sole = 1)</text>';

    // Nella tua foto: quante stelle per tipo, da toccare.
    const n = countBy(mine, (s) => s.cls);
    const age = cl && cl.ageYears; const gi = mine.filter((s) => s.g).length;
    const ageIt = age ? (age >= 1e9 ? `${it(Math.round(age / 1e8) / 10)} miliardi` : `${Math.round(age / 1e6)} milioni`) : '';
    const fdFacts = fd ? `${mine.length === 1 ? 'Una stella' : `${mine.length} stelle`} con colore, luminosità e distanza ${fd.gaia ? 'misurati da Gaia' : 'dal catalogo Hipparcos: ci sono solo quelle con un nome'}.${fd.excluded ? ` Altre ${fd.excluded}, altrettanto brillanti, sono escluse perché la loro distanza è incerta.` : ''}${(() => { const g = (ctx.clusters || []).find((x) => x.type === 'gl' && x.ly); const a = g ? mine.filter((s) => s.ly && s.ly < g.ly * 0.6).length : 0; return a ? ` ${a === mine.length ? (a === 1 ? 'È' : 'Sono tutte') : a === 1 ? 'Una è' : `${a} sono`} davanti a ${g.name} e non ${a === 1 ? 'fa' : 'fanno'} parte dell'ammasso.` : ''; })()} ${DUST_NOTE}` : '';
    const facts = fdFacts || [cl && !n.O && age > 2e7 ? `Nessuna O: a ${ageIt} di anni sono già spente.` : '', gi ? `${gi === 1 ? 'Una gigante' : `${gi} giganti`}.` : ''].filter(Boolean).join(' ');
    const odd = mine.filter((s) => !s.g && s.u > 5 && s.mv < interp(MS_MV, s.u) - 1).length;
    /** Riga breve sulla voce scelta: [nome, spiegazione]. */
    function text(t) {
      if (t[0] === '*') { const f = FAMOUS.find((x) => x[0] === t.slice(1));
        return [f[0], f[0] === 'Sole' ? 'termine di paragone, non è nella foto' : `${f[3]} · ${f[4] < 0.05 ? 'grande come la Terra' : `raggio ${it(f[4])} × Sole`}`]; }
      if (t[0] === '@') { const s = mine[Number(t.slice(1))]; const L = Math.pow(10, (4.83 - s.mv) / 2.5); const p = 10 ** (Math.floor(Math.log10(L)) - 1);
        return [s.n || (cl ? `Stella di ${cl.short || cl.name}` : 'Stella della tua foto'), `${s.z === 'WD' ? 'nana bianca, ' : s.z === 'SG' ? 'supergigante, ' : s.g ? 'gigante, ' : ''}tipo ${s.cls} · ${(Math.round(L / p) * p).toLocaleString('it-IT', { maximumSignificantDigits: 2 })} × Sole${s.ly ? ` · ${lightYears(s.ly)} anni luce` : ''}`]; }
      if (CLASS_TEXT[t]) return [t, CLASS_TEXT[t].join(' · ')];
      return [ZONE_TEXT[t][0], ZONE_SHORT[t]];
    }
    return {
      title: 'Tipi di stelle',
      svg: `<svg viewBox="0 0 690 508" role="group" aria-label="Diagramma temperatura-luminosità: scegli un tipo, una zona o una stella"><defs>${Object.values(defs).join('')}</defs>${g}</svg>`,
      views: cl ? [['all', 'Tutte'], ['only', `Solo ${cl.only || cl.name}`], ['none', `Senza ${cl.only || cl.name}`]] : fd ? [['all', 'Tutte'], ['only', 'Solo la tua foto'], ['none', 'Senza la tua foto']] : null,
      counts: own ? CLASSES.split('').filter((c) => n[c]).map((c) => ({ t: c, n: n[c], color: tint([0.2, 1.4, 2.4, 3.4, 4.3, 5.4, 6.5][CLASSES.indexOf(c)], 0.25) })) : null,
      chips: cited ? [{ t: cited.cls, text: `${ctx.star.name} · ${ctx.star.spType}` }] : null, facts,
      deepHtml: starText({ cl, n, age, ageIt, gi, odd, total: mine.length, fd, star: cited ? ctx.star : null }),
      deepKey: (t) => (t[0] === '*' ? classAt(FAMOUS.find((x) => x[0] === t.slice(1))[1]) : t[0] === '@' ? mine[Number(t.slice(1))].cls : t),
      text, mine,
      start: cited ? cited.cls : cl ? mine.slice().sort((a, b) => a.mv - b.mv)[0].cls : fd ? '' : 'G',
      band: (t) => { const i = t.length === 1 ? CLASSES.indexOf(t) : -1; return i < 0 ? null : { x: 70 + i * 80, color: tint([0.2, 1.4, 2.4, 3.4, 4.3, 5.4, 6.5][i]) }; },
      match: (t, el) => (t.length === 1 ? el.dataset.c === t : ZONE_TEXT[t] ? el.dataset.z === t : t[0] === '@' ? el.dataset.t === t || el.classList.contains('sun') : true),
      sources: 'Tipi e temperature: classificazione di Harvard e di Morgan–Keenan. Raggi: Howarth & van Leeuwen 2019 (Naos), Joyce et al. 2020 (Betelgeuse), Richichi & Roccatagliata 2005 (Aldebaran), Ramírez & Allende Prieto 2011 (Arturo). Quanto è comune ogni tipo: Las Cumbres Observatory. Quanto durano: OpenStax Astronomy, cap. 22; Urquhart, UT Dallas. Trapezio: Simón-Díaz et al. 2006, A&A 448, 351.' +
        (cl ? ' Stelle dell\'ammasso: MWSC (Kharchenko et al. 2013) e Tycho-2 (Høg et al. 2000); distanza ed età come nel report.' : fd ? ` Stelle della foto: ${!fd.gaia ? 'Hipparcos' : fd.source === 'online' ? 'Gaia DR3 (ESA/Gaia/DPAC), colori convertiti con le relazioni della documentazione, 5.5.1; quelle con un nome troppo brillanti per Gaia da Hipparcos' : 'Gaia DR3 (ESA/Gaia/DPAC) e, per le più brillanti, Hipparcos, nel catalogo preparato da Stellarium'} (van Leeuwen 2007).` : '')
    };
  }

  /* ------------------------------------------------------------------ */
  /* Tipi di galassie                                                    */
  /* ------------------------------------------------------------------ */

  // [gruppo, x, y, in breve]
  const GAL = {
    E0: ['E', 45, 200, 'ellittica rotonda, stelle vecchie'], E4: ['E', 130, 200, 'ellittica un po\' schiacciata'], E7: ['E', 215, 200, 'ellittica molto allungata'],
    S0: ['L', 305, 200, 'disco senza bracci, poco gas'],
    Sa: ['S', 410, 95, 'centro grande, bracci stretti'], Sb: ['S', 505, 95, 'centro medio, bracci medi'], Sc: ['S', 600, 95, 'centro piccolo, bracci aperti'],
    SBa: ['B', 410, 305, 'barra, centro grande, bracci stretti'], SBb: ['B', 505, 305, 'barra, centro medio, bracci medi'], SBc: ['B', 600, 305, 'barra, centro piccolo, bracci aperti'],
    Irr: ['I', 655, 200, 'senza forma definita, molto gas']
  };
  const GROUP_SHORT = { gE: 'stelle vecchie, niente bracci', gL: 'un disco senza bracci', gS: 'da Sa a Sc i bracci si aprono', gB: 'i bracci partono da una barra', gI: 'senza forma definita' };
  const GROUPS = {
    gE: ['Ellittiche', 130, 268, 'insiemi di stelle quasi tutte vecchie, senza disco né bracci. Il numero dopo la E dice quanto appaiono schiacciate.', 'E'],
    gL: ['Lenticolari', 305, 268, 'a metà strada: un disco senza bracci.', 'L'],
    gS: ['Spirali', 505, 20, 'un disco di stelle, gas e polvere con i bracci. Da Sa a Sc i bracci si aprono e il rigonfiamento si riduce.', 'S'],
    gB: ['Spirali barrate', 505, 386, 'come le spirali, ma con una barra di stelle al centro da cui partono i bracci.', 'B'],
    gI: ['Irregolari', 650, 268, 'senza forma definita, spesso piccole e ricche di gas.', 'I']
  };

  /** Tipo di Hubble del catalogo → voci dello schema; [] se non è precisato. */
  function hubbleNodes(h) {
    const t = String(h || '').trim();
    if (/^E-?S0|^S0|^SA?B?0/.test(t)) return ['S0'];
    if (/^E|^cD/.test(t)) { const m = /^E(\d)/.exec(t); return m ? [m[1] <= 2 ? 'E0' : m[1] <= 5 ? 'E4' : 'E7'] : ['gE']; }
    if (/^I|^S(AB|A|B)?m/.test(t)) return ['Irr'];
    const m = /^S(AB|A|B)?([abcd])/.exec(t);
    if (!m) return [];
    const s = m[2] === 'd' ? 'c' : m[2];
    return m[1] === 'B' ? [`SB${s}`] : m[1] === 'AB' ? [`S${s}`, `SB${s}`] : [`S${s}`];
  }

  /** "Approfondisci" delle galassie: stesso criterio del testo sulle stelle (STAR_TEXT). */
  const GALAXY_TEXT = `
<h3>1. Che cos'è una galassia</h3>
<p>È un'immensa raccolta di stelle, gas e polvere tenuta insieme dalla gravità. La nostra, la Via Lattea, ha fra 100 e 400 miliardi di stelle, e il Sole è una di queste.</p>
<p>Le altre galassie sono così lontane che le loro stelle si fondono in una luce diffusa. Le stelle singole che vedi nella foto invece sono quasi tutte della Via Lattea: stanno molto più vicine, davanti alla galassia, come gocce su un vetro.</p>
<h3>2. Le parti di una galassia</h3>
<ul><li><b>Il disco</b> è piatto e gira. Contiene stelle di ogni età, gas e polvere.</li><li><b>Il rigonfiamento</b> è la zona centrale, più spessa. Di solito ha soprattutto stelle vecchie, per questo appare giallo.</li><li><b>I bracci</b> stanno nel disco. Sono azzurri, perché lì nascono le stelle.</li></ul>
<p><b>I bracci non sono oggetti solidi.</b> Somigliano a un ingorgo in autostrada: le auto entrano ed escono, ma l'ingorgo resta. Quando il gas passa in un braccio viene compresso e forma stelle nuove. Le <button type="button" class="sk-link" data-to="stelle" data-sel="O">più massicce</button>, azzurre e brillantissime, vivono così poco che si spengono prima di allontanarsi: per questo disegnano i bracci. È la spiegazione più usata, ma non vale per tutte le spirali.</p>
<h3>3. Le famiglie</h3>
<p data-k="E"><b>Ellittiche (E).</b> Ovali lisci, senza disco né bracci. Hanno quasi solo stelle vecchie e poco gas, quindi quasi non ne formano più. Il numero va da 0, rotonda, a 7, molto schiacciata, e dice solo come la vediamo da qui. Molte sono nate dalla fusione di altre galassie. <span class="see">Da cercare: M87 e M49, nella Vergine.</span></p>
<p data-k="S0"><b>Lenticolari (S0).</b> Hanno il disco e il rigonfiamento, ma non i bracci. Alcune sono probabilmente ex spirali che hanno perso o consumato il gas, altre nascono da fusioni. <span class="see">Da cercare: M85 nella Chioma di Berenice e NGC 5866 nel Drago.</span></p>
<p data-k="S"><b>Spirali (S).</b> Un disco con i bracci. Sono le più comuni tra le galassie grandi. La lettera finale dice quanto conta il centro e quanto sono aperti i bracci:</p>
<ul><li data-k="Sa"><b>a:</b> centro grande, bracci stretti e lisci. <span class="see">Da cercare: M104, il Sombrero.</span></li><li data-k="Sb"><b>b:</b> una via di mezzo. <span class="see">Da cercare: M31, la Galassia di Andromeda.</span></li><li data-k="Sc"><b>c:</b> centro piccolo, bracci aperti e irregolari, con molto gas e molte <button type="button" class="sk-link" data-to="nebulose" data-sel="hii">regioni HII</button>. <span class="see">Da cercare: M33, nel Triangolo.</span></li></ul>
<p data-k="SB"><b>Spirali barrate (SB).</b> Al centro hanno una barra di stelle, e i bracci partono dalle sue estremità. La barra non è una rarità: ce l'hanno circa due spirali su tre, compresa la Via Lattea. Le lettere a, b e c hanno lo stesso significato. <span class="see">Da cercare: M95 nel Leone e NGC 7479 in Pegaso.</span></p>
<p data-k="I"><b>Irregolari (Irr).</b> Nessuna forma riconoscibile. Sono spesso piccole, ricche di gas e disturbate dalla gravità di una vicina. <span class="see">Da cercare: NGC 4449 nei Cani da Caccia. Dall'emisfero sud, le Nubi di Magellano.</span></p>
<h3>4. Come leggere una sigla</h3>
<p>Prendiamo <b>SABbc</b>:</p>
<ul><li><b>S</b> vuol dire spirale;</li><li><b>AB</b> vuol dire barra debole. A da sola significa nessuna barra, B barra evidente;</li><li><b>bc</b> vuol dire a metà tra b e c. Dopo la c vengono d e m, sempre più frammentate.</li></ul>
<h3>5. Come leggere lo schema</h3>
<p>Si chiama sequenza di Hubble. A sinistra ci sono le ellittiche, poi lo schema si divide in due rami: sopra le spirali, sotto le barrate. Andando a destra il centro si riduce, i bracci si aprono, e aumentano il gas e le stelle giovani.</p>
<p><b>Non è una storia da sinistra a destra.</b> Le ellittiche si chiamano ancora "precoci" e le spirali Sc "tardive", ma sono nomi rimasti da una vecchia idea. Una galassia non percorre lo schema. Può però cambiare famiglia: per esempio quando due spirali si scontrano e si fondono.</p>
<h3>6. Che cosa una foto non può dire</h3>
<p>Una galassia non si può girare: la vediamo sempre dallo stesso lato. Se è di taglio, i bracci non si distinguono. Se è di faccia, una lenticolare può sembrare un'ellittica. E una barra debole può sfuggire.</p>
<p>Per questo i cataloghi non sono sempre d'accordo. Quello usato da a.l. arcana lucis a volte non segna la barra: dà per esempio Sb a M95, che altrove è SBb.</p>
<h3>7. Come riprenderle</h3>
<p><b>Il cielo conta più dei filtri.</b> Una galassia brilla soprattutto della luce delle sue stelle, che contiene tutti i colori. Un filtro contro l'inquinamento luminoso toglie quindi anche una parte della galassia. Rendono di più un cielo buio, senza Luna, e molte ore di posa.</p>
<p><b>Luminanza e colore.</b> Con una camera monocromatica conviene dedicare alla luminanza più tempo che a ciascun colore: è lì che stanno i dettagli e le parti deboli. Con una camera a colori basta riprendere senza filtri a banda stretta.</p>
<p><b>L'Hα è un'aggiunta.</b> Nelle spirali vicine fa risaltare le regioni HII lungo i bracci. Attenzione però ai filtri molto stretti: le galassie che si allontanano hanno la luce <button type="button" class="sk-link" data-to="spettro" data-sel="gal">spostata verso il rosso</button>. Con un filtro da 3 nm, oltre i 700 km/s circa la riga esce dal filtro. Succede già con molte galassie della Vergine.</p>
<p><b>Il nucleo si brucia facilmente.</b> In M31 il centro è molto più luminoso dei bracci: unisci pose brevi e pose lunghe.</p>
<p><b>La focale giusta.</b> M31 è larga circa sei volte la Luna piena e chiede un campo largo. Quasi tutte le altre sono piccole: servono focale lunga e buon seeing.</p>
<p><b>La stagione.</b> In primavera, di sera, guardiamo fuori dal disco della Via Lattea, con poca polvere davanti. Per questo è la stagione delle galassie: Leone, Vergine, Chioma.</p>
<h3>8. Come non farsi ingannare</h3>
<p><b>Vicine nella foto, lontane nello spazio.</b> Nel Quintetto di Stephan, in Pegaso, cinque galassie sembrano un gruppo unico. L'intrusa è NGC 7320: dista circa 40 milioni di anni luce, contro i 290 milioni delle altre quattro.</p>
<p><b>Un velo debole non è sempre della galassia.</b> Attorno a M81 e M82 si vedono nubi tenui: è polvere della Via Lattea, che sta davanti. Le code strappate dalla gravità esistono, ma di solito partono da una galassia e ne seguono la forma.</p>
<p><b>Il fondo cielo può cancellare o inventare.</b> Se togli il gradiente con troppa forza, l'alone esterno sparisce o compare un anello scuro. Confronta sempre con l'immagine di partenza.</p>
<p><b>Un puntino nuovo.</b> Quasi sempre è una stella della Via Lattea, un asteroide o un difetto del sensore. Ogni tanto è una supernova. Per capirlo confronta con foto più vecchie: un asteroide si sposta in poche ore, una supernova resta ferma per settimane.</p>`;

  /** Una sigla di Hubble spiegata pezzo per pezzo: [[pezzo, significato], …]. */
  function explainHubble(h) {
    const t = String(h || '').trim(); let m;
    if (/^E-?S0/.test(t)) return [['E-S0', 'a metà tra ellittica e lenticolare']];
    if (/^S(?:A|AB|B)?0-?\/?a/.test(t)) return [['S0-a', 'a metà tra lenticolare e spirale con bracci stretti']];
    if ((m = /^(S(AB|A|B)?0)/.exec(t))) return [[m[1], `lenticolare${m[2] === 'B' ? ' con una barra' : m[2] === 'AB' ? ' con una barra debole' : ''}: disco senza bracci`]];
    if ((m = /^E(\d)?/.exec(t))) return [['E', `ellittica${/\?/.test(t) ? ', ma il tipo è incerto' : ''}`], ...(m[1] ? [[m[1], `${Number(m[1]) <= 1 ? 'appare quasi rotonda' : Number(m[1]) <= 4 ? 'appare un po\' schiacciata' : 'appare molto schiacciata'}, su una scala da 0 a 7`]] : [])];
    if ((m = /^I(AB|A|B)?/.exec(t))) return [['I', 'irregolare'], ...(m[1] && m[1] !== 'A' ? [[m[1], m[1] === 'B' ? 'con una barra' : 'con una barra debole']] : [])];
    m = /^S(AB|A|B)?(ab|bc|cd|dm|a|b|c|d|m)?/.exec(t);
    if (!m) return [];
    const stage = { a: 'centro grande, bracci stretti', ab: 'a metà tra a e b: centro abbastanza grande, bracci piuttosto stretti', b: 'centro medio, bracci mediamente aperti', bc: 'a metà tra b e c: centro medio-piccolo, bracci abbastanza aperti', c: 'centro piccolo, bracci aperti', cd: 'a metà tra c e d: centro molto piccolo, bracci aperti e spezzettati', d: 'centro piccolissimo, bracci molto frammentati', dm: 'quasi irregolare', m: 'quasi irregolare, come la Grande Nube di Magellano' }[m[2]];
    return [['S', 'spirale'], ...(m[1] ? [[m[1], { AB: 'barra debole', A: 'nessuna barra', B: 'barra evidente' }[m[1]]]] : []), ...(stage ? [[m[2], stage]] : [['?', 'il catalogo non precisa quanto sono aperti i bracci']])];
  }

  /** Il testo di "Approfondisci", con l'ultima parte scritta per la foto. */
  function galaxyText(list, main, vague) {
    let last = vague ? `<p>Per ${esc(vague.name)} il catalogo non precisa il tipo${vague.hubble ? ` (scrive "${esc(vague.hubble)}")` : ''}: può succedere se la galassia è molto inclinata, disturbata o piccola.</p>` : ''; const names = (a) => andList(a.map((x) => `${esc(x.name)} (${esc(x.hubble)})`));
    if (main) {
      last += `<p>${esc(main.name)} è di tipo <b>${esc(main.hubble)}</b>. Vuol dire:</p><ul>${explainHubble(main.hubble).map(([a, b]) => `<li><b>${esc(a)}:</b> ${esc(b)}.</li>`).join('')}</ul>`;
      const o = list.slice(1, 5);
      if (o.length) last += `<p>Nello stesso campo, secondo il catalogo, ci ${o.length === 1 ? 'è anche' : 'sono anche'} ${names(o)}. Le più piccole possono non vedersi nella foto.</p>`;
    } else if (list.length) {
      last += `<p>${list.length === 1 ? `Nel campo c'è${vague ? ' anche' : ''}` : `Le ${vague ? 'altre' : 'più grandi'} nel campo sono`} ${names(list.slice(0, 5))}. Il tipo viene dal catalogo, e non tutte si vedono bene nella foto.</p>`;
    }
    return `<div class="sk-text">${GALAXY_TEXT}${last ? `<h3>9. Che cosa c'è nella tua foto</h3>${last}` : ''}</div>`;
  }

  function galaxyCard(ctx) {
    const id = `sk${++uid}`;
    const list = (ctx.galaxies || []).filter((x) => x.hubble).map((x) => ({ ...x, nodes: hubbleNodes(x.hubble) })).filter((x) => x.nodes.length);
    // La galassia del report è la prima: se il catalogo non ne precisa il tipo, non la si scambia con un'altra.
    const first = ctx.noMain ? null : (ctx.galaxies || [])[0] || null;
    const main = first && list[0] && list[0].name === first.name ? list[0] : null;
    const vague = first && !main ? first : null;
    const rnd = random(23);
    const Y = `url(#${id}y)`; const A = `url(#${id}a)`; const P = `url(#${id}p)`; const D = `url(#${id}d)`;
    const c = (x, y, r, f, o) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${f}"${o ? ` opacity="${o}"` : ''}/>`;
    function spiral(stage, bar) {
      const bulge = { a: 15, b: 10.5, c: 6.5 }[stage]; const turn = { a: 2.3, b: 1.5, c: 0.95 }[stage] * Math.PI;
      const r0 = bar ? 17 : bulge * 0.6; const knots = { a: 2, b: 5, c: 9 }[stage]; let s = c(0, 0, 42, D);
      for (const h of [0, Math.PI]) {
        const at = (k) => { const r = r0 * Math.pow(38 / r0, k); const a = h + k * turn; return [r * Math.cos(a), r * Math.sin(a), r]; };
        for (let i = 0; i <= 46; i++) { const k = i / 46; const [x, y] = at(k); s += c(x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2, 5.4 - 2.2 * k, A, (0.8 - 0.35 * k).toFixed(2)); }
        for (let i = 0; i < 26; i++) { const [x, y] = at(0.12 + 0.86 * rnd()); s += c(x + (rnd() - 0.5) * 5, y + (rnd() - 0.5) * 5, 0.5 + 0.6 * rnd(), '#e4eeff', 0.9); }
        for (let i = 0; i < knots; i++) { const [x, y] = at(0.3 + 0.65 * ((i + 0.3 + 0.5 * rnd()) / knots)); s += c(x, y, 2 + rnd() * 1.1, P); }
      }
      if (bar) s += `<rect x="-19" y="-5" width="38" height="10" rx="5" fill="${Y}"/><rect x="-16" y="-2.4" width="32" height="4.8" rx="2.4" fill="#ffe3b0" opacity=".85"/>`;
      return s + c(0, 0, bulge * 1.35, Y);
    }
    function shape(t) {
      if (GAL[t][0] === 'E') { const ry = { E0: 36, E4: 22, E7: 11 }[t]; return `<ellipse rx="37" ry="${ry}" fill="${Y}"/>`; }
      if (t === 'S0') return `<ellipse rx="42" ry="13" fill="${Y}" opacity=".75"/><ellipse rx="17" ry="14" fill="${Y}"/>`;
      if (t === 'Irr') { let s = ''; for (let i = 0; i < 34; i++) { const a = rnd() * 6.28; const r = 17 * Math.sqrt(rnd()); s += c(r * Math.cos(a) * 1.15 + 3 * Math.sin(2 * a), r * Math.sin(a) * 0.75, 4 + 3 * rnd(), A, 0.6); }
        return s + c(-4, 1, 6, Y) + c(9, -5, 3, P) + c(-11, 5, 2.6, P) + c(3, 7, 2.2, P); }
      return spiral(t.slice(-1), t[1] === 'B');
    }
    const defs = `<radialGradient id="${id}y"><stop offset="0" stop-color="#fffaf0"/><stop offset=".3" stop-color="#ffe0a3"/><stop offset=".7" stop-color="#e8a558" stop-opacity=".55"/><stop offset="1" stop-color="#c98446" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}a"><stop offset="0" stop-color="#b9d3ff" stop-opacity=".85"/><stop offset="1" stop-color="#5f8fe8" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}p"><stop offset="0" stop-color="#ffe3f0"/><stop offset=".4" stop-color="#ff6fae"/><stop offset="1" stop-color="#ff4d94" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}d"><stop offset="0" stop-color="#7f9ad6" stop-opacity=".38"/><stop offset="1" stop-color="#5f7fc8" stop-opacity="0"/></radialGradient>`;
    let g = '<path d="M352 165L372 135M352 235L372 265" stroke="#5a6a8c" fill="none"/>';
    g += Object.entries(GAL).map(([t, [z, x, y]]) => `<g class="it" data-z="${z}" data-t="${t}" role="button" tabindex="0" aria-pressed="false" aria-label="${t}" transform="translate(${x} ${y})"><circle class="hit" r="${t === 'Irr' ? 26 : 42}" fill="transparent" stroke="none"/>${shape(t)}<text class="w" y="${t === 'Irr' ? 42 : z === 'S' || z === 'B' ? 58 : 50}" text-anchor="middle">${t}</text></g>`).join('');
    g += Object.entries(GROUPS).map(([t, [n, x, y]]) => `<g data-t="${t}" role="button" tabindex="0" aria-pressed="false" aria-label="${n}"><text class="zn" x="${x}" y="${y}" text-anchor="middle">${n}</text></g>`).join('');
    if (main) {
      const real = main.nodes.filter((t) => GAL[t]);
      g += '<g class="own" pointer-events="none">' + real.map((t, i) => { const [, x, y] = GAL[t]; const r = t === 'Irr' ? 27 : 44;
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ffd166" stroke-width="2"${real.length > 1 ? ' stroke-dasharray="6 5"' : ''}/>` + (i ? '' : `<text class="y" x="${x}" y="${y - r - 6}" text-anchor="middle">${esc(main.name)}</text>`); }).join('') + '</g>';
    }
    const chips = list.slice(0, 5).map((x) => ({ t: x.nodes[0], i: x.i, text: `${x.name} · ${x.hubble}` }));
    const facts = main && main.nodes.length > 1 ? 'AB: barra debole, a metà tra le due file.' : '';
    return {
      title: 'Tipi di galassie',
      svg: `<svg viewBox="0 0 690 396" role="group" aria-label="Sequenza di Hubble: scegli un tipo"><defs>${defs}</defs>${g}</svg>`,
      views: null, counts: null, chips: chips.length ? chips : null, facts,
      deepHtml: galaxyText(list, main, vague),
      deepKey: (t) => ({ E0: 'E', E4: 'E', E7: 'E', gE: 'E', gL: 'S0', gS: 'S', gB: 'SB', SBa: 'SB', SBb: 'SB', SBc: 'SB', Irr: 'I', gI: 'I' }[t] || t),
      text: (t) => (GAL[t] ? [t, GAL[t][3]] : [GROUPS[t][0], GROUP_SHORT[t]]),
      mine: [], start: main ? main.nodes[0] : 'gS', band: () => null,
      match: (t, el) => (GAL[t] ? el.dataset.t === t : el.dataset.z === GROUPS[t][4]),
      spots: (t) => list.filter((x) => x.nodes.some((n) => n === t || (GROUPS[t] && GAL[n] && GAL[n][0] === GROUPS[t][4]))).map((x) => x.i),
      sources: 'Hubble 1926, ApJ 64, 321; Hubble 1936, The Realm of the Nebulae; de Vaucouleurs 1959, Handbuch der Physik 53, 275. Bracci e barre: OpenStax Astronomy, cap. 26; Lin & Shu 1964. Tipi e origine: NASA Science; Blanton & Moustakas 2009, ARA&A 47, 159. Tipo delle galassie: OpenNGC, come nel report.'
    };
  }

  /* ------------------------------------------------------------------ */
  /* Tipi di nebulose                                                    */
  /* ------------------------------------------------------------------ */

  // [nome, centro x, y, da dove viene la luce (tre passi), colore in RGB, filtri, esempi, frase per il glossario]
  const NEB = {
    hii: ['Regione HII', 115, 112, ['Stella giovane e caldissima', 'luce ultravioletta', 'Il gas intorno si accende'], 'rosso o rosa, dall\'idrogeno (Hα)', 'ottimi Hα, OIII e SII, anche dual band', 'M42, Rosetta, Bolla', 'nube di idrogeno accesa dalla luce ultravioletta di stelle molto calde. In una foto RGB è rossa o rosa.'],
    pn: ['Planetaria', 345, 112, ['Nucleo di una stella morente', 'luce ultravioletta', 'Il gas che ha espulso brilla'], 'verde-azzurro (OIII), spesso con il bordo rosso (Hα)', 'ottimi OIII e Hα, anche dual band', 'M57, M27, Elica', 'gas espulso da una stella simile al Sole alla fine della vita, acceso dal nucleo rimasto. Con i pianeti non c\'entra.'],
    snr: ['Resto di supernova', 575, 112, ['Stella esplosa', 'onda d\'urto', 'Il gas investito si scalda e brilla'], 'filamenti rossi (Hα, SII) e verde-azzurri (OIII)', 'ottimi OIII, Hα e SII', 'Velo, IC 443, Simeis 147', 'ciò che rimane di una stella esplosa: l\'onda d\'urto scalda il gas che incontra e lo fa brillare in filamenti.'],
    rif: ['Riflessione', 200, 340, ['Stella vicina', 'luce visibile', 'La polvere la rimanda verso di noi'], 'azzurro, perché la polvere diffonde meglio il blu', 'servono RGB e cielo buio: la banda stretta la cancella quasi del tutto', 'M78, Iris, Pleiadi', 'nube di polvere che non brilla da sola: rimanda verso di noi la luce di una stella vicina.'],
    osc: ['Oscura', 490, 340, ['Stelle o gas sullo sfondo', 'luce visibile', 'La polvere la blocca'], 'nero o marrone, in controluce', 'RGB e cielo buio; Hα se dietro c\'è gas luminoso', 'Testa di Cavallo, Barnard 68', 'nube fredda e densa di gas e polvere che nasconde la luce di ciò che sta dietro.']
  };

  /** "Approfondisci" delle nebulose: stesso criterio dei testi su stelle e galassie. */
  const NEB_TEXT = `
<h3>1. Che cos'è una nebulosa</h3>
<p>È una nube di gas e polvere nello spazio tra le stelle. Il gas è quasi tutto idrogeno, con un po' di elio. La polvere è solo una piccola parte, circa l'1%: granelli minuscoli, più simili al fumo che alla sabbia.</p>
<p>È materia rarefattissima. Se ci fossi dentro non te ne accorgeresti: la vediamo solo perché è enorme, spesso larga molti anni luce.</p>
<p>Una volta si chiamavano nebulose anche <button type="button" class="sk-link" data-to="galassie" data-sel="">le galassie</button>, perché al telescopio erano macchie sfocate. Per questo in qualche libro trovi ancora "Nebulosa di Andromeda".</p>
<h3>2. Da dove viene la luce</h3>
<p>È la domanda che separa un tipo dall'altro. Le risposte possibili sono tre:</p>
<ul><li><b>il gas emette luce</b>, come in un'insegna al neon: riceve energia e la restituisce in pochi colori precisi;</li><li><b>la polvere riflette luce</b>, come la nebbia davanti a un faro;</li><li><b>la polvere blocca luce</b>, e la nube si vede in controluce.</li></ul>
<h3>3. I cinque tipi</h3>
<p data-k="hii"><b>Regioni HII.</b> Nubi di idrogeno accese da stelle molto calde, <button type="button" class="sk-link" data-to="stelle" data-sel="O">di tipo O e B</button>, di solito nate proprio lì. La loro luce ultravioletta strappa gli elettroni agli atomi. Quando gli elettroni tornano al loro posto, il gas emette luce. HII si legge "acca due" e vuol dire idrogeno che ha perso l'elettrone. <span class="see">Da cercare: M42 in Orione, la Rosetta nell'Unicorno, la Bolla in Cassiopea.</span></p>
<p data-k="pn"><b>Planetarie.</b> Con i pianeti non c'entrano: il nome viene dall'aspetto rotondo che avevano nei vecchi telescopi. Una stella simile al Sole, alla fine della vita, espelle gli strati esterni. Il nucleo che resta, caldissimo, li accende. Durano poco: in 10.000–25.000 anni il gas si disperde. <span class="see">Da cercare: M57 nella Lira, M27 nella Volpetta.</span></p>
<p data-k="snr"><b>Resti di supernova.</b> Ciò che rimane di una stella esplosa. Di solito qui non c'è una stella che accende il gas: è l'onda d'urto dell'esplosione a scaldarlo. Dove l'urto è visto di taglio appaiono filamenti sottili. <span class="see">Da cercare: la Velo nel Cigno. M1, nel Toro, è un caso speciale: la tiene accesa una pulsar, il nucleo rimasto della stella.</span></p>
<p data-k="rif"><b>Nebulose a riflessione.</b> Qui la stella vicina non è abbastanza calda per accendere il gas. Vediamo la sua luce che rimbalza sui granelli di polvere. <span class="see">Da cercare: M78 in Orione, l'Iris (NGC 7023) in Cefeo, <button type="button" class="sk-link" data-to="ammassi" data-sel="ap">le Pleiadi</button> nel Toro.</span></p>
<p data-k="osc"><b>Nebulose oscure.</b> Non sono buchi nel cielo, ma nubi fredde e dense davanti a qualcosa di luminoso. Sono anche i luoghi dove possono nascere nuove stelle. <span class="see">Da cercare: la Testa di Cavallo (B33) in Orione, Barnard 68 in Ofiuco.</span></p>
<h3>4. Perché hanno quei colori</h3>
<p>Ogni gas acceso emette solo certi colori, sempre gli stessi. Si chiamano <button type="button" class="sk-link" data-to="spettro" data-sel="neb">righe</button>, e sono come una firma:</p>
<ul><li><b>Hα</b> è idrogeno, rosso intenso. È la riga più forte in quasi tutte le regioni HII;</li><li><b>OIII</b> è ossigeno, verde-azzurro. Serve molta energia, quindi si trova soprattutto vicino a stelle caldissime o dietro un'onda d'urto;</li><li><b>SII</b> è zolfo, un rosso ancora più scuro dell'Hα. Spicca ai bordi delle nubi e nei resti di supernova.</li></ul>
<p>Le nebulose a riflessione sono azzurre per un motivo diverso: la polvere diffonde meglio il blu che il rosso. Accade qualcosa di simile nel cielo di giorno. Se però la stella è rossa o arancione, anche la nebulosa può apparire gialla.</p>
<h3>5. Che cosa mostrano i filtri</h3>
<ul><li><b>RGB</b> raccoglie tutta la luce visibile. I colori sono vicini a quelli naturali.</li><li><b>Banda stretta</b> (Hα, OIII, SII) lascia passare una sola riga. Il gas risalta anche sotto un cielo inquinato, ma la luce riflessa dalla polvere si perde quasi tutta.</li><li><b>Dual band</b> lascia passare insieme Hα e OIII: è la banda stretta per le camere a colori.</li></ul>
<p><b>I colori della banda stretta li sceglie chi elabora.</b> Nella palette SHO, quella di Hubble, lo zolfo diventa rosso, l'idrogeno verde e l'ossigeno blu. Il dorato di tante foto nasce da lì: a occhio quel gas sarebbe rosso.</p>
<h3>6. Una nebulosa, più tipi insieme</h3>
<p>I cinque tipi spesso convivono. In M42 il gas brilla, una parte della polvere riflette e un'altra parte oscura. La Trifida (M20), nel Sagittario, li mostra bene tutti e tre.</p>
<p>E sono legati tra loro. In una nube oscura nascono le stelle. Le più calde accendono il gas, ed ecco una regione HII. Quando le stelle muoiono, planetarie e supernovae restituiscono gas allo spazio, e quel gas può formare altre nubi.</p>
<h3>7. Come riprenderle</h3>
<p><b>Regioni HII.</b> Sono le più adatte alla banda stretta e al dual band: funzionano anche dalla città. L'Hα sopporta bene la Luna, l'OIII molto meno. Nelle più luminose, come M42, servono anche pose brevi per non bruciare il centro.</p>
<p><b>Planetarie.</b> Quasi tutte sono piccole ma luminose: focale lunga e pose brevi. L'OIII è spesso la riga più forte. Attorno ad alcune, come M27 e M57, c'è un alone debolissimo che richiede molte ore.</p>
<p><b>Resti di supernova.</b> Riprendi Hα e OIII: spesso disegnano filamenti diversi, e il bello sta nel confronto. Il SII aggiunge informazione, perché dietro l'urto è forte. Molti sono grandi e deboli: campo largo e pazienza.</p>
<p><b>A riflessione.</b> Il contrario delle regioni HII: niente banda stretta. Servono luminanza e RGB, cielo buio e nessuna Luna.</p>
<p><b>Oscure.</b> Dipende da che cosa hanno dietro. Se c'è gas acceso, come per la Testa di Cavallo, si riprende lo sfondo in Hα e la nube appare in controluce. Se ci sono solo stelle, servono RGB, campo largo e cielo molto buio.</p>
<h3>8. Come non farsi ingannare</h3>
<p><b>Aloni che sembrano nebulose.</b> Attorno alle stelle brillanti i filtri possono creare un disco di luce tenue. Lo riconosci perché è rotondo, ha il bordo netto e si ripete attorno alle altre stelle luminose.</p>
<p><b>La stella al centro non è sempre quella giusta.</b> Può trovarsi molto più vicina o più lontana. E chi accende una nebulosa non è per forza nato lì. AE Aurigae, che illumina IC 405, viene probabilmente dalla Nebulosa di Orione: altre stelle l'hanno scagliata via più di due milioni di anni fa.</p>
<p><b>Sovrapposizioni.</b> La planetaria NGC 2438 sembra far parte dell'ammasso M46. Le misure di velocità dicono di no: tra i due ci sono circa 30 km/s di differenza.</p>
<p><b>Dettagli creati al computer.</b> Una nitidezza spinta troppo può inventare filamenti, e togliere le stelle può lasciare macchie scure che sembrano polvere. Un dettaglio è credibile se si vede già nell'immagine poco elaborata, o in foto di altri.</p>
<p><b>Verde sospetto.</b> In una foto RGB una dominante verde di solito è un difetto di colore. Fanno eccezione le zone ricche di OIII, come molte planetarie e il cuore di M42.</p>`;

  const NEB_WHY = {
    hii: 'il gas brilla perché una o più stelle molto calde lo illuminano con luce ultravioletta', pn: 'è gas espulso da una stella alla fine della sua vita e acceso dal nucleo rimasto',
    snr: 'è ciò che rimane di una stella esplosa', rif: 'non brilla da sola: la sua polvere rimanda la luce di una stella vicina', osc: 'la vedi perché nasconde ciò che ha dietro'
  };
  const NEB_MANY = { hii: 'Regioni HII', pn: 'Planetarie', snr: 'Resti di supernova', rif: 'A riflessione', osc: 'Oscure' };

  /** Il testo di "Approfondisci", con l'ultima parte scritta per la foto. */
  function nebulaText(list, main, colors) {
    let last = ''; const full = (x) => esc(x.common ? `${x.name} (${x.common})` : x.name);
    if (main) {
      last += `<p><b>${full(main)}</b> è ${main.candidate ? 'probabilmente ' : ''}${{ hii: 'una regione HII', pn: 'una nebulosa planetaria', snr: 'un resto di supernova', rif: 'una nebulosa a riflessione', osc: 'una nebulosa oscura' }[main.type]}: ${NEB_WHY[main.type]}.` +
        `${main.star ? ` La stella principale indicata nel report è ${esc(main.star.name)}${main.star.spType ? `, di tipo ${esc(main.star.spType)}` : ''}.` : ''}</p>`;
    }
    const others = list.filter((x) => x !== main);
    if (others.length) {
      last += `<p>${main ? 'Nello stesso campo a.l. arcana lucis ha trovato anche' : 'Nel campo a.l. arcana lucis ha trovato'}:</p><ul>` + Object.keys(NEB).map((t) => {
        const a = others.filter((x) => x.type === t); if (!a.length) return '';
        const more = a.length - 4;
        return `<li><b>${NEB_MANY[t]}:</b> ${more > 0 ? `${a.slice(0, 4).map(full).join(', ')} e ${more === 1 ? "un'altra" : `altre ${more}`}` : andList(a.map(full))}.</li>`;
      }).join('') + '</ul>';
    }
    if (last && colors) {
      const rif = list.some((x) => x.type === 'rif'); const L = esc(colors.label);
      if (colors.mode === 'broad') last += `<p>Hai indicato <b>${L}</b>: ${colors.pure ? 'i colori sono vicini a quelli naturali, quindi rosso e azzurro hanno il significato spiegato sopra' : 'ai colori naturali è stata aggiunta altra luce, quindi il gas può risaltare più che in natura'}.</p>`;
      else if (colors.mode === 'lines') last += `<p>Hai indicato <b>${L}</b>: ogni colore indica un gas, non la tinta che vedresti a occhio.${rif ? ' La luce delle nebulose a riflessione qui si perde quasi tutta.' : ''}</p>`;
      else if (colors.mode === 'mono') last += `<p>Hai indicato <b>${L}</b>: la foto contiene una sola luce, quindi i colori delle nebulose non si vedono.</p>`;
    }
    return `<div class="sk-text">${NEB_TEXT}${last ? `<h3>9. Che cosa c'è nella tua foto</h3>${last}` : ''}<p class="sk-mut">I disegni sono schematici: le nebulose vere hanno forme molto più varie. Il tipo degli oggetti viene dai cataloghi, non dalla foto.</p></div>`;
  }

  function nebulaCard(ctx) {
    const id = `sk${++uid}`; const u = (x) => `url(#${id}${x})`;
    const list = (ctx.nebulae || []).filter((x) => NEB[x.type]);
    const main = ctx.nebulaMain && list.length ? list[0] : null;
    const rnd = random(7);
    // Disegni in un cerchio di raggio 52, come nel campo di un oculare. Il gas è rumore frattale sfumato ai bordi.
    const field = (n, f = '#fff') => { let s = ''; for (let i = 0; i < n; i++) { const a = rnd() * 6.28; const r = 50 * Math.sqrt(rnd()); s += `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="${(0.25 + rnd() * 0.8).toFixed(2)}" fill="${f}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}"/>`; } return s; };
    const star = (x, y, r, f = '#dfe9ff') => `<circle cx="${x}" cy="${y}" r="${r * 4}" fill="${f}" opacity=".35" filter="${u('b')}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
    const gas = (r, f, o = 1) => `<circle r="${r}" fill="${u('gm')}" filter="${u(f)}" opacity="${o}"/>`;
    const cloud = (n, f, seed, [r, g, b], k, o) => `<filter id="${id}${n}" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="5" seed="${seed}"/><feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${k} 0 0 0 ${o}"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
    const warp = (n, f, seed, k, b) => `<filter id="${id}${n}" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="4" seed="${seed}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${k}" xChannelSelector="R" yChannelSelector="G"/>${b ? `<feGaussianBlur stdDeviation="${b}"/>` : ''}</filter>`;
    const grad = (n, ...s) => `<radialGradient id="${id}${n}">${s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
    const defs = `<clipPath id="${id}c"><circle r="52"/></clipPath><filter id="${id}b" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2"/></filter>` +
      cloud('red', 0.035, 4, [0.95, 0.22, 0.32], 3.4, -1.15) + cloud('pk', 0.05, 9, [1, 0.62, 0.72], 3.6, -1.5) + cloud('dk', 0.045, 21, [0.05, 0.02, 0.05], 4, -2) + cloud('bl', 0.04, 12, [0.3, 0.52, 1], 3, -0.95) + cloud('bw', 0.03, 5, [0.65, 0.82, 1], 3.6, -1.5) +
      warp('w1', 0.06, 3, 9, 0.5) + warp('w2', 0.045, 8, 17) + warp('w3', 0.04, 15, 26, 0.5) +
      grad('gm', [0, '#fff', 1], [0.55, '#fff', 0.8], [1, '#fff', 0]) + grad('gr', [0, '#ffd9e0', 0.75], [0.4, '#e0455f', 0.45], [1, '#7a1028', 0]) + grad('gb', [0, '#cfe2ff', 0.8], [0.35, '#4f86ff', 0.5], [1, '#112233', 0]) +
      grad('gp', [0, '#9fe8ff', 0.35], [0.42, '#4fd8d0', 0.55], [0.62, '#6fe9c8', 0.95], [0.76, '#ffb070', 0.8], [0.86, '#e8354a', 0.75], [1, '#a01030', 0]) + grad('gd', [0, '#c23a4a', 0.75], [1, '#5a1420', 0.35]);
    const ART = {
      hii: () => field(45) + `<circle r="48" fill="${u('gr')}"/>` + gas(50, 'red') + gas(32, 'pk') + gas(46, 'dk') + star(-3, -2, 1.8) + star(4, 2, 1.5) + star(1, -8, 1.1) + star(-9, 5, 1),
      pn: () => field(70) + `<g filter="${u('w1')}"><ellipse rx="33" ry="27" fill="${u('gp')}" transform="rotate(-25)"/><ellipse rx="19" ry="15" fill="none" stroke="#b8fff0" stroke-width="1.2" opacity=".5" transform="rotate(-25)"/></g><circle r="1.5" fill="#fff"/>`,
      snr: () => field(90) + `<g fill="none" stroke-linecap="round" filter="${u('w3')}"><circle r="37" stroke="#e23a4e" stroke-width="5" opacity=".28" stroke-dasharray="60 22 38 14"/>` +
        [[41, '#ff5a6a', 1, '34 16 52 9'], [38.5, '#5fe6e0', 1.1, '48 20 22 13'], [36, '#ff7a80', 0.7, '20 12 44 22'], [33.5, '#8ff5ea', 0.7, '30 26 12 18'], [30, '#ff5a6a', 0.5, '14 30 26 20'], [39.5, '#d8fffa', 0.5, '18 44 30 12']].map(([r, c, w, d], i) => `<circle r="${r}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${d}" transform="rotate(${i * 53})"/>`).join('') + '</g>',
      rif: () => field(40) + `<circle r="46" fill="${u('gb')}"/>` + gas(50, 'bl') + gas(38, 'bw', 0.8) + star(-2, -1, 2.6, '#bcd4ff') + star(19, 13, 1.5, '#bcd4ff'),
      osc: () => `<circle r="52" fill="${u('gd')}"/><circle r="52" fill="#fff" filter="${u('red')}" opacity=".55"/>` + field(120, '#ffe9d2') + `<path d="M-52 52V16C-36 6-28 14-20 4C-14-8-16-22-4-28C8-32 22-26 25-16C27-9 20-7 12-9C8 0 12 10 22 16C34 20 42 12 54 18V54Z" fill="#090609" filter="${u('w2')}"/>`
    };
    const g = '<g class="neb"><text x="345" y="20" text-anchor="middle">Il gas emette luce</text><text x="200" y="248" text-anchor="middle">La polvere riflette luce</text><text x="490" y="248" text-anchor="middle">La polvere blocca luce</text>' +
      Object.entries(NEB).map(([t, [n, x, y]]) => `<g class="it" data-t="${t}" role="button" tabindex="0" aria-pressed="false" aria-label="${n}" transform="translate(${x} ${y})"><g transform="scale(1.44)"><circle r="52" fill="#04060d"/><g clip-path="${u('c')}">${ART[t]()}</g></g><circle class="hit ring" r="76"/><text class="w" y="101" text-anchor="middle">${n}</text></g>`).join('') + '</g>';
    const chips = list.slice(0, 12).map((x) => ({ t: x.type, i: x.i, text: `${x.common || x.name} · ${NEB[x.type][0].charAt(0).toLowerCase()}${NEB[x.type][0].slice(1)}` }));
    return {
      title: 'Tipi di nebulose',
      svg: `<svg viewBox="0 0 690 452" role="group" aria-label="Cinque tipi di nebulose: scegline uno"><defs>${defs}</defs>${g}</svg>`,
      views: null, counts: null, chips: chips.length ? chips : null, facts: '',
      info: (t) => { const n = NEB[t]; return `<div class="sk-how"><span>${n[3][0]}</span><i aria-hidden="true">→</i><span>${n[3][1]}</span><i aria-hidden="true">→</i><span>${n[3][2]}</span></div><dl class="sk-dl"><dt>Colore in RGB</dt><dd>${n[4]}</dd><dt>Filtri</dt><dd>${n[5]}</dd><dt>Esempi</dt><dd>${n[6]}</dd></dl>`; },
      deepHtml: nebulaText(list, main, ctx.colors), deepKey: (t) => t,
      text: (t) => [NEB[t][0], ''],
      mine: [], start: main ? main.type : list.length ? list[0].type : 'hii', band: () => null,
      match: (t, el) => el.dataset.t === t,
      spots: (t) => list.filter((x) => x.type === t).map((x) => x.i),
      sources: 'OpenStax Astronomy, cap. 20 (gas e polvere tra le stelle) e 23 (resti di supernova); Osterbrock & Ferland 2006, Astrophysics of Gaseous Nebulae; NASA Science, Hubble. Tipo degli oggetti: i cataloghi indicati nel report.'
    };
  }

  /* ------------------------------------------------------------------ */
  /* Tipi di ammassi                                                     */
  /* ------------------------------------------------------------------ */

  // [nome, centro x, righe [etichetta, testo], nome al plurale, frase per il glossario]
  const CLU = {
    ap: ['Aperto', 118, [['Che cosa contiene', 'da decine a qualche migliaio di stelle'], ['Età', 'giovane: spesso meno di un miliardo di anni'], ['Dove', 'nel disco della Via Lattea, tra i bracci'], ['Come riprenderlo', 'RGB, anche con pose brevi'], ['Esempi', 'Pleiadi, Presepe, Doppio Ammasso']], 'Ammassi aperti', 'da decine a qualche migliaio di stelle nate insieme nel disco della Via Lattea. Con il tempo si disperdono.'],
    gl: ['Globulare', 345, [['Che cosa contiene', 'da decine di migliaia a oltre un milione di stelle'], ['Età', 'antichissimo: di solito più di 10 miliardi di anni'], ['Dove', 'nell\'alone e verso il centro della Via Lattea'], ['Come riprenderlo', 'RGB, con pose brevi per non bruciare il centro'], ['Esempi', 'M13, M3, M22']], 'Ammassi globulari', 'sfere fittissime di stelle vecchie, da decine di migliaia a oltre un milione, sparse nell\'alone della Via Lattea.'],
    ga: ['Di galassie', 572, [['Che cosa contiene', 'da centinaia a migliaia di galassie intere'], ['Età', 'si è formato lentamente, in miliardi di anni'], ['Dove', 'lontanissimo, fuori dalla Via Lattea'], ['Come riprenderlo', 'luminanza e RGB, cielo buio e molte ore'], ['Esempi', 'Vergine, Chioma, Perseo']], 'Ammassi di galassie', 'da centinaia a migliaia di galassie tenute insieme dalla gravità, soprattutto da quella della materia oscura.']
  };

  /** "Approfondisci" degli ammassi. %STRIP% è il disegno dei quattro ammassi in ordine di età. */
  const CLU_TEXT = `
<h3>1. Che cos'è un ammasso</h3>
<p>È un gruppo di oggetti che stanno insieme davvero, tenuti dalla loro gravità. Non basta che siano vicini nella foto: una stella può essere cento volte più lontana di quella accanto. In un ammasso invece le stelle sono quasi alla stessa distanza e si muovono insieme.</p>
<p>La parola indica due cose molto diverse: gruppi di <b>stelle</b>, dentro una galassia, e gruppi di <b>galassie</b>, centinaia di migliaia di volte più grandi.</p>
<h3>2. I tre tipi</h3>
<p data-k="ap"><b>Ammassi aperti.</b> Da decine a qualche migliaio di stelle, sparse in uno spazio di poche decine di anni luce. Sono nate dalla stessa nube, quasi nello stesso momento: sono sorelle. Se ne trovano nel disco della Via Lattea, dove c'è ancora gas per formare stelle. Nei più giovani la nube c'è ancora, e l'ammasso illumina <button type="button" class="sk-link" data-to="nebulose" data-sel="hii">la nebulosa in cui è nato</button>, come nella Rosetta. <span class="see">Da cercare: Pleiadi (M45) nel Toro, Presepe (M44) nel Cancro, Doppio Ammasso in Perseo, M11 nello Scudo.</span></p>
<p data-k="gl"><b>Ammassi globulari.</b> Da decine di migliaia a oltre un milione di stelle, strette in una sfera. Hanno in genere tra 10 e 13 miliardi di anni: si sono formati quando l'universo era giovane. Nella Via Lattea ne conosciamo circa 150, sparsi nell'alone e attorno al centro. Contengono pochi elementi pesanti, come ferro e ossigeno, perché quando sono nati poche stelle avevano già avuto il tempo di produrli. <span class="see">Da cercare: M13 in Ercole, M3 nei Cani da Caccia, M22 nel Sagittario, M15 in Pegaso.</span></p>
<p data-k="ga"><b>Ammassi di galassie.</b> Da centinaia a migliaia di galassie legate tra loro. Sono le strutture più grandi tenute insieme dalla gravità. Al centro ci sono quasi sempre <button type="button" class="sk-link" data-to="galassie" data-sel="gE">ellittiche giganti</button>, cresciute inghiottendo le vicine. Le spirali stanno più facilmente ai margini. <span class="see">Da cercare: la Vergine, che contiene M87; la Chioma (Abell 1656); Perseo (Abell 426), con NGC 1275.</span></p>
<h3>3. Perché sono così preziosi</h3>
<p>Di una stella isolata è difficile sapere l'età. In un ammasso le stelle hanno la stessa età, la stessa distanza e quasi la stessa composizione. Cambia una cosa sola: la massa. Se due stelle dell'ammasso appaiono diverse, quasi sempre il motivo è quello.</p>
<p>Per questo gli ammassi sono il banco di prova di quasi tutto ciò che sappiamo sulla vita delle stelle.</p>
<h3>4. I colori rivelano l'età</h3>
<p>Le stelle azzurre sono massicce e consumano in fretta: le più calde vivono pochi milioni di anni, le altre fino a qualche centinaio di milioni. Quelle gialle durano miliardi di anni. Quindi in un ammasso muoiono prima le azzurre, poi le bianche, poi le gialle. Prima di spegnersi molte diventano giganti rosse.</p>
%STRIP%
<p>Nella tua foto puoi leggerlo a occhio: <b>stelle brillanti azzurre</b> vuol dire ammasso giovane. Se le <b>più brillanti sono arancioni</b>, l'ammasso è vecchio. Gli astronomi fanno lo stesso ragionamento con il <button type="button" class="sk-link" data-to="stelle" data-sel="SP">diagramma dei tipi di stelle</button>: cercano il punto in cui la sequenza principale si interrompe, e da lì ricavano l'età.</p>
<p>Attenzione alle eccezioni: anche un ammasso molto giovane può avere una o due supergiganti rosse, come il Doppio Ammasso. Sono stelle massicce già alla fine.</p>
<h3>5. Perché alcuni si sciolgono e altri resistono</h3>
<p>In un ammasso le stelle si passano vicine di continuo e si scambiano velocità. Ogni tanto una ne riceve abbastanza da scappare. Intanto la gravità della Via Lattea e le nubi di gas incontrate lungo la strada tirano via le stelle dai bordi.</p>
<p>Un ammasso aperto ha poche stelle e poca gravità: di solito si disperde in qualche centinaio di milioni di anni. Anche il Sole è nato probabilmente in un gruppo che non esiste più. Un globulare è molto più massiccio e passa gran parte del tempo lontano dal disco: per questo può resistere miliardi di anni, anche se perde stelle a poco a poco.</p>
<h3>6. Due sorprese</h3>
<p><b>Stelle azzurre dove non dovrebbero esserci.</b> In un globulare le azzurre massicce sono morte da miliardi di anni, eppure qualcuna si vede. Sono le "vagabonde blu": stelle che si sono fuse con una compagna, o le hanno rubato gas, e sono tornate a sembrare giovani. Altre stelle azzurre dei globulari sono invece vecchie: hanno superato la fase di gigante rossa e ora bruciano elio.</p>
<p><b>La nebulosa delle Pleiadi non è la loro culla.</b> L'azzurro attorno alle stelle è una nube di polvere che l'ammasso sta attraversando per caso. Quella da cui sono nate si è dispersa da tempo.</p>
<h3>7. Dentro un ammasso di galassie</h3>
<p>Le galassie che fotografi sono solo una piccola parte. Tra l'una e l'altra c'è gas a decine di milioni di gradi, che pesa più di tutte le loro stelle insieme ma brilla solo nei raggi X.</p>
<p>E ancora non basta. Nel 1933 Fritz Zwicky misurò le galassie della Chioma e vide che correvano troppo: con la sola materia visibile l'ammasso si sarebbe già disperso. Fu uno dei primi indizi della <b>materia oscura</b>, che oggi si stima intorno all'80-85% della massa di un ammasso. La sua gravità è così forte da deformare la luce delle galassie più lontane, che a volte appaiono come archi sottili.</p>
<h3>8. Come riprenderli</h3>
<ul><li><b>Aperti:</b> bastano pose brevi, anche con un po' di luce lunare. Cura il colore: se bruci le stelle diventano tutte bianche, e perdi proprio l'informazione sull'età. La banda stretta serve solo se c'è una nebulosa attorno.</li><li><b>Globulari:</b> il centro è molto più luminoso dei bordi. Conviene unire pose brevi per il nucleo e pose lunghe per le stelle esterne. Un buon seeing e una focale lunga separano meglio le stelle.</li><li><b>Di galassie:</b> sono deboli. Servono luminanza, cielo buio e molte ore. Un campo largo mostra l'insieme, una focale lunga le forme delle singole galassie.</li></ul>
<h3>9. Come non farsi ingannare</h3>
<p>Un gruppetto di stelle può essere solo un allineamento casuale: si chiama asterismo. M73, nell'Acquario, è nel catalogo di Messier, ma sono quattro stelle senza alcun legame. Per capirlo si misurano distanze e movimenti, oggi soprattutto con il satellite Gaia.</p>
<p>Anche dentro la foto di un ammasso vero non tutte le stelle gli appartengono: molte sono più vicine o più lontane. Vale lo stesso per le galassie. Per questo a.l. arcana lucis usa i cataloghi e non la sola vicinanza nella foto.</p>`;

  /** Quantità in parole, con due cifre significative: "440", "2,4 milioni", "12 miliardi". */
  function words(x) {
    const r = Number(x.toPrecision(2)); const [d, one, many] = r >= 1e9 ? [1e9, 'miliardo', 'miliardi'] : r >= 1e6 ? [1e6, 'milione', 'milioni'] : [1, '', ''];
    const n = Number((r / d).toPrecision(2));
    return d === 1 ? String(n).replace(/\B(?=(\d{3})+$)/g, '.') : `${it(n)} ${n === 1 ? one : many} di`;
  }

  /** Il testo di "Approfondisci", con l'ultima parte scritta per la foto. */
  function clusterText(list, main, strip) {
    const full = (x) => esc(x.common ? `${x.name} (${x.common})` : x.name); let last = '';
    if (main) {
      const far = main.ly ? words(main.ly) : '';
      if (main.type === 'ap') {
        const y = main.years;
        last += `<p><b>${full(main)}</b> è un ammasso aperto.${far ? ` Dista circa ${far} anni luce.` : ''}${y ? ` Ha circa ${words(y)} anni: ${y < 1e7 ? 'è giovanissimo, quindi può avere ancora stelle di tipo O, le più calde' : y < 3e8 ? 'abbastanza giovane da avere ancora stelle azzurre di tipo B, ma non più quelle di tipo O' : y < 1e9 ? 'quasi tutte le stelle azzurre sono scomparse, e le più calde rimaste sono in genere quelle bianche di tipo A' : 'le stelle azzurre e quasi tutte le bianche sono scomparse, quindi tra le più brillanti ci sono le giganti arancioni'}.` : ''}</p>`;
      } else if (main.type === 'gl') last += `<p><b>${full(main)}</b> è un ammasso globulare.${far ? ` Dista circa ${far} anni luce: molto più lontano della maggior parte delle stelle che vedi attorno.` : ''} Le stelle più brillanti sono giganti rosse, quasi tutte più vecchie del Sole.</p>`;
      else last += `<p><b>${full(main)}</b> è un ammasso di galassie.${far ? ` Dista circa ${far} anni luce: la luce che hai fotografato è partita all'incirca altrettanti anni fa.` : ''} Le stelle singole nella foto sono tutte molto più vicine, nella Via Lattea.</p>`;
    }
    const others = list.filter((x) => x !== main);
    if (others.length) {
      last += `<p>${main ? 'Nello stesso campo a.l. arcana lucis ha trovato anche' : 'Nel campo a.l. arcana lucis ha trovato'}:</p><ul>` + Object.keys(CLU).map((t) => {
        const a = others.filter((x) => x.type === t); if (!a.length) return '';
        const more = a.length - 4;
        return `<li><b>${CLU[t][3]}:</b> ${more > 0 ? `${a.slice(0, 4).map(full).join('; ')} e ${more === 1 ? 'un altro' : `altri ${more}`}` : a.map(full).join('; ')}.</li>`;
      }).join('') + '</ul>';
    }
    return `<div class="sk-text">${CLU_TEXT.replace('%STRIP%', strip)}${last ? `<h3>10. Che cosa c'è nella tua foto</h3>${last}` : ''}<p class="sk-mut">La Via Lattea dello schema è un disegno: le posizioni degli ammassi sono indicative e le distanze non sono in scala.</p></div>`;
  }

  function clusterCard(ctx) {
    const id = `sk${++uid}`; const u = (x) => `url(#${id}${x})`;
    const list = (ctx.clusters || []).filter((x) => CLU[x.type]);
    const main = ctx.clusterMain && list.length ? list[0] : null;
    const rnd = random(11); const f = (x, n = 1) => Number(x.toFixed(n)); const any = (a) => a[Math.floor(rnd() * a.length)];
    const dot = (x, y, r, c, o = 1) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r, 2)}" fill="${c}"${o < 1 ? ` opacity="${f(o, 2)}"` : ''}/>`;
    const field = (n) => { let s = ''; for (let i = 0; i < n; i++) { const a = rnd() * 6.28; const r = 51 * Math.sqrt(rnd()); s += dot(Math.cos(a) * r, Math.sin(a) * r, 0.2 + rnd() * 0.5, '#dfe5f5', 0.25 + rnd() * 0.5); } return s; };
    const big = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${f(r * 4.5)}" fill="${c}" opacity=".4" filter="${u('b')}"/>` + dot(x, y, r, '#fff');
    const gal = (x, y, a, b, t, spiral) => `<ellipse rx="${f(a)}" ry="${f(b)}" fill="${u(spiral ? 'gs' : 'ge')}" transform="translate(${f(x)} ${f(y)}) rotate(${f(t, 0)})"/>`;
    const ART = {
      ap: () => { let s = field(60); for (let i = 0; i < 70; i++) { const a = rnd() * 6.28; const r = 34 * Math.pow(rnd(), 0.75); s += dot(Math.cos(a) * r, Math.sin(a) * r, 0.4 + rnd() * 0.7, any(['#bcd2ff', '#d6e3ff', '#eef3ff', '#fff4dc']), 0.6 + rnd() * 0.4); }
        return s + [[-9, -4, 2.2], [6, -11, 1.9], [15, 2, 1.7], [-3, 9, 1.8], [-19, 5, 1.4], [10, 15, 1.3], [-13, -17, 1.2], [23, -9, 1.1]].map(([x, y, r]) => big(x, y, r, '#6f9dff')).join('') + big(2, 1, 1.3, '#ff9b4a'); },
      gl: () => { let s = `${field(45)}<circle r="26" fill="${u('gg')}"/>`; for (let i = 0; i < 800; i++) { const a = rnd() * 6.28; const r = 8.5 * Math.sqrt(1 / (1 - rnd() * 0.965) - 1); if (r < 46) s += dot(Math.cos(a) * r, Math.sin(a) * r, 0.25 + rnd() * 0.45, any(['#ffe9c4', '#ffdca0', '#fff6e6', '#fff6e6', '#ffb56b', '#c9dcff']), 0.55 + rnd() * 0.45); } return s; },
      ga: () => { let s = field(16) + gal(-4, 1, 17, 13, 20) + gal(13, -6, 10, 8, -30); for (let i = 0; i < 34; i++) { const a = rnd() * 6.28; const r = 8 + 38 * Math.pow(rnd(), 0.7); const z = 1.6 + rnd() * 3.4; const sp = rnd() < 0.32; s += gal(Math.cos(a) * r, Math.sin(a) * r, z * (sp ? 1.35 : 1), z * (sp ? 0.25 + rnd() * 0.5 : 0.6 + rnd() * 0.4), rnd() * 180, sp); } return s; }
    };
    const grad = (n, ...s) => `<radialGradient id="${id}${n}">${s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
    const defs = `<clipPath id="${id}c"><circle r="52"/></clipPath><filter id="${id}b" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2.2"/></filter>` +
      grad('gg', [0, '#fff3d8', 0.95], [0.3, '#ffd89a', 0.5], [1, '#c98a45', 0]) + grad('ge', [0, '#fffaf0', 1], [0.25, '#ffdca0', 0.9], [1, '#c98446', 0]) + grad('gs', [0, '#fff', 1], [0.3, '#a9c8ff', 0.9], [1, '#4f7fe0', 0]) + grad('bu', [0, '#fff3d8', 1], [0.4, '#ffd08a', 0.7], [1, '#c98446', 0]) +
      `<linearGradient id="${id}dk" x1="0" x2="1"><stop offset="0" stop-color="#6f93e0" stop-opacity="0"/><stop offset=".25" stop-color="#8fb0f0" stop-opacity=".55"/><stop offset=".5" stop-color="#ffe2ad" stop-opacity=".9"/><stop offset=".75" stop-color="#8fb0f0" stop-opacity=".55"/><stop offset="1" stop-color="#6f93e0" stop-opacity="0"/></linearGradient>`;
    // Via Lattea di taglio (480 × 150, poi ingrandita). Gli ammassi evitano le scritte e il Sole.
    let ap = ''; let gl = ''; let ga = ''; const xs = []; const gp = [];
    for (let n = 0; n < 400 && xs.length < 24; n++) {
      const x = 170 + (rnd() < 0.5 ? -1 : 1) * (38 + rnd() * 90);
      if (Math.abs(x - 238) < 8 || xs.some((p) => Math.abs(p - x) < 5.5)) continue;
      xs.push(x); const y = 75 + (rnd() - 0.5) * 7;
      ap += dot(x, y, 3.6, '#5f95ff', 0.42) + dot(x, y, 1.1, '#fff'); for (let k = 0; k < 5; k++) ap += dot(x + (rnd() - 0.5) * 5.6, y + (rnd() - 0.5) * 5, 0.55, '#dbe8ff');
    }
    for (let n = 0; n < 900 && gp.length < 44; n++) {
      const t = rnd() * 6.28; const r = Math.pow(rnd(), 1.25); const x = 170 + Math.cos(t) * (14 + 124 * r); const y = 75 + Math.sin(t) * (12 + 48 * r);
      if ((x > 214 && x < 264 && y > 66 && y < 112) || (x > 28 && x < 84 && y > 78 && y < 100) || (Math.abs(x - 170) < 26 && y < 30) || gp.some((p) => Math.hypot(p[0] - x, p[1] - y) < 6.5)) continue;
      gp.push([x, y]); const z = 0.85 + rnd() * 0.55; gl += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(4 * z, 2)}" fill="${u('gg')}"/>` + dot(x, y, 0.95 * z, '#fff4dc');
    }
    for (let i = 0; i < 26; i++) { const t = rnd() * 6.28; const r = Math.pow(rnd(), 0.8); const z = 1.3 + rnd() * 2.3; const sp = rnd() < 0.35; ga += gal(424 + Math.cos(t) * (9 + 32 * r), 62 + Math.sin(t) * (7 + 27 * r), z * 1.4, z * (sp ? 0.4 : 1), rnd() * 180, sp); }
    const K = 690 / 480; const oy = 238; const tx = (x, y, t, c) => `<text class="${c}" x="${f(x * K)}" y="${f(y * K + oy)}" text-anchor="middle">${t}</text>`;
    const way = `<text x="8" y="230">Dove si trovano: la Via Lattea vista di taglio</text><g transform="translate(0 ${oy}) scale(${f(K, 4)})"><ellipse cx="170" cy="75" rx="150" ry="66" fill="#131a30" stroke="#2c3552" stroke-dasharray="3 4"/><ellipse cx="170" cy="75" rx="140" ry="6.5" fill="${u('dk')}"/><ellipse cx="170" cy="75" rx="34" ry="19" fill="${u('bu')}"/><path d="M50 75H290" stroke="#2a1608" stroke-width="1.3" opacity=".65"/>` +
      `<g data-w="ap">${ap}</g><g data-w="gl">${gl}</g><g data-w="ga"><path d="M328 75H368M361 70L369 75L361 80" stroke="#c9d1e6" fill="none"/>${gal(424, 62, 11, 8.5, 0)}${gal(437, 55, 6.5, 5, 0)}${ga}</g>` +
      '<circle cx="238" cy="75" r="2.4" fill="#ffd166"/><circle cx="238" cy="75" r="4.6" fill="none" stroke="#ffd166" stroke-width="1.1"/><path d="M238 80V93" stroke="#ffd166"/></g>' +
      tx(170, 24, 'alone', 'sm') + tx(55, 94, 'disco', 'sm') + tx(238, 106, 'Sole', 'sm y') + `<g data-w="ga">${tx(420, 120, 'milioni di anni luce', 'sm')}${tx(420, 134, 'più in là', 'sm')}</g>`;
    const g = `<g class="neb">${Object.entries(CLU).map(([t, [n, x]]) => `<g class="it" data-t="${t}" role="button" tabindex="0" aria-pressed="false" aria-label="${n === 'Aperto' || n === 'Globulare' ? 'Ammasso ' + n.toLowerCase() : 'Ammasso di galassie'}" transform="translate(${x} 80)"><g transform="scale(1.44)"><circle r="52" fill="#04060d"/><g clip-path="${u('c')}">${ART[t]()}</g></g><circle class="hit ring" r="76"/><text class="w" y="101" text-anchor="middle">${n}</text></g>`).join('')}${way}</g>`;
    // Quattro ammassi veri in ordine di età: [nome, età, colori delle stelle brillanti, giganti arancioni]
    const strip = `<svg viewBox="0 0 690 200" role="img" aria-label="Quattro ammassi in ordine di età: dalle stelle azzurre a quelle arancioni">${[['Doppio Ammasso', 'circa 15 milioni', ['#8fb2ff', '#a9c5ff', '#dbe7ff'], 1], ['Pleiadi', 'oltre 100 milioni', ['#a9c5ff', '#cfdfff', '#ffffff'], 0], ['Presepe', 'circa 700 milioni', ['#e6eeff', '#ffffff', '#fff3d8'], 4], ['M67', 'circa 4 miliardi', ['#fff3d8', '#ffe6b0', '#ffd894'], 8]].map(([n, e, c, giants], m) => {
      let z = '<circle r="44" fill="#04060d" stroke="#2c3552"/>'; const at = (R, p) => { const a = rnd() * 6.28; const r = R * Math.pow(rnd(), p); return [Math.cos(a) * r, Math.sin(a) * r]; };
      for (let i = 0; i < 60; i++) z += dot(...at(36, 0.7), 0.45 + rnd() * 0.6, any(m < 2 ? ['#fff', '#e6eeff', '#fff3d8'] : ['#fff3d8', '#ffe6b0', '#fff']), 0.5 + rnd() * 0.4);
      for (let i = 0; i < 10; i++) { const [x, y] = at(25, 0.5); const r = 1 + rnd() * 0.8; const k = any(c); z += dot(x, y, r * 2.6, k, 0.25) + dot(x, y, r, k); }
      for (let i = 0; i < giants; i++) { const [x, y] = at(24, 0.5); z += dot(x, y, 4.2, '#ff8a3a', 0.3) + dot(x, y, 1.7, '#ffae66'); }
      return `<g transform="translate(${86 + m * 172.5} 68)"><g transform="scale(1.44)">${z}</g><text class="w sm" y="91" text-anchor="middle">${n}</text><text class="sm" y="113" text-anchor="middle">${e}</text></g>`;
    }).join('')}</svg>`;
    const chips = list.slice(0, 6).map((x) => ({ t: x.type, i: x.i, text: `${x.common || x.name} · ${CLU[x.type][0].toLowerCase()}` }));
    return {
      title: 'Tipi di ammassi',
      svg: `<svg viewBox="0 0 690 440" role="group" aria-label="Tre tipi di ammassi: scegline uno"><defs>${defs}</defs>${g}</svg>`,
      views: null, counts: null, chips: chips.length ? chips : null, facts: '',
      info: (t) => `<dl class="sk-dl">${CLU[t][2].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`,
      deepHtml: clusterText(list, main, strip), deepKey: (t) => t,
      text: (t) => [t === 'ga' ? 'Ammasso di galassie' : `Ammasso ${CLU[t][0].toLowerCase()}`, ''],
      mine: [], start: main ? main.type : list.length ? list[0].type : 'ap', band: () => null,
      match: (t, el) => el.dataset.t === t,
      spots: (t) => list.filter((x) => x.type === t).map((x) => x.i),
      sources: 'OpenStax Astronomy, cap. 22 (ammassi di stelle) e 28 (ammassi di galassie); NASA Science, Hubble (M13, Pleiadi); Zwicky 1933, Helvetica Physica Acta 6, 110; Kravtsov & Borgani 2012, ARA&A 50, 353. Dati degli ammassi: i cataloghi indicati nel report.'
    };
  }

  /* ------------------------------------------------------------------ */
  /* Disegno e interazione                                               */
  /* ------------------------------------------------------------------ */

  // Come si usa ogni diagramma: compare sotto il titolo.
  /* ------------------------------------------------------------------ */
  /* Vita delle stelle (seconda scheda di "Stelle")                       */
  /* ------------------------------------------------------------------ */

  const LIFE_SIDE = 220; // lato dei disegni, in pixel
  /** Disegni delle tappe, calcolati pixel per pixel la prima volta che servono: nessuna immagine da caricare. */
  const lifeArt = (() => {
    const E = Math.exp, A = Math.abs; const done = {}; let kinds = null;
    function build() {
      const ha=(x,y)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967295};
      const no=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u*=u*(3-2*u);v*=v*(3-2*v);const a=ha(i,j),b=ha(i+1,j),c=ha(i,j+1),d=ha(i+1,j+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
      const fb=(x,y,o)=>{let s=0,a=.5;for(let i=0;i<(o||5);i++){s+=a*no(x,y);x=x*2.03+17;y=y*2.03+9;a*=.5}return s};
      const ri=(x,y)=>{let s=0,a=.6;for(let i=0;i<4;i++){s+=a*Math.pow(1-A(2*no(x,y)-1),3);x=x*2.1+5;y=y*2.1+3;a*=.5}return s};
      const ad=(o,c,k)=>{o[0]+=c[0]*k;o[1]+=c[1]*k;o[2]+=c[2]*k};
      const sph=(R,c,g,t,f)=>(o,x,y,d)=>{let e=0;if(d<R+.012){const q=Math.min(1,d/R),z=Math.sqrt(1-q*q),w=1/(.75+z),n=fb(x/R*w*t+31,y/R*w*t+7),l=(.5+.5*Math.pow(z,.7))*(1-f+f*2*n)*(e=Math.min(1,(R+.012-d)/.03));ad(o,c,l*1.15);ad(o,[255,255,255],Math.pow(z,3)*g*e)}const h=Math.max(0,d-R);ad(o,c,(1-e)*(.5*E(-h/(R*.22+.02))+.16*E(-h/.2)))};
      const pt=(c,s)=>(o,x,y,d)=>{ad(o,[255,255,255],1.6*E(-d*d/(s*s)));ad(o,c,.75*E(-d/(s*2.2)));const k=.8*(E(-A(x)*90)*E(-A(y)*7)+E(-A(y)*90)*E(-A(x)*7));ad(o,c,k)};
      const cl=(o,x,y,d)=>{const w=fb(x*2+3,y*2+8),n=fb(x*2.2+w*2.4,y*2.2-w*2+4),m=E(-Math.pow(d/.72,5)),r=ri(x*2+w,y*2),k=Math.max(0,n-.26)*2.6*m;ad(o,[225,62,92],k);ad(o,[120,150,210],Math.max(0,.55-d*1.3)*n*1.2);ad(o,[255,170,150],r*k*.35);const u=Math.max(0,fb(x*3+40,y*3+w*2)-.5)*5;for(let i=0;i<3;i++)o[i]*=1-Math.min(.85,u);for(const s of[[0,0,.04],[.2,-.17,.02],[-.24,.13,.018],[.1,.26,.015],[-.13,-.26,.014]]){const q=Math.hypot(x-s[0],y-s[1]);ad(o,[235,240,255],1.3*E(-q*q/s[2]/s[2])+.3*E(-q/s[2]/2.6))}};
      const shell=(R,w,a,b,tn)=>(o,x,y,d)=>{const t=fb(x*2.4+5,y*2.4+2),D=d+(t-.5)*tn,r=ri(x*3.2+t*1.4,y*3.2+9),s=E(-Math.pow((D-R)/w,2)),i=E(-Math.pow((D-R*.68)/(w*1.3),2)),e=Math.max(0,Math.min(1,(1-d)*7));ad(o,a,s*(.18+r*1.15)*e);ad(o,b,i*(.12+r*.95)*e)};
      const mix=(...f)=>(o,x,y,d)=>f.forEach(g=>g(o,x,y,d));
      const pn=(o,x,y)=>{const d=Math.hypot(x,y*1.22),t=fb(x*5+2,y*5),r=.75+.5*t;ad(o,[232,74,60],E(-Math.pow((d-.6)/.095,2))*r);ad(o,[235,190,90],.6*E(-Math.pow((d-.48)/.07,2))*r);ad(o,[50,205,190],E(-Math.pow((d-.33)/.17,2))*.85*r);ad(o,[150,40,60],.28*E(-Math.pow((d-.8)/.1,2))*t*2)};
      const bh=(o,x,y,d)=>{const Y=y/.2+x*.25,q=Math.hypot(x,Y*.9),b=1-.75*x,f=E(-Math.pow((q-.62)/.2,2))*(.55+.8*fb(q*16,3+x*.7,3))*b,front=y>-x*.05,ring=E(-Math.pow((d-.31)/.022,2)),arc=E(-Math.pow((d-.38)/.055,2))*(y<0?1:.35);ad(o,[255,176,92],arc*.8*b);ad(o,[255,226,180],ring*.95);if(d<.285)o[0]=o[1]=o[2]=0;if(front||d>.3)ad(o,[255,164,78],f*1.15);if(front)ad(o,[255,235,205],Math.pow(f,3)*.35)};
      const ns=(o,x,y,d)=>{const c=.94,s=.34,u=x*c+y*s,v=-x*s+y*c;ad(o,[130,190,255],E(-A(u)/(.025+A(v)*.13))*E(-A(v)*1.5)*.85);for(const L of[.3,.55,.85]){const p=Math.atan2(u,v),R=L*Math.pow(Math.sin(p),2);ad(o,[90,130,230],E(-A(d-R)/.012)*.32*(d>.05?1:0))}pt([170,210,255],.05)(o,x,y,d)};
      const D={nube:cl,b40:sph(.5,[96,142,255],.85,3,.35),b15:sph(.38,[125,168,255],.8,3,.35),sun:sph(.26,[255,190,70],.5,5,.75),red:sph(.17,[232,84,40],.12,3,.9),rg:sph(.56,[240,84,24],.1,4,1),sg:sph(.76,[214,40,16],.07,3,1.2),wr:mix(shell(.72,.13,[236,70,84],[70,190,190],.4),pt([120,165,255],.085)),sn:mix(shell(.7,.17,[255,104,62],[90,190,225],.5),(o,x,y,d)=>{ad(o,[255,214,150],.75*E(-d/.16))},pt([255,235,200],.07)),pn:mix(pn,pt([200,225,255],.03)),wd:mix(sph(.085,[190,215,255],.9,2,.1),pt([170,200,255],.06)),ns:ns,bh:bh};
      return { D, ha, ad };
    }
    return (doc, kind) => {
      if (done[kind]) return done[kind];
      kinds = kinds || build(); const { D, ha, ad } = kinds; const N = LIFE_SIDE;
      const c = doc.createElement('canvas'); c.width = N; c.height = N;
      const g = c.getContext('2d'); const img = g.createImageData(N, N); const p = img.data; const o = [0, 0, 0];
      for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q += 4) {
        const x = ((i + 0.5) / N) * 2 - 1; const y = ((j + 0.5) / N) * 2 - 1;
        o[0] = 5; o[1] = 7; o[2] = 13;
        const h = ha(i + 900, j + 77); if (h > 0.9985) ad(o, [1, 1, 1.1], (h - 0.9985) * 9e4);
        D[kind](o, x, y, Math.hypot(x, y));
        for (let t = 0; t < 3; t++) p[q + t] = 255 * (1 - E(-o[t] / 165));
        p[q + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      return (done[kind] = c);
    };
  })();

  // Tappa: [disegno, nome, durata, spiegazione, dimensioni, da cercare, paragrafo del testo]
  const birth = (time) => ['nube', 'Nascita', time, 'Una nube di gas freddo si addensa per gravità, finché al centro si accende la fusione.', '', 'M42 in Orione', 'nube'];
  const LIVES = [
    ['Piccola', '0,2 M☉', [birth('milioni di anni'),
      ['red', 'Nana rossa', 'centinaia di miliardi di anni o più', "Consuma pochissimo. Nessuna è ancora morta: l'universo ha 13,8 miliardi di anni, troppo pochi per vederne la fine.", '0,2 raggi solari (R☉), un quinto del Sole', 'la Stella di Barnard in Ofiuco', 'adulta']]],
    ['Come il Sole', '1 M☉', [birth('decine di milioni di anni'),
      ['sun', 'Vita adulta', '10 miliardi di anni', 'Trasforma idrogeno in elio e resta quasi uguale per tutto questo tempo. Il Sole è a metà strada.', '1 raggio solare (R☉)', 'Alfa Centauri A', 'adulta'],
      ['rg', 'Gigante rossa', '1 miliardo di anni', "Finito l'idrogeno nel centro, si gonfia e si raffredda in superficie.", "fino a circa 250 raggi solari (R☉): supererebbe l'orbita di Venere", 'Arturo in Boote', 'gigante'],
      ['pn', 'Planetaria', '10.000–25.000 anni', 'Gli strati esterni si allontanano piano, e il nucleo caldissimo li accende.', 'la nube è larga circa un anno luce', 'M57 nella Lira', 'fine'],
      ['wd', 'Nana bianca', 'miliardi di anni', 'Resta il nucleo, che non fonde più nulla e si raffredda.', '0,01 raggi solari (R☉), quanto la Terra', 'Sirio B, accanto a Sirio', 'wd']]],
    ['Grande', '15 M☉', [birth('circa 100 mila anni'),
      ['b15', 'Vita adulta', '12 milioni di anni', 'Azzurra, calda e luminosissima: consuma in fretta il suo idrogeno.', 'circa 6 raggi solari (R☉)', 'le più brillanti degli ammassi giovani', 'adulta'],
      ['sg', 'Supergigante rossa', '1 milione di anni', 'Si gonfia in modo enorme e fonde elementi sempre più pesanti, fino al ferro.', "centinaia di raggi solari (R☉): al posto del Sole supererebbe l'orbita di Marte", 'Betelgeuse in Orione', 'sn'],
      ['sn', 'Supernova', 'brilla per mesi', 'Il nucleo crolla in meno di un secondo, il resto viene scagliato nello spazio.', 'in pochi secoli il gas si allarga per anni luce', "la Velo (NGC 6960 e NGC 6992) nel Cigno, che è ciò che resta di un'esplosione", 'sn'],
      ['ns', 'Stella di neutroni', 'miliardi di anni', 'Più massa del Sole in una sfera grande come una città.', 'raggio di circa 10 km', 'M1 nel Toro, che ne ha una al centro', 'ns']]],
    ['Grandissima', '40 M☉', [birth('circa 100 mila anni'),
      ['b40', 'Vita adulta', '5 milioni di anni', 'Tra le più calde e luminose che esistano: accende intere nebulose.', 'circa 10 raggi solari (R☉)', 'le stelle della Nebulosa Cuore (IC 1805)', 'adulta'],
      ['wr', 'Wolf-Rayet', 'centinaia di migliaia di anni', 'Un vento violentissimo le strappa gli strati esterni e gonfia una bolla di gas.', 'pochi raggi solari (R☉)', 'la Crescent (NGC 6888) nel Cigno', 'wr'],
      ['bh', 'Buco nero', 'praticamente per sempre', 'Il nucleo crolla, a volte senza esplosione. Nemmeno la luce può uscire: si vede solo il gas che gli gira attorno.', 'raggio di decine di km', 'la stella azzurra che gira attorno a Cygnus X-1', 'bh']]]
  ];

  /* ---- Disegni nel testo di "Vita": fusione dell'idrogeno e stella a strati ---- */

  const FUSION = [
    ['Partenza: protoni liberi', 'Quattro nuclei di idrogeno, divisi in due coppie. Premi Avanti e segui le due colonne: fanno la stessa cosa.'],
    ['1. Nasce il deuterio', 'I due protoni si uniscono e uno diventa un neutrone: guarda il colore che cambia. Escono un positrone, cioè un elettrone con carica positiva, e un neutrino, una particella quasi senza massa che attraversa tutto.'],
    ["2. Nasce l'elio leggero", 'Arriva un altro protone e si unisce al deuterio. Ora i protoni sono due, quindi è già elio. Esce un raggio gamma, cioè luce molto energica.'],
    ["3. Nasce l'elio", 'I due elio leggeri si uniscono: 2 protoni e 2 neutroni restano insieme, altri 2 protoni tornano liberi. In tutto ne sono entrati 6 e ne sono usciti 2: quattro protoni sono diventati un elio, più energia.']
  ];
  const NUCLEI = { d: [['p', -10, 0], ['n', 10, 0]], h3: [['n', 0, 10], ['p', -11, -6], ['p', 11, -6]], h4: [['p', -11, -9], ['n', 11, -9], ['n', -11, 11], ['p', 11, 11]] };

  /** Schema della fusione dell'idrogeno: a ogni "Avanti" si aggiunge un passaggio, i precedenti restano. */
  function fusionFigure(host) {
    const doc = host.ownerDocument; const win = doc.defaultView; const W = 640, H = 540, T = 4.4; // T: secondi per passaggio
    host.innerHTML = `<h4>Dall'idrogeno all'elio</h4><p class="sk-leg"><span><i class="f-p"></i>protone (+)</span><span><i class="f-n"></i>neutrone</span><span><i class="f-e"></i>positrone</span><span><i class="f-v"></i>neutrino</span><span class="f-g">∿ raggio gamma</span></p><div class="sk-say sk-tall" aria-live="polite"></div><div class="sk-row sk-mid"><button type="button" class="sk-btn sk-main" data-fus="next">Avanti</button><button type="button" class="sk-btn" data-fus="all">Mostra tutto</button><button type="button" class="sk-btn" data-fus="zero">Ricomincia</button></div><canvas width="${W * 2}" height="${H * 2}" role="img" aria-label="Schema della fusione dell'idrogeno in elio, che si completa a ogni passaggio"></canvas>`;
    const cv = host.querySelector('canvas'); const g = cv.getContext('2d');
    const clamp = (u) => Math.max(0, Math.min(1, u)); const ease = (v) => { const u = clamp(v); return u < 0.5 ? 2 * u * u : 1 - Math.pow(2 - 2 * u, 2) / 2; };
    const mid = (a, b, u) => a + (b - a) * u;
    const SIDES = [[180, -1], [460, 1]]; // le due colonne: centro e lato esterno
    let font = 14;
    function glow(x, y, r, c, a) { if (a <= 0) return; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = clamp(a); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; }
    function ball(x, y, kind, a = 1) {
      const c = kind === 'p' ? ['#ffe0cf', '#ff7a4d', '#8f2a10'] : ['#eef4ff', '#7fa6e8', '#2a4478'];
      const q = g.createRadialGradient(x - 4, y - 5, 1, x, y, 14); q.addColorStop(0, c[0]); q.addColorStop(0.45, c[1]); q.addColorStop(1, c[2]);
      g.globalAlpha = clamp(a); g.fillStyle = q; g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill();
      if (kind === 'p') { g.fillStyle = '#3a0f04'; g.font = 'bold 16px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('+', x, y + 5.5); }
      g.globalAlpha = 1;
    }
    function nucleus(kind, x, y) { glow(x, y, 44, kind === 'h4' ? '#ffd98a' : '#ff9a6a', 0.38); for (const b of NUCLEI[kind]) ball(x + b[1], y + b[2], b[0]); }
    function label(s, x, y, align, a) { g.globalAlpha = clamp(a); g.font = `${font}px system-ui,sans-serif`; g.textAlign = align; g.fillStyle = '#e8ecf4'; g.fillText(s, x, y); g.globalAlpha = 1; }
    function arrow(x0, y0, x1, y1, a) {
      g.globalAlpha = 0.75 * clamp(a); g.strokeStyle = g.fillStyle = '#8f9dbd'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const t = Math.atan2(y1 - y0, x1 - x0); g.beginPath(); g.moveTo(x1 + Math.cos(t) * 4, y1 + Math.sin(t) * 4); g.lineTo(x1 - Math.cos(t - 0.45) * 8, y1 - Math.sin(t - 0.45) * 8); g.lineTo(x1 - Math.cos(t + 0.45) * 8, y1 - Math.sin(t + 0.45) * 8); g.fill(); g.globalAlpha = 1;
    }
    function burst(x, y, a) { g.globalAlpha = clamp(a); g.fillStyle = '#ffd84f'; g.beginPath(); for (let i = 0; i < 20; i++) { const r = i % 2 ? 6 : 13; const t = (i / 20) * 6.283; g.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); } g.fill(); g.globalAlpha = 1; }
    function dot(x, y, c, r) { glow(x, y, 20, c, 0.6); g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    function wave(x, y, a, now) { g.globalAlpha = clamp(a); g.strokeStyle = '#ffe08a'; g.lineWidth = 2.2; g.beginPath(); for (let i = -24; i <= 24; i++) g.lineTo(x + i, y + Math.sin(i * 0.55 - now * 6) * 7); g.stroke(); g.globalAlpha = 1; }
    function flash(x, y, z) { if (z >= 0 && z < 0.7) glow(x, y, 34 + z * 130, '#fff3cf', 1 - z / 0.7); }
    const LAYERS = [null,
      (t) => SIDES.forEach(([x, o]) => { // due protoni → deuterio + positrone + neutrino
        const a = t / 0.4; arrow(x - 32, 68, x - 13, 94, a); arrow(x + 32, 68, x + 13, 94, a);
        if (t < 1.4) { const u = ease(t / 1.4); ball(mid(x - 38, x - 12, u), mid(48, 112, u), 'p'); ball(mid(x + 38, x + 12, u), mid(48, 112, u), 'p'); }
        else if (t < 2.8) { const m = clamp((t - 1.6) / 0.9); glow(x, 112, 52, '#ffe08a', 0.35 + 0.3 * Math.sin(t * 9)); ball(x - 12, 112, 'p'); ball(x + 12, 112, 'p', 1 - m); ball(x + 12, 112, 'n', m); }
        else {
          const z = t - 2.8; const v = ease(z / 1.3); burst(x, 112, v); arrow(x, 128, x, 150, v); arrow(x - 17, 112, x - 62, 112, v); arrow(x + 17, 112, x + 62, 112, v);
          nucleus('d', x, mid(112, 178, v)); dot(mid(x, x - 80, v), 112, '#ffe08a', 6); dot(mid(x, x + 80, v), 112, '#9fe8d8', 4.5);
          label('positrone', x - 80, 121 + font, 'center', v * 3 - 2); label('neutrino', x + 80, 121 + font, 'center', v * 3 - 2); label('deuterio', x + o * 32, 183, o < 0 ? 'right' : 'left', v * 3 - 2); flash(x, 112, z);
        }
      }),
      (t, now) => SIDES.forEach(([x, o]) => { // deuterio + protone → elio leggero + raggio gamma
        const i = x - o * 78; const a = t / 0.5; ball(i, 178, 'p', a); arrow(x, 198, x, 222, a); arrow(i + o * 13, 192, x - o * 16, 232, a);
        if (t < 2.2) { if (t > 0.7) { const u = ease((t - 0.7) / 1.4); nucleus('d', x, mid(178, 242, u)); ball(mid(i, x - o * 14, u), mid(178, 242, u), 'p'); } }
        else {
          const z = t - 2.2; const v = ease(z / 1.4); burst(x, 242, v); arrow(x, 258, x, 276, v); arrow(x + o * 17, 242, x + o * 56, 242, v);
          nucleus('h3', x, mid(242, 308, v)); wave(mid(x, x + o * 88, v), 242, v, now); label('raggio gamma', x + o * 92, 252 + font, 'center', v * 3 - 2); label('elio leggero', x + o * 34, 313, o < 0 ? 'right' : 'left', v * 3 - 2); flash(x, 242, z);
        }
      }),
      (t, now) => { // due elio leggeri → elio + due protoni
        const a = t / 0.5; arrow(208, 324, 298, 374, a); arrow(432, 324, 342, 374, a);
        if (t < 2) { if (t > 0.4) { const u = ease((t - 0.4) / 1.5); nucleus('h3', mid(180, 302, u), mid(308, 384, u)); nucleus('h3', mid(460, 338, u), mid(308, 384, u)); } return; }
        const z = t - 2; const v = ease(z / 1.6); burst(320, 384, v); arrow(320, 400, 320, 424, v); arrow(302, 388, 222, 401, v); arrow(338, 388, 418, 401, v);
        for (let i = 0; i < 14; i++) { const h = 2.3 + (i / 13) * 4.82; const r = 36 + ((now * 32 + i * 13) % 52); g.globalAlpha = v * Math.max(0, 1 - (r - 36) / 54) * 0.9; g.strokeStyle = '#ffe08a'; g.lineWidth = 2; g.beginPath(); g.moveTo(320 + Math.cos(h) * r, 468 + Math.sin(h) * r); g.lineTo(320 + Math.cos(h) * (r + 9), 468 + Math.sin(h) * (r + 9)); g.stroke(); }
        g.globalAlpha = 1; nucleus('h4', 320, mid(384, 468, v)); ball(mid(320, 200, v), mid(384, 404, v), 'p'); ball(mid(320, 440, v), mid(384, 404, v), 'p');
        label('torna libero', 200, 422 + font, 'center', v * 3 - 2); label('torna libero', 440, 422 + font, 'center', v * 3 - 2); label('elio + energia', 320, 524, 'center', v * 3 - 2); flash(320, 384, z);
      }];
    const rnd = random(9); const sky = Array.from({ length: 90 }, () => [rnd() * W, rnd() * H, rnd() + 0.4, rnd() * 0.4 + 0.1]);
    const still = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let step = 0; let since = -1e5; let raf = 0; let seen = false;
    function draw(ms) {
      raf = 0; if (!cv.isConnected) return;
      // Nel pannello stretto il disegno rimpicciolisce: le scritte crescono per restare leggibili.
      font = Math.max(14, Math.min(22, (12.5 * W) / (cv.clientWidth || W)));
      const now = still ? 0 : ms / 1000; const t = still ? T : Math.min(T, (ms - since) / 1000);
      g.setTransform(2, 0, 0, 2, 0, 0); g.fillStyle = '#04060c'; g.fillRect(0, 0, W, H); glow(320, 270, 430, '#4a1e10', 0.5);
      for (const q of sky) { g.globalAlpha = q[3]; g.fillStyle = '#ffd9b0'; g.fillRect(q[0], q[1], q[2], q[2]); } g.globalAlpha = 1;
      for (const [x] of SIDES) { ball(x - 38, 48, 'p'); ball(x + 38, 48, 'p'); label('2 protoni', x, 24, 'center', 1); }
      for (let i = 1; i <= step; i++) LAYERS[i](i < step ? T : Math.max(0, t), now);
      if (seen && !still && step) ask();
    }
    function ask() { if (!raf) raf = win.requestAnimationFrame(draw); }
    function set(n, end) {
      step = n; since = end ? -1e5 : win.performance.now();
      host.querySelector('.sk-say').innerHTML = `<b>${FUSION[n][0]}</b>${FUSION[n][1]}`;
      const b = (k) => host.querySelector(`[data-fus="${k}"]`); b('next').disabled = b('all').disabled = n === 3; b('zero').disabled = n === 0; ask();
    }
    host.addEventListener('click', (e) => { const b = e.target.closest('[data-fus]'); if (b) set(b.dataset.fus === 'zero' ? 0 : b.dataset.fus === 'all' ? 3 : Math.min(3, step + 1), b.dataset.fus !== 'next'); });
    // Fuori dallo schermo o con il testo chiuso l'animazione si ferma e non consuma nulla.
    new win.IntersectionObserver((list) => { seen = list[list.length - 1].isIntersecting; if (seen) ask(); }).observe(cv);
    set(0, true);
  }

  // Strato: [nome, raggio nel disegno, colore, in quanto si è formato, spiegazione]
  const SHELLS = [
    ['Idrogeno', 146, '#e2553c', '', "È l'idrogeno rimasto fuori dal centro. Lì non è mai stato abbastanza caldo da fondere."],
    ['Elio', 122, '#f0913f', '7 milioni di anni', "È ciò che resta dopo aver fuso l'idrogeno. È la vita adulta della stella, quasi tutta la sua esistenza."],
    ['Carbonio e ossigeno', 99, '#f2c84f', '500.000 anni', "Nascono fondendo l'elio. Il carbonio del tuo corpo viene da strati come questo."],
    ['Neon', 77, '#8fd18a', '600 anni', 'Nasce fondendo il carbonio. Da qui in poi la stella ha i secoli contati.'],
    ['Ossigeno', 57, '#4fc3c8', '1 anno', 'Si forma quando il neon si spezza e si ricombina.'],
    ['Silicio', 38, '#6d92f0', '6 mesi', "Nasce fondendo l'ossigeno."],
    ['Ferro', 20, '#c9ccd6', 'da 1 a 5 giorni', 'Nasce dal silicio. Fondere il ferro consuma energia invece di darne: il motore si spegne, il nucleo crolla in meno di un secondo e la stella esplode.']
  ];

  /** La stella massiccia a strati, poco prima della fine. */
  function shellFigure(host) {
    const k = `sko${++uid}`;
    host.innerHTML = `<h4>Dentro una stella massiccia, poco prima della fine</h4><p class="sk-mut sk-cen">Stella da 25 M☉ (masse solari). Clicca uno strato, dall'esterno verso il centro</p><div class="sk-onion"><svg viewBox="0 0 340 340" role="img" aria-label="Strati della stella, dall'idrogeno all'esterno al ferro al centro"><defs><radialGradient id="${k}h"><stop offset=".82" stop-color="#ff7a4d" stop-opacity=".45"/><stop offset="1" stop-color="#ff7a4d" stop-opacity="0"/></radialGradient><filter id="${k}n" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.5 0 0 0 -.45"/></filter><radialGradient id="${k}s" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient><clipPath id="${k}c"><circle cx="170" cy="170" r="146"/></clipPath></defs><circle cx="170" cy="170" r="169" fill="url(#${k}h)"/>${SHELLS.map((a, i) => `<circle class="lay" data-shell="${i}" cx="170" cy="170" r="${a[1]}" fill="${a[2]}" stroke="#070a12" stroke-opacity=".55" stroke-width="1.5"/>`).join('')}<g clip-path="url(#${k}c)" pointer-events="none"><rect x="24" y="24" width="292" height="292" filter="url(#${k}n)" opacity=".55"/><circle cx="170" cy="170" r="146" fill="url(#${k}s)"/></g><circle class="on" cx="170" cy="170" fill="none" stroke="#fff" stroke-width="3" pointer-events="none"/></svg><div class="sk-lays">${SHELLS.map((a, i) => `<button type="button" data-shell="${i}"><svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="7" fill="${a[2]}"/></svg><span>${a[0]}</span><small>${a[3] || 'mai fuso'}</small></button>`).join('')}</div></div><p class="sk-say" aria-live="polite"></p><p class="sk-mut">Gli strati non sono in scala: quelli interni in realtà sono piccolissimi.</p>`;
    function pick(i) {
      const a = SHELLS[i]; host.querySelector('.on').setAttribute('r', a[1]);
      host.querySelectorAll('.lay').forEach((c, j) => c.setAttribute('opacity', j === i ? 1 : 0.5));
      host.querySelectorAll('.sk-lays button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      host.querySelector('.sk-say').innerHTML = `<b>${a[0]} · ${a[3] ? `si è formato in ${a[3].replace(/^da (\d) a (\d)/, '$1–$2')}` : 'mai fuso'}</b>${a[4]}`;
    }
    host.addEventListener('click', (e) => { const b = e.target.closest('[data-shell]'); if (b) pick(Number(b.dataset.shell)); });
    pick(1);
  }

  const LIFE_TEXT = `
<h3>1. Una vita in equilibrio</h3>
<p>Una stella è una lotta tra due forze. La gravità la schiaccia verso il centro, il calore prodotto nel nucleo spinge verso l'esterno. Finché si pareggiano, la stella resta stabile. Tutta la sua vita è la storia di questo equilibrio: come nasce, quanto dura e che cosa succede quando si rompe.</p>
<h3>2. Il motore: la fusione</h3>
<p>Nel centro la pressione è così alta che i nuclei di idrogeno si uniscono. Da quattro nuclei di idrogeno ne nasce uno di elio, che pesa lo 0,7% in meno: la massa che manca è diventata energia, ed è la luce che vediamo.</p>
<div class="sk-fig" data-fig="fusion"></div>
<p>Questa è la strada del Sole e delle stelle più piccole. Le stelle massicce arrivano allo stesso risultato per un'altra via, che usa il carbonio come aiuto.</p>
<p>Finito l'idrogeno, il nucleo si contrae e si scalda. Se arriva a circa 100 milioni di gradi si accende l'elio, che diventa carbonio e ossigeno. Una stella come il Sole si ferma qui.</p>
<p>Una stella massiccia continua, e ogni tappa è più calda e più breve. Ecco quanto durano per una stella da 25 M☉ (masse solari):</p>
<table class="sk-times"><tr><th>Che cosa fonde</th><th>Quanto dura</th></tr><tr><td>Idrogeno</td><td>7 milioni di anni</td></tr><tr><td>Elio</td><td>500.000 anni</td></tr><tr><td>Carbonio</td><td>600 anni</td></tr><tr><td>Neon</td><td>1 anno</td></tr><tr><td>Ossigeno</td><td>6 mesi</td></tr><tr><td>Silicio, che diventa ferro</td><td>da 1 a 5 giorni</td></tr></table>
<p>Alla fine la stella è fatta a strati, come una cipolla: ferro al centro, idrogeno all'esterno.</p>
<div class="sk-fig" data-fig="shells"></div>
<h3>3. La nascita</h3>
<p data-k="nube">Dentro una nube fredda la gravità addensa un grumo di gas. Il grumo si contrae, si scalda, e a circa 10 milioni di gradi l'idrogeno comincia a trasformarsi in elio: la stella è nata.</p>
<p>Quasi mai nasce da sola. Dalla stessa nube si formano molte stelle piccole e pochissime grandi: è così che nasce <button type="button" class="sk-link" data-to="ammassi" data-sel="ap">un ammasso</button>.</p>
<h3>4. La vita adulta</h3>
<p data-k="adulta">È la fase più lunga, circa il 90% della vita. Al Sole toccano una decina di miliardi di anni, e ne ha già usati circa metà. Una stella da 15 M☉ (masse solari, cioè con 15 volte la massa del Sole) ne ha solo una dozzina di milioni.</p>
<p>Per questo quasi tutte le stelle che vedi in cielo sono adulte: è più facile incontrarle nella fase che dura di più.</p>
<h3>5. Quando finisce l'idrogeno</h3>
<p data-k="gigante">Senza carburante il nucleo si contrae e si scalda. Il calore in più gonfia gli strati esterni, che allargandosi si raffreddano: la stella diventa grande e rossa.</p>
<p>Secondo i calcoli, tra circa 7,6 miliardi di anni il Sole arriverà a 256 R☉ (raggi solari), cioè 256 volte più largo di oggi. Mercurio e Venere saranno inghiottiti, e probabilmente anche la Terra.</p>
<p>Nel diagramma della scheda <button type="button" class="sk-link" data-tab="">Tipi</button> la stella lascia la fascia delle adulte e passa tra le giganti. Molti "tipi" sono quindi età diverse della stessa stella.</p>
<h3>6. La fine di una stella come il Sole</h3>
<p data-k="fine">Non esplode. Perde gli strati esterni un po' alla volta, e il nucleo rimasto scoperto li illumina: è una <button type="button" class="sk-link" data-to="nebulose" data-sel="pn">nebulosa planetaria</button>. Dopo qualche decina di migliaia di anni il gas si disperde e resta la nana bianca, che si raffredda per miliardi di anni.</p>
<h3>7. La fine di una stella grande</h3>
<p data-k="sn">Sopra circa 8 M☉ (masse solari, cioè 8 volte la massa del Sole) il nucleo diventa così caldo da fondere elementi sempre più pesanti, fino al ferro. Fondere il ferro però consuma energia invece di darne. La spinta verso l'esterno viene a mancare, il nucleo crolla in meno di un secondo e la stella esplode come supernova.</p>
<p data-k="wr">Le più massicce perdono prima gli strati esterni, spinti via da un vento fortissimo: sono le Wolf-Rayet. Il guscio della Crescent (NGC 6888), nel Cigno, è nato così: la stella ha prima sbuffato gas da supergigante rossa, e ora il suo vento veloce lo sta raggiungendo.</p>
<h3>8. Che cosa resta</h3>
<ul><li data-k="wd"><b>Nana bianca:</b> circa metà della massa del Sole, grande come la Terra.</li><li data-k="ns"><b>Stella di neutroni:</b> più massa del Sole in una sfera larga circa 20 km.</li><li data-k="bh"><b>Buco nero:</b> la materia è così compressa che nemmeno la luce può uscire.</li></ul>
<p>Dove passi il confine tra gli ultimi due non è ancora chiaro. Sopra le 20 M☉ gli astronomi discutono se la stella esploda o crolli direttamente in un buco nero, quasi senza farsi notare.</p>
<h3>9. Siamo fatti di stelle</h3>
<p>All'inizio l'universo aveva quasi solo idrogeno ed elio. Il carbonio del tuo corpo, l'ossigeno che respiri e il ferro del sangue si sono formati nelle stelle, poi sparsi da venti, planetarie e supernove. Da quel gas sono nati altre stelle, i pianeti e noi.</p>
<h3>10. Le generazioni di stelle</h3>
<p>Le prime stelle avevano solo idrogeno, elio e tracce di litio. Morendo hanno sparso nello spazio gli elementi che avevano fabbricato, e le stelle successive li hanno ereditati. In astronomia si chiama "metallo" tutto ciò che è più pesante dell'elio: nel Sole i metalli sono circa il 2% della massa, nelle stelle più antiche lo 0,1% o meno.</p>
<p>Per questo una stella povera di metalli è di solito molto vecchia. Li si riconosce dalle righe scure nel suo spettro.</p>
<h3>11. Come riprendere le varie tappe</h3>
<ul><li><b>Nascita:</b> regioni HII come M42, in Hα o RGB.</li><li><b>Vita adulta e vecchiaia insieme:</b> un ammasso aperto in RGB, senza bruciare le stelle. Le azzurre sono adulte, le arancioni più brillanti sono spesso giganti.</li><li><b>Fine tranquilla:</b> una planetaria come M27, in Hα e OIII.</li><li><b>Fine violenta:</b> la Velo (NGC 6960 e NGC 6992), in Hα e OIII.</li></ul>
<h3>12. Come non farsi ingannare</h3>
<ul><li><b>Una foto non è un film.</b> Queste trasformazioni durano milioni o miliardi di anni: le ricostruiamo confrontando stelle di età diverse.</li><li><b>Rossa non vuol dire sempre vecchia.</b> Una nana rossa è rossa per tutta la vita, e la polvere può arrossare qualunque stella.</li><li><b>Le stelle in coppia fanno eccezione.</b> Se sono molto vicine possono scambiarsi gas, e la loro storia cambia.</li></ul>`;
  const LIFE_SOURCES = 'OpenStax Astronomy, cap. 16 e 21–24 (fusione, nascita, vita e morte delle stelle); LBNL, Nuclear Science Wall Chart, cap. 10 (durata delle fusioni); Meynet & Maeder 2000, A&A 361, 101 (durate delle stelle massicce); Schröder & Smith 2008, MNRAS 386, 155 (futuro del Sole); NASA Science, Hubble (NGC 6888); Beasor et al. 2026, arXiv:2601.05317 (supernove mancate).';

  /** Oggetti della foto che mostrano una tappa: [{ text, m, k, i, why }]; m = stella, k = tappa in LIVES. */
  function lifeInPhoto(ctx) {
    const out = []; const full = (x) => (x.common ? `${x.name} (${x.common})` : x.name);
    for (const x of ctx.nebulae || []) {
      const i = Number.isInteger(x.i) ? x.i : -1; const maybe = x.candidate ? 'probabilmente ' : '';
      if (x.star && /^W[NCOR]/.test(x.star.spType || '')) out.push({ text: x.name, m: 3, k: 2, i, why: `<b>${esc(full(x))}:</b> la accende ${esc(x.star.name)}, una Wolf-Rayet che sta perdendo gli strati esterni` });
      else if (x.type === 'hii') out.push({ text: x.name, m: 1, k: 0, i, why: `<b>${esc(full(x))}:</b> ${maybe}una regione HII: di solito è una zona dove le stelle sono nate da poco` });
      else if (x.type === 'pn') out.push({ text: x.name, m: 1, k: 3, i, why: `<b>${esc(full(x))}:</b> ${maybe}una planetaria, la fine di una stella simile al Sole` });
      else if (x.type === 'snr') out.push({ text: x.name, m: 2, k: 3, i, why: `<b>${esc(full(x))}:</b> ${maybe}un resto di supernova, di solito la fine di una stella grande. A volte invece è esplosa una nana bianca` });
    }
    return out;
  }

  function lifeText(ctx, list) {
    const li = list.slice(0, 6).map((x) => `<li>${x.why}.</li>`);
    const cl = ctx.cluster && ctx.cluster.stars && ctx.cluster.stars.length ? ctx.cluster : null;
    if (cl) {
      const g = cl.stars.filter((s) => s.g).length;
      li.push(`<li><b>${esc(cl.name)}:</b> stelle nate insieme. ${g ? `${g === 1 ? 'Una ha' : `${g} hanno`} già lasciato la vita adulta ${g === 1 ? 'ed è una gigante' : 'e sono giganti'}, le altre sono ancora adulte` : 'Quelle riconosciute sono ancora tutte nella vita adulta'}.</li>`);
    }
    const more = list.length - 6;
    return `<div class="sk-text">${LIFE_TEXT}${li.length ? `<h3>13. Che cosa c'è nella tua foto</h3><ul>${li.join('')}</ul>${more > 0 ? `<p>${more === 1 ? "C'è un altro oggetto" : `Ci sono altri ${more} oggetti`} dello stesso genere.</p>` : ''}` : ''}</div>`;
  }

  /** Le due schede di "Stelle". */
  const starTabs = (tab) => `<div class="sk-tabs" role="group" aria-label="Stelle">${[['', 'Tipi'], ['vita', 'Vita']].map(([t, n]) => `<button type="button" data-tab="${t}" aria-pressed="${t === (tab || '')}">${n}</button>`).join('')}</div>`;

  /** Le tappe della vita su una tela: in fila, o una sotto l'altra se c'è più altezza che larghezza. */
  function lifeStrip(c, W, m, s) {
    const doc = c.ownerDocument; const win = doc.defaultView; const css = win.getComputedStyle(c); const f = parseFloat(css.fontSize); const steps = LIVES[m][2]; const n = steps.length; const x = c.getContext('2d'); const down = c.tall > W * 0.85 && n > 2;
    const font = (w, k = 1) => { x.font = `${w} ${f * k}px ${css.fontFamily}`; };
    const rows = (t, w, bold) => { font(bold ? 600 : 400, bold ? 1 : 0.9); const out = []; let r = ''; for (const q of t.split(' ')) { const z = r ? `${r} ${q}` : q; if (r && x.measureText(z).width > w) { out.push(r); r = q; } else r = z; } out.push(r); return out; };
    const gap = down ? 18 : 28; const side = down ? Math.min(150, (c.tall - (n - 1) * gap) / n - 6) : Math.min(180, (W - 24 - (n - 1) * gap) / n); const tw = down ? W - side - 30 : side + gap - 6;
    const text = steps.map((t) => [...rows(t[1], tw, true).map((r) => [r, 1]), ...rows(t[2], tw, false).map((r) => [r, 0])]); const lh = f * 1.32;
    const H = Math.ceil(down ? n * side + (n - 1) * gap + 6 : side + 14 + Math.max(...text.map((t) => t.length)) * lh + 4); c.width = Math.round(W * c.res); c.height = Math.round(H * c.res); x.setTransform(c.res, 0, 0, c.res, 0, 0); x.imageSmoothingQuality = 'high';
    const x0 = down ? 2 : (W - n * side - (n - 1) * gap) / 2;
    steps.forEach((t, i) => {
      const on = i === s; const X = down ? x0 : x0 + i * (side + gap); const Y = down ? 3 + i * (side + gap) : 2; x.save(); x.beginPath(); x.roundRect(X, Y, side, side, 12); x.clip(); x.drawImage(lifeArt(doc, t[0]), X, Y, side, side); x.restore();
      if (on) { x.strokeStyle = '#ffd166'; x.lineWidth = 2; x.beginPath(); x.roundRect(X, Y, side, side, 12); x.stroke(); }
      x.textAlign = down ? 'left' : 'center'; let y = down ? Y + side / 2 - (text[i].length * lh) / 2 + f : Y + side + 12 + f; for (const [r, b] of text[i]) { font(b ? 600 : 400, b ? 1 : 0.9); x.fillStyle = b ? (on ? '#ffd166' : '#ffffff') : '#9aa4b8'; x.fillText(r, down ? X + side + 18 : X + side / 2, y); y += lh; }
      if (i) { x.textAlign = 'center'; font(400, 1.3); x.fillStyle = '#7b88a6'; x.fillText(down ? '↓' : '→', down ? X + side / 2 : X - gap / 2, down ? Y - gap / 2 + f * 0.45 : Y + side / 2 + f * 0.45); }
    });
  }

  /** Come render(), per la scheda "Vita": stessi nomi e stesse funzioni restituite. */
  function renderLife(box, { ctx, onSpot, page, onGo, onBack, onTab, from, restore, back, share }) {
    const doc = box.ownerDocument; const k = `skd${++uid}`; const list = lifeInPhoto(ctx); const chips = list.slice(0, 6);
    let m = 1; let s = page || !list.length ? 1 : list[0].k; if (!page && list.length) m = list[0].m;
    let chip = -1; let ids = [];
    box.innerHTML = `${back}${onTab ? starTabs('vita') : ''}<h2 id="${k}t">Vita delle stelle</h2>
<div class="sk-key"><b>Come si legge</b><dl><dt>M☉</dt><dd>massa solare, cioè quanta materia c'è. 15 M☉ = quanto 15 Soli messi insieme</dd><dt>R☉</dt><dd>raggio solare, cioè quanto è larga. 1 R☉ = 696.000 km, 109 volte il raggio della Terra</dd><dt>→</dt><dd>il tempo che passa. Le tappe non durano uguale: la durata è scritta accanto a ognuna</dd></dl></div>
<p class="sk-step">1. Scegli quanta massa ha la stella alla nascita</p><div class="sk-mass" role="group" aria-label="Massa alla nascita">${LIVES.map((v, i) => `<button type="button" class="sk-btn" data-life="${i}">${v[0]}<small>${v[1]}</small></button>`).join('')}</div>
<p class="sk-step">2. Segui la sua vita in ordine, e clicca una tappa</p><div class="sk-life"><div class="sk-way"></div></div>
${shareHtml(share)}
<div class="sk-now" aria-live="polite"></div>
${chips.length ? `<p class="sk-lab">Nella tua foto</p><div class="sk-row">${chips.map((c, j) => `<button type="button" class="sk-btn" data-chip="${j}">${esc(c.text)}</button>`).join('')}</div><div class="sk-row sk-spot" aria-live="polite"></div>` : ''}
<button type="button" class="sk-btn" data-sk="more" aria-expanded="false" aria-controls="${k}d">Approfondisci</button>
<div class="sk-deep" id="${k}d" hidden>${lifeText(ctx, list)}<p class="sk-mut">Fonti: ${esc(LIFE_SOURCES)}</p><button type="button" class="sk-btn" data-sk="top">Torna al disegno</button></div>`;
    if (!onGo) for (const a of box.querySelectorAll('.sk-link')) a.replaceWith(a.textContent);
    fusionFigure(box.querySelector('[data-fig="fusion"]')); shellFigure(box.querySelector('[data-fig="shells"]'));
    const way = box.querySelector('.sk-way');
    function stages() {
      way.innerHTML = LIVES[m][2].map((t, i) => `${i ? '<i aria-hidden="true"></i>' : ''}<button type="button" data-stage="${i}"><canvas width="${LIFE_SIDE}" height="${LIFE_SIDE}" aria-hidden="true"></canvas><span><b>${t[1]}</b><small>${t[2]}</small></span></button>`).join('');
      way.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d').drawImage(lifeArt(doc, LIVES[m][2][i][0]), 0, 0));
    }
    function mark() {
      const t = LIVES[m][2][s];
      for (const b of box.querySelectorAll('[data-life]')) b.setAttribute('aria-pressed', String(Number(b.dataset.life) === m));
      for (const b of way.querySelectorAll('[data-stage]')) b.setAttribute('aria-pressed', String(Number(b.dataset.stage) === s));
      for (const b of box.querySelectorAll('[data-chip]')) b.setAttribute('aria-pressed', String(Number(b.dataset.chip) === chip));
      box.querySelector('.sk-now').innerHTML = `<h3>${t[1]}</h3><p>${t[3]}</p><dl class="sk-dl">${t[4] ? `<dt>Dimensioni</dt><dd>${t[4]}</dd>` : ''}<dt>Durata</dt><dd>${t[2]}</dd><dt>Da cercare</dt><dd>${t[5]}</dd></dl><p class="sk-mut">I disegni non sono in scala tra loro.</p>`;
      for (const el of box.querySelectorAll('.sk-text [data-k]')) el.classList.toggle('now', el.dataset.k === t[6]);
      exp.info();
    }
    const shotKey = () => JSON.stringify(['vita', m, s]);
    function shot() {
      const [name, mass, steps] = LIVES[m]; const t = steps[s]; const mine = list.filter((x) => x.m === m && x.k === s).slice(0, 4).map((x) => dotted(plain(x.why)));
      return { key: shotKey(), kind: 'vita', topic: 'Stelle', title: `Vita di una stella ${['piccola', 'come il Sole', 'grande', 'grandissima'][m] || name.toLowerCase()}`, line: `${m === 1 ? 'Una massa solare' : `${mass.replace(' M☉', '')} masse solari`}. ${t[1]}: ${t[2]}`, list: [],
        text: [`${t[1]}: ${t[3].charAt(0).toLowerCase()}${t[3].slice(1)}`, t[4] ? dotted(`Dimensioni: ${t[4]}`) : '', dotted(`Durata: ${t[2]}`), ...mine].filter(Boolean), read: 'Il tempo passa da una tappa all\'altra: la durata è scritta sotto il nome. I disegni non sono in scala tra loro.',
        take: (W, tall, res, font) => onCopy(box, { res, tall, font }, (c) => lifeStrip(c, W, m, s)) };
    }
    const exp = sharing(box, share, shotKey, shot);
    function emit() { const t = onSpot(ids); box.querySelector('.sk-spot').innerHTML = t ? `<span class="sk-mut">${esc(t)}</span>` : ''; }
    function spot() {
      const out = box.querySelector('.sk-spot'); if (!out || !onSpot) return;
      ids = chip >= 0 && chips[chip].i >= 0 ? [chips[chip].i] : [];
      if (page) out.innerHTML = ids.length ? '<button type="button" class="sk-btn" data-sk="spot">Mostra nella foto</button>' : '';
      else emit();
    }
    function go(nm, ns) { const other = nm !== m; m = nm; s = ns; if (other) stages(); mark(); }
    function scrollTo(el, gap) {
      const w = doc.defaultView; const behavior = w.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (w.getComputedStyle(box).overflowY === 'auto') box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap, behavior });
      else el.scrollIntoView({ block: gap ? 'center' : 'start', behavior });
    }
    function deep(on) { const d = box.querySelector('.sk-deep'); const b = box.querySelector('[data-sk="more"]'); d.hidden = !on; b.textContent = on ? 'Mostra meno' : 'Approfondisci'; b.setAttribute('aria-expanded', String(on)); }
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || exp.click(b)) return; const d = b.dataset;
      if (d.to) onGo(d.to, d.sel);
      else if (d.tab !== undefined) { if (d.tab !== 'vita') onTab(d.tab); }
      else if (d.sk === 'back') onBack();
      else if (d.life) { chip = -1; go(Number(d.life), 1); spot(); }
      else if (d.stage) { chip = -1; go(m, Number(d.stage)); spot(); }
      else if (d.chip) { const j = Number(d.chip); chip = chip === j ? -1 : j; if (chip >= 0) go(chips[j].m, chips[j].k); else mark(); spot(); }
      else if (d.sk === 'spot') onSpot(ids);
      else if (d.sk === 'top') scrollTo(box.querySelector('h2'), from ? 44 : 4);
      else if (d.sk === 'more') {
        const on = box.querySelector('.sk-deep').hidden; deep(on);
        if (on) scrollTo(box.querySelector('.sk-text .now') || b, 60);
      }
    };
    if (restore) { [m, s] = restore.cur; deep(restore.deep); }
    stages(); mark();
    const focus = (el) => { if (el) { if (el.tagName === 'H2') el.tabIndex = -1; el.focus({ preventScroll: true }); } };
    return { pick: () => {}, state: () => ({ cur: [m, s], deep: !box.querySelector('.sk-deep').hidden }), focusTitle: () => focus(box.querySelector('h2')), focusLink: (to) => focus(box.querySelector(`.sk-link[data-to="${to}"]`)), again: () => { if (onSpot && ids.length) emit(); exp.info(); }, title: 'Vita delle stelle', titleId: `${k}t` };
  }

  /* ------------------------------------------------------------------ */
  /* Spettroscopia: che cosa racconta la luce                             */
  /* ------------------------------------------------------------------ */

  // Righe: [nm a riposo, nome sotto lo spettro, titolo, spiegazione, capitolo del testo]
  const LINES = {
    ca: [395, 'Calcio', 'Calcio, 393 e 397 nm', 'Due righe scure molto larghe, al confine con il violetto. Sono forti nelle stelle simili al Sole e in quelle più fredde.', 'star'],
    hg: [434, 'Idrogeno', 'Idrogeno, Hγ, 434 nm', 'Della stessa famiglia di Hα e Hβ. L\'idrogeno ha una serie di righe sempre alle stesse posizioni: è la sua impronta.', 'atomo'],
    hb: [486.1, 'Idrogeno', 'Idrogeno, Hβ, 486 nm', 'Verde-azzurra. Nasce dallo stesso gas di Hα, ma in una nebulosa è circa tre volte più debole.', 'atomo'],
    mg: [517.5, 'Magnesio', 'Magnesio, 517 nm', 'Tre righe scure vicinissime, nel verde. Il magnesio nasce nelle stelle grandi e viene sparso dalle supernove.', 'star'],
    na: [589.3, 'Sodio', 'Sodio, 589 nm', 'È il giallo dei vecchi lampioni. Là il sodio emette la luce, qui la assorbe: la posizione è la stessa.', 'star'],
    ha: [656.3, 'Idrogeno', 'Idrogeno, Hα, 656 nm', 'La riga più famosa. In una stella di solito è scura, in una nebulosa è luminosa: è il rosso di IC 434, dietro la Testa di Cavallo.', 'atomo'],
    ti: [620, 'Ossido di titanio', 'Ossido di titanio, a bande', 'È una molecola: resiste solo nelle stelle fredde, perché il calore la spezzerebbe. Le sue bande larghe fanno riconoscere il tipo M.', 'star'],
    o3: [500.7, 'Ossigeno', 'Ossigeno, [OIII], 496 e 501 nm', 'Verde-azzurra. Si accende dove l\'ossigeno ha perso due elettroni, vicino a stelle molto calde o dietro un\'onda d\'urto, e il gas è quasi vuoto.', 'neb'],
    he: [587.6, 'Elio', 'Elio, 588 nm', 'Gialla e debole. Fu vista nella luce del Sole nel 1868, prima di trovare l\'elio sulla Terra: per questo porta il nome del Sole, Helios.', 'neb'],
    s2: [672.4, 'Zolfo', 'Zolfo, [SII], 672 e 673 nm', 'Rosso profondo. È forte dove il gas è stato urtato, come nei resti di supernova: aiuta a distinguerli dalle regioni HII.', 'neb']
  };
  // [pulsante, introduzione, scelte [chiave, nome, spiegazione], righe da nominare per scelta, capitolo, spostamento verso il rosso]
  const LIGHT = {
    star: ['Una stella', 'Un prisma apre la luce in un arcobaleno. In quello di una stella mancano alcuni colori: li ha assorbiti il gas della sua superficie.',
      [['A', 'Calda (Vega, tipo A)', 'Le righe dell\'idrogeno sono più forti che in ogni altro tipo di stella. Quasi tutte le altre sono debolissime.'],
        ['G', 'Come il Sole (tipo G)', 'L\'idrogeno è debole, calcio e sodio sono forti. Eppure anche il Sole è quasi tutto idrogeno: a cambiare è la temperatura.'],
        ['M', 'Fredda (Betelgeuse, tipo M)', 'Compaiono bande larghe: sono molecole. Le lettere O B A F G K M sono nate proprio guardando queste righe.']],
      { A: ['hg', 'hb', 'ha'], G: ['ca', 'hb', 'mg', 'na', 'ha'], M: ['ca', 'na', 'ti'] }, 'star'],
    neb: ['Una nebulosa', 'Una nebulosa a emissione fa il contrario: quasi nessun arcobaleno, solo poche righe luminose. Ogni gas brilla con i suoi colori.',
      [['x', '', 'Clicca il nome di un gas sotto lo spettro. Il rosso delle foto a colori naturali è quasi tutto in una riga sola: Hα.']],
      { x: ['hb', 'o3', 'he', 'ha', 's2'] }, 'neb'],
    fil: ['I filtri', 'La luce delle città riempie tutto l\'arcobaleno, la nebulosa sta in poche righe. Un filtro a banda stretta lascia passare solo quelle.',
      [['0', 'Senza filtro', 'Arriva tutto: nebulosa e luce della città insieme. Il fondo chiaro copre i dettagli deboli.'],
        ['ha', 'Hα', 'Passa solo il rosso attorno a 656 nm. Un filtro largo 7 nm, se la luce della città fosse distribuita in modo uniforme, ne fermerebbe circa il 98%.'],
        ['o3', 'OIII', 'Passa solo il verde-azzurro dell\'ossigeno: si vede il gas più energico, vicino alle stelle calde.'],
        ['s2', 'SII', 'Passa solo lo zolfo. Il segnale di solito è debole: servono molte ore di posa.'],
        ['du', 'Dual band', 'Due finestre insieme, Hα e OIII: una camera a colori le registra nella stessa posa, una nel rosso e l\'altra nel verde e nel blu.']],
      { 0: ['hb', 'o3', 'ha', 's2'], ha: ['ha'], o3: ['o3'], s2: ['s2'], du: ['o3', 'ha'] }, 'fil'],
    gal: ['Una galassia', 'La luce di una galassia è la somma di miliardi di stelle, con le stesse righe scure. Se si allontana, però, sono tutte spostate verso il rosso; se si avvicina, verso il blu.',
      [['m', 'M101', 'Si allontana a circa 240 km/s: lo spostamento è meno di mezzo nanometro, nel disegno grande non si vede. È a circa 24 milioni di anni luce.', 0.0008],
        ['c', 'Ammasso della Chioma', 'Circa 6.900 km/s: il sodio passa da 589 a 603 nm. L\'ammasso è a circa 320 milioni di anni luce.', 0.023],
        ['e', 'Ammasso di galassie di Ercole', 'Circa 11.000 km/s: il sodio arriva a 611 nm. È Abell 2151, a circa 500 milioni di anni luce: non c\'entra con M13, l\'ammasso di stelle nella stessa costellazione. Più è lontana, più è spostata: così si stima la distanza.', 0.037]],
      { m: ['ca', 'mg', 'na'], c: ['ca', 'mg', 'na'], e: ['ca', 'mg', 'na'] }, 'gal'],
    cam: ['La tua camera', 'La stessa stella, la stessa camera. Cambia una cosa sola: un reticolo davanti all\'obiettivo, che separa i colori.',
      [['A', 'Vega', 'Le righe forti sono quelle dell\'idrogeno.'],
        ['G', 'Come il Sole', 'Qui compaiono calcio, magnesio e sodio. Nella realtà sono sottili: con un reticolo amatoriale sono molto più difficili da vedere di quelle di Vega.'],
        ['M', 'Betelgeuse', 'Le fasce larghe sono di una molecola, l\'ossido di titanio.']],
      { A: [], G: [], M: [] }, 'cam']
  };
  // Con la camera: [titolo, spiegazione] senza e con il reticolo.
  const GRATE = [['Le righe ci sono, ma non si vedono', 'Tutti i colori cadono nello stesso punto. I filtri rosso, verde e blu della camera li sommano in tre numeri: sai il colore della stella, ma non di che cosa è fatta. I numeri qui sono di una camera di esempio.'],
    ['Le righe si vedono', 'Il reticolo manda ogni colore in un punto diverso del sensore, e la stella diventa una striscia. Dove gli atomi hanno assorbito la luce, la striscia è più scura e la curva scende.']];
  const WINDOWS = { ha: ['ha'], o3: ['o3'], s2: ['s2'], du: ['ha', 'o3'] };
  const LINE_NAMES = { ha: 'Riga Hα', o3: 'Riga [OIII]', s2: 'Riga [SII]' };

  const LIGHT_TEXT = `
<h3>1. Aprire la luce</h3>
<p>La luce bianca è una miscela di colori. Un prisma, o un reticolo di righe sottilissime, li separa: esce una striscia che si chiama <b>spettro</b>. Lo strumento che lo registra è lo spettroscopio.</p>
<p>È il modo in cui sappiamo di che cosa sono fatte le stelle senza esserci mai andati. Una foto dice dove arriva la luce e quanta. Uno spettro dice chi l'ha emessa, a che temperatura e se si sta muovendo.</p>
<h3>2. Perché esistono le righe</h3>
<p data-k="atomo">Immagina gli elettroni di un atomo su una scala. Possono stare sui gradini, mai a metà. Se un elettrone scende, l'atomo emette luce. Se sale, l'assorbe. Il salto decide il colore, sempre lo stesso.</p>
<p>Ogni elemento ha una scala diversa, quindi righe diverse. L'idrogeno ha la più semplice: <b>Hα</b> è il salto dal terzo al secondo gradino, <b>Hβ</b> dal quarto al secondo, <b>Hγ</b> dal quinto al secondo.</p>
<h3>3. Righe scure e righe luminose</h3>
<p>Lo stesso gas può fare l'una o l'altra cosa. Dipende da che cosa ha dietro:</p>
<ul><li><b>Gas più freddo davanti a una sorgente calda:</b> toglie i suoi colori, e restano righe scure. È il caso delle stelle, dove la luce esce attraverso gli strati più esterni e freschi.</li><li><b>Gas acceso, con il buio dietro:</b> aggiunge i suoi colori, e si vedono righe luminose. È il caso delle nebulose.</li><li><b>Un corpo caldo e denso:</b> emette tutti i colori, senza righe. È il filamento di una lampadina.</li></ul>
<h3>4. Da dove viene la luce di una stella</h3>
<p>L'energia nasce nel <b>nucleo</b>, dove la fusione trasforma l'idrogeno in elio e produce raggi gamma. Quella luce però non esce così com'è: viene assorbita e riemessa un numero enorme di volte, e la sua energia impiega decine di migliaia di anni o più per arrivare fuori. Per strada perde ogni traccia di com'era all'inizio.</p>
<p>L'arcobaleno che vediamo parte dalla <b>superficie</b>, e i suoi colori dipendono dalla temperatura che c'è lì. Le righe scure si formano nell'ultimo strato di gas: nel Sole è spesso poche centinaia di chilometri, su un raggio di 700.000. Raccontano quindi la superficie della stella, non il suo centro.</p>
<p>Di solito la stella non ha prodotto gli elementi che si leggono in superficie: li ha ereditati dalla nube in cui è nata, arricchita da stelle morte prima di lei. Il sodio e il ferro del Sole vengono da lì. L'elio che il Sole fabbrica adesso resta quasi tutto nel nucleo.</p>
<h3>5. Come si riconosce un elemento</h3>
<p>Si scalda un gas in laboratorio e si misura la posizione delle sue righe. Poi si cercano le stesse posizioni nella luce della stella. Il sodio dà due righe gialle vicinissime, a 589,0 e 589,6 nm: nello spettro del Sole, proprio lì, ce ne sono due scure. Il confronto fu fatto da Kirchhoff e Bunsen verso il 1860, ed è ancora il metodo di oggi.</p>
<p>Una riga sola può ingannare, perché elementi diversi possono averne di molto vicine. Per questo si cerca tutta la serie, come si riconosce una persona dall'impronta intera e non da una linea.</p>
<p>Una riga più forte non vuol dire per forza più materia: conta molto anche la temperatura, come si vede nel prossimo capitolo.</p>
<h3>6. Le righe delle stelle</h3>
<p data-k="star">Le <button type="button" class="sk-link" data-to="stelle" data-sel="A">lettere delle stelle</button> sono nate così: si guardava quanto erano forti le righe dell'idrogeno, e A era la più forte. Poi si capì che l'ordine giusto era quello della temperatura.</p>
<p>Nel 1925 Cecilia Payne mostrò che le stelle sono fatte quasi tutte di idrogeno ed elio, e che le righe cambiano perché cambia il calore. In una stella fredda gli elettroni dell'idrogeno stanno in basso sulla scala e la serie di Hα quasi non si forma. In una caldissima molti sono stati strappati via. In mezzo, intorno ai 10.000 gradi, la riga è al massimo.</p>
<h3>7. Le righe delle nebulose</h3>
<p data-k="neb">In una <button type="button" class="sk-link" data-to="nebulose" data-sel="hii">regione HII</button> la luce ultravioletta strappa gli elettroni all'idrogeno. Quando tornano, scendono la scala un gradino alla volta, e uno dei salti è Hα.</p>
<p>L'ossigeno e lo zolfo brillano in un altro modo: li urtano gli elettroni liberi. Le parentesi quadre di <b>[OIII]</b> e <b>[SII]</b> indicano righe "proibite". Il nome inganna: sono solo molto lente. Nell'aria un atomo verrebbe urtato prima di emetterle. In una nebulosa ci sono spesso solo decine o centinaia di particelle per centimetro cubo, contro i 25 miliardi di miliardi dell'aria, e il tempo basta.</p>
<p>Per questo nell'Ottocento la riga verde delle nebulose non corrispondeva a niente di noto, e si pensò a un elemento nuovo, il "nebulio". Nel 1927 Ira Bowen capì che era ossigeno.</p>
<h3>8. Che cosa fanno i tuoi filtri</h3>
<p data-k="fil">Un filtro a banda stretta è una finestra larga pochi nanometri attorno a una riga. Il gas passa quasi tutto, la luce della città e della Luna quasi per niente. Per questo Hα funziona anche sotto un cielo inquinato.</p>
<p>Il prezzo è che si perde quasi tutta la luce delle stelle, delle galassie e della polvere, che è sparsa su tutto l'arcobaleno. Lì la banda stretta non aiuta.</p>
<p>Due cose da sapere: Hα e SII sono tutti e due rossi, quindi una camera a colori senza filtri non li distingue. E un filtro Hα largo 7 nm centrato su 656 lascia passare anche le due righe dell'azoto, <b>[NII]</b>, a 655 e 658 nm.</p>
<h3>9. Le righe che si spostano</h3>
<p data-k="gal">Nelle <button type="button" class="sk-link" data-to="galassie" data-sel="">galassie</button> lontane le righe sono quelle di sempre, ma tutte più a destra. Lo spostamento si chiama <b>redshift</b> e si indica con z: z = 0,023 vuol dire che ogni lunghezza d'onda è aumentata del 2,3%.</p>
<p>La causa è l'espansione dell'universo: mentre la luce viaggia, lo spazio si allarga e l'onda si allunga con lui. Più la galassia è lontana, più a lungo ha viaggiato la luce, più è spostata. Il redshift diventa così un modo per <button type="button" class="sk-link" data-to="distanze" data-sel="red">stimare la distanza</button>.</p>
<p>Per le galassie vicine il metodo non basta, perché conta anche il loro movimento. Andromeda (M31), per esempio, si avvicina: le sue righe sono spostate verso il blu.</p>
<h3>10. Che cosa si può leggere in una foto</h3>
<p data-k="cam">Ogni pixel misura quanta luce arriva attraverso un filtro largo circa 100 nm. Una riga scura è larga al massimo pochi nanometri, spesso una piccola frazione: nella somma sparisce, come una voce sola nel totale di uno scontrino. Con un reticolo invece conta la posizione sul sensore, quindi funziona anche una camera in bianco e nero.</p>
<p><b>Una foto non è uno spettro.</b> Con i filtri a banda stretta sai che la luce viene da una certa riga, ed è già molto. Ma non puoi misurare temperature, velocità o distanze: a.l. arcana lucis le prende dai cataloghi.</p>
<p>Se vuoi provare, esistono reticoli che si montano davanti alla camera come un filtro. Accanto a ogni stella appare il suo piccolo arcobaleno: in Vega le righe dell'idrogeno si vedono già con strumenti amatoriali.</p>`;
  const LIGHT_SOURCES = 'OpenStax Astronomy, cap. 5 (luce e spettri), 17 (spettri delle stelle), 20 (gas interstellare) e 26 (redshift); NIST Atomic Spectra Database (lunghezze d\'onda); Payne 1925, Stellar Atmospheres; Bowen 1927, Nature 120, 473; NASA/IPAC Extragalactic Database (velocità).';

  /** Disegno: la sorgente, il prisma e lo spettro da 380 a 700 nm. */
  const lightArt = (() => {
    const [A, B, N] = [380, 700, 150]; const TOP = 178; const BAND = 66; const SEEN = 5; // spostamento minimo visibile, in pixel
    const bell = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s));
    /** Colore indicativo di una lunghezza d'onda. */
    function rgb(w) {
      const c = w < 440 ? [(440 - w) / 60, 0, 1] : w < 490 ? [0, (w - 440) / 50, 1] : w < 510 ? [0, 1, (510 - w) / 20] : w < 580 ? [(w - 510) / 70, 1, 0] : w < 645 ? [1, (645 - w) / 65, 0] : [1, 0, 0];
      const f = w < 420 ? 0.35 + (0.65 * (w - 380)) / 40 : w > 660 ? 0.4 + (0.6 * (700 - w)) / 40 : 1;
      return c.map((v) => 255 * Math.max(0, v * f) ** 0.8);
    }
    const planck = (w, t) => (550 / w) ** 5 * (Math.exp(1.4388e7 / (550 * t)) - 1) / (Math.exp(1.4388e7 / (w * t)) - 1);
    /** Righe scure: [nm, profondità, larghezza]. Le larghezze sono esagerate, altrimenti non si vedrebbero. */
    const DARK = {
      A: [[388.9, 0.6, 1.7], [397, 0.7, 1.7], [410.2, 0.8, 1.7], [434, 0.85, 1.7], [486.1, 0.88, 1.7], [656.3, 0.8, 1.7]],
      G: [[393.4, 0.92, 1.5], [396.8, 0.9, 1.4], [410.2, 0.4, 0.7], [422.7, 0.45, 1], [430.8, 0.6, 1.5], [434, 0.5, 0.8], [438.3, 0.4, 0.8], [486.1, 0.65, 0.9], [517.5, 0.7, 1.3], [527, 0.4, 0.8], [589.3, 0.75, 1], [656.3, 0.75, 0.9]],
      M: [[393.4, 0.92, 1.5], [396.8, 0.9, 1.4], [422.7, 0.9, 1], [430.8, 0.6, 1.5], [438.3, 0.4, 0.8], [517.5, 0.7, 1.3], [589.3, 0.9, 1]]
    };
    function star(w, k, raw) {
      const p0 = planck(w, { A: 9600, G: 5770, M: 3600 }[k]); let i = raw ? p0 : Math.min(1, 0.8 * p0 + 0.12);
      for (const [c, p, s] of DARK[k]) i *= 1 - p * bell(w, c, s);
      if (k === 'M') for (const h of [476, 495, 516.7, 545, 584.7, 615.9, 665]) if (w >= h) i *= 1 - 0.62 * Math.exp((h - w) / 11);
      return i;
    }
    const BRIGHT = [[434, 0.4], [486.1, 0.62], [495.9, 0.55], [500.7, 0.95], [587.6, 0.32], [654.8, 0.3], [656.3, 1], [658.3, 0.4], [671.6, 0.4], [673.1, 0.36]];
    const gas = (w) => BRIGHT.reduce((m, [c, p]) => Math.max(m, p * bell(w, c, 0.75)), 0);
    const city = (w) => 0.4 + 0.18 * bell(w, 450, 12) + 0.15 * bell(w, 575, 45);
    const through = (w, pass) => !pass || pass.some((l) => Math.abs(w - LINES[l][0]) <= 4);
    function level(w, o) {
      if (o.part === 'star') return star(w, o.sub);
      if (o.part === 'gal') return star(w / (1 + o.z), 'G');
      return o.part === 'neb' ? Math.min(1, gas(w) + 0.03) : through(w, o.pass) ? Math.min(1, gas(w) + city(w)) : 0;
    }

    const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
    function noise(x, y, s) {
      const a = Math.floor(x); const b = Math.floor(y); const p = (x - a) ** 2 * (3 - 2 * (x - a)); const q = (y - b) ** 2 * (3 - 2 * (y - b));
      return (hash(a, b, s) * (1 - p) + hash(a + 1, b, s) * p) * (1 - q) + (hash(a, b + 1, s) * (1 - p) + hash(a + 1, b + 1, s) * p) * q;
    }
    const cloud = (x, y, s) => 0.5 * noise(x, y, s) + 0.27 * noise(2 * x, 2 * y, s + 1) + 0.15 * noise(4 * x, 4 * y, s + 2) + 0.08 * noise(8 * x, 8 * y, s + 3);
    let maps = null; // idrogeno, ossigeno e zolfo della nebulosa disegnata
    function nebula() {
      if (maps) return maps;
      maps = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const r = Math.hypot(i - N / 2, j - N / 2) / (N / 2); const wx = cloud(i / 30, j / 30, 5) * 3; const n = cloud(i / 26 + wx, j / 26, 9);
        const clear = 1 - Math.max(0, cloud(i / 18 + 3, j / 18 + wx, 20) - 0.52) * 3; const e = Math.max(0, 1 - (r / (0.72 + 0.5 * n)) ** 2.4);
        maps.push([Math.max(0, e * (n * 1.9 - 0.25) * clear), Math.max(0, Math.max(0, 1 - r / 0.75) ** 1.2 * n * 1.7 * clear), Math.max(0, e * r ** 1.2 * (n * 1.8 - 0.35) * clear)]);
      }
      return maps;
    }
    function source(doc, o) {
      const c = doc.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
      const radial = (r0, r1, stops) => { const g = x.createRadialGradient(75, 75, r0, 75, 75, r1); stops.forEach(([p, col]) => g.addColorStop(p, col)); return g; };
      if (o.part === 'star') {
        const [core, t, R] = { A: ['#ffffff', '170,200,255', 20], G: ['#fffdf0', '255,226,140', 20], M: ['#ffe2c4', '255,120,50', 34] }[o.sub];
        x.fillStyle = radial(R * 0.6, 74, [[0, `rgba(${t},.75)`], [0.4, `rgba(${t},.2)`], [1, `rgba(${t},0)`]]); x.fillRect(0, 0, N, N);
        x.fillStyle = radial(0, R, [[0, core], [0.7, `rgb(${t})`], [1, `rgba(${t},.85)`]]); x.beginPath(); x.arc(75, 75, R, 0, 7); x.fill();
        return c;
      }
      if (o.part === 'gal') {
        x.translate(75, 75); x.rotate(-0.5); x.scale(1, 0.55); x.translate(-75, -75);
        x.fillStyle = radial(0, 70, [[0, 'rgba(255,236,200,.95)'], [0.18, 'rgba(255,214,160,.45)'], [1, 'rgba(120,150,220,0)']]); x.fillRect(0, 0, N, N);
        for (let i = 0; i < 2600; i++) {
          const t = hash(i, 1, 1) * 8.5; const a = t + (i % 2) * Math.PI + (hash(i, 2, 1) - 0.5) * 0.7; const r = 5 + t * 7.2 + (hash(i, 3, 1) - 0.5) * 8; const q = hash(i, 4, 1);
          x.fillStyle = q < 0.06 ? 'rgba(255,110,140,.8)' : q < 0.5 ? 'rgba(170,195,255,.5)' : 'rgba(255,240,220,.4)'; x.fillRect(75 + r * Math.cos(a), 75 + r * Math.sin(a), 1.3, 1.6);
        }
        return c;
      }
      const im = x.createImageData(N, N); const on = (l) => (!o.pass || o.pass.includes(l) ? 1 : 0); const [H, O, S] = [on('ha'), on('o3'), on('s2')]; const haze = o.part === 'fil' && !o.pass;
      nebula().forEach((m, i) => {
        let r = H * m[0] * 1.1 + S * m[2] * 0.4; let g = H * m[0] * 0.2 + O * m[1] * 0.75; let b = H * m[0] * 0.3 + O * m[1] * 0.85;
        if (haze) { const k = 0.3 + 0.35 * (Math.floor(i / N) / N); r = r * 0.55 + k * 1.05; g = g * 0.55 + k * 0.88; b = b * 0.55 + k * 0.72; }
        im.data.set([255 * Math.min(1, r + 0.03), 255 * Math.min(1, g + 0.035), 255 * Math.min(1, b + 0.06), 255 * Math.max(0, Math.min(1, (74 - Math.hypot(i % N - 75, Math.floor(i / N) - 75)) / 2))], i * 4);
      });
      x.putImageData(im, 0, 0);
      for (let i = 0; i < 46; i++) { const r = 70 * Math.sqrt(hash(i, 7, 2)); const t = 6.28 * hash(i, 8, 2); x.fillStyle = o.pass ? 'rgba(255,255,255,.4)' : 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(75 + r * Math.cos(t), 75 + r * Math.sin(t), (0.5 + hash(i, 9, 2) * 0.9) * (o.pass ? 0.7 : 1), 0, 7); x.fill(); }
      return c;
    }

    /** o: { part, sub, z, pass, line, marks }. Restituisce { height, at(riga) }: dove finisce il disegno e dove cade una riga. */
    const art = (cv, W, o) => {
      const doc = cv.ownerDocument; const win = doc.defaultView; const D = cv.res || Math.min(2, win.devicePixelRatio || 1); const font = Math.max(11, Math.min(18, parseFloat(win.getComputedStyle(cv).fontSize)));
      const height = TOP + BAND + 12 + font * 1.2; cv.width = Math.round(W * D); cv.height = Math.round(height * D); cv.style.height = `${height}px`;
      const x = cv.getContext('2d'); x.scale(D, D); x.font = `${font}px ${win.getComputedStyle(cv).fontFamily}`;
      const X = (w) => ((w - A) / (B - A)) * W; const at = (l) => X(LINES[l][0] * (1 + o.z)); const px = Math.max(W * 0.52, 215); const py = 62;
      const path = (c, w, ...p) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
      x.drawImage(source(doc, o), 6, 6, 152, 152);
      const beam = x.createLinearGradient(142, 0, px, 0); beam.addColorStop(0, 'rgba(255,255,255,.05)'); beam.addColorStop(1, 'rgba(255,255,255,.75)'); path(beam, 3, [142, 76], [px - 9, py + 4]);
      for (let i = 0; i < W; i += 1 / D) {
        const w = A + ((B - A) * i) / W; const v = level(w, o); const c = rgb(w); const k = c.map(Math.round).join();
        const g = x.createLinearGradient(0, py, 0, TOP); g.addColorStop(0, `rgba(${k},${0.02 + 0.1 * v})`); g.addColorStop(1, `rgba(${k},${0.34 * v})`);
        path(g, 1 / D + 0.35, [px + 9 + (i / W - 0.5) * 8, py + 4], [i, TOP]);
        x.fillStyle = `rgb(${c.map((q) => Math.round(q * v + 6)).join()})`; x.fillRect(i, TOP, 1 / D + 0.4, BAND);
      }
      const glass = x.createLinearGradient(px - 32, py - 30, px + 32, py + 26); glass.addColorStop(0, 'rgba(210,230,255,.38)'); glass.addColorStop(0.5, 'rgba(150,180,225,.14)'); glass.addColorStop(1, 'rgba(230,240,255,.32)');
      x.beginPath(); x.moveTo(px, py - 30); x.lineTo(px + 32, py + 26); x.lineTo(px - 32, py + 26); x.closePath(); x.fillStyle = glass; x.fill(); x.strokeStyle = 'rgba(225,238,255,.75)'; x.lineWidth = 1.2; x.stroke();
      x.fillStyle = '#9aa4b8'; x.fillText('prisma', px + 30, py - 14);
      if (o.pass) { x.strokeStyle = '#ffd166'; x.lineWidth = 1.5; for (const l of o.pass) x.strokeRect(at(l) - X(A + 4), TOP - 3, 2 * X(A + 4), BAND + 6); }
      if (o.z && Math.abs(at('na') - X(LINES.na[0])) > SEEN) {
        for (const l of o.marks) {
          const a = X(LINES[l][0]); const b = at(l); x.setLineDash([3, 3]); path('#ffffff', 1.3, [a, TOP - 12], [a, TOP + BAND]); x.setLineDash([]);
          const d = Math.sign(b - a); if (Math.abs(b - a) > SEEN) { path('#ffd166', 1.3, [a, TOP - 8], [b, TOP - 8]); path('#ffd166', 1.3, [b - 5 * d, TOP - 12], [b, TOP - 8], [b - 5 * d, TOP - 4]); }
        }
        x.font = `${Math.min(font, 13)}px ${win.getComputedStyle(cv).fontFamily}`; const t = 'tratteggio: dove sarebbero da ferma'; const w = x.measureText(t).width;
        x.fillStyle = '#0b101ccc'; x.fillRect(W - w - 10, TOP - 36, w + 10, 19); x.fillStyle = '#e8ecf4'; x.fillText(t, W - w - 5, TOP - 22); x.font = `${font}px ${win.getComputedStyle(cv).fontFamily}`;
      }
      if (o.line) { const p = at(o.line); path('#ffd166', 1.5, [p, TOP + BAND], [p, height]); if (!o.pass) x.strokeRect(p - X(A + 4), TOP - 3, 2 * X(A + 4), BAND + 6); }
      x.textAlign = 'center'; x.fillStyle = '#9aa4b8';
      for (let w = 400; w < 700; w += W < 420 ? 100 : 50) { path('#5a6a8c', 1, [X(w), TOP + BAND], [X(w), TOP + BAND + 5]); const t = `${w}${w === 400 ? ' nm' : ''}`; x.fillText(t, Math.max(x.measureText(t).width / 2, X(w)), TOP + BAND + 7 + font); }
      return { height, at, tiny: !!o.z && Math.abs(at('na') - X(LINES.na[0])) <= SEEN };
    };
    /**
     * Spostamento troppo piccolo per lo spettro intero: ingrandimento attorno a una delle due righe
     * del sodio. Mostra la posizione della riga, non la sua larghezza. Restituisce l'ingrandimento.
     */
    function zoom(cv, W, z) {
      const win = cv.ownerDocument.defaultView; const D = cv.res || Math.min(2, win.devicePixelRatio || 1); const css = win.getComputedStyle(cv); const f = Math.max(11, Math.min(16, parseFloat(css.fontSize) * 0.92));
      const top = 2.9 * f; const band = 40; const H = Math.round(top + band + 1.9 * f); cv.width = Math.round(W * D); cv.height = Math.round(H * D); cv.style.height = `${H}px`;
      const x = cv.getContext('2d'); x.scale(D, D); x.font = `${f}px ${css.fontFamily}`;
      const REST = 588.995; const shift = REST * z; const span = Math.abs(shift) * 5; const mid = REST + shift / 2; const X = (w) => W / 2 + ((w - mid) / span) * W;
      const line = (c, w, dash, a, b, p, q) => { x.strokeStyle = c; x.lineWidth = w; x.setLineDash(dash); x.beginPath(); x.moveTo(a, b); x.lineTo(p, q); x.stroke(); x.setLineDash([]); };
      x.fillStyle = `rgb(${rgb(REST).map((v) => Math.round(v * 0.85)).join()})`; x.fillRect(0, top, W, band);
      const [a, b] = [X(REST), X(REST + shift)]; const d = Math.sign(z);
      line('#0b0d14', 4, [], b, top, b, top + band); line('#ffffff', 1.6, [4, 3], a, top - 8, a, top + band);
      line('#ffd166', 1.6, [], a + 3 * d, top - 5, b, top - 5); line('#ffd166', 1.6, [], b - 5 * d, top - 9, b, top - 5); line('#ffd166', 1.6, [], b - 5 * d, top - 1, b, top - 5);
      x.fillStyle = '#e8ecf4'; x.textAlign = d > 0 ? 'right' : 'left'; x.fillText('da ferma', a - 8 * d, top - 0.7 * f); x.fillStyle = '#ffd166'; x.textAlign = d > 0 ? 'left' : 'right'; x.fillText('questa galassia', b + 8 * d, top - 0.7 * f);
      // Tacche in nanometri: abbastanza cifre da distinguerle.
      const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5].find((s) => span / s <= (W < 420 ? 3.5 : 5.5)) || 10; const k = step < 0.1 ? 2 : step < 1 ? 1 : 0;
      x.fillStyle = '#9aa4b8'; x.textAlign = 'center';
      for (let w = Math.ceil((mid - span / 2) / step) * step; w < mid + span / 2; w += step) { const t = `${w.toFixed(k).replace('.', ',')} nm`; const h = x.measureText(t).width / 2; if (X(w) < h || X(w) > W - h) continue; line('#5a6a8c', 1, [], X(w), top + band, X(w), top + band + 5); x.fillText(t, X(w), top + band + 6 + f); }
      return (B - A) / span;
    }
    /** Luce raccolta a una lunghezza d'onda, per il grafico della camera (fotoni, valori relativi). */
    const photons = (w, k) => star(w, k, true) * (w / 550);
    return Object.assign(art, { rgb, photons, zoom });
  })();

  /** Disegno "La tua camera": o = { sub: tipo di stella, t: 0 senza reticolo … 1 con il reticolo }. Restituisce l'altezza. */
  const camArt = (() => {
    const [A, B] = [380, 700]; const STAR = { A: ['Vega', '205,222,255'], G: ['Stella', '255,240,205'], M: ['Betelgeuse', '255,170,110'] };
    const NAMES = { A: [[434, 'Idrogeno Hγ'], [486.1, 'Idrogeno Hβ'], [656.3, 'Idrogeno Hα']], G: [[395, 'Calcio'], [486.1, 'Idrogeno Hβ'], [517.5, 'Magnesio'], [589.3, 'Sodio'], [656.3, 'Idrogeno Hα']], M: [[589.3, 'Sodio'], [618, 'Ossido di titanio']] };
    return (cv, W, { sub, t }) => {
      const win = cv.ownerDocument.defaultView; const D = cv.res || Math.min(2, win.devicePixelRatio || 1); const css = win.getComputedStyle(cv); const f = Math.max(12, Math.min(18, parseFloat(css.fontSize) * 0.94)); const sm = W < 480;
      const y0 = 56; const frame = 122 + 2.6 * f; const fh = 104; const read = frame + fh + 1.9 * f; const base = read + 3.4 * f + 118; const H = Math.round(base + 1.7 * f);
      cv.width = Math.round(W * D); cv.height = Math.round(H * D); cv.style.height = `${H}px`; const x = cv.getContext('2d'); x.scale(D, D);
      const font = (w) => { x.font = `${w ? '600 ' : ''}${f}px ${css.fontFamily}`; }; const text = (s, a, b, c = '#e8ecf4', al = 'left', w = 0) => { font(w); x.textAlign = al; x.fillStyle = c; x.fillText(s, a, b); };
      const line = (c, w, a, b, p, q) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(p, q); x.stroke(); };
      const [name, c] = STAR[sub]; const glow = (a, b, r, o) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},${o})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); };
      const disc = (a, b, r) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
      const F = (l) => lightArt.photons(l, sub); let top = 0; for (let l = A; l <= B; l++) top = Math.max(top, F(l)); const rgb = (l) => lightArt.rgb(l).map(Math.round).join();
      // Il percorso della luce
      const gx = W * 0.42; const sw = sm ? 30 : 42; const sx = W - sw - 14; glow(34, y0, 34, 0.9); disc(34, y0, 7); line(`rgba(${c},.9)`, 4, 48, y0, t > 0.02 ? gx : sx, y0); text(name, 8, y0 + 50 + f, '#c7cede');
      if (t > 0.02) {
        for (let l = A; l <= B; l += 4) line(`rgba(${rgb(l)},.6)`, 2, gx, y0, sx, y0 + ((l - 540) / 160) * 38 * t);
        x.globalAlpha = t; x.fillStyle = '#1b2540'; x.fillRect(gx - 5, y0 - 44, 10, 88); x.strokeStyle = '#ffd166'; x.lineWidth = 1.5; x.strokeRect(gx - 5, y0 - 44, 10, 88); for (let i = -40; i < 42; i += 4) line('#ffd16699', 1, gx - 4, y0 + i, gx + 4, y0 + i);
        text('reticolo', gx, y0 + 50 + f, '#ffd166', 'center'); x.globalAlpha = 1;
      }
      x.fillStyle = '#2a3552'; x.fillRect(sx, y0 - 48, sw, 96); x.fillStyle = '#7ab8ff'; x.fillRect(sx, y0 - 44, 4, 88); text('camera', W - 4, y0 + 50 + f, '#9fc7ff', 'right');
      // Il fotogramma
      text('Quello che registra la camera', 0, frame - 0.6 * f, '#e8ecf4', 'left', 1); x.fillStyle = '#03050a'; x.fillRect(0, frame, W, fh); x.save(); x.beginPath(); x.rect(0, frame, W, fh); x.clip();
      const x0 = 26; const ym = frame + fh / 2; const xa = x0 + 44; const xb = W - 12; const X = (l) => xa + ((l - A) / (B - A)) * (xb - xa);
      for (const [a, b, r] of [[0.3, 0.17, 1.2], [0.55, 0.86, 1], [0.7, 0.13, 1.4], [0.17, 0.87, 1], [0.86, 0.83, 1.1]]) { const p = a * W; const q = frame + b * fh; disc(p, q, r); if (t > 0.02) for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${rgb(A + i * 8)},${0.4 * t})`; x.fillRect(p + t * (12 + i * 1.5), q - 1, 2, 2); } }
      if (t > 0.02) for (let i = 0; i <= xb - xa; i++) { const l = A + (i / (xb - xa)) * (B - A); x.fillStyle = `rgba(${rgb(l)},${(F(l) / top) ** 0.9})`; x.fillRect(x0 + t * (xa + i - x0), ym - 11, 1.6, 22); }
      glow(x0, ym, 26 - 8 * t, 0.95); disc(x0, ym, 5.5 - 1.5 * t); x.restore();
      // Che cosa resta: tre numeri, oppure la curva
      const a0 = Math.max(0, 1 - 2.5 * t); const a1 = Math.max(0, (t - 0.6) / 0.4);
      if (a0) {
        x.globalAlpha = a0; text('Che cosa resta: tre numeri', 0, read, '#e8ecf4', 'left', 1);
        const sum = [[605, 32], [535, 34], [462, 30]].map(([m, s]) => { let v = 0; for (let l = A; l <= B; l += 2) v += F(l) * Math.exp(-((l - m) ** 2) / (2 * s * s)); return v; }); const m = Math.max(...sum); const x1 = 3.9 * f;
        [['Rosso', '#ff6b6b'], ['Verde', '#5fd68a'], ['Blu', '#6ea8ff']].forEach(([n, k], i) => { const q = read + f + i * 44; const w = (W - x1 - 3.4 * f) * sum[i] / m; text(n, 0, q + 14 + f * 0.36, '#c7cede'); x.fillStyle = k; x.fillRect(x1, q, w, 28); text(String(Math.round(100 * sum[i] / m)), x1 + w + 8, q + 14 + f * 0.36, '#e8ecf4', 'left', 1); }); x.globalAlpha = 1;
      }
      if (a1) {
        x.globalAlpha = a1; text(sm ? 'Quanta luce in ogni punto' : 'Quanta luce arriva in ogni punto della striscia', 0, read, '#e8ecf4', 'left', 1); const h = base - read - 3.4 * f - 6; const Y = (l) => base - (h * F(l)) / top;
        const g = x.createLinearGradient(xa, 0, xb, 0); for (let i = 0; i <= 20; i++) g.addColorStop(i / 20, `rgba(${rgb(A + i * 16)},.4)`);
        x.beginPath(); for (let l = A; l <= B; l += 0.5) if (l === A) x.moveTo(X(l), Y(l)); else x.lineTo(X(l), Y(l)); x.strokeStyle = '#e8ecf4'; x.lineWidth = 1.6; x.stroke(); x.lineTo(xb, base); x.lineTo(xa, base); x.closePath(); x.fillStyle = g; x.fill();
        const ends = [-99, -99]; font(0);
        for (const [l, n] of NAMES[sub]) { const w = x.measureText(n).width; const p = X(l); const m = Math.max(w / 2, Math.min(W - w / 2, p)); const row = m - w / 2 > ends[0] + 8 ? 0 : 1; ends[row] = m + w / 2; const q = read + (1.4 + row * 1.3) * f; text(n, m, q, '#ffd166', 'center'); x.setLineDash([3, 3]); line('#ffd166aa', 1.2, p, q + 5, p, Y(l) - 3); x.setLineDash([]); }
        text('violetto', xa, H - 4, '#a3adc2'); text('rosso', xb, H - 4, '#a3adc2', 'right'); x.globalAlpha = 1;
      }
      return H;
    };
  })();

  /** Oggetti della foto di cui lo spettro dice qualcosa: [{ text, part, line, i, why }]. */
  function lightInPhoto(ctx) {
    const full = (x) => esc(x.common ? `${x.name} (${x.common})` : x.name); const out = [];
    for (const x of ctx.nebulae || []) {
      const maybe = x.candidate ? 'probabilmente ' : '';
      if (x.type === 'hii') out.push({ text: `${x.name} · Hα`, part: 'neb', line: 'ha', full: plain(full(x)), i: x.i, why: `<b>${full(x)}</b> è ${maybe}una regione HII: di solito la sua riga più forte è Hα` });
      else if (x.type === 'pn') out.push({ text: `${x.name} · OIII`, part: 'neb', line: 'o3', full: plain(full(x)), i: x.i, why: `<b>${full(x)}</b> è ${maybe}una planetaria: spesso la riga più forte è [OIII]` });
      else if (x.type === 'snr') out.push({ text: `${x.name} · SII`, part: 'neb', line: 's2', full: plain(full(x)), i: x.i, why: `<b>${full(x)}</b> è ${maybe}un resto di supernova: nei filamenti urtati [SII] è forte rispetto a Hα` });
      else if (x.type === 'rif') out.push({ text: `${x.name} · luce riflessa`, part: 'star', line: null, full: plain(full(x)), i: x.i, why: `<b>${full(x)}</b> riflette la luce di una stella: il suo spettro somiglia a quello della stella, con le righe scure` });
    }
    for (const x of ctx.galaxies || []) {
      const s = galaxyShift(x);
      out.push({ text: `${x.name} · ${s.brief}`, name: x.name, part: 'gal', line: null, full: x.name, i: x.i, shift: s, why: `<b>${esc(x.name)}</b> è una galassia: ${s.known ? `${s.brief} a circa ${s.speed} km/s, quindi le sue righe sono spostate verso il ${s.side}` : 'la sua velocità non è nei cataloghi, quindi non si può dire di quanto sono spostate le sue righe'}` });
    }
    return out;
  }

  /** Spostamento delle righe di una galassia della foto, dalla sua velocità di catalogo (rispetto al Sole). */
  function galaxyShift({ vel = null }) {
    if (!vel) return { known: false, z: 0, brief: 'velocità non nota', text: 'Nei cataloghi di a.l. arcana lucis non c\'è la sua velocità: non si può dire di quanto si spostano le righe, né da che parte. Qui le vedi come se la galassia fosse ferma. Lo spettro è un esempio.' };
    const v = Math.abs(vel); const z = vel / 299792.458; const d = Math.abs(589.3 * z); const side = vel > 0 ? 'rosso' : 'blu';
    const speed = (v < 1000 ? Math.round(v) : Math.round(v / 10) * 10).toLocaleString('it-IT', { useGrouping: 'always' }); const nm = d.toFixed(d < 1 ? 2 : 1).replace('.', ',');
    const note = v < 600 ? 'La velocità è misurata dal Sole, che gira attorno al centro della Via Lattea a più di 200 km/s: con numeri così piccoli conta molto anche il movimento del Sole.'
      : v < 1500 ? 'Con velocità di questo ordine conta ancora molto il movimento proprio della galassia: per sapere quanto è lontana sono meglio altri metodi.'
        : 'Più una galassia è lontana, più di solito le sue righe sono spostate verso il rosso: così se ne può stimare la distanza.';
    return { known: true, z, speed, side, brief: vel > 0 ? 'si allontana' : 'si avvicina',
      text: `${vel > 0 ? 'Si allontana' : 'Si avvicina'} a circa ${speed} km/s: il sodio si sposta di ${nm} nm verso il ${side}. ${note} La velocità viene dal catalogo, lo spettro è un esempio.` };
  }

  /** I filtri indicati per la foto: [righe che passano], o null se passa anche altra luce. */
  function photoFilters(colors) {
    const l = colors && colors.lights ? colors.lights.filter((x) => WINDOWS[x]) : [];
    return l.length ? { label: colors.label, pass: l } : null;
  }

  /** Come render(), per "Spettroscopia": stessi nomi e stesse funzioni restituite. */
  function renderLight(box, { ctx, select, onSpot, page, onGo, onBack, from, restore, back, share }) {
    const doc = box.ownerDocument; const win = doc.defaultView; const k = `skd${++uid}`; const list = lightInPhoto(ctx); const chips = list.slice(0, 6); const mine = photoFilters(ctx.colors);
    const options = (p) => (p === 'fil' && mine ? [...LIGHT.fil[2], ['mio', `I tuoi: ${mine.label}`, `Quelli che hai indicato per questa foto. ${mine.pass.length > 1 ? 'Passano solo queste righe' : 'Passa solo questa riga'}: ${andList(mine.pass.map((l) => ({ ha: 'Hα', o3: '[OIII]', s2: '[SII]' })[l]))}. Tutto il resto dell'arcobaleno resta fuori.`]] : p === 'gal' ? [...chips.flatMap((c, j) => (c.part === 'gal' ? [[`f${j}`, c.name, c.shift.text, c.shift.z]] : [])), ...LIGHT.gal[2].filter((o) => !chips.some((c) => c.name === o[1]))] : LIGHT[p][2]);
    // Galassie: prima quella della foto di cui si conosce la velocità, altrimenti l'esempio della Chioma.
    const first = (p) => { if (p !== 'gal') return options(p)[0][0]; const j = chips.findIndex((c) => c.part === 'gal' && c.shift.known); return j >= 0 ? `f${j}` : 'c'; };
    let part = 'star'; let sub = 'A'; let line = null; let chip = -1; let ids = []; let grate = 0; let gt = 0; let raf = 0;
    if (LIGHT[select]) { part = select; sub = select === 'gal' ? 'c' : first(part); } else if (LINES[select]) { part = 'neb'; sub = 'x'; line = select; }
    else if (!page && !from && list.length) { part = list[0].part; sub = first(part); line = list[0].line; }
    const last = `${list.length ? `<ul>${chips.map((x) => `<li>${x.why}.</li>`).join('')}</ul>${list.length > 6 ? `<p>${list.length === 7 ? "C'è un altro oggetto" : `Ci sono altri ${list.length - 6} oggetti`} dello stesso genere.</p>` : ''}` : ''}${mine ? `<p>Hai indicato <b>${esc(mine.label)}</b>: nella foto c'è solo la luce di ${andList(mine.pass.map((l) => ({ ha: 'Hα', o3: '[OIII]', s2: '[SII]' })[l]))}${ctx.colors.starsRgb ? ', a parte le stelle, riprese in RGB' : ''}.</p>` : ''}`;
    box.innerHTML = `${back}<h2 id="${k}t">Che cosa racconta la luce</h2>
<div class="sk-row sk-mid" role="group" aria-label="Da dove viene la luce">${Object.entries(LIGHT).map(([p, v]) => `<button type="button" class="sk-btn" data-part="${p}">${v[0]}</button>`).join('')}</div>
<p class="sk-lead"></p><div class="sk-row sk-mid sk-grate" role="group" aria-label="Davanti alla camera" hidden><button type="button" class="sk-btn" data-grate="0">Senza reticolo</button><button type="button" class="sk-btn" data-grate="1">Con il reticolo</button></div><div class="sk-spec"><canvas role="img"></canvas><div></div></div><div class="sk-zoom" hidden><canvas role="img"></canvas><p class="sk-mut"></p></div>
<div class="sk-row sk-subs" role="group" aria-label="Esempi"></div>${shareHtml(share)}<div class="sk-now" aria-live="polite" aria-atomic="true"></div>
<div class="sk-key"><b>Come si legge</b><dl><dt>nm</dt><dd>nanometri, miliardesimi di metro. Misurano la lunghezza d'onda, che per l'occhio è il colore. Un capello è largo circa 70.000 nm</dd><dt>righe</dt><dd>i punti più scuri o più luminosi: ognuno è la firma di un gas. Qui sono più larghe del vero, altrimenti non si vedrebbero</dd></dl></div>
${chips.length ? `<p class="sk-lab sk-mine">Nella tua foto</p><div class="sk-row sk-mine">${chips.map((c, j) => `<button type="button" class="sk-btn" data-chip="${j}">${esc(c.text)}</button>`).join('')}</div><div class="sk-row sk-spot" aria-live="polite"></div>` : ''}
<button type="button" class="sk-btn" data-sk="more" aria-expanded="false" aria-controls="${k}d">Approfondisci</button>
<div class="sk-deep" id="${k}d" hidden><div class="sk-text">${LIGHT_TEXT}${last ? `<h3>11. Che cosa c'è nella tua foto</h3>${last}<p class="sk-mut">È ciò che ci si aspetta dal tipo di oggetto, non una misura fatta sulla foto.</p>` : ''}</div><p class="sk-mut">Fonti: ${esc(LIGHT_SOURCES)}</p><button type="button" class="sk-btn" data-sk="top">Torna al disegno</button></div>`;
    if (!onGo) for (const a of box.querySelectorAll('.sk-link')) a.replaceWith(a.textContent);
    const host = box.querySelector('.sk-spec'); const cv = host.querySelector('canvas'); const names = host.lastElementChild; let drawnW = 0; const lens = box.querySelector('.sk-zoom');
    function draw() {
      const W = host.clientWidth; if (!W) return; drawnW = W;
      if (part === 'cam') {
        lens.hidden = true; names.innerHTML = ''; host.style.height = `${camArt(cv, W, { sub, t: gt })}px`;
        cv.setAttribute('aria-label', `${options(part).find((o) => o[0] === sub)[1]}, ${grate ? 'con il reticolo: la stella diventa una striscia di colori con le righe scure' : 'senza reticolo: la stella è un punto e restano tre numeri, rosso, verde e blu'}`); return;
      }
      const { pass, z, marks } = scene();
      const r = lightArt(cv, W, { part, sub, z, pass, line, marks });
      cv.setAttribute('aria-label', `${LIGHT[part][0]}: ${LIGHT[part][1]}`);
      lens.hidden = !r.tiny;
      if (r.tiny) {
        const m = lightArt.zoom(lens.firstElementChild, W, z); const p = 10 ** Math.floor(Math.log10(m));
        lens.firstElementChild.setAttribute('aria-label', `Una riga del sodio ingrandita: è spostata verso il ${z > 0 ? 'rosso' : 'blu'}`);
        lens.lastElementChild.textContent = `Lo spostamento è troppo piccolo per lo spettro intero. Qui una delle due righe del sodio è ingrandita circa ${(Math.round(m / p) * p).toLocaleString('it-IT')} volte: conta la posizione, la larghezza vera è molto maggiore.`;
      }
      // Nomi sotto lo spettro: su più righe se si toccherebbero.
      names.innerHTML = marks.map((l) => `<button type="button" class="sk-lb" data-line="${l}" aria-pressed="${l === line}">${LINES[l][1]}</button>`).join('');
      const ends = []; let h = 0;
      for (const b of names.children) {
        const w = b.offsetWidth; const x0 = Math.max(0, Math.min(W - w, r.at(b.dataset.line) - w / 2)); let row = 0; while (ends[row] !== undefined && x0 < ends[row] + 5) row++;
        ends[row] = x0 + w; h = b.offsetHeight; b.style.left = `${x0}px`; b.style.top = `${r.height + 2 + row * (h + 2)}px`;
      }
      host.style.height = `${r.height + 4 + ends.length * (h + 2)}px`;
    }
    /** Che cosa mostra il disegno: filtri, spostamento delle righe, righe con il nome. */
    function scene() {
      const opt = options(part).find((o) => o[0] === sub); const pass = part !== 'fil' || sub === '0' ? null : sub === 'mio' ? mine.pass : WINDOWS[sub]; const z = opt[3] || 0;
      const marks = sub === 'mio' ? Object.keys(LINES).filter((l) => mine.pass.includes(l)).sort((a, b) => LINES[a][0] - LINES[b][0]) : part === 'gal' ? LIGHT.gal[3].c.filter((l) => LINES[l][0] * (1 + z) < 695) : LIGHT[part][3][sub];
      return { opt, pass, z, marks };
    }
    /** Il disegno di adesso su una tela sola, con i nomi delle righe e l'eventuale ingrandimento, che nella scheda sono a parte. */
    function take(W, tall, res, size) {
      if (part === 'cam') return onCopy(box, { res, font: size }, (c) => camArt(c, W, { sub, t: grate }));
      const { pass, z, marks } = scene(); let r; const a = onCopy(box, { res, font: size }, (c) => { r = lightArt(c, W, { part, sub, z, pass, line, marks }); }); const zoom = r.tiny ? onCopy(box, { res, font: size }, (c) => lightArt.zoom(c, W, z)) : null;
      return onCopy(box, { res, font: size }, (c) => {
        const x = c.getContext('2d'); const font = `${size}px ${win.getComputedStyle(c).fontFamily}`; x.font = font; const lh = size * 1.55; const ends = [];
        const put = marks.map((l) => { const w = x.measureText(LINES[l][1]).width + 12; const X = Math.max(0, Math.min(W - w, r.at(l) - w / 2)); let row = 0; while (ends[row] !== undefined && X < ends[row] + 5) row++; ends[row] = X + w; return [l, X, row, w]; });
        const y0 = r.height + 4; const y1 = y0 + ends.length * lh + (zoom ? size * 2.4 : 0); c.width = Math.round(W * res); c.height = Math.round(y1 * res) + (zoom ? zoom.height : 0); x.drawImage(a, 0, 0); if (zoom) x.drawImage(zoom, 0, Math.round(y1 * res));
        x.setTransform(res, 0, 0, res, 0, 0); x.font = font; x.textAlign = 'center';
        for (const [l, X, row, w] of put) { const Y = y0 + row * lh; if (l === line) { x.fillStyle = 'rgba(255,209,102,.16)'; x.beginPath(); x.roundRect(X, Y, w, lh - 3, 6); x.fill(); } x.fillStyle = l === line ? '#ffd166' : '#c7cede'; x.fillText(LINES[l][1], X + w / 2, Y + size * 1.02); }
        if (zoom) { x.textAlign = 'left'; x.fillStyle = '#9aa4b8'; x.fillText('Una riga del sodio, molto ingrandita', 0, y1 - size * 0.8); }
      });
    }
    const shotKey = () => JSON.stringify(['spettro', part, sub, line, part === 'cam' ? grate : 0, chip]);
    /** La vista di adesso, con l'oggetto della foto a cui si riferisce. */
    function shot() {
      const { opt } = part === 'cam' ? { opt: options(part).find((o) => o[0] === sub) } : scene(); const own = chip >= 0 ? [chips[chip]] : part === 'gal' ? (sub[0] === 'f' ? [chips[sub.slice(1)]] : []) : list.filter((c) => c.part === part && (!line || !c.line || c.line === line || part !== 'neb')); const now = box.querySelector('.sk-now');
      const kind = { star: 'una stella', neb: 'una nebulosa', gal: 'una galassia' }[part]; const title = own.length === 1 ? `La luce di ${own[0].full}` : kind ? `La luce di ${kind}` : part === 'fil' ? 'Che cosa fa un filtro' : 'Vedere le righe con la tua camera';
      const say = now.querySelector('p').textContent;
      return { key: shotKey(), kind: 'spettro', topic: 'Spettro', title, line: line ? `${LINES[line][2]}` : part === 'gal' && own.length ? (own[0].shift.known ? `${own[0].shift.brief[0].toUpperCase()}${own[0].shift.brief.slice(1)} a circa ${own[0].shift.speed} km/s` : 'Velocità non nota: righe come se fosse ferma') : part === 'cam' ? GRATE[grate][0] : opt[1] || LIGHT[part][1].split(/(?<=\.)\s/)[0], list: [],
        text: [LIGHT[part][1], printable(`${now.querySelector('h3').textContent}. ${say}`), ...(part === 'gal' ? [] : own.slice(0, 3).map((c) => dotted(plain(c.why))))].filter((t) => t && !/^Le righe della nebulosa\.$/.test(t)),
        read: part === 'cam' ? 'Il disegno è un esempio, non una misura fatta sulla foto.' : 'I numeri sono le lunghezze d\'onda in nanometri (nm), che per l\'occhio sono i colori. Ogni riga è la firma di un gas; qui le righe sono più larghe del vero. Lo spettro è un esempio, non una misura fatta sulla foto.', take };
    }
    const exp = sharing(box, share, shotKey, shot);
    /** Il punto si apre in una striscia, o si richiude. */
    function open(v) {
      grate = v; win.cancelAnimationFrame(raf); if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) gt = v; mark();
      const go = () => { if (!cv.isConnected || part !== 'cam') { gt = grate; return; } gt += Math.sign(grate - gt) * Math.min(0.03, Math.abs(grate - gt)); draw(); if (gt !== grate) raf = win.requestAnimationFrame(go); }; if (gt !== v) go();
    }
    function mark() {
      const opt = options(part).find((o) => o[0] === sub);
      box.querySelector('.sk-grate').hidden = part !== 'cam'; for (const b of box.querySelectorAll('[data-grate]')) b.setAttribute('aria-pressed', String(Number(b.dataset.grate) === grate));
      for (const b of box.querySelectorAll('[data-part]')) b.setAttribute('aria-pressed', String(b.dataset.part === part));
      for (const b of box.querySelectorAll('.sk-mine [data-chip]')) b.setAttribute('aria-pressed', String(Number(b.dataset.chip) === chip));
      box.querySelector('.sk-lead').textContent = LIGHT[part][1];
      // Galassie: quelle della foto stanno accanto al disegno, gli esempi dopo "Per confronto".
      const own = part === 'gal' && chips.some((c) => c.part === 'gal');
      box.querySelector('.sk-subs').innerHTML = opt[1] ? options(part).map((o, n, all) => { const f = own && o[0][0] === 'f'; return `${own && !f && all[n - 1][0][0] === 'f' ? '<span class="sk-mut sk-ref">Per confronto</span>' : ''}<button type="button" class="sk-btn" ${f ? `data-chip="${o[0].slice(1)}"` : `data-sub="${o[0]}"`} aria-pressed="${o[0] === sub}">${esc(f ? chips[o[0].slice(1)].text : o[1])}</button>`; }).join('') : '';
      for (const el of box.querySelectorAll('.sk-mine')) el.hidden = own && chips.every((c) => c.part === 'gal');
      box.querySelector('.sk-now').innerHTML = line ? `<h3>${LINES[line][2]}</h3><p>${LINES[line][3]}</p>` : part === 'cam' ? `<h3>${GRATE[grate][0]}</h3><p>${GRATE[grate][1]}${grate ? ` ${esc(opt[2])}` : ''}</p>` : `<h3>${esc(opt[1] || 'Le righe della nebulosa')}</h3><p>${esc(opt[2])}</p>`;
      const key = line ? LINES[line][4] : LIGHT[part][4]; for (const el of box.querySelectorAll('.sk-text [data-k]')) el.classList.toggle('now', el.dataset.k === key);
      draw(); exp.info();
    }
    function emit() { const t = onSpot(ids); box.querySelector('.sk-spot').innerHTML = t ? `<span class="sk-mut">${esc(t)}</span>` : ''; }
    function spot() {
      const out = box.querySelector('.sk-spot'); if (!out || !onSpot) return;
      ids = chip >= 0 && chips[chip].i >= 0 ? [chips[chip].i] : [];
      if (page) out.innerHTML = ids.length ? '<button type="button" class="sk-btn" data-sk="spot">Mostra nella foto</button>' : ''; else emit();
    }
    function scrollTo(el, gap) {
      const behavior = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (win.getComputedStyle(box).overflowY === 'auto') box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap, behavior });
      else el.scrollIntoView({ block: gap ? 'center' : 'start', behavior });
    }
    function deep(on) { const d = box.querySelector('.sk-deep'); const b = box.querySelector('[data-sk="more"]'); d.hidden = !on; b.textContent = on ? 'Mostra meno' : 'Approfondisci'; b.setAttribute('aria-expanded', String(on)); }
    const go = (p, s, l, c = -1) => { [part, sub, line, chip] = [p, s, l, c]; mark(); spot(); };
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || exp.click(b)) return; const d = b.dataset;
      if (d.to) onGo(d.to, d.sel);
      else if (d.sk === 'back') onBack();
      else if (d.grate) open(Number(d.grate));
      else if (d.part) go(d.part, first(d.part), null);
      else if (d.sub) go(part, d.sub, null);
      else if (d.line) { go(part, sub, line === d.line ? null : d.line); const n = names.querySelector(`[data-line="${d.line}"]`); if (n) n.focus({ preventScroll: true }); }
      else if (d.chip) {
        const j = Number(d.chip); const gal = chips[j].part === 'gal'; const below = !!b.closest('.sk-mine');
        if (chip === j) go(part, sub, null); else go(chips[j].part, gal ? `f${j}` : first(chips[j].part), chips[j].line, j);
        if (!below) { const n = box.querySelector(`.sk-subs [data-chip="${j}"]`); if (n) n.focus({ preventScroll: true }); } else if (gal && chip === j) scrollTo(host, 60);
      }
      else if (d.sk === 'spot') onSpot(ids);
      else if (d.sk === 'top') scrollTo(box.querySelector('h2'), from ? 44 : 4);
      else if (d.sk === 'more') { const on = box.querySelector('.sk-deep').hidden; deep(on); if (on) scrollTo(box.querySelector('.sk-text .now') || b, 60); }
    };
    if (restore) { [part, sub, line, grate = 0] = restore.cur; gt = grate; deep(restore.deep); }
    mark();
    // Il disegno segue la larghezza del riquadro e la grandezza dei testi.
    const watch = new win.ResizeObserver(() => { if (!host.isConnected) { watch.disconnect(); return; } if (host.clientWidth !== drawnW || names.firstElementChild && names.firstElementChild.offsetHeight !== names.oldH) { draw(); names.oldH = names.firstElementChild ? names.firstElementChild.offsetHeight : 0; } });
    watch.observe(host); watch.observe(box.querySelector('.sk-lead'));
    const focus = (el) => { if (el) { if (el.tagName === 'H2') el.tabIndex = -1; el.focus({ preventScroll: true }); } };
    return { pick: () => {}, state: () => ({ cur: [part, sub, line, grate], deep: !box.querySelector('.sk-deep').hidden }), focusTitle: () => focus(box.querySelector('h2')), focusLink: (to) => focus(box.querySelector(`.sk-link[data-to="${to}"]`)), again: () => { if (onSpot && ids.length) emit(); exp.info(); }, views: (make) => { if (chips.length) go(chips[0].part, chips[0].part === 'gal' ? 'f0' : first(chips[0].part), chips[0].line, 0); return [make(shot())]; }, title: 'Spettroscopia', titleId: `${k}t` };
  }

  /* ------------------------------------------------------------------ */
  /* Distanze: quanto sono lontani, come si misura, la foto in 3D         */
  /* ------------------------------------------------------------------ */

  // Metodi: [nome, colore, da e a (log10 anni luce), come funziona, che cosa si vede muovendo il cursore, fin dove arriva, etichetta del cursore, posizione iniziale]
  const RULERS = {
    par: ['Parallasse', '#7cc4ff', 0, 4.2, 'È il metodo diretto, perché usa solo la geometria: gli altri si basano su leggi fisiche. Mentre la Terra gira attorno al Sole, una stella vicina sembra spostarsi rispetto a quelle lontane. Più si sposta, più è vicina.',
      'La Terra gira e la stella si sposta nel riquadro "Al telescopio". È lo stesso effetto di un dito visto prima con un occhio e poi con l\'altro. La parallasse p è metà della larghezza dell\'ellisse. L\'altezza dipende dalla latitudine eclittica, cioè da quanto la stella è alta sul piano dell\'orbita terrestre.',
      'fino a circa 5.000 parsec (16.000 anni luce) per le stelle brillanti, con il satellite Gaia. Per quelle deboli molto meno: lo spostamento diventa troppo piccolo.', 'Il tempo passa', 20],
    can: ['Stelle campione', '#ffd166', 3, 8.1, 'Alcune stelle pulsano, e il ritmo dice quanta luce emettono davvero: sono le Cefeidi e le RR Lyrae. Se sai quanto è potente una lampada e vedi quanto appare debole, sai quanto è lontana.',
      'Le due stelle sono identiche. Al doppio della distanza arriva un quarto della luce, al triplo un nono.',
      'fino a circa 100 milioni di anni luce: bisogna distinguere le singole stelle dentro la galassia.', 'Allontana la stella', 40],
    sup: ['Supernove', '#ff9a5c', 7, 9.95, 'Un tipo di supernova, la Ia, raggiunge sempre una luminosità simile: miliardi di volte quella del Sole. È una lampada campione che si vede da lontanissimo.',
      'La supernova si accende e in circa tre settimane arriva al massimo, brillante quasi quanto la galassia intera. Poi si spegne in pochi mesi.',
      'fino a miliardi di anni luce. Bisogna però che ne esploda una proprio in quella galassia.', 'Il tempo passa', 22],
    red: ['Redshift', '#ff7a7a', 7.7, 10.1, 'Nella luce di una galassia mancano alcuni colori: li hanno assorbiti gli atomi delle sue stelle. Restano delle righe scure, che per ogni elemento cadono sempre negli stessi punti. Mentre la luce viaggia, però, l\'universo si espande e la allunga: tutte le righe si spostano insieme verso il rosso. Più sono spostate, più la galassia è lontana.',
      'In basso ci sono le righe ferme, come si misurano in laboratorio. In alto le stesse righe nella luce della galassia: la disposizione resta riconoscibile, e così si vede di quanto si sono spostate.',
      'da circa 50 milioni di anni luce in su. Per le galassie vicine non basta, perché conta anche il loro movimento.', 'Allontana la galassia', 45]
  };
  // Stelle d'esempio per la parallasse: [nome, latitudine eclittica (gradi), parallasse ("), distanza (pc), che cosa dire].
  // Gaia DR3 (61 Cygni) e Hipparcos, van Leeuwen 2007 (Regolo e Vega).
  const PAR_STARS = [
    ['Regolo', 0.5, '0,041', '24', 'sta quasi sul piano dell\'orbita terrestre: va avanti e indietro quasi su un segmento.'],
    ['61 Cygni', 52, '0,286', '3,5', 'è la prima stella di cui fu pubblicata una parallasse affidabile, da Bessel nel 1838.'],
    ['Vega', 62, '0,130', '7,7', 'è alta sul piano dell\'orbita terrestre: la sua ellisse è quasi un cerchio.']
  ];
  // Senza una foto: esempi noti (Gaia; Melis et al. 2014; Harris 2010; van Leeuwen 2007; NED).
  const FAR_SAMPLES = [
    ['Sirio', 'star', 8.6, 'par', 'parallasse'], ['Pleiadi (M45)', 'ammasso-aperto', 444, 'par', 'parallasse'], ['M13', 'ammasso-globulare', 23200, 'can', 'luminosità delle sue stelle del ramo orizzontale, come le RR Lyrae'],
    ['Andromeda (M31)', 'galassia', 2.5e6, 'can', 'Cefeidi'], ['M101', 'galassia', 2.4e7, 'can', 'Cefeidi'], ['Ammasso della Chioma', 'ammasso-galassie', 3.2e8, 'red', 'redshift e legge di Hubble']
  ].map(([name, kind, ly, key, how]) => ({ i: -1, name, common: '', kind, ly, lo: null, hi: null, key, how, rough: false, u: null, v: null, r: 0 }));
  const FAR_KIND = { hii: ['neb', '225,60,85'], planetaria: ['pn', '90,215,205'], supernova: ['snr', '255,120,110'], riflessione: ['rif', '110,155,255'], oscura: ['dark', '150,110,90'], formazione: ['neb', '255,126,182'],
    'ammasso-aperto': ['open', '159,208,255'], 'ammasso-globulare': ['glob', '255,215,150'], galassia: ['gal', '170,195,255'], 'ammasso-galassie': ['clu', '255,220,165'], star: ['star', '150,185,255'] };
  const MAX_FAR = 10;
  // Le due viste di "Quanto è lontano": [pulsante, come si legge]. farLook: quella scelta, resta aprendo altre schede.
  const LOOKS = { boxes: ['Riquadri', 'Nello stesso riquadro ci sono gli oggetti a distanze simili.'], rows: ['Elenco', 'Ogni riga è un oggetto, dal più vicino al più lontano. Il trattino è l\'incertezza, quando è abbastanza grande da vedersi.'] };
  let farLook = 'boxes';

  const DIST_TEXT = `
<h3>1. Anni luce e parsec</h3>
<p>Un <b>anno luce</b> è una lunghezza, non un tempo: è la strada che la luce fa in un anno, circa 9.500 miliardi di chilometri. Dal Sole la luce ci arriva in 8 minuti, dalla stella più vicina in poco più di 4 anni.</p>
<p>Gli astronomi usano spesso il <b>parsec</b> (pc): è la distanza a cui una stella ha una parallasse di un secondo d'arco. Vale 3,26 anni luce. Mille parsec sono un kiloparsec (kpc), un milione un megaparsec (Mpc).</p>
<h3>2. La parallasse</h3>
<p data-k="par">In sei mesi la Terra passa da un lato all'altro del Sole, 300 milioni di chilometri più in là, e una stella vicina si vede in due posizioni leggermente diverse. Metà di questo spostamento è la <b>parallasse</b>. La distanza in parsec è 1 diviso la parallasse in secondi d'arco.</p>
<p>In un anno la stella disegna sul cielo un'ellisse. Se è sul piano dell'orbita terrestre l'ellisse si riduce a un segmento, se è perpendicolare al piano diventa un cerchio.</p>
<p>L'angolo è minuscolo. Per la stella più vicina è grande come lo spessore di una moneta da un euro vista a più di 500 metri. Il satellite Gaia ha misurato la parallasse di oltre un miliardo di stelle: quelle dei <button type="button" class="sk-link" data-to="stelle" data-sel="">diagrammi delle stelle</button> vengono da lì.</p>
<h3>3. Le stelle campione</h3>
<p data-k="can">Una luce debole può essere una lampada piccola e vicina o una grande e lontana. Per distinguerle bisogna conoscere la potenza della lampada. Nel 1912 Henrietta Leavitt scoprì che nelle <b>Cefeidi</b> la potenza si legge dal ritmo: più la pulsazione è lenta, più la stella è luminosa.</p>
<p>Negli <button type="button" class="sk-link" data-to="ammassi" data-sel="gl">ammassi globulari</button> si usano le <b>RR Lyrae</b>, stelle vecchie che hanno tutte una luminosità simile. Nelle galassie vicine servono anche le giganti rosse più brillanti, che si fermano sempre alla stessa luminosità.</p>
<h3>4. Le supernove</h3>
<p data-k="sup">Una supernova di tipo Ia è una nana bianca che esplode. Al massimo brilla come miliardi di soli, e quelle che si spengono più lentamente sono anche le più luminose: tenendone conto, si ottiene una lampada campione molto buona.</p>
<p>Nel 1998, misurando supernove lontanissime, si scoprì che l'espansione dell'universo sta accelerando.</p>
<h3>5. Il redshift</h3>
<p data-k="red">Nella luce delle galassie ci sono righe scure: i colori assorbiti dagli atomi delle loro stelle, sempre gli stessi. Mentre la luce viaggia, lo spazio si espande e la allunga. Le <button type="button" class="sk-link" data-to="spettro" data-sel="gal">righe spostate verso il rosso</button> dicono di quanto. La <b>legge di Hubble</b> collega lo spostamento alla distanza: a ogni megaparsec in più corrispondono circa 70 km/s in più.</p>
<p>Le galassie si muovono anche per conto loro, di qualche centinaio di km/s. Vicino a noi questo movimento copre l'espansione, quindi il metodo non funziona. Lontano diventa trascurabile.</p>
<h3>6. Gli altri metodi</h3>
<ul><li><b>Rotazione delle galassie (Tully-Fisher):</b> una <button type="button" class="sk-link" data-to="galassie" data-sel="gS">spirale</button> che ruota più in fretta ha più massa, e di solito è più luminosa.</li><li><b>Grana delle ellittiche:</b> una galassia vicina appare più granulosa, perché le sue stelle si confondono meno tra loro.</li><li><b>Ammassi aperti:</b> si confrontano colori e luminosità delle stelle con quelli previsti dai modelli.</li><li><b>Stime statistiche:</b> usate per molte nebulose planetarie, sono le meno precise.</li></ul>
<h3>7. Una scala, un piolo alla volta</h3>
<p>Nessun metodo copre tutte le distanze. La parallasse dice quanto sono luminose le Cefeidi vicine. Le Cefeidi dicono quanto sono luminose le supernove. Le supernove tarano la legge di Hubble. Un errore nel primo piolo si trascina fino in cima.</p>
<p>In cima c'è una questione aperta. Misurata così, l'espansione risulta di circa 73 km/s per megaparsec. Dalla luce più antica dell'universo si ricava invece circa 67. Non si sa ancora se sia un errore nascosto o qualcosa che ci sfugge. a.l. arcana lucis usa 70, un valore intermedio.</p>
<h3>8. Ogni distanza ha un errore</h3>
<p>Le distanze sono misure, non certezze. Un buon esempio è <b>Alnitak</b>, nella Cintura di Orione. Il satellite Hipparcos la metteva a circa 730 anni luce. Ma è una stella multipla, e il movimento delle compagne disturba la misura. Uno studio del 2013 ha ottenuto circa 960 anni luce dall'orbita e circa 1.260 dalla luminosità.</p>
<p>Per questo a.l. arcana lucis, quando l'errore è grande, scrive "tra… e…" invece di un numero solo.</p>
<h3>9. Guardare lontano è guardare indietro</h3>
<p>La luce impiega tempo ad arrivare, quindi vedi ogni oggetto com'era quando è partita. In una stessa foto ci sono epoche diverse: una stella di qualche secolo fa accanto a una galassia di milioni di anni fa.</p>`;
  const DIST_SOURCES = 'OpenStax Astronomy, cap. 19 (distanze) e 26 (redshift); Gaia DR3 (ESA/Gaia/DPAC); Leavitt e Pickering 1912; Riess et al. 1998, AJ 116, 1009 e 2022, ApJ 934, L7; Planck Collaboration 2020, A&A 641, A6; GRAVITY Collaboration 2019, A&A 625, L10 (distanza dal centro della Via Lattea); Reid et al. 2019, ApJ 885, 131, Minniti et al. 2021, A&A 654, A138 (bracci) e Wegg et al. 2015, MNRAS 450, 4050 (barra); van Leeuwen 2007, A&A 474, 653 e Hummel et al. 2013, A&A 554, A52 (Alnitak). Distanze delle nebulose: Schaefer et al. 2016, AJ 152, 213; Kounkel et al. 2017, ApJ 834, 142; Zucker et al. 2020, A&A 633, A51; Maíz Apellániz et al. 2022, A&A 657, A131; Méndez-Delgado et al. 2022, MNRAS 510, 4436.';

  /** Anni luce in parole: [numero, unità], con due o tre cifre significative. */
  function farParts(ly) {
    const [k, one, many] = ly >= 1e9 ? [1e9, 'miliardo di ', 'miliardi di '] : ly >= 1e6 ? [1e6, 'milione di ', 'milioni di '] : [1, '', '']; const v = Number((ly / k).toPrecision(ly >= 100 && ly < 1e6 ? 3 : 2));
    return [v.toLocaleString('it-IT', { useGrouping: v >= 1000, maximumFractionDigits: 1 }), `${v === 1 ? one : many}anni luce`];
  }
  const farText = (ly) => farParts(ly).join(' ');
  /** "circa 1.230 anni luce" oppure, se l'errore è grande, "tra 900 e 1.400 anni luce". */
  function farRange(o) {
    if (!(o.lo && o.hi && (o.hi - o.lo) / o.ly > 0.2)) return `circa ${farText(o.ly)}`;
    const [p, q] = [farParts(o.lo), farParts(o.hi)]; return `tra ${p[1] === q[1] ? p[0] : p.join(' ')} e ${q.join(' ')}`;
  }

  /** Che cosa succedeva sulla Terra quando è partita la luce. Date arrotondate, come le distanze. */
  function epoch(ly) {
    const y = new Date().getFullYear() - ly;
    if (ly < 3000) { const p = ly < 100 ? 1 : ly < 500 ? 10 : 50; const r = Math.round(y / p) * p; return r > 0 ? `È partita intorno all'anno ${r}${r >= 500 && r < 1492 ? ', nel Medioevo' : r < 476 ? ', al tempo dell\'antica Roma' : ''}.` : `È partita intorno al ${Math.max(50, -r)} a.C.`; }
    const t = [[5300, 'È partita al tempo delle prime grandi civiltà, come l\'antico Egitto.'], [8000, 'È partita quando la scrittura non esisteva ancora.'], [11700, 'È partita quando gli esseri umani stavano imparando a coltivare la terra.'], [115000, 'È partita durante l\'ultima era glaciale.'],
      [3e5, 'Quando è partita, sulla Terra c\'era già la nostra specie.'], [2.8e6, 'Quando è partita, sulla Terra c\'erano i primi esseri umani del genere Homo.'], [6.5e6, 'Quando è partita, in Africa vivevano i primi antenati dell\'uomo.'],
      [6.6e7, 'Quando è partita, i grandi dinosauri erano già scomparsi.'], [2.3e8, 'Quando è partita, sulla Terra vivevano i dinosauri.'], [5.4e8, 'Quando è partita, i dinosauri non esistevano ancora.'], [4.5e9, 'Quando è partita, sulla Terra c\'erano quasi soltanto esseri microscopici.']];
    return (t.find(([m]) => ly < m) || [0, 'Quando è partita, la Terra non esisteva ancora.'])[1];
  }

  /** Disegni dell'argomento, su canvas. */
  const farArt = (() => {
    const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    let x; let fam; let size;
    // cv.res e cv.tall: ingrandimento e altezza chiesti per le copie da esportare (vedi take in renderFar).
    function prep(cv, W, H) {
      const win = cv.ownerDocument.defaultView; const D = cv.res || Math.min(2, win.devicePixelRatio || 1); const st = win.getComputedStyle(cv);
      cv.width = Math.round(W * D); cv.height = Math.round(H * D); cv.style.height = `${H}px`; x = cv.getContext('2d'); x.setTransform(D, 0, 0, D, 0, 0); fam = st.fontFamily; size = Math.max(11, Math.min(17, parseFloat(st.fontSize) * 0.92));
    }
    function glow(X, Y, r, c, a) { const g = x.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }
    const dot = (X, Y, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(X, Y, Math.max(0.1, r), 0, 7); x.fill(); };
    function line(a, b, c, d, col, w, dash = []) { x.strokeStyle = col; x.lineWidth = w; x.setLineDash(dash); x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); x.setLineDash([]); }
    function text(t, X, Y, c = '#c7cede', al = 'left', k = 1) { x.font = `${size * k}px ${fam}`; x.fillStyle = c; x.textAlign = al; x.fillText(t, X, Y); return x.measureText(t).width; }
    function sky(X, Y, w, h, n, s) { x.fillStyle = '#04060d'; x.fillRect(X, Y, w, h); for (let i = 0; i < n; i++) dot(X + hash(i, s) * w, Y + hash(i, s + 1) * h, 0.4 + hash(i, s + 2) * 0.9, `rgba(255,250,240,${0.3 + hash(i, s + 3) * 0.6})`); }
    function galaxy(X, Y, R, rot) {
      x.save(); x.translate(X, Y); x.rotate(rot); x.scale(1, 0.55); const g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(0.2, 'rgba(255,214,160,.5)'); g.addColorStop(1, 'rgba(110,145,220,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill();
      for (let i = 0; i < R * 22; i++) { const t = hash(i, 1) * 8.2; const a = t + (i % 2) * Math.PI + (hash(i, 2) - 0.5) * 0.6; const r = R * (0.07 + t * 0.105) + (hash(i, 3) - 0.5) * R * 0.09; const q = hash(i, 4); x.fillStyle = q < 0.06 ? 'rgba(255,110,140,.8)' : q < 0.55 ? 'rgba(170,195,255,.5)' : 'rgba(255,240,220,.4)'; x.fillRect(r * Math.cos(a), r * Math.sin(a), R / 50 + 0.4, R / 42 + 0.5); }
      x.restore();
    }
    /** Medaglione di un tipo di oggetto: un disegno, non l'oggetto della foto. */
    function badge(kind, X, Y, r, stroke, seed) {
      const [k, c] = FAR_KIND[kind] || FAR_KIND.hii; x.save(); x.beginPath(); x.arc(X, Y, r, 0, 7); x.clip(); sky(X - r, Y - r, 2 * r, 2 * r, 24, seed + 3);
      if (k === 'star') { glow(X, Y, r, c, 0.9); dot(X, Y, r * 0.26, '#fff'); }
      if (k === 'neb' || k === 'rif' || k === 'dark') {
        if (k === 'dark') { x.fillStyle = '#5c1c30'; x.fillRect(X - r, Y - r, 2 * r, 2 * r); }
        for (let i = 0; i < 16; i++) { const a = hash(i, seed) * 6.28; const q = r * 0.6 * hash(i, seed + 1); glow(X + q * Math.cos(a), Y + q * Math.sin(a), r * (0.35 + 0.4 * hash(i, seed + 2)), k === 'dark' ? '8,5,8' : c, k === 'dark' ? 0.55 : 0.42); }
        if (k !== 'dark') { glow(X, Y, r * 0.35, '255,235,240', 0.7); dot(X, Y, r * 0.08, '#fff'); }
      }
      if (k === 'pn') { glow(X, Y, r * 0.8, c, 0.5); x.strokeStyle = `rgba(${c},.95)`; x.lineWidth = r * 0.2; x.beginPath(); x.ellipse(X, Y, r * 0.5, r * 0.42, 0.5, 0, 7); x.stroke(); x.strokeStyle = 'rgba(255,110,100,.7)'; x.lineWidth = r * 0.07; x.beginPath(); x.ellipse(X, Y, r * 0.63, r * 0.54, 0.5, 0, 7); x.stroke(); dot(X, Y, r * 0.08, '#fff'); }
      if (k === 'snr') for (let i = 0; i < 26; i++) { const a = hash(i, 4) * 6.28; const q = r * (0.55 + 0.25 * hash(i, 5)); x.strokeStyle = i % 3 ? `rgba(${c},.8)` : 'rgba(110,220,215,.8)'; x.lineWidth = 1; x.beginPath(); x.arc(X, Y, q, a, a + 0.5 + hash(i, 6)); x.stroke(); }
      if (k === 'open') for (let i = 0; i < 22; i++) { const a = hash(i, 5) * 6.28; const q = r * 0.75 * Math.sqrt(hash(i, 6)); const X1 = X + q * Math.cos(a); const Y1 = Y + q * Math.sin(a); if (i < 7) glow(X1, Y1, r * 0.3, c, 0.7); dot(X1, Y1, i < 7 ? r * 0.08 : 0.8, '#eaf3ff'); }
      if (k === 'glob') { glow(X, Y, r, c, 0.75); for (let i = 0; i < 260; i++) { const a = hash(i, 5) * 6.28; const q = r * hash(i, 6) ** 2; dot(X + q * Math.cos(a), Y + q * Math.sin(a), 0.5 + hash(i, 7) * 0.5, hash(i, 8) < 0.7 ? '#fff3d8' : '#ffc98a'); } }
      if (k === 'gal') galaxy(X, Y, r * 1.02, -0.5 + hash(seed, 9));
      if (k === 'clu') for (let i = 0; i < 20; i++) { const a = hash(i, 3) * 6.28; const q = r * 0.85 * Math.sqrt(hash(i, 4)); glow(X + q * Math.cos(a), Y + q * Math.sin(a), 2.5 + hash(i, 6) * 5, c, 1); }
      x.restore(); x.strokeStyle = stroke; x.lineWidth = 1; x.beginPath(); x.arc(X, Y, r, 0, 7); x.stroke();
    }

    /* ---- Quanto è lontano: due viste sulla stessa scala logaritmica ---- */

    const far01 = (ly) => Math.min(10.3, Math.max(0, Math.log10(ly))) / 10.3;
    const under = () => size * 2.2 + 32 + 4 * (size * 1.6); // altezza di numeri e barre sotto l'asse
    const tone = (o, lit) => (lit ? '#ffd166' : o.ref ? '#8c96ac' : '#e8ecf4');
    /** Il testo; se non sta in w, solo la sigla tra parentesi, e se non basta con i puntini. */
    function fitText(t, w, k) { x.font = `${size * k}px ${fam}`; if (x.measureText(t).width <= w) return t; t = t.replace(/^.*\((.+)\)$/, '$1').replace(/^Ammasso (della |di |del )/, ''); if (x.measureText(t).width <= w) return t; let n = t.length; while (n > 1 && x.measureText(`${t.slice(0, n)}…`).width > w) n--; return `${t.slice(0, n).trim()}…`; }
    const widest = (list, k) => { x.font = `${size * k}px ${fam}`; return Math.max(...list.map((o) => x.measureText(o.name).width)); };
    const shortFar = (t) => t.replace(/miliard[oi] di/, 'mld').replace(/milion[ei] di/, 'mln').replace('circa ', '').replace(/^tra (\S+) e /, '$1–').replace('anni luce', 'a.l.');
    function starry(W, H) { sky(0, 0, W, H, 110, 40); const g = x.createLinearGradient(0, H * 0.3, 0, H); g.addColorStop(0, 'rgba(11,16,28,.35)'); g.addColorStop(1, 'rgba(11,16,28,1)'); x.fillStyle = g; x.fillRect(0, 0, W, H + 1); }
    /** Asse da X0 a X1, con i numeri e le barre dei metodi; accesa quella dell'oggetto scelto. */
    function axis(W, ax, X0, X1, key, home) {
      const small = X1 - X0 < 36 * size; const X = (ly) => X0 + far01(ly) * (X1 - X0); line(X0, ax, X1 + 4, ax, '#7b88a6', 1.4); dot(X0, ax, 5, '#5aa0ff');
      if (home) text('Terra', Math.max(2, X0 - 14), ax - 9, '#9fc7ff'); else text('Terra', X0 - size, ax + 9 + size, '#9fc7ff', 'right', 0.92);
      for (let l = 0; l <= 10; l++) line(X(10 ** l), ax, X(10 ** l), ax + (l % 2 ? 4 : 7), '#7b88a6', 1);
      for (const [l, t] of [[0, '1'], [2, '100'], [4, '10 mila'], [6, small ? '1 mln' : '1 milione'], [8, small ? '100 mln' : '100 milioni'], [10, '10 mld']]) text(t, Math.min(W - size * 2, X(10 ** l)), ax + 9 + size, '#9aa4b8', 'center', small ? 0.78 : 0.92);
      text(small ? 'anni luce: ogni tacca vale 10 volte tanto' : 'anni luce: ogni tacca vale 10 volte la precedente', (X0 + X1) / 2, ax + 13 + size * 2.2, '#7b88a6', 'center', small ? 0.82 : 0.92);
      Object.entries(RULERS).forEach(([id, m], i) => { const y = ax + 26 + size * 2.2 + i * size * 1.6; const lit = id === key; const [a, b] = [X(10 ** m[2]), X(10 ** m[3])]; x.globalAlpha = lit ? 1 : 0.3; x.fillStyle = m[1]; x.fillRect(a, y, b - a, size * 1.28); x.globalAlpha = 1; text(m[0], (a + b) / 2, y + size, lit ? '#0a0f1b' : '#e8ecf4', 'center', small ? 0.82 : 0.94); });
      return X;
    }

    /** Gruppi di oggetti a distanze simili: ognuno dista dal precedente meno del 12%. list è in ordine di distanza. */
    function together(list) {
      const out = []; list.forEach((o, i) => { const g = out[out.length - 1]; if (g && o.ly / list[g[g.length - 1]].ly < 1.12) g.push(i); else out.push([i]); }); return out;
    }
    function groupText(l) {
      const [a, b] = [l[0].ly, l[l.length - 1].ly]; if (l.length === 1) return farRange(l[0]); if (b / a < 1.03) return `circa ${farText(Math.sqrt(a * b))}`;
      const [p, q] = [farParts(a), farParts(b)]; return `tra ${p[1] === q[1] ? p[0] : p.join(' ')} e ${q.join(' ')}`;
    }

    /** Riquadri: chi sta a distanze simili va in un riquadro solo, con un filo solo. Restituisce dove sono i medaglioni: [x, y, indice]. */
    function boxes(cv, W, { list, on }) {
      prep(cv, W, 10); const u = size / 12; const r = 16 * u; const pad = 22; const cw = Math.max(52 * u, Math.min(84 * u, widest(list, 0.86) + 10 * u)); const ch = 2 * r + 26 * u; const small = W < 40 * size;
      const groups = together(list); const most = Math.max(1, Math.min(small && groups.length > 2 ? 2 : groups.length > 2 && W < 50 * size ? 3 : 4, Math.floor((W - 24) / cw)));
      const P = groups.map((q) => {
        const lines = Math.ceil(q.length / most); const cols = Math.ceil(q.length / lines); const l = q.map((i) => list[i]); const mine = q.includes(on); const lab = groupText(l); x.font = `${size * 0.92}px ${fam}`;
        const inner = cols * cw; const t = x.measureText(lab).width <= inner ? lab : shortFar(lab);
        return { q, cols, lines, mine, t, w: Math.max(inner, x.measureText(t).width) + 14 * u, h: lines * ch + 28 * u, p: pad + far01(Math.sqrt(l[0].ly * l[l.length - 1].ly)) * (W - 2 * pad), ref: l.every((o) => o.ref) };
      });
      // Tutti in fila se ci stanno; altrimenti su due o più piani, a turno.
      let floors; for (let n = 1; n <= P.length; n++) { floors = Array.from({ length: n }, (_, f) => P.filter((_q, i) => i % n === f)); if (floors.every((f) => f.reduce((s, q) => s + q.w + 8, 0) <= W)) break; }
      let up = 0; for (const f of floors) {
        let e = 4; for (const q of f) { q.x = Math.max(e, q.p - q.w / 2); e = q.x + q.w + 8; } e = W - 4; for (const q of f.slice().reverse()) { q.x = Math.min(q.x, e - q.w); e = q.x - 8; }
        for (const q of f) q.up = up; up += Math.max(...f.map((q) => q.h)) + 12;
      }
      const legs = Math.max(34, 14 + 5 * P.length); const ax = Math.round(up + legs); prep(cv, W, Math.round(ax + under())); starry(W, ax);
      P.forEach((q, i) => { // il filo: dal punto sulla scala al riquadro; gli scalini hanno altezze diverse, così non si incrociano
        q.y = ax - legs - q.up - q.h; const a = Math.max(q.x + 12, Math.min(q.x + q.w - 12, q.p)); const k = ax - 8 - 5 * (a < q.p ? i : P.length - i - 1); x.strokeStyle = q.mine ? '#ffd166' : '#66759a'; x.lineWidth = q.mine ? 1.8 : 1;
        x.beginPath(); x.moveTo(q.p, ax); if (Math.abs(a - q.p) > 1) { x.lineTo(q.p, k); x.lineTo(a, k); } x.lineTo(a, q.y + q.h); x.stroke();
      });
      const pos = []; for (const q of P) {
        x.beginPath(); if (x.roundRect) x.roundRect(q.x, q.y, q.w, q.h, 10); else x.rect(q.x, q.y, q.w, q.h); x.fillStyle = '#0f1628'; x.fill(); x.strokeStyle = q.mine ? '#ffd166' : q.ref ? '#33405e' : '#46557a'; x.lineWidth = q.mine ? 1.4 : 1; x.stroke();
        text(q.t, q.x + q.w / 2, q.y + 17 * u, q.mine ? '#ffd166' : q.ref ? '#8c96ac' : '#e8ecf4', 'center', 0.92);
        q.q.forEach((i, n) => {
          const o = list[i]; const row = Math.floor(n / q.cols); const here = Math.min(q.cols, q.q.length - row * q.cols); const [cx, cy] = [q.x + q.w / 2 + ((n % q.cols) - (here - 1) / 2) * cw, q.y + 26 * u + r + row * ch]; const lit = i === on;
          badge(o.kind, cx, cy, lit ? r + 1.5 : o.ref ? r * 0.85 : r, lit ? '#ffd166' : o.ref ? '#465270' : '#8f9dbd', i); text(fitText(o.name, cw - 4, 0.86), cx, cy + r + size * 1.15, tone(o, lit), 'center', 0.86); pos.push([cx, cy, i]);
        });
      }
      axis(W, ax, pad, W - pad, list[on].key, true); for (const q of P) dot(q.p, ax, q.mine ? 4.5 : 3.2, q.mine ? '#ffd166' : '#c7cede');
      return { pos, r };
    }

    /** Elenco: una riga per oggetto, dal più vicino, con il trattino dell'incertezza quando si vede. */
    function rows(cv, W, { list, on }) {
      prep(cv, W, 10); const u = size / 12; const small = W < 46 * size; const h = (small ? 37 : 30) * u; const r = 12 * u; const nx = 2 * r + 10 * u; const L = nx + Math.min(widest(list, 0.98), W * (small ? 0.22 : 0.2)) + 4; x.font = `${size * 0.9}px ${fam}`;
      const R = small ? 12 : Math.max(...list.map((o) => x.measureText(farRange(o)).width)) + 18; const left = Math.max(L, small ? nx + 64 * u : 0); const [X0, X1] = [left + 14, W - R - 8]; const ax = Math.round(4 + list.length * h + 12); prep(cv, W, Math.round(ax + under()));
      const X = (ly) => X0 + far01(ly) * (X1 - X0); x.fillStyle = '#04060d'; x.fillRect(X0 - 8, 0, X1 - X0 + 16, ax); for (let l = 2; l <= 10; l += 2) line(X(10 ** l), 0, X(10 ** l), ax, '#141c2e', 1); const pos = [];
      list.forEach((o, i) => {
        const y = 4 + (i + 0.5) * h; const lit = i === on; const c = lit ? '#ffd166' : o.ref ? '#76829c' : '#b9c6e6'; if (lit) { x.fillStyle = 'rgba(255,209,102,.09)'; x.fillRect(0, y - h / 2, W, h); }
        badge(o.kind, r + 3, y, r, lit ? '#ffd166' : o.ref ? '#465270' : '#8f9dbd', i); const base = small ? y - 2 * u : y + size * 0.35; text(fitText(o.name, left - nx, 0.98), nx, base, tone(o, lit), 'left', 0.98);
        if (small) text(shortFar(farRange(o)).replace(' a.l.', ''), nx, y + size * 0.98, '#9aa4b8', 'left', 0.8); else text(farRange(o), W - 6, base, lit ? '#ffd166' : '#aeb8cc', 'right', 0.9);
        const p = X(o.ly); line(X0, y, p, y, lit ? 'rgba(255,209,102,.55)' : '#2a3654', 1);
        const wide = o.lo && o.hi && X(o.hi) - X(o.lo) > 6.5; if (wide) for (const [a, b, d] of [[X(o.lo), X(o.hi), 0], [X(o.lo), X(o.lo), 4], [X(o.hi), X(o.hi), 4]]) line(a, y - d, b, y + d, c, 1.8);
        dot(p, y, (lit ? 5.5 : 4.2) * (wide ? 0.65 : 1), c); pos.push([r + 3, y, i], [nx + 30 * u, y, i], [p, y, i], [(X0 + p) / 2, y, i]);
      });
      axis(W, ax, X0, X1, list[on].key, false); return { pos, r };
    }

    const RED = '255,140,90';
    const methods = {
      /**
       * Parallasse. x: verso la stella sul piano dell'orbita, y: in profondità, z: nord eclittico. La
       * Terra è in (cos t, sin t, 0), la stella alla latitudine lat nel piano xz. Al telescopio (nord in
       * alto) lo spostamento è l'opposto della Terra visto lungo la linea di vista: (sin t, sin lat · cos t),
       * cioè un'ellisse con semiassi p e p · sin lat. I due disegni usano gli stessi angoli.
       */
      par(W, H, v, lat) {
        const t = (v / 100) * 2 * Math.PI; const b = lat * Math.PI / 180; const E = 23 * Math.PI / 180; const small = W < 480; const top = size + 12; const gap = 12;
        const wa = small ? W : Math.round((W - gap) * 0.53); const wb = small ? W : W - gap - wa; const ha = small ? Math.round((H - 2 * top - gap) * 0.54) : H - top; const hb = small ? H - 2 * top - gap - ha : ha; const xb = small ? 0 : wa + gap; const yb = small ? top + ha + gap + top : top;
        const box = (X, Y, w, h, n, s) => { x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); sky(X, Y, w, h, n, s); };
        text('Dallo spazio', 0, size + 2, '#e8ecf4'); box(0, top, wa, ha, 60, 3);
        const k = Math.min(wa, ha / 0.86); const cx = (wa - k) / 2 + k * 0.31; const cy = top + ha - k * 0.24; const R = k * 0.2; const D = k * 0.52; const P = (a, d, z) => [cx + a, cy - z * Math.cos(E) - d * Math.sin(E)];
        const arc = (r, from, to, col, w, dash = []) => { x.strokeStyle = col; x.lineWidth = w; x.setLineDash(dash); x.beginPath(); for (let i = 0; i <= 40; i++) { const q = from + (to - from) * i / 40; x.lineTo(...P(r * Math.cos(q), 0, r * Math.sin(q))); } x.stroke(); x.setLineDash([]); };
        x.fillStyle = 'rgba(90,120,190,.1)'; x.strokeStyle = '#4d5d88'; x.lineWidth = 1; x.beginPath(); x.ellipse(cx, cy, R, R * Math.sin(E), 0, 0, 7); x.fill(); x.stroke();
        arc(D, 0, Math.PI / 2, 'rgba(255,170,130,.4)', 1, [2, 5]);
        const S = P(D * Math.cos(b), 0, D * Math.sin(b)); const T = P(R * Math.cos(t), R * Math.sin(t), 0); line(cx + R, cy, cx + D, cy, '#4d5d88', 1); line(cx, cy, S[0], S[1], 'rgba(255,255,255,.35)', 1);
        arc(R * 1.28, 0, b, '#ffd166', 2); glow(cx, cy, k * 0.075, '255,220,130', 0.9); dot(cx, cy, k * 0.019, '#fff3c4');
        line(T[0], T[1], T[0] + (S[0] - T[0]) * 1.55, T[1] + (S[1] - T[1]) * 1.55, '#ffd166', 1.3, [4, 4]); glow(S[0], S[1], k * 0.055, RED, 0.9); dot(S[0], S[1], k * 0.013, '#ffd9c0'); dot(T[0], T[1], k * 0.015, '#5aa0ff');
        if (lat >= 8) { const m = P(R * 1.42 * Math.cos(b / 2), 0, R * 1.42 * Math.sin(b / 2)); text(`${it(lat)}°`, m[0] + 3, m[1] + size * 0.35, '#ffd166'); }
        text('Sole', cx - k * 0.035, cy + k * 0.035 + size * 0.5, '#e8ecf4', 'right'); text('Terra', Math.max(size * 2.6, T[0] - k * 0.03), T[1] + (Math.sin(t) > 0 ? -k * 0.025 : k * 0.03 + size * 0.5), '#9fc7ff', 'right');
        const side = lat >= 20 && S[0] + k * 0.04 + size * 5.8 < wa; text('stella vicina', side ? S[0] + k * 0.045 : Math.min(wa - size * 3.2, S[0]), S[1] + (side ? size * 0.9 : -k * 0.05), '#ffc7ab', side ? 'left' : 'center');
        text(small ? 'orbita terrestre' : 'piano dell\'orbita terrestre', cx + k * 0.03, cy + R * Math.sin(E) + size * 1.5, '#8c98b4'); x.restore();
        text('Al telescopio', xb, yb - top + size + 2, '#e8ecf4'); box(xb, yb, wb, hb, 55, 3.7); const p = Math.min(wb, hb) * 0.36; const [ox, oy] = [xb + wb / 2, yb + hb / 2 + size * 0.4];
        x.strokeStyle = 'rgba(255,209,102,.7)'; x.lineWidth = 1.2; x.setLineDash([4, 3]); x.beginPath(); x.ellipse(ox, oy, p, p * Math.sin(b), 0, 0, 7); x.stroke(); x.setLineDash([]);
        line(ox, oy, ox + p, oy, '#7cc4ff', 1.4); line(ox, oy - 4, ox, oy + 4, '#7cc4ff', 1.4); text('p', ox + p / 2, oy - 6, '#7cc4ff', 'center', 1.1);
        const [px, py] = [ox + p * Math.sin(t), oy - p * Math.sin(b) * Math.cos(t)]; glow(px, py, p * 0.27, RED, 0.95); dot(px, py, p * 0.055, '#ffe4d2'); text('stelle lontane, ferme', xb + 8, yb + size + 5, '#9aa4b8'); x.restore();
      },
      can(W, H, v) {
        const d = 1 + v / 50; const w = W / 2 - 8; [1, d].forEach((q, i) => {
          const X0 = i ? W / 2 + 8 : 0; sky(X0, 28, w, H - 96, 40, 9 + i); const b = 1 / (q * q); const cx = X0 + w / 2; const cy = 28 + (H - 96) / 2; glow(cx, cy, 34 + 60 * Math.sqrt(b), '255,205,110', 0.15 + 0.8 * b); glow(cx, cy, 12 + 22 * Math.sqrt(b), '255,244,214', 0.25 + 0.75 * b); dot(cx, cy, 2.5 + 4.5 * Math.sqrt(b), `rgba(255,255,255,${0.45 + 0.55 * b})`);
          text(i ? (W < 480 ? 'La stessa, lontana' : 'La stessa stella, più lontana') : 'Una Cefeide vicina', X0, 6 + size, '#e8ecf4'); text(`distanza ${it(q.toFixed(1))}`, cx, H - 44, '#c7cede', 'center', 1.05); text(`${W < 480 ? 'luce' : 'luce che arriva'} ${Math.round(b * 100)}%`, cx, H - 20, '#ffd166', 'center', 1.05);
        });
      },
      sup(W, H, v) {
        sky(0, 0, W, H, 150, 21); const [X, Y] = [W * 0.42, H * 0.5]; galaxy(X, Y, Math.min(118, W * 0.3), -0.4); const t = (v / 100) * 120; const L = t < 8 ? 0 : t < 27 ? ((t - 8) / 19) ** 1.5 : Math.exp((27 - t) / 26); const [sx, sy] = [X + Math.min(70, W * 0.17), Y + 16];
        if (L > 0.01) { glow(sx, sy, 14 + 48 * L, '190,215,255', 0.95 * L); dot(sx, sy, 1 + 4.5 * L, '#fff'); if (L > 0.35) { line(sx - 28 * L, sy, sx + 28 * L, sy, 'rgba(255,255,255,.6)', 1); line(sx, sy - 28 * L, sx, sy + 28 * L, 'rgba(255,255,255,.6)', 1); } text('supernova', sx + 16, sy - 14, '#cfe0ff'); }
        text(`giorno ${Math.round(t)}`, 12, 10 + size, '#ffd166', 'left', 1.15);
      },
      red(W, H, v) {
        const z = (v / 100) * 0.06; const L = [394, 397, 431, 517.5, 589.3]; const P = (w) => ((w - 380) / 320) * W; sky(0, 0, W, 104, 70, 31); galaxy(Math.min(W - 60, 70 + (z / 0.06) * (W - 140)), 52, Math.max(12, 54 / (1 + z * 45)), -0.5);
        const band = (y, s, h) => { for (let i = 0; i < W; i++) { const w = 380 + (320 * i) / W; let I = 1; for (const l of L) I *= 1 - 0.9 * Math.exp(-((w / (1 + s) - l) ** 2) / 3.4); x.fillStyle = `rgb(${lightArt.rgb(w).map((q) => Math.round(q * I + 5)).join()})`; x.fillRect(i, y, 1.5, h); } };
        text(W < 480 ? 'Galassia' : 'La galassia che si allontana', 0, 126, '#e8ecf4'); band(134, z, 48); text('Le stesse righe, da ferma', 0, 238, '#e8ecf4'); band(246, 0, H - 252);
        for (const l of [517.5, 589.3]) line(P(l), 246, P(l * (1 + z)), 182, '#ffffff', 1.3, [3, 3]);
        const ml = Math.round((z * 13970) / 10) * 10; text(ml < 50 ? 'troppo vicina per questo metodo' : `circa ${ml} milioni di anni luce`, W - 2, 126, '#ffd166', 'right');
      }
    };
    const method = (cv, W, key, v, lat) => { const H = key !== 'par' ? 290 : W < 480 ? Math.round(W * 1.62 + 70) : Math.round(Math.max(270, Math.min(400, W * 0.46 + 28))); prep(cv, W, H); methods[key](W, H, v, lat); };

    // La foto sulla cornice, a tasselli, così segue la prospettiva. Una copia ridotta basta e scorre meglio.
    let small = null; let sheet = null;
    function photoSheet(cv, img, P, ar, flat, alpha) {
      const iw = img.naturalWidth; const ih = img.naturalHeight; if (!iw || alpha <= 0) return;
      if (!small || small.img !== img || small.src !== img.src) { const k = Math.min(1, 1600 / Math.max(iw, ih)); const c = cv.ownerDocument.createElement('canvas'); c.width = Math.round(iw * k); c.height = Math.round(ih * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); small = { img, src: img.src, c }; }
      if (!sheet) sheet = cv.ownerDocument.createElement('canvas');
      sheet.width = cv.width; sheet.height = cv.height; const q = sheet.getContext('2d'); const D = x.getTransform().a; const [n, m] = flat ? [1, 1] : [14, 10]; const { c } = small; const [w, h] = [c.width / n, c.height / m];
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const [a, b, d] = [P(i / n, (j / m) * ar, 0), P((i + 1) / n, (j / m) * ar, 0), P(i / n, ((j + 1) / m) * ar, 0)]; const [sw, sh] = [Math.min(w + 1.5, c.width - i * w), Math.min(h + 1.5, c.height - j * h)];
        q.setTransform(((b[0] - a[0]) / w) * D, ((b[1] - a[1]) / w) * D, ((d[0] - a[0]) / h) * D, ((d[1] - a[1]) / h) * D, a[0] * D, a[1] * D); q.drawImage(c, i * w, j * h, sw, sh, 0, 0, sw, sh);
      }
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = alpha; x.drawImage(sheet, 0, 0); x.restore(); x.globalAlpha = 1;
    }

    const ZONE = { hii: '255,130,150', planetaria: '120,235,225', supernova: '255,150,135', riflessione: '150,190,255', oscura: '255,190,120', formazione: '255,150,200', 'ammasso-aperto': '190,220,255', 'ammasso-globulare': '255,220,160' };

    /** La scatola della foto: stelle nella loro posizione e alla loro distanza; di fronte è la foto. o: { photo, fade (0 opaca, 1 invisibile), S, ar, depth, step, yaw, pitch, near, objs, pick, marked } */
    function box3d(cv, W, o) {
      const H = cv.tall || Math.round(Math.max(300, Math.min(W * o.ar + 44, 560))); prep(cv, W, H); x.fillStyle = '#04060d'; x.fillRect(0, 0, W, H);
      const turnY = Math.abs(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw))); const t = Math.min(1, turnY + Math.abs(o.pitch)); const side = Math.min(1, t * 1.6); const [ca, sa, cb, sb] = [Math.cos(o.yaw), Math.sin(o.yaw), Math.cos(o.pitch), Math.sin(o.pitch)];
      const sc = Math.min(W * (0.96 - 0.56 * t), (H / Math.max(0.6 * t, o.ar)) * (0.92 - 0.52 * t)); const live = !!(o.photo && o.photo.naturalWidth);
      const raw = (u, v, d) => { const [X, Y, Z] = [u - 0.5, v - o.ar / 2, (d / o.depth - 0.42) * 2.1]; const a = X * ca - Z * sa; const b = X * sa + Z * ca; const y = Y * cb - b * sb; const z = Y * sb + b * cb; const k = 1 / (1 + z * 0.2 * t); return [W / 2 - W * 0.035 * t + a * sc * k, H / 2 + y * sc * k + 8 * (1 - t), z, k * sc]; };
      const corners = [[0, 0], [1, 0], [1, o.ar], [0, o.ar]];
      // La scatola, con i numeri della profondità, resta sempre dentro il riquadro.
      const ext = [...corners, [0, o.ar + 0.09]].flatMap(([u, v]) => [raw(u, v, 0), raw(u, v, o.depth)]).slice(0, t < 0.05 ? 8 : 10); const [ax, bx, ay, by] = [Math.min(...ext.map((p) => p[0])), Math.max(...ext.map((p) => p[0])), Math.min(...ext.map((p) => p[1])), Math.max(...ext.map((p) => p[1]))];
      const fit = Math.min((W - 14 - 40 * side) / (bx - ax), (H - 2.4 * size - 14 * side) / (by - ay)); const fs = 1 + (Math.min(1.6, fit) - 1) * side; const [fx, fy] = [W / 2 - (ax + bx) / 2, H / 2 + size * 0.5 - (ay + by) / 2].map((v) => v * side); const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
      const P = (u, v, d) => { const p = raw(u, v, d); return [mx + fx + (p[0] - mx) * fs, my + fy + (p[1] - my) * fs, p[2], p[3] * fs]; }; const frame = (d, col, w, fill) => { x.beginPath(); corners.forEach(([u, v], i) => { const p = P(u, v, d); if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } x.strokeStyle = col; x.lineWidth = w; x.stroke(); };
      const seg = (a, b, c, w, dash) => line(a[0], a[1], b[0], b[1], c, w, dash);
      x.globalAlpha = side; frame(o.depth, '#34405f', 1); for (const [u, v] of corners) seg(P(u, v, 0), P(u, v, o.depth), '#34405f', 1);
      if (o.marked) for (const d of [o.marked[0], Math.min(o.depth, o.marked[1])]) frame(d, '#7cc4ff', 1, 'rgba(90,160,255,.09)');
      if (side > 0.5) for (let d = 0; d <= o.depth * 1.001; d += o.step) { seg(P(0, o.ar, d), P(0, o.ar + 0.03, d), '#9aa4b8', 1); const p = P(0, o.ar + 0.075, d); text(d ? d.toLocaleString('it-IT', { useGrouping: d >= 1000 }) : 'Terra', p[0], p[1] + 4, '#9aa4b8', 'center', 0.88); }
      x.globalAlpha = live ? side : 1; // di fronte la nebulosa è quella della foto
      for (const q of o.objs) { const p = P(q.u, q.v * o.ar, q.ly); const c = (FAR_KIND[q.kind] || FAR_KIND.hii)[1]; const R = Math.max(14, Math.min(0.26, Math.max(0.05, q.r * 1.25)) * p[3]); glow(p[0], p[1], R, c, q === o.near ? 0.75 : 0.5); }
      if (side > 0.02) for (const q of o.objs) {
        const p = P(q.u, q.v * o.ar, q.ly); x.globalAlpha = side; if (o.wide) seg(P(q.u, q.v * o.ar, 0), p, 'rgba(255,209,102,.7)', 1.2, [5, 5]);
        if (q.kind === 'ammasso-globulare') { const w = Math.max(0.022, Math.min(0.1, q.r)); for (const g of GLOB) { const e = P(q.u + g[0] * w, q.v * o.ar + g[1] * w, q.ly + (g[2] * w / 2.1) * o.depth); x.fillStyle = g[3]; x.fillRect(e[0] - 0.8, e[1] - 0.8, 1.6, 1.6); } }
      }
      if (o.gap && side > 0.6) { const q = o.objs[0]; const p = P(q.u, q.v * o.ar, (o.gap[0] + q.ly) / 2); x.globalAlpha = side; text(o.gap[1], p[0], p[1] - 9, '#a3adc2', 'center', 0.9); }
      x.globalAlpha = 1; if (live) photoSheet(cv, o.photo, P, o.ar, t < 0.001, (1 - o.fade) * (1 - 0.35 * side));
      // Nebulosa scelta: il suo contorno sulla foto e, girando, lo stesso contorno alla sua distanza.
      if (o.near) {
        const q = o.near; const c = ZONE[q.kind] || ZONE.hii; const real = !!(q.shape && q.shape.length); const rings = real ? q.shape : [Array.from({ length: 96 }, (_, i) => { const a = (Math.floor(i / 2) / 48) * 2 * Math.PI; return i % 2 ? q.v + (Math.sin(a) * q.r) / o.ar : q.u + Math.cos(a) * q.r; })];
        for (const [d, a] of [[q.ly, side], [0, 1]]) {
          if (a < 0.02) continue; x.beginPath(); for (const g of rings) { for (let i = 0; i < g.length; i += 2) { const p = P(g[i], g[i + 1] * o.ar, d); if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); } x.closePath(); }
          x.globalAlpha = a; x.fillStyle = `rgba(${c},.16)`; x.fill('evenodd'); x.setLineDash(real ? [] : [6, 5]); x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 4; x.stroke(); x.strokeStyle = `rgb(${c})`; x.lineWidth = 2; x.stroke(); x.setLineDash([]);
        }
        x.globalAlpha = 1;
      }
      const pts = o.S.map((s, i) => { const p = P(s[0], s[1] * o.ar, s[2] + (s[8] ? (s[8] / 2.1) * o.depth : 0)); p.i = i; return p; }).sort((a, b) => b[2] - a[2]);
      for (const p of pts) {
        const s = o.S[p.i]; const on = !o.marked || (s[2] >= o.marked[0] && s[2] <= o.marked[1]); const r = Math.max(1.3, 3.4 - s[4] * 0.35) * Math.max(0.8, p[3] / 400); const c = s[3] < 0 ? '150,185,255' : s[3] < 0.3 ? '225,234,255' : s[3] < 0.6 ? '255,247,225' : s[3] < 0.9 ? '255,226,160' : s[3] < 1.3 ? '255,190,115' : '255,140,85';
        // Pallino luminoso: alone del colore della stella e centro chiaro. Sulla foto l'alone è più forte, per staccarsi dal fondo.
        x.globalAlpha = on ? 1 : 0.16; glow(p[0], p[1], r * (live ? 2.9 + 1.3 * side : 4.2), c, live ? 0.75 - 0.25 * side : 0.5); dot(p[0], p[1], r, `rgb(${c})`); if (live) dot(p[0], p[1], r * 0.5, '#fff');
        x.globalAlpha = 1;
        if (p.i === o.pick) { x.strokeStyle = '#ffd166'; x.lineWidth = 2; x.beginPath(); x.arc(p[0], p[1], r + 7, 0, 7); x.stroke(); if (side > 0.4) { const q = P(s[0], s[1] * o.ar, 0); seg(p, q, '#ffd166', 1, [4, 4]); x.beginPath(); x.arc(q[0], q[1], 5, 0, 7); x.stroke(); } }
      }
      frame(0, '#ffd166', 1.6); const f = P(0.5, 0, 0); text('la tua foto', f[0], Math.max(size + 2, f[1] - 7), '#ffd166', 'center');
      const halo = (t, X, Y, col, k) => { x.font = `${size * k}px ${fam}`; x.textAlign = 'center'; x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeText(t, X, Y); x.fillStyle = col; x.fillText(t, X, Y); };
      // Oggetto scelto: la sua distanza, nel colore del contorno, sopra le lastre. Di fronte le lastre non si vedono: va sotto il nome.
      const far = o.near ? farRange(o.near) : ''; const tint = o.near ? `rgb(${ZONE[o.near.kind] || ZONE.hii})` : '#ffb3c0'; let sign = null; // grande come "la tua foto"
      if (far && side > 0.4) {
        x.font = `${size}px ${fam}`; const half = x.measureText(far).width / 2; const top = size + 3; const c = o.marked.flatMap((d) => corners.map(([u, v]) => P(u, v, Math.min(o.depth, d))));
        const inside = (v) => Math.max(half + 6, Math.min(W - half - 6, v)); let X = inside(c.reduce((s, p) => s + p[0], 0) / c.length); let Y = Math.max(top, Math.min(...c.map((p) => p[1])) - size * 0.8);
        const Fy = Math.max(size + 2, f[1] - 7); const apart = half + size * 3.2; // mai sopra "la tua foto": più in alto, o di lato se non c'è posto
        if (Math.abs(X - f[0]) < apart && Math.abs(Y - Fy) < size * 1.5) { if (Fy - size * 1.6 >= top) Y = Fy - size * 1.6; else X = inside(f[0] + (X < f[0] ? -1 : 1) * apart); }
        sign = [X, Y, half];
      }
      if (side > 0.4 || o.near) for (const q of o.near ? [o.near] : o.objs.slice(0, 3)) {
        const p = P(q.u, Math.max(0.02, q.v * o.ar - q.r), side > 0.4 ? q.ly : 0); let y = side > 0.4 ? Math.max(size * 2.3, p[1] - 5) : Math.max(f[1] + size * (q === o.near ? 2.4 : 1) + 5, p[1] - 5); const X = Math.max(30, Math.min(W - 30, p[0]));
        if (o.say && side > 0.4 && Math.abs(X - f[0]) < size * 8 && Math.abs(y - f[1] + 7) < size * 2.6) y = Math.max(size * 2.3, f[1] - 7 - size * 1.3);
        if (sign && Math.abs(X - sign[0]) < sign[2] + size * 3 && Math.abs(y - sign[1]) < size * 1.4) y = sign[1] + size * 1.4;
        if (q === o.near) { if (sign) halo(q.name, X, y, tint, 0.95); else { x.font = `${size}px ${fam}`; const h = x.measureText(far).width / 2 + 6; const X1 = Math.max(h, Math.min(W - h, X)); halo(q.name, X1, y - size * 1.35, tint, 0.95); halo(far, X1, y, tint, 1); } }
        else if (o.say && o.objs.length === 1) { halo(q.name, X, y - size * 1.15, tint, 0.95); halo(farText(q.ly), X, y, '#ffffff', 0.95); } else halo(q.name, X, y, tint, 0.95);
      }
      if (sign) halo(far, sign[0], sign[1], tint, 1);
      return pts;
    }
    /** Le stelle di un ammasso globulare: [x, y, z, colore], in raggi "metà della luce". Uno schema. */
    const GLOB = (() => { const r = random(13); const out = []; while (out.length < 900) { const d = 0.6 * Math.sqrt(r()) / Math.max(0.12, 1 - r()) ** 0.62; const a = 6.283 * r(); const z = 2 * r() - 1; const q = Math.sqrt(1 - z * z); if (d < 5) out.push([d * q * Math.cos(a), d * q * Math.sin(a), d * z, ['#ffe9c4', '#fff6e6', '#ffcf9a', '#dfe8ff'][Math.floor(r() * 4)]]); } return out; })();
    /** Medaglione su un'altra tela. */
    const badgeOn = (ctx, ...a) => { x = ctx; badge(a[0], a[1], a[2], a[3], 'transparent', a[4]); };
    return { boxes, rows, method, box3d, badge: badgeOn };
  })();

  const MIN_3D = 12;
  const SUN_LY = 26700; // dal centro della Galassia (GRAVITY Collaboration 2019: 8.178 pc)

  /**
   * La Via Lattea vista da fuori, con il Sole, gli oggetti della foto e, allontanandosi, le altre
   * galassie. Coordinate in anni luce, con il Sole nell'origine: x verso il centro della Galassia,
   * y verso longitudine 90°, z verso il polo nord galattico. Posizioni e distanze sono in scala;
   * la struttura della Galassia è uno schema:
   *  - bracci: spirali logaritmiche ln(R/r0) = −(β − b0)·tan ψ, con β dal Sole nel verso della rotazione.
   *    Perseo, Sagittario, Scudo-Centauro ed Esterno (oltre b0): Minniti et al. 2021, tabella 1;
   *    Orione e Norma: Reid et al. 2019, tabella 2. L'Esterno è prolungato fino a Norma: non è una misura;
   *  - barra: 30° dalla linea Sole-centro, lunga 5 kpc per lato (Wegg et al. 2015).
   */
  const galaxyMap = (() => {
    const KPC = 3261.56; const R0 = 8.15; const RAD = Math.PI / 180;
    const deg = (d) => Math.tan(d * RAD);
    // [nome, b0, r0, tan ψ per β < b0, tan ψ per β > b0, β del nome, tratto misurato, "nel braccio…"]
    const ARMS = [['Perseo', 40, 9.1, deg(9.45), deg(9.45), -18, [-23, 115], 'di Perseo'], ['Sagittario', 40, 6, deg(12.7), deg(12.7), 62, [-2, 97], 'del Sagittario'],
      ['Scudo-Centauro', 23, 5.1, deg(12.9), deg(12.9), -58, [0, 104], 'dello Scudo-Centauro'], ['Esterno', 18, 12.2, deg(10.5), deg(9.1), 44, [-16, 71], 'Esterno']];
    const LOCAL = ['Orione: siamo qui', 9, 8.26, deg(11.4), deg(11.4), 33, [-8, 34], 'di Orione, lo stesso del Sole'];
    const radius = (a, b) => a[2] * Math.exp((a[1] - b) * RAD * (b < a[1] ? a[3] : a[4]));
    /** Braccio in cui cade un oggetto del disco, dove i bracci sono misurati: "di Perseo"… o ''. */
    function armOf([x, y]) {
      const X = R0 - x / KPC; const Y = y / KPC; const R = Math.hypot(X, Y); const b = Math.atan2(Y, X) / RAD; let best = ''; let m = 0.5;
      for (const a of [...ARMS, LOCAL]) { if (b < a[6][0] || b > a[6][1]) continue; const d = Math.abs(R - radius(a, b)); if (d < m) { m = d; best = a[7]; } }
      return best;
    }

    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const GRID = Float32Array.from({ length: 65536 }, rnd);
    const at = (a, b) => GRID[((b & 255) << 8) | (a & 255)];
    const noise = (x, y) => { const a = Math.floor(x); const b = Math.floor(y); const f = x - a; const g = y - b; const p = f * f * (3 - 2 * f); const q = g * g * (3 - 2 * g); return (at(a, b) * (1 - p) + at(a + 1, b) * p) * (1 - q) + (at(a, b + 1) * (1 - p) + at(a + 1, b + 1) * p) * q; };
    const cloud = (x, y) => 0.5 * noise(x, y) + 0.26 * noise(2 * x, 2 * y) + 0.14 * noise(4 * x, 4 * y) + 0.1 * noise(8 * x, 8 * y);
    /** Quanto brilla il disco in un punto (kpc dal centro, x opposto al Sole). */
    function light(x, y) {
      const R = Math.hypot(x, y); const b = Math.atan2(y, -x); const lr = Math.log(Math.max(R, 0.01)); let arm = 0; let dust = 0;
      if (R > 2.6) {
        const on = Math.min(1, (R - 2.6) / 1.4); const w = 0.3 + 0.024 * R;
        for (const a of ARMS) {
          const t = R > a[2] ? a[3] : a[4]; let d = b - (a[1] * RAD - (lr - Math.log(a[2])) / t); d -= 2 * Math.PI * Math.round(d / 2 / Math.PI);
          const s = d * R * t / Math.sqrt(1 + t * t); arm += on * Math.exp(-s * s / 2 / w / w); const u = s + 1.25 * w; dust += on * Math.exp(-u * u / 0.056);
        }
      }
      const g = b / RAD;
      if (g > -22 && g < 46) { const s = (b - (LOCAL[1] * RAD - (lr - Math.log(LOCAL[2])) / LOCAL[3])) * R * 0.1977; arm += 0.72 * Math.exp(-s * s / 0.2) * Math.min(1, (g + 22) / 14, (46 - g) / 14); }
      const ux = -x * Math.cos(30 * RAD) + y * Math.sin(30 * RAD); const uy = x * Math.sin(30 * RAD) + y * Math.cos(30 * RAD);
      return { R, arm: Math.min(1.2, arm), dust: Math.min(1, dust), bar: Math.exp(-((ux / 3.8) ** 4) - (uy / 0.95) ** 2), core: Math.exp(-R * R / 2.5), fade: Math.exp(-R / 7.5) * Math.max(0, Math.min(1, (16.2 - R) / 4)) };
    }
    const N = 900; const SPAN = 34; let disk = null; let stars = null; let tick = 0;
    /** Il disco visto dall'alto e le stelle sparse: si preparano una volta sola, al primo uso. */
    function build(doc) {
      if (disk) return;
      seed = 11; disk = doc.createElement('canvas'); disk.width = disk.height = N; const x = disk.getContext('2d'); const im = x.createImageData(N, N); const D = im.data;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const X = (i / N - 0.5) * SPAN; const Y = (j / N - 0.5) * SPAN; if (X * X + Y * Y > 262) continue;
        const d = light(X, Y); const f = cloud(X * 0.9 + 20, Y * 0.9 + 29); const f2 = cloud(X * 2.6 + 53, Y * 2.6 + 50); const cl = Math.max(0, cloud(X * 2.1 + 90, Y * 2.1 + 71) - 0.3) * 1.9;
        const w = Math.min(1, d.bar * 0.62 + d.core * 0.75); const a = 0.62 * d.fade * (0.42 + d.arm * (0.25 + 0.9 * f * cl + 0.35 * f)) * (1 - w * 0.5) * Math.max(0.2, 1 - 0.75 * d.dust * (0.25 + f2) - 0.5 * Math.max(0, f2 - 0.52));
        const blue = Math.min(1, d.arm * (0.4 + cl * 0.6)); const n = (rnd() - 0.5) * 3; const k = (j * N + i) * 4;
        D[k] = a * (236 - 62 * blue) + w * 190 + n; D[k + 1] = a * (214 - 12 * blue) + w * 150 + n; D[k + 2] = a * (186 + 62 * blue) + w * 102 + n; D[k + 3] = 255;
      }
      x.putImageData(im, 0, 0); x.globalCompositeOperation = 'lighter';
      for (let k = 0, n = 0; k < 60000 && n < 330; k++) { // nebulose rosa lungo i bracci
        const R = 3.6 + 10.5 * rnd(); const t = 6.283 * rnd(); const X = R * Math.cos(t); const Y = R * Math.sin(t); const d = light(X, Y); if (d.arm < 0.85 || rnd() > 1.5 * d.fade) continue; n++;
        const u = (X / SPAN + 0.5) * N; const v = (Y / SPAN + 0.5) * N; const r = 1.8 + 4.4 * rnd() ** 3; const g = x.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, 'rgba(255,110,145,.6)'); g.addColorStop(1, 'rgba(255,90,130,0)'); x.fillStyle = g; x.fillRect(u - r, v - r, 2 * r, 2 * r);
      }
      stars = [];
      for (let k = 0; k < 400000 && stars.length < 5200; k++) {
        const X = (rnd() - 0.5) * 32; const Y = (rnd() - 0.5) * 32; const d = light(X, Y); if (rnd() > d.fade * (0.12 + d.arm) + d.bar * 0.35 + d.core * 0.6) continue;
        const w = d.bar + d.core; stars.push([SUN_LY + X * KPC, Y * KPC, (rnd() + rnd() + rnd() - 1.5) * (520 + 2600 * Math.min(1, w) * Math.exp(-d.R / 2)), w > 0.5 ? (rnd() < 0.5 ? '255,214,150' : '255,232,196') : rnd() < 0.62 ? '188,208,255' : '255,240,214', 0.25 + 0.6 * rnd(), rnd() < 0.06 ? 1.7 : 1]);
      }
    }

    // Per orientarsi da lontano. Distanze arrotondate: Cefeidi e binarie a eclissi.
    const from = (l, b, d) => [d * Math.cos(b * RAD) * Math.cos(l * RAD), d * Math.cos(b * RAD) * Math.sin(l * RAD), d * Math.sin(b * RAD)];
    const NEAR = [['Andromeda (M31)', from(121.17, -21.57, 2.5e6)], ['M33', from(133.61, -31.33, 2.75e6)], ['Grande Nube di Magellano', from(280.47, -32.89, 1.62e5)], ['Piccola Nube di Magellano', from(302.81, -44.33, 2.0e5)]];
    const pos = (o) => o.gal || o.ext;
    const MIN = 12000;
    const reach = (o) => (o.ext ? 2.65 * o.ly : Math.max(1.3e5, 2.6 * o.ly));
    /** Larghezza della scena in anni luce: quella di partenza, e il cursore 0…100 in scala logaritmica. */
    const start = (o) => (o.ext ? reach(o) : Math.max(1.7e4, Math.min(1.2e5, 6 * o.ly), 2.2 * o.ly));
    const toCursor = (o, view) => 100 * Math.log(view / MIN) / Math.log(1.25 * reach(o) / MIN);
    const fromCursor = (o, c) => MIN * (1.25 * reach(o) / MIN) ** (Math.max(0, Math.min(100, c)) / 100);
    const VIEWS = { a: [Math.PI / 2, Math.PI / 2, 'Dall\'alto'], o: [Math.PI / 2 + 0.35, 0.72, 'Obliqua'], l: [Math.PI / 2 + 0.9, 0.2, 'Di lato'], p: [Math.PI / 2 + 0.9, 0, 'Di profilo'] };
    const bestView = (o) => (o.ext || Math.abs(o.gal[2]) > 0.2 * o.ly && Math.abs(o.gal[2]) > 1500 ? 'l' : 'o');
    const ease = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

    /**
     * o: { yaw, pitch, view, objs, on, photo, names, old, mix }. photo: la foto, per il ritaglio;
     * old e mix: disegno precedente che svanisce. Restituisce [x, y, oggetto] per i clic.
     */
    function draw(cv, W, o) {
      const doc = cv.ownerDocument; const win = doc.defaultView; build(doc); const D = cv.res || Math.min(2, win.devicePixelRatio || 1); const st = win.getComputedStyle(cv); const size = Math.max(11, Math.min(17, parseFloat(st.fontSize) * 0.92));
      const H = cv.tall || Math.round(Math.max(300, Math.min(W * 0.68, 600))); if (cv.width !== Math.round(W * D) || cv.height !== Math.round(H * D)) { cv.width = Math.round(W * D); cv.height = Math.round(H * D); } cv.style.height = `${H}px`;
      const x = cv.getContext('2d'); x.setTransform(D, 0, 0, D, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#03050b'; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 240; i++) { x.fillStyle = `rgba(210,222,255,${0.1 + 0.35 * GRID[i]})`; x.fillRect(GRID[i + 300] * W, GRID[i + 600] * H, 1.1, 1.1); }
      const on = o.on; const p0 = pos(on); const view = o.view; const lv = Math.log(view); const k = W / view; const [ca, sa, sp, cp] = [Math.cos(o.yaw), Math.sin(o.yaw), Math.sin(o.pitch), Math.cos(o.pitch)];
      // Il centro della scena passa dai dintorni del Sole alla Galassia, e da lì a metà strada verso le altre galassie.
      let c; if (on.ext) { const t = ease(Math.log(Math.min(3.5e5, on.ly)), Math.log(reach(on) * 0.7), lv); const u = ease(Math.log(2.6e4), Math.log(9e4), lv); c = [SUN_LY * u * (1 - t) + p0[0] * 0.5 * t, p0[1] * 0.5 * t, p0[2] * 0.5 * t]; }
      else { const t = ease(Math.log(2.6e4), Math.log(9e4), lv); c = [p0[0] / 2 * (1 - t) + SUN_LY * t, p0[1] / 2 * (1 - t), p0[2] / 2 * (1 - t * 0.6)]; }
      const P = ([a, b, d]) => { const X = a - c[0]; const Y = b - c[1]; return [W / 2 + (X * ca - Y * sa) * k, H / 2 - ((X * sa + Y * ca) * sp + (d - c[2]) * cp) * k]; };
      const line = (a, b, col, w, dash = []) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.setLineDash(dash); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); x.setLineDash([]); };
      const dot = (p, col, a, r = 3) => { const g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 3.2); g.addColorStop(0, `rgba(${col},${0.7 * a})`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(p[0] - r * 4, p[1] - r * 4, r * 8, r * 8); x.fillStyle = `rgba(${col},${a})`; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); };
      // Scritte: quelle importanti prima; le altre solo se non ne coprono una.
      const boxes = []; const label = (t, X, Y, col, { a = 1, f = 1, al = 'left', bold = false, must = false } = {}) => {
        const s = size * f; x.font = `${bold ? 600 : 400} ${s}px ${st.fontFamily}`; const w = x.measureText(t).width; let l = al === 'left' ? X : al === 'right' ? X - w : X - w / 2;
        if (must) l = Math.max(4, Math.min(W - w - 4, l)); const q = [l - 2, Y - s, l + w + 2, Y + s * 0.3]; if (!must && (a < 0.05 || q[0] < 0 || q[2] > W || q[1] < 0 || q[3] > H || boxes.some((v) => q[0] < v[2] && q[2] > v[0] && q[1] < v[3] && q[3] > v[1]))) return false;
        boxes.push(q); x.globalAlpha = a; x.textAlign = 'left'; x.lineJoin = 'round'; x.lineWidth = 3; x.strokeStyle = 'rgba(3,5,11,.8)'; x.strokeText(t, l, Y); x.fillStyle = col; x.fillText(t, l, Y); x.globalAlpha = 1; return true;
      };
      const s = P([0, 0, 0]); const m = P(p0); const g0 = P([SUN_LY, 0, 0]); const far = ease(Math.log(3e5), Math.log(1.6e6), lv); const RG = 5.2e4; const big = Math.max(1, 34 / (RG * k)); const q = k * big;
      // Da lontano: anelli di distanza dal Sole, sul piano della Galassia.
      const rings = []; if (far > 0.02) { const pw = 10 ** Math.floor(Math.log10(view / 5)); const step = [1, 2, 5, 10].map((v) => v * pw).find((v) => view / v <= 7.5); for (let r = step; r <= view * 0.62; r += step) { x.strokeStyle = `rgba(124,160,220,${0.26 * far})`; x.lineWidth = 1; x.beginPath(); x.ellipse(s[0], s[1], r * k, r * k * Math.max(0.001, sp), 0, 0, 7); x.stroke(); rings.push(r); } }
      // Il disco: più strati, perché di lato abbia uno spessore.
      x.save(); x.globalCompositeOperation = 'lighter'; const px = SPAN * KPC / N * q; const layers = big > 1.05 ? [[0, 0.9]] : [[-420, 0.13], [-210, 0.24], [0, 0.36], [210, 0.24], [420, 0.13]];
      for (const [t, a] of layers) { x.globalAlpha = big > 1.05 ? a : a * 1.45 * Math.min(1.9, 0.62 + 0.38 / Math.max(0.2, sp)); x.setTransform(D * px * ca, -D * px * sa * sp, -D * px * sa, -D * px * ca * sp, D * g0[0], D * (g0[1] - t * q * cp)); x.drawImage(disk, -N / 2, -N / 2); }
      x.setTransform(D, 0, 0, D, 0, 0); x.globalAlpha = 1; const rb = 1.02e4 * q; const bulge = x.createRadialGradient(0, 0, 0, 0, 0, 1); bulge.addColorStop(0, 'rgba(255,228,184,.5)'); bulge.addColorStop(0.3, 'rgba(255,205,140,.2)'); bulge.addColorStop(1, 'rgba(255,180,110,0)');
      x.save(); x.translate(g0[0], g0[1]); x.scale(rb, rb * (0.62 + 0.38 * sp)); x.fillStyle = bulge; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
      if (big < 1.05) { const r1 = Math.min(1.9, Math.max(1, 7.7e4 / view)); for (const v of stars) { const p = P(v); if (p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) continue; const r = v[5] * r1; x.fillStyle = `rgba(${v[3]},${v[4] * (1 - far)})`; x.fillRect(p[0] - r / 2, p[1] - r / 2, r, r); } }
      x.restore();
      if (sp < 0.16 && big < 1.05) { const w = 3.9e4 * k; const g = x.createLinearGradient(g0[0] - w, 0, g0[0] + w, 0); g.addColorStop(0, 'rgba(12,8,8,0)'); g.addColorStop(0.3, 'rgba(16,10,9,.9)'); g.addColorStop(0.7, 'rgba(16,10,9,.9)'); g.addColorStop(1, 'rgba(12,8,8,0)'); x.globalAlpha = (1 - sp / 0.16) * 0.75; x.fillStyle = g; x.fillRect(g0[0] - w, g0[1] - 150 * k - 0.5, 2 * w, 300 * k + 1); x.globalAlpha = 1; }

      const hits = []; const reachM = Math.hypot(m[0] - s[0], m[1] - s[1]); const r = Math.max(13, Math.min(30, 0.46 * reachM)); const out = m[0] < 0 || m[1] < 0 || m[0] > W || m[1] > H; const seen = (p) => p[0] > 0 && p[1] > 0 && p[0] < W && p[1] < H;
      // Quanto sta sopra o sotto il piano della Galassia.
      const foot = P([p0[0], p0[1], 0]); if (Math.abs(p0[2]) > 1500 && Math.hypot(foot[0] - m[0], foot[1] - m[1]) > r + 6) { line(m, foot, 'rgba(150,172,214,.55)', 1, [3, 4]); line(s, foot, 'rgba(150,172,214,.35)', 1, [3, 4]); dot(foot, '150,172,214', 0.6, 2); }
      const others = o.objs.filter((v) => v !== on).map((v) => [v, P(pos(v))]).filter(([v, p]) => seen(p) && (!v.ext || far > 0.05) && (v.ext || !on.ext || big < 1.05));
      for (const [v, p] of others) { if (!v.ext && Math.hypot(p[0] - s[0], p[1] - s[1]) > 14) line(s, p, 'rgba(255,209,102,.3)', 1); }
      line(s, m, 'rgba(255,209,102,.18)', 7); line(s, m, '#ffd166', 2);
      const near = far > 0.15 ? NEAR.filter(([, p]) => !o.objs.some((v) => Math.hypot(...pos(v).map((e, i) => e - p[i])) < 0.12 * v.ly)).map(([n, p]) => [n, P(p)]).filter(([, p]) => seen(p) && Math.hypot(p[0] - g0[0], p[1] - g0[1]) > 20) : [];
      for (const [, p] of near) dot(p, '170,190,235', far);
      for (const [v, p] of others) { dot(p, v.ext ? '185,200,255' : (FAR_KIND[v.kind] || FAR_KIND.hii)[1], v.ext ? far : 0.95); hits.push([p[0], p[1], v]); }
      dot(s, '255,226,140', 1, 4.5);

      if (out) { // l'oggetto è oltre il bordo: la linea dice verso dove
        let t = 1; for (const [i, e] of [[0, W], [1, H]]) { const d = m[i] - s[i]; if (d > 0) t = Math.min(t, (e - 34 - s[i]) / d); if (d < 0) t = Math.min(t, (34 - s[i]) / d); }
        if (t > 0) { const e = [s[0] + (m[0] - s[0]) * t, s[1] + (m[1] - s[1]) * t]; const right = e[0] > W / 2; label(`verso ${on.name}`, e[0] + (right ? 14 : -14), e[1] - 14, '#ffd166', { al: right ? 'right' : 'left', bold: true, must: true }); }
      } else {
        x.save(); x.shadowColor = 'rgba(255,209,102,.6)'; x.shadowBlur = 16; x.beginPath(); x.arc(m[0], m[1], r, 0, 7); x.fillStyle = '#05070d'; x.fill(); x.restore();
        const ph = o.photo; const w = ph && ph.complete !== false && ph.naturalWidth;
        if (w && on.u !== null && on.i >= 0) {
          const h = ph.naturalHeight; const side = Math.min(w, h, Math.max(w / 30, 2.3 * on.r * w)); const X = Math.max(0, Math.min(w - side, on.u * w - side / 2)); const Y = Math.max(0, Math.min(h - side, on.v * h - side / 2));
          x.save(); x.beginPath(); x.arc(m[0], m[1], r, 0, 7); x.clip(); x.imageSmoothingQuality = 'high'; x.drawImage(ph, X, Y, side, side, m[0] - r, m[1] - r, 2 * r, 2 * r); x.restore();
        } else farArt.badge(x, on.kind, m[0], m[1], r, on.i + 1);
        x.strokeStyle = '#ffd166'; x.lineWidth = 2; x.beginPath(); x.arc(m[0], m[1], r, 0, 7); x.stroke(); hits.unshift([m[0], m[1], on]); boxes.push([m[0] - r, m[1] - r, m[0] + r, m[1] + r]);
        x.font = `400 ${size}px ${st.fontFamily}`; const tw = x.measureText(farText(on.ly)).width + r + 14; const right = m[0] + tw > W && m[0] - tw > 0; const e = m[0] + (right ? -1 : 1) * (r + 8); const al = right ? 'right' : 'left'; label(on.name, e, m[1] - 2, '#ffd166', { al, f: 1.12, bold: true, must: true }); label(farText(on.ly), e, m[1] + size + 1, '#e8ecf4', { al, must: true });
      }
      if (big < 1.05) { const d = reachM || 1; const l = (m[0] - s[0]) / d; label('Sole', s[0] - l * 14, s[1] - (m[1] - s[1]) / d * 16 + 4, '#ffd166', { al: l > 0 ? 'right' : 'left', bold: true, must: true }); if (seen(g0)) label('centro', g0[0], g0[1] + 4, '#fff3da', { al: 'center' }); }
      else label('Via Lattea', g0[0] - 40, g0[1] + 5, '#ffe2a0', { al: 'right', bold: true, must: true });
      for (const [v, p] of others) label(v.name, p[0] + 9, p[1] + 4, v.ext ? '#c3cdf5' : '#ffe0a0', { a: v.ext ? far : 1 }) || label(v.name, p[0] - 9, p[1] + 4, v.ext ? '#c3cdf5' : '#ffe0a0', { a: v.ext ? far : 1, al: 'right' });
      if (o.names) { const a = Math.min(1, Math.max(0, (sp - 0.3) / 0.25)) * ease(Math.log(3e5), Math.log(1.5e5), lv); if (a > 0.05) for (const v of [LOCAL, ...ARMS, ['Norma', 18, 4.46, 0, deg(9.1), 150]]) { const R = radius(v, v[5]); const p = P([SUN_LY - R * Math.cos(v[5] * RAD) * KPC, R * Math.sin(v[5] * RAD) * KPC, 0]); label(v[0], p[0], p[1], '#c8d8fa', { a, al: 'center', f: 0.92 }); } }
      for (const [t, p] of near) label(t, p[0] + 8, p[1] + 3, '#aabade', { a: far, f: 0.92 }) || label(t, p[0] + 8, p[1] + 14, '#aabade', { a: far, f: 0.92 });
      if (sp > 0.1) for (const v of rings) label(farText(v).replace(/( di)? anni luce$/, ''), s[0] + v * k * 0.72, s[1] + v * k * 0.72 * sp + 4, '#96acd6', { a: 0.85 * far, f: 0.86 });
      const pw = 10 ** Math.floor(Math.log10(W * 0.26 / k)); const bar = [5, 2, 1].map((v) => v * pw).find((v) => v * k <= W * 0.26); x.fillStyle = 'rgba(3,5,11,.6)'; x.fillRect(8, H - 26 - size * 1.2, Math.max(bar * k, size * 9) + 18, size * 1.2 + 20);
      line([16, H - 16], [16 + bar * k, H - 16], '#c7cede', 2); line([16, H - 20], [16, H - 12], '#c7cede', 2); line([16 + bar * k, H - 20], [16 + bar * k, H - 12], '#c7cede', 2); label(farText(bar), 16, H - 26, '#c7cede', { f: 0.92, must: true });
      if (o.old && o.mix < 1) { x.globalAlpha = 1 - o.mix; x.drawImage(o.old, 0, 0, W, H); x.globalAlpha = 1; }
      return hits;
    }
    return { draw, armOf, start, reach, toCursor, fromCursor, VIEWS, bestView, MIN };
  })();

  const MAX_NEAR = 4; // con più oggetti, un menu al posto dei pulsanti
  /**
   * Stelle con una distanza compatibile con un ammasso globulare della foto. A migliaia di anni luce
   * l'errore della parallasse (circa 0,02 millesimi di secondo d'arco) supera di molto la larghezza
   * dell'ammasso e lo stirerebbe in una fila: si mettono alla distanza dell'ammasso, attorno al centro.
   * s[6] = distanza misurata, s[7] = nome dell'ammasso.
   */
  function gather(stars, known, ar) {
    const glob = known.filter((o) => o.kind === 'ammasso-globulare' && o.u !== null); if (!glob.length) return stars;
    return stars.map((s, i) => {
      const o = glob.find((g) => {
        const reach = Math.max(0.03, g.r) * (g.gal && Math.abs(g.gal[2]) > 0.34 * g.ly ? 8 : 4); // vicino al disco ci sono più stelle estranee
        return Math.hypot(s[0] - g.u, (s[1] - g.v) * ar) < reach && Math.abs(3261.56 / s[2] - 3261.56 / g.ly) < 0.06 + (0.05 * 3261.56) / g.ly;
      });
      if (!o) return s; const h = Math.sin(i * 127.1) * 43758.5453; const z = (h - Math.floor(h)) * 2.4 - 1.2; const q = s.slice(); q[2] = o.ly; q[6] = s[2]; q[7] = o.name; q[8] = z * Math.hypot(s[0] - o.u, (s[1] - o.v) * ar);
      return q;
    });
  }
  /** Oggetti con un posto nello spazio: nella Via Lattea (gal) o oltre (ext). */
  const placed = (ctx) => (ctx.far || []).filter((o) => o.ly && (o.gal || o.ext));
  /**
   * Vista in 3D. box: la foto si può aprire in profondità; ok: c'è almeno quella o la mappa della
   * Via Lattea, che parte da where. Il resto viene da depthBox.
   */
  function view3d(ctx) { const b = depthBox(ctx); const w = placed(ctx)[0]; return { ...b, box: b.ok, ok: b.ok || !!w, where: w ? w.name : '' }; }
  /** Foto in profondità: { ok, why, S0, S, objs, depth, wide }. wide: gli oggetti sono molto più lontani delle stelle. why: perché non si può fare, in parole. */
  function depthBox(ctx) {
    // Profondità della scatola: quasi tutte le stelle e gli oggetti che stanno tra loro.
    const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) * p; };
    const nice2 = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) * p; };
    const known = (ctx.far || []).filter((o) => o.ly); const S0 = gather(ctx.space ? ctx.space.stars : [], known, ctx.space ? ctx.space.h / ctx.space.w : 1); const lys = S0.filter((s) => !s[6]).map((s) => s[2]).sort((a, b) => a - b); const p95 = lys[Math.floor(lys.length * 0.95)] || 0;
    const objs = known.filter((o) => o.u !== null && o.ly <= p95 * 1.5); const depth = p95 ? nice(Math.max(p95, ...objs.map((o) => o.ly * 1.15))) : 0; const S = S0.filter((s) => s[2] <= depth);
    // Oggetti della Via Lattea molto oltre le stelle misurate (M13), o foto con poche stelle misurate: la scatola arriva fino a loro.
    const gals = known.filter((o) => o.gal && o.u !== null);
    if (ctx.space && gals.length && (S.length < MIN_3D || !objs.length)) { const deep = nice2(Math.max(p95, ...gals.map((o) => o.ly * (o.kind === 'ammasso-globulare' ? 1.2 : 1.05)))); return { ok: true, why: '', S0, S: S0.filter((s) => s[2] <= deep), objs: gals, depth: deep, far: S.length >= MIN_3D, wide: true }; }
    const near = known.slice().sort((a, b) => a.ly - b.ly)[0]; let why = '';
    if (S.length < MIN_3D) why = `${S.length === 0 ? 'nessuna stella ha' : S.length === 1 ? 'una sola stella ha' : `solo ${S.length} stelle hanno`} una distanza abbastanza precisa, e ne servono almeno ${MIN_3D}.`;
    else if (known.length && !objs.length) why = `${near.name} è a circa ${farText(near.ly)}, molto oltre le stelle misurate.`;
    return { ok: !why, why, S0, S, objs, depth, far: S.length >= MIN_3D && !!why };
  }

  /** Come render(), per "Distanze": stessi nomi e stesse funzioni restituite. */
  /** Articolo davanti ai nomi comuni: "della Nebulosa Velo", ma "di IC 1848". */
  const withArt = (o, prep = '') => { const fem = /^(Nebulosa|Galassia) /.test(o.name); return fem ? `${{ '': 'la', di: 'della', a: 'alla' }[prep]} ${o.name}` : `${prep}${prep ? ' ' : ''}${o.name}`; };
  const capital = (x) => x[0].toUpperCase() + x.slice(1);

  function renderFar(box, { ctx, select, onStar, onSpot, page, onGo, onBack, from, restore, back, share }) {
    const doc = box.ownerDocument; const win = doc.defaultView; const k = `skd${++uid}`; const all = ctx.far || []; const known = all.filter((o) => o.ly); const unknown = all.filter((o) => !o.ly); const sample = !known.length;
    // Con uno o due oggetti la scala direbbe poco: si aggiungono esempi noti, segnati "per confronto".
    const same = (s) => all.some((o) => `${o.name} ${o.common}`.toLowerCase().includes(s.name.replace(/^.*\((.*)\)$/, '$1').replace(/^Ammasso della /, '').toLowerCase()));
    const refs = !sample && known.length < 3 ? FAR_SAMPLES.filter((s) => !same(s)).map((s) => ({ ...s, ref: true })) : [];
    const list = (sample ? FAR_SAMPLES : known.slice(0, MAX_FAR)).concat(refs).sort((a, b) => a.ly - b.ly);
    const { ok: has3d, box: hasBox, why, S0, S, objs, depth, far: beyond, wide } = view3d(ctx); const gals = placed(ctx); const ar = ctx.space ? ctx.space.h / ctx.space.w : 1; const lead = depth ? Math.round((depth / 10 ** Math.floor(Math.log10(depth))) * 10) / 10 : 1; const step = depth / ({ 1: 5, 1.5: 3, 2: 4, 2.5: 5, 3: 6, 4: 4, 5: 5, 6: 6, 8: 4 }[lead] || 5);
    // Oggetti che non hanno un posto nella scatola: si dice quali e perché.
    const some = (l) => esc(l.length > 6 ? `${l.slice(0, 5).map((o) => o.name).join(', ')} e altri ${l.length - 5}` : andList(l.map((o) => o.name))); const out3d = known.filter((o) => !objs.includes(o) && o.ly > Math.max(depth, ...objs.map((q) => q.ly)));
    const full1 = (o) => (o.common ? `${o.name} (${o.common})` : o.name); const between = (o) => farRange({ ly: o.debated[1], lo: o.debated[0], hi: o.debated[1] }); const silent = unknown.filter((o) => !o.debated); const debated = unknown.filter((o) => o.debated);
    const missing = `${silent.length ? `<span class="sk-mut sk-absent">Distanza non nota: ${some(silent)}.</span>` : ''}${debated.map((o) => `<span class="sk-mut sk-absent">Distanza discussa: per ${esc(full1(o))} gli studi non concordano, danno valori ${between(o)}.</span>`).join('')}`;
    const absent = `${missing}${out3d.length ? `<span class="sk-mut sk-absent">Più lontano delle stelle misurate: ${some(out3d)}.</span>` : ''}`;
    const VIEWS = { f: [0, 0, 'Come nella foto'], s: [-1.02, 0.3, 'Di lato'], p: [-Math.PI / 2, 0, 'Di profilo'], a: [-0.75, 0.95, 'Dall\'alto'] };
    let tab = RULERS[select] ? 'come' : select === '3d' && has3d ? '3d' : 'quanto'; let on = Math.max(0, sample ? 2 : list.indexOf(known[0])); let how = RULERS[select] ? select : 'par'; let v = RULERS[how][8];
    const photo = (ctx.space && ctx.space.photo) || null; let fade = 45; let yaw = photo ? 0 : -0.72; let pitch = photo ? 0 : 0.3; let [ty, tp] = [yaw, pitch]; let near = null;
    // Mappa della Via Lattea: angoli, larghezza della scena in anni luce, vista scelta, nomi dei bracci.
    let mw = false; let gy = 0; let gp = 0; let gv = 0; let gview = ''; let arms = true; let old = null; let mix = 1; const cur = () => (gals.includes(near) ? near : gals[0]); let pick = -1; let raf = 0; let spots = []; let hit = null; let ids = [];
    // Il tratto senza stelle misurate prima dell'oggetto: davvero quasi vuoto solo lontano dal disco della Galassia.
    const gap = (() => { if (!wide || S.filter((s) => !s[6]).length < 3) return null; const o = objs[0]; const l = S.filter((s) => !s[6]).map((s) => s[2]).sort((a, b) => a - b); const e = l[Math.floor(l.length * 0.95)]; return o.ly - e > depth * 0.35 ? [e, Math.abs(o.gal[2]) > 0.34 * o.ly ? 'quasi vuoto' : 'stelle non misurate'] : null; })();
    const n = (c, one, many) => (c === 1 ? one : many.replace('#', c.toLocaleString('it-IT')));
    const last = `${sample ? '' : `<ul>${list.filter((o) => !o.ref).map((o) => `<li><b>${esc(o.common ? `${o.name} (${o.common})` : o.name)}</b>: ${farRange(o)}${o.how ? `; ${esc(o.how)}` : ''}${o.rough ? ' (stima incerta)' : ''}.</li>`).join('')}</ul>`}${known.length > MAX_FAR ? `<p>Altri oggetti con una distanza nota: ${known.length - MAX_FAR}.</p>` : ''}${silent.length ? `<p>Senza una distanza nei cataloghi di a.l. arcana lucis: ${esc(andList(silent.slice(0, 12).map((o) => o.name)))}${silent.length > 12 ? ` e altri ${silent.length - 12}` : ''}.</p>` : ''}${debated.map((o) => `<p>Distanza discussa: per ${esc(full1(o))} gli studi non concordano, danno valori ${between(o)}.</p>`).join('')}`;
    box.innerHTML = `${back}<h2 id="${k}t">Quanto è lontano</h2>
<div class="sk-tabs" role="group" aria-label="Distanze">${[['quanto', 'Quanto'], ['come', 'Come si misura'], ...(has3d ? [['3d', 'In 3D']] : [])].map(([t, m]) => `<button type="button" data-far="${t}">${m}</button>`).join('')}</div>
<p class="sk-lead"></p><div class="sk-row sk-subs" role="group" aria-label="Scelte"></div><canvas class="sk-far" role="img"></canvas><label class="sk-slide-row"><span></span><input type="range" min="0" max="100" step="any"><output></output></label>
<div class="sk-par" hidden><label class="sk-slide-row"><span>Latitudine eclittica</span><input type="range" min="0" max="90" step="0.5"><output></output></label><p class="sk-par-say" aria-live="polite"></p><div class="sk-row" role="group" aria-label="Stelle vere">${PAR_STARS.map((q, i) => `<button type="button" class="sk-btn" data-par="${i}">${q[0]}</button>`).join('')}</div><div class="sk-formula"><div>distanza (in parsec) = <span><i>1</i><i>p (in secondi d'arco)</i></span></div><div class="sk-par-sum"></div></div></div>
${shareHtml(share)}
<div class="sk-now" aria-live="polite" aria-atomic="true"></div><div class="sk-row sk-spot" aria-live="polite"></div>
<div class="sk-key"><b>Come si legge</b><p></p></div>
<button type="button" class="sk-btn" data-sk="more" aria-expanded="false" aria-controls="${k}d">Approfondisci</button>
<div class="sk-deep" id="${k}d" hidden><div class="sk-text">${DIST_TEXT}${!sample || unknown.length ? `<h3>10. Che cosa c'è nella tua foto</h3>${last}` : ''}</div><p class="sk-mut">Fonti: ${esc(DIST_SOURCES)}</p><button type="button" class="sk-btn" data-sk="top">Torna al disegno</button></div>`;
    if (!onGo) for (const a of box.querySelectorAll('.sk-link')) a.replaceWith(a.textContent);
    const cv = box.querySelector('.sk-far'); const slide = box.querySelector('.sk-slide-row'); const input = slide.querySelector('input'); const out = box.querySelector('.sk-spot'); let drawnW = 0;
    const par = box.querySelector('.sk-par'); const latIn = par.querySelector('input'); let lat = 45; let star1 = -1;
    /** Parallasse: valori dei cursori, frase sulla forma dell'ellisse e calcolo della distanza. */
    function parInfo() {
      const mine = tab === 'come' && how === 'par'; par.hidden = !mine; slide.classList.toggle('sk-wide', mine); const months = slide.querySelector('output'); months.textContent = mine ? (Math.round(v * 0.12) === 1 ? '1 mese' : `${Math.round(v * 0.12)} mesi`) : ''; months.hidden = !mine; if (!mine) return;
      latIn.value = lat; const d = `${lat.toLocaleString('it-IT')}°`; par.querySelector('output').textContent = d; const q = PAR_STARS[star1];
      par.querySelector('.sk-par-say').innerHTML = q ? `<b>${q[0]}</b> ${q[4]}` : lat === 0 ? 'A <b>0°</b> la stella è sul piano dell\'orbita terrestre: va avanti e indietro lungo un <b>segmento</b>.' : lat === 90 ? 'A <b>90°</b> la stella è perpendicolare al piano dell\'orbita terrestre: disegna un <b>cerchio</b>.' : `A <b>${d}</b> l'ellisse è alta circa il <b>${Math.round(Math.sin(lat * Math.PI / 180) * 100)}%</b> della sua larghezza.`;
      par.querySelector('.sk-par-sum').innerHTML = q ? `${q[0]}: 1 / ${q[2]} = <b>${q[3]} pc</b>` : 'Scegli una stella per vedere il calcolo.';
      for (const b of par.querySelectorAll('[data-par]')) b.setAttribute('aria-pressed', String(Number(b.dataset.par) === star1));
    }
    /** Fascia di distanze "come l'oggetto": il suo errore, almeno il 10% e al massimo il 25%. */
    const slab = (o) => { const e = Math.max(0.1, Math.min(0.25, o.lo && o.hi ? (o.hi - o.lo) / 2 / o.ly : 0)); return [o.ly * (1 - e), o.ly * (1 + e)]; };
    function draw() {
      const W = cv.clientWidth; if (!W) return; drawnW = W;
      const r = paint(cv, W); if (tab === 'quanto') hit = r; else if (tab === '3d') spots = r;
      if (tab === 'quanto') { cv.setAttribute('aria-label', `Oggetti in ordine di distanza dalla Terra: ${list.map((o) => `${o.name}, ${farRange(o)}`).join('; ')}`); }
      else if (tab === 'come') { cv.setAttribute('aria-label', `${RULERS[how][0]}: ${RULERS[how][5]}`); }
      else if (mw) { cv.setAttribute('aria-label', `La Via Lattea vista da fuori, con il Sole e ${cur().name}, a ${farText(cur().ly)}`); }
      else { cv.setAttribute('aria-label', `${S.length} stelle della foto disposte in profondità, dalla Terra a ${farText(depth)}`); }
      cv.style.cursor = tab === '3d' ? 'grab' : tab === 'quanto' ? 'pointer' : 'default'; cv.style.touchAction = 'pan-y'; shareInfo();
    }
    /** Il disegno di adesso su una tela qualsiasi. copy: per l'esportazione, senza dissolvenze e con la distanza accanto al nome. */
    function paint(c, W, copy = false) {
      if (tab === 'quanto') return farArt[farLook](c, W, { list, on });
      if (tab === 'come') return farArt.method(c, W, how, v, lat);
      if (mw) return galaxyMap.draw(c, W, { yaw: gy, pitch: gp, view: gv * (copy && c.tall ? Math.max(1, 0.66 * W / c.tall) : 1), objs: gals, on: cur(), photo, names: arms, old: copy ? null : old, mix: copy ? 1 : mix });
      return farArt.box3d(c, W, { wide, gap, S, ar, depth, step, yaw, pitch, objs, near, pick, photo, fade: fade / 100, marked: near ? slab(near) : null, say: copy });
    }
    /** Ridisegna la vista di adesso su una tela nuova: larghezza e altezza del disegno, ingrandimento, carattere. */
    function take(W, tall, res, font) {
      return onCopy(box, { res, tall, font }, (c) => paint(c, W, true));
    }
    const shotKey = () => JSON.stringify(tab === 'quanto' ? [tab, on, farLook] : tab === 'come' ? [tab, how, Math.round(v), lat] : mw ? ['mw', cur().name, gy.toFixed(2), gp.toFixed(2), Math.log(gv).toFixed(2), arms] : [tab, yaw.toFixed(2), pitch.toFixed(2), near ? near.name : '', pick, Math.round(fade)]);
    /** La vista di adesso, da portare fuori dall'app: testi per il PDF e per i social, e take. */
    function shot() {
      const read = printable(box.querySelector('.sk-key p').textContent); const base = { key: shotKey(), kind: tab === '3d' && mw ? 'mw' : tab, topic: 'Distanze', list: [], text: [], read, take }; const say = (t) => [`${t[0]}.`, ...t.slice(1)].filter(Boolean).map(printable).filter(Boolean);
      if (tab === 'quanto') { const o = list[on]; const plainRows = farLook === 'rows'; return { ...base, kind: plainRows ? 'elenco' : tab, title: plainRows ? 'Le distanze, un oggetto alla volta' : 'La scala delle distanze', line: `${full1(o)}: ${farRange(o)}`, list: plainRows ? [] : list.map((q) => [`${full1(q)}${q.ref || sample ? ' (per confronto)' : ''}`, farRange(q)]), read: `${LOOKS[farLook][1]} Ogni tacca vale 10 volte la precedente. In giallo c'è ${o.name}. Le barre mostrano fin dove arriva ogni metodo di misura${RULERS[o.key] ? '; quella accesa è il metodo usato per l\'oggetto in giallo' : ''}. I medaglioni sono disegni del tipo di oggetto, non ritagli della foto.` }; }
      if (tab === 'come') { const m = RULERS[how]; return { ...base, title: `Come si misura: ${m[0].toLowerCase()}`, line: m[4].split(/(?<=\.)\s/)[0], text: [m[4], `Fin dove arriva: ${m[6]}`] }; }
      if (mw) { const o = cur(); return { ...base, title: `Dove si trova ${full1(o)}`, line: `A circa ${farText(o.ly)} da noi`, text: milkyInfo().slice(1).filter(Boolean).map(printable).filter(Boolean) }; }
      const o = near || (objs.length === 1 ? objs[0] : null); return { ...base, title: o ? `${full1(o)}, tra le stelle della foto` : 'Le stelle della foto, in profondità', line: o ? `Distanza: ${farRange(o)}` : `${S.length} stelle, ognuna alla sua distanza misurata`, text: say(starInfo()) };
    }
    /** Le viste iniziali più utili per il PDF, senza passare dall'utente. */
    function views(make) {
      const out = []; const put = () => { mark(); out.push(make(shot())); };
      if (!sample) { tab = 'quanto'; const was = farLook; for (const m of list.length > 2 ? Object.keys(LOOKS) : ['boxes']) { farLook = m; put(); } farLook = was; }
      if (hasBox) { tab = '3d'; mw = false; pick = -1; near = null; [yaw, pitch] = [ty, tp] = VIEWS.s; put(); }
      if (gals.length) { tab = '3d'; mw = true; near = gals[0]; mix = 1; aim(); if (!near.ext && gv < 1.1e5) { gv = 1.1e5; [gy, gp] = galaxyMap.VIEWS.o; } put(); }
      if (!sample && RULERS[list[on].key]) { mw = false; near = null; tab = 'come'; setHow(list[on].key); put(); }
      return out;
    }
    const out0 = sharing(box, share, shotKey, shot); const shareInfo = out0.info;
    const still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** Porta la mappa agli angoli e alla larghezza indicati, in ms millesimi di secondo. */
    function fly(to, ms, then) {
      win.cancelAnimationFrame(raf); const a = [gy, gp, Math.log(gv), mix]; const b = [to.yaw ?? gy, to.pitch ?? gp, Math.log(to.view ?? gv), 1]; const t0 = win.performance.now(); if (still()) ms = 1;
      const go = (t) => {
        if (!cv.isConnected || tab !== '3d' || !mw) return; const u = Math.max(0, Math.min(1, (t - t0) / ms)); const e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2;
        [gy, gp, gv, mix] = [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * e); gv = Math.exp(gv); input.value = galaxyMap.toCursor(cur(), gv); draw(); if (u < 1) raf = win.requestAnimationFrame(go); else if (then) then();
      };
      raf = win.requestAnimationFrame(go);
    }
    /** La vista più chiara per l'oggetto scelto. */
    function aim() { gview = galaxyMap.bestView(cur()); [gy, gp] = galaxyMap.VIEWS[gview]; gv = galaxyMap.start(cur()); }
    /** Passa alla mappa della Via Lattea: il disegno di prima svanisce mentre la Galassia si inclina. */
    function galaxyView() {
      clearSpot(); pick = -1; old = null; if (cv.width && drawnW) { old = doc.createElement('canvas'); old.width = cv.width; old.height = cv.height; old.getContext('2d').drawImage(cv, 0, 0); }
      mw = true; aim(); const [yaw1, pitch1] = [gy, gp]; mix = still() || !old ? 1 : 0; if (mix < 1) { gy += 0.5; gp = Math.min(1.5, gp + 0.6); } mark(); if (mix < 1) fly({ yaw: yaw1, pitch: pitch1 }, 1300);
    }
    /** Dal Sole all'oggetto: prima la nostra zona, poi tutta la Galassia, poi eventualmente oltre. */
    function trip() {
      const o = cur(); mix = 1; gview = ''; subs(); [gy, gp, gv] = [Math.PI / 2, 1.2, galaxyMap.MIN * 1.05]; draw(); const best = galaxyMap.bestView(o); const v = galaxyMap.VIEWS[best]; const end = () => { gview = best; subs(); };
      if (o.ext) fly({ view: 1.4e5, pitch: 0.6, yaw: v[0] - 0.4 }, 2800, () => fly({ view: galaxyMap.start(o), yaw: v[0], pitch: v[1] }, 4200, end));
      else fly({ view: Math.max(1.3e5, galaxyMap.start(o)), yaw: v[0], pitch: v[1] }, 4200, end);
    }
    /** Sceglie un oggetto della mappa e lo accende nella foto. */
    function pickGalaxy(o) { const was = cur(); clearSpot(); near = o; pick = -1; if (o !== was) { aim(); mix = 1; win.cancelAnimationFrame(raf); } mark(); if (!page && onSpot && o.i >= 0) spotNow(o.i); }
    function turn() { // rotazione morbida verso la vista scelta, per la strada più corta
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      win.cancelAnimationFrame(raf); const jump = still();
      const go = () => { if (!cv.isConnected || tab !== '3d' || mw) return; if (jump) { yaw = ty; pitch = tp; } yaw += (ty - yaw) * 0.13; pitch += (tp - pitch) * 0.13; const end = Math.abs(ty - yaw) + Math.abs(tp - pitch) < 0.003; if (end) { yaw = ty; pitch = tp; } draw(); if (!end) raf = win.requestAnimationFrame(go); };
      go();
    }
    const btn = (attr, val, t, p) => `<button type="button" class="sk-btn" data-${attr}="${val}" aria-pressed="${p}">${esc(t)}</button>`;
    function subs() {
      box.querySelector('.sk-subs').innerHTML = tab === 'quanto' ? `<span class="sk-absent sk-looks">${Object.entries(LOOKS).map(([m, q]) => btn('look', m, q[0], m === farLook)).join('')}</span>${list.map((o, i) => (o.ref ? '' : btn('obj', i, o.name, i === on))).join('')}${refs.length ? `<span class="sk-mut sk-ref">Per confronto</span>${list.map((o, i) => (o.ref ? btn('obj', i, o.name, i === on) : '')).join('')}` : ''}${missing}` : tab === 'come' ? Object.entries(RULERS).map(([m, r], i) => btn('how', m, `${i + 1}. ${r[0]}`, m === how)).join('')
        : mw ? `<button type="button" class="sk-btn sk-go" data-trip="1">▶ Parti dal Sole</button>${Object.entries(galaxyMap.VIEWS).map(([m, w]) => btn('gview', m, w[2], m === gview)).join('')}${btn('arms', 1, 'Nomi dei bracci', arms)}${cur().ext ? btn('home', 1, 'Solo la Via Lattea', false) : ''}${galaxyPick()}${hasBox ? btn('turn', 'f', 'Torna alla foto in 3D', false) : ''}${missing}`
        : Object.entries(VIEWS).map(([m, w]) => btn('turn', m, w[2], Math.abs(ty - w[0]) + Math.abs(tp - w[1]) < 0.01)).join('') + (objs.length <= MAX_NEAR ? objs.map((o, i) => btn('near', i, `Alla distanza ${o.common && /^(hii|supernova|planetaria|oscura|riflessione)$/.test(o.kind) ? `di ${o.name} (${o.common})` : withArt(o, 'di')}`, o === near)).join('')
          : `<select class="sk-btn sk-pick" data-near-menu aria-label="Alla distanza di un oggetto" aria-pressed="${!!near}"><option value="">Alla distanza di…</option>${objs.map((o, i) => `<option value="${i}"${o === near ? ' selected' : ''}>${esc(o.common ? `${o.name} (${o.common})` : o.name)}, ${farRange(o)}</option>`).join('')}</select>`) + (gals.length ? btn('milky', 1, gals[0].ext ? 'Oltre la Via Lattea' : 'Nella Via Lattea', false) : '') + absent;
    }
    /** Mappa della Via Lattea: quale oggetto mostrare. Con un oggetto solo non c'è niente da scegliere. */
    function galaxyPick() {
      if (gals.length < 2) return '';
      const full = (o) => (o.common ? `${o.name} (${o.common})` : o.name);
      return gals.length <= MAX_NEAR ? gals.map((o, i) => btn('gal', i, `Mostra ${full(o)}`, o === cur())).join('')
        : `<select class="sk-btn sk-pick" data-gal-menu aria-label="Oggetto da mostrare">${gals.map((o, i) => `<option value="${i}"${o === cur() ? ' selected' : ''}>Mostra ${esc(full(o))}</option>`).join('')}</select>`;
    }
    /** Dove sta l'oggetto, in parole. */
    function milkyInfo() {
      const o = cur(); const p = o.gal || o.ext; const z = p[2]; const r2 = (v) => Number(Math.abs(v).toPrecision(2)).toLocaleString('it-IT'); const name = withArt(o);
      if (o.ext) {
        const tilt = Math.round(Math.asin(Math.max(-1, Math.min(1, z / Math.hypot(...p)))) / Math.PI * 180); const m31 = o.ly / 2.5e6;
        return ['Hai guardato fuori dalla Via Lattea', `${capital(name)} è a circa ${farText(o.ly)}${m31 >= 1.8 ? `: circa ${r2(m31)} volte la distanza di Andromeda, la grande galassia più vicina` : ''}. In fila, da qui a lì, ci starebbero circa ${r2(o.ly / 1e5)} galassie larghe come la nostra.${o.rough ? ' La distanza è una stima incerta.' : ''}`,
          'Le stelle singole che vedi nella foto sono quasi tutte nella Via Lattea, nel tratto iniziale della linea gialla.',
          Math.abs(tilt) >= 20 ? `Hai puntato a circa ${Math.abs(tilt)} gradi ${tilt > 0 ? 'sopra' : 'sotto'} il disco della Galassia: da quella parte abbiamo davanti poche stelle e poca polvere.` : 'La linea passa vicino al disco della Galassia: da quella parte abbiamo davanti molte stelle e molta polvere, che attenua la luce.'];
      }
      const c = Math.hypot(p[0] - SUN_LY, p[1], z); const out = Math.abs(z) > 1500; const arm = out ? '' : galaxyMap.armOf(p);
      return [out ? 'Hai guardato fuori dal disco' : 'Hai guardato dentro il disco', `Il Sole sta nel disco della Via Lattea, a circa ${r2(SUN_LY)} anni luce dal centro. ${out ? `${capital(name)} no: è circa ${r2(z)} anni luce ${z > 0 ? 'sopra' : 'sotto'} il disco. La linea gialla, che è la direzione della tua foto, ne esce presto: per questo da quella parte si vedono meno stelle.`
        : o.ly < 5000 ? `Anche ${name} è nel disco, a circa ${r2(o.ly)} anni luce da noi. Sono pochissimi su una Galassia larga circa 100.000: allontanati con il cursore, e l'oggetto e il Sole quasi si toccano.` : `Anche ${name} è nel disco, a circa ${r2(o.ly)} anni luce da noi. La linea gialla, che è la direzione della tua foto, attraversa stelle, gas e polvere.`}`,
      arm ? `Secondo le mappe dei bracci, è nel braccio ${arm}.` : '', `Distanza dal centro della Via Lattea: circa ${r2(c)} anni luce.`];
    }
    /** Perché le stelle dell'ammasso globulare sono raccolte. */
    function gathered() {
      const m = S.filter((s) => s[6]); if (!m.length) return ''; const v = m.map((s) => s[6]); const c = m[0][7]; const f = (d) => farText(Number(d.toPrecision(2)));
      return m.length === 1 ? `Un'altra stella ha una distanza compatibile con ${c}: probabilmente ne fa parte, e l'abbiamo messa nell'ammasso.` : `Altre ${m.length} stelle probabilmente fanno parte di ${c}. Le loro misure vanno da ${f(Math.min(...v)).replace(' anni luce', '')} a ${f(Math.max(...v))}, ma non è la forma dell'ammasso: è l'errore della parallasse, che a questa distanza è molto più grande dell'ammasso stesso. Per questo le abbiamo raccolte.`;
    }
    function starInfo() {
      if (mw) return milkyInfo();
      if (pick >= 0) {
        const s = S[pick]; if (s[6]) return [`${s[5] ? s[5] : 'Stella'}: probabilmente di ${s[7]}`, `La sua parallasse dà circa ${farText(Number(s[6].toPrecision(2)))}, ma così lontano la misura può sbagliare facilmente del 10%, cioè di ${farText(Number((s[6] * 0.1).toPrecision(1)))}. Il valore è compatibile con ${s[7]}, quindi l'abbiamo messa nell'ammasso.`];
        const o = near || objs[0]; const [a, b] = o ? slab(o) : [];
        return [`${s[5] ? s[5] : 'Stella'}: circa ${farText(Number(s[2].toPrecision(2)))}`, !o ? '' : s[2] < a ? `È davanti ${withArt(o, 'a')}, più vicina a noi.` : s[2] > b ? `È dietro ${withArt(o)}, più lontana.` : `È più o meno alla stessa distanza ${withArt(o, 'di')}. Per sapere se ne fa parte non basta: servirebbe anche il suo movimento.`];
      }
      if (near) {
        const [a, b] = slab(near); const inn = S.filter((s) => s[2] >= a && s[2] <= b); const front = S0.filter((s) => s[2] < a).length; const behind = S0.length - front - inn.length; const hot = inn.filter((s) => s[3] < 0.1 && s[4] < 2.5).length;
        return [`${inn.length ? n(inn.length, 'Una stella', '# stelle') : 'Nessuna stella misurata'} alla distanza di ${near.name}`, `Su ${S0.length} stelle misurate, ${front} sono davanti e ${behind} dietro. ${hot >= 5 && hot > inn.length / 2 && ['hii', 'riflessione', 'oscura', 'formazione', 'ammasso-aperto'].includes(near.kind) ? `Tra quelle alla stessa distanza, ${hot} sono calde e luminose, di tipo O, B o A: stelle così vivono poco, quindi è probabile che siano nate in questa stessa zona. ` : ''}Fascia considerata: tra ${farText(a).replace(' anni luce', '')} e ${farText(b)}.`, near.how ? `Distanza di ${near.name}: ${farRange(near)}. ${near.how[0].toUpperCase() + near.how.slice(1)}.` : ''];
      }
      if (wide) {
        const o = objs[0]; const l = S.filter((s) => !s[6]).map((s) => s[2]).sort((a, b) => a - b); const half = l[Math.floor(l.length / 2)]; const before = l.filter((d) => d < o.ly * 0.6).length;
        return [`${o.name}: ${farRange(o)}`, l.length < 3 ? 'Per questa foto non ci sono abbastanza stelle con una distanza misurata: qui vedi solo dove si trova l\'oggetto.' : `${before === l.length ? `Le ${l.length} stelle misurate nella foto sono tutte molto più vicine` : `Delle ${l.length} stelle misurate nella foto, ${before} sono molto più vicine`}: metà sta entro ${farText(Number(half.toPrecision(2)))}. Nella foto sembrano alla stessa distanza ${withArt(o, 'di')}. Clicca una stella per sapere quanto è lontana.`, gathered(), `Guardando ${o.name} vedi luce antica. ${epoch(o.ly)}`];
      }
      return [`${S.length} stelle con una distanza affidabile`, `${photo ? 'Ogni pallino luminoso è una stella della foto.' : 'Vista di fronte è la foto.'} Gira la scatola: le stelle che sembravano vicine tra loro si separano in profondità. Clicca una stella per sapere quanto è lontana.`, gathered()];
    }
    function info() {
      const now = box.querySelector('.sk-now'); let h; let ps;
      if (tab === 'quanto') { const o = list[on]; h = `${o.common ? `${o.name} (${o.common})` : o.name}: ${farRange(o)}`; const m = RULERS[o.key]; ps = [`<b>La luce che vedi.</b> ${epoch(o.ly)}`, `<b>Come è stata misurata.</b> ${o.how ? `${esc(o.how[0].toUpperCase() + o.how.slice(1))}.` : 'Il catalogo non lo indica.'}${m ? ` <button type="button" class="sk-link" data-see="${o.key}">${m[0]}: come funziona</button>` : ''}`]; if (o.rough) ps.push('È una stima incerta: può sbagliare anche di molto.'); }
      else if (tab === 'come') { const m = RULERS[how]; h = m[0]; ps = [m[4], `<b>${how === 'par' ? 'Muovi i cursori' : 'Muovi il cursore'}.</b> ${m[5]}`, `<b>Fin dove arriva:</b> ${m[6]}`]; if (how === 'red' && onGo) ps.push('<button type="button" class="sk-btn" data-to="spettro" data-sel="gal">Che cosa sono le righe: guarda lo spettro di una galassia</button>'); }
      else { const t = starInfo(); h = t[0]; ps = t.slice(1).filter(Boolean).map(esc); }
      now.innerHTML = `<h3>${esc(h)}</h3>${ps.map((p) => `<p>${p}</p>`).join('')}`;
      const o = tab === 'quanto' ? list[on] : tab === '3d' ? (mw ? cur() : near) : null; const star = tab === '3d' && pick >= 0;
      out.innerHTML = star ? (onStar ? '<button type="button" class="sk-btn" data-sk="go">Mostra nella foto</button>' : '') : o && o.i >= 0 && onSpot ? `<button type="button" class="sk-btn" data-sk="spot" aria-pressed="${ids[0] === o.i}">${!page && ids[0] === o.i ? 'Togli dalla foto' : 'Mostra nella foto'}</button>` : '';
    }
    function clearSpot() { if (ids.length && !page && onSpot) { ids = []; onSpot(ids); } ids = []; }
    /** Accende l'oggetto nella foto, o lo spegne se era già acceso. */
    function spotNow(i) { ids = !page && ids[0] === i ? [] : [i]; const t = onSpot(ids); info(); if (t) out.insertAdjacentHTML('beforeend', `<span class="sk-mut">${esc(t)}</span>`); }
    /** Un clic su un oggetto del grafico lo accende subito nella foto; gli esempi non ci sono, e la spengono. */
    function choose(j) { const o = list[j]; const mine = !page && onSpot && o.i >= 0; if (!mine) clearSpot(); on = j; mark(); if (mine) spotNow(o.i); }
    function mark() {
      if (tab === '3d' && !hasBox && !mw) { mw = true; mix = 1; }
      if (mw && !gv) aim();
      for (const b of box.querySelectorAll('[data-far]')) b.setAttribute('aria-pressed', String(b.dataset.far === tab));
      box.querySelector('.sk-lead').textContent = tab === 'quanto' ? (sample ? 'In una foto tutto sembra attaccato allo stesso cielo, ma ogni oggetto sta a una distanza diversa. ' + (unknown.length ? 'Per gli oggetti di questa foto a.l. arcana lucis non ha una distanza nei cataloghi: questi sono esempi.' : 'Questi sono esempi: con una foto analizzata ci saranno i tuoi oggetti.') : `Nella foto tutto sembra attaccato allo stesso cielo, ma ogni oggetto sta a una distanza diversa.${beyond ? ` Le stelle che vedi sono quasi tutte della Via Lattea, molto più vicine di ${list[0].name}.` : ''}${ctx.space && !has3d && !beyond ? ` La vista in 3D non è disponibile: ${why}` : ''}`)
        : tab === 'come' ? 'Nessun metodo funziona a tutte le distanze. Si parte da quello diretto, e ognuno serve a tarare il successivo, come i pioli di una scala.' : mw ? (cur().ext ? 'La linea gialla parte dal Sole, da dove hai scattato la foto, esce dalla Via Lattea e attraversa lo spazio tra le galassie.' : 'La Via Lattea vista da fuori. La linea gialla parte dal Sole, da dove hai scattato la foto, e va dove hai puntato il telescopio.') : photo ? 'La tua foto e le sue stelle, ognuna alla sua distanza misurata. Premi "Di lato" o trascina il disegno: la foto si gira e le stelle si staccano.' : 'Le stelle della tua foto, ognuna alla sua distanza misurata. Trascina il disegno per girarlo.';
      slide.hidden = tab === 'quanto' || (tab === '3d' && !photo && !mw); slide.querySelector('span').textContent = tab === '3d' ? (mw ? 'Allontanati' : 'Trasparenza della foto') : RULERS[how][7]; input.value = tab === '3d' ? (mw ? galaxyMap.toCursor(cur(), gv) : fade) : v;
      box.querySelector('.sk-key p').textContent = tab === 'quanto' ? `${LOOKS[farLook][1]} Un anno luce è la strada che la luce fa in un anno, circa 9.500 miliardi di km. Le barre colorate mostrano fin dove arriva ogni metodo; quella accesa è il metodo usato per l'oggetto scelto. I medaglioni sono disegni del tipo di oggetto, non ritagli della foto.`
        : tab === 'come' ? `I disegni non sono in scala, e gli spostamenti sono molto esagerati.${how === 'par' ? ' A sud del piano dell\'orbita terrestre l\'ellisse è la stessa: cambia solo il verso in cui la stella la percorre.' : ''}` : mw ? `Posizioni e distanze sono in scala. ${photo ? 'Il ritaglio della tua foto' : 'Il medaglione'} e, da lontano, la Via Lattea sono molto ingranditi. I bracci seguono le misure dove ci sono, e altrove sono prolungati: il disegno è uno schema, perché nessuno ha mai visto la nostra Galassia da fuori. Trascina per girare; per allontanarti usa il cursore o la rotella.` : `La cornice gialla è la foto, dal lato della Terra; i numeri sono anni luce. La profondità è in scala, la larghezza no: in realtà questo pezzo di cielo è lungo e stretto come uno spillo. Le macchie di colore${objs.some((o) => o.kind === 'ammasso-globulare') ? ' e la sfera dell\'ammasso, che in profondità è molto ingrandita,' : ''} sono schemi: la forma in 3D delle nebulose non si conosce. Scegliendo un oggetto si accende il suo contorno sulla foto, e di lato lo ritrovi alla sua distanza${objs.some((o) => !(o.shape && o.shape.length)) ? '; il cerchio tratteggiato indica solo la posizione del catalogo' : ''}.${S0.length > S.length ? ` Più lontane del fondo: ${S0.length - S.length} ${S0.length - S.length === 1 ? 'stella' : 'stelle'}.` : ''}${ctx.space && ctx.space.vague ? ` ${n(ctx.space.vague, 'Una stella molto brillante manca', '# stelle molto brillanti mancano')}, perché la distanza non è abbastanza precisa.` : ''}`;
      const key = tab === 'come' ? how : tab === 'quanto' ? list[on].key : ''; for (const el of box.querySelectorAll('.sk-text [data-k]')) el.classList.toggle('now', el.dataset.k === key);
      subs(); info(); parInfo(); draw();
    }
    function scrollTo(el, gap) {
      const behavior = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (win.getComputedStyle(box).overflowY === 'auto') box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap, behavior });
      else el.scrollIntoView({ block: gap ? 'center' : 'start', behavior });
    }
    function deep(o) { const d = box.querySelector('.sk-deep'); const b = box.querySelector('[data-sk="more"]'); d.hidden = !o; b.textContent = o ? 'Mostra meno' : 'Approfondisci'; b.setAttribute('aria-expanded', String(o)); }
    const refocus = (sel) => { const e = box.querySelector(sel); if (e) e.focus({ preventScroll: true }); };
    const setHow = (m) => { how = m; v = RULERS[m][8]; };
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.to) onGo(d.to, d.sel);
      else if (d.sk === 'back') onBack();
      else if (out0.click(b)) { /* pulsanti per il PDF e l'immagine */ }
      else if (d.far) { clearSpot(); tab = d.far; mark(); }
      else if (d.see) { clearSpot(); tab = 'come'; setHow(d.see); mark(); refocus('[data-far="come"]'); }
      else if (d.look) { farLook = d.look; mark(); refocus(`[data-look="${farLook}"]`); }
      else if (d.obj) { choose(Number(d.obj)); refocus(`[data-obj="${on}"]`); }
      else if (d.par) { star1 = Number(d.par); lat = PAR_STARS[star1][1]; parInfo(); draw(); }
      else if (d.how) { setHow(d.how); mark(); refocus(`[data-how="${how}"]`); }
      else if (d.milky) { if (!mw) galaxyView(); refocus('[data-milky]'); }
      else if (d.gal) { pickGalaxy(gals[d.gal]); refocus(`[data-gal="${d.gal}"]`); }
      else if (d.trip) { trip(); refocus('[data-trip]'); }
      else if (d.gview) { gview = d.gview; subs(); const w = galaxyMap.VIEWS[gview]; fly({ yaw: w[0], pitch: w[1] }, 900); refocus(`[data-gview="${gview}"]`); }
      else if (d.arms) { arms = !arms; subs(); draw(); refocus('[data-arms]'); }
      else if (d.home) { gview = 'o'; subs(); const w = galaxyMap.VIEWS.o; fly({ yaw: w[0], pitch: w[1], view: 1.4e5 }, 1800); refocus('[data-home]'); }
      else if (d.turn) { if (mw) { mw = false; near = null; pick = -1; [ty, tp] = VIEWS[d.turn]; mark(); } [ty, tp] = VIEWS[d.turn]; subs(); turn(); refocus(`[data-turn="${d.turn}"]`); }
      else if (d.near) { clearSpot(); const o = objs[d.near]; near = near === o ? null : o; pick = -1; mark(); refocus(`[data-near="${d.near}"]`); }
      else if (d.sk === 'go') { const s = S[pick]; onStar({ x: s[0] * ctx.space.w, y: s[1] * ctx.space.h }); }
      else if (d.sk === 'spot') { spotNow((tab === '3d' ? near : list[on]).i); refocus('[data-sk="spot"]'); }
      else if (d.sk === 'top') scrollTo(box.querySelector('h2'), from ? 44 : 4);
      else if (d.sk === 'more') { const o = box.querySelector('.sk-deep').hidden; deep(o); if (o) scrollTo(box.querySelector('.sk-text .now') || b, 60); }
    };
    input.addEventListener('input', () => { if (tab === '3d' && mw) { win.cancelAnimationFrame(raf); mix = 1; gv = galaxyMap.fromCursor(cur(), Number(input.value)); } else if (tab === '3d') fade = Number(input.value); else { v = Number(input.value); parInfo(); } draw(); });
    latIn.addEventListener('input', () => { lat = Number(latIn.value); star1 = -1; parInfo(); draw(); });
    box.onchange = (e) => { const g = e.target.closest('[data-gal-menu]'); if (g) { pickGalaxy(gals[g.value]); refocus('[data-gal-menu]'); return; } const m = e.target.closest('[data-near-menu]'); if (!m) return; clearSpot(); near = m.value === '' ? null : objs[m.value]; pick = -1; mark(); refocus('[data-near-menu]'); };
    // Trascinare gira la scatola; un clic fermo sceglie la stella o l'oggetto più vicino.
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, a: mw ? gy : yaw, b: mw ? gp : pitch, m: 0 }; if (tab === '3d') cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return; const [a, b] = [e.clientX - drag.x, e.clientY - drag.y]; drag.m = Math.max(drag.m, Math.hypot(a, b)); if (tab !== '3d' || drag.m < 4) return;
      if (mw) { win.cancelAnimationFrame(raf); mix = 1; gy = drag.a + a * 0.008; gp = Math.max(0, Math.min(Math.PI / 2, drag.b + b * 0.006)); if (gview) { gview = ''; subs(); } draw(); cv.style.cursor = 'grabbing'; return; }
      win.cancelAnimationFrame(raf); yaw = ty = drag.a + a * 0.008; pitch = tp = Math.max(-1.5, Math.min(1.5, drag.b + b * 0.006)); draw(); cv.style.cursor = 'grabbing';
    });
    cv.addEventListener('pointercancel', () => { drag = null; });
    cv.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; if (!d) return; if (d.m >= 4) { if (tab === '3d') { cv.style.cursor = 'grab'; subs(); } return; }
      const q = cv.getBoundingClientRect(); const [X, Y] = [e.clientX - q.left, e.clientY - q.top]; let best = -1; let m = tab === '3d' ? 20 : hit ? hit.r + 6 : 0;
      if (tab === '3d' && mw) { const h = spots.map((p) => [Math.hypot(p[0] - X, p[1] - Y), p[2]]).filter((p) => p[0] < 26).sort((p, r) => p[0] - r[0])[0]; if (h) pickGalaxy(h[1]); }
      else if (tab === '3d') { const s = near && slab(near); for (const p of spots) { const w = Math.hypot(p[0] - X, p[1] - Y); if (w < m && (!s || (S[p.i][2] >= s[0] && S[p.i][2] <= s[1]))) { m = w; best = p.i; } } pick = best; info(); draw(); }
      else if (tab === 'quanto') { for (const p of hit.pos) { const w = Math.hypot(p[0] - X, p[1] - Y); if (w < m) { m = w; best = p[2]; } } if (best >= 0) choose(best); }
    });
    // Rotella: avvicina e allontana la mappa; arrivati in fondo, la pagina torna a scorrere.
    cv.addEventListener('wheel', (e) => {
      if (tab !== '3d' || !mw || !e.deltaY) return; const top = 1.25 * galaxyMap.reach(cur()); const w = Math.max(galaxyMap.MIN, Math.min(top, gv * Math.exp(e.deltaY * 0.0012))); if (Math.abs(w / gv - 1) < 1e-6) return;
      e.preventDefault(); win.cancelAnimationFrame(raf); mix = 1; gv = w; input.value = galaxyMap.toCursor(cur(), gv); draw();
    }, { passive: false });
    if (restore) { [tab, on, how, v, fade, mw = false, lat = 45, star1 = -1] = restore.cur; deep(restore.deep); }
    mark();
    const watch = new win.ResizeObserver(() => { if (!cv.isConnected) { watch.disconnect(); return; } if (cv.clientWidth !== drawnW) draw(); });
    watch.observe(box);
    const focus = (el) => { if (el) { if (el.tagName === 'H2') el.tabIndex = -1; el.focus({ preventScroll: true }); } };
    return { pick: () => {}, state: () => ({ cur: [tab, on, how, v, fade, mw, lat, star1], deep: !box.querySelector('.sk-deep').hidden }), focusTitle: () => focus(box.querySelector('h2')), focusLink: (to) => focus([...box.querySelectorAll(`[data-to="${to}"]`)].filter((e) => e.offsetParent).pop()), again: () => { if (onSpot && ids.length && !page) onSpot(ids); shareInfo(); }, views, title: 'Distanze', titleId: `${k}t` };
  }

  const HINTS = {
    stelle: 'Ogni punto è una stella: a sinistra le più calde, in alto le più luminose. Clicca una lettera, una zona o una stella per sapere che cos\'è.',
    galassie: 'Le forme delle galassie, dalle ellittiche alle spirali. Clicca un disegno o il nome di un gruppo per saperne di più.',
    nebulose: 'I cinque tipi, divisi in base a come li vediamo. Clicca un disegno per scoprire da dove viene la luce, i colori e i filtri adatti.',
    ammassi: 'Clicca un tipo: sotto si accende il punto della Via Lattea in cui si trova.'
  };
  const CARDS = { stelle: starCard, galassie: galaxyCard, nebulose: nebulaCard, ammassi: clusterCard };
  const LIST = [['stelle', 'Tipi di stelle'], ['galassie', 'Tipi di galassie'], ['nebulose', 'Tipi di nebulose'], ['ammassi', 'Tipi di ammassi'], ['spettro', 'Spettroscopia'], ['distanze', 'Distanze']];

  const NAMES = { stelle: 'Stelle', galassie: 'Galassie', nebulose: 'Nebulose', ammassi: 'Ammassi', spettro: 'Spettroscopia', distanze: 'Distanze' };

  /**
   * Rimandi tra gli argomenti: segue i collegamenti dei testi e sa tornare indietro.
   * Regole decise con l'utente: in ogni testo un solo collegamento per argomento, mai verso
   * quello che si legge; "Torna a …" riporta al punto lasciato. Se un collegamento porta a un
   * argomento da cui si è già passati, si torna lì invece di allungare il giro.
   * @param {Function} show disegna una scheda con le opzioni date e restituisce render(...)
   * @param {Function} scroller elemento che scorre
   * @returns {Function} start(opzioni): apre una scheda e dimentica il percorso precedente
   */
  function createTrail(show, scroller) {
    let past = []; let now = null; let card = null;
    function put(o, at = null) {
      now = o;
      card = show({ ...o, restore: at, from: past.length ? NAMES[past[past.length - 1].o.id] : '', onGo: go, onBack: () => back(past.length - 1), onTab });
      scroller().scrollTop = at ? at.top : 0;
      if (at) card.focusLink(at.link);
    }
    /** Cambia scheda dentro lo stesso argomento (Stelle: Tipi e Vita): il percorso non si allunga. */
    function onTab(tab) { put({ ...now, tab, select: null }); card.focusTitle(); }
    function back(i) { const p = past[i]; past = past.slice(0, i); put(p.o, p.at); }
    function go(id, select) {
      const i = past.findIndex((p) => p.o.id === id);
      if (i >= 0) { back(i); return; }
      past.push({ o: now, at: { ...card.state(), top: scroller().scrollTop, link: id } });
      put({ ...now, id, tab: '', select: select || null });
      card.focusTitle();
    }
    return (o) => { past = []; put(o); };
  }

  /**
   * Disegna una scheda dentro `box`: diagramma, una riga su ciò che si tocca, che cosa c'è
   * nella foto. Il resto è chiuso dietro "Approfondisci".
   * @param {Object} o { id, ctx, select, onStar(stella), page, onSpot }
   *   onGo(id, voce), onBack(), from, restore: collegamenti ad altri argomenti, vedi createTrail.
   *   onSpot(indici): evidenzia quegli oggetti nella foto ([] per togliere l'evidenza) e
   *   restituisce un avviso, o ''. Accanto alla foto agisce a ogni clic; nella pagina
   *   "Approfondimenti", dove la foto non si vede, con il pulsante "Mostra nella foto".
   */
  function render(box, { id, ctx = {}, select = null, onStar = null, onSpot = null, page = false, onGo = null, onBack = null, onTab = null, tab = '', from = '', restore = null, share = null }) {
    installCss(box.ownerDocument);
    const back = from ? `<button type="button" class="sk-btn sk-back" data-sk="back">← Torna a${from === 'Ammassi' ? 'd' : ''} ${from}</button>` : '';
    if (id === 'stelle' && tab === 'vita') {
      box.classList.add('sk'); box.classList.toggle('sk-page', page);
      return renderLife(box, { ctx, onSpot, page, onGo, onBack, onTab, from, restore, back, share });
    }
    if (id === 'spettro') {
      box.classList.add('sk'); box.classList.toggle('sk-page', page);
      return renderLight(box, { ctx, select, onSpot, page, onGo, onBack, from, restore, back, share });
    }
    if (id === 'distanze') {
      box.classList.add('sk'); box.classList.toggle('sk-page', page);
      return renderFar(box, { ctx, select, onStar, onSpot, page, onGo, onBack, from, restore, back, share });
    }
    const card = CARDS[id](ctx); const k = `skd${++uid}`;
    box.classList.add('sk'); box.classList.toggle('sk-page', page);
    const has = card.counts || card.chips;
    box.innerHTML = `${back}${id === 'stelle' && onTab ? starTabs('') : ''}<h2 id="${k}t">${card.title}</h2><p class="sk-hint">${HINTS[id]} Clicca di nuovo per tornare a vederli tutti.${card.chips ? ' I pulsanti in basso sono gli oggetti della tua foto.' : ''}</p>${card.svg}<div class="sk-line" aria-live="polite" aria-atomic="true"></div>${card.info ? '<div class="sk-info" aria-live="polite"></div>' : ''}${shareHtml(share)}` +
      (has ? '<p class="sk-lab">Nella tua foto</p>' : '') +
      (card.counts ? `<div class="sk-cnt" role="group" aria-label="Stelle per tipo">${card.counts.map((c) => `<button type="button" data-pick="${c.t}" aria-label="${c.n} di tipo ${c.t}">${c.n} ${c.t}</button>`).join('')}</div>` : '') +
      (card.chips ? `<div class="sk-row">${card.chips.map((c, j) => `<button type="button" class="sk-btn" data-chip="${j}" aria-pressed="false">${esc(c.text)}</button>`).join('')}</div><div class="sk-row sk-spot" aria-live="polite"></div>` : '') +
      (card.facts ? `<p class="sk-mut">${esc(card.facts)}</p>` : '') +
      (card.views ? `<div class="sk-row" role="group" aria-label="Stelle da mostrare">${card.views.map(([v, t]) => `<button type="button" class="sk-btn" data-view-mode="${v}" aria-pressed="${v === 'all'}">${esc(t)}</button>`).join('')}</div>` : '') +
      `<button type="button" class="sk-btn" data-sk="more" aria-expanded="false" aria-controls="${k}d">Approfondisci</button>` +
      `<div class="sk-deep" id="${k}d" hidden>${card.deepHtml}<p class="sk-mut">Fonti: ${esc(card.sources)}</p><button type="button" class="sk-btn" data-sk="top">Torna al diagramma</button></div>`;
    if (!onGo) for (const a of box.querySelectorAll('.sk-link')) a.replaceWith(a.textContent);
    // Larghezze e colori della barra: dal codice, perché l'app vieta gli stili scritti nella pagina.
    box.querySelectorAll('.sk-cnt button').forEach((b, i) => { b.style.flex = `${card.counts[i].n} 1 0`; b.style.background = card.counts[i].color; });
    const svg = box.querySelector('svg'); const line = box.querySelector('.sk-line');
    let cur = '';
    function pick(t, toggle = true) {
      if (t && ![...svg.querySelectorAll('[data-t]')].some((el) => el.dataset.t === t)) return;
      cur = toggle && t === cur ? '' : t;
      const tx = cur ? card.text(cur) : null;
      line.innerHTML = tx ? `<b>${esc(tx[0])}</b><span>${esc(tx[1])}</span>${cur[0] === '@' && onStar ? '<button type="button" class="sk-btn" data-sk="go">Mostra nella foto</button>' : ''}` : '';
      if (card.info) box.querySelector('.sk-info').innerHTML = cur ? card.info(cur) : '';
      const named = cur[0] === '*';
      for (const el of svg.querySelectorAll('.it')) el.classList.toggle('dim', !!cur && !named && !card.match(cur, el));
      for (const el of svg.querySelectorAll('[data-w]')) el.classList.toggle('on', !cur || el.dataset.w === cur);
      for (const el of svg.querySelectorAll('[data-t]')) el.setAttribute('aria-pressed', String(el.dataset.t === cur));
      for (const el of svg.querySelectorAll('.pick')) el.setAttribute('stroke', cur && el.parentNode.dataset.t === cur ? '#ffffff' : 'none');
      const band = svg.querySelector('.band'); const b = cur && card.band(cur);
      if (band) { band.setAttribute('fill', b ? b.color : 'none'); if (b) band.setAttribute('x', b.x); }
      // Il paragrafo del testo che parla della voce scelta.
      const key = cur ? card.deepKey(cur) : '';
      for (const el of box.querySelectorAll('.sk-text [data-k]')) el.classList.toggle('now', el.dataset.k === key);
      exp.info();
    }
    const shotKey = () => JSON.stringify([id, cur, svg.getAttribute('class') || '']);
    /** Il diagramma com'è adesso, con la voce scelta e gli oggetti della foto a cui si riferisce. */
    function shot() {
      const tx = cur ? card.text(cur) : null; const text = []; const own = ctx.cluster && ctx.cluster.stars && ctx.cluster.stars.length ? ctx.cluster : null; const field = !own && ctx.field && ctx.field.stars.length;
      if (tx) text.push(dotted(tx[1] ? `${tx[0]}: ${tx[1]}` : tx[0]));
      if (card.info && cur) { const h = box.querySelector('.sk-info'); const how = [...h.querySelectorAll('.sk-how span')].map((e) => e.textContent); if (how.length) text.push(dotted(how.join(' → '))); for (const e of h.querySelectorAll('dt')) text.push(dotted(`${e.textContent}: ${e.nextElementSibling.textContent}`)); }
      const near = (card.chips || []).filter((c) => !cur || c.t === cur || (card.spots && card.spots(cur).includes(c.i)));
      if (near.length) text.push(dotted(`Nella tua foto: ${andList(near.slice(0, 6).map((c) => c.text))}`));
      if (card.facts) text.push(card.facts);
      return { key: shotKey(), kind: id, topic: id === 'stelle' ? 'Stelle' : 'Tipi', title: own && id === 'stelle' ? `Le stelle di ${own.name}` : field && id === 'stelle' ? 'Le stelle della foto' : card.title,
        line: tx ? (tx[1] ? `${tx[0]}: ${tx[1]}` : near.length ? `${tx[0]}. Nella foto: ${andList(near.slice(0, 3).map((c) => c.text.split(' · ')[0]))}` : tx[0]) : id !== 'stelle' && near.length ? `Nella foto: ${andList(near.slice(0, 3).map((c) => c.text))}` : id === 'stelle' && card.facts ? plain(card.facts).split(/(?<=\.)\s/)[0] : printable(HINTS[id]), text, list: [],
        read: id === 'stelle' ? `Ogni punto è una stella: a sinistra le più calde, in alto le più luminose. ${own || field ? 'Quelle cerchiate di giallo sono nella tua foto, quelle con il nome sono termini di paragone.' : 'Quelle con il nome sono termini di paragone.'}` : id === 'ammassi' ? (cur ? 'In basso è acceso il punto della Via Lattea in cui si trova di solito il tipo scelto.' : 'In basso, la Via Lattea vista di taglio: mostra dove si trovano di solito.') : printable(HINTS[id]),
        take: share.svg(svg) };
    }
    const exp = sharing(box, share, shotKey, shot);
    /** Oggetti della foto da evidenziare: uno (pulsante j) o tutti quelli del tipo scelto. */
    let ids = [];
    function spot(j = -1, now = true) {
      for (const b of box.querySelectorAll('[data-chip]')) b.setAttribute('aria-pressed', String(Number(b.dataset.chip) === j));
      const out = box.querySelector('.sk-spot'); if (!out || !onSpot) return;
      ids = (!cur ? [] : j >= 0 ? [card.chips[j].i] : card.spots ? card.spots(cur) : []).filter((i) => i >= 0);
      if (page) out.innerHTML = ids.length ? `<button type="button" class="sk-btn" data-sk="spot">Mostra nella foto${ids.length > 1 ? ` (${ids.length})` : ''}</button>` : '';
      else if (now) emit();
    }
    function emit() { const t = onSpot(ids); box.querySelector('.sk-spot').innerHTML = t ? `<span class="sk-mut">${esc(t)}</span>` : ''; }
    const choose = (t) => { pick(t); spot(); };
    /** Porta in vista un elemento: dentro la scheda se scorre, altrimenti nella pagina. */
    function scrollTo(el, gap) {
      const w = box.ownerDocument.defaultView; const behavior = w.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (w.getComputedStyle(box).overflowY === 'auto') box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap, behavior });
      else el.scrollIntoView({ block: gap ? 'center' : 'start', behavior });
    }
    function view(v) {
      svg.setAttribute('class', v); exp.info();
      for (const b of box.querySelectorAll('[data-view-mode]')) b.setAttribute('aria-pressed', String(b.dataset.viewMode === v));
      // Una stella famosa scelta prima, o una stella dell'ammasso, può sparire: la riga si azzera.
      if ((v === 'only' && cur[0] === '*') || (v === 'none' && cur[0] === '@')) pick('', false);
    }
    svg.addEventListener('click', (e) => { const el = e.target.closest('[data-t]'); if (el) choose(el.dataset.t); });
    svg.addEventListener('keydown', (e) => { const el = e.target.closest('[data-t]'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(el.dataset.t); } });
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || exp.click(b)) return;
      if (b.dataset.pick) pick(b.dataset.pick);
      if (b.dataset.chip) { // un secondo clic sullo stesso oggetto toglie la scelta
        const off = b.getAttribute('aria-pressed') === 'true'; const j = Number(b.dataset.chip);
        pick(off ? '' : card.chips[j].t, false); spot(off ? -1 : j);
      }
      if (b.dataset.to) { onGo(b.dataset.to, b.dataset.sel); return; }
      if (b.dataset.tab !== undefined) { if (b.dataset.tab) onTab(b.dataset.tab); return; }
      if (b.dataset.sk === 'back') { onBack(); return; }
      if (b.dataset.sk === 'spot') onSpot(ids);
      if (b.dataset.viewMode) view(b.dataset.viewMode);
      if (b.dataset.sk === 'go') onStar(card.mine[Number(cur.slice(1))]);
      if (b.dataset.sk === 'top') scrollTo(box.querySelector('h2'), from ? 44 : 4);
      if (b.dataset.sk === 'more') {
        const d = box.querySelector('.sk-deep'); d.hidden = !d.hidden; b.textContent = d.hidden ? 'Approfondisci' : 'Mostra meno'; b.setAttribute('aria-expanded', String(!d.hidden));
        // Si apre sul paragrafo di ciò che è stato scelto; il resto si legge scorrendo.
        const now = d.hidden ? null : d.querySelector('.now');
        if (now) scrollTo(now, 60); else if (!d.hidden) scrollTo(b, 8);
      }
    };
    // Aperta dal report parte dalla foto; nella pagina "Approfondimenti" si vede tutto, finché non si sceglie.
    pick(page || from ? '' : card.start, false); if (select) pick(select, false);
    if (restore) { // di ritorno da un altro argomento: come lo si era lasciato
      pick(restore.cur, false);
      if (restore.deep) { const m = box.querySelector('[data-sk="more"]'); box.querySelector('.sk-deep').hidden = false; m.textContent = 'Mostra meno'; m.setAttribute('aria-expanded', 'true'); }
    }
    spot(-1, false); ids = page ? ids : []; // accanto alla foto si evidenzia solo dopo un clic
    const focus = (el) => { if (el) { if (el.tagName === 'H2') el.tabIndex = -1; el.focus({ preventScroll: true }); } };
    return { pick, state: () => ({ cur, deep: !box.querySelector('.sk-deep').hidden }), focusTitle: () => focus(box.querySelector('h2')), focusLink: (to) => focus(box.querySelector(`.sk-link[data-to="${to}"]`)), again: () => { if (onSpot && ids.length) emit(); exp.info(); }, views: (make) => { pick('', false); return [make(shot())]; }, title: card.title, titleId: `${k}t` };
  }

  /**
   * Le viste iniziali che riguardano questa foto, preparate fuori dallo schermo: distanze, stelle, tipi degli
   * oggetti presenti e spettro. starCtx: contesto per il diagramma delle stelle. make: che cosa farne, una alla volta.
   */
  function photoViews(host, ctx, starCtx, share, make) {
    const stars = (c) => c && c.stars && c.stars.length; const out = [];
    const ids = ['distanze', stars(starCtx.cluster) || stars(starCtx.field) ? 'stelle' : '', (ctx.nebulae || []).length ? 'nebulose' : '', (ctx.galaxies || []).length ? 'galassie' : '', (ctx.clusters || []).length ? 'ammassi' : '', lightInPhoto(ctx).length ? 'spettro' : ''].filter(Boolean);
    for (const id of ids) {
      const box = host.ownerDocument.createElement('div'); box.className = 'sk-off'; box.inert = true; host.append(box);
      try { out.push(...render(box, { id, ctx: id === 'stelle' ? starCtx : ctx, share }).views(make)); } finally { box.remove(); }
    }
    return out;
  }

  /**
   * Scheda che esce dal bordo destro e copre il report (`host`), non la foto: o si legge il
   * report o si legge l'approfondimento. La linguetta la richiude; sotto, il report resta
   * nel punto in cui era.
   * @param {Object} o { onStar(stella), onSpot(indici), fontSize }: vedi render
   *   onChange(): la scheda si è aperta, chiusa o è cambiata; now() dice qual è.
   */
  function createDrawer(host, { onStar = null, onSpot = null, onChange = null, fontSize = '', share = null } = {}) {
    const doc = host.ownerDocument; installCss(doc);
    const [el, slide, inner, box] = ['drawer', 'slide', 'in', 'box'].map((c) => { const d = doc.createElement('div'); d.className = `sk-${c}`; return d; });
    const tab = doc.createElement('button'); let title = ''; let back = null; let drawn = null; let id = '';
    el.hidden = true; box.tabIndex = -1; box.setAttribute('role', 'region');
    if (fontSize) box.style.fontSize = fontSize;
    tab.type = 'button'; tab.className = 'sk-tab';
    inner.append(box); slide.append(tab, inner); el.append(slide); host.append(el); host.classList.add('sk-host');
    function set(on, shown = true) {
      el.hidden = !shown; host.classList.toggle('sk-has', shown);
      void el.offsetWidth; // la posizione di partenza, perché lo scorrimento si veda anche la prima volta
      el.classList.toggle('on', on);
      // Il report coperto non deve ricevere il fuoco dalla tastiera.
      for (const x of host.children) if (x !== el) x.inert = on;
      tab.textContent = on ? `${title} ✕` : title; tab.setAttribute('aria-expanded', String(on)); tab.setAttribute('aria-label', `${on ? 'Chiudi' : 'Apri'} la scheda: ${title}`);
      if (onChange) onChange();
    }
    /** Scheda aperta: '' se è chiusa, '3d' per la vista 3D dentro "Distanze". */
    const now = () => (!el.classList.contains('on') ? '' : id === 'distanze' && drawn && drawn.state().cur[0] === '3d' ? '3d' : id);
    if (onChange) box.addEventListener('click', () => setTimeout(onChange, 0)); // passaggi interni, come Quanto → In 3D
    function close() { if (!el.classList.contains('on')) return; set(false); if (onSpot) onSpot([]); if (back && back.isConnected) back.focus({ preventScroll: true }); back = null; }
    /** Riapre la scheda com'era. */
    function resume() { if (!drawn) return; set(true); drawn.again(); }
    tab.addEventListener('click', () => { if (el.classList.contains('on')) close(); else resume(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    const start = createTrail((o) => {
      if (onSpot) onSpot([]);
      const r = drawn = render(box, { ...o, onStar, onSpot, share });
      title = r.title; id = o.id; box.setAttribute('aria-labelledby', r.titleId);
      set(true);
      return r;
    }, () => box);
    function open(o) {
      if (!el.contains(doc.activeElement)) back = doc.activeElement;
      start(o); box.focus({ preventScroll: true });
    }
    return { open, close, resume, now, reset: () => { set(false, false); if (onSpot) onSpot([]); }, isOpen: () => el.classList.contains('on') };
  }

  /* ------------------------------------------------------------------ */
  /* Termini nel report                                                  */
  /* ------------------------------------------------------------------ */

  // [espressione, scheda, voce, solo nei report di galassie]
  const TERMS = [
    [/(?:stell[ae](?: calde?| azzurre?)? )?(?:di )?tip[oi] ([OBAFGKM])(?:\d(?:\.\d)?)?(?:[IV]+[a-z]{0,2})?(?![\p{L}\d])/gu, 'stelle', (m) => m[1], false],
    [/supergigant[ei]/gi, 'stelle', () => 'SG', false],
    [/gigant[ei] ross[ae]/gi, 'stelle', () => 'RG', false],
    [/nan[ae] bianc(?:a|he)/gi, 'stelle', () => 'WD', false],
    [/sequenza principale/gi, 'stelle', () => 'SP', false],
    [/(?:galassi[ae] )?(?:a spirale barrata|spirali barrate)/gi, 'galassie', () => 'gB', true],
    [/(?:galassi[ae] )?(?:a spirale|spirali)(?! barrat)/gi, 'galassie', () => 'gS', true],
    [/(?:galassi[ae] )?lenticolar[ei]/gi, 'galassie', () => 'gL', true],
    [/(?:galassi[ae] )?ellittic(?:a|he)/gi, 'galassie', () => 'gE', true],
    [/(?:galassi[ae] )?irregolar[ei]/gi, 'galassie', () => 'gI', true],
    [/region[ei] HII/g, 'nebulose', () => 'hii', false],
    [/nebulos[ae] planetari[ae]/gi, 'nebulose', () => 'pn', false],
    [/rest[oi] di supernova/gi, 'nebulose', () => 'snr', false],
    [/nebulos[ae] a riflessione/gi, 'nebulose', () => 'rif', false],
    [/(?:nebulos[ae]|nub[ei]) oscur[ae]/gi, 'nebulose', () => 'osc', false],
    [/ammass[oi] apert[oi]/gi, 'ammassi', () => 'ap', false],
    [/ammass[oi] globular[ei]/gi, 'ammassi', () => 'gl', false],
    [/ammass[oi] di galassie/gi, 'ammassi', () => 'ga', false],
    [/H-alfa|Hα/g, 'spettro', () => 'ha', false],
    [/\[OIII\]/g, 'spettro', () => 'o3', false],
    [/\[SII\]/g, 'spettro', () => 's2', false],
    [/ann[oi] luce/g, 'distanze', () => 'quanto', false],
    [/parallass[ei]/gi, 'distanze', () => 'par', false],
    [/Cefeidi|RR Lyrae/g, 'distanze', () => 'can', false],
    [/legge di Hubble|redshift/gi, 'distanze', () => 'red', false]
  ];

  /** Termini di un testo: [{ start, end, card, sel }], senza sovrapposizioni, nell'ordine. */
  function findTerms(text, galaxies) {
    const out = [];
    for (const [re, card, sel, gal] of TERMS) {
      if (gal && !galaxies) continue;
      for (const m of text.matchAll(re)) {
        const a = m.index; const b = a + m[0].length;
        if (!out.some((x) => a < x.end && b > x.start)) out.push({ start: a, end: b, card, sel: sel(m) });
      }
    }
    return out.sort((x, y) => x.start - y.start);
  }

  /**
   * Sottolinea i termini nei paragrafi di `block` (un oggetto del report): solo la prima
   * volta per ogni voce. Lavora sui nodi di testo: i nomi già cliccabili restano com'erano.
   */
  function markTerms(block, paragraphs, galaxies) {
    installCss(block.ownerDocument);
    const doc = block.ownerDocument; const seen = new Set();
    for (const p of paragraphs) {
      const nodes = []; const w = doc.createTreeWalker(p, 4);
      while (w.nextNode()) if (!w.currentNode.parentNode.closest('button,a')) nodes.push(w.currentNode);
      for (const node of nodes) {
        const t = node.nodeValue; const f = doc.createDocumentFragment(); let at = 0;
        for (const x of findTerms(t, galaxies)) {
          const key = x.card + x.sel;
          if (seen.has(key)) continue;
          seen.add(key);
          const b = doc.createElement('button');
          b.type = 'button'; b.className = 'sk-term'; b.dataset.card = x.card; b.dataset.sel = x.sel; b.title = 'Che cosa significa'; b.textContent = t.slice(x.start, x.end);
          f.append(t.slice(at, x.start), b); at = x.end;
        }
        if (at) { f.append(t.slice(at)); node.replaceWith(f); }
      }
    }
  }

  /** Glossario per il PDF: solo i termini usati. texts: [{ text, galaxies }] → [[termine, spiegazione]]. */
  function glossary(texts) {
    const used = new Set(); for (const x of texts) for (const t of findTerms(x.text, x.galaxies)) used.add(t.sel);
    const out = [];
    for (const c of CLASSES) if (used.has(c)) out.push([`Stelle di tipo ${c}`, CLASS_LONG[c]]);
    for (const [k, v] of Object.entries(ZONE_TEXT)) if (used.has(k)) out.push(v);
    for (const [k, v] of Object.entries(GROUPS)) if (used.has(k)) out.push([v[0], v[3]]);
    for (const [k, v] of Object.entries(NEB)) if (used.has(k)) out.push([k === 'hii' ? 'Regioni HII' : k === 'pn' ? 'Nebulose planetarie' : k === 'snr' ? 'Resti di supernova' : k === 'rif' ? 'Nebulose a riflessione' : 'Nebulose oscure', v[7]]);
    for (const [k, v] of Object.entries(CLU)) if (used.has(k)) out.push([v[3], v[4]]);
    for (const [k, v] of Object.entries(LINE_NAMES)) if (used.has(k)) out.push([v, `${LINES[k][2]}. ${LINES[k][3]}`]);
    if (used.has('quanto')) out.push(['Anno luce', 'La strada che la luce fa in un anno: circa 9.500 miliardi di chilometri. È una lunghezza, non un tempo.']);
    for (const [k, v] of Object.entries(RULERS)) if (used.has(k)) out.push([v[0], v[4]]);
    return out;
  }

  return { LIST, epoch, farText, view3d, render, photoViews, createTrail, createDrawer, markTerms, findTerms, glossary, hubbleNodes, parseSpectral, columnOf };
});
