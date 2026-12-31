import { flights as DB, kv } from './store.js';
import * as F from './flight.js';
import * as W from './wx.js';
import { parseNotams, titleOf, CAT_LABEL } from './notam.js';
import { parseFlighty } from './flighty.js';
import { readMap, pickGate, knownGate, closedTaxiways, taxiRoute } from './taxi.js';
import { readSeat, seatSide, sunBySide, sights } from './window.js';
import { distance, bearing, along, sun, projector, inside, subsolar, sideOf, offset } from './geo.js';
import { connections, possible, tripOf, otherTerminal, plan, walkBetween } from './connect.js';
import { reading, sieve, worth, gap, phaseOf, runwayUsed, arrivalByGPS, gpsLeads, keepGPS, local, globe, jot, logLines } from './track.js';
import { tr, mark, zh, locale, setLang, places } from './i18n.js';
import { rng, line, box, hatch, wash, fit, paintSky, PLANE } from './sketch.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const HOUR = 36e5, MIN = 6e4;
const S = { list: [], id: null, tab: 'flight', end: 'dep', set: { lang: 'en', theme: 'auto', temp: 'C', dist: 'km', awake: true }, busy: false, table: null, gps: null, watch: null, tracks: new Map(), logs: new Map(), look: null, frames: {}, view: null, phase: null, showAll: false, maps: new Map(), whole: false, place: 'airport', link: null, jumped: null };
const cur = () => S.list.find(f => f.id === S.id) ?? null;
const ends = f => [ap(f.dep), ap(f.arr)];
/** The connections among the saved flights, worked out afresh so that they follow every edit. */
const links = () => connections(S.list, ends);
const ap = s => F.findAirport(S.table, s.icao) ?? F.findAirport(S.table, s.iata);

/* ---------- formatting ---------- */
const time = (t, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
const day = (t, tz) => new Intl.DateTimeFormat(locale(), { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(t);
const zulu = t => `${time(t, 'UTC')}Z`;
const dur = ms => { const m = Math.max(0, Math.round(ms / MIN)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), n = m % 60; return d > 1 ? tr`${d} days` : d ? tr`1 day ${h} h` : h ? n ? tr`${h} h ${n} min` : tr`${h} h` : tr`${n} min`; };
const temp = c => c == null ? tr`n/a` : S.set.temp === 'F' ? `${Math.round(c * 1.8 + 32)}°F` : `${Math.round(c)}°C`;
const dist = km => { const [k, u] = { km: [1, 'km'], mi: [.621371, 'mi'], nm: [.539957, 'nm'] }[S.set.dist]; return `${Math.round(km * k).toLocaleString('en-US')} ${u}`; };
const ago = t => { const m = Math.round((Date.now() - t) / MIN); return m < 1 ? tr`just now` : tr`${dur(m * MIN)} ago`; };
const TEL = { AAL: 'American', AAR: 'Asiana', ACA: 'Air Canada', AFR: 'Airfrans', AIC: 'Airindia', AMX: 'Aeromexico', ANA: 'All Nippon', ANZ: 'New Zealand', ASA: 'Alaska', AUA: 'Austrian', BAW: 'Speedbird', BEL: 'Beeline', CAL: 'Dynasty', CCA: 'Air China', CES: 'China Eastern', CPA: 'Cathay', CSN: 'China Southern', DAL: 'Delta', DLH: 'Lufthansa', EIN: 'Shamrock', ETD: 'Etihad', ETH: 'Ethiopian', EVA: 'Eva', EWG: 'Eurowings', EZY: 'Easy', FIN: 'Finnair', GIA: 'Indonesia', HVN: 'Vietnam Airlines', IBE: 'Iberia', ICE: 'Iceair', IGO: 'Ifly', JAL: 'Japanair', JBU: 'Jetblue', KAL: 'Koreanair', KLM: 'KLM', LOT: 'Pollot', MAS: 'Malaysian', MSR: 'Egyptair', PAL: 'Philippine', QFA: 'Qantas', QTR: 'Qatari', RAM: 'Royalair Maroc', RYR: 'Ryanair', SAA: 'Springbok', SAS: 'Scandinavian', SIA: 'Singapore', SVA: 'Saudia', SWA: 'Southwest', SWR: 'Swiss', TAP: 'Air Portugal', THA: 'Thai', THY: 'Turkish', UAE: 'Emirates', UAL: 'United', VIR: 'Virgin', VOZ: 'Velocity', WJA: 'Westjet', WZZ: 'Wizzair' };
const spoken = f => { const t = TEL[f.callsign?.slice(0, 3)] ?? f.airline?.telephony; return t && f.callsign ? `“${t[0].toUpperCase()}${t.slice(1).toLowerCase()} ${f.callsign.slice(3)}”` : null; };

/* ---------- little drawings ---------- */
/** The width of a label in letters. A Chinese character is as wide as two. */
const broad = t => [...String(t)].reduce((n, c) => n + (c > '\u2e7f' ? 2 : 1), 0);
const rule = seed => { const r = rng(seed); return `<svg class="rule" viewBox="0 0 640 6" preserveAspectRatio="none" aria-hidden="true"><path class="ink" vector-effect="non-scaling-stroke" style="stroke-width:1.1;opacity:.75" d="${line(0, 3, 640, 3, r, 1.3)}"/></svg>`; };
const dab = (v, seed = 'd') => { const r = rng(seed), k = () => (r() - .5) * 4; return `<svg viewBox="0 0 22 22" aria-hidden="true"><path fill="${v}" opacity=".85" d="M${3 + k()} ${10 + k()}C${3 + k()} ${2 + k()} ${15 + k()} ${1 + k()} ${19 + k() / 2} ${7 + k()}C${22 + k() / 2} ${14 + k()} ${15 + k()} ${21 + k() / 2} ${9 + k()} ${19 + k() / 2}C${4 + k()} ${18 + k() / 2} ${2 + k() / 2} ${15 + k()} ${3} ${10}z"/></svg>`; };
const LV = ['var(--blue)', 'var(--ochre)', 'var(--red)'], sevInk = s => s >= 3 ? LV[2] : s === 2 ? LV[1] : s === 1 ? LV[0] : 'var(--soft)';
const ICON = {
  flight: 'M3 17.5C9 15.5 17 15.5 24 17M4.5 13.5 3 8.5l2.5.3 3 3.2 5-1L9.5 4.5l3 .3 5.5 5.5c3-.6 5.5-.4 6 .6.3 1.2-2 2-5 2.6z', weather: 'M7 20.5c-5 .3-6-6-1.3-7C5.5 7 14.5 5.5 16 11.5c5-1.5 8 1.5 7 5-.6 3-3 4-6 4zM17.5 6.5c1.5-2 5-1 5 1.8M20 2.5v1.2M25.3 6.5l-1.2.3',
  airport: 'M10.5 24 11.5 12.500h5l1 11.500M8 24h12M9 12.500 7 6.500h14l-2 6zM8.500 6.500 10 4h8l1.500 2.500M14 4V1.500M12 6.700v5.600M16 6.700v5.600',
  notices: 'M6 4.5 20.5 4l.7 19L6.5 23.5zM9.5 9.5l8-.3M9.5 13.5l8.2-.2M9.7 17.5l5-.2', change: 'M3.5 9.5c6-1.500 12-1.300 19-.500M18.500 4.500l4.500 4.500-4.500 4M23.500 18c-6 1.500-12 1.300-19 .500M8.500 14.500 4 18.500l5 4', route: 'M4 21c1-9 8-14 19-14.5M4 21m-1.8 0a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M23 6.5m-1.8 0a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0', log: 'M5 5.5c4-1.5 7-1 9 1 2-2 5-2.5 9-1v16c-4-1-7-.8-9 1-2-1.8-5-2-9-1zM14 6.5v16',
};
for (const k in ICON) ICON[k] = ICON[k].replace(/\.(\d)00/g, '.$1');
const ico = k => `<svg class="ic" viewBox="0 0 27 27" aria-hidden="true"><path class="dab" d="M2 14C2 5 10 2 17 3s10 8 8 14-9 9-15 7-8-5-8-10z"/><path class="ink" style="stroke:currentColor" d="${ICON[k]}"/></svg>`;

/* ---------- network ---------- */
/** The server answers in English. In Chinese its reasons go by their code. */
const REFUSALS = { bad_number: mark`That does not look like a flight number. Try something like BA178.`, bad_date: mark`Pick a departure date.`, not_found: mark`JetLoc found nothing for that flight. You can enter it by hand.`, passcode: mark`That code is not on the list. Check it and try again.`, no_codes: mark`This JetLoc has no access codes set up yet.`, upstream: mark`The service behind this is not answering. Try again later.` };
const refusal = j => zh() && REFUSALS[j.error] ? tr(REFUSALS[j.error]) : j.message;
async function api(path) {
  const r = await fetch(`/api/${path}`, { signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => null); if (r.status === 401) { askCode(); throw Object.assign(new Error(tr`JetLoc needs your access code first.`), { code: 'passcode' }); } if (!r.ok || !j) throw Object.assign(new Error(j?.message && refusal(j) || tr`The server did not answer properly.`), { code: j?.error }); return j;
}
/** Gives up on something that never answers, so that a page is not left waiting for it. */
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('No answer in time')), ms))]);
/** The saved map of an airport, fetched once and kept for airplane mode. null means that none exists; undefined that it could not be had yet. */
async function airportMap(icao) {
  if (S.maps.has(icao)) return S.maps.get(icao);
  S.layouts ??= await soon(fetch('/data/layouts.json').then(r => r.json()), 8000).catch(() => undefined);
  const saved = await soon(kv.get(`map:${icao}`), 4000).catch(() => null), done = raw => { const m = raw && readMap(raw); S.maps.set(icao, m); return m; };
  if (S.layouts && !S.layouts.icao.includes(icao)) return done(null);
  if (saved && (!S.layouts || saved.v === S.layouts.v)) return done(saved.raw);
  try {
    if (!S.layouts || !navigator.onLine) throw 0;
    const r = await fetch(`/data/layouts/${icao}.json`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); if (r.status === 401) askCode(); if (!r.ok) throw 0;
    const raw = await r.json(); await soon(kv.set(`map:${icao}`, { v: S.layouts.v, raw }), 4000).catch(() => {}); return done(raw);
  } catch { return saved ? readMap(saved.raw) : undefined; }
}
async function save(f) { try { await DB.put(f); } catch { toast(tr`This phone would not save the flight. Storage may be full.`); } }

async function refresh(f, manual = false) {
  if (!f || S.busy) return; if (!navigator.onLine) { if (manual) toast(tr`You are offline. Everything shown is the saved copy.`); return; }
  const now = Date.now(), [d, a] = ends(f), dt = F.depTime(f), at = F.arrTime(f);
  if (now > at + 6 * HOUR) { if (manual) toast(tr`This flight is over, so its page is kept as it was.`); return; }
  S.busy = true; document.body.classList.add('busy'); head();
  const ids = `${d.icao},${a.icao}`, jobs = [], fails = [];
  const job = (name, p, take) => jobs.push(p.then(take).catch(e => { fails.push(name); }));
  job(mark`weather`, api(`wx?ids=${ids}`), r => { const old = f.wx?.stations ?? {}; for (const i in r.stations) { if (r.failed?.includes('metar')) r.stations[i].metars = old[i]?.metars ?? []; if (r.failed?.includes('taf')) r.stations[i].taf = old[i]?.taf ?? null; } f.wx = r; if (r.failed?.length) fails.push(mark`weather`); });
  job(mark`route warnings`, api('hazards'), r => { f.hazards = r; f.hazards.sigmets = F.sigmetsOn(f, d, a).map(({ crosses, at, near, inTime, ...s }) => s); });
  job(mark`airport status`, api(`airport?ids=${ids}&iata=${d.iata},${a.iata}`), r => { f.airport = r; });
  if (dt - now < 7 * 24 * HOUR) { const iso = t => new Date(t).toISOString().slice(0, 10); job(mark`winds`, api(`winds?pts=${F.routePoints(d, a).map(p => p.map(x => x.toFixed(2)).join(',')).join(';')}&from=${iso(dt)}&to=${iso(at)}`), r => { f.winds = r; }); }
  // Schedule lookups cost quota, so they only repeat close to departure.
  const wait = manual ? 5 * MIN : 40 * MIN;
  if (f.source === 'aerodatabox' && dt - now < 30 * HOUR && now - (f.checked ?? 0) > wait) job(mark`schedule`, api(`flight?number=${encodeURIComponent(f.number.replace(/\s/g, ''))}&date=${f.date}`), r => { f.checked = Date.now(); if (r.source !== 'aerodatabox') throw new Error('no schedule'); const x = r.flights.find(x => x.dep.icao === f.dep.icao && x.arr.icao === f.arr.icao); if (x?.dep.sched && x.arr.sched) Object.assign(f, { status: x.status, dep: x.dep, arr: { ...x.arr, gps: f.arr.gps }, aircraft: x.aircraft?.reg || !f.aircraft?.reg ? x.aircraft : f.aircraft }); });
  // Flighty does not give a callsign, so ask for it once. Only trust an answer for the same route.
  if (f.source === 'flighty' && !f.callsign && !f.looked && f.airline?.iata) job(mark`callsign`, api(`flight?number=${encodeURIComponent(f.number)}&date=${f.date}`).catch(e => { if (e.code === 'not_found') return { flights: [] }; throw e; }), r => { f.looked = true; const x = r.flights.find(x => ap(x.dep)?.icao === f.dep.icao && ap(x.arr)?.icao === f.arr.icao); if (x) { f.callsign = x.callsign; f.airline = { ...x.airline, ...f.airline }; } });
  for (const x of [d, a]) job(mark`airport maps`, airportMap(x.icao), m => { if (m === undefined) throw new Error('no map'); });
  await Promise.all(jobs); jobs.length = 0;
  if (f.aircraft?.reg || (f.callsign && now > dt - HOUR)) job(mark`aircraft`, api(f.aircraft?.reg ? `aircraft?reg=${encodeURIComponent(f.aircraft.reg)}` : `aircraft?callsign=${f.callsign}`), r => { f.plane = { ...r, info: r.info ?? f.plane?.info ?? null }; });
  await Promise.all(jobs);
  if (navigator.onLine && !S.noAuto) { try { const r = await api(`notams?ids=${ids}`); mergeNotams(f, parseNotams(r.text)); } catch (e) { S.noAuto = e.code === 'not_configured'; } }
  if (fails.length < 4) f.updated = Date.now();
  // The flight may have been deleted while this was running.
  if (S.list.includes(f)) await save(f);
  S.busy = false; document.body.classList.remove('busy'); render(true);
  if (manual) toast(fails.length >= 4 ? tr`JetLoc could not reach its server. Everything shown is the saved copy.` : fails.length ? tr`Updated, except ${[...new Set(fails)].map(x => tr(x)).join(tr`, `)}. Saved copies kept.` : tr`All up to date and saved for offline.`);
}
function mergeNotams(f, list) { const key = n => `${n.icao}|${n.id ?? n.raw}`, m = new Map((f.notams ?? []).map(n => [key(n), n])); for (const n of list) { m.set(key(n), n); if (n.ref && n.kind !== 'N') m.delete(`${n.icao}|${n.ref}`); } const before = f.notams?.length ?? 0; f.notams = [...m.values()]; return f.notams.length - before; }

/* ---------- header and tabs ---------- */
function head() {
  const f = cur(), off = !navigator.onLine, c = S.tab === 'change' && link(), was = c ? Math.min(c.prev.updated ?? 0, c.next.updated ?? 0) : f?.updated;
  $('#top').innerHTML = `<span class="brand">JetLoc</span>${f && S.tab !== 'log' ? `<button class="fresh" data-act="refresh" aria-label="${tr`Refresh`}"><span>${S.busy ? tr`Fetching…` : was ? tr`${off ? tr`Offline, saved` : tr`Updated`} ${ago(was)}` : off ? tr`Offline` : tr`Not fetched yet`}</span><svg viewBox="0 0 22 22"><path class="ink" d="M18.5 11.5c-.5 4.5-4 7-7.8 6.8C6.5 18 3.5 14.5 3.8 10.5 4 6.5 7.5 3.5 11.3 3.8c2.5.1 4.5 1.2 5.9 3.2M17.7 2.8l-.2 4.5-4.3-.4"/></svg></button>` : ''}`;
}
const PLACE = [['airport', mark`Map`], ['weather', mark`Weather`], ['notices', mark`Notices`]], atPlace = () => PLACE.some(([k]) => k === S.tab);
function tabs() {
  const n = $('#tabs'), r = rng('tabs'), on = atPlace() ? 'airport' : S.tab; n.hidden = !S.list.length; if (atPlace()) S.place = S.tab;
  const all = [['flight', tr`Flight`], ...(link() ? [['change', tr`Connection`]] : []), ['airport', tr`Airport`], ['route', tr`Route`], ['log', tr`Logbook`]];
  n.innerHTML = `<svg class="edge" viewBox="0 0 640 6" preserveAspectRatio="none" aria-hidden="true"><path class="ink" vector-effect="non-scaling-stroke" d="${line(0, 3, 640, 3, r, 1.3)}"/></svg>${all.map(([k, l]) => `<button data-act="tab" data-v="${k === 'airport' ? S.place : k}" ${on === k ? 'aria-current="page"' : ''}>${ico(k)}<span>${l}</span></button>`).join('')}`;
}
/** The top of the three pages about an airport: which end of the flight, and what to look at there. */
const FREQUENCIES = [mark`Tower`, mark`Ground`, mark`Delivery`, mark`Approach`, mark`Departure`]; // as named in airports.json
const placeHead = f => `<h1>${tr`Airport`}</h1><div class="pick">${ends(f).map((x, i) => `<button data-act="end" data-v="${i ? 'arr' : 'dep'}" aria-pressed="${(S.end === 'dep') !== !!i}">${esc(x.city)} ${x.iata}</button>`).join('')}</div><div class="pick small-pick sections">${PLACE.map(([k, l]) => `<button data-act="tab" data-v="${k}" aria-pressed="${S.tab === k}">${tr(l)}</button>`).join('')}</div>`;

/* ---------- flight page ---------- */
const STATUS = { Canceled: mark`Cancelled`, CanceledUncertain: mark`Possibly cancelled`, EnRoute: mark`En route`, CheckIn: mark`Check-in open`, GateClosed: mark`Gate closed`, Diverted: mark`Diverted`, Expected: mark`Expected`, Boarding: mark`Boarding`, Departed: mark`Departed`, Delayed: mark`Delayed`, Approaching: mark`Approaching`, Arrived: mark`Arrived` };
function countdown(f, now) { const { phase, p, on } = F.progress(f, now), [d, a] = ends(f);
  return { cancelled: tr`Listed as cancelled`, before: tr`Departs in ${dur(F.depTime(f) - now)}`, 'taxi-out': tr`Off the gate at ${d.iata}, probably taxiing`, airborne: tr`${dur(on - now)} to touchdown, ${Math.round(p * 100)}% of the way`, 'taxi-in': tr`Down at ${a.iata}, taxiing in`, done: tr`Arrived ${ago(F.arrTime(f))}` }[phase]; }
function arc(w, p) { const x0 = 40, x1 = w - 40, y = 186, cy = 34, x = (1 - p) ** 2 * x0 + 2 * p * (1 - p) * w / 2 + p * p * x1, yy = (1 - p) ** 2 * y + 2 * p * (1 - p) * cy + p * p * y, dx = 2 * (1 - p) * (w / 2 - x0) + 2 * p * (x1 - w / 2), dy = 2 * (1 - p) * (cy - y) + 2 * p * (y - cy); return { x, y: yy, r: Math.atan2(dy, dx) * 57.296, d: `M${x0} ${y}Q${w / 2} ${cy} ${x1} ${y}` }; }
function heroSVG(f, w, d, a) { const p = F.progress(f, Date.now()).p, q = arc(w, p), r = rng(f.id), s = Math.min(1.15, w / 360), rot = p <= 0 || p >= 1 ? 0 : q.r;
  const hills = `M0 ${200 + r() * 4}C${w * .12} ${192} ${w * .2} ${203} ${w * .36} ${199}S${w * .62} ${204} ${w * .74} ${197}S${w * .92} 203 ${w} 198`;
  return `<path class="ink" style="opacity:.55" d="${hills}"/><path class="ink" style="stroke-dasharray:1.5 7;stroke-width:2.1${sun(d.pos, F.depTime(f)).alt < -8 ? ';stroke:#fdf8e8' : ''}" d="${q.d}"/><g transform="translate(${q.x} ${q.y - (rot ? 0 : 8)}) rotate(${rot}) scale(${s}) translate(${p <= 0 ? -22 : p >= 1 ? -92 : -60} -24)">${PLANE}</g><text class="codes" x="22" y="230">${esc(d.iata)}</text><text class="codes" x="${w - 22}" y="230" text-anchor="end">${esc(a.iata)}</text>`; }
const skyFor = (f, d) => { const t = F.depTime(f), s = sun(d.pos, t), c = F.conditionsAt(f, d.icao, t)?.base ?? {}, cov = Math.max(0, ...(c.clouds ?? []).map(x => ({ FEW: .25, SCT: .5, BKN: .8, OVC: 1, VV: 1 })[x.cover])), wx = (c.wx ?? []).map(w => w.code).join(' '); return { alt: s.alt, morning: s.az < 180, clouds: cov, storm: /TS/.test(wx), rain: /RA|DZ/.test(wx), snow: /SN|SG/.test(wx), seed: f.id }; };
const night = () => document.documentElement.dataset.theme === 'night';

