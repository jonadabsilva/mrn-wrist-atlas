/* Panels, toolbar, keyboard, reference pages and start-up. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$, esc = A.esc, fmt = A.fmt;
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
const sw = (c) => '<i class="swatch" style="background:' + c + '"></i>';

/* ------------------------------------------------------------------ slice bar */
function sliceText() {
  const C = S.cur; if (!C) return;
  const L = C.meta.landmarks, mm = C.mm(A.vpPos()), at = S.off ? A.signed(mm) + ' mm' : S.n === L.pisiform ? 'pisiform' : S.n === L.hamate ? 'hook of the hamate' : S.n === L.druj ? 'radioulnar joint' : A.signed(mm) + ' mm';
  $('slider').value = S.n; atMark();
  $('slicelabel').innerHTML = '<b>' + (S.n + 1) + '</b> of ' + C.nz + ' <span>' + at + '</span>';
  $('slicelabel').title = 'Slice ' + (S.n + 1) + ', ' + A.signed(mm) + ' mm from the level of the pisiform (positive toward the fingers)';
}
const atMark = () => { for (const b of $('marks').children) b.classList.toggle('on', +b.dataset.n === S.n); };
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
    const b = A.el('button', {title: title, text: t[0], 'aria-label': title}); b.style.left = (n / (C.nz - 1) * 100) + '%'; b.dataset.n = n; b.addEventListener('click', () => A.setSlice(n)); b.tabIndex = $('slider').tabIndex; box.append(b); made.push([b, t, n / (C.nz - 1) * W]);
  }
  /* on a phone the landmarks are a row of buttons, wide enough for a finger, with the level on screen marked */
  box.classList.toggle('row', A.compact()); if (A.compact()) { made.forEach(([b, t]) => { b.textContent = t[0]; b.style.left = ''; }); $('sliderwrap').style.paddingBottom = box.style.height = ''; atMark(); return; }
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
  if (!name) { const open = box.querySelector('details') && box.querySelector('details').open; box.innerHTML = A.guide() + '<details class="seqs"' + (open ? ' open' : '') + '><summary>What the sequences on screen show</summary>' + sequenceNotes() + '</details>'; A.wireGuide(box); return; }
  const st = A.struct(name), g = A.groupOf(C, name), tis = st && S.content.tissues[st.tissue], cols = S.content.signal_columns;
  let h = '<button class="back" id="s-guide" type="button">Back to the guide</button><h2>' + sw(A.colour(C, name)) + esc(A.label(name)) + '</h2><div class="muted small">' + esc(A.groupName(g)) + (st && st.short ? ' · short name ' + esc(st.short) : '') + '</div>';
  h += '<p>' + esc(st ? st.what : 'No description yet.') + '</p>';
  if (st && st.limit) h += '<p class="small" style="color:var(--warn)">' + esc(S.content.limit_note) + '</p>';
  const rel = A.release(C, name); if (rel) h += '<p class="small">' + esc(rel.note) + '</p>';
  if (tis && Object.keys(tis.signal).length) {
    let atlas = false;
    h += '<h3>How it looks (' + esc(tis.name.toLowerCase()) + ')</h3><dl class="sig">' + cols.filter((c) => tis.signal[c[0]]).map((c) => { const s = tis.signal[c[0]]; if (s.src === 'atlas') atlas = true; return '<dt>' + esc(c[1]) + '</dt><dd>' + esc(s.t) + (s.src === 'atlas' ? ' †' : '') + '</dd>'; }).join('') + '</dl>';
    if (atlas) h += '<p class="small muted">' + esc(S.content.atlas_note) + '</p>';
  }
  const a = C.statedArea(name, S.n), alone = A.T3 && A.T3.alone(name), k = C.areas ? C.nearestSlice(name, S.n, 0) : -1, in3d = C.meshes ? C.meshes.structures.some((s) => s.name === name) || name === 'median nerve (outlines)' : true;
  h += '<h3>In this examination</h3><p class="small">' + (a > 0 ? 'On this slice: ' + fmt(a, 1) + ' mm².' + (name !== 'median nerve (outlines)' ? '' : C.levelBySlice[S.n] ? ' Measured on T2-FS-TSE. ' + C.outlineNote(S.n) : ' This outline is for anatomy only; the level is not measured.') : k >= 0 ? 'Not on this slice.' : C.areas ? 'Not labelled on the slices of this examination.' : '') + '</p><div class="row">';
  if (a <= 0 && k >= 0) h += '<button class="btn" id="s-go">Go to the nearest slice with it</button>';
  h += '<button class="btn" id="s-near" aria-pressed="' + (S.near === 'nerve' && !!S.track && S.track[0] === name) + '" title="Enlarged, and kept in the centre while you scroll">Zoom and follow</button>';
  if (in3d) h += '<button class="btn" id="s-3d">' + (S.hidden3d.has(name) ? 'Show in 3D' : 'Hide in 3D') + '</button><button class="btn" id="s-only">' + (alone ? 'Show all in 3D' : 'Only this in 3D') + '</button>';
  h += '</div>';
  box.innerHTML = h;
  if ($('s-go')) $('s-go').onclick = () => A.setSlice(k);
  if ($('s-3d')) $('s-3d').onclick = () => { S.hidden3d.has(name) ? S.hidden3d.delete(name) : S.hidden3d.add(name); A.T3.select(); structurePanel(); listPanel(); };
  if ($('s-only')) $('s-only').onclick = () => { A.T3.only(alone ? null : name); structurePanel(); listPanel(); };
  $('s-guide').onclick = () => A.select(null);
  $('s-near').onclick = () => { A.zoomTo(S.near === 'nerve' && S.track && S.track[0] === name ? 'hand' : 'nerve', name); structurePanel(); };
}
/* without a selection: what the sequences of the open viewports show */
function sequenceNotes() {
  const keys = [...new Set(A.visibleVps().map((i) => S.vps[i]).filter(A.isSeq))]; if (!keys.length) return '';
  return keys.map((k) => { const s = A.seq(k); return '<p class="small"><b>' + esc(s.name) + '</b>' + (s.long ? ' · ' + esc(s.long) : '') + '<br>' + esc(s.shows || '') + ' <span class="muted">' + esc(s.why || '') + '</span></p>'; }).join('');
}

