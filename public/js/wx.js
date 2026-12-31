// METAR and TAF decoding, done entirely on the device.
// Every raw token keeps its own explanation, so the raw report can be read word by word.

import { tr, zh, mark } from './i18n.js';
import { weather as zhWeather } from './zh.js';

const PHEN = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'unidentified precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'widespread dust', SA: 'sand', HZ: 'haze', PY: 'spray', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'duststorm' };
const DESC = { MI: 'shallow', PR: 'partial', BC: 'patches of', DR: 'low drifting', BL: 'blowing', SH: 'showers of', TS: 'thunderstorm with', FZ: 'freezing' };
const COVER = { FEW: 'a few clouds', SCT: 'scattered clouds', BKN: 'broken cloud', OVC: 'overcast', VV: 'sky obscured, vertical visibility' };
const PT = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
export const compass = d => tr(PT[Math.round(d / 22.5) % 16]);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const num = n => Math.round(n).toLocaleString('en-US');

const WX_RE = /^(RE)?(\+|-|VC)?((?:MI|PR|BC|DR|BL|SH|TS|FZ)*)((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)*)$/;

export function decodeWeather(tok) {
  const m = tok.match(WX_RE);
  if (!m || !(m[3] || m[4])) return null;
  const desc = m[3].match(/../g) ?? [], ph = (m[4].match(/../g) ?? []).map(p => PHEN[p]);
  let what = ph.length > 1 ? `${ph.slice(0, -1).join(', ')} and ${ph.at(-1)}` : ph[0] ?? '';
  if (m[4] === 'FC' && m[2] === '+') return { text: tr`Tornado or waterspout`, code: tok, severe: true };
  for (const d of desc.reverse()) what = !what ? { SH: 'showers', TS: 'thunderstorm' }[d] ?? DESC[d] : d === 'SH' ? `${what} showers` : `${DESC[d]} ${what}`;
  const wet = /DZ|RA|SN|SG|PL|GR|GS|UP|SS|DS|SH|TS/.test(tok);
  const pre = m[2] === '+' ? 'heavy ' : m[2] === '-' ? 'light ' : '';
  let text = pre + what;
  if (m[2] === 'VC') text += ' nearby';
  if (m[1]) text = `recently ${text}`;
  if (zh()) text = zhWeather(m);
  return { text: cap(text), code: tok, wet, severe: /TS|FC|SQ|FZ|GR|VA|SS|DS|^\+/.test(tok), recent: !!m[1], vicinity: m[2] === 'VC' };
}

function frac(s) { // "1 1/2", "1/4", "3"
  return s.trim().split(/\s+/).reduce((t, p) => { const [a, b] = p.split('/').map(Number); return t + (b ? a / b : a); }, 0);
}
const temp = s => (s[0] === 'M' ? -1 : 1) * parseInt(s.replace('M', ''), 10);

/** Joins "1 1/2SM" into one token, drops line breaks and the trailing "=". */
function tokenise(raw) {
  const t = raw.replace(/=\s*$/, '').trim().split(/\s+/), out = [];
  for (let i = 0; i < t.length; i++) {
    if (/^\d$/.test(t[i]) && /^M?\d\/\d+SM$/.test(t[i + 1] ?? '')) out.push(`${t[i]} ${t[++i]}`);
    else if (/^(PROB\d\d)$/.test(t[i]) && t[i + 1] === 'TEMPO') out.push(`${t[i]} ${t[++i]}`);
    else if (t[i] === 'WS' && /^(R(WY)?\d|ALL)/.test(t[i + 1] ?? '')) { out.push(t[i + 1] === 'ALL' ? `WS ${t[++i]} ${t[++i] ?? ''}`.trim() : `WS ${t[++i]}`); }
    else out.push(t[i]);
  }
  return out;
}

