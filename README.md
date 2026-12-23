# Flatway

An experimental local bike route planner for Liberdade and Avenida Paulista, São Paulo. The UI is in Brazilian Portuguese. The opening trip is an example. Search both endpoints, tap the map or use the location button. The mountain button colors uphill grades on the selected route. Settings control detour distance and optional Portuguese next-street alerts.

## 0.9.0 · Comparing hills

**Curta** gives the shortest network distance. **Suave** has three controls.

| Control | What it minimizes |
| --- | --- |
| Menor pico | The steepest uphill average over a continuous 60 m, displayed to one decimal place |
| Menos rampas | The distance above the grade selected in Preferências |
| Menos subida | Total positive elevation gain in meters |

These measures can disagree. A longer gentle climb can have more total ascent, and avoiding long ramps can leave a short steep one. A grade target is a preference. Check the peak and the ascent as well as the length.

The solid line is the selected route. Tap the dashed legend to show or hide the reference route. Tap the peak percentage to see the steepest section, then tap again for the full route. The orange mark on the profile identifies its center. The mountain button colors the route by grade relative to your target. Green is at or below the target, orange is up to two percentage points higher, and red is above that. Tap the minutes to see the comparison, grouped by identical paths. The detour button opens settings. The green offer increases the saved limit to the next step that lowers the displayed peak. Extra meters in that offer are relative to the current choice. The limit itself always uses the shortest network distance.

The default cap is 30%. A saved 0% cap keeps every priority on Curta. For example, with the bundled map, Praça da Liberdade to Metrô Vergueiro has a 10.3% estimated peak at 30%, 8.4% at 35% and 6.3% at 45%. Some station pairs have only one useful route under the chosen cap.

## Follow camera

Tap **Acompanhar com GPS** to begin. The blue arrow tracks your position slightly below the center so you can see the road ahead. The camera follows the route direction, zooms in near maneuvers and aligns to the outgoing street when you reach the turn. A location within 22 m of the route is projected onto it. Beyond that distance the marker uses the raw fix. The app can mistake a parallel road for the planned route.

Drag or pinch to explore. Tap **Recentralizar** or the location button to resume immediately. Automatic follow resumes after eight seconds without interaction or at a detected turn when the map is idle. Battery saver uses flat, instant camera movements. Encerrar restores the north-up overview. Keep the app visible. Temporary GPS failures leave the last fix on screen with a warning.

GitHub Actions runs tests and builds on main pushes and pull requests. The geographic refresh is separate and manually triggered.

## Local routing · iPhone

Search for “metro Vergueiro”, “estação Vergueiro”, “metro São Joaquim” or a local address. Blue markers show 21 station references. Pins represent either an entrance or a station centre. Stars save favorites on this device. After updating, close old windows and reopen from the Home Screen. Future waiting workers show an Atualizar button.

## Run and deploy

Use Node 24. Run `npm ci`, `npm test`, `npm run build` and `node --test worker.test.mjs`. Before a map or engine release, run `npm run verify:routes` for the complete station matrix. Serve dist over HTTPS or localhost, for example with `npx vite preview`. The production build packages the MapLibre worker and generates a content-versioned service worker. For Cloudflare Pages import main, use `npm run build` and output directory `dist`. No API key, personal account or server database is required. The hosted URL will be public unless access controls are configured separately.

Open in Safari and use Share → Add to Home Screen. Launch once while online and wait for “Offline pronto”. The browser may evict data. Keep Flatway visible for GPS. Check the route before riding. GPS is processed in memory. Alerts rely on available system voices.

## How the planner works