/* ------------------------------------------------------------------ panel: all structures by group */
let filter = '', onlyHere = false;
function listPanel() {
  const box = $('p-list'), C = S.cur; if (!C) return;
  if (A.secret()) { box.innerHTML = '<p class="muted">Hidden while a question is open.</p>'; return; }
  if (!box.querySelector('#search')) {
    box.innerHTML = '<input id="search" type="search" placeholder="Search a structure or a short name" aria-label="Search a structure"><div class="row"><label class="tog"><input type="checkbox" id="here"> Only those on this slice</label><span class="grow"></span><button class="btn" id="all3d" title="Show every structure in 3D again">Show all in 3D</button></div><div id="groups"></div><p class="small muted">Click a name to select the structure and go to it. “3D” shows or hides it in the 3D reconstruction. ' + esc(S.content.family_note || '') + '</p>';
    $('search').addEventListener('input', (e) => { filter = e.target.value.trim().toLowerCase(); listPanel(); });
    $('here').addEventListener('change', (e) => { onlyHere = e.target.checked; listPanel(); });
    $('all3d').addEventListener('click', () => { S.hidden3d.clear(); S.hiddenGroups = new Set(A.BETWEEN); A.T3.select(); listPanel(); });
  }
  const by = {}; for (const n of Object.keys(C.byName)) (by[A.groupOf(C, n)] || (by[A.groupOf(C, n)] = [])).push(n);
  /* structures that exist only in the 3D reconstruction (inferred, not outlined on the slices) are listed with their group */
  if (C.meshes) for (const s of C.meshes.structures) if (!C.byName[s.name] && A.struct(s.name) && !(by[A.groupOf(C, s.name)] || []).includes(s.name)) (by[A.groupOf(C, s.name)] || (by[A.groupOf(C, s.name)] = [])).push(s.name);
  /* structures that this wrist does not have, or that were not outlined: one line in their group, so that nobody looks for them */
  const gone = {}; for (const n in (S.content.absent || {})) { const a = S.content.absent[n]; if (!C.byName[n] && !filter && !onlyHere) (gone[a.group] || (gone[a.group] = [])).push('<div class="gone" title="' + esc((a.exams && a.exams[C.id]) || a.note) + '"><span class="sh">' + esc(A.short(n)) + '</span><span class="nm">' + esc(A.label(n)) + ': ' + esc((a.exams && a.exams[C.id]) || a.note) + '</span></div>'); }
  const order = Object.keys(S.content.groups).filter((g) => by[g]).concat(Object.keys(by).filter((g) => !S.content.groups[g]));
  /* 3D: presets, then families of groups (each switches its groups together), then the groups and their structures */
  const fold = $('groups') && $('groups').querySelector('details.v3d'); let h = '<details class="v3d"' + (fold && fold.open ? ' open' : '') + '><summary>Views and groups in 3D</summary><div class="presets">' + PRESETS.map((p) => '<button class="btn mini" data-p="' + p.id + '" aria-pressed="' + (S.preset === p.id) + '" title="' + esc(p.tip) + '">' + esc(p.name) + '</button>').join('') + '</div>';
  h += '<div class="fams">' + FAMILIES.filter((f) => f.groups.some((g) => by[g])).map((f) => { const on = f.groups.some((g) => by[g] && !S.hiddenGroups.has(g)); return '<button class="btn mini" data-f="' + f.id + '" aria-pressed="' + on + '" title="Show or hide all ' + esc(f.name.toLowerCase()) + ' in 3D">' + esc(f.name) + '</button>'; }).join('') + '</div></details>';
  for (const g of order) {
    const names = by[g].filter((n) => (!filter || A.label(n).toLowerCase().indexOf(filter) >= 0 || A.short(n).toLowerCase().indexOf(filter) >= 0 || n.toLowerCase().indexOf(filter) >= 0) && (!onlyHere || C.area(n, S.n) > 0));
    if (!names.length) continue;
    names.sort((a, b) => (C.byName[a] || 1e9) - (C.byName[b] || 1e9));
    h += '<div class="grp"><div class="grp-h"><span>' + esc(A.groupName(g)) + ' (' + names.length + ')</span><button class="eye" data-g="' + esc(g) + '" aria-pressed="' + (!S.hiddenGroups.has(g)) + '" title="Show or hide this group in 3D">3D</button></div>' +
      names.map((n) => '<div class="item' + (n === S.sel ? ' sel' : '') + (C.areas && C.area(n, S.n) <= 0 ? ' away' : '') + '" data-n="' + esc(n) + '">' + sw(A.colour(C, n)) + '<span class="sh">' + esc(A.short(n)) + '</span><span class="nm">' + esc(A.label(n)) + '</span><button class="eye" data-e="' + esc(n) + '" aria-pressed="' + (!S.hidden3d.has(n) && !S.hiddenGroups.has(g)) + '" title="Show or hide in 3D">3D</button></div>').join('') + (gone[g] || []).join('') + '</div>';
  }
  $('groups').innerHTML = h || '<p class="muted">No structure matches.</p>';
  $('groups').querySelectorAll('.item').forEach((r) => r.addEventListener('click', (e) => {
    if (e.target.dataset.e) { const n = e.target.dataset.e; S.hidden3d.has(n) ? S.hidden3d.delete(n) : S.hidden3d.add(n); S.hiddenGroups.delete(A.groupOf(C, n)); A.T3.select(); listPanel(); return; }
    A.select(r.dataset.n, {jump: true});
  }));
  $('groups').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => A.preset(b.dataset.p)));
  $('groups').querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    const f = FAMILIES.find((x) => x.id === b.dataset.f), on = f.groups.some((g) => by[g] && !S.hiddenGroups.has(g));
    for (const g of f.groups) { if (on) S.hiddenGroups.add(g); else { S.hiddenGroups.delete(g); (by[g] || []).forEach((n) => S.hidden3d.delete(n)); } }
    S.preset = ''; A.T3.select(); listPanel();
  }));
  $('groups').querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { S.preset = ''; const g = b.dataset.g; if (S.hiddenGroups.has(g)) { S.hiddenGroups.delete(g); by[g].forEach((n) => S.hidden3d.delete(n)); } else S.hiddenGroups.add(g); A.T3.select(); listPanel(); }));
}
/* 3D: families of groups and presets (groups shown; nerves as tractography where streamlines exist) */
const FAMILIES = [
  {id: 'bones', name: 'Bones', groups: ['bone']},
  {id: 'tendons', name: 'Tendons', groups: ['flexor tendon', 'extensor tendon']},
  {id: 'muscles', name: 'Muscles', groups: ['muscle']},
  {id: 'nerves', name: 'Nerves', groups: ['nerve']},
  {id: 'vessels', name: 'Vessels', groups: ['artery', 'vein']},
  {id: 'ligaments', name: 'Ligaments, retinacula, sheaths', groups: ['ligament', 'retinaculum or fascia']},
  {id: 'skin', name: 'Skin', groups: ['skin', 'fat', 'other']},
  {id: 'between', name: 'Joint capsules, sheaths, connective tissue', groups: ['joint and sheath', 'connective tissue']}];
