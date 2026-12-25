# DrinkAtlas

Daily 5 Map-Tap Beverage Challenge. The product name lives in `src/config.js` (`APP_NAME`). Vite + React + Tailwind CSS v4 + MapLibre GL JS. The default map is bundled Natural Earth country outlines; CARTO Positron / Dark Matter vector styles (no API key) are an opt-in build (see Map below).

```
npm install
npm run dev            # http://localhost:5173
npm run validate:data  # lint src/data/drinks.json
npm run build
```

## Adding drinks

Append objects to `src/data/drinks.json`, then run `npm run validate:data`.

```json
{
  "id": "unique-kebab-id",
  "name": "Shown only after the guess",
  "family": "beer",
  "style": "Czech Pilsner",
  "abv": 4.4,
  "glass": "pilsner",
  "color": "#e9a82a",
  "foam": true,
  "sensory": { "sweetness": 3, "bitterness": 6, "body": 4, "oak": 0, "acidity": 3 },
  "clues": ["easy", "medium", "hard (most revealing)"],
  "country": "Czechia",
  "region": "Plzeň, Bohemia",
  "origin": { "lat": 49.7475, "lng": 13.3776, "precision": "exact" },
  "story": "Origin story shown at reveal.",
  "image": null
}
```

- `family`: `beer wine fortified cider mead traditional spirits liqueurs rtd lowno` (see `src/data/families.js`).
- `glass`: any key in `GLASSES` in `src/components/Glassware.jsx`.
- `sensory`: integers 0 to 10. Exactly 3 clues, and none may contain the drink's name.
- `origin.precision`: `exact`, `area` or `disputed`. The reveal card tells players when a pin is approximate.
- `image`: optional photo URL. If null, the reveal card draws the glass illustration instead.

## Daily Flight logic

`src/lib/flight.js`: 5 rounds, one drink from each of 5 different families. A seeded shuffle picks the families, and even days use half of it while odd days use the other half, so all 10 families appear every two days. Everyone gets the same flight on the same local date.

## Scoring

`src/lib/geo.js`: Haversine distance, 1,000 points within 300 km, then a smoothstep taper to 0 points at 6,000 km (1,000 km = 958, 3,000 km = 539, 5,000 km = 82). Edit `FULL_MARKS_KM` and `ZERO_POINTS_KM` to retune it. Clues cost points: clue 2 is -75 and clue 3 is -150 (cumulative, so -225 with all three), subtracted from the round score and never below 0. Change `CLUE_COSTS` in `src/lib/geo.js`.

## Data caveat

Coordinates and origin stories in the sample set were written from general knowledge and have not been checked against primary sources. Fact-check before publishing, especially entries marked `disputed` or `area`.

## Map labels and basemap

With `VITE_MAP_SOURCE=carto`, the map has two states (`src/components/MapView.jsx`). While guessing, every text label is hidden, along with state and county borders, roads and buildings; country borders, coastlines, rivers and lakes stay. On reveal, country, region and city labels and the sub-borders switch on, and both pins get callouts. The Light / Dark toggle swaps the whole basemap style and restores the current state.

Styles are set in `STYLE_URL` (override with `VITE_STYLE_LIGHT` / `VITE_STYLE_DARK`). Any style that uses the Protomaps layer schema (`places`, `boundaries`, `roads`) works. OpenFreeMap's `https://tiles.openfreemap.org/styles/positron` is an option but has no dark variant, and I have not tested it.

**Licensing (CARTO build only):** check CARTO's terms before running ads or charging for the game. I have not verified whether its free basemaps allow commercial use. Always keep the "© OpenStreetMap, © CARTO" label.

The default map is the bundled Natural Earth country outlines (public domain, no tiles and no network requests); country names appear after you lock in a guess, and there are no region or city labels. To use the CARTO vector basemap with region and city labels on reveal, build or run with `VITE_MAP_SOURCE=carto` (for example `VITE_MAP_SOURCE=carto npm run build`); check CARTO's terms first if the site will show ads or earn money. `VITE_OFFLINE_MAP=1` still forces the bundled map.

## Tests

`npm run test:bank` unit-tests the Wikimedia helpers (svg exclusion, HTML stripping, licence filter). `npm run validate:data` lints `drinks.json`.

## Difficulty modes and Daily flights

- **Casual** (default on first visit): the drink's continent badge shows next to the family and ABV pills, and the map shows 4 lettered pins (the true origin plus 3 decoys taken from other drinks). Decoys prefer the answer's continent and are at least 700 km apart (`src/lib/choices.js`). Free taps are off.
- **Explorer**: tap anywhere on the map, no continent hint.
- **The difficulty is chosen on the main page and fixed for the whole flight.** There is no toggle in the game; the header shows a mode badge and a Menu button. Today's Daily keeps the mode it was started with (the main page shows it locked, and a reload keeps it). Practice uses the main-page choice. Leaving a Practice flight through Menu discards it; Daily progress is saved. The last choice is saved on the device (`geoterroir:v1:difficulty`) and the mode is stored on the flight, so it appears in the share title. Saves from before this change count as Explorer.
- Every drink needs a `continent` (`src/lib/continent.js`; `npm run validate:data` checks it). The build script fills it for new drinks from the country, so check the note it leaves.
- **Daily flights skip drinks whose origin precision is `disputed`**; Practice and Casual decoys use the whole bank. `validate:data` fails if a family has fewer than 2 undisputed drinks.

## Stats, streaks and backup (no account)

