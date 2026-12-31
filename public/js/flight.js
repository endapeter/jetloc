import { distance, bearing, along, sun, sideOf, inside } from './geo.js';
import { decodeMETAR, decodeTAF, tafAt, runwayWinds, category, ceiling, RANK } from './wx.js';
import { activeAt, titleOf } from './notam.js';
import { tr, airportName, cityName } from './i18n.js';

const H = 36e5, M = 6e4;
let table = null;
export async function loadAirports() {
  if (table) return table;
  const rows = await (await fetch('/data/airports.json')).json(), icao = new Map(), iata = new Map(), list = [];
  for (const [i, a, name, city, cc, lat, lon, elev, tz, rwy, freq] of rows) { const town = city.replace(/\s*\(.*\)$/, ''), o = { icao: i, iata: a, get name() { return airportName(i, name); }, get city() { return cityName(i, town); }, cc, pos: [lat, lon], elev, tz, rwy, freq }; icao.set(i, o); if (!iata.has(a) || rwy.length > iata.get(a).rwy.length) iata.set(a, o); list.push(o); }
  return table = { icao, iata, list };
}
export const findAirport = (t, code) => { const c = (code ?? '').trim().toUpperCase(); return t.icao.get(c) ?? t.iata.get(c) ?? null; };

/** Local wall-clock time at an airport to a real instant, respecting daylight saving. */
export function zoned(date, time, tz) {
  const want = Date.parse(`${date}T${time}:00Z`); let t = want;
  for (let i = 0; i < 3; i++) t += want - wall(t, tz);
  return t;
}
const wall = (t, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); };
export const offsetHours = (t, tz) => (wall(t, tz) - Math.floor(t / M) * M) / H;
export const dayOf = (t, tz) => new Date(wall(t, tz)).toISOString().slice(0, 10);

/** At the gate. A time from the phone's own GPS wins over an imported or typed one. */
export const depTime = f => f.dep.revised ?? f.dep.sched, arrTime = f => f.arr.gps?.t ?? f.arr.revised ?? f.arr.sched;
export function progress(f, now) {
  const d = f.dep.runwayTime ?? depTime(f) + 15 * M, a = Math.max(f.arr.gps?.on ?? f.arr.runwayTime ?? arrTime(f) - 8 * M, d + 10 * M), p = Math.min(1, Math.max(0, (now - d) / (a - d)));
  const phase = f.status === 'Canceled' ? 'cancelled' : now < depTime(f) ? 'before' : now < d ? 'taxi-out' : now < a ? 'airborne' : now < arrTime(f) ? 'taxi-in' : 'done';
  return { p, phase, off: d, on: a };
}

export const metarOf = (f, icao) => { const s = f.wx?.stations?.[icao]; return s?.metars?.length ? decodeMETAR(s.metars[0], f.wx.fetched) : null; };
export const tafOf = (f, icao) => { const s = f.wx?.stations?.[icao]; return s?.taf ? decodeTAF(s.taf, f.wx.fetched) : null; };

/** Best guess at the conditions a flight meets: a recent report if close in time, else the forecast. */
export function conditionsAt(f, icao, t) {
  const m = metarOf(f, icao); if (m?.time && Math.abs(t - m.time) < 1.5 * H) return { from: 'report', base: m, cat: m.cat, worst: m.cat, temporary: [] };
  const x = tafAt(tafOf(f, icao), t); return x ? { from: 'forecast', ...x } : null;
}

