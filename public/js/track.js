// The GPS trail: which fixes to keep, which part of the flight they show, and which runway was really used.
// No DOM and no network. A saved point is [time, lat, lon, altitude m, speed m/s, heading, accuracy m].
import { distance, bearing } from './geo.js';
import { tr } from './i18n.js';

const MIN = 6e4, M = 111195, KM_FIELD = 9;
const turn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const pos = p => [p[1], p[2]];
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
/** Metres east and south of an airport, as the airport maps use. */
export const local = (ap, [lat, lon]) => [(((lon - ap.pos[1]) % 360 + 540) % 360 - 180) * M * Math.cos(ap.pos[0] * Math.PI / 180), (ap.pos[0] - lat) * M];
/** The way back from map metres to a position. */
export const globe = (ap, [x, y]) => [ap.pos[0] - y / M, ap.pos[1] + x / (M * Math.cos(ap.pos[0] * Math.PI / 180))];
const above = (ap, alt) => alt === null ? null : alt - ap.elev * .3048;

/** One reading from the browser as a point. Speed and heading are worked out from the last point when the phone leaves them out. */
export function reading({ coords: c, timestamp }, prev, now = Date.now()) {
  const lat = num(c.latitude), lon = num(c.longitude); if (lat === null || lon === null) return null;
  const t = Math.abs((num(timestamp) ?? 0) - now) < 10 * MIN ? timestamp : now;
  let spd = num(c.speed), hdg = num(c.heading); if (spd < 0) spd = null; if (hdg < 0) hdg = null;
  if (prev && t > prev[0] && t - prev[0] < MIN) {
    const m = distance(pos(prev), [lat, lon]) * 1000, clear = m > Math.max(15, ((num(c.accuracy) ?? 0) + prev[6]) / 2);
    if (spd === null && t - prev[0] >= 900 && clear) spd = m / (t - prev[0]) * 1000;
    if (hdg === null && clear) hdg = bearing(pos(prev), [lat, lon]);
  }
  const r = (v, k) => v === null ? null : Math.round(v * k) / k;
  return [Math.round(t), r(lat, 1e6), r(lon, 1e6), r(num(c.altitude), 1), r(spd, 10), r(hdg, 1), Math.round(num(c.accuracy) ?? 0)];
}

/** Faster than any airliner, even in a strong jet stream, so one of the two points must be wrong. */
const leap = (a, b) => distance(pos(a), pos(b)) * 1000 > Math.max(2, Math.abs(b[0] - a[0]) / 1000) * 360 + a[6] + b[6];
/** Lets a sound fix through. A sudden jump has to be repeated before it is believed. */
export function sieve() {
  let last = null, odd = [];
  return p => {
    if (last && p[0] < last[0]) return false;
    if (!last || !leap(last, p)) { last = p; odd = []; return true; }
    odd = odd.length && leap(odd.at(-1), p) ? [p] : [...odd, p]; if (odd.length < 4) return false;
    last = p; odd = []; return true;
  };
}

/** Whether a fix adds anything to the trail: close together on the ground, far apart in the cruise. */
export function worth(last, p) {
  if (p[6] > 300) return false; if (!last) return true; if (p[0] <= last[0]) return false;
  const m = distance(pos(last), pos(p)) * 1000, v = p[4] ?? 0, bent = last[5] !== null && p[5] !== null && v > 3 && turn(last[5], p[5]) > 6;
  if (v < 40) return m > Math.max(bent ? 6 : 12, p[6] * .7);
  if (v < 130) return m > (bent ? 60 : 120);
  return m > (bent ? 600 : 2500);
}
/** The phone was asleep or lost sight of the sky between these points. */
export const gap = (a, b) => b[0] - a[0] > 75e3 && distance(pos(a), pos(b)) > .5;

/**
 * Which part of the flight a fix shows: 'taxi-out', 'climb', 'cruise', 'approach' or 'taxi-in'.
 * null means that the phone is not on this flight, such as at home. was: the last answer, which keeps the edges from flickering.
 */
