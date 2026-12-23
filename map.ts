import { angleDelta, type Frame } from "./camera";
import { metro } from "./search";
import { setWorkerUrl } from "maplibre-gl";
import workerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { trace } from "./trace";
setWorkerUrl(workerURL);
import {
  Map as GL,
  Marker,
  LngLatBounds,
  type GeoJSONSource,
} from "maplibre-gl";
import { ll, dist, local, type Data, type Point, type Route } from "./route";
export function scene(
  db: Data,
  tap: (p: Point) => void,
  fail: () => void,
  browsing: (value: boolean) => void,
) {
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
        alternative: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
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
        {
          id: "alternative",
          type: "line",
          source: "alternative",
          paint: {
            "line-color": dark ? "#e5e9fa" : "#495d70",
            "line-width": 4,
            "line-dasharray": [2, 1.5],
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
    if (latest) return;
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
  let latest: Frame | undefined,
    paused = false,
    touched = false,
    saving = false;
  let timer: number | undefined;
  const rider = markers[2];
  function clear() {
    window.clearTimeout(timer);
  }
  function focus(immediate = false) {
    if (!latest || paused) return;
    const { center, bearing, zoom, pitch } = latest;
    const height = map.getContainer().clientHeight;
    const duration =
      immediate ||
      saving ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 580;
    map.easeTo({
      center: ll(center),
      offset: [0, Math.round(height * 0.13)],
      bearing: map.getBearing() + angleDelta(map.getBearing(), bearing),
      zoom,
      pitch: saving ? 0 : pitch,
      duration,
    });
  }
  function recenter() {
    if (!latest) return;
    clear();
    paused = false;
    browsing(false);
    focus();
  }
  function pause() {
    if (!latest) return;
    clear();
    paused = true;
    browsing(true);
  }
  function resumeLater() {
    if (!paused || touched) return;
    clear();
    timer = window.setTimeout(recenter, 8000);
  }
  map.on("movestart", (event) => {
    if (event.originalEvent) pause();
  });
  map.on("dragstart", pause);
  map.on("moveend", resumeLater);
  map.on("touchstart", () => {
    touched = true;
    clear();
  });
  map.on("touchend", () => {
    touched = false;
    resumeLater();
  });
  map.on("touchcancel", () => {
    touched = false;
    resumeLater();
  });
  let fitPreview: (() => void) | undefined;
  map.on("resize", () => {
    if (latest && !paused) focus(true);
    else if (!latest) fitPreview?.();
  });
  function stop() {
    clear();
    paused = false;
    touched = false;
    browsing(false);
    if (!latest) return;
    latest = undefined;
    map.stop();
    rider.getElement().classList.remove("rider");
    rider.setRotation(0).setRotationAlignment("viewport");
    map.jumpTo({ bearing: 0, pitch: 0 });
  }
  let revision = 0;
  const peakLabel = document.createElement("div");
  peakLabel.className = "peak-label";
  const peakPin = new Marker({
    element: peakLabel,
    anchor: "bottom",
    offset: [0, -4],
  });
  return {
    map,
    stop,
    recenter,
    follow(next: Frame, battery: boolean) {
      const first = !latest;
      const turned =
        latest &&
        (latest.route !== next.route ||
          (latest.turn !== next.turn &&
            Math.abs(angleDelta(latest.bearing, next.bearing)) > 25));
      const still =
        latest &&
        dist(latest.center, next.center) < 1.8 &&
        latest.turn === next.turn &&
        latest.route === next.route;
      if (still) return;
      saving = battery;
      latest = next;
      rider.getElement().classList.add("rider");
      rider
        .setRotationAlignment("map")
        .setRotation(next.bearing)
        .setLngLat(ll(next.center));
      if (!rider.getElement().isConnected) rider.addTo(map);
      if (paused && turned && !touched && !map.isMoving()) recenter();
      else focus(first);
    },
    locate(p: Point) {
      markers[2].setLngLat(ll(p)).addTo(map);
    },
    draw(
      r: Route | undefined,
      heat: boolean,
      fit: boolean,
      grade: number,
      alternative?: Route,
      inspectPeak = false,
    ) {
      const version = ++revision;
      fitPreview = undefined;
      const update = () => {
        if (version !== revision) return;
        const line = r && trace(coords, r, heat, grade);
        map
          .getSource<GeoJSONSource>("line")
          ?.setData({
            type: "FeatureCollection",
            features: line?.features ?? [],
          });
        map.getSource<GeoJSONSource>("alternative")?.setData({
          type: "FeatureCollection",
          features: alternative
            ? trace(coords, alternative, false, grade).features
            : [],
        });
        peakPin.remove();
        if (r && line && fit && heat && r.peak > 0.05) {
          peakLabel.textContent =
            "Pico " + r.peak.toFixed(1).replace(".", ",") + "%";
          peakPin.setLngLat(line.peak).addTo(map);
        }
        markers[0].remove();
        markers[1].remove();
        if (!r) return;
        [r.ids[0], r.ids.at(-1)!].forEach(
          (n, i) =>
            (fit || i === 1) && markers[i].setLngLat(coords[n]).addTo(map),
        );
        if (fit && inspectPeak && line) {
          map.jumpTo({ center: line.peak, zoom: 16.8, bearing: 0, pitch: 0 });
        } else if (fit) {
          const b = new LngLatBounds();
          r.ids.forEach((i) => b.extend(coords[i]));
          alternative?.ids.forEach((i) => b.extend(coords[i]));
          fitPreview = () => {
            const height = map.getContainer().clientHeight;
            map.fitBounds(b, {
              padding: {
                top: Math.min(alternative ? 134 : 102, height * 0.39),
                bottom: Math.min(heat ? 112 : 68, height * 0.3),
                left: 37,
                right: 66,
              },
              pitch: 0,
              bearing: 0,
              duration: 0,
              maxZoom: 16,
            });
          };
          fitPreview();
        }
      };
      if (map.isStyleLoaded() || map.getSource("line")) update();
      else map.once("load", update);
    },
  };
}
