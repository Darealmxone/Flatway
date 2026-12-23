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
type State = { id: number; c: number; e: Edge; prev?: State };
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
  function solve(a: number, b: number, factor: number): Route | null {
    if (a < 0 || b < 0 || a === b) return null;
    const heap: State[] = [],
      best = new Map<number, number>();
    function push(s: State) {
      let i = heap.length;
      while (i) {
        const j = (i - 1) >> 1;
        if (heap[j].c <= s.c) break;
        heap[i] = heap[j];
        i = j;
      }
      heap[i] = s;
    }
    push({ id: -1, c: 0, e: { to: a, w: -1, len: 0, rise: 0, g: 0 } });
    while (heap.length) {
      const top = heap[0],
        end = heap.pop()!;
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let j = i * 2 + 1;
          if (heap[j + 1]?.c < heap[j].c) j++;
          if (end.c <= heap[j].c) break;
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
        const c =
          top.c +
          e.len *
            (1 +
              factor *
                (e.g ** 2 / 20 + (road === 2 ? 0.15 : road === 3 ? -0.04 : 0)));
        if (c >= (best.get(id) ?? Infinity)) continue;
        best.set(id, c);
        push({ id, c, e, prev: top });
      }
    }
    return null;
  }
  function plan(p: Point, q: Point) {
    const a = snap(p),
      b = snap(q);
    const list: Route[] = [];
    for (const f of [0, 0.25, 0.8, 2, 6]) {
      const r = solve(a, b, f);
      if (r && !list.some((x) => x.ids.join() == r.ids.join())) list.push(r);
    }
    return list;
  }
  return { plan, snap, solve };
}
export function options(list: Route[], limit: number) {
  const valid = list.filter((x) => x.len <= list[0].len * (1 + limit / 100));
  if (!valid.length) return [];
  const cost = (x: Route) => x.hill + 200 * x.up + 1600 * x.peak;
  const pick = (weight: number) =>
    valid.reduce((a, b) =>
      cost(a) + weight * a.len <= cost(b) + weight * b.len ? a : b,
    );
  const smooth = valid.reduce((a, b) =>
    Math.round(a.peak * 10) === Math.round(b.peak * 10)
      ? a.up <= b.up
        ? a
        : b
      : a.peak < b.peak
        ? a
        : b,
  );
  return [valid[0], pick(35), smooth];
}