export function phaseOf(p, dep, arr, was = null) {
  const dd = distance(pos(p), dep.pos), da = distance(pos(p), arr.pos), whole = distance(dep.pos, arr.pos), out = dd <= da, ap = out ? dep : arr, d = Math.min(dd, da);
  const agl = above(ap, p[3]), v = p[4] ?? 0, ground = out ? 'taxi-out' : 'taxi-in', air = out ? 'climb' : 'approach';
  if (d < KM_FIELD && v < (was === ground ? 95 : 60) && (agl === null ? v < (was === ground ? 80 : 60) : agl < 120)) return ground;
  if (v < 50 && (agl === null || agl < 900)) return null;
  const edge = Math.min(out ? 60 : 75, whole * .35); return d < edge * (was === air ? 1.12 : 1) ? air : 'cruise';
}

/** Both ends of every runway, as a start point, a unit vector along it and its length. */
const directions = map => map.runways.flatMap(r => { const a = r.pts[0], b = r.pts.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return [{ id: r.ids[0], s: a, u, L, width: r.width }, { id: r.ids[1], s: b, u: [-u[0], -u[1]], L, width: r.width }]; })
  .map(e => ({ ...e, hdg: (Math.atan2(e.u[0], -e.u[1]) * 180 / Math.PI + 360) % 360 }));

/**
 * The runway that the GPS trail points to. points: the trail, oldest first, ending with the newest fix.
 * stage: 'lined' (waiting or starting on it), 'approach' (flying down to it) or 'used' (took off from it or landed on it).
 * Several ids mean that the trail fits them all. Without a map only headings are known, so parallel runways cannot be told apart.
 */
export function runwayUsed(map, ap, points, kind) {
  const near = points.filter(p => p[6] <= 150 && Math.abs(p[1] - ap.pos[0]) < .35 && distance(pos(p), ap.pos) < (kind === 'dep' ? 14 : 30)); if (!near.length) return null;
  const now = points.at(-1)[0], dirs = map?.runways.length ? directions(map) : null;
  const fits = near.map(p => {
    const [, , , alt, v0, h, acc] = p, v = v0 ?? 0, agl = above(ap, alt); if (h === null) return [];
    if (!dirs) { if (v < 45 || distance(pos(p), ap.pos) > (kind === 'dep' ? 7 : 15) || agl !== null && agl > 900) return [];
      return ap.rwy.flatMap(([a, b, , , hdg]) => [[a, hdg], [b, (hdg + 180) % 360]]).filter(([, x]) => turn(x, h) < 9).map(([id]) => ({ id, off: 0, stage: kind === 'dep' || agl !== null && agl < 60 ? 'used' : 'approach' })); }
    const [x, y] = local(ap, pos(p));
    return dirs.flatMap(e => {
      const dx = x - e.s[0], dy = y - e.s[1], at = dx * e.u[0] + dy * e.u[1], off = Math.abs(dx * e.u[1] - dy * e.u[0]), t = turn(e.hdg, h), hit = stage => [{ id: e.id, off, stage }];
      const on = at > -150 && at < e.L + 150 && off < e.width / 2 + 20 + Math.min(acc, 40) && t < 13;
      if (kind === 'dep') {
        if (on && v >= 35) return hit('used');
        if (v >= 60 && at > e.L * .5 && at < e.L + 9000 && off < 120 + Math.max(0, at - e.L) * .05 && t < 9 && (agl === null || agl < 1300)) return hit('used');
        return on && at < e.L * .35 ? hit('lined') : [];
      }
      if (on && v >= 25 && (agl === null || agl < 60)) return hit('used');
      return v >= 45 && at > -25000 && at < e.L * .3 && off < 110 + Math.max(0, -at) * .035 && t < 10 && (agl === null || agl < 350 + Math.max(0, -at) * .11) ? hit('approach') : [];
    });
  });
  const best = (stage, least) => {
    const i = fits.findLastIndex(f => f.some(x => x.stage === stage)); if (i < 0) return null;
    if (stage !== 'used' && now - near[i][0] > MIN) return null;
    const sum = new Map(); let n = 0; for (let k = i; k >= 0 && n < 8 && near[i][0] - near[k][0] < 3 * MIN; k--) { const l = fits[k].filter(x => x.stage === stage); if (!l.length) continue; n++; for (const x of l) { const s = sum.get(x.id) ?? sum.set(x.id, { n: 0, off: 0 }).get(x.id); s.n++; s.off += x.off; } }
    if (n < least) return null;
    // A runway that only some of the fixes suit, such as one that crosses, drops out.
    const l = [...sum].filter(([, s]) => s.n >= n * .7).map(([id, s]) => ({ id, off: s.off / s.n })).sort((a, b) => a.off - b.off); if (!l.length) return null;
    return { ids: l.filter(x => x.off - l[0].off < 40).map(x => x.id), stage, t: near[i][0] };
  };
  return best('used', 2) ?? (kind === 'dep' ? best('lined', 1) : best('approach', 3));
}

