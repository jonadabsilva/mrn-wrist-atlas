/* Coronal and sagittal reformats (as on a PACS): one stack per plane, cut from the volumes of the examination (vol.js), or stored as files where an
   examination has no volumes, with the 3D label map drawn on them.
   A viewport shows its sequence in one plane (S.vplane); each plane has its own slice (S.pn) and view (S.pview). Points are exchanged between
   planes through the coordinates of the 3D scene: clicking a point moves the other planes there, reference lines show where the other planes cut. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, Case = A.Case;
A.PLANES = ['ax', 'cor', 'sag'];
A.PLANE_NAMES = {ax: 'Axial', cor: 'Coronal', sag: 'Sagittal'};
A.PLANE_SHORT = {ax: 'Ax', cor: 'Cor', sag: 'Sag'};
S.vplane = ['ax', 'ax', 'ax', 'ax', 'ax', 'ax', 'ax', 'ax'];
S.mpr = null;                          /* the screen before the three planes were opened */
S.pn = {cor: 0, sag: 0};
S.pview = {cor: {z: 1, dx: 0, dy: 0}, sag: {z: 1, dx: 0, dy: 0}};
S.reflines = true;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* exact transform from axial slice pixels to the scene (mpr.axial_to_scene, fitted on the image grid), when the build provides it */
const geoTo = Case.prototype.toScene, geoFrom = Case.prototype.fromScene;
Case.prototype.toScene = function (x, y, n) {
  const G = this.meta.mpr && this.meta.mpr.axial_to_scene; if (!G) return geoTo.call(this, x, y, n);
  const v = [x - 0.5, y - 0.5, n, 1]; return [0, 1, 2].map((r) => G[r][0] * v[0] + G[r][1] * v[1] + G[r][2] * v[2] + G[r][3]);
};
Case.prototype.fromScene = function (p) {
  const G = this.meta.mpr && this.meta.mpr.axial_to_scene; if (!G) return geoFrom.call(this, p);
  if (!this.Ginv) {
    const a = G.map((r) => r.slice(0, 3)), d = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    const c = (i, j) => { const r = [0, 1, 2].filter((k) => k !== j), s = [0, 1, 2].filter((k) => k !== i); return ((i + j) % 2 ? -1 : 1) * (a[r[0]][s[0]] * a[r[1]][s[1]] - a[r[0]][s[1]] * a[r[1]][s[0]]); };
    this.Ginv = [0, 1, 2].map((i) => [0, 1, 2].map((j) => c(i, j) / d));
  }
  const q = [p[0] - G[0][3], p[1] - G[1][3], p[2] - G[2][3]], r = this.Ginv.map((row) => dot(row, q));
  return [r[0] + 0.5, r[1] + 0.5, r[2]];
};
Case.prototype.hasPlanes = function () { return !!(this.meta.vol || this.meta.mpr && this.meta.mpr.planes); };
/* are the planes cut from the volumes? The label editor (?qa) paints on the stored reformats, as long as there are any */
Case.prototype.cuts = function () { return !!this.meta.vol && !(S.qa && this.meta.mpr && this.meta.mpr.planes); };
/* the sequences that can be shown in the coronal and sagittal planes */
Case.prototype.planeSeqs = function () { return !this.hasPlanes() ? [] : this.cuts() ? this.meta.sequences.map((s) => s.key).filter((k) => k === 'T1' || k === 'T2FS' || this.hasVol(k)) : this.meta.mpr.sequences; };
/* the reformat stack of plane p ('cor' or 'sag') as an examination of its own (same structures, its own tiles) */
Case.prototype.plane = function (p) {
  if (p === 'ax' || !this.hasPlanes()) return this;
  this.pc = this.pc || {};
  return this.pc[p] || (this.pc[p] = this.cuts() ? new A.Cut(this, p) : new PlaneCase(this, p));
};
function PlaneCase(C, p) {
  const M = C.meta.mpr, pl = M.planes[p];
  const meta = {tile: {w: pl.w, h: pl.h, cols: M.cols}, slices: pl.n, grid: {vx: M.px_mm, dz: M.step_mm}, levels: [], sequences: M.sequences.map((k) => ({key: k})),
    labels: {names: C.meta.labels.names, colours: C.meta.labels.colours, groups: C.meta.labels.groups}, landmarks: {pisiform: 0, hamate: 0, druj: null, retinaculum: null},
    fit: [0, 0, pl.w, pl.h], box: [0, 0, pl.w, pl.h], orient: C.meta.orient, mirrored: C.meta.mirrored, patient: C.meta.patient, side: C.meta.side, examination: C.meta.examination, months: C.meta.months, postop: C.meta.postop};
  Case.call(this, C.id + '|' + p, meta); this.parent = C; this.p = p; this.base = C.id; this.M = M;
}
PlaneCase.prototype = Object.create(Case.prototype);
PlaneCase.prototype.constructor = PlaneCase;
PlaneCase.prototype.isPlane = true;
PlaneCase.prototype.image = function (key) {
  if (this.img[key]) return this.img[key];
  if (!this.imgState[key] && this.has(key)) {
    this.imgState[key] = 1;
    A.fetchData(this.base + '/' + this.p + '_' + key, 'jpg').then((b) => A.bitmap(b)).then((b) => { this.img[key] = b; this.imgState[key] = 2; A.redraw(); })
      .catch((e) => { this.imgState[key] = 3; A.fail(e); });
  }
  return null;
};
PlaneCase.prototype.labels = function () {
  if (this.lab) return this.lab;
  if (!this.labState) {
    this.labState = 1;
    A.fetchData(this.base + '/' + this.p + '_labels', 'png').then((b) => A.grayPNG(b)).then((img) => {
      const d = img.data; for (let i = 0; i < d.length; i++) if (d[i] && !this.names[d[i]]) d[i] = 0;
      this.lab = {w: img.width, h: img.height, d: d, f: this.M.labels_factor, key: this.p}; this.labState = 2; A.emit('labels', this); A.redraw();
    }).catch((e) => { this.labState = 3; A.fail(e); });
  }
  return null;
};
PlaneCase.prototype.seqLabels = function () { return null; };
/* slice z as it is, for the nerve strip: the picture, and where the slice begins in it */
PlaneCase.prototype.source = function (key, z) { const im = this.image(key); return im && [im, (z % this.t.cols) * this.t.w, Math.floor(z / this.t.cols) * this.t.h]; };
PlaneCase.prototype.area = function () { return 0; };
PlaneCase.prototype.mm = function (n) { return n * this.M.step_mm; };
/* scene point of tile pixel (x, y) of slice s, and back */
PlaneCase.prototype.toScene = function (x, y, s) {
  const M = this.M, ax = M.axes, o = M.origin, px = M.px_mm, st = M.step_mm;
  const a = o[0] + (x - 0.5) * px, c = o[2] - (y - 0.5) * px;
  if (this.p === 'cor') { const b = o[1] + s * st; return [0, 1, 2].map((i) => a * ax.ux[i] + b * ax.uy[i] + c * ax.uz[i]); }
  const b = o[1] + (x - 0.5) * px, a2 = o[0] + s * st; return [0, 1, 2].map((i) => a2 * ax.ux[i] + b * ax.uy[i] + c * ax.uz[i]);
};
PlaneCase.prototype.fromScene = function (P) {
  const M = this.M, ax = M.axes, o = M.origin, px = M.px_mm, st = M.step_mm, a = dot(P, ax.ux), b = dot(P, ax.uy), c = dot(P, ax.uz), y = (o[2] - c) / px + 0.5;
  return this.p === 'cor' ? [(a - o[0]) / px + 0.5, y, (b - o[1]) / st] : [(b - o[1]) / px + 0.5, y, (a - o[0]) / st];
};

