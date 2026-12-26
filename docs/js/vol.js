/* The 3D series at their own resolution. PD-FS, STIR and DW-PSIF were acquired as volumes: meta.vol and the files vol_PD, vol_STIR and vol_PSIF hold
   one axial plane every 0.5 mm, vol_labels the structures on every plane. A viewport with one of these series moves in steps of 0.5 mm; T1-TSE and
   T2-FS-TSE (slices 3.5 mm apart) follow to the nearest acquired slice. The coronal and sagittal planes are cut from the same volumes.
   Without volumes, and while they load, the averaged slices and the stored reformats (mpr.js) are shown. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, Case = A.Case;
const KEEP = 'mrn-wrist-atlas-3d-series', RAW = {c: 127.5, w: 255, inv: false};
/* fine: 0.5-mm planes (default), or the averaged slices, which have less noise; the choice is remembered in this browser */
S.fine = true; try { S.fine = localStorage.getItem(KEEP) !== 'mean'; } catch (e) { /* private window: the default */ }
A.setFine = function (on) { S.fine = on; try { localStorage.setItem(KEEP, on ? 'fine' : 'mean'); } catch (e) { /* not remembered */ } if (!on) A.setSlice(S.n); A.emit('toolbar'); A.layoutGrid(); };
A.phone = () => A.compact() || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/* ------------------------------------------------------------------ loading: a file when it is first needed, on a phone one after the other */
const waiting = []; let running = 0;
function queue(job) { waiting.push(job); next(); }
function next() { while (waiting.length && running < (A.phone() ? 1 : 2)) { running++; waiting.shift()().then(() => { running--; next(); }); } }
const pause = () => new Promise((r) => setTimeout(r));
const open = (C) => C === S.cur || C === S.cmp;
Case.prototype.hasVol = function (key) { const v = this.meta.vol; return !!v && (key === undefined || v.sequences.indexOf(key) >= 0); };
/* the volume of a series: {d: grey values, plane after plane, w x h x n; gain: see below}; null while it loads. state: 1 loading, 2 ready, 3 failed */
Case.prototype.volume = function (key) {
  if (!this.hasVol(key)) return null;
  const V = this.vols || (this.vols = {}); if (V[key]) return V[key].state === 2 ? V[key] : null;
  const o = V[key] = {state: 1};
  queue(async () => {
    if (!open(this)) { delete V[key]; return; }
    try { o.d = await greys(await A.fetchData(this.id + '/vol_' + key, 'jpg'), this.meta.vol); o.gain = await gains(this, key, o.d); o.state = 2; }
    catch (e) { o.state = 3; console.warn('Volume of ' + key + ' not loaded; the averaged slices are used. ' + e); }
    A.emit('volume', this); A.redraw();
  });
  return null;
};
/* the labels of the volumes: a sheet like the other label maps, with planes instead of slices */
Case.prototype.volLabels = function () {
  if (this.vlab) return this.vlab;
  if (!this.vlabState && this.hasVol()) {
    this.vlabState = 1;
    queue(async () => {
      if (!open(this)) { this.vlabState = 0; return; }
      try {
        const v = this.meta.vol, img = await A.grayPNG(await A.fetchData(this.id + '/vol_labels', 'png')), d = img.data, id = new Uint8Array(256);
        for (const k in this.names) id[k] = +k;
        for (let i = 0; i < d.length; i++) d[i] = id[d[i]];
        this.vlab = {w: img.width, h: img.height, d: d, f: v.labels_factor || 1}; this.vlabState = 2;
      } catch (e) { this.vlabState = 3; console.warn('Labels of the volumes not loaded; the averaged slices are used. ' + e); }
      A.emit('volume', this); A.redraw();
    });
  }
  return null;
};
/* Each series was corrected for distortion in its own way, so the same tissue can lie up to 1 mm or more apart in two of them. The labels of the volumes were
   drawn on T1-TSE; meta.vol.warp says how far from there each series shows the tissue: nodes every `step` pixels, on every slice, in units of 1/`per` pixel.
   Returns the function (q, x, y) -> row of label positions, or null where a series has no warp. */
