/* Surface relief built into the 3D meshes (round 11). The surfaces from the segmentation are refined once or twice
   (each triangle split in four, new points placed on the smooth curve between the old ones) after smoothing, and then
   moved along their normal: muscles get shallow fibre bundles along the fibre direction that fade into the tendons;
   the skin gets soft transverse wrinkles and slightly raised superficial veins.
   The relief is a few tenths of a millimetre, drawn from the shape of each structure: illustrative, not measured. */
(function (root) {
'use strict';
const fr = (x) => x - Math.floor(x);
const h3 = (x, y, z) => fr(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t, c = (dx, dy, dz) => h3(ix + dx, iy + dy, iz + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
const fbm = (x, y, z) => 0.57 * vnoise(x, y, z) + 0.29 * vnoise(2.03 * x + 5.1, 2.03 * y, 2.03 * z) + 0.14 * vnoise(4.1 * x, 4.1 * y + 3.3, 4.1 * z);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function normals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
/* one refinement step; A = per-vertex attributes [{a: Float32Array, k: components}], interpolated linearly */
function refine(P, I, A, linear) {
  const N = normals(P, I), nv = P.length / 3, map = new Map(), Pn = [], An = A.map(() => []);
  const mid = (i, j) => {
    const key = i < j ? i * nv + j : j * nv + i; let m = map.get(key); if (m !== undefined) return m;
    m = nv + Pn.length / 3; map.set(key, m);
    const vx = P[3 * j] - P[3 * i], vy = P[3 * j + 1] - P[3 * i + 1], vz = P[3 * j + 2] - P[3 * i + 2];
    const d0 = vx * N[3 * i] + vy * N[3 * i + 1] + vz * N[3 * i + 2], d1 = vx * N[3 * j] + vy * N[3 * j + 1] + vz * N[3 * j + 2];
    for (let c = 0; c < 3; c++) Pn.push(0.5 * (P[3 * i + c] + P[3 * j + c]) + (linear ? 0 : (-d0 * N[3 * i + c] + d1 * N[3 * j + c]) / 8));   /* cubic Hermite midpoint (straight for shapes that are smooth already) */
    A.forEach((x, q) => { for (let c = 0; c < x.k; c++) An[q].push(0.5 * (x.a[x.k * i + c] + x.a[x.k * j + c])); });
    return m;
  };
  const In = new Uint32Array(I.length * 4); let o = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    In.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o); o += 12;
  }
  const P2 = new Float32Array(P.length + Pn.length); P2.set(P); P2.set(Pn, P.length);
  const A2 = A.map((x, q) => { const y = new Float32Array(x.a.length + An[q].length); y.set(x.a); y.set(An[q], x.a.length); return {a: y, k: x.k}; });
  return {P: P2, I: In, A: A2};
}
/* fibre field of a muscle: directions smoothed over the surface; a stripe phase across the fibres (e1 = fibre x normal)
   and a coordinate along them (least squares), so the fibres are long, continuous and follow each muscle without seams */
function fibreField(P, I, F) {
  const nv = P.length / 3, N = normals(P, I), seen = new Uint8Array(nv), E = new Map(), adj = Array.from({length: nv}, () => []);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = a < b ? a * nv + b : b * nv + a; if (!E.has(k)) { E.set(k, [Math.min(a, b), Math.max(a, b)]); adj[a].push(b); adj[b].push(a); } }
  const f = Float32Array.from(F);                       /* fibre directions have no sign: make neighbours agree */
  for (let s0 = 0; s0 < nv; s0++) { if (seen[s0]) continue; seen[s0] = 1; const q = [s0];
    while (q.length) { const i = q.pop(); for (const j of adj[i]) if (!seen[j]) { seen[j] = 1; if (f[3 * i] * f[3 * j] + f[3 * i + 1] * f[3 * j + 1] + f[3 * i + 2] * f[3 * j + 2] < 0) { f[3 * j] *= -1; f[3 * j + 1] *= -1; f[3 * j + 2] *= -1; } q.push(j); } } }
  for (let it = 0; it < 60; it++) {                  /* the measured directions are noisy: smooth them over the surface (about 8 mm), kept tangent */
    const acc = new Float32Array(3 * nv);
    for (let i = 0; i < nv; i++) for (const j of adj[i]) { const sg = f[3 * i] * f[3 * j] + f[3 * i + 1] * f[3 * j + 1] + f[3 * i + 2] * f[3 * j + 2] < 0 ? -1 : 1; for (let c = 0; c < 3; c++) acc[3 * i + c] += sg * f[3 * j + c]; }
    for (let i = 0; i < nv; i++) {
      let x = f[3 * i] + acc[3 * i], y = f[3 * i + 1] + acc[3 * i + 1], z = f[3 * i + 2] + acc[3 * i + 2]; const dn = x * N[3 * i] + y * N[3 * i + 1] + z * N[3 * i + 2];
      x -= dn * N[3 * i]; y -= dn * N[3 * i + 1]; z -= dn * N[3 * i + 2]; const l = Math.hypot(x, y, z); if (l > 1e-6) { f[3 * i] = x / l; f[3 * i + 1] = y / l; f[3 * i + 2] = z / l; }
    }
  }
  /* illustrations show straight, parallel fibres: pull the smoothed directions towards the muscle's dominant fibre axis */
  const T = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < nv; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) T[3 * r + c] += F[3 * i + r] * F[3 * i + c];
  let ax = [1, 1, 1]; for (let it = 0; it < 30; it++) { const y = [0, 1, 2].map((r) => T[3 * r] * ax[0] + T[3 * r + 1] * ax[1] + T[3 * r + 2] * ax[2]); const l = Math.hypot(...y) || 1; ax = y.map((v) => v / l); }
  for (let i = 0; i < nv; i++) {
    const sg = f[3 * i] * ax[0] + f[3 * i + 1] * ax[1] + f[3 * i + 2] * ax[2] < 0 ? -0.25 : 0.25;
    let x = ax[0] + sg * f[3 * i], y = ax[1] + sg * f[3 * i + 1], z = ax[2] + sg * f[3 * i + 2]; const dn = x * N[3 * i] + y * N[3 * i + 1] + z * N[3 * i + 2];
    x -= dn * N[3 * i]; y -= dn * N[3 * i + 1]; z -= dn * N[3 * i + 2]; const l = Math.hypot(x, y, z); if (l > 1e-3) { f[3 * i] = x / l; f[3 * i + 1] = y / l; f[3 * i + 2] = z / l; }
  }
  const e1 = new Float32Array(3 * nv), w1 = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const fx = f[3 * i], fy = f[3 * i + 1], fz = f[3 * i + 2], nx = N[3 * i], ny = N[3 * i + 1], nz = N[3 * i + 2];
    const x = fy * nz - fz * ny, y = fz * nx - fx * nz, z = fx * ny - fy * nx, l = Math.hypot(x, y, z); w1[i] = Math.min(1, l * 1.5);
    if (l > 1e-4) { e1[3 * i] = x / l; e1[3 * i + 1] = y / l; e1[3 * i + 2] = z / l; }
  }
  const ed = [...E.values()], ne = ed.length, ea = new Int32Array(ne), eb = new Int32Array(ne), w = new Float32Array(ne);
  ed.forEach(([i, j], k) => { ea[k] = i; eb[k] = j; w[k] = 0.05 + w1[i] * w1[j]; });
  const solve = (D) => {                               /* least squares: x_j - x_i = (p_j - p_i) . mean direction D */
    const g = new Float32Array(ne);
    for (let k = 0; k < ne; k++) { const i = ea[k], j = eb[k]; let d = 0; for (let c = 0; c < 3; c++) d += (P[3 * j + c] - P[3 * i + c]) * 0.5 * (D[3 * i + c] + D[3 * j + c]); g[k] = d; }
    const Ax = (x, y) => { for (let i = 0; i < nv; i++) y[i] = 1e-4 * x[i]; for (let k = 0; k < ne; k++) { const d = w[k] * (x[ea[k]] - x[eb[k]]); y[ea[k]] += d; y[eb[k]] -= d; } };
    const bv = new Float32Array(nv); for (let k = 0; k < ne; k++) { bv[ea[k]] -= w[k] * g[k]; bv[eb[k]] += w[k] * g[k]; }
    const x = new Float32Array(nv), r = Float32Array.from(bv), pv = Float32Array.from(bv), Ap = new Float32Array(nv);
    let rr = 0; for (let i = 0; i < nv; i++) rr += r[i] * r[i];
    for (let it = 0; it < 150 && rr > 1e-10; it++) {
      Ax(pv, Ap); let pAp = 0; for (let i = 0; i < nv; i++) pAp += pv[i] * Ap[i]; const al = rr / pAp; let r2 = 0;
      for (let i = 0; i < nv; i++) { x[i] += al * pv[i]; r[i] -= al * Ap[i]; r2 += r[i] * r[i]; }
      const be = r2 / rr; rr = r2; for (let i = 0; i < nv; i++) pv[i] = r[i] + be * pv[i];
    }
    return x;
  };
  /* stripes across the fibres (Knoppel-style stripe field): a unit complex number per vertex whose phase turns by
     2 pi / W0 per millimetre along e1; started by walking over the mesh, then relaxed so loops close at a few defects */
  const W0 = 4.8, om = new Float32Array(ne);
  for (let k = 0; k < ne; k++) { const i = ea[k], j = eb[k]; let d = 0; for (let c = 0; c < 3; c++) d += (P[3 * j + c] - P[3 * i + c]) * 0.5 * (e1[3 * i + c] + e1[3 * j + c]); om[k] = 2 * Math.PI * d / W0; }
  const re = new Float32Array(nv), im = new Float32Array(nv), done = new Uint8Array(nv), nbE = Array.from({length: nv}, () => []);
  for (let k = 0; k < ne; k++) { nbE[ea[k]].push(k); nbE[eb[k]].push(k); }
  for (let s0 = 0; s0 < nv; s0++) { if (done[s0]) continue; done[s0] = 1; re[s0] = 1; const q = [s0];
    for (let h = 0; h < q.length; h++) { const i = q[h]; for (const k of nbE[i]) { const j = ea[k] === i ? eb[k] : ea[k]; if (done[j]) continue; const a = ea[k] === i ? om[k] : -om[k]; re[j] = re[i] * Math.cos(a) - im[i] * Math.sin(a); im[j] = re[i] * Math.sin(a) + im[i] * Math.cos(a); done[j] = 1; q.push(j); } } }
  for (let it = 0; it < 120; it++) {
    const ar = Float32Array.from(re), ai = Float32Array.from(im);
    for (let k = 0; k < ne; k++) { const a = ea[k], b = eb[k], c = Math.cos(om[k]), sn = Math.sin(om[k]), ww = w[k];
      ar[a] += ww * (re[b] * c + im[b] * sn); ai[a] += ww * (im[b] * c - re[b] * sn);       /* psi_a ~ e^{-i om} psi_b */
      ar[b] += ww * (re[a] * c - im[a] * sn); ai[b] += ww * (im[a] * c + re[a] * sn); }      /* psi_b ~ e^{+i om} psi_a */
    for (let i = 0; i < nv; i++) { const l = Math.hypot(ar[i], ai[i]) || 1; re[i] = ar[i] / l; im[i] = ai[i] / l; }
  }
  return {c: re, s: im, v: solve(f), f: f, w: w1};
}
/* muscle: shallow fibre bundles across u (about 1.6 mm), broken along their length; aux = closeness to tendon or
   retinaculum, where the bundles fade into smooth tendon */