/** Wind, visibility, weather and cloud, shared by both report types. Mutates s; returns an explanation or null. */
function condition(tok, s) {
  let m;
  if ((m = tok.match(/^(\d{3}|VRB|\/\/\/)(P?\d{2,3}|\/\/)(?:G(P?\d{2,3}))?(KT|MPS|KMH)$/))) {
    const k = { KT: 1, MPS: 1.94384, KMH: 0.539957 }[m[4]], n = x => Math.round(parseInt(x.replace('P', ''), 10) * k);
    if (m[2] === '//') return tr`Wind not available`;
    const spd = n(m[2]), gust = m[3] ? n(m[3]) : null, dir = /^\d/.test(m[1]) ? +m[1] : null;
    s.wind = { dir, spd, gust, vrb: m[1] === 'VRB' };
    if (!spd && !gust) return tr`Calm wind`;
    return tr`Wind ${dir === null ? tr`variable in direction` : tr`from the ${compass(dir)} (${m[1]}°)`} at ${spd} kt${gust ? tr`, gusting ${gust}` : ''}`;
  }
  if ((m = tok.match(/^(\d{3})V(\d{3})$/))) { if (s.wind) s.wind.range = [+m[1], +m[2]]; return tr`Wind direction swinging between ${m[1]}° and ${m[2]}°`; }
  if (tok === 'CAVOK') { Object.assign(s, { vis: 10000, visMore: true, clouds: [], cavok: true, clear: true }); return tr`Ceiling and visibility OK: 10 km or more, no significant weather, no cloud below 5,000 ft`; }
  if ((m = tok.match(/^([MP])?([\d\s/]+)SM$/))) { const v = frac(m[2]); s.vis = v * 1609.34; s.visSM = v; s.visMore = m[1] === 'P' || v >= 10; s.visLess = m[1] === 'M';
    return tr`Visibility ${m[1] === 'M' ? tr`less than ` : m[1] === 'P' ? tr`more than ` : ''}${m[2].trim()} statute mile${v === 1 || v < 1 ? '' : 's'}${v >= 10 ? tr` or more` : ''}`; }
  if ((m = tok.match(/^(\d{4})(NDV)?$/))) { const v = +m[1]; s.vis = v === 9999 ? 10000 : v; s.visMore = v === 9999; return v === 9999 ? tr`Visibility 10 km or more` : v === 0 ? tr`Visibility under 50 m` : tr`Visibility ${v >= 5000 ? `${v / 1000} km` : `${num(v)} m`}`; }
  if ((m = tok.match(/^(\d{4})(N|NE|E|SE|S|SW|W|NW)$/))) { s.visMin = +m[1]; return tr`Visibility drops to ${num(+m[1])} m toward the ${m[2]}`; }
  if (tok === '////') return tr`Visibility not reported`;
  if ((m = tok.match(/^R(\d\d[LCR]?)\/([MP])?(\d{4})(?:V([MP])?(\d{4}))?(FT)?(?:\/?([UDN]))?$/))) {
    const u = m[6] ? 'ft' : 'm'; (s.rvr ??= []).push({ rwy: m[1], val: +m[3], unit: u });
    return tr`Runway ${m[1]} visual range ${{ M: tr`below `, P: tr`above ` }[m[2]] ?? ''}${num(+m[3])}${m[5] ? tr` to ${num(+m[5])}` : ''} ${u}${m[7] ? `, ${{ U: tr`improving`, D: tr`worsening`, N: tr`steady` }[m[7]]}` : ''}`; }
  if ((m = tok.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/))) {
    const ft = m[2] === '///' ? null : +m[2] * 100; s.clouds ??= []; s.clouds.push({ cover: m[1], ft, type: /CB|TCU/.test(m[3]) ? m[3] : null });
    return `${cap(tr(COVER[m[1]]))}${ft === null ? tr`, height unknown` : tr` at ${num(ft)} ft`}${m[3] === 'CB' ? tr`, cumulonimbus (thunderstorm cloud)` : m[3] === 'TCU' ? tr`, towering cumulus` : ''}`; }
  if ((m = tok.match(/^\/{6}(CB|TCU)?$/))) return m[1] ? tr`${m[1] === 'CB' ? tr`Cumulonimbus` : tr`Towering cumulus`} detected` : tr`Cloud not detected by the automatic station`;
  if (/^(SKC|CLR|NSC|NCD)$/.test(tok)) { s.clouds = []; s.clear = true; return { SKC: tr`Clear sky`, CLR: tr`No cloud detected below 12,000 ft`, NSC: tr`No significant cloud`, NCD: tr`No cloud detected` }[tok]; }
  if (tok === 'NSW') { s.wx = []; return tr`Significant weather ends`; }
  if (/^\/\/$/.test(tok)) return tr`Present weather not reported`;
  const w = decodeWeather(tok);
  if (w) { (w.recent ? (s.recent ??= []) : (s.wx ??= [])).push(w); return w.text; }
  if ((m = tok.match(/^WS (R(?:WY)?\d\d[LCR]?|ALL RWY)$/))) { s.shear = true; return tr`Wind shear reported on ${m[1].startsWith('ALL') ? tr`all runways` : tr`runway ${m[1].replace(/\D*(\d.*)/, '$1')}`}`; }
  if ((m = tok.match(/^WS(\d{3})\/(\d{3})(\d{2,3})KT$/))) { s.shear = true; return tr`Low-level wind shear: at ${num(+m[1] * 100)} ft the wind is ${m[2]}° at ${+m[3]} kt`; }
  return null;
}

