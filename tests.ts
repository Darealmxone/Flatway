import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { network, landmarks, options, dist, type Data } from "./route.ts";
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
    console.log(
      place.name,
      dist(db.nodes[net.snap(place.p)], place.p),
      list.map((r) => [r.len, r.up, r.peak].map(Math.round)),
    );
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
  assert.equal(network(db).solve(0, 2, 0), null);
  db.turns = [];
  assert.equal(network(db).solve(2, 0, 0), null);
  assert.equal(network(db).solve(0, 2, 0)?.up, 5);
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
    console.log(
      from.name,
      to.name,
      [base, gentle].map((v) => [
        Math.round(v.len),
        Math.round(v.up),
        v.peak.toFixed(1),
      ]),
    );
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
  const path = network(sample).solve(0, 2, 0)!;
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
