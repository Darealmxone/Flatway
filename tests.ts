import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  network,
  landmarks,
  options,
  rankRoutes,
  steep,
  ll,
  type Data,
} from "./route.ts";
const db: Data = JSON.parse(
  gunzipSync(readFileSync("public/sp.gz")).toString(),
);
const terrain = gunzipSync(readFileSync("public/terrain.gz"));
applyTerrain(
  db,
  new Uint16Array(terrain.buffer, terrain.byteOffset, terrain.length / 2),
);
const net = network(db);
for (const place of landmarks.slice(1))
  test(place.name, () => {
    const start = landmarks[0].p;
    const list = net.plan(start, place.p);
    assert.ok(list.length);
    assert.ok(options(list, 30)[2].peak <= list[0].peak + 0.1);
    assert.ok(options(list, 30).every((r) => r.len <= list[0].len * 1.3));
    assert.equal(options(list, 0)[2], list[0]);
  });
test("one way, blocked turns and disconnected areas", () => {
  const db: Data = {
    nodes: [
      [0, 0, 0],
      [90, 0, 30],
      [190, 0, 50],
    ],
    ways: [
      ["a", 0, 1, 0, [0, 1]],
      ["b", 0, 2, 0, [1, 2]],
    ],
    places: [],
    blocked: [],
    turns: [[0, 1, 1, 0]],
  };
  assert.equal(network(db).solve(0, 2), null);
  db.turns = [];
  assert.equal(network(db).solve(2, 0), null);
  assert.equal(network(db).solve(0, 2)?.up, 5);
  assert.equal(network(db).snap([2000, 2000]), -1);
});
import { directory, metro } from "./search.ts";
import { direction, guidance } from "./guidance.ts";
import { applyTerrain } from "./terrain.ts";
import { effort } from "./route.ts";
test("offline place aliases", () => {
  const find = directory(db);
  for (const s of [
    "metro Vergueiro",
    "Metrô Vergueiro",
    "vergueiro metro",
    "estação vergueiro",
    "vergueiro sebrae",
    "metro vergueirro",
    "vergueiro",
  ])
    assert.equal(find(s)[0].name, "Metrô Vergueiro", s);
  for (const s of metro) assert.equal(find(s.name)[0].name, s.name);
  assert.equal(find("av paulista")[0].name, "Avenida Paulista");
  assert.equal(find("ccsp")[0].name, "Centro Cultural São Paulo");
  assert.equal(find("masp")[0].name, "MASP");
});
test("Portuguese cues and segment projection", () => {
  assert.match(direction([0, 0], [0, 4], [2, 4]), /direita/);
  assert.match(direction([0, 0], [0, 4], [-2, 4]), /esquerda/);
  const a = net.plan(landmarks[0].p, metro[0].p)[0];
  assert.ok(guidance(db.nodes[a.ids[0]], a, db, 5).offset === 0);
  assert.ok(effort(a).kcal > 0);
});
test("Vergueiro both ways with elevation and detour limits", () => {
  for (const [from, to] of [
    [landmarks[0], metro[0]],
    [metro[0], landmarks[0]],
    [metro[0], landmarks[1]],
  ]) {
    const list = net.plan(from.p, to.p);
    const [base, , gentle] = options(list, 30);
    assert.ok(gentle.len <= base.len * 1.3 && gentle.peak <= base.peak + 0.1);
  }
});
test("smooth mode avoids steep streets when the detour is permitted", () => {
  const list = net.plan(landmarks[0].p, metro[0].p, 5, 45);
  const [base, , smooth] = options(list, 45);
  assert.ok(smooth.peak < base.peak - 1);
  assert.ok(smooth.len <= base.len * 1.45);
  assert.ok(options(list, 0).every((r) => r.len <= base.len));
  assert.ok(
    options(list, 45).every((r) => effort(r, 110).kcal > effort(r, 85).kcal),
  );
});
test("local aliases and nearby destinations", () => {
  const find = directory(db);
  for (const [query, name] of [
    ["shopping cidade sp", "Shopping Cidade São Paulo"],
    ["hsl", "Hospital Sírio Libanês"],
    ["metrô são joaquim", "Metrô São Joaquim"],
    ["metro liberdade", "Metrô Japão–Liberdade"],
  ])
    assert.equal(find(query)[0]?.name, name);
});
import { angleDelta, frame } from "./camera.ts";
test("heading follows the outgoing street at the vertex and zooms near a turn", () => {
  const sample: Data = {
    nodes: [
      [0, 0, 0],
      [0, 150, 0],
      [110, 150, 0],
    ],
    ways: [
      ["Norte", 0, 2, 0, [0, 1]],
      ["Leste", 0, 2, 0, [1, 2]],
    ],
    blocked: [],
    places: [],
    turns: [],
  };
  const path = network(sample).solve(0, 2)!;
  const ride = (p: number[]) =>
    frame(sample, path, guidance(p, path, sample, 5), p, null, null);
  const a = ride([0, 0]),
    b = ride([2, 140]),
    c = ride([0, 150]);
  assert.ok(b.zoom > a.zoom);
  assert.equal(b.bearing, 0);
  assert.equal(c.bearing, 90);
  assert.ok(Math.abs(b.center[0]) < 0.01);
  assert.equal(angleDelta(179, -179), 2);
  assert.equal(angleDelta(-179, 179), -2);
});
test("camera uses measured heading off route", () => {
  const r = net.plan(landmarks[0].p, metro[0].p)[0];
  const p = [3000, 2000],
    fix = guidance(p, r, db, 5);
  const v = frame(db, r, fix, p, 4, 215);
  assert.equal(v.bearing, 215);
  assert.deepEqual(v.center, p);
});

