/**
 * a.l. arcana lucis – src/report/zoom.js
 *
 * Zoom e spostamento di una foto con le sue annotazioni (usato nell'app e,
 * copiato com'è, nel report interattivo esportato: per questo la funzione non
 * usa nulla al di fuori di sé stessa).
 *
 *  - rotella del mouse (o pizzico sul touchpad): ingrandisce attorno al cursore;
 *  - trascinamento: sposta l'immagine ingrandita;
 *  - doppio clic: torna all'intera foto;
 *  - con le dita: due dita ingrandiscono e spostano, un doppio tocco ingrandisce o torna
 *    all'intera foto; a foto intera un dito fa scorrere la pagina, a foto ingrandita la sposta;
 *  - pulsanti +, −, "intera" e tastiera (+, −, 0, frecce) quando la foto ha il fuoco.
 * focus(x, y, r) porta in primo piano un punto della foto (pixel della foto, raggio r).
 * onScale(k) viene chiamata (con un breve ritardo) quando cambia l'ingrandimento:
 * serve a ridisegnare le scritte a dimensione costante.
 * opts (facoltativo): onClick(clientX, clientY) per un clic semplice sulla foto
 * (non un trascinamento, non un doppio clic); onHover(clientX, clientY) mentre il
 * mouse si muove senza trascinare, onHover(null) quando esce dalla foto.
 * opts.room (facoltativo): elemento che contiene il riquadro della foto, dentro una colonna. Se c'è,
 * ingrandendo il riquadro si allarga con la foto fino a riempire lo spazio libero della colonna, e i
 * pulsanti stanno nell'angolo di questo elemento, fermi. Senza, il riquadro resta della misura della foto.
 * Gli elementi con la classe "zoom-ignore" non avviano né clic né trascinamento.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ALZoom = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function attachZoom(stage, content, onScale, opts) {
    opts = opts || {};
    var k = 1;
    var room = opts.room || null;
    var area = null; // spazio per la foto: misura a foto intera (w0, h0) e massima (w, h)
    /** Misura lo spazio nella colonna. Non dipende dalla misura attuale del riquadro. */
    function measure() {
      area = null;
      var img = content.querySelector('img');
      if (!room || !img || !img.naturalWidth || !room.clientWidth) return;
      var col = room.parentElement;
      var css = getComputedStyle(room);
      var r = room.getBoundingClientRect();
      var c = col.getBoundingClientRect();
      var ar = img.naturalWidth / img.naturalHeight;
      var w = room.clientWidth;
      var high = parseFloat(css.maxHeight); // con la colonna unica non c'è limite: il riquadro non si allarga
      if (!(high > 0)) return;
      var below = col.lastElementChild.getBoundingClientRect().bottom - r.bottom;
      high = Math.min(high, c.bottom - parseFloat(getComputedStyle(col).paddingBottom) - r.top - below);
      if (!(high > 0)) return;
      var h0 = Math.min(high, w / ar);
      area = { w0: h0 * ar, h0: h0, w: w, h: high };
    }
    /** Riquadro all'ingrandimento z: w, h = quello che si vede; w0, h0 = foto intera. */
    function box(z) {
      if (!area) return { w: stage.clientWidth, h: stage.clientHeight, w0: stage.clientWidth, h0: stage.clientHeight };
      return { w: Math.min(area.w, area.w0 * z), h: Math.min(area.h, area.h0 * z), w0: area.w0, h0: area.h0 };
    }
    /** Dà al riquadro la misura dell'ingrandimento attuale; a foto intera decide lo stile. */
    function frame() {
      if (!room) return;
      var on = area && (k > 1.001 || gliding);
      var b = on ? box(k) : null;
      content.style.width = on ? b.w0 + 'px' : '';
      stage.style.width = on ? b.w + 'px' : '';
      stage.style.height = on ? b.h + 'px' : '';
      room.style.height = on ? b.h + 'px' : '';
      room.style.aspectRatio = on ? 'auto' : '';
    }
    // Ingrandimento massimo: fino a circa 4 pixel dello schermo per pixel della foto.
    function maxZoom() {
      var img = content.querySelector('img');
      var b = box(1).w0;
      var w = img && img.naturalWidth ? img.naturalWidth : b * 3;
      return Math.min(24, Math.max(2, (w / Math.max(1, b)) * 4));
    }
    var tx = 0;
    var ty = 0;
    var gliding = false; // movimento graduale in corso
    var glideTimer = null;
    var drag = null;
    var timer = null;
    var press = null;      // pressione in corso: serve a distinguere il clic dal trascinamento
    var clickTimer = null; // il clic aspetta un attimo: se arriva il secondo è un doppio clic
    var CLICK_MOVE = 5;    // pixel dello schermo oltre i quali è un trascinamento
    var CLICK_WAIT = 250;  // millisecondi
    function ignored(t) {
      return !!(t && t.closest && t.closest('.zoom-controls, .zoom-ignore'));
    }

    content.style.transformOrigin = '0 0';
    // Foto intera: il dito fa scorrere la pagina. Foto ingrandita: sposta la foto.
    function touchMode() { stage.style.touchAction = k > 1.001 ? 'none' : 'pan-y'; }
    touchMode();
    if (!stage.hasAttribute('tabindex')) stage.setAttribute('tabindex', '0');

    var bar = document.createElement('div');
    bar.className = 'zoom-controls';
    bar.innerHTML =
      '<button type="button" data-z="in" aria-label="Ingrandisci" title="Ingrandisci">+</button>' +
      '<button type="button" data-z="out" aria-label="Riduci" title="Riduci">\u2212</button>' +
      '<button type="button" data-z="fit" aria-label="Intera foto" title="Intera foto (doppio clic)">\u2922</button>';
    (room || stage).appendChild(bar);

    function clamp() {
      var b = box(k);
      tx = Math.min(0, Math.max(b.w - b.w0 * k, tx));
      ty = Math.min(0, Math.max(b.h - b.h0 * k, ty));
    }

    function apply() {
      clamp();
      frame();
      content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + k + ')';
      stage.classList.toggle('zoomed', k > 1.001);
      touchMode();
      if (onScale) {
        clearTimeout(timer);
        timer = setTimeout(function () { onScale(k); }, 120);
      }
    }

    function zoomAt(factor, px, py) {
      var nk = Math.min(maxZoom(), Math.max(1, k * factor));
      if (nk === k) return;
      if (k <= 1.001) measure();
      // Il punto sotto il cursore resta fermo, anche se il riquadro si allarga dai due lati.
      tx = px + (box(nk).w - box(k).w) / 2 - (px - tx) * (nk / k);
      ty = py - (py - ty) * (nk / k);
      k = nk;
      apply();
    }

    function center() {
      var b = box(k);
      return { x: b.w / 2, y: b.h / 2 };
    }

    /** Il prossimo spostamento è graduale, sia avvicinandosi sia tornando indietro. */
    function unglide() {
      clearTimeout(glideTimer);
      gliding = false;
      content.style.transition = '';
      if (room) { stage.style.transition = ''; room.style.transition = ''; frame(); }
    }
    function glide() {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      clearTimeout(glideTimer); // un movimento può interromperne un altro
      if (area && !gliding) { gliding = true; frame(); void stage.offsetWidth; } // si parte dalla misura attuale
      content.style.transition = 'transform 0.45s ease';
      if (area) {
        stage.style.transition = 'width 0.45s ease, height 0.45s ease';
        room.style.transition = 'height 0.45s ease';
      }
      glideTimer = setTimeout(unglide, 480);
    }

    /** Foto intera, con un movimento graduale; instant: subito (nuova foto). */
    function reset(instant) {
      var back = instant !== true && k > 1.001;
      if (back) glide();
      k = 1; tx = 0; ty = 0;
      apply();
      // Le scritte si ridisegnano a movimento quasi finito: prima sembrerebbero enormi.
      if (back && onScale) { clearTimeout(timer); timer = setTimeout(function () { onScale(k); }, 360); }
    }

    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (gliding) unglide();
      var rect = stage.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    // Due dita: il punto della foto che sta in mezzo le segue, la distanza decide l'ingrandimento.
    var fingers = [];
    var pinch = null;
    var lastTap = null;
    var touchedAt = 0;
    function spread() {
      var rect = stage.getBoundingClientRect();
      var a = fingers[0];
      var b = fingers[1];
      return { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
    }
    function noBrowserZoom(e) { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }
    stage.addEventListener('touchstart', noBrowserZoom, { passive: false });
    stage.addEventListener('touchmove', noBrowserZoom, { passive: false });
    function fingerDown(e) {
      if (fingers.length > 1) return;
      fingers.push({ id: e.pointerId, x: e.clientX, y: e.clientY });
      if (fingers.length < 2) return;
      var s = spread();
      pinch = { d: s.d, k: k, px: (s.x - tx) / k, py: (s.y - ty) / k };
      drag = null; press = null; lastTap = null;
      if (k <= 1.001) measure();
      unglide();
      fingers.forEach(function (f) { stage.setPointerCapture(f.id); });
    }
    function fingerMove(e) {
      fingers.forEach(function (f) { if (f.id === e.pointerId) { f.x = e.clientX; f.y = e.clientY; } });
      if (!pinch) return;
      var s = spread();
      var was = box(k).w;
      k = Math.min(maxZoom(), Math.max(1, pinch.k * s.d / pinch.d));
      tx = s.x + (box(k).w - was) / 2 - pinch.px * k;
      ty = s.y - pinch.py * k;
      apply();
    }
    function fingerUp(e) {
      fingers = fingers.filter(function (f) { return f.id !== e.pointerId; });
      if (!pinch) return;
      pinch = null;
      if (k < 1.05) { k = 1; apply(); }
      var f = fingers[0]; // il dito rimasto continua a spostare la foto
      if (f && k > 1) drag = { x: f.x, y: f.y, tx: tx, ty: ty, id: f.id };
    }
    /** Doppio tocco: ingrandisce in quel punto, oppure torna alla foto intera. */
    function doubleTap(e) {
      var now = Date.now();
      var two = lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
      lastTap = two ? null : { t: now, x: e.clientX, y: e.clientY };
      if (!two) return false;
      if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
      if (k > 1.001) reset();
      else {
        var rect = stage.getBoundingClientRect();
        measure();
        glide();
        zoomAt(2.5, e.clientX - rect.left, e.clientY - rect.top);
      }
      return true;
    }

    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || ignored(e.target)) return;
      if (e.pointerType === 'touch') {
        touchedAt = Date.now();
        fingerDown(e);
        if (pinch) return;
      }
      press = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (k <= 1) return;
      drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty, id: e.pointerId };
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') { fingerMove(e); if (pinch) return; }
      if (!drag || e.pointerId !== drag.id) {
        if (opts.onHover && !press) opts.onHover(ignored(e.target) ? null : e.clientX, e.clientY);
        return;
      }
      if (opts.onHover) opts.onHover(null);
      tx = drag.tx + (e.clientX - drag.x);
      ty = drag.ty + (e.clientY - drag.y);
      clamp();
      content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + k + ')';
    });
    function endDrag(e) {
      // Clic semplice: il mouse è rimasto quasi fermo tra pressione e rilascio.
      if (press && e.pointerId === press.id) {
        var still = e.type === 'pointerup' && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= CLICK_MOVE;
        press = null;
        if (still && e.pointerType === 'touch' && !ignored(e.target) && doubleTap(e)) still = false;
        if (still && opts.onClick && !ignored(e.target)) {
          var cx = e.clientX;
          var cy = e.clientY;
          if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
          else clickTimer = setTimeout(function () { clickTimer = null; opts.onClick(cx, cy); }, CLICK_WAIT);
        }
      }
      if (e.pointerType === 'touch') { touchedAt = Date.now(); fingerUp(e); }
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      stage.classList.remove('dragging');
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    stage.addEventListener('pointerleave', function () {
      if (opts.onHover && !drag) opts.onHover(null);
    });

    stage.addEventListener('dblclick', function (e) {
      if (ignored(e.target) || Date.now() - touchedAt < 700) return; // con le dita ci pensa doubleTap
      if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
      reset();
    });

    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (gliding) unglide();
      var c = center();
      if (b.getAttribute('data-z') === 'in') zoomAt(1.6, c.x, c.y);
      else if (b.getAttribute('data-z') === 'out') zoomAt(1 / 1.6, c.x, c.y);
      else reset();
    });

    stage.addEventListener('keydown', function (e) {
      var c = center();
      var step = 60;
      if (e.key === '+' || e.key === '=') zoomAt(1.4, c.x, c.y);
      else if (e.key === '-') zoomAt(1 / 1.4, c.x, c.y);
      else if (e.key === '0') reset();
      else if (e.key === 'ArrowLeft') { tx += step; apply(); }
      else if (e.key === 'ArrowRight') { tx -= step; apply(); }
      else if (e.key === 'ArrowUp') { ty += step; apply(); }
      else if (e.key === 'ArrowDown') { ty -= step; apply(); }
      else return;
      e.preventDefault();
    });

    // Se il riquadro cambia larghezza, la parte di foto che si guarda resta la stessa.
    var lastW = stage.clientWidth;
    // Con `room` resta al centro il punto che è al centro.
    function refit() {
      if (!room.clientWidth) return;
      var a = box(k);
      var fx = (a.w / 2 - tx) / Math.max(1, a.w0 * k);
      var fy = (a.h / 2 - ty) / Math.max(1, a.h0 * k);
      measure();
      if (gliding) unglide();
      if (k > 1.001) {
        k = Math.min(k, maxZoom());
        var b = box(k);
        tx = b.w / 2 - fx * b.w0 * k;
        ty = b.h / 2 - fy * b.h0 * k;
      }
      apply();
    }
    if (room && window.ResizeObserver) new ResizeObserver(refit).observe(room.parentElement);
    window.addEventListener('resize', function () {
      if (room) { refit(); return; }
      var w = stage.clientWidth;
      if (w && lastW) { tx *= w / lastW; ty *= w / lastW; }
      if (w) lastW = w;
      apply();
    });

    // Porta al centro il punto (x, y) della foto e ingrandisce finché il raggio r
    // occupa circa un terzo del riquadro. Coordinate in pixel della foto.
    function focus(x, y, r) {
      var img = content.querySelector('img');
      if (k <= 1.001) measure();
      var b = box(24); // il riquadro più grande possibile
      var nw = img && img.naturalWidth ? img.naturalWidth : b.w0;
      var s = b.w0 / nw;
      glide();
      k = Math.min(maxZoom(), Math.max(1, Math.min(b.w, b.h) / (3 * Math.max(4, r) * s)));
      b = box(k);
      tx = b.w / 2 - x * s * k;
      ty = b.h / 2 - y * s * k;
      apply();
    }

    return { reset: reset, focus: focus, scale: function () { return k; } };
  }

  return { attachZoom: attachZoom };
});
