/* Slice viewports: images, label overlays, the anatomy map, linked or separate slice, zoom and pan, window and
   level, the overlay text of a workstation, distance measurement and the linked cursor. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$;
const FONT = 'Arial, Helvetica, sans-serif', BG = '#0b0c0e', RULER = '#ffcc4d';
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
  this.kindw.append(this.sel); this.bar.append(this.kindw, this.planew, this.extra);
  this.root.append(this.cv, this.ov, this.host3d, this.bar, this.note);
  this.g = this.cv.getContext('2d'); this.go = this.ov.getContext('2d');
  this.sel.addEventListener('change', () => { A.setActive(this.i); A.setKind(this.i, this.sel.value); });
  this.psel.addEventListener('change', () => { A.setActive(this.i); A.setPlane(this.i, this.psel.value); });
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
  h += '</optgroup><optgroup label="Reconstructions"><option value="map">' + A.kindLabel('map', sh) + '</option><option value="3d">' + A.kindLabel('3d', sh) + '</option></optgroup>';
  this.sel.innerHTML = h; this.sel.value = this.kind();
  if (this.sel.value !== this.kind()) { S.vps[this.i] = 'T1'; this.sel.value = 'T1'; }
  A.fitSelect(this.sel, 'bold ' + (sh ? 11 : 12) + 'px ' + FONT, 19);
  const k = this.kind(), mp = C.hasPlanes() && (k === 'map' || C.meta.mpr.sequences.indexOf(k) >= 0);
  this.planew.hidden = (!mp || sh) && S.vplane[this.i] === 'ax' || k === '3d';      /* reformats: on a computer (a phone keeps the bar on one line) */
  this.psel.innerHTML = A.PLANES.map((p) => '<option value="' + p + '"' + (p !== 'ax' && !mp ? ' disabled' : '') + '>' + (sh ? A.PLANE_SHORT[p] : A.PLANE_NAMES[p]) + '</option>').join('');
  this.psel.value = S.vplane[this.i] || 'ax'; A.fitSelect(this.psel, (sh ? 11 : 12) + 'px ' + FONT, 19);
};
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
  return {s: s, ox: this.w / 2 - ((f[0] + f[2]) / 2 + v.dx) * s, oy: this.h / 2 - ((f[1] + f[3]) / 2 + v.dy) * s};
};
P.tileAt = function (e) {
  const C = this.cse(), r = this.root.getBoundingClientRect(), X = this.xf(C);
  return {C: C, px: e.clientX - r.left, py: e.clientY - r.top, x: (e.clientX - r.left - X.ox) / X.s, y: (e.clientY - r.top - X.oy) / X.s};
};
P.nameAt = function (p) { const k = this.kind(), id = p.C.idAt(this.sl(p.C), p.x, p.y, k === 'map' ? null : k); return id ? p.C.names[id] : null; };

