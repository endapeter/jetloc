// NOTAM splitting and decoding for ICAO and US domestic formats, done on the device.

import { tr, zh } from './i18n.js';

const SUBJ = { LA: 'approach lights', LB: 'aerodrome beacon', LC: 'runway centreline lights', LE: 'runway edge lights', LH: 'high-intensity runway lights', LI: 'runway end lights', LP: 'PAPI glide lights', LR: 'landing area lighting', LT: 'runway threshold lights', LV: 'VASI glide lights', LX: 'taxiway centreline lights', LY: 'taxiway edge lights', LZ: 'touchdown zone lights',
  MA: 'movement area', MB: 'bearing strength', MC: 'clearway', MD: 'declared distances', MG: 'taxi guidance', MH: 'arresting gear', MK: 'parking area', MM: 'daylight markings', MN: 'apron', MP: 'aircraft stands', MR: 'runway', MS: 'stopway', MT: 'runway threshold', MU: 'runway turning bay', MW: 'strip', MX: 'taxiway', MY: 'rapid exit taxiway',
  FA: 'aerodrome', FB: 'friction measuring device', FC: 'ceiling measurement', FD: 'docking system', FF: 'fire and rescue', FG: 'ground movement control', FH: 'helicopter area', FI: 'de-icing', FJ: 'oils', FL: 'landing direction indicator', FM: 'weather service', FO: 'fog dispersal', FP: 'heliport', FS: 'snow removal equipment', FT: 'transmissometer', FU: 'fuel', FW: 'wind indicator', FZ: 'customs',
  IC: 'ILS', ID: 'ILS DME', IG: 'ILS glide path', II: 'ILS inner marker', IL: 'ILS localiser', IM: 'ILS middle marker', IN: 'localiser', IO: 'ILS outer marker', IS: 'ILS category I', IT: 'ILS category II', IU: 'ILS category III', IW: 'MLS', NA: 'radio navigation', NB: 'NDB', ND: 'DME', NM: 'VOR/DME', NN: 'TACAN', NT: 'VORTAC', NV: 'VOR', GA: 'GNSS', GW: 'GNSS area operations',
  PA: 'standard arrival', PB: 'standard VFR arrival', PC: 'contingency procedures', PD: 'standard departure', PE: 'standard VFR departure', PF: 'flow control', PH: 'holding procedure', PI: 'instrument approach', PK: 'VFR approach', PM: 'operating minima', PN: 'noise procedure', PO: 'obstacle clearance', PR: 'radio failure procedure', PT: 'transition altitude', PU: 'missed approach', PX: 'minimum holding altitude',
  CA: 'air/ground radio', CC: 'CPDLC', CD: 'controller-pilot data link', CE: 'en route radar', CG: 'ground-controlled approach', CP: 'precision radar', CR: 'surveillance radar', CS: 'secondary radar', CT: 'terminal radar',
  SA: 'ATIS', SB: 'reporting office', SC: 'area control', SE: 'flight information', SF: 'aerodrome flight information', SP: 'approach control', ST: 'tower', SV: 'volcano watch', OB: 'obstacle', OL: 'obstacle lights', OE: 'entry requirements', OA: 'aeronautical information',
  AA: 'minimum altitude', AC: 'control zone', AD: 'air defence zone', AE: 'control area', AF: 'flight information region', AN: 'area navigation route', AP: 'reporting point', AR: 'airway', AT: 'terminal area', AX: 'intersection', AZ: 'aerodrome traffic zone',
  RA: 'airspace reservation', RD: 'danger area', RM: 'military area', RO: 'overflying', RP: 'prohibited area', RR: 'restricted area', RT: 'temporary restricted area', WA: 'air display', WB: 'aerobatics', WC: 'captive balloon or kite', WD: 'demolition of explosives', WE: 'exercises', WF: 'air refuelling', WG: 'glider flying', WH: 'blasting', WJ: 'banner towing', WL: 'free balloon', WM: 'missile or gun firing', WP: 'parachuting', WR: 'radioactive or chemical material', WS: 'burning gas', WT: 'mass aircraft movement', WU: 'unmanned aircraft', WV: 'formation flight', WW: 'volcanic activity', WY: 'aerial survey', WZ: 'model flying' };
