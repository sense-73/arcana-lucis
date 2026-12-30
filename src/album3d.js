/**
 * a.l. arcana lucis – src/album3d.js
 *
 * Album in 3D: i "mondi" (una categoria ciascuno) e il viaggio tra le foto, in ordine di
 * distanza dalla Terra. Non legge e non scrive niente: riceve le voci dell'album.
 *
 *  create(el, { labels, onOpen, onList, farText, epoch }) → { show(entries), hide() }
 *    entries: [{ id, title, category, url, ly }], dalla più recente; ly = 0 se la distanza non è nota;
 *    onOpen(id): apre l'analisi; onList(category): mostra le miniature di una categoria.
 *
 * Nel viaggio la posizione è il logaritmo della distanza. Gli oggetti quasi alla stessa distanza
 * si separano un po', per non coprirsi: l'ordine e gli anni luce scritti restano quelli veri.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ALAlbum3d = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const COLORS = { nebulose: '#ff9fb2', ammassi: '#7cc4ff', galassie: '#ffd9a0', altro: '#9aa4b8' };
  const NEAR = 0.32;       // distanza (nel logaritmo) alla quale una foto è in primo piano
  const SPEED = 0.2;       // velocità del viaggio, costante: ordini di grandezza al secondo
  const PHOTO = [270, 180];
  const MAX_UNKNOWN = 3;
  const TRIP = 134;        // altezza della barra del viaggio (.a3-trip in styles.css)
  const SLOTS = Array.from({ length: 12 }, (_, q) => { const t = (q * Math.PI) / 6 + 0.26; return [Math.cos(t) * 0.62, Math.sin(t) * 0.5]; });

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** 500, 1.000, 20 mila, 5 milioni: anni luce sulla scala. */
  function tickText(v) {
    if (v >= 1e9) return v === 1e9 ? '1 miliardo' : `${v / 1e9} miliardi`;
    if (v >= 1e6) return v === 1e6 ? '1 milione' : `${v / 1e6} milioni`;
    return v >= 1e4 ? `${v / 1e3} mila` : v >= 1e3 ? `${v / 1e3}.000` : String(v);
  }

  /** Posizioni nel viaggio: stesso ordine delle distanze, con uno spazio minimo tra una foto e l'altra. */
  function spread(logs) {
    const gap = Math.min(0.18, 2.4 / Math.max(1, logs.length)); const pos = [];
    logs.forEach((l, i) => pos.push(i ? Math.max(l, pos[i - 1] + gap) : l));
    return pos;
  }

  /** Dal logaritmo vero alla posizione nel viaggio (e viceversa, scambiando from e to). */
  function warp(v, from, to) {
    const n = from.length; if (v <= from[0]) return v - from[0] + to[0]; if (v >= from[n - 1]) return v - from[n - 1] + to[n - 1];
    let i = 1; while (from[i] < v) i++;
    const d = from[i] - from[i - 1]; return d > 1e-9 ? to[i - 1] + ((v - from[i - 1]) / d) * (to[i] - to[i - 1]) : to[i];
  }

  /** Per ogni foto il posto attorno al centro dove copre meno le precedenti. */
  function places(pos) {
    const out = []; const [pw, ph] = [PHOTO[0], PHOTO[1] + 25];
    const box = (z, s) => { const k = Math.min(2.4, NEAR / z); return [s[0] * 574 * k, s[1] * 141 * k, pw * k, ph * k]; };
    pos.forEach((p, i) => {
      let best = null;
      SLOTS.forEach((s, q) => {
        let cost = ((q * 5 + i * 7) % 12) * 1e-4;
        for (let j = Math.max(0, i - 5); j < i; j++) for (let c = pos[j] - NEAR - 0.8; c < pos[j] - 0.1; c += 0.04) {
          const z1 = pos[j] - c; const z2 = p - c; if (z1 < 0.12 || z2 > 1.6) continue;
          const a = box(z1, out[j]); const b = box(z2, s);
          const w = Math.min(a[0] + a[2] / 2, b[0] + b[2] / 2) - Math.max(a[0] - a[2] / 2, b[0] - b[2] / 2);
          const h = Math.min(a[1] + a[3] / 2, b[1] + b[3] / 2) - Math.max(a[1] - a[3] / 2, b[1] - b[3] / 2);
          if (w > 0 && h > 0) cost += ((w * h) / (b[2] * b[3])) * Math.min(1, NEAR / z2);
        }
        if (!best || cost < best.cost) best = { cost, s };
      });
      out.push(best.s);
    });
    return out;
  }

  function create(el, { labels, onOpen, onList, farText, epoch }) {
    const doc = el.ownerDocument; const win = doc.defaultView;
    const still = win.matchMedia('(prefers-reduced-motion: reduce)');
    el.innerHTML = `<canvas aria-hidden="true"></canvas><div class="a3-worlds"></div><div class="a3-photos"></div>
<button type="button" class="btn a3-all" hidden>Viaggia tra tutte le foto</button>
<div class="a3-head" hidden><button type="button" class="btn a3-back">← Torna ai mondi</button><span></span></div>
<div class="a3-unknown" hidden></div>
<div class="a3-trip" hidden><div class="a3-now" aria-live="polite"><b></b><span></span></div><div class="a3-bar">
<button type="button" class="btn a3-prev" aria-label="Foto precedente">‹</button><button type="button" class="btn a3-play">Ferma</button><button type="button" class="btn a3-next" aria-label="Foto successiva">›</button>
<div class="a3-track"><input type="range" step="0.005" aria-label="Distanza dalla Terra"><div class="a3-ticks"></div><div class="a3-unit">Distanza dalla Terra, in anni luce</div></div></div></div>`;
    const $ = (s) => el.querySelector(s);
    const cv = $('canvas'); const x = cv.getContext('2d'); const range = $('input');
    const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (tag === 'button') n.type = 'button'; return n; };
    const image = (url, cls) => { const i = make('img', cls); i.alt = ''; i.draggable = false; if (url) i.src = url; return i; };

    let entries = []; let worlds = []; let photos = []; let logs = []; let pos = [];
    let category = null;                 // null: mondi; '': tutte le foto; altrimenti una categoria
    let hover = null; let zoom = null; let current = null; let auto = false; let target = null;
    let cam = 0; let speed = 0; let lo = 0; let hi = 1; let raf = 0; let last = 0; let W = 0; let H = 0;
    let mx = 0; let my = 0; let px = 0; let py = 0;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const stars = Array.from({ length: 620 }, () => [(rnd() - 0.5) * 5, (rnd() - 0.5) * 3.4, rnd() * 6, rnd()]);

    /* ------------------------------- Mondi ------------------------------- */
    function showWorlds(focusOn) {
      category = null; zoom = null; hover = null; auto = false; target = null; speed = 0; current = null; photos = [];
      $('.a3-photos').textContent = ''; for (const s of ['.a3-head', '.a3-trip', '.a3-unknown']) $(s).hidden = true;
      const box = $('.a3-worlds'); box.textContent = ''; box.hidden = false;
      worlds = Object.keys(labels).map((k) => ({ k, list: entries.filter((e) => e.category === k) })).filter((w) => w.list.length).map((w) => {
        const b = make('button', 'a3-world'); const n = w.list.length;
        b.setAttribute('aria-label', `${labels[w.k]}, ${n} foto: entra`);
        const pick = w.list.filter((e, i) => e.url && w.list.findIndex((q) => q.title === e.title) === i);
        b.append(image(pick[0] ? pick[0].url : '', 'a3-main'));
        const sats = pick.slice(1, 6).map((e) => { const i = image(e.url, 'a3-sat'); b.append(i); return i; });
        const name = make('span', 'a3-name', labels[w.k]); name.append(make('small', '', `${n} foto`)); b.append(name);
        const o = { ...w, b, sats, z: 0 };
        b.onpointerenter = () => { if (!zoom) hover = o; }; b.onpointerleave = () => { if (hover === o && !zoom) hover = null; };
        b.onfocus = () => { if (b.matches(':focus-visible')) hover = o; }; b.onblur = () => { if (hover === o && !zoom) hover = null; };
        b.onclick = () => { if (zoom) return; if (!trip(o.k, true)) return; if (still.matches) { trip(o.k); return; } hover = o; zoom = { o, t: 0 }; $('.a3-all').hidden = true; };
        box.append(b); return o;
      });
      $('.a3-all').hidden = worlds.length < 2 || unique('').filter((e) => e.ly > 0).length < 2;
      if (focusOn) { const w = worlds.find((o) => o.k === focusOn); if (w) w.b.focus(); else if (!$('.a3-all').hidden) $('.a3-all').focus(); }
    }

    /** Le foto di una categoria, una per oggetto: l'analisi più recente. */
    const unique = (k) => { const seen = new Set(); return entries.filter((e) => { if ((k && e.category !== k) || seen.has(e.title)) return false; seen.add(e.title); return true; }); };

    /* ------------------------------ Viaggio ------------------------------ */
    /** Prepara il viaggio (test: dice solo se si può fare). from: posizione da cui riprendere. */
    function trip(k, test, from) {
      const all = unique(k); const list = all.filter((e) => e.ly > 0).sort((a, b) => a.ly - b.ly); const unknown = all.filter((e) => !(e.ly > 0));
      if (!list.length) { if (test) onList(k, 'Nessuna di queste foto ha una distanza nota: le trovi nelle miniature.'); return false; }
      if (test) return true;
      category = k; zoom = null; current = null; target = null; speed = 0;
      $('.a3-worlds').hidden = true; $('.a3-all').hidden = true; $('.a3-photos').textContent = ''; $('.a3-ticks').textContent = '';
      logs = list.map((e) => Math.log10(e.ly)); pos = spread(logs); const spots = places(pos);
      lo = pos[0] - NEAR - 0.75; hi = pos[pos.length - 1] - NEAR + 0.05; range.min = lo; range.max = hi;
      const at = (p) => `${((p - NEAR - lo) / (hi - lo)) * 100}%`;
      photos = list.map((e, i) => {
        const b = make('button', 'a3-photo'); b.style.setProperty('--c', COLORS[e.category] || COLORS.altro); b.append(image(e.url), make('span', '', e.title));
        b.setAttribute('aria-label', `${e.title}, ${farText(e.ly)}`);
        const o = { e, b, l: pos[i], x: spots[i][0], y: spots[i][1] };
        b.onclick = () => { if (current === o) onOpen(e.id); else go(o.l - NEAR); };
        $('.a3-photos').append(b);
        const d = make('button', 'a3-dot'); d.style.left = at(pos[i]); d.style.setProperty('--c', COLORS[e.category] || COLORS.altro); d.title = e.title; d.setAttribute('aria-label', `Vai a ${e.title}`);
        d.onclick = () => go(o.l - NEAR); $('.a3-ticks').append(d); return o;
      });
      // Scala: prima le potenze di 10, poi i valori intermedi dove c'è posto (almeno 9% della barra tra due tacche).
      const placed = [];
      for (const m of [1, 5, 2]) for (let d = 0; d <= 10; d++) {
        const v = m * 10 ** d; const p = parseFloat(at(warp(Math.log10(v), logs, pos)));
        if (p < 3 || p > 97 || placed.some((q) => Math.abs(q - p) < 9)) continue;
        const s = make('span', 'a3-tick', tickText(v)); s.style.left = `${p}%`; $('.a3-ticks').append(s); placed.push(p);
      }
      $('.a3-head span').textContent = k ? labels[k] : 'Tutte le foto'; $('.a3-head').hidden = false; $('.a3-trip').hidden = false;
      const un = $('.a3-unknown'); un.textContent = ''; un.hidden = !unknown.length;
      if (unknown.length) {
        un.append(make('span', '', 'Distanza non nota'));
        for (const e of unknown.slice(0, MAX_UNKNOWN)) { const b = make('button', ''); b.append(image(e.url), make('span', '', e.title)); b.title = `Apri ${e.title}`; b.onclick = () => onOpen(e.id); un.append(b); }
        if (unknown.length > MAX_UNKNOWN) { const b = make('button', 'a3-more', `e altre ${unknown.length - MAX_UNKNOWN}`); b.onclick = () => onList(k); un.append(b); }
      }
      if (from !== undefined) { cam = clamp(from, lo, hi); auto = false; } else { cam = still.matches ? pos[0] - NEAR : lo; auto = !still.matches; $('.a3-play').focus({ preventScroll: true }); }
      return true;
    }
    const go = (t) => { auto = false; if (still.matches) { cam = t; target = null; speed = 0; } else target = t; };
    const step = (d) => { const c = (target !== null ? target : cam) + NEAR; const at = photos.indexOf(current); const o = target === null && at >= 0 ? photos[at + d] : d > 0 ? photos.find((q) => q.l > c + 0.012) : photos.slice().reverse().find((q) => q.l < c - 0.012); if (o) go(o.l - NEAR); };
    const ended = () => cam > hi - 0.07;

    $('.a3-all').onclick = () => trip('');
    $('.a3-back').onclick = () => showWorlds(category || 'tutte');
    $('.a3-prev').onclick = () => step(-1); $('.a3-next').onclick = () => step(1);
    $('.a3-play').onclick = () => { if (auto || target !== null) { auto = false; target = null; } else { if (ended()) { cam = lo; speed = 0; } auto = true; } };
    range.oninput = () => { auto = false; target = null; speed = 0; cam = Number(range.value); };
    el.addEventListener('wheel', (e) => { if (category === null) return; e.preventDefault(); auto = false; target = null; speed = clamp(speed + e.deltaY * 0.0022, -1.6, 1.6); }, { passive: false });
    el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5; });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && category !== null && el.offsetParent) showWorlds(category || 'tutte'); });

    /* ------------------------------ Disegno ------------------------------ */
    function move(dt) {
      if (category === null) return;
      const end = pos[pos.length - 1] - NEAR;
      if (auto) { const want = cam >= end ? 0 : SPEED; speed += (want - speed) * (1 - Math.exp(-dt * 7)); cam += speed * dt; if (cam >= end && speed < 0.004) { auto = false; speed = 0; } }
      else if (target !== null) { speed += ((target - cam) * 36 - 12 * speed) * dt; cam += speed * dt; if (Math.abs(target - cam) < 0.002 && Math.abs(speed) < 0.01) { cam = target; target = null; speed = 0; } }
      else if (speed) { speed *= Math.exp(-dt * 4); cam = clamp(cam + speed * dt, lo, hi); if (Math.abs(speed) < 0.001) speed = 0; }
    }

    function drawWorlds(t) {
      const n = worlds.length; const base = Math.min(1, W / (n * 385), H / 540); const D = [0, -0.12, 0.06, -0.06]; const Y0 = [14, -22, 20, -10];
      worlds.forEach((o, i) => {
        const want = hover ? (hover === o ? 1 : -1) : 0; o.z += (want - o.z) * (still.matches ? 1 : 0.09);
        const dep = n > 1 ? D[i % 4] : 0; let sc = base * (1 + o.z * 0.3 + dep);
        let X = W * (0.5 + (i - (n - 1) / 2) * Math.min(0.295, 0.92 / n)) + Math.sin(t * 0.5 + i * 2) * 9 - px * 70 * (1 + o.z * 0.8 + dep * 3);
        let Y = H * 0.41 + Y0[i % 4] * base + Math.cos(t * 0.43 + i * 1.7) * 10 - py * 40 * (1 + o.z * 0.8);
        let al = o.z < 0 ? 1 + o.z * 0.55 : 1;
        if (zoom) { if (zoom.o === o) { const m = Math.min(1, zoom.t * 1.6); X += (W / 2 - X) * m; Y += (H / 2 - Y) * m; sc *= 1 + zoom.t ** 2.4 * 7; al = 1 - Math.max(0, zoom.t - 0.6) / 0.4; } else al *= 1 - Math.min(1, zoom.t * 2.5); }
        o.b.style.transform = `translate(${X}px,${Y}px) scale(${sc})`; o.b.style.opacity = al; o.b.style.zIndex = Math.round(20 + o.z * 10); o.b.classList.toggle('on', hover === o);
        o.sats.forEach((e, j) => { const a = t * (0.16 + i * 0.03) + (j / o.sats.length) * 6.283; const R = 178 + Math.max(0, o.z) * 26; const d = Math.sin(a);
          e.style.transform = `translate(${Math.cos(a) * R}px,${d * R * 0.34}px) scale(${0.82 + d * 0.28})`; e.style.zIndex = d > 0 ? 3 : 1; e.style.filter = `brightness(${0.75 + d * 0.25})`; });
      });
    }

    function drawTrip(cy) {
      range.value = cam; const h0 = H - TRIP;
      for (let d = 1; d <= 10; d++) { const z = warp(d, logs, pos) - cam; if (z < 0.05 || z > 2.4) continue; const R = (W * 0.2) / z; x.strokeStyle = `rgba(124,196,255,${Math.min(0.3, (0.3 * (2.4 - z)) / 2)})`; x.lineWidth = 1; x.beginPath(); x.ellipse(W / 2 - (px * 60) / z, cy - (py * 40) / z, R, R * 0.55, 0, 0, 7); x.stroke(); }
      let near = null; let best = 0.12;
      for (const o of photos) {
        const z = o.l - cam; const seen = z > 0.06 && z < 2.6; o.b.style.display = seen ? '' : 'none'; if (!seen) continue;
        const k = NEAR / z; const size = Math.min(1, W / 900);
        o.b.style.transform = `translate(${W / 2 + (o.x * W * 0.46 - px * 80) * k}px,${cy - 6 + (o.y * h0 * 0.32 - py * 30) * k}px) scale(${Math.min(2.4, k) * size})`;
        o.b.style.opacity = Math.min(1, (z - 0.06) / 0.12) * Math.min(1, (2.6 - z) / 0.6); o.b.style.zIndex = Math.round(80 - z * 20); o.b.lastChild.style.opacity = k > 0.42 && k < 1.7 ? 1 : 0;
        const d = Math.abs(z - NEAR); if (d < best) { best = d; near = o; }
      }
      current = near; for (const o of photos) o.b.classList.toggle('on', o === near);
      const ly = near ? near.e.ly : 10 ** warp(cam + NEAR, pos, logs);
      const a = near ? `${near.e.title}: circa ${farText(near.e.ly)}` : `Sei a circa ${farText(Number(ly.toPrecision(2)))}`;
      const b = near ? `La luce che vedi. ${epoch(near.e.ly)}` : ly > 1e5 && ly < 2e6 ? 'Sei fuori dalla Via Lattea: qui, tra una galassia e l\'altra, non c\'è quasi niente.' : '';
      const [e1, e2] = $('.a3-now').children; if (e1.textContent !== a) e1.textContent = a; if (e2.textContent !== b) e2.textContent = b;
      const p = auto || target !== null ? 'Ferma' : ended() ? 'Ricomincia' : 'Riparti'; const pb = $('.a3-play'); if (pb.textContent !== p) pb.textContent = p;
    }

    /** Altezza: lo spazio libero della finestra sotto la barra dell'album. */
    function fit() {
      const m = el.closest('main'); if (!m || !el.offsetParent) return;
      const top = el.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop;
      el.style.height = `${Math.max(400, Math.floor(m.clientHeight - top - 14))}px`;
    }

    function frame(now) {
      raf = 0; if (!el.offsetParent) return; // vista nascosta: nessun consumo
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; const w = el.clientWidth; const h = el.clientHeight; const q = Math.min(2, win.devicePixelRatio || 1);
      if (W !== w || H !== h || cv.width !== Math.round(w * q)) { W = w; H = h; cv.width = Math.round(w * q); cv.height = Math.round(h * q); }
      x.setTransform(q, 0, 0, q, 0, 0); x.clearRect(0, 0, W, H); px += (mx - px) * 0.06; py += (my - py) * 0.06; if (still.matches) { px = 0; py = 0; }
      const t = still.matches ? 0 : now / 1000;
      if (zoom) { zoom.t += dt / 0.85; if (zoom.t >= 1) trip(zoom.o.k); }
      move(dt);
      const travel = category !== null; const cz = travel ? cam * 2.2 : t * 0.03 + (zoom ? zoom.t ** 3 * 3 : 0); const cy = travel ? (H - TRIP) / 2 + 4 : H / 2;
      for (const s of stars) {
        const z = ((((s[2] - cz) % 6) + 6) % 6) + 0.05; const k = 1 / z; const a = s[0] * k * W * 0.5 - px * 90 * k + W / 2; const b = s[1] * k * W * 0.5 - py * 60 * k + cy; if (a < 0 || a > W || b < 0 || b > H) continue;
        x.fillStyle = `rgba(${s[3] > 0.8 ? '255,214,170' : s[3] > 0.6 ? '170,200,255' : '235,240,255'},${Math.min(0.9, 0.42 + k * 0.35)})`; x.beginPath(); x.arc(a, b, Math.min(3.2, 1.1 + k * 0.6) / 2 + 0.3, 0, 7); x.fill();
      }
      if (travel) drawTrip(cy); else drawWorlds(t);
      raf = win.requestAnimationFrame(frame);
    }
    win.addEventListener('resize', fit);

    return {
      show(list) {
        entries = list; const keep = category; const at = cam;
        if (!(keep !== null && (!keep || entries.some((e) => e.category === keep)) && trip(keep, false, at))) showWorlds();
        fit(); if (!raf) { last = 0; raf = win.requestAnimationFrame(frame); }
      },
      worlds: () => showWorlds()
    };
  }

  return { create, spread, warp, places };
});
