// The drawing hand: seeded wobble for ink, layered translucent polygons for watercolour.
export function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h += 0x6D2B79F5; let t = Math.imul(h ^ h >>> 15, 1 | h); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r());
const f1 = n => n.toFixed(1);

/** A hand-ruled line: slightly bowed, never quite straight. */
export function line(x1, y1, x2, y2, r, w = 1) {
  const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.round(L / 45)), nx = -(y2 - y1) / (L || 1), ny = (x2 - x1) / (L || 1);
  let d = `M${f1(x1)} ${f1(y1)}`, px = x1, py = y1;
  for (let i = 1; i <= n; i++) { const t = i / n, o = i === n ? 0 : (r() - .5) * 2.2 * w, x = x1 + (x2 - x1) * t + nx * o, y = y1 + (y2 - y1) * t + ny * o, k = (r() - .5) * 2.4 * w;
    d += `Q${f1((px + x) / 2 + nx * k)} ${f1((py + y) / 2 + ny * k)} ${f1(x)} ${f1(y)}`; px = x; py = y; }
  return d;
}
export const box = (x, y, w, h, r, k = 1) => line(x - 1, y, x + w + 1, y, r, k) + line(x + w, y - 1, x + w, y + h + 1, r, k) + line(x + w + 1, y + h, x - 1, y + h, r, k) + line(x, y + h + 1, x, y - 1, r, k);
export function hatch(x, y, w, h, r, gap = 6) { let d = ''; for (let i = -h; i < w; i += gap) { const a = Math.max(0, i), b = Math.min(w, i + h); if (b - a > 2) d += line(x + a, y + h - (a - i), x + b, y + h - (b - i), r, .5); } return d; }

function deform(p, r, k) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) * k * a[2]; o.push(a, [(a[0] + b[0]) / 2 + gauss(r) * L, (a[1] + b[1]) / 2 + gauss(r) * L, (a[2] + b[2]) / 2 * (.7 + r() * .5)]); } return o; }
/** One wash of watercolour. Edges pool and feather because every layer dries differently. */
export function wash(ctx, cx, cy, rx, ry, color, r, { layers = 22, alpha = .045 } = {}) {
  let base = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 6.2832, k = .85 + r() * .3; return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, .5 + r() * .8]; });
  base = deform(deform(base, r, .22), r, .22); ctx.fillStyle = color; ctx.globalAlpha = alpha;
  for (let i = 0; i < layers; i++) { const p = deform(deform(base, r, .2), r, .18); ctx.beginPath(); p.forEach((q, j) => j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); }
  ctx.globalAlpha = 1;
}
export function fit(canvas) { const b = canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2); canvas.width = b.width * k; canvas.height = b.height * k; const c = canvas.getContext('2d'); c.scale(k, k); return [c, b.width, b.height]; }

/** The sky over the departure airport at departure time, with the weather that is there. */
export function paintSky(canvas, { alt = 30, morning = false, clouds = 0, storm = false, rain = false, snow = false, seed = 'sky', night = false }) {
  const [c, W, H] = fit(canvas), r = rng(seed); if (!W) return;
  const P = alt < -8 ? ['#27356b', '#3a4a86', '#5a5f9c'] : alt < 0 ? ['#4a5a96', '#b0688a', '#e2925f'] : alt < 9 ? (morning ? ['#7fa9c9', '#eeb48c', '#f0cf8a'] : ['#6d8fbf', '#e39a6b', '#d9695a']) : clouds > .7 ? ['#8397aa', '#9fb0bd', '#b9c4c9'] : ['#4e93bf', '#78b2cf', '#a9cfd9'];
  if (night) c.globalCompositeOperation = 'screen';
  const a = night ? .03 : .042;
  P.forEach((col, i) => { const y = H * (.16 + i * .22); for (let k = 0; k < 3; k++) wash(c, W * (.14 + k * .36 + (r() - .5) * .12), y + (r() - .5) * 18, W * .27, H * .16, col, r, { alpha: a }); });
  if (clouds > .15) for (let k = 0; k < 2 + clouds * 5; k++) wash(c, W * r(), H * (.14 + r() * .3), W * (.09 + r() * .1), H * .07, storm ? '#434a63' : clouds > .7 ? '#6f7f90' : night ? '#8b93bb' : '#fbf7ec', r, { layers: 14, alpha: .06 });
  c.globalCompositeOperation = 'source-over';
  const ink = night ? '#ece4cf' : '#1d2742'; c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 1; c.lineCap = 'round';
  if (alt < -8 && clouds < .7) for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H * .5, s = 1 + r() * 2.2; c.globalAlpha = .75; c.strokeStyle = night ? ink : '#fdf8e8'; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke(); }
  if (rain || snow) { c.globalAlpha = .45; c.strokeStyle = ink; for (let i = 0; i < 46; i++) { const x = r() * W, y = H * (.2 + r() * .55); c.beginPath(); if (snow) c.arc(x, y, 1.3, 0, 7); else { c.moveTo(x, y); c.lineTo(x - 3, y + 9 + r() * 5); } c.stroke(); } }
  c.globalAlpha = 1;
}
export const PLANE = '<g class="plane-ink"><path class="tail-wash" d="M10 19 3 4l9 0 15 14z"/><path class="body-wash" d="M8 24C4 22 6 19 12 18.5L88 17c12 0 22 3.5 25 7-3 4-13 5.5-25 5.5H30C20 29 12 27 8 24z"/><path d="M8 24C4.5 22 6 19.2 12 18.5L88 17c12 0 21.5 3.2 25 7-3.5 3.7-13 5.3-25 5.400L30 29.600C20 29 12.5 27 8 24zM10.5 18.6 3 4.200l9-.4L27.5 18M12 22 3.5 27.200l6 0L23 23.6"/><path class="body-wash" d="M50 26 33 40.500l8 0L71 26.800z"/><path d="M50.5 26 33 40.500l8.2-.2L71 26.600M53 32.200c5-.7 8-.6 11.5-.2 2.6 1 2.5 4.3 0 5-3.5.5-7.5.6-11.5 0-1.8-1.5-1.8-3.5 0-4.800zM103 20.300l5.5 2.5-6 .4"/><path class="windows" d="M30 21.8 98 21"/></g>';
