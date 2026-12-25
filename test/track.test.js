import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { reading, sieve, worth, gap, phaseOf, runwayUsed, local, globe, jot, logLines } from '../public/js/track.js';
import { readMap } from '../public/js/taxi.js'; import { offset, distance } from '../public/js/geo.js';
const read = p => JSON.parse(fs.readFileSync(new URL(`../public/data/${p}.json`, import.meta.url))), rows = read('airports');
const ap = i => { const r = rows.find(x => x[0] === i); return { icao: i, iata: r[1], pos: [r[5], r[6]], elev: r[7], rwy: r[9] }; }, map = i => readMap(read(`layouts/${i}`));
const AMS = ap('EHAM'), ACC = ap('DGAA'), T = Date.UTC(2026, 11, 23, 13, 30), fix = (o, prev) => reading({ coords: { latitude: 0, longitude: 0, altitude: null, speed: null, heading: null, accuracy: 10, ...o }, timestamp: o.t ?? T }, prev, o.t ?? T);
/** Fixes along the line of a runway. from and to are metres past its start; side is metres off to the right. */
function run(a, m, id, { from, to, v, alt = () => 0, side = 0, step = 150, t = T, acc = 10 }) {
  const r = m.runways.find(x => x.ids.includes(id)), [s, e] = r.ids[0] === id ? [r.pts[0], r.pts.at(-1)] : [r.pts.at(-1), r.pts[0]], L = Math.hypot(e[0] - s[0], e[1] - s[1]), u = [(e[0] - s[0]) / L, (e[1] - s[1]) / L], h = (Math.atan2(u[0], -u[1]) * 57.29578 + 360) % 360, out = [];
  for (let at = from, i = 0; at <= to; at += step, i++) { const [lat, lon] = globe(a, [s[0] + u[0] * at - u[1] * side, s[1] + u[1] * at + u[0] * side]); out.push([t + i * step / Math.max(v, 1) * 1000, lat, lon, a.elev * .3048 + alt(at, L), v, Math.round(h), acc]); }
  return out;
}

test('map metres and positions agree both ways', () => { const p = [52.33, 4.71], q = globe(AMS, local(AMS, p)); assert.ok(distance(p, q) < .001); assert.ok(Math.abs(Math.hypot(...local(AMS, p)) / 1000 - distance(AMS.pos, p)) < .02); });
test('speed and heading are worked out when the phone leaves them out', () => {
  const a = fix({ latitude: 10, longitude: 10 }), [lat, lon] = offset([10, 10], 90, .2), b = fix({ latitude: lat, longitude: lon, speed: -1, heading: NaN, t: T + 2000 }, a);
  assert.equal(a[4], null); assert.equal(b[4], 100); assert.equal(b[5], 90); assert.equal(fix({ latitude: NaN }), null); assert.equal(fix({ altitude: undefined })[3], null); });
test('one wild jump is ignored, a lasting one is believed', () => {
  const ok = sieve(), p = (s, lat) => [T + s * 1000, lat, 0, null, 0, null, 10]; assert.ok(ok(p(0, 10))); assert.ok(!ok(p(1, 40))); assert.ok(ok(p(2, 10.001)));
  assert.deepEqual([3, 4, 5, 6].map(s => ok(p(s, 50))), [false, false, false, true]); assert.ok(ok(p(7, 50))); assert.ok(!ok(p(6, 50))); });
test('the trail is dense on the ground and thin in the cruise', () => {
  const p = (km, v, s, acc = 5) => [T + s * 1000, ...offset([10, 10], 90, km), null, v, 90, acc];
  assert.ok(!worth(p(0, 0, 0), p(.004, 0, 9))); assert.ok(worth(p(0, 8, 0), p(.02, 8, 2))); assert.ok(!worth(p(0, 250, 0), p(1, 250, 4))); assert.ok(worth(p(0, 250, 0), p(3, 250, 12))); assert.ok(!worth(null, p(0, 0, 0, 2000)));
  assert.ok(gap(p(0, 250, 0), p(75, 250, 300))); assert.ok(!gap(p(0, 0, 0), p(.02, 0, 900))); });
test('phases of a flight', () => {
  const at = (a, b, km, alt, v, was) => phaseOf([T, ...offset(a.pos, 180, km), alt, v, 180, 10], AMS, ACC, was);
  assert.equal(at(AMS, 0, 1, 0, 0), 'taxi-out'); assert.equal(at(AMS, 0, 2, 5, 75, 'taxi-out'), 'taxi-out'); assert.equal(at(AMS, 0, 4, 400, 85, 'taxi-out'), 'climb'); assert.equal(at(AMS, 0, 40, 4000, 180), 'climb'); assert.equal(at(AMS, 0, 90, 8000, 220), 'cruise');
  assert.equal(at(AMS, 0, 63, 6000, 200, 'climb'), 'climb'); assert.equal(at(ACC, 0, 60, 3000, 140), 'approach'); assert.equal(at(ACC, 0, 6, 350, 72), 'approach'); assert.equal(at(ACC, 0, 1, 65, 50), 'taxi-in'); assert.equal(at(ACC, 0, 1, null, 5), 'taxi-in');
  assert.equal(at(AMS, 0, 25, 0, 30), null); assert.equal(at(AMS, 0, 400, null, 0), null); assert.equal(at(AMS, 0, 1, null, null), 'taxi-out'); });
