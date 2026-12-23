import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { network, landmarks, options, dist, type Data } from "./route.ts";
const db: Data = JSON.parse(
  gunzipSync(readFileSync("public/sp.gz")).toString(),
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
