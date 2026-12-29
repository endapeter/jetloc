// Connections: which flights belong together, what stands between two gates, and how much time that leaves.
// No DOM and no network, so it works in airplane mode and in Node. The minutes are allowances, not measurements.
import { distance } from './geo.js';
import { depTime, arrTime, dayOf } from './flight.js';

const H = 36e5, M = 6e4, NEAR = 100;

/* ---------- finding them ---------- */
const mark = (prev, next) => next.conn?.[prev.id] ?? {};
/** How two flights would join up, or null when they could not. `at` gives the two airports of a flight. */
function join(prev, next, at) {
  if (prev === next || !!prev.sample !== !!next.sample || depTime(next) <= depTime(prev)) return null;
  const [from, hub] = at(prev), [hub2, to] = at(next), swap = hub !== hub2, km = swap ? distance(hub.pos, hub2.pos) : 0, gap = depTime(next) - arrTime(prev);
  // A delay can push the landing past the next departure. That is still a connection, and the one that matters most.
  if (km > NEAR || gap > 24 * H || gap < (swap ? 0 : -6 * H)) return null;
  // There and back in a day is a visit, not a connection, unless it is a quick turnaround.
  const visit = distance(from.pos, to.pos) < NEAR && gap > 5 * H;
  return { id: `${prev.id}>${next.id}`, prev, next, from, hub, hub2, to, swap, km, gap, visit };
}
const joins = (list, at) => list.flatMap(p => list.map(n => join(p, n, at)).filter(Boolean));
const dead = f => f.status === 'Canceled';
/** Every connection among the saved flights, in order of travel. Each flight has at most one before it and one after. */
export function connections(list, at) {
  const out = [], rank = c => [mark(c.prev, c.next).on ? 0 : 1, dead(c.prev) || dead(c.next) ? 1 : 0, c.gap >= 20 * M ? 0 : 1, Math.abs(c.gap)];
  const all = joins(list, at).filter(c => { const m = mark(c.prev, c.next); return m.on || !m.off && !c.visit; }).map(c => [rank(c), c]).sort(([a], [b]) => a.reduce((s, x, i) => s || x - b[i], 0));
  for (const [, c] of all) if (!out.some(o => o.prev === c.prev || o.next === c.next)) out.push(c);
  return out.sort((a, b) => depTime(a.next) - depTime(b.next));
}
/** Pairs that JetLoc does not count, but that the user could. */
export const possible = (list, at, found = connections(list, at)) => joins(list, at).filter(c => c.gap >= 0 && !found.some(o => o.prev === c.prev || o.next === c.next));
/** All flights joined to this one, first to last. */
export function tripOf(f, found) {
  const out = [f]; let c;
  while ((c = found.find(x => x.next === out[0])) && !out.includes(c.prev)) out.unshift(c.prev);
  while ((c = found.find(x => x.prev === out.at(-1))) && !out.includes(c.next)) out.push(c.next);
  return out;
}

/* ---------- what stands in the way ---------- */
const set = s => new Set(s.split(' '));
// Checked in December 2026. Cyprus was still waiting to join.
const SCHENGEN = set('AT BE BG CH CZ DE DK EE ES FI FR GR HR HU IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK');
// Arrivals from here are normally not screened again at an EU airport.
const TRUSTED = new Set([...SCHENGEN, ...set('IE CY GB GG JE IM US CA ME')]);
// US border control happens before boarding at these airports.
const PRECLEAR = set('YYC YEG YHZ YUL YOW YYZ YTZ YVR YWG DUB SNN AUH AUA BDA NAS');
// No passport check on the way out.
const NO_EXIT = set('GB IE US CA GG JE IM');
// Bags usually have to be collected where you enter the country, even when they are checked through.
const RECLAIM = set('AU NZ JP KR CN IN MX BR ID PH');
const zone = c => SCHENGEN.has(c) ? 'S' : /^(GB|GG|JE|IM)$/.test(c) ? 'GB' : /^(US|PR|VI)$/.test(c) ? 'US' : c;
// Ireland checks passports on flights from Britain; Britain does not check those from Ireland.
const open = (from, to) => zone(from) === zone(to) || from === 'IE' && zone(to) === 'GB';
const term = t => String(t ?? '').toUpperCase().replace(/\bTERMINAL\b|[^A-Z0-9]/g, '');
export const otherTerminal = (prev, next) => { const a = term(prev.arr.terminal), b = term(next.dep.terminal); return !!a && !!b && a !== b; };

