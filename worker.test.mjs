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
  assert.equal(await result.text(), "Flatway");
});
