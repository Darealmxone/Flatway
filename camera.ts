import { type Data, type Route, type Point, dist } from "./route.ts";
import type { guidance } from "./guidance.ts";
export type Fix = ReturnType<typeof guidance>;
export function angleDelta(from: number, to: number) {
  return ((((to - from + 540) % 360) + 360) % 360) - 180;
}
export function course(a: Point, b: Point) {
  return (
    (Math.atan2((b[0] - a[0]) * 1.021, (b[1] - a[1]) * 1.108) * 180) / Math.PI
  );
}
export function frame(
  db: Data,
  route: Route,
  fix: Fix,
  raw: Point,
  speed: number | null,
  heading: number | null,
) {
  const near = fix.offset <= 22;
  const center = near ? fix.projected : raw;
  // Look along the current street up to the maneuver. Never swing toward
  // the next street while still approaching the intersection.
  let end = fix.idx + 1;
  while (end < fix.j && dist(fix.projected, db.nodes[route.ids[end]]) < 20)
    end++;
  const target = db.nodes[route.ids[end]];
  const start =
    dist(fix.projected, target) < 1
      ? db.nodes[route.ids[fix.idx]]
      : fix.projected;
  const bearing =
    !near && Number.isFinite(heading) && (speed ?? 0) > 1.5
      ? heading!
      : course(start, target);
  const approaching = fix.m < 100;
  const zoom = approaching
    ? 17.35 - 0.006 * fix.m
    : 16.65 - Math.min(0.65, Math.max(0, (speed ?? 4) - 4) * 0.1);
  return {
    center,
    bearing,
    zoom,
    pitch: approaching ? 24 : 38,
    turn: fix.j,
    route,
  };
}
export type Frame = ReturnType<typeof frame>;
