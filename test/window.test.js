import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { readSeat, aisles, seatSide, sunBySide, sights } from '../public/js/window.js';
import { abeam, offset, along, distance } from '../public/js/geo.js';
import { marginNotes } from '../public/js/flight.js';
const json = f => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}.json`, import.meta.url)));
const DATA = json('sights'), LAND = json('land').map(s => { const o = []; for (let i = 0; i < s.length; i += 2) o.push(s[i + 1], s[i]); return o; });
const PORT = new Map(json('airports').filter(r => r[9].length).map(r => [r[1], { icao: r[0], iata: r[1], city: r[3], pos: [r[5], r[6]], rwy: r[9] }]));
const trip = (from, to, start, hours) => { const t = Date.parse(start); return [{ dep: { sched: t }, arr: { sched: t + hours * 36e5 } }, PORT.get(from), PORT.get(to)]; };
const names = (t, side) => sights(DATA, LAND, ...t, side).map(x => x.name);

test('seats are read however they are typed', () => {
  for (const x of ['14A', '14a', ' 14 A', 'Seat 14A', '014A', 'A14']) assert.equal(readSeat(x)?.seat, '14A', x);
  assert.equal(readSeat('k').letter, 'K'); for (const x of ['', null, undefined, '14', '14I', 'window', '<b>', 'A8 gate']) assert.equal(readSeat(x), null, String(x)); });
test('one aisle or two', () => {
  for (const x of ['Boeing 737-800', '737NG 8K2/W', 'Airbus A320', 'A321-271NX', 'B38M', 'E190', 'Embraer 190', 'ATR 72-600', 'A220-300', 'Boeing 757-200']) assert.equal(aisles(x), 1, x);
  for (const x of ['Airbus A350-1000', 'A350 1041', 'A330-900N', 'B77W', 'B789', '777 236ER', 'Boeing 787-10', 'A388', 'A332']) assert.equal(aisles(x), 2, x);
  assert.equal(aisles(undefined), null); assert.equal(aisles('Mystery'), null); });
test('side from the seat letter, asking when it cannot tell', () => {
  const side = (seat, model, more) => seatSide({ seat, aircraft: model && { model }, ...more });
  assert.equal(side('14A').side, 'left'); assert.equal(side('14K').side, 'right');
  assert.equal(side('14F').side, null); assert.equal(side('14F').middle, false);
  assert.equal(side('14F', 'Airbus A320').side, 'right'); assert.equal(side('14F', 'Airbus A350-900').side, null); assert.equal(side('14F', 'Airbus A350-900').middle, true);
  assert.equal(side('14A', null, { side: 'right', sideFor: '14A' }).side, 'right'); assert.equal(side('15A', null, { side: 'right', sideFor: '14A' }).side, 'left'); assert.equal(seatSide({}).side, null); assert.equal(seatSide({ side: 'left' }).side, 'left'); assert.equal(seatSide({ side: '<x>' }).side, null); });
test('points beside a path', () => {
  const p = [0, 0], q = [0, 20], right = abeam(p, q, [-1, 10]), left = abeam(p, q, [1, 10]);
  assert.ok(Math.abs(right.off - 111.2) < 1 && Math.abs(left.off + 111.2) < 1); assert.ok(Math.abs(right.along - 1112) < 5); assert.ok(abeam(p, q, [0, -5]).along < 0);
  assert.ok(Math.abs(distance([51, 179.5], offset([51, 179.5], 90, 100)) - 100) < .01); });
test('heading south in the afternoon, the sun and sunset are on the right', () => {
  const s = sunBySide(...trip('AMS', 'ACC', '2026-12-23T13:30Z', 6.7)); assert.deepEqual(s.events.map(e => [e.kind, e.side]), [['sunset', 'right']]); assert.ok(s.spans.every(x => x.side === 'right')); });
test('no sun at all on a winter night', () => { const s = sunBySide(...trip('JFK', 'LHR', '2026-12-23T23:00Z', 6.9)); assert.equal(s.events.length, 0); assert.equal(s.spans.length, 0); assert.equal(s.day, 0); });
test('sights are on the proper side, in order, and near the path', () => {
  const t = trip('GVA', 'FCO', '2026-06-10T10:00Z', 1.5); assert.ok(names(t, 'right').includes('Corsica')); assert.ok(!names(t, 'left').includes('Corsica')); assert.ok(names(t, 'left').includes('Alps'));
  const back = trip('FCO', 'GVA', '2026-06-10T10:00Z', 1.5); assert.ok(names(back, 'left').includes('Corsica')); assert.ok(!names(back, 'right').includes('Corsica'));
  for (const [a, b] of [['LHR', 'LAX'], ['HND', 'LAX'], ['AKL', 'SCL'], ['LHR', 'SIN'], ['LCY', 'AMS']]) for (const side of ['left', 'right']) { const l = sights(DATA, LAND, ...trip(a, b, '2026-06-10T10:00Z', 10), side); assert.ok(l.every((x, i) => !i || x.t >= l[i - 1].t)); assert.ok(l.length <= 14); } });
test('nothing from the far side of the world, even near the date line', () => {
  const l = names(trip('LHR', 'LAX', '2026-06-10T12:00Z', 11), 'left'); assert.ok(l.includes('Greenland')); assert.ok(!l.some(n => /Bering|Altai|Balkhash/.test(n)));
  assert.ok(!names(trip('HND', 'LAX', '2026-06-10T01:00Z', 10), 'left').some(n => /Alps|Black Sea|Caucasus/.test(n))); });
test('after dark only city lights are offered', () => { const l = sights(DATA, LAND, ...trip('CDG', 'ATH', '2026-12-23T20:00Z', 3.2), 'left'); assert.ok(l.length); assert.ok(l.every(x => x.kind === 'city' && x.dark)); });
test('margin notes speak to the seat, and still work without one', () => {
  const [f, d, a] = trip('AMS', 'ACC', '2026-12-23T13:30Z', 6.7), say = side => marginNotes(f, d, a, f.dep.sched - 36e5, { dur: () => 'x', side }).map(n => n.text).join(' ');
  assert.match(say('right'), /Sunset .* on your side/); assert.match(say('left'), /other side of the cabin/); assert.match(say(null), /right-hand windows/); });
