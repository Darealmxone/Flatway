import { type Point, type Route, type Data, dist } from "./route.ts";
export function direction(a: Point, b: Point, c: Point) {
  const x = (b[0] - a[0]) * 1.021,
    y = (b[1] - a[1]) * 1.108,
    u = (c[0] - b[0]) * 1.021,
    v = (c[1] - b[1]) * 1.108;
  const angle = (Math.atan2(x * v - y * u, x * u + y * v) * 180) / Math.PI;
  return Math.abs(angle) < 30
    ? "Siga em frente"
    : Math.abs(angle) > 155
      ? "Faça o retorno"
      : angle > 0
        ? "Vire à esquerda"
        : "Vire à direita";
}
export function guidance(
  p: Point,
  path: Route,
  db: Data,
  grade: number,
  previous = 0,
) {
  let best = Infinity,
    idx = 0,
    fraction = 0,
    offset = Infinity,
    total = 0,
    progress = 0;
  const point = (i: number) => db.nodes[path.ids[i]];
  path.edges.forEach((e, i) => {
    const a = point(i),
      b = point(i + 1);
    const t = Math.min(
      1,
      Math.max(
        0,
        ((p[0] - a[0]) * (b[0] - a[0]) * 1.021 ** 2 +
          (p[1] - a[1]) * (b[1] - a[1]) * 1.108 ** 2) /
          e.len ** 2,
      ),
    );
    const d = dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    const m = total + e.len * t;
    const score = d + Math.min(30, Math.max(0, previous - m - 10));
    if (score < best) {
      best = score;
      idx = i;
      fraction = t;
      offset = d;
      progress = m;
    }
    total += e.len;
  });
  // At a shared vertex, use the outgoing segment immediately.
  if (fraction >= 0.999 && idx + 1 < path.edges.length) {
    idx++;
    fraction = 0;
  }
  const projected = point(idx)
    .slice(0, 2)
    .map((v, k) => v + fraction * (point(idx + 1)[k] - v));
  const street = (i: number) => db.ways[path.edges[i].w][0] || "via sem nome";
  let j = idx + 1,
    m = path.edges[idx].len * (1 - fraction),
    action = "Chegada ao ponto B";
  while (j < path.edges.length) {
    const turn = direction(point(j - 1), point(j), point(j + 1));
    if (street(j) !== street(j - 1) || turn !== "Siga em frente") {
      action = turn + " · " + street(j);
      break;
    }
    m += path.edges[j++].len;
  }
  let climb = 0,
    d = 0;
  for (const e of path.edges.slice(idx)) {
    if (d > 160) break;
    if (e.g > grade) climb += e.len;
    d += e.len;
  }
  return {
    projected,
    idx,
    offset,
    progress,
    action,
    m,
    j,
    climb: climb > 35,
    remaining: total - progress,
    street: street(idx),
  };
}
