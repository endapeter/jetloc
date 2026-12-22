import test from 'node:test'; import assert from 'node:assert/strict';
import { distance, along, sun, sideOf, inside } from '../public/js/geo.js';
import { zoned, dayOf, progress, sunStory, offsetHours, sigmetsOn, likelyRunways, windsAlong } from '../public/js/flight.js';
import { fromAeroDataBox, onRequestGet } from '../functions/api/flight.js';
const JFK = { icao: 'KJFK', iata: 'JFK', city: 'New York', pos: [40.6394, -73.7793], rwy: [['04L', '22R', 12079, 200, 31], ['13R', '31L', 14511, 200, 121]] }, LHR = { icao: 'EGLL', iata: 'LHR', city: 'London', pos: [51.4707, -.4599], rwy: [['09L', '27R', 12799, 164, 90], ['09R', '27L', 12001, 164, 90]] };
const t = (d, h, m = 0) => Date.UTC(2026, 11, d, h, m), F = { dep: { sched: t(22, 23) }, arr: { sched: t(23, 6) } };
test('great circle', () => { assert.ok(Math.abs(distance(JFK.pos, LHR.pos) - 5540) < 15); assert.ok(along(JFK.pos, LHR.pos, .5)[0] > 51); });
test('sun position', () => { const s = sun([51.48, 0], t(21, 12)); assert.ok(Math.abs(s.alt - 15.1) < .5); assert.ok(Math.abs(s.az - 180) < 2); assert.equal(sideOf(90, 180), 'right'); });
test('time zones', () => { assert.equal(zoned('2026-12-22', '18:00', 'America/New_York'), t(22, 23)); assert.equal(zoned('2026-07-01', '12:00', 'Europe/London'), Date.UTC(2026, 6, 1, 11)); assert.equal(dayOf(t(22, 23), 'Asia/Tokyo'), '2026-12-23'); assert.equal(offsetHours(t(1, 0), 'Asia/Kolkata'), 5.5); });
test('progress phases', () => { assert.equal(progress(F, t(22, 22)).phase, 'before'); assert.equal(progress(F, t(23, 2)).phase, 'airborne'); assert.equal(progress(F, t(23, 7)).phase, 'done'); });
test('daytime westbound flight has no sunset, eastbound evening meets sunrise', () => {
  assert.equal(sunStory({ dep: { sched: t(22, 11) }, arr: { sched: t(22, 19) } }, LHR, JFK).events.length, 0);
  const e = sunStory({ dep: { sched: t(23, 3) }, arr: { sched: t(23, 10) } }, JFK, LHR).events; assert.equal(e[0].kind, 'sunrise'); });
test('polygon across the date line', () => { const r = [[-10, 170], [10, 170], [10, -170], [-10, -170]]; assert.ok(inside([0, 179], r)); assert.ok(inside([0, -175], r)); assert.ok(!inside([0, 160], r)); });
test('SIGMET crossing', () => { const s = { coords: [[45, -50], [60, -50], [60, -30], [45, -30]], from: t(22, 20), to: t(23, 8) }; assert.ok(sigmetsOn({ ...F, hazards: { sigmets: [s] } }, JFK, LHR)[0].inTime); });
test('likely runway follows the wind', () => { const f = { ...F, wx: { fetched: t(22, 21), stations: { EGLL: { metars: [], taf: 'TAF EGLL 221702Z 2218/2324 26015KT 9999 FEW025' } } } }; assert.deepEqual(likelyRunways(f, LHR, t(23, 6), 'arr').ids, ['27R', '27L']); });
test('westerly jet is a tailwind eastbound', () => { const pts = Array.from({ length: 5 }, (_, i) => { const [lat, lon] = along(JFK.pos, LHR.pos, i / 4), a = v => Array(12).fill(v); return { lat, lon, time: Array.from({ length: 12 }, (_, h) => t(22, 22 + h)), levels: Object.fromEntries([300, 250, 200].map(l => [l, { spd: a(100), dir: a(260), temp: a(-50) }])) }; }); const w = windsAlong({ ...F, winds: { points: pts } }, JFK, LHR); assert.ok(w.avg > 60); assert.equal(w.pts[1].ride, 'smooth'); });
test('AeroDataBox mapping, both date styles', () => {
  const f = fromAeroDataBox({ number: 'BA 178', callSign: 'BAW178', status: 'Expected', codeshareStatus: 'IsOperator', aircraft: { reg: 'G-XWBA', modeS: '4076E8', model: 'Airbus A350-1000' }, airline: { name: 'British Airways', iata: 'BA' }, departure: { airport: { icao: 'KJFK', iata: 'JFK' }, scheduledTime: { utc: '2026-12-22 23:00Z', local: '2026-12-22 18:00-05:00' }, terminal: '8' }, arrival: { airport: { icao: 'EGLL' }, scheduledTime: { utc: '2026-12-23T06:00:00Z' } } });
  assert.equal(f.dep.sched, t(22, 23)); assert.equal(f.arr.sched, t(23, 6)); assert.equal(f.dep.terminal, '8'); assert.equal(f.aircraft.hex, '4076E8'); });
