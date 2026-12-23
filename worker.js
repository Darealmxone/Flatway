// cache.mjs prepends the build-specific version and asset list.
// Construct a fresh, unredirected document from the exact production build.
// Cache it last so its presence means the whole offline package is ready.
async function prepare() {
  const cache = await caches.open(version);
  if (await cache.match("/")) return;
  await cache.addAll(assets);
  await cache.put(
    "/",
    new Response(documentHTML, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
  );
}
self.onmessage = (event) => {
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
  if (event.data === "prepare")
    event.waitUntil(
      prepare().then(
        () => event.source?.postMessage("cached"),
        () => event.source?.postMessage("online-only"),
      ),
    );
};
self.oninstall = (event) =>
  event.waitUntil(
    (async () => {
      const legacy = (await caches.keys()).some((k) =>
        /^flatway-[a-f0-9]{14}$/.test(k),
      );
      // The legacy worker can block every page. Replace it even if precaching fails.
      try {
        await prepare();
      } catch (e) {
        if (!legacy) throw e;
      }
      if (legacy) await self.skipWaiting();
    })(),
  );

self.onactivate = (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const key of await caches.keys()) {
        if (key.startsWith("flatway-") && key !== version)
          await caches.delete(key);
      }
    })(),
  );

self.onfetch = (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin)
    return;
  if (new URL(req.url).pathname === "/version.json") return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      const navigation = req.mode === "navigate";
      const response = await cache.match(navigation ? "/" : req, {
        ignoreSearch: true,
        // A module or stylesheet can send Origin even when cache.addAll
        // didn't. The published same-origin files are invariant, even on
        // hosts that include Vary: Origin on every response.
        ignoreVary: assets.includes(new URL(req.url).pathname),
      });
      if (response && !response.redirected) return response;
      return fetch(req);
    })(),
  );
};
