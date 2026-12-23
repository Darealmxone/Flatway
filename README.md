# Flatway

An experimental local bike route planner for Liberdade and Avenida Paulista, São Paulo. The UI is in Brazilian Portuguese. The opening trip is an example. Search both endpoints, tap the map or use the location button. The mountain button colors uphill grades on the selected route. Settings control detour distance and optional Portuguese next-street alerts.

## 0.8 beta · Follow camera

Tap **Acompanhar com GPS** to begin. The blue arrow tracks your position slightly below the center so you can see the road ahead. The camera follows the route direction, zooms in near maneuvers and aligns to the outgoing street when you reach the turn. A location within 22 m of the route is projected onto it. Beyond that distance the marker uses the raw fix. The app can mistake a parallel road for the planned route.

Drag or pinch to explore. Tap **Recentralizar** or the location button to resume immediately. Automatic follow resumes after eight seconds without interaction or at a detected turn when the map is idle. Battery saver uses flat, instant camera movements. Encerrar restores the north-up overview. Keep the app visible. Temporary GPS failures leave the last fix on screen with a warning.

GitHub Actions runs tests and builds on main pushes and pull requests. The geographic refresh is separate and manually triggered. No Cloudflare configuration is changed.

## Local routing · iPhone

Search for “metro Vergueiro”, “estação Vergueiro”, “metro São Joaquim” or a local address. Blue markers show 21 station references. Pins represent either an entrance or a station centre. Stars save favorites on this device. After updating, close old windows and reopen from the Home Screen. Future waiting workers show an Atualizar button.

Choose Suave for the lowest estimated uphill peak among available candidates. The percent beneath each mode is the steepest sampled 60 m uphill grade. Tap the minutes row to compare distance, time, ascent, peak, distance over your preferred uphill grade and estimated gross pay per moving hour. The detour offer can increase the saved distance allowance in five-point increments. The wheel of options can include identical routes.

## Run and deploy

Use Node 24. Run `npm ci`, `npm test`, then `npm run build`. Serve dist over HTTPS or localhost, for example with `npx vite preview`. The production build packages the MapLibre worker and generates a content-versioned service worker. For Cloudflare Pages import main, use `npm run build` and output directory `dist`. No API key, personal account or server database is required. The hosted URL will be public unless access controls are configured separately.

Open in Safari and use Share → Add to Home Screen. Launch once while online and wait for “Offline pronto”. The browser may evict data. Keep Flatway visible for GPS. Check the route before riding. GPS is processed in memory. Alerts rely on available system voices.

## How the planner works

A* searches respect directed roads, tagged barriers and supported via-node turn restrictions. The planner searches grade ceilings and adds weighted alternatives penalizing uphill slopes beyond the selected target. Curta minimizes route distance. Suave minimizes estimated peak grade rounded to a tenth, then considers effort and distance. Mista balances hills and time. Eco emphasizes modeled calories. Entrega emphasizes time with a fatigue penalty. Both Entrega and Mista increase effort penalties as tracked distance and ascent accumulate locally that day. The index is a heuristic, not a physiological measurement.

Defaults are 104 kg combined mass, 130 W, 5% preferred slope and 30% extra network distance. Moving time uses a steady-state cycling model with rolling resistance, gravity, aerodynamic drag, a speed cap, 95% drivetrain and 22% metabolic efficiency. It excludes waiting, wind, turns, acceleration and traffic. Income estimates use the manually entered fare and moving time only. No integration with iFood or a bank.

## Limits and testing

The route set is heuristic. The grade preference can be exceeded. Snapping can move endpoints up to 180 m. Distances exclude the approach. Street-only matches use a representative point. Address coverage, turns, access, construction, crosswalks and complex bicycle-specific restrictions are incomplete. Directions use segment projection, road names and turn geometry. Two off-route samples trigger recalculation. Alerts can be ambiguous at forks, stacked streets or roundabouts. Check signs and crossings before proceeding.

Foreground navigation requests a screen wake lock where supported. Battery mode disables that request, allows older positions and relaxes GPS accuracy. Offline speech depends on installed system voices. Favorites, preferences and daily totals stay in local storage. Physical iPhone, real-world accuracy, battery runtime and route legality require field validation before a stable release.

## Data and attribution

- Street network and places © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived street database [sp.gz](/public/sp.gz) is provided under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Bounding box [-46.679,-23.590,-46.612,-23.538]. Node offsets are in 1e-5 degrees from (-46.65,-23.56). Legacy heights in sp.gz use [Mapzen terrain](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) and are replaced at runtime.
- Prefeitura Municipal de São Paulo (PMSP) LiDAR Point Cloud was accessed on 2026-12-23 from https://registry.opendata.aws/pmsp-lidar/. The separate terrain.gz grid and its processing scripts are provided under [GPLv3](public/terrain-license.txt). See lidar.py and raster.py for the source and transformation. Runtime uses 2017 ground returns sampled through EPT depth 7. The grid spacing is approximately 8–9 m. Six nearby ground samples per cell are aggregated and smoothed. Ground sampling is uneven and grid spacing is not accuracy. The planner interpolates mapped bridge and tunnel approaches, then smooths along roads. Structures and recent changes can still distort slopes.
- Regenerate using the manual GitHub Actions workflow or its commands in .github/workflows/refresh.yml. It produces a candidate package for review. No map server or automated paid tasks are required. The terrain is a 846 × 656 little-endian unsigned decimeter array. The static deployment includes the terrain processing source and license.

## Workers deployment check

The flatway Worker uses wrangler.jsonc. The deploy command is `npx wrangler deploy`. Its custom build runs `npm run build` and uploads dist. Verify the deployed release with a direct GET to /version.json outside the installed app. Expect JSON with release 0.8.2 and the deployed commit. HTML on that endpoint means the build is stale or incorrectly routed. The service worker packages the production HTML in its script to avoid following redirects. Only runtime assets are precached. The GitHub checks validate the build separately from Cloudflare deployment.