const call = (qs, env = {}, headers = {}) => onRequestGet({ request: new Request(`https://x.test/api/flight?${qs}`, { headers }), env, waitUntil() {} });
test('flight endpoint guards', async () => {
  assert.equal((await call('number=hello&date=2026-12-22')).status, 400); assert.equal((await call('number=BA178&date=nope')).status, 400);
  assert.equal((await call('number=BA178&date=2026-12-22', { AERODATABOX_KEY: 'k', APP_PASSCODE: 'pw' })).status, 401); assert.equal((await call('number=BA178&date=2026-12-22', { AERODATABOX_KEY: 'k', APP_PASSCODE: 'pw' }, { 'x-jetloc-passcode': 'pwpw' })).status, 401); });
test('flight endpoint uses key and passcode, and falls back when the schedule fails', async () => {
  const real = globalThis.fetch, seen = []; const adb = [{ number: 'BA 178', status: 'Expected', departure: { airport: { icao: 'KJFK' }, scheduledTime: { utc: '2026-12-22 23:00Z' } }, arrival: { airport: { icao: 'EGLL' } } }]; let status = 200;
  globalThis.fetch = async (u, o) => { seen.push([String(u), o?.headers]); return /aerodatabox/.test(u) ? new Response(status === 200 ? JSON.stringify(adb) : null, { status }) : Response.json({ response: { flightroute: { callsign_iata: 'BA178', origin: { icao_code: 'KJFK' }, destination: { icao_code: 'EGLL' } } } }); };
  try { const env = { AERODATABOX_KEY: 'k', APP_PASSCODE: 'pw' }, h = { 'x-jetloc-passcode': 'pw' }, a = await (await call('number=ba 178&date=2026-12-22', env, h)).json(); assert.equal(a.source, 'aerodatabox'); assert.match(seen[0][0], /\/flights\/Number\/BA178\/2026-12-22/); assert.equal(seen[0][1]['x-rapidapi-key'], 'k');
    for (status of [204, 429]) assert.equal((await (await call('number=BA178&date=2026-12-22', env, h)).json()).source, 'route'); } finally { globalThis.fetch = real; } });
import { atisRunways } from '../public/js/flight.js';
test('runways from D-ATIS', () => {
  const j = 'JFK ATIS INFO T 1951Z. 17006KT 10SM. APPROACH IN USE RNAV GPS Z RY 13L, RNAV GPS X RY 22L. DEPG RY 13R. NOTAMS, .. TWY B CLSD. APPROACH LGTS RY 04R OTS.';
  assert.deepEqual(atisRunways(j, 'arr'), ['13L', '22L']); assert.deepEqual(atisRunways(j, 'dep'), ['13R']);
  assert.deepEqual(atisRunways('SIMUL ILS APCHS IN USE, LNDG RWYS 8L, 9R AND 10. DEPG RWYS 8R, 9L.', 'arr'), ['08L', '09R', '10']);
  assert.deepEqual(atisRunways('LANDING RY 22L DEPG RY 22R.', 'dep'), ['22R']); });
