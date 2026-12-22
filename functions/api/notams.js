import { json, fail, getJSON, cached, icaoList } from '../_lib.js';
/**
 * Dormant until FAA_CLIENT_ID / FAA_CLIENT_SECRET are set.
 * UNTESTED: written to the documented v1 shape without credentials. The FAA is moving to its
 * NOTAM Management Service, so the endpoint may need changing once access is granted.
 */
export async function onRequestGet(ctx) {
  const { env, request } = ctx;
  if (!env.FAA_CLIENT_ID || !env.FAA_CLIENT_SECRET) return fail(501, 'not_configured', 'Automatic NOTAMs are not set up. Paste them from your briefing instead.');
  const ids = icaoList(new URL(request.url).searchParams.get('ids'));
  if (!ids.length) return fail(400, 'bad_ids', 'Give at least one ICAO airport code.');
  try {
    return await cached(ctx, `notams/${ids}`, 600, async () => {
      const pages = await Promise.all(ids.map(i => getJSON(`https://external-api.faa.gov/notamapi/v1/notams?icaoLocation=${i}&pageSize=200`, { headers: { client_id: env.FAA_CLIENT_ID, client_secret: env.FAA_CLIENT_SECRET } })));
      const text = pages.flatMap(p => p?.items ?? []).map(i => i?.properties?.coreNOTAMData?.notamTranslation?.find(t => t.formattedText || t.simpleText)).map(t => t?.formattedText ?? t?.simpleText).filter(Boolean);
      return json({ fetched: Date.now(), text: text.join('\n\n') });
    });
  } catch (e) { return fail(502, 'upstream', e.message); }
}
