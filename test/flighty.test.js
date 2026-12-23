import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { parseFlighty } from '../public/js/flighty.js';
const table = { icao: new Map(), iata: new Map() };
for (const [icao, iata, , city, , lat, lon, , tz, rwy] of JSON.parse(fs.readFileSync(new URL('../public/data/airports.json', import.meta.url)))) { const o = { icao, iata, city, pos: [lat, lon], tz, rwy }; table.icao.set(icao, o); if (!table.iata.has(iata) || rwy.length > table.iata.get(iata).rwy.length) table.iata.set(iata, o); }
const read = t => parseFlighty(t, table), utc = (...x) => Date.UTC(...x);
const KLM = `KLM 984 on 23 Dec 2026

London to Amsterdam
↗ 10:00 GMT+0 LCY (On Time)
↘ 12:05 CET AMS (On Time)

Flight length 1 hr, 5 min

Arriving at Terminal Main • Gate A8 at 12:05 CET

Updates: https://live.flighty.app/00000000-0000-4000-8000-000000000000`;
const msg = (head, dep, arr, len = '') => `${head}\n\nA to B\n↗ ${dep}\n↘ ${arr}\n\n${len}`;

test('Flighty message', () => { const [f, ...rest] = read(KLM); assert.equal(rest.length, 0);
  assert.equal(f.number, 'KL984'); assert.equal(f.airline.icao, 'KLM'); assert.equal(f.date, '2026-12-23'); assert.equal(f.source, 'flighty'); assert.equal(f.status, 'Unknown');
  assert.equal(f.dep.icao, 'EGLC'); assert.equal(f.dep.sched, utc(2026, 11, 23, 10)); assert.ok(!('gate' in f.dep));
  assert.equal(f.arr.icao, 'EHAM'); assert.equal(f.arr.sched, utc(2026, 11, 23, 11, 5)); assert.equal(f.arr.terminal, 'Main'); assert.equal(f.arr.gate, 'A8');
  assert.deepEqual(f.flighty, { dep: 'On Time', arr: 'On Time', link: 'https://live.flighty.app/00000000-0000-4000-8000-000000000000' }); });
test('Flighty: arrival day comes from the flight length, or the first that fits', () => {
  for (const len of ['Flight length 7 hr', '']) assert.equal(read(msg('British Airways 178 on Dec 22, 2026', '6:00\u202fPM EST JFK (On Time)', '6:00\u202fAM GMT LHR (On Time)', len))[0].arr.sched, utc(2026, 11, 23, 6));
  // Westbound over the date line lands before it left, by the clock.
  assert.equal(read(msg('ANA 106 on 23 Dec 2026', '00:05 GMT+9 HND', '17:00 PST LAX', 'Flight length 9 hr, 55 min'))[0].arr.sched, utc(2026, 11, 23, 1)); });
test('Flighty: summer time and half-hour zones', () => { const [f] = read(msg('Air India 112 on 1 Jul 2026', '20:35 BST LHR', '10:05 GMT+5:30 DEL', 'Flight length 9 hr')); assert.equal(f.dep.sched, utc(2026, 6, 1, 19, 35)); assert.equal(f.arr.sched, utc(2026, 6, 2, 4, 35)); });
test('Flighty: several at once, cancelled, and an unknown airline', () => { const r = read(`${KLM}\n\n${msg('Tiny Air 12 on 24 Dec 2026', '09:00 CET AMS (Cancelled)', '09:10 GMT LCY (Cancelled)')}`); assert.equal(r.length, 2); assert.equal(r[1].number, 'Tiny Air 12'); assert.equal(r[1].airline.name, 'Tiny Air'); assert.equal(r[1].status, 'Canceled'); });
test('Flighty: airline names and codes', () => { for (const [n, want] of [['Delta 1', 'DL1'], ['easyJet 8001', 'U28001'], ['U2 8001', 'U28001'], ['Swiss 316', 'LX316'], ['Air China 855', 'CA855'], ['China Airlines 5', 'CI5']]) assert.equal(read(msg(`${n} on 23 Dec 2026`, '10:00 GMT LCY', '12:05 CET AMS'))[0].number, want, n); });
test('Flighty: unreadable text is refused in plain words', () => {
  assert.throws(() => read('hello'), /does not look like/); assert.throws(() => read('KLM 984 on 23 Dec 2026'), /lines are missing/);
  assert.throws(() => read(KLM.replace('23 Dec', '31 Feb')), /date/); assert.throws(() => read(KLM.replace('LCY', 'QQQ')), /QQQ/); assert.throws(() => read(KLM.replace('1 hr, 5 min', '9 hr')), /do not fit/); });
test('Flighty: a gate not given yet is left out', () => { const [f] = read(KLM.replace('Gate A8', 'Gate --')); assert.ok(!('gate' in f.arr)); assert.equal(f.arr.terminal, 'Main'); });
