// Reads the text that Flighty makes when a flight is shared. Runs on the device and needs no network.
import { zoned, dayOf, findAirport } from './flight.js';
import { distance } from './geo.js';
import { tr } from './i18n.js';

const H = 36e5, M = 6e4, MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Flighty writes the airline's name, so common names are turned into codes. An unknown name is kept as written.
const AIRLINES = `Aegean Airlines|A3|AEE;Aer Lingus|EI|EIN;Aeromexico|AM|AMX;Air Canada|AC|ACA;Air China|CA|CCA;Air Europa|UX|AEA;Air France|AF|AFR;Air India|AI|AIC;Air New Zealand|NZ|ANZ;airBaltic|BT|BTI;Alaska Airlines|AS|ASA;American Airlines|AA|AAL;ANA|NH|ANA;All Nippon Airways|NH|ANA;Asiana Airlines|OZ|AAR;Austrian Airlines|OS|AUA;Avianca|AV|AVA;British Airways|BA|BAW;Brussels Airlines|SN|BEL;Cathay Pacific|CX|CPA;China Airlines|CI|CAL;China Eastern Airlines|MU|CES;China Southern Airlines|CZ|CSN;Condor|DE|CFG;Copa Airlines|CM|CMP;Croatia Airlines|OU|CTN;Delta Air Lines|DL|DAL;easyJet|U2|EZY;Egyptair|MS|MSR;Emirates|EK|UAE;Ethiopian Airlines|ET|ETH;Etihad Airways|EY|ETD;Eurowings|EW|EWG;EVA Air|BR|EVA;Finnair|AY|FIN;Frontier Airlines|F9|FFT;Garuda Indonesia|GA|GIA;Gulf Air|GF|GFA;Hawaiian Airlines|HA|HAL;Iberia|IB|IBE;Icelandair|FI|ICE;IndiGo|6E|IGO;ITA Airways|AZ|ITY;Japan Airlines|JL|JAL;Jet2|LS|EXS;JetBlue|B6|JBU;Jetstar|JQ|JST;Kenya Airways|KQ|KQA;KLM|KL|KLM;Korean Air|KE|KAL;LATAM Airlines|LA|LAN;Loganair|LM|LOG;LOT Polish Airlines|LO|LOT;Lufthansa|LH|DLH;Luxair|LG|LGL;Malaysia Airlines|MH|MAS;Norwegian|DY|NOZ;Oman Air|WY|OMA;Pegasus Airlines|PC|PGT;Philippine Airlines|PR|PAL;Qantas|QF|QFA;Qatar Airways|QR|QTR;Royal Air Maroc|AT|RAM;Royal Jordanian|RJ|RJA;Ryanair|FR|RYR;SAS|SK|SAS;Scandinavian Airlines|SK|SAS;Saudia|SV|SVA;Scoot|TR|TGW;Singapore Airlines|SQ|SIA;South African Airways|SA|SAA;Southwest Airlines|WN|SWA;SWISS|LX|SWR;TAP Air Portugal|TP|TAP;Thai Airways|TG|THA;Transavia|HV|TRA;Turkish Airlines|TK|THY;United Airlines|UA|UAL;Vietnam Airlines|VN|HVN;Virgin Atlantic|VS|VIR;Virgin Australia|VA|VOZ;Vueling|VY|VLG;WestJet|WS|WJA;Widerøe|WF|WIF;Wizz Air|W6|WZZ`
  .split(';').map(x => { const [name, iata, icao] = x.split('|'); return { name, iata, icao }; });
const plain = s => s.toLowerCase().replace(/\b(air ?lines?|airways)\b/g, '').replace(/[^\p{L}\d]/gu, '');
const airlineOf = s => AIRLINES.find(a => a.iata === s || a.icao === s) ?? AIRLINES.find(a => plain(a.name) === plain(s)) ?? null;

const HEAD = /^(.*\S)\s*?\s(\d{1,4}[A-Z]?)\s+on\s+(.*\d{4})$/i;
const LEG = /^([↗↘]?)\s*(\d{1,2})[:.](\d{2})\s*([ap]\.?m\.?)?\s*(.*?)\s*\b([A-Z]{3})\s*(?:\+\d)?\s*(?:\(([^)]*)\))?$/iu;

