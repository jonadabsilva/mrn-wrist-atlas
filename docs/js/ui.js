/* Panels, toolbar, keyboard, reference pages and start-up. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$, esc = A.esc, fmt = A.fmt;
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
const sw = (c) => '<i class="swatch" style="background:' + c + '"></i>';

/* ------------------------------------------------------------------ slice bar */
function sliceText() {
  const C = S.cur; if (!C) return;
  const L = C.meta.landmarks, mm = C.mm(S.n), at = S.n === L.pisiform ? 'level of the pisiform' : S.n === L.hamate ? 'hook of the hamate' : S.n === L.druj ? 'distal radioulnar joint' : mm < 0 ? 'proximal to the pisiform' : 'distal to the pisiform';
  $('slider').value = S.n;
  $('slicelabel').textContent = 'Slice ' + (S.n + 1) + ' of ' + C.nz + ' · ' + A.signed(mm) + ' mm · ' + at;
}
/* landmarks under the slider: full names where there is room, else short names or single letters (key in Help),
   on one or two rows, so that no two names touch */
function marks() {
  const C = S.cur, box = $('marks'); box.innerHTML = ''; if (!C) return;
  $('slider').max = C.nz - 1;
  const L = C.meta.landmarks, list = [[['DRUJ', 'DRUJ', 'D'], L.druj, 'Distal radioulnar joint'], [['Pisiform', 'Pis', 'P'], L.pisiform, 'Level of the pisiform: inlet of the carpal tunnel'],
    [['Hamate', 'Ham', 'H'], L.hamate, 'Hook of the hamate: outlet of the carpal tunnel']];
  if (L.retinaculum && L.retinaculum[1] - L.hamate >= 5) list.push([['Edge', 'Edge', 'E'], L.retinaculum[1], 'Distal edge of the flexor retinaculum']);
  const W = box.clientWidth, made = [];
  for (const [t, n, title] of list) {
    if (n === null || n === undefined) continue;
    const b = A.el('button', {title: title, text: t[0], 'aria-label': title}); b.style.left = (n / (C.nz - 1) * 100) + '%'; b.addEventListener('click', () => A.setSlice(n)); box.append(b); made.push([b, t, n / (C.nz - 1) * W]);
  }
  let used = 1; const rh = made.length ? made[0][0].offsetHeight : 13;
  for (const [form, nrows] of [[0, 1], [1, 1], [1, 2], [2, 1], [2, 2]]) {
    const rows = [[], []]; let ok = true; used = 1;
    for (const [b, t, x] of made) {
      b.textContent = t[form]; const w = b.offsetWidth, a = x - w / 2 - 2, z = x + w / 2 + 2;
      const r = [0, 1].slice(0, nrows).find((k) => !rows[k].some((q) => a < q[1] && z > q[0]));
      if (r === undefined) { ok = false; break; }
      rows[r].push([a, z]); b.style.top = r ? rh + 'px' : '0'; if (r) used = 2;
    }
    if (ok) break;
  }
  $('sliderwrap').style.paddingBottom = $('marks').style.height = (used * rh) + 'px';
}

/* ------------------------------------------------------------------ panel: the selected structure */
function structurePanel() {
  const box = $('p-structure'), C = S.cur; if (!C) return;
  if (A.secret()) { box.innerHTML = '<p class="muted">Hidden while a question is open.</p>'; return; }
  const name = S.sel;
  if (!name) { box.innerHTML = '<p class="muted">Point at a structure to see its name. Click it to select it: it is highlighted in every viewport and in 3D, and described here.</p>' + sequenceNotes(); wireSeq(box); return; }
  const st = A.struct(name), g = A.groupOf(C, name), tis = st && S.content.tissues[st.tissue], cols = S.content.signal_columns;
  let h = '<h2>' + sw(A.colour(C, name)) + esc(A.label(name)) + '</h2><div class="muted small">' + esc(A.groupName(g)) + (st && st.short ? ' · short name ' + esc(st.short) : '') + '</div>';
  h += '<p>' + esc(st ? st.what : 'No description yet.') + '</p>';
  if (st && st.limit) h += '<p class="small" style="color:var(--warn)">' + esc(S.content.limit_note) + '</p>';
  if (A.released(C, name) && S.content.release_note) h += '<p class="small">' + esc(S.content.release_note) + '</p>';
  if (tis && Object.keys(tis.signal).length) {
    let atlas = false;
    h += '<h3>How it looks (' + esc(tis.name.toLowerCase()) + ')</h3><dl class="sig">' + cols.filter((c) => tis.signal[c[0]]).map((c) => { const s = tis.signal[c[0]]; if (s.src === 'atlas') atlas = true; return '<dt>' + esc(c[1]) + '</dt><dd>' + esc(s.t) + (s.src === 'atlas' ? ' †' : '') + '</dd>'; }).join('') + '</dl>';
    if (atlas) h += '<p class="small muted">' + esc(S.content.atlas_note) + '</p>';
  }
  const a = C.area(name, S.n), k = C.areas ? C.nearestSlice(name, S.n, 0) : -1, in3d = C.meshes ? C.meshes.structures.some((s) => s.name === name) || name === 'median nerve (outlines)' : true;
  h += '<h3>In this examination</h3><p class="small">' + (a > 0 ? 'On this slice: ' + fmt(a, 1) + ' mm².' + (name === 'median nerve (outlines)' && !C.levelBySlice[S.n] ? ' This outline is for anatomy only; the level is not measured.' : '') : k >= 0 ? 'Not on this slice.' : C.areas ? 'Not labelled on the slices of this examination.' : '') + '</p><div class="row">';
  if (a <= 0 && k >= 0) h += '<button class="btn" id="s-go">Go to the nearest slice with it</button>';
  if (in3d) h += '<button class="btn" id="s-3d" aria-pressed="' + (!S.hidden3d.has(name)) + '">Shown in 3D</button>';
  h += '<button class="btn" id="s-clear">Clear selection</button></div>';
  box.innerHTML = h;
  if ($('s-go')) $('s-go').onclick = () => A.setSlice(k);
  if ($('s-3d')) $('s-3d').onclick = () => { S.hidden3d.has(name) ? S.hidden3d.delete(name) : S.hidden3d.add(name); A.T3.visibility(); structurePanel(); listPanel(); };
  $('s-clear').onclick = () => A.select(null);
}
/* without a selection: what the sequences of the open viewports show */
function sequenceNotes() {
  const keys = [...new Set(A.visibleVps().map((i) => S.vps[i]).filter(A.isSeq))]; if (!keys.length) return '';
  return '<h3>The sequences on screen</h3>' + keys.map((k) => { const s = A.seq(k); return '<p class="small"><b>' + esc(s.name) + '</b>' + (s.long ? ' · ' + esc(s.long) : '') + '<br>' + esc(s.shows || '') + ' <span class="muted">' + esc(s.why || '') + '</span></p>'; }).join('');
}
function wireSeq() { /* nothing to wire: plain text */ }

