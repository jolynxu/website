// Sound effects, synthesized in the browser: a port of the Python app's sfx.py.
// The same recipes (music-box, glockenspiel and church-bell partials, sleigh-bell
// jingles, band-passed noise whooshes, D major pentatonic) rendered into
// AudioBuffers on first use, then mixed through Web Audio with a shared hall reverb.
// Browsers only allow sound after a click, so `Sfx.start()` is called from one.
(function (global) {
  'use strict';

  var PENTA = [0, 2, 4, 7, 9];                       // D major pentatonic
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function penta(i, base) {
    base = base == null ? 62 : base;
    return base + 12 * Math.floor(i / 5) + PENTA[i % 5];
  }

  // (frequency ratio, amplitude, decay seconds)
  var MUSIC_BOX = [[1, 1, 0.9], [2, 0.22, 0.30], [3, 0.07, 0.15], [5.93, 0.05, 0.05]];
  var GLOCK = [[1, 1, 1.3], [2.756, 0.32, 0.40], [5.404, 0.16, 0.13], [8.933, 0.07, 0.06]];
  var CHURCH = [[0.5, 0.35, 2.6], [1, 1, 2.2], [1.183, 0.35, 1.4], [1.506, 0.28, 1.1],
                [2, 0.40, 1.0], [2.514, 0.18, 0.6], [2.662, 0.14, 0.5], [3.011, 0.10, 0.35]];

  function rng(seed) {                                 // mulberry32
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

  function Synth(SR) {
    function len(dur) { return Math.max(1, Math.round(dur * SR)); }
    function buf(dur) { return new Float32Array(len(dur)); }

    // A struck, decaying tone from inharmonic partials; two slightly detuned copies shimmer.
    function tone(f, dur, parts, attack, detune) {
      attack = attack || 0.002; detune = detune == null ? 3 : detune;
      var out = buf(dur), r = rng(Math.round(f * 10)), n = out.length;
      parts.forEach(function (p) {
        var fr = f * p[0];
        if (fr > SR * 0.45) return;
        [-detune / 2, detune / 2].forEach(function (c) {
          var w = 2 * Math.PI * fr * Math.pow(2, c / 1200) / SR, ph = r() * 2 * Math.PI;
          var k = Math.exp(-1 / (p[2] * SR)), env = 0.5 * p[1];
          for (var i = 0; i < n; i++) { out[i] += env * Math.sin(w * i + ph); env *= k; }
        });
      });
      var na = Math.min(n, len(attack));
      for (var i = 0; i < na; i++) out[i] *= i / na;
      return out;
    }

    // White noise through a band-pass whose centre (Hz) and width (octaves) follow
    // center(t) / width(t), normalised to unit RMS. (The Python version filters with
    // short FFTs; a time-varying biquad sounds the same.)
    function bandnoise(dur, center, width, seed) {
      var out = buf(dur), n = out.length, r = rng(seed || 0);
      var b0 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (var i = 0; i < n; i++) {
        if (i % 128 === 0) {
          var t = i / SR, f = Math.min(center(t), SR * 0.45), bw = Math.min(4, 2 * width(t));
          var w0 = 2 * Math.PI * f / SR, s = Math.sin(w0);
          var al = s * Math.sinh(Math.LN2 / 2 * bw * w0 / s), a0 = 1 + al;
          b0 = al / a0; b2 = -al / a0; a1 = -2 * Math.cos(w0) / a0; a2 = (1 - al) / a0;
        }
        var x = gauss(r), y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        out[i] = y;
      }
      var e = 0;
      for (i = 0; i < n; i++) e += out[i] * out[i];
      e = Math.sqrt(e / n) + 1e-9;
      for (i = 0; i < n; i++) out[i] /= e;
      return out;
    }

    function place(dst, src, at, gain) {
      gain = gain == null ? 1 : gain;
      var i0 = Math.max(0, Math.round(at * SR)), n = Math.min(src.length, dst.length - i0);
      for (var i = 0; i < n; i++) dst[i0 + i] += src[i] * gain;
      return dst;
    }
    function mul(a, f) { for (var i = 0; i < a.length; i++) a[i] *= f(i / SR, i); return a; }
    function norm(x, peak) {
      var m = 0;
      for (var i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
      if (m > 0) for (i = 0; i < x.length; i++) x[i] *= (peak == null ? 0.9 : peak) / m;
      return x;
    }

    // One sleigh-bell strike: very high metallic pings plus a hiss.
    function jingle(seed, dur) {
      dur = dur || 0.18;
      var r = rng(seed), out = buf(dur), n = out.length;
      for (var k = 0; k < 7; k++) {
        var f = 4200 + r() * 5300, a = 0.3 + r() * 0.7, ph = r() * 6.3, d = 0.02 + r() * 0.05;
        for (var i = 0; i < n; i++) out[i] += a * Math.sin(2 * Math.PI * f * i / SR + ph) * Math.exp(-i / SR / d);
      }
      var hiss = bandnoise(dur, function () { return 7000; }, function () { return 0.6; }, seed);
      for (i = 0; i < n; i++) out[i] = (out[i] + 0.35 * hiss[i] * Math.exp(-i / SR / 0.015)) * Math.min(1, i / SR / 0.001);
      return out;
    }
    function shake(hits, spacing, seed, accentLast) {
      var r = rng(seed), out = buf(hits * spacing + 0.4);
      for (var i = 0; i < hits; i++) {
        var amp = 0.45 + 0.3 * r();
        if (accentLast !== false && i === hits - 1) amp = 1;
        place(out, jingle(seed * 31 + i, i === hits - 1 ? 0.3 : 0.15), i * spacing + (r() - 0.5) * 0.016, amp);
      }
      return out;
    }
    function thud(f0, f1, dur) {
      var out = buf(dur), ph = 0;
      for (var i = 0; i < out.length; i++) {
        var t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t / 0.04);
        ph += 2 * Math.PI * f / SR;
        out[i] = Math.sin(ph) * Math.exp(-t / (dur / 4)) * Math.min(1, t / 0.002);
      }
      return out;
    }

    return { tone: tone, bandnoise: bandnoise, place: place, mul: mul, norm: norm,
             jingle: jingle, shake: shake, thud: thud, buf: buf };
  }

  // name -> [builder(S) returning mono Float32Array, reverb send]
  function recipes() {
    var R = {};
    function k(v) { return function () { return v; }; }
    var i;
    for (i = 4; i <= 14; i++) (function (i) {
      R['box' + i] = [function (S) { return S.norm(S.tone(midiHz(penta(i)), 1.4, MUSIC_BOX), 0.8); }, 0.22];
    })(i);
    for (i = 4; i <= 16; i++) (function (i) {
      R['glock' + i] = [function (S) { return S.norm(S.tone(midiHz(penta(i)), 1.8, GLOCK), 0.8); }, 0.28];
    })(i);
    for (i = 0; i < 6; i++) (function (i) {
      R['tier' + i] = [function (S) {
        var f = midiHz(penta(7 + i)), a = S.tone(f, 2.4, GLOCK);
        return S.norm(S.place(a, S.tone(f / 2, 2.4, CHURCH), 0, 0.35), 0.9);
      }, 0.3];
    })(i);

    // The swirl: a whoosh rising in pitch and speed, autopanning round the vortex, with
    // tinkles thickening as the tree forms (~2.6 s). Returned as stereo [L, R].
    R.swirl = [function (S, SR) {
      var dur = 2.7, w = S.bandnoise(dur, function (s) { return 250 * Math.pow(2, 3.2 * Math.min(1, s / 2.4)); }, k(0.9), 11);
      var L = new Float32Array(w.length), Rr = new Float32Array(w.length), ph = 0;
      for (var j = 0; j < w.length; j++) {
        var t = j / SR;
        ph += 2 * Math.PI * (2 + 3 * t / dur) / SR;
        var swell = Math.pow(Math.sin(Math.PI * Math.min(1, t / 2.55)), 1.5), trem = 0.65 + 0.35 * Math.sin(ph);
        L[j] = w[j] * swell * trem * (0.6 + 0.4 * Math.sin(ph)) * 0.12;
        Rr[j] = w[j] * swell * trem * (0.6 - 0.4 * Math.sin(ph)) * 0.12;
      }
      var sp = S.buf(dur), r = rng(5);
      for (var n = 0; n < 34; n++) {
        var at = 2.4 * Math.pow(n / 34, 0.8) + r() * 0.05;
        var idx = Math.min(16, 9 + Math.floor(7 * at / 2.4) + Math.floor(r() * 3));
        S.place(sp, S.tone(midiHz(penta(idx)), 0.5, GLOCK), at, 0.10 + 0.12 * at / 2.4);
      }
      for (j = 0; j < w.length; j++) { L[j] += sp[j]; Rr[j] += sp[j]; }
      var m = 0;
      for (j = 0; j < w.length; j++) m = Math.max(m, Math.abs(L[j]), Math.abs(Rr[j]));
      for (j = 0; j < w.length; j++) { L[j] *= 0.9 / m; Rr[j] *= 0.9 / m; }
      return [L, Rr];
    }, 0.2];

    R.gust = [function (S) {
      return S.norm(S.mul(S.bandnoise(0.7, function (s) { return 600 + 2400 * s; }, k(0.8), 21),
        function (t) { return Math.pow(Math.sin(Math.PI * t / 0.7), 2); }), 0.35);
    }, 0.15];

    // The tree lands: church-bell chord, a quick glock arpeggio, sleigh bells, a soft boom.
    R.built = [function (S) {
      var out = S.buf(3.6);
      [[50, 0.55], [62, 0.8], [69, 0.6], [74, 0.6], [78, 0.45]].forEach(function (p) { S.place(out, S.tone(midiHz(p[0]), 3.4, CHURCH), 0, p[1]); });
      [10, 12, 13, 15, 17].forEach(function (p, n) { S.place(out, S.tone(midiHz(penta(p)), 1.6, GLOCK), 0.05 + 0.06 * n, 0.5); });
      S.place(out, S.shake(6, 0.075, 7), 0.12, 0.6);
      S.place(out, S.thud(110, 45, 0.9), 0, 1.2);
      return S.norm(out, 0.95);
    }, 0.3];

    // Clap -> star: a pop, a fizz and a cascade of bright bells.
    function star(count, seed, big) {
      return function (S, SR) {
        var out = S.buf(2.8), pop = S.buf(0.06), ph = 0;
        for (var j = 0; j < pop.length; j++) {
          var t = j / SR;
          ph += 2 * Math.PI * (1500 * Math.exp(-t / 0.02) + 250) / SR;
          pop[j] = Math.sin(ph) * Math.exp(-t / 0.02);
        }
        S.place(out, pop, 0, 0.9);
        S.place(out, S.mul(S.bandnoise(0.8, function (s) { return 9000 - 5000 * s; }, k(0.7), seed),
          function (t) { return Math.exp(-t / 0.18); }), 0, 0.25);
        if (big) {
          [81, 86, 90].forEach(function (m) { S.place(out, S.tone(midiHz(m), 2.4, GLOCK), 0.02, 0.6); });
          S.place(out, S.tone(midiHz(62), 2.6, CHURCH), 0, 0.5);
        }
        var r = rng(seed);
        for (var n = 0; n < count; n++) {
          S.place(out, S.tone(midiHz(penta(10 + Math.floor(r() * 7))), 0.7, GLOCK),
            0.03 + 0.9 * Math.pow(n / count, 1.4), 0.35 * (1 - n / count) + 0.1);
        }
        return S.norm(out, big ? 0.95 : 0.7);
      };
    }
    R.star = [star(26, 9, true), 0.3];
    R.sparkle = [star(12, 10, false), 0.3];

    // A snap summons a present with a magic twinkle and a swoosh...
    R.present = [function (S) {
      var out = S.buf(1.2);
      [14, 16, 15].forEach(function (p, n) { S.place(out, S.tone(midiHz(penta(p)), 0.9, GLOCK), 0.045 * n, 0.55 - 0.1 * n); });
      S.place(out, S.mul(S.bandnoise(0.45, function (s) { return 3500 * Math.pow(2, -4 * s); }, k(0.7), 31),
        function (t) { return Math.pow(Math.sin(Math.PI * t / 0.45), 2) * 0.5; }), 0.08);
      return S.norm(out, 0.5);
    }, 0.3];
    // ...and it lands with a soft thud and a jingle (three sizes).
    [[150, 70], [120, 55], [95, 42]].forEach(function (f, n) {
      R['land' + n] = [function (S) {
        var th = S.thud(f[0], f[1], 0.35), nz = S.bandnoise(0.35, k(300), k(1.0), 40 + n);
        for (var j = 0; j < th.length; j++) th[j] += 0.4 * nz[j] * Math.exp(-j / th.length * 0.35 / 0.03);
        var out = S.buf(0.8);
        S.place(out, th, 0, 1);
        S.place(out, S.shake(2 + n, 0.06, 50 + n), 0.02, 0.35);
        return S.norm(out, 0.8);
      }, 0.15];
    });

    R.poof = [function (S) {
      var a = S.mul(S.bandnoise(0.35, function (s) { return 2500 + 6000 * s; }, k(0.8), 61), function (t) { return Math.exp(-t / 0.08); });
      return S.norm(S.place(a, S.tone(midiHz(93), 0.35, GLOCK), 0, 0.4), 0.5);
    }, 0.25];

    R.snow = [function (S) {      // a wind chime
      var out = S.buf(2.0);
      [13, 11, 14, 12, 15, 13].forEach(function (p, n) { S.place(out, S.tone(midiHz(penta(p)), 1.4, GLOCK), n * 0.17 + 0.02 * (n % 2), 0.5); });
      return S.norm(out, 0.55);
    }, 0.4];

    // Reset: the swirl in reverse, with a falling glissando.
    R.dismantle = [function (S) {
      var dur = 1.4, out = S.mul(S.bandnoise(dur, function (s) { return 2000 * Math.pow(2, -2.5 * s / dur); }, k(0.9), 71),
        function (t) { return Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 1.2) * 0.5; });
      for (var n = 0; n < 10; n++) S.place(out, S.tone(midiHz(penta(16 - n)), 0.6, MUSIC_BOX), 0.08 * n, 0.45);
      return S.norm(out, 0.7);
    }, 0.3];

    // Lights fully on: a rising music-box run with sleigh bells.
    R.lit = [function (S) {
      var out = S.buf(2.6);
      for (var n = 0; n < 14; n++) S.place(out, S.tone(midiHz(penta(4 + n)), 1.0, MUSIC_BOX), 0.08 * n, 0.55);
      S.place(out, S.shake(5, 0.09, 81), 0.9, 0.5);
      S.place(out, S.tone(midiHz(penta(18)), 2.0, GLOCK), 1.12, 0.6);
      return S.norm(out, 0.8);
    }, 0.3];

    // Shooting star: a high, soft glide (panned across when played).
    R.meteor = [function (S, SR) {
      var dur = 0.9, out = S.buf(dur), ph = 0, nz = S.bandnoise(dur, k(6000), k(0.6), 91);
      for (var j = 0; j < out.length; j++) {
        var t = j / SR, env = Math.pow(Math.sin(Math.PI * t / dur), 2);
        ph += 2 * Math.PI * (2600 - 900 * t / dur + 40 * Math.sin(2 * Math.PI * 18 * t)) / SR;
        out[j] = (Math.sin(ph) * 0.5 + 0.3 * nz[j]) * env;
      }
      return S.norm(out, 0.25);
    }, 0.35];

    // Santa's sleigh passing overhead: sleigh bells on every stride of the gallop and soft
    // hoofbeats in the air, swelling as it passes (panned across the sky when played).
    R.sleigh = [function (S, SR) {
      var dur = 6.5, out = S.buf(dur), n = 0;
      for (var at = 0.05; at < dur - 0.5; at += 0.36, n++) {
        S.place(out, S.shake(2 + n % 2, 0.06, 120 + n % 7, n % 2 === 1), at, 0.7);
        [0.16, 0.21, 0.27].forEach(function (dt, j) { S.place(out, S.thud(150 - 15 * j, 70, 0.12), at + dt, 0.1); });
      }
      S.mul(out, function (t) { return 0.2 + 0.8 * Math.pow(Math.sin(Math.PI * t / dur), 1.5); });
      return S.norm(out, 0.5);
    }, 0.3];

    // A clap before there's a tree: a gentle two-note "not yet".
    R.nope = [function (S) {
      var out = S.buf(1.0);
      S.place(out, S.tone(midiHz(penta(8)), 0.8, MUSIC_BOX), 0, 0.6);
      S.place(out, S.tone(midiHz(penta(6)), 0.8, MUSIC_BOX), 0.14, 0.6);
      return S.norm(out, 0.35);
    }, 0.25];

    // Snowfall bed: a seamless 6 s wind loop.
    R.wind = [function (S, SR) {
      var dur = 6, fade = 1, raw = S.bandnoise(dur + fade, function (s) { return 700 + 400 * Math.sin(s * 1.3); }, k(1.1), 99);
      for (var j = 0; j < raw.length; j++) raw[j] *= 0.7 + 0.3 * Math.sin(2 * Math.PI * j / SR / 3.5);
      var n = Math.round(dur * SR), nf = Math.round(fade * SR), loop = raw.slice(0, n);
      for (j = 0; j < nf; j++) { var x = j / nf; loop[j] = raw[j] * x + raw[n + j] * (1 - x); }
      return S.norm(loop, 0.5);
    }, 0];
    return R;
  }

  // Per-family gains, so the mix stays balanced (from sfx.py).
  var GAIN = { box: 0.30, glock: 0.30, tier: 0.55, swirl: 0.9, gust: 0.35, built: 0.75, star: 0.75,
               sparkle: 0.5, present: 0.5, land: 0.6, poof: 0.35, snow: 0.45, dismantle: 0.6, lit: 0.6,
               meteor: 0.35, nope: 0.35, sleigh: 0.55 };

  function Sfx() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.cache = {};
    this.last = {};
    this.R = recipes();
  }

  Sfx.prototype.start = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    var ctx = this.ctx = new AC();
    this.S = Synth(ctx.sampleRate);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 12;
    limiter.attack.value = 0.002; limiter.release.value = 0.15;
    this.master.connect(limiter).connect(ctx.destination);

    // A soft hall: decaying, decorrelated stereo noise.
    var SR = ctx.sampleRate, n = Math.round(2 * SR), ir = ctx.createBuffer(2, n, SR);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), r = rng(3 + ch), prev = 0, e = 0;
      for (var i = 0; i < n; i++) {
        var t = i / SR;
        prev += (gauss(r) - prev) * 0.35;                 // darken the tail a little
        d[i] = prev * Math.exp(-t / 0.55) * Math.min(1, t / 0.01);
        e += d[i] * d[i];
      }
      e = Math.sqrt(e);
      for (i = 0; i < n; i++) d[i] /= e;
    }
    this.reverb = ctx.createConvolver();
    this.reverb.normalize = false;
    this.reverb.buffer = ir;
    this.reverb.connect(this.master);

    // Render the most common sounds in idle moments so the first plays don't stutter.
    var self = this, queue = ['glock5', 'glock6', 'glock7', 'glock8', 'swirl', 'built', 'tier0', 'box14', 'star', 'nope', 'present', 'sleigh', 'land1', 'snow', 'wind', 'dismantle', 'lit'];
    (function warm() {
      if (!queue.length) return;
      self.get(queue.shift());
      setTimeout(warm, 30);
    })();
  };

  Sfx.prototype.get = function (name) {
    if (this.cache[name]) return this.cache[name];
    var rec = this.R[name];
    if (!rec || !this.ctx) return null;
    var data = rec[0](this.S, this.ctx.sampleRate);
    var stereo = Array.isArray(data);
    var b = this.ctx.createBuffer(stereo ? 2 : 1, (stereo ? data[0] : data).length, this.ctx.sampleRate);
    if (stereo) { b.getChannelData(0).set(data[0]); b.getChannelData(1).set(data[1]); }
    else b.getChannelData(0).set(data);
    return (this.cache[name] = { buffer: b, wet: rec[1] });
  };

  // pan: -1 left .. +1 right. cooldown: skip if this sound played that recently.
  Sfx.prototype.play = function (name, gain, pan, cooldown, sweep) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    var now = this.ctx.currentTime;
    if (cooldown && now - (this.last[name] || -1e9) < cooldown) return;
    this.last[name] = now;
    var s = this.get(name);
    if (!s) return;
    var fam = name.match(/^[a-z]+/)[0];
    var src = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    src.buffer = s.buffer;
    g.gain.value = (gain == null ? 1 : gain) * (GAIN[fam] || 0.5);
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    if (sweep) { p.pan.setValueAtTime(sweep[0], now); p.pan.linearRampToValueAtTime(sweep[1], now + s.buffer.duration); }
    src.connect(g).connect(p).connect(this.master);
    if (s.wet) { var w = this.ctx.createGain(); w.gain.value = s.wet; p.connect(w).connect(this.reverb); }
    src.start();
  };

  Sfx.prototype.setWind = function (level) {
    if (!this.ctx) return;
    if (!this.windSrc && level > 0) {
      var s = this.get('wind');
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSrc = this.ctx.createBufferSource();
      this.windSrc.buffer = s.buffer;
      this.windSrc.loop = true;
      this.windSrc.connect(this.windGain).connect(this.master);
      this.windSrc.start();
    }
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.16 * level, this.ctx.currentTime, 0.6);
  };

  Sfx.prototype.setMuted = function (m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
  };

  // Scene events -> sounds (as Sfx.handle in sfx.py).
  Sfx.prototype.handle = function (name, kw) {
    kw = kw || {};
    var x = kw.x == null ? 0.5 : kw.x, pan = (x - 0.5) * 1.4;
    switch (name) {
      case 'charge': this.play('glock' + Math.min(16, 5 + kw.step), 0.8); break;
      case 'commit': this.play('swirl'); this.play('glock10', 0.6); break;
      case 'gust': this.play('gust', 1, 0, 0.7); break;
      case 'tier': this.play('tier' + Math.min(5, Math.round(kw.i * 5 / Math.max(1, kw.n - 1)))); break;
      case 'built': this.play('built'); break;
      case 'bulb': this.play('box' + Math.max(4, Math.min(14, 14 - Math.round(kw.u * 10))), 0.9, pan, 0.065); break;
      case 'ornament': this.play('glock' + (14 + Math.floor(x * 7) % 3), 0.35, pan, 0.12); break;
      case 'lit': this.play('lit'); break;
      case 'star': this.play(kw.first ? 'star' : 'sparkle'); break;
      case 'need_tree': this.play('nope', 1, 0, 0.5); break;
      case 'present': this.play('present', 1, pan, 0.1); break;
      case 'land': this.play('land' + (kw.w <= 9 ? 0 : kw.w <= 11 ? 1 : 2), 1, pan, 0.05); break;
      case 'poof': this.play('poof', 1, pan, 0.06); break;
      case 'snow': this.play('snow'); break;
      case 'dismantle': this.play('dismantle'); break;
      case 'sleigh': this.play('sleigh', 1, 0, 0, kw.right ? [-0.8, 0.8] : [0.8, -0.8]); break;
      case 'meteor': this.play('meteor', 1, 0, 0, kw.right ? [-0.8, 0.8] : [0.8, -0.8]); break;
    }
  };

  global.Sfx = Sfx;
})(window);