- Saved in the browser's localStorage (`geoterroir:v1:stats`): `gamesPlayed`, `currentStreak`, `maxStreak`, `totalPoints`, `bestFlightScore`, `lastCompletedDate` (local `YYYY-MM-DD`) and `lastDifficulty`. Logic is in `src/lib/stats.js`.
- Only finished **Daily** flights count, once per day (the flight's `recorded` flag stops a refresh from counting it twice). Practice does not count. A streak continues if the last Daily was yesterday; it shows 0 once a day has been missed.
- Daily progress (finished rounds, the reveal screen, the mode) is saved after every change in `geoterroir:v1:daily-session`. A pin that has been placed but not locked in, and clues opened in the current round, are not saved.
- Stats button (📊) in the game's top bar, the main page and the Results screen opens the modal: games played, average score, current and max streak, best flight, rank title (from the average score, using the mode played last).
- **Copy Backup Code / Restore Code** moves stats to a new device: the code is `DA1.` plus Base64 JSON of the stats and the palate. It has no signature, so anyone can edit a code by hand; imported values are range-checked but not verified. Clearing the browser's data loses the stats unless a code was saved.

## Anonymous play counts (Cloudflare Pages Function)

- `src/lib/track.js` creates a random UUID with `crypto.randomUUID()` the first time the age gate is passed and stores it as `localStorage['da_player_id']`. It sends `game_start` (once per page load, after the age gate) and `daily_complete` (when a Daily flight is finished, and again when its results are reopened, which only fetches the number) to `POST /api/track`. Requests never block the game, time out after 5 s, and every failure is ignored. Without the function (local dev, the artifact preview, offline) the "Today's explorers" line is simply not shown.
- `functions/api/track.js` validates the request, counts each player once per event and flight date, and returns `{ todayCompletions }`. It stores only counters and short-lived "already counted" markers keyed by the random ID (3 days), and nothing else: no IP, no user agent, no cookies. KV has no atomic increment, so concurrent requests can lose a count: the numbers are approximate. The ID can be copied or faked, so do not use these counts for rankings or prizes.
- **Deploy:** Cloudflare dashboard, Workers & Pages, Create, Pages, connect the GitHub repo (build command `npm run build`, output `dist`; the `functions/` folder is picked up automatically). Then create a KV namespace (Storage & Databases, KV) and bind it in the Pages project under Settings, Bindings, KV namespace, with the variable name `STATS_KV` (for Production and Preview). Redeploy after adding the binding. Local test: `npx wrangler pages dev dist --kv=STATS_KV`.
- The Disclaimer text says plays are counted with an anonymous ID. If you add a cookie banner or privacy policy for your region, check whether a random ID stored on the device needs consent there (this varies by country; I have not verified the rules).

## Finding missing photos
Run on your own computer, from the repo root (Node 18+, after `npm install`):
1. `node scripts/find-photos.mjs` searches Wikimedia Commons, then open `photo-review/index.html`, choose photos and press **Save picks**.
2. Move the downloaded `photo-picks.json` into the repo root and run `node scripts/find-photos.mjs apply photo-picks.json`.
3. Run `npm run validate:data && npm run build`, then commit.

## Feedback box
After each game the results screen has an optional feedback box (1 to 5 stars, required, and up to 500 characters, optional). It posts only the rating and the comment (no player ID, date, mode or difficulty, no cookies) to `https://indie-atlas-sg.pages.dev/api/game-feedback`. Indie Atlas SG, the studio behind the game, keeps it for 180 days and replies with a code the player can quote to have it deleted. Privacy notice: <https://indie-atlas-sg.pages.dev/privacy>. Terms: <https://indie-atlas-sg.pages.dev/terms>. A link under the box opens <https://indie-atlas-sg.pages.dev/feedback?product=drinkatlas> for longer feedback.

Older entries stay in `STATS_KV` under `f:<date>:<playerId>` until they expire after 180 days. Read them in the Cloudflare dashboard: Workers & Pages, KV, the `STATS_KV` namespace, filter by prefix `f:`. `functions/api/feedback.js` stays for now, but the game no longer calls it.

## Testing aid: reset today's Daily

Open the site with `?debug` in the address (for example `https://drinkatlas.pages.dev/?debug`). When today's Daily has been started or finished, the main page then shows "Reset today's Daily (testing)", which deletes today's saved flight after a confirmation so it can be played again, in either mode. Stats, streak and the explorers count are not changed or counted twice (both already count a player once per day). The button does not appear without `?debug`.

## Percentile line

- `daily_complete` now also sends `difficulty` (`casual` or `explorer`). The function keeps a score histogram per date and mode in `STATS_KV` (`h:<date>:<mode>:<bucket>`, 250-point buckets 0 to 20, bucket 20 is a perfect 5,000) and a per-mode completion counter, all expiring after 90 days.
- The reply is `{ todayCompletions, percentile, modeCompletions, difficulty }`. `percentile` is the share of the other players in the same mode that the player beat (lower buckets count as beaten, the same bucket as half beaten) and is `null` until the mode has 10 completions that date.
- The Results card always shows "Today's explorers: N", and adds "You beat X% of today's Explorer (or Casual) players" once the mode has at least 10 completions. A player is ranked with the first score and mode they sent, so a replay or `?debug` reset cannot change it. Players counted before this feature, and old pages that send no `difficulty`, are not in the histograms.
- The numbers are approximate (KV has no atomic increment) and the scores come from the player's own device, so anyone can fake one. Do not use the percentile for prizes.

## Country names on the map

The bundled Natural Earth map draws country names as HTML labels (`drawCountryNames` in `src/components/MapView.jsx`) in both modes, while guessing and on the reveal. While guessing, a name that would sit under a Casual answer pin or the Explorer guess pin is moved just above or below it. Very small countries stay unlabelled when there is no room.
