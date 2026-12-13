// Hand poses and gesture detectors on MediaPipe's 21 hand landmarks: a port of the
// Python app's gestures.py. Landmarks are in pixels, mirrored like a selfie view, and
// every detector takes the frame time `t` in seconds.
(function (global) {
  'use strict';

  var WRIST = 0, THUMB_TIP = 4, THUMB_IP = 3, INDEX_TIP = 8, MIDDLE_TIP = 12;
  var FINGER_TIPS = [8, 12, 16, 20], FINGER_PIPS = [6, 10, 14, 18];
  var INDEX_MCP = 5, MIDDLE_MCP = 9, PINKY_MCP = 17;

  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  // [thumb, index, middle, ring, pinky] extended, by distance from the wrist, so it
  // works however the hand is turned.
  function fingersUp(P) {
    var up = [dist(P[THUMB_TIP], P[PINKY_MCP]) > dist(P[THUMB_IP], P[PINKY_MCP]) * 1.1];
    for (var i = 0; i < 4; i++) up.push(dist(P[FINGER_TIPS[i]], P[WRIST]) > dist(P[FINGER_PIPS[i]], P[WRIST]) * 1.1);
    return up;
  }

  function classifyPose(up) {
    var index = up[1], middle = up[2], ring = up[3], pinky = up[4];
    if (index && middle && ring && pinky) return 'open';
    if (index && !middle && !ring && !pinky) return 'point';
    if (!(index || middle || ring || pinky)) return 'fist';
    return 'other';
  }

  function makeHand(P, pose) {
    var palm = [0, 0];
    [WRIST, INDEX_MCP, MIDDLE_MCP, PINKY_MCP].forEach(function (j) { palm[0] += P[j][0] / 4; palm[1] += P[j][1] / 4; });
    return { pose: pose, P: P, tip: P[INDEX_TIP], palm: palm, wrist: P[WRIST],
             size: Math.max(dist(P[WRIST], P[MIDDLE_MCP]), 1), thumb: P[THUMB_TIP], middle: P[MIDDLE_TIP] };
  }

  // Circular index-finger motion -> progress (fraction of `turnsForFull` turns).
  function TwirlDetector() {
    this.window = 0.8; this.minRadius = 0.2; this.turnsForFull = 3; this.grace = 0.3;
    this.reset();
  }
  TwirlDetector.prototype.reset = function () { this.hist = []; this.prev = null; this.trend = 0; this.lostAt = null; };
  Object.defineProperty(TwirlDetector.prototype, 'direction', { get: function () { return this.trend >= 0 ? 1 : -1; } });
  TwirlDetector.prototype.update = function (t, hand) {
    if (!hand || hand.pose !== 'point') {
      if (this.lostAt == null) this.lostAt = t;
      else if (t - this.lostAt > this.grace) this.reset();
      return 0;
    }
    var gap = this.lostAt != null;                  // back after a dropout: bridge it
    this.lostAt = null;
    this.hist.push([t, hand.tip[0], hand.tip[1]]);
    while (this.hist.length && t - this.hist[0][0] > this.window) this.hist.shift();
    var n = this.hist.length;
    if (n < 5) return 0;
    var cx = 0, cy = 0, sx = 0, sy = 0, i;
    for (i = 0; i < n; i++) { cx += this.hist[i][1] / n; cy += this.hist[i][2] / n; }
    for (i = 0; i < n; i++) { sx += Math.pow(this.hist[i][1] - cx, 2) / n; sy += Math.pow(this.hist[i][2] - cy, 2) / n; }
    sx = Math.sqrt(sx); sy = Math.sqrt(sy);
    var dx = hand.tip[0] - cx, dy = hand.tip[1] - cy;
    // Ignore jitter and straight-line motion: it takes a real loop.
    if (Math.hypot(dx, dy) < this.minRadius * hand.size || Math.min(sx, sy) < 0.1 * hand.size) { this.prev = null; return 0; }
    var angle = Math.atan2(dy, dx);
    if (this.prev == null) { this.prev = angle; return 0; }
    var d = ((angle - this.prev + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.prev = angle;
    if (Math.abs(d) > (gap ? 2.6 : 1.5)) return 0;  // a jump, not a turn
    this.trend = 0.8 * this.trend + 0.2 * d;
    if (d * this.trend <= 0) return 0;              // only motion that keeps going the same way
    return Math.abs(d) / (2 * Math.PI) / this.turnsForFull;
  };

  // Two palms that were apart come together quickly.
  function ClapDetector() {
    this.openDist = 1.7; this.closedDist = 1.15; this.window = 0.6; this.cooldown = 0.7;
    this.hist = []; this.lastPair = null; this.readyAt = 0;
  }
  ClapDetector.prototype.fire = function (t) { this.hist = []; this.lastPair = null; this.readyAt = t + this.cooldown; return true; };
  ClapDetector.prototype.update = function (t, hands) {
    while (this.hist.length && t - this.hist[0][0] > this.window) this.hist.shift();
    var self = this, wasOpen = this.hist.some(function (h) { return h[1] > self.openDist; });
    if (hands.length >= 2) {
      var a = hands[0], b = hands[1], d = dist(a.palm, b.palm) / ((a.size + b.size) / 2);
      this.hist.push([t, d]);
      this.lastPair = [t, d];
      return d < this.closedDist && wasOpen && t >= this.readyAt ? this.fire(t) : false;
    }
    // MediaPipe often drops a hand as the palms meet: if they were closing in fast and
    // close when it lost them, count it as a clap.
    if (this.lastPair && t - this.lastPair[0] < 0.25 && this.hist.length >= 2 && wasOpen && t >= this.readyAt) {
      var p0 = this.hist[this.hist.length - 2], p1 = this.hist[this.hist.length - 1];
      var v = (p1[1] - p0[1]) / Math.max(1e-3, p1[0] - p0[0]);
      if (v < 0 && (p1[1] < 2.6 || p1[1] + v * (t - p1[0]) * 1.5 < this.closedDist)) return this.fire(t);
    }
    return false;
  };

  // A finger snap: thumb and middle fingertip pressed together, then flicked apart in a
  // split second while the middle finger slaps down into the palm.
  function SnapDetector() {
    this.touch = 0.40; this.apart = 0.65; this.window = 0.22; this.cooldown = 0.45;
    this.pressed = 0; this.armedAt = null; this.armReach = 0; this.readyAt = 0;
  }
  SnapDetector.prototype.update = function (t, hand) {
    if (this.armedAt != null && t - this.armedAt > this.window) this.armedAt = null;
    if (!hand) { this.pressed = 0; return false; }
    var gap = dist(hand.thumb, hand.middle) / hand.size, reach = dist(hand.middle, hand.wrist) / hand.size;
    if (gap < this.touch) {
      if (++this.pressed >= 2) { this.armedAt = t; this.armReach = reach; }
      return false;
    }
    this.pressed = 0;
    if (this.armedAt != null && gap > this.apart && reach < this.armReach * 0.9 && t >= this.readyAt) {
      this.armedAt = null;
      this.readyAt = t + this.cooldown;
      return true;
    }
    return false;
  };

  // Fires once when a condition has been held for `duration` seconds.
  function HoldTimer(duration, grace) {
    this.duration = duration; this.grace = grace == null ? 0.4 : grace;
    this.since = null; this.fired = false; this.lastActive = -1e9;
  }
  HoldTimer.prototype.update = function (t, active) {
    if (!active) {
      if (t - this.lastActive > this.grace) { this.since = null; this.fired = false; }
      return false;
    }
    this.lastActive = t;
    if (this.since == null) this.since = t;
    if (!this.fired && t - this.since >= this.duration) { this.fired = true; return true; }
    return false;
  };
  HoldTimer.prototype.progress = function (t) {
    if (this.since == null || this.fired) return 0;
    return Math.min(1, (t - this.since) / this.duration);
  };

  global.Gestures = {
    fingersUp: fingersUp, classifyPose: classifyPose, makeHand: makeHand,
    TwirlDetector: TwirlDetector, ClapDetector: ClapDetector, SnapDetector: SnapDetector, HoldTimer: HoldTimer
  };
})(window);
