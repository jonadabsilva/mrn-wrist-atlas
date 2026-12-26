/* MR Neurography Atlas of the Wrist: state, data loading and the per-slice label geometry.
   Vanilla JavaScript, no build step. The only network requests are for the files beside this page. */
"use strict";
(function () {
const A = window.Atlas = {};
/* the release tag of this script (?v=… in index.html), passed on to the text of the atlas so that script and text are always of one release */
const VER = (function () { try { return new URL(document.currentScript.src).search || ''; } catch (e) { return ''; } })();
const $ = A.$ = (id) => document.getElementById(id);
A.el = function (tag, attrs, html) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) { if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
  if (html !== undefined) e.innerHTML = html;
  return e;
};
A.esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
A.fmt = (v, d) => (v === null || v === undefined || v === '' || isNaN(v)) ? '–' : (+v).toFixed(d === undefined ? 2 : d);
A.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
A.signed = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d === undefined ? 1 : d);
A.PACK = window.ATLAS_PACK || null;
const NERVE = 'median nerve (outlines)';

/* ------------------------------------------------------------------ state */
/* the hanging protocol: four sequences side by side; the anatomy map and 3D follow (the opening layout puts 3D in a tall panel on the right) */
A.HANG = ['T1', 'T2FS', 'PD', 'STIR', 'PSIF', 'FA', 'map', '3d'];
const S = A.S = {
  content: null, index: null, cur: null, cmp: null, n: 0,
  layout: '2x2', vps: A.HANG.slice(), sides: ['A', 'A', 'A', 'A', 'A', 'A', 'A', 'A'], enlarged: -1, active: 0,
  /* sync on: one slice (S.n) and one view (S.view) for all viewports; off: each viewport has its own (vpn, vpv),
     and S.n is the slice of the active viewport */
  sync: true, vpn: [0, 0, 0, 0, 0, 0, 0, 0], vpv: [], view: {z: 1, dx: 0, dy: 0}, wl: {},
  /* off: how far the position lies from slice S.n, in planes of 0.5 mm (always 0 where only slices are shown); vpo: the same for each viewport with sync off */
  off: 0, vpo: [0, 0, 0, 0, 0, 0, 0, 0],
  /* labels: outlines ('line') or areas ('fill') on the images; tags: names on the images, with lines to the margin;
     colourBy: one colour per tissue, or one per structure; hidden2d: tissues without labels on the images; peek: labels hidden while a key is held;
     track: structure kept in the centre while the slices move, or null */
  labels: 'off', lastLabels: 'line', tags: false, colourBy: 'tissue', hidden2d: new Set(), peek: false, track: null, near: 'hand', loupe: false,
  opacity: 0.45, names: true, nerveOutline: false, tool: 'window',
  mode: 'explore', sel: null, hover: null, cursor: null, revealed: new Set(),
  hidden3d: new Set(), hiddenGroups: new Set(['joint and sheath', 'connective tissue']), tractOnly: false, preset: 'all', nerve3d: 'anat', plane3d: 'image', thenar3d: 'ideal',
  rulers: [], ruler: null, cine: 0,
  quiz: null, tour: null, panel: 'structure'
};
const freshView = () => ({z: 1, dx: 0, dy: 0});
S.vpv = S.vpn.map(freshView);
/* window and level of a sequence (shared by every viewport that shows it); inv: grey scale inverted */
A.wl = (key) => S.wl[key] || (S.wl[key] = {c: 127.5, w: 255, inv: false});
A.WL_PRESETS = {default: {c: 127.5, w: 255}, narrow: {c: 90, w: 140}, wide: {c: 140, w: 360}};

/* ------------------------------------------------------------------ content helpers */
A.struct = (name) => (S.content.structures || {})[name] || null;
A.label = (name) => { const s = A.struct(name); return s ? s.label : name.charAt(0).toUpperCase() + name.slice(1); };
A.short = (name) => { const s = A.struct(name); return s ? s.short : ''; };
/* how the flexor retinaculum is seen after carpal tunnel release, in this examination: {tip, note, legend}, or null */
A.release = (C, name) => {
  const R = S.content.release, e = R && C && name === 'flexor retinaculum (transverse carpal ligament)' && R.exams[C.id]; if (!e) return null;
  const t = R[e[0]], f = (x) => x.replace('{slices}', e[1] || ''); return {tip: t.tip, note: f(t.note), legend: f(t.legend)};
};
A.labelIn = (C, name) => { const r = A.release(C, name); return A.label(name) + (r ? r.tip : ''); };
A.groupOf = (C, name) => { const s = A.struct(name); if (s && s.group) return s.group; const id = C && C.byName[name]; return (id && C.meta.labels.groups[id]) || 'other'; };
/* one colour for each tissue, told apart also with red-green colour blindness, the same on the images, on the map and in 3D; or the own colour of each structure */
A.TISSUE = {nerve: '#FFD23F', artery: '#FF5247', vein: '#6EA8FF', 'flexor tendon': '#5FD9B0', 'extensor tendon': '#5FD9B0', muscle: '#EE9A86', bone: '#E9E0C9', ligament: '#DE6BB5', 'retinaculum or fascia': '#DE6BB5', 'joint and sheath': '#8DB9CC', 'connective tissue': '#9aa3ad', fat: '#5b574a', skin: '#7a6a5e', other: '#a9a69c'};
A.ownColour = (C, name) => { const s = A.struct(name); if (s && s.colour) return s.colour; const id = C && C.byName[name]; return (id && C.meta.labels.colours[id]) || '#c8c8c8'; };
A.colour = (C, name) => S.colourBy === 'tissue' ? A.TISSUE[A.groupOf(C, name)] || A.TISSUE.other : A.ownColour(C, name);
/* what the reader switches on and off on the images: tissues, with the groups that belong to them */
A.TISSUES = [['nerve', 'Nerves', ['nerve']], ['artery', 'Arteries', ['artery']], ['vein', 'Veins', ['vein']], ['tendon', 'Tendons', ['flexor tendon', 'extensor tendon']], ['muscle', 'Muscles', ['muscle']], ['bone', 'Bones', ['bone']], ['ligament', 'Ligaments', ['ligament', 'retinaculum or fascia']]];
/* the tissue between the structures: not drawn in 3D until it is asked for */
A.BETWEEN = ['joint and sheath', 'connective tissue'];
A.tissueOf = (C, name) => { const g = A.groupOf(C, name), t = A.TISSUES.find((x) => x[2].indexOf(g) >= 0); return t ? t[0] : ''; };
A.groupName = (g) => (S.content.groups || {})[g] || (g.charAt(0).toUpperCase() + g.slice(1));
A.seq = (key) => (S.content.sequences || {})[key] || {name: key};
A.kindName = (k) => k === 'map' ? 'Anatomy map' : k === '3d' ? '3D reconstruction' : A.seq(k).name;

