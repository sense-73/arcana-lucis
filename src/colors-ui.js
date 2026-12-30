/**
 * a.l. arcana lucis – src/colors-ui.js
 * I menu "Come è stata ripresa la foto": luce raccolta, filtro, tipo, combinazione, stelle.
 * Si usa nella preparazione dell'analisi e nel report ("Scelgo io").
 * mount(contenitore, scelta) → { get(), set(scelta, messaggio) }
 */
(function (root) {
  'use strict';
  const P = root.ALPalette;
  let seq = 0;

  function make(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function mount(box, initial) {
    const id = `col${++seq}`;
    let light = new Set(); let tipo = 'no'; let comb = null; let stelle = 'nb';
    box.innerHTML = '';
    box.classList.add('colors-ui');
    const field = (label, control, name) => {
      const f = make('div', 'cu-field'); const l = make('label', '', label);
      control.id = `${id}-${name}`; l.htmlFor = control.id; f.append(l, control); box.append(f); return f;
    };
    const lights = make('div', 'cu-lights');
    lights.setAttribute('role', 'group'); lights.setAttribute('aria-label', 'Luce raccolta');
    const lf = make('div', 'cu-field'); lf.append(make('span', 'cu-label', 'Luce raccolta'), lights, make('p', 'field-hint', 'Accendi quello che hai ripreso, oppure scegli il filtro.')); box.append(lf);

    const fil = make('select');
    fil.append(new Option('Nessuno, o camera mono', ''));
    P.FILTERS.forEach((g, i) => { const o = make('optgroup'); o.label = g[0]; g[3].forEach((n, j) => o.append(new Option(n, `${i}-${j}`))); fil.append(o); });
    field('Filtro sulla camera a colori', fil, 'filtro');
    const tip = make('select');
    [['rgb', 'RGB'], ['nb', 'Narrowband'], ['no', 'Non lo so']].forEach(([v, t]) => tip.append(new Option(t, v)));
    field('1. Tipo di foto', tip, 'tipo');
    const com = make('select'); const comF = field('2. Combinazione', com, 'comb');
    const ste = make('select');
    [['rgb', 'RGB (colori naturali)'], ['nb', 'Narrowband'], ['no', 'Tolte (starless)']].forEach(([v, t]) => ste.append(new Option(t, v)));
    const steF = field('3. Stelle', ste, 'stelle');
    const msg = make('p', 'cu-msg'); msg.setAttribute('aria-live', 'polite');
    const chans = make('p', 'cu-chans');
    const det = make('details', 'cu-say'); const list = make('ul'); det.append(make('summary', '', 'Che cosa potrà dire il report'), list);
    box.append(msg, chans, det);

    const missing = (c) => c.need.filter((x) => !light.has(x));
    const best = (t) => { const ok = P.COMBOS.filter((c) => c.tipo === t && !missing(c).length).sort((a, b) => b.need.length - a.need.length); return ok[0] ? ok[0].key : null; };
    const turnOn = (need) => { const n = need.filter((x) => !light.has(x)); n.forEach((x) => light.add(x)); return n; };
    const nameOf = (k) => (P.byKey(k) ? P.byKey(k).name : '');
    function fromLights() {
      const t = light.has('RGB') ? 'rgb' : ['Hα', 'OIII', 'SII'].some((x) => light.has(x)) ? 'nb' : light.has('L') ? 'rgb' : 'no';
      tipo = t; comb = t === 'no' ? null : best(t); if (!comb) tipo = 'no';
      if (tipo === 'nb' && stelle === 'rgb' && !light.has('RGB')) stelle = 'nb';
    }
    const get = () => P.normalize({ tipo, comb, stelle, luci: [...light], filtro: fil.value ? fil.selectedOptions[0].textContent : '' });

    function draw(text) {
      lights.innerHTML = '';
      for (const x of P.LIGHTS) { const b = make('button', 'cu-light', x); b.type = 'button'; b.dataset.light = x; b.setAttribute('aria-pressed', String(light.has(x))); lights.append(b); }
      tip.value = tipo; comF.hidden = tipo === 'no'; steF.hidden = tipo !== 'nb' || ['ha', 'oiii', 'sii'].includes(comb);
      com.innerHTML = '';
      if (tipo !== 'no') {
        const a = make('optgroup'); a.label = 'Possibili con la luce raccolta'; const z = make('optgroup'); z.label = 'Serve altra luce';
        for (const c of P.COMBOS.filter((q) => q.tipo === tipo)) { const m = missing(c); (m.length ? z : a).append(new Option(c.name + (m.length ? ` — serve ${m.join(', ')}` : ''), c.key)); }
        if (a.children.length) com.append(a); if (z.children.length) com.append(z);
        com.value = comb;
      }
      ste.value = stelle; msg.textContent = text || ''; msg.hidden = !text;
      const c = P.byKey(comb);
      chans.textContent = tipo === 'no' ? 'a.l. arcana lucis proporrà una risposta dopo il plate solving.' : c && c.ch ? `Rosso: ${c.ch[0]} · Verde: ${c.ch[1]} · Blu: ${c.ch[2]}` : 'Righe mescolate: non si separano.';
      list.innerHTML = '';
      for (const [yes, t] of P.canSay(get())) list.append(make('li', yes ? 'yes' : 'no', `${yes ? '✓' : '✕'} ${t}`));
    }
    function set(x, text) {
      const n = P.normalize(x || P.UNKNOWN);
      light = new Set(n.luci); tipo = n.tipo; comb = n.comb; stelle = n.stelle; fil.value = '';
      for (const o of fil.options) if (n.filtro && o.textContent === n.filtro) fil.value = o.value;
      draw(text);
    }

    lights.addEventListener('click', (e) => {
      const b = e.target.closest('[data-light]'); if (!b) return;
      const x = b.dataset.light;
      if (light.has(x)) light.delete(x); else light.add(x);
      fil.value = ''; fromLights();
      draw(comb ? `Combinazione aggiornata: ${nameOf(comb)}.` : light.size ? `Con la sola ${[...light].join(', ')} non c'è una combinazione.` : '');
      const again = lights.querySelector(`[data-light="${x}"]`); if (again) again.focus();
    });
    fil.addEventListener('change', () => {
      if (!fil.value) { draw(); return; }
      const g = P.FILTERS[Number(fil.value.split('-')[0])];
      light = new Set(g[1]); fromLights(); comb = g[2]; tipo = P.byKey(comb).tipo;
      draw(`Questo filtro raccoglie ${g[1].join(', ')}: combinazione ${nameOf(comb)}. Se hai ripreso anche altro, accendilo.`);
    });
    tip.addEventListener('change', () => {
      tipo = tip.value; let n = [];
      if (tipo === 'rgb') n = turnOn(['RGB']); else if (tipo === 'nb' && !best('nb')) n = turnOn(['Hα', 'OIII']);
      comb = tipo === 'no' ? null : best(tipo);
      if (tipo === 'nb') stelle = light.has('RGB') ? 'rgb' : 'nb';
      draw(n.length ? `Ho acceso ${n.join(', ')}: serve per questo tipo di foto.` : '');
    });
    com.addEventListener('change', () => {
      comb = com.value; const n = turnOn(P.byKey(comb).need); if (n.length) fil.value = '';
      draw(n.length ? `Ho acceso ${n.join(', ')}: ${nameOf(comb)} lo richiede.` : '');
    });
    ste.addEventListener('change', () => {
      stelle = ste.value; const n = stelle === 'rgb' ? turnOn(['RGB']) : [];
      draw(n.length ? 'Ho acceso RGB: le stelle a colori naturali richiedono una ripresa RGB.' : '');
    });
    set(initial);
    return { get, set };
  }

  root.ALColorsUI = { mount };
})(window);