import { profile, above, bands } from "./profile.ts";
import { gentler, router } from "./planner.ts";
import { trace } from "./trace.ts";

test("peak can start between samples and end on the crest", () => {
  const { peak, peakAt } = profile(
    [
      { len: 80, rise: 4 },
      { len: 20, rise: 3 },
      { len: 80, rise: -4 },
    ],
    180,
  );
  assert.ok(Math.abs(peak - (100 * 5) / 60) < 1e-8);
  assert.equal(peakAt, 70);
  assert.equal(profile([{ len: 25, rise: 2 }], 25).peak, 8);
  assert.equal(profile([{ len: 25, rise: -2 }], 25).peak, 0);
});

test("color bands and distances interpolate the same threshold crossings", () => {
  const grades = [
    { m: 0, g: 2 },
    { m: 60, g: 8 },
    { m: 140, g: 0 },
  ];
  assert.equal(above(grades, 5), 60);
  assert.equal(above(grades, 5, 45, 82), 37);
  assert.equal(above(grades, 8), 0);
  assert.deepEqual(
    bands(grades, 5).map((b) => [b.start, b.level]),
    [
      [0, 0],
      [30, 1],
      [50, 2],
      [70, 1],
      [90, 0],
    ],
  );
});

test("rounded coordinates keep directed continuity without joining unrelated streets", () => {
  const sample: Data = {
    nodes: [
      [0, 0, 0],
      [35, 0, 10],
      [35, 0, 10],
      [80, 0, 20],
      [35, 0, 99],
      [35, 25, 80],
    ],
    ways: [
      ["A", 1, 1, 0, [0, 1, 2, 3]],
      ["B", 1, 2, 0, [4, 5]],
    ],
    blocked: [],
    turns: [],
    places: [],
  };
  const n = network(sample),
    path = n.solve(0, 3)!;
  assert.deepEqual(path.ids, [0, 1, 2, 3]);
  assert.equal(path.up, 2);
  assert.equal(n.solve(3, 0), null);
  assert.equal(n.solve(0, 5), null);
  assert.ok(Number.isFinite(effort(path).kcal));
  sample.blocked = [2];
  assert.equal(network(sample).solve(0, 3), null);
});

test("a short local spike can still be the gentler 60 m route", () => {
  const sample: Data = {
    nodes: [
      [0, 0, 0],
      [60, 0, 60],
      [120, 0, 60],
      [45, 28, 16],
      [50, 28, 26],
    ],
    ways: [
      ["Long ramp", 0, 1, 0, [0, 1, 2]],
      ["Brief spike", 0, 1, 0, [0, 3, 4, 2]],
    ],
    blocked: [],
    turns: [],
    places: [],
  };
  const n = network(sample);
  const list = n.plan(sample.nodes[0], sample.nodes[2]);
  const [base, , smooth] = options(list, 30);
  assert.deepEqual(base.ids, [0, 1, 2]);
  assert.deepEqual(smooth.ids, [0, 3, 4, 2]);
  assert.ok(smooth.peak < 6 && base.peak > 9);
  assert.ok(Math.max(...smooth.edges.map((e) => e.g)) > base.peak);
  assert.equal(options(list, 5)[2], base);
  sample.turns = [[1, 3, 1, 0]];
  assert.deepEqual(
    options(network(sample).plan(sample.nodes[0], sample.nodes[2]), 30)[2].ids,
    base.ids,
  );
});

