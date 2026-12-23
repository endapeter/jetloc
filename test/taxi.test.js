import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { readMap, findGate, pickGate, knownGate, closedTaxiways, taxiRoute } from '../public/js/taxi.js';
const pack = p => p.flatMap((q, i) => i ? [q[0] - p[i - 1][0], q[1] - p[i - 1][1]] : q);
// One runway along y = 0 with exits at both ends and two in the middle, joined by parallel taxiways A and B. Gates sit to the south.
const xs = [0, 1000, 2000, 3000], tw = (ref, p, lane = 0) => [ref, lane, pack(p)];
const make = (more = {}) => readMap({ r: [['09', '27', 45, pack(xs.map(x => [x, 0]))]], a: [], b: [],
  t: [tw('A', xs.map(x => [x, 200])), tw('B', [0, 1000, 1500, 2000, 3000].map(x => [x, 300])), ...xs.map((x, i) => tw(`N${i + 1}`, [[x, 0], [x, 200], [x, 300]])), tw('', [[1500, 300], [1500, 450]], 1)], g: [['D7', 1500, 500, '1'], ['12', 1500, 500, '1'], ['12', 2500, 500, '2']], ...more });
const map = make(), D7 = map.gates[0];

test('departure goes to the start of the runway', () => {
  const w = taxiRoute(map, { gate: D7, runway: '09', kind: 'dep' }), e = taxiRoute(map, { gate: D7, runway: '27', kind: 'dep' });
  assert.deepEqual(w.pts.at(-1), [0, 0]); assert.deepEqual(e.pts.at(-1), [3000, 0]); assert.equal(w.names.at(-1), 'N1'); assert.equal(e.names.at(-1), 'N4'); assert.deepEqual(w.along, []); assert.ok(w.metres > 1700 && w.metres < 2200); });
test('arrival rolls out before it leaves the runway', () => {
  const r = taxiRoute(map, { gate: D7, runway: '09', kind: 'arr' }); assert.deepEqual(r.pts[0], [2000, 0]); assert.equal(r.names[0], 'N3'); assert.deepEqual(r.stand[0], [1500, 500]);
  assert.deepEqual(taxiRoute(map, { gate: D7, runway: '27', kind: 'arr' }).pts[0], [1000, 0]); });
test('closed taxiways are avoided when there is another way, and named when there is not', () => {
  const r = taxiRoute(map, { gate: D7, runway: '09', kind: 'dep', closed: new Set(['B']) }), only = taxiRoute(map, { gate: D7, runway: '09', kind: 'dep', closed: new Set(['N1', 'N2', 'N3', 'N4']) });
  assert.ok(taxiRoute(map, { gate: D7, runway: '09', kind: 'dep' }).closed.length === 0); assert.ok(r); assert.ok(only.closed.length); });
test('another runway is crossed and reported, never followed', () => {
  const m = make({ r: [['09', '27', 45, pack(xs.map(x => [x, 0]))], ['18', '36', 45, pack([[1000, -900], [1000, 200], [1000, 300], [1000, 1400]])]] }), r = taxiRoute(m, { gate: D7, runway: '09', kind: 'dep' });
  assert.deepEqual(r.crosses, ['18/36']); assert.deepEqual(r.along, []); });
test('no route without a connection', () => { const m = make({ t: [tw('A', [[1400, 450], [1600, 450]])] }); assert.equal(taxiRoute(m, { gate: D7, runway: '09', kind: 'dep' }), null); assert.equal(taxiRoute(map, { gate: null, runway: '09', kind: 'dep' }), null); assert.equal(taxiRoute(map, { gate: D7, runway: '18', kind: 'dep' }), null); });
test('gate names', () => {
  assert.equal(findGate(map, 'd07', null).gate, D7); assert.equal(findGate(map, '12', null).options.length, 2); assert.equal(findGate(map, '12', 'Terminal 2').gate.x, 2500);
  const near = findGate(map, 'D9', null); assert.equal(near.gate, D7); assert.ok(near.near); assert.equal(findGate(map, 'Z99', null).gate, null); assert.equal(findGate(map, '', null).gate, null);
  const us = make({ g: [['12', 0, 500, 'B'], ['12', 2000, 500, 'C']] }); assert.equal(findGate(us, 'C12', null).gate.x, 2000); });
test('a flight with no gate yet gives no gate, not an error', () => {
  for (const gate of [undefined, null, '', '--']) { assert.equal(knownGate(gate), null); assert.equal(pickGate(map, { gate }, undefined).gate, null); assert.deepEqual(pickGate(map, { gate }, undefined).options, []); }
  assert.equal(pickGate(map, { gate: '12' }, { name: '12', x: 2500, y: 500 }).gate.x, 2500); assert.equal(pickGate(map, { gate: 'D7' }, { name: '12', x: 2500, y: 500 }).gate, D7); });
test('closures are read only when a whole taxiway is shut', () => {
  const c = raw => [...closedTaxiways([{ raw }])];
  assert.deepEqual(c('!JFK 12/345 JFK TWY B CLSD 2612201200-2612301200'), ['B']); assert.deepEqual(c('E) TWY A, B AND N5 CLOSED DUE WIP'), ['A', 'B', 'N5']);
  assert.deepEqual(c('E) TWY A CLSD BTN TWY B AND TWY C'), []); assert.deepEqual(c('E) TWY A BTN B AND C CLSD'), []); assert.deepEqual(c('E) RWY 09/27 CLSD'), []); });
test('a long list of taxiways is read quickly', () => {
  const refs = Array.from({ length: 60 }, (_, i) => 'ABCDEFGH'[i >> 3] + 'ABCDEFGH'[i % 8]), t = performance.now(), read = tail => closedTaxiways([{ raw: `E) TWY ${refs.join(', ')} ${tail}` }]);
  assert.equal(read('LGT U/S').size, 0); assert.equal(read('CLSD').size, 60); assert.equal(closedTaxiways([{ raw: `TWY ${'A'.repeat(5000)}` }]).size, 0); assert.ok(performance.now() - t < 200); });
test('real maps: Schiphol, Heathrow and JFK', () => {
  const read = i => readMap(JSON.parse(fs.readFileSync(new URL(`../public/data/layouts/${i}.json`, import.meta.url)))), ams = read('EHAM'), lhr = read('EGLL'), jfk = read('KJFK');
  assert.equal(ams.runways.length, 6); const r = taxiRoute(ams, { gate: findGate(ams, 'D7', null).gate, runway: '24', kind: 'dep' }); assert.ok(r && !r.along.length && r.metres < 6000 && r.names.length);
  assert.equal(findGate(lhr, 'B32', null).options.length, 2); assert.equal(findGate(lhr, 'B32', '5').gate.term, '5B'); assert.equal(findGate(jfk, '3', '4').gate?.term ?? '4', '4');
  for (const [m, ends] of [[ams, ['24', '18R', '36L', '06']], [lhr, ['09L', '27R', '09R', '27L']], [jfk, ['04L', '22R', '13R', '31L']]]) for (const g of m.gates.filter((_, i) => i % 9 === 0)) for (const runway of ends) assert.ok(taxiRoute(m, { gate: g, runway, kind: 'dep' }) && taxiRoute(m, { gate: g, runway, kind: 'arr' })); });
