// "happy kuma" / "angry kuma": swaps the photo row between two sets
// (the sets can hold different numbers of photos).
(function () {
  var sets = {
    angry: [
      { src: 'blowdry.jpg', alt: 'A corgi lying flat on a towel, pressed into a corner, glaring while someone points a hair dryer at it.' },
      { src: 'camping.jpg', alt: 'A corgi on a red gingham picnic blanket, ears up, with a green tent behind.' },
      { src: 'blanket.jpg', alt: 'A corgi tucked under a navy blanket on a gray couch, head on a pillow.' }
    ],
    happy: [
      { src: 'beach-sit.jpg',     alt: 'A corgi sitting in the sand at golden hour, tongue out, looking off to the side.' },
      { src: 'kitchen-up.jpg',    alt: 'A corgi sitting on a kitchen floor, big ears out, smiling up at the camera.' },
      { src: 'beach-sunset.jpg',  alt: 'A corgi lying in the sand, smiling with its tongue out, the sun setting behind it.' }
    ]
  };

  var row = document.getElementById('kuma-photos');
  var btn = document.getElementById('kuma-mood');
  var mood = 'angry';

  // Fetch the other set ahead of time so the swap doesn't wait on the network.
  window.addEventListener('load', function () {
    sets.happy.forEach(function (p) { new Image().src = p.src; });
  });

  function render(next) {
    row.innerHTML = '';
    sets[next].forEach(function (p) {
      var img = document.createElement('img');
      img.src = p.src;
      img.alt = p.alt;
      img.width = 1200;
      img.height = 1600;
      img.decoding = 'async';
      img.tabIndex = 0;
      row.appendChild(img);
    });
    mood = next;
    btn.textContent = next === 'happy' ? 'angry kuma' : 'happy kuma';
  }

  btn.addEventListener('click', function () {
    render(mood === 'happy' ? 'angry' : 'happy');
  });

  /* ---------- click (or Enter) a photo to see it large ---------- */
  var zoom = document.getElementById('kuma-zoom');
  var zoomImg = zoom.querySelector('img');
  var opener = null;

  function open(img) {
    opener = img;
    zoomImg.src = img.src;
    zoomImg.alt = img.alt;
    zoom.hidden = false;
    zoom.tabIndex = -1;
    zoom.focus();
  }
  function close() {
    if (zoom.hidden) return;
    zoom.hidden = true;
    if (opener) opener.focus();   // back to the photo that was opened
  }

  row.addEventListener('click', function (e) {
    if (e.target.tagName === 'IMG') open(e.target);
  });
  row.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'IMG' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      open(e.target);
    }
  });
  zoom.addEventListener('click', close);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
})();
