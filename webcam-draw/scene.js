// The ASCII Christmas scene, drawn on a <canvas> as a grid of characters.
// A browser port, simplified, of the Python app's tree3d.py and xmas_scene.py: a 3D fir
// made of sampled boughs, turned and z-buffered into character cells each frame, lit from
// the upper left with a cool moonlit rim, standing in a moonlit snowy night.
(function (global) {
  'use strict';

  var C = 150, R = 50;                 // character grid (cells are ~0.6 as wide as tall)
  var CX = 75, TOP = 9;                // tree axis column, row of the tree's tip
  var KY = 29, KX = KY / 0.593;        // world units -> rows / columns
  var SINP = 0.2, COSP = Math.sqrt(1 - SINP * SINP);   // the camera looks down a little
  var HZ = 22;                         // horizon row
  var GROUND = 43;                     // row the tub and presents stand on

  function rgb(r, g, b) { return [r, g, b]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function scale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function css(c, a) {
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a.toFixed(3)) + ')';
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function rng(seed) {
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(i, j) {
    var h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }

  // Deep, low-saturation fir greens, shadow to highlight (tree3d.py).
  var GREENS = [rgb(2, 8, 7), rgb(6, 19, 14), rgb(13, 36, 23), rgb(25, 59, 35), rgb(48, 90, 52), rgb(98, 130, 80)];
  function ramp(x) {
    x = clamp(x, 0, 0.999) * 5;
    var i = Math.floor(x);
    return mix(GREENS[i], GREENS[i + 1], x - i);
  }
  var MOONLIT = rgb(110, 150, 205), SNOW = rgb(225, 235, 245), BARK = rgb(112, 70, 34), WOOD = rgb(160, 100, 52);
  var GOLD = rgb(255, 206, 72), GOLD_DIM = rgb(170, 120, 30), WHITE = rgb(255, 255, 255), MINT = rgb(150, 255, 210);
  var LIGHT_COLORS = [rgb(255, 54, 54), rgb(255, 190, 30), rgb(60, 140, 255), rgb(70, 220, 110), rgb(230, 90, 255)];
  var BAUBLE_COLORS = [rgb(226, 36, 48), rgb(56, 108, 244), rgb(192, 72, 226), rgb(240, 170, 40), rgb(40, 190, 170)];
  var SPARK_COLORS = [MINT, GOLD, WHITE, rgb(190, 255, 120)];
  var PAPERS = [
    [rgb(214, 40, 52), rgb(255, 206, 72), 'stripes'], [rgb(40, 110, 200), rgb(235, 235, 245), 'dots'],
    [rgb(162, 72, 214), rgb(255, 202, 72), 'checks'], [rgb(236, 236, 244), rgb(222, 40, 52), 'stripes'],
    [rgb(30, 140, 80), rgb(255, 214, 90), 'stars'], [rgb(28, 120, 120), rgb(255, 120, 160), 'checks']
  ];
  // Santa's sleigh and reindeer (from the Python app's xmas_scene.py): rows of (text, paint);
  // each paint letter picks [colour, background or null, bold]. Drawn facing right, mirrored to fly left.
  var SANTA = {"SLEIGH": [["         ,*      ", "         ww      "], ["  .--.  /rr\\     ", "  bbbb  rrrr     "], [" (:#::){wwww}    ", " bBBBBbwwwwww    "], [" |::#:|(o_o)rr   ", " bBBBBbsksksrr   "], ["_|____|_\\ww/_\\_) ", "GGGGGGGGWWWWGGGm "], ["\\_____________/  ", "GRRRRRRRRRRRRRG  "], [" `-.__________.-'", " mmmmmmmmmmmmmmmm"]], "DEER": [[["    \\\\// ", "    aaaa "], ["  ,__/'o>", "  dddddedd"], ["~(_o__)  ", "dddjddd  "], [" //  \\\\  ", " dd  dd  "]], [["    \\\\// ", "    aaaa "], ["  ,__/'o>", "  dddddedd"], ["~(_o__)  ", "dddjddd  "], ["  \\\\//   ", "  dddd   "]]], "PAL": {"r": [[225, 40, 48], null, true], "w": [[245, 245, 250], null, true], "W": [[250, 250, 255], [150, 18, 26], true], "s": [[255, 200, 170], null, false], "k": [[70, 50, 50], null, true], "b": [[190, 140, 80], null, false], "B": [[225, 180, 120], [120, 80, 44], false], "G": [[255, 214, 100], [130, 20, 28], true], "R": [[255, 120, 110], [150, 18, 26], true], "m": [[205, 215, 235], null, true], "d": [[176, 112, 62], null, true], "a": [[225, 200, 150], null, false], "e": [[50, 36, 30], null, true], "j": [[255, 210, 70], null, true]}, "SACK_DC": 4.0, "TEAM_GAP": 19.0, "PAIR_SPACING": 12.0, "PAIR_W": 11.0};
  var MIRROR = { '/': '\\', '\\': '/', '(': ')', ')': '(', '<': '>', '>': '<', '{': '}', '}': '{', '[': ']', ']': '[', '`': "'", "'": '`' };
  var SLEIGH_SPEED = 41, SLEIGH_Y0 = 2.5, SLEIGH_DIP = 4, DROP_TOSS = -3, GRAVITY = 55;
  function artCells(rows, dr0, dc0, dim) {
    var cells = {};
    rows.forEach(function (row, dr) {
      var text = row[0], paint = row[1];
      for (var dc = 0; dc < text.length; dc++) {
        var k = paint[dc] || ' ';
        if (k !== ' ' && (text[dc] !== ' ' || SANTA.PAL[k][1])) cells[(dr + dr0) + ',' + (dc + dc0)] = [dr + dr0, dc + dc0, text[dc], k, dim];
      }
    });
    return cells;
  }
  function cellList(cells) { return Object.keys(cells).map(function (k) { return cells[k]; }); }
  var SLEIGH_CELLS = cellList(artCells(SANTA.SLEIGH, 0, 0, false));
  // A pair of reindeer side by side: the far one a row up and a little ahead, dimmer, on the other leg.
  var PAIR_CELLS = [0, 1].map(function (frame) {
    var cells = artCells(SANTA.DEER[1 - frame], -1, 2, true), near = artCells(SANTA.DEER[frame], 0, 0, false);
    Object.keys(near).forEach(function (k) { cells[k] = near[k]; });
    return cellList(cells);
  });

  var MOON = ["     .-'''-.", "   .'@@@.-'", "  /@@@@/", " |@@@@|", " |@@@@|", " |@@@@|", "  \\@@@@\\", "   '.@@@'-.", "     '-...-'"];

  // Light from the upper left and in front; the moon's rim from behind on the left.
  // World axes: x right, y DOWN, z away from the viewer.
  function unit(v) { var n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n]; }
  var LIGHT = unit([-0.5, -0.8, -0.55]), RIM = unit([-0.85, -0.35, 0.4]);

  function radiusAt(y) { return 0.40 * Math.pow(0.05 + 0.95 * clamp(y, 0, 1), 0.92); }

  function lineGlyph(deg) {
    var d = ((deg % 180) + 180) % 180;
    if (d < 22.5 || d >= 157.5) return '-';
    if (d < 67.5) return '\\';
    if (d < 112.5) return '|';
    return '/';
  }

  // ───────── The tree model: a cloud of samples ─────────
  function buildTree() {
    var S = [], r = rng(7);
    function add(x, y, z, dx, dy, dz, kind) {
      var rho = Math.hypot(x, z);
      S.push({ x: x, y: y, z: z, dx: dx, dy: dy, dz: dz, kind: kind, rho: rho, phi: Math.atan2(z, x),
               h: r(), h2: r(), delay: clamp((1 - y) * 0.78 + r() * 0.1, 0, 0.88) });
    }
    var whorls = 20;
    for (var i = 0; i < whorls; i++) {
      var yw = 0.03 + 0.95 * Math.pow(i / (whorls - 1), 1.05);
      var nb = 4 + Math.round(yw * 6);
      for (var b = 0; b < nb; b++) {
        var phi = 2 * Math.PI * b / nb + r() * 0.7 + i * 0.77;
        var len = radiusAt(yw) * (0.82 + 0.3 * r());
        var steps = Math.max(3, Math.round(len * 70));
        var cx = Math.cos(phi), cz = Math.sin(phi);
        for (var s = 0; s <= steps; s++) {
          var t = s / steps, rho = 0.015 + t * len;
          var y = yw + len * (0.38 * t - 0.22 * t * t * t);
          var dy = len * (0.38 - 0.66 * t * t);
          add(rho * cx, y, rho * cz, cx * len, dy, cz * len, 'bough');
          if (s % 2 === 1 && t > 0.15) {               // herringbone branchlets
            var bl = 0.04 * (1 - 0.5 * t);
            [-1, 1].forEach(function (side) {
              var qx = -cz * side, qz = cx * side;
              var ux = 0.55 * cx + 0.83 * qx, uz = 0.55 * cz + 0.83 * qz;
              add(rho * cx + ux * bl, y + 0.012, rho * cz + uz * bl, ux, 0.25, uz, 'twig');
            });
          }
        }
      }
    }
    // A dim inner crown, so the gaps between boughs have shadowed depth.
    for (var yy = 0.03; yy < 1; yy += 0.011) {
      var rr = radiusAt(yy) * 0.55, n = Math.max(6, Math.round(rr * 90));
      for (var k = 0; k < n; k++) {
        var a = 2 * Math.PI * k / n + yy * 9;
        add(rr * Math.cos(a), yy, rr * Math.sin(a), -Math.sin(a), 0.6, Math.cos(a), 'valley');
      }
    }
    // Trunk and tub.
    for (yy = 0.98; yy < 1.08; yy += 0.02) {
      for (k = 0; k < 10; k++) { a = 2 * Math.PI * k / 10; add(0.03 * Math.cos(a), yy, 0.03 * Math.sin(a), 0, 1, 0, 'trunk'); }
    }
    for (yy = 1.07; yy < 1.19; yy += 0.02) {
      var tr = 0.085 + (yy - 1.07) * 0.12 * -0.6;
      for (k = 0; k < 28; k++) { a = 2 * Math.PI * k / 28; add(tr * Math.cos(a), yy, tr * Math.sin(a), 1, 0, 0, 'tub'); }
    }
    return S;
  }

  // Lights, tinsel and ornaments on a helix round the tree, revealed top-down by `lights`.
  function buildDecor() {
    var items = [], r = rng(21), turns = 5.5, n = 90;
    for (var i = 0; i < n; i++) {
      var u = (i + 0.5) / n, y = 0.06 + u * 0.86, a = u * turns * 2 * Math.PI;
      items.push({ kind: i % 2 ? 'bulb' : 'tinsel', u: u, y: y, phi: a, rho: radiusAt(y) * 1.03, seq: i,
                   color: LIGHT_COLORS[(i >> 1) % LIGHT_COLORS.length], shown: false, born: 0 });
    }
    for (i = 0; i < 34; i++) {
      var yo = 0.12 + 0.8 * r(), kinds = ['bauble', 'bauble', 'bauble', 'small', 'cane', 'bow'];
      var kind = kinds[Math.floor(r() * kinds.length)];
      items.push({ kind: kind, u: clamp(yo + 0.04, 0, 1), y: yo, phi: r() * 2 * Math.PI,
                   rho: radiusAt(yo) * (0.92 + 0.08 * r()), color: kind === 'cane' || kind === 'bow' ? rgb(226, 36, 48) : BAUBLE_COLORS[Math.floor(r() * BAUBLE_COLORS.length)],
                   shown: false, born: 0, swing: r() * 6 });
    }
    return items;
  }

  function Scene(canvas, onEvent) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.emit = onEvent || function () {};
    this.samples = buildTree();
    this.decor = buildDecor();
    this.zbuf = new Float32Array(C * R);
    this.cellS = new Int32Array(C * R);
    this.stars = [];
    var r = rng(3);
    for (var i = 0; i < 140; i++) {
      this.stars.push({ c: Math.floor(r() * C), r: Math.floor(r() * (HZ - 6)), ch: '..\'\'+*'.charAt(Math.floor(r() * 6)),
                        ph: r() * 6.3, sp: 0.6 + r() * 1.6 });
    }
    this.glows = {};
    this.reset(true);
    this.resize();
  }

  Scene.prototype.reset = function (silent) {
    this.state = 'empty';          // empty -> building -> standing -> dismantling -> empty
    this.charge = 0;               // twirl wind-up before the tree swirls in (turns)
    this.chargeStep = 0;
    this.lastTwirl = -1;
    this.build = 0;                // 0..1 while swirling in
    this.lights = 0;               // 0..1 how far down the lights have cascaded
    this.litDone = false;
    this.spin = 0;
    this.spinVel = 0;
    this.star = null;
    this.presents = this.presents || [];
    this.sleigh = null;            // one pass of Santa's sleigh across the sky
    this.sleighQueue = [];         // presents waiting for the next pass
    this.particles = [];
    this.flakes = [];
    this.snowing = false;
    this.snow = 0;                 // settled snow 0..1
    this.rings = [];
    this.vis = silent ? 0 : this.vis || 0;
    this.decor.forEach(function (d) { d.shown = false; });
    this.wobble = 0;
    this.toastText = silent ? 'twirl a finger to grow the tree' : '';
    this.toastUntil = silent ? 1e9 : 0;
    this.nextMeteor = 8;
    this.meteor = null;
    this.trail = [];
  };

  Scene.prototype.resize = function () {
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (!w || !h) return;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.cw = this.cv.width / C;
    this.ch = this.cv.height / R;
    this.font = Math.round(this.ch * 0.92) + 'px "IBM Plex Mono", Menlo, Consolas, monospace';
    this.glows = {};
    this.bg = this.renderBackdrop();
  };

  Scene.prototype.toast = function (text, secs) {
    this.toastText = text;
    this.toastUntil = this.t + (secs || 2.2);
  };

  // ───────── Inputs (from gestures or the keyboard) ─────────
  Scene.prototype.twirl = function (turns, dir) {
    if (!turns) return;
    this.lastTwirl = this.t;
    if (this.state === 'empty') {
      this.charge += turns;
      var step = Math.floor(this.charge / 0.1);
      while (this.chargeStep < step && this.chargeStep < 5) { this.chargeStep++; this.emit('charge', { step: this.chargeStep }); }
      if (this.charge >= 0.5) this.commit(dir);
      return;
    }
    this.spinVel += dir * turns * 2.4;
    if (this.state === 'building') { this.emit('gust'); return; }
    if (this.state === 'standing') this.addLights(turns / 3);
  };

  Scene.prototype.commit = function (dir) {
    this.state = 'building';
    this.build = 0;
    this.buildDir = dir || 1;
    this.tiers = 0;
    this.toastText = '';
    this.emit('commit');
  };

  Scene.prototype.addLights = function (amount) {
    if (this.state === 'empty') { this.commit(1); return; }
    if (this.state !== 'standing') return;
    this.lights = Math.min(1, this.lights + amount);
  };

  Scene.prototype.clap = function () {
    if (this.state !== 'standing') { this.needTree(); return; }
    var first = !this.star;
    if (first) this.star = { born: this.t, flip: 0 };
    else this.star.flip = this.t;
    this.rings.push({ c: CX, r: TOP - 2, born: this.t, color: GOLD, max: 26 });
    for (var i = 0; i < (first ? 60 : 30); i++) {
      var a = Math.random() * 2 * Math.PI, v = 8 + Math.random() * 22;
      this.particles.push({ x: CX, y: TOP - 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, g: 10, life: 0.8 + Math.random() * 0.8,
                            age: 0, ch: '*+.\''.charAt(i % 4), color: SPARK_COLORS[i % SPARK_COLORS.length] });
    }
    this.decor.forEach(function (d) { d.flare = 1; });
    this.toast(first ? '* STAR! *' : '* sparkle! *', 1.6);
    this.emit('star', { first: first });
  };

  // A snap: the present's spot is taken now (so later snaps go elsewhere), but it stays in
  // Santa's sack until the sleigh flies over and drops it there.
  Scene.prototype.snap = function (nx, ny) {
    if (this.state !== 'standing') { this.needTree(); return; }
    var side = nx == null ? (this.presents.length % 2 ? 1 : -1) : (nx < 0.5 ? -1 : 1);
    var slot = this.presents.filter(function (q) { return q.side === side; }).length;
    var w = 9 + Math.floor(Math.random() * 3) * 2 - (slot > 2 ? 2 : 0), h = w > 10 ? 4 : 3;
    var target = CX + side * (11 + w / 2 + (slot % 3) * 12 + Math.random() * 3);
    var p = { x: target, y: -10, vx: 0, vy: 0, w: w, h: h, side: side, target: target,
              paper: PAPERS[Math.floor(Math.random() * PAPERS.length)], held: true,
              landed: false, bounces: 0, born: this.t, glint: Math.random() * 5 };
    this.presents.push(p);
    this.deliver(p);
    this.toast('* here comes Santa! *', 2);
  };

  // ───────── Santa's sleigh ─────────
  // The flight path: the sleigh's top row at column xc. It cruises high and swoops down
  // towards each drop; the reindeer follow the same path ahead of it.
  Scene.prototype.sleighY = function (s, xc) {
    var d = 0;
    s.dips.forEach(function (r) { d = Math.max(d, Math.exp(-Math.pow((xc - r) / 30, 2))); });
    return SLEIGH_Y0 + 0.6 * Math.sin(xc * 0.06 + s.phase) + SLEIGH_DIP * d;
  };
  function fallTime(dy) { return (-DROP_TOSS + Math.sqrt(DROP_TOSS * DROP_TOSS + 2 * GRAVITY * Math.max(1, dy))) / GRAVITY; }
  // Where to let go so the present, keeping some of the sleigh's speed, lands on its spot.
  function releaseX(p, d) {
    return p.target - d * 0.6 * SLEIGH_SPEED * fallTime(GROUND - (SLEIGH_Y0 + SLEIGH_DIP + 7 + p.h));
  }

  // On this pass if the sleigh hasn't flown past the spot yet, else on the next one.
  Scene.prototype.deliver = function (p) {
    var s = this.sleigh;
    if (s) {
      var rx = releaseX(p, s.dir);
      if (rx >= 2 && rx <= C - 2 && s.dir * (rx - s.x) > 3) { s.drops.push([p, rx]); s.dips.push(rx); return; }
    }
    this.sleighQueue.push(p);
    if (!s) this.startPass();
  };

  // The sleigh flies in from the side farther from the first present's spot.
  Scene.prototype.startPass = function () {
    var first = this.sleighQueue[0], d = first.target > C / 2 ? 1 : -1, drops = [], rest = [];
    this.sleighQueue.forEach(function (p) {
      var rx = releaseX(p, d);
      ((rx >= 2 && rx <= C - 2) || p === first ? drops : rest).push(p === first ? [p, clamp(rx, 2, C - 2)] : [p, rx]);
    });
    this.sleighQueue = rest.map(function (r) { return r[0]; });
    var x = -1 - (SANTA.TEAM_GAP + 3 * SANTA.PAIR_SPACING + SANTA.PAIR_W) + SANTA.SACK_DC;   // lead reindeer just off screen
    if (d < 0) x = C - 1 - x;
    this.sleigh = { dir: d, x: x, drops: drops, dips: drops.map(function (r) { return r[1]; }), phase: Math.random() * 6.28, dust: 0 };
    this.emit('sleigh', { right: d > 0 });
  };

  Scene.prototype.updateSleigh = function (dt) {
    var s = this.sleigh, self = this;
    if (!s) {
      if (this.sleighQueue.length && this.state === 'standing') this.startPass();
      return;
    }
    s.x += s.dir * SLEIGH_SPEED * dt;
    var y = this.sleighY(s, s.x);
    s.drops.filter(function (dr) { return s.dir * (s.x - dr[1]) >= 0; }).forEach(function (dr) {
      s.drops.splice(s.drops.indexOf(dr), 1);
      var p = dr[0];
      p.held = false;                                  // out of the sack, with a toss
      p.x = s.x;
      p.y = y + 7 + p.h;
      p.vy = DROP_TOSS;
      p.vx = (p.target - p.x) / fallTime(GROUND - p.y);
      for (var i = 0; i < 18; i++) {
        var a = Math.random() * 6.3, v = 4 + Math.random() * 8;
        self.particles.push({ x: s.x, y: y + 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, g: 4, life: 0.3 + Math.random() * 0.5,
                              age: 0, ch: '*.+'.charAt(i % 3), color: [p.paper[1], GOLD, WHITE][i % 3] });
      }
      self.toast('+1 present', 1.2);
      self.emit('present', { x: s.x / C });
    });
    // Stardust trails off the runners.
    s.dust += dt * 40;
    var leftR = s.x - SANTA.SACK_DC;
    while (s.dust >= 1) {
      s.dust -= 1;
      var cr = leftR + 1 + Math.random() * 15, cx = s.dir > 0 ? cr : 2 * s.x - cr;
      var life = 0.5 + Math.random() * 0.7;
      this.particles.push({ x: cx, y: y + 6.5, vx: -s.dir * (2 + Math.random() * 6), vy: -1 + Math.random() * 3, g: 0, life: life, age: 0,
                            ch: Math.random() < 0.3 ? '*' : '.', color: SPARK_COLORS[Math.floor(Math.random() * 4)] });
    }
    // Gone once it's past the far edge (the reindeer went first); undelivered presents wait.
    var u = s.dir > 0 ? s.x : C - s.x;
    if (u - SANTA.SACK_DC > C + 1) {
      this.sleighQueue = s.drops.map(function (dr) { return dr[0]; }).concat(this.sleighQueue);
      this.sleigh = null;
    }
  };

  // Santa's sleigh and the eight reindeer galloping ahead of it in pairs, with reins.
  Scene.prototype.drawSleigh = function () {
    var s = this.sleigh, self = this, g = this.g, t = this.t;
    if (!s) return;
    var d = s.dir, leftR = s.x - SANTA.SACK_DC;
    function screen(cr) { return d > 0 ? cr : 2 * s.x - cr - 1; }
    function put(cell, c, r, bell) {
      var ch = d > 0 ? cell[2] : (MIRROR[cell[2]] || cell[2]);
      var pal = SANTA.PAL[cell[3]], col = cell[4] ? scale(pal[0], 0.62) : pal[0];
      var sc = screen(c);
      if (pal[1]) {
        g.fillStyle = css(pal[1], 1);
        g.fillRect(sc * self.cw - 0.5, r * self.ch - 0.5, self.cw + 1, self.ch + 1);
      }
      if (ch !== ' ') self.char(ch, sc, r, col, 1);
      if (bell && cell[3] === 'j' && !cell[4]) bell.push([sc, r]);
    }
    var y0 = this.sleighY(s, s.x), pts = [], bells = [];
    for (var i = 3; i >= 0; i--) {                     // the lead pair first, so nearer ones overlap
      var ph = t * 9 + i * 1.3, art = PAIR_CELLS[Math.floor(ph / Math.PI) % 2];
      var c0 = leftR + SANTA.TEAM_GAP + i * SANTA.PAIR_SPACING;
      var y = this.sleighY(s, screen(c0 + 5)) + 2 + 0.35 * Math.sin(ph);
      art.forEach(function (cell) { put(cell, c0 + cell[1], y + cell[0], bells); });
      pts.push([c0, y + 2]);
    }
    SLEIGH_CELLS.forEach(function (cell) { put(cell, leftR + cell[1], y0 + cell[0]); });
    // Reins: from Santa's hands to the first pair, and on from pair to pair.
    pts.push([leftR + 13, y0 + 3]);
    pts.sort(function (a, b) { return a[0] - b[0]; });
    for (i = 0; i + 1 < pts.length; i++) {
      var ca = pts[i][0], ya = pts[i][1], cb = pts[i + 1][0], yb = pts[i + 1][1];
      var a = ca + (ca > leftR + 14 ? SANTA.PAIR_W - 2 : 1), n = Math.max(1, Math.floor(cb - a));
      for (var j = 0; j < n; j++) {
        var cs = a + j, ys = ya + (yb - ya) * (cs - ca) / Math.max(1e-3, cb - ca) + 0.25 * Math.sin(Math.PI * j / n);
        this.char('-', screen(cs), ys, scale(GOLD_DIM, 0.8), 1);
      }
    }
    // Harness bells twinkle.
    g.globalCompositeOperation = 'lighter';
    bells.forEach(function (b, k) { self.drawGlow(b[0], b[1], GOLD, 1, 0.3 + 0.3 * Math.sin(t * 13 + k * 2.1)); });
    g.globalCompositeOperation = 'source-over';
  };

  Scene.prototype.setSnow = function (on) {
    if (on === this.snowing) return;
    if (on && this.state === 'empty') { this.needTree(); return; }
    this.snowing = on;
    if (on) { this.toast('let it snow', 1.6); this.emit('snow'); }
  };

  Scene.prototype.needTree = function () {
    this.toast('twirl a finger to grow the tree first', 2.4);
    this.emit('need_tree');
  };

  Scene.prototype.dismantle = function () {
    if (this.state !== 'standing' && this.state !== 'building') return;
    this.state = 'dismantling';
    this.out = 0;
    this.spinVel += 6;
    this.snowing = false;
    var self = this;
    this.presents = this.presents.filter(function (p) { return !p.held; });
    this.sleighQueue = [];
    if (this.sleigh) { this.sleigh.drops = []; }
    this.presents.forEach(function (p, i) {
      setTimeout(function () {
        self.puff(p.x, p.y - p.h / 2, p.paper[0]);
        self.emit('poof', { x: p.x / C });
      }, 120 * i);
    });
    setTimeout(function () { self.presents = []; }, 120 * this.presents.length + 30);
    if (this.star) { this.puff(CX, TOP - 2, GOLD); this.star = null; }
    this.emit('dismantle');
  };

  Scene.prototype.puff = function (x, y, color) {
    for (var i = 0; i < 26; i++) {
      var a = Math.random() * 2 * Math.PI, v = 3 + Math.random() * 12;
      this.particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 3, g: 2, life: 0.5 + Math.random() * 0.5,
                            age: 0, ch: '*.+o'.charAt(i % 4), color: i % 3 ? color : WHITE });
    }
  };

  Scene.prototype.setCursor = function (nx, ny) {
    if (nx == null) { this.cursor = null; return; }
    this.cursor = { c: nx * C, r: ny * R };
    this.trail.push({ c: this.cursor.c, r: this.cursor.r, t: this.t });
  };

  // ───────── Simulation ─────────
  Scene.prototype.update = function (dt) {
    this.t = (this.t || 0) + dt;
    var t = this.t;

    // The twirl wind-up fades if you stop.
    if (this.state === 'empty' && this.charge > 0 && t - this.lastTwirl > 1.2) { this.charge = 0; this.chargeStep = 0; }

    // Spin: a slow turntable (about once every 45 s) plus momentum from twirling.
    this.spinVel *= Math.exp(-dt * 0.9);
    var base = (this.buildDir || 1) * 2 * Math.PI / 45;
    if (this.state === 'building') base *= 1 + 5 * (1 - this.build);
    this.spin += (base + this.spinVel) * dt;

    if (this.state === 'building') {
      this.build = Math.min(1, this.build + dt / 2.6);
      this.vis = Math.max(this.vis, smooth(this.build * 1.3));
      var tier = Math.floor((this.build - 0.12) / 0.13);
      while (this.tiers <= Math.min(5, tier)) { this.emit('tier', { i: this.tiers, n: 6 }); this.tiers++; }
      if (this.build >= 1) {
        this.state = 'standing';
        this.wobble = 1;
        this.rings.push({ c: CX, r: GROUND, born: t, color: SNOW, max: 60, flat: true });
        this.emit('built');
        this.toast('twirl to light it up · clap for the star · snap for presents', 4);
      }
    } else if (this.state === 'dismantling') {
      this.out = Math.min(1, this.out + dt / 1.5);
      this.spinVel += dt * 10;
      if (this.out >= 1) {
        this.state = 'empty';
        this.build = 0;
        this.lights = 0;
        this.litDone = false;
        this.decor.forEach(function (d) { d.shown = false; });
        this.toast('twirl a finger to grow the tree', 1e9);
      }
    }
    if (this.state === 'empty' || this.state === 'dismantling') {
      this.vis = Math.max(0, this.vis - dt / (this.state === 'empty' ? 1.2 : 2.5));
      this.snow = Math.max(0, this.snow - dt / 2);
    }
    this.wobble *= Math.exp(-dt * 3);

    // Lights and ornaments cascade down as `lights` grows.
    var self = this, newly = 0;
    this.decor.forEach(function (d) {
      if (!d.shown && self.lights >= d.u && self.state === 'standing') {
        d.shown = true;
        d.born = t;
        var p = self.project(d.rho * Math.cos(d.phi), d.y, d.rho * Math.sin(d.phi));
        if (d.kind === 'bulb') { self.emit('bulb', { u: d.u, x: p.c / C }); newly++; }
        else if (d.kind !== 'tinsel') self.emit('ornament', { x: p.c / C });
        if (d.kind === 'bulb' && newly < 3) {
          for (var i = 0; i < 5; i++) {
            var a = Math.random() * 6.3;
            self.particles.push({ x: p.c, y: p.r, vx: Math.cos(a) * 6, vy: Math.sin(a) * 4, g: 6, life: 0.4, age: 0, ch: '.', color: d.color });
          }
        }
      }
    });
    if (!this.litDone && this.lights >= 1 && this.state === 'standing') {
      this.litDone = true;
      this.litAt = t;
      this.emit('lit');
      this.toast('fully lit!', 1.8);
    }

    // Snow.
    if (this.snowing) this.snow = Math.min(1, this.snow + dt / 40);
    var want = this.snowing ? 320 : 0;
    while (this.flakes.length < want && Math.random() < 0.6) {
      var layer = Math.floor(Math.random() * 3);
      this.flakes.push({ x: Math.random() * C, y: -1 - Math.random() * 4, layer: layer, ph: Math.random() * 6.3,
                         land: layer === 0 ? HZ + 2 + Math.random() * 8 : layer === 1 ? HZ + 8 + Math.random() * 12 : GROUND - 4 + Math.random() * 10 });
    }
    var spinPush = this.spinVel + base;
    this.flakes = this.flakes.filter(function (f) {
      var sp = [2.2, 3.6, 5.5][f.layer];
      f.y += sp * dt;
      f.x += (Math.sin(t * 0.7 + f.ph) * 1.5 + 2.2) * dt * (0.5 + 0.4 * f.layer);
      var dx = f.x - CX;
      if (Math.abs(dx) < 26 && f.y > TOP && f.y < GROUND) f.x -= spinPush * 4 * dt * Math.sign(dx || 1) * (f.layer === 2 ? 1 : 0.3);
      if (f.x > C) f.x -= C;
      if (f.x < 0) f.x += C;
      return !(f.y > f.land && (self.snowing ? (f.y = -1, false) : true));
    });

    this.updateSleigh(dt);

    // Presents: fall from the sleigh in an arc, land with a squash, bounce, stack.
    this.presents.forEach(function (p) {
      if (p.landed || p.held) return;
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      var floor = GROUND;
      self.presents.forEach(function (q) {
        if (q !== p && q.landed && !q.held && Math.abs(q.x - p.x) < (q.w + p.w) / 2 - 1) floor = Math.min(floor, q.y - q.h);
      });
      if (p.y >= floor && p.vy > 0) {
        p.y = floor;
        p.squash = t;
        if (p.bounces === 0) {
          self.emit('land', { w: p.w, x: p.x / C });
          for (var i = 0; i < 14; i++) {
            self.particles.push({ x: p.x + (Math.random() - 0.5) * p.w, y: floor, vx: (Math.random() - 0.5) * 14, vy: -2 - Math.random() * 4,
                                  g: 10, life: 0.5, age: 0, ch: '.', color: SNOW });
          }
        }
        p.vx *= 0.3;
        p.vy = -Math.min(p.vy, 40) * 0.32;           // dropped from the sky: not too high a bounce
        if (++p.bounces > 2 || Math.abs(p.vy) < 3) { p.landed = true; p.vy = 0; p.vx = 0; }
      }
    });

    // Particles and rings.
    this.particles = this.particles.filter(function (q) {
      q.age += dt;
      q.vy += q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= Math.exp(-dt * 1.5);
      return q.age < q.life;
    });
    this.rings = this.rings.filter(function (g) { return t - g.born < 1.1; });
    this.trail = this.trail.filter(function (p) { return t - p.t < 0.45; });

    // A shooting star now and then.
    if (this.vis > 0.9 && !this.meteor && t > this.nextMeteor) {
      var right = Math.random() < 0.5;
      this.meteor = { born: t, x: right ? 20 + Math.random() * 40 : C - 20 - Math.random() * 40, y: 2 + Math.random() * 6, dir: right ? 1 : -1 };
      this.emit('meteor', { right: right });
    }
    if (this.meteor && t - this.meteor.born > 1) { this.meteor = null; this.nextMeteor = t + 14 + Math.random() * 18; }
  };

  // World point (tree coordinates, already turned) -> cell (fractional column/row).
  Scene.prototype.project = function (x, y, z) {
    return { c: CX + x * KX, r: TOP + (y * COSP - z * SINP) * KY, z: z };
  };

  // ───────── Drawing ─────────
  Scene.prototype.glow = function (color, radius) {
    var key = color.join(',') + '|' + radius;
    if (this.glows[key]) return this.glows[key];
    var s = Math.ceil(radius * 2), cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var g = cv.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, css(color, 0.9));
    gr.addColorStop(0.25, css(color, 0.35));
    gr.addColorStop(1, css(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    return (this.glows[key] = cv);
  };

  Scene.prototype.drawGlow = function (c, r, color, radiusCells, alpha) {
    var rad = radiusCells * this.ch, img = this.glow(color, Math.max(4, Math.round(rad)));
    var g = this.g;
    g.globalAlpha = clamp(alpha, 0, 1);
    g.drawImage(img, (c + 0.5) * this.cw - img.width / 2, (r + 0.5) * this.ch - img.height / 2);
    g.globalAlpha = 1;
  };

  Scene.prototype.char = function (ch, c, r, color, alpha) {
    var g = this.g;
    g.fillStyle = css(color, alpha);
    g.fillText(ch, (c + 0.5) * this.cw, (r + 0.5) * this.ch);
  };

  // The night: sky, stars, moon, mountains, distant pines and a snowy plain.
  Scene.prototype.renderBackdrop = function () {
    var cv = document.createElement('canvas');
    cv.width = this.cv.width;
    cv.height = this.cv.height;
    var g = cv.getContext('2d'), cw = this.cw, ch = this.ch, W = cv.width, H = cv.height;
    var sky = g.createLinearGradient(0, 0, 0, HZ * ch);
    sky.addColorStop(0, '#03050b');
    sky.addColorStop(1, '#0e1a2e');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, HZ * ch);
    var gr = g.createLinearGradient(0, HZ * ch, 0, H);
    gr.addColorStop(0, '#111a29');
    gr.addColorStop(1, '#1a2333');
    g.fillStyle = gr;
    g.fillRect(0, HZ * ch, W, H - HZ * ch);
    // Moon glow.
    var mg = g.createRadialGradient(20 * cw, 7 * ch, 0, 20 * cw, 7 * ch, 22 * ch);
    mg.addColorStop(0, 'rgba(255,240,200,0.16)');
    mg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = mg;
    g.fillRect(0, 0, W, H);

    g.font = this.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    function put(chr, c, r, color, a) {
      g.fillStyle = css(color, a);
      g.fillText(chr, (c + 0.5) * cw, (r + 0.5) * ch);
    }
    MOON.forEach(function (line, i) {
      for (var j = 0; j < line.length; j++) {
        if (line[j] !== ' ') put(line[j], 14 + j, 3 + i, line[j] === '@' ? rgb(255, 238, 190) : rgb(230, 215, 170), line[j] === '@' ? 0.95 : 0.7);
      }
    });
    // Mountains: a ridge with snowy tops.
    var ridge = [];
    for (var c = 0; c < C; c++) {
      var h = 3.2 + 2.6 * Math.sin(c * 0.071 + 1.3) + 1.6 * Math.sin(c * 0.173 + 0.4) + 0.9 * Math.sin(c * 0.41);
      ridge.push(Math.round(HZ - Math.max(0.5, h)));
    }
    for (c = 0; c < C; c++) {
      var r0 = ridge[c], slope = (ridge[Math.min(C - 1, c + 1)] - ridge[Math.max(0, c - 1)]) / 2;
      var chr = slope < -0.45 ? '/' : slope > 0.45 ? '\\' : (ridge[c] <= ridge[Math.max(0, c - 1)] && ridge[c] <= ridge[Math.min(C - 1, c + 1)] ? '^' : '_');
      put(chr, c, r0, rgb(205, 220, 240), 0.75);
      for (var r = r0 + 1; r < HZ; r++) {
        var q = hash(c, r);
        if (r - r0 < 2 && q < 0.6) put(q < 0.3 ? ':' : '.', c, r, rgb(190, 205, 225), 0.45);
        else if (q < 0.35) put(q < 0.15 ? ':' : '.', c, r, rgb(90, 105, 130), 0.5);
      }
    }
    // Distant pines along the horizon.
    for (c = 2; c < C - 2; c++) {
      if (hash(c, 99) < 0.16 && Math.abs(c - CX) > 24) {
        var tall = hash(c, 7) < 0.4;
        put(tall ? 'A' : '^', c, HZ, rgb(40, 80, 60), 0.85);
        if (tall) put('^', c, HZ - 1, rgb(40, 80, 60), 0.7);
      }
    }
    // The snowy plain: sparser far away, more texture up close.
    for (r = HZ + 1; r < R; r++) {
      var near = (r - HZ) / (R - HZ);
      for (c = 0; c < C; c++) {
        var q2 = hash(c * 3 + 1, r * 7 + 2);
        if (q2 < 0.06 + 0.12 * near) put(q2 < 0.03 ? '-' : q2 < 0.07 ? '.' : q2 < 0.1 ? '~' : '_', c, r, rgb(150, 170, 200), 0.22 + 0.25 * near);
      }
    }
    // A sled track curving across the snow.
    for (c = 0; c < C; c += 1) {
      var tr = Math.round(R - 4 - 6 * Math.sin(c / C * Math.PI) - 2 * Math.sin(c * 0.05));
      if (Math.abs(c - CX) > 16 && c % 2 === 0) put('=', c, tr, rgb(120, 140, 170), 0.3);
    }
    return cv;
  };

  Scene.prototype.draw = function () {
    var g = this.g, t = this.t || 0, self = this;
    var W = this.cv.width, H = this.cv.height;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.font = this.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    if (this.vis > 0) {
      g.globalAlpha = this.vis;
      g.drawImage(this.bg, 0, 0);
      g.globalAlpha = 1;
      // Twinkling stars.
      this.stars.forEach(function (s) {
        var a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
        self.char(s.ch, s.c, s.r, rgb(220, 225, 255), a * self.vis);
      });
      // Fresh snow whitening the plain.
      if (this.snow > 0.02) {
        for (var r = HZ + 1; r < R; r++) {
          for (var c = 0; c < C; c++) {
            var q = hash(c * 5 + 3, r * 11 + 1);
            if (q < 0.13 * this.snow) this.char(q < 0.05 * this.snow ? '~' : '.', c, r, SNOW, 0.5 * this.vis);
          }
        }
      }
      // Shooting star.
      if (this.meteor) {
        var m = this.meteor, k = (t - m.born) / 0.9;
        for (var i = 0; i < 10; i++) {
          var kk = k - i * 0.025;
          if (kk < 0 || kk > 1) continue;
          var mc = m.x + m.dir * kk * 40, mr = m.y + kk * 9;
          this.char(i === 0 ? '*' : (m.dir > 0 ? '\\' : '/'), mc, mr, rgb(255, 250, 220), (1 - i / 10) * Math.sin(Math.PI * Math.min(1, k)));
        }
      }
    }

    // Snow behind the tree (the far layers).
    this.flakes.forEach(function (f) { if (f.layer < 2) self.char(f.layer ? '*' : '.', f.x, f.y, SNOW, f.layer ? 0.55 : 0.4); });

    this.drawSleigh();
    if (this.state !== 'empty') this.drawTree();
    this.drawPresents();

    // Near snow, in front of everything.
    this.flakes.forEach(function (f) { if (f.layer === 2) self.char('*', f.x, f.y, SNOW, 0.85); });

    // Particles and shockwaves.
    g.globalCompositeOperation = 'lighter';
    this.particles.forEach(function (q) {
      var a = 1 - q.age / q.life;
      self.char(q.ch, q.x, q.y, q.color, a);
    });
    this.rings.forEach(function (ring) {
      var k = (t - ring.born) / 1.1, rad = ring.max * smooth(k);
      g.strokeStyle = css(ring.color, 0.5 * (1 - k));
      g.lineWidth = Math.max(1, self.ch * 0.15);
      g.beginPath();
      g.ellipse((ring.c + 0.5) * self.cw, (ring.r + 0.5) * self.ch, rad * self.cw, rad * self.ch * (ring.flat ? 0.18 : 0.6), 0, 0, 2 * Math.PI);
      g.stroke();
    });
    g.globalCompositeOperation = 'source-over';

    // Your fingertip: a glowing sparkle with a trail.
    if (this.trail.length) {
      g.globalCompositeOperation = 'lighter';
      this.trail.forEach(function (p) { self.char('.', p.c, p.r, GOLD, 0.8 * (1 - (t - p.t) / 0.45)); });
      if (this.cursor) {
        this.drawGlow(this.cursor.c, this.cursor.r, GOLD, 1.4, 0.8);
        this.char('+', this.cursor.c, this.cursor.r, rgb(255, 245, 200), 1);
      }
      g.globalCompositeOperation = 'source-over';
    }

    // Twirl wind-up: a ring of dots filling round the axis.
    if (this.state === 'empty' && this.charge > 0) {
      var n = 24, fill = Math.min(1, this.charge / 0.5);
      for (i = 0; i < n; i++) {
        var a2 = -Math.PI / 2 + i / n * 2 * Math.PI;
        this.char(i / n < fill ? '*' : '.', CX + Math.cos(a2) * 9, 25 + Math.sin(a2) * 4.5, i / n < fill ? GOLD : GOLD_DIM, i / n < fill ? 1 : 0.4);
      }
    }

    if (this.toastText && t < this.toastUntil) {
      var ta = Math.min(1, (this.toastUntil - t) * 2);
      g.font = 'bold ' + this.font;
      this.char(this.toastText, C / 2, 1.6, GOLD, ta);
      g.font = this.font;
    }
  };

  Scene.prototype.drawTree = function () {
    var g = this.g, t = this.t, self = this;
    var S = this.samples, zb = this.zbuf, cell = this.cellS;
    zb.fill(1e9);
    cell.fill(-1);
    var A = this.spin + Math.sin(t * 0.8) * 0.015 * (1 + (this.snowing ? 2 : 0)) + this.wobble * 0.08 * Math.sin(t * 12);
    var ca = Math.cos(A), sa = Math.sin(A);
    var building = this.state === 'building', leaving = this.state === 'dismantling';
    var b = building ? this.build : leaving ? 1 - this.out : 1, FL = 0.12;
    var flying = [];

    for (var i = 0; i < S.length; i++) {
      var s = S[i];
      var land = s.delay + FL;
      if (b < s.delay) continue;                         // not yet (or already gone)
      var x = s.x * ca - s.z * sa, z = s.x * sa + s.z * ca;
      if (b < land) {                                    // in flight on the vortex
        if (s.h < 0.45) flying.push([s, (b - s.delay) / FL]);
        continue;
      }
      var c = Math.round(CX + x * KX), r = Math.round(TOP + (s.y * COSP - z * SINP) * KY);
      if (c < 0 || c >= C || r < 0 || r >= R) continue;
      var k = r * C + c;
      if (z < zb[k]) { zb[k] = z; cell[k] = i; }
    }

    // Body first (soft dark green under the characters), then the characters.
    var lit = [];
    for (var k2 = 0; k2 < cell.length; k2++) {
      var si = cell[k2];
      if (si < 0) continue;
      var sm = S[si];
      var rc = k2 % C, rr = (k2 / C) | 0;
      var col, chr, body, alpha = 1;
      var px = sm.x * ca - sm.z * sa, pz = sm.x * sa + sm.z * ca;
      if (sm.kind === 'trunk') { col = BARK; chr = '|'; body = scale(BARK, 0.4); }
      else if (sm.kind === 'tub') {
        var fr = -pz / 0.09;                              // front-facing is lit
        col = mix(scale(WOOD, 0.45), WOOD, clamp(0.5 + 0.5 * fr - 0.3 * px / 0.09, 0, 1));
        chr = (rr % 2) ? '=' : '#'; body = scale(WOOD, 0.25);
      } else {
        var rho = Math.hypot(px, pz) || 1e-6;
        var nx = px / rho, nz = pz / rho, ny = -0.6;
        var nn = Math.hypot(nx, ny, nz);
        nx /= nn; ny /= nn; nz /= nn;
        var lam = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
        var rim = Math.pow(Math.max(0, nx * RIM[0] + ny * RIM[1] + nz * RIM[2]), 2);
        var depth = sm.kind === 'valley' ? 0.32 : 0.45 + 0.55 * clamp(rho / radiusAt(sm.y), 0, 1);
        var br = (0.12 + 0.88 * lam) * depth * (0.9 + 0.2 * sm.h2);
        // Light spill from nearby bulbs.
        col = ramp(br);
        col = mix(col, MOONLIT, rim * 0.3 * depth);
        body = ramp(0.1 + br * 0.45);
        if (br < 0.16) chr = sm.h < 0.6 ? '.' : ',';
        else if (br < 0.26) chr = sm.h < 0.5 ? ',' : ':';
        else if (sm.h > 0.9) chr = '\'';
        else {
          var dx = sm.dx * ca - sm.dz * sa, dz = sm.dx * sa + sm.dz * ca;
          chr = lineGlyph(Math.atan2((sm.dy * COSP - dz * SINP) * KY, dx * KX) * 180 / Math.PI);
        }
        // Snow settles on the upward-facing tips first.
        if (this.snow > 0.05 && sm.kind !== 'valley' && sm.h2 < this.snow * 0.55 * (0.4 + 0.6 * lam)) {
          col = mix(col, SNOW, 0.75);
          if (sm.h2 < this.snow * 0.25) chr = '*';
        }
      }
      if (leaving) alpha = 1;
      g.fillStyle = css(body, 0.8);
      g.fillRect(rc * this.cw - 0.5, rr * this.ch - 0.5, this.cw + 1, this.ch + 1);
      lit.push(chr, rc, rr, col, alpha);
    }
    for (var j = 0; j < lit.length; j += 5) {
      if (lit[j] !== ' ') this.char(lit[j], lit[j + 1], lit[j + 2], lit[j + 3], lit[j + 4]);
    }

    // Characters whirling in (or out) on their own 3D spirals.
    g.globalCompositeOperation = 'lighter';
    var dir = this.buildDir || 1;
    flying.forEach(function (f) {
      var s = f[0], k = clamp(f[1], 0, 1), e = 1 - Math.pow(1 - k, 2);
      var swirl = (1 - e) * 5 * Math.PI * dir;
      var ang = s.phi + A + swirl, rad = s.rho * (1 + (leaving ? 3.5 : 2.2) * (1 - e));
      var y = s.y - (1 - e) * (leaving ? 0.9 : 0.45);
      var x = rad * Math.cos(ang), z = rad * Math.sin(ang);
      var p = self.project(x, y, z);
      var spark = SPARK_COLORS[Math.floor(s.h2 * 4) % 4];
      self.char(s.h2 < 0.5 ? '*' : '+', p.c, p.r, mix(spark, ramp(0.6), e), 0.25 + 0.75 * Math.sqrt(k));
    });
    g.globalCompositeOperation = 'source-over';

    if (this.state === 'standing' || leaving) this.drawDecor(A, zb);
    if (this.star) this.drawStar();
  };

  Scene.prototype.drawDecor = function (A, zb) {
    var t = this.t, self = this, g = this.g;
    var ca = Math.cos(A), sa = Math.sin(A);
    var modes = ['twinkle', 'chase', 'alternate', 'wave'];
    var mode = this.litDone ? modes[Math.floor((t - this.litAt) / 12) % 4] : 'steady';
    var glows = [];
    this.decor.forEach(function (d) {
      if (!d.shown) return;
      var a = d.phi;
      var x0 = d.rho * Math.cos(a), z0 = d.rho * Math.sin(a);
      var x = x0 * ca - z0 * sa, z = x0 * sa + z0 * ca;
      if (d.kind !== 'bulb' && d.kind !== 'tinsel') x += Math.sin(t * 1.3 + d.swing) * 0.004;   // baubles swing a little
      var p = self.project(x, d.y, z);
      var c = Math.round(p.c), r = Math.round(p.r);
      if (c < 0 || c >= C || r < 0 || r >= R) return;
      var front = -z / (d.rho || 1);                      // 1 facing us, -1 at the back
      var hidden = zb[r * C + c] < z - 0.02;
      var vis = hidden ? 0.22 : clamp(0.55 + 0.6 * front, 0.25, 1);
      var age = t - d.born, pop = smooth(age / 0.25);
      if (d.kind === 'bulb') {
        var on = 1;
        if (mode === 'twinkle') on = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.3 + (d.seq % 5) * 0.37) + d.seq));
        else if (mode === 'chase') on = ((d.seq >> 1) + Math.floor(t * 6)) % 4 === 0 ? 1 : 0.3;
        else if (mode === 'alternate') on = ((d.seq >> 1) % 2) === (Math.floor(t * 1.5) % 2) ? 1 : 0.25;
        var color = mode === 'wave' ? hsl((d.u * 2 - t * 0.25) % 1) : d.color;
        if (d.flare) on = Math.min(1.6, on + d.flare);
        glows.push([p.c, p.r, color, 1.5 + 0.8 * Math.min(1, on), vis * on * pop * 0.8]);
        self.char('o', p.c, p.r, mix(color, WHITE, 0.35 * on), vis * pop);
      } else if (d.kind === 'tinsel') {
        self.char('~', p.c, p.r, (d.seq + Math.floor(t * 3)) % 3 ? GOLD : GOLD_DIM, vis * pop * 0.9);
      } else {
        var chr = d.kind === 'bauble' ? '@' : d.kind === 'small' ? 'o' : d.kind === 'cane' ? 'J' : '&';
        var col = d.kind === 'cane' && Math.floor(t * 2 + d.swing) % 2 ? WHITE : d.color;
        self.char(chr, p.c, p.r, col, vis * pop);
        if (!hidden && front > 0.3 && Math.sin(t * 0.9 + d.swing * 3) > 0.97) glows.push([p.c - 0.2, p.r - 0.2, WHITE, 0.8, 0.7]);
      }
    });
    this.decor.forEach(function (d) { if (d.flare) d.flare = Math.max(0, d.flare - 0.03); });
    g.globalCompositeOperation = 'lighter';
    glows.forEach(function (q) { self.drawGlow(q[0], q[1], q[2], q[3], q[4]); });
    g.globalCompositeOperation = 'source-over';
  };

  function hsl(h) {
    h = ((h % 1) + 1) % 1;
    var f = function (n) { var k = (n + h * 12) % 12; return 255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
    return [f(0), f(8), f(4)];
  }

  // The star: pops in with an elastic bounce, then breathes; sparkles orbit it.
  Scene.prototype.drawStar = function () {
    var t = this.t, s = this.star, g = this.g, self = this;
    var age = t - s.born, k = clamp(age / 0.6, 0, 1);
    var bounce = 1 + Math.sin(k * Math.PI * 3) * (1 - k) * 0.6;
    var breathe = 1 + 0.08 * Math.sin(t * 2.2);
    var r0 = TOP - 2, c0 = CX;
    g.globalCompositeOperation = 'lighter';
    this.drawGlow(c0, r0, GOLD, 4.5 * bounce * breathe, 0.75);
    this.drawGlow(c0, r0, WHITE, 1.5 * bounce, 0.6);
    // Rays turning slowly.
    for (var i = 0; i < 8; i++) {
      var a = t * 0.4 + i * Math.PI / 4, len = 3.5 + Math.sin(t * 3 + i) * 0.8;
      for (var j = 2; j < len; j++) {
        self.char('.', c0 + Math.cos(a) * j * 1.7, r0 + Math.sin(a) * j * 0.6, GOLD, 0.35 * (1 - j / len));
      }
    }
    g.globalCompositeOperation = 'source-over';
    var art = [[' ', '\\', '|', '/', ' '], ['-', '-', '*', '-', '-'], [' ', '/', '|', '\\', ' ']];
    if (bounce > 1.2) art = [[' ', ' ', '|', ' ', ' '], ['-', '=', '#', '=', '-'], [' ', ' ', '|', ' ', ' ']];
    art.forEach(function (row, ri) {
      row.forEach(function (ch, ci) {
        if (ch !== ' ') self.char(ch, c0 - 2 + ci, r0 - 1 + ri, ci === 2 && ri === 1 ? WHITE : GOLD, 1);
      });
    });
    // Sparkles on a tilted ring.
    g.globalCompositeOperation = 'lighter';
    for (i = 0; i < 5; i++) {
      var b = t * 1.4 + i * 2 * Math.PI / 5;
      self.char(i % 2 ? '+' : '*', c0 + Math.cos(b) * 6, r0 + Math.sin(b) * 1.6 - 0.3, SPARK_COLORS[i % 4], 0.5 + 0.5 * Math.sin(b));
    }
    g.globalCompositeOperation = 'source-over';
  };

  // Presents: solid wrapped boxes with patterned paper, a ribbon and a bow.
  Scene.prototype.drawPresents = function () {
    var self = this, g = this.g, t = this.t;
    this.presents.forEach(function (p) {
      if (p.held) return;
      var squash = p.squash ? Math.max(0, 1 - (t - p.squash) / 0.18) : 0;
      var w = Math.round(p.w + squash * 2), h = Math.max(2, Math.round(p.h - squash));
      var left = Math.round(p.x - w / 2), bottom = Math.round(p.y);
      var main = p.paper[0], accent = p.paper[1], pat = p.paper[2];
      // shadow on the snow
      if (!p.landed) {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect((Math.round(p.x) - w / 2) * self.cw, GROUND * self.ch, w * self.cw, self.ch * 0.6);
      }
      for (var r = 0; r < h; r++) {
        var row = bottom - h + r;
        for (var c = 0; c < w; c++) {
          var col = left + c, top = r === 0, side = c === w - 1;
          var shade = top ? 1.15 : side ? 0.6 : 0.85;
          g.fillStyle = css(scale(main, Math.min(1.2, shade)), 1);
          g.fillRect(col * self.cw, row * self.ch, self.cw + 0.5, self.ch + 0.5);
          var ch = ' ', cc = accent;
          if (pat === 'stripes') ch = (c + r) % 3 === 0 ? '/' : ' ';
          else if (pat === 'checks') ch = (c + r) % 2 ? '#' : ' ';
          else if (pat === 'dots') ch = (c % 3 === 1 && r % 2 === 1) ? 'o' : ' ';
          else ch = (c % 4 === 1 && r % 2 === 0) ? '*' : ' ';
          if (c === Math.floor(w / 2)) { ch = '|'; cc = accent; }
          if (top) ch = c === Math.floor(w / 2) ? '+' : '_';
          if (top && self.snow > 0.3) { ch = '~'; cc = SNOW; }
          if (ch !== ' ') self.char(ch, col, row, mix(cc, WHITE, top ? 0.2 : 0), top ? 1 : 0.85);
        }
      }
      var bow = Math.floor(t * 2 + p.glint) % 7 ? '(\\o/)' : '<\\o/>';
      for (var i = 0; i < 5; i++) self.char(bow[i], left + Math.floor(w / 2) - 2 + i, bottom - h - 1, accent, 1);
    });
  };

  Scene.C = C;
  Scene.R = R;
  global.Scene = Scene;
})(window);