/* ------------------------------------------------------------------ panel: all structures by group */
let filter = '', onlyHere = false;
function listPanel() {
  const box = $('p-list'), C = S.cur; if (!C) return;
  if (A.secret()) { box.innerHTML = '<p class="muted">Hidden while a question is open.</p>'; return; }
  if (!box.querySelector('#search')) {
    box.innerHTML = '<input id="search" type="search" placeholder="Search a structure or a short name" aria-label="Search a structure"><div class="row"><label class="tog"><input type="checkbox" id="here"> Only those on this slice</label><span class="grow"></span><button class="btn" id="all3d" title="Show every structure in 3D again">Show all in 3D</button></div><div id="groups"></div><p class="small muted">Click a name to select the structure and go to it. “3D” shows or hides it in the 3D reconstruction; the slices always show every label. Short names are those written on the anatomy map. ' + esc(S.content.family_note || '') + '</p>';
    $('search').addEventListener('input', (e) => { filter = e.target.value.trim().toLowerCase(); listPanel(); });
    $('here').addEventListener('change', (e) => { onlyHere = e.target.checked; listPanel(); });
    $('all3d').addEventListener('click', () => { S.hidden3d.clear(); S.hiddenGroups.clear(); A.T3.visibility(); listPanel(); });
  }
  const by = {}; for (const n of Object.keys(C.byName)) (by[A.groupOf(C, n)] || (by[A.groupOf(C, n)] = [])).push(n);
  /* structures that exist only in the 3D reconstruction (inferred, not outlined on the slices) are listed with their group */
  if (C.meshes) for (const s of C.meshes.structures) if (!C.byName[s.name] && A.struct(s.name) && !(by[A.groupOf(C, s.name)] || []).includes(s.name)) (by[A.groupOf(C, s.name)] || (by[A.groupOf(C, s.name)] = [])).push(s.name);
  /* structures that this wrist does not have, or that were not outlined: one line in their group, so that nobody looks for them */
  const gone = {}; for (const n in (S.content.absent || {})) { const a = S.content.absent[n]; if (!C.byName[n] && !filter && !onlyHere) (gone[a.group] || (gone[a.group] = [])).push('<div class="gone" title="' + esc((a.exams && a.exams[C.id]) || a.note) + '"><span class="sh">' + esc(A.short(n)) + '</span><span class="nm">' + esc(A.label(n)) + ': ' + esc((a.exams && a.exams[C.id]) || a.note) + '</span></div>'); }
  const order = Object.keys(S.content.groups).filter((g) => by[g]).concat(Object.keys(by).filter((g) => !S.content.groups[g]));
  /* 3D: presets, then families of groups (each switches its groups together), then the groups and their structures */
  let h = '<div class="presets"><div class="grp-h"><span>3D views</span></div>' + PRESETS.map((p) => '<button class="btn mini" data-p="' + p.id + '" aria-pressed="' + (S.preset === p.id) + '" title="' + esc(p.tip) + '">' + esc(p.name) + '</button>').join('') + '</div>';
  h += '<div class="fams">' + FAMILIES.filter((f) => f.groups.some((g) => by[g])).map((f) => { const on = f.groups.some((g) => by[g] && !S.hiddenGroups.has(g)); return '<button class="btn mini" data-f="' + f.id + '" aria-pressed="' + on + '" title="Show or hide all ' + esc(f.name.toLowerCase()) + ' in 3D">' + esc(f.name) + '</button>'; }).join('') + '</div>';
  for (const g of order) {
    const names = by[g].filter((n) => (!filter || A.label(n).toLowerCase().indexOf(filter) >= 0 || A.short(n).toLowerCase().indexOf(filter) >= 0 || n.toLowerCase().indexOf(filter) >= 0) && (!onlyHere || C.area(n, S.n) > 0));
    if (!names.length) continue;
    names.sort((a, b) => (C.byName[a] || 1e9) - (C.byName[b] || 1e9));
    h += '<div class="grp"><div class="grp-h"><span>' + esc(A.groupName(g)) + ' (' + names.length + ')</span><button class="eye" data-g="' + esc(g) + '" aria-pressed="' + (!S.hiddenGroups.has(g)) + '" title="Show or hide this group in 3D">3D</button></div>' +
      names.map((n) => '<div class="item' + (n === S.sel ? ' sel' : '') + (C.areas && C.area(n, S.n) <= 0 ? ' away' : '') + '" data-n="' + esc(n) + '">' + sw(A.colour(C, n)) + '<span class="sh">' + esc(A.short(n)) + '</span><span class="nm">' + esc(A.label(n)) + '</span><button class="eye" data-e="' + esc(n) + '" aria-pressed="' + (!S.hidden3d.has(n) && !S.hiddenGroups.has(g)) + '" title="Show or hide in 3D">3D</button></div>').join('') + (gone[g] || []).join('') + '</div>';
  }
  $('groups').innerHTML = h || '<p class="muted">No structure matches.</p>';
  $('groups').querySelectorAll('.item').forEach((r) => r.addEventListener('click', (e) => {
    if (e.target.dataset.e) { const n = e.target.dataset.e; S.hidden3d.has(n) ? S.hidden3d.delete(n) : S.hidden3d.add(n); S.hiddenGroups.delete(A.groupOf(C, n)); A.T3.visibility(); listPanel(); return; }
    A.select(r.dataset.n, {jump: true});
  }));
  $('groups').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => A.preset(b.dataset.p)));
  $('groups').querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    const f = FAMILIES.find((x) => x.id === b.dataset.f), on = f.groups.some((g) => by[g] && !S.hiddenGroups.has(g));
    for (const g of f.groups) { if (on) S.hiddenGroups.add(g); else { S.hiddenGroups.delete(g); (by[g] || []).forEach((n) => S.hidden3d.delete(n)); } }
    S.preset = ''; A.T3.visibility(); listPanel();
  }));
  $('groups').querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { S.preset = ''; const g = b.dataset.g; if (S.hiddenGroups.has(g)) { S.hiddenGroups.delete(g); by[g].forEach((n) => S.hidden3d.delete(n)); } else S.hiddenGroups.add(g); A.T3.visibility(); listPanel(); }));
}
/* 3D: families of groups and presets (groups shown; nerves as tractography where streamlines exist) */
const FAMILIES = [
  {id: 'bones', name: 'Bones', groups: ['bone']},
  {id: 'tendons', name: 'Tendons', groups: ['flexor tendon', 'extensor tendon']},
  {id: 'muscles', name: 'Muscles', groups: ['muscle']},
  {id: 'nerves', name: 'Nerves', groups: ['nerve']},
  {id: 'vessels', name: 'Vessels', groups: ['artery', 'vein']},
  {id: 'ligaments', name: 'Ligaments, retinacula, sheaths', groups: ['ligament', 'retinaculum or fascia', 'joint and sheath']},
  {id: 'skin', name: 'Skin', groups: ['skin', 'fat', 'other']}];