function dateOf(s) {
  const m = s.match(/(\d{1,2})\s+(\p{L}{3,})\.?,?\s+(\d{4})$/u) ?? s.match(/(\p{L}{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/u); if (!m) return null;
  const [d, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]], i = MONTHS.indexOf(mon.slice(0, 3).toLowerCase()), t = Date.UTC(+m[3], i, +d);
  return i < 0 || new Date(t).getUTCDate() !== +d ? null : new Date(t).toISOString().slice(0, 10);
}
function legOf(line) {
  const m = line.match(LEG); if (!m) return null;
  let h = +m[2]; if (m[4]) h = h % 12 + (/^p/i.test(m[4]) ? 12 : 0); if (h > 23 || +m[3] > 59) return null;
  const z = m[5].match(/^(?:GMT|UTC)(?:([+\-−])(\d{1,2})(?::?(\d{2}))?)?$/i);
  return { arrow: m[1], clock: `${String(h).padStart(2, '0')}:${m[3]}`, code: m[6].toUpperCase(), status: m[7]?.trim() || null,
    // "GMT+1" is exact. Letters such as CET or IST are ambiguous, so the airport's own time zone is used for those.
    offset: z?.[1] ? (z[1] === '+' ? 1 : -1) * (+z[2] * 60 + +(z[3] ?? 0)) : null };
}
const instant = (date, leg, tz) => leg.offset === null ? zoned(date, leg.clock, tz) : Date.parse(`${date}T${leg.clock}:00Z`) - leg.offset * M;
function lengthOf(lines) {
  const l = lines.find(x => /^flight length/i.test(x)), n = r => +(l?.match(r)?.[1] ?? 0);
  return (n(/(\d+)\s*d/i) * 1440 + n(/(\d+)\s*h/i) * 60 + n(/(\d+)\s*m/i)) * M || null;
}
function place(lines, word) {
  const l = lines.find(x => word.test(x)), out = {}, t = l?.match(/\bTerminal\s+(.+?)(?=\s*[•·,]|\s+at\s+\d|$)/i)?.[1], g = l?.match(/\bGate\s+([\w-]+)/i)?.[1];
  if (t) out.terminal = t; if (/[a-z0-9]/i.test(g ?? '')) out.gate = g; return out;
}

function readOne(lines, table) {
  const [, who, num, when] = lines[0].match(HEAD), label = `${who} ${num}`, bad = m => { throw new Error(`${label}: ${m}`); };
  const date = dateOf(when); if (!date) bad(tr`JetLoc could not read the date “${when}”.`);
  const legs = lines.slice(1).map(legOf).filter(Boolean), from = legs.find(l => l.arrow === '↗') ?? legs[0], to = legs.find(l => l.arrow === '↘') ?? legs[1];
  if (!from || !to || from === to) bad(tr`the departure and arrival lines are missing. Copy the whole message from Flighty.`);
  const d = findAirport(table, from.code), a = findAirport(table, to.code); if (!d || !a) bad(tr`JetLoc does not know the airport “${(d ? to : from).code}”.`);
  if (d === a) bad(tr`the two airports are the same.`);
  const dt = instant(date, from, d.tz), len = lengthOf(lines), least = distance(d.pos, a.pos) / 1150 * H;
  // The message gives no arrival date, so take the day that best matches the flight length, or the first one possible.
  const days = [-1, 0, 1, 2].map(n => instant(new Date(Date.parse(dayOf(dt, a.tz)) + n * 24 * H).toISOString().slice(0, 10), to, a.tz)).filter(t => t - dt >= least);
  const at = len ? days.sort((x, y) => Math.abs(x - dt - len) - Math.abs(y - dt - len))[0] : days[0];
  if (at === undefined || at - dt > 24 * H || len && Math.abs(at - dt - len) > 3 * H) bad(tr`the times do not fit the flight length. Check the message, or enter it by hand.`);
  const airline = airlineOf(who), side = (x, t, p) => ({ icao: x.icao, iata: x.iata, sched: t, revised: null, runwayTime: null, ...p });
  return { number: airline ? `${airline.iata}${num.toUpperCase()}` : label, date, source: 'flighty', sample: false,
    status: [from, to].some(l => /cancel/i.test(l.status)) ? 'Canceled' : /divert/i.test(to.status) ? 'Diverted' : 'Unknown', airline: airline ?? { name: who },
    dep: side(d, dt, place(lines, /^depart(ing|s|ed)\b/i)), arr: side(a, at, place(lines, /^arriv(ing|es|ed)\b/i)),
    flighty: { dep: from.status, arr: to.status, link: lines.join(' ').match(/https:\/\/live\.flighty\.app\/[\w-]+/)?.[0] ?? null } };
}

/** Every flight in the pasted text. Throws an error in plain words if any of it cannot be read. */
export function parseFlighty(text, table) {
  const blocks = []; for (const l of text.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe0e\ufe0f]/g, '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) { if (HEAD.test(l)) blocks.push([l]); else blocks.at(-1)?.push(l); }
  if (!blocks.length) throw new Error(tr`That does not look like a Flighty message. It should start with a line like “KLM 984 on 23 Dec 2026”.`);
  return blocks.map(b => readOne(b, table));
}
