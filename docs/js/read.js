/* Reading aids: names at three lengths, the guide (five questions, one click each), the search box, before and after,
   the switches for each tissue, a link to the present view, and the keys that go with them. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$, esc = A.esc, fmt = A.fmt;
const MN = 'median nerve (outlines)', FR = 'flexor retinaculum (transverse carpal ligament)';

/* ------------------------------------------------------------------ names of middle length, for the margin of the images */
const MEDIUM = {'superficial branch of the ulnar nerve': 'Ulnar nerve, superficial', 'deep branch of the ulnar nerve': 'Ulnar nerve, deep', 'superficial branch of the radial nerve': 'Radial nerve, superficial',
  'posterior interosseous nerve (terminal part)': 'Posterior interosseous n.', 'radial division of the median nerve': 'Median n., radial division', 'radial division of the median nerve, branch to the thumb': 'Median n., thumb branch',
  'triangular fibrocartilage complex': 'TFCC', 'superficial veins': 'Vein', 'radial sesamoid of the thumb': 'Radial sesamoid', 'ulnar sesamoid of the thumb': 'Ulnar sesamoid'};
const cache = {};
A.medium = function (name) {
  if (cache[name]) return cache[name];
  let t = MEDIUM[name] || A.label(name).replace(/ \([^)]*\)/g, '').replace('Flexor digitorum superficialis', 'FDS').replace('Flexor digitorum profundus', 'FDP').replace('Extensor digitorum', 'ED').replace(/ tendon\b/, '').replace(/, (index|middle|ring|little) finger/, ' $1').replace(', muscle belly', ' (muscle)').replace('Common palmar digital nerve', 'Digital nerve');
  return (cache[name] = t);
};

/* ------------------------------------------------------------------ the guide: the five features of the article, for this wrist */
const lev = (C, lm) => C.levelBySlice[C.landmark(lm)] || null;
const val = (C, key, d, unit) => { const o = []; for (const [lm, t] of [['druj', 'radioulnar joint'], ['pisiform', 'pisiform'], ['hamate', 'hook of the hamate']]) { const L = lev(C, lm); if (L && L[key] !== null && L[key] !== undefined) o.push(fmt(L[key], d) + ' at the ' + t); } return o.length ? o.join(', ') + (unit || '') : ''; };
/* slice on which the thenar motor branch is seen first (its origin), or -1 */
A.tmbOrigin = (C) => { const n = tmbOf(C); return n ? firstSlice(C, n) : -1; };
const tmbOf = (C) => Object.keys(C.byName).find((n) => n.indexOf('thenar motor branch') === 0);
const PLACE = {druj: 'at the radioulnar joint', pisiform: 'at the pisiform', hamate: 'at the hook of the hamate'};
/* the level where the nerve is largest from the radioulnar joint to just before the distal edge of the retinaculum: at the edge the nerve begins to divide, and its spread would look like swelling */
const widest = (C) => { const M = C.meta.landmarks, a = M.druj || 0, b = M.retinaculum ? M.retinaculum[1] : M.hamate + 3; let w = null; for (const L of C.meta.levels) if (L.area && L.slice >= a && L.slice < b && (!w || L.area > w.area)) w = L; return w; };
const whereIs = (C, n) => { for (const k in PLACE) if (C.meta.landmarks[k] === n) return PLACE[k]; const mm = C.mm(n); return Math.abs(mm).toFixed(1) + ' mm ' + (mm < 0 ? 'proximal' : 'distal') + ' to the pisiform'; };
const firstSlice = (C, name) => { if (!C.areas) return -1; for (let k = 0; k < C.nz; k++) if (C.area(name, k) > 0) return k; return -1; };
const KEYS = [
  {t: 'Caliber', say: (C) => { const w = widest(C); return w ? 'Area in mm²: ' + val(C, 'area', 1) + (val(C, 'area', 1) ? '; largest ' : 'largest ') + fmt(w.area, 1) + ' (' + whereIs(C, w.slice) + '). Reported cut-off at the pisiform: 10.9 mm² (Vo et al., 2023).' : 'Not measured in this examination.'; }, views: ['T2FS', 'T1'], near: 'nerve', at: (C) => { const w = widest(C); return w ? w.slice : C.landmark('pisiform'); }, panel: 'nerve'},
  {t: 'Signal', say: (C) => val(C, 'T2', 2) ? 'Nerve to muscle on T2-FS: ' + val(C, 'T2', 2) + '.' : 'Compare the nerve with the muscle beside it.', views: ['T2FS', 'STIR'], near: 'tunnel', at: (C) => C.landmark('pisiform')},
  {t: 'Fascicles', say: () => 'Uniform in size and signal, evenly spread? At the limit of the resolution.', views: ['T2FS', 'PSIF'], near: 'nerve', at: (C) => C.landmark('pisiform')},
  {t: 'Thenar motor branch', say: (C) => { const n = tmbOf(C), k = n ? firstSlice(C, n) : -1; return k >= 0 ? 'Leaves the nerve ' + Math.abs(C.mm(k)).toFixed(0) + ' mm distal to the pisiform (origin seen, course inferred).' : C.areas && n === undefined ? 'Origin not identified in this examination.' : 'At the outlet of the tunnel.'; }, views: ['PSIF', 'T1'], near: 'nerve', at: (C) => { const n = tmbOf(C), k = n ? firstSlice(C, n) : -1; return k >= 0 ? k : C.landmark('retinaculum_end', 1); }, sel: tmbOf},
  {t: 'Surroundings', say: (C) => (C.meta.postop ? 'Retinaculum after release' : 'Retinaculum and its bowing') + ', thenar muscles, tendon sheaths.', views: ['T1', 'STIR'], near: 'hand', at: (C) => C.landmark('hamate'), sel: () => FR}];