const ALLG = FAMILIES.flatMap((f) => f.groups);
const PRESETS = [
  {id: 'all', name: 'Everything', tip: 'All structures', show: ALLG.filter((g) => g !== 'skin' && g !== 'fat'), tract: false},
  {id: 'bonetract', name: 'Bones and nerve tractography', tip: 'The skeleton, and the nerves as streamlines (tractography)', show: ['bone', 'nerve'], tract: true},
  {id: 'tunnel', name: 'Carpal tunnel', tip: 'Bones, flexor tendons, median and ulnar nerves, retinacula, thenar and hypothenar muscles', show: ['bone', 'flexor tendon', 'nerve', 'retinaculum or fascia', 'muscle'], tract: false},
  {id: 'tendons', name: 'Tendons', tip: 'Bones, flexor and extensor tendons, retinacula', show: ['bone', 'flexor tendon', 'extensor tendon', 'retinaculum or fascia'], tract: false},
  {id: 'nv', name: 'Nerves and vessels', tip: 'Bones, nerves, arteries and veins', show: ['bone', 'nerve', 'artery', 'vein'], tract: false},
  {id: 'joints', name: 'Bones and ligaments', tip: 'Bones, ligaments, capsules and sheaths', show: ['bone', 'ligament', 'joint and sheath'], tract: false}];
A.preset = function (id) {
  const p = PRESETS.find((x) => x.id === id); if (!p) return;
  S.preset = id; S.hidden3d.clear(); S.hiddenGroups = new Set(ALLG.filter((g) => p.show.indexOf(g) < 0)); S.tractOnly = p.tract;
  if (p.tract) S.nerve3d = 'fib';
  A.T3.visibility(); A.T3.legend(); if (S.panel === 'list') listPanel();
};
function listMarks() {
  const C = S.cur, box = $('groups'); if (!C || !box || !C.areas) return;
  if (onlyHere) { listPanel(); return; }
  box.querySelectorAll('.item').forEach((r) => { r.classList.toggle('away', C.area(r.dataset.n, S.n) <= 0); r.classList.toggle('sel', r.dataset.n === S.sel); });
}