const ALLG = FAMILIES.flatMap((f) => f.groups);
const PRESETS = [
  {id: 'all', name: 'Everything', tip: 'All structures, without the skin and the tissue between them', show: ALLG.filter((g) => g !== 'skin' && g !== 'fat' && A.BETWEEN.indexOf(g) < 0), tract: false},
  {id: 'bonetract', name: 'Bones and nerve tractography', tip: 'The skeleton, and the nerves as streamlines (tractography)', show: ['bone', 'nerve'], tract: true},
  {id: 'tunnel', name: 'Carpal tunnel', tip: 'Bones, flexor tendons, median and ulnar nerves, retinacula, thenar and hypothenar muscles', show: ['bone', 'flexor tendon', 'nerve', 'retinaculum or fascia', 'muscle'], tract: false},
  {id: 'tendons', name: 'Tendons', tip: 'Bones, flexor and extensor tendons, retinacula', show: ['bone', 'flexor tendon', 'extensor tendon', 'retinaculum or fascia'], tract: false},
  {id: 'nv', name: 'Nerves and vessels', tip: 'Bones, nerves, arteries and veins', show: ['bone', 'nerve', 'artery', 'vein'], tract: false},
  {id: 'joints', name: 'Bones and ligaments', tip: 'Bones, ligaments, capsules and sheaths', show: ['bone', 'ligament', 'joint and sheath'], tract: false}];
