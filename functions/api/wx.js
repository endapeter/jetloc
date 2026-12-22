import { json, fail, get, cached, icaoList } from '../_lib.js';
const AWC = 'https://aviationweather.gov/api/data';
/** Raw text only. All decoding happens on the phone. */
export async function onRequestGet(ctx) {
  const ids = icaoList(new URL(ctx.request.url).searchParams.get('ids'));
  if (!ids.length) return fail(400, 'bad_ids', 'Give at least one ICAO airport code.');
  try {
    return await cached(ctx, `wx/${ids.join(',')}`, 60, async () => {
      const text = async u => { const r = await get(u, { headers: { accept: 'text/plain' } }); if (r.status === 204) return ''; if (!r.ok) throw new Error(`aviationweather.gov answered ${r.status}`); return r.text(); };
      const [mr, tr] = await Promise.allSettled([text(`${AWC}/metar?ids=${ids}&format=raw&hours=12`), text(`${AWC}/taf?ids=${ids}&format=raw`)]);
      if (mr.status === 'rejected' && tr.status === 'rejected') throw mr.reason;
      const m = mr.value ?? '', t = tr.value ?? '';
      const stations = Object.fromEntries(ids.map(i => [i, { metars: [], taf: null }]));
      for (const line of m.split('\n')) { const i = line.match(/^(?:METAR |SPECI )?(?:COR )?([A-Z][A-Z0-9]{3}) /)?.[1]; stations[i]?.metars.push(line.trim()); }
      for (const block of t.split(/\n(?=\S)/)) { const i = block.match(/^(?:TAF )?(?:(?:AMD|COR) )?([A-Z][A-Z0-9]{3}) /)?.[1]; if (stations[i] && !stations[i].taf) stations[i].taf = block.trim(); }
      // Tell the phone which half failed, so it keeps its saved copy instead of blanking it.
      const failed = [mr.status === 'rejected' && 'metar', tr.status === 'rejected' && 'taf'].filter(Boolean);
      const res = json({ fetched: Date.now(), failed, stations });
      return failed.length ? new Response(res.body, { status: 206, headers: res.headers }) : res;
    });
  } catch (e) { return fail(502, 'upstream', e.message); }
}
