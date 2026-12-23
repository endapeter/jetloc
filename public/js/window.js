// What a seat can see: which side it is on, the sun from there, and the sights that pass. No DOM or network.
import { distance, bearing, along, offset, abeam, sun, inside } from './geo.js';
import { progress } from './flight.js';

const M = 6e4, CRUISE = 11;
const turn = d => (d % 360 + 540) % 360 - 180, relative = (track, az) => turn(az - track);

/* ---------- the seat ---------- */
/** "14a", "seat 14 A" or just "A" becomes { seat: "14A", row: 14, letter: "A" }. null if it is not a seat. */
export function readSeat(text) {
  const m = String(text ?? '').toUpperCase().replace(/\bSEAT\b|[\s.-]/g, '').match(/^0*(\d{1,2})?([A-HJ-L])$|^([A-HJ-L])0*(\d{1,2})$/); if (!m) return null;
  const row = m[1] ?? m[4] ?? '', letter = m[2] ?? m[3]; return { seat: row + letter, row: +row || null, letter };
}
/** One aisle or two, from a type name or code. null if unknown. */
export function aisles(model) {
  if (!model) return null; const s = String(model).toUpperCase();
  return /\bA ?3[03458]0|\bA3[03458]\d\b|\bB?7[4678]7|\bB7[4678]\w\b|MD-?11|DC-?10|IL-?96|TRISTAR|L-?1011/.test(s) ? 2 : /A ?(31[89]|32\d)|A ?2[12]N?|A2[12]0|BCS|B?7[1235]7|B7[1235]\w|B3[789]M|EMB|ERJ|E-?\d{3}|E\d[\dA-Z]|CRJ|CL-?6|ATR|AT[47]\d|DH8|DASH|DHC|Q400|F(OKKER)? ?(70|100)|MD-?[89]\d|C919/.test(s) ? 1 : null;
}
/** Which side of the aircraft the seat is on, facing forward. side is null when the letter alone cannot say. */
export function seatSide(f) {
  // A side picked for one seat does not carry over to another.
  const s = readSeat(f.seat), chosen = /^(left|right)$/.test(f.side) && (f.sideFor ?? null) === (s?.seat ?? null) ? f.side : null; if (!s) return { seat: null, side: chosen, chosen: !!chosen };
  const n = aisles(f.plane?.info?.type ?? f.aircraft?.model), l = s.letter;
  // Letters run left to right. A to C are on the left and H to L on the right everywhere; D to G depend on the cabin.
  const guess = /[ABC]/.test(l) ? 'left' : /[HJKL]/.test(l) ? 'right' : n === 1 ? 'right' : null;
  return { seat: s.seat, side: chosen ?? guess, chosen: !!chosen, middle: !chosen && !guess && n === 2 };
}

/* ---------- the sun ---------- */
function course(f, dep, arr) {
  const { off, on } = progress(f, 0), km = distance(dep.pos, arr.pos), at = fr => { const p = along(dep.pos, arr.pos, fr); return { fr, t: off + (on - off) * fr, pos: p, track: fr < .999 ? bearing(p, arr.pos) : (bearing(p, dep.pos) + 180) % 360 }; };
  return { off, on, km, at, top: Math.min(CRUISE, km / 2 * CRUISE / 200) };
}
/** Height above the ground in km: a plain climb and descent of 200 km each. */
const height = (c, d) => Math.max(0, Math.min(c.top, Math.min(d, c.km - d) * CRUISE / 200));
/** Where a bearing falls from the cabin. Within 15° of the nose or tail no side window can see it. */
const where = r => Math.abs(r) < 15 ? 'ahead' : Math.abs(r) > 165 ? 'behind' : r > 0 ? 'right' : 'left';

