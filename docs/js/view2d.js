/* Slice viewports: images, label overlays, the anatomy map, linked or separate slice, zoom and pan, window and
   level, the overlay text of a workstation, distance measurement and the linked cursor. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$;
const FONT = 'Arial, Helvetica, sans-serif', BG = '#0b0c0e', RULER = '#5CE1FF';      /* RULER: what the reader measured, in a colour that no label has */
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
const VP = A.VP = [];

/* text with a thin dark halo instead of a box */
function halo(g, text, x, y, color, size, weight, align) {
  g.font = (weight || 'bold') + ' ' + (size || 11) + 'px ' + FONT; g.textAlign = align || 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.88)'; g.strokeText(text, x, y);
  g.fillStyle = color || '#ffffff'; g.fillText(text, x, y);
}
A.halo = halo;
/* true while a test question is open: nothing may give the answer away */
A.secret = () => S.mode === 'test' && S.quiz && S.quiz.q && !S.quiz.q.answered;
A.isSeq = (k) => k !== 'map' && k !== '3d';
A.compact = () => document.body.classList.contains('compact');
/* on a small screen the panel is a drawer that takes the lower half */
A.drawerOpen = () => A.compact() && !document.body.classList.contains('noside');
/* names of what a viewport can show: full, or short for small screens */
A.kindLabel = (k, short) => k === 'map' ? (short ? 'Map' : 'Anatomy map') : k === '3d' ? (short ? '3D' : '3D reconstruction') : (short ? A.seq(k).short || A.seq(k).name : A.seq(k).name);
const SERIES = 'text/x-atlas-series';

