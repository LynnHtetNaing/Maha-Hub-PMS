/* Maha Hub home page: living network, tilt, count-up, live room board, reveals */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* header: solid after scroll, mobile menu */
  var hh = $('.hh');
  var sc = function () { if (hh) hh.classList.toggle('stuck', (window.scrollY || 0) > 20); };
  window.addEventListener('scroll', sc, { passive: true }); sc();
  var mb = $('.hm-menu');
  if (mb && hh) mb.addEventListener('click', function () { var o = hh.classList.toggle('open'); mb.setAttribute('aria-expanded', o ? 'true' : 'false'); });
  $$('.hn a').forEach(function (a) { a.addEventListener('click', function () { if (hh) hh.classList.remove('open'); }); });

  /* reveal on scroll */
  var rv = $$('.rv');
  rv.forEach(function (el, i) { el.style.setProperty('--d', i % 4); });
  if ('IntersectionObserver' in window && !calm) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: .12 });
    rv.forEach(function (el) { io.observe(el); });
  } else rv.forEach(function (el) { el.classList.add('in'); });

  /* count-up numbers */
  var cu = $$('[data-count]');
  var run = function (el) {
    var to = +el.getAttribute('data-count'), suf = el.getAttribute('data-suf') || '', t0 = null;
    if (calm) { el.textContent = to + suf; return; }
    var step = function (t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 1400); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))) + suf; if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { run(e.target); io2.unobserve(e.target); } }); }, { threshold: .5 });
    cu.forEach(function (el) { io2.observe(el); });
  } else cu.forEach(run);

  /* hero: 3D tilt that follows the pointer */
  var hero = $('.hero2'), bd = $('.bd');
  if (hero && bd && !calm) {
    hero.addEventListener('mousemove', function (e) {
      var r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      bd.style.transform = 'rotateX(' + (8 - y * 6) + 'deg) rotateY(' + (x * 8) + 'deg)';
    });
    hero.addEventListener('mouseleave', function () { bd.style.transform = ''; });
  }

  /* hero: living network of connected points (hotels, rooms, channels) that reacts to the pointer */
  var cv = $('#net');
  if (cv && cv.getContext && !calm) {
    var cx = cv.getContext('2d'), W = 0, H = 0, pts = [], mx = -999, my = -999, dpr = Math.min(window.devicePixelRatio || 1, 2), vis = true;
    var size = function () {
      var r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.max(26, Math.min(80, Math.round(W * H / 16000))); pts = [];
      for (var i = 0; i < n; i++) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, g: Math.random() < .14 });
    };
    size(); window.addEventListener('resize', size);
    hero.addEventListener('mousemove', function (e) { var r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    hero.addEventListener('mouseleave', function () { mx = my = -999; });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; }).observe(hero);
    var D = 130;
    var frame = function () {
      requestAnimationFrame(frame); if (!vis) return;
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i]; p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        var dx = p.x - mx, dy = p.y - my, d = Math.sqrt(dx * dx + dy * dy);
        if (d < 150) { p.x += dx / d * 1.2; p.y += dy / d * 1.2; }
        for (var j = i + 1; j < pts.length; j++) {
          var q = pts[j], ax = p.x - q.x, ay = p.y - q.y, dd = ax * ax + ay * ay;
          if (dd < D * D) { var a = 1 - Math.sqrt(dd) / D; cx.strokeStyle = 'rgba(54,211,155,' + (a * .35) + ')'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(q.x, q.y); cx.stroke(); }
        }
        cx.fillStyle = p.g ? 'rgba(243,214,140,.95)' : 'rgba(180,240,215,.75)';
        cx.beginPath(); cx.arc(p.x, p.y, p.g ? 2.8 : 1.7, 0, 6.283); cx.fill();
      }
    };
    frame();
  }

  /* live room board: rooms change state like a real front desk */
  var lb = $('#lb');
  if (lb) {
    var cells = [], st = ['', 'o', 'v', 'b'];
    for (var i = 0; i < 24; i++) { var s = document.createElement('span'); s.className = st[Math.floor(Math.random() * 4)]; lb.appendChild(s); cells.push(s); }
    if (!calm) setInterval(function () { var c = cells[Math.floor(Math.random() * cells.length)]; c.className = st[Math.floor(Math.random() * 4)]; }, 900);
  }
  /* live received counter */
  var rc = $('#rc');
  if (rc) {
    var v = 30610; var f = function () { rc.textContent = v.toLocaleString('en-US'); };
    f(); if (!calm) setInterval(function () { v += 150 + Math.floor(Math.random() * 900); f(); }, 2200);
  }
})();
