/* Quality assurance of the labels (open the atlas with ?qa): a reviewer corrects the label maps by hand, slice by slice, in any sequence and plane,
   marks each slice as reviewed or to be redone, and writes notes. Nothing is sent anywhere: the edits stay in this browser (saved as they are made)
   until they are exported as a file, which the authors import into the source data (tools/qa_import.py); the atlas is then rebuilt with them.
   Axial edits are made on the label map of one sequence, or on all sequences at once; coronal and sagittal edits on the 3D label map. */
"use strict";
(function () {
if (!/[?&]qa\b/.test(location.search)) return;
const A = window.Atlas, S = A.S, $ = A.$, Case = A.Case;
const STORE = 'mrn-wrist-atlas-qa-v1', FMT = 'mrn-wrist-atlas-qa';
const AX_SEQ = ['T1', 'T2FS', 'PD', 'STIR', 'PSIF'], LABKEY = {T1: 'T1', T2FS: 'T2FS', PD: 'PD', STIR: 'STIR', PSIF: 'PSIF', b800: 'T2FS', FA: 'T2FS', MD: 'T2FS', DEC: 'T2FS'};
const Q = S.qa = {tool: null, label: 0, rmm: 0.8, scope: 'seq', reviewer: '', edits: new Map(), undo: [], redo: [], notes: {}, status: {}, log: []};
/* edits: key "case|plane|map|slice" -> Map(fine pixel index in the tile -> label). map: a sequence (axial, its own map), 'all' (axial, every
   sequence and the common map) or the plane ('cor', 'sag'). Axial edits are kept on the fine grid of the per-sequence maps (factor 2). */
document.body.classList.add('qa');
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(dump(false))); } catch (e) { /* private window or full storage: the export still works */ } };
const now = () => new Date().toISOString();

