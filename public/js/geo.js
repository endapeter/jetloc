const R = Math.PI / 180, D = 180 / Math.PI, KM = 6371.0088;
export const distance = ([a, b], [c, d]) => 2 * KM * Math.asin(Math.min(1, Math.sqrt(Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2)));
export const bearing = ([a, b], [c, d]) => (Math.atan2(Math.sin((d - b) * R) * Math.cos(c * R), Math.cos(a * R) * Math.sin(c * R) - Math.sin(a * R) * Math.cos(c * R) * Math.cos((d - b) * R)) * D + 360) % 360;
export function along(p, q, f) {
  const w = distance(p, q) / KM; if (w < 1e-9) return p;
  const A = Math.sin((1 - f) * w) / Math.sin(w), B = Math.sin(f * w) / Math.sin(w), [a, b, c, d] = [...p, ...q].map(x => x * R);
  const x = A * Math.cos(a) * Math.cos(b) + B * Math.cos(c) * Math.cos(d), y = A * Math.cos(a) * Math.sin(b) + B * Math.cos(c) * Math.sin(d), z = A * Math.sin(a) + B * Math.sin(c);
  return [Math.atan2(z, Math.hypot(x, y)) * D, Math.atan2(y, x) * D];
}
/** The point a given distance away on a given bearing. */
export function offset([a, b], brg, km) {
  const w = km / KM, t = brg * R, l = Math.asin(Math.sin(a * R) * Math.cos(w) + Math.cos(a * R) * Math.sin(w) * Math.cos(t));
  return [l * D, ((b + Math.atan2(Math.sin(t) * Math.sin(w) * Math.cos(a * R), Math.cos(w) - Math.sin(a * R) * Math.sin(l)) * D) % 360 + 540) % 360 - 180];
}
/** Where a point lies relative to the great circle from p to q: km along it, and km off it (right is positive). */
export function abeam(p, q, x) {
  const d = distance(p, x) / KM, t = (bearing(p, x) - bearing(p, q)) * R, off = Math.asin(Math.sin(d) * Math.sin(t));
  return { along: Math.atan2(Math.sin(d) * Math.cos(t), Math.cos(d)) * KM, off: off * KM };
}
/** Sub-solar point, good to about a quarter of a degree. */
export function subsolar(t) {
  const n = t / 864e5 + 2440587.5 - 2451545, L = (280.46 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * R;
  const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = 23.439 * R;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)) * D, ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) * D;
  const gmst = (280.46062 + 360.98564737 * n) % 360; return [dec, ((ra - gmst) % 360 + 540) % 360 - 180];
}
export function sun(p, t) { const s = subsolar(t); return { alt: 90 - distance(p, s) / KM * D, az: bearing(p, s) }; }
/** Azimuthal equidistant projection: straight-looking routes, no date-line trouble. */
export function projector(c) { return p => { const d = distance(c, p) / KM, b = bearing(c, p) * R; return [d * Math.sin(b), -d * Math.cos(b)]; }; }
export const sideOf = (track, az) => { const r = ((az - track) % 360 + 540) % 360 - 180; return Math.abs(r) < 15 ? 'ahead' : Math.abs(r) > 165 ? 'behind' : r > 0 ? 'right' : 'left'; };
export function inside([lat, lon], ring) { // ring of [lat, lon], unwrapped around the test point
  let c = false; const u = ring.map(([a, b]) => [a, ((b - lon) % 360 + 540) % 360 - 180]);
  for (let i = 0, j = u.length - 1; i < u.length; j = i++) if ((u[i][0] > lat) !== (u[j][0] > lat) && 0 < (u[j][1] - u[i][1]) * (lat - u[i][0]) / (u[j][0] - u[i][0]) + u[i][1]) c = !c;
  return c;
}