function muscle(P, N, F, X, O, Cs, Sn, Vf) {
  for (let i = 0; i < P.length / 3; i++) {
    const th = 3 * Math.atan2(Sn[i], Cs[i]) + 0.6 * vnoise(P[3 * i] * 0.15, P[3 * i + 1] * 0.15, P[3 * i + 2] * 0.15 + Vf[i] * 0.05);
    const ridge = 0.5 + 0.5 * Math.cos(th);
    const keep = 1 - ss(0.5, 0.95, X[i]), d = keep * 0.05 * (Math.sqrt(ridge) - 0.75);
    P[3 * i] += d * N[3 * i]; P[3 * i + 1] += d * N[3 * i + 1]; P[3 * i + 2] += d * N[3 * i + 2];
    O[i] *= 1 - keep * 0.2 * (1 - ridge);
  }
}
/* skin: soft transverse wrinkles that come and go (distal axis D); veins (aux) lift the skin a little */
function skin(P, N, X, D) {
  for (let i = 0; i < P.length / 3; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    const s = D[0] * x + D[1] * y + D[2] * z + 4.2 * (fbm(x * 0.06, y * 0.06, z * 0.06) - 0.5);
    const f = fr(s / 5.5), groove = Math.exp(-Math.pow((f - 0.5) / 0.16, 2)), broken = ss(0.5, 0.8, vnoise(x * 0.07 + 11, y * 0.07, z * 0.07));
    const d = 0.3 * ss(0.5, 0.9, X[i]) - 0.16 * groove * broken;
    P[3 * i] += d * N[3 * i]; P[3 * i + 1] += d * N[3 * i + 1]; P[3 * i + 2] += d * N[3 * i + 2];
  }
}
/* closeness to a tendon is smoothed over the surface (about 5 mm) so that only real tendinous ends turn white */
function smoothOn(I, X, it) {
  const n = X.length, nb = new Float32Array(n), cnt = new Float32Array(n);
  for (let k = 0; k < it; k++) {
    nb.fill(0); cnt.fill(0);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; nb[a] += X[b]; cnt[a]++; nb[b] += X[a]; cnt[b]++; }
    for (let i = 0; i < n; i++) if (cnt[i]) X[i] = 0.5 * X[i] + 0.5 * nb[i] / cnt[i];
  }
}
/* Taubin smoothing (shrink-free): removes millimetre lumps left by the segmentation from the outer skin surface */
function taubin(P, I, it) {
  const n = P.length / 3, nb = new Float32Array(P.length), cnt = new Float32Array(n);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) cnt[I[t + e]] += 2;
  for (let k = 0; k < 2 * it; k++) {
    const lam = k % 2 ? -0.53 : 0.5; nb.fill(0);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; for (let c = 0; c < 3; c++) { nb[3 * a + c] += P[3 * b + c]; nb[3 * b + c] += P[3 * a + c]; } }
    for (let i = 0; i < n; i++) if (cnt[i]) for (let c = 0; c < 3; c++) P[3 * i + c] += lam * (nb[3 * i + c] / cnt[i] - P[3 * i + c]);
  }
}
/* muscle with its fibre phase from the shape builder (PH: cos and sin of the angle around its path, bundles around it, position along it):
   bundles rise across the fibres, deeper grooves every fourth bundle (perimysium); they fade into the tendinous part */