test("incoming slope history survives a shared link and a later climb", () => {
  const sample: Data = {
    nodes: [
      [0, 0, 0],
      [60, 0, 0],
      [90, 0, 30],
      [100, 0, 30],
      [130, 0, 60],
      [30, 25, 30],
      [100, -20, 30],
    ],
    ways: [
      ["Late climb", 0, 1, 0, [0, 1, 2]],
      ["Early climb", 0, 1, 0, [0, 5, 2]],
      ["Common", 0, 1, 0, [2, 3]],
      ["Final", 0, 1, 0, [3, 4]],
      ["Spur", 0, 2, 0, [3, 6]],
    ],
    blocked: [],
    turns: [],
    places: [],
  };
  const [base, , smooth] = options(
    network(sample).plan(sample.nodes[0], sample.nodes[4]),
    30,
  );
  assert.ok(base.peak > 8);
  assert.deepEqual(smooth.ids, [0, 5, 2, 3, 4]);
  assert.ok(smooth.peak < 5.1);
});

test("Vergueiro finds the previously missed 35% detour and previews exactly what is selected", () => {
  const plan = router(db);
  const choices = structuredClone(
    plan({
      from: landmarks[0].p,
      to: metro[0].p,
      grade: 5,
      mass: 104,
      watts: 130,
      fatigue: 0,
    }),
  );
  const base = choices[0][0];
  assert.ok(choices[0].every((r) => r === base));
  const first = gentler(choices, 30)!;
  assert.equal(first.limit, 35);
  assert.ok(first.route.peak < 9 && first.route.peak > 7);
  assert.equal(first.route, choices[7][2]);
  assert.ok(
    first.route.len > base.len * 1.3 && first.route.len <= base.len * 1.35,
  );
  const second = gentler(choices, 35)!;
  assert.equal(second.limit, 45);
  assert.ok(second.route.peak < 7);
  assert.equal(gentler(choices, 70), undefined);
  assert.ok(steep(choices[6][5], 5) < steep(base, 5) - 50);
});

test("Consolação gets below the 5% target under the ordinary cap", () => {
  const paths = net.plan(landmarks[0].p, metro[7].p, 5, 30);
  const [base, , smooth] = options(paths, 30);
  assert.ok(base.peak > 5 && smooth.peak < 5);
  assert.equal(steep(smooth, 5), 0);
  const coords = db.nodes.map(ll);
  assert.equal(trace(coords, smooth, true, 5).features.length, 1);
  assert.ok(trace(coords, base, true, 5).features.length > 1);
  assert.ok(!guidance(db.nodes[smooth.ids[0]], smooth, db, 5).climb);
});

test("cap changes never increase displayed minimum peak, exposure or ascent", () => {
  for (const [a, b] of [
    [landmarks[0], landmarks[5]],
    [metro[0], landmarks[0]],
    [landmarks[0], metro[4]],
    [metro[17], metro[18]],
  ]) {
    const list = net.plan(a.p, b.p),
      select = rankRoutes(list);
    const base = list[0];
    let peak = Infinity,
      exposure = Infinity,
      up = Infinity;
    for (let cap = 0; cap <= 70; cap += 5) {
      const candidates = select(cap);
      for (const r of new Set(candidates)) {
        assert.equal(r.ids[0], base.ids[0]);
        assert.equal(r.ids.at(-1), base.ids.at(-1));
        assert.ok(r.len <= base.len * (1 + cap / 100) + 1e-6);
        assert.equal(new Set(r.ids).size, r.ids.length);
        assert.ok(r.ids.every((i) => !db.blocked.includes(i)));
      }
      const next = Math.round(candidates[2].peak * 10);
      assert.ok(next <= peak);
      assert.ok(steep(candidates[5], 5) <= exposure + 1e-6);
      assert.ok(candidates[6].up <= up + 1e-6);
      peak = next;
      exposure = steep(candidates[5], 5);
      up = candidates[6].up;
    }
  }
});