A.preset = function (id) {
  const p = PRESETS.find((x) => x.id === id); if (!p) return;
  S.preset = id; S.hidden3d.clear(); S.hiddenGroups = new Set(ALLG.filter((g) => p.show.indexOf(g) < 0)); S.tractOnly = p.tract;
  if (p.tract) S.nerve3d = 'fib';
  A.T3.select(); A.T3.legend(); if (S.panel === 'list') listPanel();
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
  $('chartsub').textContent = S.cmp ? A.pairOrder().map((c, i) => A.pairText(c) + (i ? ' (yellow)' : ' (blue)')).join('; ') : C.meta.label;
  drawChart(); levelValues();
}
function levelValues() {
  const C = S.cur, box = $('levelvals'); if (!C || !box) return; const L = C.levelBySlice[S.n];
  if (S.cmp) {
    const P = A.pairOrder(), V = P.map((c) => c.levelBySlice[A.sliceOf(c)]), row = (t, k, d, u) => '<tr><td>' + t + '</td>' + V.map((v) => '<td>' + (v && v[k] !== null && v[k] !== undefined ? fmt(v[k], d) + (u || '') : '<span class="muted">–</span>') + '</td>').join('') + '</tr>';
    box.innerHTML = '<h3>At this level (' + A.signed(C.mm(S.n)) + ' mm)</h3><table class="t two"><tr><th></th>' + P.map((c) => '<th>' + esc(A.pairText(c)) + '</th>').join('') + '</tr>' + row('Cross-sectional area', 'area', 1, ' mm²') + row('Long axis', 'long', 1, ' mm') + row('Short axis', 'short', 1, ' mm') + row('Flattening ratio', 'flattening') + row('FA', 'FA') + row('MD, ×10⁻³ mm²/s', 'MD') + row('Nerve to muscle, T2-FS', 'T2') + row('Nerve to muscle, STIR', 'STIR') + '</table>' + (V.every((v) => v) ? '' : '<p class="small muted">A dash: the outline of the nerve was not confirmed at this level, so nothing is measured there.</p>');
    return;
  }
  if (!L) { box.innerHTML = '<h3>At this level (' + A.signed(C.mm(S.n)) + ' mm)</h3><p class="small muted">' + (C.areas && C.area('median nerve (outlines)', S.n) > 0 ? (C.meta.unconfirmed.indexOf(S.n) >= 0 ? 'The outline shown at this level was drawn from the images in a later pass. The internal check did not confirm it, so nothing is measured here.' : 'This level lies outside the measured stretch of the nerve. The outline shown was drawn from the images for anatomy only, and nothing is measured here.') : C.meta.unconfirmed.indexOf(S.n) >= 0 ? 'The outline of the nerve was not confirmed at this level, so nothing is measured here.' : 'No outline of the nerve at this level.') + '</p>'; return; }
  box.innerHTML = '<h3>At this level (' + A.signed(L.mm) + ' mm)</h3><div class="kv"><span>Cross-sectional area</span><span>' + fmt(L.area, 1) + ' mm²</span><span>Long × short axis</span><span>' + fmt(L.long, 1) + ' × ' + fmt(L.short, 1) + ' mm</span><span>Flattening ratio</span><span>' + fmt(L.flattening) + '</span><span>FA</span><span>' + fmt(L.FA) + '</span><span>MD</span><span>' + fmt(L.MD) + ' × 10⁻³ mm²/s</span><span>Nerve to muscle, T2-FS-TSE</span><span>' + fmt(L.T2) + '</span><span>Nerve to muscle, STIR</span><span>' + fmt(L.STIR) + '</span></div>' + (C.outlineNote(S.n) ? '<p class="small muted">' + esc(C.outlineNote(S.n)) + '</p>' : '');
}
function drawChart() {
  const c = $('chart'), C = S.cur; if (!c || !C || $('p-nerve').hidden) return;
  const W = c.clientWidth, H = c.clientHeight, d = dpr(); if (!W || !H) return;
  c.width = Math.round(W * d); c.height = Math.round(H * d); const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
  /* side by side: the earlier examination blue and the later one yellow, as on the images */
  const sets = S.cmp ? A.pairOrder().map((c, i) => [c, c.meta.levels, i ? '#ffd21f' : '#8fc3ff']) : [[C, C.meta.levels, '#ffd21f']];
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

/* ------------------------------------------------------------------ the case button and the list under it (on a small screen: the tab Cases) */
const wristKey = (e) => e.patient + e.side;
A.caseText = (e) => { const all = S.index.filter((x) => wristKey(x) === wristKey(e)); return 'Pt ' + e.patient + ' · ' + (e.side === 'R' ? 'right' : 'left') + (all.length > 1 && all.some((x) => x.postop) ? e.postop ? ' · after release' : ' · before release' : ' · exam ' + e.examination); };
function caseLabel() { if (S.cur) $('caselabel').textContent = S.cmp ? 'Pt ' + S.cur.meta.patient + ' · ' + (S.cur.meta.side === 'R' ? 'right' : 'left') + (S.cur.meta.postop || S.cmp.meta.postop ? ' · before and after release' : ' · both exams') : A.caseText(S.cur.meta); }
function caseList(open) {
  const box = $('caselist'), was = !box.hidden; box.hidden = !open; $('casebtn').setAttribute('aria-expanded', open); if (!open) { if (was && box.contains(document.activeElement)) $('casebtn').focus(); return; }
  box.innerHTML = [...new Set(S.index.map(wristKey))].map((w) => { const L = S.index.filter((e) => wristKey(e) === w), post = L.some((e) => e.postop), t0 = Math.min(...L.map((e) => e.months)); return '<div class="cw"><span>Patient ' + L[0].patient + ', ' + (L[0].side === 'R' ? 'right' : 'left') + '</span>' + L.map((e) => '<button type="button" data-case="' + e.id + '" aria-current="' + (e.id === S.cur.id) + '">' + (L.length > 1 && post ? e.postop ? 'After release' : 'Before release' : 'Examination ' + e.examination) + (e.months > t0 ? ', ' + (e.months - t0) + ' months later' : '') + '</button>').join('') + '</div>'; }).join('');
  box.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => { caseList(false); if (b.dataset.case !== S.cur.id || S.cmp) A.openCase(b.dataset.case); }));
  const cur = box.querySelector('[aria-current="true"]'); if (cur) cur.focus();
}
/* ------------------------------------------------------------------ panel: cases */
function casesPanel() {
  const box = $('p-cases'), C = S.cur; if (!S.index) return;
  const pats = [...new Set(S.index.map((c) => c.patient))], sib = C ? A.siblings(C.id) : [];
  let h = '<h2>Cases</h2><p class="small muted">' + S.index.length + ' examinations of ' + new Set(S.index.map((c) => c.patient + c.side)).size + ' wrists of ' + pats.length + ' patients with carpal tunnel syndrome. There is no healthy wrist in the atlas. The images of left wrists are mirrored, so that the thumb side is on the left as in a right wrist; the 3D view is not mirrored.</p>';
  if (S.cmp) h += '<div class="row"><span class="small" style="color:var(--warn)">Comparing with ' + esc(S.cmp.meta.label) + '</span><button class="btn" id="c-end">End the comparison</button></div>';
  else if (sib.length) h += '<div class="row"><span class="small muted">Same wrist, side by side:</span>' + sib.map((s) => '<button class="btn" data-cmp="' + s.id + '">Compare with examination ' + s.examination + '</button>').join('') + '</div>';
  for (const p of pats) {
    h += '<div class="case-p">Patient ' + p + '</div>';
    for (const c of S.index.filter((x) => x.patient === p)) h += '<div class="case-r' + (C && c.id === C.id ? ' cur' : '') + '" data-id="' + c.id + '" tabindex="0" role="button"><span class="nm">' + (c.side === 'R' ? 'Right' : 'Left') + ' wrist, examination ' + c.examination + (c.months ? ' <span class="muted">(' + c.months + ' months later)</span>' : '')  + (c.postop ? ' <span class="muted">· after carpal tunnel release</span>' : '') +
      (c.article ? '<span class="art">' + esc(S.content.article.note.replace('{figures}', c.article.figures)) + '</span>' : '') + '</span>' + (c.sequences.indexOf('FA') < 0 ? '<span class="small muted">no DTI maps</span>' : '') + '</div>';
  }
  h += '<p class="small muted">Examinations are numbered for each patient; the months are counted from her or his first examination. A later examination of the same wrist was made after carpal tunnel release; the atlas gives no other clinical information about the patients.</p>';
  box.innerHTML = h;
  box.querySelectorAll('.case-r').forEach((r) => { const go = () => A.openCase(r.dataset.id); r.addEventListener('click', go); r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); });
  box.querySelectorAll('[data-cmp]').forEach((b) => b.addEventListener('click', () => A.compare(b.dataset.cmp)));
  if ($('c-end')) $('c-end').onclick = A.endCompare;
}
/* two examinations of the same wrist side by side, at the same distance from the pisiform: the earlier one always on the left (on a phone held upright: above) */
A.pairOrder = () => [S.cur, S.cmp].filter(Boolean).sort((a, b) => a.meta.examination - b.meta.examination);
A.compare = async function (id) {
  if (S.mode !== 'explore') A.setMode('explore');
  if (S.cmp) A.endCompare(); const was = A.snap(); await A.openCase(id, {compare: true}); S.beforePair = was;
  const [a, b] = A.pairOrder().map((c) => c === S.cur ? 'A' : 'B');
  S.layout = '2x2'; S.enlarged = -1; S.vplane = S.vplane.map(() => 'ax'); S.mpr = null; S.vps = ['T2FS', 'T2FS', 'T1', 'T1', 'PD', 'PD', 'STIR', 'STIR']; S.sides = [a, b, a, b, a, b, a, b];
  A.layoutGrid(); casesPanel(); nervePanel(); toolbar();
};
A.endCompare = function () {
  S.cmp = null; A.unsnap(S.beforePair); S.beforePair = null; caseLabel(); casesPanel(); nervePanel(); toolbar();
};