export function ceiling(s) { const c = (s.clouds ?? []).filter(c => /BKN|OVC|VV/.test(c.cover) && c.ft !== null).map(c => c.ft); return c.length ? Math.min(...c) : null; }
export const CATS = { VFR: mark`Good visual conditions`, MVFR: mark`Marginal visual conditions`, IFR: mark`Instrument conditions`, LIFR: mark`Low instrument conditions` };
export function category(s) {
  if (s.vis == null && !s.clouds) return null;
  const c = ceiling(s) ?? Infinity, v = s.vis == null ? Infinity : s.vis / 1609.34;
  return c < 500 || v < 1 ? 'LIFR' : c < 1000 || v < 3 ? 'IFR' : c <= 3000 || v <= 5 ? 'MVFR' : 'VFR';
}

/** Turns DDHHMM into a real date near a reference time, handling month ends. */
export function dayTime(dd, hh, mm = 0, ref = Date.now()) {
  const r = new Date(ref); let best = null;
  for (const o of [-1, 0, 1]) {
    const t = Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + o, dd, hh, mm);
    if (new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + o, dd)).getUTCDate() !== dd) continue;
    if (best === null || Math.abs(t - ref) < Math.abs(best - ref)) best = t;
  }
  return best;
}
const zulu = t => t == null ? '?' : new Date(t).toISOString().slice(8, 16).replace('T', ' ').replace(/^0?(\d+) (.*)$/, (_, d, hm) => tr`day ${d}, ${hm}Z`);

const RMK = { AO1: 'Automatic station without a rain/snow sensor', AO2: 'Automatic station with a rain/snow sensor', $: 'Station needs maintenance', PRESRR: 'Pressure rising rapidly', PRESFR: 'Pressure falling rapidly', SLPNO: 'Sea-level pressure not available', NOSPECI: 'No special reports are issued here', PWINO: 'Weather sensor out of service', TSNO: 'Lightning sensor out of service', FZRANO: 'Freezing-rain sensor out of service', RVRNO: 'Runway visual range not available', FROPA: 'A front has just passed', VISNO: 'Second visibility sensor out of service', CHINO: 'Second ceiling sensor out of service' };
function remark(tok) {
  let m;
  if (RMK[tok]) return tr(RMK[tok]);
  if ((m = tok.match(/^SLP(\d{3})$/))) { const v = +m[1] / 10; return tr`Sea-level pressure ${(v < 50 ? 1000 + v : 900 + v).toFixed(1)} hPa`; }
  const t = (s, v) => ((s === '1' ? -1 : 1) * +v / 10).toFixed(1);
  if ((m = tok.match(/^T([01])(\d{3})([01])(\d{3})$/))) return tr`Precise temperature ${t(m[1], m[2])}°C, dew point ${t(m[3], m[4])}°C`;
  if ((m = tok.match(/^([12])([01])(\d{3})$/))) return tr`6-hour ${m[1] === '1' ? tr`high` : tr`low`} ${t(m[2], m[3])}°C`;
  if ((m = tok.match(/^4([01])(\d{3})([01])(\d{3})$/))) return tr`24-hour high ${t(m[1], m[2])}°C, low ${t(m[3], m[4])}°C`;
  if ((m = tok.match(/^5(\d)(\d{3})$/))) return tr`Pressure ${+m[1] < 4 ? tr`up` : +m[1] === 4 ? tr`steady` : tr`down`} ${(+m[2] / 10).toFixed(1)} hPa over 3 hours`;
  if ((m = tok.match(/^P(\d{4})$/))) return +m[1] ? tr`${(+m[1] / 100).toFixed(2)} in of precipitation in the last hour` : tr`Trace of precipitation in the last hour`;
  if ((m = tok.match(/^([67])(\d{4})$/))) return tr`${(+m[2] / 100).toFixed(2)} in of precipitation over ${m[1] === '6' ? tr`3 or 6` : '24'} hours`;
  if ((m = tok.match(/^4\/(\d{3})$/))) return tr`Snow depth ${+m[1]} in`;
  if ((m = tok.match(/^(\d{3})(\d{2,3})\/(\d{2})?(\d{2})$/))) return tr`Peak wind ${m[1]}° at ${+m[2]} kt, at ${m[3] ? `${m[3]}:` : ':'}${m[4]}`;
  if (/^((DZ|RA|SN|PL|TS|FZRA|UP|GR|SHRA|FZDZ|SG)[BE]\d{2,4}([BE]\d{2,4})*)+$/.test(tok)) return tr`When precipitation or storms began (B) and ended (E), in minutes past the hour`;
  return null;
}

