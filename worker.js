// cache.mjs prepends the build-specific version and asset list.
self.onmessage = (event) => {
  if (event.data === "activate") event.waitUntil(self.skipWaiting());
};

self.oninstall = (event) =>
  event.waitUntil(
    (async () => {
      const legacy = (await caches.keys()).some((key) =>
        /^flatway-[a-f0-9]{14}$/.test(key),
      );
      const cache = await caches.open(version);
      // Workers can redirect /index.html to /. A followed redirect is unsafe
      // to replay for a navigation request with redirect mode 'manual'.
      const shell = await fetch("/", { cache: "reload", redirect: "error" });
      if (
        !shell.ok ||
        shell.redirected ||
        !shell.headers.get("content-type")?.includes("text/html")
      )
        throw Error("Invalid Flatway shell");
      await cache.addAll(assets);
      await cache.put("/", shell);
      // Older installations can fail before React can show the update button.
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
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      const navigation = req.mode === "navigate";
      const response = await cache.match(navigation ? "/" : req, {
        ignoreSearch: true,
      });
      if (response && !response.redirected) return response;
      return fetch(req);
    })(),
  );
};
