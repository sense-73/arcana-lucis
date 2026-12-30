/**
 * a.l. arcana lucis – src/report/riquadri.js
 *
 * Spazio tra foto e testo, e dimensione del testo (usato nell'app e, copiato
 * com'è, nel report interattivo esportato: per questo la funzione non usa nulla
 * al di fuori di sé stessa).
 *
 *  - linea tra foto e testo: si trascina, oppure frecce sinistra e destra quando
 *    ha il fuoco; doppio clic o Invio: misura iniziale;
 *  - testo: Ctrl + rotella (o pizzico sul touchpad) sulle zone di testo, oppure i
 *    pulsanti A−, percentuale (torna al 100%), A+.
 *
 * Lo stile fa il resto con due variabili: --side, larghezza del testo in percentuale
 * della riga (con la classe "split-set" sulla riga), e --tz, dimensione del testo
 * (1 = normale), sull'intera pagina. Le scelte restano in localStorage.
 *
 * attachPanels(o):
 *   row, side       riga che contiene foto e testo; colonna del testo
 *   texts           zone di testo in cui vale Ctrl + rotella
 *   bar             elemento in cui creare i pulsanti A− e A+
 *   scrollAt        zona di testo da tenere ferma quando si usano i pulsanti
 *   minSide, minPhoto  larghezze minime in pixel
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALRiquadri = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function attachPanels(o) {
    var row = o.row;
    var side = o.side;
    var html = document.documentElement;
    var MIN = 85; var MAX = 160; var STEP = 5; // dimensione del testo, in percentuale
    function load(k) { try { return Number(localStorage.getItem('al.' + k)) || 0; } catch (_) { return 0; } }
    function save(k, v) { try { if (v) localStorage.setItem('al.' + k, String(v)); else localStorage.removeItem('al.' + k); } catch (_) { /* preferenza non essenziale */ } }

    /* ---------------- Linea tra foto e testo ---------------- */
    var line = document.createElement('div');
    line.className = 'split-line';
    line.tabIndex = 0;
    line.title = 'Trascina per dare più spazio alla foto o al testo. Doppio clic: misura iniziale';
    line.setAttribute('role', 'separator');
    line.setAttribute('aria-orientation', 'vertical');
    line.setAttribute('aria-label', 'Spazio tra foto e testo: trascina o usa le frecce, Invio per la misura iniziale');
    line.innerHTML = '<i></i>';
    row.insertBefore(line, side);

    var size = 100; // dimensione del testo, in percentuale
    var share = 0; // larghezza del testo in percentuale della riga; 0 = misura iniziale
    var frame = 0;
    function total() {
      var c = getComputedStyle(row);
      return Math.max(1, row.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight));
    }
    function setShare(v) {
      share = v;
      row.classList.toggle('split-set', !!v);
      if (v) row.style.setProperty('--side', v.toFixed(2) + '%'); else row.style.removeProperty('--side');
      line.setAttribute('aria-valuenow', String(Math.round(side.getBoundingClientRect().width / total() * 100)));
      // La foto ha cambiato misura: lo zoom e le scritte si adeguano come con la finestra.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(function () { window.dispatchEvent(new Event('resize')); });
    }
    function setWidth(px) {
      var t = total();
      // Oltre la fine del testo (760px di righe a dimensione normale, più i margini) resterebbe solo vuoto.
      setShare(Math.min(t - o.minPhoto, 7.6 * size + 72, Math.max(o.minSide, px)) / t * 100);
    }
    function initial() { setShare(0); save('testoLargo', 0); }

    var drag = null;
    line.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { x: e.clientX, w: side.getBoundingClientRect().width, id: e.pointerId, moved: false };
      line.setPointerCapture(e.pointerId);
    });
    line.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return; // un clic non sposta nulla
      drag.moved = true;
      html.classList.add('split-drag');
      setWidth(drag.w + drag.x - e.clientX);
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved) save('testoLargo', share);
      drag = null;
      html.classList.remove('split-drag');
    }
    line.addEventListener('pointerup', end);
    line.addEventListener('pointercancel', end);
    line.addEventListener('dblclick', initial);
    line.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') initial();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        setWidth(side.getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 24 : -24));
        save('testoLargo', share);
      } else return;
      e.preventDefault();
    });

    /* ---------------- Dimensione del testo ---------------- */
    var label = null;
    /** Il primo contenitore che scorre, a partire da `el`. */
    function scroller(el) {
      for (var n = el; n && n !== document.body && n !== html; n = n.parentElement) {
        var y = getComputedStyle(n).overflowY;
        if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) return n;
      }
      return document.scrollingElement || html;
    }
    /** Cambia dimensione tenendo fermo sullo schermo il testo che sta nel punto (x, y). */
    function setSize(v, x, y) {
      v = Math.min(MAX, Math.max(MIN, v));
      if (v === size) return;
      var hit = x === undefined ? null : document.elementFromPoint(x, y);
      var el = hit && (hit.closest('p,li,h1,h2,h3,dd,dt') || hit);
      var r = el && el.getBoundingClientRect();
      var at = r && r.height ? (y - r.top) / r.height : 0;
      size = v;
      show();
      window.dispatchEvent(new Event('resize')); // il limite di larghezza segue il testo: la foto si adegua
      save('testoGrande', v === 100 ? 0 : v);
      if (r) {
        var q = el.getBoundingClientRect();
        scroller(el).scrollTop += q.top + at * q.height - y;
      }
    }
    function show() {
      if (size === 100) html.style.removeProperty('--tz'); else html.style.setProperty('--tz', String(size / 100));
      if (!label) return;
      label.textContent = size + '%';
      label.setAttribute('aria-label', 'Testo al ' + size + '%: torna al 100%');
      o.bar.querySelector('[data-size="-1"]').disabled = size <= MIN;
      o.bar.querySelector('[data-size="1"]').disabled = size >= MAX;
    }

    var sum = 0; // il touchpad manda molti passi piccoli: si sommano
    o.texts.forEach(function (t) {
      t.addEventListener('wheel', function (e) {
        if (!e.ctrlKey) return; // la rotella da sola scorre
        e.preventDefault();
        if (sum * e.deltaY < 0) sum = 0;
        sum += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
        if (Math.abs(sum) < 20) return;
        var d = sum < 0 ? STEP : -STEP;
        sum = 0;
        setSize(size + d, e.clientX, e.clientY);
      }, { passive: false });
    });

    if (o.bar) {
      o.bar.classList.add('text-size');
      o.bar.setAttribute('role', 'group');
      o.bar.setAttribute('aria-label', 'Dimensione del testo');
      o.bar.title = 'Dimensione del testo: anche con Ctrl + rotella del mouse sul testo';
      o.bar.innerHTML = '<button type="button" data-size="-1" aria-label="Testo più piccolo">A\u2212</button>' +
        '<button type="button" data-size="0"></button><button type="button" data-size="1" aria-label="Testo più grande">A+</button>';
      label = o.bar.querySelector('[data-size="0"]');
      o.bar.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        var d = Number(b.getAttribute('data-size'));
        // Resta fermo l'inizio della parte di testo che si sta vedendo.
        var r = o.scrollAt.getBoundingClientRect();
        var y = Math.max(r.top, 0) + 12;
        setSize(d ? size + d * STEP : 100, r.left + 24, y);
      });
    }

    var s = load('testoLargo'); if (s > 0 && s < 100) setShare(s);
    var z = load('testoGrande'); if (z >= MIN && z <= MAX) size = z;
    show();
  }

  return { attachPanels: attachPanels };
});
