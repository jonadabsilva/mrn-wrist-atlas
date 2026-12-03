/* Surface relief built into the 3D meshes (round 11). The surfaces from the segmentation are refined once or twice
   (each triangle split in four, new points placed on the smooth curve between the old ones) and then moved along
   their normal: muscles get fascicles (bundles about 2 mm wide along the fibre direction, deeper grooves between groups
   of bundles) that fade into the tendons; the skin gets raised superficial veins and broken transverse wrinkles.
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
function refine(P, I, A) {
  const N = normals(P, I), nv = P.length / 3, map = new Map(), Pn = [], An = A.map(() => []);
  const mid = (i, j) => {
    const key = i < j ? i * nv + j : j * nv + i; let m = map.get(key); if (m !== undefined) return m;
    m = nv + Pn.length / 3; map.set(key, m);
    const vx = P[3 * j] - P[3 * i], vy = P[3 * j + 1] - P[3 * i + 1], vz = P[3 * j + 2] - P[3 * i + 2];
    const d0 = vx * N[3 * i] + vy * N[3 * i + 1] + vz * N[3 * i + 2], d1 = vx * N[3 * j] + vy * N[3 * j + 1] + vz * N[3 * j + 2];
    for (let c = 0; c < 3; c++) Pn.push(0.5 * (P[3 * i + c] + P[3 * j + c]) + (-d0 * N[3 * i + c] + d1 * N[3 * j + c]) / 8);   /* cubic Hermite midpoint */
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
/* muscle: fascicles run along the muscle's mean fibre direction a; across them the coordinate is the angle around a
   (seam on the deep side), so the bundles wrap the belly and converge where it narrows into its tendon.
   aux = closeness to tendon or retinaculum. Returns u (mm across the fibres) for the fine fibres in the shader. */
function muscle(P, N, F, X, O, D, V) {
  const W = 2.4, W2 = 7.2, A1 = 0.3, A2 = 0.26, nv = P.length / 3;
  let ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < nv; i++) { const s = F[3 * i] * F[0] + F[3 * i + 1] * F[1] + F[3 * i + 2] * F[2] < 0 ? -1 : 1; ax += s * F[3 * i]; ay += s * F[3 * i + 1]; az += s * F[3 * i + 2]; cx += P[3 * i]; cy += P[3 * i + 1]; cz += P[3 * i + 2]; }
  let al = Math.hypot(ax, ay, az); if (al < 1e-6) { ax = D[0]; ay = D[1]; az = D[2]; al = 1; } ax /= al; ay /= al; az /= al; cx /= nv; cy /= nv; cz /= nv;
  const dot = (x, y, z) => x * ax + y * ay + z * az;
  let r1x = V[0] - ax * dot(V[0], V[1], V[2]), r1y = V[1] - ay * dot(V[0], V[1], V[2]), r1z = V[2] - az * dot(V[0], V[1], V[2]);
  if (Math.hypot(r1x, r1y, r1z) < 0.2) { r1x = D[1] * az - D[2] * ay; r1y = D[2] * ax - D[0] * az; r1z = D[0] * ay - D[1] * ax; }
  const rl = Math.hypot(r1x, r1y, r1z); r1x /= rl; r1y /= rl; r1z /= rl;
  const r2x = ay * r1z - az * r1y, r2y = az * r1x - ax * r1z, r2z = ax * r1y - ay * r1x;
  const th = new Float32Array(nv), al2 = new Float32Array(nv); let R = 0;
  for (let i = 0; i < nv; i++) {
    const qx = P[3 * i] - cx, qy = P[3 * i + 1] - cy, qz = P[3 * i + 2] - cz, t = dot(qx, qy, qz);
    const ux = qx - t * ax, uy = qy - t * ay, uz = qz - t * az; th[i] = Math.atan2(ux * r2x + uy * r2y + uz * r2z, ux * r1x + uy * r1y + uz * r1z); al2[i] = t; R += Math.hypot(ux, uy, uz);
  }
  R /= nv; const n = Math.max(4, Math.round(2 * Math.PI * R / W)), U = new Float32Array(nv), K = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], b = th[i] / (2 * Math.PI) * n;           /* in bundles */
    const bw = b + 0.45 * (fbm(x * 0.09, y * 0.09, z * 0.09) - 0.5) + 0.12 * Math.sin(al2[i] * 0.11);     /* bundles meander and twist a little */
    U[i] = bw * W;
    const f = fr(bw), r = Math.sqrt(Math.max(0, 1 - (2 * f - 1) * (2 * f - 1))), h1 = Math.pow(r, 0.5);    /* rounded bundle, narrow groove */
    const g = fr(bw * W / W2 + 0.3 * vnoise(x * 0.05, y * 0.05, z * 0.05)), h2 = ss(0, 0.06, Math.min(g, 1 - g)); /* septum between groups of bundles */
    const swell = 0.7 + 0.6 * vnoise(al2[i] * 0.16, bw, 1.3);
    const cap = ss(0.45, 0.8, Math.abs(N[3 * i] * ax + N[3 * i + 1] * ay + N[3 * i + 2] * az));            /* end faces (where the field of view cuts the muscle) stay plain */
    const keep = (1 - ss(0.5, 0.95, X[i])) * (1 - cap); K[i] = 1 - cap;
    const d = keep * (A1 * swell * (h1 - 0.7) + A2 * (h2 - 1));
    P[3 * i] += d * N[3 * i]; P[3 * i + 1] += d * N[3 * i + 1]; P[3 * i + 2] += d * N[3 * i + 2];
    O[i] *= 1 - keep * (0.45 * (1 - h1) + 0.4 * (1 - h2));                                                 /* the grooves are darker */
  }
  return {U: U, K: K};
}
/* skin: aux = closeness to a superficial vein; wrinkles run across the limb (distal axis D) and break up.
   Returns u, the distance around the limb (mm, seam on the side opposite V), for the fine skin lines in the shader. */
