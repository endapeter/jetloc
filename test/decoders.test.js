import test from 'node:test'; import assert from 'node:assert/strict';
import { decodeMETAR, decodeTAF, tafAt, runwayWinds, dayTime, decodeWeather, densityAltitude } from '../public/js/wx.js';
import { parseNotams, activeAt, expand } from '../public/js/notam.js';
const REF = Date.UTC(2026, 11, 22, 21);

test('US METAR with remarks', () => {
  const m = decodeMETAR('METAR KJFK 221951Z 16006KT 10SM BKN250 07/M03 A3029 RMK AO2 SLP257 T00721028 $', REF);
  assert.equal(m.icao, 'KJFK'); assert.equal(m.time, Date.UTC(2026, 11, 22, 19, 51)); assert.equal(m.dew, -3); assert.equal(m.cat, 'VFR');
  assert.equal(Math.round(m.qnh), 1026); assert.match(m.tokens.find(t => t.tok === 'SLP257').text, /1025\.7/); assert.match(m.tokens.find(t => t.tok === 'T00721028').text, /7\.2.*-2\.8/);
});
test('fractional visibility, RVR, freezing fog', () => {
  const m = decodeMETAR('SPECI KBOS 010254Z 00000KT 1 1/2SM R04R/2400V4000FT/U FZFG VV002 M02/M03 A2992', Date.UTC(2026, 0, 1, 3));
  assert.equal(m.visSM, 1.5); assert.equal(m.ceiling, 200); assert.equal(m.cat, 'LIFR'); assert.equal(m.wx[0].text, 'Freezing fog'); assert.equal(m.rvr[0].val, 2400); assert.ok(m.special);
});
test('ICAO METAR with MPS wind, CAVOK, trend kept separate', () => {
  const m = decodeMETAR('METAR UUEE 222100Z 24005G12MPS CAVOK M10/M12 Q1009 TEMPO 0800 SN BKN004', REF);
  assert.equal(m.wind.spd, 10); assert.equal(m.wind.gust, 23); assert.equal(m.cat, 'VFR'); assert.equal(m.wx, undefined);
});
test('weather phrases', () => {
  assert.equal(decodeWeather('+TSRAGR').text, 'Heavy thunderstorm with rain and hail'); assert.equal(decodeWeather('-SHRA').text, 'Light rain showers');
  assert.equal(decodeWeather('VCSH').text, 'Showers nearby'); assert.equal(decodeWeather('BCFG').text, 'Patches of fog'); assert.equal(decodeWeather('TS').text, 'Thunderstorm'); assert.equal(decodeWeather('BKN'), null);
});
test('month rollover', () => { assert.equal(dayTime(1, 3, 0, Date.UTC(2026, 11, 31, 22)), Date.UTC(2027, 0, 1, 3)); assert.equal(dayTime(31, 24, 0, Date.UTC(2026, 11, 31)), Date.UTC(2027, 0, 1)); });
test('TAF groups and overlays', () => {
  const t = decodeTAF('TAF EGLL 221702Z 2218/2324 24005KT 9999 FEW025 PROB30 2218/2224 8000 TEMPO 2304/2309 BKN008 PROB30 TEMPO 2305/2309 4000 -DZ BECMG 2310/2312 27015KT', REF);
  assert.equal(t.groups.length, 5); assert.equal(t.to, Date.UTC(2026, 11, 24)); assert.equal(t.groups[3].prob, '30');
  const at = tafAt(t, Date.UTC(2026, 11, 23, 6)); assert.equal(at.cat, 'VFR'); assert.equal(at.worst, 'IFR'); assert.equal(at.temporary.length, 2);
  assert.equal(tafAt(t, Date.UTC(2026, 11, 23, 13)).base.wind.spd, 15); assert.equal(tafAt(t, Date.UTC(2026, 11, 25)), null);
});
test('US TAF with FM groups', () => {
  const t = decodeTAF('TAF KJFK 221730Z 2218/2324 16008KT P6SM BKN250\n  FM230600 20012G20KT 3SM -RA OVC008 WS020/22045KT\n  FM231500 28010KT P6SM SKC', REF);
  assert.equal(t.groups[1].to, t.groups[2].from); assert.equal(tafAt(t, Date.UTC(2026, 11, 23, 8)).cat, 'IFR'); assert.ok(t.tokens.every(x => x.text !== 'Not recognised'));
});
test('runway winds', () => { const r = runwayWinds([['09L', '27R', 12799, 164, 90]], { dir: 240, spd: 20 }); assert.equal(r[0].id, '27R'); assert.equal(r[0].head, 17); assert.equal(r[0].cross, 10); assert.equal(r[0].from, 'left'); });
test('density altitude', () => assert.ok(Math.abs(densityAltitude(5000, 30, 1013.25) - 7960) < 80));

const PASTE = `A1234/26 NOTAMN
Q) EGTT/QMRLC/IV/NBO/A/000/999/5129N00028W005
A) EGLL B) 2612222300 C) 2612230500
D) 2300-0500
E) RWY 09L/27R CLSD DUE WIP

A1300/26 NOTAMR A1200/26
Q) EGTT/QICAS/I/NBO/A/000/999/5129N00028W005
A) EGLL B) 2612200600 C) 2612281800 EST
E) ILS RWY 27L U/S

A1301/26 NOTAMC A1111/26 Q) EGTT/QMXLC/IV/M/A/000/999/5129N00028W005 A) EGLL B) 2612211200 E) TWY B OPN

!JFK 12/345 JFK TWY B CLSD BTN TWY KA AND TWY KB 2612221200-2612302359
!JFK 12/346 JFK RWY 04L/22R CLSD EXC TAX 2612221200-PERM
!JFK 12/347 JFK OBST CRANE (ASN 2026-AEA-1) 404005N0734600W (1NM NE JFK) 200FT (190FT AGL) LGTD 2612011200-2701312359`;
test('NOTAM split and decode', () => {
  const n = parseNotams(PASTE); assert.equal(n.length, 6);
  assert.equal(n[0].title, 'Runway 09L/27R closed'); assert.equal(n[0].sev, 3); assert.equal(n[0].sched, '2300-0500'); assert.deepEqual(n[0].runways, ['09L', '27R']);
  assert.ok(activeAt(n[0], Date.UTC(2026, 11, 23, 1))); assert.ok(!activeAt(n[0], Date.UTC(2026, 11, 23, 6)));
  assert.equal(n[1].title, 'ILS out of service'); assert.equal(n[1].cat, 'approach'); assert.ok(n[1].est); assert.equal(n[1].text, 'ILS RWY 27L U/S');
  assert.equal(n[2].sev, 0); assert.match(n[2].title, /A1111\/26/);
  assert.equal(n[3].cat, 'taxiway'); assert.equal(n[3].icao, 'JFK'); assert.equal(n[3].plain, 'Taxiway B closed between taxiway KA and taxiway KB');
  assert.equal(n[4].sev, 2); assert.equal(n[4].to, Infinity); assert.equal(n[5].cat, 'obstacle');
});
test('garbage is not a NOTAM', () => { assert.deepEqual(parseNotams('hello there, nothing to see'), []); assert.equal(expand('TWY S CLSD'), 'taxiway S closed'); });
