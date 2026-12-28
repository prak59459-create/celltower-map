// Estimates where a cell's antenna stands from places where a phone was connected to it.
// Every candidate spot and antenna direction is scored with a distance-loss model, and the answer is
// the average of the candidates plus the radius that holds 80% of their weight.
const A0 = -72, SA = 12, N0 = 3.4, SN = 0.5, SIG = 7, LINK = 0.06, OWN = 3, AZ = 16, BEAM = 65, BACK = 22;
const FLOOR = 0.2;

function weigh(p, w, cx, cy, half, step) {
  const n = p.length, m = Math.round(half / step), out = [];
  const L = new Float64Array(n), ang = new Float64Array(n), v = new Float64Array(n), r = new Float64Array(n), z = new Float64Array(n);
  for (let iy = -m; iy <= m; iy++) for (let ix = -m; ix <= m; ix++) {
    const x = cx + ix * step, y = cy + iy * step;
    let far = 0;
    for (let i = 0; i < n; i++) {
      const dx = p[i].x - x, dy = p[i].y - y, d = Math.sqrt(dx * dx + dy * dy + 0.0009);
      L[i] = 10 * Math.log10(d / 0.1); ang[i] = Math.atan2(dx, dy) * 180 / Math.PI; far -= w.s[i] * Math.pow(d / 1.2, 1.5);
    }
    solve(w.c, L, v, n);
    let vv = 0, uv = 0;
    for (let i = 0; i < n; i++) { vv += v[i] * v[i]; uv += w.u[i] * v[i]; }
    const a = 1 / (SA * SA) + w.uu, c = 1 / (SN * SN) + vv, det = a * c - uv * uv, base = far - 0.5 * Math.log(det);
    let sum = 0;
    for (let k = 0; k <= AZ; k++) {
      let side = 0;
      for (let i = 0; i < n; i++) {
        let g = 0;
        if (k < AZ) {
          const o = Math.abs((ang[i] - k * 360 / AZ + 540) % 360 - 180);
          g = -Math.min(12 * (o / BEAM) * (o / BEAM), BACK); side -= w.s[i] * Math.min(Math.pow(o / 75, 4), 3);
        }
        z[i] = p[i].v - A0 + N0 * L[i] - g;
      }
      solve(w.c, z, r, n);
      let rr = 0, ur = 0, vr = 0;
      for (let i = 0; i < n; i++) { rr += r[i] * r[i]; ur += w.u[i] * r[i]; vr -= v[i] * r[i]; }
      const q = (c * ur * ur + 2 * uv * ur * vr + a * vr * vr) / det;
      sum += (k < AZ ? 0.9 / AZ : 0.1) * Math.exp(Math.max(-700, base + side - 0.5 * (rr - q) + w.k));
    }
    out.push(x, y, sum);
  }
  return out;
}
function solve(c, b, x, n) {
  for (let i = 0; i < n; i++) { let s = b[i]; const row = c[i]; for (let j = 0; j < i; j++) s -= row[j] * x[j]; x[i] = s / row[i]; }
}
function middle(g) {
  let t = 0, x = 0, y = 0;
  for (let i = 0; i < g.length; i += 3) { t += g[i + 2]; x += g[i] * g[i + 2]; y += g[i + 1] * g[i + 2]; }
  return [x / t, y / t, t];
}
function radius(g, c, share) {
  const a = [];
  for (let i = 0; i < g.length; i += 3) a.push([Math.hypot(g[i] - c[0], g[i + 1] - c[1]), g[i + 2]]);
  a.sort((p, q) => p[0] - q[0]);
  let s = 0;
  for (const e of a) { s += e[1]; if (s >= share * c[2]) return e[0]; }
  return a[a.length - 1][0];
}
// pts: [{lon, lat, r: dBm or null, a: position accuracy in m}] -> {lon, lat, km} or null
export function locate(pts) {
  pts = pts.slice(-60);
  const n = pts.length;
  if (!n) return null;
  const lat0 = pts.reduce((s, p) => s + p.lat, 0) / n, lon0 = pts.reduce((s, p) => s + p.lon, 0) / n, kx = 111.32 * Math.cos(lat0 * Math.PI / 180), ky = 110.95;
  const p = pts.map((q) => ({ x: (q.lon - lon0) * kx, y: (q.lat - lat0) * ky, v: q.r == null ? -95 : q.r, o: q.r == null ? 14 : OWN }));
  const dist = (i, j) => Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y), c = [], s = [];
  for (let i = 0; i < n; i++) {
    c.push(new Float64Array(n)); let near = 0;
    for (let j = 0; j < n; j++) near += Math.exp(-dist(i, j) / 0.15);
    s.push(1 / near);
    for (let j = 0; j <= i; j++) {
      let t = SIG * SIG * Math.exp(-dist(i, j) / LINK) + (i === j ? p[i].o * p[i].o : 0);
      for (let k = 0; k < j; k++) t -= c[i][k] * c[j][k];
      c[i][j] = i === j ? Math.sqrt(t) : t / c[j][j];
    }
  }
  const w = { c: c, s: s, u: new Float64Array(n), uu: 0, k: 0 };
  solve(c, new Float64Array(n).fill(1), w.u, n);
  w.u.forEach((t) => { w.uu += t * t; });
  const spread = Math.max(...p.map((q) => Math.hypot(q.x, q.y))), half = Math.min(3.5 + spread, 12);
  w.k = n * 0.7;
  let g = weigh(p, w, 0, 0, half, half / 32), m = middle(g);
  if (!(m[2] > 0)) return null;
  const r1 = Math.min(half, radius(g, m, 0.98) + half / 32);
  if (r1 < half * 0.7) { const g2 = weigh(p, w, m[0], m[1], r1, r1 / 26), m2 = middle(g2); if (m2[2] > 0) { g = g2; m = m2; } }
  const blur = pts.reduce((t, q) => t + (q.a || 0), 0) / n / 1000;
  return { lon: lon0 + m[0] / kx, lat: lat0 + m[1] / ky, km: Math.max(FLOOR, radius(g, m, 0.8) * WIDE, blur) };
}
const WIDE = 1.15;