/* ---------- the time of arrival ---------- */
/** From touchdown to the gate, the same allowance as the timetable gets in progress(). */
const TAXI = 8 * MIN;
/** Time left to touchdown in ms: this speed for most of the way, then slowing down as airliners do, and up to 2 min for lining up. */
function glide(km, v) {
  const speed = d => Math.min(v, 70 + 1.6 * d), slow = Math.min(km, Math.max(0, (v - 70) / 1.6));
  let s = Math.max(0, km - slow) * 1000 / v; for (let i = 0; i < 20; i++) s += slow / 20 * 1000 / speed((i + .5) * slow / 20);
  return (s * 1.03 + Math.min(1, km / 40) * 120) * 1000;
}
/**
 * The arrival that the GPS points to, as { t: at the gate, on: touchdown, at: the fix it rests on, stage: 'flying' or 'landed' }, or the last answer when this fix cannot tell.
 * It wins over imported and typed times. points: the trail. p: the newest fix. phase: from phaseOf(). plan: { off, on } by the timetable.
 * While flying it is an estimate. After landing, `rough` means that the phone was asleep at touchdown, so that time is a guess too.
 */
export function arrivalByGPS(was, points, p, phase, dep, arr, plan) {
  const old = was ?? null, km = distance(pos(p), arr.pos), settled = old?.stage === 'landed' && p[0] - old.on > 10 * MIN;
  if (phase === 'taxi-in') {
    if (old?.stage === 'landed') {
      // Still rolling: the gate is not reached yet. A long stop or a slow walk ends it, so that a ride into town does not count.
      if (!(p[4] > 2.5) || p[0] - old.at > 5 * MIN || p[0] - old.on > 45 * MIN) return old; return { ...old, at: p[0], t: Math.max(old.t, p[0] + MIN) };
    }
    // Only for someone who was seen flying, not for someone who waits at the airport.
    const air = points.findLast(q => q[0] < p[0] && q[4] >= 60 && q[0] > plan.off - 90 * MIN); if (!air && !old) return null;
    const from = air?.[0] ?? old.at, soonest = air ? from + distance(pos(air), arr.pos) * 1000 / 300 * 1000 : from, rough = p[0] - from > 2 * MIN;
    if (p[0] < soonest - MIN) return old;
    const on = rough ? Math.min(p[0], Math.max(soonest, old?.on ?? plan.on)) : from; return { stage: 'landed', on, t: Math.max(on + TAXI, p[4] > 2.5 ? p[0] + MIN : 0), at: p[0], ...(rough ? { rough } : {}) };
  }
  if (settled || phase !== 'cruise' && phase !== 'approach' || !(p[4] > (km > 40 ? 110 : 50))) return old;
  // Far out, the speed only says something once the climb is over.
  const last = points.filter(q => p[0] - q[0] < 1.5 * MIN && q[0] < p[0] && q[4] !== null), v = [...last, p].reduce((s, q) => s + q[4], 0) / (last.length + 1);
  if (km > 150) { const q = last[0]; if (!q || p[0] - q[0] < 40000 || p[4] > q[4] * 1.06 || p[3] !== null && (p[3] < 4500 || q[3] !== null && p[3] - q[3] > 100)) return old; }
  const left = glide(km, v), on = p[0] + left, keep = old?.stage === 'flying' && Math.abs(on - old.on) < Math.max(45000, left * .01);
  // Small changes are left out, so that the time on the page does not flicker.
  if (keep) return { ...old, at: p[0] }; const m = Math.round(on / MIN) * MIN; return { stage: 'flying', on: m, t: m + TAXI, at: p[0] };
}
/** The GPS arrival is being kept up to date, or is final. Otherwise a newer time from the user may replace it. */
export const gpsLeads = (g, now) => !!g && (g.stage === 'landed' || now - g.at < 10 * MIN);
/** What is left of a GPS arrival after the flight was imported or edited again. A new time replaces an old estimate; another day replaces everything. */
export function keepGPS(old, next, now) {
  const g = old?.arr.gps; if (!g || old.arr.icao !== next.arr.icao || old.dep.icao !== next.dep.icao || Math.abs(next.dep.sched - old.dep.sched) > 12 * 60 * MIN) return null;
  return next.arr.sched === old.arr.sched || gpsLeads(g, now) ? g : null;
}