/* ------------------------------------------------------------------ panel: the nerve along its course */
const ROWS = [['area', 'Cross-sectional area, mm²', 1, null], ['flattening', 'Flattening ratio (long axis / short axis)', 2, null], ['FA', 'FA', 2, 0.58], ['MD', 'MD, ×10⁻³ mm²/s', 2, 1.138]];
let chartX = null;
function nervePanel() {
  const box = $('p-nerve'), C = S.cur; if (!C) return;
  if (!$('chart')) {
    box.innerHTML = '<h2>The median nerve along its course</h2><div class="muted small" id="chartsub"></div><canvas id="chart"></canvas><div id="levelvals"></div>' +
      '<p class="small muted">Click the chart to go to a level. Distance from the level of the pisiform, positive toward the fingers. Blue band: extent of the flexor retinaculum. Dashed red line: pooled value of asymptomatic adults (Rojoa et al., 2021). A gap means that the outline of the nerve was not confirmed at that level. All values are measured inside the outline; every wrist of the atlas has carpal tunnel syndrome.</p>';
    $('chart').addEventListener('click', (e) => { if (!chartX || !S.cur) return; const r = $('chart').getBoundingClientRect(), mm = chartX.inv(e.clientX - r.left), L = S.cur.meta.levels; if (!L.length) return; let b = L[0]; for (const l of L) if (Math.abs(l.mm - mm) < Math.abs(b.mm - mm)) b = l; A.setSlice(b.slice); });
  }
  $('chartsub').textContent = C.meta.label + (S.cmp ? ' (yellow), compared with examination ' + S.cmp.meta.examination + ' (blue)' : '');
  drawChart(); levelValues();
}
function levelValues() {
  const C = S.cur, box = $('levelvals'); if (!C || !box) return; const L = C.levelBySlice[S.n];
  if (!L) { box.innerHTML = '<h3>At this level (' + A.signed(C.mm(S.n)) + ' mm)</h3><p class="small muted">' + (C.areas && C.area('median nerve (outlines)', S.n) > 0 ? (C.meta.unconfirmed.indexOf(S.n) >= 0 ? 'The outline shown at this level was drawn from the images in a later pass. The internal check did not confirm it, so nothing is measured here.' : 'This level lies outside the measured stretch of the nerve. The outline shown was drawn from the images for anatomy only, and nothing is measured here.') : C.meta.unconfirmed.indexOf(S.n) >= 0 ? 'The outline of the nerve was not confirmed at this level, so nothing is measured here.' : 'No outline of the nerve at this level.') + '</p>'; return; }
  box.innerHTML = '<h3>At this level (' + A.signed(L.mm) + ' mm)</h3><div class="kv"><span>Cross-sectional area</span><span>' + fmt(L.area, 1) + ' mm²</span><span>Long × short axis</span><span>' + fmt(L.long, 1) + ' × ' + fmt(L.short, 1) + ' mm</span><span>Flattening ratio</span><span>' + fmt(L.flattening) + '</span><span>FA</span><span>' + fmt(L.FA) + '</span><span>MD</span><span>' + fmt(L.MD) + ' × 10⁻³ mm²/s</span><span>Nerve to muscle, T2-FS-TSE</span><span>' + fmt(L.T2) + '</span><span>Nerve to muscle, STIR</span><span>' + fmt(L.STIR) + '</span></div>';
}
function drawChart() {
  const c = $('chart'), C = S.cur; if (!c || !C || $('p-nerve').hidden) return;
  const W = c.clientWidth, H = c.clientHeight, d = dpr(); if (!W || !H) return;
  c.width = Math.round(W * d); c.height = Math.round(H * d); const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  const sets = [[C, C.meta.levels, '#ffd21f']]; if (S.cmp) sets.push([S.cmp, S.cmp.meta.levels, '#8fc3ff']);
  const all = sets.reduce((a, s) => a.concat(s[1]), []), dz = C.meta.grid.dz, F = 'Arial, Helvetica, sans-serif';
  let a = Math.min(-14, ...all.map((l) => l.mm)) - dz, b = Math.max(21, ...all.map((l) => l.mm)) + dz;
  const pl = 38, pr = 8, X = (mm) => pl + (mm - a) / (b - a) * (W - pl - pr), rh = (H - 20) / ROWS.length;
  chartX = {inv: (px) => a + (px - pl) / (W - pl - pr) * (b - a)};
  const Lm = C.meta.landmarks;
  ROWS.forEach((row, r) => {
    const key = row[0], y0 = r * rh, top = y0 + 19, bot = y0 + rh - 5;
    const v = all.map((l) => l[key]).filter((x) => x !== null && x !== undefined); if (row[3] !== null) v.push(row[3]);
    g.fillStyle = '#dfe3e8'; g.font = 'bold 11.5px ' + F; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(row[1], pl, y0 + 12);
    if (Lm.retinaculum) { g.fillStyle = 'rgba(79,143,232,0.17)'; g.fillRect(X(C.mm(Lm.retinaculum[0]) - dz / 2), top, X(C.mm(Lm.retinaculum[1]) + dz / 2) - X(C.mm(Lm.retinaculum[0]) - dz / 2), bot - top); }
    if (v.length < 2) { g.fillStyle = '#939ca7'; g.font = '11px ' + F; g.fillText('no values in this examination', pl + 4, (top + bot) / 2 + 4); return; }
    let lo = Math.min(...v), hi = Math.max(...v); const pad = (hi - lo) * 0.12 || 0.1; lo -= pad; hi += pad;
    const Y = (y) => bot - (y - lo) / (hi - lo) * (bot - top);
    g.strokeStyle = '#2b3138'; g.lineWidth = 1; g.fillStyle = '#939ca7'; g.font = '10.5px ' + F; g.textAlign = 'right';
    for (const y of [lo + pad, hi - pad]) { g.beginPath(); g.moveTo(pl, Y(y)); g.lineTo(W - pr, Y(y)); g.stroke(); g.fillText(y.toFixed(row[2]), pl - 4, Y(y) + 3.5); }
    g.strokeStyle = '#59636e'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(0), top); g.lineTo(X(0), bot); g.stroke();
    g.setLineDash([1, 3]); g.beginPath(); g.moveTo(X(C.mm(Lm.hamate)), top); g.lineTo(X(C.mm(Lm.hamate)), bot); g.stroke(); g.setLineDash([]);
    if (row[3] !== null) { g.strokeStyle = '#e07a6a'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(pl, Y(row[3])); g.lineTo(W - pr, Y(row[3])); g.stroke(); g.setLineDash([]); }
    sets.forEach(([cs, L, col], si) => {
      g.strokeStyle = col; g.lineWidth = 1.5; if (si) g.setLineDash([4, 3]); g.beginPath(); let prev = null;
      for (const l of L) { if (l[key] === null || l[key] === undefined) { prev = null; continue; } const x = X(l.mm), y = Y(l[key]); if (prev !== null && l.mm - prev <= dz * 1.5) g.lineTo(x, y); else g.moveTo(x, y); prev = l.mm; }
      g.stroke(); g.setLineDash([]);
      for (const l of L) { if (l[key] === null || l[key] === undefined) continue; g.beginPath(); g.arc(X(l.mm), Y(l[key]), 2.7, 0, 6.2832); if (si) { g.strokeStyle = col; g.lineWidth = 1.2; g.stroke(); } else { g.fillStyle = col; g.fill(); } }
    });
    const xm = X(C.mm(S.n)), cur = C.levelBySlice[S.n];
    g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(xm, top - 3); g.lineTo(xm, bot + 2); g.stroke();
    if (cur && cur[key] !== null && cur[key] !== undefined) { g.fillStyle = '#ffffff'; g.font = 'bold 11.5px ' + F; g.textAlign = 'right'; g.fillText((+cur[key]).toFixed(row[2]), W - pr, y0 + 12); }
  });
  g.fillStyle = '#939ca7'; g.font = '10.5px ' + F; g.textAlign = 'center';
  for (let mm = Math.ceil(a / 10) * 10; mm <= b; mm += 10) { g.fillStyle = mm === 0 ? '#dfe3e8' : '#939ca7'; g.fillText(mm === 0 ? '0' : A.signed(mm, 0), X(mm), H - 5); }
  g.textAlign = 'left'; g.fillStyle = '#939ca7'; g.fillText('mm', 4, H - 5);
}