/** Runways named in a D-ATIS broadcast for one kind of movement. */
export function atisRunways(text, kind) {
  const want = kind === 'dep' ? /\b(DEPG?|DEPTG|DEPS|DEPARTURES?|DEPARTING|TKOF)\b/ : /\b(APPROACH(ES)?|APCHS?|APP|LNDG|LDG|LANDING|ARR|ARRIVALS?|ARVNG)\b/, ids = [];
  // Sentences about closures or equipment also name runways, so they are skipped.
  for (const s of text.toUpperCase().split(/\.\s+|\.{2,}/)) if (want.test(s) && !/CLSD|CLOSED|OTS|\bU\/S|NOTAM|CRANE|HOLD SHORT|BRAKING/.test(s)) {
    // "LNDG RY 22L DEPG RY 13R" holds both, so read only the part after the matching word.
    const parts = s.split(/(?=\b(?:DEPG?|DEPTG|DEPS|DEPARTURES?|DEPARTING|TKOF|LNDG|LDG|LANDING|ARR|ARRIVALS?|ARVNG)\b)/).filter(x => want.test(x)).join(' ');
    for (const m of parts.matchAll(/\b(?:RWYS?|RYS?|RUNWAYS?)\s*((?:\d{1,2}[LCR]?(?:\s*(?:,|\/|AND|OR)\s*)*)+)/g)) ids.push(...m[1].match(/\d{1,2}[LCR]?/g).map(x => x.replace(/^(\d)(?!\d)/, '0$1'))); }
  return [...new Set(ids)];
}

/** Likely runways: a current ATIS, then the FAA configuration, then the wind. */
export function likelyRunways(f, ap, t, kind) {
  const known = new Set(ap.rwy.flatMap(r => [r[0], r[1]]));
  for (const x of f.airport?.atis?.[ap.icao] ?? []) if (x.type === 'combined' || x.type === kind) { const ids = Math.abs(t - x.updated) < 2.75 * H ? atisRunways(x.text, kind).filter(i => known.has(i)) : []; if (ids.length) return { ids, why: 'atis' }; }
  const cfg = f.airport?.nas?.[ap.iata]?.config, conf = cfg?.[kind === 'dep' ? 'departureRunwayConfig' : 'arrivalRunwayConfig'], stamp = Date.parse(cfg?.sourceTimeStamp ?? cfg?.createdAt);
  if (conf && Math.abs(t - stamp) < 2 * H) return { ids: conf.split(/[\/_, ]+/).filter(x => /^\d\d?[LCR]?$/.test(x)), why: 'faa' };
  const w = conditionsAt(f, ap.icao, t)?.base.wind; if (!w || w.dir === null || w.spd < 4 || !ap.rwy.length) return null;
  const longest = Math.max(...ap.rwy.map(r => r[2])), ends = runwayWinds(ap.rwy.filter(r => r[2] >= longest * .55), w), b = ends[0];
  return { ids: ends.filter(e => Math.abs(((e.hdg - b.hdg) % 360 + 540) % 360 - 180) < 12).map(e => e.id), why: 'wind', head: b.head, cross: b.cross };
}

export function routePoints(dep, arr, n = 9) { return Array.from({ length: n }, (_, i) => along(dep.pos, arr.pos, i / (n - 1))); }

export function windsAlong(f, dep, arr) {
  if (!f.winds?.points?.length) return null;
  const { off, on } = progress(f, 0), n = f.winds.points.length;
  const pts = f.winds.points.map((p, i) => {
    const fr = i / (n - 1), t = off + (on - off) * fr, k = p.time.reduce((b, x, j) => Math.abs(x - t) < Math.abs(p.time[b] - t) ? j : b, 0); if (Math.abs(p.time[k] - t) > 2 * H) return null;
    const L = l => ({ spd: p.levels[l].spd[k], dir: p.levels[l].dir[k], temp: p.levels[l].temp[k] }), a = L(300), b = L(250), c = L(200); if (b.spd == null) return null;
    const pos = [p.lat, p.lon], trk = i < n - 1 ? bearing(pos, arr.pos) : (bearing(pos, dep.pos) + 180) % 360, rad = x => x * Math.PI / 180;
    const vec = v => [v.spd * Math.sin(rad(v.dir)), v.spd * Math.cos(rad(v.dir))], sh = (u, v) => { const [x, y] = [vec(u), vec(v)]; return Math.hypot(x[0] - y[0], x[1] - y[1]); };
    // Knots of wind change per 1,000 ft. 300 to 250 hPa is about 3,900 ft and 250 to 200 hPa about 4,700 ft.
    const shear = Math.max(a.spd == null ? 0 : sh(a, b) / 3.9, c.spd == null ? 0 : sh(b, c) / 4.7);
    return { fr, t, pos, trk, ...b, tail: Math.round(-Math.cos(rad(b.dir - trk)) * b.spd), shear, ride: shear >= 6 ? 'bumpy' : shear >= 4 ? 'ripples' : 'smooth' };
  }).filter(Boolean);
  const mid = pts.filter(p => p.fr > .1 && p.fr < .9); if (mid.length < 2) return null;
  return { pts, avg: Math.round(mid.reduce((s, p) => s + p.tail, 0) / mid.length), max: mid.reduce((a, b) => b.spd > a.spd ? b : a) };
}