Case.prototype.bend = function (key) {
  const w = (this.meta.vol || {}).warp, b = this.bends || (this.bends = {}); if (!key || !w || !w[key]) return null; if (b[key]) return b[key];
  const s = atob(w[key]), d = new Int8Array(s.length), gw = w.gw, gh = w.gh, N = gw * gh * 2, st = w.step, nz = d.length / N, k = this.meta.vol.per_slice; for (let i = 0; i < d.length; i++) d[i] = s.charCodeAt(i);
  let last = -1; const P = new Float32Array(N);
  /* shift of the point (x, y) of plane q, in pixels of the volume */
  return (b[key] = function (q, x, y, o) {
    if (q !== last) { const p = Math.min(nz - 1, q / k), n = Math.min(nz - 2, Math.floor(p)), t = p - n; for (let i = 0; i < N; i++) P[i] = (d[n * N + i] * (1 - t) + d[(n + 1) * N + i] * t) / w.per; last = q; }
    const u = A.clamp(x / st, 0, gw - 1.001), v = A.clamp(y / st, 0, gh - 1.001), i = u | 0, j = v | 0, a = u - i, c = v - j, m = 2 * (j * gw + i), n = m + 2 * gw, w0 = (1 - a) * (1 - c), w1 = a * (1 - c), w2 = (1 - a) * c, w3 = a * c;
    o[0] = P[m] * w0 + P[m + 2] * w1 + P[n] * w2 + P[n + 2] * w3; o[1] = P[m + 1] * w0 + P[m + 3] * w1 + P[n + 1] * w2 + P[n + 3] * w3; return o;
  });
};
/* the grey values of a sheet of planes, read one row of the sheet at a time (little memory, and the page stays responsive) */
async function greys(blob, v) {
  const im = await A.bitmap(blob), cv = document.createElement('canvas'), g = cv.getContext('2d', {willReadFrequently: true}), W = im.width, out = new Uint8Array(v.w * v.h * v.n);
  cv.width = W; cv.height = v.h;
  for (let r = 0; r * v.cols < v.n; r++) {
    g.drawImage(im, 0, r * v.h, W, v.h, 0, 0, W, v.h); const p = g.getImageData(0, 0, W, v.h).data;
    for (let c = 0, q = r * v.cols; c < v.cols && q < v.n; c++, q++) for (let y = 0, o = q * v.w * v.h; y < v.h; y++) for (let x = 0, i = 4 * (y * W + c * v.w); x < v.w; x++, i += 4) out[o++] = p[i];
    await pause();
  }
  if (im.close) im.close();
  return out;
}
/* the slices of a sheet on the pixels of the volume, slice after slice */
function onGrid(C, im) {
  const v = C.meta.vol, t = C.t, A2 = v.from_axial, a = A2[0][0], c = A2[1][1], cv = document.createElement('canvas'), g = cv.getContext('2d', {willReadFrequently: true}), out = new Uint8Array(v.w * v.h * C.nz);
  cv.width = v.w; cv.height = v.h; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (let n = 0, o = 0; n < C.nz; n++) {
    g.fillStyle = '#000'; g.fillRect(0, 0, v.w, v.h);
    g.drawImage(im, (n % t.cols) * t.w, Math.floor(n / t.cols) * t.h, t.w, t.h, A2[0][2] + 0.5 - 0.5 * a, A2[1][2] + 0.5 - 0.5 * c, a * t.w, c * t.h);
    const p = g.getImageData(0, 0, v.w, v.h).data; for (let i = 0; i < p.length; i += 4) out[o++] = p[i];
  }
  return out;
}
const sheet = (C, key) => new Promise((res) => { const f = () => C.image(key) || C.imgState[key] === 3 ? res(C.img[key] || null) : setTimeout(f, 80); f(); });
/* The averaged slices were scaled one by one when they were made, the volumes as a whole. An axial plane is shown with the brightness of the slices at
   its level, so that the picture does not jump when the volume replaces the slice; the coronal and sagittal planes need no such gain. */