/* ------------------------------------------------------------------ which label array a viewport paints on */
function target(vp) {
  const C = vp.cse(), k = vp.kind(); if (!C || k === '3d') return null;
  const n = vp.sl(C);
  if (C.isPlane) { const L = C.labels(); return L ? {C: C, base: C.parent, plane: C.p, map: C.p, n: n, f: L.f, arrays: [L], fine: true} : null; }
  const all = Q.scope === 'all' || k === 'map', map = all ? 'all' : LABKEY[k] || 'T2FS', f = 2;
  const arrays = [];
  if (all) { for (const s of AX_SEQ) { const L = C.seqLabels(s); if (L) arrays.push(L); } if (C.lab) arrays.push(C.lab); }
  else { const L = C.seqLabels(map); if (L) arrays.push(L); }
  if (!arrays.length) return null;
  return {C: C, base: C, plane: 'ax', map: map, n: n, f: f, arrays: arrays};
}
const keyOf = (t) => t.base.id + '|' + t.plane + '|' + t.map + '|' + t.n;
/* set fine pixel (x, y) of slice n to label v in one label array (an array with factor 1 takes the pixel that holds the fine pixel's centre) */
function put(C, L, n, f, x, y, v) {
  const t = C.t, lf = L.f || 1;
  if (lf === f) { const i = (Math.floor(n / t.cols) * t.h * lf + y) * L.w + (n % t.cols) * t.w * lf + x; const o = L.d[i]; L.d[i] = v; return o; }
  if (x % 2 === 1 && y % 2 === 1) { const xx = (x - 1) / 2, yy = (y - 1) / 2, i = (Math.floor(n / t.cols) * t.h + yy) * L.w + (n % t.cols) * t.w + xx; const o = L.d[i]; L.d[i] = v; return o; }
  return null;
}
/* value of fine pixel (x, y) in a label array (null where an array with factor 1 has no pixel for it) */
function get(C, L, n, f, x, y) {
  const t = C.t, lf = L.f || 1;
  if (lf === f) return L.d[(Math.floor(n / t.cols) * t.h * lf + y) * L.w + (n % t.cols) * t.w * lf + x];
  if (x % 2 === 1 && y % 2 === 1) return L.d[(Math.floor(n / t.cols) * t.h + (y - 1) / 2) * L.w + (n % t.cols) * t.w + (x - 1) / 2];
  return null;
}
let stroke = null;
function paint(t, cx, cy, v) {
  const C = t.C, f = t.f, W = C.t.w * f, H = C.t.h * f, r = Math.max(0.5, Q.rmm / (C.meta.grid.vx / f)), X = cx * f, Y = cy * f, key = keyOf(t);
  let reg = Q.edits.get(key); if (!reg) Q.edits.set(key, reg = new Map());
  let changed = 0;
  for (let y = Math.max(0, Math.floor(Y - r)); y <= Math.min(H - 1, Math.ceil(Y + r)); y++) for (let x = Math.max(0, Math.floor(X - r)); x <= Math.min(W - 1, Math.ceil(X + r)); x++) {
    if ((x + 0.5 - X) ** 2 + (y + 0.5 - Y) ** 2 > r * r) continue;
    const i = y * W + x;
    if (stroke.seen.has(key + ':' + i)) continue;
    const before = get(C, t.arrays[0], t.n, f, x, y); if (before === v && reg.get(i) === v) continue;
    stroke.seen.add(key + ':' + i);
    const olds = t.arrays.map((L) => put(C, L, t.n, f, x, y, v));
    stroke.ch.push({key: key, i: i, reg: reg.has(i) ? reg.get(i) : undefined, arrays: t.arrays, olds: olds, C: C, n: t.n, f: f, x: x, y: y});
    reg.set(i, v); changed++;
  }
  if (changed) { C.info.clear(); A.redraw(); }
  return changed;
}
function line(t, a, b, v) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), st = Math.max(1, Math.ceil(d / Math.max(0.3, Q.rmm / t.C.meta.grid.vx / 2))); for (let s = 1; s <= st; s++) paint(t, a[0] + (b[0] - a[0]) * s / st, a[1] + (b[1] - a[1]) * s / st, v); }
function endStroke() {
  if (!stroke) return; const s = stroke; stroke = null;
  if (!s.ch.length) return;
  Q.undo.push(s.ch); Q.redo = []; if (Q.undo.length > 200) Q.undo.shift();
  const c = s.ch[0]; Q.log.push({time: now(), case: c.C.id.split('|')[0], key: c.key.split('|').slice(1, 3).join('|'), slice: c.n, op: s.v ? 'paint' : 'erase', label: s.v, pixels: s.ch.length});
  save(); panel();
}
function undoOne(from, to) {
  const ch = from.pop(); if (!ch) return; const back = [];
  for (let j = ch.length - 1; j >= 0; j--) {
    const c = ch[j], reg = Q.edits.get(c.key) || new Map(); Q.edits.set(c.key, reg);
    back.push({key: c.key, i: c.i, reg: reg.has(c.i) ? reg.get(c.i) : undefined, arrays: c.arrays, olds: c.arrays.map((L) => get(c.C, L, c.n, c.f, c.x, c.y)), C: c.C, n: c.n, f: c.f, x: c.x, y: c.y});
    c.arrays.forEach((L, k) => { if (c.olds[k] !== null && c.olds[k] !== undefined) put(c.C, L, c.n, c.f, c.x, c.y, c.olds[k]); });
    if (c.reg === undefined) reg.delete(c.i); else reg.set(c.i, c.reg);
  }
  to.push(back.reverse()); for (const C of new Set(ch.map((c) => c.C))) C.info.clear(); A.redraw(); save(); panel();
}
/* edits made with "all sequences" reach a sequence's map that loads later */
const seqLabels0 = Case.prototype.seqLabels;
Case.prototype.seqLabels = function (key) {
  const L = seqLabels0.call(this, key);
  if (L && !L.qa) { L.qa = true; replay(this, (k) => k.map === 'all' || k.map === L.key, [L]); }
  return L;
};
A.on('labels', (C) => { if (C && C.lab && !C.lab.qa) { C.lab.qa = true; replay(C.parent || C, (k) => C.isPlane ? k.map === C.p : k.map === 'all', [C.lab], C); } });
function replay(base, want, arrays, Cv) {
  let any = false;
  for (const [key, reg] of Q.edits) {
    const [cid, plane, map, n] = key.split('|'); if (cid !== base.id || !want({plane: plane, map: map})) continue;
    const C = Cv || base, f = plane === 'ax' ? 2 : (C.lab && C.lab.f) || 2, W = C.t.w * f;
    for (const [i, v] of reg) for (const L of arrays) put(C, L, +n, f, i % W, Math.floor(i / W), v);
    any = true;
  }
  if (any) { (Cv || base).info.clear(); A.redraw(); }
}

