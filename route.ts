import { Heap } from "./heap.ts";
import { profile, above, WINDOW, type Grade } from "./profile.ts";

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

type Edge = {
  from: number;
  to: number;
  w: number;
  len: number;
  rise: number;
  g: number;
};
export type Route = {
  ids: number[];
  edges: Edge[];
  len: number;
  up: number;
  peak: number;
  peakAt: number;
  grades: Grade[];
  hill: number;
};
export const MAX_DETOUR = 70;
const EPS = 1e-7;

function route(edges: Edge[]): Route {
  const ids = [edges[0].from];
  let len = 0,
    up = 0,
    hill = 0;
  for (const e of edges) {
    ids.push(e.to);
    len += e.len;
    up += Math.max(0, e.rise);
    hill += e.len * e.g ** 2;
  }
  return { ids, edges, len, up, hill, ...profile(edges, len) };
}

export function network(data: Data) {
  const { nodes, ways } = data,
    adj: Edge[][] = nodes.map(() => []),
    reverse: Edge[][] = nodes.map(() => []),
    closed = new Set(data.blocked),
    turns = new Map<number, number[][]>();
  for (const r of data.turns) turns.set(r[1], [...(turns.get(r[1]) || []), r]);
  ways.forEach(([, , d, , path], w) => {
    if (!d) return;
    function link(a: number, b: number) {
      if (a === b || closed.has(a) || closed.has(b)) return;
      // Adjacent OSM vertices can coincide after coordinate rounding.
      // Keep the directed link without merging unrelated roads or levels.
      const separation = dist(nodes[a], nodes[b]);
      const len = separation || 0.01;
      const rise = separation ? (nodes[b][2] - nodes[a][2]) / 10 : 0;
      const edge = {
        from: a,
        to: b,
        w,
        len,
        rise,
        g: Math.max(0, (rise * 100) / len),
      };
      adj[a].push(edge);
      reverse[b].push(edge);
    }
    for (let i = 1; i < path.length; i++) {
      if (d > 0) link(path[i - 1], path[i]);
      if (d !== 1) link(path[i], path[i - 1]);
    }
  });
  function visit(a: number, back: boolean) {
    const seen = new Set([a]),
      stack = [a];
    while (stack.length) {
      const v = stack.pop()!;
      for (const edge of back ? reverse[v] : adj[v]) {
        const next = back ? edge.from : edge.to;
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
  // One local coordinate unit exceeds one meter on both axes. A 3×3
  // neighborhood therefore covers every vertex inside the 180 m radius.
  const cells = new Map<string, number[]>();
  const cell = (v: number) => Math.floor(v / 180);
  nodes.forEach(([x, y], i) => {
    if ((!adj[i].length && !reverse[i].length) || (core.size && !core.has(i)))
      return;
    const key = cell(x) + "," + cell(y);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(i);
  });
  function snap(p: Point) {
    let id = -1,
      min = 180;
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++) {
        const key = cell(p[0]) + x + "," + (cell(p[1]) + y);
        for (const i of cells.get(key) ?? []) {
          const d = dist(nodes[i], p);
          if (d < min || (d === min && i < id)) {
            id = i;
            min = d;
          }
        }
      }
    return id;
  }
  function allowed(entry: Edge | undefined, exit: Edge) {
    if (!entry) return true;
    if (entry.from === exit.to) return false; // no immediate U-turns
    return !turns
      .get(exit.from)
      ?.some(
        ([from, , to, only]) =>
          from === entry.w && (only ? to !== exit.w : to === exit.w),
      );
  }

  // A reverse distance ignoring turn restrictions is a lower bound for every
  // incoming street. It lets all the forward searches share a detour budget.
  function remaining(b: number, cap: number, corridor?: Float64Array) {
    const bound = new Float64Array(nodes.length).fill(Infinity);
    const heap = new Heap<{ n: number; rank: number }>();
    heap.push({ n: b, rank: 0 });
    bound[b] = 0;
    while (heap.size) {
      const { n, rank } = heap.pop();
      if (rank > bound[n]) continue;
      for (const e of reverse[n]) {
        if (corridor && !Number.isFinite(corridor[e.from])) continue;
        const cost = rank + (corridor ? Math.max(0, e.rise) : e.len);
        if (cost > cap || cost >= bound[e.from]) continue;
        bound[e.from] = cost;
        heap.push({ n: e.from, rank: cost });
      }
    }
    return bound;
  }

  // Keep terrain samples for reconstruction, but branch only at junctions.
  const junction = adj.map(
    (out, i) =>
      turns.has(i) ||
      new Set([...out.map((e) => e.to), ...reverse[i].map((e) => e.from)])
        .size !== 2,
  );
  function query(
    a: number,
    b: number,
    target: number,
    mass: number,
    watts: number,
  ) {
    type Arc = {
      id: number;
      edges: Edge[];
      last: Edge;
      len: number;
      up: number;
      hill: number;
      time: number;
      energy: number;
    };
    const cache = new Map<Edge, Arc>();
    function arc(first: Edge) {
      const known = cache.get(first);
      if (known) return known;
      const edges = [first];
      let last = first;
      while (last.to !== b && last.to !== a && !junction[last.to]) {
        const out = adj[last.to].filter((e) => e.to !== last.from);
        if (out.length !== 1) break;
        last = out[0];
        edges.push(last);
      }
      let len = 0,
        up = 0,
        hill = 0;
      for (const e of edges) {
        len += e.len;
        up += Math.max(0, e.rise);
        const g = e.g,
          excess = Math.max(0, g - target);
        hill += e.len * (0.022 * g * g + 0.42 * excess * excess);
      }
      const { minutes: time, kcal: energy } = effort({ edges }, mass, watts);
      const result = {
        id: cache.size,
        edges,
        last,
        len,
        up,
        hill,
        time,
        energy,
      };
      cache.set(first, result);
      return result;
    }

    // Two approaches to a junction can have identical peak grades so far
    // but very different climbs when the next street is included. Only
    // compare them after their most recent 60 m agree.
    type History = {
      key: string;
      edges: Edge[];
      peak: number;
      exposure: number;
    };
    const recent = new Map<string, History>();
    function append(prev: History | undefined, next: Arc): History {
      const key = (prev?.key ?? "") + "/" + next.id;
      const known = recent.get(key);
      if (known) return known;
      const edges = prev ? prev.edges.concat(next.edges) : next.edges;
      let start = edges.length,
        len = 0;
      while (start && len < WINDOW) len += edges[--start].len;
      const tail = edges.slice(start);
      const last = next.last.to === b;
      let peak = 0,
        exposure = 0;
      if (len >= WINDOW || last) {
        let total = 0;
        for (const e of edges) total += e.len;
        const measured = profile(edges, total);
        peak = measured.peak;
        // Account for a window when its right end is reached. The first and
        // last half windows use the same endpoint convention as the map.
        const prior = total - next.len;
        exposure = above(
          measured.grades,
          target,
          prior >= WINDOW - EPS ? prior - WINDOW / 2 : 0,
          last ? total : total - WINDOW / 2,
        );
      }
      const result = {
        key: tail.map((e) => e.from).join(",") + "@" + next.id,
        edges: tail,
        peak,
        exposure,
      };
      recent.set(key, result);
      return result;
    }

    type Label = {
      n: number;
      len: number;
      rank: number;
      score: number;
      arc?: Arc;
      prev?: Label;
      history?: History;
    };
    function finish(s: Label) {
      const path: Edge[][] = [];
      for (let p: Label | undefined = s; p?.arc; p = p.prev)
        path.push(p.arc.edges);
      return route(path.reverse().flat());
    }

    // Visit in increasing distance + admissible distance to B. At a fixed
    // state this is increasing distance, so only a lower score can improve
    // the frontier. Keep all such arrivals, including intermediate detours.
    type Goal =
      "short" | "peak" | "ramps" | "up" | "time" | "energy" | "effort";
    let bound: Float64Array | undefined, climbs: Float64Array | undefined;
    let cap = Infinity;
    function search(goal: Goal, add: (r: Route) => void) {
      const queue = new Heap<Label>(),
        best = new Map<string | number, number>();
      let ceiling = Infinity;
      queue.push({ n: a, len: 0, score: 0, rank: 0 });
      while (queue.size) {
        const s = queue.pop();
        if (s.score >= ceiling - EPS) continue;
        if (s.n === b) {
          add(finish(s));
          if (goal === "short" || s.score <= EPS) return;
          ceiling = s.score;
          continue;
        }
        if (s.arc) {
          const key = s.history?.key ?? s.arc.id;
          // This extra blended objective only adds candidates. Ignore
          // negligible changes here to bound its work on long trips.
          const tolerance = goal === "effort" ? 8 : EPS;
          if ((best.get(key) ?? Infinity) <= s.score + tolerance) continue;
          best.set(key, s.score);
        }
        for (const e of adj[s.n]) {
          if (!allowed(s.arc?.last, e)) continue;
          const part = arc(e),
            n = part.last.to;
          const len = s.len + part.len,
            rank = len + (bound?.[n] ?? dist(nodes[n], nodes[b]));
          if (rank > cap || n === a || n === s.n) continue;
          const rolling = goal === "peak" || goal === "ramps";
          if (!rolling && (best.get(part.id) ?? Infinity) <= s.score + EPS)
            continue;
          // A loop around a block must never be used to dilute a steep window.
          let seen = false;
          for (let p = s.prev; p; p = p.prev)
            if (p.n === n) {
              seen = true;
              break;
            }
          if (seen) continue;
          let score = s.score,
            history: History | undefined;
          switch (goal) {
            case "short":
              score = len;
              break;
            case "peak":
            case "ramps":
              history = append(s.history, part);
              score =
                goal === "peak"
                  ? Math.max(score, history.peak)
                  : score + history.exposure;
              break;
            case "up":
              score += part.up;
              break;
            case "time":
              score += part.time;
              break;
            case "energy":
              score += part.energy;
              break;
            case "effort":
              score += part.hill + part.up * 9.5;
              break;
          }
          if (
            score >= ceiling - EPS ||
            (best.get(history?.key ?? part.id) ?? Infinity) <= score + EPS
          )
            continue;
          if (bound && climbs && ceiling < Infinity) {
            // Lower bounds on work and time even on a completely clear road.
            const rise = climbs[n];
            const work =
              (Math.max(
                0,
                (nodes[b][2] - nodes[n][2]) / 10 + 0.007 * bound[n],
              ) *
                mass *
                9.81) /
              0.95;
            if (goal === "up" && score + rise >= ceiling - EPS) continue;
            if (goal === "effort" && score + rise * 9.5 >= ceiling - EPS)
              continue;
            if (goal === "time" && score + bound[n] / 6.4 / 60 >= ceiling)
              continue;
            if (goal === "energy" && score + work / (4184 * 0.22) >= ceiling)
              continue;
          }
          queue.push({ n, len, rank, score, prev: s, arc: part, history });
        }
      }
    }
    function candidates(limit: number) {
      if (a < 0 || b < 0 || a === b || !nodes[a] || !nodes[b]) return [];
      const routes = new Map<string, Route>();
      const add = (r: Route) => {
        const key = r.ids.join();
        if (!routes.has(key)) routes.set(key, r);
      };
      search("short", add);
      const direct = routes.values().next().value;
      if (!direct || !limit) return [...routes.values()];
      cap = direct.len * (1 + limit / 100) + EPS;
      bound = remaining(b, cap);
      climbs = remaining(b, Infinity, bound);
      for (const goal of [
        "peak",
        "ramps",
        "up",
        "time",
        "energy",
        "effort",
      ] as const)
        search(goal, add);
      return [...routes.values()];
    }
    return candidates;
  }
  function solve(a: number, b: number) {
    return query(a, b, 5, 104, 130)(0)[0] ?? null;
  }
  // Compute the whole distance frontier once. The current cap is applied
  // by options(), so changing it can never forget an earlier candidate.
  function plan(
    p: Point,
    q: Point,
    target = 5,
    limit = MAX_DETOUR,
    mass = 104,
    watts = 130,
  ) {
    return query(snap(p), snap(q), target, mass, watts)(limit);
  }
  return { plan, snap, solve };
}
export function effort(r: Pick<Route, "edges">, mass = 104, watts = 130) {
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
  return above(r.grades, target);
}

export const step = 5;
export const modeNames = [
  "Curta",
  "Mista",
  "Suave",
  "Entrega",
  "Eco",
  "Menos rampas",
  "Menos subida",
];
export const hillMode = (mode: number) =>
  mode === 2 || mode === 5 || mode === 6;

// Score each path once, before filtering it into the available detour limits.
// Identical winning paths deliberately keep the same object identity.
export function rankRoutes(
  list: Route[],
  target = 5,
  fatigue = 0,
  mass = 104,
  watts = 130,
) {
  const scored = list.map((r) => {
    const { minutes, kcal } = effort(r, mass, watts),
      ramps = steep(r, target);
    const cost =
      ramps + r.up * 4 + Math.max(0, r.peak - target) * 70 + r.hill * 0.002;
    return { r, minutes, kcal, cost, ramps };
  });
  return (limit: number) => {
    if (!list.length) return [];
    if (limit <= 0) return modeNames.map(() => list[0]);
    const valid = scored.filter(
      (x) => x.r.len <= list[0].len * (1 + limit / 100) + EPS,
    );
    const pick = (score: (x: (typeof scored)[number]) => number) =>
      valid.reduce((a, b) => {
        const diff = score(a) - score(b);
        if (Math.abs(diff) <= EPS) return a.r.len <= b.r.len ? a : b;
        return diff < 0 ? a : b;
      }).r;
    const smooth = valid.reduce((a, b) => {
      const diff = Math.round(a.r.peak * 10) - Math.round(b.r.peak * 10);
      if (diff) return diff < 0 ? a : b;
      return a.cost + a.r.len * 0.04 <= b.cost + b.r.len * 0.04 ? a : b;
    }).r;
    return [
      list[0],
      pick((x) => x.minutes * 100 + x.cost * (0.35 + fatigue)),
      smooth,
      pick((x) => x.minutes * 100 + x.cost * fatigue * 0.4),
      pick((x) => x.kcal),
      pick((x) => x.ramps),
      pick((x) => x.r.up),
    ];
  };
}

export function options(
  list: Route[],
  limit: number,
  target = 5,
  fatigue = 0,
  mass = 104,
  watts = 130,
) {
  return rankRoutes(list, target, fatigue, mass, watts)(limit);
}
