/**
 * a.l. arcana lucis – src/guida-lucia.js
 *
 * Il motore delle guide con Lucia (lucia.js): tutto lo schermo è scuro tranne la parte di cui si parla, Lucia le vola
 * accanto e parla con un fumetto. Lo usano la guida di primo avvio (guida-avvio.js) e quella del Nerd Lab (nerd-guida.js).
 * Si va avanti con i pulsanti, le frecce, Invio o un clic sulla parte illuminata. Stili in guida-lucia.css.
 */
(function (root) {
  'use strict';

  // Misure della scena di Lucia (lucia.js): punta della mano, bordo del corpo dalla parte del fumetto, viso, ingombro sopra e sotto.
  const HAND = { x: 1434, y: 891 }; const BACK = 240; const FACE = 561; const ABOVE = 791; const BELOW = 526;
  const SCALE = 0.0725; const PAD = 10; const EDGE = 8;

  const make = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; if (parent) parent.append(e); return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /**
   * Un passo: { title, text, next: scritta del pulsante; area: selettori da illuminare (tutti insieme; senza, Lucia saluta al centro);
   *   side: 1 Lucia sta a sinistra dell'area, -1 a destra; at: 'head' la mano indica la parte alta di un'area grande;
   *   enter(): prepara la pagina; now(): ciò che cambia mentre si prova (testo, area, side, done, help);
   *   live: la parte illuminata si può usare con il mouse; done: false finché non si può andare avanti; help(): "Fallo tu";
   *   before(waiting): da fare prima di andare avanti, restituisce 'stay' per restare o 'close' per chiudere;
   *   more: [scritta, azione] un secondo pulsante; last: l'azione del pulsante principale nell'ultimo passo }
   * @param {Object} o { label, steps, closed(): dopo "Chiudi", stop(): "Interrompi" durante l'attesa }
   * @returns {{ start: Function }}
   */
  function create(o) {
    const LAST = o.steps.length - 1;
    let ui = null; let i = 0; let busy = false; let timer = null; let last = ''; let shown = ''; let back = null;
    const step = () => { const S = o.steps[i]; return S.now ? { ...S, ...S.now() } : S; };

    /** Il resto dell'app è fermo; nei passi "live" la vista aperta resta usabile. */
    function freeze(on, live = false) {
      for (const e of document.body.children) if (e !== ui.box && e.tagName !== 'SCRIPT' && e.id !== 'toast') e.inert = on && !(live && e.tagName === 'MAIN');
    }

    function build() {
      const box = make('div', 'tour'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', o.label);
      const button = (cls, text, parent, f) => { const b = make('button', cls, parent); b.type = 'button'; b.textContent = text; b.addEventListener('click', f); return b; };
      const block = make('div', 'tour-block', box); const hole = make('div', 'tour-hole', box);
      const hit = button('tour-hit', '', box, () => go(1)); hit.tabIndex = -1; hit.setAttribute('aria-hidden', 'true');
      const lucia = make('div', 'tour-lucia', box); const scene = root.ALLucia.create(); lucia.append(scene);
      const say = make('div', 'tour-say', box); say.tabIndex = -1; say.setAttribute('aria-live', 'polite');
      const title = make('h2', '', say); const text = make('p', '', say); const foot = make('div', 'tour-foot', say);
      const count = make('span', 'tour-count', foot);
      const skip = button('btn tour-quiet', 'Salta', foot, () => (i === LAST ? quit() : enter(LAST)));
      const prev = button('btn', 'Indietro', foot, () => go(-1));
      const more = button('btn', '', foot, () => { const f = step().more[1]; close(); f(); });
      const help = button('btn', 'Fallo tu', foot, () => { step().help(); refresh(); });
      const next = button('btn primary', 'Avanti', foot, () => go(1));
      const wait = make('div', 'tour-wait', box); wait.setAttribute('role', 'status'); wait.hidden = true;
      make('span', 'spinner', wait); const waitText = make('span', '', wait);
      const halt = button('btn-stop', 'Interrompi', wait, () => { halt.disabled = true; o.stop(); });
      return { box, block, hole, hit, lucia, scene, say, title, text, count, skip, prev, more, help, next, wait, waitText, halt };
    }

    /** Titoli e paragrafi occupano tutta la riga: di quelli conta solo il testo. */
    function measure(e) {
      if (!['H2', 'P'].includes(e.tagName)) return e.getBoundingClientRect();
      const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect();
    }

    /** Rettangolo che contiene gli elementi del passo, dentro la finestra; null se non si vedono. */
    function area(S) {
      const rs = (S.area || []).map((s) => document.querySelector(s)).filter((e) => e && e.getClientRects().length).map(measure);
      if (!rs.length) return null;
      const x = Math.max(4, Math.min(...rs.map((r) => r.left)) - PAD); const y = Math.max(4, Math.min(...rs.map((r) => r.top)) - PAD);
      const w = Math.min(innerWidth - 4, Math.max(...rs.map((r) => r.right)) + PAD) - x; const h = Math.min(innerHeight - 4, Math.max(...rs.map((r) => r.bottom)) + PAD) - y;
      return w > 0 && h > 0 ? { x, y, w, h } : null;
    }

    const box4 = (e, r) => Object.assign(e.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

    /** Mette al loro posto area illuminata, Lucia e fumetto. */
    function place() {
      const S = step(); const a = busy ? null : area(S); const W = innerWidth; const H = innerHeight;
      const key = JSON.stringify([i, busy, a, S.side, W, H, ui.say.offsetHeight]); if (key === last) return; last = key;
      const q = clamp(W / 1360, 0.85, 1.15); const s = SCALE * q * (S.area ? 1 : 1.7);
      box4(ui.hole, a || { x: W / 2, y: H / 2, w: 0, h: 0 }); ui.hole.classList.toggle('on', !!a);
      ui.hit.hidden = !a || !!S.live; if (a) box4(ui.hit, a);
      ui.block.style.clipPath = a ? `path(evenodd, "M0 0H${W}V${H}H0ZM${a.x} ${a.y}h${a.w}v${a.h}h${-a.w}Z")` : '';
      ui.lucia.style.setProperty('--s', s); ui.say.style.transform = `scale(${q})`;
      const w = ui.say.offsetWidth * q; const h = ui.say.offsetHeight * q; const body = (HAND.x - BACK) * s;
      const need = body + 14 + w + EDGE; // dalla mano al bordo lontano del fumetto
      let d; let x; let y; let band = null; // band: altezza del centro, quando il posto è sopra o sotto l'area
      if (!a) { d = -1; x = W / 2 - (body + 14 + w) / 2; y = H * 0.45; }
      else {
        const room = (k) => (k > 0 ? a.x : W - a.x - a.w) >= need;
        d = room(S.side) ? S.side : room(-S.side) ? -S.side : 0;
        y = S.at === 'head' ? a.y + Math.min(a.h / 2, 100) : a.y + a.h / 2;
        if (d) x = d > 0 ? a.x : a.x + a.w;
        else { // ai lati non c'è posto: sotto, sopra, o in basso dentro un'area grande
          x = clamp(a.x + 20, EDGE, W - need); const tall = Math.max(h, (ABOVE + BELOW) * s) + 2 * EDGE;
          band = H - a.y - a.h >= tall ? a.y + a.h + tall / 2 : a.y >= tall ? a.y - tall / 2 : H - tall / 2; y = band + ((ABOVE - BELOW) / 2) * s;
        }
      }
      y = clamp(y, EDGE + ABOVE * s, H - EDGE - BELOW * s);
      ui.scene.classList.toggle('indica', !!a && !!d); if (!d) d = -1;
      ui.lucia.classList.toggle('sx', d < 0); ui.lucia.style.left = `${x - d * HAND.x * s}px`; ui.lucia.style.top = `${y - HAND.y * s}px`;
      // Il fumetto sta dietro di lei, dalla parte opposta all'area, con la punta all'altezza del viso.
      const edge = x - d * body; const face = y - (HAND.y - FACE) * s;
      const sx = clamp(d > 0 ? edge - 14 - w : edge + 14, 6, W - w - 6); const sy = clamp(band === null ? face - h * 0.35 : band - h / 2, EDGE, H - h - EDGE);
      ui.say.style.left = `${sx}px`; ui.say.style.top = `${sy}px`; ui.say.style.setProperty('--tail', `${clamp((face - sy) / q - 8, 16, h / q - 34)}px`);
      ui.say.classList.toggle('tail-right', d > 0); ui.say.classList.toggle('tail-left', d < 0);
    }

    /** Testi e pulsanti del passo; si riscrivono solo se sono cambiati. */
    function texts() {
      const S = step(); const now = JSON.stringify([i, S.title, S.text, S.done, !!S.help]); if (now === shown) return; shown = now;
      ui.say.classList.toggle('big', !S.area);
      ui.title.textContent = S.title; ui.text.innerHTML = S.text;
      ui.count.textContent = S.area ? `${i} di ${LAST - 1}` : ''; ui.next.textContent = S.next || 'Avanti'; ui.next.disabled = S.done === false;
      ui.prev.hidden = i === 0 || i === LAST; ui.skip.textContent = i === LAST ? 'Chiudi' : 'Salta';
      ui.help.hidden = !S.help; ui.more.hidden = !S.more; if (S.more) ui.more.textContent = S.more[0];
    }
    function refresh() { if (ui) { texts(); place(); } }

    /** Va al passo n; salta quelli che non hanno niente da mostrare (per esempio un pannello assente). */
    function enter(n, dir = 1) {
      i = n; const S0 = o.steps[i]; if (S0.enter) S0.enter();
      const S = step(); for (const k of (S.area || []).slice().reverse()) { const e = document.querySelector(k); if (e) e.scrollIntoView({ block: 'nearest' }); }
      if (S.area && !area(S) && i + dir >= 0) { enter(i + dir, dir); return; }
      ui.box.classList.toggle('live', !!S.live); freeze(true, !!S.live);
      refresh(); ui.say.focus({ preventScroll: true });
    }

    function waiting(text) {
      busy = !!text; ui.wait.hidden = !text; ui.waitText.textContent = text || ''; ui.halt.disabled = false;
      for (const e of [ui.lucia, ui.say]) e.hidden = !!text;
      place();
    }

    async function go(dir) {
      const S = step(); if (busy || (dir > 0 && S.done === false)) return;
      if (dir > 0 && i === LAST) { close(); S.last(); return; }
      if (dir > 0 && S.before) {
        busy = true; const then = await S.before(waiting); busy = false; if (!ui) return;
        if (then === 'close') { close(); return; } if (then === 'stay') { enter(i); return; }
      }
      enter(clamp(i + dir, 0, LAST), dir);
    }

    function onKey(e) {
      const k = e.key; if (e.ctrlKey || e.altKey || e.metaKey) return;
      const f = k === 'ArrowRight' && i < LAST ? () => go(1) : k === 'ArrowLeft' && i < LAST ? () => go(-1)
        : k === 'Enter' && [ui.say, document.body].includes(e.target) ? () => go(1)
          : k === 'Escape' ? () => { if (!busy) { if (i === LAST) quit(); else enter(LAST); } } : null;
      if (f) { e.preventDefault(); e.stopPropagation(); f(); }
    }

    function start() {
      if (ui) return;
      ui = build(); last = shown = ''; busy = false; back = document.activeElement;
      document.body.append(ui.box);
      document.addEventListener('keydown', onKey, true); addEventListener('resize', place);
      enter(0); timer = setInterval(refresh, 200); // il report e le foto cambiano misura mentre si caricano
      requestAnimationFrame(() => requestAnimationFrame(() => { if (ui) ui.box.classList.add('moving'); }));
    }

    function close() {
      if (!ui) return;
      clearInterval(timer); document.removeEventListener('keydown', onKey, true); removeEventListener('resize', place);
      freeze(false); ui.box.remove(); ui = null; if (back && back.isConnected) back.focus({ preventScroll: true });
    }
    function quit() { close(); if (o.closed) o.closed(); }

    return { start, refresh };
  }

  root.ALGuidaLucia = { create };
})(window);