function Viewport(i) {
  this.i = i; this.w = 0; this.h = 0; this.ptrs = new Map(); this.drag = null; this.pinch = null; this.lastTap = null;
  this.root = A.el('div', {class: 'vp', 'data-i': i});
  this.cv = A.el('canvas', {class: 'vp-img'}); this.ov = A.el('canvas', {class: 'vp-ov'});
  this.host3d = A.el('div', {class: 'vp-3d'});
  this.bar = A.el('div', {class: 'vp-bar'});
  this.kindw = A.el('span', {class: 'vp-kindw'});
  this.sel = A.el('select', {class: 'vp-kind', 'aria-label': 'What this viewport shows', title: 'What this viewport shows'});
  this.extra = A.el('span', {class: 'vp-extra'});
  this.note = A.el('div', {class: 'vp-note'});
  this.psel = A.el('select', {class: 'vp-plane', 'aria-label': 'Plane', title: 'Plane: axial slices, or coronal and sagittal reformats of the 3D sequences'});
  this.planew = A.el('span', {class: 'vp-kindw vp-planew'}); this.planew.append(this.psel);
  this.fsel = A.el('select', {class: 'vp-plane', 'aria-label': 'Slices of the 3D series', title: '3D series: every plane of 0.5 mm, or the mean over the 2.5 mm of each T1 slice (less noise)'}, '<option value="fine">0.5 mm</option><option value="mean">2.5 mm mean</option>');
  this.finew = A.el('span', {class: 'vp-kindw vp-planew'}); this.finew.append(this.fsel);
  this.kindw.append(this.sel); this.bar.append(this.kindw, this.planew, this.finew, this.extra);
  this.root.append(this.cv, this.ov, this.host3d, this.bar, this.note);
  this.g = this.cv.getContext('2d'); this.go = this.ov.getContext('2d');
  this.sel.addEventListener('change', () => { A.setActive(this.i); A.setKind(this.i, this.sel.value); });
  this.psel.addEventListener('change', () => { A.setActive(this.i); A.setPlane(this.i, this.psel.value); });
  this.fsel.addEventListener('change', () => { A.setActive(this.i); A.setFine(this.fsel.value === 'fine'); });
  const r = this.root;
  r.addEventListener('pointerdown', (e) => this.down(e));
  r.addEventListener('pointermove', (e) => this.move(e));
  r.addEventListener('pointerup', (e) => this.up(e));
  r.addEventListener('pointercancel', (e) => this.up(e, true));
  r.addEventListener('pointerleave', () => { if (!this.drag) this.leave(); });
  r.addEventListener('wheel', (e) => this.wheel(e), {passive: false});
  r.addEventListener('dblclick', (e) => {
    if (this.isControl(e.target) || this.kind() === '3d' || S.tool === 'measure' || performance.now() - (A.lastDoubleTap || 0) < 600) return;
    A.enlarge(this.i);
  });
  r.addEventListener('contextmenu', (e) => e.preventDefault());
  /* a series dragged from the series bar onto this viewport */
  const ok = (e) => e.dataTransfer && [...e.dataTransfer.types].indexOf(SERIES) >= 0;
  r.addEventListener('dragover', (e) => { if (!ok(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; r.classList.add('drop'); });
  r.addEventListener('dragleave', (e) => { if (!r.contains(e.relatedTarget)) r.classList.remove('drop'); });
  r.addEventListener('drop', (e) => {
    r.classList.remove('drop'); if (!ok(e)) return; e.preventDefault();
    const k = e.dataTransfer.getData(SERIES), C = A.caseOf(this.side());
    if (C && (k === 'map' || k === '3d' || C.has(k))) { A.setActive(this.i); A.setKind(this.i, k); }
  });
}
const P = Viewport.prototype;
P.kind = function () { return S.vps[this.i]; };
/* the examination or reformat stack shown, its slice, its plane and its view (zoom and pan) */
P.cse = function () { return A.vpCase(this.i); };
P.sl = function (C) { return A.vpN(C, this.i); };
P.plane = function () { const C = this.cse(); return C && C.isPlane ? C.p : 'ax'; };
P.view = function () { const p = this.plane(); return p === 'ax' ? A.viewOf(this.i) : A.planeView(p); };
P.side = function () { return S.sides[this.i]; };
P.isControl = function (t) { return !!(t && t.closest && t.closest('.vp-bar')); };
P.fillKinds = function () {
  const C = A.caseOf(this.side()); if (!C) return;
  const sh = A.compact();
  let h = '<optgroup label="Sequences">';
  for (const s of C.meta.sequences) h += '<option value="' + s.key + '">' + A.esc(A.kindLabel(s.key, sh)) + '</option>';
  h += '</optgroup><optgroup label="Reconstructions"><option value="map">' + A.kindLabel('map', sh) + '</option><option value="3d">' + A.kindLabel('3d', sh || this.kind() === '3d') + '</option></optgroup>';
  this.sel.innerHTML = h; this.sel.value = this.kind();
  if (this.sel.value !== this.kind()) { S.vps[this.i] = 'T1'; this.sel.value = 'T1'; }
  A.fitSelect(this.sel, 'bold 12px ' + FONT, 19);
  const k = this.kind(), mp = C.hasPlanes() && (k === 'map' || C.planeSeqs().indexOf(k) >= 0);
  this.planew.hidden = (!mp || sh) && S.vplane[this.i] === 'ax' || k === '3d';      /* reformats: on a computer (a phone keeps the bar on one line) */
  this.psel.innerHTML = A.PLANES.map((p) => '<option value="' + p + '"' + (p !== 'ax' && !mp ? ' disabled' : '') + '>' + (sh ? A.PLANE_SHORT[p] : A.PLANE_NAMES[p]) + '</option>').join('');
  this.psel.value = S.vplane[this.i] || 'ax'; A.fitSelect(this.psel, '12px ' + FONT, 22);
  this.fineSwitch();
};
/* the switch between the planes and the averaged slices, on an axial image of a 3D series that has both */
P.fineSwitch = function () {
  const C = A.caseOf(this.side()); if (!C) return;
  this.finew.hidden = !C.hasVol(this.kind()) || S.vplane[this.i] !== 'ax' || A.slicesOnly(); this.fsel.value = S.fine ? 'fine' : 'mean'; A.fitSelect(this.fsel, '12px ' + FONT, 22);
};
A.on('mode', () => VP.forEach((v) => v.fineSwitch()));
/* a menu as wide as the text it shows (not as its longest choice), so that it reads as overlay text */
let fitG = null;
A.fitSelect = function (sel, font, extra) {
  if (!fitG) fitG = document.createElement('canvas').getContext('2d');
  const o = sel.options[sel.selectedIndex]; fitG.font = font;
  sel.style.width = Math.ceil(fitG.measureText(o ? o.textContent : '').width + extra) + 'px';
};
P.size = function () {
  const w = this.root.clientWidth, h = this.root.clientHeight, d = dpr();
  if (!w || !h) return false;
  this.w = w; this.h = h;
  for (const c of [this.cv, this.ov]) if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  return true;
};
/* tile pixels to viewport pixels: X = ox + x * s */
P.xf = function (C) {
  const f = C.meta.fit, v = this.view(), s = Math.min(this.w / ((f[2] - f[0]) * 1.04), this.h / ((f[3] - f[1]) * 1.04)) * v.z;
  const k = S.track && !C.isPlane ? C.course(S.track) : null, c = k ? k[this.sl(C)] : [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2];      /* a structure that is followed stays in the centre */
  return {s: s, ox: this.w / 2 - (c[0] + v.dx) * s, oy: this.h / 2 - (c[1] + v.dy) * s};
};
P.tileAt = function (e) {
  const C = this.cse(), r = this.root.getBoundingClientRect(), X = this.xf(C);
  return {C: C, px: e.clientX - r.left, py: e.clientY - r.top, x: (e.clientX - r.left - X.ox) / X.s, y: (e.clientY - r.top - X.oy) / X.s};
};
P.nameAt = function (p) { const t = this.tagAt(p.px, p.py); if (t) return t; const k = this.kind(), id = p.C.idAt(this.sl(p.C), p.x, p.y, k === 'map' ? null : k); return id ? p.C.names[id] : null; };

/* ------------------------------------------------------------------ drawing */
function shown(vp, s) {            /* is this structure drawn as a label in this viewport now? */
  if (A.secret() || S.peek && vp.kind() !== 'map') return false;
  if (S.mode === 'demand') return S.revealed.has(s.name);
  if (vp.kind() === 'map') return true;
  return S.labels !== 'off' && onImage(vp, s);
}
/* fat and skin are not outlined on the images (the fat is what separates the structures), nor the tissues switched off */
/* tissue between the structures: named when it is pointed at, without an outline of its own */
const BACK = ['fat', 'skin', 'joint and sheath', 'connective tissue', 'other', ''];
function onImage(vp, s) { const C = vp.cse(), g = A.groupOf(C, s.name); return BACK.indexOf(g) < 0 && !S.hidden2d.has(A.tissueOf(C, s.name));
}
P.draw = function () {
  const k = this.kind(), C = this.cse();
  this.root.classList.toggle('is3d', k === '3d'); this.root.classList.toggle('active', S.active === this.i);
  if (!C || k === '3d' || !this.size()) return;
  this.wait = !C.isPlane && A.fineLoad(C.parent || C, k);
  const g = this.g, d = dpr(), n = this.sl(C), X = this.xf(C), I = C.sliceInfo(n, k === 'map' ? null : k), t = C.t, map = k === 'map';
  g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = 1; g.fillStyle = map ? BG : '#000'; g.fillRect(0, 0, this.w, this.h);
  let msg = '';
  if (!map) {
    if (!C.has(k)) msg = 'This examination has no ' + A.seq(k).name + '.';
    else { const tc = C.tileCanvas(k, n); if (tc) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; const a = tc.at || [0, 0, t.w, t.h]; g.drawImage(tc, X.ox + a[0] * X.s, X.oy + a[1] * X.s, a[2] * X.s, a[3] * X.s); } else msg = 'Loading the images…'; }
  }
  if (I) {
    g.save(); g.translate(X.ox, X.oy); g.scale(X.s, X.s); g.lineJoin = 'round'; g.lineCap = 'round';
    const mode = map ? 'solid' : S.mode === 'demand' ? 'line' : S.labels;
    for (const s of I.items) {
      if (!shown(this, s)) continue;
      const col = A.colour(C, s.name);
      if (mode === 'solid') { g.globalAlpha = 1; g.fillStyle = col; g.fill(s.path, 'evenodd'); g.strokeStyle = BG; g.lineWidth = 0.8 / X.s; g.stroke(s.path); }
      else if (mode === 'fill') { g.globalAlpha = S.opacity; g.fillStyle = col; g.fill(s.path, 'evenodd'); g.globalAlpha = Math.min(1, S.opacity + 0.4); g.strokeStyle = col; g.lineWidth = 1 / X.s; g.stroke(s.path); }
      else { g.globalAlpha = 0.4; g.strokeStyle = '#000'; g.lineWidth = 2.6 / X.s; g.stroke(s.path); g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 1.2 / X.s; g.stroke(s.path); }
    }
    g.globalAlpha = 1;
    /* outline of the median nerve of this level */
    const L = C.levelBySlice[n];
    if (L && S.nerveOutline && !S.peek && !map && !A.secret() && S.mode !== 'demand') {
      /* the measured outline belongs to T2-FS-TSE (and the diffusion maps drawn with its labels); every other sequence shows the nerve as fitted to it */
      const own = (C.meta.labels.per_sequence && !['T2FS', 'b800', 'FA', 'MD', 'DEC'].includes(k)) ? I.byName['median nerve (outlines)'] : null;
      const np = own ? own.path : null;
      if (!np) { g.beginPath(); L.outline.forEach((p, j) => { j ? g.lineTo(p[0] + 0.5, p[1] + 0.5) : g.moveTo(p[0] + 0.5, p[1] + 0.5); }); g.closePath(); }
      g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 3.2 / X.s; np ? g.stroke(np) : g.stroke(); g.strokeStyle = '#ffd21f'; g.lineWidth = 1.5 / X.s; np ? g.stroke(np) : g.stroke();
    }
    /* the structure of an open "name it" question */
    const q = S.quiz && S.quiz.q;
    if (A.secret() && q.type === 'name' && I.byName[q.name] && !map) outline(g, I.byName[q.name].path, X, '#7fd4ff');
    /* the selected structure: an outline without a fill, so that its signal stays as it is */
    const sel = S.sel && !A.secret() && !S.peek ? I.byName[S.sel] : null;
    if (sel) outline(g, sel.path, X, '#ffffff');
    g.restore();
    if (A.secret() && q.type === 'name' && I.byName[q.name] && !map) { const s = I.byName[q.name]; ring(g, X.ox + s.ax * X.s, X.oy + s.ay * X.s, Math.max(18, (Math.max(s.x1 - s.x0, s.y1 - s.y0) / 2 + 5) * X.s), '#7fd4ff'); }
    this.corners(g, C, n, k, map);
    if (!A.secret() && (map || !S.peek)) this.tags(g, C, I, X, map); else { this.tagged = []; this.tagKey = ''; }
    if (map && A.secret()) msg = 'The anatomy map is hidden while a question is open.';
    else if (map && S.mode === 'demand' && !S.revealed.size) msg = 'Click a structure on an image: it is revealed here.';
  } else { msg = msg || 'Loading the labels…'; this.corners(g, C, n, k, map); this.tagged = []; this.tagKey = ''; }
  if (!C.isPlane && A.planeOf(this.i) !== 'ax') halo(g, A.isSeq(k) ? A.seq(k).name + ': axial only (2D diffusion slices, no reformat)' : 'Axial only', this.w / 2, 40, '#ffd98a', 11.5, 'normal');
  else if (k === 'DEC' && !msg && this.w > 230) {   /* what the colours of the direction map mean */
    const W = [['radial–ulnar', '#ff7a6a'], ['palmar–dorsal', '#6be06b'], ['proximal–distal', '#8fabff']]; g.font = 'normal 10.5px ' + FONT; const L = W.map((q) => g.measureText(q[0]).width + 12); let x = (this.w - L[0] - L[1] - L[2] + 12) / 2;
    W.forEach((q, i) => { halo(g, q[0], x, 40, q[1], 10.5, 'normal', 'left'); x += L[i]; });
  }
  if (msg) halo(g, msg, this.w / 2, this.h / 2, '#c9ced4', 13, 'normal');
  this.overlay();
};
function outline(g, path, X, color) {
  g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 3.4 / X.s; g.stroke(path); g.strokeStyle = color; g.lineWidth = 1.6 / X.s; g.stroke(path);
}
function ring(g, x, y, r, color) {
  g.save(); g.setLineDash([5, 4]); g.beginPath(); g.arc(x, y, r, 0, 6.2832);
  g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 3.4; g.stroke(); g.strokeStyle = color; g.lineWidth = 1.4; g.stroke(); g.restore();
}
/* the examination, in lines from the top: as long as fits beside the name of the viewport (form 0 to 2). Side by side it is first of all the one before or after release.
   The slices of left wrists are shown mirrored (thumb side on the left, as in a right wrist), and say so */
A.examText = function (C, form) {
  const m = C.meta, side = (m.side === 'R' ? 'right' : 'left') + ' wrist' + (m.mirrored ? ' (mirrored)' : ''), later = form === 0 && m.months ? ' (' + m.months + ' months later)' : '';
  if (form === 2) return 'Pt ' + m.patient + ' · ' + m.side + (m.mirrored ? ' (mirrored)' : '') + ' · ex ' + m.examination;
  return 'Patient ' + m.patient + ', ' + side + ', exam ' + m.examination + later;
};
A.pairText = function (C) {
  const m = C.meta, o = (C === S.cmp ? S.cur : S.cmp).meta, later = m.months > o.months ? ', ' + (m.months - o.months) + ' months later' : '';
  return (m.postop || o.postop ? (m.postop ? 'After release' : 'Before release') : 'Examination ' + m.examination) + later;
};
/* position of a slice: distance from the level of the pisiform, and the landmark it shows */
A.posText = function (C, n) {
  const L = C.meta.landmarks, mm = C.mm(n), at = n === L.pisiform ? 'pisiform' : n === L.hamate ? 'hamate' : n === L.druj ? 'DRUJ' : '';
  return (mm < 0 ? '−' : '+') + Math.abs(mm).toFixed(1) + ' mm' + (at ? ', ' + at : '');
};
/* workstation overlay: the four corners and the orientation on the edges, flat text without boxes. this.boxes: where text stands, so that the names keep away from it */
P.corners = function (g, C, n, k, map) {
  const w = this.w, h = this.h, B = C.parent || C, small = A.compact() || w < 300, fs = small ? 10.5 : 12, lh = fs + 3, pad = small ? 5 : 7;
  const ink = 'rgba(236,239,242,0.95)', dim = 'rgba(236,239,242,0.68)', top = pad + fs / 2 + 2, bot = h - pad - fs / 2, menus = this.kindw.offsetWidth + this.planew.offsetWidth + this.finew.offsetWidth + (small ? 8 : 14);
  this.boxes = [[0, 0, menus, 26]];
  g.font = 'normal ' + fs + 'px ' + FONT;
  const len = (t) => g.measureText(t).width, put = (t, x, y, col, al, wt) => { if (!t) return; halo(g, t, x, y, col, fs, wt || 'normal', al); const l = len(t), x0 = al === 'left' ? x : al === 'right' ? x - l : x - l / 2; this.boxes.push([x0 - 3, y - lh / 2, x0 + l + 3, y + lh / 2]); };
  const o = C.meta.orient, word = {palmar: 'palmar', dorsal: 'dorsal', radial: 'radial', ulnar: 'ulnar'};
  let up = o.palmar === 'top' ? 'palmar' : 'dorsal', left = o.radial === 'left' ? 'radial' : 'ulnar';
  const opp = {palmar: 'dorsal', dorsal: 'palmar', radial: 'ulnar', ulnar: 'radial'};
  if (C.isPlane) { const pw = A.planeWords(C, C.p); word.u = pw.up; word.d = pw.down; word.l = pw.left; word.r = pw.right; up = 'u'; left = 'l'; opp.u = 'd'; opp.l = 'r'; }
  /* top right: the examination, as long as there is room beside the menus and the orientation, else a line lower. Side by side: before or after release, and the wrist under it */
  const upLow = menus > w / 2 - len(word[up]) / 2 - 4, room = w - pad - (upLow ? menus : w / 2 + len(word[up]) / 2 + 8), col = S.cmp ? (B === A.pairOrder()[0] ? '#bfe0ff' : '#ffd98a') : ink, forms = [0, 1, 2].map((f) => A.examText(C, f));
  if (S.cmp) { const t = A.pairText(B), y = len(t) > room ? top + lh : top; put(t, w - pad, y, col, 'right', 'bold'); put(forms.slice(1).find((x) => len(x) < w / 2 - len(word[up]) / 2 - 12) || forms[2].replace(' (mirrored)', ''), w - pad, y + lh, col, 'right'); }
  else { const t = forms.find((x) => len(x) <= room); if (t) put(t, w - pad, top, col, 'right'); else { put(forms[2].replace(' (mirrored)', ''), w - pad, top + lh, col, 'right'); if (C.meta.mirrored) put('mirrored', w - pad, top + 2 * lh, col, 'right'); } }
  put(word[up], w / 2, upLow ? top + lh + 4 : top, dim, 'center');      /* a line lower where the menus reach the middle */
  /* bottom left: image number and position, above them how the image differs from the position of the others; bottom right: window, level and zoom */
  const pos = C.isPlane ? A.PLANE_NAMES[C.p] + ' ' + (n * C.meta.grid.dz).toFixed(C.meta.grid.dz < 1 ? 1 : 0) + ' mm' : A.posText(C, n), wl = !map && C.has(k) ? A.wl(k) : null, wlt = wl ? 'W ' + Math.round(wl.w) + '  L ' + Math.round(wl.c) + (wl.inv ? '  inv' : '') : '';
  const im = 'Im ' + (n + 1) + '/' + C.nz + (C.isFine ? ', ' + C.meta.grid.dz + ' mm' : !map && !C.isPlane && C.hasVol(k) ? ', 2.5 mm mean' : ''), note = this.aside(C, n, k, map, small, len), Lt = [pos, im, note], Rt = [(small ? '' : 'Zoom ') + this.view().z.toFixed(1) + '×', wlt, ''];
  Lt.forEach((t, i) => put(t, pad, bot - i * lh, i === 2 ? '#ffd98a' : ink, 'left')); Rt.forEach((t, i) => put(t, w - pad, bot - i * lh, ink, 'right'));
  /* the word at the bottom goes up as many lines as the corner text reaches the middle */
  const half = (w - len(word[opp[up]])) / 2 - 6, r = [0, 1, 2].findIndex((i) => pad + len(Lt[i]) < half && pad + len(Rt[i]) < half);
  put(word[opp[up]], w / 2, bot - (r < 0 ? 3 : r) * lh, dim, 'center');
  put(word[left], pad, h / 2, dim, 'left'); put(word[opp[left]], w - pad, h / 2, dim, 'right');
  /* the results of the reader's measurements, in the margin under the menus */
  this.own(C, n).forEach((r, i, all) => put((all.length > 1 ? (i + 1) + ':  ' : '') + A.measured(C, r), pad, 30 + (i + 0.5) * lh, RULER, 'left', 'bold'));
};
/* how the image differs from the position that the viewports share: the acquired slice nearest to a plane of a 3D series lies up to 1.5 mm away; and
   a sequence whose slices were not taken at the level of the T1 slices says so (the same structure then looks a little different) */
P.aside = function (C, n, k, map, small, len) {
  const B = C.parent || C, L = !map && !C.isPlane && B.meta.level && B.meta.level[k], lv = L ? L[C.isFine ? Math.round(n / C.k) : n] : 0, off = C.isPlane || C.isFine ? 0 : (n - A.posOf(C, this.i)) * C.meta.grid.dz, way = (d) => d > 0 ? 'distal' : 'proximal';
  if (Math.abs(off) > 0.2) { const t = Math.abs(off + lv).toFixed(1) + ' mm ' + way(off + lv), s = (map ? 'Slice ' : A.kindLabel(k, true) + ' slice ') + (n + 1) + ', ' + t; return len(s) < this.w * 0.62 ? s : t; }
  if (this.wait) return small ? 'Loading 0.5 mm…' : 'Loading the 0.5-mm planes…';
  return Math.abs(lv) >= 0.7 ? Math.abs(lv).toFixed(1) + ' mm ' + way(lv) + (small ? '' : ' to the T1 slice') : '';
};
/* names on the image, as in a printed atlas. Inside an outline stand only the names of bones and muscles that have room for them; every other name
   stands in the margin beside the limb, with a fine line to its structure, or, enlarged, right beside its outline. Nerves, arteries and tendons are
   kept free: no name covers the median nerve, and the others only where there is no other place. No two names touch. */
P.tight = function () { return this.w < 340 || this.h < 300 || A.compact(); };      /* a small viewport: smaller names, closer together */
P.tags = function (g, C, I, X, map) {
  const key = [C.id, I.n, this.kind(), this.w, this.h, X.ox.toFixed(1), X.oy.toFixed(1), X.s.toFixed(3), S.sel, S.mode, S.tags, S.revealed.size, S.colourBy, [...S.hidden2d], I.items.length, this.boxes.length, this.boxes.flat().map(Math.round)].join('|');
  if (this.tagKey !== key) { this.tagKey = key; this.tagged = this.place(g, C, I, X, map); }
  const fs = this.tight() ? 10 : 11.5;
  for (const b of this.tagged) if (b.lx !== undefined) lead(g, b, 'rgba(236,233,224,.62)', 0.9); else if (b.tick) tick(g, b.tick, b.sel ? '#ffffff' : light(b.col));      /* the lines lie under every name */
  for (const b of this.tagged) { if (b.gone) halo(g, b.txt, b.tx, b.ty, 'rgba(236,239,242,0.68)', fs, 'normal'); else if (b.sel) halo(g, b.txt, b.tx, b.ty, '#ffffff', 12); else if (b.ex !== undefined) halo(g, b.txt, b.ex, b.ty, light(b.col), fs, 'normal', b.right ? 'left' : 'right'); else halo(g, b.txt, b.tx, b.ty, map ? '#ffffff' : light(b.col), fs, 'bold'); }
};
const MN = 'median nerve (outlines)', RANK = {nerve: 6, artery: 5, 'flexor tendon': 5, 'extensor tendon': 4, bone: 4, muscle: 3, vein: 2};
const touch = (a, b, p) => a[0] - p < b[2] && a[2] + p > b[0] && a[1] - p < b[3] && a[3] + p > b[1];
/* does the line from (x0, y0) to (x1, y1) run through box b? */
function through(x0, y0, x1, y1, b) {
  if (x0 < b[0] && x1 < b[0] || x0 > b[2] && x1 > b[2] || y0 < b[1] && y1 < b[1] || y0 > b[3] && y1 > b[3]) return false;
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - b[0]], [dx, b[2] - x0], [-dy, y0 - b[1]], [dy, b[3] - y0]]) { if (!p) { if (q < 0) return false; } else { const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } } }
  return true;
}
/* where each name stands. A name: {name, col, x, y (its structure), txt, tw, tx, ty, box}; in the margin also {lx, ex, right}: where its line begins, where the text begins, the side */
P.place = function (g, C, I, X, map, out) {
  const small = this.tight(), fs = small ? 10 : 11.5, lh = fs + (small ? 2 : 3.5), w = this.w, h = this.h, T = [], taken = this.boxes.slice(), font = (k) => { g.font = k + ' ' + fs + 'px ' + FONT; };
  const few = !map && S.mode !== 'demand' && w < 620 && this.view().z < 1.5, tiny = !map && S.mode !== 'demand' && (w < 240 || h < 150), near = !map && X.s * C.meta.grid.vx > 0 && this.view().z >= 3, group = (s) => A.groupOf(C, s.name);
  /* what a name would hide */
  const W = new Float64Array(256), m = I.m; for (const s of I.items) { const q = group(s); W[s.id] = s.name === MN ? 1000 : q === 'nerve' || q === 'artery' ? 60 : /tendon/.test(q) ? 20 : 0; }
  const idOf = (x, y) => { const u = Math.floor(((x - X.ox) / X.s - m[1]) / m[0]), v = Math.floor(((y - X.oy) / X.s - m[3]) / m[2]); return u < 0 || v < 0 || u >= I.w || v >= I.h ? 0 : I.ids[v * I.w + u]; };
  const sk = I.byName.skin, limb = sk && [X.ox + sk.x0 * X.s, X.oy + sk.y0 * X.s, X.ox + (sk.x1 + 1) * X.s, X.oy + (sk.y1 + 1) * X.s];
  const hides = (b) => { let c = 0; if (!map && (!limb || touch(b, limb, 0))) for (let y = b[1] + 1; y < b[3]; y += 3) for (let x = b[0] + 1; x < b[2]; x += 3) c += W[idOf(x, y)]; return c; };
  const free = (b) => b[0] > 1 && b[1] > 1 && b[2] < w - 1 && b[3] < h - 1 && !taken.some((q) => touch(b, q, 1)), put = (b, x, y, th) => { b.tx = x; b.ty = y; b.box = [x - b.tw / 2 - 2, y - th / 2, x + b.tw / 2 + 2, y + th / 2]; taken.push(b.box); T.push(b); };
  /* the place right beside an outline that hides least, up to far pixels from it */
  const beside = (s, tw, th, far) => {
    const x0 = X.ox + s.x0 * X.s, y0 = X.oy + s.y0 * X.s, x1 = X.ox + (s.x1 + 1) * X.s, y1 = X.oy + (s.y1 + 1) * X.s, cx = (Math.max(x0, 0) + Math.min(x1, w)) / 2, cy = (Math.max(y0, 0) + Math.min(y1, h)) / 2, a = tw / 2 + 2, b = th / 2; let best = null;
    for (let d = 3; d <= far; d += 5) for (const [x, y] of [[cx, y0 - d - b], [cx, y1 + d + b], [x1 + d + a, cy], [x0 - d - a, cy], [x1 + d + a, y0], [x1 + d + a, y1], [x0 - d - a, y0], [x0 - d - a, y1]]) { const q = [x - a, y - b, x + a, y + b]; if (!free(q)) continue; const c = hides(q) + 2 * d; if (!best || c < best.c) best = {c: c, x: x, y: y}; }
    return best;
  };
  /* the place inside an outline that is nearest to its innermost point, holds the whole name, and passes the test good */
  const spot = (s, b, good) => {
    const x0 = X.ox + s.x0 * X.s + b.tw / 2, x1 = X.ox + (s.x1 + 1) * X.s - b.tw / 2, y0 = X.oy + s.y0 * X.s + fs / 2, y1 = X.oy + (s.y1 + 1) * X.s - fs / 2, ax = X.ox + s.ax * X.s, ay = X.oy + s.ay * X.s, P = [[ax, ay]]; if (x1 < x0 || y1 < y0) return null;
    for (let y = Math.max(y0, 0); y <= Math.min(y1, h); y += 5) for (let x = Math.max(x0, 0); x <= Math.min(x1, w); x += 5) P.push([x, y]);
    P.sort((p, q) => Math.hypot(p[0] - ax, (p[1] - ay) * 1.6) - Math.hypot(q[0] - ax, (q[1] - ay) * 1.6));
    return P.find(([x, y]) => { for (let v = 0; v <= 3; v++) for (let u = 0; u <= 8; u++) if (idOf(x + b.tw * (u / 8 - 0.5), y + fs * (v / 3 - 0.5)) !== s.id) return false; const q = [x - b.tw / 2 - 2, y - lh / 2, x + b.tw / 2 + 2, y + lh / 2]; return free(q) && (!good || good(q)); }) || null;
  };
  /* a short line from a name beside an outline to the nearest part of its structure, so that it cannot be taken for the neighbour's */
  const mark = (b, s) => {
    const [x0, y0, x1, y1] = b.box;
    for (let r = 2; r <= 60; r += 2) {
      let z = null, best = 1e9; const at = (x, y) => { if (idOf(x, y) !== s.id) return; const d = Math.hypot(x - b.tx, y - b.ty); if (d < best) { best = d; z = [x, y]; } };
      for (let x = x0 - r; x <= x1 + r; x += 3) { at(x, y0 - r); at(x, y1 + r); } for (let y = y0 - r; y <= y1 + r; y += 3) { at(x0 - r, y); at(x1 + r, y); }
      if (!z) continue; const a = [A.clamp(z[0], x0 + 3, x1 - 3), A.clamp(z[1], y0, y1)], d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1; if (r > 3) b.tick = [a, [z[0] + (z[0] - a[0]) / d * 2, z[1] + (z[1] - a[1]) / d * 2]]; return;
    }
  };
  /* the selected structure carries its whole name, if it is in the picture */
  const sel = S.sel && !A.secret() && S.mode !== 'test' && !S.peek ? I.byName[S.sel] : null;
  if (sel && X.ox + (sel.x1 + 1) * X.s > 0 && X.ox + sel.x0 * X.s < w && X.oy + (sel.y1 + 1) * X.s > 0 && X.oy + sel.y0 * X.s < h) {
    g.font = 'bold 12px ' + FONT; const b = {name: sel.name, sel: true, txt: w < 420 ? A.medium(sel.name) : A.label(sel.name)}; b.tw = g.measureText(b.txt).width; const q = beside(sel, b.tw, 15, 48); if (q) { put(b, q.x, q.y, 15); mark(b, sel); }
  }
  if (!map && !S.tags && S.mode !== 'demand') return T;
  const L = limb ? limb[0] : w * 0.2, R = limb ? limb[2] : w * 0.8, mid = (Math.max(0, L) + Math.min(w, R)) / 2, side = [[], []], inner = []; let gone = 0;
  /* the tendons to the fingers are FDS2 to FDS5 on every image; in a small viewport those of the four fingers share one name, and the small ligaments go without */
  const short = (n) => few ? A.short(n).replace(/^(FDS|FDP|ED)3$/, '$1') : A.short(n), long = (n) => /digitorum/.test(n) && A.groupOf(C, n) !== 'muscle' ? short(n) : A.medium(n);
  for (const s of I.items) {
    if (few && (/^(flexor digitorum|extensor digitorum).*, (index|ring|little)/.test(s.name) || /ligament|fibrocartilage|veins|palmaris brevis/.test(s.name) && s.name !== RETI)) continue;
    if (S.mode === 'demand' ? !shown(this, s) : BACK.indexOf(group(s)) >= 0 || !map && S.hidden2d.has(A.tissueOf(C, s.name))) continue;
    if (s.name === S.sel && !map || tiny && group(s) !== 'nerve' && group(s) !== 'artery') continue;      /* in a very small image only nerves and arteries have a name */
    const x = X.ox + s.ax * X.s, y = X.oy + s.ay * X.s, rp = s.r * X.s, b = {name: s.name, col: A.colour(C, s.name), x: x, y: y, rank: RANK[group(s)] || 1}; if (!short(s.name) || x < 4 || y < 4 || x > w - 4 || y > h - 4 || s.area < 0.5 || !map && this.boxes.some((q) => touch([x, y, x, y], q, 0))) continue;
    font('bold');
    if (map) { const full = A.medium(s.name), wide = g.measureText(full).width; b.txt = rp > fs * 1.2 && wide < rp * 2.1 ? full : short(s.name); b.tw = g.measureText(b.txt).width; if (rp > fs * 0.62 && b.tw < rp * 2.7 && free([x - b.tw / 2 - 2, y - lh / 2, x + b.tw / 2 + 2, y + lh / 2])) { put(b, x, y, lh); continue; } }
    else if ((group(s) === 'bone' || group(s) === 'muscle') && !(out && out.has(s.name))) {
      /* a whole name inside the outline (a small viewport: the short one) */
      let q = null; for (const t of few ? [A.medium(s.name), short(s.name)] : [A.medium(s.name)]) { b.txt = t; b.tw = g.measureText(t).width; q = spot(s, b); if (q) break; }
      if (q) { put(b, q[0], q[1], lh); inner.push([b, s]); continue; }
    }
    side[x < mid ? 0 : 1].push(b);
  }
  /* the margins: one kind of name in the whole image, the middle-length ones where both margins are wide enough */
  font('normal');
  const all = side[0].concat(side[1]), wide = (q) => { const a = side[q]; return !a.length || Math.max(...a.map((b) => g.measureText(long(b.name)).width)) < (q ? w - Math.min(w, R) - 18 : Math.max(0, L) - 18); }, full = !few && wide(0) && wide(1);
  for (const b of all) { b.txt = full ? long(b.name) : short(b.name); b.tw = g.measureText(b.txt).width; }
  /* enlarged: right beside the outline, where that hides nothing */
  if (near) for (const q of [0, 1]) side[q] = side[q].filter((b) => {
    const s = I.byName[b.name], t0 = b.txt; font('bold');
    for (const t of [long(b.name), t0]) { b.txt = t; b.tw = g.measureText(t).width; const p = beside(s, b.tw, lh, 9); if (p && p.c <= 24) { put(b, p.x, p.y, lh); mark(b, s); return false; } }
    font('normal'); b.tw = g.measureText(t0).width; return true;
  });
  const top = 3 + lh / 2, bot = h - 3 - lh / 2, room = Math.max(1, Math.floor((bot - top) / lh) - 2);
  for (const q of [0, 1]) { const a = side[q], o = side[1 - q]; while (a.length > room && o.length < room) { a.sort((u, v) => Math.abs(u.x - mid) - Math.abs(v.x - mid)); o.push(a.shift()); } }
  for (const q of [0, 1]) {
    let a = side[q]; if (!a.length) continue; const mw = Math.max(...a.map((b) => b.tw)), tx = q ? Math.max(Math.min(w, R) + 10, 0) : Math.min(Math.max(0, L) - 10, w), ex = q ? Math.min(tx, w - 6 - mw) : Math.max(tx, 6 + mw), x0 = q ? ex - 4 : ex + 4;
    /* a structure that lies under the margin itself: its name goes beside it, or it goes without */
    a = a.filter((b) => { if (q ? b.x < x0 - 3 : b.x > x0 + 3) return true; const s = I.byName[b.name], p = beside(s, b.tw, lh, 9); if (p && p.c < 200) { put(b, p.x, p.y, lh); mark(b, s); } else gone++; return false; });
    a.sort((u, v) => u.y - v.y);
    const ys = 3, M = Math.floor((bot - top) / ys) + 1, gap = Math.ceil(lh / ys), box = (b, y) => q ? [ex - 2, y - lh / 2, ex + b.tw + 3, y + lh / 2] : [ex - b.tw - 3, y - lh / 2, ex + 2, y + lh / 2];
    /* a height is good when it is near the structure, when the name hides nothing there, and when its line does not run through another name or over the median nerve */
    const moves = new Set(inner.map((v) => v[0].box)), costs = new Map(), costOf = (b) => { let c = costs.get(b); if (c) return c; c = new Float64Array(M); for (let j = 0; j < M; j++) { const y = top + j * ys, bx = box(b, y); if (taken.some((t) => touch(bx, t, 0))) { c[j] = 1e7; continue; } let k = Math.abs(y - b.y) * 0.5 + hides(bx) * 0.4; for (const t of taken) if (through(x0, y, b.x, b.y, t)) k += moves.has(t) ? 40 : 300; if (!map && b.name !== MN) for (let u = 0.1; u < 0.95; u += 0.06) if (W[idOf(x0 + (b.x - x0) * u, y + (b.y - y) * u)] === 1000) { k += 60; break; } c[j] = k; } costs.set(b, c); return c; };
    /* the names keep their order from top to bottom; the heights with the smallest sum */
    const solve = () => { const N = a.length, B = [], F = []; if (!N) return true; for (let i = 0; i < N; i++) { const c = costOf(a[i]), v = B[i] = new Float64Array(M).fill(1e12), f = F[i] = new Int16Array(M); let lo = 1e12, at = -1; for (let j = 0; j < M; j++) { if (i) { if (j - gap >= 0 && B[i - 1][j - gap] < lo) { lo = B[i - 1][j - gap]; at = j - gap; } if (at < 0) continue; } v[j] = c[j] + (i ? lo : 0); f[j] = at; } } let j = 0; const e = B[N - 1]; for (let k = 1; k < M; k++) if (e[k] < e[j]) j = k; if (e[j] >= 1e7) return false; for (let i = N - 1; i >= 0; i--) { a[i].ty = top + j * ys; j = F[i][j]; } return true; };
    while (a.length && !solve()) { let k = 0; for (let i = 1; i < a.length; i++) if (a[i].rank < a[k].rank || a[i].rank === a[k].rank && I.byName[a[i].name].area < I.byName[a[k].name].area) k = i; a.splice(k, 1); gone++; }      /* too many names: the least important goes */
    /* two lines that cross exchange their places */
    const cut = (u, v) => { const d = (p, r, z) => (r[0] - p[0]) * (z[1] - p[1]) - (r[1] - p[1]) * (z[0] - p[0]), a1 = [x0, u.ty], a2 = [u.x, u.y], b1 = [x0, v.ty], b2 = [v.x, v.y]; return d(a1, a2, b1) * d(a1, a2, b2) < 0 && d(b1, b2, a1) * d(b1, b2, a2) < 0; };
    for (let it = 0, ch = true; ch && it < 12; it++) { ch = false; for (let j = 0; j < a.length && !ch; j++) for (let k = j + 1; k < a.length; k++) if (cut(a[j], a[k])) { [a[j], a[k]] = [a[k], a[j]]; if (!solve()) { [a[j], a[k]] = [a[k], a[j]]; solve(); } else ch = true; break; } }
    /* a line that cannot keep off the text of a corner or off a name: the name goes beside its structure, if there is a place */
    for (let i = 0; i < a.length; i++) { const b = a[i]; if (!taken.some((t) => !moves.has(t) && through(x0, b.ty, b.x, b.y, t))) continue; const s = I.byName[b.name], p = beside(s, b.tw, lh, 14); if (!p || p.c > 60) continue; put(b, p.x, p.y, lh); mark(b, s); a.splice(i, 1); costs.clear(); solve(); i = -1; }
    for (const b of a) { b.lx = x0; b.ex = ex; b.right = !!q; b.box = box(b, b.ty); taken.push(b.box); T.push(b); }
  }
  /* a name inside a bone or muscle that a line runs through moves aside within its outline, or else to the margin */
  const lines = T.filter((b) => b.lx !== undefined), clear = (q) => !lines.some((b) => through(b.lx, b.ty, b.x, b.y, q));
  const no = new Set(out);
  for (const [b, s] of inner) { if (clear(b.box)) continue; taken.splice(taken.indexOf(b.box), 1); const q = spot(s, b, clear); if (q) { b.tx = q[0]; b.ty = q[1]; b.box = [q[0] - b.tw / 2 - 2, q[1] - lh / 2, q[0] + b.tw / 2 + 2, q[1] + lh / 2]; } else no.add(b.name); taken.push(b.box); }
  if (no.size > (out ? out.size : 0) && no.size < 12) return this.place(g, C, I, X, map, no);
  /* names that found no place are counted, in the margin */
  if (gone && !map) { font('normal'); const b = {name: '', gone: true, txt: '+' + gone + (gone === 1 ? ' name' : ' names')}; b.tw = g.measureText(b.txt).width; for (let y = bot; y > top; y -= 4) { const x = [w - 8 - b.tw / 2, 8 + b.tw / 2].find((v) => free([v - b.tw / 2 - 2, y - lh / 2, v + b.tw / 2 + 2, y + lh / 2])); if (x !== undefined) { put(b, x, y, lh); break; } } }
  return T;
};
function tick(g, t, col) { for (const [c, l] of [['rgba(0,0,0,.6)', 2.8], [col, 1.2]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(t[0][0], t[0][1]); g.lineTo(t[1][0], t[1][1]); g.stroke(); } }
function lead(g, b, col, lw) {
  for (const [c, l] of [['rgba(0,0,0,.6)', lw + 1.6], [col, lw]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(b.lx, b.ty); g.lineTo(b.x, b.y); g.stroke(); }
  g.beginPath(); g.arc(b.x, b.y, 2, 0, 6.2832); g.fillStyle = b.col; g.fill(); g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 0.8; g.stroke();
}
/* a colour made light enough to read as text on the images */
const RETI = 'flexor retinaculum (transverse carpal ligament)', LIGHT = {};
function light(c) { if (LIGHT[c]) return LIGHT[c]; const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), t = 0.35; return (LIGHT[c] = 'rgb(' + v.map((x) => Math.round(x + (255 - x) * t)).join(',') + ')'); }
P.tagAt = function (px, py) { if (px === undefined || !this.tagged || this.kind() === '3d') return null; const t = this.tagged.find((b) => b.box && !b.sel && !b.gone && px >= b.box[0] && px <= b.box[2] && py >= b.box[1] && py <= b.box[3]); return t ? t.name : null; };
/* cheap layer: linked cursor, outline under the pointer, distance measurements, mark of a test click */
P.overlay = function () {
  const g = this.go, d = dpr(), C = this.cse();
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.w, this.h);
  if (!C || this.kind() === '3d') return;
  const k = this.kind(), X = this.xf(C), n = this.sl(C), I = C.sliceInfo(n, k === 'map' ? null : k);
  if (I && S.hover && !S.peek && S.names && !A.secret() && S.hover !== S.sel && I.byName[S.hover]) {
    for (const b of this.tagged || []) if (b.name === S.hover && b.lx !== undefined) { lead(g, b, '#ffffff', 1.4); halo(g, b.txt, b.ex, b.ty, '#ffffff', this.tight() ? 10 : 11.5, 'bold', b.right ? 'left' : 'right'); }
    else if (b.name === S.hover && !b.sel) halo(g, b.txt, b.tx, b.ty, '#ffffff', this.tight() ? 10 : 11.5, 'bold');
    g.save(); g.translate(X.ox, X.oy); g.scale(X.s, X.s); g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 2.6 / X.s; g.stroke(I.byName[S.hover].path); g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 1.1 / X.s; g.stroke(I.byName[S.hover].path); g.restore();
  }
  /* reference lines: where the other planes on screen cut this slice */
  if (!A.secret()) for (const L of A.refLines(this.i, C, n)) {
    g.save(); g.setLineDash([6, 5]);
    for (const [col, lw] of [['rgba(0,0,0,0.7)', 2.6], [L.col, 1.1]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(X.ox + L.a[0] * X.s, X.oy + L.a[1] * X.s); g.lineTo(X.ox + L.b[0] * X.s, X.oy + L.b[1] * X.s); g.stroke(); }
    g.restore();
  }
  const c = S.cursor;
  const cq = !c || c.src === this.i || c.side !== this.side() ? null : c.P ? A.onSlice(C, n, c.P) : (!C.isPlane && c.n === A.vpSlice(this.i) ? [c.x, c.y] : null);
  if (cq) {
    const x = X.ox + cq[0] * X.s, y = X.oy + cq[1] * X.s;
    for (const [col, lw] of [['rgba(0,0,0,0.85)', 3.2], ['#ffe27a', 1.3]]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      g.moveTo(x - 13, y); g.lineTo(x - 4, y); g.moveTo(x + 4, y); g.lineTo(x + 13, y); g.moveTo(x, y - 13); g.lineTo(x, y - 4); g.moveTo(x, y + 4); g.lineTo(x, y + 13); g.stroke();
    }
  }
  if (S.loupe && c && c.side === this.side() && !A.secret()) { const p = c.src === this.i ? [c.x, c.y] : cq; if (p) this.loupe(g, C, n, k, X, p); }
  const own = this.own(C, n); own.forEach((r, i) => (r.pts ? area : ruler)(g, C, X, r, own.length > 1 ? i + 1 : 0));
  const dr = S.ruler; if (dr && dr.id === C.id && dr.n === n) (dr.pts ? area : ruler)(g, C, X, dr);
  const q = S.quiz && S.quiz.q;
  if (q && q.click && q.click.side === this.side()) ring(g, X.ox + q.click.x * X.s, X.oy + q.click.y * X.s, 7, q.correct ? '#6fdc9a' : '#ff8a7a');
};
/* the measurements made on this image */
P.own = (C, n) => S.rulers.filter((r) => r.id === C.id && r.n === n);
/* magnifier: the tissue around the pointer three times larger, at the same point of every linked viewport */
P.loupe = function (g, C, n, k, X, p) {
  const r = Math.min(86, this.w * 0.2, this.h * 0.32), m = 3, s = X.s * m, x = X.ox + p[0] * X.s, y = X.oy + p[1] * X.s, t = C.t, map = k === 'map', tc = map ? null : C.tileCanvas(k, n), I = C.sliceInfo(n, map ? null : k); if (!map && !tc) return;
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.clip(); g.fillStyle = '#000'; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.translate(x - p[0] * s, y - p[1] * s); g.scale(s, s); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (tc) g.drawImage(tc, ...(tc.at || [0, 0, t.w, t.h]));
  if (I) for (const q of I.items) { if (!shown(this, q) && q.name !== S.sel) continue; const col = q.name === S.sel ? '#ffffff' : A.colour(C, q.name); if (map) { g.fillStyle = col; g.fill(q.path, 'evenodd'); } g.strokeStyle = map ? BG : col; g.lineWidth = 1.2 / s; g.stroke(q.path); }
  g.restore(); g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 4; g.stroke(); g.strokeStyle = '#e9e4d6'; g.lineWidth = 1.5; g.stroke();
  for (const [col, lw] of [['rgba(0,0,0,.7)', 3], ['#ffe27a', 1]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x - 3, y); g.moveTo(x + 3, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y - 3); g.moveTo(x, y + 3); g.lineTo(x, y + 7); g.stroke(); }
};
/* area drawn by hand: mm2, and beside it the area of the outline of the atlas that it covers best */
A.areaOf = (C, r) => { let a = 0; const P = r.pts, m = P.length; for (let i = 0; i < m; i++) { const p = P[i], q = P[(i + 1) % m]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2 * C.meta.grid.vx * C.meta.grid.vx; };
A.areaMatch = function (C, r, k) {
  const I = C.sliceInfo(r.n, k === 'map' ? null : k); if (!I) return null; const m = I.m, c = document.createElement('canvas').getContext('2d'), path = new Path2D(); r.pts.forEach((p, i) => i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])); path.closePath();
  const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]), n = new Map(); let all = 0;
  for (let y = Math.max(0, Math.floor((Math.min(...ys) - m[3]) / m[2])); y <= Math.min(I.h - 1, (Math.max(...ys) - m[3]) / m[2]); y++) for (let x = Math.max(0, Math.floor((Math.min(...xs) - m[1]) / m[0])); x <= Math.min(I.w - 1, (Math.max(...xs) - m[1]) / m[0]); x++) if (c.isPointInPath(path, m[1] + (x + 0.5) * m[0], m[3] + (y + 0.5) * m[2])) { all++; const id = I.ids[y * I.w + x]; if (id) n.set(id, (n.get(id) || 0) + 1); }
  let best = null; for (const [id, q] of n) { const s = I.byId[id], g = A.groupOf(C, s.name); if (BACK.indexOf(g) >= 0) continue; const iou = q / (all + s.n - q); if (iou > 0.3 && (!best || iou > best.iou)) best = {name: s.name, iou: iou, area: s.name === MN && C.levelBySlice[r.n] && C.levelBySlice[r.n].area || s.area}; }
  return best;
};
function area(g, C, X, r, no) {
  const P = r.pts.map((p) => [X.ox + p[0] * X.s, X.oy + p[1] * X.s]); g.save(); g.lineJoin = 'round';
  g.beginPath(); P.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (!r.drag) g.closePath();
  for (const [col, lw] of [['rgba(0,0,0,.7)', 3], [RULER, 1.4]]) { g.setLineDash(col === RULER ? [6, 4] : []); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); }
  const x = (Math.min(...P.map((p) => p[0])) + Math.max(...P.map((p) => p[0]))) / 2, y = Math.max(...P.map((p) => p[1])) + 12; if (r.drag && r.pts.length > 12) halo(g, A.areaOf(C, r).toFixed(1) + ' mm²', x, y, RULER, 12, 'bold'); else if (no) halo(g, String(no), x, y, RULER, 12, 'bold');
  g.restore();
}
/* what was measured, in words: beside the reader's area that of the outline of the atlas it covers best */
A.measured = (C, r) => r.pts ? A.areaOf(C, r).toFixed(1) + ' mm²' + (r.match ? ' (atlas: ' + A.short(r.match.name) + ' ' + r.match.area.toFixed(1) + ' mm²)' : '') : A.rulerLength(C, r).toFixed(1) + ' mm';
/* one measurement: a line with end ticks and its length in mm; a first point alone is a small cross */
A.rulerLength = (C, r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) * C.meta.grid.vx;
function ruler(g, C, X, r, no) {
  const ax = X.ox + r.a[0] * X.s, ay = X.oy + r.a[1] * X.s;
  g.save(); g.lineCap = 'round';
  if (!r.b) {
    for (const [col, lw] of [['rgba(0,0,0,0.85)', 3.4], [RULER, 1.4]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(ax - 7, ay); g.lineTo(ax + 7, ay); g.moveTo(ax, ay - 7); g.lineTo(ax, ay + 7); g.stroke(); }
    g.restore(); return;
  }
  const bx = X.ox + r.b[0] * X.s, by = X.oy + r.b[1] * X.s, len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len * 5, ny = (bx - ax) / len * 5;
  for (const [col, lw] of [['rgba(0,0,0,0.7)', 3], [RULER, 1.4]]) {
    g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(col === RULER ? [6, 4] : []); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    g.setLineDash([]); g.beginPath(); g.moveTo(ax - nx, ay - ny); g.lineTo(ax + nx, ay + ny); g.moveTo(bx - nx, by - ny); g.lineTo(bx + nx, by + ny); g.stroke();
  }
  /* the length beside the line while it is drawn; afterwards it stands in the margin, and only a number here when there are several */
  if (S.rulers.indexOf(r) < 0) halo(g, A.rulerLength(C, r).toFixed(1) + ' mm', (ax + bx) / 2 + nx * 2.6, (ay + by) / 2 + ny * 2.6, RULER, 12, 'bold');
  else if (no) halo(g, String(no), bx + (bx - ax) / len * 11, by + (by - ay) / len * 11, RULER, 12, 'bold');
  g.restore();
}

/* ------------------------------------------------------------------ interaction */
let tipTimer = 0, wheelAt = 0;
function tip(text, e, y) {
  const d = $('tip');
  if (!text) { d.style.display = 'none'; d.textContent = ''; return; }
  d.textContent = text; d.style.display = 'block';
  const w = d.offsetWidth, x = e.clientX + 14 + w > window.innerWidth ? e.clientX - w - 10 : e.clientX + 14;
  d.style.left = x + 'px'; d.style.top = Math.min(Math.max(e.clientY + 14, y || 0), window.innerHeight - 30) + 'px';
}
A.tip = tip;
function zoomAt(vp, C, px, py, f) {
  const X = vp.xf(C), tx = (px - X.ox) / X.s, ty = (py - X.oy) / X.s, v = vp.view();
  v.z = A.clamp(v.z * f, 0.4, 14);
  const Y = vp.xf(C); v.dx += (Y.ox + tx * Y.s - px) / Y.s; v.dy += (Y.oy + ty * Y.s - py) / Y.s;
  A.redraw();
}
A.zoomBy = function (f) { const vp = VP[S.active] || VP[0], C = vp.cse(); if (C && vp.w) zoomAt(vp, C, vp.w / 2, vp.h / 2, f); };
/* window and level of the sequence of a viewport: horizontal = width (contrast), vertical = level (brightness) */
A.windowBy = function (k, dx, dy) { const wl = A.wl(k); wl.w = A.clamp(wl.w + dx * 1.1, 4, 600); wl.c = A.clamp(wl.c + dy * 0.9, -150, 400); A.emit('wl'); A.redraw(); };
P.down = function (e) {
  if (this.isControl(e.target)) return;
  A.setActive(this.i);
  if (this.kind() === '3d') return;
  try { this.root.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  this.ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); tip('');
  if (this.ptrs.size === 2) {
    const p = [...this.ptrs.values()]; this.drag = null;
    this.pinch = {d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2};
  } else this.drag = {x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, acc: 0, button: e.button,
    tool: e.button === 1 ? 'pan' : (e.button === 2 || (e.button === 0 && e.ctrlKey)) ? 'window' : S.tool};
  if (e.button === 1) e.preventDefault();
};
P.move = function (e) {
  if (this.kind() === '3d') return;
  const C = this.cse(); if (!C) return;
  if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (this.pinch && this.ptrs.size === 2) {
    const p = [...this.ptrs.values()], dd = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx = (p[0].x + p[1].x) / 2, cy = (p[0].y + p[1].y) / 2, r = this.root.getBoundingClientRect(), X = this.xf(C), v = this.view();
    v.dx -= (cx - this.pinch.cx) / X.s; v.dy -= (cy - this.pinch.cy) / X.s;
    zoomAt(this, C, cx - r.left, cy - r.top, dd / (this.pinch.d || dd)); this.pinch = {d: dd, cx: cx, cy: cy}; return;
  }
  const D = this.drag;
  if (D) {
    const dx = e.clientX - D.x, dy = e.clientY - D.y; D.x = e.clientX; D.y = e.clientY;
    if (!D.moved && Math.hypot(e.clientX - D.x0, e.clientY - D.y0) < (e.pointerType === 'touch' ? 7 : 4)) return;
    D.moved = true; S.hover = null; S.cursor = null; tip('');
    const X = this.xf(C), k = this.kind(), v = this.view();
    if (D.tool === 'window') { if (A.isSeq(k) && C.has(k)) A.windowBy(k, dx, dy); }
    else if (D.tool === 'pan') { v.dx -= dx / X.s; v.dy -= dy / X.s; }
    else if (D.tool === 'zoom') { const r = this.root.getBoundingClientRect(); zoomAt(this, C, D.x0 - r.left, D.y0 - r.top, Math.exp(-dy * 0.01)); }
    else if (D.tool === 'scroll') { const px = C.isFine ? 3 : C.isPlane ? Math.min(6, 6 * C.meta.grid.dz) : 16; D.acc += dy; const st = Math.trunc(D.acc / px); if (st) { D.acc -= st * px; A.step(this.i, st); } }
    else if (D.tool === 'measure') {
      const r0 = this.root.getBoundingClientRect(), a = [(D.x0 - r0.left - X.ox) / X.s, (D.y0 - r0.top - X.oy) / X.s], p = this.tileAt(e);
      S.ruler = {id: C.id, n: this.sl(C), a: a, b: [p.x, p.y], drag: true}; A.emit('cursor'); return;
    }
    else if (D.tool === 'area') {
      const r0 = this.root.getBoundingClientRect(), p = this.tileAt(e);
      if (!S.ruler || !S.ruler.pts || !S.ruler.drag) S.ruler = {id: C.id, n: this.sl(C), k: k, pts: [[(D.x0 - r0.left - X.ox) / X.s, (D.y0 - r0.top - X.oy) / X.s]], drag: true};
      S.ruler.pts.push([p.x, p.y]); A.emit('cursor'); return;
    }
    A.redraw(); return;
  }
  if (e.pointerType === 'touch') return;
  /* pointing: name, linked cursor, the second point of a measurement that follows the pointer */
  const p = this.tileAt(e), name = this.nameAt(p), t = C.t, inside = p.x >= 0 && p.y >= 0 && p.x < t.w && p.y < t.h;
  if (S.ruler && !S.ruler.drag && S.tool === 'measure' && S.ruler.id === C.id && S.ruler.n === this.sl(C)) S.ruler.b = [p.x, p.y];
  S.cursor = inside ? {x: p.x, y: p.y, src: this.i, side: this.side(), n: A.vpSlice(this.i), P: C.toScene(p.x, p.y, this.sl(C))} : null;
  const say = S.names && !A.secret() && S.tool !== 'measure' && S.tool !== 'area' ? name : null;
  if (say !== S.hover) { S.hover = say; clearTimeout(tipTimer); tip(''); }
  if (say) {
    /* below the structure, so that it stays free; and not at all where its whole name stands on the image and lights up */
    const I = C.sliceInfo(this.sl(C), this.kind() === 'map' ? null : this.kind()), s = I && I.byName[say], X = this.xf(C), low = s ? this.root.getBoundingClientRect().top + X.oy + (s.y1 + 1) * X.s + 4 : 0, y = low - e.clientY < 160 ? low : 0, there = (this.tagged || []).some((b) => b.name === say && (b.txt === A.medium(say) || b.txt === A.label(say)));
    if (S.mode === 'demand') { clearTimeout(tipTimer); tipTimer = setTimeout(() => tip(A.labelIn(C, say), e, y), 350); } else tip(there && !A.release(C, say) ? '' : A.labelIn(C, say), e, y);
  }
  A.emit('cursor');
};
P.up = function (e, cancelled) {
  if (this.kind() === '3d') return;
  this.ptrs.delete(e.pointerId); try { this.root.releasePointerCapture(e.pointerId); } catch (err) { /* nothing held */ }
  if (this.ptrs.size < 2) this.pinch = null;
  const D = this.drag; this.drag = null;
  if (D && D.tool === 'area') {
    const r = S.ruler; S.ruler = null; if (!cancelled && r && r.pts && r.pts.length > 5) { const C = this.cse(); delete r.drag; if (A.areaOf(C, r) > 0.3) { r.match = A.areaMatch(C, r, r.k); S.rulers.push(r); } }
    A.emit('measure'); A.emit('cursor'); return;
  }
  if (D && D.tool === 'measure' && D.moved && S.ruler && S.ruler.drag) { if (!cancelled) { delete S.ruler.drag; S.rulers.push(S.ruler); } S.ruler = null; A.emit('measure'); A.emit('cursor'); return; }
  if (!D || cancelled || D.moved || D.button !== 0) return;
  const p = this.tileAt(e);
  if (D.tool === 'measure') { this.measureTap(p); return; }
  /* double tap on a touch screen: enlarge the viewport, and back */
  if (e.pointerType === 'touch') {
    const now = performance.now(), last = this.lastTap; this.lastTap = {t: now, x: e.clientX, y: e.clientY};
    if (last && now - last.t < 350 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) { this.lastTap = null; A.lastDoubleTap = now; A.enlarge(this.i); return; }
  }
  const name = this.nameAt(p);
  if (A.secret()) { if (S.quiz.q.type === 'find') A.quiz.click(name, p, this.side()); return; }
  A.select(name);
  /* the other planes move to the point clicked (as the crosshair of a PACS) */
  if (this.side() === 'A' && p.C && (p.C.isPlane || p.C.hasPlanes()) && p.x >= 0 && p.y >= 0 && p.x < p.C.t.w && p.y < p.C.t.h) A.goPoint(p.C.toScene(p.x, p.y, this.sl(p.C)), this.plane());
};
/* distance tool: a first tap sets one end, a second tap the other (a drag also works) */
P.measureTap = function (p) {
  const C = p.C, n = this.sl(C), r = S.ruler;
  if (r && r.id === C.id && r.n === n) { r.b = [p.x, p.y]; if (A.rulerLength(C, r) > 0.05) S.rulers.push({id: r.id, n: r.n, a: r.a, b: r.b}); S.ruler = null; A.emit('measure'); }
  else S.ruler = {id: C.id, n: n, a: [p.x, p.y], b: null};
  A.emit('cursor');
};
P.leave = function () { clearTimeout(tipTimer); tip(''); if (S.hover || S.cursor) { S.hover = null; S.cursor = null; A.emit('cursor'); } };
P.wheel = function (e) {
  if (this.isControl(e.target) || this.kind() === '3d') return;
  e.preventDefault();
  const C = this.cse(); if (!C) return;
  if (e.ctrlKey || e.metaKey) { const r = this.root.getBoundingClientRect(); zoomAt(this, C, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025))); return; }
  const now = performance.now(); if (now - wheelAt < (C.meta.grid.dz < 1 ? 16 : 40) || !e.deltaY) return; wheelAt = now;
  A.step(this.i, e.deltaY > 0 ? 1 : -1);
};