async function gains(C, key, d) {
  const v = C.meta.vol, im = await sheet(C, key), g = new Float32Array(v.n).fill(1); if (!im) return g;
  const s = onGrid(C, im), N = v.w * v.h, at = [];
  for (let n = 0; n < C.nz; n++) { const o = Math.min(v.n - 1, n * v.per_slice) * N; let a = 0, b = 0; for (let i = 0; i < N; i += 3) { const x = s[n * N + i], y = d[o + i]; if (x < 245 && y > 6) { a += x; b += y; } } at.push(b > 500 ? A.clamp(a / b, 0.4, 2.5) : 1); }
  for (let q = 0; q < v.n; q++) { const p = Math.min(C.nz - 1, q / v.per_slice), n = Math.min(C.nz - 2, Math.floor(p)); g[q] = at[n] + (at[n + 1] - at[n]) * (p - n); }
  return g;
}
/* a 2D sequence on the pixels of the volume, for its coronal and sagittal planes; the steps in brightness from slice to slice are evened out */
Case.prototype.stack = function (key) {
  const B = this.stacks || (this.stacks = {}); if (B[key]) return B[key]; const im = this.image(key); if (!im) return null;
  const v = this.meta.vol, N = v.w * v.h, nz = this.nz, d = onGrid(this, im), lg = [0], lv = (this.meta.level || {})[key] || [];
  for (let n = 1; n < nz; n++) { const r = []; for (let i = 0; i < N; i += 7) { const a = d[(n - 1) * N + i], b = d[n * N + i]; if (a > 12 && b > 12 && a < 245 && b < 245) r.push(Math.log(a / b)); } r.sort((a, b) => a - b); lg.push(lg[n - 1] + (r.length > 40 ? r[r.length >> 1] : 0)); }
  for (let n = 0; n < nz; n++) { let s = 0, m = 0; for (let k = -12; k <= 12; k++) { const w = Math.exp(-k * k / 32); s += w * lg[A.clamp(n + k, 0, nz - 1)]; m += w; } const f = Math.exp(lg[n] - s / m); for (let i = n * N; i < (n + 1) * N; i++) d[i] = Math.min(255, d[i] * f); }
  /* where the slices lie, in slices of T1-TSE (a sequence can lie a little off: meta.level, in mm) */
  return (B[key] = {d: d, z: Array.from({length: nz}, (x, n) => n + (lv[n] || 0) / this.meta.grid.dz)});
};
/* a grey picture of w x h pixels in the window of its sequence, kept for a while; at: where it lies in the pixels of the slices */
function picture(C, id, w, h, wl, gain, fill, at) {
  const k = id + '|' + wl.c + '|' + wl.w + '|' + (wl.inv ? 1 : 0); let c = C.tiles.get(k); if (c) return c;
  const b = new Uint8Array(w * h), lut = A.lut(wl, gain); fill(b); c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), im = g.createImageData(w, h), p = im.data; for (let i = 0, o = 0; i < b.length; i++, o += 4) { p[o] = p[o + 1] = p[o + 2] = lut[b[i]]; p[o + 3] = 255; }
  g.putImageData(im, 0, 0); c.at = at; C.tiles.set(k, c); if (C.tiles.size > 60) C.tiles.delete(C.tiles.keys().next().value);
  return c;
}

