# Flatway

An experimental local bike route planner for Liberdade and Avenida Paulista, São Paulo. The UI is in Brazilian Portuguese. The opening trip is an example. Search both endpoints, tap the map or use the location button. The mountain button colors uphill grades on the selected route. Settings control detour distance and optional Portuguese next-street alerts.

## Run and deploy

Use Node 24. Run `npm ci`, `npm test`, then `npm run build`. Serve dist over HTTPS or localhost, for example with `npx vite preview`. The production build packages the MapLibre worker and generates a content-versioned service worker. For Cloudflare Pages import main, use `npm run build` and output directory `dist`. No API key, personal account or server database is required. The hosted URL will be public unless access controls are configured separately.

Open in Safari and use Share → Add to Home Screen. Launch once while online and wait for “Offline pronto”. The browser may evict data. Keep Flatway visible for GPS. Check the route before riding. GPS is processed in memory. Alerts rely on available system voices.

## What the numbers mean

Five weighted Dijkstra searches on a directed road graph generate candidates. Curta minimizes network distance. Equilibrada scores uphill exposure, ascent, peak and distance. Suave compares estimated peak uphill grade over approximately 60 m at graph nodes, then ascent within the same rounded grade. The detour cap is relative to Curta. Modes can coincide. This is a heuristic search, without a guarantee of finding a globally flattest path.

Snapping can shift either endpoint up to 180 m. A and B show the snapped points. Distances exclude the approach. Point and street search is local and incomplete. Street-only matches use a representative segment. One-way and access tags and simple via-node restrictions are included, with incomplete handling of conditional, complex and bicycle-specific restrictions. Foreground GPS approximates progress by the nearest route node and retries routing when distant. Next-street alerts do not provide turn-by-turn directions. Verify real-world access, crossings and signs.

## Offline data and attribution

The bundled public/sp.gz is a gzip-compressed JSON database. The clipping box is [-46.679,-23.590,-46.612,-23.538]. Coordinates are offsets in 1e-5 degrees from (-46.65,-23.56), elevations in decimeters. Generate a fresh snapshot with Python 3.12 and `pip install osmium scipy numpy`, then run `python prepare.py sudeste-latest.osm.pbf S24W047.hgt.gz`. The source extract changes over time. Run tests and review the resulting map before releasing an update.

- Street network and search data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The derived database is provided under ODbL 1.0. [Geofabrik source](https://download.geofabrik.de/south-america/brazil/sudeste-latest.osm.pbf).
- [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) © Mapzen, hosted by AWS Open Data, including SRTM sources. [Elevation grid](https://s3.amazonaws.com/elevation-tiles-prod/skadi/S24/S24W047.hgt.gz). Approximately 30 m samples with Gaussian smoothing and bilinear interpolation. No GeoSampa LiDAR or bridge/tunnel correction yet. Buildings, grade separation, noise and smoothing can seriously affect estimates. No street-level accuracy or safety guarantee.

The app works with the committed snapshot. No external routing API calls, terrain downloads or paid processing jobs run on install.