1. `terrain.ts` interpolates elevations and smooths them along mapped streets. Consecutive points rounded to the same coordinate keep a directed link and share a height. Overlapping streets without a mapped connection stay separate.
2. `route.ts` indexes eligible endpoints in local grid cells and follows directed streets, barriers and supported via-node turn restrictions. It combines uninterrupted segments between junctions for search while retaining every sample for drawing and guidance.
3. The shortest path sets the distance budget. Reverse searches give lower bounds on remaining distance and ascent. Forward searches retain improvements in peak grade, distance above target, ascent, travel time, energy and a combined hill penalty as the distance increases. The two rolling grade searches keep the previous 60 m of street history across junctions. Immediate reversals and repeated junctions are excluded. The blended search prunes small changes for speed. These are candidate searches with no guarantee of global optimality.
4. `profile.ts` evaluates a moving 60 m window at every breakpoint where either end crosses a terrain sample. A trip shorter than 60 m uses its full length. The first and last half windows use the nearest full window. Threshold crossings are linearly interpolated. Route comparison, map colors and GPS climb alerts use the same curve. Short local pitches can exceed the displayed average.
5. `planner.worker.ts` builds the network once off the main thread. `planner.ts` selects winners for all 15 detour settings in one request. The UI can switch modes and limits without another search. `plannerClient.ts` falls back to local computation if module workers are unavailable. The preview discards stale responses. Navigation keeps the selected route when the first fix matches its opening stretch.
6. Menor pico breaks ties at the displayed precision using hill cost and distance. Mista balances time and hills. Eco minimizes calculated calories. Entrega prioritizes time. Entrega and Mista increase hill penalties as tracked distance and ascent accumulate locally that day. This index is heuristic.

Defaults are 104 kg combined mass, 130 W, 5% preferred slope and 30% extra network distance. Moving time uses a steady-state cycling model with rolling resistance, gravity, aerodynamic drag, a speed cap, 95% drivetrain and 22% metabolic efficiency. It excludes waiting, wind, turns, acceleration and traffic. Income estimates use the manually entered fare and moving time only. No integration with iFood or a bank.

## Regression checks

The 21 × 20 ordered station pairs are checked against the bundled data. The matrix checks endpoint consistency, distance limits, barriers, street directions, supported turns, repeated vertices and monotonic results as the cap increases. At the default 30% cap and 5% grade, 295 of 420 trips have a lower displayed peak than Curta. Menos rampas saves over 5 m of exposure on 271 trips. Menos subida saves over 1 m of ascent on 260. All seven priorities coincide on 31 trips. These are model outputs on the bundled data. They do not measure on-street accuracy.

## Limits and testing

The route set is heuristic. The grade preference can be exceeded. Snapping can move endpoints up to 180 m. Distances exclude the approach. Street-only matches use a representative point. Address coverage, turns, access, construction, crosswalks and complex bicycle-specific restrictions are incomplete. Directions use segment projection, road names and turn geometry. Two off-route samples trigger recalculation. Alerts can be ambiguous at forks, stacked streets or roundabouts. Check signs and crossings before proceeding.

Foreground navigation requests a screen wake lock where supported. Battery mode disables that request, allows older positions and relaxes GPS accuracy. Offline speech depends on installed system voices. Favorites, preferences and daily totals stay in local storage. Physical iPhone, real-world accuracy, battery runtime and route legality require field validation before a stable release.

## Data and attribution

- Street network and places © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived street database [sp.gz](/public/sp.gz) is provided under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Bounding box [-46.679,-23.590,-46.612,-23.538]. Node offsets are in 1e-5 degrees from (-46.65,-23.56). Legacy heights in sp.gz use [Mapzen terrain](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) and are replaced at runtime.
- Prefeitura Municipal de São Paulo (PMSP) LiDAR Point Cloud was accessed on 2026-12-23 from https://registry.opendata.aws/pmsp-lidar/. The separate terrain.gz grid and its processing scripts are provided under [GPLv3](public/terrain-license.txt). See lidar.py and raster.py for the source and transformation. Runtime uses 2017 ground returns sampled through EPT depth 7. The grid spacing is approximately 8–9 m. Six nearby ground samples per cell are aggregated and smoothed. Ground sampling is uneven and grid spacing is not accuracy. The planner interpolates mapped bridge and tunnel approaches, then smooths along roads. Structures and recent changes can still distort slopes.
- Regenerate using the manual GitHub Actions workflow or its commands in .github/workflows/refresh.yml. It produces a candidate package for review. No map server or automated paid tasks are required. The terrain is a 846 × 656 little-endian unsigned decimeter array. The static deployment includes the terrain processing source and license.

## Workers deployment check

The flatway Worker uses wrangler.jsonc. The deploy command is `npx wrangler deploy`. Its custom build runs `npm run build` and uploads dist. Verify the deployed release with a direct GET to /version.json outside the installed app. Expect JSON with release 0.9.0 and the deployed commit when available. HTML on that endpoint means the build is stale or incorrectly routed. The service worker packages the production HTML in its script to avoid following redirects. Both the routing and MapLibre workers are content-versioned assets. The offline cache tolerates Origin header differences only for explicitly packaged same-origin files. The GitHub checks validate the build separately from Cloudflare deployment.