/* ------------------------------------------------------------------ the axial planes as an examination of its own: the pixels (x, y) of the slices, and planes instead of slices */
function Fine(C) {
  const v = C.meta.vol, k = v.per_slice, L = C.meta.landmarks, lm = {}, A2 = v.from_axial, f = v.labels_factor || 1;
  for (const n in L) lm[n] = Array.isArray(L[n]) ? L[n].map((x) => x * k) : L[n] === null ? null : L[n] * k;
  Case.call(this, C.id + '|planes', Object.assign({}, C.meta, {slices: v.n, grid: {vx: C.meta.grid.vx, dz: v.step}, levels: [], landmarks: lm, level: null}));
  this.parent = C; this.v = v; this.k = k;
  const a = A2[0][0], c = A2[1][1], x0 = 0.5 - (A2[0][2] + 0.5) / a, y0 = 0.5 - (A2[1][2] + 0.5) / c;       /* volume pixel edge (0, 0) in the pixels of the slices */
  this.m = [1 / a / f, x0, 1 / c / f, y0]; this.at = [x0, y0, v.w / a, v.h / c];
}
Fine.prototype = Object.create(Case.prototype);
Fine.prototype.constructor = Fine;
Fine.prototype.isFine = true;
Case.prototype.fine = function () { return this.fc || (this.fc = new Fine(this)); };
Fine.prototype.image = function (key) { return this.parent.image(key); };
Fine.prototype.labels = function () { return this.parent.labels(); };
Fine.prototype.seqLabels = () => null;
Fine.prototype.area = () => 0;
Fine.prototype.plane = function (p) { return this.parent.plane(p); };
Fine.prototype.toScene = function (x, y, q) { return this.parent.toScene(x, y, q / this.k); };
Fine.prototype.fromScene = function (P) { const r = this.parent.fromScene(P); return [r[0], r[1], r[2] * this.k]; };
/* a followed structure: its centre between two slices */
Fine.prototype.course = function (names) {
  const c = this.parent.course(names); if (!c) return null; const k = this.k, id = [].concat(names).join('|'); this.courses = this.courses || {};
  return this.courses[id] || (this.courses[id] = Array.from({length: this.nz}, (x, q) => { const n = Math.min(c.length - 2, Math.floor(q / k)), t = q / k - n; return [c[n][0] + (c[n + 1][0] - c[n][0]) * t, c[n][1] + (c[n + 1][1] - c[n][1]) * t]; }));
};
Fine.prototype.sliceInfo = function (q, key) {
  const L = this.parent.volLabels(), v = this.v; if (!L) return null;
  const B = this.parent.bend(key), ck = (B ? key : '') + '|' + q, I = this.info.get(ck); if (I) return I;
  const f = L.f, w = v.w * f, h = v.h * f, ids = new Uint8Array(w * h), o = Math.floor(q / v.cols) * h * L.w + (q % v.cols) * w, e = [0, 0];
  if (!B) for (let y = 0; y < h; y++) ids.set(L.d.subarray(o + y * L.w, o + y * L.w + w), y * w);
  else for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    B(q, (x + 0.5) / f - 0.5, (y + 0.5) / f - 0.5, e); const X = Math.round(x + e[0] * f), Y = Math.round(y + e[1] * f); if (X >= 0 && Y >= 0 && X < w && Y < h) ids[i] = L.d[o + Y * L.w + X];
  }
  return this.keep(ck, A.regions(this, q, ids, w, h, this.m));
};
Fine.prototype.tileCanvas = function (key, q) {
  const V = this.parent.volume(key), N = this.v.w * this.v.h;
  return V && picture(this, key + '|' + q, this.v.w, this.v.h, A.wl(key), V.gain[q], (b) => b.set(V.d.subarray(q * N, (q + 1) * N)), this.at);
};
Fine.prototype.bodyMask = function (q) {
  const I = this.sliceInfo(q); if (!I || I.mask) return I && I.mask; const w = this.t.w, h = this.t.h, m = I.m, ids = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const v = Math.floor((y + 0.5 - m[3]) / m[2]); if (v < 0 || v >= I.h) continue; for (let x = 0; x < w; x++) { const u = Math.floor((x + 0.5 - m[1]) / m[0]); if (u >= 0 && u < I.w) ids[y * w + x] = I.ids[v * I.w + u]; } }
  return (I.mask = A.inside(ids, w, h));
};

