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
| `ACCESS_CODES` | Yes | Who may open the site. See below |
| `FLYITALYADSB_KEY` | For live positions | Free key from [FlyItalyADSB](https://flyitalyadsb.com/data/api/). Without it, only adsb.lol is tried, and it often refuses Cloudflare |
| `FAA_CLIENT_ID`, `FAA_CLIENT_SECRET` | Optional | Automatic NOTAMs. This adapter is untested |

4. Open the site on your phone and choose Add to Home Screen. Open it once from there while online.

## Who can open it

Every page, file and API route is locked, on production and on previews. `ACCESS_CODES` lists one code per person, separated by commas or new lines:

```
Lydia: a-long-random-code, Sam: a-different-long-code
```

- Codes need at least 12 characters and cannot contain a comma. Shorter ones are ignored. Use a password manager to make them.
- Set the secret for both Production and Preview. With no usable codes the site is closed to everyone.
- Each person enters their code once on each device. To remove someone, delete their entry. Changes need a redeploy to apply.
- A removed person keeps what is already saved on their phone, but can fetch nothing new.
- Deployments made before the lock existed stay open at their own `<hash>.jetloc.pages.dev` addresses. In the Pages project, turn on Settings, General, Enable access policy to close them.
- Under Settings, Runtime, choose Fail closed, so the lock still holds if the daily free allowance runs out.

## How it fits together

- `public/js/wx.js`, `notam.js`: METAR, TAF and NOTAM decoding, all on the device
- `public/js/flighty.js`: reads pasted Flighty messages
- `public/js/flight.js`, `geo.js`: runways, winds, sun, landmarks and margin notes
- `public/js/taxi.js`: airport maps, gate lookup and likely taxi routes
- `public/js/connect.js`: connecting flights, the steps between two gates and the time to spare
- `public/js/window.js`: which side a seat is on, the sun from there and the sights that pass
- `public/js/i18n.js`, `zh.js`: the language of the app, and its Simplified Chinese text
- `public/js/sketch.js`: ink lines and watercolour
- `public/js/app.js`: pages and interaction
- `functions/_middleware.js`, `_access.js`: the lock
- `functions/api/`: small proxies that hide keys and cache answers
- `scripts/build-data.mjs`: rebuilds the offline airport database and coastline
- `scripts/build-zh.mjs`: rebuilds the Chinese place names and the Chinese font subset
- `scripts/build-layouts.mjs`: rebuilds the airport maps from the newest Overture Maps release. The first run downloads several gigabytes and takes about five minutes

Flights are stored only in the browser on your device.

## Data

NOAA Aviation Weather Center, AeroDataBox, adsbdb, FlyItalyADSB (CC BY-SA 4.0), adsb.lol, airport-data.com, atis.info, FAA NAS Status, Open-Meteo (free for non-commercial use), OurAirports, Natural Earth. Airport maps are © OpenStreetMap contributors under the ODbL, through Overture Maps; see `public/data/LICENSE-maps.txt`. Fonts are under the SIL Open Font License; see `public/fonts/LICENSES.txt`.
