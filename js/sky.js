// Night sky behind the home page headline.
//  - background: faint twinkling stars, and every few seconds a small
//    shooting star streaking down to the left
//  - main event: a big anime-style sparkle, drawn in ASCII characters, that
//    pops in, swells and twinkles, winds up, then shoots off into the distance
//    trailing glitter and ends in a tiny glint. It plays shortly after the
//    page opens, then every ~15-20s.
// The sparkle is painted in white into a tiny offscreen buffer, one pixel per
// character cell; each cell's brightness then picks a character. Its rays are
// laid over the top as line characters (| - / \) that follow their angle.
(function () {
  var canvas = document.querySelector('.sky');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var w = 0, h = 0, dpr = 1;
  var stars = [], shooters = [];
  var clock = 0, nextShot = 0.8, nextStar = 1.2, star = null;
  var last = 0, raf = 0, onScreen = true;
  var ink = [237, 237, 238], light = false;
  var buf = document.createElement('canvas');
  var bctx = buf.getContext('2d', { willReadFrequently: true });
  var CW = 6, CH = 10, cols = 0, rows = 0, FONT = '';
  var RAMP = ' .:-=+*#%@';

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  function readInk() {
    var hex = getComputedStyle(root).getPropertyValue('--bright').trim().replace('#', '');
    if (hex.length === 6) ink = [0, 2, 4].map(function (i) { return parseInt(hex.substr(i, 2), 16); });
    light = root.dataset.theme === 'light';
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a, 0, 1) + ')'; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // character grid for the ASCII star (smaller characters on phones)
    var fs = w < 600 ? 8 : 10;
    CW = fs * .6; CH = fs; FONT = fs + "px 'IBM Plex Mono', ui-monospace, Menlo, monospace";
    cols = Math.ceil(w / CW); rows = Math.ceil(h / CH);
    buf.width = cols; buf.height = rows;
    stars = [];
    var n = Math.round(w * h / 7000);
    for (var i = 0; i < n; i++) {
      stars.push({ x: Math.random() * w, y: Math.random() * h, r: rand(.35, 1.15),
                   a: rand(.2, .65), sp: rand(.4, 1.6), ph: rand(0, 6.3) });
    }
    if (still) draw();
  }

  /* ---------- background: small shooting stars ---------- */

  function shoot() {
    var ang = rand(.78, .86) * Math.PI;              // down and to the left
    shooters.push({
      x: rand(.35, 1.05) * w, y: rand(-.05, .35) * h,
      vx: Math.cos(ang), vy: Math.sin(ang),
      speed: rand(650, 1000), len: rand(90, 170),
      age: 0, life: rand(.7, 1.1)
    });
  }

  function drawBackground() {
    // on the cream background the stars are dark ink, a touch bigger
    var k = light ? 1.15 : 1, grow = light ? .25 : 0;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = still ? 1 : .6 + .4 * Math.sin(clock * s.sp + s.ph);
      ctx.fillStyle = rgba(ink, s.a * tw * k);
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r + grow, 0, 6.283); ctx.fill();
    }
    for (var j = 0; j < shooters.length; j++) {
      var m = shooters[j];
      var fade = Math.sin(Math.PI * m.age / m.life);  // in, then out
      var d = m.speed * m.age;
      var hx = m.x + m.vx * d, hy = m.y + m.vy * d;
      var tail = m.len * (.4 + .6 * fade);
      var tx = hx - m.vx * tail, ty = hy - m.vy * tail;
      var g = ctx.createLinearGradient(hx, hy, tx, ty);
      g.addColorStop(0, rgba(ink, .9 * fade));
      g.addColorStop(1, rgba(ink, 0));
      ctx.strokeStyle = g; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = rgba(ink, fade);
      ctx.beginPath(); ctx.arc(hx, hy, 1.4, 0, 6.283); ctx.fill();
    }
  }

  /* ---------- main event: the big sparkle ---------- */

  // timeline, in seconds from the start of the event
  var GROW = .9, TWINKLE = 2.6, WINDUP = 2.95, LAUNCH = 4.05, PING = 4.5, END = 5.4;

  function easeOutBack(p) { var c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }

  function newStar() {
    // to the right of the headline; on phones, in the gap above it
    var narrow = w < 600;
    var x = w * (narrow ? rand(.82, .88) : rand(.76, .84));
    var y = narrow ? rand(38, 48) : clamp(h * rand(.22, .3), 70, 150);
    var travel = Math.min(w * .55, 620);
    return {
      t: 0, x: x, y: y, seed: rand(0, 1000),
      r: clamp(w * .036, 20, 44),
      // flight: up over the headline, then away to the left (quadratic curve)
      cx: x - travel * .25, cy: 12, ex: x - travel, ey: y * .3
    };
  }

  // deterministic "random" per star, so every frame agrees with the last
  function rnd(s, i, k) { var v = Math.sin(i * 127.1 + k * 311.7 + s.seed) * 43758.5453; return v - Math.floor(v); }

  function flight(s, p) {          // position along the flight path, p in 0..1
    var u = easeOutCubic(p), a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    var bx = s.x + 10, by = s.y + 6;   // wound back a little before launching
    return { x: a * bx + b * s.cx + c * s.ex, y: a * by + b * s.cy + c * s.ey };
  }
  function scaleAt(t) {
    if (t < GROW) return Math.max(0, easeOutBack(t / GROW));
    if (t < TWINKLE) {
      var q = t - GROW;
      return 1 + .07 * Math.sin(q * 9) + .22 * Math.pow(Math.max(0, Math.sin(q * 3.7 - 1)), 10);
    }
    if (t < WINDUP) { var p = (t - TWINKLE) / (WINDUP - TWINKLE); return 1 - .32 * p * p; }
    if (t < LAUNCH) { var f = (t - WINDUP) / (LAUNCH - WINDUP); return .68 * Math.pow(1 - f, 1.5) + .03; }
    return 0;
  }
  function posAt(s, t) {
    if (t < TWINKLE) return { x: s.x, y: s.y + Math.sin(t * 2.2) * 1.5 };
    if (t < WINDUP) { var p = (t - TWINKLE) / (WINDUP - TWINKLE); return { x: s.x + 10 * p, y: s.y + 6 * p }; }
    return flight(s, clamp((t - WINDUP) / (LAUNCH - WINDUP), 0, 1));
  }

  // four-pointed anime sparkle: long points, deeply curved sides
  function sparkle(x, y, R, rot, core, tint, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    var k = R * .09;
    ctx.beginPath(); ctx.moveTo(0, -R);
    ctx.quadraticCurveTo(k, -k, R, 0); ctx.quadraticCurveTo(k, k, 0, R);
    ctx.quadraticCurveTo(-k, k, -R, 0); ctx.quadraticCurveTo(-k, -k, 0, -R);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, rgba(core, a)); g.addColorStop(.4, rgba(core, a * .9));
    g.addColorStop(1, rgba(tint, a * .55));
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
  }
  function glow(x, y, R, tint, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, rgba(tint, a)); g.addColorStop(.35, rgba(tint, a * .35)); g.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 6.283); ctx.fill();
  }
  // a filled band through the points, as wide as each point's w, fading to the tail
  function ribbon(pts, k, c, a) {
    var L = [], Rt = [];
    for (var i = 0; i < pts.length; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      var dx = p1.x - p0.x, dy = p1.y - p0.y, d = Math.hypot(dx, dy) || 1;
      var nx = -dy / d * pts[i].w * k / 2, ny = dx / d * pts[i].w * k / 2;
      L.push([pts[i].x + nx, pts[i].y + ny]); Rt.push([pts[i].x - nx, pts[i].y - ny]);
    }
    var head = pts[0], tail = pts[pts.length - 1];
    var g = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.beginPath();
    ctx.arc(head.x, head.y, head.w * k / 2, 0, 6.283);   // round nose
    ctx.moveTo(L[0][0], L[0][1]);
    for (i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]);
    for (i = Rt.length - 1; i >= 0; i--) ctx.lineTo(Rt[i][0], Rt[i][1]);
    ctx.fill();
  }

  // paints the sparkle as brightness (white on black) into whatever ctx is
  // current: the ASCII buffer. Thin parts are drawn thicker than they look so
  // they still fill enough of a character cell to show.
  function drawStar(s) {
    var t = s.t, R = s.r;
    var core = [255, 255, 255], tint = [200, 200, 200], hot = core;
    s.rays = [];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // glitter shed along the flight
    for (var i = 0; ; i++) {
      var te = WINDUP + i * .016;
      if (te >= LAUNCH) break;
      var age = t - te, life = .7 + .6 * rnd(s, i, 4);
      if (age < 0 || age > life) continue;
      var e = posAt(s, te), sc = scaleAt(te) / .68;
      var px = e.x + (rnd(s, i, 5) - .5) * 70 * age;
      var py = e.y + (rnd(s, i, 6) - .5) * 50 * age + 22 * age * age;
      var fa = (1 - age / life) * (.55 + .45 * Math.sin(age * 28 + i));
      var size = (3 + 5 * rnd(s, i, 7)) * (.4 + .6 * sc);
      if (i % 3 === 0) sparkle(px, py, size * 2.4, 0, core, tint, fa);
      else { ctx.fillStyle = rgba(i % 2 ? hot : tint, fa); ctx.beginPath(); ctx.arc(px, py, size * .55, 0, 6.283); ctx.fill(); }
    }

    // the streak behind it while it flies: one smooth tapered ribbon
    if (t > WINDUP && t < LAUNCH + .3) {
      var fadeOut = t > LAUNCH ? 1 - (t - LAUNCH) / .3 : 1;
      var head = Math.min(t, LAUNCH), N = 30, pts = [];
      for (var k = 0; k <= N; k++) {
        var tk = head - k * .012;
        if (tk < WINDUP) break;
        var pk = posAt(s, tk);
        pk.w = (R * .4 * scaleAt(tk) / .68 + 4) * (1 - k / N);
        pts.push(pk);
      }
      if (pts.length > 2) {
        ribbon(pts, 2.8, tint, .3 * fadeOut);
        ribbon(pts, 1, hot, .85 * fadeOut);
      }
    }

    // the star itself
    var sc2 = scaleAt(t);
    if (sc2 > 0) {
      var p = posAt(s, t), r = R * sc2;
      var rot = t < GROW ? -1.1 * (1 - easeOutCubic(t / GROW))
              : t < WINDUP ? .12 * Math.sin(t * 1.3)
              : .12 * Math.sin(WINDUP * 1.3) + 3 * (t - WINDUP);
      var flick = .75 + .25 * Math.sin(t * 13) * Math.sin(t * 7.1 + 1);
      var windFlash = t > TWINKLE && t < WINDUP + .1 ? .35 : 0;

      glow(p.x, p.y, r * 2.2, tint, .16 + windFlash * .6);
      var main = r * 3.4 * flick, diag = r * 1.7 * (1.75 - flick);
      s.rays.push({ x: p.x, y: p.y, ang: rot, len: main, a: 1 },
                  { x: p.x, y: p.y, ang: rot + Math.PI / 2, len: main, a: 1 },
                  { x: p.x, y: p.y, ang: rot + Math.PI / 4, len: diag, a: .7 },
                  { x: p.x, y: p.y, ang: rot - Math.PI / 4, len: diag, a: .7 });
      sparkle(p.x, p.y, r * .55, rot + Math.PI / 4, core, tint, .7);
      sparkle(p.x, p.y, r, rot, core, tint, 1);
    }

    // pop ring as it appears
    if (t > .2 && t < .85) {
      var q = (t - .2) / .65;
      ctx.strokeStyle = rgba(tint, .8 * (1 - q)); ctx.lineWidth = CH * (1 - q * .6);
      ctx.beginPath(); ctx.arc(s.x, s.y, R * (.6 + 3.2 * easeOutCubic(q)), 0, 6.283); ctx.stroke();
    }

    // little sparkles popping around it while it twinkles
    for (var j = 0; ; j++) {
      var tj = .55 + j * .12;
      if (tj > TWINKLE - .3) break;
      var qa = (t - tj) / .5;
      if (qa < 0 || qa > 1) continue;
      var ang = rnd(s, j, 1) * 6.283, dist = R * (1.5 + 1.9 * rnd(s, j, 2));
      sparkle(s.x + Math.cos(ang) * dist, s.y + Math.sin(ang) * dist,
              R * (.22 + .22 * rnd(s, j, 3)) * Math.sin(Math.PI * qa), 0, core, tint, 1);
    }

    // a tiny glint where it vanishes
    if (t > LAUNCH - .05 && t < PING) {
      var qp = (t - LAUNCH + .05) / (PING - LAUNCH + .05), end = posAt(s, LAUNCH);
      var pr = R * .7 * Math.sin(Math.PI * qp);
      glow(end.x, end.y, pr * 2, tint, .4);
      sparkle(end.x, end.y, pr * .6, 0, core, tint, 1);
      s.rays.push({ x: end.x, y: end.y, ang: 0, len: pr * 2, a: 1 },
                  { x: end.x, y: end.y, ang: Math.PI / 2, len: pr * 2, a: 1 });
    }

    ctx.restore();
  }

  /* ---------- loop ---------- */

  // turn the buffer into characters on the page. A little noise per cell,
  // changing about 12 times a second, makes the edges shimmer.
  var LINE = ['-', '\\', '|', '/'];   // a ray's character by its angle (y points down)
  function drawAscii(s) {
    var data = bctx.getImageData(0, 0, cols, rows).data;
    var tick = Math.floor(clock * 12), n = RAMP.length;
    var vals = new Float32Array(cols * rows), chars = new Array(cols * rows);
    for (var i = 0; i < cols * rows; i++) {
      var v = data[i * 4] / 255;
      if (v < .04) continue;
      var nz = Math.sin((i % cols) * 12.9898 + Math.floor(i / cols) * 78.233 + tick * 37.719) * 43758.5453;
      v = clamp(Math.pow(v, .75) + (nz - Math.floor(nz) - .5) * .14, 0, 1);
      var ci = Math.min(n - 1, Math.floor(v * n));
      if (ci < 1) continue;
      vals[i] = v; chars[i] = RAMP[ci];
    }
    // rays: walk each one cell by cell, brightest at the centre
    for (var k = 0; k < s.rays.length; k++) {
      var ry = s.rays[k], ang = ((ry.ang % Math.PI) + Math.PI) % Math.PI;
      var ch = LINE[Math.round(ang / (Math.PI / 4)) % 4];
      // one cell per step along whichever axis it crosses faster
      var dx = Math.cos(ry.ang), dy = Math.sin(ry.ang);
      var step = 1 / Math.max(Math.abs(dx) / CW, Math.abs(dy) / CH);
      for (var d = -ry.len; d <= ry.len; d += step) {
        var cx = Math.floor((ry.x + dx * d) / CW), cy = Math.floor((ry.y + dy * d) / CH);
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
        var j = cy * cols + cx, rv = ry.a * Math.pow(1 - Math.abs(d) / ry.len, .6);
        if (rv > .12 && rv > vals[j] * .9 && vals[j] < .8) { vals[j] = Math.max(rv, vals[j]); chars[j] = ch; }
      }
    }
    var groups = [[], [], []];
    for (i = 0; i < cols * rows; i++) {
      if (!chars[i]) continue;
      groups[vals[i] > .78 ? 2 : vals[i] > .42 ? 1 : 0].push(i % cols, Math.floor(i / cols), chars[i]);
    }
    // dark mode: white core, gold edges. light mode: amber, deepest at the core
    var colors = light
      ? ['rgba(232,146,0,.75)', 'rgb(222,128,0)', 'rgb(186,96,0)']
      : ['rgba(255,214,140,.7)', 'rgb(255,228,176)', 'rgb(255,255,255)'];
    ctx.font = FONT; ctx.textBaseline = 'top';
    for (var gi = 0; gi < 3; gi++) {
      var g = groups[gi];
      ctx.fillStyle = colors[gi];
      for (var q = 0; q < g.length; q += 3) ctx.fillText(g[q + 2], g[q] * CW, g[q + 1] * CH);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    drawBackground();
    if (star) {
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.fillStyle = '#000'; bctx.fillRect(0, 0, cols, rows);
      bctx.setTransform(1 / CW, 0, 0, 1 / CH, 0, 0);   // page coordinates → cells
      var page = ctx; ctx = bctx;
      drawStar(star);
      ctx = page;
      drawAscii(star);
    }
  }

  function frame(now) {
    var dt = Math.min((now - (last || now)) / 1000, .05);
    last = now; clock += dt;
    if (clock >= nextShot) { shoot(); nextShot = clock + rand(1.8, 5); }
    for (var i = shooters.length - 1; i >= 0; i--) {
      shooters[i].age += dt;
      if (shooters[i].age >= shooters[i].life) shooters.splice(i, 1);
    }
    if (!star && clock >= nextStar) star = newStar();
    if (star) {
      star.t += dt;
      if (star.t > END) { star = null; nextStar = clock + rand(14, 20); }
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf && !still && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  readInk();
  resize();
  window.addEventListener('resize', resize);
  new MutationObserver(function () { readInk(); if (still) draw(); })
    .observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { onScreen = e[0].isIntersecting; onScreen ? start() : stop(); })
      .observe(canvas);
  }
  start();
})();
