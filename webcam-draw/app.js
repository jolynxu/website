// Wires it together: webcam -> MediaPipe hand landmarks -> gestures -> scene + sound.
// Everything runs locally; the camera picture never leaves the browser.
(function () {
  'use strict';

  var MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  var MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  function $(id) { return document.getElementById(id); }
  var G = window.Gestures;
  var sfx = new window.Sfx();
  var scene = new window.Scene($('scene'), function (name, kw) { sfx.handle(name, kw); });

  var video = $('video'), overlay = $('overlay'), og = overlay.getContext('2d');
  var landmarker = null, lastVideoTime = -1, camOn = false;
  var hands = [], slots = [];
  var twirl = new G.TwirlDetector(), clap = new G.ClapDetector();
  var snaps = [new G.SnapDetector(), new G.SnapDetector()];
  var palmHold = new G.HoldTimer(0.6), fistHold = new G.HoldTimer(3.5);
  var fps = { track: 0, draw: 0, tn: 0, dn: 0, t0: performance.now() };
  var flash = null;   // last gesture fired, for the webcam badge

  function status(msg, isError) {
    var s = $('status');
    s.textContent = msg;
    s.classList.toggle('error', !!isError);
  }

  // ───────── Start ─────────
  $('start-cam').addEventListener('click', function () { begin(true); });
  $('start-keys').addEventListener('click', function () { begin(false); });

  function begin(withCamera) {
    sfx.start();
    $('start').hidden = true;
    document.body.classList.add('started');
    if (withCamera) startCamera();
    else status('Keyboard mode: use the buttons or keys below.');
  }

  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status('This browser can’t open a camera here. Use the buttons or keys below.', true);
      return;
    }
    status('Opening the camera…');
    navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false })
      .then(function (stream) {
        video.srcObject = stream;
        return video.play();
      })
      .then(function () {
        camOn = true;
        $('cam').hidden = false;
        status('Loading the hand tracker (about 8 MB, first time only)…');
        return import(MP + '/vision_bundle.mjs');
      })
      .then(function (vision) {
        return vision.FilesetResolver.forVisionTasks(MP + '/wasm').then(function (files) {
          var opts = function (delegate) {
            return { baseOptions: { modelAssetPath: MODEL, delegate: delegate }, runningMode: 'VIDEO', numHands: 2,
                     minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
          };
          return vision.HandLandmarker.createFromOptions(files, opts('GPU'))
            .catch(function () { return vision.HandLandmarker.createFromOptions(files, opts('CPU')); });
        });
      })
      .then(function (lm) {
        landmarker = lm;
        status('Hand tracking on. Point a finger and twirl it in circles.');
      })
      .catch(function (e) {
        var denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        status(denied ? 'Camera access was blocked. You can still play with the buttons or keys below.'
                      : 'Couldn’t start hand tracking (' + (e && e.message || e) + '). The buttons and keys still work.', true);
      });
  }

  // ───────── Hand tracking ─────────
  function track(now) {
    if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    var res;
    try { res = landmarker.detectForVideo(video, now); } catch (e) { return; }
    fps.tn++;
    var vw = video.videoWidth, vh = video.videoHeight, t = now / 1000;

    // Landmarks -> mirrored pixels, lightly smoothed per hand (more when it's still).
    var raw = (res.landmarks || []).map(function (lm) { return lm.map(function (p) { return [(1 - p.x) * vw, p.y * vh]; }); });
    raw.sort(function (a, b) { return a[0][0] - b[0][0]; });
    if (raw.length !== slots.length) slots = raw.map(function () { return { P: null, pose: 'other', cand: null, n: 0 }; });
    hands = raw.map(function (P, i) {
      var s = slots[i];
      if (s.P) {
        var size = Math.max(Math.hypot(P[0][0] - P[9][0], P[0][1] - P[9][1]), 1);
        var move = Math.hypot(P[8][0] - s.P[8][0], P[8][1] - s.P[8][1]) / size;
        var a = Math.min(1, Math.max(0.45, move * 3));
        P = P.map(function (p, j) { return [s.P[j][0] + (p[0] - s.P[j][0]) * a, s.P[j][1] + (p[1] - s.P[j][1]) * a]; });
      }
      s.P = P;
      // A pose has to show for two frames to count (motion blur misreads one).
      var pose = G.classifyPose(G.fingersUp(P));
      if (pose === s.pose) s.n = 0;
      else if (pose === s.cand) { if (++s.n >= 1) { s.pose = pose; s.n = 0; } }
      else { s.cand = pose; s.n = 0; }
      return G.makeHand(P, s.pose);
    });

    // Gestures.
    var pointer = hands.filter(function (h) { return h.pose === 'point'; })[0] || null;
    var turns = twirl.update(t, pointer) * twirl.turnsForFull;
    if (turns) scene.twirl(turns, twirl.direction);
    if (clap.update(t, hands)) { scene.clap(); flash = ['clap!', t]; }
    snaps.forEach(function (sd, i) {
      if (sd.update(t, hands[i] || null)) {
        var h = hands[i];
        scene.snap((h.thumb[0] + h.middle[0]) / 2 / vw, (h.thumb[1] + h.middle[1]) / 2 / vh);
        flash = ['snap!', t];
      }
    });
    var anyOpen = hands.some(function (h) { return h.pose === 'open'; });
    if (palmHold.update(t, anyOpen && hands.length === 1)) scene.setSnow(true);
    if (fistHold.update(t, hands.some(function (h) { return h.pose === 'fist'; }))) { scene.dismantle(); flash = ['reset', t]; }

    var lead = pointer || hands[0];
    if (lead) scene.setCursor(lead.tip[0] / vw, lead.tip[1] / vh);
    else scene.setCursor(null);
  }

  // ───────── Webcam overlay: skeleton, gesture badge, twirl trail, hold rings ─────────
  var FINGERS = [
    [[0, 1], [1, 2], [2, 3], [3, 4]], [[0, 5], [5, 6], [6, 7], [7, 8]], [[9, 10], [10, 11], [11, 12]],
    [[13, 14], [14, 15], [15, 16]], [[0, 17], [17, 18], [18, 19], [19, 20]]
  ];
  var FCOL = ['#ffce48', '#96ffd2', '#5aaaf5', '#be78ff', '#ff78aa'];

  function drawOverlay(now) {
    var w = overlay.clientWidth, h = overlay.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (overlay.width !== Math.round(w * dpr)) { overlay.width = Math.round(w * dpr); overlay.height = Math.round(h * dpr); }
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.clearRect(0, 0, overlay.width, overlay.height);
    if (!camOn || !video.videoWidth) return;
    // The video is drawn with object-fit: cover; map video pixels onto the overlay the same way.
    var vw = video.videoWidth, vh = video.videoHeight, k = Math.max(overlay.width / vw, overlay.height / vh);
    var ox = (overlay.width - vw * k) / 2, oy = (overlay.height - vh * k) / 2;
    function X(p) { return ox + p[0] * k; }
    function Y(p) { return oy + p[1] * k; }
    var t = now / 1000, lw = Math.max(1.5, 2 * dpr);

    // Twirl: a golden comet trail.
    var tr = twirl.hist;
    for (var i = 1; i < tr.length; i++) {
      og.strokeStyle = 'rgba(255,206,72,' + (i / tr.length * 0.9).toFixed(2) + ')';
      og.lineWidth = lw * (1 + 2 * i / tr.length);
      og.beginPath();
      og.moveTo(ox + tr[i - 1][1] * k, oy + tr[i - 1][2] * k);
      og.lineTo(ox + tr[i][1] * k, oy + tr[i][2] * k);
      og.stroke();
    }

    hands.forEach(function (hd) {
      var P = hd.P;
      og.shadowBlur = 8 * dpr;
      FINGERS.forEach(function (segs, f) {
        og.strokeStyle = og.shadowColor = FCOL[f];
        og.lineWidth = lw;
        segs.forEach(function (s) {
          og.beginPath(); og.moveTo(X(P[s[0]]), Y(P[s[0]])); og.lineTo(X(P[s[1]]), Y(P[s[1]])); og.stroke();
        });
      });
      og.strokeStyle = 'rgba(255,255,255,0.5)';
      og.shadowBlur = 0;
      og.beginPath();
      [5, 9, 13, 17].forEach(function (j, n) { if (n) og.lineTo(X(P[j]), Y(P[j])); else og.moveTo(X(P[j]), Y(P[j])); });
      og.stroke();
      P.forEach(function (p, j) {
        og.fillStyle = j % 4 === 0 && j ? '#fff' : 'rgba(255,255,255,0.7)';
        og.beginPath(); og.arc(X(p), Y(p), (j % 4 === 0 && j ? 2.6 : 1.6) * dpr, 0, 2 * Math.PI); og.fill();
      });

      // Ring round the fingertip: twirl wind-up / lights progress.
      if (hd.pose === 'point') {
        var prog = scene.state === 'empty' ? Math.min(1, scene.charge / 0.5) : scene.lights;
        og.strokeStyle = 'rgba(255,206,72,0.35)'; og.lineWidth = 3 * dpr;
        og.beginPath(); og.arc(X(hd.tip), Y(hd.tip), 14 * dpr, 0, 2 * Math.PI); og.stroke();
        og.strokeStyle = '#ffce48';
        og.beginPath(); og.arc(X(hd.tip), Y(hd.tip), 14 * dpr, -Math.PI / 2, -Math.PI / 2 + prog * 2 * Math.PI); og.stroke();
      }
      // Fist: countdown ring.
      var fp = fistHold.progress(t);
      if (hd.pose === 'fist' && fp > 0) {
        og.strokeStyle = '#ff6b6b'; og.lineWidth = 4 * dpr;
        og.beginPath(); og.arc(X(hd.palm), Y(hd.palm), 26 * dpr, -Math.PI / 2, -Math.PI / 2 + fp * 2 * Math.PI); og.stroke();
      }
      // Snap armed: a pulse between thumb and middle finger.
      var sd = snaps[hands.indexOf(hd)];
      if (sd && sd.armedAt != null) {
        var mx = (X(hd.thumb) + X(hd.middle)) / 2, my = (Y(hd.thumb) + Y(hd.middle)) / 2;
        og.strokeStyle = 'rgba(150,255,210,0.9)'; og.lineWidth = 2 * dpr;
        og.beginPath(); og.arc(mx, my, (6 + 4 * Math.sin(t * 20)) * dpr, 0, 2 * Math.PI); og.stroke();
      }
      // Badge: the pose and what it does.
      var label = { point: 'point · twirl', open: 'open palm · snow', fist: 'fist · hold to reset', other: '' }[hd.pose];
      if (hd.pose === 'fist' && fp > 0) label = 'fist · reset in ' + (3.5 * (1 - fp)).toFixed(1) + 's';
      if (label) badge(label, X(hd.wrist), Y(hd.wrist) + 16 * dpr, dpr);
    });
    if (flash && t - flash[1] < 0.9) badge(flash[0], overlay.width / 2, 18 * dpr, dpr, '#ffce48');
    og.shadowBlur = 0;
  }

  function badge(text, x, y, dpr, color) {
    og.font = 'bold ' + Math.round(11 * dpr) + 'px "IBM Plex Mono", Menlo, monospace';
    og.textAlign = 'center';
    og.textBaseline = 'middle';
    var w = og.measureText(text).width + 12 * dpr, h = 18 * dpr;
    og.fillStyle = 'rgba(0,0,0,0.65)';
    og.fillRect(x - w / 2, y - h / 2, w, h);
    og.fillStyle = color || '#fff';
    og.fillText(text, x, y + 0.5);
  }

  // ───────── Loop ─────────
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    track(now);
    scene.update(dt);
    scene.draw();
    drawOverlay(now);
    fps.dn++;
    if (now - fps.t0 > 1000) {
      fps.track = fps.tn * 1000 / (now - fps.t0);
      fps.draw = fps.dn * 1000 / (now - fps.t0);
      fps.tn = fps.dn = 0;
      fps.t0 = now;
      $('fps').textContent = (landmarker ? 'tracking ' + fps.track.toFixed(0) + ' fps · ' : '') + 'drawing ' + fps.draw.toFixed(0) + ' fps';
    }
    sfx.setWind(scene.snowing ? 1 : 0);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.addEventListener('resize', function () { scene.resize(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { scene.resize(); });

  // ───────── Buttons and keys (same as the Python app) ─────────
  var actions = {
    l: function () { scene.state === 'empty' ? scene.commit(1) : scene.addLights(0.25); },
    x: function () { scene.clap(); },
    p: function () { scene.snap(); },
    n: function () { scene.setSnow(!scene.snowing); },
    r: function () { scene.dismantle(); },
    m: function () { toggleMute(); }
  };
  function toggleMute() {
    sfx.setMuted(!sfx.muted);
    var b = $('mute');
    b.setAttribute('aria-pressed', sfx.muted);
    b.querySelector('.mute-label').textContent = sfx.muted ? 'sound off' : 'sound on';
  }
  document.querySelectorAll('[data-key]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!document.body.classList.contains('started')) begin(false);
      sfx.start();
      actions[b.dataset.key]();
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (!actions[k]) return;
    if (!document.body.classList.contains('started')) begin(false);
    sfx.start();
    actions[k]();
  });
  window.addEventListener('pagehide', function () {
    if (video.srcObject) video.srcObject.getTracks().forEach(function (tr) { tr.stop(); });
  });
})();