const trendTime = (k, hm) => k === 'FM' ? tr`From ${hm} UTC` : k === 'TL' ? tr`Until ${hm} UTC` : tr`At ${hm} UTC`;
export function decodeMETAR(raw, ref = Date.now()) {
  const s = { raw: raw.trim(), tokens: [], clouds: undefined }, toks = tokenise(raw);
  let rmk = false, trend = false;
  const add = (tok, text, kind = '') => s.tokens.push({ tok, text, kind });
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i]; let m, t;
    if (rmk) { add(tok, remark(tok) ?? tr`Remark for specialists, left as written`, 'rmk'); continue; }
    if (/^(METAR|SPECI)$/.test(tok)) { s.special = tok === 'SPECI'; add(tok, s.special ? tr`Special report: something changed between routine reports` : tr`Routine airport weather report`); continue; }
    if (tok === 'RMK') { rmk = true; add(tok, tr`Remarks follow`, 'rmk'); continue; }
    if (!s.icao && /^[A-Z][A-Z0-9]{3}$/.test(tok) && !/^(AUTO)$/.test(tok)) { s.icao = tok; add(tok, tr`Airport`); continue; }
    if (!s.time && (m = tok.match(/^(\d\d)(\d\d)(\d\d)Z$/))) { s.time = dayTime(+m[1], +m[2], +m[3], ref); add(tok, tr`Observed on day ${+m[1]} at ${m[2]}:${m[3]} UTC`); continue; }
    if (tok === 'AUTO') { s.auto = true; add(tok, tr`Fully automatic, no human observer`); continue; }
    if (tok === 'COR') { add(tok, tr`Corrected report`); continue; }
    if (tok === 'NIL') { s.nil = true; add(tok, tr`Report missing`); continue; }
    if (tok === 'NOSIG') { s.nosig = true; add(tok, tr`No significant change expected in the next 2 hours`, 'trend'); continue; }
    if (/^(TEMPO|BECMG)$/.test(tok)) { trend = {}; add(tok, tok === 'TEMPO' ? tr`Next 2 hours, temporarily:` : tr`Next 2 hours, becoming:`, 'trend'); continue; }
    if (trend) { t = (m = tok.match(/^(FM|TL|AT)(\d\d)(\d\d)$/)) ? trendTime(m[1], `${m[2]}:${m[3]}`) : condition(tok, trend); add(tok, t ?? tr`Not recognised`, 'trend'); continue; }
    if ((m = tok.match(/^(M?\d\d)\/(M?\d\d|\/\/)?$/))) { s.temp = temp(m[1]); s.dew = m[2] && m[2] !== '//' ? temp(m[2]) : null; add(tok, tr`Temperature ${s.temp}°C${s.dew !== null ? tr`, dew point ${s.dew}°C` : ''}`); continue; }
    if ((m = tok.match(/^([QA])(\d{4})$/))) { s.qnh = m[1] === 'Q' ? +m[2] : +m[2] / 100 * 33.8639; add(tok, m[1] === 'Q' ? tr`Pressure ${+m[2]} hPa` : tr`Altimeter ${(+m[2] / 100).toFixed(2)} inHg (${Math.round(s.qnh)} hPa)`); continue; }
    if (/^([QA]\/{4}|\/\/\/\/\/|\/\/\/\/\/\/\/)$/.test(tok)) { add(tok, tr`Not available`); continue; }
    if ((m = tok.match(/^R(\d\d[LCR]?)\/([\d/]{6}|CLRD.*)$/))) { add(tok, /^CLRD/.test(m[2]) ? tr`Runway ${m[1]} cleared of contamination` : tr`Runway ${m[1]} surface condition code`); continue; }
    add(tok, condition(tok, s) ?? tr`Not recognised`, '');
  }
  s.cat = category(s); s.ceiling = ceiling(s);
  return s;
}