/* ------------------------------------------------------------------ data files (packed or plain) */
let keyPromise = null;
function b64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
A.b64 = b64;
function cryptoKey() {
  if (!keyPromise) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('This browser does not offer Web Crypto here. Open the atlas over https, or from http://localhost.'));
    keyPromise = crypto.subtle.importKey('raw', b64(A.PACK.key), 'AES-GCM', false, ['decrypt']);
  }
  return keyPromise;
}
async function gunzip(buf) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to unpack the data of the atlas (no DecompressionStream).');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
/* rel: path below data/ without extension; kind: json, jpg or png */
A.fetchData = async function (rel, kind) {
  if (!A.PACK) {
    const r = await fetch('data/' + rel + '.' + kind);
    if (!r.ok) throw new Error('Could not load ' + rel);
    return kind === 'json' ? r.json() : r.blob();
  }
  const r = await fetch('data/' + rel + '.bin');
  if (!r.ok) throw new Error('Could not load ' + rel);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!(buf[0] === 77 && buf[1] === 78 && buf[2] === 65 && buf[3] === 49)) throw new Error('Unexpected data file: ' + rel);
  let pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: buf.subarray(5, 17), additionalData: new TextEncoder().encode(rel)}, await cryptoKey(), buf.subarray(17));
  if (buf[4] & 1) pt = await gunzip(pt);
  if (kind === 'json') return JSON.parse(new TextDecoder().decode(pt));
  return new Blob([pt], {type: kind === 'png' ? 'image/png' : 'image/jpeg'});
};
/* label sheet decoded byte for byte (8-bit grayscale PNG). Drawing it on a canvas lets the browser apply colour
   management: Safari treats an untagged gray PNG as gamma 2.2 and converts it, which changes the structure ids of
   many pixels (stray dots outside a structure, holes inside it). Reading the PNG here keeps every id exact. */
async function grayPNG(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = v.getUint32(16), h = v.getUint32(20);
  if (b[24] !== 8 || b[25] !== 0 || b[28] !== 0) throw new Error('Label image: unexpected PNG format');
  const parts = []; let p = 8;
  while (p < b.length) { const n = v.getUint32(p), type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]); if (type === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); if (type === 'IEND') break; p += 12 + n; }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const out = new Uint8Array(w * h);
  for (let y = 0, s = 0; y < h; y++) {
    const f = raw[s++], o = y * w;
    for (let x = 0; x < w; x++, s++) {
      const a = x ? out[o + x - 1] : 0, up = y ? out[o - w + x] : 0, c = x && y ? out[o - w + x - 1] : 0, r = raw[s];
      let val;
      if (f === 0) val = r; else if (f === 1) val = r + a; else if (f === 2) val = r + up; else if (f === 3) val = r + ((a + up) >> 1);
      else { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); val = r + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
      out[o + x] = val & 255;
    }
  }
  return {width: w, height: h, data: out};
}
async function bitmap(blob) {
  try { return await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}); }
  catch (e) { return createImageBitmap(blob); }
}
A.grayPNG = grayPNG; A.bitmap = bitmap;

/* ------------------------------------------------------------------ smooth borders of the labels
   The label image gives one structure per pixel. Its borders are traced between the pixel centres (marching
   squares on the centres, one pass for all structures), where a slightly smoothed copy of the labels changes
   from one structure to the other. Every pixel centre keeps its structure, so no structure disappears or moves;
   two neighbours share one border, and where three or more meet they meet in one point. The loops are drawn as
   curves through the midpoints of their segments, so that the steps of the pixels are gone. */
const KR = 4, KSIG = 1.5, KEEP = 0.2, RELAX = 4, KW = [];
(function () { let s = 0; for (let k = -KR; k <= KR; k++) { KW.push(Math.exp(-k * k / (2 * KSIG * KSIG))); s += KW[k + KR]; } for (let k = 0; k <= 2 * KR; k++) KW[k] /= s; })();
/* ids: structure id of each pixel (0 = none), w x h. Returns a Map: id -> list of closed loops {p: [x0, y0, x1, y1, ...], hard: [0/1 per point]},
   in pixel coordinates (the centre of pixel (i, j) is i + 0.5, j + 0.5). */