/** Sunrises and sunsets, and when low or high sun comes through each side's windows. Times are instants. */
export function sunBySide(f, dep, arr) {
  const c = course(f, dep, arr), n = Math.max(60, Math.min(400, Math.round((c.on - c.off) / (3 * M)))), spans = [], events = []; let prev = null, day = 0;
  for (let i = 0; i <= n; i++) {
    const p = c.at(i / n), s = sun(p.pos, p.t), up = s.alt > -3.4, r = relative(p.track, s.az); day += up; // the horizon dips at cruise altitude
    if (prev !== null && prev !== up) events.push({ kind: up ? 'sunrise' : 'sunset', t: p.t, side: where(r), slant: Math.abs(r) < 50 ? 'forward' : Math.abs(r) > 130 ? 'back' : null }); prev = up;
    // High sun shines on the roof, and sun near the nose or tail misses the windows.
    const side = up && s.alt < 50 && Math.abs(r) > 20 && Math.abs(r) < 160 ? r > 0 ? 'right' : 'left' : null, last = spans.at(-1);
    if (last && last.side === side) last.to = p.t; else spans.push({ side, from: last?.to ?? p.t, to: p.t });
  }
  return { off: c.off, on: c.on, events, day: day / (n + 1), spans: spans.filter(s => s.side && s.to - s.from >= 8 * M) };
}

/* ---------- the sights ---------- */
const NATURAL = new Set(['peak', 'range', 'island', 'islands', 'lake', 'desert', 'plateau', 'delta', 'peninsula', 'sea', 'strait', 'ocean', 'coast']);
const WORTH = { peak: 5, range: 6, strait: 5.5, coast: 4.6, island: 4.5, islands: 4.5, lake: 4.5, delta: 5.5, desert: 4.2, peninsula: 3.2, plateau: 2.6, sea: 2.4, ocean: 1 };
/** How far off a thing can still be picked out from cruise height, in km. */
const reach = (kind, size) => kind === 'city' ? 60 + Math.min(60, Math.sqrt(size) * 1.2) : kind === 'peak' ? 60 + Math.min(120, size / 40) : 50 + Math.min(60, size);
const boxes = new WeakMap();
/** Rings with their bounds. Longitudes are followed from the first point, so a shape across the date line stays whole. */
const boxed = rings => { let b = boxes.get(rings); if (!b) boxes.set(rings, b = rings.map(flat => {
  const r = []; let s = 90, n = -90, x = flat[1], w = x, e = x;
  for (let i = 0; i < flat.length; i += 2) { x += turn(flat[i + 1] - x); r.push([flat[i], flat[i + 1]]); s = Math.min(s, flat[i]); n = Math.max(n, flat[i]); w = Math.min(w, x); e = Math.max(e, x); }
  return { r, s, n, mid: (w + e) / 2, half: (e - w) / 2 }; })); return b; };
const within = (p, rings) => boxed(rings).some(x => p[0] >= x.s && p[0] <= x.n && Math.abs(turn(p[1] - x.mid)) <= x.half && inside(p, x.r));

/**
 * What passes on one side, in order. Each has { kind, name, cc, size, t, to, km, close, dark, along }.
 * close: near enough to the path that the real route could put it on the other side.
 * dark: a city seen by its lights. Natural sights are left out in the dark.
 */