import { onRequestGet as aircraft } from '../functions/api/aircraft.js';
test('aircraft details survive a refused position lookup', async () => {
  const real = globalThis.fetch; globalThis.fetch = async u => /adsb\.lol/.test(u) ? new Response('no', { status: 429 }) : Response.json({ response: { aircraft: { registration: 'G-XWBB', manufacturer: 'Airbus', type: 'A350 1041' } } });
  try { const j = await (await aircraft({ request: new Request('https://x.test/api/aircraft?reg=G-XWBB'), env: {}, waitUntil() {} })).json(); assert.equal(j.reachable, false); assert.equal(j.info.reg, 'G-XWBB'); assert.match(j.failed[0], /answered 429/); } finally { globalThis.fetch = real; } });

const aircraftWith = async (env, answer) => {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, o) => { if (/adsbdb/.test(u)) return Response.json({}); calls.push([new URL(u).hostname, o.headers['x-api-key']]); return answer(String(u)); };
  try { return { calls, body: await (await aircraft({ request: new Request('https://x.test/api/aircraft?reg=G-XWBB'), env, waitUntil() {} })).json() }; } finally { globalThis.fetch = real; }
};
const seenPlane = { r: 'G-XWBB', t: 'A35K', flight: 'BAW178  ', lat: 51, lon: -20, alt_baro: 37000, gs: 510, track: 80, seen_pos: 2 };
test('live position comes from the keyed source, and the key goes nowhere else', async () => {
  const hit = await aircraftWith({ FLYITALYADSB_KEY: 'k' }, () => Response.json({ ac: [seenPlane] }));
  assert.deepEqual(hit.calls, [['api.flyitalyadsb.com', 'k']]); assert.equal(hit.body.live.callsign, 'BAW178'); assert.equal(hit.body.live.alt, 37000); assert.equal(hit.body.reachable, true);
  const next = await aircraftWith({ FLYITALYADSB_KEY: 'k' }, u => /flyitaly/.test(u) ? new Response('no', { status: 429 }) : Response.json({ ac: [seenPlane] }));
  assert.deepEqual(next.calls, [['api.flyitalyadsb.com', 'k'], ['api.adsb.lol', undefined]]); assert.equal(next.body.live.lat, 51); assert.match(next.body.failed[0], /flyitalyadsb\.com answered 429/);
  assert.ok(!JSON.stringify(next.body).includes('"k"'));
});
test('an aircraft out of range is not reported as a failed lookup', async () => {
  const r = await aircraftWith({ FLYITALYADSB_KEY: 'k' }, u => /flyitaly/.test(u) ? Response.json({ error: 'not found', tried: ['G-XWBB'] }, { status: 404 }) : new Response('no', { status: 429 }));
  assert.equal(r.body.reachable, true); assert.equal(r.body.live, null);
  const lost = await aircraftWith({ FLYITALYADSB_KEY: 'k' }, u => new Response('<h1>404</h1>', { status: /flyitaly/.test(u) ? 404 : 429 }));
  assert.equal(lost.body.reachable, false);
  const none = await aircraftWith({}, () => new Response('no', { status: 429 }));
  assert.deepEqual(none.calls, [['api.adsb.lol', undefined]]); assert.equal(none.body.reachable, false);
});
test('a missing altitude stays missing instead of becoming zero', async () => {
  const { alt_baro, ...bare } = seenPlane, ask = p => aircraftWith({ FLYITALYADSB_KEY: 'k' }, () => Response.json({ ac: [p] }));
  assert.equal((await ask(bare)).body.live.alt, null); assert.equal((await ask({ ...bare, alt_geom: 36500 })).body.live.alt, 36500);
});
