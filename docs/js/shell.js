/* The frame around the viewports: the opening scene (the wrist taken apart in 3D, layer by layer, down to the nerve),
   the nerve strip (a reformat curved along the median nerve, on which the level is chosen) and the display menu. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$;
const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const NERVE = '#F2BE3A';

/* ------------------------------------------------------------------ display menu */
const disp = $('disp'), db = $('b-disp');
function openDisp(on) { disp.hidden = !on; db.setAttribute('aria-expanded', on); }
db.addEventListener('click', (e) => { e.stopPropagation(); openDisp(disp.hidden); });
document.addEventListener('pointerdown', (e) => { if (!disp.hidden && !e.target.closest('#disp') && !e.target.closest('#b-disp')) openDisp(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !disp.hidden) { openDisp(false); db.focus(); } });

/* ------------------------------------------------------------------ nerve strip */
const box = $('strip'), cv = $('stripcv'), g = cv.getContext('2d'), sel = $('stripseq');
let live = false, key = 'PD', base = null, sig = '', geo = null;
/* centre of the nerve on every slice, in the scene; slices without an outline follow the nearest ones */
function course(C) {
  if (C.nerveCourse) return C.nerveCourse;
  const by = new Map(C.meta.levels.filter((l) => l.outline && l.outline.length).map((l) => [l.slice, l]));
  if (!by.size) return null;
  const at = (l) => { let x0 = 1e9, x1 = -1e9, y = 0; for (const p of l.outline) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y += p[1] / l.outline.length; } return [x0, x1, y]; };
  const ks = [...by.keys()].sort((a, b) => a - b), rows = [];
  for (let n = 0; n < C.nz; n++) {
    let a = ks[0], b = ks[ks.length - 1]; for (const k of ks) { if (k <= n) a = k; } for (const k of ks.slice().reverse()) { if (k >= n) b = k; }
    if (n < ks[0]) b = a; if (n > ks[ks.length - 1]) a = b;
    const p = at(by.get(a)), q = at(by.get(b)), t = a === b ? 0 : (n - a) / (b - a), v = p.map((u, i) => u + (q[i] - u) * t);
    rows.push({n: n, x0: v[0] + 0.5, x1: v[1] + 0.5, y: v[2] + 0.5, seen: by.has(n), area: by.has(n) ? by.get(n).area : null});
  }
  return (C.nerveCourse = rows);
}
function build() {
  if (live) return false; box.classList.remove('off');
  const C = S.cur, w = box.clientWidth, h = cv.parentNode.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
  if (!C || !C.hasPlanes() || !w || h < 120 || A.compact()) { box.classList.toggle('off', true); return false; }
  const cr = course(C); if (!cr) { box.classList.add('off'); return false; }
  box.classList.remove('off');
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.height = h + 'px'; sig = ''; }
  const seqs = C.planeSeqs(); if (!seqs.includes(key)) key = seqs[0];
  if (sel.dataset.c !== C.id) { sel.dataset.c = C.id; sel.innerHTML = seqs.map((k) => '<option value="' + k + '">' + A.esc(A.seq(k).short || k) + '</option>').join(''); }
  sel.value = key;
  /* where the examination has volumes, the strip waits for that of its series until the images on screen are there */
  const P = C.plane('cor'), busy = !C.lab || A.visibleVps().some((i) => A.isSeq(S.vps[i]) && C.has(S.vps[i]) && !C.img[S.vps[i]]), im = !(busy && C.hasVol(key)) && P.source(key, 0), now = [C.id, key, cv.width, cv.height, !!im, im && im[3]].join();
  if (now === sig) return true; sig = now;
  const pl = {w: P.t.w, h: P.t.h, n: P.nz}, px = P.meta.grid.vx, at = (n, x, y) => P.fromScene(C.toScene(x, y, n));
  const top = at(C.nz - 1, cr[C.nz - 1].x0, cr[C.nz - 1].y)[1], bot = at(0, cr[0].x0, cr[0].y)[1], y0 = Math.max(0, Math.min(top, bot) - 3), y1 = Math.min(pl.h, Math.max(top, bot) + 3), s = h / (y1 - y0);
  const pts = cr.map((r) => { const a = at(r.n, r.x0, r.y), b = at(r.n, r.x1, r.y); return {n: r.n, y: (a[1] + b[1]) / 2, a: Math.min(a[0], b[0]), b: Math.max(a[0], b[0]), d: (a[2] + b[2]) / 2, seen: r.seen, area: r.area}; }).sort((p, q) => p.y - q.y);
  /* the strip follows a straight line fitted to the nerve, so that the bends of the nerve itself stay visible */
  let sx = 0, sy = 0, sxx = 0, sxy = 0; const N = pts.length; for (const p of pts) { const m = (p.a + p.b) / 2; sx += p.y; sy += m; sxx += p.y * p.y; sxy += p.y * m; }
  const k1 = (N * sxy - sx * sy) / (N * sxx - sx * sx), k0 = (sy - k1 * sx) / N, half = w / s / 2, lx = (y) => k0 + k1 * y - half;
  const lerp = (y, f) => { let i = 0; while (i < N - 2 && pts[i + 1].y < y) i++; const p = pts[i], q = pts[i + 1], t = Math.max(0, Math.min(1, (y - p.y) / ((q.y - p.y) || 1))); return p[f] + (q[f] - p[f]) * t; };
  geo = {s: s, y0: y0, pts: pts, lx: lx, w: w, h: h, d: d, px: px};
  base = document.createElement('canvas'); base.width = cv.width; base.height = cv.height; const b = base.getContext('2d'); b.scale(d, d); b.fillStyle = '#000'; b.fillRect(0, 0, w, h); b.imageSmoothingQuality = 'high';
  if (im) for (let y = Math.floor(y0); y < y1; y++) {
    const z = lerp(y + 0.5, 'd'), z0 = Math.max(0, Math.min(pl.n - 1, Math.floor(z))), z1 = Math.min(pl.n - 1, z0 + 1), f = Math.max(0, Math.min(1, z - z0)), X = lx(y + 0.5);
    for (const [zz, al] of [[z0, 1], [z1, f]]) { if (!al) continue; b.globalAlpha = al; const [src, sx, sy] = P.source(key, zz); b.drawImage(src, sx + Math.max(0, X), sy + y, w / s, 1, Math.max(0, -X) * s, (y - y0) * s, w, s + 0.6); }
  }
  b.globalAlpha = 1;
  /* the outline of the nerve, where it was drawn */
  const E = (p, q) => [(q - lx(p.y)) * s, (p.y - y0) * s], on = pts.filter((p) => p.seen);
  b.lineWidth = 1.5; b.strokeStyle = NERVE; b.lineJoin = 'round';
  for (const side of ['a', 'b']) { b.beginPath(); on.forEach((p, i) => { const e = E(p, p[side]); i ? b.lineTo(e[0], e[1]) : b.moveTo(e[0], e[1]); }); b.stroke(); }
  /* landmarks */
  const L = C.meta.landmarks, yn = (n) => { const p = pts.find((q) => q.n === n); return p ? (p.y - y0) * s : null; };
  const land = $('stripmarks'); land.innerHTML = '';
  for (const [n, t] of [[L.druj, 'Radioulnar joint'], [L.pisiform, 'Pisiform'], [L.hamate, 'Hook of hamate']]) { const y = n === null || n === undefined ? null : yn(n); if (y === null) continue;
    const e = A.el('button', {text: t, title: 'Go to this level', type: 'button'}); e.style.top = y + 'px'; e.addEventListener('click', () => A.setSlice(n)); land.append(e); }
  /* scale: 10 mm */
  const mm = 10 / px * s; b.strokeStyle = 'rgba(236,233,224,.8)'; b.beginPath(); b.moveTo(8, h - 10); b.lineTo(8, h - 10 - mm); b.moveTo(5, h - 10); b.lineTo(11, h - 10); b.moveTo(5, h - 10 - mm); b.lineTo(11, h - 10 - mm); b.lineWidth = 1; b.stroke();
  b.font = '11px Arial, Helvetica, sans-serif'; b.fillStyle = 'rgba(236,233,224,.85)'; b.fillText('10 mm', 15, h - 8 - mm / 2 + 2);
  return true;
}
function draw() {
  const there = build(); if (!live) for (const e of [$('slider'), ...$('marks').children]) e.tabIndex = box.classList.contains('off') || A.compact() ? 0 : -1;      /* the slider that the strip replaces is not reached with the Tab key */
  if (!there || !base) return; const C = S.cur, G = geo, p = G.pts.find((q) => q.n === S.n), p2 = S.off && G.pts.find((q) => q.n === S.n + Math.sign(S.off)); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base, 0, 0);
  if (!p) return; const y = (p.y + (p2 ? (p2.y - p.y) * Math.abs(S.off) / A.per() : 0) - G.y0) * G.s, d = G.d;      /* between two slices: at the plane of 0.5 mm */ g.setTransform(d, 0, 0, d, 0, 0);
  g.fillStyle = NERVE; g.fillRect(0, y - 1, G.w, 2);
  const v = C.levelBySlice && C.levelBySlice[S.n], t = v && v.area ? A.fmt(v.area, 1) + ' mm²' : 'Slice ' + (S.n + 1);
  g.font = 'bold 12px Arial, Helvetica, sans-serif'; const tw = g.measureText(t).width + 12, busy = (a, b) => [...$('stripmarks').children].some((m) => { const v = parseFloat(m.style.top); return v > a && v - 16 < b && g.measureText(m.textContent).width + 12 + tw > G.w; }), up = y > 26 && (!busy(y - 20, y - 1) || busy(y + 1, y + 20)); g.fillRect(G.w - tw, up ? y - 20 : y + 1, tw, 19); g.fillStyle = '#141412'; g.fillText(t, G.w - tw + 6, up ? y - 6 : y + 15);
  cv.setAttribute('aria-valuenow', S.n + 1); cv.setAttribute('aria-valuemax', C.nz); cv.setAttribute('aria-valuetext', 'Slice ' + (S.n + 1) + ' of ' + C.nz + ', ' + t);
  $('stripmarks').querySelectorAll('button').forEach((b) => b.classList.toggle('on', Math.abs(parseFloat(b.style.top) - y) < 1));
}
const pick = (e) => { if (!geo) return; const r = cv.getBoundingClientRect(), y = (e.clientY - r.top) / geo.s + geo.y0; let q = geo.pts[0]; for (const p of geo.pts) if (Math.abs(p.y - y) < Math.abs(q.y - y)) q = p; A.setSlice(q.n); };
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pick(e); }); cv.addEventListener('pointermove', (e) => { if (e.buttons) pick(e); });
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (e.deltaY) A.setSlice(S.n + (e.deltaY > 0 ? -1 : 1)); }, {passive: false});
sel.addEventListener('change', () => { key = sel.value; sig = ''; draw(); });
for (const ev of ['slice', 'draw', 'layout']) A.on(ev, draw);
if (window.ResizeObserver) new ResizeObserver(() => { sig = ''; draw(); }).observe(box);

