import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { connections, possible, tripOf, steps, plan, walkBetween } from '../public/js/connect.js';
const ports = new Map(); for (const [icao, iata, name, city, cc, lat, lon, elev, tz, rwy] of JSON.parse(fs.readFileSync(new URL('../public/data/airports.json', import.meta.url)))) if (!ports.has(iata) || rwy.length > ports.get(iata).rwy.length) ports.set(iata, { icao, iata, name, city, cc, pos: [lat, lon], elev, tz, rwy });
const M = 6e4, H = 36e5, T0 = Date.UTC(2026, 11, 23, 10), at = f => [ports.get(f.dep.iata), ports.get(f.arr.iata)];
const fly = (from, to, dep, len, more = {}) => ({ id: `${from}${to}${dep}`, status: 'Unknown', dep: { iata: from, sched: T0 + dep * H }, arr: { iata: to, sched: T0 + (dep + len) * H }, ...more });
const ids = l => connections(l, at).map(c => c.id), keys = (a, b, bags) => { const p = fly(a[0], a[1], 0, 2), n = fly(b[0], b[1], 4, 2); if (bags) n.conn = { [p.id]: { bags } }; return steps(connections([p, n], at)[0]).map(s => s.key).join(' '); };

test('connections: found in any order, and chained into a trip', () => {
  const a = fly('LCY', 'AMS', 0, 1), b = fly('AMS', 'ACC', 3, 7), c = fly('ACC', 'LOS', 12, 1), l = [c, a, b], found = connections(l, at);
  assert.deepEqual(found.map(x => x.hub.iata), ['AMS', 'ACC']); assert.equal(found[0].gap, 2 * H); assert.deepEqual(tripOf(c, found), [a, b, c]); });
test('connections: a visit, a long stay and unrelated flights are not', () => {
  assert.deepEqual(ids([fly('LCY', 'AMS', 0, 1), fly('AMS', 'LCY', 8, 1)]), []); assert.equal(ids([fly('LCY', 'AMS', 0, 1), fly('AMS', 'LCY', 2, 1)]).length, 1);
  assert.deepEqual(ids([fly('LCY', 'AMS', 0, 1), fly('AMS', 'JFK', 26, 8)]), []); assert.deepEqual(ids([fly('LCY', 'AMS', 0, 1), fly('CDG', 'JFK', 3, 8)]), []);
  assert.deepEqual(ids([fly('LCY', 'AMS', 0, 1), fly('AMS', 'JFK', 3, 8, { sample: true })]), []); });
test('connections: another airport in the same city counts', () => { const [c] = connections([fly('JFK', 'LHR', 0, 7), fly('LGW', 'NCE', 12, 2)], at); assert.equal(c.swap, true); assert.ok(steps(c).some(s => s.key === 'transfer' && s.min >= 45)); });
test('connections: a late first flight keeps its link, until a replacement is added', () => {
  const a = fly('LCY', 'AMS', 0, 1), b = fly('AMS', 'JFK', 2, 8), later = fly('AMS', 'JFK', 6, 8); a.arr.revised = T0 + 2.5 * H;
  const [c] = connections([a, b], at); assert.equal(c.next, b); assert.equal(plan(c, T0).state, 'lost'); assert.equal(connections([a, b, later], at)[0].next, later); });
test('connections: the user can say no, and yes', () => {
  const a = fly('LCY', 'AMS', 0, 1), b = fly('AMS', 'JFK', 3, 8, { conn: { LCYAMS0: { off: true } } }); assert.deepEqual(ids([a, b]), []); assert.equal(possible([a, b], at).length, 1);
  assert.equal(ids([a, fly('AMS', 'LCY', 8, 1, { conn: { LCYAMS0: { on: true } } })]).length, 1); });