function muscle12(P, N, X, O, C2, S2, C4, S4, Vf, I) {
  const n = P.length / 3, kap = new Float32Array(n);   /* curvature at each vertex: the relief stays small where the surface is tight */
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = I[t + e], b = I[t + (e + 1) % 3], dl = Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]) || 1e-6;
    const k = Math.hypot(N[3 * a] - N[3 * b], N[3 * a + 1] - N[3 * b + 1], N[3 * a + 2] - N[3 * b + 2]) / dl; if (k > kap[a]) kap[a] = k; if (k > kap[b]) kap[b] = k;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(S2[i], C2[i]), b = C4 ? Math.atan2(S4[i], C4[i]) : a;   /* without a quarter phase: a groove every second bundle */
    const wq = 0.5 * (vnoise(Vf[i] * 0.12, P[3 * i] * 0.08, P[3 * i + 1] * 0.08) - 0.5);
    const bundle = 0.5 + 0.5 * Math.cos(2 * a + wq), septum = Math.pow(0.5 + 0.5 * Math.cos(b + 0.5 * wq), 6);   /* smooth profiles: no creases */
    const swell = 0.75 + 0.5 * vnoise(Vf[i] * 0.15, a, 1.7);
    const lim = 0.1 / Math.max(kap[i], 0.05), keep = (1 - ss(0.4, 0.9, X[i])) * Math.min(1, lim / 0.3), d = keep * (0.3 * swell * (bundle - 0.5) - 0.22 * septum);   /* mm: bundles and grooves you can see */
    P[3 * i] += d * N[3 * i]; P[3 * i + 1] += d * N[3 * i + 1]; P[3 * i + 2] += d * N[3 * i + 2];
    O[i] *= 1 - keep * (0.18 * (1 - bundle) + 0.25 * septum);
  }
}
function build(kind, P, I, F, X, O, D, levels, PH, O2, UV) {
  P = Float32Array.from(P); X = Float32Array.from(X); let U = null, V = null, A4 = null;
  if (O2) {                                             /* round 15 shapes are already smooth and carry flat cut faces: refine only, fibres are drawn by the shader */
    let q = {P: P, I: I, A: [{a: F, k: 3}, {a: X, k: 1}, {a: O, k: 1}, {a: O2, k: 1}].concat(UV ? [{a: UV, k: 2}] : [])};      /* UV: place of the fibre that passes here, in the middle of the muscle */
    for (let l = 0; l < levels; l++) q = refine(q.P, q.I, q.A, true);
    const f = q.A[0].a; for (let i = 0; i < f.length; i += 3) { const n = Math.hypot(f[i], f[i + 1], f[i + 2]) || 1; f[i] /= n; f[i + 1] /= n; f[i + 2] /= n; }
    return {P: q.P, I: q.I, F: f, X: q.A[1].a, O: q.A[2].a, O2: q.A[3].a, C: null, UV: UV ? q.A[4].a : null};
  }
  if (kind === 'skin') { taubin(P, I, 25); smoothOn(I, X, 6); }
  else if (PH) {                                        /* phase from the shape builder: k/2 turns per round = one stripe period per 2 bundles */
    const n = X.length, c2 = new Float32Array(n), s2 = new Float32Array(n), c4 = new Float32Array(n), s4 = new Float32Array(n), w = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) { const t = Math.atan2(PH.s[i], PH.c[i]), k = PH.k[i] || 4; c2[i] = Math.cos(k / 2 * t); s2[i] = Math.sin(k / 2 * t); c4[i] = Math.cos(k / 4 * t); s4[i] = Math.sin(k / 4 * t); }
    U = [c2, s2, w]; V = Float32Array.from(PH.v); A4 = [c4, s4];
  } else { taubin(P, I, 25); smoothOn(I, X, 40); const ff = fibreField(P, I, F); U = [ff.c, ff.s, ff.w]; V = ff.v; F = ff.f; }   /* smooth shapes first */
  let r = {P: P, I: I, A: [{a: F, k: 3}, {a: X, k: 1}, {a: O, k: 1}].concat(U ? [{a: U[0], k: 1}, {a: U[1], k: 1}, {a: V, k: 1}, {a: U[2], k: 1}] : []).concat(A4 ? [{a: A4[0], k: 1}, {a: A4[1], k: 1}] : [])};
  for (let l = 0; l < levels; l++) r = refine(r.P, r.I, r.A, !!PH);
  const N = normals(r.P, r.I), F2 = r.A[0].a, X2 = r.A[1].a, Cs = U ? r.A[3].a : null, Sn = U ? r.A[4].a : null, V2 = U ? r.A[5].a : null, W2 = U ? r.A[6].a : null;
  if (kind === 'muscle' && A4) muscle12(r.P, N, X2, r.A[2].a, Cs, Sn, r.A[7].a, r.A[8].a, V2, r.I);
  else if (kind === 'muscle') muscle12(r.P, N, X2, r.A[2].a, Cs, Sn, null, null, V2, r.I); else skin(r.P, N, X2, D);
  return {P: r.P, I: r.I, F: F2, X: X2, O: r.A[2].a, C: Cs, S: Sn, V: V2, W: W2};
}
const Relief = {smooth: (P, I, it) => { P = Float32Array.from(P); taubin(P, I, it); return P; }, build: build, refine: refine, normals: normals, vnoise: vnoise};
if (typeof module !== 'undefined' && module.exports) module.exports = Relief; else root.Relief = Relief;
})(this);
