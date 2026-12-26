/* The 3D reconstruction (three.js r128): structures by group, the tractography of the nerves, the plane of the
   current slice, the linked cursor, and clicks that select a structure and bring the slices to its level. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$;
const T = A.T3 = {r: null, canvas: null, host: null, built: null, objs: [], lineNames: new Set(), plane: null, failed: false};
const MEDIAN = 'median nerve (outlines)';
const SOFT = ['skin', 'fat', 'retinaculum or fascia', 'joint and sheath', 'connective tissue'];
/* FA 0.2 to 0.6 as blue, cyan, green, yellow, red; gray without a value */
const facol = (f) => { if (f < 0) return [0.5, 0.5, 0.5]; const t = Math.max(0, Math.min(1, (f - 0.2) / 0.4)), st = [[0.19, 0.28, 0.75], [0.12, 0.72, 0.86], [0.35, 0.86, 0.36], [0.98, 0.84, 0.18], [0.90, 0.22, 0.14]], x = t * 4, i = Math.min(3, Math.floor(x)), u = x - i; return st[i].map((a, j) => a + (st[i + 1][j] - a) * u); };

T.init = function () {
  if (T.r) return true;
  if (T.failed || !window.THREE) { T.failed = true; return false; }
  const THREE = window.THREE, c = T.canvas = document.createElement('canvas'); c.className = 'three';
  try { T.r = new THREE.WebGLRenderer({canvas: c, antialias: true}); } catch (e) { T.failed = true; return false; }
  T.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  T.sc = new THREE.Scene(); T.sc.background = new THREE.Color(0x0d0d0c);
  T.cam = new THREE.PerspectiveCamera(32, 1, 1, 3000); T.sc.add(T.cam);
  T.sc.add(new THREE.AmbientLight(0xffffff, 0.14)); T.sc.add(new THREE.HemisphereLight(0xfff4ec, 0x4a4042, 0.30));
  /* key light from the upper left of the viewer, with soft shadows; a weak cool light from the lower right */
  T.r.shadowMap.enabled = true; T.r.shadowMap.type = THREE.PCFSoftShadowMap;
  const dl = T.key = new THREE.DirectionalLight(0xfff6ec, 0.64); dl.castShadow = true; dl.shadow.mapSize.set(2048, 2048); dl.shadow.bias = -0.0006; dl.shadow.normalBias = 0.35; dl.shadow.radius = 3; T.sc.add(dl); T.sc.add(dl.target);
  const fl = new THREE.DirectionalLight(0xdfe8ff, 0.12); fl.position.set(-0.5, -0.4, 0.8); T.cam.add(fl);
  T.uCover = {value: 1}; T.uDim = {value: 1};      /* uDim: how bright everything is that is not selected */
  T.ctl = new THREE.OrbitControls(T.cam, c); T.ctl.addEventListener('change', T.render); T.ctl.addEventListener('start', () => { T.moved = true; });
  T.ray = new THREE.Raycaster(); T.ray.params.Line.threshold = 0.7;
  let down = null;
  c.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; A.setActive(T.host ? T.host.i : 0); });
  c.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch') { A.tip(''); return; }
    const h = T.hit(e);
    A.tip(h && S.names && !A.secret() ? h.object.userData.tip : '', e);
    let cur = null;
    if (h && S.cur) { const p = S.cur.fromScene([h.point.x, h.point.y, h.point.z]); cur = {x: p[0], y: p[1], src: '3d', side: 'A', n: S.n, P: [h.point.x, h.point.y, h.point.z]}; }
    if (cur || S.cursor) { S.cursor = cur; A.emit('cursor'); }
  });
  c.addEventListener('pointerleave', () => { A.tip(''); if (S.cursor) { S.cursor = null; A.emit('cursor'); } });
  c.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || e.button !== 0 || A.secret()) return;
    const h = T.hit(e); if (!h || !S.cur) return;
    const p = S.cur.fromScene([h.point.x, h.point.y, h.point.z]);
    A.goPos(p[2]); A.select(h.object.userData.sname || null);
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  if (window.ResizeObserver) new ResizeObserver(() => T.size()).observe(c);
  return true;
};
T.render = function () {
  if (!T.r || !T.host) return;
  if (T.key && T.centre) {                              /* the key light keeps its place relative to the viewer */
    const R = Math.max(T.extent[0], T.extent[1]) * 0.62, v = new window.THREE.Vector3(-0.5, 0.62, 0.72).applyQuaternion(T.cam.quaternion).normalize(), c = T.ctl.target, sc = T.key.shadow.camera;
    T.key.position.copy(c).addScaledVector(v, R * 2.4); T.key.target.position.copy(c); T.key.target.updateMatrixWorld();
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = R * 0.4; sc.far = R * 4.6; sc.updateProjectionMatrix(); }
  }
  T.r.render(T.sc, T.cam);
};
/* new materials for the surfaces (look changed); camera and selection stay */
T.relook = function () {
  const C = T.built; if (!C) return;
  for (const o of T.objs) { if (o.userData.kind !== 'surface') continue; const s = C.meshes.structures.find((x) => x.name === o.userData.sname && (x.shape || '') === o.userData.shape); if (!s) continue; o.material.dispose(); o.material = T.material(C, s); o.renderOrder = o.material.opacity < 0.3 ? 5 : o.material.opacity < 1 ? 4 : 1; }
  T.visibility(); T.legend();
};
T.size = function () {
  if (!T.r || !T.host) return; const w = T.host.host3d.clientWidth, h = T.host.host3d.clientHeight; if (!w || !h) return;
  const was = T.cam.aspect; T.r.setSize(w, h, false); T.cam.aspect = w / h; T.cam.updateProjectionMatrix();
  if (T.built && T.lastView && !T.moved && Math.abs(was - w / h) > 0.05) T.view(T.lastView); else T.render();
};
/* put the 3D canvas into a viewport (or take it out) */
T.mount = function (vp) {
  if (!vp) { if (T.canvas && T.canvas.parentNode) T.canvas.parentNode.removeChild(T.canvas); T.host = null; return; }
  T.host = vp;
  if (!T.init()) { vp.note.textContent = 'The 3D reconstruction needs WebGL, which this browser did not provide.'; vp.root.classList.add('nogl'); return; }
  if (T.canvas.parentNode !== vp.host3d) vp.host3d.appendChild(T.canvas);
  T.controls(vp);
  const C = S.cur; if (!C) return;
  if (!C.meshes) { vp.note.textContent = C.meshState === 3 ? 'The 3D reconstruction could not be loaded.' : 'Loading the 3D reconstruction…'; C.loadMeshes(); T.clear(); }
  else if (T.built !== C) T.build(C); else { T.legend(); T.size(); }
};
/* the controls of the 3D viewport, in one row: three views, the cut at the present slice, and a menu with the rest */
T.controls = function (vp) {
  const C = S.cur, fib = C && C.meta.has3d && C.meta.has3d.fibres, meas = !!(C && C.meshes && C.meshes.look && C.meshes.look.muscle_fibres === 'measured'), sm = A.compact(), two = !!(C && C.meshes && C.meshes.structures.some((s) => s.shape));
  const was = vp.extra.querySelector('.menu3d'), open = was && !was.hidden, pick = (k, t, o) => '<label>' + t + '<select data-k="' + k + '">' + o.map((x) => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select></label>';
  vp.extra.innerHTML = '<span class="seg3d">' + [['palmar', 'Palm', 'View from the palm'], ['radial', 'Thumb', 'View from the thumb side'], ['dorsal', 'Back', 'View from the back of the hand']].map((v) => '<button class="mini" type="button" data-v="' + v[0] + '" title="' + v[2] + '" aria-pressed="' + (T.lastView === v[0]) + '">' + v[1] + '</button>').join('') + '</span>' +
    '<button class="mini" type="button" data-cut aria-pressed="' + !!S.cut3d + '" title="Takes away everything on the finger side of the present slice, so that the image lies on the cut">Cut at slice</button>' +
    '<button class="mini" type="button" data-list title="The list of structures, with what is shown and hidden in 3D">Show or hide</button>' +
    '<button class="mini" type="button" data-menu aria-expanded="' + !!open + '" title="How nerves, slice and muscles are drawn">Options</button>' +
    '<div class="menu3d"' + (open ? '' : ' hidden') + '>' + pick('nerve', 'Median nerve', [['anat', 'Anatomical'], ['tube', 'Tube coloured by FA']].concat(fib ? [['fib', 'Streamlines'], ['both', 'Streamlines and FA']] : [])) + pick('plane', 'Present slice', [['image', 'Image'], ['frame', 'Frame'], ['off', 'Not shown']]) + pick('look', 'Surfaces', [['anat', 'As in a dissection']].concat(meas ? [['dti', 'Muscles by fibre direction']] : [], [['plain', 'Plain colours']])) + (two ? pick('thenar', 'Thenar muscles', [['ideal', 'Textbook layers'], ['label', 'As outlined']]) : '') + '</div>';
  vp.extra.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { T.moved = false; if (S.cut3d) { S.cut3d = false; vp.extra.querySelector('[data-cut]').setAttribute('aria-pressed', false); T.planeChanged(); } T.view(b.dataset.v); vp.extra.querySelectorAll('[data-v]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  vp.extra.querySelector('[data-cut]').addEventListener('click', (e) => { S.cut3d = !S.cut3d; e.target.setAttribute('aria-pressed', S.cut3d); T.planeChanged(); T.moved = false; T.view(S.cut3d ? 'cut' : T.lastView || 'palmar'); });
  vp.extra.querySelector('[data-list]').addEventListener('click', () => { A.showPanel('list'); const f = document.querySelector('#groups details.v3d'); if (f) f.open = true; });
  const menu = vp.extra.querySelector('.menu3d'), mb = vp.extra.querySelector('[data-menu]'); mb.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; mb.setAttribute('aria-expanded', !menu.hidden); });
  const on = (k, v, f) => { const x = vp.extra.querySelector('[data-k=' + k + ']'); if (!x) return; x.value = v; x.addEventListener('change', () => f(x.value)); };
  if (!fib && (S.nerve3d === 'fib' || S.nerve3d === 'both')) S.nerve3d = 'anat';
  on('nerve', S.nerve3d, (v) => { S.nerve3d = v; T.visibility(); T.legend(); }); on('plane', S.plane3d, (v) => { S.plane3d = v; T.planeChanged(); }); if (S.look === 'dti' && !meas) S.look = 'anat'; on('look', S.look, (v) => { S.look = v; T.relook(); });
  on('thenar', S.thenar3d === 'label' ? 'label' : 'ideal', (v) => { S.thenar3d = v; T.visibility(); T.select(); T.legend(); });
};
document.addEventListener('pointerdown', (e) => { if (e.target.closest && (e.target.closest('.menu3d') || e.target.closest('[data-menu]'))) return; document.querySelectorAll('.menu3d').forEach((m) => { m.hidden = true; const b = m.parentNode.querySelector('[data-menu]'); if (b) b.setAttribute('aria-expanded', false); }); });
/* everything on the finger side of the present slice taken away */
T.cut = function (quiet) {
  if (!T.r || !T.built) return; const on = !!S.cut3d, C = T.built, THREE = window.THREE;
  if (on) { const d = C.meshes.distal, im = T.image(), p = im.C.toScene(0, 0, im.n), n = new THREE.Vector3(-d[0], -d[1], -d[2]); if (!T.clip) T.clip = new THREE.Plane(); T.clip.setFromNormalAndCoplanarPoint(n, new THREE.Vector3(p[0], p[1], p[2])); }
  T.r.localClippingEnabled = on; for (const o of T.objs.concat(T.hl ? T.hl.children : [])) if (o.material) { const has = !!(o.material.clippingPlanes && o.material.clippingPlanes.length); if (has !== on) { o.material.clippingPlanes = on ? [T.clip] : null; o.material.clipShadows = on; o.material.needsUpdate = true; } }
  if (!quiet) T.render();
};
T.legend = function () {
  if (!T.host) return; const C = S.cur, m = C && C.meshes; if (!m) return;
  const sw = (c, t) => '<span class="sw" style="color:' + c + '">' + t + '</span>';
  let h = '';
  if (m.fibres && (S.nerve3d === 'fib' || S.nerve3d === 'both')) h += 'Streamlines by direction: ' + sw('#ff6a5a', 'radial–ulnar') + ' ' + sw('#5cdc5c', 'palmar–dorsal') + ' ' + sw('#7a9cff', 'proximal–distal') + '. ';
  if (S.nerve3d === 'tube' || S.nerve3d === 'both') h += 'Nerve tube by FA: ' + sw('#4a62d8', '0.2') + ' ' + sw('#1eb8db', '0.3') + ' ' + sw('#59db5c', '0.4') + ' ' + sw('#fad62e', '0.5') + ' ' + sw('#f04a34', '0.6') + ', gray: no value or outline not confirmed. ';
  if (C.meta.mirrored) h += 'Left wrist: the slices are mirrored, the 3D view is not. ';
  if (S.look === 'dti') h += 'Muscles by the direction of their fibres, measured with diffusion tensor imaging: ' + sw('#ff6a5a', 'radial–ulnar') + ' ' + sw('#5cdc5c', 'palmar–dorsal') + ' ' + sw('#7a9cff', 'proximal–distal') + '. ';
  if (S.look !== 'plain' && m.look) { const f = m.look.muscle_fibres; h += (f === 'measured' ? 'Muscle fibres follow the direction measured with diffusion tensor imaging in this examination. ' : f === 'other examination' ? 'This examination has no diffusion directions: muscle fibres follow those measured in the other examination of this wrist. ' : f === 'other wrists' ? 'This examination has no diffusion directions: muscle fibres follow the mean of the other wrists. ' : '') + (f ? 'Their relief, the tendinous parts and cartilage are drawn (illustrative). ' : 'Fibres, tendinous parts and cartilage are drawn from the shape of each structure (illustrative). '); }
  if (m.structures.some((s) => s.shape)) h += S.thenar3d === 'label' ? 'Thenar muscles as labelled on the slices. ' : 'Thenar muscles drawn as flat layers at textbook thickness inside the labelled eminence (idealised, not measured). ';
  const rel = m.structures.map((s) => A.release(C, s.name)).find(Boolean); if (rel) h += A.esc(rel.legend) + ' ';
  if (S.content && S.content.inferred_legend && m.structures.some((s) => /\(inferred\)|course inferred/.test(s.name))) h += A.esc(S.content.inferred_legend) + ' ';
  if (m.note3d) h += A.esc(m.note3d) + ' ';
  T.host.note.innerHTML = '<details><summary>Built from the outlines. How it was made</summary>Drag to turn, wheel to zoom, click to select. ' + h + '</details>';
};
T.clear = function () { if (T.grp) { T.sc.remove(T.grp); T.grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); } T.grp = null; T.built = null; T.objs = []; T.plane = null; T.render(); };