const GROUP = { FM: mark`From`, BECMG: mark`Becoming`, TEMPO: mark`At times`, BASE: mark`Mostly` };
export function decodeTAF(raw, ref = Date.now()) {
  const taf = { raw: raw.replace(/\s*\n\s*/g, '\n  ').trim(), tokens: [], groups: [] };
  let g = null; const add = (tok, text, kind = '') => taf.tokens.push({ tok, text, kind });
  const open = (type, from, to, prob) => { g = { type, from, to, prob: prob ?? null, s: {} }; taf.groups.push(g); };
  const toks = tokenise(raw);
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i]; let m;
    if (tok === 'TAF') { add(tok, tr`Airport forecast`); continue; }
    if (/^(AMD|COR)$/.test(tok)) { add(tok, tok === 'AMD' ? tr`Amended forecast` : tr`Corrected forecast`); continue; }
    if (tok === 'RMK') { for (const r of toks.slice(i)) add(r, tr`Forecaster remark`, 'rmk'); break; }
    if (!taf.icao && /^[A-Z][A-Z0-9]{3}$/.test(tok)) { taf.icao = tok; add(tok, tr`Airport`); continue; }
    if (/^(NIL|CNL)$/.test(tok)) { taf.nil = true; add(tok, tok === 'NIL' ? tr`No forecast issued` : tr`Forecast cancelled`); continue; }
    if ((m = tok.match(/^(\d\d)(\d\d)(\d\d)Z$/))) { taf.issued = dayTime(+m[1], +m[2], +m[3], ref); add(tok, tr`Issued ${zulu(taf.issued)}`); continue; }
    if ((m = tok.match(/^(\d\d)(\d\d)\/(\d\d)(\d\d)$/))) {
      const from = dayTime(+m[1], +m[2], 0, taf.issued ?? ref), to = dayTime(+m[3], +m[4], 0, from);
      if (!g) { taf.from = from; taf.to = to; open('BASE', from, to); add(tok, tr`Valid ${zulu(from)} to ${zulu(to)}`); }
      else { g.from = from; g.to = to; add(tok, tr`${zulu(from)} to ${zulu(to)}`, 'time'); }
      continue;
    }
    if ((m = tok.match(/^FM(\d\d)(\d\d)(\d\d)$/))) { const t = dayTime(+m[1], +m[2], +m[3], taf.issued ?? ref); open('FM', t, taf.to); add(tok, tr`From ${zulu(t)}, conditions change to:`, 'change'); continue; }
    if ((m = tok.match(/^(?:PROB(\d\d) ?)?(TEMPO|BECMG)?$/)) && tok) { open(m[2] ?? 'TEMPO', null, null, m[1]); add(tok, tr`${m[1] ? tr`${m[1]}% chance${m[2] ? tr` of, at times` : tr` of`}` : m[2] === 'TEMPO' ? tr`At times (under an hour each)` : tr`Gradually becoming`}:`, 'change'); continue; }
    if ((m = tok.match(/^T([XN])(M?\d\d)\/(\d\d)(\d\d)Z?$/))) { add(tok, tr`${m[1] === 'X' ? tr`High` : tr`Low`} of ${temp(m[2])}°C on ${zulu(dayTime(+m[3], +m[4], 0, taf.issued ?? ref))}`); continue; }
    if ((m = tok.match(/^QNH(\d{4})INS$/))) { add(tok, tr`Lowest altimeter ${(+m[1] / 100).toFixed(2)} inHg`); continue; }
    if ((m = tok.match(/^([56])(\d)(\d{3})(\d)$/))) { add(tok, tr`Forecast ${m[1] === '5' ? tr`turbulence` : tr`icing`} from ${num(+m[3] * 100)} ft, layer ${+m[4] * 1000} ft thick`); continue; }
    add(tok, (g && condition(tok, g.s)) ?? tr`Not recognised`);
  }
  // An FM group ends when the next one starts.
  const mains = taf.groups.filter(x => x.type === 'BASE' || x.type === 'FM');
  mains.forEach((x, i) => { if (mains[i + 1]) x.to = mains[i + 1].from; });
  return taf;
}