export function sights(data, land, f, dep, arr, side) {
  const c = course(f, dep, arr), sign = side === 'left' ? -1 : 1, all = [], light = t => { const p = c.at((t - c.off) / (c.on - c.off)); return sun(p.pos, t).alt; };
  const when = d => c.off + (c.on - c.off) * d / c.km, edge = Math.min(60, c.km * .15);
  const add = x => { const alt = light(x.t); if (alt < -3 && NATURAL.has(x.kind)) return; all.push({ ...x, dark: alt < -5 }); };
  for (const [kind, name, lat, lon, size, rank, cc] of data.points) {
    if (Math.abs(lat - dep.pos[0]) > c.km / 100 + 3) continue;
    const { along: d, off } = abeam(dep.pos, arr.pos, [lat, lon]), h = height(c, d), km = Math.abs(off); if (d < edge || d > c.km - edge || off * sign < -10) continue;
    // Too close underneath and the window cannot look down that far; too far and haze or the horizon hides it.
    if (km > reach(kind, size) * Math.sqrt(h / CRUISE)) continue;
    if (kind === 'city' && [dep, arr].some(a => distance(a.pos, [lat, lon]) < 40)) continue;
    const base = kind === 'city' ? 1.6 + Math.min(4.2, Math.log10(Math.max(20, size) / 20) * 1.75) : kind === 'peak' ? 2.2 + Math.min(4, size / 1500) + (rank <= 5 ? .8 : 0) : WORTH[kind] - rank / 6 + Math.min(1, size / 50);
    add({ kind, name, cc, size, t: when(d), km, close: km < 25, along: d, score: base - 2 * km / reach(kind, size) });
  }
  // Large shapes: look out from the path at a few distances and note what is there.
  const n = Math.max(24, Math.min(420, Math.round(c.km / 15))), looks = [];
  for (let i = 0; i <= n; i++) { const d = c.km * i / n; if (d < edge || d > c.km - edge) continue; const p = c.at(i / n), h = height(c, d), far = Math.sqrt(h / CRUISE); looks.push({ d, t: p.t, at: [12, 35, 70, 110].map(k => k * far).map(k => [k, offset(p.pos, p.track + 90 * sign, k)]), other: offset(p.pos, p.track - 90 * sign, 25) }); }
  const named = (kinds, p) => data.areas.filter(a => kinds.includes(a[0]) && within(p, a[3])).sort((a, b) => b[2] - a[2])[0]?.[1] ?? null;
  for (const [kind, name, rank, rings] of data.areas) {
    if (kind === 'ocean') continue; const home = !['range', 'sea', 'strait'].includes(kind) && [dep, arr].some(a => within(a.pos, rings)); if (home) continue;
    let run = null; const close = () => { if (run) add({ kind, name, size: null, t: run.t, to: run.to, km: run.km, close: false, along: (run.d + run.end) / 2, score: WORTH[kind] - rank / 5 + .8 }); run = null; };
    for (const l of looks) { const hit = l.at.find(([, p]) => within(p, rings)); if (!hit) { if (run && l.d - run.end > 120) close(); continue; } run ??= { t: l.t, d: l.d, km: hit[0] }; run.to = l.t; run.end = l.d; run.km = Math.min(run.km, hit[0]); }
    close();
  }
  // The coast, where the view changes from land to sea or back and stays that way for a while.
  if (land) {
    const isLand = looks.map(l => within(l.at[1][1], land)), hold = Math.max(3, Math.ceil(60 / (c.km / n)));
    for (let i = hold; i <= isLand.length - hold; i++) if (isLand[i] !== isLand[i - 1] && isLand.slice(i, i + hold).every(x => x === isLand[i]) && isLand.slice(i - hold, i).every(x => x === isLand[i - 1])) {
      const l = looks[i], wet = looks[isLand[i] ? i - hold : i + hold - 1].at[1][1]; add({ kind: 'coast', name: named(['sea', 'strait'], wet) ?? named(['ocean'], wet), out: !isLand[i], size: null, t: l.t, km: 35, close: false, along: l.d, score: WORTH.coast + .6 });
    }
  }
  // The best few, spread out along the way and not all of one kind.
  const want = Math.max(3, Math.min(14, Math.round(c.km / 160))), gap = c.km / want * .45, kept = [];
  const taste = x => x.score - kept.filter(k => k.kind === x.kind).length * .45;
  while (kept.length < want) {
    const best = all.filter(x => !kept.some(k => k.name === x.name && (k.kind !== 'coast' || k.out === x.out) || Math.abs(k.along - x.along) < (k.kind === x.kind ? gap : gap * .5))).sort((a, b) => taste(b) - taste(a))[0];
    if (!best || taste(best) < 1.2) break; kept.push(best);
  }
  return kept.sort((a, b) => a.t - b.t);
}