/* ------------------------------------------------------------------ tabs, modal, reference, help */
/* show a tab of the panel; on a small screen the panel is a drawer that opens only when asked (keepClosed) */
A.showPanel = function (name, keepClosed) {
  S.panel = name; if (!(keepClosed && A.compact())) side(true);
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === name));
  for (const p of ['structure', 'list', 'nerve', 'cases']) $('p-' + p).hidden = p !== name;
  ({structure: structurePanel, list: listPanel, nerve: nervePanel, cases: casesPanel})[name](); A.emit('panel');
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
  const H = S.content.help, touch = A.compact(), parts = H.sections.filter((s) => s.id !== 'qa' || S.qa); if (touch) parts.sort((a, b) => (b.id === 'touch') - (a.id === 'touch'));
  openModal(H.title, '<article><p>' + esc(touch ? H.intro_touch : H.intro) + '</p>' + parts.map((s) => '<h3>' + esc(s.title) + '</h3><table class="t keys">' + s.rows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join('') + '</table>').join('') + '</article>');
}
function welcome() {
  if (A.opening && A.opening({tour: () => A.setMode('tour'), made: () => reference('methods')})) return;
  const Wc = S.content.welcome;
  openModal(Wc.title, '<article class="welcome">' + (A.compact() ? Wc.text_touch : Wc.text).map((t) => '<p>' + esc(t) + '</p>').join('') + '<div class="row"><button class="btn" id="w-start" aria-pressed="true">Start</button><button class="btn" id="w-tour">Take a tour first</button><button class="btn" id="w-limits">How it was made, and its limits</button></div></article>');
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
  $('b-tags').setAttribute('aria-pressed', S.tags); $('b-labels').setAttribute('aria-pressed', S.tags || S.labels !== 'off'); $('b-loupe').setAttribute('aria-pressed', S.loupe); $('b-demand').setAttribute('aria-pressed', S.mode === 'demand');
  /* what is followed: the median nerve has its button, the structure selected its own */
  const MN = 'median nerve (outlines)', on = S.near !== 'nerve' ? S.near : S.track && S.track[0] !== MN ? 'sel' : 'nerve', own = on === 'sel' ? S.track[0] : S.sel && S.sel !== MN && !A.secret() && S.cur && S.cur.byName[S.sel] && A.tissueOf(S.cur, S.sel) ? S.sel : null;
  document.querySelectorAll('[data-near]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.near === on); if (b.dataset.near === 'sel') { b.hidden = !own; b.textContent = own ? A.short(own) : ''; b.title = own ? A.label(own) + ', enlarged and kept in the centre while you scroll (F)' : ''; } });
  if ($('s-near')) $('s-near').setAttribute('aria-pressed', S.near === 'nerve' && !!S.track && S.track[0] === S.sel);
  /* a test keeps its images as they are */
  const test = S.mode === 'test'; document.querySelectorAll('[data-labels], #b-tags, #b-labels, #b-pair, #b-demand').forEach((b) => { b.disabled = test; }); $('nerveoutline').disabled = test;
  document.body.dataset.pointer = S.tool; $('b-clear').hidden = !S.rulers.length;
  document.querySelectorAll('[data-colour]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.colour === S.colourBy));
  $('finetog').hidden = !S.cur || !S.cur.hasVol() || A.slicesOnly(); document.querySelectorAll('[data-fine]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.fine === '1') === S.fine));
  $('b-sync').setAttribute('aria-pressed', S.sync);
  $('layoutsel').value = S.layout; $('b-cine').setAttribute('aria-pressed', !!S.cine);
  const mp = !!(S.cur && S.cur.hasPlanes()); $('b-mpr').disabled = !mp; $('reftog').hidden = !mp;
  $('b-mpr').setAttribute('aria-pressed', mp && A.visibleVps().some((i) => A.planeOf(i) !== 'ax'));
  document.body.classList.toggle('tool-window', S.tool === 'window');
  $('b-more').classList.toggle('on', S.tool === 'measure' || S.tool === 'area');
  seriesBar(); wlBar();
}
A.setLabels = function (m) { if (S.mode === 'test') return; if (S.mode === 'demand') { if (m === 'off') return; A.setMode('explore'); } S.labels = m; if (m !== 'off') S.lastLabels = m; A.emit('toolbar'); A.redraw(); };
/* names on the images, on or off */
A.setTags = function (on) { if (S.mode === 'test') return; if (S.mode === 'demand') A.setMode('explore'); S.tags = on; A.emit('toolbar'); A.redraw(); };
A.setColour = function (by) { S.colourBy = by; A.emit('toolbar'); if (S.panel === 'list') listPanel(); else if (S.panel === 'structure') structurePanel(); if (A.T3) A.T3.relook(); A.redraw(); };
A.setLoupe = function (on) { S.loupe = on; toolbar(); A.emit('cursor'); };
const measuring = (t) => t === 'measure' || t === 'area';
A.setTool = function (t) { if (measuring(t) && !measuring(S.tool)) S.toolWas = S.tool; S.tool = t; S.ruler = null; toolbar(); A.emit('cursor'); };
/* one measurement made: back to the tool before, so that a click names structures again */
let nRulers = 0;
A.on('measure', () => { const made = S.rulers.length > nRulers; nRulers = S.rulers.length; if (made && measuring(S.tool)) A.setTool(S.toolWas || 'window'); toolbar(); A.redraw(); }); A.on('case', () => { nRulers = S.rulers.length; });
A.unmeasure = function (all) { if (S.ruler) S.ruler = null; else if (all) S.rulers = []; else S.rulers.pop(); A.emit('measure'); A.emit('cursor'); };

/* the viewport a series is loaded into: the active one; a series chosen while the 3D view is active goes into the image used last, so that the model stays */
A.imageVp = function (k) { const vis = A.visibleVps(), img = (i) => vis.includes(i) && S.vps[i] !== '3d'; return k === '3d' || S.vps[S.active] !== '3d' ? S.active : [S.lastImage, ...vis].find(img) !== undefined ? [S.lastImage, ...vis].find(img) : S.active; };
/* ------------------------------------------------------------------ series bar: one button per sequence, the map and 3D */
function seriesBar() {
  const box = $('series'), C = S.cur; if (!C) return;
  const kinds = C.meta.sequences.map((s) => s.key).concat(['map', '3d']), sig = kinds.join(',');
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig; box.innerHTML = '';
    for (const k of kinds) {
      const b = A.el('button', {class: 'ser', 'data-kind': k, draggable: 'true', 'aria-pressed': 'false', title: (A.isSeq(k) ? (A.seq(k).long || A.seq(k).name) : A.kindLabel(k)) + ': load into the active viewport (or drag it onto a viewport)'},
        '<span class="full">' + esc(A.kindLabel(k)) + '</span><span class="short">' + esc(A.kindLabel(k, true)) + '</span>');
      b.addEventListener('click', () => { A.setKind(A.imageVp(k), k); });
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
  $('b-labels').addEventListener('click', () => { if (S.tags || S.labels !== 'off') { S.labels = 'off'; A.setTags(false); } else A.setTags(true); });
  $('b-tags').addEventListener('click', () => A.setTags(!S.tags)); $('b-loupe').addEventListener('click', () => A.setLoupe(!S.loupe)); $('b-demand').addEventListener('click', () => A.setMode(S.mode === 'demand' ? 'explore' : 'demand'));
  document.querySelectorAll('[data-near]').forEach((b) => b.addEventListener('click', () => b.dataset.near === 'sel' ? A.zoomTo('nerve', S.sel && S.sel !== 'median nerve (outlines)' && S.cur.byName[S.sel] ? S.sel : S.track && S.track[0]) : A.zoomTo(b.dataset.near)));
  $('b-clear').addEventListener('click', () => A.unmeasure(true));
  document.querySelectorAll('[data-colour]').forEach((b) => b.addEventListener('click', () => A.setColour(b.dataset.colour)));
  document.querySelectorAll('[data-fine]').forEach((b) => b.addEventListener('click', () => A.setFine(b.dataset.fine === '1')));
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
  document.querySelectorAll('[data-labels]').forEach((b) => b.addEventListener('click', () => A.setLabels(S.labels === b.dataset.labels ? 'off' : b.dataset.labels)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { if (S.cmp && b.dataset.mode !== 'explore') A.endCompare(); A.setMode(b.dataset.mode); }));
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.addEventListener('click', () => A.showPanel(t.dataset.tab)));
  $('opacity').addEventListener('input', (e) => { S.opacity = +e.target.value; A.redraw(); });
  $('names').addEventListener('change', (e) => { S.names = e.target.checked; S.hover = null; A.emit('cursor'); });
  $('nerveoutline').addEventListener('change', (e) => { S.nerveOutline = e.target.checked; A.redraw(); });
  $('b-reset').addEventListener('click', A.resetView);
  $('b-ref').addEventListener('click', () => reference('protocol'));
  $('b-help').addEventListener('click', help);
  $('b-side').addEventListener('click', () => side(document.body.classList.contains('noside')));
  $('casebtn').addEventListener('click', () => { if (A.compact()) A.showPanel('cases'); else if (S.cur) caseList($('caselist').hidden); });
  document.addEventListener('pointerdown', (e) => { if (!$('caselist').hidden && !e.target.closest('#caselist') && !e.target.closest('#casebtn')) caseList(false); });
  $('caselist').addEventListener('keydown', (e) => { if (e.key === 'Escape') { caseList(false); $('casebtn').focus(); } else if (/^Arrow(Up|Down)$/.test(e.key)) { const b = [...$('caselist').querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length].focus(); e.preventDefault(); } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab') return; e.stopPropagation(); });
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
  document.addEventListener('click', (e) => { const b = e.detail && e.target.closest && e.target.closest('button, summary, [role=button]'); if (b) b.blur(); });
  window.addEventListener('hashchange', () => { const h = A.parseHash(location.hash); if (S.cur && h) openAt(h); });
}
/* open an examination at a slice, with a structure selected (from a link) */
async function openAt(h) { if (S.cur && S.cur.id === h.id) { if (h.slice !== undefined) A.setSlice(h.slice); } else await A.openCase(h.id, {slice: h.slice}); if (h.sel && S.cur.byName[h.sel]) A.select(h.sel); }
function keys(e) {
  const t = e.target, tag = t.tagName;
  if (document.body.classList.contains('opening')) return;                                                              /* the opening page has its own keys (shell.js) */
  if ((e.key === 'Enter' || e.key === ' ') && t.closest && t.closest('button, a, summary, [role=button]')) return;      /* a button does what it says */
  if (!$('modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
  if (tag === 'INPUT' && t.type === 'range') { if (/^(Arrow|Page|Home|End)/.test(e.key)) return; }
  else if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && t.type !== 'checkbox')) { if (e.key === 'Escape') t.blur(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key, q = S.quiz && S.quiz.q, C = S.cur; if (!C) return;
  let used = true;
  const PC = A.vpCase(S.active);
  /* as with the wheel: down is the next image (toward the fingers), by one image of the active viewport, also in a coronal or sagittal plane; a page is five images, in a 3D series one slice of 3.5 mm */
  const STEP = {ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 5, PageUp: -5};
  if (STEP[k]) A.step(S.active, PC && PC.isFine && /^Page/.test(k) ? Math.sign(STEP[k]) * A.per() : STEP[k]);
  else if (k === 'Home') A.setSlice(0); else if (k === 'End') A.setSlice(C.nz - 1);
  else if (/^[1-9]$/.test(k)) {
    if (S.mode === 'test') { if (q && q.type === 'name' && !q.answered && q.options[+k - 1]) A.quiz.answer(q.options[+k - 1]); }
    else { const s = C.meta.sequences[+k - 1]; if (s) A.setKind(A.imageVp(s.key), s.key); }
  }
  else if (k === ' ' && S.mode !== 'test' && !(S.mode === 'tour' && S.tour)) { if (!e.repeat) A.peek(true); }
  else if (k === ' ' || k === 'Enter') { if (S.mode === 'test') { if (!q || q.answered) A.quiz.next(); } else if (S.mode === 'tour' && S.tour) A.tour.next(); else if (k === 'Enter') A.enlarge(S.active); else used = false; }
  else if (k === 'Backspace' && S.mode === 'tour') A.tour.prev();
  else if (k === 'Delete' || k === 'Backspace') { if (S.ruler || S.rulers.length) A.unmeasure(); else used = false; }
  else if (k === 'Escape') { if (S.ruler) { S.ruler = null; A.emit('cursor'); } else if (S.enlarged >= 0) A.enlarge(S.enlarged); else if (S.sel) A.select(null); else used = false; }
  else {
    const c = k.length === 1 ? k.toLowerCase() : k;
    if (c === 'm') A.setKind(A.imageVp('map'), 'map'); else if (c === 'd') A.setKind(S.active, '3d');
    else if (c === 'x') A.mprLayout(); else if (c === 'k') { S.reflines = !S.reflines; $('reflines').checked = S.reflines; A.emit('cursor'); }
    else if (c === 'l') A.setLabels(S.labels === 'off' ? 'line' : S.labels === 'line' ? 'fill' : (S.mode === 'explore' ? 'off' : 'line'));
    else if (c === '[' || c === ']') { S.opacity = A.clamp(S.opacity + (c === ']' ? 0.1 : -0.1), 0.1, 1); toolbar(); A.redraw(); }
    else if (c === 'n') A.setTags(!S.tags); else if (c === 'f') { const b = [...document.querySelectorAll('[data-near]')].filter((x) => !x.hidden), i = b.findIndex((x) => x.getAttribute('aria-pressed') === 'true'); b[(i + 1) % b.length].click(); } else if (c === 'q') A.setLoupe(!S.loupe); else if (c === 'b') A.pair();
    else if (c === '/') { $('findin').focus(); } else if (c === ',' || c === '.') A.level(c === '.' ? 1 : -1); else if (c === 'o') { S.nerveOutline = !S.nerveOutline; toolbar(); A.redraw(); }
    else if (c === 'w' || c === 'p' || c === 'z' || c === 's' || c === 'e' || c === 'a') A.setTool({w: 'window', p: 'pan', z: 'zoom', s: 'scroll', e: 'measure', a: 'area'}[c]);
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
A.side = side;
function side(open) {
  document.body.classList.toggle('noside', !open);
  $('b-side').setAttribute('aria-pressed', open); $('b-drawer').setAttribute('aria-expanded', open);
  if (A.compact() && S.cur) A.layoutGrid();
  A.redraw(); setTimeout(() => { if (A.T3) A.T3.size(); }, 30);
}
A.more = moreMenu;
function moreMenu(open) { $('more').hidden = !open; $('b-more').setAttribute('aria-expanded', open); }
/* the text of the drawer button: the selected structure, when there is one */
function drawerLabel() { const b = $('b-drawer'); b.textContent = S.sel && !A.secret() ? A.label(S.sel) : 'Panel'; }
/* on a small screen the controls of the header and the less used ones of the toolbar move into the More menu,
   and the window bar sits above the slice bar; on a large screen they go back where they came from */
const MOVE = [['casewrap', 'case'], ['b-pair', 'case'], ['find', 'find'], ['modes', 'modes'], ['tools', 'tools'], ['b-clear', 'tools'], ['b-loupe', 'tools'], ['b-reset', 'tools'], ['finetog', 'tools'], ['b-sync', 'tools'], ['labelmodes', 'labels'], ['tissues', 'labels'], ['opacitytog', 'labels'], ['nervetog', 'labels'], ['namestog', 'labels'], ['b-demand', 'labels'], ['b-side', 'pages'], ['b-ref', 'pages'], ['b-help', 'pages'], ['b-link', 'pages']];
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
/* cine: the images of the active viewport play forward and back until stopped: slices, or the 0.5-mm planes of a 3D series */
A.cine = function (on) {
  clearTimeout(S.cine); S.cine = 0; let dir = 1;
  const play = () => { const C = A.vpCase(S.active), fine = C && C.isFine, p = A.vpPos() + dir / (fine ? A.per() : 1); if (p < 0 || p > S.cur.nz - 1) dir = -dir; if (fine) A.step(S.active, dir); else A.setSlice(S.n + dir); S.cine = setTimeout(play, fine ? 60 : 170); };
  if (on && S.cur) S.cine = setTimeout(play, 170);
  toolbar();
};

/* ------------------------------------------------------------------ events and start */
A.on('case', (C) => {
  caseLabel(); if (C !== S.cur) { casesPanel(); return; }
  document.title = S.content.title + ' · ' + C.meta.label;
  $('p-list').innerHTML = ''; A.cine(false); marks(); A.layoutGrid(); toolbar(); A.showPanel(S.panel, true); casesPanel();
  if (S.mode === 'test') A.quiz.next(); else A.emit('teach');
});
A.on('loading', (e) => { $('caselabel').textContent = 'Loading ' + e.label + '…'; });
A.on('pos', sliceText);
A.on('slice', () => { sliceText(); listMarks(); if (S.panel === 'structure') structurePanel(); if (S.panel === 'nerve') { drawChart(); levelValues(); } });
A.on('select', () => { toolbar(); if (S.panel === 'structure') structurePanel(); else if (S.sel && !A.secret() && S.mode !== 'tour') A.showPanel('structure', true); listMarks(); drawerLabel(); });
A.on('labels', (C) => { if (C === S.cur) { if (S.panel === 'list') listPanel(); if (S.panel === 'structure') structurePanel(); } });
A.on('meshes', (C) => { if (C !== S.cur) return; if (S.panel === 'structure') structurePanel(); else if (S.panel === 'list') listPanel(); });
A.on('toolbar', toolbar);
A.on('sync', toolbar); A.on('active', () => { seriesBar(); wlBar(); }); A.on('wl', wlBar);
A.on('mode', () => { drawerLabel(); if (A.compact() && S.mode !== 'explore') side(true); });
A.on('layout', () => { toolbar(); if (S.panel === 'structure' && !S.sel) structurePanel(); });
A.on('teach', () => { if (S.panel === 'structure') structurePanel(); if (S.panel === 'list') listPanel(); });
A.on('guide', () => { if (S.panel === 'structure') structurePanel(); });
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
    S.layout = A.compact() ? '1x2' : '2x1+3d'; S.tags = true;
    wire(); toolbar();
    const h = A.parseHash(location.hash);
    if (h) await openAt(h); else await A.openCase(A.article('article1') || S.index[0].id);
    if (!/[?&](quiet|qa)\b/.test(location.search) && !(h && h.slice !== undefined)) welcome();
  } catch (e) { A.fail(e); $('caselabel').textContent = 'The atlas could not start'; }
}
boot();
})();
