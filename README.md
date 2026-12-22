# JetLoc

A hand-drawn flight companion for avgeeks. Enter a flight number and date, and it gathers the schedule, weather, runways, winds, warnings and aircraft, then keeps it all for airplane mode.

For enthusiasts only. Never use it for flying or dispatch.

## Run it

```
npm install
npm run dev      # http://localhost:8788
npm test
npm run build    # restamps the service worker; run after changing anything in public/
```

To add a flight with its times, share it from Flighty, copy the message and choose Add a flight, Import from Flighty. No account or key is needed.

AeroDataBox lookups are optional and need a paid key. To use them, copy `.dev.vars.example` to `.dev.vars` and add it.

On Windows, a very long folder path can stop Wrangler from starting (`SQLITE_CANTOPEN`). Use a shorter path.

## Deploy to Cloudflare Pages

1. In Cloudflare, create a Pages project connected to this repository.
2. Build command: `npm run build`. Output directory: `public`.
3. Under Settings, Variables and Secrets, add:

| Name | Needed | Purpose |
| --- | --- | --- |
| `AERODATABOX_KEY` | Optional, paid | Without it, lookups give only the route |
| `AERODATABOX_PROVIDER` | If you used API.Market | `rapidapi` (default) or `apimarket` |
| `APP_PASSCODE` | Recommended | Stops strangers spending your quota. Enter the same code in JetLoc's settings |
| `FLYITALYADSB_KEY` | For live positions | Free key from [FlyItalyADSB](https://flyitalyadsb.com/data/api/). Without it, only adsb.lol is tried, and it often refuses Cloudflare |
| `FAA_CLIENT_ID`, `FAA_CLIENT_SECRET` | Optional | Automatic NOTAMs. This adapter is untested |

4. Open the site on your phone and choose Add to Home Screen. Open it once from there while online.

## How it fits together

- `public/js/wx.js`, `notam.js`: METAR, TAF and NOTAM decoding, all on the device
- `public/js/flighty.js`: reads pasted Flighty messages
- `public/js/flight.js`, `geo.js`: runways, winds, sun, landmarks and margin notes
- `public/js/sketch.js`: ink lines and watercolour
- `public/js/app.js`: pages and interaction
- `functions/api/`: small proxies that hide keys and cache answers
- `scripts/build-data.mjs`: rebuilds the offline airport database and coastline

Flights are stored only in the browser on your device.

## Data

NOAA Aviation Weather Center, AeroDataBox, adsbdb, FlyItalyADSB (CC BY-SA 4.0), adsb.lol, airport-data.com, atis.info, FAA NAS Status, Open-Meteo (free for non-commercial use), OurAirports, Natural Earth. Fonts are under the SIL Open Font License; see `public/fonts/LICENSES.txt`.