A.readKey = function (i) {
  const C = S.cur, K = KEYS[i]; if (!C || !K) return; if (S.cmp) A.endCompare(); if (S.mode !== 'explore') A.setMode('explore');
  S.mpr = null; S.vplane = S.vplane.map(() => 'ax'); S.layout = A.compact() ? '1x2' : '2x1+3d'; S.enlarged = -1; K.views.forEach((k, j) => { S.vps[j] = C.has(k) ? k : 'T1'; S.sides[j] = 'A'; }); S.reading = i;
  if (!A.compact()) A.hang3d(); A.layoutGrid(); const n = K.sel ? K.sel(C) : null; A.select(n && C.byName[n] ? n : null, {keep: true}); A.setSlice(K.at(C)); A.zoomTo(K.near); if (K.panel && !A.compact()) A.showPanel(K.panel); else if (S.panel !== 'structure') A.showPanel('structure', true); A.emit('guide');
};
A.guide = function () {
  const C = S.cur; if (!C) return '';
  return '<h2>Read this wrist</h2><p class="small muted">The five features of the article. Each one sets the level, the sequences and the zoom.</p><ol class="five">' +
    KEYS.map((K, i) => '<li><button type="button" data-five="' + i + '" aria-pressed="' + (S.reading === i) + '"><b>' + (i + 1) + '</b><span><strong>' + esc(K.t) + '</strong><span>' + esc(K.say(C)) + '</span></span></button></li>').join('') + '</ol>' +
    '<p class="small muted">' + (A.compact() ? 'Tap a structure on an image to select it and to read about it here.' : 'Point at a structure to see its name; click it to read about it here and to see it in 3D. Hold the space bar to hide every label.') + '</p>';
};
/* the way from one feature to the next, above whatever the panel shows */
function guideNav() {
  const box = $('readnav'), i = S.reading, list = S.panel === 'structure' && !S.sel, on = S.cur && i >= 0 && S.mode === 'explore' && !S.cmp && !list; box.hidden = !on; if (!on) return;
  box.innerHTML = '<span><b>' + (i + 1) + ' ' + esc(KEYS[i].t) + '</b> ' + esc(KEYS[i].say(S.cur)) + '</span><div class="row">' + (KEYS[i + 1] ? '<button type="button" class="btn" id="rn-next">Next: ' + (i + 2) + ' ' + esc(KEYS[i + 1].t) + '</button>' : '') + '<button type="button" class="btn" id="rn-list">All five</button></div>';
  if ($('rn-next')) $('rn-next').onclick = () => A.readKey(i + 1);
  $('rn-list').onclick = () => { A.select(null); A.showPanel('structure'); };
}
for (const ev of ['guide', 'select', 'panel', 'mode', 'case', 'labels']) A.on(ev, guideNav);
A.wireGuide = (box) => box.querySelectorAll('[data-five]').forEach((b) => b.addEventListener('click', () => A.readKey(+b.dataset.five)));