function skin(P, N, X, D, V) {
  const nv = P.length / 3; let cx = 0, cy = 0, cz = 0; for (let i = 0; i < nv; i++) { cx += P[3 * i]; cy += P[3 * i + 1]; cz += P[3 * i + 2]; } cx /= nv; cy /= nv; cz /= nv;
  const vd = V[0] * D[0] + V[1] * D[1] + V[2] * D[2]; let r1 = [V[0] - vd * D[0], V[1] - vd * D[1], V[2] - vd * D[2]]; const l = Math.hypot(...r1); r1 = r1.map((x) => x / l);
  const r2 = [D[1] * r1[2] - D[2] * r1[1], D[2] * r1[0] - D[0] * r1[2], D[0] * r1[1] - D[1] * r1[0]], th = new Float32Array(nv); let R = 0;
  for (let i = 0; i < nv; i++) {
    const qx = P[3 * i] - cx, qy = P[3 * i + 1] - cy, qz = P[3 * i + 2] - cz, t = qx * D[0] + qy * D[1] + qz * D[2], ux = qx - t * D[0], uy = qy - t * D[1], uz = qz - t * D[2];
    th[i] = Math.atan2(ux * r2[0] + uy * r2[1] + uz * r2[2], ux * r1[0] + uy * r1[1] + uz * r1[2]); R += Math.hypot(ux, uy, uz);
  }
  R /= nv; const PL = 0.9, n = Math.round(2 * Math.PI * R / PL), U = new Float32Array(nv), K = new Float32Array(nv).fill(1);
  for (let i = 0; i < nv; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    U[i] = th[i] / (2 * Math.PI) * n * PL;
    const s = D[0] * x + D[1] * y + D[2] * z + 4.2 * (fbm(x * 0.06, y * 0.06, z * 0.06) - 0.5);
    const f = fr(s / 4.5), groove = Math.exp(-Math.pow((f - 0.5) / 0.11, 2)), broken = ss(0.45, 0.75, vnoise(x * 0.08 + 11, y * 0.08, z * 0.08));
    const vein = 0.45 * ss(0.5, 0.9, X[i]);
    const d = vein - 0.24 * groove * broken;
    P[3 * i] += d * N[3 * i]; P[3 * i + 1] += d * N[3 * i + 1]; P[3 * i + 2] += d * N[3 * i + 2];
  }
  return {U: U, K: K};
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
function build(kind, P, I, F, X, O, D, levels, V) {
  if (kind === 'skin') { P = Float32Array.from(P); taubin(P, I, 25); X = Float32Array.from(X); smoothOn(I, X, 6); }
  if (kind === 'muscle') { X = Float32Array.from(X); smoothOn(I, X, 40); }
  let r = {P: P, I: I, A: [{a: F, k: 3}, {a: X, k: 1}, {a: O, k: 1}]};
  for (let l = 0; l < levels; l++) r = refine(r.P, r.I, r.A);
  const N = normals(r.P, r.I), F2 = r.A[0].a, X2 = r.A[1].a;
  const u = kind === 'muscle' ? muscle(r.P, N, F2, X2, r.A[2].a, D, V || [0, 1, 0]) : skin(r.P, N, X2, D, V || [1, 0, 0]);
  return {P: r.P, I: r.I, F: F2, X: X2, O: r.A[2].a, U: u.U, K: u.K, N: normals(r.P, r.I)};
}
const Relief = {build: build, refine: refine, normals: normals, vnoise: vnoise};
if (typeof module !== 'undefined' && module.exports) module.exports = Relief; else root.Relief = Relief;
})(this);