const COND = { AC: 'withdrawn for maintenance', AD: 'available for daylight operation', AF: 'flight checked and reliable', AG: 'ground checked only', AH: 'hours of service changed', AK: 'back to normal', AL: 'working, subject to earlier limits', AM: 'military operations only', AN: 'available for night operation', AO: 'operational', AP: 'available with prior permission', AR: 'available on request', AS: 'out of service', AU: 'not available', AW: 'completely withdrawn', AX: 'planned shutdown cancelled',
  CA: 'activated', CC: 'completed', CD: 'deactivated', CE: 'erected', CF: 'frequency changed', CG: 'downgraded', CH: 'changed', CI: 'identification changed', CL: 'realigned', CM: 'displaced', CN: 'cancelled', CO: 'operating', CP: 'operating on reduced power', CR: 'temporarily replaced', CS: 'installed', CT: 'on test, do not use',
  HA: 'braking action', HB: 'friction', HC: 'covered by compacted snow', HD: 'covered by dry snow', HE: 'covered by water', HF: 'clear of snow and ice', HG: 'grass cutting', HH: 'hazard', HI: 'covered by ice', HJ: 'launch planned', HK: 'bird migration', HL: 'snow clearance complete', HM: 'marked', HN: 'covered by wet snow or slush', HO: 'obscured by snow', HP: 'snow clearance in progress', HQ: 'operation cancelled', HR: 'standing water', HS: 'sanding', HT: 'approach by signal area only', HU: 'launch in progress', HV: 'work completed', HW: 'work in progress', HX: 'bird concentration', HY: 'snow banks', HZ: 'covered by frozen ruts',
  LA: 'on auxiliary power', LB: 'reserved for based aircraft', LC: 'closed', LD: 'unsafe', LE: 'without auxiliary power', LF: 'subject to interference', LG: 'operating without identification', LH: 'unserviceable for heavier aircraft', LI: 'closed to IFR', LK: 'operating as a fixed light', LL: 'usable for a limited length and width', LN: 'closed at night', LP: 'prohibited', LR: 'restricted to runways and taxiways', LS: 'subject to interruption', LT: 'limited', LV: 'closed to VFR', LW: 'will take place', LX: 'operating with caution', TT: 'see plain-language text', XX: 'see plain-language text' };