/* ------------------------------------------------------------------ plane of a viewport */
A.planeOf = (i) => (A.isSeq(S.vps[i]) || S.vps[i] === 'map') ? (S.vplane[i] || 'ax') : 'ax';
A.planeOk = (C, i) => { const p = A.planeOf(i), k = S.vps[i]; return p === 'ax' || (C && C.hasPlanes() && (k === 'map' || C.planeSeqs().indexOf(k) >= 0)); };
/* the examination a viewport shows, or its reformat stack, or the 0.5-mm planes of its 3D series (the anatomy map follows a 3D series beside it), and the slice or plane */
A.vpCase = function (i) {
  const C = A.caseOf(S.sides[i]), p = A.planeOf(i), k = S.vps[i]; if (!C) return null; if (p !== 'ax' && A.planeOk(C, i)) return C.plane(p);
  return p === 'ax' && (k === 'map' ? A.visibleVps().some((j) => S.sides[j] === S.sides[i] && A.planeOf(j) === 'ax' && A.fineOn(C, S.vps[j])) : A.fineOn(C, k)) ? C.fine() : C;
};
A.vpN = function (C, i) {
  if (C && C.isFine) return A.clamp(Math.round(A.posOf(C.parent, i) * C.k), 0, C.nz - 1);
  if (!C || !C.isPlane) return A.sliceOf(C, i);
  /* the two examinations can have planes of different spacing: the same distance from the middle */
  const T = S.cur.plane(C.p), n = C === T || !T.isPlane ? S.pn[C.p] : (S.pn[C.p] - T.nz / 2) * T.meta.grid.dz / C.meta.grid.dz + C.nz / 2; return A.clamp(Math.round(n), 0, C.nz - 1);
};
/* the next image of the series in viewport i, d images on: a 0.5-mm plane of a 3D series, a reformat, or an acquired slice */
A.step = function (i, d) {
  const C = A.vpCase(i); if (!C) return; if (C.isPlane) return A.setPlaneSlice(C.p, S.pn[C.p] + d);
  S.mover = i; if (C.isFine) A.setPos(A.vpPos(i) + d / A.per(), i); else A.setSlice(A.vpSlice(i) + d, i);
};
/* go to a point between the slices: to the 0.5-mm plane when a 3D series is on screen, else to the nearest slice */
A.goPos = function (p) { const j = A.visibleVps().find((i) => { const C = S.sides[i] === 'A' && A.vpCase(i); return C && C.isFine && A.isSeq(S.vps[i]); }); if (j === undefined) return A.setSlice(p); S.mover = j; A.setPos(p); };
A.planeView = (p) => S.pview[p];
A.setPlane = function (i, p) { S.vplane[i] = p; A.centrePlanes(false); A.layoutGrid(); };
A.setPlaneSlice = function (p, s) {
  const C = S.cur && S.cur.plane(p); if (!C || !C.isPlane) return;
  s = A.clamp(Math.round(s), 0, C.nz - 1); if (s === S.pn[p]) return; S.pn[p] = s; S.cursor = null; A.emit('plane'); A.redraw();
};
/* move every plane to a point of the scene: the axial slice nearest to it, and the coronal and sagittal slices through it */
A.goPoint = function (P, from) {
  const C = S.cur; if (!C || !P) return;
  if (from !== 'ax') A.goPos(C.fromScene(P)[2]);
  if (C.hasPlanes()) for (const p of ['cor', 'sag']) if (p !== from) { const q = C.plane(p).fromScene(P); S.pn[p] = A.clamp(Math.round(q[2]), 0, C.plane(p).nz - 1); }
  A.emit('plane'); A.redraw();
};
/* start the reformats at the middle of the anatomy shown on the current axial slice */
A.centrePlanes = function (force) {
  const C = S.cur; if (!C || !C.hasPlanes()) return;
  if (!force && S.pnCase === C.id) return; S.pnCase = C.id;
  const b = C.meta.fit, P = C.toScene((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, S.n);
  for (const p of ['cor', 'sag']) S.pn[p] = A.clamp(Math.round(C.plane(p).fromScene(P)[2]), 0, C.plane(p).nz - 1);
  S.pview = {cor: {z: 1, dx: 0, dy: 0}, sag: {z: 1, dx: 0, dy: 0}};
};
A.on('case', () => { S.pnCase = null; A.centrePlanes(true); });
/* PACS hanging: a 3D series in three planes (that of the active viewport, else PD-FS: the 2D sequences are not suited to reformats); a second call gives the screen back as it was */
A.mprLayout = function () {
  if (S.mpr) { const k = S.mpr; S.mpr = null; return A.unsnap(k); }
  const k = S.vps[S.active], C = S.cur, kk = C && k !== 'T1' && k !== 'T2FS' && C.planeSeqs().indexOf(k) >= 0 ? k : 'PD', was = A.snap();
  S.vps = S.vps.slice(); S.vps[0] = kk; S.vps[1] = kk; S.vps[2] = kk; S.vplane[0] = 'ax'; S.vplane[1] = 'cor'; S.vplane[2] = 'sag'; S.sides[0] = S.sides[1] = S.sides[2] = 'A';
  A.centrePlanes(false); S.layout = '1x3'; S.enlarged = -1; S.mpr = was; A.layoutGrid();
};

/* ------------------------------------------------------------------ reference lines: where another plane cuts this one */
/* f(P) = value of the plane's own coordinate at scene point P; the line on this viewport's slice where f = level */
function cutLine(Cv, n, f, level) {
  const t = Cv.t, P00 = Cv.toScene(0, 0, n), P10 = Cv.toScene(1, 0, n), P01 = Cv.toScene(0, 1, n);
  const a = f(P00), bx = f(P10) - a, by = f(P01) - a, pts = [];
  /* a + bx * x + by * y = level, clipped to the tile */
  const tryX = (x) => { if (Math.abs(by) < 1e-9) return; const y = (level - a - bx * x) / by; if (y >= 0 && y <= t.h) pts.push([x, y]); };
  const tryY = (y) => { if (Math.abs(bx) < 1e-9) return; const x = (level - a - by * y) / bx; if (x >= 0 && x <= t.w) pts.push([x, y]); };
  tryX(0); tryX(t.w); tryY(0); tryY(t.h);
  if (pts.length < 2) return null;
  let best = null, bd = -1; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (d > bd) { bd = d; best = [pts[i], pts[j]]; } }
  return best;
}
const REFCOL = {ax: '#ffe27a', cor: '#6fd3ff', sag: '#ff8ad8'};
/* lines to draw on viewport i (tile coordinates of its slice n): one per other plane shown somewhere on screen */
A.refLines = function (i, Cv, n) {
  if (!S.reflines || !S.cur || !S.cur.hasPlanes() || (Cv.parent || Cv) !== S.cur) return [];
  const C = S.cur, shown = new Set(A.visibleVps().filter((j) => S.vps[j] !== '3d' && A.planeOk(C, j)).map((j) => A.planeOf(j))), own = Cv.isPlane ? Cv.p : 'ax', out = [];
  if (shown.size < 2) return out;
  for (const p of shown) {
    if (p === own) continue;
    const T = C.plane(p), lvl = p === 'ax' ? A.vpPos() : S.pn[p], f = (P) => T.fromScene(P)[2], L = cutLine(Cv, n, f, lvl);
    if (L) out.push({p: p, a: L[0], b: L[1], col: REFCOL[p]});
  }
  return out;
};
A.REFCOL = REFCOL;
/* a point of the scene on viewport i: tile coordinates, if it lies within half a slice of the slice shown (axial images: half the distance of two acquired slices, reformats: 0.5 mm) */
A.onSlice = function (Cv, n, P) { const q = Cv.fromScene(P), dz = Cv.meta.grid.dz; return Math.abs(q[2] - n) * dz <= (Cv.isPlane ? Math.max(0.5, dz / 2) : (Cv.isFine ? Cv.k * dz : dz) / 2) + 0.01 ? q : null; };
/* words at the edges of a reformat */
A.planeWords = function (C, p) {
  const o = C.meta.orient, rad = o.radial === 'left', pal = o.palmar === 'top';
  const W = {palmar: 'palmar', dorsal: 'dorsal', radial: 'radial', ulnar: 'ulnar', distal: 'distal', proximal: 'proximal'};
  if (p === 'cor') return {up: W.distal, down: W.proximal, left: rad ? W.radial : W.ulnar, right: rad ? W.ulnar : W.radial};
  return {up: W.distal, down: W.proximal, left: pal ? W.palmar : W.dorsal, right: pal ? W.dorsal : W.palmar};
};
})();