/* a lone pixel of a structure that has more pixels on the slice joins the structure around it: drawn smooth, it was a small star */
A.despeckle = function (ids, w, h) {
  const n = new Map(); let out = null;
  for (let i = 0; i < ids.length; i++) { const v = ids[i]; if (v) n.set(v, (n.get(v) || 0) + 1); }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const a = ids[i]; if (!a || n.get(a) < 5) continue;
    let same = false;
    for (let j = -1; j <= 1 && !same; j++) for (let k = -1; k <= 1; k++) { const yy = y + j, xx = x + k; if ((j || k) && xx >= 0 && yy >= 0 && xx < w && yy < h && ids[yy * w + xx] === a) { same = true; break; } }
    if (same) continue;
    const c = new Map(); let best = 0, bc = -1;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { if (!j && !k) continue; const yy = y + j, xx = x + k, b = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : ids[yy * w + xx]; c.set(b, (c.get(b) || 0) + 1); }
    for (const [b, m] of c) if (m > bc) { bc = m; best = b; }
    if (!out) out = ids.slice(); out[i] = best;
  }
  return out || ids;
};
A.contours = function (ids, w, h) {
  ids = A.despeckle(ids, w, h);
  const W2 = w + 2, pos = new Map(), pieces = new Map();
  const id = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : ids[y * w + x];
  /* smoothed share of structure a minus that of structure b around the centre of pixel (x, y) */
  const diff = (x, y, a, b) => {
    let d = 0;
    for (let j = -KR; j <= KR; j++) {
      const yy = y + j, wj = KW[j + KR];
      if (yy < 0 || yy >= h) { if (a === 0) d += wj; else if (b === 0) d -= wj; continue; }
      let r = 0; const row = yy * w;
      for (let i = -KR; i <= KR; i++) { const xx = x + i, v = xx < 0 || xx >= w ? 0 : ids[row + xx]; if (v === a) r += KW[i + KR]; else if (v === b) r -= KW[i + KR]; }
      d += r * wj;
    }
    return d;
  };
  /* the point of the border on the segment between two neighbouring pixel centres of different structures */
  const vert = (k, x0, y0, x1, y1) => {
    let v = pos.get(k); if (v) return v;
    const a = id(x0, y0), b = id(x1, y1);
    let dp = diff(x0, y0, a, b), dq = diff(x1, y1, a, b);
    if (dp < KEEP) dp = KEEP; if (dq > -KEEP) dq = -KEEP;
    const t = dp / (dp - dq);
    v = [x0 + 0.5 + t * (x1 - x0), y0 + 0.5 + t * (y1 - y0)]; pos.set(k, v); return v;
  };
  const add = (label, s, e, j) => { if (!label) return; let m = pieces.get(label); if (!m) pieces.set(label, m = new Map()); m.set(s, {e: e, j: j}); };
  const V = [];
  for (let cy = -1; cy < h; cy++) for (let cx = -1; cx < w; cx++) {
    const l0 = id(cx, cy), l1 = id(cx + 1, cy), l2 = id(cx + 1, cy + 1), l3 = id(cx, cy + 1);
    if (l0 === l1 && l1 === l2 && l2 === l3) continue;
    /* points on the sides of the cell, clockwise from the top; "after" is the structure of the next corner */
    const kc = ((cy + 1) * W2 + cx + 1) * 2, kb = kc + W2 * 2; V.length = 0;
    if (l0 !== l1) V.push({k: kc, after: l1, v: vert(kc, cx, cy, cx + 1, cy)});
    if (l1 !== l2) V.push({k: kc + 3, after: l2, v: vert(kc + 3, cx + 1, cy, cx + 1, cy + 1)});
    if (l2 !== l3) V.push({k: kb, after: l3, v: vert(kb, cx, cy + 1, cx + 1, cy + 1)});
    if (l3 !== l0) V.push({k: kc + 1, after: l0, v: vert(kc + 1, cx, cy, cx, cy + 1)});
    const n = V.length;
    /* arc i runs along the sides from V[i] to V[i + 1] and belongs to V[i].after; its border inside the cell runs back from V[i + 1] to V[i] */
    if (n === 2) { add(V[0].after, V[1].k, V[0].k, null); add(V[1].after, V[0].k, V[1].k, null); }
    else if (n === 4 && l0 === l2 && l1 === l3) {
      /* two structures on the diagonals: the smoothed labels at the centre decide which one passes through */
      const dc = diff(cx, cy, l0, l1) + diff(cx + 1, cy, l0, l1) + diff(cx + 1, cy + 1, l0, l1) + diff(cx, cy + 1, l0, l1);
      if (dc >= 0) { add(l1, V[1].k, V[0].k, null); add(l1, V[3].k, V[2].k, null); add(l0, V[0].k, V[1].k, null); add(l0, V[2].k, V[3].k, null); }
      else { add(l0, V[2].k, V[1].k, null); add(l0, V[0].k, V[3].k, null); add(l1, V[1].k, V[2].k, null); add(l1, V[3].k, V[0].k, null); }
    } else {
      /* three or four structures: they meet in one point */
      const J = {p: [0, 0], ks: V.map((q) => q.k)};
      for (let i = 0; i < n; i++) add(V[i].after, V[(i + 1) % n].k, V[i].k, J);
    }
  }
  /* join the pieces of each structure into closed loops of border points (and meeting points) */
  const chains = [], nb = new Map();
  for (const [label, m] of pieces) {
    for (const s0 of m.keys()) {
      if (m.get(s0).done) continue;
      const ks = [], js = []; let k = s0, guard = 0;
      do { const pc = m.get(k); if (!pc || pc.done) break; pc.done = true; ks.push(k); js.push(pc.j); k = pc.e; } while (k !== s0 && ++guard < 1e6);
      if (ks.length < 2) continue;
      chains.push({label: label, ks: ks, js: js});
      for (let i = 0, n = ks.length; i < n; i++) if (!nb.has(ks[i])) nb.set(ks[i], [js[(i + n - 1) % n] || ks[(i + n - 1) % n], js[i] || ks[(i + 1) % n]]);
    }
  }
  /* relax each border point toward its two neighbours along the border, on its own segment between two pixel
     centres and never closer than 0.12 pixel to either centre: the steps of shallow borders flatten out */
  const at = (r) => typeof r === 'number' ? pos.get(r) : r.p, joints = new Set();
  for (const c of chains) for (const j of c.js) if (j) joints.add(j);
  const setJoints = () => { for (const J of joints) { let x = 0, y = 0; for (const k of J.ks) { const v = pos.get(k); x += v[0]; y += v[1]; } J.p = [x / J.ks.length, y / J.ks.length]; } };
  setJoints();
  for (let it = 0; it < RELAX; it++) {
    const next = [];
    for (const [k, r] of nb) {
      const v = pos.get(k), a = at(r[0]), b = at(r[1]), axis = k & 1, c = (a[axis] + b[axis]) / 2;
      const node = (k >> 1), lo = (axis ? Math.floor(node / W2) : node % W2) - 1 + 0.62;
      next.push(k, Math.min(lo + 0.76, Math.max(lo, v[axis] + 0.5 * (c - v[axis]))));
    }
    for (let i = 0; i < next.length; i += 2) { const k = next[i], v = pos.get(k); if (k & 1) pos.set(k, [v[0], next[i + 1]]); else pos.set(k, [next[i + 1], v[1]]); }
    setJoints();
  }
  const out = new Map();
  for (const c of chains) {
    const p = [], hard = [];
    for (let i = 0; i < c.ks.length; i++) { const v = pos.get(c.ks[i]); p.push(v[0], v[1]); hard.push(0); if (c.js[i]) { p.push(c.js[i].p[0], c.js[i].p[1]); hard.push(1); } }
    let L = out.get(c.label); if (!L) out.set(c.label, L = []); L.push({p: p, hard: hard});
  }
  return out;
};
/* a loop as a curve through the midpoints of its segments; the meeting points of three structures stay sharp */
A.loopPath = function (path, L) {
  const p = L.p, hard = L.hard, n = hard.length;
  path.moveTo((p[2 * n - 2] + p[0]) / 2, (p[2 * n - 1] + p[1]) / 2);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x = p[2 * i], y = p[2 * i + 1], mx = (x + p[2 * j]) / 2, my = (y + p[2 * j + 1]) / 2;
    if (hard[i]) { path.lineTo(x, y); path.lineTo(mx, my); } else path.quadraticCurveTo(x, y, mx, my);
  }
  path.closePath();
};

