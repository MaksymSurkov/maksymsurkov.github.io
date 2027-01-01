/* ===========================================================
   STODOLA — motion engine (dependency-free, single ticker)
   =========================================================== */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isTouch = window.matchMedia('(hover: none)').matches || 'ontouchstart' in window;
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* ---- single master ticker ---- */
  var ticks = [];
  function onTick(fn) { ticks.push(fn); }
  var lastT = performance.now();
  function master(now) {
    var dt = Math.min((now - lastT) / 1000, 0.05); lastT = now;
    for (var i = 0; i < ticks.length; i++) ticks[i](dt, now);
    requestAnimationFrame(master);
  }

  /* ---------- scroll state (shared) ---------- */
  var scrollY = window.scrollY, lastY = scrollY, smoothVel = 0;
  function scrollState() {
    var nav = document.querySelector('.nav');
    var prog = document.querySelector('.scroll-progress');
    var maxCache = 0, resizeT;
    function recompute() { maxCache = document.documentElement.scrollHeight - window.innerHeight; }
    recompute();
    window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(recompute, 200); });
    document.addEventListener('scroll', function () {
      scrollY = window.scrollY;
      if (nav) nav.classList.toggle('nav--scrolled', scrollY > 40);
    }, { passive: true });
    if (nav) nav.classList.toggle('nav--scrolled', scrollY > 40);
    onTick(function () {
      var v = scrollY - lastY; lastY = scrollY;
      smoothVel = lerp(smoothVel, v, 0.1);
      if (prog) prog.style.transform = 'scaleX(' + clamp(maxCache > 0 ? scrollY / maxCache : 0, 0, 1) + ')';
    });
  }

  /* ---------- preloader (real progress: images, CSS backgrounds, fonts, window load; lazy photos load on scroll) ---------- */
  var PRELOAD_TIMEOUT = 15000; // never lock the visitor out if a resource hangs
  function pageImages() {
    var urls = {};
    function add(u) { if (u && !/^(data|blob):/i.test(u)) urls[new URL(u, document.baseURI).href] = 1; }
    document.querySelectorAll('img[src]:not([loading="lazy"])').forEach(function (el) { add(el.getAttribute('src')); });
    document.querySelectorAll('body *').forEach(function (el) {
      var bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none') return;
      var re = /url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/g, m;
      while ((m = re.exec(bg))) add(m[1] || m[2] || m[3]);
    });
    return Object.keys(urls);
  }
  function preloader() {
    var pl = document.querySelector('.preloader');
    if (!pl) { startHero(); return; }
    var num = pl.querySelector('.preloader__count');
    var bar = pl.querySelector('.preloader__bar-fill');
    var total = 0, loaded = 0, forced = false, shown = 0, last = performance.now();
    // each resource counts once, whether it loads or fails
    function track() {
      var settled = false; total++;
      return function () { if (!settled) { settled = true; loaded++; } };
    }
    pageImages().forEach(function (url) {
      var done = track(), img = new Image();
      img.onload = img.onerror = done;
      img.src = url;
    });
    if (document.fonts && document.fonts.ready) { var fontsDone = track(); document.fonts.ready.then(fontsDone, fontsDone); }
    var pageDone = track();
    if (document.readyState === 'complete') pageDone();
    else window.addEventListener('load', pageDone);
    setTimeout(function () { forced = true; }, PRELOAD_TIMEOUT);

    (function step(now) {
      var dt = Math.max(0, now - last) / 1000; last = now;
      var target = forced ? 1 : loaded / total;
      // ease towards the real value, never ahead of it
      shown = reduce ? target : lerp(shown, target, 1 - Math.exp(-dt * 8));
      if (target - shown < 0.004) shown = target;
      if (num) num.textContent = String(Math.floor(shown * 100)).padStart(3, '0');
      if (bar) bar.style.transform = 'scaleX(' + shown + ')';
      if (shown < 1) requestAnimationFrame(step);
      else {
        pl.classList.add('preloader--done');
        document.body.classList.add('page--loaded');
        setTimeout(function () { pl.style.display = 'none'; }, 900);
        startHero();
      }
    })(performance.now());
  }
  function startHero() {
    shinyWord();
    var els = [].slice.call(document.querySelectorAll('[data-hero]'));
    els.forEach(function (el) {
      var delay = parseFloat(el.getAttribute('data-hero')) || 0;
      if (reduce) { el.style.opacity = '1'; el.style.transform = 'none'; return; }
      var rise = el.matches('.hero__letter,.hero__vinyl') ? 46 : 16;
      var dur = 760;
      el.style.opacity = '0';
      el.style.transform = 'translateY(' + rise + 'px)';
      setTimeout(function () {
        var t0 = null;
        (function anim(now) {
          if (t0 === null) t0 = now;
          var p = clamp((now - t0) / dur, 0, 1);
          var e = 1 - Math.pow(1 - p, 3);
          el.style.opacity = e.toFixed(3);
          el.style.transform = 'translateY(' + ((1 - e) * rise).toFixed(2) + 'px)';
          if (p < 1) requestAnimationFrame(anim);
          else { el.style.opacity = '1'; el.style.transform = 'none'; }
        })(performance.now());
      }, delay);
    });
  }

  /* ---------- hero word shine: a spot of light that follows the cursor over the letters ---------- */
  function shinyWord() {
    var word = document.querySelector('.hero__title');
    if (!word || reduce) return;
    // each letter paints its own piece of the light, so it needs its offset in the word
    function measure() {
      word.querySelectorAll('.hero__letter,.hero__vinyl').forEach(function (el) {
        el.style.setProperty('--x', el.offsetLeft + 'px');
        el.style.setProperty('--y', el.offsetTop + 'px');
      });
    }
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measure, 200); });

    followLight(word);
  }
  // --gx/--gy = light position inside el (trails the cursor), --g = strength 0..1
  function followLight(el) {
    var over = false, mx = 0, my = 0, x = 0, y = 0, g = 0;
    function move(e) { mx = e.clientX; my = e.clientY; }
    el.addEventListener('pointerenter', function (e) { over = true; move(e); });
    el.addEventListener('pointermove', move);
    ['pointerleave', 'pointercancel'].forEach(function (t) { el.addEventListener(t, function () { over = false; }); });
    onTick(function () {
      if (!over && g === 0) return;
      var r = el.getBoundingClientRect(), k = g === 0 ? 1 : 0.25; // appear right at the cursor, then trail it
      x = lerp(x, mx - r.left, k); y = lerp(y, my - r.top, k);
      g = lerp(g, over ? 1 : 0, 0.12);
      if (!over && g < 0.005) g = 0;
      el.style.setProperty('--gx', x.toFixed(1) + 'px');
      el.style.setProperty('--gy', y.toFixed(1) + 'px');
      el.style.setProperty('--g', g.toFixed(3));
    });
  }

  /* ---------- custom cursor ---------- */
  function cursor() {
    if (isTouch) return;
    var cur = document.querySelector('.cursor');
    if (!cur) return;
    var ring = cur.querySelector('.cursor__ring');
    var dot = cur.querySelector('.cursor__dot');
    document.body.classList.add('page--custom-cursor');
    var mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
    document.addEventListener('mousemove', function (e) {
      mx = e.clientX; my = e.clientY;
      dot.style.transform = 'translate(' + mx + 'px,' + my + 'px)';
    });
    onTick(function () {
      rx = lerp(rx, mx, 0.18); ry = lerp(ry, my, 0.18);
      ring.style.transform = 'translate(' + rx + 'px,' + ry + 'px) translate(-50%,-50%)';
    });
    document.querySelectorAll('a,button,[data-cursor]').forEach(function (el) {
      el.addEventListener('mouseenter', function () {
        cur.classList.add('cursor--hover');
        var label = el.getAttribute('data-cursor');
        if (label && !(el.getAttribute('href') === '#top' && scrollY <= 40)) { ring.setAttribute('data-label', label); cur.classList.add('cursor--label'); }
      });
      el.addEventListener('mouseleave', function () {
        cur.classList.remove('cursor--hover', 'cursor--label');
        ring.removeAttribute('data-label');
      });
    });
    // "back to top" label is pointless at the top: drop it once a click on the logo has scrolled us there
    document.addEventListener('scroll', function () {
      if (window.scrollY > 40 || !document.querySelector('a[href="#top"][data-cursor]:hover')) return;
      cur.classList.remove('cursor--label');
      ring.removeAttribute('data-label');
    }, { passive: true });
    window.addEventListener('blur', function () { cur.classList.add('cursor--hidden'); });
    window.addEventListener('focus', function () { cur.classList.remove('cursor--hidden'); });
  }

  /* ---------- parallax (rect-based, no IO) ---------- */
  function parallax() {
    var states = [].slice.call(document.querySelectorAll('[data-parallax]')).map(function (el) {
      return { el: el, cur: 0, speed: parseFloat(el.getAttribute('data-parallax')) || 0.1 };
    });
    if (!states.length) return;
    onTick(function () {
      if (reduce) return;
      var vh = innerHeight;
      states.forEach(function (s) {
        var r = s.el.getBoundingClientRect();
        if (r.bottom < -120 || r.top > vh + 120) return;
        var off = (r.top + r.height / 2 - vh / 2) / vh;
        s.cur = lerp(s.cur, -off * s.speed * 100, 0.12);
        s.el.style.transform = 'translate3d(0,' + s.cur.toFixed(2) + 'px,0)';
      });
    });
  }

  /* ---------- reveal (JS-tweened, robust to frozen CSS transitions) ---------- */
  function tween(el, dur, apply, done) {
    var t0 = null;
    (function a(now) {
      if (t0 === null) t0 = now;
      var p = clamp((now - t0) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);
      apply(e);
      if (p < 1) requestAnimationFrame(a);
      else if (done) done();
    })(performance.now());
  }
  function reveal() {
    var items = [].slice.call(document.querySelectorAll('[data-reveal],[data-split]')).map(function (el) {
      return { el: el, shown: false };
    });
    function show(el) {
      var delay = parseFloat(el.getAttribute('data-reveal')) || 0;
      if (el.hasAttribute('data-split')) {
        var lines = [].slice.call(el.querySelectorAll('.split-line__inner'));
        el.style.opacity = '1';
        lines.forEach(function (ln, i) {
          setTimeout(function () {
            tween(ln, 950, function (e) { ln.style.transform = 'translateY(' + ((1 - e) * 110).toFixed(2) + '%)'; },
              function () { ln.style.transform = 'none'; });
          }, (reduce ? 0 : delay + i * 90));
        });
      } else {
        if (reduce) { el.style.opacity = '1'; return; }
        var hasPar = el.hasAttribute('data-parallax');
        if (!hasPar) el.style.transform = 'translateY(44px)';
        setTimeout(function () {
          tween(el, 1000, function (e) {
            el.style.opacity = e.toFixed(3);
            if (!hasPar) el.style.transform = 'translateY(' + ((1 - e) * 44).toFixed(2) + 'px)';
          }, function () { el.style.opacity = '1'; if (!hasPar) el.style.transform = ''; }); // empty, so :hover transforms work
        }, delay);
      }
    }
    function check() {
      var vh = innerHeight;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.shown) continue;
        var r = it.el.getBoundingClientRect();
        if (r.top < vh * 0.92 && r.bottom > -80) { it.shown = true; show(it.el); }
      }
    }
    var queued = false;
    function onScroll() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; check(); }); }
    document.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    check();
    [120, 400, 900, 1800].forEach(function (t) { setTimeout(check, t); });
    // ultimate fallback: poll from the rAF ticker (scroll events may not fire in some embeds)
    var fc = 0, allDone = false;
    onTick(function () {
      if (allDone) return;
      if (++fc % 6 !== 0) return;
      check();
      allDone = items.every(function (it) { return it.shown; });
    });
  }

  /* ---------- split lines ---------- */
  function splitLines() {
    document.querySelectorAll('[data-split]').forEach(function (el) {
      el.innerHTML = el.innerHTML.split(/<br\b[^>]*>/i).map(function (ln) {
        return '<span class="split-line"><span class="split-line__inner">' + ln + '</span></span>';
      }).join(' ');
    });
  }

  /* ---------- spinners (scroll-reactive) ---------- */
  function spinners() {
    if (reduce) return;
    var rots = [].slice.call(document.querySelectorAll('[data-spin]')).map(function (el) {
      return { el: el, r: Math.random() * 360, base: parseFloat(el.getAttribute('data-spin')) || 12 };
    });
    if (!rots.length) return;
    onTick(function (dt) {
      rots.forEach(function (s) {
        s.r = (s.r + dt * (360 / s.base) + smoothVel * 0.22) % 360;
        s.el.style.transform = 'rotate(' + s.r.toFixed(2) + 'deg)';
      });
    });
  }

  /* ---------- hero photo parallax (mouse + scroll) ---------- */
  function heroParallax() {
    if (reduce) return;
    var layers = [].slice.call(document.querySelectorAll('[data-mouse],[data-scroll]')).map(function (el) {
      return { el: el, mouse: parseFloat(el.getAttribute('data-mouse')) || 0, scroll: parseFloat(el.getAttribute('data-scroll')) || 0 };
    });
    if (!layers.length) return;
    var tx = 0, ty = 0, cx = 0, cy = 0, sy = scrollY;
    if (!isTouch) document.addEventListener('mousemove', function (e) {
      tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5;
    });
    onTick(function () {
      cx = lerp(cx, tx, 0.06); cy = lerp(cy, ty, 0.06);
      sy = lerp(sy, scrollY, 0.2);
      layers.forEach(function (l) {
        // capped at scrollY so the layer's top edge never enters the viewport
        var y = Math.max(0, Math.min(sy * l.scroll, scrollY));
        l.el.style.setProperty('--mx', (cx * l.mouse).toFixed(2) + 'px');
        l.el.style.setProperty('--my', (cy * l.mouse).toFixed(2) + 'px');
        l.el.style.setProperty('--sy', y.toFixed(2) + 'px');
      });
    });
  }

  /* ---------- magnetic ---------- */
  function magnetic() {
    if (isTouch) return;
    document.querySelectorAll('[data-magnetic]').forEach(function (el) {
      var strength = parseFloat(el.getAttribute('data-magnetic')) || 0.4;
      var x = 0, y = 0, tx = 0, ty = 0, raf = null;
      function loop() {
        x = lerp(x, tx, 0.2); y = lerp(y, ty, 0.2);
        el.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px)';
        if (Math.abs(x - tx) > 0.1 || Math.abs(y - ty) > 0.1) raf = requestAnimationFrame(loop); else raf = null;
      }
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        tx = (e.clientX - (r.left + r.width / 2)) * strength;
        ty = (e.clientY - (r.top + r.height / 2)) * strength;
        if (!raf) raf = requestAnimationFrame(loop);
      });
      el.addEventListener('mouseleave', function () { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(loop); });
    });
  }

  /* ---------- marquee (same markup API as the FLS template module, driven by the shared ticker) ---------- */
  function marquees() {
    document.querySelectorAll('[data-fls-marquee]').forEach(function (wrap) {
      var set = [].slice.call(wrap.children);
      if (!set.length) return;
      var speed = (parseFloat(wrap.getAttribute('data-fls-marquee-speed')) || 1000) / 10; // px per second
      var dir = wrap.getAttribute('data-fls-marquee-direction') === 'right' ? 1 : -1;
      var space = parseFloat(wrap.getAttribute('data-fls-marquee-space'));
      var byScroll = wrap.hasAttribute('data-fls-marquee-scroll');
      var inner = document.createElement('div');
      inner.className = 'marquee__track';
      if (!isNaN(space)) inner.style.gap = space + 'px';
      set.forEach(function (el) { inner.appendChild(el); });
      wrap.appendChild(inner);

      var discs = [], radius = 1, setW = 0, x = 0, angle = 0, flow = dir, held = false;
      function addSet() { set.forEach(function (el) { inner.appendChild(el.cloneNode(true)); }); }
      function build() {
        while (inner.children.length > set.length) inner.removeChild(inner.lastChild);
        addSet();
        // distance between an element and its clone = exact loop length, gaps included
        setW = inner.children[set.length].getBoundingClientRect().left - set[0].getBoundingClientRect().left;
        for (var filled = setW; setW > 0 && filled < wrap.clientWidth; filled += setW) addSet();
        discs = [].slice.call(inner.querySelectorAll('.marquee__disc'));
        radius = discs.length ? discs[0].offsetWidth / 2 || 1 : 1;
      }
      build();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);
      var width = innerWidth, rt;
      window.addEventListener('resize', function () {
        if (innerWidth === width) return;
        width = innerWidth; clearTimeout(rt); rt = setTimeout(build, 100);
      });
      if (reduce) return;
      if (!isTouch && wrap.hasAttribute('data-fls-marquee-pause')) {
        wrap.addEventListener('mouseenter', function () { held = true; });
        wrap.addEventListener('mouseleave', function () { held = false; });
      }
      onTick(function (dt) {
        var r = wrap.getBoundingClientRect();
        if (!setW || r.bottom < 0 || r.top > innerHeight) return;
        if (byScroll && Math.abs(smoothVel) > 0.5) dir = smoothVel > 0 ? -1 : 1; // down → left, up → right
        flow = lerp(flow, held ? 0 : dir, 1 - Math.exp(-dt * 5)); // eases through stops and turns, like a record under a finger
        var step = (speed + Math.abs(smoothVel) * 4) * flow * dt;
        x = (x + step) % setW; if (x > 0) x -= setW;
        angle = (angle + step / radius) % (Math.PI * 2); // discs roll along with the line
        inner.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
        for (var i = 0; i < discs.length; i++) discs[i].style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
      });
    });
  }

  /* ---------- photos behind the line: slow crossfade + light under the cursor ---------- */
  function marqueePhotos() {
    var box = document.querySelector('.marquee');
    if (!box || reduce) return;
    followLight(box);
    var shots = [].slice.call(box.querySelectorAll('.marquee__photo--active')), cur = 0;
    function loadRest() {
      box.querySelectorAll('.marquee__photo[data-bg]').forEach(function (el) {
        var img = new Image(), url = el.getAttribute('data-bg');
        img.onload = function () { el.style.backgroundImage = 'url("' + url + '")'; shots.push(el); };
        img.src = url;
      });
    }
    if (document.readyState === 'complete') loadRest(); else window.addEventListener('load', loadRest);
    setInterval(function () {
      var r = box.getBoundingClientRect();
      if (shots.length < 2 || r.bottom < 0 || r.top > innerHeight) return;
      shots.forEach(function (el) { el.classList.remove('marquee__photo--prev'); });
      shots[cur].classList.replace('marquee__photo--active', 'marquee__photo--prev');
      cur = (cur + 1) % shots.length;
      shots[cur].classList.add('marquee__photo--active');
    }, 5000);
  }

  /* ---------- audio players + waveform (idle = static) ---------- */
  function players() {
    var stopCurrent = null;
    [].slice.call(document.querySelectorAll('.track')).forEach(function (tr) {
      var canvas = tr.querySelector('.track__wave');
      var btn = tr.querySelector('.track__button');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      var bars = 56, heights = [], playing = false, t = Math.random() * 100, needIdle = true;
      for (var i = 0; i < bars; i++) heights.push(Math.random());
      function resize() {
        var r = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, r.width * devicePixelRatio);
        canvas.height = Math.max(1, r.height * devicePixelRatio);
        needIdle = true;
      }
      resize();
      var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 200); });
      function frame(w, h, animate) {
        ctx.clearRect(0, 0, w, h);
        var bw = w / bars;
        for (var i = 0; i < bars; i++) {
          var amp = animate ? (0.32 + 0.68 * Math.abs(Math.sin(t * 0.06 + i * 0.5) * Math.cos(t * 0.03 + i)))
                            : (0.1 + heights[i] * 0.12);
          var bh = amp * h * 0.9;
          ctx.fillStyle = animate ? 'rgba(255,255,255,' + (0.45 + heights[i] * 0.55) + ')' : 'rgba(255,255,255,0.16)';
          ctx.fillRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, bh);
        }
      }
      onTick(function () {
        if (canvas.width <= 1 || needIdle) {
          var r = canvas.getBoundingClientRect();
          if (r.width > 0 && (canvas.width <= 1 || Math.abs(canvas.width - r.width * devicePixelRatio) > 2)) {
            canvas.width = Math.max(1, r.width * devicePixelRatio);
            canvas.height = Math.max(1, r.height * devicePixelRatio);
            needIdle = true;
          }
        }
        if (canvas.width <= 1) return;
        if (playing) { t += 1; frame(canvas.width, canvas.height, true); }
        else if (needIdle) { frame(canvas.width, canvas.height, false); needIdle = false; }
      });
      if (btn) btn.addEventListener('click', function (e) {
        e.preventDefault();
        if (tr.classList.contains('track--soon')) return;
        if (stopCurrent && stopCurrent !== stop) stopCurrent();
        setPlaying(!playing);
        stopCurrent = playing ? stop : null;
      });
      function stop() { setPlaying(false); }
      function setPlaying(on) {
        playing = on; needIdle = true;
        tr.classList.toggle('track--playing', on);
        btn.setAttribute('aria-label', (on ? 'Pozastavit ' : 'Přehrát ') + btn.getAttribute('data-title'));
      }
    });
  }

  /* ---------- nav / mobile / active ---------- */
  function nav() {
    var bar = document.querySelector('.nav'), burger = document.querySelector('.burger'), menu = document.querySelector('.mobile-menu');
    if (bar && burger && menu) {
      function setMenu(open) {
        if (open) menu.scrollTop = 0;
        // the page scrollbar disappears while the menu is open: keep its width so nothing jumps
        if (open !== document.body.classList.contains('page--menu-open')) {
          var gap = open ? window.innerWidth - document.body.offsetWidth + 'px' : '';
          document.body.style.paddingRight = gap;
          bar.style.right = gap;
        }
        burger.classList.toggle('burger--open', open);
        burger.setAttribute('aria-expanded', open);
        menu.classList.toggle('mobile-menu--open', open);
        document.body.classList.toggle('page--menu-open', open);
        document.querySelectorAll('.page__main,.footer').forEach(function (el) { el.inert = open; }); // keeps Tab inside the menu
      }
      function close() { setMenu(false); }
      burger.addEventListener('click', function () { setMenu(!menu.classList.contains('mobile-menu--open')); });
      menu.querySelectorAll('.mobile-menu__link').forEach(function (a) { a.addEventListener('click', close); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('mobile-menu--open')) { close(); burger.focus(); } });
      window.matchMedia('(min-width:1025px)').addEventListener('change', function (e) { if (e.matches) close(); });
    }
    var links = [].slice.call(document.querySelectorAll('.nav__link')).map(function (a) {
      return { a: a, sec: document.getElementById(a.getAttribute('href').replace('#', '')) };
    }).filter(function (m) { return m.sec; });
    if (links.length) {
      function updateActive() {
        var y = scrollY + innerHeight * 0.42, cur = null;
        links.forEach(function (m) { if (m.sec.offsetTop <= y) cur = m; });
        links.forEach(function (m) {
          m.a.classList.toggle('nav__link--active', m === cur);
          if (m === cur) m.a.setAttribute('aria-current', 'true'); else m.a.removeAttribute('aria-current');
        });
      }
      var q = false;
      document.addEventListener('scroll', function () { if (q) return; q = true; requestAnimationFrame(function () { q = false; updateActive(); }); }, { passive: true });
      updateActive();
    }
  }

  /* ---------- footer year ---------- */
  function footerYear() {
    var el = document.querySelector('.footer__year');
    if (el) el.textContent = new Date().getFullYear();
  }

  /* ---------- placeholder links (href="#") must not throw the page to the top ---------- */
  function placeholderLinks() {
    document.addEventListener('click', function (e) {
      if (e.target.closest('a[href="#"]')) e.preventDefault();
    });
  }

  function init() {
    footerYear();
    placeholderLinks();
    splitLines();
    scrollState();
    cursor();
    parallax();
    reveal();
    spinners();
    heroParallax();
    magnetic();
    marquees();
    marqueePhotos();
    players();
    nav();
    requestAnimationFrame(master);
    preloader();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
