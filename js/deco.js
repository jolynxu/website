/* Robotics drawings in the side margins (wide screens only). One fixed canvas behind
   the page; it only draws in the empty space left and right of the content column.
   Modes: blueprint (still CAD-style arm), reach (the arm reaches for the cursor),
   path (a planned route the robot follows as you scroll), lidar (a slow scan). */
(function () {
  var el = document.currentScript;
  // A design per margin: data-left / data-right = blueprint | reach | path | lidar | none
  var cfg = window.DECO_CONFIG || {
    left: (el && el.dataset.left) || 'blueprint',
    right: (el && el.dataset.right) || 'lidar',
    lidar: (el && el.dataset.lidar) || ''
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
    var gh = box.y1 - box.y0 - 26;            // leave a line under the grid for the stats
    var cols = Math.floor(box.w / s), rows = Math.floor(gh / s);
    var ox = box.x0 + (box.w - (cols - 1) * s) / 2, oy = box.y0 + (gh - (rows - 1) * s) / 2;
    var c = Math.floor(cols * (0.3 + 0.4 * r())), pts = [[c, 0]], used = {}, row = 0;
    used[c + ',0'] = 1;
    // A serpentine: short drops, then a wide sweep, mostly to the other side
    var mid = cols / 2, turns = [];
    while (row < rows - 1) {
      var down = 2 + Math.floor(r() * 2);
      for (var k = 0; k < down && row < rows - 1; k++) { row++; used[c + ',' + row] = 1; }
      pts.push([c, row]);
      if (row >= rows - 1) break;
      var cross = r() < 0.8, right = (c < mid) === cross;
      var nc = right ? c + 2 + Math.floor(r() * Math.max(1, cols - 3 - c))
                     : c - 2 - Math.floor(r() * Math.max(1, c - 2));
      nc = Math.max(1, Math.min(cols - 2, nc));
      if (nc === c) nc = c < mid ? c + 2 : c - 2;
      turns.push([c, row, nc]);
      var step = nc > c ? 1 : -1;
      while (c !== nc) { c += step; used[c + ',' + row] = 1; }
      pts.push([c, row]);
    }
    // A wall right under each turn: it's what stops the robot driving straight down
    var obs = [];
    function free(x, y) { return x >= 0 && x < cols && y < rows && !used[x + ',' + y] && !used[(x - 1) + ',' + y] && !used[(x + 1) + ',' + y]; }
    turns.forEach(function (t) {
      var x = t[0], y = t[1] + 1, dir = t[2] > x ? 1 : -1;
      if (!free(x, y)) return;
      var a = x, b = x, back = 1 + Math.floor(r() * 3), fwd = Math.floor(r() * 2);
      while (back-- > 0 && free(a - dir, y)) a -= dir;
      while (fwd-- > 0 && free(b + dir, y)) b += dir;
      var x0 = Math.min(a, b), w = Math.abs(b - a) + 1, h = 1;
      var tall = r() < 0.35;
      for (var k = x0; k < x0 + w && tall; k++) if (!free(k, y + 1)) tall = false;
      if (tall) h = 2;
      obs.push([x0, y, w, h]);
      for (var i = 0; i < w; i++) for (var j = 0; j < h; j++) used[(x0 + i) + ',' + (y + j)] = 2;
    });
    for (var n = 0; n < rows * 0.1; n++) {
      var w = 1 + Math.floor(r() * 2), h = 1 + Math.floor(r() * 2), x = Math.floor(r() * (cols - w)), y = Math.floor(r() * (rows - h)), ok = true;
      for (var i = -1; i <= w && ok; i++) for (var j = -1; j <= h && ok; j++) if (used[(x + i) + ',' + (y + j)]) ok = false;
      if (ok) { obs.push([x, y, w, h]); for (i = 0; i < w; i++) for (j = 0; j < h; j++) used[(x + i) + ',' + (y + j)] = 2; }
    }
    // The cells the search looked at: a band around the route that thins out with distance
    var seen = [], dist = {}, queue = [], cost = 0;
    Object.keys(used).forEach(function (key) { if (used[key] === 1) { dist[key] = 0; queue.push(key.split(',').map(Number)); } });
    for (var qi = 0; qi < queue.length; qi++) {
      var cx = queue[qi][0], cy = queue[qi][1], d0 = dist[cx + ',' + cy];
      if (d0 >= 3) continue;
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
        var nx = cx + dx, ny = cy + dy, nk = nx + ',' + ny;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || nk in dist || used[nk] === 2) continue;
        dist[nk] = d0 + 1; queue.push([nx, ny]);
      }
    }
    queue.forEach(function (q) {
      var d = dist[q[0] + ',' + q[1]];
      if (d === 0 || r() < [1, 0.8, 0.4, 0.12][d]) seen.push(q);
      if (d === 0) {          // route cost: one per cell, more when it hugs a wall
        var near = 0;
        for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) if (used[(q[0] + dx) + ',' + (q[1] + dy)] === 2) near = 1;
        cost += 1 + near * 0.4;
      }
    });
    var stats = 'a* · ' + seen.length + ' nodes · cost ' + cost.toFixed(1);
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
        g.fillStyle = col.dim;           // the cells the search expanded: slightly brighter dots
        seen.forEach(function (c) { g.fillRect(ox + c[0] * s - 1, oy + c[1] * s - 1, 2, 2); });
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
        // waypoints: a tick at every turn, filled once passed; the next one is labelled
        var next = -1;
        for (i = 1; i < P.length - 1; i++) {
          var passed = i <= q.i;
          g.fillStyle = passed ? col.accent : col.bg; g.strokeStyle = passed ? col.accent : col.dim;
          g.fillRect(P[i][0] - 2, P[i][1] - 2, 4, 4); g.strokeRect(P[i][0] - 2, P[i][1] - 2, 4, 4);
          if (!passed && next < 0) next = i;
        }
        if (next > 0) {
          var wl = P[next][0] < box.x0 + box.w / 2;
          text('wp ' + (next < 10 ? '0' : '') + next, P[next][0] + (wl ? -8 : 8), P[next][1] - 9, col.muted, wl ? 'right' : 'left');
        }
        g.strokeStyle = col.dim; circle(P[0][0], P[0][1], 4);
        var e = P[P.length - 1];
        g.strokeRect(e[0] - 4, e[1] - 4, 8, 8); line(e[0] - 4, e[1] - 4, e[0] + 4, e[1] + 4); line(e[0] + 4, e[1] - 4, e[0] - 4, e[1] + 4);
        var el = e[0] < box.x0 + box.w / 2;
        text('goal', e[0] + (el ? 10 : -10), e[1], col.muted, el ? 'left' : 'right');
        text(stats, box.x0 + box.w / 2, e[1] + 20, col.dim, 'center');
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
  // A robot drives around a room spinning its lidar; every hit becomes a dot in its map.
  // Optional extras (data-lidar="detect,grid,explore,drift,click"):
  //   detect  - a box tracks the trotting corgi; the robot slows and turns to watch
  //   grid    - the map drawn as an occupancy grid (seen floor shaded, walls as cells)
  //   explore - new random rooms; the robot drives toward what it hasn't seen yet
  //   drift   - the map slowly smears (odometry drift) and snaps sharp on loop closure
  //   click   - click in the room to send the robot somewhere
  var clickTargets = [];
  function lidar(box, seed) {
    var F = {};
    String(cfg.lidar || '').split(',').forEach(function (k) { if (k) F[k] = 1; });
    var r = rng(seed), cx = (box.x0 + box.x1) / 2, cy = box.cy;
    var hw = box.w / 2 - 8, hh = (box.y1 - box.y0) / 2 - 10;
    function X(u) { return cx + u * hw; }
    function Y(v) { return cy + v * hh; }
    var RANGE = 280, RAD = 9, LOOP = 70, SPIN = Math.PI * 2 / 2.4, STEP = Math.PI / 240;
    var FADE = F.grid ? 1.5 : 12, DFADE = 1.2, MAXP = 3000;
    var CS = 6, gx0 = X(-1) - 3, gy0 = Y(-1) - 3, GW = Math.ceil((2 * hw + 6) / CS), GH = Math.ceil((2 * hh + 6) / CS);
    var PC = 10, PW = Math.floor(2 * hw / PC), PH = Math.floor(2 * hh / PC);
    var px0 = X(-1) + (2 * hw - PW * PC) / 2, py0 = Y(-1) + (2 * hh - PH * PC) / 2;
    var world, seen, occ, seenCount, freeCells, pfree, pts, trail, lastTrail, ang = 0;
    var rb = { x: cx, y: cy, h: 0 }, want = 0, u = 0, mode, path, goal, waitT, doneT, det = null;
    var dr, kf, lastKf, epochs, epoch, closure = null;

    // ----- the room -----
    function makeWorld(random) {
      var segs = [], circles = [], rects = [];
      function rect(x0, y0, x1, y1) { rects.push([x0, y0, x1, y1]); segs.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]); }
      var L = X(-1), R = X(1), T = Y(-1), B = Y(1);
      if (!random) {
        var dn = Y(0.35);
        segs.push([L, T, R, T], [R, T, R, dn - 22], [R, dn + 22, R, B], [R, B, L, B], [L, B, L, T]);
        segs.push([L, Y(-0.05), X(-0.35), Y(-0.05)]);
        rect(X(-0.75), Y(-0.62), X(-0.3), Y(-0.45));
        rect(X(0.25), Y(0.45), X(0.7), Y(0.68));
        circles.push([X(0.45), Y(-0.3), 9], [X(-0.55), Y(0.4), 6]);
      } else {
        var side = Math.floor(r() * 4), dpos = 0.2 + 0.6 * r();
        [[L, T, R, T], [R, T, R, B], [R, B, L, B], [L, B, L, T]].forEach(function (w, i) {
          if (i !== side) { segs.push(w); return; }
          var len = Math.hypot(w[2] - w[0], w[3] - w[1]), ux = (w[2] - w[0]) / len, uy = (w[3] - w[1]) / len;
          var mx = w[0] + ux * len * dpos, my = w[1] + uy * len * dpos;
          segs.push([w[0], w[1], mx - ux * 22, my - uy * 22], [mx + ux * 22, my + uy * 22, w[2], w[3]]);
        });
        for (var i = 0, n = 1 + Math.floor(r() * 2); i < n; i++) {
          var y = Y(-0.6 + 1.2 * r()), len2 = 0.3 + 0.3 * r();
          segs.push(r() < 0.5 ? [L, y, X(-1 + 2 * len2), y] : [R, y, X(1 - 2 * len2), y]);
        }
        for (i = 0, n = 2 + Math.floor(r() * 2); i < n; i++) {
          var bw = 0.2 + 0.25 * r(), bh = 0.06 + 0.08 * r(), bx = -0.85 + (1.7 - bw) * r(), by = -0.85 + (1.7 - bh) * r();
          rect(X(bx), Y(by), X(bx + bw), Y(by + bh));
        }
        for (i = 0, n = 1 + Math.floor(r() * 2); i < n; i++) circles.push([X(-0.7 + 1.4 * r()), Y(-0.8 + 1.6 * r()), 5 + 5 * r()]);
      }
      return { segs: segs, circles: circles, rects: rects };
    }
    function segDist(px, py, s) {
      var ex = s[2] - s[0], ey = s[3] - s[1], l2 = ex * ex + ey * ey;
      var t = l2 ? Math.max(0, Math.min(1, ((px - s[0]) * ex + (py - s[1]) * ey) / l2)) : 0;
      return Math.hypot(px - s[0] - t * ex, py - s[1] - t * ey);
    }
    function solid(x, y, pad) {
      if (x < X(-1) + pad || x > X(1) - pad || y < Y(-1) + pad || y > Y(1) - pad) return true;
      for (var i = 0; i < world.rects.length; i++) { var q = world.rects[i]; if (x > q[0] - pad && x < q[2] + pad && y > q[1] - pad && y < q[3] + pad) return true; }
      for (i = 0; i < world.segs.length; i++) if (segDist(x, y, world.segs[i]) < pad) return true;
      for (i = 0; i < world.circles.length; i++) { var c = world.circles[i]; if (Math.hypot(x - c[0], y - c[1]) < c[2] + pad) return true; }
      return false;
    }
    // The corgi: a body and a head (so its scan reads long), trotting up and down the far
    // wall with a little side-to-side wiggle and the odd pause to sniff.
    function corgiAt(t) {
      var k = Math.sin(t * 0.3), k2 = (k + 0.18 * Math.sin(t * 1.7)) / 1.18;
      return [X(0.84) + 3 * Math.sin(t * 6), Y(-0.85 + 0.95 * (k2 + 1) / 2)];
    }
    function corgi(t) {
      var p = corgiAt(t), q = corgiAt(t + 0.08), a = Math.atan2(q[1] - p[1], q[0] - p[0]);
      return [[p[0], p[1], 4.5], [p[0] + 7 * Math.cos(a), p[1] + 7 * Math.sin(a), 3]];
    }
    function cast(ox, oy, a, pc) {
      var dx = Math.cos(a), dy = Math.sin(a), best = 1e9, dyn = false;
      world.segs.forEach(function (s) {
        var ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) return;
        var t = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den, v = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
        if (t > 0 && v >= 0 && v <= 1 && t < best) best = t;
      });
      world.circles.concat(pc).forEach(function (c, i) {
        var fx2 = ox - c[0], fy2 = oy - c[1], b = fx2 * dx + fy2 * dy, disc = b * b - (fx2 * fx2 + fy2 * fy2 - c[2] * c[2]);
        if (disc >= 0) { var t = -b - Math.sqrt(disc); if (t > 0 && t < best) { best = t; dyn = i >= world.circles.length; } }
      });
      if (best > RANGE) return null;
      best += (r() - 0.5) * 1.4;
      return [ox + dx * best, oy + dy * best, dyn, best];
    }
    function cellOf(x, y) { var i = Math.floor((x - gx0) / CS), j = Math.floor((y - gy0) / CS); return i >= 0 && j >= 0 && i < GW && j < GH ? j * GW + i : -1; }
    function mark(ox, oy, a, d, wall) {
      var dx = Math.cos(a), dy = Math.sin(a), k;
      for (var s = 0; s < d - 2; s += CS * 0.7) { k = cellOf(ox + dx * s, oy + dy * s); if (k >= 0 && !seen[k]) { seen[k] = 1; seenCount++; } }
      if (wall) { k = cellOf(ox + dx * d, oy + dy * d); if (k >= 0) occ[k] = Math.min(6, occ[k] + 1); }
    }
    function scan(t, a, pc) {
      var h = cast(rb.x, rb.y, a, pc);
      mark(rb.x, rb.y, a, h ? h[3] : RANGE, h && !h[2]);
      if (h) pts.push([h[0] + dr[0], h[1] + dr[1], t, h[2], epoch, dr[0], dr[1]]);
    }

    // ----- driving -----
    var way = [[0, -0.8], [0.65, -0.7], [0.6, 0.05], [0.05, 0.2], [-0.15, 0.8], [-0.75, 0.75], [-0.2, 0.35], [-0.1, -0.3]]
      .map(function (q) { return [X(q[0]), Y(q[1])]; });
    function spline(v) {
      var n = way.length, f = ((v % 1) + 1) % 1 * n, i = Math.floor(f), t = f - i;
      var p0 = way[(i + n - 1) % n], p1 = way[i], p2 = way[(i + 1) % n], p3 = way[(i + 2) % n];
      function c(k) { return 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t); }
      return [c(0), c(1)];
    }
    function pcell(x, y) { return [Math.max(0, Math.min(PW - 1, Math.floor((x - px0) / PC))), Math.max(0, Math.min(PH - 1, Math.floor((y - py0) / PC)))]; }
    function pctr(i, j) { return [px0 + (i + 0.5) * PC, py0 + (j + 0.5) * PC]; }
    function plan(isGoal) {          // breadth-first search over the drivable cells
      var s = pcell(rb.x, rb.y), start = s[1] * PW + s[0], prev = new Int32Array(PW * PH).fill(-2), q = [start];
      prev[start] = -1;
      for (var qi = 0; qi < q.length; qi++) {
        var c = q[qi], ci = c % PW, cj = (c - ci) / PW;
        if (qi > 0 && isGoal(ci, cj)) {
          var out = [];
          for (var k = c; k !== -1; k = prev[k]) out.push(pctr(k % PW, (k - k % PW) / PW));
          out.reverse();
          return out.filter(function (p, i) {      // keep only the corners
            if (i === 0 || i === out.length - 1) return true;
            var a = out[i - 1], b = out[i + 1];
            return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1;
          });
        }
        for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue;
          var ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= PW || nj >= PH) continue;
          var nn = nj * PW + ni;
          if (prev[nn] !== -2 || !pfree[nn]) continue;
          if (di && dj && (!pfree[cj * PW + ni] || !pfree[nj * PW + ci])) continue;
          prev[nn] = c; q.push(nn);
        }
      }
      return null;
    }
    function follow(dist) {
      while (path && path.length && dist > 0) {
        var n = path[0], dx = n[0] - rb.x, dy = n[1] - rb.y, d = Math.hypot(dx, dy);
        if (d > 0.5) want = Math.atan2(dy, dx);
        if (d <= dist) { rb.x = n[0]; rb.y = n[1]; path.shift(); dist -= d; }
        else { rb.x += dx / d * dist; rb.y += dy / d * dist; dist = 0; }
      }
      return !path || !path.length;
    }
    function isSeenAt(p) { var k = cellOf(p[0], p[1]); return k < 0 || seen[k]; }
    function explored() { return Math.min(1, seenCount / Math.max(1, freeCells)); }

    function reset(random) {
      world = makeWorld(random);
      seen = new Uint8Array(GW * GH); occ = new Float32Array(GW * GH); seenCount = 0; freeCells = 0;
      for (var j = 0; j < GH; j++) for (var i = 0; i < GW; i++) if (!solid(gx0 + (i + 0.5) * CS, gy0 + (j + 0.5) * CS, 0)) freeCells++;
      pfree = new Uint8Array(PW * PH);
      for (j = 0; j < PH; j++) for (i = 0; i < PW; i++) { var c = pctr(i, j); pfree[j * PW + i] = solid(c[0], c[1], RAD) ? 0 : 1; }
      pts = []; trail = []; lastTrail = -1; path = null; goal = null; det = null;
      dr = [0, 0]; kf = []; lastKf = -1; epochs = [{ k: 1 }]; epoch = 0; closure = null;
      if (F.explore) {
        mode = 'explore';
        var free = []; for (i = 0; i < PW * PH; i++) if (pfree[i]) free.push(i);
        var pick = free[Math.floor(r() * free.length)] || 0, p = pctr(pick % PW, (pick - pick % PW) / PW);
        rb.x = p[0]; rb.y = p[1];
      } else {
        mode = 'loop';
        var s0 = spline(u); rb.x = s0[0]; rb.y = s0[1];
      }
      if (reduce) for (var a = 0; a < Math.PI * 2; a += STEP) scan(0, a, corgi(0));
    }
    reset(!!F.explore);

    if (F.click) clickTargets.push({
      box: box,
      hit: function (p) { return !solid(p[0], p[1], 2); },
      go: function (p) {
        var g0 = pcell(p[0], p[1]), best = -1, bd = 1e9;
        for (var i = 0; i < PW * PH; i++) if (pfree[i]) {
          var c = pctr(i % PW, (i - i % PW) / PW), d = Math.hypot(c[0] - p[0], c[1] - p[1]);
          if (d < bd) { bd = d; best = i; }
        }
        if (best < 0) return;
        var route = plan(function (ci, cj) { return cj * PW + ci === best; });
        if (route) { path = route; goal = pctr(best % PW, (best - best % PW) / PW); mode = 'goto'; kick(); }
      }
    });

    function step(t, dt) {
      var pc = corgi(t);
      // what the robot sees: the corgi = recent hits on something that moves
      det = null;
      if (F.detect) {
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
        pts.forEach(function (q) {
          if (!q[3] || t - q[2] > 0.9) return;
          n++; x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]);
        });
        if (n >= 4) det = { x0: x0 - 5, y0: y0 - 5, x1: x1 + 5, y1: y1 + 5, n: n };
      }
      var near = det && Math.hypot(pc[0][0] - rb.x, pc[0][1] - rb.y) < 120, spd = near ? 0.2 : 1;
      if (mode === 'loop') {
        u += dt / LOOP * spd;
        var p = spline(u), a = spline(u + 0.002);
        rb.x = p[0]; rb.y = p[1]; want = Math.atan2(a[1] - p[1], a[0] - p[0]);
      } else if (mode === 'goto' || mode === 'return') {
        if (follow(32 * spd * dt)) {
          if (mode === 'goto') { mode = 'wait'; waitT = t; } else mode = 'loop';
        }
      } else if (mode === 'wait') {
        if (t - waitT > 1.2) {
          goal = null;
          if (F.explore) { mode = 'explore'; path = null; }
          else {
            var sp = spline(u), sc = pcell(sp[0], sp[1]);
            path = plan(function (ci, cj) { return ci === sc[0] && cj === sc[1]; });
            if (path) { path.push(sp); mode = 'return'; } else mode = 'loop';
          }
        }
      } else if (mode === 'explore') {
        if (!path || !path.length || isSeenAt(path[path.length - 1])) {
          path = explored() > 0.97 ? null : plan(function (ci, cj) {
            var c = pctr(ci, cj);
            return !isSeenAt(c) && Math.hypot(c[0] - rb.x, c[1] - rb.y) > 24;
          });
          if (!path) { mode = 'done'; doneT = t; }
        }
        if (path) follow(30 * spd * dt);
      } else if (mode === 'done') {
        if (t - doneT > 4) reset(true);
      }
      if (near) want = Math.atan2(pc[0][1] - rb.y, pc[0][0] - rb.x);
      rb.h += Math.atan2(Math.sin(want - rb.h), Math.cos(want - rb.h)) * Math.min(1, dt * 4);

      // odometry drift, and loop closure when it comes back somewhere it has been
      if (F.drift) {
        dr[0] += (r() - 0.5) * dt * 10 + dt * 0.5;
        dr[1] += (r() - 0.5) * dt * 10 - dt * 0.35;
        if (t - lastKf > 1) { kf.push([rb.x, rb.y, t]); lastKf = t; }
        if (Math.hypot(dr[0], dr[1]) > 4) for (var i = 0; i < kf.length; i++) {
          if (t - kf[i][2] > 15 && Math.hypot(rb.x - kf[i][0], rb.y - kf[i][1]) < 22) {
            closure = { t: t, at: [kf[i][0], kf[i][1]], from: [rb.x + dr[0], rb.y + dr[1]] };
            epochs[epoch].closeAt = t; epoch++; epochs.push({ k: 1 }); dr = [0, 0]; kf = [];
            break;
          }
        }
        epochs.forEach(function (e) { if (e.closeAt != null) { var f = Math.min(1, (t - e.closeAt) / 0.8); e.k = 1 - f * f * (3 - 2 * f); } });
      }

      // spin the lidar
      var to = ang + SPIN * dt;
      for (; ang < to; ang += STEP) scan(t, ang, pc);
      ang %= Math.PI * 2;
      if (pts.length > MAXP) pts.splice(0, pts.length - MAXP);
      if (t - lastTrail > 0.25) { trail.push([rb.x, rb.y]); lastTrail = t; if (trail.length > 160) trail.shift(); }
    }

    return {
      draw: function (dt, t) {
        if (!reduce) step(t, dt);
        var fa = mode === 'done' ? Math.max(0, 1 - (t - doneT - 2.8)) : 1;
        function A(a) { g.globalAlpha = Math.max(0, a) * fa; }
        begin(box);
        // occupancy grid
        if (F.grid) {
          g.fillStyle = col.text; A(0.022);
          for (var k = 0; k < GW * GH; k++) if (seen[k] && occ[k] < 1) g.fillRect(gx0 + (k % GW) * CS, gy0 + Math.floor(k / GW) * CS, CS - 2, CS - 2);
          g.fillStyle = col.muted;
          for (k = 0; k < GW * GH; k++) if (occ[k] >= 1) { A(Math.min(0.42, 0.14 + occ[k] * 0.05)); g.fillRect(gx0 + (k % GW) * CS, gy0 + Math.floor(k / GW) * CS, CS - 2, CS - 2); }
        }
        // trail
        A(1); g.setLineDash([2, 4]); g.strokeStyle = col.border;
        g.beginPath(); trail.forEach(function (q, i) { i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
        g.setLineDash([]);
        // scan points
        var live = 0;
        pts.forEach(function (q) {
          var age = reduce ? 0 : t - q[2], al = q[3] ? 1 - age / DFADE : 1 - age / FADE;
          if (al <= 0) return;
          live++;
          var kk = epochs[q[4]].k;
          A(q[3] ? al : 0.25 + 0.75 * al);
          g.fillStyle = q[3] ? col.accent : col.muted;
          g.fillRect(q[0] - q[5] * (1 - kk) - 1, q[1] - q[6] * (1 - kk) - 1, 2, 2);
        });
        // planned route + goal
        if (path && path.length && (mode === 'explore' || mode === 'goto' || mode === 'return')) {
          A(0.5); g.strokeStyle = col.accent; g.setLineDash([3, 4]);
          g.beginPath(); g.moveTo(rb.x, rb.y); path.forEach(function (q) { g.lineTo(q[0], q[1]); }); g.stroke();
          g.setLineDash([]);
        }
        if (goal) {
          A(0.9); g.strokeStyle = col.accent; circle(goal[0], goal[1], 5);
          line(goal[0] - 8, goal[1], goal[0] + 8, goal[1]); line(goal[0], goal[1] - 8, goal[0], goal[1] + 8);
        }
        // detection box: corner brackets + label
        if (det) {
          A(0.9); g.strokeStyle = col.accent;
          var c = 5;
          [[det.x0, det.y0, 1, 1], [det.x1, det.y0, -1, 1], [det.x0, det.y1, 1, -1], [det.x1, det.y1, -1, -1]].forEach(function (q) {
            line(q[0], q[1], q[0] + c * q[2], q[1]); line(q[0], q[1], q[0], q[1] + c * q[3]);
          });
          text('corgi ' + (0.82 + 0.15 * Math.min(1, det.n / 25)).toFixed(2), (det.x0 + det.x1) / 2, det.y0 - 9, col.accent, 'center');
        }
        // loop closure
        if (closure && t - closure.t < 2.2) {
          A(1 - (t - closure.t) / 2.2); g.strokeStyle = col.accent; g.setLineDash([2, 3]);
          line(closure.from[0], closure.from[1], closure.at[0], closure.at[1]); g.setLineDash([]);
          circle(closure.at[0], closure.at[1], 6);
          text('loop closure', closure.at[0], closure.at[1] - 14, col.accent, 'center');
        }
        // beam
        A(1);
        var ex = rb.x + dr[0], ey = rb.y + dr[1];
        if (!reduce && mode !== 'done') {
          var hb = cast(rb.x, rb.y, ang, corgi(t)) || [rb.x + RANGE * Math.cos(ang), rb.y + RANGE * Math.sin(ang)];
          g.save(); g.beginPath(); g.moveTo(ex, ey);
          g.arc(ex, ey, Math.hypot(hb[0] - rb.x, hb[1] - rb.y), ang - 0.5, ang); g.closePath();
          A(0.07); g.fillStyle = col.accent; g.fill(); g.restore();
          A(0.55); g.strokeStyle = col.accent; line(ex, ey, hb[0] + dr[0], hb[1] + dr[1]);
        }
        // robot: a wheeled base seen from above, with a front bumper, two lights, and the
        // lidar puck on top spinning with the beam
        A(1);
        g.save(); g.translate(ex, ey); g.rotate(rb.h);
        g.fillStyle = col.muted;
        g.fillRect(-7, -11, 10, 3.5); g.fillRect(-7, 7.5, 10, 3.5);                // wheels
        g.fillStyle = col.bg; g.strokeStyle = col.text;
        g.beginPath(); g.moveTo(-10, -4); g.quadraticCurveTo(-10, -8, -6, -8); g.lineTo(5, -8);
        g.quadraticCurveTo(10, -8, 10, -3); g.lineTo(10, 3); g.quadraticCurveTo(10, 8, 5, 8);
        g.lineTo(-6, 8); g.quadraticCurveTo(-10, 8, -10, 4); g.closePath(); g.fill(); g.stroke();   // body
        g.beginPath(); g.arc(0, 0, 13, -0.62, 0.62); g.stroke();                       // bumper
        circle(-8.5, 0, 1.2);                                                          // caster
        g.fillStyle = col.accent; circle(7, -4, 1.1, true); circle(7, 4, 1.1, true);   // lights
        g.restore();
        g.fillStyle = col.bg; g.strokeStyle = col.accent;
        circle(ex - Math.cos(rb.h), ey - Math.sin(rb.h), 3.6, true); circle(ex - Math.cos(rb.h), ey - Math.sin(rb.h), 3.6);
        line(ex - Math.cos(rb.h), ey - Math.sin(rb.h), ex - Math.cos(rb.h) + 3.6 * Math.cos(ang), ey - Math.sin(rb.h) + 3.6 * Math.sin(ang));
        var label = F.explore ? (mode === 'done' ? 'mapped ✓ · new room' : 'explored ' + Math.round(explored() * 100) + '%')
                  : 'slam · ' + live + ' pts';
        if (near(t)) label = 'corgi spotted · slowing';
        text(label, ex, ey + 22, col.dim, 'center');
        g.globalAlpha = 1;
        end();
        return !reduce;
      }
    };
    function near(t) { if (!det) return false; var pc = corgi(t); return Math.hypot(pc[0][0] - rb.x, pc[0][1] - rb.y) < 120; }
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
    boxes = []; scenes = []; clickTargets = [];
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
  // clicks in a lidar room send its robot there (only with the "click" extra)
  function toLocal(b, e) { return [b.side === 'L' ? (b.x0 + b.x1) - e.pageX : e.pageX, e.pageY - TOP]; }
  addEventListener('click', function (e) {
    clickTargets.forEach(function (ct) { var p = toLocal(ct.box, e); if (ct.hit(p)) ct.go(p); });
  });
  addEventListener('mousemove', function (e) {
    if (!clickTargets.length) return;
    var over = clickTargets.some(function (ct) { return ct.hit(toLocal(ct.box, e)); });
    document.documentElement.style.cursor = over ? 'crosshair' : '';
  }, { passive: true });
  new MutationObserver(function () { readColors(); kick(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts) document.fonts.ready.then(relayout);
  addEventListener('load', relayout);
})();
