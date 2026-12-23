// Full, optional pre-release check against the bundled São Paulo data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  network,
  rankRoutes,
  steep,
  MAX_DETOUR,
  step,
  type Data,
} from "./route.ts";
import { metro } from "./search.ts";
import { applyTerrain } from "./terrain.ts";

const db: Data = JSON.parse(
  gunzipSync(readFileSync("public/sp.gz")).toString(),
);
const grid = gunzipSync(readFileSync("public/terrain.gz"));
applyTerrain(
  db,
  new Uint16Array(grid.buffer, grid.byteOffset, grid.length / 2),
);
const net = network(db);
const blocked = new Set(db.blocked);
const turns = new Map<number, number[][]>();
for (const t of db.turns) turns.set(t[1], [...(turns.get(t[1]) ?? []), t]);
const stats = {
  trips: 0,
  lowerPeak: 0,
  lessExposure: 0,
  lessAscent: 0,
  samePath: 0,
};
for (const from of metro)
  for (const to of metro) {
    if (from === to) continue;
    const list = net.plan(from.p, to.p);
    assert.ok(list.length, from.name + " → " + to.name);
    const select = rankRoutes(list),
      base = list[0];
    const selected = new Set<typeof base>();
    let peak = Infinity,
      exposure = Infinity,
      up = Infinity;
    for (let cap = 0; cap <= MAX_DETOUR; cap += step) {
      const routes = select(cap);
      for (const r of routes) {
        assert.ok(
          r.len <= base.len * (1 + cap / 100) + 1e-6 &&
            r.len >= base.len - 1e-6,
        );
        assert.equal(r.ids[0], base.ids[0]);
        assert.equal(r.ids.at(-1), base.ids.at(-1));
        selected.add(r);
      }
      const next = Math.round(routes[2].peak * 10);
      assert.ok(
        next <= peak &&
          steep(routes[5], 5) <= exposure + 1e-6 &&
          routes[6].up <= up + 1e-6,
      );
      peak = next;
      exposure = steep(routes[5], 5);
      up = routes[6].up;
    }
    for (const r of selected) {
      assert.equal(new Set(r.ids).size, r.ids.length);
      for (const [i, e] of r.edges.entries()) {
        assert.ok(!blocked.has(e.from) && !blocked.has(e.to));
        const [, , dir, , vertices] = db.ways[e.w];
        assert.ok(
          dir &&
            vertices.some(
              (v, j) =>
                v === e.from &&
                ((dir > 0 && vertices[j + 1] === e.to) ||
                  (dir !== 1 && vertices[j - 1] === e.to)),
            ),
        );
        for (const [source, , dest, only] of turns.get(e.from) ?? []) {
          if (i && r.edges[i - 1].w === source)
            assert.ok(only ? dest === e.w : dest !== e.w);
        }
      }
    }
    const normal = select(30);
    stats.trips++;
    if (new Set(normal).size === 1) stats.samePath++;
    if (Math.round(normal[2].peak * 10) < Math.round(base.peak * 10))
      stats.lowerPeak++;
    if (steep(base, 5) - steep(normal[5], 5) > 5) stats.lessExposure++;
    if (base.up - normal[6].up > 1) stats.lessAscent++;
  }
console.table(stats);