/* ------------------------------------------------------------------ one examination */
function Case(id, meta) {
  this.id = id; this.meta = meta; this.t = meta.tile; this.nz = meta.slices;
  this.byName = {}; this.names = {};
  for (const k in meta.labels.names) { this.byName[meta.labels.names[k]] = +k; this.names[+k] = meta.labels.names[k]; }
  this.img = {}; this.imgState = {}; this.lab = null; this.labState = 0; this.areas = null;
  this.info = new Map(); this.tiles = new Map(); this.meshes = null; this.meshState = 0;
  this.levelBySlice = {}; for (const L of meta.levels) this.levelBySlice[L.slice] = L;
}
A.Case = Case;
Case.prototype.mm = function (n) { return (n - this.meta.landmarks.pisiform) * this.meta.grid.dz; };
Case.prototype.has = function (key) { return this.meta.sequences.some((s) => s.key === key); };
Case.prototype.landmark = function (name, offset) {
  const L = this.meta.landmarks; let n = null;
  if (name === 'retinaculum_end') n = L.retinaculum ? L.retinaculum[1] : L.hamate + 3;
  else if (name === 'retinaculum_start') n = L.retinaculum ? L.retinaculum[0] : L.pisiform;
  else if (name === 'druj') n = L.druj === null || L.druj === undefined ? L.pisiform - 5 : L.druj;
  else n = L[name];
  if (n === null || n === undefined) n = L.pisiform;
  return A.clamp(n + (offset || 0), 0, this.nz - 1);
};
/* sequence sheet: returns the bitmap, or null while it loads */
Case.prototype.image = function (key) {
  if (this.img[key]) return this.img[key];
  if (!this.imgState[key] && this.has(key)) {
    this.imgState[key] = 1;
    A.fetchData(this.id + '/' + key, 'jpg').then(bitmap).then((b) => { this.img[key] = b; this.imgState[key] = 2; A.redraw(); if (A.T3) A.T3.planeChanged(); })
      .catch((e) => { this.imgState[key] = 3; A.fail(e); });
  }
  return null;
};
/* label sheet: one byte per pixel, the id of the structure */
Case.prototype.labels = function () {
  if (this.lab) return this.lab;
  if (!this.labState) {
    this.labState = 1;
    A.fetchData(this.id + '/labels', 'png').then(grayPNG).then((img) => {
      const out = img.data, cv = {width: img.width, height: img.height};
      const t = this.t, areas = {}, sums = {}, W = cv.width; let bad = 0;
      for (let y = 0, i = 0; y < cv.height; y++) { const row = Math.floor(y / t.h) * t.cols; for (let x = 0; x < W; x++, i++) { const id = out[i]; if (!id) continue; if (!this.names[id]) { bad++; out[i] = 0; continue; } const k = row + Math.floor(x / t.w); (areas[id] || (areas[id] = new Float32Array(this.nz)))[k]++; const m = sums[id] || (sums[id] = new Float64Array(2 * this.nz)); m[2 * k] += x % t.w; m[2 * k + 1] += y % t.h; } }
      if (bad) console.warn('Label image: ' + bad + ' pixels without a known structure were ignored.');
      this.lab = {w: W, h: cv.height, d: out}; this.areas = areas; this.sums = sums; this.labState = 2;
      A.emit('labels', this); A.redraw();
    }).catch((e) => { this.labState = 3; A.fail(e); });
  }
  return null;
};
/* label map of one sequence (round 7): fitted to that sequence, finer than the images (factor f), smooth borders; same ids.
   Sequences without their own map (b800, FA, MD) are drawn with the map of T2-FS-TSE. null: use the common map. */
