import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { tr, mark, setLang } from '../public/js/i18n.js';
import { ZH } from '../public/js/zh.js';
import * as wx from '../public/js/wx.js';
import * as notam from '../public/js/notam.js';
import { marginNotes } from '../public/js/flight.js';
import { steps } from '../public/js/connect.js';

const inChinese = async fn => { const f = globalThis.fetch; globalThis.fetch = async () => ({ ok: false }); await setLang('zh'); try { return await fn(); } finally { await setLang('en'); globalThis.fetch = f; } };
/** The keys of every tr`` and mark`` in a script. Templates can hold others. */
function keysIn(src) {
  const out = []; const read = at => { let key = '', n = 0, i = at; for (; src[i] !== '`'; i++) { if (src[i] === '\\') key += src[++i]; else if (src[i] === '$' && src[i + 1] === '{') { key += `{${n++}}`; i = code(i + 2); } else key += src[i]; } return [key, i]; };
  const code = i => { for (let depth = 0; ; i++) { const c = src[i]; if (c === '`') i = read(i + 1)[1]; else if (c === "'") { while (src[++i] !== "'") if (src[i] === '\\') i++; } else if (c === '{') depth++; else if (c === '}' && !depth--) return i; } };
  for (const m of src.matchAll(/\b(?:tr|mark)`/g)) out.push(read(m.index + m[0].length)[0]); return out;
}
const files = fs.readdirSync('public/js').filter(f => !/^(zh|i18n)\.js$/.test(f)), used = new Set(files.flatMap(f => keysIn(fs.readFileSync(`public/js/${f}`, 'utf8'))));
// Words that the logic passes on and a page then translates.
const passed = ['left', 'right', 'ahead', 'behind', 'below', 'report', 'forecast'], all = [...used, ...wx.PHRASES, ...notam.PHRASES, ...passed];

test('every phrase has a Chinese translation, and none is left over', () => {
  assert.ok(used.size > 800); assert.deepEqual(all.filter(k => !(k in ZH)), []); const known = new Set(all); assert.deepEqual(Object.keys(ZH).filter(k => !known.has(k)), []);
});
test('translations use only values that the phrase has', () => { for (const [k, z] of Object.entries(ZH)) for (const p of z.match(/\{\d+\}/g) ?? []) assert.ok(k.includes(p), `${k}: ${p}`); });
test('the font has every character in use', () => {
  const have = new Set(fs.readFileSync('scripts/zh-chars.txt', 'utf8')), text = fs.readFileSync('public/js/zh.js', 'utf8') + fs.readFileSync('public/js/app.js', 'utf8') + fs.readFileSync('public/js/boot.js', 'utf8') + fs.readFileSync('public/data/names-zh.json', 'utf8');
  assert.deepEqual([...new Set(text)].filter(c => /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(c) && !have.has(c)), []);
});
test('English stays as written, and Chinese puts the values in place', async () => {
  assert.equal(tr`Departs in ${'5 min'}`, 'Departs in 5 min'); assert.equal(mark`Weather`, 'Weather');
  await inChinese(() => { assert.equal(tr`Departs in ${tr`${5} min`}`, '5 分钟后出发'); assert.equal(tr('Weather'), '天气'); assert.equal(tr('Not in the list'), 'Not in the list'); });
  assert.equal(tr('Weather'), 'Weather');
});
test('weather in Chinese', () => inChinese(() => {
  const w = t => wx.decodeWeather(t).text;
  assert.deepEqual(['-RA', '+SN', '-SHRA', '+TSRAGR', 'VCSH', 'FZFG', 'BCFG', 'TS', 'RESHRA', 'BLSN', 'RASN', '+FC'].map(w), ['小雨', '大雪', '小阵雨', '强雷暴伴雨和冰雹', '附近有阵性降水', '冻雾', '散片雾', '雷暴', '近时阵雨', '高吹雪', '雨和雪', '龙卷风或水龙卷']);
  assert.equal(wx.summarise(wx.decodeMETAR('METAR EGLL 221950Z 24015G25KT 4000 -RA BKN008 08/07 Q1009')), '小雨，多云，高度 800 ft，西南偏西风 15 kt，阵风 25，能见度 4,000 m。');
}));
test('notices keep their saved English, with a Chinese heading where the codes allow one', async () => {
  const [a, b, c] = notam.parseNotams('A1234/26 NOTAMN\nQ) EGTT/QMRLC/IV/NBO/A/000/999/5129N00028W005\nA) EGLL B) 2612010000 C) 2612312359\nE) RWY 09L/27R CLSD DUE TO WIP\n\n!JFK 12/345 JFK TWY B CLSD 2612010000-2612312359\n\n!JFK 12/346 JFK TWY B LGT OTS 2612010000-2612312359');
  assert.equal(notam.titleOf(a), a.title); await inChinese(() => { assert.equal(notam.titleOf(a), '跑道 09L/27R 关闭'); assert.equal(notam.titleOf(b), '滑行道 B 关闭'); assert.equal(notam.titleOf(c), c.title); });
});
test('notes and connection steps come out in Chinese', () => inChinese(() => {
  const at = (icao, iata, city, cc, pos) => ({ icao, iata, city, name: city, cc, pos, tz: 'UTC', rwy: [], elev: 0 }), a = at('EGLL', 'LHR', '伦敦', 'GB', [51.5, -.5]), b = at('KJFK', 'JFK', '纽约', 'US', [40.6, -73.8]), t = Date.UTC(2026, 11, 22, 12);
  const f = { id: 'x', status: 'Canceled', dep: { sched: t }, arr: { sched: t + 8 * 36e5 } }, notes = marginNotes(f, a, b, t - 36e5, { dur: ms => `${ms / 6e4} 分钟` }); assert.equal(notes[0].text, '这个航班显示为已取消。请向航空公司确认。');
  const l = steps({ from: a, hub: b, hub2: b, to: at('KBOS', 'BOS', '波士顿', 'US', [42.4, -71]), swap: false, km: 0, prev: { id: 'p', arr: {} }, next: { id: 'n', dep: {} } }); for (const s of l) assert.match(s.label, /^[\p{Script=Han}]+$/u);
}));