function sideBlock(s, a, label, sep = tr`, `) { const t = s.gps?.t ?? s.revised ?? s.sched, late = Math.abs(t - s.sched) >= 3 * MIN; return `<div><div class="soft small">${label}${sep}${esc(day(t, a.tz))}</div><div class="clock num">${time(t, a.tz)}</div>${late ? `<div class="was num">${time(s.sched, a.tz)}</div>` : ''}<div class="small soft num">${zulu(t)}</div></div>`; }
/** Says when the arrival comes from the GPS, and what the timetable says instead. */
function gpsLine(f) {
  const g = f.arr.gps; if (!g) return ''; const tz = ends(f)[1].tz, told = f.arr.revised ?? f.arr.sched;
  return `<p class="soft small" style="text-align:center">${g.stage === 'landed' ? g.rough ? tr`Your phone’s GPS missed the landing, so touchdown at about ${time(g.on, tz)} is an estimate. The time at the gate is an estimate.` : tr`By your phone’s GPS you touched down at ${time(g.on, tz)}. The time at the gate is an estimate.` : tr`Arrival estimated from your phone’s GPS ${ago(g.at)}.`} ${f.source === 'aerodatabox' ? tr`The airline said ${time(told, tz)}.` : f.source === 'flighty' && !f.arr.revised ? tr`Flighty said ${time(told, tz)}.` : tr`The time you saved was ${time(told, tz)}.`}</p>`;
}
function flightyLine(f) { if (f.source !== 'flighty') return ''; const { dep, arr, link } = f.flighty, said = [...new Set([dep, arr].filter(Boolean))].map(x => `“${x}”`).join(tr`, then `);
  return `<p class="soft small" style="text-align:center">${tr`Times from Flighty, imported ${ago(f.imported)}${said ? tr`, when it said ${esc(said)}` : ''}. Import it again if they change.${link ? `<br><a class="link" href="${esc(link)}" target="_blank" rel="noopener">${tr`Live updates on Flighty`}</a>` : ''}`}</p>`; }
const flightNotes = f => { const [d, a] = ends(f); return F.marginNotes(f, d, a, Date.now(), { dur, side: seatSide(f).side, seen: { dep: seenRunway(f, 'dep'), arr: seenRunway(f, 'arr') } }); };
/** Notes with a dab of colour. One with a tab opens that page, for its own flight and airport. */
const notesHTML = (notes, seed) => `<ul class="notes">${notes.map((n, i) => `<li>${dab(n.ink ?? LV[n.level], seed + i)}${n.tab ? `<button data-act="tab" data-v="${n.tab}"${n.end ? ` data-end="${n.end}"` : ''}${n.id ? ` data-id="${esc(n.id)}"` : ''}>${esc(n.text)}</button>` : `<p>${esc(n.text)}</p>`}</li>`).join('')}</ul>`;
function marginHTML(f) { const notes = flightNotes(f); return notes.length ? notesHTML(notes, f.id) : `<p class="soft">${f.updated ? tr`Nothing stands out. A quiet one.` : tr`Notes appear here once the weather has been fetched.`}</p>`; }
function viewFlight(f) {
  const [d, a] = ends(f), now = Date.now(), km = distance(d.pos, a.pos), dt = F.depTime(f), at = F.arrTime(f), diff = F.offsetHours(at, a.tz) - F.offsetHours(dt, d.tz), P = f.plane, info = P?.info, live = P?.live;
  const facts = [[tr`Terminal`, f.dep.terminal], [tr`Gate`, knownGate(f.dep.gate)], [tr`Check-in`, f.dep.desk], [tr`Arrives at`, f.arr.terminal && tr`Terminal ${f.arr.terminal}`], [tr`Arrival gate`, knownGate(f.arr.gate)], [tr`Bags`, f.arr.belt && tr`Belt ${f.arr.belt}`], [tr`Duration`, dur(at - dt)], [tr`Distance`, dist(km)], [tr`Clock change`, diff ? `${diff > 0 ? '+' : '−'}${Math.abs(diff)} h` : tr`None`]].filter(x => x[1]);
  const model = info?.type ?? f.aircraft?.model, reg = f.aircraft?.reg ?? info?.reg ?? live?.reg;
  const fresh = live && Date.now() - live.seen < 20 * MIN, near = live && nearest([live.lat, live.lon]), home = live && near && (near.a === d || near.a === a) && near.km < 8;
  return `${legPick(f)}<h1>${tr`${esc(d.city || d.iata)} to ${esc(a.city || a.iata)}`}</h1>
  <p class="under">${esc([f.number, f.airline?.name].filter(Boolean).join(', '))}${spoken(f) ? `<br><span class="hand soft">${tr`On the radio: ${esc(spoken(f))}`}</span>` : ''}</p>${f.sample ? `<p class="hand soft">${tr`A sample. The times are invented; the weather is real.`}</p>` : ''}
  <div class="hero"><canvas id="sky"></canvas><svg id="hero" role="img" aria-label="${tr`Flight path from ${esc(d.iata)} to ${esc(a.iata)}`}"></svg></div>
  <div class="ends">${sideBlock(f.dep, d, tr`Leaves`)}${sideBlock(f.arr, a, tr`Lands`)}</div>
  <p class="count" id="count">${esc(countdown(f, now))}</p>
  ${f.status && f.status !== 'Unknown' ? `<p class="soft small" style="text-align:center">${tr`Airline status: ${esc(STATUS[f.status] ? tr(STATUS[f.status]) : f.status)}`}</p>` : ''}
  ${gpsLine(f)}${flightyLine(f)}${joinHTML(f)}
  <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${esc(v)}</dd></div>`).join('')}</dl>
  ${rule('n' + f.id)}<h2>${tr`In the margin`}</h2><div id="margin">${marginHTML(f)}</div>
  ${rule('p' + f.id)}<h2>${tr`The aircraft`}</h2>${model || reg ? `${info?.photo ? `<img class="photo" src="${esc(info.photo)}" alt="${tr`Photo of ${esc(reg)}`}" loading="lazy">` : ''}<p class="lede">${esc(model ?? tr`Type not known yet`)}${reg ? tr`, registered ${esc(reg)}` : ''}</p>${info?.owner ? `<p class="soft">${tr`Operated by ${esc(info.owner)}. Mode S ${esc(info.hex)}.${info.photo ? tr` Photo from airport-data.com.` : ''}`}</p>` : ''}` : `<p class="soft">${tr`No aircraft assigned yet. Airlines often confirm the exact airframe only in the last day or so.`}</p>`}
  ${live ? `<p>${tr`${fresh ? tr`Right now it is` : tr`${ago(live.seen)[0].toUpperCase()}${ago(live.seen).slice(1)} it was`} ${live.alt === 'ground' ? tr`on the ground` : live.alt == null && live.gs == null ? tr`in range` : tr`flying at ${[live.alt != null && `${Number(live.alt).toLocaleString('en-US')} ft`, live.gs != null && `${Math.round(live.gs)} kt`].filter(Boolean).join(tr`, `)}`}`}${near ? `${home ? tr` at ` : tr`, nearest airport `}${esc(near.a.city)} (${near.a.iata})` : ''}${live.callsign ? tr`, as ${esc(live.callsign)}` : ''}${tr`.`}</p>` : P?.reachable && reg ? `<p class="soft">${tr`It is not showing on ADS-B at the moment: parked, or out of receiver range.`}</p>` : P?.reachable === false ? `<p class="soft">${tr`The live position services did not answer last time. Refresh to try again.`}</p>` : ''}
  ${rule('e' + f.id)}<h2>${tr`Your seat and notes`}</h2>${seatField(f)}<p class="soft" id="seatline">${seatLine(f)}</p><button class="link" data-act="tab" data-v="route">${tr`See what’s out of your window`}</button><label><span>${tr`Spotting plans, anything`}</span><textarea id="memo" style="font:300 18px/1.45 Hand">${esc(f.memo)}</textarea></label>
  <div class="row acts"><button class="btn" data-act="edit">${tr`Edit details`}</button>${links().some(c => c.prev === f) ? '' : `<button class="btn" data-act="onward">${tr`Add a connecting flight`}</button>`}<button class="link" data-act="remove">${tr`Remove flight`}</button></div>`;
}
function nearest(p) { let b = null; for (const a of S.table.list) { if (Math.abs(a.pos[0] - p[0]) > 6) continue; const km = distance(p, a.pos); if (!b || km < b.km) b = { a, km }; } return b; }

/* ---------- weather page ---------- */
const catLine = c => c ? `<div class="cat ${c}">${dab('var(--c)', c)}<span>${tr(W.CATS[c])} <span class="soft">(${c})</span></span></div>` : '';
const rawBlock = (x, id) => `<div class="raw tele" id="${id}">${x.tokens.map((t, i) => `${/^(FM\d|BECMG|TEMPO|PROB)/.test(t.tok) && x.groups ? '\n  ' : i ? ' ' : ''}<button data-act="gloss" data-t="${esc(t.text)}" aria-pressed="false">${esc(t.tok)}</button>`).join('')}</div><p class="gloss hand" id="${id}-g" aria-live="polite">${tr`Tap any group to see what it means.`}</p><details><summary>${tr`Decode every group`}</summary><dl class="words">${x.tokens.map(t => `<dt>${esc(t.tok)}</dt><dd>${esc(t.text)}</dd>`).join('')}</dl></details>`;
function runwayFig(a, w) {
  if (!a.rwy.length) return ''; const r = rng(a.icao), C = 150; let o = `<circle cx="${C}" cy="${C}" r="118" class="ink" style="opacity:.3;stroke-dasharray:1 6"/>`;
  for (const [t, dx, dy] of [['N', 150, 22], ['E', 283, 155], ['S', 150, 290], ['W', 17, 155]]) o += `<text class="s" x="${dx}" y="${dy}" text-anchor="middle">${t}</text>`;
  for (const [p, q, x1, y1, x2, y2] of runwayLines(a)) { const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    o += `<path class="ink" style="stroke-width:7;opacity:.18" d="${line(x1, y1, x2, y2, r, .6)}"/><path class="ink" d="${line(x1, y1, x2, y2, r, .8)}"/>`; for (const [id, x, y, s] of [[p, x1, y1, -1], [q, x2, y2, 1]]) o += `<text x="${x + ux * 13 * s}" y="${y + uy * 13 * s + 5}" text-anchor="middle">${esc(id)}</text>`; }
  if (w?.dir != null && w.spd) { const t = w.dir * Math.PI / 180, ux = Math.sin(t), uy = -Math.cos(t), X = C + ux * 128, Y = C + uy * 128, x = C + ux * 84, y = C + uy * 84; o += `<path class="ink" style="stroke:var(--red);stroke-width:2.4" d="${line(X, Y, x, y, r, 1)}M${x + ux * 11 - uy * 6} ${y + uy * 11 + ux * 6}L${x} ${y}L${x + ux * 11 + uy * 6} ${y + uy * 11 - ux * 6}"/>`; }
  return `<svg class="fig" style="max-width:320px;margin-inline:auto" viewBox="0 0 300 300" role="img" aria-label="${tr`Runway layout at ${esc(a.iata)} with the wind direction`}">${o}</svg><p class="soft small">${tr`Directions and lengths only. Without a map, JetLoc cannot place the runways where they really are.`}</p>`;
}
/** Without a map only directions are known. Parallel runways still go the proper way round: left is left of the first-named heading. */
function runwayLines(a) {
  const long = Math.max(...a.rwy.map(x => x[2]));
  return a.rwy.map(([p, q, len, , h]) => { const t = h * Math.PI / 180, off = { L: -26, R: 26 }[p.at(-1)] ?? 0, L = 86 * len / long, ox = 150 + Math.cos(t) * off, oy = 150 + Math.sin(t) * off, ux = Math.sin(t) * L, uy = -Math.cos(t) * L; return [p, q, ox - ux, oy - uy, ox + ux, oy + uy]; });
}
function trendFig(ms) { const p = ms.filter(m => m.time && m.temp != null && m.qnh).reverse(); if (p.length < 4) return ''; const t0 = p[0].time, t1 = p.at(-1).time, r = rng('trend'); if (t1 - t0 < 2 * HOUR) return '';
  const plot = (get, y, col, fmt) => { const v = p.map(get), lo = Math.min(...v), hi = Math.max(...v), sp = Math.max(hi - lo, 2), pt = p.map((m, i) => [4 + (m.time - t0) / (t1 - t0) * 232, y + 34 - (v[i] - lo) / sp * 30]); return `<path class="ink" style="stroke:${col};stroke-width:2" d="M${pt.map(q => q.map(n => n.toFixed(1)).join(' ')).join('L')}"/><circle cx="${pt.at(-1)[0]}" cy="${pt.at(-1)[1]}" r="3.5" fill="${col}"/><text x="250" y="${pt.at(-1)[1] + 5}">${fmt(v.at(-1))}</text>`; };
  return `<h3>${tr`The last ${Math.round((t1 - t0) / HOUR)} hours`}</h3><svg class="fig" viewBox="0 0 340 118" role="img" aria-label="${tr`Temperature and pressure trend`}"><text class="s" x="4" y="12">${tr`Temperature`}</text>${plot(m => m.temp, 16, 'var(--red)', temp)}<text class="s" x="4" y="68">${tr`Pressure`}</text>${plot(m => m.qnh, 72, 'var(--blue)', v => `${Math.round(v)} hPa`)}</svg>`; }
function tafStrip(taf, t, a, label) { const h0 = Math.max(taf.from, Math.floor(Date.now() / HOUR) * HOUR), n = Math.min(36, Math.round((taf.to - h0) / HOUR)); if (n < 1) return ''; const CW = 30, r = rng('taf' + a.icao); let o = '';
  for (let i = 0; i < n; i++) { const x = W.tafAt(taf, h0 + i * HOUR + MIN); if (!x) continue; const X = 4 + i * CW; for (const [c, y, op] of [[x.cat, 30, .8], [x.worst !== x.cat ? x.worst : null, 52, .55]]) if (c) o += `<g class="${c}"><path fill="var(--c)" opacity="${op}" d="M${X + r()} ${y + r() * 2}h${CW - 3}l${r()} 18h-${CW - 2}z"/></g>`; const hh = +time(h0 + i * HOUR, a.tz).slice(0, 2); if (hh % 3 === 0) o += `<text x="${X}" y="92" class="s">${String(hh).padStart(2, '0')}</text>`; if (hh === 0) o += `<text x="${X}" y="110">${esc(day(h0 + i * HOUR, a.tz))}</text>`; }
  const fx = 4 + (t - h0) / HOUR * CW; if (t >= h0 && t < taf.to && fx < n * CW + 4) o += `<path class="ink" style="stroke-width:2" d="${line(fx, 20, fx, 76, r, .8)}"/><text x="${fx}" y="14" text-anchor="${fx < 50 ? 'start' : fx > n * CW - 50 ? 'end' : 'middle'}">${label}</text>`;
  return `<div class="strip" tabindex="0" aria-label="${tr`Hourly forecast`}"><svg width="${n * CW + 10}" viewBox="0 0 ${n * CW + 10} 118">${o}</svg></div><p class="soft small">${tr`Local time at ${esc(a.iata)}. Colour shows flight conditions; a second row means it may briefly get worse. ${tr`<span style="color:var(--green)">Good</span>, <span style="color:var(--blue)">marginal</span>, <span style="color:var(--red)">instrument</span>, <span style="color:var(--violet)">low instrument</span>.`}`}</p>`; }
function viewWeather(f) {
  const e = ends(f), dep = S.end === 'dep', a = e[dep ? 0 : 1], t = dep ? F.depTime(f) : F.arrTime(f), m = F.metarOf(f, a.icao), taf = F.tafOf(f, a.icao), at = F.conditionsAt(f, a.icao, t), now = Date.now(), stale = m?.time && now - m.time > 2 * HOUR;
  const nowW = m && !m.nil ? `${catLine(m.cat)}<p class="lede">${esc(W.summarise(m))}</p><p class="soft small">${tr`Observed ${m.time ? tr`${ago(m.time)}, ${time(m.time, a.tz)} local, ${zulu(m.time)}` : tr`at an unknown time`}.${stale ? tr` This report is old.` : ''}`}</p>
    <dl class="facts">${[[tr`Temperature`, temp(m.temp)], [tr`Dew point`, m.dew == null ? null : temp(m.dew)], [tr`Wind`, m.wind ? `${m.wind.spd}${m.wind.gust ? `–${m.wind.gust}` : ''} kt` : null], [tr`Visibility`, W.visText(m)], [tr`Ceiling`, m.ceiling == null ? tr`None` : `${m.ceiling.toLocaleString('en-US')} ft`], [tr`Pressure`, m.qnh ? `${Math.round(m.qnh)} hPa` : null], [tr`Density alt.`, m.qnh && m.temp != null ? `${W.densityAltitude(a.elev, m.temp, m.qnh).toLocaleString('en-US')} ft` : null]].filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${esc(v)}</dd></div>`).join('')}</dl>${rawBlock(m, 'metar')}` : `<p class="soft">${f.wx ? tr`${esc(a.iata)} is not publishing METARs that JetLoc can reach.` : tr`No report saved yet. Refresh when you have a connection.`}</p>`;
  const all = (f.wx?.stations?.[a.icao]?.metars ?? []).map(x => W.decodeMETAR(x, f.wx.fetched));
  return `${placeHead(f)}
  <h2 style="margin-top:18px">${tr`Now`}</h2>${nowW}
  ${rule('w1')}<h2>${dep ? tr`When you leave` : tr`When you land`}</h2>${at ? `${catLine(at.cat)}<p class="lede">${esc(W.summarise(at.base))}</p>${at.temporary.map(g => `<p class="hand">${esc(W.groupLabel(g))}${tr`: `}${esc(W.summarise(g.s).toLowerCase())}</p>`).join('')}<p class="soft small">${tr`From the ${tr(at.from)}, for ${time(t, a.tz)} local on ${day(t, a.tz)}.`}</p>` : `<p class="soft">${now > t + 2 * HOUR ? tr`That moment has passed.` : taf && t >= taf.to ? tr`The current forecast ends ${time(taf.to, a.tz)} on ${day(taf.to, a.tz)}, before your flight. Forecasts usually reach 24 to 30 hours ahead.` : tr`No forecast covers this time yet.`}</p>`}
  ${taf && !taf.nil ? `<h3>${tr`Forecast hour by hour`}</h3>${tafStrip(taf, t, a, dep ? tr`you leave` : tr`you land`)}<h3>${tr`Period by period`}</h3>${taf.groups.map(g => `<div class="tafrow"><div class="num"><b>${esc(W.groupLabel(g))}</b><br><span class="soft small">${g.from ? tr`${time(g.from, a.tz)} to ${g.to ? time(g.to, a.tz) : '?'}` : ''}</span></div><div>${esc(W.summarise(g.s) || tr`No other change.`)}</div></div>`).join('')}${rawBlock(taf, 'taf')}` : ''}
  ${trendFig(all)}`;
}