/* ------------------------------------------------------------------ drawing */
function shown(vp, s) {            /* is this structure drawn as a label in this viewport now? */
  if (A.secret()) return false;
  if (S.mode === 'demand') return S.revealed.has(s.name);
  return vp.kind() === 'map' || S.labels !== 'off';
}
P.draw = function () {
  const k = this.kind(), C = this.cse();
  this.root.classList.toggle('is3d', k === '3d'); this.root.classList.toggle('active', S.active === this.i);
  if (!C || k === '3d' || !this.size()) return;
  const g = this.g, d = dpr(), n = this.sl(C), X = this.xf(C), I = C.sliceInfo(n, k === 'map' ? null : k), t = C.t, map = k === 'map';
  g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = 1; g.fillStyle = map ? BG : '#000'; g.fillRect(0, 0, this.w, this.h);
  let msg = '';
  if (!map) {
    if (!C.has(k)) msg = 'This examination has no ' + A.seq(k).name + '.';
    else { const tc = C.tileCanvas(k, n); if (tc) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(tc, X.ox, X.oy, t.w * X.s, t.h * X.s); } else msg = 'Loading the images…'; }
  }
  if (I) {
    g.save(); g.translate(X.ox, X.oy); g.scale(X.s, X.s); g.lineJoin = 'round'; g.lineCap = 'round';
    const mode = map ? 'solid' : S.mode === 'demand' ? 'line' : S.labels;
    for (const s of I.items) {
      if (!shown(this, s)) continue;
      const col = A.colour(C, s.name);
      if (mode === 'solid') { g.globalAlpha = 1; g.fillStyle = col; g.fill(s.path, 'evenodd'); g.strokeStyle = BG; g.lineWidth = 0.8 / X.s; g.stroke(s.path); }
      else if (mode === 'fill') { g.globalAlpha = S.opacity * (A.groupOf(C, s.name) === 'fat' ? 0.55 : 1); g.fillStyle = col; g.fill(s.path, 'evenodd'); g.globalAlpha = Math.min(1, S.opacity + 0.3); g.strokeStyle = col; g.lineWidth = 0.8 / X.s; g.stroke(s.path); }
      else { g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 1.1 / X.s; g.stroke(s.path); }
    }
    g.globalAlpha = 1;
    /* outline of the median nerve of this level */
    const L = C.levelBySlice[n];
    if (L && S.nerveOutline && !map && !A.secret() && S.mode !== 'demand') {
      /* the measured outline belongs to T2-FS-TSE (and the diffusion maps drawn with its labels); every other sequence shows the nerve as fitted to it */
      const own = (C.meta.labels.per_sequence && !['T2FS', 'b800', 'FA', 'MD'].includes(k)) ? I.byName['median nerve (outlines)'] : null;
      const np = own ? own.path : null;
      if (!np) { g.beginPath(); L.outline.forEach((p, j) => { j ? g.lineTo(p[0] + 0.5, p[1] + 0.5) : g.moveTo(p[0] + 0.5, p[1] + 0.5); }); g.closePath(); }
      g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 3.2 / X.s; np ? g.stroke(np) : g.stroke(); g.strokeStyle = '#ffd21f'; g.lineWidth = 1.5 / X.s; np ? g.stroke(np) : g.stroke();
    }
    /* the structure of an open "name it" question */
    const q = S.quiz && S.quiz.q;
    if (A.secret() && q.type === 'name' && I.byName[q.name] && !map) outline(g, I.byName[q.name].path, X, '#7fd4ff', 0);
    /* the selected structure */
    const sel = S.sel && !A.secret() ? I.byName[S.sel] : null;
    if (sel) outline(g, sel.path, X, '#ffffff', map ? 0 : 0.25, A.colour(C, sel.name));
    g.restore();
    if (A.secret() && q.type === 'name' && I.byName[q.name] && !map) { const s = I.byName[q.name]; ring(g, X.ox + s.ax * X.s, X.oy + s.ay * X.s, Math.max(18, (Math.max(s.x1 - s.x0, s.y1 - s.y0) / 2 + 5) * X.s), '#7fd4ff'); }
    if (map && !A.secret()) this.names(g, C, I, X);
    if (sel && S.mode !== 'test') { const y = X.oy + sel.y0 * X.s - 9, x = A.clamp(X.ox + (sel.x0 + sel.x1 + 1) / 2 * X.s, 60, this.w - 60); halo(g, A.label(sel.name), x, y < 34 ? X.oy + (sel.y1 + 1) * X.s + 11 : y, '#ffffff', 12); }
    if (map && A.secret()) msg = 'The anatomy map is hidden while a question is open.';
    else if (map && S.mode === 'demand' && !S.revealed.size) msg = 'Click a structure on an image: it is revealed here.';
  } else msg = msg || 'Loading the labels…';
  this.corners(g, C, n, k, map);
  if (!C.isPlane && A.planeOf(this.i) !== 'ax') halo(g, A.isSeq(k) ? A.seq(k).name + ': axial only (2D diffusion slices, no reformat)' : 'Axial only', this.w / 2, 40, '#ffd98a', 11.5, 'normal');
  if (msg) halo(g, msg, this.w / 2, this.h / 2, '#c9ced4', 13, 'normal');
  this.overlay();
};
function outline(g, path, X, color, fillAlpha, fill) {
  if (fillAlpha) { g.globalAlpha = fillAlpha; g.fillStyle = fill; g.fill(path, 'evenodd'); g.globalAlpha = 1; }
  g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = 4.2 / X.s; g.stroke(path); g.strokeStyle = color; g.lineWidth = 1.9 / X.s; g.stroke(path);
}
function ring(g, x, y, r, color) {
  g.save(); g.setLineDash([5, 4]); g.beginPath(); g.arc(x, y, r, 0, 6.2832);
  g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 3.4; g.stroke(); g.strokeStyle = color; g.lineWidth = 1.4; g.stroke(); g.restore();
}
/* the examination, long or short so that it fits beside the name of the viewport */
A.examText = function (C, form) {
  const m = C.meta, side = m.side === 'R' ? 'right' : 'left';
  if (form === 2) return 'Pt ' + m.patient + ' · ' + m.side + ' · ex ' + m.examination;
  return 'Patient ' + m.patient + ', ' + side + ' wrist, exam ' + m.examination + (form === 0 && m.months ? ' (' + m.months + ' months later)' : '');
};
/* position of a slice: distance from the level of the pisiform, and the landmark it shows */
A.posText = function (C, n) {
  const L = C.meta.landmarks, mm = C.mm(n), at = n === L.pisiform ? 'pisiform' : n === L.hamate ? 'hamate' : n === L.druj ? 'DRUJ' : '';
  return (mm < 0 ? '−' : '+') + Math.abs(mm).toFixed(1) + ' mm' + (at ? ', ' + at : '');
};
/* workstation overlay: the four corners and the orientation on the edges, flat text without boxes */
P.corners = function (g, C, n, k, map) {
  const w = this.w, h = this.h, small = A.compact() || w < 300, fs = small ? 10.5 : 12, lh = fs + 3, pad = small ? 5 : 7;
  const ink = 'rgba(236,239,242,0.95)', dim = 'rgba(236,239,242,0.68)', top = pad + fs / 2 + 2, bot = h - pad - fs / 2;
  const o = C.meta.orient, word = small ? {palmar: 'P', dorsal: 'D', radial: 'R', ulnar: 'U'} : {palmar: 'palmar', dorsal: 'dorsal', radial: 'radial', ulnar: 'ulnar'};
  let up = o.palmar === 'top' ? 'palmar' : 'dorsal', left = o.radial === 'left' ? 'radial' : 'ulnar';
  const opp = {palmar: 'dorsal', dorsal: 'palmar', radial: 'ulnar', ulnar: 'radial'};
  if (C.isPlane) { const pw = A.planeWords(C, C.p, small); word.u = pw.up; word.d = pw.down; word.l = pw.left; word.r = pw.right; up = 'u'; left = 'l'; opp.u = 'd'; opp.l = 'r'; }
  /* top right: the examination, as long as there is room beside the name at the top left and the orientation */
  g.font = 'normal ' + fs + 'px ' + FONT;
  const room = w - pad - Math.max(this.kindw.offsetWidth + this.planew.offsetWidth + 14, w / 2 + g.measureText(word[up]).width / 2 + 8);
  let ex = A.examText(C, 0); if (g.measureText(ex).width > room) ex = A.examText(C, 1); if (g.measureText(ex).width > room) ex = A.examText(C, 2);
  halo(g, ex, w - pad, top, S.cmp ? (C === S.cmp ? '#ffd98a' : '#bfe0ff') : ink, fs, 'normal', 'right');
  halo(g, word[up], w / 2, this.kindw.offsetWidth + this.planew.offsetWidth + 14 > w / 2 - g.measureText(word[up]).width / 2 - 4 ? top + lh + 4 : top, dim, fs, 'normal');      /* a line lower where the series and plane menus reach the middle */
  /* the bottom word goes up a line, or two, where the corner text would touch it */
  const pos = C.isPlane ? (small ? A.PLANE_SHORT[C.p] : A.PLANE_NAMES[C.p]) + ' ' + (n * C.meta.grid.dz).toFixed(0) + ' mm' : A.posText(C, n), wl = !map && C.has(k) ? A.wl(k) : null, wlt = wl ? 'W ' + Math.round(wl.w) + '  L ' + Math.round(wl.c) + (wl.inv ? '  inv' : '') : '', zt = (small ? '' : 'Zoom ') + this.view().z.toFixed(1) + '×';
  const half = (w - g.measureText(word[opp[up]]).width) / 2 - 6, clear = (a, b) => pad + g.measureText(a).width < half && pad + g.measureText(b).width < half;
  const by = clear(pos, zt) ? bot : clear('Im ' + (n + 1) + '/' + C.nz, wlt) ? bot - lh : bot - 2 * lh;
  halo(g, word[opp[up]], w / 2, by, dim, fs, 'normal');
  halo(g, word[left], pad, h / 2, dim, fs, 'normal', 'left');
  halo(g, word[opp[left]], w - pad, h / 2, dim, fs, 'normal', 'right');
  /* bottom left: image number and position; bottom right: window, level and zoom */
  halo(g, 'Im ' + (n + 1) + '/' + C.nz, pad, bot - lh, ink, fs, 'normal', 'left');
  halo(g, pos, pad, bot, ink, fs, 'normal', 'left');
  if (wlt) halo(g, wlt, w - pad, bot - lh, ink, fs, 'normal', 'right');
  halo(g, zt, w - pad, bot, ink, fs, 'normal', 'right');
};
/* short names on the structures that are large enough at this zoom */
P.names = function (g, C, I, X) {
  const placed = [];
  g.font = 'bold 11px ' + FONT;
  for (const s of I.items) {
    if (!shown(this, s)) continue;
    const txt = A.short(s.name), grp = A.groupOf(C, s.name); if (!txt || grp === 'skin') continue;
    const rp = s.r * X.s, tw = g.measureText(txt).width; if (rp < 6.2 || tw > rp * 3.1 + 3) continue;
    const x = X.ox + s.ax * X.s, y = X.oy + s.ay * X.s, b = [x - tw / 2 - 2, y - 7, x + tw / 2 + 2, y + 7];
    if (x < 0 || y < 0 || x > this.w || y > this.h || placed.some((p) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1])) continue;
    placed.push(b); halo(g, txt, x, y, '#ffffff', 11);
  }
};
/* cheap layer: linked cursor, outline under the pointer, distance measurements, mark of a test click */
P.overlay = function () {
  const g = this.go, d = dpr(), C = this.cse();
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.w, this.h);
  if (!C || this.kind() === '3d') return;
  const k = this.kind(), X = this.xf(C), n = this.sl(C), I = C.sliceInfo(n, k === 'map' ? null : k);
  if (I && S.hover && S.names && !A.secret() && S.hover !== S.sel && I.byName[S.hover]) {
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
  for (const r of S.rulers) if (r.id === C.id && r.n === n) ruler(g, C, X, r);
  const dr = S.ruler; if (dr && dr.id === C.id && dr.n === n) ruler(g, C, X, dr);
  const q = S.quiz && S.quiz.q;
  if (q && q.click && q.click.side === this.side()) ring(g, X.ox + q.click.x * X.s, X.oy + q.click.y * X.s, 7, q.correct ? '#6fdc9a' : '#ff8a7a');
};
/* one measurement: a line with end ticks and its length in mm; a first point alone is a small cross */
A.rulerLength = (C, r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) * C.meta.grid.vx;
function ruler(g, C, X, r) {
  const ax = X.ox + r.a[0] * X.s, ay = X.oy + r.a[1] * X.s;
  g.save(); g.lineCap = 'round';
  if (!r.b) {
    for (const [col, lw] of [['rgba(0,0,0,0.85)', 3.4], [RULER, 1.4]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(ax - 7, ay); g.lineTo(ax + 7, ay); g.moveTo(ax, ay - 7); g.lineTo(ax, ay + 7); g.stroke(); }
    g.restore(); return;
  }
  const bx = X.ox + r.b[0] * X.s, by = X.oy + r.b[1] * X.s, len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len * 5, ny = (bx - ax) / len * 5;
  for (const [col, lw] of [['rgba(0,0,0,0.85)', 3.4], [RULER, 1.4]]) {
    g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by);
    g.moveTo(ax - nx, ay - ny); g.lineTo(ax + nx, ay + ny); g.moveTo(bx - nx, by - ny); g.lineTo(bx + nx, by + ny); g.stroke();
  }
  const mx = (ax + bx) / 2 + nx * 2.6, my = (ay + by) / 2 + ny * 2.6;
  halo(g, A.rulerLength(C, r).toFixed(1) + ' mm', mx, my, RULER, 12, 'bold');
  g.restore();
}

