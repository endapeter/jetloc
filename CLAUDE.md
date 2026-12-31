# JetLoc

Offline-first flight companion PWA for avgeeks. Used mainly on an iPhone, installed to the home screen. Live at https://jetloc.pages.dev.

## Commands

- `npm run dev`: Wrangler Pages dev server on http://localhost:8788
- `npm test`: all tests. One file: `node --test test/decoders.test.js`
- `npm run build`: restamps `public/sw.js` with the file list and a content hash
- `npm run build:layouts`: rebuilds every airport map (several GB of downloads the first time, then cached in `.cache/`). Run `npm run build` after it
- `npm run build:sights`: rebuilds the list of cities, mountains, islands, lakes and seas from Natural Earth. Run `npm run build` after it
- `npm run build:zh`: rebuilds the Chinese place names and cuts the Chinese font down to the characters in use. Run it after adding Chinese text, then `npm run build`
- `npm run build:data` / `build:icons`: regenerate airport data, coastline and icons (rarely needed)

## Before committing

1. Run `npm run build` after any change in `public/`, and commit the changed `public/sw.js`. The service worker serves cached files first, so an unstamped change will not show up locally.
2. Run `npm test`.

Pushing to `main` deploys to production through Cloudflare Pages in about a minute. Push to `main` only when the user asks. Other branches get a preview, behind the same access lock, at `https://<branch>.jetloc.pages.dev`, with slashes in the branch name turned into hyphens; use it to check a change on Cloudflare first. The repository is public: never commit keys.

## Architecture

- No framework, bundler or runtime dependencies. `public/` is served as is, as ES modules. Keep it that way unless the user agrees otherwise.
- `public/js/wx.js`, `notam.js`: METAR, TAF and NOTAM decoding. Runs on the device from raw text; proxies must return raw reports, not decoded ones.
- `public/js/flighty.js`: reads a pasted Flighty message into flights. No DOM or network.
- `public/js/flight.js`, `geo.js`: flight logic (runways, winds, sun, landmarks, margin notes). No DOM, so it can be tested in Node.
- `public/js/taxi.js`: reads an airport map, finds the gate and works out the likely taxi route. No DOM or network.
- `public/js/window.js`: what a seat can see: reads the seat, works out its side, the sun on each side and the sights that pass. No DOM or network. Its data, `public/data/sights.json`, is saved for offline by the service worker.
- `public/js/connect.js`: finds connections among the saved flights, lists the steps between two gates (borders, bags, security, walk) and works out the time to spare. No DOM or network. Links are never stored; `links()` in `app.js` works them out afresh. Only what the user says about one is kept, on the onward flight under `conn[<first flight's id>]`: `off`, `on`, `bags` and `done`.
- `public/js/i18n.js`, `zh.js`: the language, English or Simplified Chinese, set in the Logbook (`S.set.lang`). English is written in the code as ``tr`Departs in ${x}` ``; `zh.js` holds the Chinese under the key `Departs in {0}`. Use ``mark`text` `` for text in a table made at load, and `tr(x)` when showing it. A phrase without a translation shows in English. Logic must never compare or store translated text. `public/data/names-zh.json` holds the Chinese place names, from Natural Earth.
- The bottom menu has Flight, Connection (only when the flight has one), Airport, Route and Logbook. Map, Weather and Notices are three pages (`S.tab` is `airport`, `weather` or `notices`) under Airport.
- `public/js/track.js`: the GPS trail: which fixes to keep, the phase of flight they show, and the runway really used, judged from position, heading and speed. No DOM or network. `app.js` keeps each trail in IndexedDB under `track:<flight id>`, apart from the flight and its backup. It also keeps the GPS log (`gpslog:<flight id>`): what the phone answered and when, never a position. A GPS error is not the end of a search: the phone keeps trying, so the page must say so.
- The arrival time: `arrTime()` in `flight.js` takes the phone's GPS first (`arr.gps`), then the revised time, then the imported or typed one, which is always kept as the fallback. `arrivalByGPS()` in `track.js` works it out: an estimate from cruise on, none in the climb, and the touchdown once down. Read arrival times through `arrTime()` or `progress()`, never from `arr.sched`. A newer imported or typed time replaces an estimate only when GPS has been silent for 10 minutes; `keepGPS()` decides.
- The maps are drawn once per view and stay still. `drawLive()` moves the dot and the trail on a second SVG over them. The Route map shows the airport, the area around it or the whole route by phase; `shown()` picks the view.
- `public/data/layouts/`: one map per airport, built by `scripts/build-layouts.mjs` from Overture Maps and listed in `layouts.json`. Left out of the service worker's file list; `airportMap()` in `app.js` fetches the two a flight needs and keeps them in IndexedDB.
- `public/js/sketch.js`: seeded ink and watercolour. `app.js`: all pages and interaction. `store.js`: IndexedDB.
- `functions/_middleware.js`, `_access.js`: the access lock. It runs before every file and API route. Codes come from `ACCESS_CODES` and are swapped for a signed cookie; with no codes, a deployed site is closed and localhost is open.
- `functions/api/`: Cloudflare Pages Functions that proxy upstream sources, hide keys and cache. Shared helpers are in `functions/_lib.js`.
- `public/sw.js` checks each script and style against a hash before it installs, because a phone that updates during a deploy can be sent the last release. On 29 Dec 2026 that most likely left the app stuck at "Opening the sketchbook": a missing file was answered with the home page and saved as a script. `public/404.html` stops such answers, and `public/js/boot.js` says so when the app cannot start.
- Flights and everything fetched for them live only in IndexedDB on the device. `/api/` answers are deliberately not cached by the service worker.

## Rules