export function sigmetsOn(f, dep, arr) {
  const { off, on } = progress(f, 0), line = Array.from({ length: 61 }, (_, i) => [i / 60, along(dep.pos, arr.pos, i / 60)]);
  return (f.hazards?.sigmets ?? []).map(s => {
    const hits = s.coords.length > 2 ? line.filter(([, p]) => inside(p, s.coords)) : [];
    const near = hits.length ? 0 : Math.min(...line.map(([, p]) => Math.min(...s.coords.map(c => distance(p, c)))));
    if (near > 250) return null; const at = hits.length ? hits[0][0] : null, t = at === null ? null : off + (on - off) * at;
    return { ...s, crosses: !!hits.length, at, near, inTime: t !== null && t >= s.from && t <= s.to };
  }).filter(Boolean).sort((a, b) => b.inTime - a.inTime || b.crosses - a.crosses);
}

/** Sunrises and sunsets seen from the aircraft, and which side the sun sits on. */
export function sunStory(f, dep, arr) {
  const { off, on } = progress(f, 0), n = 120, ev = [], sides = { left: 0, right: 0 }; let prev = null, dark = 0;
  for (let i = 0; i <= n; i++) {
    const fr = i / n, t = off + (on - off) * fr, p = along(dep.pos, arr.pos, fr), trk = i < n ? bearing(p, along(dep.pos, arr.pos, Math.min(1, fr + .004))) : 0, s = sun(p, t), up = s.alt > -3.4; // horizon dips at cruise altitude
    if (up) { const d = sideOf(trk, s.az); if (sides[d] !== undefined && s.alt < 45) sides[d]++; } else dark++;
    if (prev !== null && prev !== up && i < n) ev.push({ kind: up ? 'sunrise' : 'sunset', fr, t, side: sideOf(trk, s.az) }); prev = up;
  }
  return { events: ev, sides, dark: dark / (n + 1) };
}

export function landmarks(t, f, dep, arr) {
  const { off, on } = progress(f, 0), km = distance(dep.pos, arr.pos), out = [], n = Math.min(14, Math.max(3, Math.round(km / 350)));
  for (let i = 1; i < n; i++) { const fr = i / n, p = along(dep.pos, arr.pos, fr); let best = null;
    for (const a of t.list) { if (Math.abs(a.pos[0] - p[0]) > 2.2 || a === dep || a === arr || !a.rwy.some(r => r[2] >= 7000)) continue; const d = distance(p, a.pos); if (d < 200 && (!best || d < best.d)) best = { a, d }; }
    if (best && !out.some(o => o.a === best.a)) {
      // Slide to the closest approach, so the airport is out of a side window rather than ahead or behind.
      let c = { fr, d: best.d }; for (let g = Math.max(.02, fr - .12); g <= Math.min(.98, fr + .12); g += .004) { const x = distance(along(dep.pos, arr.pos, g), best.a.pos); if (x < c.d) c = { fr: g, d: x }; }
      const q = along(dep.pos, arr.pos, c.fr), rel = ((bearing(q, best.a.pos) - bearing(q, arr.pos)) % 360 + 540) % 360 - 180;
      out.push({ a: best.a, km: Math.round(c.d), t: off + (on - off) * c.fr, side: c.d < 12 ? 'below' : rel > 0 ? 'right' : 'left' }); } }
  return out;
}