/** Prevailing and temporary conditions at one moment. Null when outside the forecast. */
export function tafAt(taf, t) {
  if (!taf || taf.nil || t < taf.from || t >= taf.to) return null;
  let base = {}; const temporary = [];
  for (const g of taf.groups) {
    if (g.from == null || t < g.from) continue;
    if (g.type === 'BASE' || g.type === 'FM') base = { ...g.s };
    else if (g.type === 'BECMG') { base = { ...base, ...g.s }; if (g.s.cavok) base.wx = []; }
    else if (t < g.to) temporary.push({ ...g, merged: { ...base, ...g.s } });
  }
  const worst = [base, ...temporary.map(x => x.merged)].map(category).filter(Boolean).sort((a, b) => RANK[b] - RANK[a])[0] ?? null;
  return { base, temporary, cat: category(base), worst };
}
export const RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
/** Every phrase that is looked up through a table, so that a test can check its translation. */
export const PHRASES = [...Object.values(COVER), ...Object.values(RMK), ...PT];
export const groupLabel = g => `${g.prob ? tr`${g.prob}% chance, ` : ''}${g.prob ? tr(GROUP[g.type]).toLowerCase() : tr(GROUP[g.type])}`;

export function summarise(s) {
  const p = [];
  if (s.wx?.length) p.push(s.wx.map(w => w.text).join(tr`, `));
  const c = s.clouds ?? [], top = [...c].sort((a, b) => 'FEW SCT BKN OVC VV'.indexOf(b.cover) - 'FEW SCT BKN OVC VV'.indexOf(a.cover))[0];
  if (top) p.push(`${top.cover === 'VV' ? tr`sky obscured` : tr(COVER[top.cover])}${top.ft !== null ? tr` at ${num(top.ft)} ft` : ''}`); else if (s.clear) p.push(tr`clear skies`);
  if (c.some(x => x.type === 'CB')) p.push(tr`storm clouds about`);
  if (s.wind) p.push(!s.wind.spd ? tr`calm wind` : tr`${s.wind.dir === null ? tr`variable` : compass(s.wind.dir)} wind ${s.wind.spd} kt${s.wind.gust ? tr` gusting ${s.wind.gust}` : ''}`);
  if (s.vis != null && !s.visMore && s.vis < 9000) p.push(tr`visibility ${visText(s)}`);
  return cap(p.join(tr`, `)) + (p.length ? tr`.` : '');
}
export const visText = s => s.vis == null ? tr`not reported` : s.visSM != null ? `${s.visLess ? '<' : ''}${s.visSM >= 1 ? +s.visSM.toFixed(2) : s.visSM.toFixed(2)} mi${s.visMore ? '+' : ''}` : s.vis >= 5000 ? `${s.vis / 1000} km${s.visMore ? '+' : ''}` : `${num(s.vis)} m`;

/** Density altitude in feet from field elevation, temperature and pressure. */
export function densityAltitude(elev, tempC, qnh) { const pa = elev + (1013.25 - qnh) * 27.3; return Math.round(pa + 118.8 * (tempC - (15 - 1.98 * elev / 1000))); }

/** Head/crosswind for each runway end, best into-wind first. Heading is true, matching METAR winds. */
export function runwayWinds(runways, wind) {
  if (!wind) return [];
  const ends = runways.flatMap(([a, b, len, wid, h]) => [{ id: a, hdg: h, len, wid }, { id: b, hdg: (h + 180) % 360, len, wid }]).filter(e => e.id);
  return ends.map(e => { if (wind.dir === null) return { ...e, head: 0, cross: wind.gust ?? wind.spd, from: null };
    const r = (wind.dir - e.hdg) * Math.PI / 180, x = Math.sin(r) * wind.spd; return { ...e, head: Math.round(Math.cos(r) * wind.spd), cross: Math.round(Math.abs(x)), from: x > 0.5 ? 'right' : x < -0.5 ? 'left' : null }; })
    .sort((a, b) => b.head - a.head || b.len - a.len);
}