- Only people with a code may open the site. Never add a path to the open list in `_middleware.js` unless it holds nothing private.
- Everything must work offline with saved data. A failed fetch keeps the saved copy and never blanks it.
- Escape all upstream and user text with `esc()` before putting it in HTML.
- Times are stored as UTC milliseconds. Convert with `zoned()` and the airport's `tz`; never use the device time zone for flight times.
- A new outside host in the browser needs adding to the CSP in `public/_headers`. Prefer a proxy in `functions/api/`.
- Do not invent data. Label estimates (likely runway, taxi route, window sights, ride hint, connection times) as estimates, and say when a source is missing or old.
- GPS position and trails stay on the device.
- Every new or changed phrase on a page goes through `tr` and gets its Chinese in `zh.js`. `test/i18n.test.js` fails when one is missing, left over or uses a character the font lacks.

## Design

- "Navigator's sketchbook": warm paper by day, indigo paper by night, ink lines, watercolour washes. No cards, gradients or generic dashboard styling.
- Fonts, all self-hosted: IM Fell English for headings and figures, Alegreya for body, Kalam for handwritten notes, Courier Prime for raw reports. Chinese is LXGW WenKai throughout, added to those families by `unicode-range` in `style.css`.
- Phone first: check at 390 px wide, in day and night themes, with touch targets of at least 44 px and no sideways scrolling.
- Copy is plain, warm and short, in British spelling. The Chinese follows the same tone and says 你.

## Decisions already made

- No "when to leave for the airport" feature. The user dropped it.
- No paid or subscription API services, ever. The user will not pay for one, so do not suggest one or build a feature that needs one. Free, keyless sources are fine.
- AeroDataBox counts as paid, so the user has no key and will not get one. Its code in `functions/api/flight.js` is dormant; without a key, lookups give only the route.
- Times come from Flighty: the user pastes the message Flighty makes when a flight is shared, and `flighty.js` reads it on the device. Typing them by hand is the fallback.
- Airport maps are prebuilt files, not live Overpass queries: the public Overpass server discourages use as an app's backend.
- No ATC audio or LiveATC link. The user turned it down.
- NOTAMs are pasted in. The FAA search site blocks automated requests; do not try to get around it.

## Status and known limits

- The Flighty format is known from one on-time example. How Flighty words delays, and whether it then shows the old or the new time, is unknown; the shown time is stored as the scheduled one and the status is quoted as written.
- Taxi routes are the shortest sensible way over mapped taxiways. They know nothing of an airport's one-way or standard routes, and have not been compared with real taxi tracks. Stands and holding points are not in the data, and some terminals are missing, such as Heathrow's main Terminal 5 building.
- Window sights follow the shortest path, not the filed route, and assume a plain 200 km climb and descent. The times and the side of close sights have not been compared with a real flight.
- A seat letter from D to G is only placed when the aircraft type is known. Flighty messages do not give the type, so the app then asks for the side.
- A connection is two flights through the same airport, or airports within 100 km, with at most 24 h between them. A return to where the user started after more than 5 h counts as a visit. The user can overrule both. A delayed first flight keeps its link even when it lands after the next one leaves.
- The minutes for each connection step, and the boarding and gate closing times, are JetLoc's own allowances and have not been compared with a real connection. Border, bag and security rules in `connect.js` are general ones, checked in December 2026; Cyprus was then still waiting to join Schengen. The app does not know the user's passport or booking.
- The walk between gates is a straight line plus a third, plus ten minutes when a mapped taxiway lies between.
- The Chinese was written by Claude and has not been reviewed by a native speaker or a pilot. NOTAM text, raw reports, ATIS, airline names, units and the lock page stay in English, and so do the names of small places that Natural Earth has no Chinese for.
- AeroDataBox is tested only against mocked responses.
- `functions/api/notams.js` is untested and stays off until FAA credentials exist. Its endpoint may be out of date.
- adsb.lol rate-limits Cloudflare (429) and adsb.fi refuses it (403), so live aircraft positions mostly fail in production without `FLYITALYADSB_KEY`. FlyItalyADSB (free plan) was checked with a real key from Cloudflare on 22 Dec 2026. It answers a single lookup with a bare aircraft, 404 "not found" when the aircraft is not in the air, and an occasional 503.
- On the first real flight (KL589, 23 Dec 2026) the phone reported no position, even at a window. The cause is unknown; the GPS log was added to settle it next time. Otherwise GPS is tested only with a simulated flight. A web app gets no position while the phone is locked or JetLoc is in the background, so the trail has gaps there. A screen wake lock (iOS 18.4 or later for installed apps) helps.
- The arrival time from GPS is tested only with a simulated flight. It assumes the present ground speed, a route 3% longer than the shortest path and 8 min of taxiing, and knows nothing of holding or changing winds. A diversion is not recognised.
- The runway from GPS has not been compared with a real flight. Without an airport map, parallel runways cannot be told apart.

## Environment

- Secrets: `AERODATABOX_KEY`, `AERODATABOX_PROVIDER` (`rapidapi` or `apimarket`), `ACCESS_CODES`, `FLYITALYADSB_KEY`, `FAA_CLIENT_ID`, `FAA_CLIENT_SECRET`. Locally they go in `.dev.vars` (ignored by Git; see `.dev.vars.example`). On Cloudflare they are set in the dashboard, separately for Preview and Production, and need a redeploy to apply.
- On Windows, a very long folder path makes Wrangler fail with `SQLITE_CANTOPEN`. Keep the checkout somewhere short.
- The Claude desktop browser pane blocks service workers on remote HTTPS sites. Test offline behaviour on localhost by stopping the server and reloading, or in a real browser.
- When probing for offline behaviour, fetch with `cache: 'no-store'`; API answers carry short browser cache lifetimes.