const LABKEY = {T1: 'T1', T2FS: 'T2FS', PD: 'PD', STIR: 'STIR', PSIF: 'PSIF', b800: 'T2FS', FA: 'T2FS', MD: 'T2FS', DEC: 'T2FS'};
Case.prototype.seqLabels = function (key) {
  const per = this.meta.labels.per_sequence || {}, k = LABKEY[key];
  if (!k || !per[k]) return null;
  this.slab = this.slab || {}; this.slabState = this.slabState || {};
  if (this.slab[k]) return this.slab[k];
  if (!this.slabState[k]) {
    this.slabState[k] = 1;
    A.fetchData(this.id + '/labels_' + k, 'png').then(grayPNG).then((img) => {
      const d = img.data; for (let i = 0; i < d.length; i++) if (d[i] && !this.names[d[i]]) d[i] = 0;
      this.slab[k] = {w: img.width, h: img.height, d: d, f: per[k], key: k}; this.slabState[k] = 2; A.redraw();
    }).catch((e) => { this.slabState[k] = 3; console.warn('Label map of ' + k + ' not loaded; the common map is used. ' + e); });
  }
  return null;
};
/* the area of a structure on a slice as the atlas states it: for the median nerve on a measured level the measured area, else the area of the label */
Case.prototype.statedArea = function (name, n) { const L = name === NERVE && this.levelBySlice[n]; return L && L.area ? L.area : this.area(name, n); };
/* where the outline drawn on T2-FS-TSE and the measured one differ by more than 5% in area, the panels say so */
Case.prototype.outlineNote = function (n) {
  const L = this.levelBySlice[n], I = L && L.area && this.sliceInfo(n, 'T2FS'), s = I && I.byName[NERVE]; if (!s || Math.abs(s.area / L.area - 1) <= 0.05) return '';
  return 'The outline drawn on T2-FS-TSE covers ' + s.area.toFixed(1) + ' mm² here: at this level it does not match the measured one, which “Nerve outline” shows.';
};
/* area in mm2 of a structure on a slice (needs the label sheet) */
Case.prototype.area = function (name, n) { const id = this.byName[name]; if (!this.areas || !id || !this.areas[id]) return 0; return this.areas[id][n] * this.meta.grid.vx * this.meta.grid.vx; };
/* centre of a structure on every slice (tile pixels), smoothed along the hand; slices without it follow the nearest ones. names: one, or several taken together */
Case.prototype.course = function (names) {
  if (!this.sums) return null; names = [].concat(names); const ck = names.join('|'); this.courses = this.courses || {}; if (this.courses[ck]) return this.courses[ck];
  const raw = []; for (let k = 0; k < this.nz; k++) { let n = 0, x = 0, y = 0; for (const nm of names) { const id = this.byName[nm], m = this.sums[id], a = this.areas[id]; if (!m || !a[k]) continue; n += a[k]; x += m[2 * k]; y += m[2 * k + 1]; } raw.push(n ? [x / n + 0.5, y / n + 0.5] : null); }
  const on = raw.map((p, k) => p ? k : -1).filter((k) => k >= 0); if (!on.length) return null;
  const full = raw.map((p, k) => { if (p) return p; let a = -1, b = -1; for (const q of on) { if (q < k) a = q; else if (q > k && b < 0) b = q; } if (a < 0) return raw[b]; if (b < 0) return raw[a]; const t = (k - a) / (b - a); return [raw[a][0] + (raw[b][0] - raw[a][0]) * t, raw[a][1] + (raw[b][1] - raw[a][1]) * t]; });
  const sm = full.map((p, k) => { const a = full[Math.max(0, k - 1)], b = full[Math.min(this.nz - 1, k + 1)]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  return (this.courses[ck] = sm);
};
/* nearest slice to n on which the structure has at least min mm2 */
Case.prototype.nearestSlice = function (name, n, min) {
  let best = -1, bd = 1e9;
  for (let k = 0; k < this.nz; k++) if (this.area(name, k) > (min || 0)) { const d = Math.abs(k - n); if (d < bd) { bd = d; best = k; } }
  return best;
};
/* labels of one slice: ids, and for each structure its area, an inner point, its inscribed radius and its outline as a path */
Case.prototype.sliceInfo = function (n, key) {
  if (!this.lab) { this.labels(); return null; }
  const R = (key && this.seqLabels(key)) || this.lab, f = R.f || 1, ck = (R.key || '') + '|' + n;
  let I = this.info.get(ck); if (I) return I;
  const t = this.t, w = t.w * f, h = t.h * f, sx = (n % t.cols) * w, sy = Math.floor(n / t.cols) * h, L = R, ids = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) ids.set(L.d.subarray((sy + y) * L.w + sx, (sy + y) * L.w + sx + w), y * w);
  return this.keep(ck, A.regions(this, n, ids, w, h, [1 / f, 0, 1 / f, 0]));
};
Case.prototype.keep = function (ck, I) { this.info.set(ck, I); if (this.info.size > 60) this.info.delete(this.info.keys().next().value); return I; };
/* the structures of a label image of w x h pixels; m = [kx, x0, ky, y0]: label pixel (u, v) lies at x = x0 + kx * u, y = y0 + ky * v of the picture */
A.regions = function (C, n, ids, w, h, m) {
  const st = {}, [kx, X0, ky, Y0] = m;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const id = ids[i]; if (!id) continue; let s = st[id];
    if (!s) s = st[id] = {id: id, name: C.names[id], n: 0, x0: x, y0: y, x1: x, y1: y, r: 0, ax: x + 0.5, ay: y + 0.5, sx: 0, sy: 0};
    s.n++; s.sx += x; s.sy += y; if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y > s.y1) s.y1 = y;
  }
  /* distance of each pixel to the border of its structure (chamfer 3-4), to find a point well inside */
  const D = new Uint16Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const id = ids[i]; if (!id) continue; let d = 60000, v;
    v = x > 0 && ids[i - 1] === id ? D[i - 1] + 3 : 2; if (v < d) d = v;
    v = y > 0 && ids[i - w] === id ? D[i - w] + 3 : 2; if (v < d) d = v;
    v = x > 0 && y > 0 && ids[i - w - 1] === id ? D[i - w - 1] + 4 : 3; if (v < d) d = v;
    v = x < w - 1 && y > 0 && ids[i - w + 1] === id ? D[i - w + 1] + 4 : 3; if (v < d) d = v;
    D[i] = d;
  }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) {
    const id = ids[i]; if (!id) continue; let d = D[i], v;
    v = x < w - 1 && ids[i + 1] === id ? D[i + 1] + 3 : 2; if (v < d) d = v;
    v = y < h - 1 && ids[i + w] === id ? D[i + w] + 3 : 2; if (v < d) d = v;
    v = x < w - 1 && y < h - 1 && ids[i + w + 1] === id ? D[i + w + 1] + 4 : 3; if (v < d) d = v;
    v = x > 0 && y < h - 1 && ids[i + w - 1] === id ? D[i + w - 1] + 4 : 3; if (v < d) d = v;
    D[i] = d; const s = st[id]; if (d > s.r) { s.r = d; s.ax = x + 0.5; s.ay = y + 0.5; }
  }
  /* outlines: smooth closed loops shared by neighbours (A.contours) */
  const loops = A.contours(ids, w, h), px = C.meta.grid.vx * C.meta.grid.vx * kx * ky, items = [], toTile = kx !== 1 || X0 || Y0 ? new DOMMatrix([kx, 0, 0, ky, X0, Y0]) : null;
  for (const k in st) {
    const s = st[k]; let path = new Path2D();
    for (const L of loops.get(s.id) || []) A.loopPath(path, L);
    if (toTile) { const p2 = new Path2D(); p2.addPath(path, toTile); path = p2; }      /* fine map: outlines back to image pixels */
    s.r = s.r / 3 * kx; s.area = s.n * px; s.cx = X0 + (s.sx / s.n + 0.5) * kx; s.cy = Y0 + (s.sy / s.n + 0.5) * ky; s.path = path;
    s.x0 = X0 + s.x0 * kx; s.y0 = Y0 + s.y0 * ky; s.x1 = X0 + (s.x1 + 1) * kx - 1; s.y1 = Y0 + (s.y1 + 1) * ky - 1; s.ax = X0 + s.ax * kx; s.ay = Y0 + s.ay * ky;
    items.push(s);
  }
  items.sort((a, b) => b.area - a.area);
  const I = {n: n, m: m, w: w, h: h, ids: ids, items: items, byId: st, byName: {}};
  for (const s of items) I.byName[s.name] = s;
  return I;
};
/* id of the structure at a point of a slice (tile pixels): the pixel decides, and near a border the smooth
   outline that is drawn decides, so that the name under the pointer is the one of the shape under it */
