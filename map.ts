import { metro } from "./search";
import { setWorkerUrl } from "maplibre-gl";
setWorkerUrl("/maplibre-gl-worker.mjs");
import {
  Map as GL,
  Marker,
  LngLatBounds,
  type GeoJSONSource,
} from "maplibre-gl";
import { ll, local, type Data, type Point, type Route } from "./route";
export function scene(db: Data, tap: (p: Point) => void, fail: () => void) {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const coords = db.nodes.map(ll);
  const roads = db.ways
    .filter((w) => w[4].length >= 2)
    .map(([name, k, d, , ids]) => ({
      type: "Feature",
      properties: { name, k, d },
      geometry: {
        type: k === 4 ? "Polygon" : "LineString",
        coordinates:
          k === 4 ? [ids.map((i) => coords[i])] : ids.map((i) => coords[i]),
      },
    }));
  const map = new GL({
    container: "map",
    center: ll([0, 0]),
    zoom: 13,
    maxZoom: 18,
    maxBounds: [
      [-46.69, -23.61],
      [-46.6, -23.51],
    ],
    attributionControl: false,
    style: {
      version: 8,
      sources: {
        stations: {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: metro.map((s) => ({
              type: "Feature",
              properties: { name: s.name.slice(6) },
              geometry: { type: "Point", coordinates: ll(s.p) },
            })),
          },
        },
        streets: {
          type: "geojson",
          data: { type: "FeatureCollection", features: roads } as any,
        },
        line: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
      },
      layers: [
        {
          id: "base",
          type: "background",
          paint: { "background-color": dark ? "#17252b" : "#e6e9e5" },
        },
        {
          id: "park",
          type: "fill",
          source: "streets",
          filter: ["==", "k", 4],
          paint: { "fill-color": dark ? "#234b3f" : "#bfddc7" },
        },
        {
          id: "road",
          type: "line",
          source: "streets",
          filter: ["!=", "k", 4],
          paint: {
            "line-color": [
              "match",
              ["get", "k"],
              3,
              dark ? "#37736a" : "#a2ccc2",
              dark ? "#46565d" : "#ffffff",
            ],
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              12,
              ["match", ["get", "k"], 2, 3, 1, 2, 1],
              16,
              ["match", ["get", "k"], 2, 17, 1, 10, 6],
            ],
          },
        },
        {
          id: "stations",
          type: "circle",
          source: "stations",
          paint: {
            "circle-color": "#2857b0",
            "circle-radius": 5,
            "circle-stroke-color": "#fff",
            "circle-stroke-width": 2,
          },
        },
        {
          id: "stationNames",
          type: "symbol",
          source: "stations",
          layout: {
            "text-field": ["get", "name"],
            "text-size": 12,
            "text-font": ["Arial"],
            "text-offset": [0, 1.2],
          },
          paint: {
            "text-color": dark ? "#9abaf8" : "#244789",
            "text-halo-color": dark ? "#16232b" : "#fff",
            "text-halo-width": 1.7,
          },
        },
        ...["case", "route"].map((id, i) => ({
          id,
          type: "line" as const,
          source: "line",
          layout: {
            "line-cap": "round" as const,
            "line-join": "round" as const,
          },
          paint: {
            "line-width": i ? 6 : 10,
            "line-color": i ? (["get", "color"] as any) : "#ffffff",
          },
        })),
        {
          id: "names",
          type: "symbol",
          source: "streets",
          filter: ["!=", "k", 4],
          layout: {
            "symbol-placement": "line",
            "symbol-spacing": 270,
            "text-field": ["get", "name"],
            "text-font": ["Arial"],
            "text-size": 11,
            "text-padding": 12,
            "symbol-sort-key": ["*", -1, ["get", "k"]],
          },
          paint: {
            "text-color": dark ? "#b6c6cb" : "#58675e",
            "text-halo-color": dark ? "#15272c" : "#fff",
            "text-halo-width": 1.7,
          },
        },
      ],
    },
  });
  map.on("error", (e) => console.warn(e.error));
  map.on("click", (e) => {
    const hit = map.queryRenderedFeatures(e.point, {
      layers: ["stations", "stationNames"],
    })[0];
    const station = metro.find((s) => s.name.slice(6) === hit?.properties.name);
    tap(station?.p ?? local(e.lngLat.lng, e.lngLat.lat));
  });
  map.getCanvas().addEventListener("webglcontextlost", fail);
  const markers = ["A", "B", ""].map((label) => {
    const element = document.createElement("b");
    element.className = label ? "pin" : "gps";
    element.textContent = label;
    return new Marker({ element });
  });
  return {
    map,
    recenter() {
      if (markers[2].getElement().isConnected)
        map.jumpTo({ center: markers[2].getLngLat(), zoom: 16 });
    },
    locate(p: Point) {
      markers[2].setLngLat(ll(p)).addTo(map);
    },
    draw(r: Route | undefined, heat: boolean, fit: boolean) {
      const update = () => {
        const features = (r?.edges || []).map((e, i) => ({
          type: "Feature",
          properties: {
            color: !heat
              ? "#5149e2"
              : e.g > 7
                ? "#cf3f35"
                : e.g > 4
                  ? "#eb892e"
                  : "#008969",
          },
          geometry: {
            type: "LineString",
            coordinates: [coords[r!.ids[i]], coords[e.to]],
          },
        }));
        map
          .getSource<GeoJSONSource>("line")
          ?.setData({ type: "FeatureCollection", features } as any);
        markers[0].remove();
        markers[1].remove();
        if (!r) return;
        [r.ids[0], r.ids.at(-1)!].forEach((n, i) =>
          markers[i].setLngLat(coords[n]).addTo(map),
        );
        if (fit) {
          const b = new LngLatBounds();
          r.ids.forEach((i) => b.extend(coords[i]));
          map.fitBounds(b, {
            padding: { top: 94, bottom: 58, left: 37, right: 60 },
            duration: 0,
            maxZoom: 16,
          });
        }
      };
      if (map.isStyleLoaded() || map.getSource("line")) update();
      else map.once("load", update);
    },
  };
}
