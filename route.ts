export type Point = number[];
export type Data = {
  nodes: Point[];
  ways: [string, number, number, number, number[]][];
  blocked: number[];
  turns: number[][];
  places: [string, number, number][];
};
export type Stop = { name: string; p: Point };
export const ll = (p: Point): [number, number] => [
  p[0] / 1e5 - 46.65,
  p[1] / 1e5 - 23.56,
];
export const local = (x: number, y: number) => [
  (x + 46.65) * 1e5,
  (y + 23.56) * 1e5,
];
export const dist = (p: Point, q: Point) =>
  Math.hypot((p[0] - q[0]) * 1.021, (p[1] - q[1]) * 1.108);
export const landmarks: Stop[] = [
  ["Praça da Liberdade", -46.6357, -23.5552],
  ["MASP", -46.65595, -23.56154],
  ["Shopping Pátio Paulista", -46.6446, -23.57055],
  ["Metrô Paraíso", -46.6401, -23.575],
  ["Praça da Sé", -46.6336, -23.5503],
  ["Japan House", -46.6459, -23.5701],
].map(([name, x, y]) => ({ name: String(name), p: local(+x, +y) }));
type Edge = { to: number; w: number; len: number; rise: number; g: number };
type State = { id: number; rank: number; c: number; e: Edge; prev?: State };
export type Route = {
  ids: number[];
  edges: Edge[];
  len: number;
  up: number;
  peak: number;
  hill: number;
};
export function network(data: Data) {
  const { nodes, ways } = data,
    adj: Edge[][] = nodes.map(() => []),
    closed = new Set(data.blocked),
    turns = new Map<number, number[][]>();
  for (const r of data.turns) turns.set(r[1], [...(turns.get(r[1]) || []), r]);
  ways.forEach(([, kind, d, bridge, path], w) => {
    if (!d) return;
    function link(a: number, b: number) {
      if (closed.has(a) || closed.has(b)) return;
      const len = dist(nodes[a], nodes[b]);
      if (!len) return;
      const rise = (nodes[b][2] - nodes[a][2]) / 10;
      adj[a].push({ to: b, w, len, rise, g: Math.max(0, (rise * 100) / len) });
    }
    path.slice(1).forEach((b, i) => {
      if (d > 0) link(path[i], b);
      if (d !== 1) link(b, path[i]);
    });
  });
  // Limit snapping to the two-way reachable core around Liberdade.
  const reverse: number[][] = nodes.map(() => []);
  adj.forEach((edges, i) => edges.forEach((e) => reverse[e.to].push(i)));
  function visit(a: number, back: boolean) {
    const seen = new Set([a]),
      stack = [a];
    while (stack.length) {
      const v = stack.pop()!;
      for (const next of back ? reverse[v] : adj[v].map((e) => e.to)) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    return seen;
  }
  const core = new Set<number>();
  if (nodes.length > 500) {
    let max = 0;
    for (let i = 0; i < nodes.length; i++) {
      if (!adj[i].length || dist(landmarks[0].p, nodes[i]) > 250) continue;
      const forward = visit(i, false),
        back = visit(i, true);
      const shared = Array.from(forward).filter((v) => back.has(v));
      if (shared.length > max) {
        core.clear();
        shared.forEach((v) => core.add(v));
        max = shared.length;
      }
      if (max > 500) break;
    }
  }
  function snap(p: Point) {
    let id = -1,
      min = 180;
    adj.forEach((edges, i) => {
      if (edges.length && (!core.size || core.has(i))) {
        const v = dist(nodes[i], p);
        if (v < min) {
          id = i;
          min = v;
        }
      }
    });
    return id;
  }
  function solve(
    a: number,
    b: number,
    factor: number,
    ceiling = Infinity,
    target = 5,
  ): Route | null {
    if (a < 0 || b < 0 || a === b) return null;
    const heap: State[] = [],
      best = new Map<number, number>();
    function push(s: State) {
      let i = heap.length;
      while (i) {
        const j = (i - 1) >> 1;
        if (heap[j].rank <= s.rank) break;
        heap[i] = heap[j];
        i = j;
      }
      heap[i] = s;
    }
    push({ id: -1, rank: 0, c: 0, e: { to: a, w: -1, len: 0, rise: 0, g: 0 } });
    while (heap.length) {
      const top = heap[0],
        end = heap.pop()!;
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let j = i * 2 + 1;
          if (heap[j + 1]?.rank < heap[j].rank) j++;
          if (end.rank <= heap[j].rank) break;
          heap[i] = heap[j];
          i = j;
        }
        heap[i] = end;
      }
      if (top.c > best.get(top.id)!) continue;
      const n = top.e.to;
      if (n === b) {
        const ids: number[] = [],
          edges: Edge[] = [];
        for (let s: State | undefined = top; s; s = s.prev) {
          ids.push(s.e.to);
          if (s.prev) edges.push(s.e);
        }
        let len = 0,
          up = 0,
          peak = 0,
          hill = 0;
        edges.reverse().forEach((e) => {
          len += e.len;
          up += Math.max(0, e.rise);
          hill += e.len * e.g ** 2;
        });
        ids.reverse();
        for (let i = 0; i < edges.length; i++) {
          let m = 0,
            h = 0;
          for (let j = i; j < edges.length && m < 60; j++) {
            const e = edges[j],
              l = Math.min(e.len, 60 - m);
            m += l;
            h += (l * e.rise) / e.len;
          }
          if (m >= Math.min(len, 59.99)) peak = Math.max(peak, (100 * h) / m);
        }
        return { ids, edges, len, up, peak, hill };
      }
      for (const e of adj[n]) {
        if (
          turns
            .get(n)
            ?.some(
              ([from, , to, only]) =>
                from === top.e.w && (only ? to !== e.w : to === e.w),
            )
        )
          continue;
        const id = e.to * (ways.length + 1) + e.w;
        const road = ways[e.w][1];
        // A short rise should not count as a sustained hill, especially on tiny map segments.
        const grade = (100 * Math.max(0, e.rise)) / Math.max(5, e.len);
        if (grade > ceiling) continue;
        const excess = Math.max(0, grade - target);
        const penalty =
          grade * 0.095 + grade * grade * 0.022 + excess * excess * 0.42;
        const c =
          top.c +
          e.len *
            (1 +
              factor *
                (penalty + (road === 2 ? 0.18 : road === 3 ? 0 : 0.035)));
        if (c >= (best.get(id) ?? Infinity)) continue;
        best.set(id, c);
        push({ id, c, rank: c + dist(nodes[e.to], nodes[b]), e, prev: top });
      }
    }
    return null;
  }
  function plan(p: Point, q: Point, target = 5, limit = 30) {
    const a = snap(p),
      b = snap(q),
      list: Route[] = [];
    const seen = new Set<string>();
    function add(r: Route | null) {
      if (!r) return;
      const key = r.ids.join();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(r);
      }
    }
    const direct = solve(a, b, 0);
    if (!direct) return list;
    add(direct);
    if (!limit) return list;
    // Binary search the lowest edge-grade ceiling reachable inside the distance cap.
    let low = 0,
      high = 24;
    for (let j = 0; j < 6; j++) {
      const mid = (low + high) / 2,
        r = solve(a, b, 0, mid);
      if (r && r.len <= direct.len * (1 + limit / 100)) {
        add(r);
        high = mid;
      } else low = mid;
    }
    for (const weight of [0.08, 0.35, 1.5, 6])
      add(solve(a, b, weight, Infinity, target));
    add(solve(a, b, 0.45, high, target));
    return list;
  }
  return { plan, snap, solve };
}
export function effort(r: Route, mass = 104, watts = 130) {
  let seconds = 0,
    joules = 0;
  for (const e of r.edges) {
    const force = mass * 9.81 * (0.007 + e.rise / e.len);
    let lo = 0,
      hi = 6.4;
    for (let j = 0; j < 10; j++) {
      const v = (lo + hi) / 2;
      if ((force + 0.32 * v * v) * v > watts * 0.95) hi = v;
      else lo = v;
    }
    seconds += e.len / hi;
    joules += (Math.max(0, force + 0.32 * hi * hi) * e.len) / 0.95;
  }
  return { minutes: seconds / 60, kcal: joules / (4184 * 0.22) };
}
export function steep(r: Route, target: number) {
  return r.edges.reduce((n, e) => n + (e.g > target ? e.len : 0), 0);
}
export function options(
  list: Route[],
  limit: number,
  target = 5,
  fatigue = 0,
  mass = 104,
  watts = 130,
) {
  const valid = list.filter((r) => r.len <= list[0].len * (1 + limit / 100));
  if (!valid.length) return [];
  const metrics = valid.map((r) => {
    const { minutes, kcal } = effort(r, mass, watts);
    const cost =
      steep(r, target) +
      r.up * 4 +
      Math.max(0, r.peak - target) * 70 +
      r.hill * 0.002;
    return { r, cost, minutes, kcal };
  });
  const pick = (score: (x: (typeof metrics)[number]) => number) =>
    metrics.reduce((a, b) => (score(a) <= score(b) ? a : b)).r;
  const smooth = pick(
    (x) => Math.round(x.r.peak * 10) * 1e7 + x.cost + x.r.len * 0.02,
  );
  return [
    valid[0],
    pick((x) => x.minutes * 70 + x.cost * (0.65 + fatigue)),
    smooth,
    pick(
      (x) =>
        x.minutes * 100 + x.kcal * (1 + fatigue) + x.cost * (0.16 + fatigue),
    ),
    pick((x) => x.kcal + x.cost * 0.015),
  ];
}
