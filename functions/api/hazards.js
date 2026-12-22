import { json, fail, getJSON, cached } from '../_lib.js';
const AWC = 'https://aviationweather.gov/api/data';
export async function onRequestGet(ctx) {
  try {
    return await cached(ctx, 'hazards', 180, async () => {
      const [intl, us] = await Promise.all([getJSON(`${AWC}/isigmet?format=json`), getJSON(`${AWC}/airsigmet?format=json`)]);
      const list = [
        ...(intl ?? []).map(s => ({ id: `${s.icaoId}-${s.firId}-${s.seriesId}-${s.validTimeFrom}`, area: s.firName, hazard: s.hazard, qualifier: s.qualifier, base: s.base, top: s.top, from: s.validTimeFrom * 1e3, to: s.validTimeTo * 1e3, coords: s.coords, raw: s.rawSigmet })),
        ...(us ?? []).filter(s => s.airSigmetType === 'SIGMET').map(s => ({ id: `${s.icaoId}-${s.seriesId}-${s.validTimeFrom}`, area: 'United States', hazard: s.hazard, qualifier: null, base: s.altitudeLow1, top: s.altitudeHi1, from: s.validTimeFrom * 1e3, to: s.validTimeTo * 1e3, coords: s.coords, raw: s.rawAirSigmet })),
      ].filter(s => Array.isArray(s.coords) && s.coords.length).map(s => ({ ...s, coords: s.coords.flat().filter(c => c && Number.isFinite(c.lat)).map(c => [c.lat, c.lon]) }));
      return json({ fetched: Date.now(), sigmets: list });
    });
  } catch (e) { return fail(502, 'upstream', e.message); }
}