const ABBR = { ABV: 'above', ACFT: 'aircraft', ACT: 'active', AD: 'aerodrome', ADDN: 'addition', ADJ: 'adjacent', AGL: 'above ground', ALS: 'approach lights', ALT: 'altitude', ALTN: 'alternate', AMSL: 'above sea level', AP: 'airport', APCH: 'approach', APN: 'apron', APRX: 'approximately', APV: 'approved', ARPT: 'airport', ARR: 'arrival', ASDA: 'accelerate-stop distance', ASPH: 'asphalt', ATC: 'air traffic control', AUTH: 'authorised', AVBL: 'available', AVGAS: 'avgas', AWY: 'airway', AZM: 'azimuth', BA: 'braking action', BCN: 'beacon', BLDG: 'building', BLW: 'below', BTN: 'between', BYD: 'beyond', CAT: 'category', CL: 'centreline', CLSD: 'closed', CLR: 'clear', COM: 'communications', CONC: 'concrete', CONST: 'construction', CTC: 'contact', CTR: 'control zone', CTL: 'control', DA: 'decision altitude', DEP: 'departure', DLA: 'delay', DLY: 'daily', DME: 'distance measuring equipment', DUE: 'due to', E: 'east', EB: 'eastbound', ELEV: 'elevation', EMERG: 'emergency', EQPT: 'equipment', EST: 'estimated', EXC: 'except', EXP: 'expect', FL: 'flight level', FLT: 'flight', FM: 'from', FNA: 'final approach', FREQ: 'frequency', FT: 'feet', GND: 'ground', GP: 'glide path', GS: 'glide slope', HEL: 'helicopter', HR: 'hours', HRS: 'hours', IAP: 'instrument approach procedure', ICAO: 'ICAO', INFO: 'information', INOP: 'not working', INT: 'intersection', INTL: 'international', INTST: 'intensity', KM: 'km', LDA: 'landing distance available', LDG: 'landing', LGT: 'lights', LGTD: 'lit', LOC: 'localiser', LVP: 'low visibility procedures', MAINT: 'maintenance', MAX: 'maximum', MEHT: 'minimum eye height', MIL: 'military', MIN: 'minutes', MNM: 'minimum', MSL: 'above sea level', N: 'north', NA: 'not authorised', NB: 'northbound', NE: 'northeast', NGT: 'night', NM: 'nautical miles', NML: 'normal', NR: 'number', NW: 'northwest', OBST: 'obstacle', OBSC: 'obscured', OPN: 'open', OPR: 'operating', OPS: 'operations', OTS: 'out of service', PAPI: 'PAPI glide lights', PARL: 'parallel', PAX: 'passengers', PCN: 'pavement strength', PERM: 'permanent', PPR: 'prior permission required', PROC: 'procedure', PROP: 'propeller', PSN: 'position', PWR: 'power', RCL: 'runway centreline', REF: 'reference', REQ: 'required', RMK: 'remark', RNAV: 'area navigation', RSTD: 'restricted', RTE: 'route', RVR: 'runway visual range', RWY: 'runway', RY: 'runway', S: 'south', SB: 'southbound', SE: 'southeast', SFC: 'surface', SID: 'standard departure', SKED: 'scheduled', SN: 'snow', STAR: 'standard arrival', STD: 'standard', SVC: 'service', SW: 'southwest', TEMPO: 'temporary', TFC: 'traffic', THR: 'threshold', THRU: 'through', TIL: 'until', TKOF: 'takeoff', TMA: 'terminal area', TODA: 'takeoff distance available', TORA: 'takeoff run available', TWR: 'tower', TWY: 'taxiway', TWYS: 'taxiways', U: 'and', UAS: 'drones', UFN: 'until further notice', UNLGTD: 'unlit', UNL: 'unlimited', UNSKED: 'unscheduled', 'U/S': 'unserviceable', US: 'unserviceable', VIS: 'visibility', W: 'west', WB: 'westbound', WDI: 'wind indicator', WEF: 'effective from', WI: 'within', WIP: 'work in progress', WX: 'weather', WKDAYS: 'weekdays', WKEND: 'weekend', XNG: 'crossing', XCP: 'except' };
const DIRS = /^(N|S|E|W|U|CL|DA|MIN|INT|CAT|AP)$/; // too ambiguous to expand unless in context