/* ---------- airport page ---------- */
const short = m => S.set.dist === 'km' && m < 950 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000 * { km: 1, mi: .621371, nm: .539957 }[S.set.dist]).toFixed(1)} ${S.set.dist}`;
const listed = a => a.length < 2 ? a.join('') : tr`${a.slice(0, -1).join(tr`, `)} and ${a.at(-1)}`;
/** Everything the page and the drawing need to know about one end of the trip. */
function ground(f, end = S.end) { try { return survey(f, end); } catch (e) { console.error(e); const dep = end === 'dep', kind = dep ? 'dep' : 'arr', a = ends(f)[dep ? 0 : 1]; return { dep, kind, a, side: f[kind], t: dep ? F.depTime(f) : F.arrTime(f), map: null, broken: true, likely: null, closed: new Set() }; } }
function survey(f, end) {
  const dep = end === 'dep', kind = dep ? 'dep' : 'arr', a = ends(f)[dep ? 0 : 1], side = { ...f[kind], gate: knownGate(f[kind].gate) }, t = dep ? F.depTime(f) : F.arrTime(f), map = S.maps.get(a.icao), likely = F.likelyRunways(f, a, t, kind), g = { dep, kind, a, side, t, map, likely, seen: seenRunway(f, kind), closed: new Set() };
  if (!map) return g;
  g.ends = map.runways.flatMap(r => r.ids); g.closed = closedTaxiways(F.noticesFor(f, a, kind).filter(n => n.active));
  const mine = f.taxi?.[kind] ?? {}; Object.assign(g, pickGate(map, side, mine.gate)); g.picked = g.ends.includes(mine.runway) ? mine.runway : null;
  const go = runway => taxiRoute(map, { gate: g.gate, runway, kind, closed: g.closed }), able = (likely?.ids ?? []).filter(i => g.ends.includes(i));
  if (g.picked) { g.runway = g.picked; g.route = g.gate ? go(g.runway) : null; }
  else if (g.seen?.ids.length === 1 && g.ends.includes(g.seen.ids[0])) { g.runway = g.seen.ids[0]; g.route = g.gate ? go(g.runway) : null; }
  else if (g.gate) { const r = able.map(go).filter(Boolean).sort((x, y) => x.metres - y.metres); g.route = r[0] ?? null; g.runway = g.route?.runway ?? able[0]; g.several = able.length > 1; }
  else g.runway = able.length === 1 ? able[0] : null;
  return g;
}
function taxiText(g) {
  const { dep, side, gate, route: r, runway, options, a } = g, name = tr`gate ${side.gate}`;
  if (!side.gate) return `<p>${tr`${dep ? tr`Add your departure gate` : tr`Add your arrival gate`} and JetLoc will sketch the likely taxi route.`}</p><button class="link" data-act="edit">${tr`Add a gate`}</button>`;
  if (options.length && !gate) return `<p>${tr`${esc(a.iata)} has more than one ${esc(name)}. Which is yours?`}</p>${gateChoice(g)}`;
  if (!gate) return `<p class="soft">${tr`${esc(name[0].toUpperCase() + name.slice(1))} is not on this map, so there is no route to draw.`}</p>`;
  if (!runway) return `<p>${tr`Pick a runway below to see the likely taxi route ${dep ? tr`from` : tr`to`} ${esc(name)}.`}</p>`;
  if (!r) return `<p class="soft">${tr`The mapped taxiways do not connect ${esc(name)} and runway ${esc(runway)}, so there is no route to draw.`}</p>`;
  const via = r.names.length ? tr`probably along ${listed(r.names.map(esc))}` : tr`along unnamed taxiways`, notes = [];
  if (g.near) notes.push(tr`${esc(name[0].toUpperCase() + name.slice(1))} is not on the map, so this uses its neighbour, ${esc(gate.ref)}.`);
  if (r.crosses.length) notes.push(tr`It crosses runway ${listed(r.crosses.map(esc))} on the way.`);
  if (r.along.length) notes.push(tr`Part of it runs along runway ${listed(r.along.map(esc))}.`);
  else if (dep && r.share > .2) notes.push(tr`The mapped taxiways join the runway part way along, so the aircraft may turn back along it first.`);
  if (r.closed.length) notes.push(tr`Your notices close taxiway ${listed(r.closed.map(esc))}, but the map shows no other way.`); else if (g.closed.size) notes.push(tr`It avoids taxiway ${listed([...g.closed].map(esc))}, closed in your notices.`);
  return `<p class="lede">${dep ? tr`From ${esc(name)}, ${via}, to runway ${esc(runway)}.` : tr`Off runway ${esc(runway)}, ${via}, to ${esc(name)}.`}</p>${notes.map(n => `<p>${n}</p>`).join('')}
  <p class="soft small">${tr`About ${short(r.metres)}, or ${r.minutes} min of steady rolling. ${dep ? tr`Pushback, queues and de-icing` : tr`Queues and a wait for the gate`} come on top. This is a guess at the shortest sensible way; the controller chooses the real one. The dotted line ${dep ? tr`from` : tr`to`} the gate is approximate.`}</p>${options.length ? `<details><summary>${tr`Not this gate ${esc(side.gate)}?`}</summary>${gateChoice(g)}</details>` : ''}`;
}
const gateChoice = g => `<div class="ends-pick">${g.options.map(q => `<button data-act="gate" data-v="${q.x},${q.y}" aria-pressed="${q === g.gate}">${esc(q.ref)}<small>${q.term ? tr`Terminal ${esc(q.term)}` : tr`${compass(q, g.map)} side`}</small></button>`).join('')}</div>`;
const compass = (q, m) => { const x = m.gates.reduce((s, p) => s + p.x, 0) / m.gates.length, y = m.gates.reduce((s, p) => s + p.y, 0) / m.gates.length; return Math.abs(q.x - x) > Math.abs(q.y - y) ? q.x > x ? tr`East` : tr`West` : q.y > y ? tr`South` : tr`North`; };
function viewAirport(f) {
  const g = ground(f), { a, dep, map, likely } = g, m = F.metarOf(f, a.icao), atis = f.airport?.atis?.[a.icao] ?? [], ends_ = m?.wind ? W.runwayWinds(a.rwy, m.wind).slice(0, 6) : [], zoom = !!g.route;
  const why = g.seen ? `<p>${seenText(g.seen, g.kind)}</p><p class="soft small">${tr`Worked out on this phone from your GPS trail${map ? '' : tr`. Without a map, JetLoc cannot tell parallel runways apart`}.`}</p>` : likely ? `<p>${tr`${dep ? tr`Takeoff` : tr`Landing`} around your time is likely on <strong>${esc(likely.ids.join(', '))}</strong>, ${likely.why === 'atis' ? tr`in use on the current ATIS` : likely.why === 'faa' ? tr`the configuration the FAA lists now` : tr`judging by the wind alone. Noise rules and traffic can change that`}.${g.several && !g.picked ? tr` The map shows the one with the shortest taxi.` : ''}`}</p>` : `<p class="soft">${tr`Wind is too light, variable or unknown to guess a runway.`}</p>`;
  return `${placeHead(f)}
  <p class="soft">${a.elev < 0 ? tr`${esc(a.name)}, ${(-a.elev).toLocaleString('en-US')} ft below sea level` : tr`${esc(a.name)}, ${a.elev.toLocaleString('en-US')} ft above sea level`}</p>
  ${map ? `${zoom ? `<div class="pick small-pick"><button data-act="whole" data-v="" aria-pressed="${!S.whole}">${tr`My route`}</button><button data-act="whole" data-v="1" aria-pressed="${S.whole}">${tr`Whole airport`}</button></div>` : ''}<div class="map field"><canvas id="ground"></canvas><svg id="field" role="img" aria-label="${tr`Sketch map of ${esc(a.name)}${g.route ? tr`, with a likely taxi route` : ''}`}"></svg><svg id="field-live" class="live" aria-hidden="true"></svg></div>${gpsBlock(f)}
  <h2 class="tight">${dep ? tr`Taxiing out` : tr`Taxiing in`}</h2>${taxiText(g)}`
    : g.broken ? `<p class="soft">${tr`JetLoc could not draw this map, so here are just its runways.`}</p>` : map === null ? `<p class="soft">${tr`There is no detailed map of this airport yet, so here are just its runways.`}</p>` : `<p class="soft" id="nomap">${navigator.onLine ? tr`Fetching the airport map…` : tr`The map of this airport is not saved yet. It will come with the next refresh.`}</p>`}
  ${rule('w2')}<h2>${tr`Runways`}</h2>${why}${g.gate ? `<div class="ends-pick" role="group" aria-label="${tr`Runway for the taxi route`}">${g.ends.map(i => `<button data-act="runway" data-v="${esc(i)}" aria-pressed="${i === g.runway}">${esc(i)}${g.seen?.ids.includes(i) ? `<small>${g.seen.stage === 'used' ? tr`used` : tr`by GPS`}</small>` : likely?.ids.includes(i) ? `<small>${tr`likely`}</small>` : ''}</button>`).join('')}</div><p class="soft small">${tr`Tap a runway to redraw the taxi route${g.picked ? tr`, or <button class="link" data-act="runway" data-v="">go back to ${g.seen ? tr`the one your GPS shows` : tr`JetLoc’s guess`}</button>` : ''}.`}</p>` : ''}
  ${map ? '' : runwayFig(a, m?.wind)}
  ${ends_.length ? `<table class="num"><tr><th>${tr`Runway`}</th><th>${tr`Length`}</th><th>${tr`Along`}</th><th>${tr`Across`}</th></tr>${ends_.map(x => `<tr><td>${esc(x.id)}</td><td>${x.len.toLocaleString('en-US')} ft</td><td>${m.wind.dir === null ? tr`variable` : `${Math.abs(x.head)} kt ${x.head >= 0 ? tr`head` : tr`tail`}`}</td><td>${x.cross} kt${x.from ? ` ${tr(x.from)}` : ''}</td></tr>`).join('')}</table>` : ''}
  ${atis.length ? `${rule('w3')}<h2>ATIS</h2>${atis.map(x => `<h3>${tr`Information ${esc(x.code)}${x.type !== 'combined' ? `${tr`, `}${x.type === 'arr' ? tr`arrivals` : tr`departures`}` : ''}`}</h3><p class="raw tele">${esc(x.text)}</p><p class="soft small">${tr`Updated ${ago(x.updated)}.`}</p>`).join('')}` : ''}
  ${a.freq.length ? `${rule('w4')}<h2>${tr`Listen in`}</h2><table class="num">${Object.entries(Object.groupBy(a.freq, x => x[0])).map(([k, v]) => `<tr><td>${esc(tr(k))}</td><td>${v.map(x => x[1]).join(', ')}</td></tr>`).join('')}</table><p class="soft small">${tr`Published frequencies from OurAirports. Some may have changed.`}</p>` : ''}
  ${map ? `<p class="soft small">${tr`Map: © OpenStreetMap contributors, through Overture Maps. Some taxiways and gates may be missing or out of date.`}</p>` : ''}`;
}
/** An airport from above: grass, aprons, taxiways, runways, buildings and gates. */
function paintField(c, map, { X, k, WW, HH, whole, r, v, nite }) {
  const seen = p => p.some(q => { const [x, y] = X(q); return x > -60 && x < WW + 60 && y > -60 && y < HH + 60; }) || p.length > 1 && whole, wob = Math.min(.9, 14 * k);
  const path = (p, shut) => { c.beginPath(); p.forEach((q, i) => { const [x, y] = X(q), j = i && i < p.length - 1 ? (r() - .5) * wob : 0; i ? c.lineTo(x + j, y - j) : c.moveTo(x, y); }); if (shut) c.closePath(); };
  c.lineJoin = c.lineCap = 'round'; c.save();
  for (let i = 0; i < 5; i++) wash(c, WW * (.15 + r() * .7), HH * (.15 + r() * .7), WW * .42, HH * .36, nite ? '#2d5a52' : '#a9b97f', r, { layers: 12, alpha: nite ? .04 : .035 });
  for (const p of map.aprons) if (seen(p)) { path(p, true); c.fillStyle = v('--land'); c.globalAlpha = .5; c.fill(); }
  // Taxiways: a pale painted band with a thin pen line through it.
  const taxi = map.taxiways.filter(t => seen(t.pts)); c.strokeStyle = v('--land'); c.globalAlpha = .75; c.lineWidth = Math.max(1.6, 23 * k); for (const t of taxi) if (!t.lane) { path(t.pts); c.stroke(); }
  c.strokeStyle = v('--ink'); c.globalAlpha = whole ? .4 : .5; c.lineWidth = whole ? .7 : .9; for (const t of taxi) { path(t.pts); c.stroke(); }
  for (const x of map.runways) { path([x.pts[0], x.pts.at(-1)]); const w = Math.max(5, x.width * k); c.lineCap = 'butt'; c.globalAlpha = 1; c.strokeStyle = v('--paper'); c.lineWidth = w + 3; c.stroke(); c.globalAlpha = .82; c.strokeStyle = nite ? '#8d92ad' : v('--ink'); c.lineWidth = w; c.stroke(); c.globalAlpha = .9; c.strokeStyle = nite ? '#171d38' : v('--paper'); c.lineWidth = Math.max(.8, w * .07); c.setLineDash([w * 1.3, w]); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; }
  for (const b of map.blocks) if (seen(b.ring)) { path(b.ring, true); c.globalAlpha = 1; c.fillStyle = v('--leaf'); c.fill(); c.globalAlpha = nite ? .35 : .28; c.fillStyle = v('--blue'); c.fill(); c.globalAlpha = .85; c.strokeStyle = v('--ink'); c.lineWidth = 1; c.stroke(); }
  if (!whole || k > .12) { c.globalAlpha = .6; c.fillStyle = v('--ink'); for (const q of map.gates) { const [x, y] = X([q.x, q.y]); c.beginPath(); c.arc(x, y, whole ? 1.1 : 1.7, 0, 7); c.fill(); } }
  fade(c, WW, HH); c.restore();
}
/** Terminals and piers with a short name, and their middles. */
function blockNames(map) {
  const named = new Map(); for (const b of map.blocks) { const n = b.name.match(/\b(Terminal|Concourse|Pier|Satellite)\s+([A-Z]|\d{1,2}[A-Z]?)\b/i); if (!n) { const p = b.name.match(/^([A-Z])-pier$/i); if (p) named.set(p[1], b); continue; } named.set(`${/^t/i.test(n[1]) ? 'T' : ''}${n[2]}`, b); }
  return [...named].map(([n, b]) => { const xs = b.ring.map(p => p[0]), ys = b.ring.map(p => p[1]); return [n, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]]; });
}
function drawField(f, key = 'field', end = S.end) {
  const [el, cv] = key === 'field' ? [$('#field'), $('#ground')] : [$('#map'), $('#land')]; if (!el) return;
  const g = ground(f, end), { map, route: rt, dep } = g; if (!map) return; const [c, WW, HH] = fit(cv), css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), nite = night(), r = rng(g.a.icao), here = onField(f, g.a);
  const whole = key === 'field' ? S.whole || !rt : !rt && !here;
  const lead = rt && rt.roll.map((p, i) => { const [s, e] = rt.roll, L = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, k = Math.min(1, 700 / L); return i === (dep ? 1 : 0) ? dep ? [s[0] + (e[0] - s[0]) * k, s[1] + (e[1] - s[1]) * k] : [e[0] + (s[0] - e[0]) * k, e[1] + (s[1] - e[1]) * k] : p; });
  const all = [...map.runways.flatMap(x => x.pts), ...map.gates.map(q => [q.x, q.y])], mine = !whole && rt && [...rt.pts, rt.stand[0], ...lead], over = (p, l) => [0, 1].every(i => p[i] > Math.min(...l.map(q => q[i])) - 250 && p[i] < Math.max(...l.map(q => q[i])) + 250);
  // With a live position, keep it in the frame: the runway in use at speed, else the guessed route while it holds, else the ground around it.
  const used = here && g.seen?.stage === 'used' && map.runways.find(x => x.ids.includes(g.seen.ids[0])), fast = used && (dep || fixFor(f)[4] > 25);
  const span = whole ? all : fast ? [used.pts[0], used.pts.at(-1), here] : here && !(mine && over(here, mine)) ? [[here[0] - 1300, here[1] - 1300], [here[0] + 1300, here[1] + 1300]] : mine, xs = span.map(p => p[0]), ys = span.map(p => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.min((WW - 76) / Math.max(400, Math.max(...xs) - Math.min(...xs)), (HH - 84) / Math.max(400, Math.max(...ys) - Math.min(...ys))), X = p => [WW / 2 + (p[0] - mx) * k, HH / 2 + (p[1] - my) * k];
  paintField(c, map, { X, k, WW, HH, whole, r, v, nite });
  el.setAttribute('viewBox', `0 0 ${WW} ${HH}`); const D = p => p.map((q, i) => { const [x, y] = X(q); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(''); let o = ''; const taken = [];
  // Labels go down in order of importance, and one that would sit on another is left out.
  const label = (t, x, y, cls = '', w = 11) => { const L = broad(t) * w / 2 + 3; if (x < L || x > WW - L || y < 16 || y > HH - 4 || taken.some(q => Math.abs(q[0] - x) < q[2] + L && Math.abs(q[1] - y) < 17)) return false; taken.push([x, y, L]); o += `<text class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${esc(t)}</text>`; return true; };
  if (rt) {
    o += `<path class="ink" style="stroke:var(--paper);stroke-width:7;opacity:.75" d="${D(rt.pts)}"/><path class="ink" style="stroke:var(--red);stroke-width:${here ? 2 : 3}" d="${D(rt.pts)}"/><path class="ink" style="stroke:var(--red);stroke-width:2.6;stroke-dasharray:.1 6" d="${D(rt.stand)}"/><path class="ink" style="stroke:var(--red);stroke-width:2.4;stroke-dasharray:9 7" d="${D(lead)}"/>`;
    const tip = (a, b, s = 6) => { const [p, q] = [X(a), X(b)], an = Math.atan2(q[1] - p[1], q[0] - p[0]) * 57.296; o += `<path class="ink" style="stroke:var(--red);stroke-width:2.6" transform="translate(${q[0].toFixed(1)} ${q[1].toFixed(1)}) rotate(${an.toFixed(1)})" d="M${-s} ${-s * .8}L0 0L${-s} ${s * .8}"/>`; };
    tip(...(dep ? lead : rt.stand)); let run = 0; for (let i = 1; i < rt.pts.length; i++) { const [p, q] = [rt.pts[i - 1], rt.pts[i]], L = Math.hypot(q[0] - p[0], q[1] - p[1]) * k; run += L; if (run > 95 && L > 14) { tip(p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 5); run = 0; } }
    const [x, y] = X(rt.stand[0]); o += `<circle cx="${x}" cy="${y}" r="5.5" class="ink" style="fill:var(--paper);stroke:var(--red);stroke-width:2.6"/>`; taken.push([x, y + 5, 8]); [[0, -12], [0, 26], [24, 5], [-24, 5]].some(([dx, dy]) => label(g.near ? tr`near ${g.side.gate}` : g.side.gate, x + dx * (dx ? 1 + String(g.side.gate).length / 4 : 1), y + dy));
  }
  for (const x of map.runways) { const [p, q] = [X(x.pts[0]), X(x.pts.at(-1))], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; for (const [id, e, s] of [[x.ids[0], p, -1], [x.ids[1], q, 1]]) label(id, e[0] + u[0] * 17 * s, e[1] + u[1] * 17 * s + 6, id === g.runway ? 'on' : ''); }
  if (rt && !whole) for (const n of new Set(rt.names)) { const t = rt.pts.slice(1).map((p, i) => [rt.pts[i], p]).filter(([a, b]) => map.taxiways.some(w => w.ref === n && w.pts.some(q => q[0] === a[0] && q[1] === a[1]) && w.pts.some(q => q[0] === b[0] && q[1] === b[1]))).sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1])); for (const [a, b] of t.slice(0, 3)) { const [p, q] = [X(a), X(b)], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / L * 15, ny = (q[0] - p[0]) / L * 15, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 5]; if (label(n, m[0] + nx, m[1] + ny, 'sg', 9) || label(n, m[0] - nx, m[1] - ny, 'sg', 9)) break; } }
  for (const [n, p] of blockNames(map)) { const [x, y] = X(p); label(n, x, y + 5, 'sb', 9); }
  const step = [100, 200, 500, 1000, 2000].find(m => m * k > 44) ?? 2000; o += `<path class="ink" d="${line(16, HH - 12, 16 + step * k, HH - 12, r, .5)}M16 ${HH - 16}v8M${16 + step * k} ${HH - 16}v8"/><text class="sb" x="16" y="${HH - 20}">${step < 1000 ? `${step} m` : `${step / 1000} km`}</text><path class="ink" d="M${WW - 22} 40V18m-5 7 5-8 5 8"/><text class="sb" x="${WW - 22}" y="56" text-anchor="middle">N</text>`;
  // The wind blows the way the arrow points.
  const w = F.metarOf(f, g.a.icao)?.wind; if (w?.dir != null && w.spd) o += `<path class="ink" style="stroke:var(--blue);stroke-width:2.2" transform="translate(${WW - 22} ${HH - 24}) rotate(${w.dir})" d="M0 -15V15M-5 8L0 15 5 8"/><text class="sb" x="${WW - 44}" y="${HH - 12}" text-anchor="end">${tr`Wind ${w.spd} kt`}</text>`;
  el.innerHTML = o; S.frames[key] = { f, route: !!rt, X: p => X(local(g.a, p)), W: WW, H: HH, ap: g.a, view: dep ? 'taxi-out' : 'taxi-in', t: Date.now() }; drawLive(key);
}
/** Shows the map as soon as it is there, without holding up the page. */
async function needMap(f) { const icao = ends(f)[S.end === 'dep' ? 0 : 1].icao, had = S.maps.has(icao), m = await airportMap(icao); if (S.tab !== 'airport' || cur() !== f) return; if (m && !S.maps.has(icao)) S.maps.set(icao, m); if (!had && m !== undefined) render(true); else if (m === undefined && $('#nomap')) $('#nomap').textContent = tr`The map of this airport is not saved yet. It will come with the next refresh.`; }

/* ---------- connection page ---------- */
const mine = c => c.next.conn?.[c.prev.id] ?? {};
/** What the user told us about a connection is kept with the onward flight. */
const keep = (c, v) => { c.next.conn = { ...c.next.conn, [c.prev.id]: { ...mine(c), ...v } }; return save(c.next); };
/** The connection on show: the one picked, else the first of this trip that is not over. */
function link() {
  const f = cur(); if (!f) return null; const all = links(), trip = tripOf(f, all), own = all.filter(c => trip.includes(c.prev));
  return own.find(c => c.id === S.link) ?? own.find(c => F.depTime(c.next) > Date.now()) ?? own.at(-1) ?? null;
}
const waitText = c => c.gap < 0 ? tr`${c.next.number} leaves ${dur(-c.gap)} before you land at ${c.hub.city}` : c.swap ? tr`${dur(c.gap)} between ${c.hub.iata} and ${c.hub2.iata}` : tr`${dur(c.gap)} at ${c.hub.city}`;
const STATE = { cancelled: [mark`A flight is cancelled`, 2], lost: [mark`Probably missed`, 2], risky: [mark`At risk`, 2], tight: [mark`Tight`, 1], fine: [mark`Comfortable`, 0], long: [mark`Plenty of time`, 0], gone: [mark`All done`, 0] };
const stateInk = p => p.state === 'gone' || STATE[p.state][1] ? LV[STATE[p.state][1]] : 'var(--green)', stateText = p => p.state === 'long' && p.night ? tr`Overnight` : tr(STATE[p.state][0]);
/** The gates on the hub's map, when both are known, and the walk between them. */
function crossing(c) {
  const map = c.swap ? null : S.maps.get(c.hub.icao), side = (f, k) => ({ ...f[k], gate: knownGate(f[k].gate) }), from = side(c.prev, 'arr'), to = side(c.next, 'dep'); if (!map) return { map, from, to };
  const A = pickGate(map, from, c.prev.taxi?.arr?.gate), B = pickGate(map, to, c.next.taxi?.dep?.gate); return { map, from, to, A, B, walk: A.gate && B.gate ? walkBetween(A.gate, B.gate, map) : null };
}
const planOf = c => plan(c, Date.now(), { walk: crossing(c).walk });

/** On the flight page: the legs of the trip. */
function legPick(f) { const t = tripOf(f, links()); return t.length < 2 ? '' : `<div class="pick small-pick trip" role="group" aria-label="${tr`Flights of this trip`}">${t.map(x => `<button data-act="hop" data-v="${esc(x.id)}" aria-pressed="${x === f}">${tr`${esc(x.dep.iata)} to ${esc(x.arr.iata)}`}</button>`).join('')}</div>`; }
/** On the flight page: what comes before and after. */
function joinHTML(f) {
  const all = links(), out = []; for (const c of all.filter(c => c.prev === f || c.next === f)) { const p = planOf(c), over = p.phase === 'gone';
    out.push([c, p, c.next === f ? tr`${over ? tr`You came in` : tr`You come in`} on ${c.prev.number} from ${ends(c.prev)[0].city}, ${waitText(c)}.` : tr`Then ${c.next.number} to ${c.to.city} at ${time(p.leave, c.hub2.tz)}, ${waitText(c)}.`]); }
  if (out.length) return `<ul class="notes joins">${out.map(([c, p, t]) => `<li>${dab(stateInk(p), c.id)}<button data-act="link" data-v="${esc(c.id)}">${esc(t)}${p.phase === 'gone' ? '' : `${zh() ? '' : ' '}<b>${stateText(p)}${tr`.`}</b>`}</button></li>`).join('')}</ul>`;
  const c = possible(S.list, ends).find(c => (c.prev === f || c.next === f) && F.depTime(c.next) > Date.now());
  return c ? `<p style="text-align:center"><button class="link" data-act="joinup" data-v="${esc(c.id)}">${tr`Treat ${esc(c.prev.number)} and ${esc(c.next.number)} as a connection`}</button></p>` : '';
}

function viewChange() {
  const c = link(), all = links(), trip = tripOf(c.prev, all), own = all.filter(x => trip.includes(x.prev)), box = (id, l, v, n) => `<label><span>${l}</span><input class="gatebox" id="${id}" maxlength="${n}" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(v)}"></label>`;
  return `${own.length > 1 ? `<div class="pick small-pick trip">${own.map(x => `<button data-act="link" data-v="${esc(x.id)}" aria-pressed="${x === c || x.id === c.id}">${esc(x.hub.city)}</button>`).join('')}</div>` : ''}
  <h1>${tr`Changing at ${esc(c.hub.city)}`}</h1><p class="under">${tr`${esc(c.prev.number)} from ${esc(c.from.city)}, then ${esc(c.next.number)} to ${esc(c.to.city)}`}</p>
  <div id="standing">${standingHTML(c)}</div>
  ${rule('c1')}<h2>${tr`Gates`}</h2><div class="two">${box('arr-terminal', tr`You land at terminal`, c.prev.arr.terminal, 12)}${box('arr-gate', tr`Arrival gate`, knownGate(c.prev.arr.gate), 8)}${box('dep-terminal', tr`You leave from terminal`, c.next.dep.terminal, 12)}${box('dep-gate', tr`Next gate`, knownGate(c.next.dep.gate), 8)}</div>
  <div id="walk">${walkHTML(c)}</div>
  ${rule('c2')}<h2>${tr`What to do`}</h2><label><span>${tr`Your bags`}</span><select id="bags">${[['', tr`Not sure`], ['cabin', tr`Cabin bags only`], ['through', tr`Checked through to the end`], ['recheck', tr`I collect them and check in again`]].map(([v, t]) => `<option value="${v}" ${(mine(c).bags ?? '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <div id="steps">${stepsHTML(c)}</div>
  <div id="changenotes">${changeNotes(c)}</div>
  ${rule('c4')}<h2>${tr`Running late?`}</h2><p class="soft">${tr`Heard a new time? Put it in here. It works offline and moves everything above.`}</p><div id="shifts">${shiftsHTML(c)}</div>
  <div class="acts"><button class="link" data-act="apart" data-v="${esc(c.id)}">${tr`These flights are not a connection`}</button></div>`;
}
/** The part that changes with the clock. */
function standingHTML(c) {
  const p = planOf(c), land = c.hub, out = c.hub2, left = p.closes - Date.now();
  const spare = dur(Math.floor(p.spare / (5 * MIN)) * 5 * MIN), late = p.land > c.prev.arr.sched;
  const line_ = { before: p.gap < 0 ? tr`The flights overlap` : tr`${dur(p.gap)} on the ground`, inbound: tr`At the gate in about ${dur(p.land - Date.now())}`, here: left > 0 ? tr`Gate closes in about ${dur(left)}` : tr`The gate has probably closed`, gone: tr`${c.next.number} left ${ago(p.leave)}` }[p.phase];
  const say = { cancelled: tr`One of these flights is listed as cancelled. Ask the airline to rebook you before you join a queue.`, lost: tr`${c.next.number} should close its gate before you can get there. If both flights are on one booking, the airline has to rebook you, so look for its transfer desk or app.`,
    risky: tr`JetLoc’s allowances come to ${dur(-p.spare)} more than you have. ${p.phase === 'here' ? tr`Go now, and ask staff to let you through the queues.` : p.phase === 'inbound' ? tr`Tell the crew before you land, and ask staff to let you through the queues.` : tr`Ask the airline whether that is long enough, and tick off anything below that you do not need.`}`, tight: tr`${p.spare < 5 * MIN ? tr`Almost nothing` : tr`About ${spare}`} to spare. ${p.phase === 'here' ? tr`Go straight to your gate.` : tr`Be ready to go straight to your next gate.`}`,
    fine: tr`About ${spare} to spare after everything below.`, long: tr`About ${spare} to spare after everything below.`, gone: tr`This connection is behind you.` }[p.state];
  const more = p.phase !== 'here' && p.phase !== 'gone' && p.spare > 5 * MIN && p.spare < 4 * HOUR && p.state !== 'cancelled' ? tr` You could land ${late ? tr`another ${spare} later` : tr`${spare} late`} and still make it.` : '';
  return `<p class="count" style="text-align:left">${esc(line_)}</p><div class="cat" style="--c:${stateInk(p)}">${dab('var(--c)', c.id)}<span>${stateText(p)}</span></div><p class="lede">${esc(say + more)}</p>
  ${p.phase === 'gone' || p.gap <= 0 ? '' : timeline(c, p)}
  <div class="ends">${sideBlock(c.prev.arr, land, tr`${c.prev.number} lands`, zh() ? '<br>' : undefined)}${sideBlock(c.next.dep, out, tr`${c.next.number} leaves`, zh() ? '<br>' : undefined)}</div>
  ${p.phase === 'gone' ? '' : `<p class="soft small">${tr`Boarding from about ${time(p.boards, out.tz)}, gate closing about ${time(p.closes, out.tz)}. Estimates: your boarding pass has the real times.`}</p>`}
  ${gpsLine(c.prev)}`;
}
/** The wait as one pen line: the steps, the time to spare, and the gate closing. */
function timeline(c, p) {
  const r = rng(c.id), W_ = 340, a = p.land, X = t => 4 + Math.max(0, Math.min(1, (t - a) / (p.leave - a))) * (W_ - 8), now = Date.now(), P = n => n.toFixed(1), from = Math.max(a, p.start), work = Math.min(p.closes, from + p.need), bar = (t0, t1, col) => { const x = X(t0), w = X(t1) - x; return w < 3 ? '' : `<path class="ink" style="stroke:${col};stroke-width:1.2" d="${hatch(x, 34, w, 24, r, 5)}"/><path class="ink" d="${box(x, 34, w, 24, r, .5)}"/>`; };
  const mid = (t0, t1, s, need) => X(t1) - X(t0) > need ? `<text class="s" x="${P((X(t0) + X(t1)) / 2)}" y="78" text-anchor="middle">${s}</text>` : '', cx = X(p.closes);
  return `<svg class="fig" viewBox="0 0 ${W_} 86" role="img" aria-label="${esc(tr`${dur(p.need)} for the steps, ${p.spare > 0 ? dur(p.spare) : tr`nothing`} to spare`)}"><path class="ink" style="opacity:.5" d="${line(4, 58, W_ - 4, 58, r, 1)}"/>${bar(from, work, 'var(--ochre)')}${p.spare > 0 ? bar(work, p.closes, 'var(--green)') : ''}${bar(p.closes, p.leave, 'var(--red)')}
  ${mid(from, work, tr`steps`, 40)}${p.spare > 0 ? mid(work, p.closes, tr`to spare`, 62) : ''}<text class="s" x="4" y="14">${time(p.land, c.hub.tz)}</text><text class="s" x="${W_ - 4}" y="14" text-anchor="end">${time(p.leave, c.hub2.tz)}</text>${cx > 150 && cx < W_ - 4 ? `<text class="s" x="${P(Math.min(cx, W_ - 48))}" y="28" text-anchor="end">${tr`gate closes`}</text><path class="ink" d="M${P(cx)} 24V60"/>` : ''}
  ${now > a && now < p.leave ? `<path class="ink" style="stroke:var(--blue);stroke-width:2.6" d="${line(X(now), 26, X(now), 66, r, .6)}"/>` : ''}</svg>`;
}
function walkHTML(c) {
  const x = crossing(c), { map, from, to, A, B, walk } = x; if (c.swap) return `<p>${tr`You change airports here, from ${esc(c.hub.name)} to ${esc(c.hub2.name)}, about ${dist(c.km)} apart.`}</p>`;
  if (!from.gate || !to.gate) return `<p class="soft">${tr`${from.gate || to.gate ? tr`Add the other gate` : tr`Add both gates`} when you know ${from.gate || to.gate ? tr`it` : tr`them`}, and JetLoc will work out the walk. The cabin crew or the screens by your arrival gate usually have ${to.gate ? tr`it` : tr`the next one`}.`}</p>`;
  if (!map) return `<p class="soft">${map === null ? tr`There is no detailed map of this airport, so JetLoc cannot work out the walk.` : tr`The map of this airport is not saved yet. It will come with the next refresh.`}</p>`;
  for (const [q, g, id, end] of [[A, from, c.prev.id, 'arr'], [B, to, c.next.id, 'dep']]) if (!q.gate) return q.options.length ? `<p>${tr`There is more than one gate ${esc(g.gate)} here.`} <button class="link" data-act="tab" data-v="airport" data-id="${esc(id)}" data-end="${end}">${tr`Pick yours on the airport map`}</button></p>` : `<p class="soft">${tr`Gate ${esc(g.gate)} is not on this map, so JetLoc cannot work out the walk.`}</p>`;
  const far = walk.metres > 1500 || walk.apart || otherTerminal(c.prev, c.next), close = [A, B].some(q => q.near);
  return `<div class="map field change"><canvas id="hubland"></canvas><svg id="hub" role="img" aria-label="${tr`Sketch map from gate ${esc(from.gate)} to gate ${esc(to.gate)}`}"></svg></div><p class="lede">${walk.metres < 50 ? tr`The two gates are side by side.` : tr`Gate ${esc(from.gate)} to gate ${esc(to.gate)} is roughly ${short(walk.metres)}, or ${walk.minutes} min${walk.apart ? '' : tr` on foot`}.`}</p><p class="soft small">${tr`${walk.apart ? tr`There are taxiways between them, so the way round is longer, perhaps with a train or a bus. Ten minutes are added for that. ` : far ? tr`It is a long way, so there may be a train or a bus. ` : ''}${close ? tr`One gate is not on the map, so a neighbour stands in for it. ` : ''}A guess from a straight line with a third added. The dotted line is not the path to follow; go by the signs. Map: © OpenStreetMap contributors, through Overture Maps.`}</p>`;
}
function drawChange() {
  const c = link(); if (!c || S.tab !== 'change') return; const icao = c.hub.icao;
  if (!c.swap && !S.maps.has(icao)) airportMap(icao).then(m => { if (m !== undefined && !S.maps.has(icao)) S.maps.set(icao, m); if (S.maps.has(icao)) { showChange(); drawChange(); } }).catch(e => console.error(e));
  if ($('#walk')) $('#walk').innerHTML = walkHTML(c); const el = $('#hub'); if (!el) return;
  const { map, from, to, A, B } = crossing(c), [cv, WW, HH] = fit($('#hubland')), css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), r = rng(c.id), a = [A.gate.x, A.gate.y], b = [B.gate.x, B.gate.y], P = n => n.toFixed(1);
  const k = Math.min((WW - 110) / Math.max(450, Math.abs(a[0] - b[0])), (HH - 100) / Math.max(450, Math.abs(a[1] - b[1]))), X = p => [WW / 2 + (p[0] - (a[0] + b[0]) / 2) * k, HH / 2 + (p[1] - (a[1] + b[1]) / 2) * k]; paintField(cv, map, { X, k, WW, HH, whole: false, r, v, nite: night() });
  const [p, q] = [X(a), X(b)], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, up = [(q[1] - p[1]) / L * 14, -(q[0] - p[0]) / L * 14], taken = [[...p, 26], [...q, 26]]; let o = '';
  for (const [n, m] of blockNames(map)) { const [x, y] = X(m); if (x < 20 || y < 20 || x > WW - 20 || y > HH - 10 || taken.some(t => Math.hypot(t[0] - x, t[1] - y) < t[2] + 12)) continue; taken.push([x, y, 14]); o += `<text class="sb" x="${P(x)}" y="${P(y)}" text-anchor="middle">${esc(n)}</text>`; }
  if (L > 14) o += `<path class="ink" style="stroke:var(--red);stroke-width:3;stroke-dasharray:.1 7" d="M${P(p[0])} ${P(p[1])}Q${P((p[0] + q[0]) / 2 + up[0])} ${P((p[1] + q[1]) / 2 + up[1])} ${P(q[0])} ${P(q[1])}"/>`;
  const low = q[1] > p[1]; for (const [[x, y], t, down] of [[p, from.gate, !low], [q, to.gate, low]]) o += `<circle cx="${P(x)}" cy="${P(y)}" r="5.5" class="ink" style="fill:var(--paper);stroke:var(--red);stroke-width:2.6"/><text x="${P(Math.max(24, Math.min(WW - 24, x)))}" y="${P(y + (down ? 27 : -13))}" text-anchor="middle">${esc(t)}</text>`;
  el.setAttribute('viewBox', `0 0 ${WW} ${HH}`); el.innerHTML = o;
}
function stepsHTML(c) {
  const p = planOf(c); return `<ul class="steps">${p.steps.map(s => `<li><label class="${s.done ? 'quiet' : ''}"><input type="checkbox" data-act="step" data-v="${s.key}" ${s.done ? 'checked' : ''}><span><b>${esc(s.label)}</b>${s.why ? `<small>${esc(s.why)}</small>` : ''}</span><span class="num by">${s.done ? tr`done` : `${s.left ? tr`${Math.ceil(s.left)} min` : tr`about now`}${p.phase === 'gone' || s.key === 'off' ? '' : `<small>${tr`start by ${time(s.by, c.hub2.tz)}`}</small>`}`}</span></label></li>`).join('')}</ul>
  <p class="soft small">${tr`Tick a step when it is done, or if you do not need it. The minutes are JetLoc’s own allowances, not queue times, and the rules depend on your passport and booking. Follow the signs and your airline.`}</p>`;
}
function changeNotes(c) {
  const now = Date.now(), p = planOf(c), out = [], add = (level, text, more = {}) => out.push({ level, text, ...more }); if (p.phase === 'gone') return '';
  if (c.swap) add(2, tr`You land at ${c.hub.iata} but leave from ${c.hub2.iata}.`); else if (otherTerminal(c.prev, c.next)) add(1, tr`You change from terminal ${c.prev.arr.terminal} to terminal ${c.next.dep.terminal}.`);
  if (!knownGate(c.next.dep.gate) && p.leave - now < 6 * HOUR) add(1, tr`No gate yet for ${c.next.number}. Look for it on the screens, or import the flight from Flighty again.`);
  // Weather, delays and notices at the hub, from the notes of both flights.
  for (const [f, end] of [[c.prev, 'arr'], [c.next, 'dep']]) for (const n of flightNotes(f)) if (n.end === end && n.level && !out.some(x => x.text === n.text)) out.push({ ...n, id: f.id });
  if (p.night) add(1, tr`The wait runs overnight, from ${time(p.land, c.hub.tz)} to ${time(p.leave, c.hub2.tz)}. Check whether the terminal stays open.`);
  const zone = F.offsetHours(p.land, c.hub.tz) - F.offsetHours(F.depTime(c.prev), c.from.tz); if (zone) add(0, zone > 0 ? tr`${c.hub.city} is ${Math.abs(zone)} h ahead of ${c.from.city}. All times here are ${c.hub.city} time.` : tr`${c.hub.city} is ${Math.abs(zone)} h behind ${c.from.city}. All times here are ${c.hub.city} time.`);
  const free = p.spare >= 75 * MIN && !p.night && p.state !== 'cancelled', mid = p.land + 45 * MIN, rw = free && F.likelyRunways(c.next, c.hub2, p.leave, 'dep');
  if (free) add(0, sun(c.hub2.pos, mid).alt > 0 ? tr`Time for some spotting${rw ? tr`: departures are likely on runway ${either(rw.ids.slice(0, 3))}` : ''}.` : tr`There is time to spare, but it will be dark outside.`, rw ? { tab: 'airport', id: c.next.id, end: 'dep' } : {});
  const ready = [c.prev, c.next].every(f => f.updated && f.wx) && (c.swap || S.maps.has(c.hub.icao)); add(ready ? 0 : 1, ready ? tr`Both flights are saved on this phone, so this page works in airplane mode.` : tr`Not everything is saved for offline yet. Keep JetLoc open for a moment with a connection.`, ready ? { ink: 'var(--green)' } : {});
  return `${rule('c3')}<h2>${tr`In the margin`}</h2>${notesHTML(out.map((n, i) => [n, i]).sort(([a, i], [b, j]) => b.level - a.level || i - j).map(x => x[0]), c.id)}`;
}
const shiftsHTML = c => [[c.prev, 'arr', tr`lands`, c.hub], [c.next, 'dep', tr`leaves`, c.hub2]].map(([f, end, word, a]) => { const s = f[end], t = s.gps?.t ?? s.revised ?? s.sched, d = Math.round((t - s.sched) / MIN) * MIN, led = gpsLeads(s.gps, Date.now()), b = (v, l) => `<button data-act="shift" data-end="${end}" data-v="${v}" aria-label="${esc(tr`${f.number} ${word} ${Math.abs(v)} min ${v > 0 ? tr`later` : tr`earlier`}`)}">${l}</button>`;
  return `<div class="shift"><p><b>${esc(f.number)}</b> ${word} <span class="num">${time(t, a.tz)}</span>${d ? `<br><span class="soft">${d > 0 ? tr`${dur(Math.abs(d))} late${led ? tr`, by your GPS` : ''}.` : tr`${dur(Math.abs(d))} early${led ? tr`, by your GPS` : ''}.`} </span>${led ? '' : `<button class="link" data-act="shift" data-end="${end}" data-v="0">${tr`Undo`}</button>`}` : `<br><span class="soft">${tr`As scheduled${led ? tr`, by your GPS` : ''}`}</span>`}</p>${led ? '' : `<div class="ends-pick">${b(-5, '−5')}${b(5, '+5')}${b(15, '+15')}</div>`}</div>`; }).join('');
/** Moves the landing of the first flight, or the departure of the second and its landing with it. null goes back to the timetable. */
async function shift(c, end, by) {
  const f = end === 'arr' ? c.prev : c.next, set = k => { const s = f[k], t = by === null ? s.sched : (s.gps?.t ?? s.revised ?? s.sched) + by; f[k] = { ...s, gps: null, runwayTime: null, revised: t === s.sched ? null : t }; };
  S.link = c.id; set(end); if (end === 'dep') set('arr'); await save(f); showChange();
}
/** Redraws what depends on the clock, the gates and the ticks. The boxes being typed in are left alone. */
function showChange() {
  if (S.tab !== 'change') return; const c = link(); if (!c || !$('#standing')) return render(true);
  const at = document.activeElement?.dataset, again = at?.act && [at.act, at.v, at.end]; for (const [id, html] of [['standing', standingHTML], ['steps', stepsHTML], ['changenotes', changeNotes], ['shifts', shiftsHTML]]) $(`#${id}`).innerHTML = html(c);
  if (again) $$('#view [data-act]').find(b => b.dataset.act === again[0] && b.dataset.v === again[1] && b.dataset.end === again[2])?.focus({ preventScroll: true });
}

/* ---------- notices page ---------- */
const span = n => { const s = x => x === Infinity ? null : new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(x); const to = n.perm ? tr`permanent` : n.to === Infinity ? tr`until further notice` : n.to ? tr`until ${s(n.to)}${n.est ? tr` (estimated)` : ''}` : ''; return [n.from ? tr`From ${s(n.from)}` : '', to].filter(Boolean).join(tr`, `) + (n.sched ? tr`. Hours: ${n.sched}` : '') + (n.from || n.to ? ' UTC' : ''); };
const noticeHTML = n => `<div class="notice ${n.active ? '' : 'quiet'}"><div class="hd">${dab(sevInk(n.sev), n.id ?? n.raw.slice(0, 20))}<h4>${esc(titleOf(n))}</h4></div><div class="bd">${n.hits && n.active ? `<p class="hand" style="color:var(--red)">${tr`One of your likely runways.`}</p>` : ''}${n.plain.replace(/[.…]$/, '').toLowerCase() !== n.title.replace(/[.…]$/, '').toLowerCase() ? `<p>${esc(n.plain)}</p>` : ''}<p class="soft small">${esc(span(n))}${n.levels ? `. ${esc(n.levels)}` : ''}</p><details><summary>${tr`Original${n.id ? ` ${esc(n.id)}` : ''}`}</summary><p class="raw tele">${esc(n.raw)}</p>${n.q ? `<dl class="words"><dt>${esc(n.q.code)}</dt><dd>${esc([n.q.subj, n.q.cond].filter(Boolean).map(x => tr(x)).join(tr`: `) || tr`Code not in the table`)}</dd><dt>${esc(n.q.fir)}</dt><dd>${tr`Flight information region`}</dd>${n.q.traffic ? `<dt>${tr`For`}</dt><dd>${tr`${esc(n.q.traffic.split(' and ').map(x => tr(x)).join(tr` and `))} traffic${n.q.scope ? `${tr`, `}${esc(n.q.scope.split(', ').map(x => tr(x)).join(tr`, `))}` : ''}`}</dd>` : ''}${n.q.radius && n.q.radius < 999 ? `<dt>${tr`Radius`}</dt><dd>${n.q.radius} nm</dd>` : ''}</dl>` : ''}</details></div></div>`;
function viewNotices(f) {
  const [d, a] = ends(f), all = f.notams ?? [], sect = (x, k) => { const n = F.noticesFor(f, x, k), show = S.showAll ? n : n.filter(y => y.active && y.sev > 0), hid = n.length - show.length; if (!n.length) return `${rule(k)}<h2>${esc(x.city)}</h2><p class="soft">${tr`No notices pasted for ${x.icao}.`}</p>`;
    return `${rule(k)}<h2>${esc(x.city)}</h2>${show.length ? Object.keys(CAT_LABEL).map(c => { const g = show.filter(y => y.cat === c); return g.length ? `<h3>${tr(CAT_LABEL[c])}</h3>${g.map(noticeHTML).join('')}` : ''; }).join('') : `<p>${tr`Nothing in force at your time that matters much.`}</p>`}${hid ? `<p class="soft small">${tr`${hid} minor or inactive notice${hid > 1 ? 's' : ''} hidden.`}</p>` : ''}`; };
  const other = all.filter(n => ![d.icao, d.iata, a.icao, a.iata].includes(n.icao));
  const [here, kind, there] = S.end === 'dep' ? [d, 'dep', a] : [a, 'arr', d], away = F.noticesFor(f, there, kind === 'dep' ? 'arr' : 'dep').filter(n => n.active && n.sev > 0).length;
  return `${placeHead(f)}<p>${tr`Paste NOTAMs from a briefing or the FAA search page. They are decoded and saved on this phone, and it works offline.`}</p>
  <label><span>${tr`NOTAM text for ${d.icao}, ${a.icao} or anywhere en route`}</span><textarea id="paste" autocapitalize="characters" spellcheck="false" placeholder="A1234/26 NOTAMN Q) …"></textarea></label>
  <div class="row acts" style="margin-top:12px"><button class="btn solid" data-act="paste">${tr`Decode notices`}</button><a class="link" href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">${tr`Open FAA NOTAM Search`}</a></div>
  ${all.length ? `<div class="row" style="margin-top:14px"><label class="row" style="margin:0;min-height:44px"><input type="checkbox" data-act="showall" ${S.showAll ? 'checked' : ''}> ${tr`Show minor and inactive`}</label><button class="link" data-act="clearnotams">${tr`Clear all ${all.length}, both airports`}</button></div>${sect(here, kind)}${away ? `<button class="link" data-act="end" data-v="${kind === 'dep' ? 'arr' : 'dep'}">${tr`${away} more for ${esc(there.city)}`}</button>` : ''}${other.length ? `${rule('oth')}<h2>${tr`Elsewhere`}</h2>${other.map(n => noticeHTML({ ...n, active: true })).join('')}` : ''}` : ''}`;
}

/* ---------- out of the window ---------- */
const seatField = f => `<label class="seat"><span>${tr`Your seat`}</span><input id="seat" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="14A" value="${esc(f.seat)}"></label>`;
function seatLine(f) {
  const s = seatSide(f), typed = String(f.seat ?? '').trim(), on = S.tab === 'route' ? '' : tr` on the Route page`;
  if (!s.seat) return typed ? tr`JetLoc could not read that seat. Try something like 14A, or pick a side${on}.` : s.side ? tr`Looking out of the ${tr(s.side)}-hand side, facing forward.` : tr`Add your seat, or pick a side${on}, to see what you will pass.`;
  if (s.side) return tr`${s.seat} is on the ${tr(s.side)}, facing forward.${s.chosen ? '' : tr` If that is wrong, pick the other side${on}.`}`;
  return s.middle ? tr`${s.seat} should be in the middle of this aircraft, away from the windows. Pick the side you can see out of${on}.` : tr`${s.seat} could be by the window or in the middle, depending on the aircraft. Pick your side${on}.`;
}
const sidePick = f => { const { side } = seatSide(f); return ['left', 'right'].map(x => `<button data-act="side" data-v="${x}" aria-pressed="${side === x}">${tr(x)[0].toUpperCase()}${tr(x).slice(1)}</button>`).join(''); };
/** Times here are guesses, so they are rounded to five minutes. */
const rough = ms => dur(Math.max(1, Math.round(ms / (5 * MIN))) * 5 * MIN);
const country = c => { try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(c); } catch { return ''; } };
function sunHTML(f, side) {
  const [d, a] = ends(f), s = sunBySide(f, d, a), out = [], lit = x => s.spans.filter(p => p.side === x).map(p => p.from - s.off < 10 * MIN && s.on - p.to < 10 * MIN ? tr`for the whole flight` : p.from - s.off < 10 * MIN ? tr`from takeoff until about ${rough(p.to - s.off)} in` : s.on - p.to < 10 * MIN ? tr`from about ${rough(p.from - s.off)} in until landing` : tr`from about ${rough(p.from - s.off)} to ${rough(p.to - s.off)} in`);
  for (const e of s.events) { const on = /left|right/.test(e.side), lean = e.slant === 'forward' ? tr` Look ahead, towards the nose.` : e.slant === 'back' ? tr` Look back, towards the tail.` : '';
    out.push(`<b>${e.kind === 'sunrise' ? tr`Sunrise` : tr`Sunset`}</b>${zh() ? '' : ' '}${tr`about ${rough(e.t - s.off)} after takeoff, ${!on ? tr`almost straight ${tr(e.side)}, so no side window gets a good view.` : !side ? tr`on the ${tr(e.side)}.${lean}` : e.side === side ? tr`on the ${tr(e.side)}, which is your side.${lean}` : tr`on the ${tr(e.side)}, across the cabin from you.`}`}`); }
  if (side) { const mine = lit(side), other = lit(side === 'left' ? 'right' : 'left'); out.push(mine.length ? tr`Sun through your windows ${listed(mine)}.` : other.length ? tr`The sun stays off your side, which is kinder for photos.` : ''); }
  else for (const x of ['left', 'right']) { const l = lit(x); if (l.length) out.push(tr`Sun through the ${tr(x)}-hand windows ${listed(l)}.`); }
  if (s.day < .02) out.push(tr`Dark the whole way.`); else if (!s.spans.length) out.push(tr`While it is up, the sun is too high or too near the nose or tail to shine straight in.`);
  return `<ul class="notes">${out.filter(Boolean).map((t, i) => `<li>${dab(LV[1], `sun${i}${f.id}`)}<p>${t}</p></li>`).join('')}</ul>`;
}
let SIGHTS = null;
/** The list of sights, computed once per flight and side. undefined until the data has been read. */
function passing(f, side) {
  if (!SIGHTS || !LAND) return undefined; const { off, on } = F.progress(f, 0), key = [f.id, f.dep.icao, f.arr.icao, off, on, side].join();
  if (S.seen?.key !== key) { const [d, a] = ends(f); S.seen = { key, list: sights(SIGHTS, LAND.flat, f, d, a, side) }; } return S.seen.list;
}
const KINDS = { range: [mark`mountains`, /mount|range|alps|hills|highland|sierra|cordillera/i], desert: [mark`desert`, /desert|erg/i], plateau: [mark`high ground`, /plateau|highland|upland|tableland/i], island: [mark`island`, /island|isla|isle/i], islands: [mark`islands`, /island|archipelago/i] };
function sightText(x) {
  if (x.kind === 'coast') return tr`The coast${x.out ? tr`, then ${x.name ? tr`the ${esc(places(x.name))}` : tr`open water`}` : tr`, back over land${x.name ? tr` after the ${esc(places(x.name))}` : ''}`}`;
  const [word, has] = KINDS[x.kind] ?? [], far = x.close ? tr`almost beneath you, so it may slip to the other side` : x.kind === 'city' || x.kind === 'peak' ? tr`about ${dist(Math.round(x.km / 10) * 10)} off` : '', long = x.to - x.t >= 25 * MIN ? tr`for about ${rough(x.to - x.t)}` : '';
  const more = [x.cc && country(x.cc), x.kind === 'peak' && (S.set.dist === 'km' ? `${x.size.toLocaleString('en-US')} m` : `${Math.round(x.size * 3.28084).toLocaleString('en-US')} ft`), word && !has.test(x.name) && tr(word), x.dark && tr`look for its lights`, far, long].filter(Boolean).join(tr`, `);
  return `${esc(places(x.name, x.cc))}${more ? `<span class="soft">${tr`, `}${esc(more)}</span>` : ''}`;
}
function sightsHTML(f, side) {
  if (!side) return ''; const l = passing(f, side); if (l === undefined) return `<p class="soft">${S.noSights ? tr`The list of sights could not be loaded. Open JetLoc once with a connection to save it.` : tr`Working out what you will pass…`}</p>`;
  const now = Date.now(), pr = F.progress(f, now), up = pr.phase === 'airborne', soonest = up ? l.find(x => x.t > now) : null;
  return `${l.length ? `<table class="num sights"><tr><th>${tr`Time`}</th><th>${tr`On the ${tr(side)}`}</th></tr>${l.map(x => { const end = Math.max(x.to ?? 0, x.t + 5 * MIN), here = up && x.t <= now && now <= end; return `<tr${up && now > end ? ' class="quiet"' : ''}><td class="nw">${here ? `<b>${tr`about now`}</b>` : x === soonest ? `<b>${tr`in ${rough(x.t - now)}`}</b>` : rough(x.t - pr.off)}</td><td>${sightText(x)}</td></tr>`; }).join('')}</table>` : `<p>${tr`Nothing much to pick out on this side: open water, darkness or empty country.`}</p>`}
  <p class="soft small">${tr`An estimate. ${l.length ? tr`Times are after takeoff. ` : ''}It follows the shortest path, but real routes can wander 100 km or more, which moves the times and can swap the side of anything close. Mountains and coasts are left out after dark, and cloud can hide the rest.`}</p>`;
}
const windowHTML = f => { const { side } = seatSide(f); return sunHTML(f, side) + sightsHTML(f, side); };
const readLand = async () => { if (!LAND) { const r = await fetch('/data/land.json'); if (!r.ok) throw new Error('no coastline'); const l = await r.json(); LAND = l; LAND.flat = l.map(s => { const o = []; for (let i = 0; i < s.length; i += 2) o.push(s[i + 1], s[i]); return o; }); } return LAND; };
async function loadSights() {
  if (SIGHTS && LAND) return; S.noSights = false;
  try { await readLand(); const r = await fetch('/data/sights.json'); if (!r.ok) throw new Error('no sights'); SIGHTS = await r.json(); } catch { S.noSights = true; }
  const w = $('#window'), f = cur(); if (w && f) w.innerHTML = windowHTML(f);
}
/** Redraws only what depends on the seat, so that a tap which ends the typing still lands. */
function seated(f) {
  if ($('#seatline')) $('#seatline').textContent = seatLine(f); if ($('#window')) $('#window').innerHTML = windowHTML(f); if ($('#margin')) $('#margin').innerHTML = marginHTML(f);
  const { side } = seatSide(f); $$('[data-act=side]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === side)));
}

/* ---------- route page ---------- */
const RIDE = { smooth: mark`Smooth`, ripples: mark`Some ripples`, bumpy: mark`Possibly bumpy` };
function viewRoute(f) {
  const [d, a] = ends(f), w = F.windsAlong(f, d, a), sg = F.sigmetsOn(f, d, a), lm = F.landmarks(S.table, f, d, a), pr = F.progress(f, 0);
  let fig = ''; if (w) { const r = rng('wind'), mx = Math.max(40, ...w.pts.map(p => Math.abs(p.tail))), bw = 320 / w.pts.length; fig = `<svg class="fig" viewBox="0 0 330 168" role="img" aria-label="${tr`Tailwind and headwind along the route`}"><path class="ink" d="${line(2, 84, 328, 84, r)}"/>${w.pts.map((p, i) => { const h = p.tail / mx * 58, x = 6 + i * bw, y = h > 0 ? 84 - h : 84; return `<path d="${hatch(x, y, bw - 8, Math.abs(h), r, 5)}" class="ink" style="stroke:${h > 0 ? 'var(--green)' : 'var(--red)'};stroke-width:1.2"/><path d="${box(x, y, bw - 8, Math.abs(h), r, .5)}" class="ink"/><text x="${x + (bw - 8) / 2}" y="${h > 0 ? y - 6 : y - h + 17}" text-anchor="middle">${Math.abs(p.tail)}</text>`; }).join('')}<text class="s" x="2" y="166">${d.iata}</text><text class="s" x="328" y="166" text-anchor="end">${a.iata}</text></svg><p class="soft small">${tr`<span style="color:var(--green)">Above the line</span> the wind pushes you along; <span style="color:var(--red)">below</span> it holds you back. Knots at about 34,000 ft.`}</p>`; }
  return `<h1>${tr`Route`}</h1><div class="map"><canvas id="land"></canvas><svg id="map" role="img" aria-label="${tr`Sketch map from ${esc(d.city)} to ${esc(a.city)}`}"></svg><svg id="map-live" class="live" aria-hidden="true"></svg></div><div class="legs" role="group" aria-label="${tr`Part of the flight to show`}" id="legs">${legsHTML(f)}</div><p class="soft small" id="caption"></p>${gpsBlock(f)}
  ${rule('rw')}<h2>${tr`Out of your window`}</h2><div class="row seatrow">${seatField(f)}<div class="pick" role="group" aria-label="${tr`Side of the aircraft`}">${sidePick(f)}</div></div><p class="soft" id="seatline">${seatLine(f)}</p><div id="window">${windowHTML(f)}</div>
  ${rule('r1')}<h2>${tr`Winds aloft`}</h2>${w ? `${fig}<h3>${tr`How the ride looks`}</h3><table class="num"><tr><th>${tr`Time`}</th><th>${tr`Wind`}</th><th>${tr`Outside`}</th><th>${tr`Ride hint`}</th></tr>${w.pts.filter(p => p.fr > 0 && p.fr < 1).map(p => `<tr><td class="nw">${dur(p.t - pr.off)}</td><td class="nw">${Math.round(p.dir)}° ${Math.round(p.spd)} kt</td><td>${temp(p.temp)}</td><td>${tr(RIDE[p.ride])}</td></tr>`).join('')}</table><p class="soft small">${tr`The hint comes only from how sharply forecast wind changes with height. It cannot see storms or mountain waves. Times are after takeoff.`}</p>` : `<p class="soft">${F.depTime(f) - Date.now() > 7 * 24 * HOUR ? tr`Winds appear a week before departure.` : tr`No wind forecast saved yet.`}</p>`}
  ${rule('r2')}<h2>${tr`Warnings near your path`}</h2>${sg.length ? sg.map((s, i) => `<div class="notice"><div class="hd">${dab(s.inTime ? LV[2] : LV[1], s.id)}<h4>${esc(F.hazard(s)[0].toUpperCase() + F.hazard(s).slice(1))}${tr`, `}${esc((s.area ?? '').replace(/^[A-Z]{4} /, '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()))}</h4></div><div class="bd"><p>${s.crosses ? tr`Crosses your path` : tr`About ${dist(s.near)} from your path`}${tr`. `}${s.inTime ? tr`Still valid when you get there.` : tr`Valid only outside your passing time.`}${s.top ? tr` Tops near ${Number(s.top).toLocaleString('en-US')} ft.` : ''}</p><p class="soft small">${tr`Valid ${zulu(s.from)} to ${zulu(s.to)}`}</p><details><summary>${tr`Original SIGMET`}</summary><p class="raw tele">${esc(s.raw)}</p></details></div></div>`).join('') : `<p>${f.hazards ? tr`No SIGMETs within ${dist(250)} of your path as of ${zulu(f.hazards.fetched)}.` : tr`Not fetched yet.`}</p><p class="soft small">${tr`SIGMETs last only a few hours, so check again before you go.`}</p>`}
  ${rule('r3')}<h2>${tr`Airports along the way`}</h2>${lm.length ? `<table class="num">${lm.map(l => `<tr><td class="nw">${dur(l.t - pr.off)}</td><td>${esc(l.a.city)} (${l.a.iata})<span class="soft">${tr`, ${l.a.cc}, ${dist(l.km)} off`}</span></td><td>${tr(l.side)}</td></tr>`).join('')}</table><p class="soft small">${tr`Times are after takeoff, along the shortest path.`}</p>` : `<p class="soft">${tr`None close to the path.`}</p>`}`;
}
/* ---------- GPS ---------- */
const LEGS = [['taxi-out', mark`Taxi out`], ['climb', mark`Climb`], ['cruise', mark`Cruise`], ['approach', mark`Approach`], ['taxi-in', mark`Taxi in`]];
/** The newest fix, if it belongs to this flight. */
const fixFor = f => S.gps?.p && S.rec === f.id ? S.gps.p : null;
/** What the map shows: the part the user picked, else the part they are flying, else the whole route. */
const shown = f => S.view ?? (fixFor(f) && S.phase) ?? 'cruise';
const legsHTML = f => LEGS.map(([k, l]) => `<button data-act="view" data-v="${k}" aria-pressed="${shown(f) === k}"${fixFor(f) && S.phase === k ? ' class="now"' : ''}>${tr(l)}</button>`).join('');
const onField = (f, a) => { const p = fixFor(f); return p && distance([p[1], p[2]], a.pos) < 9 && S.phase?.startsWith('taxi') ? local(a, [p[1], p[2]]) : null; };

/** The saved trail of a flight. It answers at once; points saved earlier join it as soon as they have been read. */
function openTrack(id) {
  let t = S.tracks.get(id); if (!t) S.tracks.set(id, t = { pts: [], loaded: false, saved: 0, v: 0 });
  if (!t.loaded) t.loading ??= kv.get(`track:${id}`).then(old => { const first = t.pts[0]?.[0] ?? Infinity; t.pts = [...(Array.isArray(old) ? old : []).filter(p => p[0] < first), ...t.pts]; t.loaded = true; t.v++; if (S.id === id && t.pts.length) { if (S.tab === 'airport') render(true); else if (S.tab === 'route') { drawMap(cur()).catch(e => console.error(e)); showNow(true); } } }).catch(() => { t.loading = null; });
  return t;
}
const trail = f => openTrack(f.id).pts;
/** Saved every so often, and whenever the app is put away. A trail that could not be read is never written over. */
async function saveTrack(now = false) {
  const id = S.rec ?? S.id, t = S.tracks.get(id); if (!t?.loaded || t.kept === t.pts.length || !now && Date.now() - t.saved < 15000) return; const n = t.pts.length; t.saved = Date.now();
  try { await kv.set(`track:${id}`, t.pts); t.kept = n; } catch { if (!S.full) toast(tr`This phone would not save the trail. Storage may be full.`); S.full = true; }
}
/** The runway in use according to the trail, or null. Remembered until the trail changes. */
function seenRunway(f, kind) {
  const t = openTrack(f.id), a = ends(f)[kind === 'dep' ? 0 : 1], p = fixFor(f), map = S.maps.get(a.icao), key = `${t.v}|${t.pts.length}|${p?.[0]}|${!!map}`, c = (t.seen ??= {})[kind]; if (c?.key === key) return c.r;
  let r = null; if (S.maps.has(a.icao) && !(kind === 'arr' && f.dep.icao === f.arr.icao)) try { r = runwayUsed(map, a, p && p !== t.pts.at(-1) ? [...t.pts, p] : t.pts, kind); } catch (e) { console.error(e); }
  t.seen[kind] = { key, r }; return r;
}
const either = l => l.length < 2 ? l.join('') : tr`${l.slice(0, -1).join(tr`, `)} or ${l.at(-1)}`;
function seenText(s, kind) { const id = `<strong>${esc(either(s.ids))}</strong>`; return s.stage === 'used' ? kind === 'arr' ? tr`You landed on runway ${id}.` : S.phase === 'taxi-out' ? tr`You are taking off on runway ${id}.` : tr`You took off from runway ${id}.` : s.stage === 'lined' ? tr`You seem to be lined up on runway ${id}.` : tr`You seem to be coming in to runway ${id}.`; }

/** The GPS log of a flight, opened like its trail. It says when the phone found a position or failed to, never where. */
function openLog(id) {
  let g = S.logs.get(id); if (!g) S.logs.set(id, g = { list: [], loaded: false, dirty: false, saved: 0 });
  if (!g.loaded) g.loading ??= kv.get(`gpslog:${id}`).then(old => { g.list = [...(Array.isArray(old) ? old : []), ...g.list]; g.loaded = true; if (S.id === id && g.list.length) showNow(true); }).catch(() => { g.loading = null; });
  return g;
}
function note(k, more, id = S.rec) { if (!id) return; const g = openLog(id); jot(g.list, k, Date.now(), more); g.dirty = true; saveLog(!/^(fix|coarse|jump)$/.test(k), id); }
async function saveLog(now = false, id = S.rec) {
  const g = S.logs.get(id); if (!g?.loaded || !g.dirty || !now && Date.now() - g.saved < 15000) return; g.dirty = false; g.saved = Date.now();
  try { await kv.set(`gpslog:${id}`, g.list); } catch { g.dirty = true; }
}
const logRows = f => logLines(openLog(f.id).list).map(([t, x]) => `<dt>${esc(t)}</dt><dd>${esc(x)}</dd>`).join('');
const logHTML = f => openLog(f.id).list.length ? `<details id="gpslog"><summary>${tr`GPS log`}</summary><p class="soft small">${tr`What your phone told JetLoc, in UTC. It holds no positions and stays on this phone unless you copy it.`}</p><dl class="words log">${logRows(f)}</dl><button class="btn" data-act="copylog">${tr`Copy the log`}</button></details>` : '';

/** How long something has lasted, to the second while it is short. */
const spell = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 60 ? tr`${s} s` : s < 600 ? tr`${Math.floor(s / 60)} min ${s % 60} s` : dur(ms); };
const STALE = 30000;
/** The live state of the search: how long it has run, what the phone last said, and when the last position came. */
function lookHTML() {
  const l = S.look; if (!l) return ''; const now = Date.now(), p = S.gps?.p, e = l.err;
  if (l.blocked) return `<p class="err">${tr`Location is blocked for JetLoc. Allow it in your phone’s settings, then come back here.`}</p>`;
  if (p && now - p[0] <= STALE) return '';
  // Counted from the last position or from the last new start, whichever is later.
  const from = Math.max(l.since, p?.[0] ?? 0), long = now - from;
  return `<p class="hand">${tr`Still searching: ${spell(long)}${l.back && from === l.since ? tr` since you came back to JetLoc` : ''}.`}</p>
  <p class="soft small">${p ? tr`Last position ${spell(now - p[0])} ago, at ${zulu(p[0])}.` : tr`No position yet since GPS was started.`} ${e ? tr`${spell(now - e.t)} ago your phone said it ${e.code === 3 ? tr`had no answer yet` : tr`could not get a position`}. JetLoc is still listening.` : tr`Your phone has not reported a problem.`}</p>
  <p class="soft small">${long < 5 * MIN ? tr`Hold the phone against a window and keep JetLoc on the screen. A first position can take several minutes in flight.` : tr`To check the phone itself, open Apple’s Compass app at the same window for a few minutes. If it shows no coordinates either, there is no signal here. Coming back to JetLoc starts a new search.`}</p>`;
}
/** Runs every second, and touches the page only where something has changed. */
function pulse() {
  const el = $('#look'), f = cur(); if (!el || !f || S.rec !== f.id || document.visibilityState !== 'visible') return; const h = lookHTML();
  const g = openLog(f.id), rows = $('#gpslog[open] .log'), seen = `${g.list.length}|${g.list.at(-1)?.to}`; if (rows && rows.dataset.k !== seen) { rows.dataset.k = seen; rows.innerHTML = logRows(f); }
  if (el.dataset.h === h) return;
  const flip = !el.dataset.h !== !h; el.dataset.h = h; el.innerHTML = h; if (flip) showNow();
}

function gpsBlock(f) { return `<div id="now">${nowHTML(f)}</div><div id="gps">${gpsHTML(f)}</div>`; }
/** The figures, which change every second. The buttons are kept apart, so that a tap is never lost to a redraw. */
function nowHTML(f) {
  const p = fixFor(f); if (!p) return ''; const [t, la, lo, alt, spd, hdg, acc] = p, at = [la, lo], old = Date.now() - t > STALE, n0 = v => Math.round(v).toLocaleString('en-US'), [, a] = ends(f);
  const box = (l, big, small) => `<div class="${old ? 'stale' : ''}"><span class="soft small">${l}</span><b>${big ?? tr`n/a`}</b>${big && small ? `<i class="soft">${small}</i>` : ''}</div>`, moving = hdg !== null && spd > 1.5;
  const speed = spd !== null && [`${n0(spd * 1.94384)} kt`, `${n0(spd * 3.6)} km/h`], height = alt !== null && [`${n0(Math.round(alt * 3.28084 / 100) * 100 + 0)} ft`, `${n0(Math.round(alt / 10) * 10 + 0)} m`], way = moving && [`${String(Math.round(hdg) % 360).padStart(3, '0')}°`, [tr`north`, tr`north-east`, tr`east`, tr`south-east`, tr`south`, tr`south-west`, tr`west`, tr`north-west`][Math.round(hdg / 45) % 8]];
  const lined = ['dep', 'arr'].map(k => [k, seenRunway(f, k)]).filter(([k, s]) => s && (k === 'dep' ? /taxi-out|climb/ : /approach|taxi-in/).test(S.phase));
  const near = S.near && Date.now() - S.near.t < 5000 ? S.near : S.near = { t: Date.now(), ...nearest(at) }, s = sun(at, Date.now());
  return `<div class="gps num">${box(tr`Ground speed`, ...(speed || []))}${box(tr`Altitude`, ...(height || []))}${box(tr`Heading`, ...(way || []))}</div>
  ${lined.map(([k, x]) => `<p class="lede">${seenText(x, k)}</p>`).join('')}<p>${near.a && !S.phase?.startsWith('taxi') ? tr`Nearest airport: ${esc(near.a.city)} (${near.a.iata}), ${dist(near.km)} away${hdg !== null ? tr`, to the ${{ ahead: tr`front`, behind: tr`rear`, left: tr`left`, right: tr`right` }[sideOf(hdg, bearing(at, near.a.pos))]}` : ''}. ` : ''}${S.phase === 'taxi-in' ? '' : tr`${dist(distance(at, a.pos))} to ${a.iata}. `}${s.alt > 0 ? tr`Sun ${Math.round(s.alt)}° above the horizon.` : tr`The sun is down.`}</p><p class="soft small">${old ? tr`These figures are from ${zulu(t)}.` : tr`Accurate to about ${n0(acc)} m.`}</p>`;
}
function gpsHTML(f) {
  const n = trail(f).length, log = logHTML(f), wipe = n > 1 ? `<button class="link" data-act="wipe">${tr`Clear the trail`}</button>` : '', on = S.watch !== null;
  if (on && S.rec !== f.id) { const o = S.list.find(x => x.id === S.rec); return `<p class="soft">${tr`GPS is on for ${esc(o?.number ?? tr`another flight`)}.`}</p><button class="link" data-act="gps">${tr`Stop GPS`}</button>`; }
  if (!on) return `<div class="row" style="margin-top:14px"><button class="btn" data-act="gps">${tr`Start GPS`}</button>${wipe}</div><p class="soft small">${tr`GPS works in airplane mode. Hold the phone near a window. Your position and trail stay on this phone.`}</p>${log}`;
  return `<div id="look">${lookHTML()}</div><label class="check"><input type="checkbox" data-act="awake" ${S.set.awake ? 'checked' : ''}><span>${tr`Keep the screen on for an unbroken trail`}</span></label><p class="soft small">${tr`The trail only grows while JetLoc is open on the screen. Locking the phone or changing app leaves a gap. A charger helps on a long flight.`}</p><div class="row"><button class="btn" data-act="gps">${tr`Stop GPS`}</button>${wipe}</div>${log}`;
}
/** Refreshes the figures, and the controls only when they have changed. */
function showNow(controls = false) { const f = cur(); if (!f) return; if ($('#now')) $('#now').innerHTML = nowHTML(f); if (controls && $('#gps')) { const open = $('#gpslog')?.open; $('#gps').innerHTML = gpsHTML(f); if (open && $('#gpslog')) $('#gpslog').open = true; } }
function caption(f) {
  const el = $('#caption'), v = shown(f), fr = S.frames.map; if (!el) return; const [d, a] = ends(f), taxi = v.startsWith('taxi'), x = v === 'taxi-out' || v === 'climb' ? d : a, live = fixFor(f);
  const rwy = !taxi && v !== 'cruise' && (seenRunway(f, x === d ? 'dep' : 'arr') ? tr`runway your GPS points to` : ground(f, x === d ? 'dep' : 'arr').likely && tr`likely runway`);
  const text = v === 'cruise' ? tr`The dotted line is the shortest path; your crew will fly something near it.${trail(f).length > 1 ? tr` The blue line is your GPS trail.` : ''}${fr?.plane ? tr` The little plane goes by the timetable.` : ''} The shaded side is in darkness ${F.progress(f, Date.now()).phase === 'airborne' ? tr`now` : tr`halfway through the flight`}.`
    : taxi && S.maps.get(x.icao) ? tr`${esc(x.city)} on the ground.${fr?.route ? tr` The red line is a guess at the taxi route.` : ''}${trail(f).length > 1 ? tr` The blue line is your GPS trail.` : ''} Map: © OpenStreetMap contributors, through Overture Maps.`
    : tr`Around ${esc(x.city)}.${rwy ? tr` The dashed red line follows the ${rwy}.` : ''}${trail(f).length > 1 ? tr` The blue line is your GPS trail.` : ''} The coast is only roughly drawn this close.`;
  el.innerHTML = `${text}${S.view && live && S.phase && v !== S.phase ? ` <button class="link" data-act="view" data-v="">${tr`Follow me again`}</button>` : live && !S.phase ? tr` You do not seem to be on this flight yet, so nothing is being recorded.` : ''}`;
}

/** Puts the trail and the dot over a map that stays still. */
function drawLive(key) {
  const el = $(`#${key}-live`), fr = S.frames[key], f = cur(); if (!el || !fr || fr.f !== f) return; const { X, W: WW, H: HH, ap: at, reach } = fr, t = openTrack(f.id), p = fixFor(f), ground_ = /taxi/.test(fr.view);
  const all = at ? t.pts.filter(q => Math.abs(q[1] - at.pos[0]) < 3 && distance([q[1], q[2]], at.pos) < (reach ?? 25)) : t.pts, last = p ?? t.pts.at(-1) ?? null;
  // The dot glides to a new fix, so the trail stops one fix short and never runs ahead of it.
  const pts = p ? all.filter(q => q[0] < p[0]) : all, key2 = `${t.v}|${pts.length}|${fr.t}`;
  if (el.dataset.k !== key2) {
    el.dataset.k = key2; let solid = '', lost = '', prev = null, xy = null;
    for (const q of pts) { const [x, y] = X([q[1], q[2]]); if (!prev) solid += `M${x.toFixed(1)} ${y.toFixed(1)}`; else if (gap(prev, q)) { lost += `M${xy[0].toFixed(1)} ${xy[1].toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`; solid += `M${x.toFixed(1)} ${y.toFixed(1)}`; } else if (Math.hypot(x - xy[0], y - xy[1]) > (q === pts.at(-1) ? 0 : 1.2)) solid += `L${x.toFixed(1)} ${y.toFixed(1)}`; else { prev = q; continue; } prev = q; xy = [x, y]; }
    el.setAttribute('viewBox', `0 0 ${WW} ${HH}`); const pip = $('.pip', el); el.innerHTML = `<path class="halo" d="${solid}"/><path class="lost" d="${lost}"/><path class="trail" d="${solid}"/>`; if (pip) el.append(pip);
  }
  let g = $('.pip', el); if (!last) { g?.remove(); return; }
  const [x, y] = X([last[1], last[2]]), old = !p || Date.now() - last[0] > 2 * MIN, fresh = !g, was = g?.at; if (x < -20 || y < -20 || x > WW + 20 || y > HH + 20) { g?.remove(); return; }
  if (fresh) { el.insertAdjacentHTML('beforeend', '<g class="pip"><circle class="acc" style="stroke:none"/><path d="M0 -12.5 3.8 -5.5H-3.8z"/><circle r="3.4"/></g>'); g = $('.pip', el); }
  g.classList.toggle('jump', fresh || Math.hypot(x - was[0], y - was[1]) > 45); g.classList.toggle('old', old); g.at = [x, y]; g.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  // How wide the doubt is, drawn only when it is wider than the dot.
  const one = X([last[1] + .01, last[2]]), r = last[6] / 1111.95 * Math.hypot(one[0] - x, one[1] - y); $('.acc', g).setAttribute('r', p && !old && r > 7 && ground_ ? Math.min(r, 80).toFixed(1) : 0);
  const nose = $('path', g), h = last[5]; nose.style.display = h === null || !(last[4] > 1.5) ? 'none' : ''; if (h !== null) { const q = X(offset([last[1], last[2]], h, ground_ ? .1 : 3)); nose.setAttribute('transform', `rotate(${(Math.atan2(q[1] - y, q[0] - x) * 57.296 + 90).toFixed(1)})`); }
}

/** A flight is recorded from 90 minutes before departure until an hour after it is on the ground, and only while the phone is on it. */
function recording(f, p) {
  if (!S.phase || p[0] < F.depTime(f) - 90 * MIN || p[0] > F.arrTime(f) + 12 * HOUR) return false;
  const down = seenRunway(f, 'arr'); return !(down?.stage === 'used' && p[0] - down.t > HOUR);
}
/** Lets the GPS set the arrival, and shows it at once where it matters. */
function timed(f, p, t, d, a) {
  const was = f.arr.gps ?? null, plan = { off: f.dep.runwayTime ?? F.depTime(f) + 15 * MIN, on: (f.arr.revised ?? f.arr.sched) - 8 * MIN }, g = arrivalByGPS(was, t.pts, p, S.phase, d, a, plan); if (g === was) return;
  f.arr = { ...f.arr, gps: g }; const moved = g.t !== was?.t || g.stage !== was?.stage; if (g.stage !== was?.stage || Date.now() - (t.timed ?? 0) > MIN) { t.timed = Date.now(); save(f); }
  if (moved && document.visibilityState === 'visible') { if (S.tab === 'change') showChange(); else if (S.tab === 'flight' && cur() === f && Date.now() - (t.shown ?? 0) > 20000) { t.shown = Date.now(); render(true); } }
}
function onFix(raw) {
  const f = S.list.find(x => x.id === S.rec); if (!f || S.watch === null) return; const p = reading(raw, S.gps?.p); if (!p) return;
  // A coarse guess from the network must not push out a good satellite fix.
  if (S.gps?.p && p[6] > 500 && S.gps.p[6] < 200 && p[0] - S.gps.p[0] < 5 * MIN) return note('coarse', { acc: p[6] }); if (!S.sieve(p)) return note('jump');
  S.look.err = null; S.look.blocked = false; note('fix', { acc: p[6] });
  const first = !S.gps?.p, [d, a] = ends(f), t = openTrack(f.id), was = S.phase, runs = () => ['dep', 'arr'].map(k => seenRunway(f, k)).map(s => s ? s.stage + s.ids : '').join('|'), ran = S.ran ?? ''; S.gps = { p };
  // Two fixes in a row have to agree before the map changes.
  const ph = phaseOf(p, d, a, was); if (ph === was || first || ph === S.next) S.phase = ph; S.next = ph;
  if (recording(f, p) && worth(t.pts.at(-1), p)) { t.pts.push(p); saveTrack(); }
  if (S.phase !== was) { if (S.phase === 'approach' || S.phase === 'taxi-in') S.end = 'arr'; if (S.view === S.phase) S.view = null; for (const x of [d, a]) if (!S.maps.has(x.icao)) airportMap(x.icao).catch(() => {}); }
  if (recording(f, p)) timed(f, p, t, d, a);
  const now = runs(), told = now !== ran; S.ran = now;
  if (told) for (const k of ['dep', 'arr']) { const s = seenRunway(f, k); if (s?.stage === 'used' && s.ids.length === 1 && !f.used?.[k]) { f.used = { ...f.used, [k]: s.ids[0] }; if (f.taxi?.[k]?.runway) f.taxi = { ...f.taxi, [k]: { ...f.taxi[k], runway: null } }; save(f); if (Date.now() - s.t < MIN) toast(k === 'dep' ? tr`Taking off on runway ${s.ids[0]}.` : tr`Down on runway ${s.ids[0]}.`); } }
  if (cur() !== f || document.visibilityState !== 'visible') return; pulse();
  if (S.tab === 'airport') { const fr = S.frames.field, off = fr && onField(f, fr.ap) && outside(fr, p); if (S.phase !== was || told || off && !fr.wide) { render(true); if (off && S.frames.field) S.frames.field.wide = true; } else drawLive('field'); showNow(first); }
  if (S.tab === 'route') {
    const fr = S.frames.map, auto_ = shown(f) === S.phase, km = fr?.ap ? distance([p[1], p[2]], fr.ap.pos) : 0, zoom = fr?.reach && fr.close !== km < (fr.close ? 17 : 14), off = fr && auto_ && outside(fr, p) && Date.now() - fr.t > 20000;
    if (S.phase !== was || first) $('#legs').innerHTML = legsHTML(f); if (S.phase !== was || first || told && shown(f) !== 'cruise' || zoom || off) drawMap(f).catch(e => console.error(e)); else drawLive('map'); showNow(first);
  }
}
const outside = ({ X, W: w, H: h }, p) => { const [x, y] = X([p[1], p[2]]); return x < 10 || y < 10 || x > w - 10 || y > h - 10; };
/** A failure is only news. The phone keeps trying, and so does JetLoc, unless location is blocked. */
function onGPSError(e) {
  if (S.watch === null) return; const d = String(e.message ?? '').slice(0, 120) || null;
  if (e.code === 1) { navigator.geolocation.clearWatch(S.watch); S.look.blocked = true; note('blocked', { d }); }
  else { S.look.err = { code: e.code, t: Date.now() }; note(e.code === 3 ? 'timeout' : 'error', { d: e.code === 3 ? null : d }); }
  pulse();
}
/** Starts listening, or starts again: an iPhone can go quiet after the app has been in the background. */
function listen(back = false) { if (S.watch !== null) navigator.geolocation.clearWatch(S.watch); S.look = { since: Date.now(), back, err: null, blocked: false }; S.watch = navigator.geolocation.watchPosition(onFix, onGPSError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 120000 }); }
function startGPS(id = S.id, again = false) {
  if (!navigator.geolocation) return toast(tr`This browser has no GPS access.`); S.rec = id; S.gps = S.phase = S.next = S.near = null; S.ran = undefined; S.view = null; S.sieve = sieve(); openTrack(id); note(again ? 'resume' : 'start'); listen(again);
  navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (S.rec === id) note('allowed', { d: { granted: mark`allowed`, denied: mark`blocked`, prompt: mark`the phone will ask` }[p.state] ?? p.state }); }).catch(() => {});
  keepAwake(); kv.set('gps', { id, t: Date.now() }).catch(() => {});
  showNow(true); if (S.tab === 'route') $('#legs').innerHTML = legsHTML(cur());
}
function stopGPS() {
  navigator.geolocation.clearWatch(S.watch); note('stop'); saveTrack(true); S.watch = S.gps = S.look = S.phase = S.rec = null; keepAwake(); kv.del('gps').catch(() => {});
  if (S.tab === 'route' || S.tab === 'airport') render(true);
}
/** Carries on after the phone has closed the app in mid-flight. */
async function resumeGPS() { const g = await kv.get('gps').catch(() => null), f = g && S.list.find(x => x.id === g.id), now = Date.now(); if (!f || S.watch !== null) return; if (now > F.depTime(f) - 3 * HOUR && now < F.arrTime(f) + 2 * HOUR && now - g.t < 24 * HOUR) startGPS(f.id, true); else kv.del('gps').catch(() => {}); }
let lock = null;
async function keepAwake() {
  if (S.watch === null || !S.set.awake) { lock?.release().catch(() => {}); lock = null; return; } if (lock && !lock.released || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock.request('screen'); if (S.watch === null || !S.set.awake) keepAwake(); } catch { lock = null; }
}
function fade(c, WW, HH) { c.globalAlpha = 1; c.globalCompositeOperation = 'destination-in'; let g = c.createLinearGradient(0, 0, 0, HH); g.addColorStop(0, 'transparent'); g.addColorStop(.1, '#000'); g.addColorStop(.9, '#000'); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(0, 0, WW, HH); g = c.createLinearGradient(0, 0, WW, 0); g.addColorStop(0, 'transparent'); g.addColorStop(.06, '#000'); g.addColorStop(.94, '#000'); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(0, 0, WW, HH); }
let LAND = null;
/** Draws the part of the flight on show. Everything here stays still; drawLive() moves the dot and the trail over it. */
async function drawMap(f) {
  const el = $('#map'); if (!el) return; const v = shown(f), out = v === 'taxi-out' || v === 'climb', x = ends(f)[out ? 0 : 1]; S.frames.map = null;
  const still = () => el.isConnected && cur() === f && shown(f) === v;
  if (v !== 'cruise') { const m = await airportMap(x.icao); if (!still()) return; if (m && v.startsWith('taxi')) try { drawField(f, 'map', out ? 'dep' : 'arr'); return caption(f); } catch (e) { console.error(e); } }
  try { await readLand(); } catch { if (still()) $('#caption').textContent = tr`The coastline is not saved yet. Open this page once with a connection.`; return; }
  if (!still()) return; if (v === 'cruise') drawRoute(f); else await drawNear(f, x, out ? 'dep' : 'arr', v, still); if (still()) caption(f);
}
const ringsOf = () => LAND.rings ??= LAND.map(s => { const o = []; for (let i = 0; i < s.length; i += 2) o.push([s[i + 1], s[i]]); return o; });
/** Land and coast in the sketchbook style. */
function paintLand(c, X, anti, v) {
  const path = g => { c.beginPath(); let on = false; for (const p of g) { const [x, y] = X(p); on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; } c.closePath(); };
  for (const g of ringsOf()) if (!inside(anti, g)) { path(g); c.globalAlpha = 1; c.fillStyle = v('--paper'); c.fill(); c.globalAlpha = .5; c.fillStyle = v('--land'); c.fill(); c.globalAlpha = 1; }
  c.strokeStyle = v('--ink'); c.lineJoin = 'round'; for (const [w, o] of [[1.1, .85], [2.6, .12]]) { c.lineWidth = w; c.globalAlpha = o; for (const g of ringsOf()) { path(g); c.stroke(); } }
}
/** The country around one airport, for the climb and the approach. It closes in when the aircraft is near. */
async function drawNear(f, ap0, end, view, still) {
  const map = S.maps.get(ap0.icao) ?? null; if (!SIGHTS) await loadSights().catch(() => {}); if (!still()) return;
  const el = $('#map'), cv = $('#land'), here = fixFor(f), km = here ? distance([here[1], here[2]], ap0.pos) : 99, close = S.close = km < (S.close ? 17 : 14), R = close ? 19 : 78;
  const pj = projector(ap0.pos), [c, WW, HH] = fit(cv), k = Math.min(WW, HH) / 2 / (R / 6371), X = p => { const q = pj(p); return [WW / 2 + q[0] * k, HH / 2 + q[1] * k]; }, px = k / 6371;
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), r = rng(f.id + view), nite = night();
  c.save(); for (let i = 0; i < 4; i++) wash(c, WW * (.2 + r() * .6), HH * (.2 + r() * .6), WW * .5, HH * .42, nite ? '#2f4a86' : '#7fb0c6', r, { layers: 12, alpha: .035 });
  paintLand(c, X, [-ap0.pos[0], (ap0.pos[1] + 360) % 360 - 180], v); fade(c, WW, HH); c.restore();
  el.setAttribute('viewBox', `0 0 ${WW} ${HH}`); let o = ''; const taken = [], g = ground(f, end), P = n => n.toFixed(1);
  const label = (t, x, y, cls = '', w = 9) => { const L = broad(t) * w / 2 + 3; if (x < L || x > WW - L || y < 18 || y > HH - 6 || taken.some(q => Math.abs(q[0] - x) < q[2] + L && Math.abs(q[1] - y) < 18)) return false; taken.push([x, y, L]); o += `<text class="${cls}" x="${P(x)}" y="${P(y)}" text-anchor="middle">${esc(t)}</text>`; return true; };
  for (const q of close ? [5, 10, 15] : [25, 50]) { o += `<circle class="ink" cx="${WW / 2}" cy="${HH / 2}" r="${P(q * px)}" style="opacity:.35;stroke-dasharray:1 6"/>`; label(dist(q), WW / 2 + q * px * .707, HH / 2 + q * px * .707 + 5, 'sb', 7); }
  // The line out from, or in to, the runway that the GPS or the guess points to.
  const ids = g.runway && !g.seen ? [g.runway] : g.seen?.ids ?? g.likely?.ids ?? [];
  for (const x of map?.runways ?? []) {
    const [A, B] = [x.pts[0], x.pts.at(-1)], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, xy = p => X(globe(ap0, p)), [a, b] = [xy(A), xy(B)]; o += `<path class="ink" style="stroke-width:${close ? 3.4 : 2.4};stroke-linecap:butt" d="M${a.map(P)}L${b.map(P)}"/>`;
    x.ids.forEach((id, i) => { if (!ids.includes(id)) return; const [s, e] = i ? [B, A] : [A, B], m = (close ? 12 : 35) * 1000, u = [(e[0] - s[0]) / L, (e[1] - s[1]) / L], from = end === 'dep' ? e : [s[0] - u[0] * m, s[1] - u[1] * m], to = end === 'dep' ? [e[0] + u[0] * m, e[1] + u[1] * m] : s, [p, q] = [xy(from), xy(to)];
      o += `<path class="ink" style="stroke:var(--red);stroke-width:1.6;stroke-dasharray:7 6;opacity:${g.seen ? 1 : .6}" d="M${p.map(P)}L${q.map(P)}"/>`; const n = xy([s[0] - u[0] * (22 / px * 1000), s[1] - u[1] * (22 / px * 1000)]); label(id, n[0], n[1] + 6, 'on', 11); });
  }
  if (!map?.runways.length) o += `<circle cx="${WW / 2}" cy="${HH / 2}" r="4" class="ink" style="fill:var(--paper)"/>`;
  [[0, -16], [0, 32], [34, 6], [-34, 6]].some(([x, y]) => label(ap0.iata, WW / 2 + x, HH / 2 + y, '', 11));
  const town = (SIGHTS?.points ?? []).filter(p => p[0] === 'city' && Math.abs(p[2] - ap0.pos[0]) < 1 && distance([p[2], p[3]], ap0.pos) < R * 1.1).sort((a, b) => b[4] - a[4]).slice(0, close ? 4 : 7);
  for (const [, name, la, lo] of town) { const [x, y] = X([la, lo]); if (label(places(name), x, y - 7, 'sb', 7)) o += `<circle cx="${P(x)}" cy="${P(y)}" r="2" fill="var(--ink)"/>`; }
  o += `<path class="ink" d="M${WW - 22} 40V18m-5 7 5-8 5 8"/><text class="sb" x="${WW - 22}" y="56" text-anchor="middle">N</text>`;
  const w = F.metarOf(f, ap0.icao)?.wind; if (w?.dir != null && w.spd) o += `<path class="ink" style="stroke:var(--soft);stroke-width:2" transform="translate(${WW - 22} ${HH - 24}) rotate(${w.dir})" d="M0 -15V15M-5 8L0 15 5 8"/><text class="sb" x="${WW - 44}" y="${HH - 12}" text-anchor="end">${tr`Wind ${w.spd} kt`}</text>`;
  el.innerHTML = o; S.frames.map = { f, X, W: WW, H: HH, ap: ap0, view, close, reach: R * 2, t: Date.now() }; drawLive('map');
}
function drawRoute(f) {
  const el = $('#map'), cv = $('#land');
  const [d, a] = ends(f), mid = along(d.pos, a.pos, .5), pj = projector(mid), [c, WW, HH] = fit(cv), pts = Array.from({ length: 41 }, (_, i) => pj(along(d.pos, a.pos, i / 40))), flown = trail(f).filter(p => p[4] > 60), here = fixFor(f);
  // The frame grows if the real route leaves it, within reason.
  const span = [...pts, ...[...flown.filter((_, i) => i % 8 === 0), ...(here ? [here] : [])].map(p => [p[1], p[2]]).filter(p => Math.min(distance(p, d.pos), distance(p, a.pos), distance(p, mid)) < Math.max(900, distance(d.pos, a.pos) * .4)).map(pj)], xs = span.map(p => p[0]), ys = span.map(p => p[1]);
  const sx = Math.max(...xs) - Math.min(...xs), sy = Math.max(...ys) - Math.min(...ys), k = Math.min((WW - 84) / Math.max(sx, .004), (HH - 110) / Math.max(sy, .004)), cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, X = p => { const q = pj(p); return [WW / 2 + (q[0] - cx) * k, HH / 2 + (q[1] - cy) * k]; };
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim(), r = rng(f.id + 'map'), nite = night(), anti = [-mid[0], (mid[1] + 360) % 360 - 180];
  c.save(); for (let i = 0; i < 4; i++) wash(c, WW * (.2 + r() * .6), HH * (.2 + r() * .6), WW * .5, HH * .42, nite ? '#2f4a86' : '#7fb0c6', r, { layers: 12, alpha: .035 });
  paintLand(c, X, anti, v);
  // Night, painted in soft squares wherever the sun is below the horizon.
  const pr = F.progress(f, Date.now()), t = pr.phase === 'airborne' ? Date.now() : (pr.off + pr.on) / 2, ss = subsolar(t), G = 9; c.fillStyle = nite ? '#05081c' : '#26305e';
  for (let y = 0; y < HH; y += G) for (let x = 0; x < WW; x += G) { const qx = (x + G / 2 - WW / 2) / k + cx, qy = (y + G / 2 - HH / 2) / k + cy, rr = Math.hypot(qx, qy); if (rr > 3.1) continue; const b = Math.atan2(qx, -qy), la = mid[0] * Math.PI / 180, l2 = Math.asin(Math.sin(la) * Math.cos(rr) + Math.cos(la) * Math.sin(rr) * Math.cos(b)), lo = mid[1] * Math.PI / 180 + Math.atan2(Math.sin(b) * Math.sin(rr) * Math.cos(la), Math.cos(rr) - Math.sin(la) * Math.sin(l2)), alt = 90 - distance([l2 * 57.29578, lo * 57.29578], ss) / 111.195; if (alt < 0) { c.globalAlpha = Math.min(.2, -alt / 12 * .2); c.fillRect(x, y, G, G); } }
  // Fade the drawing out at its edges, like an unfinished page.
  fade(c, WW, HH); c.restore();
  el.setAttribute('viewBox', `0 0 ${WW} ${HH}`); const P = pts.map((_, i) => X(along(d.pos, a.pos, i / 40))), D = q => q.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(''), dn = Math.round(pr.p * 40); let o = '';
  const inView = ([x, y]) => x > -WW && x < 2 * WW && y > -HH && y < 2 * HH;
  for (const s of F.sigmetsOn(f, d, a)) { const q = s.coords.map(X); if (q.length > 2 && q.every(inView)) o += `<path d="${D(q)}Z" fill="var(--red)" fill-opacity=".13" stroke="var(--red)" stroke-width="1.5" stroke-dasharray="6 4"/>`; }
  o += `<path class="ink" style="stroke-width:2.2;stroke-dasharray:1.5 7" d="${D(P)}"/>${dn > 0 && !flown.length ? `<path class="ink" style="stroke:var(--red);stroke-width:2.6" d="${D(P.slice(0, dn + 1))}"/>` : ''}`;
  for (const w of F.windsAlong(f, d, a)?.pts.filter(p => p.fr > 0 && p.fr < 1) ?? []) { const [x, y] = X(w.pos), [x2, y2] = X([w.pos[0] + .3 * Math.cos((w.dir + 180) * .0174533), w.pos[1] + .3 * Math.sin((w.dir + 180) * .0174533) / Math.max(.1, Math.cos(w.pos[0] * .0174533))]), an = Math.atan2(y2 - y, x2 - x), L = 8 + w.spd / 7, ox = -Math.sin(an) * 16, oy = Math.cos(an) * 16; o += `<path class="ink" style="stroke:var(--soft);stroke-width:1.4" transform="translate(${x + ox} ${y + oy}) rotate(${an * 57.3})" d="M${-L / 2} 0Q0 -2 ${L / 2} 0M${L / 2 - 6} -4L${L / 2} 0L${L / 2 - 5} 4"/>`; }
  for (const [x, i] of [[d, 0], [a, 40]]) { const [px, py] = P[i], right = px > WW / 2; o += `<circle cx="${px}" cy="${py}" r="5" fill="var(--paper)" class="ink" style="fill:var(--paper);stroke-width:2"/><text x="${px + (right ? 4 : -4)}" y="${py + (py > HH / 2 ? 26 : -14)}" text-anchor="middle">${x.iata}</text>`; }
  if (pr.p > 0 && pr.p < 1 && !here) { const q = X(along(d.pos, a.pos, pr.p)), q2 = X(along(d.pos, a.pos, Math.min(1, pr.p + .01))), left = q2[0] < q[0], an = Math.atan2(q2[1] - q[1], q2[0] - q[0]) * 57.3; o += `<g transform="translate(${q}) rotate(${an}) scale(.26 ${left ? -.26 : .26}) translate(-60 -24)">${PLANE}</g>`; }
  el.innerHTML = o; S.frames.map = { f, X, W: WW, H: HH, view: 'cruise', plane: pr.p > 0 && pr.p < 1 && !here, t: Date.now() }; drawLive('map');
}