/* ------------------------------------------------------------------ panel: cases */
function casesPanel() {
  const box = $('p-cases'), C = S.cur; if (!S.index) return;
  const pats = [...new Set(S.index.map((c) => c.patient))], sib = C ? A.siblings(C.id) : [];
  let h = '<h2>Cases</h2><p class="small muted">' + S.index.length + ' examinations of ' + new Set(S.index.map((c) => c.patient + c.side)).size + ' wrists of ' + pats.length + ' patients with carpal tunnel syndrome. There is no healthy wrist in the atlas.</p>';
  if (S.cmp) h += '<div class="row"><span class="small" style="color:var(--warn)">Comparing with ' + esc(S.cmp.meta.label) + '</span><button class="btn" id="c-end">End the comparison</button></div>';
  else if (sib.length) h += '<div class="row"><span class="small muted">Same wrist, side by side:</span>' + sib.map((s) => '<button class="btn" data-cmp="' + s.id + '">Compare with examination ' + s.examination + '</button>').join('') + '</div>';
  for (const p of pats) {
    h += '<div class="case-p">Patient ' + p + '</div>';
    for (const c of S.index.filter((x) => x.patient === p)) h += '<div class="case-r' + (C && c.id === C.id ? ' cur' : '') + '" data-id="' + c.id + '" tabindex="0" role="button"><span class="nm">' + (c.side === 'R' ? 'Right' : 'Left') + ' wrist, examination ' + c.examination + (c.months ? ' <span class="muted">(' + c.months + ' months later)</span>' : '')  + (c.postop ? ' <span class="muted">· after carpal tunnel release</span>' : '') +
      (c.article ? '<span class="art">' + esc(S.content.article.note.replace('{figures}', c.article.figures)) + '</span>' : '') + '</span>' + (c.sequences.indexOf('FA') < 0 ? '<span class="small muted">no DTI maps</span>' : '') + '</div>';
  }
  h += '<p class="small muted">Examinations are numbered for each patient; the months are counted from her or his first examination. A later examination of the same wrist was made after carpal tunnel release; the atlas gives no other clinical information about the patients.</p>';
  box.innerHTML = h;
  box.querySelectorAll('.case-r').forEach((r) => { const go = () => A.openCase(r.dataset.id); r.addEventListener('click', go); r.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); });
  box.querySelectorAll('[data-cmp]').forEach((b) => b.addEventListener('click', () => A.compare(b.dataset.cmp)));
  if ($('c-end')) $('c-end').onclick = A.endCompare;
}
/* two examinations of the same wrist side by side, at the same distance from the pisiform */
A.compare = async function (id) {
  if (S.mode !== 'explore') A.setMode('explore');
  await A.openCase(id, {compare: true});
  S.layout = '2x2'; S.enlarged = -1; S.vps = ['T2FS', 'T2FS', 'T1', 'T1', 'PD', 'PD', 'STIR', 'STIR']; S.sides = ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B'];
  A.layoutGrid(); casesPanel(); nervePanel();
};
A.endCompare = function () {
  S.cmp = null; S.sides = ['A', 'A', 'A', 'A', 'A', 'A', 'A', 'A']; S.vps = A.HANG.slice();
  A.layoutGrid(); casesPanel(); nervePanel();
};

/* ------------------------------------------------------------------ tabs, modal, reference, help */
/* show a tab of the panel; on a small screen the panel is a drawer that opens only when asked (keepClosed) */
A.showPanel = function (name, keepClosed) {
  S.panel = name; if (!(keepClosed && A.compact())) side(true);
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === name));
  for (const p of ['structure', 'list', 'nerve', 'cases']) $('p-' + p).hidden = p !== name;
  ({structure: structurePanel, list: listPanel, nerve: nervePanel, cases: casesPanel})[name]();
  A.redraw();
};
function openModal(title, html) { $('modaltitle').textContent = title; $('modalbody').innerHTML = html; $('modal').hidden = false; $('modalclose').focus(); }
function closeModal() { $('modal').hidden = true; $('modalbody').innerHTML = ''; }
function block(b) {
  if (b.h) return '<h3>' + esc(b.h) + '</h3>';
  if (b.p) return '<p>' + esc(counts(b.p)) + '</p>';
  if (b.list) return '<ul class="plain">' + b.list.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>';
  if (b.defs) return '<dl class="abbr">' + b.defs.map((x) => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('') + '</dl>';
  if (b.table) return '<table class="t"><tr>' + b.table.head.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr>' + b.table.rows.map((r) => '<tr>' + r.map((x) => '<td>' + esc(x) + '</td>').join('') + '</tr>').join('') + '</table>';
  if (b.signal_table) { const cols = S.content.signal_columns, T = S.content.tissues;
    return '<table class="t sig"><tr><th>Tissue</th>' + cols.map((c) => '<th>' + esc(c[1]) + '</th>').join('') + '</tr>' + Object.keys(T).filter((k) => Object.keys(T[k].signal).length).map((k) => '<tr><td>' + esc(T[k].name) + '</td>' + cols.map((c) => { const s = T[k].signal[c[0]]; return '<td>' + (s ? esc(s.t) + (s.src === 'atlas' ? ' †' : '') : '<span class="muted">–</span>') + '</td>'; }).join('') + '</tr>').join('') + '</table><p class="small muted">' + esc(S.content.atlas_note) + '</p>'; }
  return '';
}
function counts(t) { return t.replace('{n_exams}', S.index.length).replace('{n_wrists}', new Set(S.index.map((c) => c.patient + c.side)).size).replace('{n_patients}', new Set(S.index.map((c) => c.patient)).size); }
function reference(id) {
  const pages = S.content.reference, cur = pages.find((p) => p.id === id) || pages[0];
  openModal('Reference', '<nav>' + pages.map((p) => '<button data-p="' + p.id + '" aria-current="' + (p === cur) + '">' + esc(p.title) + '</button>').join('') + '</nav><article><h2>' + esc(cur.title) + '</h2>' + cur.blocks.map(block).join('') + '</article>');
  $('modalbody').querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => reference(b.dataset.p)));
}
A.reference = reference;
function help() {
  const H = S.content.help;
  openModal(H.title, '<article><p>' + esc(H.intro) + '</p>' + H.sections.map((s) => '<h3>' + esc(s.title) + '</h3><table class="t keys">' + s.rows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join('') + '</table>').join('') + '</article>');
}
function welcome() {
  if (A.opening && A.opening({tour: () => A.setMode('tour'), made: () => reference('methods')})) return;
  const Wc = S.content.welcome;
  openModal(Wc.title, '<article class="welcome">' + Wc.text.map((t) => '<p>' + esc(t) + '</p>').join('') + '<div class="row"><button class="btn" id="w-start" aria-pressed="true">Start</button><button class="btn" id="w-tour">Take a tour first</button><button class="btn" id="w-limits">How it was made, and its limits</button></div></article>');
  $('w-start').onclick = closeModal; $('w-tour').onclick = () => { closeModal(); A.setMode('tour'); }; $('w-limits').onclick = () => reference('methods');
}

