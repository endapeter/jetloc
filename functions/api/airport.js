import { json, fail, getJSON, cached, icaoList } from '../_lib.js';
/** D-ATIS and FAA delay programmes. Both are US-centred, so blanks are normal elsewhere. */
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams, ids = icaoList(q.get('ids'));
  const iata = (q.get('iata') ?? '').toUpperCase().split(',').filter(x => /^[A-Z]{3}$/.test(x)).slice(0, 6);
  if (!ids.length) return fail(400, 'bad_ids', 'Give at least one ICAO airport code.');
  return cached(ctx, `airport/${ids}/${iata}`, 120, async () => {
    const [nas, ...atis] = await Promise.allSettled([
      getJSON('https://nasstatus.faa.gov/api/airport-events'), ...ids.map(i => getJSON(`https://atis.info/api/${i}`))]);
    const events = nas.status === 'fulfilled' && Array.isArray(nas.value) ? nas.value.filter(e => iata.includes(e.airportId)) : [];
    return json({ fetched: Date.now(), atis: Object.fromEntries(ids.map((id, i) => [id, atis[i].status === 'fulfilled' && Array.isArray(atis[i].value) ? atis[i].value.map(a => ({ type: a.type, code: a.code, text: a.datis, updated: Date.parse(a.updatedAt) })) : []])),
      nas: Object.fromEntries(events.map(e => [e.airportId, { groundStop: e.groundStop, groundDelay: e.groundDelay, closure: e.airportClosure, departureDelay: e.departureDelay, arrivalDelay: e.arrivalDelay, deicing: e.deicing, config: e.airportConfig }])) });
  });
}
