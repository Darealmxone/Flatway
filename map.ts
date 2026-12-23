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
          paint: { "background-color": "#e6e9e5" },
        },
        {
          id: "park",
          type: "fill",
          source: "streets",
          filter: ["==", "k", 4],
          paint: { "fill-color": "#bfddc7" },
        },
        {
          id: "road",
          type: "line",
          source: "streets",
          filter: ["!=", "k", 4],
          paint: {
            "line-color": ["match", ["get", "k"], 3, "#a2ccc2", "#ffffff"],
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
            "text-color": "#58675e",
            "text-halo-color": "#fff",
            "text-halo-width": 1.7,
          },
        },
      ],
    },
  });
  map.on("error", (e) => console.warn(e.error));
  map.on("click", (e) => tap(local(e.lngLat.lng, e.lngLat.lat)));
  map.getCanvas().addEventListener("webglcontextlost", fail);
  const markers = ["A", "B", ""].map((label) => {
    const element = document.createElement("b");
    element.className = label ? "pin" : "gps";
    element.textContent = label;
    return new Marker({ element });
  });
  return {
    map,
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