export function expand(text) {
  const words = text.split(/(\s+|(?<=\w)(?=[,;:()])|(?<=[,;:()])(?=\w)|(?<=\w)\.(?=\s|$))/);
  const inLetters = i => /^(TWY|TWYS|TAXIWAY|STAND|GATE|APN|APRON)$/.test(words.slice(0, i).filter(w => w?.trim()).at(-1) ?? '');
  return words.map((w, i) => { if (!w?.trim()) return w ?? '';
    const k = w.toUpperCase(); if (inLetters(i) && /^[A-Z]\d*$/.test(k)) return w;
    if (DIRS.test(k)) { if (k === 'CAT' && /^(I|II|III|1|2|3)/.test(words[i + 2] ?? '')) return 'category'; return w; }
    const m = k.match(/^([A-Z/]+)(\d.*)$/); if (!ABBR[k] && m && /^(RWY|TWY|FL)$/.test(m[1])) return `${ABBR[m[1]]} ${m[2]}`;
    const u = k.match(/^(\d+)(FT|NM|KM|HR|HRS|MIN)$/); if (u) return `${u[1]} ${u[2] === 'MIN' ? 'minutes' : ABBR[u[2]]}`;
    return ABBR[k] ?? w; }).join('').replace(/\s+/g, ' ').trim();
}
function sentence(t) {
  let s = expand(t); const letters = s.replace(/[^A-Za-z]/g, '');
  if (!letters) return s;
  // Shouted words become quiet; identifiers with digits, short codes and acronyms stay.
  s = s.replace(/\b[A-Z][A-Z']{3,}\b/g, w => /^(ILS|VOR|RNAV|RNP|ATIS|GNSS|TACAN|PAPI|ICAO|NOTAM|CPDLC|ASDE|MALSR|ALSF|TDZE|LNAV|VNAV|WAAS)$/.test(w) ? w : w.toLowerCase());
  s = s.replace(/\b(AND|THE|FOR|NOT|ALL|DUE|OUT|USE|ARE|HAS|OFF|NEW|OF|TO|IN|ON|AT|BY|OR|IS|BE|AS|NO|WITH)\b/g, w => w.toLowerCase());
  return s.replace(/due to to\b/g, 'due to').replace(/(^|[.]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

const stamp = s => { const m = s?.match(/^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/); return m ? Date.UTC(2000 + +m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
function endOf(s) { if (!s) return { to: null }; if (/PERM/.test(s)) return { to: Infinity, perm: true }; if (/UFN/.test(s)) return { to: Infinity, est: true }; return { to: stamp(s), est: /EST/.test(s) }; }

export function splitNotams(text) {
  const t = text.replace(/\r/g, '').replace(/\u00a0/g, ' ');
  const re = /(?:^|\n)[ \t(]*(?=(?:[A-Z]\d{4}\/\d{2}\s+NOTAM[NRC]\b)|(?:![A-Z0-9]{3,4}\s+(?:[A-Z]{3,4}\s+)?\d{1,2}\/\d{3,4}\s)|(?:[A-Z]\d{4}\/\d{2}\s*(?:\n|-|\s)\s*(?:Q\)|A\))))/g;
  const cuts = [...t.matchAll(re)].map(m => m.index + m[0].length);
  if (!cuts.length) return /\bA\)\s*[A-Z]{4}/.test(t) && /\bE\)/.test(t) ? [t.trim()] : [];
  return cuts.map((c, i) => t.slice(c, cuts[i + 1] ?? t.length).split(/\n\s*\n(?=\s*(?:-{3,}|={3,}|[A-Z][a-z]))/)[0].trim().replace(/\)\s*\(?$/, '')).filter(Boolean);
}

const CATS = [
  ['runway', /\b(RWY|RUNWAY|RY)\b/], ['approach', /\b(ILS|LOC|GP|GS|RNAV|IAP|VOR|DME|NDB|SID|STAR|APCH|PAPI|GNSS|GPS|ODP|MINIMA)\b/], ['taxiway', /\b(TWYS?|TAXIWAYS?|APN|APRON|RAMP|STANDS?|GATE)\b/],
  ['obstacle', /\b(OBST|CRANES?|TOWER LGT|RIG|MAST)\b/], ['airspace', /\b(AIRSPACE|TFR|UAS|DRONES?|PJE|LASER|FIREWORKS?|MIL|RESTRICTED AREA)\b/]];
export const CAT_LABEL = { runway: 'Runways', approach: 'Approaches and navaids', taxiway: 'Taxiways and stands', airspace: 'Airspace', obstacle: 'Obstacles', other: 'Everything else' };

export function decodeNotam(raw) {
  const flat = raw.replace(/\s+/g, ' ').trim(), n = { raw, id: null, icao: null, from: null, to: null, text: '', title: null, runways: [], sev: 1, cat: 'other' };
  let m;
  if ((m = flat.match(/^!([A-Z0-9]{3,4}) (?:([A-Z]{3,4}) )?(\d{1,2}\/\d{3,4}) ([A-Z0-9]{3,4}) (.*)$/))) {
    n.format = 'US'; n.id = `${m[1]} ${m[3]}`; n.icao = m[4]; let body = m[5];
    const t = body.match(/\s(\d{10})-(\d{10}(?:EST)?|PERM|UFN)\b.*$/); if (t) { n.from = stamp(t[1]); Object.assign(n, endOf(t[2])); body = body.slice(0, t.index); }
    const s = body.match(/\s(DLY|MON|TUE|WED|THU|FRI|SAT|SUN)[A-Z0-9 ,-]*\d{4}-\d{4}[A-Z0-9 ,-]*$/); if (s) { n.sched = s[0].trim(); body = body.slice(0, s.index); }
    n.text = body.trim();
  } else {
    n.format = 'ICAO'; n.id = flat.match(/\b([A-Z]\d{4}\/\d{2})\b/)?.[1] ?? null;
    n.kind = flat.match(/NOTAM([NRC])/)?.[1] ?? 'N'; n.ref = flat.match(/NOTAM[RC] ([A-Z]\d{4}\/\d{2})/)?.[1] ?? null;
    const f = {}; const re = /(?:^|\s|\()([QABCDEFG])\)\s*/g, marks = []; let x, last = -1;
    while ((x = re.exec(flat))) { const o = 'QABCDEFG'.indexOf(x[1]); if (o > last && !(last < 0 && !'QAB'.includes(x[1]))) { marks.push([x[1], x.index, x.index + x[0].length]); last = o; } }
    marks.forEach(([k, , s], i) => f[k] = flat.slice(s, marks[i + 1]?.[1] ?? flat.length).trim());
    n.icao = f.A?.match(/[A-Z]{4}/)?.[0] ?? null; n.from = stamp(f.B); Object.assign(n, endOf(f.C)); n.sched = f.D || null; n.text = (f.E ?? '').replace(/\s*(CREATED|SOURCE):.*$/, '').replace(/\)$/, s => (f.E.match(/\(/g)?.length ?? 0) >= (f.E.match(/\)/g)?.length ?? 0) ? s : '').trim();
    if (f.F || f.G) n.levels = [f.F, f.G?.replace(/\)$/, '')].filter(Boolean).map(sentence).join(' to ');
    if (f.Q && (m = f.Q.match(/^([A-Z]{4})\s*\/\s*Q([A-Z]{2})([A-Z]{2})\s*\/([^/]*)\/([^/]*)\/([^/]*)\/(\d{3})\/(\d{3})(?:\/(\d{4}[NS]\d{5}[EW])(\d{3})?)?/))) {
      const subj = SUBJ[m[2]], cond = COND[m[3]];
      n.q = { fir: m[1], code: `Q${m[2]}${m[3]}`, subj: subj ?? null, cond: cond ?? null, traffic: [...m[4].trim()].map(c => ({ I: 'IFR', V: 'VFR', K: 'checklist' })[c]).filter(Boolean).join(' and '), scope: [...m[6].trim()].map(c => ({ A: 'aerodrome', E: 'en route', W: 'navigation warning' })[c]).filter(Boolean).join(', '), lower: +m[7], upper: +m[8], radius: m[10] ? +m[10] : null };
      if (subj && cond && !/plain-language/.test(cond)) n.title = `${subj[0].toUpperCase()}${subj.slice(1)} ${cond}`;
      n.subj = m[2]; n.cond = m[3];
    }
  }
  const T = n.text.toUpperCase();
  n.runways = [...new Set([...T.matchAll(/\b(?:RWY|RUNWAY|RY)S?\s*((?:\d{2}[LCR]?(?:\s*(?:\/|,|AND|&)\s*)?)+)/g)].flatMap(x => x[1].match(/\d{2}[LCR]?/g)))];
  // Only what comes before "due to" or "adjacent" describes the subject itself.
  const head = T.split(/\bDUE\b|\bADJ\b|\bBTN\b/)[0];
  n.cat = n.subj ? /^M[RT]$|^L[CEHIRTZ]$|^MD$/.test(n.subj) ? 'runway' : /^(I|N|P|G|LA|LP|LV)/.test(n.subj) ? 'approach' : /^(M|LX|LY)/.test(n.subj) ? 'taxiway' : /^O[BL]/.test(n.subj) ? 'obstacle' : /^[ARW]/.test(n.subj) ? 'airspace' : 'other' : null;
  n.cat ??= [['taxiway', /^(TWYS?|TAXIWAY|APN|APRON|RAMP)\b/], ['approach', /^(NAV|IAP|SID|STAR|ODP|ILS)\b/], ['obstacle', /^(OBST)\b/], ['airspace', /^(AIRSPACE)\b/], ...CATS].find(([, re]) => re.test(head))?.[0] ?? 'other';
  const closed = n.cond === 'LC' || /\b(CLSD|CLOSED)\b/.test(head), out = n.cond === 'AS' || /\b(U\/S|OTS|UNSERVICEABLE|OUT OF SERVICE|NOT AVBL)\b/.test(T);
  const partial = /CLSD TO|CLOSED TO|CLSD EXC|EXC(EPT)?\b/.test(T);
  n.closed = closed;
  n.sev = n.kind === 'C' ? 0 : closed && (n.cat === 'runway' || n.subj === 'FA' || /^AD AP CLSD|^AD CLSD/.test(T)) ? (partial ? 2 : 3) : (n.cat === 'approach' && out) || /VOLCANIC|\bASH\b/.test(T) || (n.cat === 'runway' && /\b(ICE|SLUSH|SNOW|TORA|TODA|LDA|WIP|BA |FICON)\b/.test(T)) ? 2 : closed ? 1 : n.cat === 'obstacle' ? 0 : 1;
  n.plain = sentence(n.text);
  if (n.kind === 'C') n.title = `Cancels ${n.ref ?? 'an earlier notice'}`;
  if (!n.title) { const t = n.plain.split(/(?<=[a-z\d])\.\s/)[0]; n.title = t.length > 90 ? `${t.slice(0, 86).replace(/\s\S*$/, '')}…` : t; }
  else if (n.runways.length && n.cat === 'runway') n.title = n.title.replace(/^Runway\b/, `Runway ${n.runways.slice(0, 2).join('/')}`);
  return n;
}
/** The heading to show. Notices are saved with an English one; in Chinese it is made again from the codes, or from a plain closure. The rest stays as written. */
export function titleOf(n) {
  if (!zh()) return n.title;
  if (n.kind === 'C') return n.ref ? tr`Cancels ${n.ref}` : tr`Cancels an earlier notice`;
  const subj = SUBJ[n.subj], cond = COND[n.cond]; if (subj && cond && !/plain-language/.test(cond)) return `${n.runways.length && n.subj === 'MR' ? `${tr(subj)} ${n.runways.slice(0, 2).join('/')} ` : tr(subj)}${tr(cond)}`;
  const m = n.text.match(/^(?:(RWY)|TWY) ([A-Z0-9]+(?:\/[A-Z0-9]+)?) CLSD\.?$/); return m ? m[1] ? tr`Runway ${m[2]} closed` : tr`Taxiway ${m[2]} closed` : n.title;
}
/** Every phrase that is looked up by code, so that a test can check its translation. */
export const PHRASES = [...Object.values(SUBJ), ...Object.values(COND), ...Object.values(CAT_LABEL), 'IFR', 'VFR', 'checklist', 'aerodrome', 'en route', 'navigation warning'];

export const parseNotams = text => { const seen = new Set(); return splitNotams(text).map(decodeNotam).filter(n => { const k = `${n.icao}${n.id}${n.id ? '' : n.raw}`; return n.text && !seen.has(k) && seen.add(k); }); };

/** Is it in force at time t? Daily schedules are shown to the reader, not evaluated. */
export const activeAt = (n, t) => n.kind !== 'C' && (n.from == null || t >= n.from) && (n.to == null || t <= n.to);