/* ------------------------------------------------------------------ find a structure */
const inp = $('findin'), list = $('findlist'); let hits = [], at = 0;
const norm = (t) => t.toLowerCase().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
function found(q) {
  const C = S.cur, w = norm(q).split(' ').filter(Boolean).map((x) => ' ' + x); if (!C || !w.length) return []; const out = [], names = new Set(Object.keys(C.byName)); if (C.meshes) for (const s of C.meshes.structures) if (A.struct(s.name)) names.add(s.name);
  for (const n of names) { const g = A.groupOf(C, n); if (g === 'fat' || g === 'skin') continue; const sh = A.short(n).toLowerCase(), hay = ' ' + norm(A.label(n) + ' ' + A.medium(n) + ' ' + n + ' ' + ((S.content.aliases || {})[n] || '')) + ' ' + sh; if (!w.every((x) => hay.indexOf(x) >= 0)) continue; out.push([sh === norm(q) ? 0 : (' ' + sh).indexOf(w[0]) === 0 ? 1 : (' ' + norm(A.label(n))).indexOf(w[0]) === 0 ? 2 : 3, A.label(n).length, n]); }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 12).map((x) => x[2]);
}
function span(C, n) { if (!C.areas) return ''; let a = -1, b = -1; for (let k = 0; k < C.nz; k++) if (C.area(n, k) > 0) { if (a < 0) a = k; b = k; } return a < 0 ? 'only in 3D' : a === b ? 'slice ' + (a + 1) : 'slices ' + (a + 1) + '–' + (b + 1); }
function show() {
  hits = found(inp.value); at = 0; const C = S.cur;
  list.innerHTML = hits.map((n, i) => '<div role="option" id="hit' + i + '" aria-selected="' + (i === at) + '" data-i="' + i + '"><i class="swatch" style="background:' + A.colour(C, n) + '"></i><b>' + esc(A.short(n)) + '</b><span>' + esc(A.label(n)) + '</span><em>' + span(C, n) + '</em></div>').join('') || (inp.value.trim() ? '<p class="small muted">No structure of this examination has that name.</p>' : '');
  list.hidden = !inp.value.trim(); inp.setAttribute('aria-expanded', !list.hidden); mark();
}
function mark() { list.querySelectorAll('[role=option]').forEach((d, i) => d.setAttribute('aria-selected', i === at)); inp.setAttribute('aria-activedescendant', hits.length ? 'hit' + at : ''); }
function take(i) { const n = hits[i], C = S.cur; if (!n || !C) return; if (A.secret()) A.setMode('explore'); inp.value = ''; list.hidden = true; inp.setAttribute('aria-expanded', false); inp.blur(); A.more(false); A.goTo(n); }
/* select a structure and go where it is largest, unless it is on the present slice already */
A.goTo = function (n) {
  const C = S.cur; S.hidden3d.delete(n); S.hiddenGroups.delete(A.groupOf(C, n)); S.hidden2d.delete(A.tissueOf(C, n));
  if (C.areas && C.area(n, S.n) <= 0) { let b = -1, m = 0; for (let k = 0; k < C.nz; k++) { const a = C.area(n, k); if (a > m) { m = a; b = k; } } if (b >= 0) A.setSlice(b); }
  A.select(n); if (C.areas && C.areas[C.byName[n]] && (S.near === 'nerve' || !inPicture(n))) A.zoomTo('nerve', n); if (A.T3 && A.T3.built) A.T3.visibility(); tissues();
};
/* does the structure lie in every axial image of this examination on screen? */
function inPicture(n) {
  return A.visibleVps().every((i) => { const v = A.VP[i], C = v.cse(); if (S.sides[i] !== 'A' || S.vps[i] === '3d' || !C || C.isPlane || !v.w) return true; const I = C.sliceInfo(v.sl(C), S.vps[i] === 'map' ? null : S.vps[i]), s = I && I.byName[n]; if (!s) return true; const X = v.xf(C), x = X.ox + s.cx * X.s, y = X.oy + s.cy * X.s; return x > 20 && y > 20 && x < v.w - 20 && y < v.h - 20; });
}
if (inp) {
  inp.addEventListener('input', show); inp.addEventListener('focus', () => { if (inp.value) show(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (hits.length) at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); e.preventDefault(); } else if (e.key === 'Enter') { take(at); e.preventDefault(); } else if (e.key === 'Escape') { inp.value = ''; list.hidden = true; inp.blur(); } e.stopPropagation(); });
  list.addEventListener('pointerdown', (e) => { const d = e.target.closest('[data-i]'); if (d) { e.preventDefault(); take(+d.dataset.i); } });
  inp.addEventListener('blur', () => setTimeout(() => { list.hidden = true; inp.setAttribute('aria-expanded', false); }, 120));
}