/* ------------------------------------------------------------------ the look of the structures
   Anatomical (default): drawn like a medical illustration, matte and soft. Muscles soft salmon with faint fibre lines along each muscle
   (a stripe field that follows its fibres) and a pearly tendinous part where they meet their tendon; tendons, ligaments, retinacula and
   the palmar aponeurosis pearly white with faint folds along their length; nerves pale yellow; arteries muted red and veins mauve;
   bones ivory with bluish-white articular cartilage where they face another bone; skin smooth and warm. Shadows deepen where structures
   touch (occlusion), light scatters a little under the surface, and edges seen side-on darken as in a drawing. The fibres and relief
   are drawn from the shape of each structure: illustrative, not measured. Plain: one flat colour per structure, muscles translucent.
   col: base colour; mix: share of the structure's own colour; shine, spec: satin highlight; sss: colour of scattered light;
   tint: colour of contact shadows; streak: faint lines along the fibres (0 none); grain: bone texture. */
const LOOK = {
  muscle: {col: [0.68, 0.35, 0.32], mix: 0.03, shine: 22, spec: 0.10, opaque: true, sss: [0.30, 0.08, 0.07], tint: [0.40, 0.20, 0.22]},
  'flexor tendon': {col: [0.84, 0.83, 0.80], mix: 0.05, shine: 30, spec: 0.2, sss: [0.1, 0.09, 0.1], tint: [0.56, 0.57, 0.66], streak: 1.4},
  'extensor tendon': {col: [0.84, 0.83, 0.80], mix: 0.05, shine: 30, spec: 0.2, sss: [0.1, 0.09, 0.1], tint: [0.56, 0.57, 0.66], streak: 1.4},
  ligament: {col: [0.82, 0.80, 0.76], mix: 0.05, shine: 26, spec: 0.14, sss: [0.2, 0.18, 0.18], tint: [0.58, 0.58, 0.64], streak: 1.0},
  'retinaculum or fascia': {col: [0.86, 0.85, 0.82], mix: 0.03, shine: 18, spec: 0.09, sss: [0.16, 0.14, 0.14], tint: [0.60, 0.60, 0.66], streak: 0.9},
  nerve: {col: [0.86, 0.74, 0.42], mix: 0.08, shine: 20, spec: 0.12, sss: [0.3, 0.22, 0.1], tint: [0.58, 0.5, 0.38], streak: 1.4},
  artery: {col: [0.66, 0.19, 0.17], mix: 0.06, shine: 26, spec: 0.16, sss: [0.35, 0.08, 0.08], tint: [0.45, 0.24, 0.3]},
  vein: {col: [0.33, 0.36, 0.55], mix: 0.06, shine: 26, spec: 0.14, sss: [0.2, 0.14, 0.28], tint: [0.4, 0.34, 0.5]},
  bone: {col: [0.88, 0.81, 0.69], mix: 0.03, shine: 14, spec: 0.08, grain: 1, sss: [0.2, 0.16, 0.1], tint: [0.56, 0.5, 0.44]},
  skin: {col: [0.88, 0.72, 0.64], mix: 0.0, shine: 12, spec: 0.05, opacity: 0.3, sss: [0.5, 0.22, 0.16], tint: [0.6, 0.42, 0.4]}
};
const CUT = {muscle: 'vec3(0.50, 0.16, 0.14) * (0.72 + 0.5 * cell)', bone: 'mix(vec3(0.86, 0.82, 0.70), vec3(0.62, 0.40, 0.31) * (0.7 + 0.55 * cell), smoothstep(1.0, 1.9, cd))', nerve: 'mix(vec3(0.93, 0.86, 0.62), vec3(0.78, 0.62, 0.30), smoothstep(0.45, 0.6, cell))',
  artery: 'mix(vec3(0.80, 0.42, 0.40), vec3(0.20, 0.03, 0.03), smoothstep(0.3, 0.55, cd))', vein: 'mix(vec3(0.50, 0.48, 0.70), vec3(0.10, 0.06, 0.20), smoothstep(0.2, 0.4, cd))', skin: 'vec3(0.86, 0.70, 0.62)',
  'flexor tendon': 'mix(vec3(0.86, 0.82, 0.78), vec3(0.64, 0.55, 0.52), smoothstep(0.55, 0.7, vnoise(vObj * 5.0)))', 'extensor tendon': 'mix(vec3(0.86, 0.82, 0.78), vec3(0.64, 0.55, 0.52), smoothstep(0.55, 0.7, vnoise(vObj * 5.0)))'};