let hitG = null;
Case.prototype.idAt = function (n, x, y, key) {
  const I = this.sliceInfo(n, key);
  if (!I || !(x >= 0 && y >= 0 && x < this.t.w && y < this.t.h)) return 0;
  const w = I.w, h = I.h, xi = Math.floor((x - I.m[1]) / I.m[0]), yi = Math.floor((y - I.m[3]) / I.m[2]), own = xi < 0 || yi < 0 || xi >= w || yi >= h ? 0 : I.ids[yi * w + xi], cand = [own];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const xx = xi + i, yy = yi + j, v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : I.ids[yy * w + xx];
    if (cand.indexOf(v) < 0) cand.push(v);
  }
  if (cand.length === 1) return own;
  if (!hitG) hitG = document.createElement('canvas').getContext('2d');
  for (const v of cand) if (v && I.byId[v] && hitG.isPointInPath(I.byId[v].path, x, y, 'evenodd')) return v;
  return 0;
};
/* grey value on the screen for each grey value of the images, with a window and level (and a gain: see vol.js) */
A.lut = function (wl, gain) {
  const lut = new Uint8ClampedArray(256), lo = wl.c - wl.w / 2;
  for (let v = 0; v < 256; v++) { const o = A.clamp((Math.min(255, v * (gain || 1)) - lo) / wl.w * 255, 0, 255); lut[v] = wl.inv ? 255 - o : o; }
  return lut;
};
/* one slice of a sequence with the window applied, as a small canvas; null while the sheet loads */
Case.prototype.tileCanvas = function (key, n) {
  const im = this.image(key); if (!im) return null;
  const wl = A.wl(key), k = key + '|' + n + '|' + wl.c + '|' + wl.w + '|' + (wl.inv ? 1 : 0); let c = this.tiles.get(k); if (c) return c;
  const t = this.t; c = document.createElement('canvas'); c.width = t.w; c.height = t.h;
  const g = c.getContext('2d', {willReadFrequently: true});
  g.drawImage(im, (n % t.cols) * t.w, Math.floor(n / t.cols) * t.h, t.w, t.h, 0, 0, t.w, t.h);
  if (!(wl.c === 127.5 && wl.w === 255 && !wl.inv)) {
    const d = g.getImageData(0, 0, t.w, t.h), p = d.data, lut = A.lut(wl);
    for (let i = 0; i < p.length; i += 4) { p[i] = lut[p[i]]; p[i + 1] = lut[p[i + 1]]; p[i + 2] = lut[p[i + 2]]; }
    g.putImageData(d, 0, 0);
  }
  this.tiles.set(k, c); if (this.tiles.size > 48) this.tiles.delete(this.tiles.keys().next().value);
  return c;
};
/* 1 where the pixel lies inside the limb (labelled tissue and the gaps it encloses) */
Case.prototype.bodyMask = function (n) {
  const I = this.sliceInfo(n); if (!I) return null; return I.mask || (I.mask = A.inside(I.ids, this.t.w, this.t.h));
};
A.inside = function (ids, w, h) {
  const m = new Uint8Array(w * h).fill(1), stack = [];
  const push = (i) => { if (m[i] && !ids[i]) { m[i] = 0; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) { const i = stack.pop(), x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  return m;
};
/* position in the 3D scene (mm) of a point of a slice (tile pixels, slice index) */
Case.prototype.toScene = function (x, y, n) {
  const g = this.meta.geo, vx = this.meta.grid.vx, dz = this.meta.grid.dz;
  return [g.o[0] + x * vx * g.ex[0] + y * vx * g.ey[0] + n * dz * g.ez[0], g.o[1] + x * vx * g.ex[1] + y * vx * g.ey[1] + n * dz * g.ez[1], g.o[2] + x * vx * g.ex[2] + y * vx * g.ey[2] + n * dz * g.ez[2]];
};
/* the reverse: tile pixels and (fractional) slice of a point of the 3D scene */
Case.prototype.fromScene = function (p) {
  const g = this.meta.geo, d = [p[0] - g.o[0], p[1] - g.o[1], p[2] - g.o[2]], dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  return [dot(g.ex) / this.meta.grid.vx, dot(g.ey) / this.meta.grid.vx, dot(g.ez) / this.meta.grid.dz];
};
Case.prototype.loadMeshes = function () {
  if (this.meshes || this.meshState) return;
  this.meshState = 1;
  A.fetchData(this.id + '/meshes', 'json').then((m) => { this.meshes = m; this.meshState = 2; A.emit('meshes', this); }).catch((e) => { this.meshState = 3; A.emit('meshes', this); A.fail(e); });
};

/* ------------------------------------------------------------------ small event bus and redraw scheduling */
const handlers = {};
A.on = (name, f) => { (handlers[name] || (handlers[name] = [])).push(f); };
A.emit = (name, arg) => { (handlers[name] || []).forEach((f) => { try { f(arg); } catch (e) { console.error(e); } }); };
let pending = 0;
A.redraw = function () { if (!pending) pending = requestAnimationFrame(() => { pending = 0; A.emit('draw'); }); };
A.fail = function (e) { console.error(e); const b = $('fail'); if (b) { b.textContent = (e && e.message) || String(e); b.hidden = false; } };

/* ------------------------------------------------------------------ slice, selection, case */
A.caseOf = (side) => side === 'B' && S.cmp ? S.cmp : S.cur;
/* slice and view of viewport i (all the same when the viewports are synchronized) */
A.vpSlice = (i) => S.sync || i === undefined || i === null ? S.n : S.vpn[i];
/* planes of 0.5 mm from one acquired slice to the next, and the position of viewport i in slices: a slice, or a plane between two slices */
A.per = () => { for (const C of [S.cur, S.cmp]) if (C && C.meta.vol) return C.meta.vol.per_slice; return 7; };
A.vpPos = (i) => A.vpSlice(i) + (S.sync || i === undefined || i === null ? S.off : S.vpo[i]) / A.per();
A.viewOf = (i) => S.sync || i === undefined || i === null || !S.vpv[i] ? S.view : S.vpv[i];
/* slice of examination C in viewport i; the comparison examination is shown at the same level: by the registration of the two examinations, else by the distance from the pisiform */
A.pairShift = () => { const a = S.cur, b = S.cmp, p = a.meta.pair && a.meta.pair[b.id]; return p !== undefined && p !== null ? p : b.meta.landmarks.pisiform - a.meta.landmarks.pisiform; };
A.posOf = (C, i) => { const p = A.vpPos(i); return C === S.cmp && S.cur ? A.clamp(p + A.pairShift(), 0, C.nz - 1) : p; };
A.sliceOf = (C, i) => Math.round(A.posOf(C, i));
/* go to slice n: in every viewport, or with sync off in viewport i (the active one by default) */
A.setSlice = function (n, i) { A.setPos(Math.round(n), i); };
/* go to a position in slices, rounded to 0.5 mm: S.n is the acquired slice nearest to it. 'slice' is told when that slice changes, 'pos' when only the distance from it does */
A.setPos = function (p, i) {
  if (!S.cur) return;
  const k = A.per(), q = Math.round(A.clamp(p, 0, S.cur.nz - 1) * k), n = Math.round(q / k), o = q - n * k;
  if (!S.sync && i !== undefined && i !== S.active) { if (S.vpn[i] !== n || S.vpo[i] !== o) { S.vpn[i] = n; S.vpo[i] = o; S.cursor = null; A.redraw(); } return; }
  if (!S.sync) { S.vpn[S.active] = n; S.vpo[S.active] = o; }
  if (n === S.n && o === S.off) return;
  const same = n === S.n; S.n = n; S.off = o; S.cursor = null; A.emit(same ? 'pos' : 'slice'); A.redraw();
};
/* link slice, zoom, pan and cursor across the viewports, or let each viewport go its own way */
A.setSync = function (on) {
  on = !!on; if (on === S.sync) return;
  if (on) { const v = S.vpv[S.active]; S.view = {z: v.z, dx: v.dx, dy: v.dy}; }
  else { S.vpn = S.vpn.map(() => S.n); S.vpo = S.vpo.map(() => S.off); S.vpv = S.vpv.map(() => ({z: S.view.z, dx: S.view.dx, dy: S.view.dy})); }
  S.sync = on; S.cursor = null; A.emit('sync'); A.emit('slice'); A.redraw();
};
A.select = function (name, opt) {
  opt = opt || {};
  S.sel = name || null;
  if (name && S.mode === 'demand') S.revealed.add(name);
  if (name && opt.jump && S.cur && S.cur.areas && S.cur.area(name, S.n) <= 0) { const k = S.cur.nearestSlice(name, S.n, 0); if (k >= 0) A.setSlice(k); }
  A.emit('select', opt); A.redraw();
};
A.loadIndex = async function () {
  const [content, index] = await Promise.all([fetch('content.json' + VER).then((r) => { if (!r.ok) throw new Error('Could not load the text of the atlas (content.json).'); return r.json(); }), A.fetchData('cases', 'json')]);
  S.content = content; S.index = index.cases;
};
A.openCase = async function (id, opt) {
  opt = opt || {};
  if (S.cmp && !opt.compare) A.endCompare();
  const entry = S.index.find((c) => c.id === id) || S.index[0];
  A.emit('loading', entry);
  const meta = await A.fetchData(entry.id + '/meta', 'json'), C = new Case(entry.id, meta);
  if (opt.compare) { S.cmp = C; C.labels(); A.emit('case', C); A.redraw(); return C; }
  S.cur = C; S.cmp = null; S.sel = opt.keepSelection ? S.sel : null; S.hover = null; S.cursor = null; S.revealed = new Set();
  S.n = opt.slice !== undefined ? A.clamp(Math.round(opt.slice), 0, C.nz - 1) : C.landmark('pisiform'); S.off = 0;
  S.view = freshView(); S.vpn = S.vpn.map(() => S.n); S.vpo = S.vpo.map(() => 0); S.vpv = S.vpv.map(freshView); S.rulers = []; S.ruler = null;
  for (let i = 0; i < S.sides.length; i++) S.sides[i] = 'A';
  C.labels();
  try { history.replaceState(null, '', '#' + C.id); } catch (e) { /* not essential */ }
  A.emit('case', C); A.emit('slice'); A.emit('select', {}); A.zoomTo(S.near || 'hand'); A.redraw();
  return C;
};
A.article = (role) => { const p = role === 'article2' ? 2 : 1, e = S.index.find((c) => c.article && c.article.patient === p); return e ? e.id : null; };
/* the screen as the reader has set it up: taken before a tour, a test, the comparison or the three planes, and given back after them */
A.snap = () => ({layout: S.layout, enlarged: S.enlarged, active: S.active, vps: S.vps.slice(), sides: S.sides.slice(), vplane: S.vplane.slice(), mpr: S.mpr, sync: S.sync, near: S.near, track: S.track, view: Object.assign({}, S.view), labels: S.labels, tags: S.tags, sel: S.sel});
A.unsnap = function (k) {
  if (!k) return; const C = S.cur; A.setSync(k.sync);
  Object.assign(S, {layout: k.layout, enlarged: k.enlarged, vps: k.vps.map((v) => v === 'map' || v === '3d' || !C || C.has(v) ? v : 'T1'), sides: S.cmp ? k.sides : S.sides.map(() => 'A'), vplane: k.vplane.slice(), mpr: k.mpr, near: k.near, track: k.track, view: k.view, labels: k.labels, tags: k.tags});
  A.layoutGrid(); if (A.visibleVps().includes(k.active)) A.setActive(k.active); A.select(k.sel && C && C.byName[k.sel] ? k.sel : null, {keep: true}); A.emit('toolbar'); A.redraw();
};
/* the other examinations of the same wrist */
A.siblings = (id) => { const e = S.index.find((c) => c.id === id); return e ? S.index.filter((c) => c.patient === e.patient && c.side === e.side && c.id !== id) : []; };
})();