test('steps: borders, bags and security', () => {
  assert.equal(keys(['MAD', 'AMS'], ['AMS', 'OSL']), 'off walk'); assert.equal(keys(['LCY', 'AMS'], ['AMS', 'OSL']), 'off passport walk'); assert.equal(keys(['LCY', 'AMS'], ['AMS', 'ACC']), 'off walk');
  assert.equal(keys(['OSL', 'AMS'], ['AMS', 'JFK']), 'off exit walk'); assert.equal(keys(['ACC', 'AMS'], ['AMS', 'JFK']), 'off security walk');
  assert.equal(keys(['LHR', 'JFK'], ['JFK', 'BOS']), 'off passport bags security walk'); assert.equal(keys(['LHR', 'JFK'], ['JFK', 'BOS'], 'cabin'), 'off passport security walk'); assert.equal(keys(['DUB', 'JFK'], ['JFK', 'BOS']), 'off walk');
  assert.equal(keys(['JFK', 'LHR'], ['LHR', 'AMS']), 'off security walk'); assert.equal(keys(['JFK', 'LHR'], ['LHR', 'EDI']), 'off passport security walk'); assert.equal(keys(['AMS', 'DUB'], ['DUB', 'JFK']), 'off clear walk');
  assert.equal(keys(['BOS', 'JFK'], ['JFK', 'LHR']), 'off walk'); assert.equal(keys(['LCY', 'AMS'], ['AMS', 'ACC'], 'recheck'), 'off passport bags drop security exit walk'); });
test('plan: spare time, latest starts and ticks', () => {
  const a = fly('LCY', 'AMS', 0, 1), b = fly('AMS', 'OSL', 3, 2), [c] = connections([a, b], at), p = plan(c, T0 - H), land = T0 + H;
  assert.equal(p.phase, 'before'); assert.equal(p.need, 50 * M); assert.equal(p.spare, 55 * M); assert.equal(p.state, 'fine'); assert.equal(p.steps[0].by, land + 55 * M); assert.equal(p.steps.at(-1).by, p.closes - 15 * M);
  // Waiting eats the spare time, but not while people are still getting off.
  assert.equal(plan(c, land + 5 * M).spare, 55 * M); assert.equal(plan(c, land + 40 * M).spare, 25 * M); assert.equal(plan(c, land + 100 * M).state, 'risky'); assert.equal(plan(c, land + 110 * M).state, 'lost'); assert.equal(plan(c, T0 + 3 * H).phase, 'gone');
  b.conn = { [a.id]: { done: { off: 1, passport: 1 } } }; assert.equal(plan(c, land + 40 * M).spare, 50 * M); assert.equal(plan(c, land - 5 * M).phase, 'here'); });
test('plan: overnight and cancelled', () => { const a = fly('LCY', 'AMS', 9, 1), b = fly('AMS', 'OSL', 22, 2), [c] = connections([a, b], at); assert.equal(plan(c, T0).night, true); b.status = 'Canceled'; assert.equal(plan(connections([a, b], at)[0], T0).state, 'cancelled'); });
test('connections: the GPS arrival of the first flight moves the plan', () => {
  const a = fly('LCY', 'AMS', 0, 1), b = fly('AMS', 'JFK', 3, 8), [c] = connections([a, b], at), before = plan(c, T0).spare; a.arr.revised = T0 + 1.2 * H; a.arr.gps = { stage: 'flying', on: T0 + 1.4 * H, t: T0 + 1.5 * H, at: T0 + H };
  const p = plan(connections([a, b], at)[0], T0); assert.equal(p.land, T0 + 1.5 * H); assert.equal(before - p.spare, .5 * H); });
test('walk between gates', () => { assert.deepEqual(walkBetween({ x: 0, y: 0 }, { x: 300, y: 400 }), { metres: 700, minutes: 10, apart: false });
  assert.equal(walkBetween({ x: 0, y: 0 }, { x: 300, y: 400 }, { taxiways: [{ lane: false, pts: [[0, 200], [300, 200]] }] }).minutes, 20); });
