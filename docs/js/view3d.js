/* The 3D reconstruction (three.js r128): structures by group, the tractography of the nerves, the plane of the
   current slice, the linked cursor, and clicks that select a structure and bring the slices to its level. */
"use strict";
(function () {
const A = window.Atlas, S = A.S, $ = A.$;
const T = A.T3 = {r: null, canvas: null, host: null, built: null, objs: [], lineNames: new Set(), plane: null, failed: false};
const MEDIAN = 'median nerve (outlines)';
const SOFT = ['skin', 'fat', 'retinaculum or fascia', 'joint and sheath'];
/* FA 0.2 to 0.6 as blue, cyan, green, yellow, red; gray without a value */
const facol = (f) => { if (f < 0) return [0.5, 0.5, 0.5]; const t = Math.max(0, Math.min(1, (f - 0.2) / 0.4)), st = [[0.19, 0.28, 0.75], [0.12, 0.72, 0.86], [0.35, 0.86, 0.36], [0.98, 0.84, 0.18], [0.90, 0.22, 0.14]], x = t * 4, i = Math.min(3, Math.floor(x)), u = x - i; return st[i].map((a, j) => a + (st[i + 1][j] - a) * u); };

T.init = function () {
  if (T.r) return true;
  if (T.failed || !window.THREE) { T.failed = true; return false; }
  const THREE = window.THREE, c = T.canvas = document.createElement('canvas'); c.className = 'three';
  try { T.r = new THREE.WebGLRenderer({canvas: c, antialias: true}); } catch (e) { T.failed = true; return false; }
  T.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  T.sc = new THREE.Scene(); T.sc.background = new THREE.Color(0x0b0c0e);
  T.cam = new THREE.PerspectiveCamera(32, 1, 1, 3000); T.sc.add(T.cam);
  T.sc.add(new THREE.AmbientLight(0xffffff, 0.3)); T.sc.add(new THREE.HemisphereLight(0xfff4ec, 0x3a3034, 0.45)); const dl = new THREE.DirectionalLight(0xfffaf4, 0.68); dl.position.set(0.4, 0.6, 1); T.cam.add(dl);
  T.ctl = new THREE.OrbitControls(T.cam, c); T.ctl.addEventListener('change', T.render); T.ctl.addEventListener('start', () => { T.moved = true; });
  T.ray = new THREE.Raycaster(); T.ray.params.Line.threshold = 0.7;
  let down = null;
  c.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; A.setActive(T.host ? T.host.i : 0); if (S.panel !== 'list' && !A.secret()) A.showPanel('list'); });     /* the side panel shows what can be shown or hidden in 3D */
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
    A.setSlice(Math.round(p[2])); A.select(h.object.userData.sname || null);
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  if (window.ResizeObserver) new ResizeObserver(() => T.size()).observe(c);
  return true;
};
T.render = function () { if (T.r && T.host) T.r.render(T.sc, T.cam); };
/* new materials for the surfaces (look changed); camera and selection stay */
T.relook = function () {
  const C = T.built; if (!C) return;
  for (const o of T.objs) { if (o.userData.kind !== 'surface') continue; const s = C.meshes.structures.find((x) => x.name === o.userData.sname); if (!s) continue; o.material.dispose(); o.material = T.material(C, s); o.renderOrder = o.material.opacity < 0.3 ? 5 : o.material.opacity < 1 ? 4 : 1; }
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
  if (!T.init()) { vp.note.textContent = 'The 3D reconstruction needs WebGL, which this browser did not provide.'; return; }
  if (T.canvas.parentNode !== vp.host3d) vp.host3d.appendChild(T.canvas);
  T.controls(vp);
  const C = S.cur; if (!C) return;
  if (!C.meshes) { vp.note.textContent = C.meshState === 3 ? 'The 3D reconstruction could not be loaded.' : 'Loading the 3D reconstruction…'; C.loadMeshes(); T.clear(); }
  else if (T.built !== C) T.build(C); else { T.legend(); T.size(); }
};
/* the controls of the 3D viewport, in one row: buttons on a computer, three short menus on a small screen */
T.controls = function (vp) {
  const C = S.cur, fib = C && C.meta.has3d && C.meta.has3d.fibres, sm = A.compact();
  const opt = (v, long, short) => '<option value="' + v + '">' + (sm ? short : long) + '</option>';
  vp.extra.innerHTML = (sm ? '<select class="mini" data-k="view" title="View from" aria-label="View from">' + opt('palmar', '', 'Palm') + opt('radial', '', 'Thumb') + opt('dorsal', '', 'Back') + '</select>'
      : '<button class="mini" data-v="palmar" title="View from the palm">Palm</button><button class="mini" data-v="radial" title="View from the thumb side">Thumb side</button><button class="mini" data-v="dorsal" title="View from the back of the hand">Back</button>') +
    (fib ? '<select class="mini" data-k="nerve" title="How the median nerve is drawn" aria-label="How the median nerve is drawn">' + opt('fib', 'Nerve: streamlines', 'Fibres') + opt('tube', 'Nerve: tube (FA)', 'Tube') + opt('both', 'Nerve: both', 'Both') + '</select>' : '') +
    '<select class="mini" data-k="plane" title="Plane of the current slice" aria-label="Plane of the current slice">' + opt('image', 'Slice: image', 'Slice') + opt('frame', 'Slice: frame', 'Frame') + opt('off', 'Slice: off', 'None') + '</select>' +
    '<select class="mini" data-k="look" title="How the structures are drawn: as in a dissection (muscle fascicles, tendinous parts, cartilage, skin relief; illustrative), or one flat colour each" aria-label="How the structures are drawn">' + opt('anat', 'Look: anatomical', 'Anat.') + opt('plain', 'Look: plain colours', 'Plain') + '</select>';
  vp.extra.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => T.view(b.dataset.v)));
  const vs = vp.extra.querySelector('[data-k=view]'); if (vs) { vs.value = T.lastView || 'palmar'; vs.addEventListener('change', () => T.view(vs.value)); }
  const ns = vp.extra.querySelector('[data-k=nerve]'), ps = vp.extra.querySelector('[data-k=plane]');
  if (sm) for (const sel of vp.extra.querySelectorAll('select')) { const fit = () => A.fitSelect(sel, '11.5px Arial, Helvetica, sans-serif', 19); sel.addEventListener('change', fit); setTimeout(fit, 0); }
  if (ns) { ns.value = S.nerve3d; ns.addEventListener('change', () => { S.nerve3d = ns.value; T.visibility(); T.legend(); }); }
  ps.value = S.plane3d; ps.addEventListener('change', () => { S.plane3d = ps.value; T.planeChanged(); });
  const ls = vp.extra.querySelector('[data-k=look]'); ls.value = S.look; ls.addEventListener('change', () => { S.look = ls.value; T.relook(); });
};
T.legend = function () {
  if (!T.host) return; const C = S.cur, m = C && C.meshes; if (!m) return;
  const sw = (c, t) => '<span class="sw" style="color:' + c + '">' + t + '</span>';
  let h = '';
  if (m.fibres && S.nerve3d !== 'tube') h += 'Streamlines by direction: ' + sw('#ff6a5a', 'radial–ulnar') + ' ' + sw('#5cdc5c', 'palmar–dorsal') + ' ' + sw('#7a9cff', 'proximal–distal') + '. ';
  if (!m.fibres || S.nerve3d !== 'fib') h += 'Nerve tube by FA: ' + sw('#4a62d8', '0.2') + ' ' + sw('#1eb8db', '0.3') + ' ' + sw('#59db5c', '0.4') + ' ' + sw('#fad62e', '0.5') + ' ' + sw('#f04a34', '0.6') + ', gray: no value or outline not confirmed. ';
  if (C.meta.mirrored) h += 'Left wrist: the slices are mirrored, the 3D view is not. ';
  if (S.look === 'anat' && m.look) h += 'Fibres, tendinous parts and cartilage are drawn from the shape of each structure (illustrative). ';
  T.host.note.innerHTML = h + 'Drag to turn, wheel to zoom, click to select.';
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
  muscle: {col: [0.72, 0.36, 0.31], mix: 0.04, shine: 10, spec: 0.04, opaque: true, sss: [0.42, 0.16, 0.12], tint: [0.5, 0.3, 0.3]},
  'flexor tendon': {col: [0.74, 0.72, 0.72], mix: 0.08, shine: 28, spec: 0.22, sss: [0.2, 0.18, 0.2], tint: [0.62, 0.62, 0.7], streak: 1},
  'extensor tendon': {col: [0.74, 0.72, 0.72], mix: 0.08, shine: 28, spec: 0.22, sss: [0.2, 0.18, 0.2], tint: [0.62, 0.62, 0.7], streak: 1},
  ligament: {col: [0.72, 0.7, 0.68], mix: 0.08, shine: 24, spec: 0.18, sss: [0.2, 0.18, 0.18], tint: [0.62, 0.62, 0.68], streak: 1},
  'retinaculum or fascia': {col: [0.76, 0.76, 0.78], mix: 0.06, shine: 26, spec: 0.2, opacity: 0.85, sss: [0.2, 0.18, 0.2], tint: [0.64, 0.64, 0.72], streak: 1},
  nerve: {col: [0.93, 0.84, 0.56], mix: 0.12, shine: 18, spec: 0.12, sss: [0.3, 0.22, 0.1], tint: [0.6, 0.52, 0.4], streak: 1},
  artery: {col: [0.74, 0.34, 0.33], mix: 0.12, shine: 22, spec: 0.16, sss: [0.35, 0.1, 0.1], tint: [0.5, 0.3, 0.34]},
  vein: {col: [0.5, 0.44, 0.62], mix: 0.1, shine: 22, spec: 0.16, sss: [0.22, 0.14, 0.26], tint: [0.42, 0.36, 0.5]},
  bone: {col: [0.82, 0.77, 0.66], mix: 0.04, shine: 16, spec: 0.1, grain: 1, sss: [0.2, 0.16, 0.1], tint: [0.6, 0.55, 0.48]},
  skin: {col: [0.82, 0.62, 0.54], mix: 0.0, shine: 12, spec: 0.05, opacity: 0.32, sss: [0.5, 0.22, 0.16], tint: [0.6, 0.42, 0.4]}
};
S.look = S.look || 'anat';
const v3 = (a) => 'vec3(' + a.map((x) => x.toFixed(3)).join(', ') + ')';
T.material = function (C, s) {
  const THREE = window.THREE, op0 = s.opacity === undefined ? 1 : s.opacity, base = new THREE.Color(A.colour(C, s.name)), L = LOOK[s.group];
  if (S.look !== 'anat' || !L) return new THREE.MeshLambertMaterial({color: base, side: THREE.DoubleSide, transparent: op0 < 1, opacity: op0, depthWrite: op0 >= 1});
  const col = new THREE.Color(L.col[0], L.col[1], L.col[2]).lerp(base, L.mix), op = L.opaque ? 1 : L.opacity !== undefined ? Math.min(L.opacity, Math.max(op0, 0.5)) : op0;
  const mat = new THREE.MeshPhongMaterial({color: col, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, shininess: L.shine, specular: new THREE.Color(L.spec, L.spec, L.spec)});
  if (s.group === 'muscle' && s.attr) mat.side = THREE.FrontSide;   /* closed, outward-facing surface: folded slivers are not lit from inside */
  if (s.group === 'muscle') { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; }   /* a muscle wins where its surface meets a sheet or tendon (no white specks) */
  const has = !!s.attr, mus = s.group === 'muscle' && has, bone = s.group === 'bone', skin = s.group === 'skin', streak = !!L.streak && has;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = (has ? 'attribute vec3 fdir;\nattribute float aux;\nattribute float ao;\n' : 'vec3 fdir = vec3(0.0);\nfloat aux = 0.0;\nfloat ao = 1.0;\n') +
      (mus ? 'attribute float fc;\nattribute float fs;\nattribute float fv;\nattribute float fw;\n' : '') +
      'varying vec3 vFd;\nvarying vec2 vPh;\nvarying float vW;\nvarying float vAlong;\nvarying float vAux;\nvarying float vAo;\nvarying vec3 vObj;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vFd = length(fdir) > 0.1 ? normalize(fdir) : vec3(0.0, 0.0, 1.0); vAux = aux; vAo = ao; vObj = position;
        vPh = ${mus ? 'vec2(fc, fs)' : 'vec2(1.0, 0.0)'}; vW = ${mus ? 'fw' : '1.0'}; vAlong = ${mus ? 'fv' : 'dot(position, vFd)'};`);
    sh.fragmentShader = 'varying vec3 vFd;\nvarying vec2 vPh;\nvarying float vW;\nvarying float vAlong;\nvarying float vAux;\nvarying float vAo;\nvarying vec3 vObj;\n' +
      'float h3(vec3 p) { return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
      'float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
      /* bump from a height field in millimetres (screen-space derivatives), for detail finer than the mesh */
      'vec3 bumpN(vec3 p, vec3 n, float h, float fs) { vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * fs; if (abs(det) < 1e-12) return n; vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - gr); }\n' +
      /* faint lines: 0 between lines, 1 on a line of half-width w (in phase units), smoothed over the pixel */
      'float lineAt(float p, float w) { float d = abs(fract(p + 0.5) - 0.5), aw = max(fwidth(p), 1e-4); return (1.0 - smoothstep(w, w + 1.5 * aw, d)) * clamp(0.35 / aw - 0.5, 0.0, 1.0); }\n' +
      sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float hb = 0.0, td = 0.0;
          diffuseColor.rgb *= 0.95 + 0.1 * vnoise(vObj * 0.12) + 0.04 * vnoise(vObj * 0.5);                  /* soft painted variation */
          ${mus ? `/* faint fibre lines from the stripe phase (2 pi per 4.8 mm across the fibres), broken along their length */
            float th = atan(vPh.y, vPh.x) / 6.2832, pn = 0.12 * vnoise(vObj * 0.15 + vec3(0.0, 0.0, vAlong * 0.05));
            float p1 = 3.0 * th + pn, p2 = 9.0 * th + 3.0 * pn, p3 = 27.0 * th + 9.0 * pn;
            float l1 = lineAt(p1, 0.05) * smoothstep(0.25, 0.6, vnoise(vec3(vAlong * 0.1, floor(p1 + 0.5) * 1.7, 0.3)));
            float l2 = lineAt(p2, 0.06) * smoothstep(0.35, 0.7, vnoise(vec3(vAlong * 0.18, floor(p2 + 0.5) * 1.3, 2.1)));
            float l3 = lineAt(p3, 0.08) * smoothstep(0.3, 0.6, vnoise(vec3(vAlong * 0.3, floor(p3 + 0.5) * 1.1, 4.7)));
            float band = vnoise(vec3(vAlong * 0.035, p1 * 0.25, 0.0) + vObj * 0.06), roll = 0.5 + 0.5 * cos(6.2832 * p1);     /* bundles rounded a little */
            td = smoothstep(0.75, 1.0, vAux); float lf = (1.0 - td) * smoothstep(0.3, 0.8, vW);     /* no lines where the fibres run into the surface */
            diffuseColor.rgb *= (0.9 + 0.16 * band) * (1.0 - lf * (0.16 * l1 + 0.11 * l2 + 0.07 * l3 + 0.06 * (1.0 - roll)));
            hb = 0.0;                                                     /* the bundles are in the mesh; fine lines only in colour */
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.86, 0.85), td * 0.85);` : ''}
          ${streak ? `/* faint folds along tendons, ligaments, retinacula and nerves: noise drawn out along the structure */
            vec3 q = vObj - 0.94 * dot(vObj, vFd) * vFd; float sk = vnoise(q * 1.4) * 0.6 + vnoise(q * 4.0) * 0.4, wq = clamp(0.25 / (3.0 * max(length(fwidth(vObj)), 1e-4)) - 0.5, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 - 0.14 * wq * sk; hb = 0.015 * wq * sk;` : ''}
          ${bone ? 'diffuseColor.rgb *= 0.93 + 0.07 * vnoise(vObj * 1.6) + 0.03 * vnoise(vObj * 5.0); float ca = smoothstep(0.25, 0.9, vAux); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.92), ca * 0.75);' : ''}
          ${skin ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.52, 0.47), 0.3 * vnoise(vObj * 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.5, 0.68), 0.3 * smoothstep(0.5, 0.9, vAux));' : ''}
          diffuseColor.rgb *= mix(${v3(L.tint)}, vec3(1.0), 0.45 + 0.55 * smoothstep(0.0, 0.85, clamp(vAo, 0.0, 1.0)));      /* coloured shadow where structures touch, kept light */`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${mus || streak ? 'normal = bumpN(-vViewPosition, normal, hb, faceDirection);' : ''}`)
        .replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
          ${mus ? 'material.specularColor *= 1.0 + 1.5 * td;' : ''}${bone ? 'material.specularColor *= 1.0 + 1.5 * smoothstep(0.25, 0.9, vAux); material.specularShininess = mix(material.specularShininess, 50.0, smoothstep(0.25, 0.9, vAux));' : ''}`)
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
          float nl = dot(normal, normalize(vec3(0.4, 0.6, 1.0))), nv = abs(dot(normal, normalize(vViewPosition)));
          outgoingLight += diffuseColor.rgb * ${v3(L.sss)} * (1.0 - smoothstep(-0.3, 0.8, nl));                 /* light scattered under the surface */
          outgoingLight *= mix(0.7, 1.0, smoothstep(0.0, 0.6, nv));                                          /* edges seen side-on darken, as drawn */
          gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
  };
  mat.extensions = {derivatives: true};
  mat.customProgramCacheKey = () => 'look13|' + s.group + '|' + has;
  return mat;
};
T.build = function (C) {
  const THREE = window.THREE, m = C.meshes; if (!T.r || !m) return;
  T.clear(); const G = T.grp = new THREE.Group(); T.sc.add(G); T.built = C; const U = m.unit;
  const pos = (s) => { const a = new Int16Array(A.b64(s).buffer), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] * U; return f; };
  const add = (o, sname, tip, group, kind) => { o.userData = {sname: sname, tip: tip, group: group, kind: kind || 'surface'}; G.add(o); T.objs.push(o); return o; };
  const sname = (n) => n === 'median nerve trunk' ? MEDIAN : (n.indexOf('thenar motor branch') === 0 ? (Object.keys(C.byName).find((k) => k.indexOf('thenar motor branch') === 0) || n) : n);
  for (const s of m.structures) {
    const g = new THREE.BufferGeometry(); let P = pos(s.pos), I = s.wide ? new Uint32Array(A.b64(s.idx).buffer) : new Uint16Array(A.b64(s.idx).buffer);
    if (s.attr) {                      /* fibre direction and tendinous or articular share per vertex (int8 x 4) */
      const B = (m.look && m.look.attr_bytes) || 4, a = new Int8Array(A.b64(s.attr).buffer), nv = a.length / B; let fd = new Float32Array(nv * 3), ax = new Float32Array(nv), ao = new Float32Array(nv);
      for (let i = 0; i < nv; i++) { fd[3 * i] = a[B * i] / 127; fd[3 * i + 1] = a[B * i + 1] / 127; fd[3 * i + 2] = a[B * i + 2] / 127; ax[i] = a[B * i + 3] / 127; ao[i] = B > 4 ? a[B * i + 4] / 127 : 1; }
      if (window.Relief && S.look === 'anat' && (s.group === 'bone' || s.group === 'ligament')) P = window.Relief.smooth(P, I, s.group === 'bone' ? 6 : 8);   /* smooth, drawn shapes (the others carry their relief from the shape builder) */
      if (window.Relief && (s.group === 'muscle' || s.group === 'skin')) {      /* relief built into the mesh: fascicles, veins and wrinkles */
        let PH = null;                                                      /* fibre phase from the shape builder (9-byte attributes) */
        if (B >= 9 && s.group === 'muscle') { PH = {c: new Float32Array(nv), s: new Float32Array(nv), k: new Float32Array(nv), v: new Float32Array(nv)}; for (let i = 0; i < nv; i++) { PH.c[i] = a[B * i + 5]; PH.s[i] = a[B * i + 6]; PH.k[i] = a[B * i + 7]; PH.v[i] = a[B * i + 8] * 0.75; } if (!PH.k.some((x) => x > 0)) PH = null; }
        const r = window.Relief.build(s.group, P, I, fd, ax, ao, m.distal, s.group === 'skin' ? 2 : 1, PH); P = r.P; I = r.I; fd = r.F; ax = r.X; ao = r.O;
        if (r.C) { g.setAttribute('fc', new THREE.BufferAttribute(r.C, 1)); g.setAttribute('fs', new THREE.BufferAttribute(r.S, 1)); g.setAttribute('fv', new THREE.BufferAttribute(r.V, 1)); g.setAttribute('fw', new THREE.BufferAttribute(r.W, 1)); }
      }
      g.setAttribute('fdir', new THREE.BufferAttribute(fd, 3)); g.setAttribute('aux', new THREE.BufferAttribute(ax, 1)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals();
    const mat = T.material(C, s), op = mat.opacity;
    const o = new THREE.Mesh(g, mat);
    o.renderOrder = op < 0.3 ? 5 : op < 1 ? 4 : 1; add(o, s.name, A.label(s.name), s.group);
  }
  /* median nerve as a tube through its outlines, coloured by the FA of each level */
  const n = m.nerve, ng = new THREE.BufferGeometry(), np = pos(n.pos), nc = new Float32Array(np.length);
  for (let i = 0; i < n.fa.length; i++) { const c = n.accepted[i] ? facol(n.fa[i]) : [0.5, 0.5, 0.5]; for (let a = 0; a < n.ring; a++) nc.set(c, 3 * (i * n.ring + a)); }
  ng.setAttribute('position', new THREE.BufferAttribute(np, 3)); ng.setAttribute('color', new THREE.BufferAttribute(nc, 3)); ng.setIndex(new THREE.BufferAttribute(new Uint16Array(A.b64(n.idx).buffer), 1)); ng.computeVertexNormals();
  const tube = new THREE.Mesh(ng, new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.92}));
  tube.renderOrder = 2; add(tube, MEDIAN, 'Median nerve: tube through its outlines, coloured by FA', 'nerve', 'tube');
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
  T.moved = false; T.visibility(); T.setSlice(); T.select(); T.legend(); T.size(); T.view('palmar');
};
/* which objects are drawn: groups and structures switched off in the list, and the way the median nerve is drawn */
T.visibility = function () {
  const C = T.built; if (!C) return; const fib = !!C.meshes.fibres;
  for (const o of T.objs) {
    const u = o.userData; let v = !S.hiddenGroups.has(u.group) && !S.hidden3d.has(u.sname);
    if (u.kind === 'tube') v = v && (!fib || S.nerve3d !== 'fib'); else if (u.kind === 'fib') v = v && S.nerve3d !== 'tube';
    if (S.tractOnly && u.group === 'nerve' && (u.kind === 'surface' || u.kind === 'tube') && T.lineNames.has(u.sname)) v = false;     /* preset: a nerve with streamlines is drawn as tractography only */
    if (u.kind === 'tube') { const both = fib && S.nerve3d === 'both'; o.material.opacity = both ? 0.3 : 0.92; o.material.depthWrite = !both; }
    if (u.sname === S.sel && u.kind === 'surface') v = true;
    o.visible = v;
  }
  T.render();
};
T.hit = function (e) {
  if (!T.r || !T.objs.length) return null; const r = T.canvas.getBoundingClientRect();
  T.ray.setFromCamera(new window.THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), T.cam);
  const hs = T.ray.intersectObjects(T.objs.filter((o) => o.visible), false);
  return hs.find((h) => SOFT.indexOf(h.object.userData.group) < 0 && !(h.object.material.opacity < 0.5)) || hs[0] || null;
};
T.view = function (k) {
  const C = T.built; if (!C) return; const m = C.meshes, v = k === 'radial' ? m.radial : k === 'dorsal' ? m.palmar.map((x) => -x) : m.palmar, c = T.centre, asp = T.cam.aspect || 1;
  /* far enough to see the whole reconstruction: its length along the hand sets the height, its width the breadth */
  const d = Math.max(T.extent[0] * 0.56, T.extent[1] * 0.56 / asp) / Math.tan(16 * Math.PI / 180) + T.extent[1] * 0.5;
  T.lastView = k; T.cam.up.set(m.distal[0], m.distal[1], m.distal[2]); T.cam.position.set(c.x + v[0] * d, c.y + v[1] * d, c.z + v[2] * d); T.ctl.target.copy(c); T.ctl.update(); T.render();
};
/* move the plane to the current slice and paint the slice on it */
T.setSlice = function () {
  const C = T.built, P = T.plane; if (!C || !P) return; const [x0, y0, x1, y1] = P.box, n = S.n;
  const pts = [C.toScene(x0, y0, n), C.toScene(x1, y0, n), C.toScene(x1, y1, n), C.toScene(x0, y1, n)];
  for (const g of [P.mesh.geometry, P.frame.geometry]) { const a = g.attributes.position; pts.forEach((p, i) => a.setXYZ(i, p[0], p[1], p[2])); a.needsUpdate = true; g.computeBoundingSphere(); }
  T.planeChanged();
};
T.planeChanged = function () {
  const C = T.built, P = T.plane; if (!C || !P) return;
  P.frame.visible = S.plane3d !== 'off'; let ok = false;
  if (S.plane3d === 'image' && !A.secret()) {
    const key = T.planeKey(C), tc = C.tileCanvas(key, S.n), mask = C.bodyMask(S.n);
    if (tc && mask) {
      const g = P.cv.getContext('2d', {willReadFrequently: true}); g.clearRect(0, 0, P.cv.width, P.cv.height); g.drawImage(tc, 0, 0);
      const d = g.getImageData(0, 0, P.cv.width, P.cv.height), p = d.data; for (let i = 0; i < mask.length; i++) p[4 * i + 3] = mask[i] ? 255 : 0;
      g.putImageData(d, 0, 0); P.tex.needsUpdate = true; ok = true;
    }
  }
  P.mesh.visible = ok; T.render();
};
T.setCursor = function () {
  const C = T.built; if (!C || !T.cursor) return; const c = S.cursor;
  if (c && c.src !== '3d' && c.side === 'A') { const p = c.P || C.toScene(c.x, c.y, S.n); T.cursor.position.set(p[0], p[1], p[2]); T.cursor.visible = true; } else T.cursor.visible = false;
  T.render();
};
/* the selected structure: a bright copy that shows through whatever covers it */
T.select = function () {
  const THREE = window.THREE, C = T.built; if (!C || !T.hl) return;
  while (T.hl.children.length) { const o = T.hl.children.pop(); o.material.dispose(); }
  const name = A.secret() ? null : S.sel;
  if (name) for (const o of T.objs) {
    if (o.userData.sname !== name) continue;
    if (o.userData.kind === 'tube' && C.meshes.fibres && S.nerve3d === 'fib') continue;
    if (o.userData.kind === 'fib' && S.nerve3d === 'tube') continue;
    const c = o.isMesh ? new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.34, depthTest: false, depthWrite: false, side: THREE.DoubleSide}))
                       : new THREE.LineSegments(o.geometry, new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false}));
    c.renderOrder = 20; T.hl.add(c);
  }
  T.visibility();
};
A.on('meshes', (C) => { if (C === S.cur && T.host) T.mount(T.host); });
A.on('slice', () => T.setSlice());
A.on('cursor', () => T.setCursor());
A.on('select', () => T.select());
A.on('labels', (C) => { if (C === S.cur) T.planeChanged(); });
A.on('draw', () => { if (T.host && T.plane && S.plane3d === 'image') T.planeLazy(); });
/* repaint the plane when the window of the image changed */
let lastKey = '';
T.planeLazy = function () { const C = T.built; if (!C) return; const key = T.planeKey(C), wl = A.wl(key), sig = C.id + key + S.n + '|' + wl.c + '|' + wl.w + '|' + wl.inv + (A.secret() ? 's' : '') + (C.img[key] ? 1 : 0); if (sig !== lastKey) { lastKey = sig; T.planeChanged(); } };
/* the sequence painted on the plane: that of the active viewport, else the first sequence on screen */
T.planeKey = function (C) { const a = S.vps[S.active]; if (A.isSeq(a) && C.has(a) && A.visibleVps().includes(S.active)) return a; return S.vps.find((k, i) => A.visibleVps().includes(i) && A.isSeq(k) && C.has(k)) || 'T1'; };
})();