/* ------------------------------------------------------------------ before and after */
const pair = $('b-pair');
function pairs() {
  const C = S.cur, sib = C ? A.siblings(C.id) : []; pair.hidden = !sib.length; pair.setAttribute('aria-pressed', !!S.cmp);
  if (sib.length) { const post = sib[0].postop || C.meta.postop; pair.innerHTML = post ? 'Before and after<span class="long"> release</span>' : 'Both examinations'; }
}
A.pair = function () { const C = S.cur; if (!C || S.mode === 'test') return; if (S.cmp) { A.endCompare(); return pairs(); } const sib = A.siblings(C.id); if (sib.length) A.compare(sib[0].id).then(pairs); };
pair.addEventListener('click', A.pair);

/* ------------------------------------------------------------------ switches for the tissues, which are also the key to the colours */
function tissues() {
  const box = $('tissues'); if (!box) return; const C = S.cur, on = (S.tags || S.labels !== 'off') && S.mode === 'explore' && S.colourBy === 'tissue'; box.hidden = !on; if (!on || !C) return;
  if (!box.childElementCount) { box.innerHTML = A.TISSUES.map(([id, t, g]) => '<button type="button" data-t="' + id + '" title="' + t + ': labels on the images on or off (Shift + click: this tissue alone, and all again)" style="--c:' + A.TISSUE[g[0]] + '">' + t + '</button>').join('');
    box.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { const t = b.dataset.t; if (e.shiftKey || e.altKey) { const rest = A.TISSUES.map((x) => x[0]).filter((x) => x !== t), alone = !S.hidden2d.has(t) && rest.every((x) => S.hidden2d.has(x)); S.hidden2d = new Set(alone ? [] : rest); } else if (S.hidden2d.has(t)) S.hidden2d.delete(t); else S.hidden2d.add(t); tissues(); A.redraw(); })); }
  box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', !S.hidden2d.has(b.dataset.t)));
}

/* ------------------------------------------------------------------ a link to the present view: #examination/slice/structure */
A.parseHash = function (h) { const p = decodeURIComponent((h || '').replace(/^#/, '')).split('/'), c = S.index && S.index.find((x) => x.id === p[0]); if (!c) return null; const n = parseInt(p[1], 10), s = p[2] ? Object.keys(S.content.structures).find((k) => S.content.structures[k].short.toLowerCase() === p[2].toLowerCase()) : null; return {id: c.id, slice: n >= 1 ? n - 1 : undefined, sel: s || null}; };
A.viewHash = () => '#' + S.cur.id + '/' + (S.n + 1) + (S.sel ? '/' + encodeURIComponent(A.short(S.sel)) : '');
$('b-link').addEventListener('click', async () => {
  const b = $('b-link'), t = b.textContent, url = location.href.split('#')[0] + A.viewHash(); let ok = true;
  try { await navigator.clipboard.writeText(url); } catch (e) { ok = false; }
  try { history.replaceState(null, '', A.viewHash()); } catch (e) { /* the address bar stays as it is */ }
  b.textContent = ok ? 'Link copied' : 'Link is in the address bar'; setTimeout(() => { b.textContent = t; }, 1800);
});

/* ------------------------------------------------------------------ hold the space bar: the images without labels */
A.peek = function (on) { if (S.peek === on) return; S.peek = on; document.body.classList.toggle('peek', on); A.redraw(); };
window.addEventListener('keyup', (e) => { if (e.key === ' ') A.peek(false); }); window.addEventListener('blur', () => A.peek(false));
/* levels: comma and full stop go to the previous and the next landmark */
A.level = function (d) { const C = S.cur; if (!C) return; const L = C.meta.landmarks, a = [L.druj, L.pisiform, L.hamate, L.retinaculum && L.retinaculum[1]].filter((n) => n !== null && n !== undefined).sort((x, y) => x - y), t = d > 0 ? a.find((n) => n > S.n) : a.filter((n) => n < S.n).pop(); if (t !== undefined) A.setSlice(t); };

A.tissueBar = tissues; A.pairButton = pairs;
const teaching = () => document.body.classList.toggle('teaching', S.mode !== 'explore');
A.on('mode', teaching); A.on('mode', () => A.redraw());
A.on('case', () => { S.reading = -1; pairs(); tissues(); }); A.on('toolbar', () => { pairs(); tissues(); }); A.on('mode', tissues); A.on('layout', pairs);
})();