/* ------------------------------------------------------------------ toolbar */
function toolbar() {
  document.querySelectorAll('[data-layout]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.layout === S.layout && S.enlarged < 0));
  document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === S.tool));
  document.querySelectorAll('[data-labels]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.labels === S.labels));
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
  $('opacity').value = S.opacity; $('opacity').disabled = S.labels !== 'fill';
  $('names').checked = S.names; $('nerveoutline').checked = S.nerveOutline;
  $('b-sync').setAttribute('aria-pressed', S.sync); $('b-labels').setAttribute('aria-pressed', S.labels !== 'off');
  $('layoutsel').value = S.layout; $('b-cine').setAttribute('aria-pressed', !!S.cine);
  const mp = !!(S.cur && S.cur.hasPlanes()); $('b-mpr').disabled = !mp; $('reftog').hidden = !mp;
  $('b-mpr').setAttribute('aria-pressed', mp && A.visibleVps().some((i) => A.planeOf(i) !== 'ax'));
  document.body.classList.toggle('tool-window', S.tool === 'window');
  $('b-more').classList.toggle('on', S.tool === 'measure');
  seriesBar(); wlBar();
}
A.setLabels = function (m) { if (S.mode === 'demand' || S.mode === 'test') { if (m === 'off') return; A.setMode('explore'); } S.labels = m; if (m !== 'off') S.lastLabels = m; toolbar(); A.redraw(); };
A.setTool = function (t) { S.tool = t; if (t !== 'measure') S.ruler = null; toolbar(); A.emit('cursor'); };

/* ------------------------------------------------------------------ series bar: one button per sequence, the map and 3D */
function seriesBar() {
  const box = $('series'), C = S.cur; if (!C) return;
  const kinds = C.meta.sequences.map((s) => s.key).concat(['map', '3d']), sig = kinds.join(',');
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig; box.innerHTML = '';
    for (const k of kinds) {
      const b = A.el('button', {class: 'ser', 'data-kind': k, draggable: 'true', 'aria-pressed': 'false', title: (A.isSeq(k) ? (A.seq(k).long || A.seq(k).name) : A.kindLabel(k)) + ': load into the active viewport (or drag it onto a viewport)'},
        '<span class="full">' + esc(A.kindLabel(k)) + '</span><span class="short">' + esc(A.kindLabel(k, true)) + '</span>');
      b.addEventListener('click', () => { A.setKind(S.active, k); });
      b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-atlas-series', k); e.dataTransfer.effectAllowed = 'copy'; });
      box.append(b);
    }
  }
  const vis = A.visibleVps(), act = S.vps[S.active];
  box.querySelectorAll('.ser').forEach((b) => { const k = b.dataset.kind; b.setAttribute('aria-pressed', k === act); b.classList.toggle('shown', vis.some((i) => S.vps[i] === k && S.sides[i] === 'A')); });
}