/** Notices that matter for one end of the trip. */
export function noticesFor(f, ap, kind) {
  const t = kind === 'dep' ? depTime(f) : arrTime(f), likely = likelyRunways(f, ap, t, kind)?.ids ?? [];
  return (f.notams ?? []).filter(n => n.icao === ap.icao || n.icao === ap.iata).map(n => ({ ...n, active: activeAt(n, t), hits: n.runways.some(r => likely.includes(r)) && n.cat === 'runway' }))
    .sort((a, b) => b.active - a.active || b.sev - a.sev || b.hits - a.hits);
}

const list = a => a.length < 2 ? a.join('') : tr`${a.slice(0, -1).join(tr`, `)} or ${a.at(-1)}`;
/** The margin notes: what a well-informed friend would tell you, most urgent first. level 2 = watch out, 1 = worth knowing, 0 = nice. */
export function marginNotes(f, dep, arr, now, fmt) {
  const N = [], add = (level, text, tab, end) => N.push({ level, text, tab, end }), pr = progress(f, now), dt = depTime(f), at = arrTime(f);
  if (f.status === 'Canceled') add(2, tr`This flight is listed as cancelled. Check with the airline.`);
  if (f.status === 'Diverted') add(2, tr`This flight is listed as diverted.`);
  const late = f.dep.revised && f.dep.sched ? Math.round((f.dep.revised - f.dep.sched) / M) : 0; if (late >= 10) add(late >= 45 ? 2 : 1, tr`Running ${fmt.dur(late * M)} late out of ${dep.iata}.`);
  if (pr.phase !== 'done') for (const [ap, t, kind] of [[dep, dt, 'dep'], [arr, at, 'arr']]) {
    if (kind === 'dep' && now > pr.off) continue;
    const c = conditionsAt(f, ap.icao, t), when = kind === 'dep' ? tr`for departure` : tr`when you arrive`;
    if (c) {
      const wx = [...new Set([...(c.base.wx ?? []), ...c.temporary.flatMap(x => x.s.wx ?? [])].filter(w => w.severe && !w.vicinity).map(w => w.text.toLowerCase()))];
      if (wx.length) add(2, tr`${ap.city} may have ${list(wx.slice(0, 2))} ${when}.`, 'weather', kind);
      else if (RANK[c.worst] >= 2) add(1, tr`Low cloud or poor visibility is possible at ${ap.city} ${when}. ${c.worst === c.cat ? tr`Expect instrument approaches and wider spacing between aircraft.` : tr`It should come and go.`}`, 'weather', kind);
      const g = Math.max(c.base.wind?.gust ?? 0, ...c.temporary.map(x => x.s.wind?.gust ?? 0)); if (g >= 30) add(1, tr`Gusts to ${g} kt at ${ap.city} ${when}. A lively ${kind === 'dep' ? tr`climb` : tr`approach`}.`, 'weather', kind);
      if (kind === 'dep' && c.base.temp != null && c.base.temp <= 3 && ((c.base.wx ?? []).some(w => w.wet) || c.base.dew != null && c.base.temp - c.base.dew <= 2)) add(1, tr`Cold and damp at ${ap.city}: de-icing before departure is quite possible.`, 'weather', kind);
    }
    const r = likelyRunways(f, ap, t, kind); if (r && !fmt.seen?.[kind]) add(0, tr`${kind === 'dep' ? tr`Takeoff` : tr`Landing`} is likely on ${list(r.ids.slice(0, 3))} at ${ap.iata}, going by ${r.why === 'atis' ? tr`the current ATIS` : r.why === 'faa' ? tr`the FAA’s current configuration` : tr`the wind${r.cross >= 12 ? tr`, with a ${r.cross} kt crosswind` : ''}`}.`, 'airport', kind);
    const ns = noticesFor(f, ap, kind).filter(n => n.active && n.sev >= 3)[0]; if (ns) add(ns.hits ? 2 : 1, tr`${ap.iata}: ${titleOf(ns)}${ns.sched ? tr` (${ns.sched} UTC)` : ''}.${ns.hits ? tr` That is one of your likely runways.` : ''}`, 'notices', kind);
    const nas = f.airport?.nas?.[ap.iata]; if (nas && now - f.airport.fetched < 3 * H) { if (nas.groundStop) add(2, tr`The FAA has a ground stop at ${ap.iata}.`, null, kind); else if (nas.groundDelay) add(2, tr`The FAA has a ground delay programme at ${ap.iata}.`, null, kind); else if (nas[kind === 'dep' ? 'departureDelay' : 'arrivalDelay']) add(1, tr`The FAA reports ${kind === 'dep' ? tr`departure` : tr`arrival`} delays at ${ap.iata}.`, null, kind); }
  }
  if (pr.phase !== 'done') {
    const s = sigmetsOn(f, dep, arr).find(x => x.inTime); if (s) add(1, tr`Your route crosses an active warning for ${hazard(s)}. Crews usually steer around it.`, 'route');
    const w = windsAlong(f, dep, arr); if (w) { if (Math.abs(w.avg) >= 15) add(0, w.avg > 0 ? tr`Tailwind most of the way, averaging ${w.avg} kt. Peak wind aloft is ${Math.round(w.max.spd)} kt.` : tr`Headwind most of the way, averaging ${-w.avg} kt. Expect the slower direction.`, 'route'); const b = w.pts.filter(p => p.ride === 'bumpy' && p.fr > .05 && p.fr < .95); if (b.length) add(1, tr`Wind shear aloft hints at a bumpier stretch around ${fmt.dur(b[0].t - pr.off)} after takeoff.`, 'route'); }
  }
  const S = sunStory(f, dep, arr); for (const e of S.events.slice(0, 2)) if (e.t > now || pr.phase === 'before') add(0, tr`${e.kind === 'sunrise' ? tr`Sunrise` : tr`Sunset`} about ${fmt.dur(e.t - pr.off)} into the flight${/left|right/.test(e.side) ? fmt.side ? tr`, on ${e.side === fmt.side ? tr`your side` : tr`the other side of the cabin from you`}` : tr`, from the ${tr(e.side)}-hand windows` : tr` , roughly ${tr(e.side)}`}.`.replace(' ,', ','), 'route');
  if (!S.events.length && S.dark < .05 && S.sides.left + S.sides.right > 40) { const [a, b] = S.sides.left > S.sides.right ? ['left', 'right'] : ['right', 'left']; if (S.sides[a] > S.sides[b] * 2) add(0, tr`The sun stays mostly on the ${tr(a)}. ${!fmt.side ? tr`Sit on the ${tr(b)} for glare-free photos.` : fmt.side === a ? tr`That is your side, so expect some glare.` : tr`Your side should be good for glare-free photos.`}`, 'route'); }
  return N.map((n, i) => ({ ...n, i })).sort((a, b) => b.level - a.level || a.i - b.i);
}
export const hazard = s => ({ TS: tr`thunderstorms`, CONVECTIVE: tr`thunderstorms`, TURB: tr`severe turbulence`, ICE: tr`severe icing`, ICING: tr`severe icing`, VA: tr`volcanic ash`, TC: tr`a tropical cyclone`, MTW: tr`mountain waves`, DS: tr`duststorms`, SS: tr`sandstorms`, IFR: tr`low visibility`, ASH: tr`volcanic ash`, GR: tr`hail` })[s.hazard] ?? (s.hazard ?? tr`hazardous weather`).toLowerCase();
