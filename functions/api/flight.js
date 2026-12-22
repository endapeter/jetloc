import { json, fail, getJSON, cached } from '../_lib.js';

const HOSTS = {
  rapidapi: { base: 'https://aerodatabox.p.rapidapi.com', headers: k => ({ 'x-rapidapi-key': k, 'x-rapidapi-host': 'aerodatabox.p.rapidapi.com' }) },
  apimarket: { base: 'https://prod.api.market/api/v1/aedbx/aerodatabox', headers: k => ({ 'x-api-market-key': k }) },
};

function samePasscode(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) d |= (x[i % (x.length || 1)] ?? 0) ^ y[i];
  return d === 0;
}

const time = t => { const v = t?.utc; if (!v) return null; const ms = Date.parse(String(v).trim().replace(' ', 'T')); return Number.isFinite(ms) ? ms : null; };
const side = m => ({
  icao: m?.airport?.icao ?? null, iata: m?.airport?.iata ?? null, name: m?.airport?.name ?? null,
  sched: time(m?.scheduledTime), revised: time(m?.revisedTime) ?? time(m?.predictedTime), runwayTime: time(m?.runwayTime),
  terminal: m?.terminal ?? null, gate: m?.gate ?? null, desk: m?.checkInDesk ?? null, belt: m?.baggageBelt ?? null, runway: m?.runway ?? null,
});
export const fromAeroDataBox = f => ({
  number: f.number, callsign: f.callSign ?? null, status: f.status ?? 'Unknown', codeshare: f.codeshareStatus === 'IsCodeshared',
  airline: f.airline ? { name: f.airline.name, iata: f.airline.iata ?? null, icao: f.airline.icao ?? null } : null,
  aircraft: f.aircraft ? { reg: f.aircraft.reg ?? null, hex: f.aircraft.modeS ?? null, model: f.aircraft.model ?? null } : null,
  dep: side(f.departure), arr: side(f.arrival), updated: time({ utc: f.lastUpdatedUtc }),
});

async function routeOnly(number) {
  const r = await fetch(`https://api.adsbdb.com/v0/callsign/${number}`, { signal: AbortSignal.timeout(9000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`adsbdb answered ${r.status}`);
  const f = (await r.json())?.response?.flightroute;
  if (!f?.origin) return null;
  const s = a => ({ icao: a.icao_code, iata: a.iata_code, name: a.name, sched: null, revised: null, runwayTime: null, terminal: null, gate: null, desk: null, belt: null, runway: null });
  return { number: f.callsign_iata ?? number, callsign: f.callsign_icao ?? null, status: 'Unknown', codeshare: false,
    airline: f.airline ? { name: f.airline.name, iata: f.airline.iata, icao: f.airline.icao, telephony: f.airline.callsign } : null,
    aircraft: null, dep: s(f.origin), arr: s(f.destination), updated: null };
}

export async function onRequestGet(ctx) {
  const { request, env } = ctx, q = new URL(request.url).searchParams;
  const number = (q.get('number') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''), date = q.get('date') ?? '';
  if (!/^(?=.*[A-Z])[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(number)) return fail(400, 'bad_number', 'That does not look like a flight number. Try something like BA178.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, 'bad_date', 'Pick a departure date.');

  if (env.AERODATABOX_KEY) {
    if (env.APP_PASSCODE && !samePasscode(request.headers.get('x-jetloc-passcode') ?? '', env.APP_PASSCODE))
      return fail(401, 'passcode', 'This JetLoc needs its passcode for flight lookups. Add it in Settings.');
    const h = HOSTS[env.AERODATABOX_PROVIDER] ?? HOSTS.rapidapi;
    try {
      return await cached(ctx, `flight/${number}/${date}`, 300, async () => {
        const list = await getJSON(`${h.base}/flights/Number/${number}/${date}?dateLocalRole=Departure`, { headers: h.headers(env.AERODATABOX_KEY) });
        const flights = (Array.isArray(list) ? list : []).filter(f => !f.isCargo || list.length === 1).map(fromAeroDataBox).filter(f => f.dep.icao || f.dep.iata);
        if (!flights.length) throw new Error('no schedule for that date');
        return json({ source: 'aerodatabox', flights });
      });
    } catch (e) {
      const route = await routeOnly(number).catch(() => null);
      if (route) return json({ source: 'route', reason: e.message, flights: [route] });
      return fail(404, 'not_found', `No schedule found for ${number} on ${date} (${e.message}). You can enter it by hand.`);
    }
  }
  try {
    const route = await routeOnly(number);
    return route ? json({ source: 'route', reason: 'no_key', flights: [route] }) : fail(404, 'not_found', `No route on file for ${number}. You can enter it by hand.`);
  } catch (e) { return fail(502, 'upstream', `The route service is not answering (${e.message}).`); }
}
