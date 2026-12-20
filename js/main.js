// Theme toggle, local time, and the nav marker under the current page.
(function () {
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- theme ---------- */
  var toggle = document.getElementById('theme-toggle');
  function label() {
    toggle.setAttribute('aria-label',
      root.dataset.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
  }
  function flip() {
    var next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    localStorage.setItem('theme', next);
    label();
  }
  toggle.addEventListener('click', function () {
    if (still || !document.startViewTransition) { flip(); return; }
    document.startViewTransition(flip);
  });
  label();

  /* ---------- horizon glow on/off ---------- */
  var glowBtn = document.getElementById('glow-toggle');
  function glowLabel() {
    var on = root.dataset.glow !== 'off';
    glowBtn.setAttribute('aria-pressed', on);
    glowBtn.setAttribute('aria-label', on ? 'Turn off the horizon glow' : 'Turn on the horizon glow');
  }
  if (glowBtn) {
    glowBtn.addEventListener('click', function () {
      root.dataset.glow = root.dataset.glow === 'off' ? 'on' : 'off';
      localStorage.setItem('glow', root.dataset.glow);
      glowLabel();
    });
    glowLabel();
  }

  /* ---------- "more about me" / "less about me" ---------- */
  var more = document.querySelector('.more');
  if (more) {
    var moreBody = document.getElementById(more.getAttribute('aria-controls'));
    moreBody.inert = true;
    more.addEventListener('click', function () {
      var open = more.getAttribute('aria-expanded') !== 'true';
      more.setAttribute('aria-expanded', open);
      more.textContent = open ? 'less about me' : 'more about me';
      moreBody.classList.toggle('open', open);
      moreBody.inert = !open;
    });
  }

  /* ---------- year ---------- */
  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------- New York local time ---------- */
  var nyTime = document.getElementById('ny-time');
  if (nyTime && window.Intl) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit'
    });
    var tick = function () { nyTime.textContent = ' · ' + fmt.format(new Date()).toLowerCase(); };
    tick();
    setInterval(tick, 30000);
  }

  /* ---------- active nav link + marker ---------- */
  // the marker sits under the link for the page you're on: "projects" on
  // projects/ (aria-current), otherwise the first in-page link, "about"
  var bar = document.querySelector('.bar-inner');
  var marker = document.querySelector('.nav-marker');
  var current = document.querySelector('.bar nav a[aria-current="page"]') ||
                document.querySelector('.bar nav a[href^="#"]');
  var colors = { blue: 'var(--accent)', orange: 'var(--accent2)', green: 'var(--green)' };

  function place() {
    if (!current || !marker) return;
    var pad = parseFloat(getComputedStyle(current).paddingLeft) || 0;
    var x = current.getBoundingClientRect().left - bar.getBoundingClientRect().left + pad;
    marker.style.transform = 'translateX(' + x + 'px)';
    marker.style.width = (current.offsetWidth - pad * 2) + 'px';
    marker.style.setProperty('--mc', colors[current.dataset.c] || colors.blue);
    marker.classList.add('on');
  }
  if (current) current.classList.add('active');
  place();
  window.addEventListener('resize', place);
  // the webfont can change the links' widths once it loads
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);

  /* ---------- last updated ---------- */
  var updated = document.getElementById('updated');
  var mod = new Date(document.lastModified);
  if (updated && !isNaN(mod)) {
    updated.textContent = mod.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
})();
