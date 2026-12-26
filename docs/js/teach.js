/* Teaching: labels on demand, test yourself, guided tours. The score lives in memory only. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$, esc = A.esc;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ------------------------------------------------------------------ test yourself */
const Q = A.quiz = {};
Q.scopeNames = function (C, id) {
  const sc = S.content.scopes.find((s) => s.id === id) || S.content.scopes[0];
  return Object.keys(C.byName).filter((n) => sc.names ? sc.names.indexOf(n) >= 0 : sc.groups.indexOf(A.groupOf(C, n)) >= 0);
};
Q.start = function () {
  if (!S.quiz) S.quiz = {scope: 'tunnel', kind: 'mixed', move: true, right: 0, total: 0, q: null, recent: [], note: ''};
  Q.next();
};
Q.next = function () {
  const C = S.cur, z = S.quiz; if (!C || !z) return;
  z.note = '';
  if (!C.areas) { z.q = null; z.note = 'Loading the labels…'; C.labels(); A.emit('teach'); return; }
  const cfg = S.content.quiz, type = z.kind === 'mixed' ? (z.total % 2 ? 'find' : 'name') : z.kind, min = type === 'find' ? cfg.min_area_find_mm2 : cfg.min_area_name_mm2;
  if (S.near !== 'hand' || S.view.z !== 1 || S.view.dx || S.view.dy) A.zoomTo('hand');      /* the structure asked for must be in the picture, and must not be in its centre */
  const R = z.scope === 'tunnel' && C.meta.landmarks.retinaculum;                              /* the contents of the tunnel: only between the edges of the flexor retinaculum */
  const names = Q.scopeNames(C, z.scope), pairs = [], lo = z.move ? 1 : S.n, hi = z.move ? C.nz - 2 : S.n;
  for (let k = R ? Math.max(lo, R[0]) : lo; k <= (R ? Math.min(hi, R[1]) : hi); k++) for (const n of names) if (C.area(n, k) >= min) pairs.push([k, n]);
  if (!pairs.length) { z.q = null; z.note = z.move ? 'No structure of this scope is large enough in this examination.' : 'No structure of this scope is large enough on this slice. Move to another slice, or let the atlas change the level.'; A.emit('teach'); A.redraw(); return; }
  let pool = pairs.filter((p) => z.recent.indexOf(p[1]) < 0); if (!pool.length) pool = pairs;
  /* every structure of the scope equally likely, then one of its slices */
  const uniq = [...new Set(pool.map((p) => p[1]))], name = uniq[Math.floor(Math.random() * uniq.length)], own = pool.filter((p) => p[1] === name), slice = own[Math.floor(Math.random() * own.length)][0];
  let options = null;
  if (type === 'name') {
    const g = A.groupOf(C, name), others = shuffle(names.filter((n) => n !== name)), same = others.filter((n) => A.groupOf(C, n) === g), rest = others.filter((n) => A.groupOf(C, n) !== g);
    let d = same.concat(rest).slice(0, 3);
    if (d.length < 3) d = d.concat(shuffle(Object.keys(C.byName).filter((n) => n !== name && d.indexOf(n) < 0 && A.groupOf(C, n) === g)).slice(0, 3 - d.length));
    options = shuffle([name].concat(d));
  }
  z.q = {type: type, name: name, slice: slice, options: options, answered: false, correct: false, picked: null, click: null};
  S.sel = null; S.hover = null; S.cursor = null;
  const vis = A.visibleVps(); if (!vis.some((i) => A.isSeq(S.vps[i]))) { S.vps[vis[0]] = 'T1'; A.layoutGrid(); }
  A.setSlice(slice);
  A.emit('select', {}); A.emit('teach'); A.redraw();
};
function finish(correct, picked) {
  const z = S.quiz, q = z.q; q.answered = true; q.correct = correct; q.picked = picked; z.total++; if (correct) z.right++;
  z.recent.push(q.name); if (z.recent.length > 4) z.recent.shift();
  A.select(q.name); A.emit('teach'); A.redraw();
}
Q.answer = function (name) { const q = S.quiz && S.quiz.q; if (!q || q.answered || q.type !== 'name') return; finish(name === q.name, name); };
/* a click on a slice while a "find it" question is open */
Q.click = function (name, p, side) {
  const q = S.quiz && S.quiz.q; if (!q || q.answered || q.type !== 'find' || side !== 'A') return;
  const C = S.cur, I = C.sliceInfo(S.n), id = C.byName[q.name]; let ok = name === q.name;
  if (!ok && I) { const r = Math.ceil(S.content.quiz.tolerance_mm / C.meta.grid.vx), w = C.t.w, h = C.t.h, x0 = Math.floor(p.x), y0 = Math.floor(p.y);
    for (let y = Math.max(0, y0 - r); y <= Math.min(h - 1, y0 + r) && !ok; y++) for (let x = Math.max(0, x0 - r); x <= Math.min(w - 1, x0 + r); x++) if (I.ids[y * w + x] === id && Math.hypot(x - x0, y - y0) <= r) { ok = true; break; } }
  q.click = {x: p.x, y: p.y, side: side}; finish(ok, name);
};
Q.render = function (box) {
  const z = S.quiz, q = z.q, C = S.cur;
  let h = '<h2>Test yourself <span class="score">Score ' + z.right + ' of ' + z.total + '</span></h2>' + (z.total ? '' : '<p class="small muted">' + esc(S.content.quiz.intro) + '</p>') +
    '<details class="q-set"' + (box.querySelector('.q-set') && box.querySelector('.q-set').open ? ' open' : '') + '><summary>' + esc((S.content.scopes.find((s) => s.id === z.scope) || S.content.scopes[0]).name) + ', ' + {mixed: 'both kinds of question', name: 'name the structure', find: 'find the structure'}[z.kind] + '</summary><div class="row"><label class="small muted">Scope <select class="in" id="q-scope">' + S.content.scopes.map((s) => '<option value="' + s.id + '"' + (s.id === z.scope ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select></label>' +
    '<label class="small muted">Question <select class="in" id="q-kind"><option value="mixed">Both kinds</option><option value="name">Name the outlined structure</option><option value="find">Find the named structure</option></select></label></div>' +
    '<label class="tog"><input type="checkbox" id="q-move"' + (z.move ? ' checked' : '') + '> Change the level between questions</label></details>';
  const next = '<button class="btn" id="q-next"' + (q && q.answered ? ' aria-pressed="true"' : '') + '>' + (q && !q.answered ? 'Skip' : 'Next question') + '</button>', head = (t) => '<div class="q-head"><div class="q-text">' + esc(t) + '</div>' + (q.answered ? '' : next) + '</div>', verdict = (t) => '<div class="q-head"><p class="fb ' + (q.correct ? 'ok' : 'no') + '">' + t + '</p>' + next + '</div>';
  if (!q) h += '<p>' + esc(z.note || '') + '</p><div class="row">' + next + '</div>';
  else if (q.type === 'name') {
    h += head(S.content.quiz.name_prompt); if (q.answered) h += verdict(q.correct ? 'Correct.' : 'Not quite. It is the ' + esc(lower(A.label(q.name))) + '.');
    h += '<div class="q-opts">' + q.options.map((n, i) => '<button class="btn' + (q.answered ? (n === q.name ? ' ok' : n === q.picked ? ' no' : '') : '') + '" data-n="' + esc(n) + '"' + (q.answered ? ' disabled' : '') + '><b>' + (i + 1) + '</b>' + esc(A.label(n)) + '</button>').join('') + '</div>';
  } else {
    h += head(S.content.quiz.find_prompt.replace('{name}', lower(A.label(q.name))));
    if (!q.answered) h += '<p class="small muted">Click it on any image.</p>';
    else h += verdict((q.correct ? 'Correct.' : 'Not quite' + (q.picked ? ': you clicked the ' + esc(lower(A.label(q.picked))) : ': there is no labelled structure where you clicked') + '. The ' + esc(lower(A.label(q.name))) + ' is outlined now.'));
  }
  if (q && q.answered) h += '<p class="small muted">The structure is highlighted in every viewport and in 3D; its description is under Guide.</p>';
  h += '<div class="row"><button class="btn" id="q-reset">Reset the score</button><button class="btn" id="q-end">End the test</button></div>';
  box.innerHTML = h;
  $('q-kind').value = z.kind;
  $('q-scope').onchange = (e) => { z.scope = e.target.value; z.recent = []; Q.next(); };
  $('q-kind').onchange = (e) => { z.kind = e.target.value; Q.next(); };
  $('q-move').onchange = (e) => { z.move = e.target.checked; };
  $('q-next').onclick = () => Q.next();
  $('q-reset').onclick = () => { z.right = 0; z.total = 0; A.emit('teach'); };
  $('q-end').onclick = () => A.setMode('explore');
  box.querySelectorAll('.q-opts .btn').forEach((b) => { b.onclick = () => Q.answer(b.dataset.n); });
  void C;
};
function lower(t) { return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; }

/* ------------------------------------------------------------------ guided tours */
const T = A.tour = {};
function fill(text, C) {
  const k = A.tmbOrigin(C); text = text.replace('{tmb}', k < 0 ? (C.areas ? 'not identified' : '…') : Math.abs(C.mm(k)).toFixed(0) + ' mm ' + (C.mm(k) < 0 ? 'proximal' : 'distal') + ' to the pisiform');
  return text.replace(/\{(\w+)@(\w+)\}/g, (m, key, lm) => { const L = C.levelBySlice[C.landmark(lm)]; if (!L || L[key] === null || L[key] === undefined) return 'not measured'; return (+L[key]).toFixed(key === 'area' ? 1 : 2); });
}
T.start = async function (id) { S.tour = {id: id, i: 0}; await T.go(0); };
T.go = async function (i) {
  const t = S.content.tours.find((x) => x.id === (S.tour && S.tour.id)); if (!t) return;
  i = A.clamp(i, 0, t.steps.length - 1); S.tour.i = i; const st = t.steps[i];
  const cid = t.case === 'current' ? S.cur.id : (A.article(t.case) || S.cur.id);
  if (!S.cur || S.cur.id !== cid || S.cmp) await A.openCase(cid);
  const C = S.cur;
  let lay = st.layout || S.layout, views = (st.views || []).slice();
  /* on a computer two views are shown in the reading layout, with the 3D reconstruction at their side */
  if (lay === '1x2' && !A.compact() && window.innerWidth > 1020) { lay = '2x1+3d'; if (views.indexOf('3d') >= 0) { views = views.filter((v) => v !== '3d'); if (views.length < 2) views.push(views[0] === 'T1' ? 'T2FS' : 'T1'); } }
  S.layout = lay; S.enlarged = -1; if (A.tall[lay]) A.hang3d();
  views.forEach((k, j) => { S.vps[j] = (A.isSeq(k) && !C.has(k)) ? 'T1' : k; S.sides[j] = 'A'; });
  S.labels = st.labels || 'off'; S.tags = false; S.vplane = S.vplane.map(() => 'ax'); S.mpr = null; A.zoomTo(st.near || 'hand', st.select);
  const n = st.at ? (st.at.mm !== undefined ? C.meta.landmarks.pisiform + Math.round(st.at.mm / C.meta.grid.dz) : C.landmark(st.at.landmark, st.at.offset)) : S.n;
  A.layoutGrid(); S.n = -1; A.setSlice(n);
  A.select(st.select || null);
  if (st.panel) A.showPanel(st.panel); else A.showPanel('structure');
  if (st.focus) { const f = st.focus, tryFocus = () => A.focusOn(f.structure, f.zoom); if (!tryFocus()) { const once = () => { if (S.tour && S.tour.id === t.id && S.tour.i === i) tryFocus(); }; A.on('labels', once); } }
  if (st.view3d && A.T3 && A.T3.built) A.T3.view(st.view3d);
  A.emit('toolbar'); A.emit('teach'); A.redraw();
};
T.render = function (box) {
  const tours = S.content.tours;
  if (!S.tour) {
    box.innerHTML = '<h2>Guided tours</h2><p class="small muted">Each tour sets the case, the slice, the layout and the selection step by step.</p><div class="tourlist">' +
      tours.map((t) => '<div class="t"><b>' + esc(t.title) + '</b><span class="small muted">' + esc(t.intro) + ' ' + t.steps.length + ' steps.</span><div class="row"><button class="btn" data-t="' + t.id + '">Start</button></div></div>').join('') + '</div><div class="row"><button class="btn" id="t-end">Close</button></div>';
    box.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => T.start(b.dataset.t); });
    $('t-end').onclick = () => A.setMode('explore'); return;
  }
  const t = tours.find((x) => x.id === S.tour.id), i = S.tour.i, st = t.steps[i], C = S.cur;
  box.innerHTML = '<h2>' + esc(t.title) + '</h2><div class="steps">Step ' + (i + 1) + ' of ' + t.steps.length + ' · ' + esc(C ? C.meta.label : '') + '</div><div class="q-text">' + esc(st.title) + '</div><p id="t-text">' + esc((C ? fill(st.text, C) : st.text) + (st.vol && C && C.hasVol() ? ' ' + st.vol : '')) + '</p>' +
    '<div class="row"><button class="btn" id="t-prev"' + (i ? '' : ' disabled') + '>Previous</button><button class="btn" id="t-next" aria-pressed="true">' + (i < t.steps.length - 1 ? 'Next' : 'Finish') + '</button><button class="btn" id="t-list">All tours</button><button class="btn" id="t-end">End the tour</button></div>';
  $('t-prev').onclick = () => T.go(i - 1);
  $('t-next').onclick = () => { if (i < t.steps.length - 1) T.go(i + 1); else { S.tour = null; A.emit('teach'); } };
  $('t-list').onclick = () => { S.tour = null; A.emit('teach'); };
  $('t-end').onclick = () => A.setMode('explore');
};
T.next = () => { if (S.tour) { const t = S.content.tours.find((x) => x.id === S.tour.id); if (S.tour.i < t.steps.length - 1) T.go(S.tour.i + 1); } };
T.prev = () => { if (S.tour && S.tour.i > 0) T.go(S.tour.i - 1); };

