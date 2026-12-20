// Night sky behind the home page headline, drawn in ASCII characters on one
// shared character grid.
//  - background: twinkling stars (. + *) and, every few seconds, a small
//    shooting star streaking down to the left. Below the horizon, a strip of
//    ground: still specks and a few glints that come and go.
//  - the sky scrolls at half speed (parallax), so the page rises over it
//  - main event: a big hollow four-pointed sparkle that pops in at the bottom
//    right, swells and twinkles, winds up, then shoots off up and to the left
//    into the distance trailing glitter, and ends in a tiny glint. It plays
//    shortly after the page opens, then every ~10s.
// The sparkle's soft parts (glow, trail, glitter) are painted in white into a
// tiny offscreen buffer, one pixel per character cell, and each cell's
// brightness picks a character from RAMP. Its crisp parts (outline, rays,
// little twinkles) are walked cell by cell as line characters (- \ | /) that
// follow their angle.
(function () {
  var canvas = document.querySelector('.sky');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var withStar = canvas.dataset.star !== 'off';   // subpages: background only
  var hero = canvas.parentElement;
  // the canvas runs GROUND px past the horizon (see .sky in styles.css)
  var GROUND = 56;
  function H() { return h - GROUND; }             // the horizon's y
  var groundDots = [], glints = [];

  var w = 0, h = 0, dpr = 1;
  var stars = [], shooters = [];
  var clock = 0, nextShot = 0.8, nextStar = 1.2, star = null;
  var last = 0, raf = 0, onScreen = true;
  var ink = [237, 237, 238], light = false;

  // the character grid, and the buffer the soft parts are painted into
  var CW = 6, CH = 10, cols = 0, rows = 0, FONT = '';
  var vals, chars, kinds;           // per cell: brightness, character, layer
  var BG = 1, STAR = 2;             // layers: the big star wins over the sky
  var buf = document.createElement('canvas');
  var bctx = buf.getContext('2d', { willReadFrequently: true });
  var RAMP = ' .:-=+*#%@';
  var LINE = ['-', '\\', '|', '/'];  // by angle, in 45° steps (y points down)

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
    var fs = w < 600 ? 6 : 7;       // small characters, like a dithered image
    CW = fs * .6; CH = fs; FONT = fs + "px 'IBM Plex Mono', ui-monospace, Menlo, monospace";
    cols = Math.ceil(w / CW); rows = Math.ceil(h / CH);
    buf.width = cols; buf.height = rows;
    vals = new Float32Array(cols * rows); chars = new Array(cols * rows); kinds = new Uint8Array(cols * rows);
    stars = [];
    var n = Math.round(w * h / 6000);
    for (var i = 0; i < n; i++) {
      stars.push({ x: Math.random() * w, y: Math.random() * h,
                   a: Math.pow(Math.random(), 1.6) * .55 + .18, sp: rand(.4, 1.6), ph: rand(0, 6.3) });
    }
    groundDots = []; glints = [];
    for (var g = 0; g < Math.round(w / 12); g++)
      groundDots.push({ x: rand(0, w), d: Math.pow(Math.random(), 1.4), ch: ".,'`"[Math.floor(rand(0, 4))] });
    for (g = 0; g < Math.round(w / 70); g++)
      glints.push({ x: rand(0, w), d: rand(.05, .6), sp: rand(.6, 1.6), ph: rand(0, 6.3) });
    draw();                         // resizing clears the canvas: refill it now
  }

  /* ---------- the grid ---------- */

  // put a character in a cell; the big star beats the sky, and within a layer
  // the brighter mark wins (lines don't cut into the star's solid core)
  function put(cx, cy, ch, v, kind, line) {
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows || v < .1) return;
    var i = cy * cols + cx, k = kinds[i];
    if (k > kind) return;
    if (k === kind && (line ? (v <= vals[i] * .9 || vals[i] >= .8) : v <= vals[i])) return;
    vals[i] = k === kind ? Math.max(v, vals[i]) : v;
    chars[i] = ch; kinds[i] = kind;
  }
  // While the big star draws, its crisp parts wait in this queue so they land
  // on the grid after its soft parts (and so on top of them).
  var queue = null;
  function seg() { if (queue) queue.push([lineNow, arguments]); else lineNow.apply(null, arguments); }
  function dot() { if (queue) queue.push([dotNow, arguments]); else dotNow.apply(null, arguments); }

  // a straight line of characters, one cell per step, fading from v0 to v1
  function lineNow(x0, y0, x1, y1, v0, v1, kind, dotted) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 1) return;
    var ux = dx / len, uy = dy / len;
    var ang = ((Math.atan2(dy, dx) % Math.PI) + Math.PI) % Math.PI;
    var ch = LINE[Math.round(ang / (Math.PI / 4)) % 4];
    var step = 1 / Math.max(Math.abs(ux) / CW, Math.abs(uy) / CH);
    for (var d = 0, n = 0; d <= len; d += step, n++) {
      if (dotted && n % 2) continue;
      var v = v0 + (v1 - v0) * Math.pow(d / len, 1.4);
      put(Math.floor((x0 + ux * d) / CW), Math.floor((y0 + uy * d) / CH), ch, v, kind, true);
    }
  }
  function dotNow(x, y, ch, v, kind) { put(Math.floor(x / CW), Math.floor(y / CH), ch, v, kind, true); }

  /* ---------- background ---------- */

  function shoot() {
    var ang = rand(.78, .86) * Math.PI;              // down and to the left
    shooters.push({
      x: rand(.35, 1.05) * w, y: rand(-.05, .35) * h,
      vx: Math.cos(ang), vy: Math.sin(ang),
      speed: rand(650, 1000), len: rand(90, 170),
      age: 0, life: rand(.7, 1.1)
    });
  }

  // the sky thins out toward the horizon: full strength in the top half,
  // fading to nothing at the bottom edge
  function nearHorizon(y) { return clamp((H() - y) / (H() * .5), 0, 1); }

  function plotBackground() {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var b = s.a * nearHorizon(s.y) * (still ? 1 : .55 + .45 * Math.sin(clock * s.sp + s.ph));
      dot(s.x, s.y, b > .56 ? '*' : b > .42 ? '+' : '.', b, BG);
    }
    for (var j = 0; j < shooters.length; j++) {
      var m = shooters[j];
      var d = m.speed * m.age;
      var hx = m.x + m.vx * d, hy = m.y + m.vy * d;
      var fade = Math.sin(Math.PI * m.age / m.life) * nearHorizon(hy);  // in, then out
      var tail = m.len * (.4 + .6 * fade);
      seg(hx, hy, hx - m.vx * tail, hy - m.vy * tail, .9 * fade, 0, BG);
      dot(hx, hy, '*', fade, BG);
    }
    // the ground: specks fading with depth, and glints that come and go.
    // They belong to the horizon glow, so they go when it's switched off.
    if (root.dataset.glow === 'off') return;
    var HZ = H(), deep = GROUND - 9;
    for (var g = 0; g < groundDots.length; g++) {
      var gd = groundDots[g];
      dot(gd.x, HZ + 5 + gd.d * deep, gd.ch, .4 * (1 - gd.d) + .12, BG);
    }
    for (g = 0; g < glints.length; g++) {
      var gl = glints[g], gb = still ? 0 : Math.max(0, Math.sin(clock * gl.sp + gl.ph));
      if (gb > .3) seg(gl.x - 6, HZ + 5 + gl.d * deep, gl.x + 6, HZ + 5 + gl.d * deep, .5 * gb, .5 * gb, BG);
    }
  }

  /* ---------- main event: the big sparkle ---------- */

  // timeline, in seconds from the start of the event
  var GROW = .9, TWINKLE = 2.6, WINDUP = 2.95, LAUNCH = 4.05, PING = 4.5, END = 5.4;

  function easeOutBack(p) { var c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }

  function newStar() {
    var narrow = w < 600;
    // it shines at the bottom right of the intro...
    var r = clamp(w * .05, 26, 60);          // while it shines
    // far enough in that its side rays (up to ~3.7r long as they flicker)
    // are mostly on screen
    var x = Math.min(w * (narrow ? rand(.76, .8) : rand(.84, .87)), w - r * 2.7);
    // low in the sky, with room above it for its longest ray (its lower ray
    // can reach down into the ground)
    var y = Math.max(r * 3.8 + 8, Math.min(H() * rand(.62, .68), h - r * 3.6));
    // on wider screens the headline's second line reaches the column's right
    // edge, so the star sits in the gap between the headline and the facts
    var head = hero.querySelector('.headline'), facts = hero.querySelector('.facts');
    if (!narrow && head && facts) {
      var top = canvas.getBoundingClientRect().top;
      y = (head.getBoundingClientRect().bottom + facts.getBoundingClientRect().top) / 2 - top;
    }
    // ...and vanishes up past the headline, to the left: on phones in the gap
    // above the headline, on wider screens a little above its first line
    var travel = Math.min(w * .55, 620);
    var ex = w * (narrow ? rand(.82, .88) : rand(.78, .84)) - travel;
    var ey = (narrow ? rand(40, 50) : clamp(h * rand(.34, .4), 120, 200)) * .3;
    var fly = clamp(w * .036, 20, 44);       // once it takes off
    return {
      t: 0, x: x, y: y, seed: rand(0, 1000), r: r, fly: fly, K: fly / r,
      // flight: a curve that climbs, then sweeps left, staying below the top
      cx: x - (x - ex) * .15, cy: ey + (narrow ? 12 : 28), ex: ex, ey: ey
    };
  }

  // deterministic "random" per star, so every frame agrees with the last
  function rnd(s, i, k) { var v = Math.sin(i * 127.1 + k * 311.7 + s.seed) * 43758.5453; return v - Math.floor(v); }

  function flight(s, p) {          // position along the flight path, p in 0..1
    var u = easeOutCubic(p), a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    var bx = s.x + 10, by = s.y + 6;   // wound back a little before launching
    return { x: a * bx + b * s.cx + c * s.ex, y: a * by + b * s.cy + c * s.ey };
  }
  // size relative to s.r. The wind-up squeezes it down to its flying size.
  function scaleAt(s, t) {
    if (t < GROW) return Math.max(0, easeOutBack(t / GROW));
    if (t < TWINKLE) {
      var q = t - GROW;
      return 1 + .07 * Math.sin(q * 9) + .2 * Math.pow(Math.max(0, Math.sin(q * 3.7 - 1)), 10);
    }
    if (t < WINDUP) { var p = (t - TWINKLE) / (WINDUP - TWINKLE); return 1 - (1 - .68 * s.K) * p * p; }
    if (t < LAUNCH) { var f = (t - WINDUP) / (LAUNCH - WINDUP); return s.K * (.68 * Math.pow(1 - f, 1.5) + .03); }
    return 0;
  }
  function posAt(s, t) {
    if (t < TWINKLE) return { x: s.x, y: s.y + Math.sin(t * 2.2) * 1.5 };
    if (t < WINDUP) { var p = (t - TWINKLE) / (WINDUP - TWINKLE); return { x: s.x + 10 * p, y: s.y + 6 * p }; }
    return flight(s, clamp((t - WINDUP) / (LAUNCH - WINDUP), 0, 1));
  }

  // soft shapes, painted into the buffer (ctx is the buffer while they draw)
  var WHITE = [255, 255, 255];
  // the star's outline: four long points, first one straight up, with sides
  // that bow in close to the centre
  function starPoints(x, y, R, rot) {
    var pts = [], m = 10, bow = R * .085;
    for (var i = 0; i < 4; i++) {
      var a0 = rot - Math.PI / 2 + i * Math.PI / 2, a1 = a0 + Math.PI / 2, am = a0 + Math.PI / 4;
      var x0 = Math.cos(a0) * R, y0 = Math.sin(a0) * R, x1 = Math.cos(a1) * R, y1 = Math.sin(a1) * R;
      var cx = Math.cos(am) * bow, cy = Math.sin(am) * bow;
      for (var j = 0; j < m; j++) {
        var u = j / m, A = (1 - u) * (1 - u), B = 2 * u * (1 - u), C = u * u;
        pts.push([x + A * x0 + B * cx + C * x1, y + A * y0 + B * cy + C * y1]);
      }
    }
    return pts;
  }
  function glow(x, y, R, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, rgba(WHITE, a)); g.addColorStop(.35, rgba(WHITE, a * .35)); g.addColorStop(1, rgba(WHITE, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 6.283); ctx.fill();
  }
  // a filled band through the points, as wide as each point's w, fading to the tail
  function ribbon(pts, k, a) {
    var L = [], Rt = [];
    for (var i = 0; i < pts.length; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      var dx = p1.x - p0.x, dy = p1.y - p0.y, d = Math.hypot(dx, dy) || 1;
      var nx = -dy / d * pts[i].w * k / 2, ny = dx / d * pts[i].w * k / 2;
      L.push([pts[i].x + nx, pts[i].y + ny]); Rt.push([pts[i].x - nx, pts[i].y - ny]);
    }
    var head = pts[0], tail = pts[pts.length - 1];
    var g = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    g.addColorStop(0, rgba(WHITE, a)); g.addColorStop(1, rgba(WHITE, 0));
    ctx.fillStyle = g; ctx.beginPath();
    ctx.arc(head.x, head.y, head.w * k / 2, 0, 6.283);   // round nose
    ctx.moveTo(L[0][0], L[0][1]);
    for (i = 1; i < L.length; i++) ctx.lineTo(L[i][0], L[i][1]);
    for (i = Rt.length - 1; i >= 0; i--) ctx.lineTo(Rt[i][0], Rt[i][1]);
    ctx.fill();
  }

  // crisp shapes, as line characters on the grid
  function starOutline(x, y, R, rot, v) {
    var pts = starPoints(x, y, R, rot);
    for (var i = 0; i < pts.length; i++) {
      var q = pts[(i + 1) % pts.length];
      seg(pts[i][0], pts[i][1], q[0], q[1], v, v, STAR);
    }
  }
  function ray(x, y, ang, from, to, v) {     // both ways out from the centre
    var c = Math.cos(ang), s = Math.sin(ang);
    seg(x + c * from, y + s * from, x + c * to, y + s * to, v, 0, STAR);
    seg(x - c * from, y - s * from, x - c * to, y - s * to, v, 0, STAR);
  }
  function twinkle(x, y, m, v) {             // a tiny -+- cross
    ray(x, y, 0, CW * .5, m, v);
    ray(x, y, Math.PI / 2, CH * .5, m * .7, v);
    dot(x, y, '+', v, STAR);
  }

  function drawStar(s) {
    var t = s.t, R = s.r;

    // glitter shed along the flight
    for (var i = 0; ; i++) {
      var te = WINDUP + i * .016;
      if (te >= LAUNCH) break;
      var age = t - te, life = .7 + .6 * rnd(s, i, 4);
      if (age < 0 || age > life) continue;
      var e = posAt(s, te), sc = scaleAt(s, te) / (.68 * s.K);
      var px = e.x + (rnd(s, i, 5) - .5) * 70 * age;
      var py = e.y + (rnd(s, i, 6) - .5) * 50 * age + 22 * age * age;
      var fa = (1 - age / life) * (.55 + .45 * Math.sin(age * 28 + i));
      var size = (3 + 5 * rnd(s, i, 7)) * (.4 + .6 * sc);
      ctx.fillStyle = rgba(WHITE, fa); ctx.beginPath(); ctx.arc(px, py, size * (i % 3 ? .55 : 1.1), 0, 6.283); ctx.fill();
    }

    // the streak behind it while it flies: one smooth tapered ribbon
    if (t > WINDUP && t < LAUNCH + .3) {
      var fadeOut = t > LAUNCH ? 1 - (t - LAUNCH) / .3 : 1;
      var head = Math.min(t, LAUNCH), N = 30, pts = [];
      for (var k = 0; k <= N; k++) {
        var tk = head - k * .012;
        if (tk < WINDUP) break;
        var pk = posAt(s, tk);
        pk.w = (R * .4 * scaleAt(s, tk) / .68 + 4) * (1 - k / N);
        pts.push(pk);
      }
      if (pts.length > 2) { ribbon(pts, 2.8, .3 * fadeOut); ribbon(pts, 1, .85 * fadeOut); }
    }

    // the star itself
    var sc2 = scaleAt(s, t);
    if (sc2 > 0) {
      var p = posAt(s, t), r = R * sc2;
      // it spins in and spins off, but stands dead upright while it shines,
      // so its lines sit cleanly on the character grid
      var rot = t < GROW ? -1.1 * (1 - easeOutCubic(t / GROW))
              : t < WINDUP ? 0 : 3 * (t - WINDUP);
      var flick = .75 + .25 * Math.sin(t * 13) * Math.sin(t * 7.1 + 1);
      var windFlash = t > TWINKLE && t < WINDUP + .1 ? .12 : 0;

      var size = r * 1.6;
      // soft: a faint halo and the bright dot in the middle (the body is hollow)
      glow(p.x, p.y, r * 2.2, .12 + windFlash);
      glow(p.x, p.y, r * .2, .8);
      // crisp: the outline, rays reaching past the tips, short diagonal rays
      starOutline(p.x, p.y, size, rot, .9);
      ray(p.x, p.y, rot, size * .94, r * (1.9 + 1.8 * flick), .95);
      ray(p.x, p.y, rot + Math.PI / 2, size * .94, r * (1.9 + 1.8 * flick), .95);
      ray(p.x, p.y, rot + Math.PI / 4, r * .45, r * (.85 + 1 * (1.75 - flick)), .7);
      ray(p.x, p.y, rot - Math.PI / 4, r * .45, r * (.85 + 1 * (1.75 - flick)), .7);
    }

    // pop ring as it appears
    if (t > .2 && t < .85) {
      var q = (t - .2) / .65;
      ctx.strokeStyle = rgba(WHITE, .7 * (1 - q)); ctx.lineWidth = CH * (1 - q * .6);
      ctx.beginPath(); ctx.arc(s.x, s.y, R * (.6 + 3 * easeOutCubic(q)), 0, 6.283); ctx.stroke();
    }

    // little -+- twinkles popping around it while it shines
    for (var j = 0; ; j++) {
      var tj = .55 + j * .12;
      if (tj > TWINKLE - .3) break;
      var qa = (t - tj) / .5;
      if (qa < 0 || qa > 1) continue;
      var an = rnd(s, j, 1) * 6.283, dist = R * (1.6 + 1.6 * rnd(s, j, 2));
      twinkle(s.x + Math.cos(an) * dist, s.y + Math.sin(an) * dist,
              R * (.2 + .2 * rnd(s, j, 3)) * Math.sin(Math.PI * qa) + CW, .85 * Math.sin(Math.PI * qa) + .15);
    }

    // a tiny glint where it vanishes
    if (t > LAUNCH - .05 && t < PING) {
      var qp = (t - LAUNCH + .05) / (PING - LAUNCH + .05), end = posAt(s, LAUNCH);
      var pr = s.fly * .7 * Math.sin(Math.PI * qp);
      glow(end.x, end.y, pr * 1.6, .45);
      twinkle(end.x, end.y, pr * 2, 1);
    }
  }

  /* ---------- drawing ---------- */

  function plotStar(s) {
    // paint the soft parts into the buffer, in page coordinates
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.fillStyle = '#000'; bctx.fillRect(0, 0, cols, rows);
    bctx.setTransform(1 / CW, 0, 0, 1 / CH, 0, 0);
    bctx.globalCompositeOperation = 'lighter';
    var page = ctx; ctx = bctx; queue = [];
    drawStar(s);
    var lines = queue; queue = null; ctx = page;
    bctx.globalCompositeOperation = 'source-over';

    // soft parts → characters by brightness, with a shimmer that changes
    // about 12 times a second
    var data = bctx.getImageData(0, 0, cols, rows).data;
    var tick = Math.floor(clock * 12), n = RAMP.length;
    for (var i = 0; i < cols * rows; i++) {
      var v = data[i * 4] / 255;
      if (v < .04) continue;
      var cx = i % cols, cy = (i - cx) / cols;
      var nz = Math.sin(cx * 12.9898 + cy * 78.233 + tick * 37.719) * 43758.5453;
      v = clamp(Math.pow(v, .75) + (nz - Math.floor(nz) - .5) * .14, 0, 1);
      var ci = Math.min(n - 1, Math.floor(v * n));
      if (ci > 0) put(cx, cy, RAMP[ci], v, STAR, false);
    }
    for (var l = 0; l < lines.length; l++) lines[l][0].apply(null, lines[l][1]);
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    kinds.fill(0); vals.fill(0);
    plotBackground();
    if (star) plotStar(star);

    // sky in the page's ink. The big star is the same in both themes: gold at
    // its edges and, at its core, whatever stands out most from the page
    // (white on the dark page, ink on the light one)
    var skyA = light ? [.55, .7, .85] : [.4, .55, .75];
    var starC = light
      ? ['rgba(196,146,62,.75)', 'rgb(168,118,40)', 'rgb(' + ink.join(',') + ')']
      : ['rgba(255,214,140,.7)', 'rgb(255,228,176)', 'rgb(255,255,255)'];
    var groups = [[], [], [], [], [], []];
    for (var i = 0; i < cols * rows; i++) {
      var k = kinds[i];
      if (!k) continue;
      var v = vals[i], b = k === BG ? (v > .56 ? 2 : v > .3 ? 1 : 0) : (v > .78 ? 2 : v > .42 ? 1 : 0);
      groups[(k === BG ? 0 : 3) + b].push(i);
    }
    ctx.font = FONT; ctx.textBaseline = 'top';
    for (var g = 0; g < 6; g++) {
      ctx.fillStyle = g < 3 ? rgba(ink, skyA[g]) : starC[g - 3];
      var list = groups[g];
      for (var j = 0; j < list.length; j++) {
        var c = list[j], cx = c % cols;
        ctx.fillText(chars[c], cx * CW, (c - cx) / cols * CH);
      }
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
    if (withStar && !star && clock >= nextStar) star = newStar();
    if (star) {
      star.t += dt;
      if (star.t > END) { star = null; nextStar = clock + rand(8, 12); }
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf && !still && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  // parallax: the sky (and its glow, see .hero::before) drifts down at half
  // the scroll speed, so the page slides up over it
  function parallax() { hero.style.setProperty('--sky-shift', Math.min(window.scrollY, 1200) * .5 + 'px'); }
  if (!still) { window.addEventListener('scroll', parallax, { passive: true }); parallax(); }

  readInk();
  resize();
  window.addEventListener('resize', resize);
  new MutationObserver(function () { readInk(); if (still) draw(); })
    .observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-glow'] });
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { onScreen = e[0].isIntersecting; onScreen ? start() : stop(); })
      .observe(canvas);
  }
  start();
})();
