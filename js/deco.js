/* Robotics drawings in the side margins (wide screens only). One fixed canvas behind
   the page; it only draws in the empty space left and right of the content column.
   Modes: blueprint (still CAD-style arm), reach (the arm reaches for the cursor),
   path (a planned route the robot follows as you scroll), lidar (a slow scan). */
(function () {
  var el = document.currentScript;
  // A design per margin: data-left / data-right = blueprint | reach | path | lidar | none
  var cfg = window.DECO_CONFIG || {
    left: (el && el.dataset.left) || 'blueprint',
    right: (el && el.dataset.right) || 'lidar'
  };
  function uses(m) { return cfg.left === m || cfg.right === m; }
  var MIN_W = 1200, TOP = 0;          // TOP: the canvas's top, in page coordinates
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var cv = document.createElement('canvas');
  cv.className = 'deco';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  var g = cv.getContext('2d');
  var W = 0, H = 0, dpr = 1, col = {}, boxes = [], scenes = [];
  var FONT = '10px "IBM Plex Mono", ui-monospace, monospace';

  function readColors() {
    var cs = getComputedStyle(document.documentElement);
    ['dim', 'muted', 'border', 'accent', 'text', 'bg'].forEach(function (k) { col[k] = cs.getPropertyValue('--' + k).trim(); });
  }

  // Deterministic randomness, so the drawings don't change between visits.
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // ---------- helpers ----------
  var flip = 1, fx = 0;                 // left margin is drawn mirrored around fx
  function begin(box) {
    g.save();
    flip = box.side === 'L' ? -1 : 1;
    fx = box.x0 + box.x1;
    if (flip < 0) { g.translate(fx, 0); g.scale(-1, 1); }
  }
  function end() { g.restore(); flip = 1; }
  function text(s, x, y, color, align) {   // text is never mirrored
    g.save();
    g.translate(x, y);
    if (flip < 0) g.scale(-1, 1);
    g.fillStyle = color || col.muted;
    g.font = FONT;
    g.textAlign = flip < 0 ? ({ left: 'right', right: 'left' }[align || 'left'] || 'center') : (align || 'left');
    g.textBaseline = 'middle';
    g.fillText(s, 0, 0);
    g.restore();
  }
  function line(x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  function circle(x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) g.fill(); else g.stroke(); }
  function deg(a) { return Math.round(a * 180 / Math.PI); }

  // ---------- the arm (blueprint + reach) ----------
  function armGeom(box) {
    var w = Math.min(box.w, 250);
    var bx = box.x0 + (box.w - w) / 2 + 0.26 * w, by = box.cy + 0.32 * w;
    return { w: w, bx: bx, by: by, L: [0.5 * w, 0.42 * w, 0.15 * w], R: [0.045 * w, 0.038 * w, 0.028 * w] };
  }
  function capsule(a, b, r) {
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.beginPath();
    g.arc(b[0], b[1], r, ang - Math.PI / 2, ang + Math.PI / 2);
    g.arc(a[0], a[1], r, ang + Math.PI / 2, ang + Math.PI * 1.5);
    g.closePath();
    g.stroke();
  }
  function drawArm(box, A, live) {
    var G = armGeom(box), w = G.w, L = G.L, R = G.R;
    var p = [[G.bx, G.by]];
    for (var i = 0; i < 3; i++) p.push([p[i][0] + L[i] * Math.cos(A[i]), p[i][1] - L[i] * Math.sin(A[i])]);
    begin(box);
    g.lineWidth = 1;

    // registration marks around the sheet
    var sx0 = G.bx - 0.3 * w, sx1 = G.bx + 0.82 * w, sy0 = G.by - 1.05 * w, sy1 = G.by + 0.5 * w;
    g.strokeStyle = col.border;
    [[sx0, sy0, 1, 1], [sx1, sy0, -1, 1], [sx0, sy1, 1, -1], [sx1, sy1, -1, -1]].forEach(function (c) {
      line(c[0], c[1], c[0] + 10 * c[2], c[1]); line(c[0], c[1], c[0], c[1] + 10 * c[3]);
    });

    // ground + pedestal
    g.strokeStyle = col.dim;
    var pw = 0.36 * w, ph = 0.08 * w, gy = G.by + ph + 0.02 * w;
    line(G.bx - pw * 0.8, gy, G.bx + pw * 0.8, gy);
    g.strokeStyle = col.border;
    for (var hx = G.bx - pw * 0.8; hx < G.bx + pw * 0.8; hx += 6) line(hx, gy + 1, hx - 5, gy + 6);
    g.strokeStyle = col.dim;
    g.beginPath();
    g.moveTo(G.bx - pw / 2, gy); g.lineTo(G.bx - pw / 3, G.by + 0.02 * w);
    g.lineTo(G.bx + pw / 3, G.by + 0.02 * w); g.lineTo(G.bx + pw / 2, gy); g.stroke();

    // links + joints
    for (i = 0; i < 3; i++) capsule(p[i], p[i + 1], R[i]);
    for (i = 0; i < 3; i++) {
      g.fillStyle = col.bg; circle(p[i][0], p[i][1], R[i] * 0.75, true);
      g.strokeStyle = col.dim; circle(p[i][0], p[i][1], R[i] * 0.75);
      line(p[i][0] - 2, p[i][1], p[i][0] + 2, p[i][1]); line(p[i][0], p[i][1] - 2, p[i][0], p[i][1] + 2);
    }
    // gripper
    var e = p[3], a3 = A[2], nx = -Math.sin(a3), ny = -Math.cos(a3), fx3 = Math.cos(a3), fy3 = -Math.sin(a3), gap = 0.035 * w;
    [-1, 1].forEach(function (s) {
      var bx2 = e[0] + nx * gap * s, by2 = e[1] + ny * gap * s;
      line(e[0], e[1], bx2, by2);
      line(bx2, by2, bx2 + fx3 * 0.06 * w, by2 + fy3 * 0.06 * w);
    });

    // joint angles: dashed arcs + labels
    g.setLineDash([2, 3]);
    g.strokeStyle = col.border;
    var ref = [0, A[0], A[1]];
    for (i = 0; i < 3; i++) {
      var r = [0.16, 0.12, 0.1][i] * w, a0 = ref[i], a1 = A[i];
      line(p[i][0], p[i][1], p[i][0] + (r + 6) * Math.cos(a0), p[i][1] - (r + 6) * Math.sin(a0));
      g.beginPath();
      g.arc(p[i][0], p[i][1], r, -Math.max(a0, a1), -Math.min(a0, a1));
      g.stroke();
      var mid = (a0 + a1) / 2, rel = i === 0 ? a1 : Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      text('θ' + (i + 1) + ' ' + deg(rel) + '°', p[i][0] + (r + 16) * Math.cos(mid), p[i][1] - (r + 16) * Math.sin(mid), col.muted);
    }
    g.setLineDash([]);

    // dimension line along link 1
    var ang = A[0], off = R[0] + 14, ox = Math.sin(ang) * -off, oy = Math.cos(ang) * -off;
    var d0 = [p[0][0] + ox, p[0][1] + oy], d1 = [p[1][0] + ox, p[1][1] + oy];
    g.strokeStyle = col.border;
    line(d0[0], d0[1], d1[0], d1[1]);
    [d0, d1].forEach(function (d) { line(d[0] - ox * 0.25, d[1] - oy * 0.25, d[0] + ox * 0.25, d[1] + oy * 0.25); });
    text('L1 180', (d0[0] + d1[0]) / 2 + ox * 0.9, (d0[1] + d1[1]) / 2 + oy * 0.9, col.muted, 'center');

    // tool point
    var tp = [e[0] + fx3 * 0.08 * w, e[1] + fy3 * 0.08 * w];
    g.strokeStyle = col.accent;
    circle(tp[0], tp[1], 4);
    line(tp[0] - 7, tp[1], tp[0] + 7, tp[1]); line(tp[0], tp[1] - 7, tp[0], tp[1] + 7);
    if (live) text('x ' + Math.round(tp[0] - G.bx) + '  y ' + Math.round(G.by - tp[1]), tp[0] + 10, tp[1] - 12, col.accent);

    end();
    // title block (outside the mirror, so it reads left to right on both sides)
    var tw = 1.12 * w, tx = G.bx - 0.3 * w, ty = gy + 0.16 * w;
    if (box.side === 'L') tx = fx - tx - tw;
    g.save();
    g.strokeStyle = col.border;
    g.strokeRect(tx, ty, tw, 34);
    line(tx, ty + 17, tx + tw, ty + 17);
    line(tx + tw * 0.58, ty, tx + tw * 0.58, ty + 34);
    text('ARM-01', tx + 8, ty + 9, col.muted);
    text('REV C', tx + tw * 0.58 + 8, ty + 9, col.muted);
    text('3-DOF · mm', tx + 8, ty + 26, col.dim);
    text('1:4', tx + tw * 0.58 + 8, ty + 26, col.dim);
    g.restore();
    return p;
  }

  var POSE = [75 * Math.PI / 180, 18 * Math.PI / 180, -48 * Math.PI / 180];
  function blueprint(box) { return { draw: function () { drawArm(box, POSE, false); return false; } }; }

  var mouse = null;
  function reach(box) {
    var A = POSE.slice(), G = armGeom(box);
    function target() {
      if (!mouse) return POSE;
      var mx = box.side === 'L' ? (box.x0 + box.x1) - mouse[0] : mouse[0];
      mx = Math.max(box.x0 + 12, Math.min(box.x1 - 12, mx));
      var my = Math.max(G.by - 0.95 * G.w, Math.min(G.by - 0.1 * G.w, mouse[1]));
      var dx = mx - G.bx, dy = G.by - my, L1 = G.L[0], L2 = G.L[1], L3 = G.L[2];
      var a3 = Math.atan2(dy, dx);
      var wx = dx - (L3 + 0.08 * G.w) * Math.cos(a3), wy = dy - (L3 + 0.08 * G.w) * Math.sin(a3);
      var d = Math.max(Math.abs(L1 - L2) + 2, Math.min(L1 + L2 - 2, Math.hypot(wx, wy)));
      var base = Math.atan2(wy, wx);
      var a1 = base + Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
      a1 = Math.max(0.7, Math.min(2.1, a1));
      var ex = L1 * Math.cos(a1), ey = L1 * Math.sin(a1);
      var a2 = Math.atan2(wy - ey, wx - ex);
      return [a1, a2, Math.atan2(dy - (ey + L2 * Math.sin(a2)), dx - (ex + L2 * Math.cos(a2)))];
    }
    return {
      draw: function (dt) {
        var T = target(), moving = false;
        for (var i = 0; i < 3; i++) {
          var d = Math.atan2(Math.sin(T[i] - A[i]), Math.cos(T[i] - A[i]));
          if (Math.abs(d) > 0.002) moving = true;
          A[i] += d * Math.min(1, dt * 3);
        }
        drawArm(box, A, true);
        return moving && !reduce;
      }
    };
  }

  // ---------- path planner ----------
  function path(box, seed) {
    var r = rng(seed), s = 18;
    var cols = Math.floor(box.w / s), rows = Math.floor((box.y1 - box.y0) / s);
    var ox = box.x0 + (box.w - (cols - 1) * s) / 2, oy = box.y0 + ((box.y1 - box.y0) - (rows - 1) * s) / 2;
    var c = Math.floor(cols * (0.3 + 0.4 * r())), pts = [[c, 0]], used = {}, row = 0;
    used[c + ',0'] = 1;
    while (row < rows - 1) {
      var down = 2 + Math.floor(r() * 4);
      for (var k = 0; k < down && row < rows - 1; k++) { row++; used[c + ',' + row] = 1; }
      pts.push([c, row]);
      if (row >= rows - 1) break;
      var nc = Math.max(1, Math.min(cols - 2, c + (r() < 0.5 ? -1 : 1) * (1 + Math.floor(r() * 3))));
      var step = nc > c ? 1 : -1;
      while (c !== nc) { c += step; used[c + ',' + row] = 1; }
      pts.push([c, row]);
    }
    var obs = [];
    for (var n = 0; n < rows * 0.7; n++) {
      var w = 1 + Math.floor(r() * 2), h = 1 + Math.floor(r() * 2), x = Math.floor(r() * (cols - w)), y = Math.floor(r() * (rows - h)), ok = true;
      for (var i = -1; i <= w && ok; i++) for (var j = -1; j <= h && ok; j++) if (used[(x + i) + ',' + (y + j)]) ok = false;
      if (ok) { obs.push([x, y, w, h]); for (i = 0; i < w; i++) for (j = 0; j < h; j++) used[(x + i) + ',' + (y + j)] = 2; }
    }
    var P = pts.map(function (q) { return [ox + q[0] * s, oy + q[1] * s]; }), segs = [], total = 0;
    for (i = 1; i < P.length; i++) { var l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); segs.push(l); total += l; }
    function at(u) {
      var d = u * total;
      for (var i = 0; i < segs.length; i++) {
        if (d <= segs[i] || i === segs.length - 1) {
          var f = segs[i] ? Math.min(1, d / segs[i]) : 0;
          return { x: P[i][0] + (P[i + 1][0] - P[i][0]) * f, y: P[i][1] + (P[i + 1][1] - P[i][1]) * f, i: i, a: Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]) };
        }
        d -= segs[i];
      }
    }
    // Where along the route the robot is level with the middle of the screen.
    function uAt(y) {
      if (y <= P[0][1]) return 0;
      var d = 0;
      for (var i = 0; i < segs.length; i++) {
        var a = P[i], b = P[i + 1];
        if (b[1] > a[1] && y <= b[1]) return (d + (y - a[1])) / total;
        d += segs[i];
      }
      return 1;
    }
    var shown = -1;
    return {
      draw: function (dt) {
        var max = document.documentElement.scrollHeight - innerHeight;
        var prog = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
        var target = uAt(P[0][1] + prog * (P[P.length - 1][1] - P[0][1]));
        if (shown < 0 || reduce) shown = target;
        else { var dd = target - shown; shown = Math.abs(dd) < 0.0005 ? target : shown + dd * Math.min(1, dt * 6); }
        var u = shown, q = at(u), i, j;
        begin(box);
        g.fillStyle = col.border;
        for (i = 0; i < cols; i++) for (j = 0; j < rows; j++) g.fillRect(ox + i * s - 0.75, oy + j * s - 0.75, 1.5, 1.5);
        g.strokeStyle = col.dim;
        obs.forEach(function (o) {
          var x = ox + o[0] * s - s / 2 + 3, y = oy + o[1] * s - s / 2 + 3, w = o[2] * s - 6, h = o[3] * s - 6;
          g.strokeRect(x, y, w, h);
          g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
          g.strokeStyle = col.border;
          for (var k = -h; k < w; k += 5) line(x + k, y + h, x + k + h, y);
          g.restore();
        });
        g.setLineDash([3, 4]); g.strokeStyle = col.dim;
        g.beginPath(); P.forEach(function (p, k) { k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke();
        g.setLineDash([]); g.strokeStyle = col.accent; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(P[0][0], P[0][1]);
        for (i = 1; i <= q.i; i++) g.lineTo(P[i][0], P[i][1]);
        g.lineTo(q.x, q.y); g.stroke(); g.lineWidth = 1;
        g.strokeStyle = col.dim; circle(P[0][0], P[0][1], 4);
        var e = P[P.length - 1];
        g.strokeRect(e[0] - 4, e[1] - 4, 8, 8); line(e[0] - 4, e[1] - 4, e[0] + 4, e[1] + 4); line(e[0] + 4, e[1] - 4, e[0] - 4, e[1] + 4);
        // the robot: a square with a heading tick and a dashed sensor range
        g.setLineDash([2, 3]); g.strokeStyle = col.border; circle(q.x, q.y, 24); g.setLineDash([]);
        g.save(); g.translate(q.x, q.y); g.rotate(q.a);
        g.fillStyle = col.bg; g.fillRect(-5, -5, 10, 10);
        g.strokeStyle = col.accent; g.strokeRect(-5, -5, 10, 10); line(0, 0, 9, 0);
        g.restore();
        text(Math.round(u * 100) + '%', q.x + 30, q.y, col.muted);
        end();
        return shown !== target;
      }
    };
  }

  // ---------- lidar ----------
  // A robot drives a loop around a room, spinning its lidar. Every hit becomes a point in
  // the map, which builds up as it explores and slowly fades; a person walking along the
  // far wall shows up as a blue cluster that moves.
  function lidar(box, seed) {
    var r = rng(seed), cx = (box.x0 + box.x1) / 2, cy = box.cy;
    var hw = box.w / 2 - 8, hh = Math.min((box.y1 - box.y0) / 2 - 16, box.w * 1.1);
    var segs = [], circles = [];
    function rect(x0, y0, x1, y1) { segs.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]); }
    function X(u) { return cx + u * hw; }
    function Y(v) { return cy + v * hh; }
    var L = X(-1), R = X(1), T = Y(-1), B = Y(1), dn = Y(0.35);
    segs.push([L, T, R, T], [R, T, R, dn - 22], [R, dn + 22, R, B], [R, B, L, B], [L, B, L, T]);    // room + doorway
    segs.push([L, Y(-0.05), X(-0.35), Y(-0.05)]);                                                    // a half wall
    rect(X(-0.75), Y(-0.62), X(-0.3), Y(-0.45));                                                    // a table
    rect(X(0.25), Y(0.45), X(0.7), Y(0.68));                                                        // a crate
    circles.push([X(0.45), Y(-0.3), 9], [X(-0.55), Y(0.4), 6]);                                     // pillars
    // the robot's loop through the free space (a closed Catmull-Rom spline)
    var way = [[0, -0.8], [0.65, -0.7], [0.6, 0.05], [0.05, 0.2], [-0.15, 0.8], [-0.75, 0.75], [-0.2, 0.35], [-0.1, -0.3]]
      .map(function (q) { return [X(q[0]), Y(q[1])]; });
    function spline(u) {
      var n = way.length, f = ((u % 1) + 1) % 1 * n, i = Math.floor(f), t = f - i;
      var p0 = way[(i + n - 1) % n], p1 = way[i], p2 = way[(i + 1) % n], p3 = way[(i + 2) % n];
      function c(k) { return 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t); }
      return [c(0), c(1)];
    }
    var LOOP = 70;                                   // seconds per lap
    function person(t) {                             // walks up and down along the far wall
      var k = (Math.sin(t * 0.35) + 1) / 2;
      return [X(0.86), Y(-0.85 + 0.95 * k), 5];
    }
    function cast(ox, oy, a, pc) {
      var dx = Math.cos(a), dy = Math.sin(a), best = 1e9, dyn = false;
      segs.forEach(function (s) {
        var ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) return;
        var t = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den, u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
        if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
      });
      circles.concat([pc]).forEach(function (c, i) {
        var fx2 = ox - c[0], fy2 = oy - c[1], b = fx2 * dx + fy2 * dy, cc = fx2 * fx2 + fy2 * fy2 - c[2] * c[2], disc = b * b - cc;
        if (disc >= 0) { var t = -b - Math.sqrt(disc); if (t > 0 && t < best) { best = t; dyn = i === circles.length; } }
      });
      if (best > 260) return null;                   // out of range
      best += (r() - 0.5) * 1.4;
      return [ox + dx * best, oy + dy * best, dyn];
    }
    var SPIN = Math.PI * 2 / 2.4, STEP = Math.PI / 240, FADE = 12, DFADE = 1.2, MAXP = 3000;
    var pts = [], ang = 0, trail = [], lastTrail = -1;
    if (reduce) {                                    // a still: one full sweep from one spot
      var o = spline(0.1), pc0 = person(0);
      for (var a0 = 0; a0 < Math.PI * 2; a0 += STEP) { var h0 = cast(o[0], o[1], a0, pc0); if (h0) pts.push([h0[0], h0[1], 0, h0[2]]); }
    }
    return {
      draw: function (dt, t) {
        var u = reduce ? 0.1 : t / LOOP, pos = spline(u), ahead = spline(u + 0.002), pc = person(t);
        var head = Math.atan2(ahead[1] - pos[1], ahead[0] - pos[0]);
        if (!reduce) {
          var to = ang + SPIN * dt;
          for (; ang < to; ang += STEP) {
            var h = cast(pos[0], pos[1], ang, pc);
            if (h) pts.push([h[0], h[1], t, h[2]]);
          }
          ang %= Math.PI * 2;
          if (pts.length > MAXP) pts.splice(0, pts.length - MAXP);
          if (t - lastTrail > 0.25) { trail.push(pos); lastTrail = t; if (trail.length > 160) trail.shift(); }
        }
        begin(box);
        // the robot's trail
        g.setLineDash([2, 4]); g.strokeStyle = col.border;
        g.beginPath(); trail.forEach(function (q, k) { k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
        g.setLineDash([]);
        // the map
        var live = 0;
        pts.forEach(function (q) {
          var age = reduce ? 0 : t - q[2], al = q[3] ? 1 - age / DFADE : 1 - age / FADE;
          if (al <= 0) return;
          live++;
          g.globalAlpha = q[3] ? al : 0.25 + 0.75 * al;
          g.fillStyle = q[3] ? col.accent : col.muted;
          g.fillRect(q[0] - 1, q[1] - 1, 2, 2);
        });
        g.globalAlpha = 1;
        // the beam
        if (!reduce) {
          var hb = cast(pos[0], pos[1], ang, pc) || [pos[0] + 260 * Math.cos(ang), pos[1] + 260 * Math.sin(ang)];
          g.save(); g.beginPath(); g.moveTo(pos[0], pos[1]);
          g.arc(pos[0], pos[1], Math.hypot(hb[0] - pos[0], hb[1] - pos[1]), ang - 0.5, ang); g.closePath();
          g.globalAlpha = 0.07; g.fillStyle = col.accent; g.fill(); g.restore();
          g.globalAlpha = 0.55; g.strokeStyle = col.accent; line(pos[0], pos[1], hb[0], hb[1]); g.globalAlpha = 1;
        }
        // the robot: a rounded body with a heading tick and the lidar on top
        g.save(); g.translate(pos[0], pos[1]); g.rotate(head);
        g.fillStyle = col.bg; g.strokeStyle = col.text;
        g.beginPath(); g.moveTo(-7, -5); g.lineTo(5, -5); g.quadraticCurveTo(8, -5, 8, -2); g.lineTo(8, 2);
        g.quadraticCurveTo(8, 5, 5, 5); g.lineTo(-7, 5); g.closePath(); g.fill(); g.stroke();
        line(8, 0, 12, 0);
        g.restore();
        g.fillStyle = col.accent; circle(pos[0], pos[1], 1.8, true);
        text('slam · ' + live + ' pts', pos[0], pos[1] + 18, col.dim, 'center');
        end();
        return !reduce;
      }
    };
  }

  // ---------- layout + loop ----------
  var MODES = { blueprint: blueprint, reach: reach, path: path, lidar: lidar };
  var sizeKey = '';
  function layout() {
    var w = document.documentElement.clientWidth;
    var top = document.querySelector('.intro').getBoundingClientRect().top + scrollY;
    var bottom = document.querySelector('.foot').getBoundingClientRect().top + scrollY - 40;
    var key = [w, top, bottom, innerWidth, window.devicePixelRatio].join();
    if (key === sizeKey) return;          // nothing moved: keep the scenes (and the lidar's map)
    sizeKey = key;
    dpr = window.devicePixelRatio || 1;
    W = w;
    TOP = top; H = Math.max(0, bottom - top);
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.top = top + 'px';
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    boxes = []; scenes = [];
    if (innerWidth < MIN_W) return;
    var m = document.querySelector('main').getBoundingClientRect(), cl = m.left + 24, cr = m.right - 24;
    var y0 = 0, y1 = H;
    var sides = [];
    if (MODES[cfg.left]) sides.push('L');
    if (MODES[cfg.right]) sides.push('R');
    sides.forEach(function (s, i) {
      var x0 = s === 'L' ? 24 : cr + 48, x1 = s === 'L' ? cl - 48 : W - 24;
      if (x1 - x0 < 140) return;
      var b = { side: s, x0: x0, x1: x1, w: x1 - x0, y0: y0, y1: y1, cy: (y0 + y1) / 2 };
      boxes.push(b);
      scenes.push(MODES[s === 'L' ? cfg.left : cfg.right](b, 7 + i * 31));
    });
  }
  var last = 0, raf = 0;
  function frame(now) {
    raf = 0;
    var t = now / 1000, dt = last ? Math.min(0.05, t - last) : 0.016;
    last = t;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var more = false;
    scenes.forEach(function (s) { if (s.draw(dt, t)) more = true; });
    if (more) kick(); else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function relayout() {            // resizing the canvas clears it: redraw at once, no blank frame
    layout();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    frame(performance.now());
  }

  readColors();
  layout();
  kick();
  addEventListener('resize', relayout);
  addEventListener('scroll', function () { if (uses('path')) kick(); }, { passive: true });
  addEventListener('mousemove', function (e) { if (uses('reach')) { mouse = [e.clientX, e.clientY + scrollY - TOP]; kick(); } }, { passive: true });
  new MutationObserver(function () { readColors(); kick(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts) document.fonts.ready.then(relayout);
  addEventListener('load', relayout);
})();