/* ------------------------------------------------------------------ coronal and sagittal planes cut from the volumes (T1-TSE and T2-FS-TSE: between their slices) */
function Cut(C, p) {
  const v = C.meta.vol, w = p === 'cor' ? v.w : v.h, M = C.meta;
  Case.call(this, C.id + '|' + p, {tile: {w: w, h: v.n, cols: 1}, slices: p === 'cor' ? v.h : v.w, grid: {vx: v.step, dz: v.step}, levels: [], sequences: C.planeSeqs().map((k) => ({key: k})),
    labels: {names: M.labels.names, colours: M.labels.colours, groups: M.labels.groups}, landmarks: {pisiform: 0, hamate: 0, druj: null, retinaculum: null},
    fit: [0, 0, w, v.n], box: [0, 0, w, v.n], orient: M.orient, mirrored: M.mirrored, patient: M.patient, side: M.side, examination: M.examination, months: M.months, postop: M.postop});
  this.parent = C; this.p = p; this.v = v;
}
A.Cut = Cut;
Cut.prototype = Object.create(Case.prototype);
Cut.prototype.constructor = Cut;
Cut.prototype.isPlane = true;
Cut.prototype.labels = Cut.prototype.seqLabels = () => null;
Cut.prototype.area = () => 0;
Cut.prototype.mm = function (n) { return n * this.v.step; };
/* scene point of pixel (x, y) of plane s, and back: the fingers are at the top, x runs as on the axial images (coronal) or from palmar to dorsal (sagittal) */
Cut.prototype.toScene = function (x, y, s) {
  const v = this.v, A2 = v.from_axial, i = this.p === 'cor' ? x - 0.5 : s, j = this.p === 'cor' ? s : x - 0.5;
  return this.parent.toScene((i - A2[0][2]) / A2[0][0] + 0.5, (j - A2[1][2]) / A2[1][1] + 0.5, (v.n - 0.5 - y) / v.per_slice);
};
Cut.prototype.fromScene = function (P) {
  const v = this.v, A2 = v.from_axial, r = this.parent.fromScene(P), i = A2[0][0] * (r[0] - 0.5) + A2[0][2], j = A2[1][1] * (r[1] - 0.5) + A2[1][2], y = v.n - 0.5 - r[2] * v.per_slice;
  return this.p === 'cor' ? [i + 0.5, y, j] : [j + 0.5, y, i];
};
Cut.prototype.sliceInfo = function (s, key) {
  const L = this.parent.volLabels(), v = this.v; if (!L) return null;
  const B = this.parent.bend(key), ck = (B ? key : '') + '|' + s, e = [0, 0]; let I = this.info.get(ck); if (I) return I;
  const f = L.f, cor = this.p === 'cor', w = this.t.w * f, h = v.n * f, ids = new Uint8Array(w * h), W = v.w * f, H = v.h * f, c = s * f + (f >> 1);
  for (let r = 0; r < h; r++) {
    const q = v.n - 1 - Math.floor(r / f), o = Math.floor(q / v.cols) * H * L.w + (q % v.cols) * W;
    if (B) for (let x = 0; x < w; x++) {
      const a = cor ? x : c, b = cor ? c : x; B(q, (a + 0.5) / f - 0.5, (b + 0.5) / f - 0.5, e); const X = Math.round(a + e[0] * f), Y = Math.round(b + e[1] * f); if (X >= 0 && Y >= 0 && X < W && Y < H) ids[r * w + x] = L.d[o + Y * L.w + X];
    } else if (cor) ids.set(L.d.subarray(o + c * L.w, o + c * L.w + w), r * w); else for (let x = 0; x < w; x++) ids[r * w + x] = L.d[o + x * L.w + c];
  }
  return this.keep(ck, A.regions(this, s, ids, w, h, [1 / f, 0, 1 / f, 0]));
};
/* the grey values of plane s: from the volume of a 3D series, or (T1-TSE, T2-FS-TSE, and a 3D series while its volume loads) between the slices; null while they load */
Cut.prototype.filler = function (key, s) {
  const v = this.v, cor = this.p === 'cor', N = v.w * v.h, w = this.t.w, st = cor ? 1 : v.w, o = cor ? s * v.w : s, vol = this.parent.volume(key), V = vol || this.parent.stack(key); if (!V) return null;
  return {id: (vol ? 'v|' : 's|') + key + '|' + s, fill: (b) => {
    let n = 0;
    for (let y = v.n - 1; y >= 0; y--) {
      const q = v.n - 1 - y; let a = o + q * N, c = a, t = 0;
      if (!vol) { const p = q / v.per_slice; while (n > 0 && V.z[n] > p) n--; while (n < V.z.length - 2 && V.z[n + 1] <= p) n++; t = A.clamp((p - V.z[n]) / (V.z[n + 1] - V.z[n]), 0, 1); a = o + n * N; c = a + N; }
      for (let x = 0, r = y * w; x < w; x++, r++) b[r] = t ? V.d[a + x * st] * (1 - t) + V.d[c + x * st] * t : V.d[a + x * st];
    }
  }};
};
Cut.prototype.tileCanvas = function (key, s) { const f = this.filler(key, s); return f && picture(this, f.id, this.t.w, this.t.h, A.wl(key), 1, f.fill); };
/* plane s as it is, for the nerve strip: the picture, where the plane begins in it, and from what it was made */
Cut.prototype.source = function (key, s) { const f = this.filler(key, s); return f && [picture(this, 'strip|' + f.id, this.t.w, this.t.h, RAW, 1, f.fill), 0, 0, f.id]; };

/* ------------------------------------------------------------------ which viewports show planes */
/* tests stay on the slices, whose labels were checked one by one, and so does the label editor (?qa) */
A.slicesOnly = () => S.mode === 'test' || !!S.qa;
/* does examination C show a 3D series in 0.5-mm planes now? */
A.fineOn = (C, key) => S.fine && !A.slicesOnly() && C.hasVol(key) && !!C.vlab && !!(C.vols && C.vols[key] && C.vols[key].state === 2);
/* load what a viewport on screen needs; the averaged slice is shown meanwhile. true while something is still loading */
A.fineLoad = function (C, key) {
  if (!S.fine || A.slicesOnly() || !C.hasVol(key)) return false;
  C.volume(key); C.volLabels(); const V = C.vols[key]; return V.state === 1 && C.vlabState !== 3 || C.vlabState === 1 && V.state !== 3;
};
})();
