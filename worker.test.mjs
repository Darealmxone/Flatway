// Exercise the built worker with the same redirect policy as static hosting.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
test("upgrade bypasses redirected index and serves offline navigation", async () => {
  const self = {
    clients: { claim: async () => {} },
    skipWaiting: async () => {
      activated = true;
    },
  };
  const origin = "https://flatway.test";
  let activated = false,
    offline = false;
  const entries = new Map();
  const old = "flatway-001ad5100a83b3";
  const caches = {
    keys: async () => [old, "unrelated"],
    delete: async (key) => assert.equal(key, old),
    open: async () => ({
      addAll: async (assets) => {
        assert.ok(!assets.includes("/index.html"));
      },
      put: async (k, r) => entries.set(k, r),
      match: async (k) => entries.get(k),
    }),
  };
  const fetch = async (url, opts) => {
    assert.equal(offline, false);
    assert.equal(url, "/");
    assert.equal(opts.redirect, "error");
    return new Response("Flatway", {
      headers: { "Content-Type": "text/html" },
    });
  };
  vm.runInNewContext(readFileSync("dist/sw.js", "utf8"), {
    self,
    location: { origin },
    caches,
    fetch,
    URL,
    Response,
  });
  let pending;
  const waitUntil = (p) => (pending = p);
  self.oninstall({ waitUntil });
  await pending;
  assert.ok(activated);
  self.onactivate({ waitUntil });
  await pending;
  offline = true;
  self.onfetch({
    request: { method: "GET", url: origin + "/?source=home", mode: "navigate" },
    respondWith: waitUntil,
  });
  const result = await pending;
  assert.equal(result.redirected, false);
  assert.equal(await result.text(), readFileSync("dist/index.html", "utf8"));
});
test("production cache only lists published runtime assets", () => {
  const sw = readFileSync("dist/sw.js", "utf8");
  const assets = JSON.parse(sw.match(/const assets=(.*);/)[1]);
  assert.ok(assets.includes("/terrain.gz") && assets.includes("/sp.gz"));
  assert.ok(assets.some((s) => s.startsWith("/assets/") && s.endsWith(".js")));
  for (const path of [
    "/index.html",
    "/wrangler.json",
    "/.assetsignore",
    "/_headers",
    "/version.json",
  ])
    assert.ok(!assets.includes(path));
});

test("offline module requests tolerate Vary: Origin for packaged assets", async () => {
  const self = {},
    origin = "https://flatway.test";
  const sw = readFileSync("dist/sw.js", "utf8");
  const assets = JSON.parse(sw.match(/const assets=(.*);/)[1]);
  assert.ok(assets.some((x) => x.includes("/planner.worker-")));
  assert.ok(assets.some((x) => x.includes("/maplibre-gl-worker-")));
  const caches = {
    open: async () => ({
      match: async (req, opts) =>
        opts.ignoreVary ? new Response("stored") : undefined,
    }),
  };
  vm.runInNewContext(sw, {
    self,
    location: { origin },
    caches,
    URL,
    Response,
    fetch: async () => {
      throw Error("offline");
    },
  });
  function request(path) {
    let pending;
    self.onfetch({
      request: { method: "GET", url: origin + path, mode: "cors" },
      respondWith: (p) => (pending = p),
    });
    return pending;
  }
  for (const path of assets)
    assert.equal(await (await request(path)).text(), "stored");
  await assert.rejects(request("/nonstatic"), /offline/);
  assert.equal(request("/version.json"), undefined);
});