/* ---------- the GPS log ---------- */
const LOG_MAX = 400;
/**
 * Adds one event to the GPS log. An entry is { k: kind, t: first time, to: last time, n: how many } with d for a detail and best and worst for accuracy in metres.
 * Repeats are folded together, so that hours of the same answer stay one line. Fixes that stop for over a minute start a new line, which shows the gap.
 * The log never holds a position.
 */
export function jot(log, k, t, { d = null, acc = null } = {}) {
  const rapid = /^(fix|coarse|jump|error|timeout)$/, wait = k === 'fix' ? MIN : 10 * MIN; let same = null;
  if (rapid.test(k)) for (let i = log.length - 1; i >= Math.max(0, log.length - 4) && rapid.test(log[i].k); i--) if (log[i].k === k && (log[i].d ?? null) === d && t - log[i].to < wait) { same = log[i]; break; }
  if (same) { same.to = Math.max(same.to, t); same.n++; if (acc !== null) { same.best = Math.min(same.best, acc); same.worst = Math.max(same.worst, acc); } }
  else log.push({ k, t, to: t, n: 1, ...(d === null ? {} : { d }), ...(acc === null ? {} : { best: acc, worst: acc }) });
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  return log;
}
const SAYS = {
  start: () => tr`GPS started`, stop: () => tr`GPS stopped`, resume: () => tr`JetLoc was reopened and started GPS again`, hide: () => tr`JetLoc left the screen, so the phone may pause GPS`, show: () => tr`JetLoc came back and started a new search`,
  allowed: e => tr`Location permission: ${tr(e.d)}`, fix: e => tr`Position found${e.n > 1 ? tr`, ${e.n} readings` : ''}, accurate to ${e.best === e.worst ? '' : tr`${e.best} to `}${e.worst} m`,
  coarse: e => tr`Rough position ignored${e.n > 1 ? tr`, ${e.n} times` : ''}, accurate only to ${e.worst} m`, jump: e => tr`Sudden jump ignored${e.n > 1 ? tr`, ${e.n} times` : ''}`,
  error: e => tr`Phone could not get a position${e.n > 1 ? tr`, ${e.n} times` : ''}${e.d ? `: ${e.d}` : ''}`, timeout: e => tr`No answer from the phone for 2 minutes${e.n > 1 ? tr`, ${e.n} times` : ''}`, blocked: e => tr`Location is blocked${e.d ? `: ${e.d}` : ''}`,
};
/** The log as lines of [time, words]. */
export const logLines = log => { const z = t => new Date(t).toISOString(), at = (t, s) => z(t).slice(11, s ? 19 : 16);
  return log.map((e, i) => [`${i && z(e.t).slice(0, 10) === z(log[i - 1].t).slice(0, 10) ? '' : `${z(e.t).slice(0, 10)} `}${at(e.t, true)}${e.to - e.t >= 1000 ? `–${at(e.to, true)}` : ''}Z`, SAYS[e.k]?.(e) ?? e.k]); };
