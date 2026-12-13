// BookMind, in-browser demo. Mirrors the real reader (frontend/app/books/[id])
// with the server swapped out: the book, answers and quizzes are pre-written,
// highlights live in localStorage, and narration uses the Web Speech API.
(function () {
  'use strict';

  // ───────── Sample book (public domain) ─────────
  var BOOK = {
    title: 'Alice’s Adventures in Wonderland',
    author: 'Lewis Carroll · Chapter I (excerpt) · public domain',
    header: 'ALICE’S ADVENTURES IN WONDERLAND',
    pages: [
      [
        { t: 'CHAPTER I. Down the Rabbit-Hole', k: 'chapter' },
        'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice “without pictures or conversations?”',
        'So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.',
        'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!” (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it, and burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge.',
        'In another moment down went Alice after it, never once considering how in the world she was to get out again.'
      ],
      [
        'The rabbit-hole went straight on like a tunnel for some way, and then dipped suddenly down, so suddenly that Alice had not a moment to think about stopping herself before she found herself falling down a very deep well.',
        'Either the well was very deep, or she fell very slowly, for she had plenty of time as she went down to look about her and to wonder what was going to happen next. First, she tried to look down and make out what she was coming to, but it was too dark to see anything; then she looked at the sides of the well, and noticed that they were filled with cupboards and book-shelves; here and there she saw maps and pictures hung upon pegs. She took down a jar from one of the shelves as she passed; it was labelled “ORANGE MARMALADE”, but to her great disappointment it was empty: she did not like to drop the jar for fear of killing somebody underneath, so managed to put it into one of the cupboards as she fell past it.',
        '“Well!” thought Alice to herself, “after such a fall as this, I shall think nothing of tumbling down stairs! How brave they’ll all think me at home! Why, I wouldn’t say anything about it, even if I fell off the top of the house!” (Which was very likely true.)'
      ],
      [
        'Down, down, down. Would the fall never come to an end? “I wonder how many miles I’ve fallen by this time?” she said aloud. “I must be getting somewhere near the centre of the earth. Let me see: that would be four thousand miles down, I think—” (for, you see, Alice had learnt several things of this sort in her lessons in the schoolroom, and though this was not a very good opportunity for showing off her knowledge, as there was no one to listen to her, still it was good practice to say it over) “—yes, that’s about the right distance—but then I wonder what Latitude or Longitude I’ve got to?” (Alice had no idea what Latitude was, or Longitude either, but thought they were nice grand words to say.)',
        { t: '[ … ]', k: 'gap' },
        'Down, down, down. There was nothing else to do, so Alice soon began talking again. “Dinah’ll miss me very much to-night, I should think!” (Dinah was the cat.) “I hope they’ll remember her saucer of milk at tea-time. Dinah my dear! I wish you were down here with me! There are no mice in the air, I’m afraid, but you might catch a bat, and that’s very like a mouse, you know. But do cats eat bats, I wonder?”',
        'And here Alice began to get rather sleepy, and went on saying to herself, in a dreamy sort of way, “Do cats eat bats? Do cats eat bats?” and sometimes, “Do bats eat cats?” for, you see, as she couldn’t answer either question, it didn’t much matter which way she put it. She felt that she was dozing off, and had just begun to dream that she was walking hand in hand with Dinah, and saying to her very earnestly, “Now, Dinah, tell me the truth: did you ever eat a bat?” when suddenly, thump! thump! down she came upon a heap of sticks and dry leaves, and the fall was over.'
      ]
    ]
  };

  // Each page as paragraphs with character offsets into the page's full text
  // (paragraphs joined by "\n"). Highlights and narration use these offsets,
  // so both views share them.
  var PAGES = BOOK.pages.map(function (paras) {
    var at = 0, list = [];
    paras.forEach(function (p) {
      var o = typeof p === 'string' ? { t: p, k: '' } : p;
      list.push({ t: o.t, k: o.k, start: at, end: at + o.t.length });
      at += o.t.length + 1;
    });
    return { paras: list, text: list.map(function (p) { return p.t; }).join('\n') };
  });
  var LAST = PAGES.length;

  // Pre-written answers. The real app embeds the question, finds the 5 closest
  // chunks with pgvector and has a local LLM answer from them.
  var QA = [
    {
      q: 'Why did Alice follow the White Rabbit?',
      keys: ['why', 'follow', 'chase', 'after', 'curious', 'curiosity'],
      a: 'Because the Rabbit was so unusual. Hearing it talk didn’t surprise her at the time, but when it took a watch out of its waistcoat-pocket and hurried on, she realised she had never seen a rabbit with a waistcoat-pocket or a watch [p. 1]. “Burning with curiosity,” she ran across the field after it and saw it pop down a large rabbit-hole under the hedge [p. 1].'
    },
    {
      q: 'What did Alice see while falling?',
      keys: ['see', 'saw', 'falling', 'well', 'jar', 'marmalade', 'shelves', 'cupboard', 'notice'],
      a: 'The sides of the well were filled with cupboards and book-shelves, with maps and pictures hung upon pegs [p. 2]. She took down a jar labelled “ORANGE MARMALADE”, found it empty, and put it into a cupboard as she fell past rather than drop it on somebody underneath [p. 2].'
    },
    {
      q: 'Who is Dinah?',
      keys: ['dinah', 'cat', 'pet'],
      a: 'Dinah is Alice’s cat [p. 3]. While she falls, Alice worries that Dinah will miss her and hopes someone remembers her saucer of milk at tea-time, then drifts off wondering whether cats eat bats [p. 3].'
    },
    {
      q: 'How far does Alice think she has fallen?',
      keys: ['far', 'miles', 'distance', 'deep', 'centre', 'center', 'earth', 'latitude', 'longitude'],
      a: 'She guesses she must be near the centre of the earth, about four thousand miles down [p. 3]. Then she wonders what Latitude or Longitude she has got to, words she doesn’t understand but thinks are “nice grand words to say” [p. 3].'
    },
    {
      q: 'Summarize this chapter',
      keys: ['summar', 'overview', 'happen', 'about', 'plot', 'recap', 'chapter', 'tldr'],
      a: 'Bored on the bank beside her sister, Alice sees a White Rabbit with a pocket watch and follows it down a rabbit-hole [p. 1]. She falls slowly down a deep well lined with cupboards and shelves, rescuing an empty marmalade jar on the way [p. 2]. She wonders how far she has fallen and chats about her cat Dinah until she lands, thump, on a heap of sticks and dry leaves [p. 3].'
    }
  ];
  var FALLBACK = 'I couldn’t find that in this excerpt. In this demo the answers are pre-written for a few questions about these three pages; the real BookMind searches the whole book and answers with a local LLM. Try one of the suggested questions below.';

  var QUIZZES = [
    [
      { q: 'What did Alice dislike about her sister’s book?', c: ['It had no pictures or conversations', 'It was far too long', 'It was written in French', 'It was upside down'], a: 0 },
      { q: 'What did the White Rabbit take out of its waistcoat-pocket?', c: ['A key', 'A watch', 'A glove', 'A fan'], a: 1 },
      { q: 'Where did the Rabbit go?', c: ['Into the river', 'Up a tree', 'Down a large rabbit-hole under the hedge', 'Into the house'], a: 2 }
    ],
    [
      { q: 'What lined the sides of the well?', c: ['Mirrors and clocks', 'Cupboards and book-shelves', 'Flowers and vines', 'Doors and keys'], a: 1 },
      { q: 'What was the jar labelled?', c: ['STRAWBERRY JAM', 'HONEY', 'DRINK ME', 'ORANGE MARMALADE'], a: 3 },
      { q: 'Why didn’t Alice drop the empty jar?', c: ['For fear of killing somebody underneath', 'She wanted to keep it', 'It was stuck to her hand', 'She meant to refill it'], a: 0 }
    ],
    [
      { q: 'How far did Alice guess she had fallen?', c: ['Forty miles', 'Four hundred miles', 'Four thousand miles', 'One mile'], a: 2 },
      { q: 'Who is Dinah?', c: ['Alice’s sister', 'Alice’s cat', 'The White Rabbit', 'Alice’s teacher'], a: 1 },
      { q: 'What did Alice land on?', c: ['A soft feather bed', 'A heap of sticks and dry leaves', 'The kitchen floor', 'A pile of books'], a: 1 }
    ]
  ];

  // ───────── State ─────────
  var store = {
    get: function (k, d) { try { var v = JSON.parse(localStorage.getItem('bmdemo.' + k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('bmdemo.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  var state = {
    page: clamp(store.get('page', 1), 1, LAST),
    view: store.get('view', 'pdf') === 'text' ? 'text' : 'pdf',
    tab: store.get('tab', 'ask') === 'notes' ? 'notes' : 'ask',
    highlights: store.get('highlights', null),
    speaking: null,     // { page, start, end } of the sentence being read
    quiz: null,         // { status, questions, picks, revealed }
    open: null          // id of the highlight whose popover is open
  };

  // First visit: one example highlight with a note, so Notes isn't empty.
  if (!Array.isArray(state.highlights)) {
    var quote = 'burning with curiosity';
    var s = PAGES[0].text.indexOf(quote);
    state.highlights = s < 0 ? [] : [{ id: 1, page: 1, start: s, end: s + quote.length, color: 'yellow', note: 'The whole story starts here.' }];
    saveHighlights();
  }

  function saveHighlights() { store.set('highlights', state.highlights); }
  function clamp(n, a, b) { return Math.min(Math.max(+n || a, a), b); }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  // ───────── Theme ─────────
  $('theme').addEventListener('click', function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('bmdemo.theme', next); } catch (e) {}
  });

  // ───────── Page rendering ─────────
  $('book-title').textContent = BOOK.title;
  $('book-by').textContent = BOOK.author;
  $('page-count').textContent = LAST;
  $('page-input').max = LAST;

  // Draws one paragraph's text, split wherever a highlight or the spoken
  // sentence starts or ends.
  function drawPara(p, pageNo) {
    var hls = state.highlights.filter(function (h) { return h.page === pageNo && h.end > p.start && h.start < p.end; });
    var sp = state.speaking && state.speaking.page === pageNo ? state.speaking : null;
    var cuts = [p.start, p.end];
    hls.forEach(function (h) { cuts.push(h.start, h.end); });
    if (sp) cuts.push(sp.start, sp.end);
    cuts = cuts.filter(function (c) { return c >= p.start && c <= p.end; })
               .sort(function (a, b) { return a - b; })
               .filter(function (c, i, arr) { return i === 0 || c !== arr[i - 1]; });

    var node = el('p', p.k || null);
    node.dataset.o = p.start;
    var full = PAGES[pageNo - 1].text;
    for (var i = 0; i < cuts.length - 1; i++) {
      var a = cuts[i], b = cuts[i + 1];
      var txt = full.slice(a, b);
      var hl = null;
      for (var j = hls.length - 1; j >= 0; j--) {      // the newest highlight wins
        if (hls[j].start <= a && hls[j].end >= b) { hl = hls[j]; break; }
      }
      var speak = sp && sp.start <= a && sp.end >= b;
      if (!hl && !speak) { node.appendChild(document.createTextNode(txt)); continue; }
      var seg;
      if (hl) {
        seg = el('mark', 'hl hl-' + hl.color + (hl.note ? ' has-note' : ''), txt);
        seg.dataset.id = hl.id;
        seg.title = hl.note || 'Click to add a note';
      } else {
        seg = el('span', null, txt);
      }
      if (speak) seg.classList.add('speaking');
      node.appendChild(seg);
    }
    return node;
  }

  function renderPage() {
    var n = state.page, pg = PAGES[n - 1];
    var wrap = $('page');
    wrap.textContent = '';
    var body = el('div', 'page-body');
    body.id = 'page-body';
    pg.paras.forEach(function (p) { body.appendChild(drawPara(p, n)); });

    if (state.view === 'pdf') {
      var card = el('div', 'card pdf-card');
      var paper = el('div', 'paper');
      paper.appendChild(el('div', 'running', BOOK.header));
      paper.appendChild(body);
      paper.appendChild(el('div', 'folio', String(n)));
      card.appendChild(paper);
      wrap.appendChild(card);
      $('view-note').textContent = '';
    } else {
      var tc = el('div', 'card text-card');
      var top = el('div', 'skipped top');
      top.appendChild(el('span', null, BOOK.header));
      top.appendChild(el('em', null, 'running header · skipped when read aloud'));
      var bot = el('div', 'skipped bottom');
      bot.appendChild(el('span', null, String(n)));
      bot.appendChild(el('em', null, 'page number · skipped when read aloud'));
      tc.appendChild(top);
      tc.appendChild(body);
      tc.appendChild(bot);
      wrap.appendChild(tc);
      $('view-note').textContent = 'Text extracted from the PDF (OCR when a page is a scan)';
    }

    $('page-input').value = n;
    $('prev').disabled = n <= 1;
    $('next').disabled = n >= LAST;
    document.querySelectorAll('[data-view]').forEach(function (b) {
      var on = b.dataset.view === state.view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on);
    });
  }

  // Only the marks change while reading aloud, so redraw just the paragraphs.
  function redrawBody() {
    var body = $('page-body');
    if (!body) return renderPage();
    var n = state.page;
    var fresh = document.createDocumentFragment();
    PAGES[n - 1].paras.forEach(function (p) { fresh.appendChild(drawPara(p, n)); });
    body.textContent = '';
    body.appendChild(fresh);
  }

  function goTo(n, opts) {
    n = clamp(n, 1, LAST);
    if (!(opts && opts.keepAudio)) stopAudio(true);
    hideToolbar();
    closePopover();
    if (n !== state.page) {
      state.page = n;
      state.quiz = null;
      store.set('page', n);
      renderQuiz();
    }
    renderPage();
  }

  $('prev').addEventListener('click', function () { goTo(state.page - 1); });
  $('next').addEventListener('click', function () { goTo(state.page + 1); });
  $('page-input').addEventListener('change', function (e) { goTo(e.target.value); });
  document.querySelectorAll('[data-view]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.view = b.dataset.view;
      store.set('view', state.view);
      hideToolbar();
      closePopover();
      renderPage();
    });
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
    if (e.key === 'ArrowLeft') goTo(state.page - 1);
    if (e.key === 'ArrowRight') goTo(state.page + 1);
    if (e.key === 'Escape') { hideToolbar(); closePopover(); }
  });

  // ───────── Highlighting ─────────
  // Character offset of a DOM position within the page text.
  function offsetOf(node, off) {
    var body = $('page-body');
    if (!body || !body.contains(node)) return null;
    if (node === body) {
      var kids = body.children;
      if (off < kids.length) return +kids[off].dataset.o;
      var lp = PAGES[state.page - 1].paras;
      return lp[lp.length - 1].end;
    }
    var p = (node.nodeType === 1 ? node : node.parentElement).closest('p[data-o]');
    if (!p) return null;
    var r = document.createRange();
    r.selectNodeContents(p);
    r.setEnd(node, off);
    return +p.dataset.o + r.toString().length;
  }

  var pending = null; // { start, end } of the selection the toolbar is for

  function onSelectEnd() {
    setTimeout(function () {
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) { hideToolbar(); return; }
      var range = sel.getRangeAt(0);
      var a = offsetOf(range.startContainer, range.startOffset);
      var b = offsetOf(range.endContainer, range.endOffset);
      if (a == null || b == null) { hideToolbar(); return; }
      var text = PAGES[state.page - 1].text;
      while (a < b && /\s/.test(text[a])) a++;
      while (b > a && /\s/.test(text[b - 1])) b--;
      if (b <= a) { hideToolbar(); return; }
      pending = { start: a, end: b };
      var rect = range.getBoundingClientRect();
      var tb = $('toolbar');
      tb.hidden = false;
      tb.style.left = Math.min(Math.max(rect.left + rect.width / 2, 110), document.documentElement.clientWidth - 110) + window.scrollX + 'px';
      tb.style.top = rect.top + window.scrollY - 10 + 'px';
    }, 0);
  }
  $('page').addEventListener('mouseup', onSelectEnd);
  $('page').addEventListener('touchend', onSelectEnd);
  $('page').addEventListener('keyup', function (e) { if (e.shiftKey) onSelectEnd(); });

  function hideToolbar() { $('toolbar').hidden = true; pending = null; }

  $('toolbar').addEventListener('mousedown', function (e) { e.preventDefault(); }); // keep the selection
  $('toolbar').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-color]');
    if (!btn || !pending) return;
    var withNote = btn.dataset.color === 'note';
    var h = {
      id: Date.now(),
      page: state.page,
      start: pending.start,
      end: pending.end,
      color: withNote ? 'yellow' : btn.dataset.color,
      note: ''
    };
    state.highlights.push(h);
    saveHighlights();
    hideToolbar();
    window.getSelection().removeAllRanges();
    redrawBody();
    renderNotes();
    if (withNote) openPopover(h.id, true);
  });

  // Click a highlight: change its color, write a note, or delete it.
  $('page').addEventListener('click', function (e) {
    var m = e.target.closest('mark.hl');
    if (!m) return;
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) return; // they're selecting, not clicking
    openPopover(+m.dataset.id, false);
  });

  function findHl(id) { return state.highlights.filter(function (h) { return h.id === id; })[0]; }

  function openPopover(id, focus) {
    var h = findHl(id);
    var m = document.querySelector('mark.hl[data-id="' + id + '"]');
    if (!h || !m) return;
    state.open = id;
    var pop = $('popover');
    var rect = m.getBoundingClientRect();
    pop.hidden = false;
    pop.style.left = Math.min(Math.max(rect.left + rect.width / 2, 145), document.documentElement.clientWidth - 145) + window.scrollX + 'px';
    pop.style.top = rect.bottom + window.scrollY + 8 + 'px';
    $('pop-note').value = h.note || '';
    markSwatch(h.color);
    if (focus) $('pop-note').focus();
  }
  function markSwatch(color) {
    $('popover').querySelectorAll('.swatch').forEach(function (s) { s.classList.toggle('selected', s.dataset.color === color); });
  }
  function closePopover() {
    if (state.open == null) return;
    state.open = null;
    $('popover').hidden = true;
    redrawBody();
    renderNotes();
  }

  $('popover').addEventListener('click', function (e) {
    var h = findHl(state.open);
    if (!h) return;
    var sw = e.target.closest('.swatch');
    if (sw) {
      h.color = sw.dataset.color;
      saveHighlights();
      markSwatch(h.color);
      redrawBody();
      renderNotes();
    }
  });
  $('pop-note').addEventListener('input', function (e) {
    var h = findHl(state.open);
    if (!h) return;
    h.note = e.target.value;
    saveHighlights();
    renderNotes();
  });
  $('pop-delete').addEventListener('click', function () {
    state.highlights = state.highlights.filter(function (h) { return h.id !== state.open; });
    saveHighlights();
    closePopover();
  });
  document.addEventListener('mousedown', function (e) {
    if (state.open != null && !e.target.closest('#popover') && !e.target.closest('mark.hl')) closePopover();
    if (!e.target.closest('#toolbar') && !e.target.closest('#page')) hideToolbar();
  });

  // ───────── Notes tab ─────────
  function renderNotes() {
    var list = $('notes-list');
    var hs = state.highlights.slice().sort(function (a, b) { return a.page - b.page || a.start - b.start; });
    $('notes-count').textContent = hs.length || '';
    $('notes-summary').textContent = hs.length === 1 ? '1 highlight' : hs.length + ' highlights';
    $('export').disabled = !hs.length;
    list.textContent = '';
    if (!hs.length) {
      list.appendChild(el('p', 'muted notes-empty', 'No highlights yet. Select text on the page to highlight it.'));
      return;
    }
    hs.forEach(function (h) {
      var item = el('div', 'note-item hl-' + h.color);
      var top = el('div', 'note-top');
      var go = el('button', 'note-go', 'p. ' + h.page);
      go.type = 'button';
      go.title = 'Go to page ' + h.page;
      go.addEventListener('click', function () { flashHighlight(h); });
      var del = el('button', 'note-del', '×');
      del.type = 'button';
      del.setAttribute('aria-label', 'Delete highlight');
      del.addEventListener('click', function () {
        state.highlights = state.highlights.filter(function (x) { return x.id !== h.id; });
        saveHighlights();
        redrawBody();
        renderNotes();
      });
      top.appendChild(go);
      top.appendChild(del);
      item.appendChild(top);
      var q = PAGES[h.page - 1].text.slice(h.start, h.end).replace(/\n/g, ' ');
      item.appendChild(el('p', 'note-quote', '“' + (q.length > 160 ? q.slice(0, 157) + '…' : q) + '”'));
      var ta = el('textarea');
      ta.rows = 2;
      ta.placeholder = 'Add a note…';
      ta.value = h.note || '';
      ta.addEventListener('input', function () { h.note = ta.value; saveHighlights(); });
      ta.addEventListener('blur', redrawBody);
      item.appendChild(ta);
      list.appendChild(item);
    });
  }

  function flashHighlight(h) {
    goTo(h.page);
    var m = document.querySelector('mark.hl[data-id="' + h.id + '"]');
    if (!m) return;
    m.scrollIntoView({ block: 'center', behavior: 'smooth' });
    m.classList.add('flash');
  }

  $('export').addEventListener('click', function () {
    var hs = state.highlights.slice().sort(function (a, b) { return a.page - b.page || a.start - b.start; });
    var out = ['# ' + BOOK.title + ': highlights and notes', ''];
    hs.forEach(function (h) {
      out.push('**p. ' + h.page + '** (' + h.color + ')');
      out.push('> ' + PAGES[h.page - 1].text.slice(h.start, h.end).replace(/\n/g, ' '));
      if (h.note) out.push('', h.note);
      out.push('');
    });
    var url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/markdown' }));
    var a = el('a');
    a.href = url;
    a.download = 'bookmind-notes.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Downloaded as Markdown. The real app exports Word or PDF.');
  });

  // ───────── Side panel tabs ─────────
  function setTab(t) {
    state.tab = t;
    store.set('tab', t);
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      var on = b.dataset.tab === t;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
    document.querySelectorAll('[data-body]').forEach(function (b) { b.hidden = b.dataset.body !== t; });
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.dataset.tab); });
  });

  // ───────── Ask ─────────
  var history = [];
  var asking = null; // { stop() } while an answer is streaming

  function match(q) {
    var s = q.toLowerCase();
    var best = null, bestScore = 0;
    QA.forEach(function (x) {
      if (x.q.toLowerCase() === s.trim()) { best = x; bestScore = 99; return; }
      var score = x.keys.filter(function (k) { return s.indexOf(k) >= 0; }).length;
      if (score > bestScore) { best = x; bestScore = score; }
    });
    return best;
  }

  function answerNodes(text) {
    var frag = document.createDocumentFragment();
    text.split(/(\[p\.\s*\d+\])/g).forEach(function (part) {
      var m = part.match(/^\[p\.\s*(\d+)\]$/);
      if (!m) { if (part) frag.appendChild(document.createTextNode(part)); return; }
      var b = el('button', 'citation', 'p. ' + m[1]);
      b.type = 'button';
      b.title = 'Go to page ' + m[1];
      b.addEventListener('click', function () { goTo(+m[1]); $('page').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      frag.appendChild(b);
    });
    return frag;
  }

  function renderHistory() {
    var box = $('ask-history');
    var stick = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.textContent = '';
    if (!history.length) {
      box.appendChild(el('p', 'muted', 'Ask anything about the book. Answers cite the pages they come from; click a citation to jump there.'));
    }
    history.forEach(function (x) {
      var ex = el('div', 'exchange');
      ex.appendChild(el('p', 'question', x.question));
      if (x.status === 'thinking') ex.appendChild(el('p', 'muted', 'Searching the book…'));
      if (x.text) {
        var a = el('p', 'answer');
        a.appendChild(answerNodes(x.text));
        if (x.status === 'streaming') a.appendChild(el('span', 'caret'));
        if (x.status === 'stopped') a.appendChild(el('span', 'stopped', ' (stopped)'));
        ex.appendChild(a);
      }
      if (x.status === 'done' && x.pages) {
        ex.appendChild(el('p', 'muted retrieval', x.pages.length
          ? 'Retrieved 5 passages · ' + (x.pages.length > 1 ? 'pages ' : 'page ') + x.pages.join(', ')
          : 'No matching passages found.'));
      }
      box.appendChild(ex);
    });
    if (stick) box.scrollTop = box.scrollHeight;

    var sug = $('suggestions');
    sug.textContent = '';
    if (!asking) {
      var answered = history.map(function (x) { return x.hit; });
      QA.filter(function (x) { return answered.indexOf(x) < 0; }).slice(0, 3).forEach(function (x) {
        var b = el('button', null, x.q);
        b.type = 'button';
        b.addEventListener('click', function () { ask(x.q); });
        sug.appendChild(b);
      });
    }
    var btn = $('ask-btn');
    btn.textContent = asking ? 'Stop' : 'Ask';
    btn.className = asking ? 'stop-button' : '';
    btn.disabled = !asking && !$('ask-input').value.trim();
  }

  function ask(q) {
    q = q.trim();
    if (!q || asking) return;
    $('ask-input').value = '';
    var hit = match(q);
    var full = hit ? hit.a : FALLBACK;
    var pages = [];
    (full.match(/\[p\.\s*(\d+)\]/g) || []).forEach(function (c) {
      var n = +c.replace(/\D/g, '');
      if (pages.indexOf(n) < 0) pages.push(n);
    });
    var x = { question: q, text: '', status: 'thinking', pages: pages, hit: hit };
    history.push(x);
    var tokens = full.match(/\[p\.\s*\d+\]|\S+\s*/g) || [];
    var i = 0, timer = null;
    var wait = setTimeout(function () {
      x.status = 'streaming';
      timer = setInterval(function () {
        x.text += tokens[i++];
        if (i >= tokens.length) { clearInterval(timer); x.status = 'done'; asking = null; }
        renderHistory();
      }, 42);
    }, 700);
    asking = {
      stop: function () {
        clearTimeout(wait);
        clearInterval(timer);
        x.status = 'stopped';
        if (!x.text) x.text = ' ';
        asking = null;
        renderHistory();
      }
    };
    renderHistory();
  }

  $('ask-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (asking) asking.stop();
    else ask($('ask-input').value);
  });
  $('ask-input').addEventListener('input', function () { if (!asking) $('ask-btn').disabled = !this.value.trim(); });
  $('ask-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!asking) ask(this.value); }
  });

  // ───────── Quiz ─────────
  function shuffled(qs) {
    return qs.map(function (q) {
      var order = q.c.map(function (_, i) { return i; });
      for (var i = order.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = order[i]; order[i] = order[j]; order[j] = t;
      }
      return { q: q.q, c: order.map(function (k) { return q.c[k]; }), a: order.indexOf(q.a) };
    });
  }

  function renderQuiz() {
    var box = $('quiz');
    var qz = state.quiz;
    box.textContent = '';
    var head = el('div', 'quiz-header');
    head.appendChild(el('h2', null, 'Quiz'));
    var btn = el('button', null, qz && qz.status === 'loading' ? 'Writing questions…' : qz ? 'New quiz' : 'Quiz me on this page');
    btn.type = 'button';
    btn.disabled = !!(qz && qz.status === 'loading');
    btn.addEventListener('click', loadQuiz);
    head.appendChild(btn);
    box.appendChild(head);
    var body = el('div', 'quiz-body');
    box.appendChild(body);
    if (!qz) return;
    if (qz.status === 'loading') {
      body.appendChild(el('p', 'muted', 'The model is reading the page…'));
      return;
    }
    qz.questions.forEach(function (q, i) {
      var fs = el('fieldset', 'quiz-question');
      fs.disabled = qz.revealed;
      fs.appendChild(el('legend', null, (i + 1) + '. ' + q.q));
      q.c.forEach(function (choice, c) {
        var mark = !qz.revealed ? '' : c === q.a ? ' correct' : c === qz.picks[i] ? ' wrong' : '';
        var lab = el('label', 'quiz-choice' + mark);
        var r = el('input');
        r.type = 'radio';
        r.name = 'quiz-' + i;
        r.checked = qz.picks[i] === c;
        r.addEventListener('change', function () { qz.picks[i] = c; renderQuiz(); });
        lab.appendChild(r);
        lab.appendChild(document.createTextNode(' ' + choice));
        fs.appendChild(lab);
      });
      body.appendChild(fs);
    });
    if (qz.revealed) {
      var score = qz.questions.filter(function (q, i) { return qz.picks[i] === q.a; }).length;
      body.appendChild(el('p', 'quiz-score', 'You got ' + score + ' of ' + qz.questions.length + ' right.'));
    } else {
      var check = el('button', null, 'Check answers');
      check.type = 'button';
      check.disabled = qz.picks.some(function (p) { return p == null; });
      check.addEventListener('click', function () { qz.revealed = true; renderQuiz(); });
      body.appendChild(check);
    }
  }

  function loadQuiz() {
    var page = state.page;
    state.quiz = { status: 'loading' };
    renderQuiz();
    setTimeout(function () {
      if (state.page !== page) return;
      var qs = shuffled(QUIZZES[page - 1]);
      state.quiz = { status: 'ready', questions: qs, picks: qs.map(function () { return null; }), revealed: false };
      renderQuiz();
    }, 1300);
  }

  // ───────── Read aloud ─────────
  // Like the real app: read the page body only (header and page number are
  // skipped), one sentence at a time, highlighting the sentence being read.
  var synth = window.speechSynthesis;
  var voices = [];
  var audio = { on: false, index: 0, run: 0 };

  function sentences(n) {
    var out = [];
    PAGES[n - 1].paras.forEach(function (p) {
      if (p.k === 'gap') return;
      var re = /[^.!?]+(?:[.!?]+[”’")]*|$)\s*/g, m;
      while ((m = re.exec(p.t))) {
        if (!m[0].trim()) { if (re.lastIndex === m.index) re.lastIndex++; continue; }
        var a = p.start + m.index, b = a + m[0].replace(/\s+$/, '').length;
        out.push({ start: a, end: b, text: m[0].trim() });
      }
    });
    return out;
  }

  function loadVoices() {
    if (!synth) return;
    var all = synth.getVoices().filter(function (v) { return /^en(-|_|$)/i.test(v.lang); });
    var sel = $('voice');
    var keep = sel.value;
    voices = all;
    sel.textContent = '';
    if (!all.length) { sel.appendChild(el('option', null, 'Default')); return; }
    all.forEach(function (v, i) {
      var o = el('option', null, v.name.replace(/\s*\(.*\)$/, '') + ' (' + v.lang + ')');
      o.value = i;
      sel.appendChild(o);
    });
    var pref = all.findIndex(function (v) { return v.default; });
    if (pref < 0) pref = all.findIndex(function (v) { return /en-US/i.test(v.lang); });
    sel.value = keep && +keep < all.length ? keep : Math.max(pref, 0);
  }

  function setPlayUi() {
    $('play-label').textContent = audio.on ? 'Pause' : audio.index > 0 ? 'Resume' : 'Listen';
    document.querySelector('.play-icon').textContent = audio.on ? '❚❚' : '▶';
  }

  function speak(i) {
    var list = sentences(state.page);
    if (i >= list.length) {
      if ($('continuous').checked && state.page < LAST) {
        goTo(state.page + 1, { keepAudio: true });
        return speak(0);
      }
      audio.index = 0;
      return stopAudio(false, 'Finished reading.');
    }
    audio.index = i;
    var s = list[i], run = audio.run;
    state.speaking = { page: state.page, start: s.start, end: s.end };
    redrawBody();
    $('player-status').textContent = 'Reading page ' + state.page + ', sentence ' + (i + 1) + ' of ' + list.length + '.';
    var u = new SpeechSynthesisUtterance(s.text);
    var v = voices[+$('voice').value];
    if (v) u.voice = v;
    u.rate = +$('rate').value;
    u.onend = function () { if (run === audio.run && audio.on) speak(i + 1); };
    u.onerror = function (e) {
      if (run !== audio.run || e.error === 'interrupted' || e.error === 'canceled') return;
      stopAudio(false, 'Your browser could not play speech (' + e.error + ').');
    };
    synth.speak(u);
  }

  function stopAudio(reset, msg) {
    audio.run++;
    var was = audio.on;
    audio.on = false;
    if (synth && was) synth.cancel();
    if (reset) audio.index = 0;
    if (state.speaking) { state.speaking = null; redrawBody(); }
    $('player-status').textContent = msg || '';
    setPlayUi();
  }

  $('play').addEventListener('click', function () {
    if (!synth) { toast('This browser has no speech support.'); return; }
    if (audio.on) { stopAudio(false, 'Paused.'); return; }
    audio.on = true;
    audio.run++;
    synth.cancel();
    setPlayUi();
    speak(audio.index);
  });
  // A new voice or speed takes effect from the current sentence.
  ['voice', 'rate'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (!audio.on) return;
      audio.run++;
      synth.cancel();
      speak(audio.index);
    });
  });

  if (synth) {
    loadVoices();
    if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', loadVoices);
  } else {
    $('voice').appendChild(el('option', null, 'Unavailable'));
    $('player-status').textContent = 'Read-aloud needs a browser with speech support.';
  }
  window.addEventListener('pagehide', function () { if (synth) synth.cancel(); });

  // ───────── Start ─────────
  renderPage();
  renderNotes();
  renderQuiz();
  renderHistory();
  setTab(state.tab);
  setPlayUi();
})();