test('takeoff names the runway and its direction, on every Schiphol and Accra runway', () => {
  for (const [a, m] of [[AMS, map('EHAM')], [ACC, map('DGAA')]]) for (const id of m.runways.flatMap(r => r.ids)) for (const side of [-30, 0, 30]) {
    assert.deepEqual(runwayUsed(m, a, run(a, m, id, { from: 100, to: 1600, v: 60, side }), 'dep'), { ids: [id], stage: 'used', t: run(a, m, id, { from: 100, to: 1600, v: 60 }).at(-1)[0] });
    // GPS switched on only after lift-off.
    assert.deepEqual(runwayUsed(m, a, run(a, m, id, { from: 3600, to: 6000, v: 85, side, alt: at => at * .08 }), 'dep')?.ids, [id]); } });
test('waiting on the runway counts as lined up, crossing or backtracking does not', () => {
  const m = map('DGAA'), on = o => runwayUsed(m, ACC, run(ACC, m, '03', o), 'dep'); assert.deepEqual(on({ from: 60, to: 90, v: 2, step: 15 }), { ids: ['03'], stage: 'lined', t: T + 15000 });
  assert.equal(runwayUsed(m, ACC, run(ACC, m, '21', { from: 1700, to: 3000, v: 8 }), 'dep'), null); const c = run(ACC, m, '03', { from: 100, to: 130, v: 6, step: 15 }).map(p => { p[5] = 115; return p; }); assert.equal(runwayUsed(m, ACC, c, 'dep'), null); });
test('landing: seen on approach, settled on touchdown', () => {
  for (const [a, m] of [[AMS, map('EHAM')], [ACC, map('DGAA')]]) for (const id of m.runways.flatMap(r => r.ids)) {
    const fly = run(a, m, id, { from: -14000, to: -2000, v: 75, step: 200, alt: at => -at * .052 }); assert.deepEqual([runwayUsed(m, a, fly, 'arr')?.ids, runwayUsed(m, a, fly, 'arr')?.stage], [[id], 'approach']);
    const down = [...fly, ...run(a, m, id, { from: 400, to: 1500, v: 50, t: fly.at(-1)[0] + 3e4 })]; assert.deepEqual([runwayUsed(m, a, down, 'arr').ids, runwayUsed(m, a, down, 'arr').stage], [[id], 'used']);
    // Still known after the taxi in.
    const far = [...down, [down.at(-1)[0] + 6e5, ...a.pos, a.elev * .3048, 5, 200, 10]]; assert.equal(runwayUsed(m, a, far, 'arr').ids[0], id); } });
test('a runway only flown towards is forgotten after turning away', () => { const m = map('DGAA'), fly = run(ACC, m, '03', { from: -9000, to: -3000, v: 75, alt: at => -at * .052 }), [lat, lon] = offset(ACC.pos, 90, 12); assert.equal(runwayUsed(m, ACC, [...fly, [fly.at(-1)[0] + 12e4, lat, lon, 900, 90, 90, 10]], 'arr'), null); });
test('close parallel runways are told apart', () => { const a = ap('KSFO'), m = map('KSFO'); for (const id of ['28L', '28R', '1L', '1R']) { assert.deepEqual(runwayUsed(m, a, run(a, m, id, { from: 100, to: 1500, v: 60 }), 'dep').ids, [id]); assert.deepEqual(runwayUsed(m, a, run(a, m, id, { from: -12000, to: -2000, v: 72, alt: at => -at * .052 }), 'arr').ids, [id]); } });
test('without a map, parallel runways stay a choice', () => assert.deepEqual(runwayUsed(null, AMS, run(AMS, map('EHAM'), '36C', { from: 100, to: 1600, v: 60 }), 'dep').ids.sort(), ['36C', '36L', '36R']));
test('no trail, or a trail elsewhere, gives nothing', () => { assert.equal(runwayUsed(null, AMS, [], 'dep'), null); assert.equal(runwayUsed(map('EHAM'), AMS, [[T, 10, 10, 9000, 250, 90, 10]], 'dep'), null); });
test('the GPS log folds repeats, shows gaps and holds no position', () => {
  const l = []; jot(l, 'start', T); for (let i = 0; i < 500; i++) jot(l, 'error', T + i * 5000, { d: 'unknown' }); assert.equal(l.length, 2); assert.equal(l[1].n, 500); assert.equal(l[1].to, T + 499 * 5000);
  const t = T + 3e6; for (let i = 0; i < 600; i++) { jot(l, 'fix', t + i * 1000, { acc: 10 + i % 5 }); if (i % 3 === 0) jot(l, 'coarse', t + i * 1000, { acc: 900 }); } assert.equal(l.length, 4); assert.deepEqual([l[2].best, l[2].worst, l[2].n], [10, 14, 600]);
  jot(l, 'fix', t + 9e5, { acc: 12 }); assert.equal(l.length, 5); jot(l, 'hide', t + 9e5); jot(l, 'show', t + 91e4); jot(l, 'fix', t + 91e4, { acc: 8 }); assert.equal(l.length, 8);
  const lines = logLines(l); assert.equal(lines[0][0], '2026-12-23 13:30:00Z'); assert.match(lines[1].join(' '), /^13:30:00–14:11:35Z Phone could not get a position, 500 times: unknown$/); assert.match(lines[2][1], /600 readings, accurate to 10 to 14 m/); for (const e of l) assert.ok(!('lat' in e) && !Array.isArray(e.d)); });
test('the GPS log stays small', () => { const l = []; for (let i = 0; i < 2000; i++) jot(l, i % 2 ? 'hide' : 'show', T + i * 1000); assert.equal(l.length, 400); assert.equal(l.at(-1).t, T + 1999e3); });