/* ---------- logbook ---------- */
function viewLog() {
  const now = Date.now(), sorted = [...S.list].sort((a, b) => F.depTime(b) - F.depTime(a)), up = sorted.filter(f => F.arrTime(f) > now).reverse(), past = sorted.filter(f => F.arrTime(f) <= now), flown = past.filter(f => !f.sample && f.status !== 'Canceled');
  const km = flown.reduce((s, f) => { const [d, a] = ends(f); return s + distance(d.pos, a.pos); }, 0), hrs = flown.reduce((s, f) => s + F.arrTime(f) - F.depTime(f), 0), ports = new Set(flown.flatMap(f => [f.dep.icao, f.arr.icao])), types = new Set(flown.map(f => f.plane?.info?.icaoType ?? f.aircraft?.model).filter(Boolean));
  const row = f => { const [d, a] = ends(f); return `<button class="entry" data-act="open" data-v="${esc(f.id)}"><strong>${tr`${esc(d.city)} to ${esc(a.city)}`}</strong><span class="num">${esc(f.number)}</span><span class="soft">${zh() ? `${dayYear(F.depTime(f), d.tz)}年` : ''}${day(F.depTime(f), d.tz)}${zh() ? '' : ` ${dayYear(F.depTime(f), d.tz)}`}${f.sample ? tr`, sample` : ''}</span><span class="soft num">${time(F.depTime(f), d.tz)}</span></button>`; };
  const all = links(), rows = l => l.map((f, i) => { const c = all.find(c => c.prev === f && c.next === l[i + 1] || c.next === f && c.prev === l[i + 1]); return `${row(f)}${c ? `<p class="hand soft joined">${esc(waitText(c))}</p>` : ''}`; }).join('');
  return `<h1>${tr`Logbook`}</h1><div class="acts"><button class="btn solid" data-act="add">${tr`Add a flight`}</button></div>
  ${up.length ? `${rule('l1')}<h2>${tr`Ahead`}</h2>${rows(up)}` : ''}${past.length ? `${rule('l2')}<h2>${tr`Flown`}</h2>${rows(past)}` : ''}
  ${flown.length ? `${rule('l3')}<h2>${tr`So far`}</h2><dl class="facts">${[[tr`Flights`, flown.length], [tr`Distance`, dist(km)], [tr`In the air`, dur(hrs)], [tr`Airports`, ports.size], [tr`Types`, types.size || null], [tr`Round the world`, `${(km / 40075).toFixed(2)}×`]].filter(x => x[1] !== null).map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>` : ''}
  ${rule('l4')}<h2>${tr`Settings`}</h2>${choice(zh() ? '语言 Language' : 'Language 语言', 'lang', [['en', 'English'], ['zh', '简体中文']])}${choice(tr`Paper`, 'theme', [['auto', tr`Match phone`], ['day', tr`Day`], ['night', tr`Night`]])}<div class="two">${choice(tr`Temperature`, 'temp', [['C', tr`Celsius`], ['F', tr`Fahrenheit`]])}${choice(tr`Distance`, 'dist', [['km', tr`Kilometres`], ['mi', tr`Miles`], ['nm', tr`Nautical miles`]])}</div>
  <h3>${tr`Backup`}</h3><p class="soft">${tr`Flights are stored only on this phone. A backup holds your flights but not your GPS trails or logs.`}</p><div class="row"><button class="btn" data-act="export">${tr`Save a backup`}</button><button class="btn" data-act="import">${tr`Restore`}</button></div><input type="file" id="file" accept="application/json,.json" hidden>
  ${rule('l5')}<h3>${tr`About the data`}</h3><p class="soft small">${tr`For enthusiasts, never for flying or dispatch. Times and gates can change; trust the airport screens. Weather and SIGMETs: NOAA Aviation Weather Center. Schedules: Flighty messages you import, times you type, or AeroDataBox if connected; when GPS is on, it sets the arrival time. Routes and airframes: adsbdb. Positions: FlyItalyADSB (flyitalyadsb.com, CC BY-SA 4.0) and adsb.lol. D-ATIS: atis.info. Delays: FAA. Winds: Open-Meteo. Airports: OurAirports. Airport maps: © OpenStreetMap contributors (ODbL), through Overture Maps. Coastlines, cities and sights: Natural Earth.`}</p>`;
}
const dayYear = (t, tz) => F.dayOf(t, tz).slice(0, 4);
const choice = (l, k, o) => `<label><span>${l}</span><select data-set="${k}">${o.map(([v, t]) => `<option value="${v}" ${S.set[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

function viewWelcome() { return `<div class="welcome"><h1>${tr`A sketchbook for the flight ahead`}</h1><div class="hero"><canvas id="sky"></canvas><svg id="hero" aria-hidden="true"></svg></div><p class="lede">${tr`Give it a flight number and a date. It fills in the rest, explains the weather and the notices in plain words, and keeps it all when you switch to airplane mode.`}</p><div class="row acts"><button class="btn solid" data-act="add">${tr`Add your flight`}</button><button class="link" data-act="sample">${tr`Look at a sample`}</button><button class="link" data-act="import">${tr`Restore a backup`}</button><button class="link" data-act="lang" lang="${zh() ? 'en' : 'zh-Hans'}">${zh() ? 'English' : '简体中文'}</button></div><input type="file" id="file" accept="application/json,.json" hidden></div>`; }

/* ---------- render ---------- */
function render(keep = false) {
  const f = cur(), v = $('#view'), y = scrollY, field = document.activeElement?.matches('#memo, #seat, .gatebox') ? document.activeElement : null, typing = field && [`#${field.id}`, field.value, field.selectionStart], paste = $('#paste')?.value, open = keep ? $$('details', v).map(d => d.open) : [];
  if (!f && S.tab !== 'log' || S.tab === 'change' && !link()) S.tab = 'flight'; head(); tabs();
  // A page that fails must say so. Leaving the old one up under a new tab looks like a dead button.
  let html; try { html = !S.list.length ? viewWelcome() : S.tab === 'log' || !f ? viewLog() : { flight: viewFlight, change: viewChange, weather: viewWeather, airport: viewAirport, notices: viewNotices, route: viewRoute }[S.tab](f); } catch (e) { console.error(e); html = `<h1>${tr`Sorry`}</h1><p>${tr`JetLoc could not draw this page. Your flight is still saved. Try refreshing it, or look at another tab.`}</p>`; }
  v.innerHTML = html;
  if (keep) { $$('details', v).forEach((d, i) => { d.open = !!open[i]; }); if (paste && $('#paste')) $('#paste').value = paste; const again = typing && $(typing[0]); if (again) { again.value = typing[1]; again.focus({ preventScroll: true }); again.setSelectionRange(typing[2], typing[2]); } scrollTo(0, y); } else scrollTo(0, 0);
  document.title = f && S.list.length ? tr`${f.number}, ${f.dep.iata} to ${f.arr.iata}` : 'JetLoc'; paint();
}
function paint() {
  const f = cur(), sky = $('#sky'), h = $('#hero'); if (sky) { const w = sky.getBoundingClientRect().width; h.setAttribute('viewBox', `0 0 ${w} 236`);
    if (f) { const [d, a] = ends(f); paintSky(sky, { ...skyFor(f, d), night: night() }); h.innerHTML = heroSVG(f, w, d, a); } else { paintSky(sky, { alt: 5, morning: true, clouds: .3, seed: 'hello', night: night() }); const q = arc(w, .56); h.innerHTML = `<path class="ink" style="stroke-dasharray:1.5 7;stroke-width:1.9" d="${q.d}"/><g transform="translate(${q.x} ${q.y}) rotate(${q.r}) scale(1.25) translate(-60 -24)">${PLANE}</g>`; } }
  if (f && S.tab === 'route') { openTrack(f.id); drawMap(f).catch(e => console.error(e)); loadSights(); }
  if (f && S.tab === 'change') drawChange();
  if (f && S.tab === 'airport') { openTrack(f.id); if (S.maps.get(ends(f)[S.end === 'dep' ? 0 : 1].icao)) drawField(f); else needMap(f); }
}
function tick() { const f = cur(); head(); if (!f) return; const c = $('#count'); if (c) { c.textContent = countdown(f, Date.now()); const h = $('#hero'), [d, a] = ends(f); h.innerHTML = heroSVG(f, h.getBoundingClientRect().width, d, a); } showChange(); showNow(); saveTrack(); saveLog(); if (S.tab === 'route' && S.frames.map?.view === 'cruise' && Date.now() - S.frames.map.t > 10 * MIN) drawMap(f).catch(e => console.error(e)); if ($('#window') && F.progress(f, Date.now()).phase === 'airborne') $('#window').innerHTML = windowHTML(f); }
/** Puts the chosen language to work. The page is redrawn by whoever calls it. */
async function tongue() { S.seen = null; await setLang(S.set.lang); document.documentElement.lang = zh() ? 'zh-Hans' : 'en'; try { localStorage.setItem('lang', S.set.lang ?? 'en'); } catch { /* only boot.js reads it */ } }
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4200); }
function theme() { const n = S.set.theme === 'night' || S.set.theme === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches; document.documentElement.dataset.theme = n ? 'night' : 'day'; $('meta[name=theme-color]').content = n ? '#171d38' : '#efe7d5'; }

/* ---------- adding flights ---------- */
const sheet = $('#sheet'), today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function askAdd(v = {}) { S.from = v.from ?? null; sheet.innerHTML = `<h2>${v.from ? tr`Onward from ${esc(v.from.city)}` : tr`Add a flight`}</h2><form id="find" novalidate><div class="two"><label><span>${tr`Flight number`}</span><input name="number" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="BA178" value="${esc(v.number)}"></label><label><span>${tr`Departure date`}</span><input name="date" type="date" required value="${esc(v.date ?? today())}"></label></div><p class="err" id="err" hidden></p><div class="row acts"><button class="btn solid">${tr`Find flight`}</button><button type="button" class="btn" data-act="flighty">${tr`Import from Flighty`}</button><button type="button" class="link" data-act="byhand">${tr`Enter it by hand`}</button><button type="button" class="link" data-act="close">${tr`Cancel`}</button></div></form>`; show(); }
// Shown when the server no longer knows this phone. Saved flights stay readable behind it.
function askCode() { const q = sheet.open && $('#find'); if (sheet.open && !q || S.asked && !q) return; S.asked = true; S.adding = q ? { number: q.number.value, date: q.date.value, from: S.from } : null; sheet.innerHTML = `<h2>${tr`Your access code`}</h2><p>${tr`JetLoc needs your code before it can fetch anything new. Your saved flights are still here.`}</p><form id="unlock" novalidate><label><span>${tr`Code`}</span><input name="code" type="password" required autocomplete="current-password" autocapitalize="none" spellcheck="false"></label><p class="err" id="err" role="alert" hidden></p><div class="row acts"><button class="btn solid">${tr`Unlock`}</button><button type="button" class="link" data-act="close">${tr`Not now`}</button></div></form>`; show(); }
async function unlock(form) {
  const err = $('#err'), say = m => { err.textContent = m; err.hidden = false; }; if (!form.code.value.trim()) return say(tr`Enter the code you were given.`);
  const r = await fetch('/unlock', { method: 'POST', headers: { accept: 'application/json' }, body: new FormData(form), signal: AbortSignal.timeout(20000) }).catch(() => null), j = await r?.json().catch(() => null);
  if (!r?.ok) return say(j?.message && refusal(j) || tr`No answer from JetLoc. Check your connection and try again.`);
  S.asked = false; sheet.close(); toast(tr`Unlocked.`); if (S.adding) askAdd(S.adding); else refresh(cur());
}
function show() { if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const err = m => { const e = $('#err'); e.textContent = m; e.hidden = !m; };
async function find(form) {
  const number = form.number.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), date = form.date.value, b = $('.solid', form); if (!number) return err(tr`Type a flight number first.`); if (!date) return err(tr`Pick a date.`);
  if (!navigator.onLine) return err(tr`You are offline, so the lookup cannot run. You can still enter it by hand.`);
  b.disabled = true; b.textContent = tr`Looking…`; err('');
  try { const r = await api(`flight?number=${number}&date=${date}`), ok = r.flights.map(x => ({ ...x, source: r.source, date })).filter(x => ap(x.dep) && ap(x.arr));
    if (!ok.length) throw new Error(tr`That flight uses an airport JetLoc does not have. Try entering it by hand.`);
    const full = ok.filter(x => x.dep.sched && x.arr.sched); if (!full.length) return byHand({ ...ok[0], date }, r.reason === 'no_key' ? tr`Found the route. Please add the times from your booking, or go back and import the flight from Flighty.` : tr`Found the route, but no timetable for that date. Please add the times from your booking.`);
    if (full.length === 1) return adopt(full[0]);
    S.choices = full; sheet.innerHTML = `<h2>${tr`Which leg?`}</h2><p>${tr`${esc(number)} makes more than one hop that day.`}</p>${full.map((x, i) => { const d = ap(x.dep), a = ap(x.arr); return `<button class="entry" data-act="leg" data-v="${i}"><strong>${tr`${esc(d.city)} to ${esc(a.city)}`}</strong><span class="num">${time(x.dep.sched, d.tz)}</span></button>`; }).join('')}<div class="acts"><button class="link" data-act="close">${tr`Cancel`}</button></div>`;
  } catch (e) { if ($('#find')) { b.disabled = false; b.textContent = tr`Find flight`; err(e.name === 'TimeoutError' || e instanceof TypeError ? tr`The connection dropped before an answer came. Try again, or enter it by hand.` : e.message); } }
}
function askFlighty() { sheet.innerHTML = `<h2>${tr`Import from Flighty`}</h2><p>${tr`In Flighty, share the flight and copy the message. Paste all of it here. This works offline too.`}</p><form id="flighty" novalidate><label><span>${tr`Flighty message`}</span><textarea name="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="KLM 984 on 23 Dec 2026 …"></textarea></label><p class="err" id="err" role="alert" hidden></p><div class="row acts"><button class="btn solid">${tr`Import flight`}</button><button type="button" class="link" data-act="add">${tr`Back`}</button><button type="button" class="link" data-act="close">${tr`Cancel`}</button></div></form>`; show(); }
/** Says so when a flight that was just saved turns out to be a connection. */
const joined = (before, l = links()) => l.find(c => !before.some(b => b.id === c.id));
async function fromFlighty(form) {
  const text = form.text.value; if (!text.trim()) return err(tr`Paste the message from Flighty first.`);
  let all; try { all = parseFlighty(text, S.table); } catch (e) { return err(e.message); }
  // A second import of the same flight updates it. Details that Flighty left out are kept.
  const fresh = all.map(x => { const old = S.list.find(f => f.id === flightId(x)); return { ...x, imported: Date.now(), airline: { ...old?.airline, ...x.airline }, dep: { ...old?.dep, ...x.dep }, arr: { ...old?.arr, ...x.arr, gps: keepGPS(old, { dep: { ...old?.dep, ...x.dep }, arr: { ...old?.arr, ...x.arr } }, Date.now()) } }; });
  const before = links(); fresh.sort((x, y) => x.dep.sched - y.dep.sched);
  for (const x of fresh.slice(1)) { const id = flightId(x), f = { ...S.list.find(q => q.id === id), ...x, id }; S.list = [...S.list.filter(q => q.id !== id), f]; await save(f); }
  await adopt(fresh[0]); if (fresh.length > 1) { const c = joined(before); toast(tr`${fresh.length} flights imported. ${c ? tr`Connection found: ${waitText(c)}.` : tr`The others are in the logbook.`}`); }
}
function byHand(v = {}, msg = '') { S.draft = v; const d = v.dep && ap(v.dep), a = v.arr && ap(v.arr), T = (s, x) => s?.sched && x ? time(s.sched, x.tz) : '';
  sheet.innerHTML = `<h2>${v.id ? tr`Edit details` : tr`Flight details`}</h2>${msg ? `<p>${esc(msg)}</p>` : ''}<form id="hand" novalidate><div class="two"><label><span>${tr`Flight number`}</span><input name="number" autocapitalize="characters" autocomplete="off" value="${esc(v.number)}"></label><label><span>${tr`Departure date`}</span><input name="date" type="date" value="${esc(v.date ?? today())}"></label><label><span>${tr`From (JFK or KJFK)`}</span><input name="from" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(d?.iata)}"></label><label><span>${tr`To`}</span><input name="to" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(a?.iata)}"></label><label><span>${tr`Leaves, local time`}</span><input name="dt" type="time" value="${T(v.dep, d)}"></label><label><span>${tr`Lands, local time`}</span><input name="at" type="time" value="${T(v.arr, a)}"></label><label><span>${tr`Registration, if known`}</span><input name="reg" maxlength="10" autocapitalize="characters" autocomplete="off" value="${esc(v.aircraft?.reg)}"></label></div><p class="soft small" style="margin-top:18px">${tr`Terminals and gates, if known`}</p><div class="two"><label><span>${tr`Leaves from terminal`}</span><input name="term" maxlength="12" autocapitalize="characters" autocomplete="off" value="${esc(v.dep?.terminal)}"></label><label><span>${tr`Departure gate`}</span><input name="gate" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(knownGate(v.dep?.gate))}"></label><label><span>${tr`Arrives at terminal`}</span><input name="aterm" maxlength="12" autocapitalize="characters" autocomplete="off" value="${esc(v.arr?.terminal)}"></label><label><span>${tr`Arrival gate`}</span><input name="agate" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(knownGate(v.arr?.gate))}"></label></div><p class="err" id="err" hidden></p><div class="row acts"><button class="btn solid">${tr`Save flight`}</button><button type="button" class="link" data-act="close">${tr`Cancel`}</button></div></form>`; show(); }
function fromHand(form) {
  const g = n => form[n].value.trim().toUpperCase(), v = S.draft ?? {}, d = F.findAirport(S.table, g('from')), a = F.findAirport(S.table, g('to')); if (!g('number')) return err(tr`Add a flight number.`); if (!form.date.value) return err(tr`Add the departure date.`);
  if (!d || !a) return err(tr`JetLoc does not know the airport “${g(!d ? 'from' : 'to')}”. Use its three- or four-letter code.`); if (d === a) return err(tr`The two airports are the same.`); if (!form.dt.value || !form.at.value) return err(tr`Add both times, as printed on your booking.`);
  const dt = F.zoned(form.date.value, form.dt.value, d.tz), least = distance(d.pos, a.pos) / 1150 * HOUR; let at = F.zoned(F.dayOf(dt, a.tz), form.at.value, a.tz); while (at - dt < least) at += 24 * HOUR; if (at - dt > 24 * HOUR) at -= 24 * HOUR;
  if (at - dt < least) return err(tr`Those times look too short for this distance. Check them against your booking.`);
  const keep = (s, x, t) => ({ ...(s && ap(s) === x ? s : {}), icao: x.icao, iata: x.iata, sched: t, ...(s?.sched === t ? {} : { revised: null, runwayTime: null }) });
  const same = v.id && v.dep && ap(v.dep) === d && ap(v.arr) === a, reg = g('reg');
  adopt({ ...v, number: g('number'), date: form.date.value, source: same && v.dep.sched === dt && v.arr.sched === at ? v.source : 'hand', status: v.status ?? 'Unknown', dep: { ...keep(v.dep, d, dt), gate: g('gate') || null, terminal: g('term') || null }, arr: { ...keep(v.arr, a, at), gate: g('agate') || null, terminal: g('aterm') || null }, aircraft: reg ? { ...(v.aircraft?.reg === reg ? v.aircraft : {}), reg } : v.aircraft?.model ? { model: v.aircraft.model } : null, ...(v.aircraft?.reg !== (reg || undefined) ? { plane: null } : {}), ...(same ? {} : { wx: null, winds: null, hazards: null, airport: null }) });
}
const flightId = x => { const [d, a] = ends(x); return x.id ?? `${x.number.replace(/\s/g, '')}-${x.date}-${d.iata}${a.iata}`; };
async function adopt(x) { const before = links(), [d, a] = ends(x), id = flightId(x), old = S.list.find(f => f.id === id); x.dep = { ...x.dep, icao: d.icao, iata: d.iata }; x.arr = { ...x.arr, icao: a.icao, iata: a.iata }; x.arr.gps = keepGPS(old, x, Date.now()); const f = { ...old, ...x, id, checked: x.source === 'aerodatabox' && !x.id ? Date.now() : x.checked ?? old?.checked };
  S.list = [...S.list.filter(q => q.id !== id), f]; S.id = id; S.view = null; S.tab = 'flight'; S.end = 'dep'; await save(f); kv.set('last', id); sheet.close(); render(); const c = joined(before); if (c) toast(tr`Connection found: ${waitText(c)}.`); navigator.storage?.persist?.(); refresh(f).then(auto); }
async function sample() { const t = Math.ceil((Date.now() + 2.5 * HOUR) / (5 * MIN)) * 5 * MIN, land = t + 415 * MIN, on = land + 125 * MIN;
  const next = { id: 'sample-onward', number: 'BA438', callsign: 'BAW438', airline: { name: 'British Airways', iata: 'BA', icao: 'BAW' }, sample: true, source: 'sample', status: 'Unknown', date: F.dayOf(on, 'Europe/London'), dep: { icao: 'EGLL', iata: 'LHR', sched: on, terminal: '5', gate: 'A12' }, arr: { icao: 'EHAM', iata: 'AMS', sched: on + 80 * MIN } };
  S.list = [...S.list.filter(f => f.id !== next.id), next]; await save(next); await adopt({ number: 'BA178', callsign: 'BAW178', airline: { name: 'British Airways', iata: 'BA', icao: 'BAW' }, sample: true, source: 'sample', status: 'Unknown', date: F.dayOf(t, 'America/New_York'), dep: { icao: 'KJFK', iata: 'JFK', sched: t }, arr: { icao: 'EGLL', iata: 'LHR', sched: land, terminal: '5', gate: 'B36' }, aircraft: { reg: 'G-XWBA', model: 'Airbus A350-1000' } }); }

async function choose(k, v) { const f = cur(); f.taxi = { ...f.taxi, [S.end]: { ...f.taxi?.[S.end], [k]: v } }; await save(f); render(true); }

/* ---------- actions ---------- */
const ACT = {
  tab: (v, b) => { const id = b?.dataset.id; if (id && id !== S.id) { S.id = id; S.view = null; kv.set('last', id); } if (b?.dataset.end) S.end = b.dataset.end; S.tab = v; render(); $('#view').focus({ preventScroll: true }); }, end: v => { S.end = v; render(true); }, whole: v => { S.whole = !!v; render(true); },
  runway: v => choose('runway', v || null), gate: v => { const [x, y] = v.split(',').map(Number); choose('gate', { name: cur()[S.end].gate, x, y }); }, refresh: async () => { S.asked = false; await refresh(cur(), true); auto(null, true); }, add: () => askAdd(), flighty: askFlighty, sample, close: () => sheet.close(),
  byhand: () => { const f = $('#find'); byHand({ number: f.number.value.toUpperCase(), date: f.date.value, ...(S.from ? { dep: { icao: S.from.icao, iata: S.from.iata } } : {}) }); }, edit: () => byHand(cur()), leg: v => adopt(S.choices[+v]), open: v => { S.id = v; S.view = null; kv.set('last', v); S.tab = 'flight'; S.end = 'dep'; render(); auto(); },
  gloss: (_, b) => { const r = b.closest('.raw'), on = b.getAttribute('aria-pressed') === 'true'; $$('button', r).forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', String(!on)); $(`#${r.id}-g`).textContent = on ? tr`Tap any group to see what it means.` : b.dataset.t; },
  remove: () => { const f = cur(); sheet.innerHTML = `<h2>${tr`Remove ${esc(f.number)}?`}</h2><p>${tr`This deletes its saved weather, notices and your note from this phone. It cannot be undone.`}</p><div class="row acts"><button class="btn solid" data-act="reallyremove">${tr`Remove flight`}</button><button class="link" data-act="close">${tr`Keep it`}</button></div>`; show(); },
  side: async v => { const f = cur(); f.side = v; f.sideFor = readSeat(f.seat)?.seat ?? null; seated(f); await save(f); },
  reallyremove: async () => { const id = S.id; if (S.rec === id) stopGPS(); S.tracks.delete(id); await DB.del(id); S.logs.delete(id); for (const k of ['track', 'gpslog']) kv.del(`${k}:${id}`).catch(() => {}); S.list = S.list.filter(f => f.id !== id); S.id = pick(); S.tab = S.list.length ? 'log' : 'flight'; sheet.close(); render(); },
  paste: async () => { const f = cur(), t = $('#paste').value, n = parseNotams(t); if (!t.trim()) return toast(tr`Paste some NOTAM text first.`); if (!n.length) return toast(tr`No NOTAMs recognised. Include the number and the A) to E) lines, or the US “!JFK 12/345” style.`); const added = mergeNotams(f, n); await save(f); $('#paste').value = ''; render(true); toast(tr`${n.length} read, ${Math.max(0, added)} new.`); },
  clearnotams: async () => { const f = cur(); f.notams = []; await save(f); render(true); toast(tr`Notices cleared.`); }, showall: (_, b) => { S.showAll = b.checked; render(true); },
  gps: () => S.watch === null ? startGPS() : stopGPS(), view: v => { S.view = v && !(v === S.phase && fixFor(cur())) ? v : null; $('#legs').innerHTML = legsHTML(cur()); drawMap(cur()).catch(e => console.error(e)); }, awake: (_, b) => { S.set.awake = b.checked; kv.set('settings', S.set); keepAwake(); },
  wipe: () => { sheet.innerHTML = `<h2>${tr`Clear this trail?`}</h2><p>${tr`This deletes the saved GPS trail of this flight from this phone, and any arrival time that came from it. It cannot be undone.`}</p><div class="row acts"><button class="btn solid" data-act="reallywipe">${tr`Clear the trail`}</button><button class="link" data-act="close">${tr`Keep it`}</button></div>`; show(); },
  copylog: async () => { const f = cur(), text = [tr`JetLoc GPS log, ${f.number}, ${f.date}`, navigator.userAgent, matchMedia('(display-mode: standalone)').matches ? tr`Opened from the home screen` : tr`Opened in the browser`, '', ...logLines(openLog(f.id).list).map(l => l.join('  '))].join('\n'); try { await navigator.clipboard.writeText(text); toast(tr`GPS log copied.`); } catch { toast(tr`This phone would not copy it. A screenshot works too.`); } },
  reallywipe: async () => { const f = cur(); if (f.arr.gps) { f.arr = { ...f.arr, gps: null }; await save(f); } S.tracks.set(f.id, { pts: [], loaded: true, saved: 0, v: 0 }); await kv.del(`track:${f.id}`).catch(() => {}); sheet.close(); render(true); toast(tr`Trail cleared.`); },
  export: () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'jetloc', version: 1, flights: S.list }, (k, v) => v === Infinity ? 'Infinity' : v)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = `jetloc-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }, import: () => $('#file').click(),
  hop: v => { S.id = v; S.view = null; S.end = 'dep'; kv.set('last', v); render(); auto(); }, link: v => { S.link = v; S.tab = 'change'; render(); }, onward: () => { const f = cur(), a = ends(f)[1]; askAdd({ from: a, date: F.dayOf(F.arrTime(f), a.tz) }); },
  step: (v, b) => { const c = link(), done = { ...mine(c).done }; if (b.checked) done[v] = Date.now(); else delete done[v]; keep(c, { done }); showChange(); },
  shift: (v, b) => { const c = link(), end = b.dataset.end; shift(c, end, v === '0' ? null : +v * MIN); },
  apart: async v => { const c = links().find(x => x.id === v); await keep(c, { off: true, on: false }); S.tab = 'flight'; render(); toast(tr`Kept as two separate flights.`); },
  joinup: async v => { const c = possible(S.list, ends).find(x => x.id === v); await keep(c, { off: false, on: true }); S.link = v; S.tab = 'change'; render(); },
  lang: async () => { S.set.lang = zh() ? 'en' : 'zh'; kv.set('settings', S.set); await tongue(); render(); },
  update: () => { S.reload = true; S.waiting?.postMessage('update'); },
};
async function restore(file) { try { const j = JSON.parse(await file.text(), (k, v) => v === 'Infinity' ? Infinity : v); if (j.app !== 'jetloc' || !Array.isArray(j.flights)) throw 0; const ok = j.flights.filter(f => typeof f?.id === 'string' && f.number && f.dep?.sched && f.arr?.sched && ap(f.dep) && ap(f.arr)); for (const f of ok) await DB.put(f); S.list = await DB.all(); S.id ??= pick(); S.tab = 'log'; render(); toast(tr`${ok.length} flight${ok.length === 1 ? '' : 's'} restored.`); } catch { toast(tr`That file is not a JetLoc backup.`); } }
const pick = () => { const n = Date.now(), all = links(), s = [...S.list].sort((a, b) => F.depTime(a) - F.depTime(b)); return (s.find(f => F.arrTime(f) + (all.some(c => c.prev === f) ? 0 : 3 * HOUR) > n) ?? s.at(-1))?.id ?? null; };
/** Fetches what has gone stale: this flight first, then the others of the same trip, so that all of it is there offline. */
async function auto(_, now = false) {
  const f = cur(); if (!f || document.visibilityState !== 'visible') return;
  for (const x of [f, ...tripOf(f, links()).filter(x => x !== f)]) if (S.list.includes(x) && Date.now() - (x.updated ?? 0) > (x === cur() || S.tab === 'change' ? 10 : 30) * MIN || now && x !== f) await refresh(x);
}
/** Once per connection, opens its page when the app is opened between the two flights. */
function between() { const now = Date.now(), c = links().find(c => { const k = plan(c, now).phase; return k === 'here' && S.jumped !== c.id; }); if (!c || S.tab === 'log') return false; S.jumped = S.link = c.id; if (S.id !== c.prev.id && S.id !== c.next.id) S.id = c.next.id; S.tab = 'change'; return true; }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act]?.(b.dataset.v, b); else if (e.target === sheet) sheet.close(); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'find') find(e.target); if (e.target.id === 'hand') fromHand(e.target); if (e.target.id === 'flighty') fromFlighty(e.target); if (e.target.id === 'unlock') unlock(e.target); });
document.addEventListener('change', e => { const t = e.target; if (t.id === 'bags') { keep(link(), { bags: t.value }); showChange(); } else if (t.dataset.set) { S.set[t.dataset.set] = t.value; kv.set('settings', S.set); if (t.dataset.set === 'lang') tongue().then(() => { render(true); $('[data-set=lang]')?.focus({ preventScroll: true }); }); else { theme(); render(true); } } else if (t.id === 'seat') { const f = cur(), s = readSeat(t.value); if (s) t.value = f.seat = s.seat; seated(f); save(f); } else if (t.id === 'file' && t.files[0]) restore(t.files[0]); });
let mt; document.addEventListener('input', e => { if (/^(memo|seat)$/.test(e.target.id)) { const f = cur(); f[e.target.id] = e.target.value; clearTimeout(mt); mt = setTimeout(() => save(f), 400); }
  if (e.target.classList.contains('gatebox')) { const c = link(), [end, k] = e.target.id.split('-'), f = end === 'arr' ? c.prev : c.next, v = e.target.value.trim().toUpperCase() || null; f[end] = { ...f[end], [k]: v }; clearTimeout(mt); mt = setTimeout(() => { save(f); if (S.tab === 'change') { showChange(); drawChange(); } }, 700); } });
addEventListener('online', () => { head(); auto(); }); addEventListener('offline', head); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (S.watch !== null) { note('show'); listen(true); pulse(); keepAwake(); } if (!sheet.open && between()) render(); tick(); auto(); } else { const f = cur(); if (f) save(f); note('hide'); saveTrack(true); } });
let rw = innerWidth, rt; addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(paint, 150); }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { theme(); render(true); });

(async () => {
  try { [S.table, S.list, S.set] = await Promise.all([F.loadAirports(), DB.all(), kv.get('settings').then(s => ({ ...S.set, ...s, pass: undefined }))]); const last = await kv.get('last'); S.id = S.list.some(f => f.id === last && F.arrTime(f) > Date.now()) ? last : pick(); await tongue(); between(); theme(); render(); auto(); resumeGPS(); setInterval(pulse, 1000); setInterval(tick, 20000); setInterval(auto, 60000); }
  catch (e) { console.error(e); $('#view').innerHTML = `<p class="loading">${tr`JetLoc could not open its storage. Private browsing can cause this. Try a normal window.`}</p>`; }
  if ('serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && S.reload) location.reload(); });
    const r = await navigator.serviceWorker.register('/sw.js').catch(() => null); const ready = w => { S.waiting = w; const t = $('#toast'); t.innerHTML = `${tr`A new version is ready.`} <button data-act="update" style="text-decoration:underline;padding:8px">${tr`Reload`}</button>`; t.style.pointerEvents = 'auto'; t.classList.add('on'); };
    if (r?.waiting && had) ready(r.waiting); r?.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w); }); }); }
})();