/* ------------------------------------------------------------------ modes */
A.setMode = function (mode) {
  if (mode === 'test' && S.mode === 'test') return;
  /* a tour, a test and the labels on demand set up the screen in their own way; the reader gets back what they changed. The names on the images rest while a test or a tour runs */
  if (S.mode === 'explore' && mode !== 'explore') { S.was = A.snap(); S.was.drawer = A.drawerOpen(); }
  const from = S.mode, was = mode === 'explore' ? S.was : null; if (mode === 'explore') S.was = null;
  if (mode === 'test' || mode === 'tour') S.tags = false;
  S.mode = mode; S.tour = null; if (S.quiz) S.quiz.q = null;
  if (was) A.unsnap(from === 'tour' ? was : Object.assign(A.snap(), {labels: was.labels, tags: was.tags}, from === 'test' ? {near: was.near, track: was.track, view: was.view, sel: was.sel} : {}));
  if (was && A.compact() && !was.drawer) A.side(false);
  /* questions and tours set the slice for every viewport: they need the viewports linked and the cine stopped */
  if (mode === 'test' || mode === 'tour') { A.setSync(true); if (S.cine) A.cine(false); }
  if (mode === 'demand') { S.labels = 'off'; S.revealed = new Set(); if (S.sel) S.revealed.add(S.sel); }
  if (mode === 'test') { S.labels = 'off'; Q.start(); }
  A.emit('toolbar'); A.emit('teach'); A.emit('select', {}); A.emit('mode'); A.redraw();
};
A.renderTeach = function () {
  const box = $('teach');
  if (S.mode === 'explore') { box.hidden = true; box.innerHTML = ''; box.dataset.at = ''; return; }
  box.hidden = false; const at = S.mode + (S.tour ? S.tour.id + S.tour.i : '') + (S.quiz && S.quiz.total) + (S.quiz && S.quiz.q ? S.quiz.q.name : ''); if (at !== box.dataset.at) setTimeout(() => { $('side').scrollTop = 0; box.scrollTop = 0; }); box.dataset.at = at;
  if (S.mode === 'test' && S.quiz) Q.render(box);
  else if (S.mode === 'tour') T.render(box);
  else if (S.mode === 'demand') {
    box.innerHTML = '<h2>Labels on demand</h2><p>Nothing is labelled until you ask. Decide what a structure is, then point at it and hold still to see its name, or click it: it is outlined on every image and revealed on the anatomy map.</p>' +
      '<div class="row"><span class="small muted">' + S.revealed.size + ' revealed</span><button class="btn" id="d-hide">Hide everything again</button><button class="btn" id="d-end">Back to Explore</button></div>';
    $('d-hide').onclick = () => { S.revealed = new Set(); S.sel = null; A.emit('select', {}); A.emit('teach'); A.redraw(); };
    $('d-end').onclick = () => A.setMode('explore');
  }
};
A.on('teach', A.renderTeach);
A.on('select', () => { if (S.mode === 'demand') A.renderTeach(); });
A.on('labels', (C) => { if (C === S.cur && S.mode === 'test' && S.quiz && !S.quiz.q) Q.next(); if (C === S.cur && S.mode === 'tour' && S.tour) A.renderTeach(); });
})();