/* ------------------------------------------------------------------ pointer: paint, erase, pick (left button); the other buttons keep their tools */
let cur = null;
function vpOf(e) { const r = e.target.closest && e.target.closest('.vp'); return r && !(e.target.closest('.vp-bar')) ? A.VP[+r.dataset.i] : null; }
document.addEventListener('pointerdown', (e) => {
  const vp = vpOf(e); if (!vp || !Q.tool || e.button !== 0 || vp.kind() === '3d' || A.secret()) return;
  e.stopPropagation(); e.preventDefault(); A.setActive(vp.i);
  const p = vp.tileAt(e), t = target(vp);
  if (Q.tool === 'pick') { const id = p.C.idAt(vp.sl(p.C), p.x, p.y, vp.kind() === 'map' ? null : vp.kind()); if (id) { Q.label = id; panel(); } return; }
  if (!t) { A.fail(new Error(p.C instanceof A.Cut ? 'This plane is cut from the volume and cannot be painted on. Edit the axial slices.' : 'The labels of this viewport are still loading.')); return; }
  if (Q.tool === 'brush' && !Q.label) { A.fail(new Error('Choose the structure to paint first (QA bar, or the picker).')); return; }
  stroke = {ch: [], seen: new Set(), v: Q.tool === 'erase' ? 0 : Q.label}; cur = {vp: vp, t: t, last: [p.x, p.y], id: e.pointerId};
  try { vp.root.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  paint(t, p.x, p.y, stroke.v);
}, true);
document.addEventListener('pointermove', (e) => {
  const vp = cur ? cur.vp : vpOf(e); if (!vp || !Q.tool || vp.kind() === '3d') return;
  const p = vp.tileAt(e);
  if (cur && e.pointerId === cur.id) { e.stopPropagation(); line(cur.t, cur.last, [p.x, p.y], stroke.v); cur.last = [p.x, p.y]; }
  ring(vp, e);
}, true);
const up = (e) => { if (!cur || e.pointerId !== cur.id) return; e.stopPropagation(); try { cur.vp.root.releasePointerCapture(e.pointerId); } catch (err) { /* nothing held */ } cur = null; endStroke(); };
document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
/* the brush outline under the pointer */
function ring(vp, e) {
  if (Q.tool === 'pick') return; vp.overlay();
  const r0 = vp.root.getBoundingClientRect(), C = vp.cse(), X = vp.xf(C), g = vp.go, rr = Q.rmm / C.meta.grid.vx * X.s;
  g.save(); g.beginPath(); g.arc(e.clientX - r0.left, e.clientY - r0.top, Math.max(2, rr), 0, 6.2832);
  g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 3; g.stroke(); g.strokeStyle = Q.tool === 'erase' ? '#ff8a7a' : A.colour(C, C.names[Q.label] || ''); g.lineWidth = 1.4; g.stroke(); g.restore();
}

/* ------------------------------------------------------------------ export and import */
function rle(idx) { idx.sort((a, b) => a - b); const out = []; for (let j = 0; j < idx.length;) { let k = j; while (k + 1 < idx.length && idx[k + 1] === idx[k] + 1) k++; out.push(idx[j], k - j + 1); j = k + 1; } return out; }
function dump(full) {
  const edits = [];
  for (const [key, reg] of Q.edits) {
    if (!reg.size) continue; const [cid, plane, map, n] = key.split('|'), by = new Map();
    for (const [i, v] of reg) { if (!by.has(v)) by.set(v, []); by.get(v).push(i); }
    const C = S.index.find((c) => c.id === cid);
    for (const [v, idx] of by) edits.push({case: cid, plane: plane, map: map, slice: +n, factor: plane === 'ax' ? 2 : null, label: v, label_name: v ? (S.cur && S.cur.names[v]) || null : 'none (erased)', pixels: rle(idx)});
  }
  return {format: FMT, version: 1, reviewer: Q.reviewer, exported: now(), page: location.pathname, edits: edits, status: Q.status, notes: Q.notes, log: full ? Q.log : Q.log.slice(-500)};
}
function load(d, merge) {
  if (!d || d.format !== FMT) throw new Error('Not a QA file of this atlas.');
  if (!merge) { Q.edits.clear(); Q.notes = {}; Q.status = {}; Q.log = []; }
  for (const e of d.edits || []) {
    const key = e.case + '|' + e.plane + '|' + e.map + '|' + e.slice; let reg = Q.edits.get(key); if (!reg) Q.edits.set(key, reg = new Map());
    const r = e.pixels; for (let j = 0; j < r.length; j += 2) for (let i = r[j]; i < r[j] + r[j + 1]; i++) reg.set(i, e.label);
  }
  Object.assign(Q.notes, d.notes || {}); Object.assign(Q.status, d.status || {}); Q.log = Q.log.concat(d.log || []);
  if (d.reviewer && !Q.reviewer) Q.reviewer = d.reviewer;
}
function download() {
  if (!Q.reviewer.trim()) { $('qa-who').focus(); A.fail(new Error('Write your name (reviewer) before exporting.')); return; }
  const d = dump(true), b = new Blob([JSON.stringify(d, null, 1)], {type: 'application/json'}), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'atlas-qa-' + Q.reviewer.trim().replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-' + now().slice(0, 16).replace(/[:T]/g, '') + '.json';
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ------------------------------------------------------------------ slice status and notes */
const sliceKey = () => { const vp = A.VP[S.active], C = vp && vp.cse(); return C ? (C.parent || C).id + '|' + (C.isPlane ? C.p : 'ax') + '|' + vp.sl(C) : null; };
function setStatus(st) { const k = sliceKey(); if (!k) return; if (Q.status[k] && Q.status[k].s === st) delete Q.status[k]; else Q.status[k] = {s: st, by: Q.reviewer, time: now()}; save(); panel(); }

/* ------------------------------------------------------------------ the QA bar */
const bar = A.el('div', {id: 'qabar', role: 'toolbar', 'aria-label': 'Quality assurance of the labels'});
bar.innerHTML = '<span class="tl">QA</span>' +
  '<input id="qa-who" class="qa-in" placeholder="Reviewer (your name)" aria-label="Reviewer" size="16">' +
  '<div class="seg" role="group" aria-label="Editing tool"><button class="btn" data-qa="brush" title="Paint the chosen structure (B). Right-drag windows, middle-drag pans, the wheel scrolls.">Brush</button><button class="btn" data-qa="erase" title="Erase: no structure (U)">Eraser</button><button class="btn" data-qa="pick" title="Take the structure under the pointer as the one to paint (J)">Pick</button><button class="btn" data-qa="off" title="Stop editing: the usual tools (Esc)">Off</button></div>' +
  '<span class="qa-sw" id="qa-sw"></span><select id="qa-label" class="btn" aria-label="Structure to paint" title="Structure to paint"></select>' +
  '<label class="tog" title="Brush radius">Radius <input type="range" id="qa-r" min="0.2" max="4" step="0.1" value="0.8" aria-label="Brush radius (mm)"> <span id="qa-rv">0.8 mm</span></label>' +
  '<select id="qa-scope" class="btn" aria-label="Axial edits apply to" title="Axial edits apply to the map of this sequence only, or to every sequence (and the common map). Coronal and sagittal edits apply to the 3D map."><option value="seq">This sequence</option><option value="all">All sequences</option></select>' +
  '<button class="btn" id="qa-undo" title="Undo (Ctrl+Z)">Undo</button><button class="btn" id="qa-redo" title="Redo (Ctrl+Shift+Z)">Redo</button>' +
  '<span class="seg" role="group" aria-label="This slice"><button class="btn" id="qa-ok" title="Mark this slice (of the active viewport) as reviewed (Shift+R)">Slice OK</button><button class="btn" id="qa-bad" title="Mark this slice as to be redone (Shift+F)">Redo slice</button></span>' +
  '<input id="qa-note" class="qa-in" placeholder="Note on this slice" aria-label="Note on this slice" size="22">' +
  '<span id="qa-count" class="muted"></span>' +
  '<button class="btn" id="qa-export" title="Save the edits, statuses and notes as a file for the authors">Export</button>' +
  '<label class="btn" title="Load a QA file (to continue, or to see someone else\'s edits)">Import<input type="file" id="qa-import" accept=".json,application/json" hidden></label>' +
  '<button class="btn" id="qa-clear" title="Remove every edit, status and note kept in this browser">Clear</button>';
const bars = $('bars'); bars.append(bar);
function fillLabels() {
  const C = S.cur, sel = $('qa-label'); if (!C) return;
  const groups = {}; for (const id in C.names) { const g = C.meta.labels.groups[id] || 'other'; (groups[g] || (groups[g] = [])).push(+id); }
  sel.innerHTML = '<option value="0">Structure to paint…</option>' + Object.keys(groups).sort().map((g) => '<optgroup label="' + A.esc(A.groupName(g)) + '">' + groups[g].sort((a, b) => C.names[a].localeCompare(C.names[b])).map((id) => '<option value="' + id + '">' + A.esc(A.label(C.names[id])) + '</option>').join('') + '</optgroup>').join('');
  sel.value = String(Q.label || 0);
}
function panel() {
  bar.querySelectorAll('[data-qa]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.qa === 'off' ? !Q.tool : Q.tool === b.dataset.qa)));
  const C = S.cur; $('qa-label').value = String(Q.label || 0); $('qa-sw').style.background = C && Q.label ? A.colour(C, C.names[Q.label]) : 'transparent';
  $('qa-undo').disabled = !Q.undo.length; $('qa-redo').disabled = !Q.redo.length; $('qa-scope').value = Q.scope;
  const k = sliceKey(), st = k && Q.status[k]; $('qa-ok').setAttribute('aria-pressed', !!st && st.s === 'reviewed'); $('qa-bad').setAttribute('aria-pressed', !!st && st.s === 'redo');
  if (document.activeElement !== $('qa-note')) $('qa-note').value = (k && Q.notes[k] && Q.notes[k].text) || '';
  let px = 0; for (const r of Q.edits.values()) px += r.size;
  const rev = C ? Object.keys(Q.status).filter((x) => x.startsWith(C.id + '|ax|') && Q.status[x].s === 'reviewed').length : 0;
  $('qa-count').textContent = (C ? 'Axial slices reviewed here: ' + rev + '/' + C.nz + ' · ' : '') + 'edited pixels: ' + px;
  document.body.classList.toggle('qa-editing', !!Q.tool);
}
bar.querySelectorAll('[data-qa]').forEach((b) => b.addEventListener('click', () => { Q.tool = b.dataset.qa === 'off' ? null : b.dataset.qa; panel(); }));
$('qa-label').addEventListener('change', (e) => { Q.label = +e.target.value; if (Q.label && !Q.tool) Q.tool = 'brush'; panel(); });
$('qa-r').addEventListener('input', (e) => { Q.rmm = +e.target.value; $('qa-rv').textContent = Q.rmm.toFixed(1) + ' mm'; });
$('qa-scope').addEventListener('change', (e) => { Q.scope = e.target.value; });
$('qa-who').addEventListener('input', (e) => { Q.reviewer = e.target.value; save(); });
$('qa-undo').addEventListener('click', () => undoOne(Q.undo, Q.redo)); $('qa-redo').addEventListener('click', () => undoOne(Q.redo, Q.undo));
$('qa-ok').addEventListener('click', () => setStatus('reviewed')); $('qa-bad').addEventListener('click', () => setStatus('redo'));
$('qa-note').addEventListener('change', (e) => { const k = sliceKey(); if (!k) return; const t = e.target.value.trim(); if (t) Q.notes[k] = {text: t, by: Q.reviewer, time: now()}; else delete Q.notes[k]; save(); });
$('qa-export').addEventListener('click', download);
$('qa-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { load(JSON.parse(await f.text()), true); for (const C of [S.cur, S.cmp]) if (C) { if (C.lab) replay(C, (k) => k.map === 'all', [C.lab]); for (const s of AX_SEQ) if (C.slab && C.slab[s]) replay(C, (k) => k.map === 'all' || k.map === s, [C.slab[s]]); for (const p in C.pc || {}) if (C.pc[p].lab) replay(C, (k) => k.map === p, [C.pc[p].lab], C.pc[p]); } save(); panel(); }
  catch (err) { A.fail(err); }
  e.target.value = '';
});
$('qa-clear').addEventListener('click', () => { if (!window.confirm || window.confirm('Remove every edit, status and note kept in this browser? Export them first if you need them. The page reloads.')) { try { localStorage.removeItem(STORE); } catch (err) { /* nothing kept */ } location.reload(); } });
window.addEventListener('keydown', (e) => {
  const t = e.target.tagName; if (t === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox' || t === 'TEXTAREA' || t === 'SELECT') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undoOne(e.shiftKey ? Q.redo : Q.undo, e.shiftKey ? Q.undo : Q.redo); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(), m = {b: 'brush', u: 'erase', j: 'pick'}[k];
  if (m) { Q.tool = m; panel(); e.stopPropagation(); e.preventDefault(); }
  else if (e.key === 'Escape' && Q.tool) { Q.tool = null; panel(); e.stopPropagation(); }
  else if (e.shiftKey && k === 'r') { setStatus('reviewed'); e.stopPropagation(); e.preventDefault(); }
  else if (e.shiftKey && k === 'f') { setStatus('redo'); e.stopPropagation(); e.preventDefault(); }
}, true);
/* status of a slice on the viewports: a small mark at the top */
A.on('draw', () => {
  for (const i of A.visibleVps()) {
    const vp = A.VP[i], C = vp && vp.cse(); if (!C || vp.kind() === '3d' || !vp.w) continue;
    const k = (C.parent || C).id + '|' + (C.isPlane ? C.p : 'ax') + '|' + vp.sl(C), st = Q.status[k], nt = Q.notes[k];
    if (st || nt) A.halo(vp.g, (st ? (st.s === 'reviewed' ? '✓ reviewed' : '✗ to redo') : '') + (nt ? '  ✎ note' : ''), vp.w / 2, 26, st && st.s === 'redo' ? '#ff8a7a' : '#6fdc9a', 11.5, 'bold');
  }
});
A.on('case', () => { fillLabels(); panel(); });
A.on('active', panel); A.on('slice', panel); A.on('plane', panel);
try { const d = JSON.parse(localStorage.getItem(STORE) || 'null'); if (d) load(d, false); } catch (e) { /* nothing kept */ }
$('qa-who').value = Q.reviewer; panel();
A.qaDump = dump;                       /* for the tests */
})();