/* ------------------------------------------------------------------ opening scene */
const PEEL = [
  {t: 'Skin', hide: []},
  {t: 'Retinaculum', hide: ['skin', 'fat', 'vein']},
  {t: 'Muscle', hide: ['skin', 'fat', 'vein', 'retinaculum or fascia']},
  {t: 'Tendon', hide: ['skin', 'fat', 'vein', 'retinaculum or fascia', 'muscle']},
  {t: 'Nerve', hide: ['skin', 'fat', 'vein', 'retinaculum or fascia', 'muscle', 'flexor tendon', 'extensor tendon', 'artery']}];
let timer = 0, raf = 0, before = null, step = 0;
function peel(i, byHand) {
  if (byHand) clearInterval(timer);
  step = i; S.hiddenGroups = new Set(A.BETWEEN); for (const x of PEEL[i].hide) S.hiddenGroups.add(x); if (A.T3) A.T3.visibility();
  $('peel').querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', j === i));
}
function leave() {
  if (!live) return; live = false; clearInterval(timer); cancelAnimationFrame(raf); document.body.classList.remove('opening'); $('opening').hidden = true;
  S.hiddenGroups = before.groups; A.setActive(0); S.plane3d = before.plane; S.enlarged = -1; A.layoutGrid(); if (A.T3) { A.T3.ctl && (A.T3.ctl.autoRotate = false); A.T3.moved = false; A.T3.visibility(); A.T3.planeChanged(); setTimeout(() => { A.T3.size(); A.T3.view('palmar'); }, 40); }
  setTimeout(() => { sig = ''; draw(); }, 60);
}
function turn(t0) {
  let last = 0; const T = A.T3;
  const f = (t) => { if (!live || T.moved || t - t0 > 40000) return; raf = requestAnimationFrame(f); if (!T.built || t - last < 33) return; const dt = Math.min(66, t - last); last = t; T.ctl.autoRotate = true; T.ctl.autoRotateSpeed = 0.9 * dt / 33; T.ctl.update(); };
  raf = requestAnimationFrame(f);
}
A.opening = function (go) {
  const vp = S.vps.indexOf('3d'), W = S.content.welcome; if (vp < 0 || A.compact() || !A.T3 || A.T3.failed) return false;
  live = true; before = {groups: new Set(S.hiddenGroups), plane: S.plane3d}; S.plane3d = 'off'; document.body.classList.add('opening'); $('opening').hidden = false;
  $('op-name').textContent = S.content.title; $('op-title').textContent = W.headline; $('op-lead').textContent = W.lead; $('op-note').textContent = W.note;
  $('peel').innerHTML = PEEL.map((p) => '<button type="button" aria-pressed="false">' + p.t + '</button>').join('');
  $('peel').querySelectorAll('button').forEach((b, j) => b.addEventListener('click', () => peel(j, true)));
  S.enlarged = vp; A.layoutGrid(); peel(0);
  const wait = $('op-wait'), start = () => { if (!live) return; wait.hidden = true; A.T3.visibility(); A.T3.planeChanged(); if (calm) { peel(4); return; } timer = setInterval(() => { if (step < 4) peel(step + 1); else clearInterval(timer); }, 1500); turn(performance.now()); };
  wait.hidden = false; wait.textContent = 'Loading the 3D reconstruction (about 9 MB)…';
  if (A.T3.built === S.cur && S.cur.meshes) start(); else A.on('meshes', function once(C) { if (C === S.cur && S.cur.meshState === 3) wait.textContent = 'The 3D reconstruction could not be loaded. The images are ready.'; else if (C === S.cur && !timer) setTimeout(start, 200); });
  $('op-start').onclick = leave; $('op-tour').onclick = () => { leave(); go.tour(); }; $('op-made').onclick = () => { leave(); go.made(); };
  document.addEventListener('keydown', function esc(e) { if (!live) { document.removeEventListener('keydown', esc); return; } if (e.key === 'Escape' || e.key === 'Enter' && document.activeElement === document.body) { e.stopPropagation(); leave(); } });      /* (the key must not reach the images as well) */
  return true;
};
})();
