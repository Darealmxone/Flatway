import { dist, type Data, type Point } from "./route.ts";
export function applyTerrain(db: Data, grid: Uint16Array) {
  if (grid.length !== 846 * 656) throw Error("Grade de relevo inválida");
  function elevation(p: Point) {
    const x = (p[0] + 2920) / 8,
      y = (p[1] + 3020) / 8;
    const k = Math.floor(y) * 846 + Math.floor(x),
      a = x % 1,
      b = y % 1;
    return (
      (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) +
      (grid[k + 846] * (1 - a) + grid[k + 847] * a) * b
    );
  }
  for (const p of db.nodes) p[2] = elevation(p);
  // Densify long OSM segments. Bridge/tunnel decks follow a line between portals.
  for (const way of db.ways) {
    const [, , direction, structure, ids] = way;
    if (!direction) continue;
    const out = [ids[0]];
    for (let i = 1; i < ids.length; i++) {
      const a = db.nodes[ids[i - 1]],
        b = db.nodes[ids[i]],
        count = Math.ceil(dist(a, b) / 16);
      for (let j = 1; j < count; j++) {
        const p = [
          a[0] + ((b[0] - a[0]) * j) / count,
          a[1] + ((b[1] - a[1]) * j) / count,
        ];
        p.push(elevation(p));
        out.push(db.nodes.push(p) - 1);
      }
      out.push(ids[i]);
    }
    way[4] = out;
  }
  // Follow road geometry across separate OSM ways. Ground under a viaduct
  // can be far below the deck, even at the tagged ends.
  const links: number[][] = db.nodes.map(() => []),
    deck = new Set<number>();
  for (const [, , d, structure, ids] of db.ways) {
    if (!d) continue;
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1],
        b = ids[i];
      if (!dist(db.nodes[a], db.nodes[b])) continue;
      links[a].push(b);
      links[b].push(a);
      if (structure) {
        deck.add(a);
        deck.add(b);
      }
    }
  }
  function walk(i: number, j: number, bridge: boolean) {
    const path: [number, number][] = [];
    let m = 0,
      anchor = 0;
    for (let n = 0; n < 100; n++) {
      const a = db.nodes[i],
        b = db.nodes[j],
        len = dist(a, b);
      m += len;
      path.push([j, m]);
      anchor = deck.has(j) ? 0 : anchor + len;
      if ((bridge ? anchor >= 42 : m >= 32) || m > 550) break;
      let score = 0.55,
        k = -1;
      for (const next of links[j]) {
        const c = db.nodes[next],
          cos =
            ((b[0] - a[0]) * (c[0] - b[0]) * 1.021 ** 2 +
              (b[1] - a[1]) * (c[1] - b[1]) * 1.108 ** 2) /
            (len * dist(b, c));
        if (cos > score) {
          k = next;
          score = cos;
        }
      }
      if (k < 0) break;
      i = j;
      j = k;
    }
    return path;
  }
  const fixed = new Set<number>();
  for (const i of deck) {
    if (fixed.has(i) || links[i].length !== 2) continue;
    const [left, right] = links[i].map((j) => walk(i, j, true));
    const [a, l] = left.at(-1)!,
      [b, r] = right.at(-1)!;
    if (deck.has(a) || deck.has(b) || l + r > 700) continue;
    const value = (x: number) =>
      db.nodes[a][2] + ((db.nodes[b][2] - db.nodes[a][2]) * (l + x)) / (l + r);
    db.nodes[i][2] = value(0);
    fixed.add(i);
    for (const [side, sign] of [
      [left, -1],
      [right, 1],
    ] as const)
      for (const [n, m] of side) {
        db.nodes[n][2] = value(m * sign);
        fixed.add(n);
      }
  }
  const heights = db.nodes.map((p) => p[2]);
  links.forEach((neighbors, i) => {
    if (!neighbors.length || fixed.has(i)) return;
    let sum = 0,
      total = 0;
    for (const j of neighbors) {
      let prev = 0,
        h = heights[i];
      for (const [n, m] of walk(i, j, false)) {
        const delta = Math.min(m, 32) - prev;
        const weight = delta * (32 - prev - delta / 2);
        sum += weight * (h + ((heights[n] - h) * delta) / (m - prev) / 2);
        total += weight;
        prev = m;
        h = heights[n];
      }
    }
    if (total) db.nodes[i][2] = sum / total;
  });

  // The street file is quantized to 1e-5 degrees. Consecutive vertices at
  // the same coordinate get a common height even after directional smoothing.
  // Unrelated overlapping streets (e.g. underpasses) stay independent.
  const aliases = new Map<number, number>();
  function root(i: number): number {
    while (aliases.has(i)) i = aliases.get(i)!;
    return i;
  }
  for (const [, , d, , ids] of db.ways) {
    if (!d) continue;
    for (let j = 1; j < ids.length; j++) {
      const a = ids[j - 1],
        b = ids[j];
      if (dist(db.nodes[a], db.nodes[b])) continue;
      const l = root(a),
        r = root(b);
      if (l !== r) aliases.set(r, l);
    }
  }
  for (const i of aliases.keys()) db.nodes[i][2] = db.nodes[root(i)][2];
}