S.look = S.look || 'anat';
const v3 = (a) => 'vec3(' + a.map((x) => x.toFixed(3)).join(', ') + ')';
T.material = function (C, s) {
  const THREE = window.THREE, op0 = s.opacity === undefined ? 1 : s.opacity, base = new THREE.Color(A.colour(C, s.name)), L = LOOK[s.group];
  if (S.look === 'plain' || !L) return new THREE.MeshLambertMaterial({color: base, side: THREE.DoubleSide, transparent: op0 < 1, opacity: op0, depthWrite: op0 >= 1});
  const col = new THREE.Color(L.col[0], L.col[1], L.col[2]).lerp(base, L.mix), op = L.opaque ? 1 : L.opacity !== undefined ? Math.min(L.opacity, Math.max(op0, 0.5)) : op0;
  const mat = new THREE.MeshPhongMaterial({color: col, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, shininess: L.shine, specular: new THREE.Color(L.spec, L.spec, L.spec)});
  if (s.group === 'muscle' && s.attr) mat.side = THREE.FrontSide;   /* closed, outward-facing surface: folded slivers are not lit from inside */
  if (s.group === 'muscle') { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -28; }   /* a muscle wins where its surface lies on a bone, sheet or tendon (about 0.2 mm: no specks along the line where they meet) */
  const has = !!s.attr, B = (C.meshes.look && C.meshes.look.attr_bytes) || 4, mus = s.group === 'muscle' && has, bone = s.group === 'bone', skin = s.group === 'skin', streak = L.streak && has ? L.streak : 0;
  const tube = has && B >= 9 && (s.group === 'flexor tendon' || s.group === 'extensor tendon' || s.group === 'nerve' || s.group === 'artery' || s.group === 'vein'), cut = CUT[s.group] || 'vec3(0.86, 0.83, 0.77) * (0.85 + 0.2 * cell)';
  const foc = s.focus || [0, 0, 1e4, 1e4], uv = mus && !!s.uv, dti = mus && S.look === 'dti', M3 = C.meshes, ax3 = (v) => new THREE.Vector3(v[0], v[1], v[2]);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCover = T.uCover; sh.uniforms.uDim = T.uDim; sh.uniforms.uFocus = {value: new THREE.Vector4(foc[0], foc[1], foc[2], foc[3])}; if (dti) { sh.uniforms.uRad = {value: ax3(M3.radial)}; sh.uniforms.uPal = {value: ax3(M3.palmar)}; sh.uniforms.uDis = {value: ax3(M3.distal)}; }
    sh.vertexShader = (has ? 'attribute vec3 fdir;\nattribute float aux;\nattribute float ao;\n' : 'vec3 fdir = vec3(0.0);\nfloat aux = 0.0;\nfloat ao = 1.0;\n') +
      (has && B >= 11 ? 'attribute float ao2;\n' : 'float ao2 = 1.0;\n') + (tube ? 'attribute vec3 tcs;\n' : 'vec3 tcs = vec3(0.0);\n') + (uv ? 'attribute vec2 fuv;\nvarying vec2 vFuv;\n' : '') +
      'varying vec3 vB;\nvarying vec3 vFd;\nvarying vec3 vT;\nvarying float vAux;\nvarying float vAo;\nvarying float vAo2;\nvarying vec3 vObj;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vFd = length(fdir) > 0.1 ? normalize(fdir) : vec3(0.0, 0.0, 1.0); vAux = aux; vAo = ao; vAo2 = ao2; vObj = position; vT = tcs; vB = cross(objectNormal, vFd);${uv ? ' vFuv = fuv;' : ''}`);
    sh.fragmentShader = (uv ? 'varying vec2 vFuv;\n' : '') + (dti ? 'uniform vec3 uRad;\nuniform vec3 uPal;\nuniform vec3 uDis;\n' : '') + 'varying vec3 vB;\nuniform float uCover;\nuniform float uDim;\nuniform vec4 uFocus;\nvarying vec3 vFd;\nvarying vec3 vT;\nvarying float vAux;\nvarying float vAo;\nvarying float vAo2;\nvarying vec3 vObj;\n' +
      'float h3(vec3 p) { return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
      'float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
      /* bump from a height field in millimetres (screen-space derivatives), for detail finer than the mesh */
      'vec3 bumpN(vec3 p, vec3 n, float h, float fs) { vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * fs; if (abs(det) < 1e-12) return n; vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - gr); }\n' +
      sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float hb = 0.0, td = 0.0, px = max(length(fwidth(vObj)), 1e-4), isCut = step(vAux, -0.004), cd = -vAux * 6.35;
          #define LOD(f) clamp(0.45 / ((f) * px) - 0.35, 0.0, 1.0)
          diffuseColor.rgb *= 0.95 + 0.1 * vnoise(vObj * 0.12) + 0.04 * vnoise(vObj * 0.5);                  /* soft painted variation */
          ${mus ? `/* fibres: a pattern that is constant along each fibre and runs together where the fibres do. vFuv is the place of the fibre in the
               middle of the muscle, followed along the measured direction; without it every fibre points at one focus beyond the insertion */
            ${dti ? 'vec3 dd = abs(vec3(dot(vFd, uRad), dot(vFd, uPal), dot(vFd, uDis))); dd /= max(length(dd), 1e-3); diffuseColor.rgb = vec3(0.12) + 0.92 * dd * dd + 0.12 * dd;' : ''}
            vec3 w = ${uv ? 'vec3(vFuv, 0.5)' : 'normalize(vObj - uFocus.xyz) * uFocus.w'}; float f1 = vnoise(w * 0.3), f2 = vnoise(w * 0.9 + 3.1), f3 = vnoise(w * 2.1 + 1.7), f4 = vnoise(w * 4.6);
            float fib = 0.5 + 0.16 * (f1 - 0.5) + 0.34 * (f2 - 0.5) * LOD(0.9) + 0.44 * (f3 - 0.5) * LOD(2.1) + 0.40 * (f4 - 0.5) * LOD(4.6);
            td = smoothstep(0.35, 0.95, max(vAux, 0.0) + 0.6 * (f2 - 0.5) * smoothstep(0.05, 0.45, vAux));                 /* tendinous part, its edge drawn out along the fibres */
            diffuseColor.rgb *= 0.62 + 0.76 * fib; ${dti ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.58, 0.52), 0.18 * smoothstep(0.55, 0.78, fib));'}
            hb = 0.05 * f2 * LOD(0.9) + 0.09 * f3 * LOD(2.1) + 0.045 * f4 * LOD(4.6);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.83, 0.82) * (0.9 + 0.2 * f3), td * 0.75);` : ''}
          ${streak ? `/* fibres along tendons, nerves, ligaments and retinacula */
            vec3 q = ${tube ? 'vec3(normalize(vT.xy + 1e-5) * 2.4, vT.z * 0.1)' : '(uFocus.w > 3999.0 ? vec3(dot(vObj, normalize(vB + 1e-5)) * 1.4, dot(vObj, vFd) * 0.3, 0.0) : normalize(vObj - uFocus.xyz) * uFocus.w * 0.8)'}; float s1 = vnoise(q), s2 = vnoise(q * 2.9 + 1.3), s3 = vnoise(q * 7.0);${tube ? '' : ' float qa = uFocus.w > 3999.0 ? clamp(0.45 / max(length(fwidth(q.xy)), 1e-4) - 0.35, 0.0, 1.0) : 1.0; s1 = mix(0.5, s1, qa); s2 *= qa; s3 *= qa;   /* where a sheet curves the streak coordinate runs fast: fade it there, no hatch */'}
            float sk = 0.45 * s1 + 0.35 * s2 * LOD(${tube ? '1.5' : '3.8'}) + 0.2 * s3 * LOD(${tube ? '4.0' : '9.0'});
            diffuseColor.rgb *= 1.0 - ${(0.26 * Math.min(streak, 1.8)).toFixed(3)} * sk; hb = ${tube ? '0.0' : (0.035 * streak).toFixed(3)} * (s2 * LOD(${tube ? '1.5' : '3.8'}) + 0.5 * s3 * LOD(${tube ? '4.0' : '9.0'}));` : ''}
          ${bone ? 'diffuseColor.rgb *= 0.93 + 0.07 * vnoise(vObj * 1.6) + 0.04 * vnoise(vObj * 5.0) * LOD(5.0); float ca = smoothstep(0.25, 0.9, vAux); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.80, 0.86), ca * 0.7); hb = 0.02 * vnoise(vObj * 6.0) * LOD(6.0) * (1.0 - ca);' : ''}
          ${skin ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.52, 0.47), 0.3 * vnoise(vObj * 0.1));' : ''}
          if (isCut > 0.5) { float cell = vnoise(vObj * 2.6) * 0.6 + vnoise(vObj * 6.5) * 0.4; diffuseColor.rgb = ${cut}; diffuseColor.rgb *= 0.8 + 0.2 * smoothstep(0.0, 0.35, cd); hb = 0.0; td = 0.0; }   /* face cut by the end of the slab */
          float aoa = clamp(vAo, 0.0, 1.0) * mix(1.0, clamp(vAo2, 0.0, 1.0), uCover);
          diffuseColor.rgb *= mix(${v3(L.tint)}, vec3(1.0), ${s.group === 'retinaculum or fascia' ? '0.65 + 0.35' : '0.2 + 0.8'} * smoothstep(0.0, 0.9, aoa));      /* a thin sheet is not shadowed on its outer face by what lies under it */      /* coloured shadow where structures touch */`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${mus || streak || bone ? 'normal = bumpN(-vViewPosition, normal, hb, faceDirection);' : ''}`)
        .replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
          ${mus ? 'material.specularColor *= (0.5 + 0.9 * smoothstep(0.4, 0.7, fib)) * (1.0 + 2.0 * td); material.specularShininess = mix(material.specularShininess, 40.0, td);' : ''}${bone ? 'material.specularColor *= 1.0 + 0.3 * smoothstep(0.25, 0.9, vAux); material.specularShininess = mix(material.specularShininess, 24.0, smoothstep(0.25, 0.9, vAux));' : ''}`)
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
          float nl = dot(normal, normalize(vec3(0.4, 0.6, 1.0))), nv = abs(dot(normal, normalize(vViewPosition)));
          outgoingLight += diffuseColor.rgb * ${v3(L.sss)} * (1.0 - smoothstep(-0.3, 0.8, nl));                 /* light scattered under the surface */
          outgoingLight *= mix(0.72, 1.0, smoothstep(0.0, 0.55, nv));                                        /* edges seen side-on darken, as drawn */
          ${skin ? 'diffuseColor.a = isCut > 0.5 ? 0.85 : mix(0.05, 0.5, pow(1.0 - nv, 2.5));' : ''}
          outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))) * 0.9, outgoingLight, 0.35 + 0.65 * uDim) * uDim;      /* steps back while another structure is selected */
          gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
  };
  mat.extensions = {derivatives: true};
  mat.customProgramCacheKey = () => 'look17|' + s.group + '|' + has + '|' + B + '|' + uv + '|' + dti;
  return mat;
};
/* the point all fibres of a muscle aim at (least squares over its vertices and fibre directions); far away when they run parallel */
T.focus = function (P, F) {
  const n = P.length / 3, M = [0, 0, 0, 0, 0, 0, 0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], md = [0, 0, 0]; let f0 = null;
  for (let i = 0; i < n; i++) { let d = [F[3 * i], F[3 * i + 1], F[3 * i + 2]]; const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; if (!f0) f0 = d; if (d[0] * f0[0] + d[1] * f0[1] + d[2] * f0[2] < 0) d = d.map((x) => -x);
    for (let r = 0; r < 3; r++) { c[r] += p[r] / n; md[r] += d[r] / n; let q = 0; for (let k = 0; k < 3; k++) { const m = (r === k ? 1 : 0) - d[r] * d[k]; M[3 * r + k] += m; q += m * p[k]; } b[r] += q; } }
  let R = 0; for (let i = 0; i < n; i++) R = Math.max(R, Math.hypot(P[3 * i] - c[0], P[3 * i + 1] - c[1], P[3 * i + 2] - c[2]));
  const ml = Math.hypot(md[0], md[1], md[2]) || 1, far = [c[0] + md[0] / ml * 4000, c[1] + md[1] / ml * 4000, c[2] + md[2] / ml * 4000, 4000];
  const det = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
  if (!(Math.abs(det) > 1e-4 * n * n * n)) return far;
  const inv = (j) => { const m = M.slice(); for (let r = 0; r < 3; r++) m[3 * r + j] = b[r]; return (m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])) / det; };
  let X = [inv(0), inv(1), inv(2)], v = [X[0] - c[0], X[1] - c[1], X[2] - c[2]], L = Math.hypot(v[0], v[1], v[2]);
  if (!isFinite(L) || L > 4000) return far;
  let dev = 0; for (let i = 0; i < n; i += 7) { const u = [X[0] - P[3 * i], X[1] - P[3 * i + 1], X[2] - P[3 * i + 2]], ul = Math.hypot(u[0], u[1], u[2]) || 1; dev += 1 - Math.abs((u[0] * F[3 * i] + u[1] * F[3 * i + 1] + u[2] * F[3 * i + 2]) / ul); }
  if (dev / Math.ceil(n / 7) > 0.08) return far;                    /* the fibres do not meet in one point: treat them as parallel */
  if (L < 1.8 * R) { const u = L > 1e-3 ? v.map((x) => x / L) : md.map((x) => x / ml); X = [c[0] + u[0] * 1.8 * R, c[1] + u[1] * 1.8 * R, c[2] + u[2] * 1.8 * R]; L = 1.8 * R; }
  return [X[0], X[1], X[2], L];
};
T.build = function (C) {
  const THREE = window.THREE, m = C.meshes; if (!T.r || !m) return;
  T.clear(); const G = T.grp = new THREE.Group(); T.sc.add(G); T.built = C; const U = m.unit;
  const pos = (s) => { const a = new Int16Array(A.b64(s).buffer), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] * U; return f; };
  const add = (o, sname, tip, group, kind, shape) => { o.userData = {sname: sname, tip: tip, group: group, kind: kind || 'surface', shape: shape || ''}; G.add(o); T.objs.push(o); return o; };
  const sname = (n) => n === 'median nerve trunk' ? MEDIAN : (n.indexOf('thenar motor branch') === 0 ? (Object.keys(C.byName).find((k) => k.indexOf('thenar motor branch') === 0) || n) : n);
  for (const s of m.structures) {
    const g = new THREE.BufferGeometry(); let P = pos(s.pos), I = s.wide ? new Uint32Array(A.b64(s.idx).buffer) : new Uint16Array(A.b64(s.idx).buffer);
    if (s.attr) {                      /* fibre direction and tendinous or articular share per vertex (int8 x 4) */
      const B = (m.look && m.look.attr_bytes) || 4, a = new Int8Array(A.b64(s.attr).buffer), nv = a.length / B; let fd = new Float32Array(nv * 3), ax = new Float32Array(nv), ao = new Float32Array(nv);
      for (let i = 0; i < nv; i++) { fd[3 * i] = a[B * i] / 127; fd[3 * i + 1] = a[B * i + 1] / 127; fd[3 * i + 2] = a[B * i + 2] / 127; ax[i] = a[B * i + 3] / 127; ao[i] = B > 4 ? a[B * i + 4] / 127 : 1; }
      const tube = B >= 9 && s.group !== 'muscle' && s.group !== 'skin' && s.group !== 'bone'; let tcs = null, ao2 = null;
      if (tube) { tcs = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { tcs[3 * i] = a[B * i + 5] / 127; tcs[3 * i + 1] = a[B * i + 6] / 127; tcs[3 * i + 2] = a[B * i + 8] * 0.75; } }
      if (B >= 11) { ao2 = new Float32Array(nv); for (let i = 0; i < nv; i++) ao2[i] = a[B * i + 9] / 127; }
      let uv = null; if (s.group === 'muscle' && B >= 11 && m.look && m.look.muscle_uv) { uv = new Float32Array(nv * 2); const q = new Int16Array(1), z = new Int8Array(q.buffer); for (let i = 0; i < nv; i++) for (let d = 0; d < 2; d++) { z[0] = a[B * i + 5 + 2 * d]; z[1] = a[B * i + 6 + 2 * d]; uv[2 * i + d] = q[0] * 0.01; } }
      if (window.Relief && S.look !== 'plain' && B < 11 && (s.group === 'bone' || s.group === 'ligament')) P = window.Relief.smooth(P, I, s.group === 'bone' ? 6 : 8);   /* smooth, drawn shapes (the others carry their relief from the shape builder) */
      if (window.Relief && (s.group === 'muscle' || s.group === 'skin')) {      /* relief built into the mesh: fascicles, veins and wrinkles */
        let PH = null;                                                      /* fibre phase from the shape builder (9-byte attributes) */
        if (B >= 9 && s.group === 'muscle' && !uv) { PH = {c: new Float32Array(nv), s: new Float32Array(nv), k: new Float32Array(nv), v: new Float32Array(nv)}; for (let i = 0; i < nv; i++) { PH.c[i] = a[B * i + 5]; PH.s[i] = a[B * i + 6]; PH.k[i] = a[B * i + 7]; PH.v[i] = a[B * i + 8] * 0.75; } if (!PH.k.some((x) => x > 0)) PH = null; }
        const r = window.Relief.build(s.group, P, I, fd, ax, ao, m.distal, s.group === 'skin' ? (B >= 11 ? 1 : 2) : 1, PH, ao2, uv); uv = r.UV || null; P = r.P; I = r.I; fd = r.F; ax = r.X; ao = r.O; ao2 = r.O2 || null;
        if (r.C) { g.setAttribute('fc', new THREE.BufferAttribute(r.C, 1)); g.setAttribute('fs', new THREE.BufferAttribute(r.S, 1)); g.setAttribute('fv', new THREE.BufferAttribute(r.V, 1)); g.setAttribute('fw', new THREE.BufferAttribute(r.W, 1)); }
      }
      g.setAttribute('fdir', new THREE.BufferAttribute(fd, 3)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 1)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
      if (tcs) g.setAttribute('tcs', new THREE.BufferAttribute(tcs, 3));
      s.uv = !!uv; if (uv) g.setAttribute('fuv', new THREE.BufferAttribute(uv, 2));
      if (B >= 11) g.setAttribute('ao2', new THREE.BufferAttribute(ao2 && ao2.length === ax.length ? ao2 : new Float32Array(ax.length).fill(1), 1));
      if ((s.group === 'muscle' && !uv) || s.group === 'retinaculum or fascia' || s.group === 'ligament') s.focus = T.focus(P, fd);
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    if (s.nrm) { const q = new Int8Array(A.b64(s.nrm).buffer), nm = new Float32Array(q.length); for (let i = 0; i < q.length; i++) nm[i] = q[i] / 127; g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); }   /* pieces of one branching surface share their normals: no seam where the name changes */
    else g.computeVertexNormals();
    const mat = T.material(C, s), op = mat.opacity;
    const o = new THREE.Mesh(g, mat); o.castShadow = op >= 1; o.receiveShadow = s.group !== 'skin';
    o.renderOrder = op < 0.3 ? 5 : op < 1 ? 4 : 1; add(o, s.name, A.labelIn(C, s.name), s.group, s.trunk ? 'trunk' : 'surface', s.shape);
  }
  /* median nerve as a smooth tube through its outlines (4 rings interpolated between levels), drawn as a nerve or coloured by the FA of each level */
  const n = m.nerve, ng = new THREE.BufferGeometry(), np0 = pos(n.pos), RG = n.ring, NL = n.fa.length, SUB = 4, NR = (NL - 1) * SUB + 1, np = new Float32Array(NR * RG * 3), nc = new Float32Array(NR * RG * 3), na = new Float32Array(NR * RG * 3), ni = [];
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  for (let r = 0; r < NR; r++) { const i = Math.min(NL - 2, Math.floor(r / SUB)), t = r / SUB - i, i0 = Math.max(0, i - 1), i3 = Math.min(NL - 1, i + 2), lv = t < 0.5 ? i : i + 1;
    const c = n.accepted[lv] ? facol(n.fa[i] + (n.fa[i + 1] - n.fa[i]) * (n.accepted[i] && n.accepted[i + 1] ? t : (lv === i ? 0 : 1))) : [0.5, 0.5, 0.5];
    for (let a = 0; a < RG; a++) { const k = 3 * (r * RG + a); for (let d = 0; d < 3; d++) np[k + d] = cr(np0[3 * (i0 * RG + a) + d], np0[3 * (i * RG + a) + d], np0[3 * ((i + 1) * RG + a) + d], np0[3 * (i3 * RG + a) + d], t);
      const w = 0.93 + 0.07 * Math.cos(a / RG * 6.2832 * 5 + r * 0.05); nc.set(c, k); na.set([0.86 * w, 0.74 * w, 0.42 * w], k); } }
  /* the outlines stop before the proximal end of the slab: the nerve runs on to it along a smooth curve (no elbow) that leaves the last outlines in their own direction, and is cut flat on the plane where the slab ends (gray in the FA display: no measurement there) */
  let NP = np, NC = nc, NA = na, NRX = NR, CAP = null;
  { const D = m.distal, V = THREE.Vector3, cen = (r) => { const c = [0, 0, 0]; for (let a = 0; a < RG; a++) for (let d = 0; d < 3; d++) c[d] += np[3 * (r * RG + a) + d] / RG; return c; }, dd = (c) => c[0] * D[0] + c[1] * D[1] + c[2] * D[2];
    let lo = 1e9; for (const o of T.objs) { if (o.userData.group !== 'bone') continue; const q = o.geometry.attributes.position.array; for (let i = 0; i < q.length; i += 3) lo = Math.min(lo, q[i] * D[0] + q[i + 1] * D[1] + q[i + 2] * D[2]); }   /* the plane of the proximal cut: the bones end on it */
    const c0 = cen(0), c1 = cen(NR - 1), first = dd(c0) < dd(c1), e = first ? 0 : NR - 1, st = first ? 1 : -1, ce = first ? c0 : c1, gap = dd(ce) - lo;
    if (lo < 1e8 && gap > 2 && NR > 4) { const sub = (a, b) => new V(a[0] - b[0], a[1] - b[1], a[2] - b[2]), tl = sub(ce, cen(e + 2 * st)).normalize();
      let rb = e, acc = 0, cp = ce; while (acc < 12 && rb + st >= 0 && rb + st < NR) { rb += st; const c = cen(rb); acc += Math.hypot(c[0] - cp[0], c[1] - cp[1], c[2] - cp[2]); cp = c; }
      const tm = sub(ce, cp).normalize(), Dp = new V(-D[0], -D[1], -D[2]), te = tm.clone().add(Dp).normalize(), len = gap / Math.max(0.5, tm.dot(Dp)), p0 = new V(ce[0], ce[1], ce[2]), p1 = p0.clone().addScaledVector(tm, len);
      const K = Math.max(2, Math.ceil(len / 1.5)), q = new THREE.Quaternion(), off = []; for (let a = 0; a < RG; a++) off.push(new V(np[3 * (e * RG + a)] - ce[0], np[3 * (e * RG + a) + 1] - ce[1], np[3 * (e * RG + a) + 2] - ce[2]));
      const xp = new Float32Array(K * RG * 3), xc = new Float32Array(K * RG * 3).fill(0.5), xa = new Float32Array(K * RG * 3), cap = new Float32Array((RG + 1) * 3);
      for (let k = 0; k < K; k++) { const u = (k + 1) / K, u2 = u * u, u3 = u2 * u, row = first ? K - 1 - k : k;
        const c = p0.clone().multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(tl, (u3 - 2 * u2 + u) * len).addScaledVector(p1, -2 * u3 + 3 * u2).addScaledVector(te, (u3 - u2) * len);
        const tg = p0.clone().multiplyScalar(6 * u2 - 6 * u).addScaledVector(tl, (3 * u2 - 4 * u + 1) * len).addScaledVector(p1, -6 * u2 + 6 * u).addScaledVector(te, (3 * u2 - 2 * u) * len).normalize(), tD = tg.x * D[0] + tg.y * D[1] + tg.z * D[2];
        q.setFromUnitVectors(tl, tg);
        for (let a = 0; a < RG; a++) { const v = off[a].clone().applyQuaternion(q).add(c), over = lo - (v.x * D[0] + v.y * D[1] + v.z * D[2]), src = 3 * (e * RG + a), dst = 3 * (row * RG + a);
          if (k === K - 1 || over > 0) { if (tD < -0.2) v.addScaledVector(tg, over / tD); else v.set(v.x + D[0] * over, v.y + D[1] * over, v.z + D[2] * over); }   /* the last ring lies on the plane; nothing passes it */
          xp[dst] = v.x; xp[dst + 1] = v.y; xp[dst + 2] = v.z; for (let d = 0; d < 3; d++) xa[dst + d] = na[src + d];
          if (k === K - 1) { cap[3 * a] = v.x; cap[3 * a + 1] = v.y; cap[3 * a + 2] = v.z; cap[3 * RG] += v.x / RG; cap[3 * RG + 1] += v.y / RG; cap[3 * RG + 2] += v.z / RG; } } }
      const cat = (x, y, z) => { const w = new Float32Array(x.length + y.length + z.length); w.set(first ? x : y, 0); w.set(first ? y : x, (first ? x : y).length); w.set(z, x.length + y.length); return w; };
      const capC = new Float32Array((RG + 1) * 3).fill(0.42), capA = new Float32Array((RG + 1) * 3); for (let a = 0; a <= RG; a++) capA.set([0.80, 0.66, 0.40], 3 * a);   /* cut face of the nerve */
      NP = cat(xp, np, cap); NC = cat(xc, nc, capC); NA = cat(xa, na, capA); NRX = NR + K; CAP = NRX * RG; } }
  for (let r = 0; r < NRX - 1; r++) for (let a = 0; a < RG; a++) { const b = (a + 1) % RG, p = r * RG, q = (r + 1) * RG; ni.push(p + a, q + a, q + b, p + a, q + b, p + b); }
  if (CAP !== null) for (let a = 0; a < RG; a++) ni.push(CAP + RG, CAP + a, CAP + (a + 1) % RG);
  /* anatomical look: the same tube smoothed along its length (one slice spacing = SUB rows), so the outlines' level-to-level
     wobble does not draw a corrugated nerve; the end rings stay where they are. The FA and streamline displays keep the outlines as measured. */
  const NPS = new Float32Array(NP.length);
  { const W = SUB, row = (r) => Math.max(0, Math.min(NRX - 1, r)), tmp = new Float32Array(NP.length);
    const box = (src, dst, h) => { for (let r = 0; r < NRX; r++) for (let a = 0; a < RG; a++) for (let d = 0; d < 3; d++) { let acc = 0, n = 0; for (let q = -h; q <= h; q++) { acc += src[3 * (row(r + q) * RG + a) + d]; n++; } dst[3 * (r * RG + a) + d] = acc / n; } };
    box(NP, tmp, W / 2); box(tmp, NPS, W / 2);
    for (let r = 0; r < NRX; r++) { const w = Math.min(1, Math.min(r, NRX - 1 - r) / W); for (let k = 3 * r * RG; k < 3 * (r + 1) * RG; k++) NPS[k] = NP[k] + (NPS[k] - NP[k]) * w; } }
  ng.setAttribute('position', new THREE.BufferAttribute(NP, 3)); ng.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(S.nerve3d === 'anat' ? NA : NC), 3)); ng.setIndex(ni); ng.computeVertexNormals();
  const tube = new THREE.Mesh(ng, new THREE.MeshPhongMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.92, shininess: 20, specular: new THREE.Color(0.12, 0.12, 0.12)}));
  tube.userData.cols = {fa: NC, anat: NA}; tube.userData.pos = {fa: NP, anat: NPS}; tube.castShadow = true; tube.receiveShadow = true;
  tube.renderOrder = 2; add(tube, MEDIAN, 'Median nerve: tube through its outlines', 'nerve', 'tube'); tube.userData.cols = {fa: NC, anat: NA}; tube.userData.pos = {fa: NP, anat: NPS};
  /* streamlines, coloured by direction as in standard tractography displays */
  const ax = [m.radial, m.palmar, m.distal];
  const lines = (t, kind, tipOf) => {
    const p = pos(t.pos), tb = t.tube ? A.b64(t.tube) : null, groups = {};
    for (let s = 0; s < t.start.length - 1; s++) for (let i = t.start[s]; i < t.start[s + 1] - 1; i++) {
      const k = tb ? tb[i + 1] : 0, g = groups[k] || (groups[k] = {seg: [], col: []}), d = [p[3 * i + 3] - p[3 * i], p[3 * i + 4] - p[3 * i + 1], p[3 * i + 5] - p[3 * i + 2]], len = Math.hypot(d[0], d[1], d[2]) || 1;
      const c = ax.map((a) => Math.abs((a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / len)), mx = Math.max(c[0], c[1], c[2]) || 1, cc = c.map((v) => 0.15 + 0.85 * v / mx);
      g.seg.push(p[3 * i], p[3 * i + 1], p[3 * i + 2], p[3 * i + 3], p[3 * i + 4], p[3 * i + 5]); g.col.push(cc[0], cc[1], cc[2], cc[0], cc[1], cc[2]);
    }
    for (const k in groups) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(groups[k].seg), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(groups[k].col), 3));
      const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({vertexColors: true})); o.renderOrder = 3;
      const nm = (t.names && t.names[k]) || (t.names && t.names[0]) || 'nerve';
      add(o, sname(nm), tipOf(nm), 'nerve', kind);
    }
  };
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  if (m.fibres) lines(m.fibres, 'fib', (nm) => cap(nm === 'median nerve trunk' ? 'median nerve' : nm) + ': streamlines (' + m.fibres.shown + ' of ' + m.fibres.of + ' shown)');
  if (m.tmb) lines(m.tmb, 'fib', (nm) => cap(nm));
  if (m.ufibres) lines(m.ufibres, 'line', (nm) => cap(nm) + ': streamlines');
  if (m.ofibres) lines(m.ofibres, 'line', (nm) => cap(nm) + ': streamlines');
  T.lineNames = new Set(T.objs.filter((o) => o.userData.kind === 'fib' || o.userData.kind === 'line').map((o) => o.userData.sname));
  /* centre and size of the reconstruction, for the camera */
  const bb = new THREE.Box3().setFromObject(G), ext = (ax3) => { let lo = 1e9, hi = -1e9; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) { const q = x * ax3[0] + y * ax3[1] + z * ax3[2]; if (q < lo) lo = q; if (q > hi) hi = q; } return hi - lo; };
  T.centre = bb.getCenter(new THREE.Vector3()); T.extent = [ext(m.distal), Math.max(ext(m.radial), ext(m.palmar))];
  /* plane of the current slice, linked cursor, highlight of the selection */
  const b = C.meta.box, x0 = Math.max(0, b[0] - 8), y0 = Math.max(0, b[1] - 8), x1 = Math.min(C.t.w, b[2] + 8), y1 = Math.min(C.t.h, b[3] + 8);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  pg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([x0 / C.t.w, 1 - y0 / C.t.h, x1 / C.t.w, 1 - y0 / C.t.h, x1 / C.t.w, 1 - y1 / C.t.h, x0 / C.t.w, 1 - y1 / C.t.h]), 2)); pg.setIndex([0, 1, 2, 0, 2, 3]);
  const cv = document.createElement('canvas'); cv.width = C.t.w; cv.height = C.t.h; const tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const pm = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({map: tex, transparent: true, opacity: 0.96, side: THREE.DoubleSide, alphaTest: 0.05, depthWrite: true})); pm.renderOrder = 2;
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  const frame = new THREE.LineLoop(fg, new THREE.LineBasicMaterial({color: 0xffe27a, transparent: true, opacity: 0.9})); frame.renderOrder = 7;
  G.add(pm); G.add(frame); T.plane = {mesh: pm, frame: frame, cv: cv, tex: tex, box: [x0, y0, x1, y1]};
  T.cursor = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), new THREE.MeshBasicMaterial({color: 0xffe27a, depthTest: false, transparent: true})); T.cursor.renderOrder = 9; T.cursor.visible = false; G.add(T.cursor);
  T.hl = new THREE.Group(); G.add(T.hl);
  if (T.host) T.controls(T.host);                 /* the models may bring a choice of shapes */
  T.moved = false; T.visibility(); T.setSlice(); T.select(); T.legend(); T.size(); T.view('palmar');
};
/* which objects are drawn: groups and structures switched off in the list, and the way the median nerve is drawn */
T.visibility = function () {
  const C = T.built; if (!C) return; const fib = !!C.meshes.fibres;
  for (const o of T.objs) {
    const u = o.userData; let v = !S.hiddenGroups.has(u.group) && !S.hidden3d.has(u.sname);
    if (u.kind === 'trunk') v = v && S.nerve3d === 'anat'; else if (u.kind === 'tube') v = v && (!fib || S.nerve3d !== 'fib') && !(S.nerve3d === 'anat' && T.objs.some((q) => q.userData.kind === 'trunk')); else if (u.kind === 'fib') v = v && S.nerve3d !== 'tube' && S.nerve3d !== 'anat'; else if (u.kind === 'line') v = v && S.nerve3d !== 'anat';
    if (S.tractOnly && u.group === 'nerve' && (u.kind === 'surface' || u.kind === 'tube') && T.lineNames.has(u.sname)) v = false;     /* preset: a nerve with streamlines is drawn as tractography only */
    if (u.kind === 'tube') { const both = fib && S.nerve3d === 'both', an = S.nerve3d === 'anat'; o.material.opacity = both ? 0.3 : an ? 1 : 0.92; o.material.transparent = !an; o.material.depthWrite = !both; o.material.needsUpdate = true; const ca = o.geometry.getAttribute('color'); ca.array.set(an ? u.cols.anat : u.cols.fa); ca.needsUpdate = true;
      const pa = o.geometry.getAttribute('position'), pw = an ? u.pos.anat : u.pos.fa; if (pa.array !== pw) { o.geometry.setAttribute('position', new window.THREE.BufferAttribute(pw, 3)); o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); } }
    if (u.sname === S.sel && u.kind === 'surface' && !S.hidden3d.has(u.sname)) v = true;      /* the selected structure is seen, unless the reader hid it */
    if (u.shape && u.shape !== (S.thenar3d === 'label' ? 'label' : 'idealised')) v = false;     /* a muscle drawn in two shapes: only the chosen one */
    o.visible = v;
  }
  if (T.uCover) T.uCover.value = S.hiddenGroups.has('muscle') ? 0 : 1;
  T.render();
};
/* one structure alone in 3D (null: everything again) */
T.only = function (name) {
  S.hidden3d.clear(); S.hiddenGroups = new Set(name ? [] : A.BETWEEN); S.preset = name ? '' : 'all'; if (name) for (const o of T.objs) if (o.userData.sname !== name) S.hidden3d.add(o.userData.sname);
  T.visibility(); T.select();
};
T.alone = (name) => !!name && !S.hidden3d.has(name) && T.objs.length > 1 && T.objs.every((o) => o.userData.sname === name || S.hidden3d.has(o.userData.sname));
T.hit = function (e) {
  if (!T.r || !T.objs.length) return null; const r = T.canvas.getBoundingClientRect();
  T.ray.setFromCamera(new window.THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), T.cam);
  const hs = T.ray.intersectObjects(T.objs.filter((o) => o.visible), false);
  return hs.find((h) => SOFT.indexOf(h.object.userData.group) < 0 && !(h.object.material.opacity < 0.5)) || hs[0] || null;
};
T.view = function (k) {
  if (k !== 'cut' && S.cut3d && T.built) k = 'cut';      /* while the model is cut, the view stays on the cut */
  const C = T.built; if (!C) return; const m = C.meshes, v = k === 'radial' ? m.radial : k === 'dorsal' ? m.palmar.map((x) => -x) : k === 'cut' ? m.palmar.map((x, i) => 0.70 * x + 0.71 * m.distal[i]) : m.palmar, asp = T.cam.aspect || 1; let c = T.centre;
  /* far enough to see the whole reconstruction: its length along the hand sets the height, its width the breadth */
  const d = Math.max(T.extent[0] * 0.51, T.extent[1] * (asp < 0.75 ? 0.5 : 0.53) / asp) / Math.tan(16 * Math.PI / 180) + T.extent[1] * (asp < 0.75 ? 0.3 : asp > 1 ? 0.16 : 0.4);      /* a tall, narrow panel: less margin at the sides */
  if (k === 'cut') {      /* centred a little below the cut, close enough for the slice to fill the view; the palm is at the top, as on the images */
    const f = C.meta.fit, im = T.image(), p = im.C.toScene((f[0] + f[2]) / 2, (f[1] + f[3]) / 2, im.n), w = (f[2] - f[0]) * C.meta.grid.vx, dd = Math.max(w * 0.56 / asp, w * 0.44) / Math.tan(16 * Math.PI / 180) + w * 0.2;
    c = new window.THREE.Vector3(p[0] - m.distal[0] * 14, p[1] - m.distal[1] * 14, p[2] - m.distal[2] * 14);
    T.cam.up.set(m.palmar[0], m.palmar[1], m.palmar[2]); T.cam.position.set(c.x + v[0] * dd, c.y + v[1] * dd, c.z + v[2] * dd); T.ctl.target.copy(c); T.ctl.update(); T.render(); return;
  }
  T.lastView = k; T.cam.up.set(m.distal[0], m.distal[1], m.distal[2]); T.cam.position.set(c.x + v[0] * d, c.y + v[1] * d, c.z + v[2] * d); T.ctl.target.copy(c); T.ctl.update(); T.render();
};
/* move the plane to the current slice and paint the slice on it */
T.setSlice = function () {
  if (!T.built || !T.plane) return; const P = T.plane, {C, n} = T.image(), [x0, y0, x1, y1] = P.box;
  const pts = [C.toScene(x0, y0, n), C.toScene(x1, y0, n), C.toScene(x1, y1, n), C.toScene(x0, y1, n)]; T.at = C.id + n;
  for (const g of [P.mesh.geometry, P.frame.geometry]) { const a = g.attributes.position; pts.forEach((p, i) => a.setXYZ(i, p[0], p[1], p[2])); a.needsUpdate = true; g.computeBoundingSphere(); }
  T.planeChanged(); if (S.cut3d && !T.moved) T.view('cut');
};
T.planeChanged = function () {
  if (!T.built || !T.plane) return; const P = T.plane, {C, n, key} = T.image(); if (T.at !== C.id + n) return T.setSlice();
  P.frame.visible = S.plane3d !== 'off' && !S.cut3d; let ok = false;
  if ((S.plane3d === 'image' || S.cut3d) && !A.secret()) {
    const tc = C.tileCanvas(key, n), mask = C.bodyMask(n);
    if (tc && mask) {
      const g = P.cv.getContext('2d', {willReadFrequently: true}); g.clearRect(0, 0, P.cv.width, P.cv.height); g.drawImage(tc, ...(tc.at || [0, 0, P.cv.width, P.cv.height]));
      const d = g.getImageData(0, 0, P.cv.width, P.cv.height), p = d.data; for (let i = 0; i < mask.length; i++) p[4 * i + 3] = mask[i] ? 255 : 0;
      g.putImageData(d, 0, 0); P.tex.needsUpdate = true; ok = true;
    }
  }
  P.mesh.visible = ok; T.cut(true); T.render();
};
T.setCursor = function () {
  const C = T.built; if (!C || !T.cursor) return; const c = S.cursor;
  if (c && c.src !== '3d' && c.side === 'A') { const p = c.P || C.toScene(c.x, c.y, S.n); T.cursor.position.set(p[0], p[1], p[2]); T.cursor.visible = true; } else T.cursor.visible = false;
  T.render();
};
/* the selected structure: in the colour of its tissue and shaded, seen through whatever covers it, while everything else steps back */
T.select = function () {
  const THREE = window.THREE, C = T.built; if (!C || !T.hl) return;
  while (T.hl.children.length) { const o = T.hl.children.pop(); o.material.dispose(); }
  const name = A.secret() || S.hidden3d.has(S.sel) ? null : S.sel; let any = false;
  if (name) for (const o of T.objs) {
    if (o.userData.sname !== name || (o.userData.shape && o.userData.shape !== (S.thenar3d === 'label' ? 'label' : 'idealised'))) continue;
    if (o.userData.kind === 'tube' && (C.meshes.fibres && S.nerve3d === 'fib' || S.nerve3d === 'anat' && T.objs.some((q) => q.userData.kind === 'trunk'))) continue;
    if (o.userData.kind === 'trunk' && S.nerve3d !== 'anat') continue;
    if ((o.userData.kind === 'fib' || o.userData.kind === 'line') && (S.nerve3d === 'tube' || S.nerve3d === 'anat')) continue;
    const col = new THREE.Color(A.TISSUE[A.groupOf(C, name)] || '#ffffff').convertSRGBToLinear().lerp(new THREE.Color(0xffffff), 0.12); let m;
    if (o.isMesh) { const hc = new THREE.Color(A.TISSUE[A.groupOf(C, name)] || '#ffffff').lerp(new THREE.Color(0xf2efe6), 0.3); m = new THREE.MeshPhongMaterial({color: hc, emissive: hc.clone().multiplyScalar(0.14), shininess: 30, specular: new THREE.Color(0.18, 0.18, 0.18), side: THREE.DoubleSide, depthTest: true, transparent: true}); }
    else m = new THREE.LineBasicMaterial({color: col, transparent: true, opacity: 0.9, depthTest: false});
    const c = o.isMesh ? new THREE.Mesh(o.geometry, m) : new THREE.LineSegments(o.geometry, m); c.renderOrder = 20;
    /* its own depth on a cleared depth buffer: correct shading, never hidden */
    if (o.isMesh && !any) c.onBeforeRender = (r) => { r.clearDepth(); };
    T.hl.add(c); any = true;
  }
  if (T.uDim) T.uDim.value = any ? 0.42 : 1; T.dim = any;
  T.visibility(); T.cut();
};
A.on('meshes', (C) => { if (C === S.cur && T.host) T.mount(T.host); });
A.on('slice', () => T.setSlice()); A.on('pos', () => T.setSlice());
A.on('cursor', () => T.setCursor());
A.on('select', () => T.select());
A.on('labels', (C) => { if (C === S.cur) T.planeChanged(); });
A.on('draw', () => { if (T.host && T.plane && S.plane3d === 'image') T.planeLazy(); });
/* repaint the plane when the window of the image changed */
let lastKey = '';
T.planeLazy = function () { if (!T.built) return; const {C, n, key} = T.image(), wl = A.wl(key), sig = C.id + key + n + '|' + wl.c + '|' + wl.w + '|' + wl.inv + (A.secret() ? 's' : '') + (T.built.img[key] ? 1 : 0); if (sig !== lastKey) { lastKey = sig; T.planeChanged(); } };
/* the image painted on the plane: that of the viewport scrolled last, else of the active one, else the first sequence on screen; the plane lies where that image lies, at a slice or at a plane of 0.5 mm */
T.image = function () {
  const B = T.built, vis = A.visibleVps(), i = [S.mover, S.active].concat(vis).find((j) => vis.includes(j) && A.isSeq(S.vps[j]) && B.has(S.vps[j]) && S.sides[j] === 'A'), key = i === undefined ? 'T1' : S.vps[i], C = A.fineOn(B, key) ? B.fine() : B;
  return {C: C, n: A.vpN(C), key: key};
};
})();