/* ------------------------------------------------------------------ interaction */
let tipTimer = 0, wheelAt = 0;
function tip(text, e) {
  const d = $('tip');
  if (!text) { d.style.display = 'none'; d.textContent = ''; return; }
  d.textContent = text; d.style.display = 'block';
  const w = d.offsetWidth, x = e.clientX + 14 + w > window.innerWidth ? e.clientX - w - 10 : e.clientX + 14;
  d.style.left = x + 'px'; d.style.top = Math.min(e.clientY + 14, window.innerHeight - 30) + 'px';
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
    else if (D.tool === 'scroll') { D.acc += dy; const st = Math.trunc(D.acc / (C.isPlane ? 6 : 16)); if (st) { D.acc -= st * (C.isPlane ? 6 : 16); if (C.isPlane) A.setPlaneSlice(C.p, S.pn[C.p] + st); else A.setSlice(A.vpSlice(this.i) + st, this.i); } }
    else if (D.tool === 'measure') {
      const r0 = this.root.getBoundingClientRect(), a = [(D.x0 - r0.left - X.ox) / X.s, (D.y0 - r0.top - X.oy) / X.s], p = this.tileAt(e);
      S.ruler = {id: C.id, n: this.sl(C), a: a, b: [p.x, p.y], drag: true}; A.emit('cursor'); return;
    }
    A.redraw(); return;
  }
  if (e.pointerType === 'touch') return;
  /* pointing: name, linked cursor, the second point of a measurement that follows the pointer */
  const p = this.tileAt(e), name = this.nameAt(p), t = C.t, inside = p.x >= 0 && p.y >= 0 && p.x < t.w && p.y < t.h;
  if (S.ruler && !S.ruler.drag && S.tool === 'measure' && S.ruler.id === C.id && S.ruler.n === this.sl(C)) S.ruler.b = [p.x, p.y];
  S.cursor = inside ? {x: p.x, y: p.y, src: this.i, side: this.side(), n: A.vpSlice(this.i), P: C.toScene(p.x, p.y, this.sl(C))} : null;
  const say = S.names && !A.secret() && S.tool !== 'measure' ? name : null;
  if (say !== S.hover) { S.hover = say; clearTimeout(tipTimer); tip(''); }
  if (say) { if (S.mode === 'demand') { clearTimeout(tipTimer); tipTimer = setTimeout(() => tip(A.labelIn(C, say), e), 350); } else tip(A.labelIn(C, say), e); }
  A.emit('cursor');
};
P.up = function (e, cancelled) {
  if (this.kind() === '3d') return;
  this.ptrs.delete(e.pointerId); try { this.root.releasePointerCapture(e.pointerId); } catch (err) { /* nothing held */ }
  if (this.ptrs.size < 2) this.pinch = null;
  const D = this.drag; this.drag = null;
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
  const now = performance.now(); if (now - wheelAt < 40 || !e.deltaY) return; wheelAt = now;
  if (C.isPlane) A.setPlaneSlice(C.p, S.pn[C.p] + (e.deltaY > 0 ? 1 : -1)); else A.setSlice(A.vpSlice(this.i) + (e.deltaY > 0 ? 1 : -1), this.i);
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
  /* on a phone held upright, columns become rows: the slices are wider than tall */
  if (A.compact() && window.innerHeight > window.innerWidth) { if (c > r) [r, c] = [c, r]; else if (r === 2 && c === 2 && !(A.drawerOpen && A.drawerOpen())) [r, c] = [4, 1]; }   /* (2 x 2 as four rows: each slice gets twice the area; with the drawer open the rows would be too low, so 2 x 2 stays) */
  grid.style.gridTemplateColumns = S.layout === '2x1+3d' && c === 2 && r === 2 ? 'minmax(0, 1.25fr) minmax(0, 1fr)' : 'repeat(' + c + ', minmax(0, 1fr))'; grid.style.gridTemplateRows = 'repeat(' + r + ', minmax(0, 1fr))';
  const tall = S.enlarged < 0 && !!A.tall[S.layout] && c === A.layouts[S.layout][1];      /* not on a phone held upright, where the columns became rows */
  VP.forEach((v) => { const t = tall && v.i === 7; v.root.style.gridColumn = t ? String(c) : ''; v.root.style.gridRow = t ? '1 / span ' + r : ''; });
  let host = null;
  VP.forEach((v) => { const on = vis.includes(v.i); v.root.hidden = !on; if (on) { v.fillKinds(); if (v.kind() === '3d' && !host) host = v; } });
  VP.forEach((v) => { v.note.textContent = ''; v.extra.innerHTML = ''; if (!v.root.hidden && v.kind() === '3d' && v !== host) v.note.textContent = 'The 3D reconstruction is shown in another viewport.'; });
  if (!vis.includes(S.active)) A.setActive(vis[0]);
  if (A.T3) A.T3.mount(host);
  A.emit('layout'); A.redraw();
};
A.hang3d = function () { const j = S.vps.indexOf('3d'); if (j !== 7) { if (j >= 0) S.vps[j] = S.vps[7]; S.vps[7] = '3d'; } };      /* the tall panel is viewport 7 */
A.setLayout = function (name) { if (!A.layouts[name]) return; S.layout = name; S.enlarged = -1; if (A.tall[name]) A.hang3d(); A.layoutGrid(); };
A.setKind = function (i, kind) {
  if (kind === '3d') { const other = A.visibleVps().find((j) => j !== i && S.vps[j] === '3d'); if (other !== undefined) S.vps[other] = S.vps[i] === '3d' ? 'T1' : S.vps[i]; }
  S.vps[i] = kind; A.layoutGrid();
};
A.enlarge = function (i) { S.enlarged = S.enlarged === i ? -1 : i; A.layoutGrid(); };
A.setActive = function (i) {
  if (S.active === i) return;
  S.active = i; VP.forEach((v) => v.root.classList.toggle('active', v.i === i));
  if (!S.sync && S.vpn[i] !== S.n) { S.n = S.vpn[i]; A.emit('slice'); }
  A.emit('active'); A.redraw();
};
A.resetView = function () {
  S.view = {z: 1, dx: 0, dy: 0}; S.vpv = S.vpv.map(() => ({z: 1, dx: 0, dy: 0})); S.wl = {}; S.rulers = []; S.ruler = null; S.pview = {cor: {z: 1, dx: 0, dy: 0}, sag: {z: 1, dx: 0, dy: 0}};
  for (const C of [S.cur, S.cmp]) if (C) { C.tiles.clear(); for (const p in C.pc || {}) C.pc[p].tiles.clear(); } A.emit('wl'); A.emit('measure'); A.redraw();
};
/* centre the view on a structure of the current slice */
A.focusOn = function (name, zoom) {
  const C = S.cur, I = C && C.sliceInfo(S.n), s = I && I.byName[name], f = C && C.meta.fit; if (!s) return false;
  const v = {z: zoom || 3, dx: s.cx - (f[0] + f[2]) / 2, dy: s.cy - (f[1] + f[3]) / 2};
  if (S.sync) S.view = v; else S.vpv[S.active] = v;
  A.redraw(); return true;
};
A.on('draw', () => { for (const i of A.visibleVps()) if (VP[i]) VP[i].draw(); });
A.on('cursor', () => { for (const i of A.visibleVps()) if (VP[i]) VP[i].overlay(); });
if (window.ResizeObserver) new ResizeObserver(() => A.redraw()).observe(document.documentElement);
window.addEventListener('resize', () => A.redraw());
})();