/* ------------------------------------------------------------------ the grid of viewports */
A.layouts = {'1x1': [1, 1], '1x2': [1, 2], '1x3': [1, 3], '2x2': [2, 2], '2x3': [2, 3], '2x4': [2, 4], '2x1+3d': [2, 2], '2x2+3d': [2, 3], '2x3+3d': [2, 4]};
/* layouts with the 3D reconstruction as a tall panel: viewport 7 fills the last column over both rows, the other cells follow the hanging protocol */
A.tall = {'2x1+3d': [0, 1, 7], '2x2+3d': [0, 1, 2, 3, 7], '2x3+3d': [0, 1, 2, 3, 4, 6, 7]};
A.visibleVps = function () { if (S.enlarged >= 0) return [S.enlarged]; if (A.tall[S.layout]) return A.tall[S.layout].slice(); const [r, c] = A.layouts[S.layout]; return Array.from({length: r * c}, (v, i) => i); };
A.buildGrid = function () { const grid = $('grid'); for (let i = 0; i < 8; i++) { const v = new Viewport(i); VP.push(v); grid.append(v.root); } };
A.layoutGrid = function () {
  const grid = $('grid'), vis = A.visibleVps();
  let [r, c] = S.enlarged >= 0 ? [1, 1] : A.layouts[S.layout];
  /* three axial images in a row on a wide screen would be small: the slices are wider than tall, so they stand one above the other */
  if (S.enlarged < 0 && S.layout === '1x3' && !A.compact() && vis.every((i) => A.planeOf(i) === 'ax')) [r, c] = [3, 1];
  /* on a phone held upright, columns become rows: the slices are wider than tall */
  if (A.compact() && window.innerHeight > window.innerWidth) { if (c > r) [r, c] = [c, r]; else if (r === 2 && c === 2 && !(A.drawerOpen && A.drawerOpen())) [r, c] = [4, 1]; }   /* (2 x 2 as four rows: each slice gets twice the area; with the drawer open the rows would be too low, so 2 x 2 stays) */
  grid.style.gridTemplateColumns = S.layout === '2x1+3d' && c === 2 && r === 2 ? 'minmax(0, 1.25fr) minmax(0, 1fr)' : 'repeat(' + c + ', minmax(0, 1fr))'; grid.style.gridTemplateRows = 'repeat(' + r + ', minmax(0, 1fr))';
  /* reading: two large images in the middle; on the right the 3D reconstruction above, the panel below (the style sheet places them) */
  const reading = S.enlarged < 0 && S.layout === '2x1+3d' && !A.compact() && window.innerWidth > 1020; document.body.classList.toggle('reading', reading);
  const tall = !reading && S.enlarged < 0 && !!A.tall[S.layout] && c === A.layouts[S.layout][1];      /* not on a phone held upright, where the columns became rows */
  VP.forEach((v) => { const t = tall && v.i === 7; v.root.style.gridColumn = t ? String(c) : ''; v.root.style.gridRow = t ? '1 / span ' + r : ''; });
  let host = null;
  VP.forEach((v) => { const on = vis.includes(v.i); v.root.hidden = !on; if (on) { v.fillKinds(); if (v.kind() === '3d' && !host) host = v; } });
  VP.forEach((v) => { v.note.textContent = ''; v.extra.innerHTML = ''; if (!v.root.hidden && v.kind() === '3d' && v !== host) v.note.textContent = 'The 3D reconstruction is shown in another viewport.'; });
  if (!vis.includes(S.active)) A.setActive(vis[0]);
  /* between two slices only while a 3D series is on screen */
  if (S.off && S.cur && !vis.some((i) => S.fine && A.planeOf(i) === 'ax' && (A.caseOf(S.sides[i]) || S.cur).hasVol(S.vps[i]))) A.setSlice(S.n);
  if (A.T3) A.T3.mount(host);
  A.emit('layout'); A.redraw();
};
A.hang3d = function () { const j = S.vps.indexOf('3d'); if (j !== 7) { if (j >= 0) S.vps[j] = S.vps[7]; S.vps[7] = '3d'; } };      /* the tall panel is viewport 7 */
A.setLayout = function (name) { if (!A.layouts[name]) return; if (S.mpr) { const k = S.mpr; S.mpr = null; S.vps = k.vps; S.sides = k.sides; S.vplane = k.vplane; } S.layout = name; S.enlarged = -1; if (A.tall[name]) A.hang3d(); A.layoutGrid(); };
A.setKind = function (i, kind) {
  if (kind === '3d') { const other = A.visibleVps().find((j) => j !== i && S.vps[j] === '3d'); if (other !== undefined) S.vps[other] = S.vps[i] === '3d' ? 'T1' : S.vps[i]; }
  S.vps[i] = kind; A.layoutGrid();
};
A.enlarge = function (i) { S.enlarged = S.enlarged === i ? -1 : i; A.layoutGrid(); };
A.setActive = function (i) {
  if (S.active === i) return;
  if (S.vps[S.active] !== '3d') S.lastImage = S.active;
  S.active = i; VP.forEach((v) => v.root.classList.toggle('active', v.i === i));
  S.mover = i; if (!S.sync && (S.vpn[i] !== S.n || S.vpo[i] !== S.off)) { S.n = S.vpn[i]; S.off = S.vpo[i]; A.emit('slice'); }
  A.emit('active'); A.redraw();
};
A.resetView = function () {
  S.track = null; S.near = 'hand';
  S.view = {z: 1, dx: 0, dy: 0}; S.vpv = S.vpv.map(() => ({z: 1, dx: 0, dy: 0})); S.wl = {}; S.rulers = []; S.ruler = null; S.pview = {cor: {z: 1, dx: 0, dy: 0}, sag: {z: 1, dx: 0, dy: 0}};
  for (const C of [S.cur, S.cmp]) if (C) { C.tiles.clear(); for (const p in C.pc || {}) C.pc[p].tiles.clear(); } A.emit('wl'); A.emit('measure'); A.emit('toolbar'); A.redraw();
};
/* three distances: the whole hand, the carpal tunnel, or one structure (the median nerve, or the one selected) that stays in the centre while the slices move */
const TUNNEL = [MN, 'flexor pollicis longus'].concat(['index', 'middle', 'ring', 'little'].flatMap((f) => ['flexor digitorum superficialis, ' + f + ' finger', 'flexor digitorum profundus, ' + f + ' finger']));
A.zoomTo = function (how, name) {
  const v = {z: 1, dx: 0, dy: 0};
  if (how === 'tunnel') { S.track = TUNNEL; v.z = 1.9; } else if (how === 'nerve') { S.track = [name || MN]; v.z = 4.4; const C = S.cur, id = C && C.byName[S.track[0]], a = C && C.areas && C.areas[id]; if (name && name !== MN && a) { const px = C.meta.grid.vx * C.meta.grid.vx, m = Math.max(...a) * px; v.z = A.clamp(4.4 * Math.sqrt(16 / Math.max(m, 4)), 1.2, 5.5); } } else { how = 'hand'; S.track = null; }
  S.near = how; S.view = v; S.vpv = S.vpv.map(() => ({z: v.z, dx: 0, dy: 0})); A.emit('toolbar'); A.redraw();
};
/* the size of a structure is known once the labels are there */
A.on('labels', (C) => { if (C === S.cur && S.near === 'nerve' && S.track && S.track[0] !== MN) A.zoomTo('nerve', S.track[0]); });
/* centre the view on a structure of the current slice */
A.focusOn = function (name, zoom) {
  const C = S.cur, I = C && C.sliceInfo(S.n), s = I && I.byName[name], f = C && C.meta.fit; if (!s) return false;
  S.track = null; S.near = '';
  const v = {z: zoom || 3, dx: s.cx - (f[0] + f[2]) / 2, dy: s.cy - (f[1] + f[3]) / 2};
  if (S.sync) S.view = v; else S.vpv[S.active] = v;
  A.redraw(); return true;
};
A.on('draw', () => { for (const i of A.visibleVps()) if (VP[i]) VP[i].draw(); });
A.on('cursor', () => { for (const i of A.visibleVps()) if (VP[i]) VP[i].overlay(); });
if (window.ResizeObserver) new ResizeObserver(() => A.redraw()).observe(document.documentElement);
window.addEventListener('resize', () => { const want = S.enlarged < 0 && S.layout === '2x1+3d' && !A.compact() && window.innerWidth > 1020; if (S.cur && want !== document.body.classList.contains('reading')) A.layoutGrid(); else A.redraw(); });
})();