/** The steps from one seat to the next, each with the minutes to allow. `walk` is an estimate from the airport map, if there is one. */
export function steps(c, { walk = null } = {}) {
  const { from, hub, hub2, to, swap, prev, next } = c, bags = mark(prev, next).bags ?? '', own = bags === 'recheck', land = own || swap, us = zone(hub.cc) === 'US', moved = !swap && otherTerminal(prev, next);
  const abroad = !open(from.cc, hub.cc), leaving = !open(hub2.cc, to.cc), cleared = us && PRECLEAR.has(from.iata), toUS = zone(to.cc) === 'US' && PRECLEAR.has(hub2.iata), eu = SCHENGEN.has(hub.cc) || /^(IE|CY)$/.test(hub.cc);
  const enter = abroad && !cleared && (us || land || !leaving), l = [], add = (key, label, min, why = '') => l.push({ key, label, min, why });
  add('off', 'Get off the aircraft', distance(from.pos, hub.pos) > 3500 ? 15 : 10);
  if (enter) add('passport', 'Passport control', us ? 45 : 25, us ? 'Everyone goes through US border control here, even on the way to somewhere else.' : land && leaving ? 'You have to enter the country to do this. Check whether you need a visa.' : '');
  if (own) add('bags', 'Collect your bags', 25);
  else if (enter && bags !== 'cabin' && (us || RECLAIM.has(hub.cc))) add('bags', 'Collect your bags and hand them back', 25, 'Usual here, even when they are checked through. Your airline will know.');
  if (swap) add('transfer', `Travel to ${hub2.name}`, Math.round(Math.max(45, c.km * 1.4 / 45 * 60 + 30) / 5) * 5, 'A different airport. The time is a guess, so check trains and traffic.');
  if (own) add('drop', 'Check your bags in again', 20, 'Bag desks often close 45 to 60 min before departure.');
  const screen = land || us && enter ? '' : hub.cc === 'GB' ? 'UK airports usually screen everyone who changes planes.' : us ? moved ? 'Only if the terminals are not joined behind security.' : null : hub.cc === 'CA' ? abroad ? '' : null
    : eu ? abroad && !TRUSTED.has(from.cc) ? 'Usual after a flight from outside the EU.' : null : abroad || leaving ? 'Most airports screen people who change planes between countries.' : null;
  if (screen !== null) add('security', 'Security', 20, screen);
  if (toUS) add('clear', 'US border control', 40, 'Done here, before you board.');
  else if (leaving && !NO_EXIT.has(hub2.cc) && (enter || !abroad)) add('exit', 'Passport control on the way out', 15);
  add('walk', next.dep.gate ? `Get to gate ${next.dep.gate}` : 'Find your next gate', walk?.minutes ?? (moved ? 25 : 15), moved ? `It leaves from terminal ${next.dep.terminal}; you land at terminal ${prev.arr.terminal}.` : '');
  return l;
}
/** A walk between two gates on the map, in metres and minutes. Corridors are never straight, so a third is added, and ten minutes when taxiways lie between. */
export function walkBetween(a, b, map) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), A = [a.x, a.y], B = [b.x, b.y], cuts = (p, q) => side(A, B, p) !== side(A, B, q) && side(p, q, A) !== side(p, q, B);
  const apart = !!map?.taxiways.some(t => !t.lane && t.pts.some((q, i) => i && cuts(t.pts[i - 1], q))), metres = Math.hypot(a.x - b.x, a.y - b.y) * 1.35;
  return { metres: Math.round(metres / 50) * 50, minutes: Math.max(3, Math.ceil(metres / 70)) + (apart ? 10 : 0), apart };
}

/* ---------- the time it leaves ---------- */
/** Where a connection stands at this moment. `spare` is what is left after every open step, up to the closing of the gate. */
export function plan(c, now, opt) {
  const { prev, next, hub2, to } = c, land = arrTime(prev), leave = depTime(next), done = mark(prev, next).done ?? {}, far = distance(hub2.pos, to.pos) > 3500;
  const boards = leave - (far ? 50 : 35) * M, closes = leave - (far ? 20 : 15) * M, here = now >= land || !!done.off, start = here ? now : land;
  const list = steps(c, opt).map(s => ({ ...s, done: !!done[s.key], left: done[s.key] ? 0 : s.key === 'off' && here ? Math.max(0, Math.min(s.min, (land - now) / M + s.min)) : s.min }));
  const need = list.reduce((s, x) => s + x.left, 0) * M, spare = closes - start - need; let t = closes;
  for (const s of [...list].reverse()) if (!s.done) { t -= s.left * M; s.by = t; }
  const phase = now >= leave ? 'gone' : here ? 'here' : now >= depTime(prev) ? 'inbound' : 'before';
  const state = dead(next) || dead(prev) ? 'cancelled' : phase === 'gone' ? 'gone' : closes <= start ? 'lost' : spare < 0 ? 'risky' : spare < 20 * M ? 'tight' : spare < 90 * M ? 'fine' : 'long';
  const night = leave - land > 6 * H && dayOf(land, hub2.tz) !== dayOf(leave, hub2.tz);
  return { land, leave, boards, closes, start, need, spare, phase, state, night, gap: leave - land, steps: list };
}

/** Arrival at the gate going by the GPS: the distance left at this speed, and an allowance for the approach and the taxi. Only sensible at cruise. */
export function gpsArrival(fix, airport) {
  if (!fix || !(fix[4] > 150)) return null; const km = distance([fix[1], fix[2]], airport.pos); if (km < 200) return null;
  return fix[0] + km * 1.03 * 1000 / fix[4] * 1000 + 15 * M;
}
