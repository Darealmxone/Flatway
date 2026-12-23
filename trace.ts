import type * as GeoJSON from "geojson";
import { bands } from "./profile.ts";
import { type Route } from "./route.ts";

type Coordinate = [number, number];
const colors = ["#007d5f", "#da740d", "#ce352f"];

export function trace(
  coords: Coordinate[],
  route: Route,
  heat: boolean,
  grade: number,
) {
  const breaks = heat ? bands(route.grades, grade) : [{ start: 0, level: 0 }];
  const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  let part: Coordinate[] = [coords[route.ids[0]]],
    distance = 0,
    index = 0;
  let peak: Coordinate = part[0];
  function finish() {
    if (part.length < 2) return;
    features.push({
      type: "Feature",
      properties: { color: heat ? colors[breaks[index].level] : "#5149e2" },
      geometry: { type: "LineString", coordinates: part },
    });
  }
  route.edges.forEach((e, i) => {
    const a = coords[route.ids[i]],
      b = coords[e.to];
    function at(m: number): Coordinate {
      const t = (m - distance) / e.len;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    if (route.peakAt >= distance && route.peakAt <= distance + e.len)
      peak = at(route.peakAt);
    while (breaks[index + 1]?.start <= distance + e.len) {
      const point = at(breaks[index + 1].start);
      part.push(point);
      finish();
      part = [point];
      index++;
    }
    part.push(b);
    distance += e.len;
  });
  finish();
  return { features, peak };
}
