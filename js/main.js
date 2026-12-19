// Theme toggle, fade-in reveals, and nav highlighting for the section in view.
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

  /* ---------- reveal ---------- */
  var reveals = document.querySelectorAll('.reveal');
  if (still || !('IntersectionObserver' in window)) {
    reveals.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  }

  /* ---------- active nav link + sliding marker ---------- */
  var bar = document.querySelector('.bar-inner');
  var marker = document.querySelector('.nav-marker');
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.bar nav a'));
  // a link to the page you're on (projects/) keeps the marker; otherwise it
  // follows whichever in-page section (#about, #contact) is in view
  var here = document.querySelector('.bar nav a[aria-current="page"]');
  var sectionLinks = navLinks.filter(function (a) { return a.getAttribute('href').charAt(0) === '#'; });
  var sections = sectionLinks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  var colors = { blue: 'var(--accent)', orange: 'var(--accent2)', green: 'var(--green)' };
  var current = null;

  function place(a) {
    if (!a) { marker.classList.remove('on'); return; }
    var pad = parseFloat(getComputedStyle(a).paddingLeft) || 0;
    var x = a.getBoundingClientRect().left - bar.getBoundingClientRect().left + pad;
    marker.style.transform = 'translateX(' + x + 'px)';
    marker.style.width = (a.offsetWidth - pad * 2) + 'px';
    marker.style.setProperty('--mc', colors[a.dataset.c] || colors.blue);
    marker.classList.add('on');
  }
  function pick() {
    if (here) return here;
    var room = document.documentElement.scrollHeight - window.innerHeight;
    // a page too short to scroll can't bring a section to the line: go by the link clicked
    if (room <= 4) {
      return sectionLinks.filter(function (a) { return a.getAttribute('href') === location.hash; })[0] || null;
    }
    var line = window.innerHeight * 0.45, idx = -1;
    sections.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= line) idx = i; });
    // the last section may never reach the line, so count the bottom of the page as it
    if (window.scrollY > 0 && window.scrollY >= room - 4) idx = sections.length - 1;
    return sectionLinks[idx] || null;
  }
  function update() {
    var a = pick();
    if (a !== current) {
      navLinks.forEach(function (l) { l.classList.toggle('active', l === a); });
      current = a;
    }
    place(current);
  }
  var queued = false;
  function onScroll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; update(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  window.addEventListener('hashchange', onScroll);
  update();

  /* ---------- last updated ---------- */
  var updated = document.getElementById('updated');
  var mod = new Date(document.lastModified);
  if (updated && !isNaN(mod)) {
    updated.textContent = mod.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
})();