/* ------------------------------------------------------------------ window and level of the active viewport's sequence */
const bOf = (wl) => Math.round((127.5 - wl.c) / 1.275), cOf = (wl) => Math.round(-50 * Math.log2(wl.w / 255));
function wlKey() { const k = S.vps[S.active], C = A.caseOf(S.sides[S.active]); return A.isSeq(k) && C && C.has(k) ? k : null; }
function wlBar() {
  const k = wlKey(), on = !!k, wl = on ? A.wl(k) : null;
  for (const id of ['bright', 'contrast', 'b-invert']) $(id).disabled = !on;
  $('wlbar').querySelectorAll('[data-wl]').forEach((b) => { b.disabled = !on; });
  $('wlname').textContent = on ? 'W/L of ' + A.seq(k).name : 'W/L: no image here';
  if (!on) return;
  if (document.activeElement !== $('bright')) $('bright').value = bOf(wl);
  if (document.activeElement !== $('contrast')) $('contrast').value = cOf(wl);
  $('b-invert').setAttribute('aria-pressed', !!wl.inv);
}
A.setWL = function (patch) { const k = wlKey(); if (!k) return; Object.assign(A.wl(k), patch); A.emit('wl'); A.redraw(); };
function wire() {
  document.querySelectorAll('[data-layout]').forEach((b) => b.addEventListener('click', () => A.setLayout(b.dataset.layout)));
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => A.setTool(b.dataset.tool)));
  $('b-sync').addEventListener('click', () => A.setSync(!S.sync));
  $('b-mpr').addEventListener('click', () => A.mprLayout());
  $('reflines').addEventListener('change', (e) => { S.reflines = e.target.checked; A.emit('cursor'); });
  $('layoutsel').addEventListener('change', (e) => A.setLayout(e.target.value));
  $('b-labels').addEventListener('click', () => A.setLabels(S.labels === 'off' ? S.lastLabels || 'fill' : 'off'));
  $('bright').addEventListener('input', (e) => A.setWL({c: 127.5 - e.target.value * 1.275}));
  $('contrast').addEventListener('input', (e) => A.setWL({w: 255 * Math.pow(2, -e.target.value / 50)}));
  $('wlbar').querySelectorAll('[data-wl]').forEach((b) => b.addEventListener('click', () => A.setWL(Object.assign({}, A.WL_PRESETS[b.dataset.wl], b.dataset.wl === 'default' ? {inv: false} : {}))));
  $('b-invert').addEventListener('click', () => { const k = wlKey(); if (k) A.setWL({inv: !A.wl(k).inv}); });
  $('b-cine').addEventListener('click', () => A.cine(!S.cine));
  $('b-more').addEventListener('click', (e) => { e.stopPropagation(); moreMenu($('more').hidden); });
  $('more').addEventListener('click', (e) => { if (e.target.closest('button')) moreMenu(false); });
  document.addEventListener('pointerdown', (e) => { if (!$('more').hidden && !e.target.closest('#more') && !e.target.closest('#b-more')) moreMenu(false); });
  $('b-drawer').addEventListener('click', () => side(document.body.classList.contains('noside')));
  $('b-sideclose').addEventListener('click', () => side(false));
  document.querySelectorAll('[data-labels]').forEach((b) => b.addEventListener('click', () => A.setLabels(b.dataset.labels)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { if (S.cmp && b.dataset.mode !== 'explore') A.endCompare(); A.setMode(b.dataset.mode); }));
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.addEventListener('click', () => A.showPanel(t.dataset.tab)));
  $('opacity').addEventListener('input', (e) => { S.opacity = +e.target.value; A.redraw(); });
  $('names').addEventListener('change', (e) => { S.names = e.target.checked; S.hover = null; A.emit('cursor'); });
  $('nerveoutline').addEventListener('change', (e) => { S.nerveOutline = e.target.checked; A.redraw(); });
  $('b-reset').addEventListener('click', A.resetView);
  $('b-ref').addEventListener('click', () => reference('protocol'));
  $('b-help').addEventListener('click', help);
  $('b-side').addEventListener('click', () => side(document.body.classList.contains('noside')));
  $('casebtn').addEventListener('click', () => A.showPanel('cases'));
  $('slider').addEventListener('input', (e) => A.setSlice(+e.target.value));
  $('prev').addEventListener('click', () => A.setSlice(S.n - 1)); $('next').addEventListener('click', () => A.setSlice(S.n + 1));
  if (window.matchMedia) for (const q of [COMPACT, '(orientation: portrait)']) { const mq = window.matchMedia(q); (mq.addEventListener ? mq.addEventListener('change', arrange) : mq.addListener(arrange)); }
  /* the landmarks are placed again whenever the slider changes width (window, drawer, labels of the buttons) */
  let lastW = 0;
  const again = () => { const w = $('sliderwrap').clientWidth; if (w !== lastW) { lastW = w; clearTimeout(marksTimer); marksTimer = setTimeout(marks, 60); } };
  if (window.ResizeObserver) new ResizeObserver(again).observe($('sliderwrap')); else window.addEventListener('resize', again);
  $('modalclose').addEventListener('click', closeModal);
  $('modal').addEventListener('pointerdown', (e) => { if (e.target === $('modal')) closeModal(); });
  $('grid').addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('dragstart', (e) => { if (e.target.tagName === 'CANVAS' || e.target.tagName === 'IMG') e.preventDefault(); });
  window.addEventListener('keydown', keys);
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S.cur && h !== S.cur.id && S.index.some((c) => c.id === h)) A.openCase(h); });
}
function keys(e) {
  const t = e.target, tag = t.tagName;
  if (!$('modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
  if (tag === 'INPUT' && t.type === 'range') { if (/^(Arrow|Page|Home|End)/.test(e.key)) return; }
  else if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && t.type !== 'checkbox')) { if (e.key === 'Escape') t.blur(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key, q = S.quiz && S.quiz.q, C = S.cur; if (!C) return;
  let used = true;
  const PC = A.vpCase(S.active), pl = PC && PC.isPlane ? PC.p : null;           /* in a coronal or sagittal viewport the keys move through that plane */
  if (pl && /^(Arrow|Page)/.test(k)) A.setPlaneSlice(pl, S.pn[pl] + ({ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5})[k]);
  else if (k === 'ArrowUp' || k === 'ArrowRight') A.setSlice(S.n + 1);
  else if (k === 'ArrowDown' || k === 'ArrowLeft') A.setSlice(S.n - 1);
  else if (k === 'PageUp') A.setSlice(S.n + 5); else if (k === 'PageDown') A.setSlice(S.n - 5);
  else if (k === 'Home') A.setSlice(0); else if (k === 'End') A.setSlice(C.nz - 1);
  else if (/^[1-8]$/.test(k)) {
    if (S.mode === 'test') { if (q && q.type === 'name' && !q.answered && q.options[+k - 1]) A.quiz.answer(q.options[+k - 1]); }
    else { const s = C.meta.sequences[+k - 1]; if (s) A.setKind(S.active, s.key); }
  }
  else if (k === ' ' || k === 'Enter') { if (S.mode === 'test') { if (!q || q.answered) A.quiz.next(); } else if (S.mode === 'tour' && S.tour) A.tour.next(); else if (k === 'Enter') A.enlarge(S.active); else used = false; }
  else if (k === 'Backspace') { if (S.mode === 'tour') A.tour.prev(); else used = false; }
  else if (k === 'Escape') { if (S.ruler) { S.ruler = null; A.emit('cursor'); } else if (S.enlarged >= 0) A.enlarge(S.enlarged); else if (S.sel) A.select(null); else used = false; }
  else {
    const c = k.length === 1 ? k.toLowerCase() : k;
    if (c === 'm') A.setKind(S.active, 'map'); else if (c === 'd') A.setKind(S.active, '3d');
    else if (c === 'x') A.mprLayout(); else if (c === 'k') { S.reflines = !S.reflines; $('reflines').checked = S.reflines; A.emit('cursor'); }
    else if (c === 'l') A.setLabels(S.labels === 'off' ? 'line' : S.labels === 'line' ? 'fill' : (S.mode === 'explore' ? 'off' : 'line'));
    else if (c === '[' || c === ']') { S.opacity = A.clamp(S.opacity + (c === ']' ? 0.1 : -0.1), 0.1, 1); toolbar(); A.redraw(); }
    else if (c === 'n') { S.names = !S.names; toolbar(); } else if (c === 'o') { S.nerveOutline = !S.nerveOutline; toolbar(); A.redraw(); }
    else if (c === 'w' || c === 'p' || c === 'z' || c === 's' || c === 'e') A.setTool({w: 'window', p: 'pan', z: 'zoom', s: 'scroll', e: 'measure'}[c]);
    else if (c === 'y') A.setSync(!S.sync); else if (c === 'v') A.cine(!S.cine); else if (c === 'i') $('b-invert').click();
    else if (c === '+' || c === '=') A.zoomBy(1.25); else if (c === '-' || c === '_') A.zoomBy(0.8);
    else if (c === 'r') A.resetView(); else if (c === 't') A.setMode('test'); else if (c === 'g') A.setMode('tour');
    else if (c === 'c') A.showPanel('cases'); else if (c === '?' || c === 'h') help(); else used = false;
  }
  if (used) e.preventDefault();
}

/* ------------------------------------------------------------------ the panel (a drawer on small screens), the More menu, small screens */
const COMPACT = '(max-width: 700px), (max-height: 520px)';
let marksTimer = 0;
function side(open) {
  document.body.classList.toggle('noside', !open);
  $('b-side').setAttribute('aria-pressed', open); $('b-drawer').setAttribute('aria-expanded', open);
  if (A.compact() && S.cur) A.layoutGrid();
  A.redraw(); setTimeout(() => { if (A.T3) A.T3.size(); }, 30);
}
function moreMenu(open) { $('more').hidden = !open; $('b-more').setAttribute('aria-expanded', open); }
/* the text of the drawer button: the selected structure, when there is one */
function drawerLabel() { const b = $('b-drawer'); b.textContent = S.sel && !A.secret() ? A.label(S.sel) : 'Panel'; }
/* on a small screen the controls of the header and the less used ones of the toolbar move into the More menu,
   and the window bar sits above the slice bar; on a large screen they go back where they came from */
const MOVE = [['casebtn', 'case'], ['modes', 'modes'], ['t-measure', 'tools'], ['b-reset', 'tools'], ['b-sync', 'tools'], ['labelmodes', 'labels'], ['opacitytog', 'labels'], ['nervetog', 'labels'], ['namestog', 'labels'], ['b-side', 'pages'], ['b-ref', 'pages'], ['b-help', 'pages']];
const homes = new Map();
function arrange() {
  const c = !!(window.matchMedia && window.matchMedia(COMPACT).matches), was = document.body.classList.contains('compact');
  if (!homes.size) for (const [id] of MOVE.concat([['wlbar']])) { const el = $(id), ph = document.createComment(id); el.parentNode.insertBefore(ph, el); homes.set(id, ph); }
  document.body.classList.toggle('compact', c);
  for (const [id, slot] of MOVE) { const el = $(id); if (c) $('more').querySelector('[data-slot="' + slot + '"]').append(el); else { const ph = homes.get(id); ph.parentNode.insertBefore(el, ph.nextSibling); } }
  if (c) $('stage').insertBefore($('wlbar'), $('slicebar')); else { const ph = homes.get('wlbar'); ph.parentNode.insertBefore($('wlbar'), ph.nextSibling); }
  if (c && !was) side(false); else if (!c && was) side(true);
  if (!c) moreMenu(false);
  if (S.cur) { A.layoutGrid(); marks(); }
}
/* cine: the slices play forward and back until stopped */
A.cine = function (on) {
  clearInterval(S.cine); S.cine = 0; let dir = 1;
  if (on && S.cur) S.cine = setInterval(() => { const n = S.n + dir; if (n < 0 || n >= S.cur.nz) dir = -dir; A.setSlice(S.n + dir); }, 170);
  toolbar();
};

/* ------------------------------------------------------------------ events and start */
A.on('case', (C) => {
  if (C !== S.cur) { $('caselabel').textContent = S.cur.meta.label; casesPanel(); return; }
  $('caselabel').textContent = C.meta.label; document.title = S.content.title + ' · ' + C.meta.label;
  $('p-list').innerHTML = ''; A.cine(false); marks(); A.layoutGrid(); toolbar(); A.showPanel(S.panel, true); casesPanel();
  if (S.mode === 'test') A.quiz.next(); else A.emit('teach');
});
A.on('loading', (e) => { $('caselabel').textContent = 'Loading ' + e.label + '…'; });
A.on('slice', () => { sliceText(); listMarks(); if (S.panel === 'structure') structurePanel(); if (S.panel === 'nerve') { drawChart(); levelValues(); } });
A.on('select', () => { if (S.panel === 'structure') structurePanel(); else if (S.sel && !A.secret() && S.mode !== 'tour') A.showPanel('structure', true); listMarks(); drawerLabel(); });
A.on('labels', (C) => { if (C === S.cur) { if (S.panel === 'list') listPanel(); if (S.panel === 'structure') structurePanel(); } });
A.on('meshes', (C) => { if (C !== S.cur) return; if (S.panel === 'structure') structurePanel(); else if (S.panel === 'list') listPanel(); });
A.on('toolbar', toolbar);
A.on('sync', toolbar); A.on('active', () => { seriesBar(); wlBar(); }); A.on('wl', wlBar);
A.on('mode', () => { drawerLabel(); if (A.compact() && S.mode !== 'explore') side(true); });
A.on('layout', () => { toolbar(); if (S.panel === 'structure' && !S.sel) structurePanel(); });
A.on('teach', () => { if (S.panel === 'structure') structurePanel(); if (S.panel === 'list') listPanel(); });
A.on('draw', () => { if (S.panel === 'nerve' && chartW !== $('p-nerve').clientWidth) { chartW = $('p-nerve').clientWidth; drawChart(); } });
let chartW = 0;

async function boot() {
  try {
    A.buildGrid();
    await A.loadIndex();
    const c = S.content; $('title').textContent = c.title; $('subtitle').textContent = c.subtitle + ' ·'; $('notice').textContent = c.notice; document.title = c.title;
    S.tool = window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'scroll' : 'window';
    arrange();
    /* a computer opens with two large sequences and the 3D reconstruction as a tall panel on the right, a guide to where the slice lies */
    S.layout = A.compact() ? '2x2' : '2x1+3d';
    wire(); toolbar();
    const h = location.hash.slice(1), first = S.index.some((x) => x.id === h) ? h : (A.article('article1') || S.index[0].id);
    await A.openCase(first);
    if (!/[?&](quiet|qa)\b/.test(location.search)) welcome();
  } catch (e) { A.fail(e); $('caselabel').textContent = 'The atlas could not start'; }
}
boot();
})();
